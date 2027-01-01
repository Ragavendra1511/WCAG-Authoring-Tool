import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const seedDir = path.join(rootDir, 'public', 'seed');

const useTurso = Boolean(process.env.TURSO_DATABASE_URL);
let tursoClient = null;
let localDb = null;

async function ensureDbClient() {
  if (useTurso) {
    if (!tursoClient) {
      tursoClient = createClient({
        url: process.env.TURSO_DATABASE_URL,
        authToken: process.env.TURSO_AUTH_TOKEN
      });
    }
    return;
  }

  if (!localDb) {
    fs.mkdirSync(dataDir, { recursive: true });
    const { DatabaseSync } = await import('node:sqlite');
    const dbPath = path.join(dataDir, 'courses.db');
    localDb = new DatabaseSync(dbPath);
    localDb.exec('PRAGMA foreign_keys = ON;');
    localDb.exec('PRAGMA journal_mode = WAL;');
  }
}

export async function queryAll(sql, params = []) {
  await ensureDbClient();
  if (useTurso) {
    const res = await tursoClient.execute({ sql, args: params });
    return res.rows;
  }
  return localDb.prepare(sql).all(...params);
}

export async function queryGet(sql, params = []) {
  await ensureDbClient();
  if (useTurso) {
    const res = await tursoClient.execute({ sql, args: params });
    return res.rows[0] || undefined;
  }
  return localDb.prepare(sql).get(...params);
}

export async function execute(sql, params = []) {
  await ensureDbClient();
  if (useTurso) {
    const res = await tursoClient.execute({ sql, args: params });
    return { changes: Number(res.rowsAffected || 0) };
  }
  const info = localDb.prepare(sql).run(...params);
  return { changes: Number(info.changes || 0) };
}

export async function execSql(sql) {
  await ensureDbClient();
  if (useTurso) {
    await tursoClient.executeMultiple(sql);
    return;
  }
  localDb.exec(sql);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

async function seedAdminFromEnvIfEmpty() {
  const row = await queryGet('SELECT COUNT(*) AS count FROM users');
  if (row && Number(row.count) > 0) return;

  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.ADMIN_PASSWORD;
  const envName = process.env.ADMIN_NAME?.trim() || 'Course Admin';

  if (!envEmail || !envPassword || envPassword.length < 6) {
    // Leave users empty so the first-time setup UI securely creates the initial admin
    return;
  }

  const now = new Date().toISOString();
  await execute(
    'INSERT INTO users (id, email, name, passwordHash, role, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
    ['user-admin', envEmail, envName, hashPassword(envPassword), 'admin', now]
  );
}

function getSeedFileSize(filename, fallbackSize) {
  try {
    return fs.statSync(path.join(seedDir, filename)).size;
  } catch {
    return fallbackSize;
  }
}

export async function seedIfEmpty() {
  const row = await queryGet('SELECT COUNT(*) AS count FROM courses');
  if (row && Number(row.count) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const vttSize = getSeedFileSize('sample-captions.vtt', 280);
  const checklistSize = getSeedFileSize('multimedia-accessibility-checklist.md', 430);

  const insertCourseSql = `
    INSERT INTO courses (id, title, subtitle, description, category, coverImage, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const insertModuleSql = `
    INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const insertLessonSql = `
    INSERT INTO lessons (id, moduleId, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const insertProgressSql = `
    INSERT INTO progress (userId, courseId, itemKey, visited, completed, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?)
  `;

  // Course 1: Digital Multimedia Accessibility (matches reference UI structure)
  const c1 = 'course-multimedia-accessibility';
  await execute(insertCourseSql, [
    c1,
    'Digital Multimedia Accessibility',
    'Captions, transcripts, and inclusive audio-visual design',
    'Learn how to choose and author accessible captions, transcripts, and audio descriptions across prerecorded and live media.',
    'Accessibility',
    '/seed/accessibility-cover.jpg',
    0,
    now,
    now
  ]);

  // Module 1: Table of Contents (standalone page)
  await execute(insertModuleSql, [
    'mod-toc',
    c1,
    'Table of Contents',
    '',
    JSON.stringify([
      {
        id: 'blk-toc-1',
        type: 'callout',
        variant: 'info',
        title: 'Course Overview:',
        markdown:
          '### Navigating This Course\n\nUse the **Table of Contents** in the left sidebar or the **Previous / Next** buttons at the top of each page to move through the modules in sequence.\n\nEach module combines conceptual guidance, practical formatting standards, and downloadable reference templates.'
      },
      {
        id: 'blk-toc-2',
        type: 'text',
        markdown:
          '### What You Will Learn\n\n1. **Introduction** — Core principles of equitable multimedia access.\n2. **Multimedia Accessibility Decision Matrix** — Choosing captions, transcripts, and audio descriptions by media type.\n3. **Captions** — Open vs. closed captions, live vs. prerecorded workflows, visual styling, and `.vtt` file formats.\n4. **Transcripts** — Creating clear, scannable verbatim and descriptive transcripts.'
      }
    ]),
    0,
    now,
    now
  ]);

  // Module 2: Introduction (standalone page)
  await execute(insertModuleSql, [
    'mod-intro',
    c1,
    'Introduction',
    '',
    JSON.stringify([
      {
        id: 'blk-intro-1',
        type: 'callout',
        variant: 'info',
        title: 'Introduction:',
        markdown:
          '### Designing Media for Every Learner\n\nAudio and video enrich online learning, but without text alternatives and visual descriptions, crucial information can become inaccessible to deaf, hard-of-hearing, blind, or low-vision learners—as well as people watching in noisy or quiet environments.'
      },
      {
        id: 'blk-intro-2',
        type: 'text',
        markdown:
          '### Three Pillars of Accessible Media\n\n- **Captions** synchronize spoken dialogue and meaningful sound effects with video.\n- **Transcripts** provide a complete, searchable text record of audio-only or audio-visual media.\n- **Audio Descriptions** narrate essential on-screen visual context during natural pauses in dialogue.'
      }
    ]),
    1,
    now,
    now
  ]);

  // Module 3: Multimedia Accessibility Decision Matrix (standalone page)
  await execute(insertModuleSql, [
    'mod-matrix',
    c1,
    'Multimedia Accessibility Decision Matrix',
    '',
    JSON.stringify([
      {
        id: 'blk-mat-1',
        type: 'text',
        markdown:
          'Use the decision matrix below to determine which accessibility accommodations are required for each type of multimedia resource.'
      },
      {
        id: 'blk-mat-2',
        type: 'text',
        markdown:
          '| Media Type | Captions | Transcript | Audio Description |\n| :--- | :---: | :---: | :---: |\n| **Audio-only (Podcast / Lecture)** | Optional | **Required** | Not applicable |\n| **Video-only (Silent Animation)** | Not applicable | **Recommended** | **Required** |\n| **Prerecorded Video with Audio** | **Required** | Recommended | **Required** |\n| **Live Video Broadcast** | **Required** | Optional | Recommended |'
      },
      {
        id: 'blk-mat-3',
        type: 'file',
        url: '/seed/multimedia-accessibility-checklist.md',
        fileName: 'multimedia-accessibility-checklist.md',
        fileSize: checklistSize,
        mimeType: 'text/markdown',
        description: 'Downloadable checklist for auditing captions and transcripts before publishing.'
      }
    ]),
    2,
    now,
    now
  ]);

  // Module 4: Captions (expandable module WITH its own landing page matching screenshot!)
  await execute(insertModuleSql, [
    'mod-captions',
    c1,
    'Captions',
    '/seed/cc-banner.jpg',
    JSON.stringify([
      {
        id: 'blk-cap-1',
        type: 'callout',
        variant: 'info',
        title: 'Introduction:',
        markdown:
          '### Why captions are important\n\nCaptions are text-based versions of content presented in an audible format. Captions present the same information that is provided either through audio-only content or audio content that is synchronized with video content. Providing captions for audio-only content and audio synchronized with video content helps to ensure that the audio is available to individuals who are unable to access information presented in an audible format, especially individuals who are deaf or hard of hearing. Even beyond assistive needs, captions support comprehension in sound-sensitive spaces, reinforce terminology, and improve retention for multilingual learners.'
      },
      {
        id: 'blk-cap-2',
        type: 'text',
        markdown:
          '### In This Module\n\nExplore the topics in the sidebar to compare open and closed captions, understand live vs. prerecorded requirements, apply readability standards, and inspect a WebVTT caption file.'
      }
    ]),
    3,
    now,
    now
  ]);

  const captionLessons = [
    {
      id: 'les-cap-1',
      title: 'Open versus Closed Captions',
      blocks: [
        {
          id: 'blk-c1-1',
          type: 'callout',
          variant: 'info',
          title: 'Key Distinction:',
          markdown:
            '### Viewer Control vs. Burned-In Text\n\n**Closed captions** are stored as a separate text track that viewers can toggle on or off and customize. **Open captions** are permanently rendered into the video frames and cannot be turned off.'
        },
        {
          id: 'blk-c1-2',
          type: 'text',
          markdown:
            '### When to Choose Each\n\n- **Closed Captions (Preferred for Web):** Accessible to screen readers, searchable, crisp at any resolution, and customizable by the viewer.\n- **Open Captions:** Useful on social platforms or digital signage players that do not support external caption tracks.'
        }
      ]
    },
    {
      id: 'les-cap-2',
      title: 'Prerecorded Multimedia',
      blocks: [
        {
          id: 'blk-c2-1',
          type: 'text',
          markdown:
            'Prerecorded videos must have accurate, synchronized captions before publication. Automated speech recognition (ASR) drafts are a helpful starting point, **but always require human review** for punctuation, technical terms, and speaker changes.'
        },
        {
          id: 'blk-c2-2',
          type: 'callout',
          variant: 'tip',
          title: 'Workflow Tip:',
          markdown:
            'Review captions with the sound **muted** first—this immediately exposes missing sound cues, unclear speaker transitions, or awkward line breaks.'
        }
      ]
    },
    {
      id: 'les-cap-3',
      title: 'Live Events',
      blocks: [
        {
          id: 'blk-c3-1',
          type: 'text',
          markdown:
            'Live webinars, lectures, and broadcasts require real-time captioning (CART—Communication Access Realtime Translation) or high-accuracy live captioning services with latency under 3 seconds.\n\nIf you share a recording of the live event afterward, replace raw live captions with a cleaned, time-aligned caption track.'
        }
      ]
    },
    {
      id: 'les-cap-4',
      title: 'What to Include in Captions',
      blocks: [
        {
          id: 'blk-c4-1',
          type: 'text',
          markdown:
            'Complete captions communicate **all** meaningful audio—not just spoken words:\n\n- **Spoken dialogue:** Verbatim wording without paraphrasing.\n- **Speaker identification:** Use `>>` or `NAME:` when multiple speakers appear or when a speaker is off-camera.\n- **Non-speech audio:** Describe meaningful sounds in brackets, such as `[upbeat jazz music]` or `[notification chime]`.'
        }
      ]
    },
    {
      id: 'les-cap-5',
      title: 'Visual Presentation of Captions',
      blocks: [
        {
          id: 'blk-c5-1',
          type: 'text',
          markdown:
            'Well-formatted captions keep reading effortless:\n\n- Limit to **1–2 lines** per cue (roughly 32–42 characters per line).\n- Break lines at natural grammatical pauses rather than splitting noun phrases.\n- Position captions in the lower third unless they obscure essential lower-third graphics or subtitles.'
        }
      ]
    },
    {
      id: 'les-cap-6',
      title: 'Visual Customizability',
      blocks: [
        {
          id: 'blk-c6-1',
          type: 'text',
          markdown:
            'Modern HTML5 video players let learners customize caption font size, foreground/background color, opacity, and edge style. Using semantic WebVTT tracks without hardcoded inline styles ensures user preferences are respected.'
        }
      ]
    },
    {
      id: 'les-cap-7',
      title: 'Caption File Format',
      blocks: [
        {
          id: 'blk-c7-1',
          type: 'text',
          markdown:
            'The two most common caption formats are **WebVTT (`.vtt`)** for HTML5 web players and **SubRip (`.srt`)** for universal desktop editing.\n\n```text\nWEBVTT\n\n00:00:01.000 --> 00:00:04.500\n[Upbeat music plays]\n```'
        },
        {
          id: 'blk-c7-2',
          type: 'file',
          url: '/seed/sample-captions.vtt',
          fileName: 'sample-captions.vtt',
          fileSize: vttSize,
          mimeType: 'text/vtt',
          description: 'Download a starter WebVTT (.vtt) caption file to inspect or customize.'
        }
      ]
    },
    {
      id: 'les-cap-8',
      title: 'Summary & Review',
      blocks: [
        {
          id: 'blk-c8-1',
          type: 'callout',
          variant: 'info',
          title: 'Key Takeaways:',
          markdown:
            '### Caption Quality Checklist\n\n1. Prefer closed captions (`.vtt`) over burned-in text whenever the player supports them.\n2. Include speaker labels and meaningful non-speech sounds.\n3. Keep cues concise (1–2 lines) and review with audio muted.'
        }
      ]
    }
  ];

  for (const [idx, lesson] of captionLessons.entries()) {
    await execute(insertLessonSql, [
      lesson.id,
      'mod-captions',
      c1,
      lesson.title,
      '',
      JSON.stringify(lesson.blocks),
      idx,
      now,
      now
    ]);
  }

  // Module 5: Transcripts (collapsed module with nested sub-lessons)
  await execute(insertModuleSql, [
    'mod-transcripts',
    c1,
    'Transcripts',
    '',
    JSON.stringify([
      {
        id: 'blk-tr-1',
        type: 'callout',
        variant: 'info',
        title: 'Introduction:',
        markdown:
          '### Making Audio Content Readable\n\nTranscripts provide a full text version of audio and video content. Unlike captions, transcripts are read at the learner’s own pace and can be scanned, searched, or translated effortlessly.'
      }
    ]),
    4,
    now,
    now
  ]);

  const transcriptLessons = [
    {
      id: 'les-tr-1',
      title: 'Basic vs. Descriptive Transcripts',
      blocks: [
        {
          id: 'blk-t1-1',
          type: 'text',
          markdown:
            '- **Basic (Verbatim) Transcripts:** Capture all spoken dialogue and relevant sound effects (ideal for audio-only podcasts).\n- **Descriptive Transcripts:** Add descriptions of essential visual information, charts, and on-screen actions for multimedia content.'
        }
      ]
    },
    {
      id: 'les-tr-2',
      title: 'Formatting & Placement',
      blocks: [
        {
          id: 'blk-t2-1',
          type: 'text',
          markdown:
            'Place the transcript link or collapsible transcript panel **directly beneath the media player**, use clear headings for sections, and format speaker names consistently in bold.'
        }
      ]
    }
  ];

  for (const [idx, lesson] of transcriptLessons.entries()) {
    await execute(insertLessonSql, [
      lesson.id,
      'mod-transcripts',
      c1,
      lesson.title,
      '',
      JSON.stringify(lesson.blocks),
      idx,
      now,
      now
    ]);
  }

  const firstAdmin = await queryGet("SELECT id FROM users WHERE role = 'admin' ORDER BY createdAt ASC LIMIT 1");
  if (firstAdmin) {
    await execute(insertProgressSql, [firstAdmin.id, c1, 'module:mod-toc', 1, 1, now]);
  }

  // Course 2: Modern Web Typography & Layout
  const c2 = 'course-web-typography';
  await execute(insertCourseSql, [
    c2,
    'Modern Web Typography & Layout',
    'Editorial hierarchy, fluid grids, and readable interfaces',
    'A practical personal reference on typographic scale, spacing systems, responsive grids, and content-first interface design.',
    'Design',
    '/seed/typography-cover.jpg',
    1,
    now,
    now
  ]);

  await execute(insertModuleSql, [
    'mod-typo-foundations',
    c2,
    'Foundations of Editorial Scale',
    '/seed/typography-cover.jpg',
    JSON.stringify([
      {
        id: 'blk-tf-1',
        type: 'callout',
        variant: 'info',
        title: 'Introduction:',
        markdown:
          '### Clarity First\n\nTypography carries 90% of interface communication. Pairing comfortable measure (60–75 characters per line) with purposeful vertical rhythm immediately makes dense learning material feel calm and approachable.'
      },
      {
        id: 'blk-tf-2',
        type: 'text',
        markdown:
          '### Core Spacing Tokens\n\nUse a consistent 4px / 8px spatial scale for margins, card padding, and line heights so headings, callouts, and media align cleanly.'
      }
    ]),
    0,
    now,
    now
  ]);

  await execute(insertLessonSql, [
    'les-typo-1',
    'mod-typo-foundations',
    c2,
    'Type Scale & Line Length',
    '',
    JSON.stringify([
      {
        id: 'blk-tl1-1',
        type: 'text',
        markdown:
          'For long-form reading panes, aim for:\n\n- **Body size:** `16px`–`17px` (`1rem`–`1.0625rem`)\n- **Line height:** `1.6`–`1.7` for prose\n- **Max width:** `68ch`–`74ch` inside the main reading column'
      }
    ]),
    0,
    now,
    now
  ]);

  await execute(insertLessonSql, [
    'les-typo-2',
    'mod-typo-foundations',
    c2,
    'Embedding Visual & Video Examples',
    '',
    JSON.stringify([
      {
        id: 'blk-tl2-1',
        type: 'text',
        markdown:
          'You can attach both uploaded videos and YouTube/Vimeo links directly inside any lesson using the **Visual Block Editor** or **Markdown Editor**.'
      },
      {
        id: 'blk-tl2-2',
        type: 'image',
        url: '/seed/typography-cover.jpg',
        alt: 'Editorial layout grid illustration',
        caption: 'Figure 1: Overlapping content panes anchored to a clean grid.'
      }
    ]),
    1,
    now,
    now
  ]);

  if (firstAdmin) {
    await execute(insertProgressSql, [firstAdmin.id, c2, 'module:mod-typo-foundations', 1, 1, now]);
  }
}

export async function initDb() {
  await execSql(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      passwordHash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'learner' CHECK (role IN ('admin', 'learner')),
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expiresAt TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      coverImage TEXT NOT NULL DEFAULT '',
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS modules (
      id TEXT PRIMARY KEY,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      bannerImage TEXT NOT NULL DEFAULT '',
      blocksJson TEXT NOT NULL DEFAULT '[]',
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      moduleId TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      bannerImage TEXT NOT NULL DEFAULT '',
      blocksJson TEXT NOT NULL DEFAULT '[]',
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS progress (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      itemKey TEXT NOT NULL,
      visited INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      updatedAt TEXT NOT NULL,
      PRIMARY KEY (userId, courseId, itemKey)
    );

    CREATE TABLE IF NOT EXISTS course_access (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      assignedAt TEXT NOT NULL,
      PRIMARY KEY (userId, courseId)
    );

    CREATE TABLE IF NOT EXISTS dictionary_cache (
      cacheKey TEXT PRIMARY KEY,
      word TEXT NOT NULL,
      targetLang TEXT NOT NULL,
      contextHash TEXT NOT NULL,
      resultJson TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_annotations (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      itemKey TEXT NOT NULL,
      blockId TEXT NOT NULL DEFAULT '',
      quoteText TEXT NOT NULL DEFAULT '',
      prefixText TEXT NOT NULL DEFAULT '',
      suffixText TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'yellow',
      note TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_vocabulary (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      itemKey TEXT NOT NULL DEFAULT '',
      word TEXT NOT NULL,
      phonetic TEXT NOT NULL DEFAULT '',
      partOfSpeech TEXT NOT NULL DEFAULT '',
      targetLanguage TEXT NOT NULL DEFAULT 'Tamil',
      translation TEXT NOT NULL DEFAULT '',
      definition TEXT NOT NULL DEFAULT '',
      inContext TEXT NOT NULL DEFAULT '',
      example TEXT NOT NULL DEFAULT '',
      contextQuote TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
  `);

  await seedAdminFromEnvIfEmpty();

  const progressCols = await queryAll('PRAGMA table_info(progress)');
  if (progressCols.length > 0 && !progressCols.some((c) => c.name === 'userId')) {
    await execSql(`
      CREATE TABLE progress_v2 (
        userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        itemKey TEXT NOT NULL,
        visited INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        updatedAt TEXT NOT NULL,
        PRIMARY KEY (userId, courseId, itemKey)
      );
      INSERT INTO progress_v2 (userId, courseId, itemKey, visited, completed, updatedAt)
      SELECT 'user-admin', courseId, itemKey, visited, completed, updatedAt FROM progress;
      DROP TABLE progress;
      ALTER TABLE progress_v2 RENAME TO progress;
    `);
  }

  await seedIfEmpty();
}
