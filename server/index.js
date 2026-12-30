import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { db, seedIfEmpty } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const uploadsDir = path.join(dataDir, 'uploads');
const distDir = path.join(rootDir, 'dist');

seedIfEmpty();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve uploaded media/files cleanly (with optional ?download=1 to force attachment filename)
app.get('/uploads/:filename', (req, res, next) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(uploadsDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  if (req.query.download === '1') {
    const original = typeof req.query.name === 'string' && req.query.name.trim()
      ? path.basename(req.query.name.trim())
      : safeName;
    return res.download(fullPath, original);
  }
  return res.sendFile(fullPath);
});

// Serve seed assets in dev & prod
app.use('/seed', express.static(path.join(rootDir, 'public', 'seed')));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(uploadsDir, { recursive: true });
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 16);
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'file';
    cb(null, `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 150 * 1024 * 1024 }
});

function parseBlocks(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}

function buildCoursePayload(courseRow) {
  const modules = db
    .prepare('SELECT * FROM modules WHERE courseId = ? ORDER BY sortOrder ASC, createdAt ASC')
    .all(courseRow.id);

  const lessons = db
    .prepare('SELECT * FROM lessons WHERE courseId = ? ORDER BY sortOrder ASC, createdAt ASC')
    .all(courseRow.id);

  const progressRows = db
    .prepare('SELECT itemKey, visited, completed, updatedAt FROM progress WHERE courseId = ?')
    .all(courseRow.id);

  const progress = {};
  for (const row of progressRows) {
    progress[row.itemKey] = {
      visited: Boolean(row.visited),
      completed: Boolean(row.completed),
      updatedAt: row.updatedAt
    };
  }

  const lessonsByModule = new Map();
  for (const lesson of lessons) {
    const arr = lessonsByModule.get(lesson.moduleId) || [];
    arr.push({
      id: lesson.id,
      moduleId: lesson.moduleId,
      courseId: lesson.courseId,
      title: lesson.title,
      bannerImage: lesson.bannerImage || '',
      blocks: parseBlocks(lesson.blocksJson),
      sortOrder: lesson.sortOrder
    });
    lessonsByModule.set(lesson.moduleId, arr);
  }

  const formattedModules = modules.map((mod) => ({
    id: mod.id,
    courseId: mod.courseId,
    title: mod.title,
    bannerImage: mod.bannerImage || '',
    blocks: parseBlocks(mod.blocksJson),
    sortOrder: mod.sortOrder,
    lessons: lessonsByModule.get(mod.id) || []
  }));

  // Total trackable items: every module (landing/standalone page) + every nested lesson
  const totalItems = formattedModules.reduce((sum, m) => sum + 1 + m.lessons.length, 0);
  let completedItems = 0;
  let visitedItems = 0;

  for (const mod of formattedModules) {
    const mProg = progress[`module:${mod.id}`];
    if (mProg?.completed) completedItems += 1;
    if (mProg?.visited) visitedItems += 1;
    for (const les of mod.lessons) {
      const lProg = progress[`lesson:${les.id}`];
      if (lProg?.completed) completedItems += 1;
      if (lProg?.visited) visitedItems += 1;
    }
  }

  const completionPercent = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  return {
    id: courseRow.id,
    title: courseRow.title,
    subtitle: courseRow.subtitle || '',
    description: courseRow.description || '',
    category: courseRow.category || 'General',
    coverImage: courseRow.coverImage || '',
    sortOrder: courseRow.sortOrder,
    createdAt: courseRow.createdAt,
    updatedAt: courseRow.updatedAt,
    modules: formattedModules,
    progress,
    stats: {
      moduleCount: formattedModules.length,
      lessonCount: lessons.length,
      totalItems,
      completedItems,
      visitedItems,
      completionPercent
    }
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/courses', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM courses ORDER BY sortOrder ASC, createdAt DESC')
    .all();

  const summaries = rows.map((course) => {
    const payload = buildCoursePayload(course);
    return {
      id: payload.id,
      title: payload.title,
      subtitle: payload.subtitle,
      description: payload.description,
      category: payload.category,
      coverImage: payload.coverImage,
      sortOrder: payload.sortOrder,
      createdAt: payload.createdAt,
      updatedAt: payload.updatedAt,
      stats: payload.stats
    };
  });

  res.json(summaries);
});

app.post('/api/courses', (req, res) => {
  const { title, subtitle = '', description = '', category = 'General', coverImage = '' } = req.body || {};
  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Course title is required.' });
  }

  const now = new Date().toISOString();
  const courseId = makeId('course');
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sortOrder), -1) AS m FROM courses').get();
  const sortOrder = Number(maxOrder?.m ?? -1) + 1;

  db.prepare(`
    INSERT INTO courses (id, title, subtitle, description, category, coverImage, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    courseId,
    title.trim(),
    String(subtitle).trim(),
    String(description).trim(),
    String(category).trim() || 'General',
    String(coverImage).trim(),
    sortOrder,
    now,
    now
  );

  // Create a welcoming starter module so the new course opens cleanly
  const moduleId = makeId('mod');
  db.prepare(`
    INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    moduleId,
    courseId,
    'Introduction',
    '',
    JSON.stringify([
      {
        id: makeId('blk'),
        type: 'callout',
        variant: 'info',
        title: 'Introduction:',
        markdown: `### Welcome to ${title.trim()}\n\nClick **Edit Course** in the top bar to add modules, nested lessons, images, videos, file downloads, or switch directly to Markdown mode.`
      }
    ]),
    0,
    now,
    now
  );

  const created = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  res.status(201).json(buildCoursePayload(created));
});

app.get('/api/courses/:courseId', (req, res) => {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }
  res.json(buildCoursePayload(course));
});

app.patch('/api/courses/:courseId', (req, res) => {
  const existing = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.courseId);
  if (!existing) {
    return res.status(404).json({ error: 'Course not found' });
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
  const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : existing.subtitle;
  const description = typeof body.description === 'string' ? body.description.trim() : existing.description;
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : existing.category;
  const coverImage = typeof body.coverImage === 'string' ? body.coverImage.trim() : existing.coverImage;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE courses
    SET title = ?, subtitle = ?, description = ?, category = ?, coverImage = ?, updatedAt = ?
    WHERE id = ?
  `).run(title, subtitle, description, category, coverImage, now, existing.id);

  const updated = db.prepare('SELECT * FROM courses WHERE id = ?').get(existing.id);
  res.json(buildCoursePayload(updated));
});

app.delete('/api/courses/:courseId', (req, res) => {
  const info = db.prepare('DELETE FROM courses WHERE id = ?').run(req.params.courseId);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Course not found' });
  }
  res.json({ ok: true });
});

// Create Module
app.post('/api/courses/:courseId/modules', (req, res) => {
  const course = db.prepare('SELECT id FROM courses WHERE id = ?').get(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }

  const { title = 'New Module', bannerImage = '', blocks = [] } = req.body || {};
  const now = new Date().toISOString();
  const moduleId = makeId('mod');
  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(sortOrder), -1) AS m FROM modules WHERE courseId = ?')
    .get(course.id);
  const sortOrder = Number(maxOrder?.m ?? -1) + 1;

  const initialBlocks = Array.isArray(blocks) && blocks.length > 0
    ? blocks
    : [
        {
          id: makeId('blk'),
          type: 'text',
          markdown: `Write content for **${String(title).trim() || 'New Module'}** using Visual Blocks or Markdown.`
        }
      ];

  db.prepare(`
    INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    moduleId,
    course.id,
    String(title).trim() || 'New Module',
    String(bannerImage).trim(),
    JSON.stringify(initialBlocks),
    sortOrder,
    now,
    now
  );

  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, course.id);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(course.id);
  res.status(201).json({ createdModuleId: moduleId, course: buildCoursePayload(updatedCourse) });
});

// Update Module
app.patch('/api/modules/:moduleId', (req, res) => {
  const mod = db.prepare('SELECT * FROM modules WHERE id = ?').get(req.params.moduleId);
  if (!mod) {
    return res.status(404).json({ error: 'Module not found' });
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : mod.title;
  const bannerImage = typeof body.bannerImage === 'string' ? body.bannerImage.trim() : mod.bannerImage;
  const blocksJson = Array.isArray(body.blocks) ? JSON.stringify(body.blocks) : mod.blocksJson;
  const sortOrder = typeof body.sortOrder === 'number' ? body.sortOrder : mod.sortOrder;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE modules
    SET title = ?, bannerImage = ?, blocksJson = ?, sortOrder = ?, updatedAt = ?
    WHERE id = ?
  `).run(title, bannerImage, blocksJson, sortOrder, now, mod.id);

  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, mod.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(mod.courseId);
  res.json(buildCoursePayload(updatedCourse));
});

// Delete Module
app.delete('/api/modules/:moduleId', (req, res) => {
  const mod = db.prepare('SELECT * FROM modules WHERE id = ?').get(req.params.moduleId);
  if (!mod) {
    return res.status(404).json({ error: 'Module not found' });
  }

  const now = new Date().toISOString();
  db.prepare('DELETE FROM modules WHERE id = ?').run(mod.id);
  db.prepare('DELETE FROM progress WHERE courseId = ? AND itemKey = ?').run(mod.courseId, `module:${mod.id}`);
  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, mod.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(mod.courseId);
  res.json(buildCoursePayload(updatedCourse));
});

// Reorder Modules
app.put('/api/courses/:courseId/modules/reorder', (req, res) => {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }
  const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
  const stmt = db.prepare('UPDATE modules SET sortOrder = ? WHERE id = ? AND courseId = ?');
  orderedIds.forEach((id, idx) => {
    stmt.run(idx, id, course.id);
  });
  const now = new Date().toISOString();
  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, course.id);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(course.id);
  res.json(buildCoursePayload(updatedCourse));
});

// Create Sub-Lesson inside Module
app.post('/api/modules/:moduleId/lessons', (req, res) => {
  const mod = db.prepare('SELECT * FROM modules WHERE id = ?').get(req.params.moduleId);
  if (!mod) {
    return res.status(404).json({ error: 'Module not found' });
  }

  const { title = 'New Lesson', bannerImage = '', blocks = [] } = req.body || {};
  const now = new Date().toISOString();
  const lessonId = makeId('les');
  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(sortOrder), -1) AS m FROM lessons WHERE moduleId = ?')
    .get(mod.id);
  const sortOrder = Number(maxOrder?.m ?? -1) + 1;

  const initialBlocks = Array.isArray(blocks) && blocks.length > 0
    ? blocks
    : [
        {
          id: makeId('blk'),
          type: 'text',
          markdown: `Start writing **${String(title).trim() || 'New Lesson'}** here.`
        }
      ];

  db.prepare(`
    INSERT INTO lessons (id, moduleId, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    lessonId,
    mod.id,
    mod.courseId,
    String(title).trim() || 'New Lesson',
    String(bannerImage).trim(),
    JSON.stringify(initialBlocks),
    sortOrder,
    now,
    now
  );

  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, mod.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(mod.courseId);
  res.status(201).json({ createdLessonId: lessonId, course: buildCoursePayload(updatedCourse) });
});

// Update Sub-Lesson
app.patch('/api/lessons/:lessonId', (req, res) => {
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(req.params.lessonId);
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : lesson.title;
  const bannerImage = typeof body.bannerImage === 'string' ? body.bannerImage.trim() : lesson.bannerImage;
  const blocksJson = Array.isArray(body.blocks) ? JSON.stringify(body.blocks) : lesson.blocksJson;
  const sortOrder = typeof body.sortOrder === 'number' ? body.sortOrder : lesson.sortOrder;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE lessons
    SET title = ?, bannerImage = ?, blocksJson = ?, sortOrder = ?, updatedAt = ?
    WHERE id = ?
  `).run(title, bannerImage, blocksJson, sortOrder, now, lesson.id);

  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, lesson.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(lesson.courseId);
  res.json(buildCoursePayload(updatedCourse));
});

// Delete Sub-Lesson
app.delete('/api/lessons/:lessonId', (req, res) => {
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(req.params.lessonId);
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  const now = new Date().toISOString();
  db.prepare('DELETE FROM lessons WHERE id = ?').run(lesson.id);
  db.prepare('DELETE FROM progress WHERE courseId = ? AND itemKey = ?').run(lesson.courseId, `lesson:${lesson.id}`);
  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, lesson.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(lesson.courseId);
  res.json(buildCoursePayload(updatedCourse));
});

// Reorder Sub-Lessons
app.put('/api/modules/:moduleId/lessons/reorder', (req, res) => {
  const mod = db.prepare('SELECT * FROM modules WHERE id = ?').get(req.params.moduleId);
  if (!mod) {
    return res.status(404).json({ error: 'Module not found' });
  }
  const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
  const stmt = db.prepare('UPDATE lessons SET sortOrder = ? WHERE id = ? AND moduleId = ?');
  orderedIds.forEach((id, idx) => {
    stmt.run(idx, id, mod.id);
  });
  const now = new Date().toISOString();
  db.prepare('UPDATE courses SET updatedAt = ? WHERE id = ?').run(now, mod.courseId);
  const updatedCourse = db.prepare('SELECT * FROM courses WHERE id = ?').get(mod.courseId);
  res.json(buildCoursePayload(updatedCourse));
});

// Progress tracking
app.put('/api/courses/:courseId/progress', (req, res) => {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }
  const { itemKey, visited, completed } = req.body || {};
  if (!itemKey || typeof itemKey !== 'string') {
    return res.status(400).json({ error: 'itemKey is required' });
  }

  const existing = db
    .prepare('SELECT visited, completed FROM progress WHERE courseId = ? AND itemKey = ?')
    .get(course.id, itemKey);

  const nextVisited = typeof visited === 'boolean' ? (visited ? 1 : 0) : (existing?.visited ?? 1);
  const nextCompleted = typeof completed === 'boolean' ? (completed ? 1 : 0) : (existing?.completed ?? 0);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO progress (courseId, itemKey, visited, completed, updatedAt)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(courseId, itemKey) DO UPDATE SET
      visited = excluded.visited,
      completed = excluded.completed,
      updatedAt = excluded.updatedAt
  `).run(course.id, itemKey, nextVisited, nextCompleted, now);

  res.json(buildCoursePayload(course));
});

app.post('/api/courses/:courseId/progress/reset', (req, res) => {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(req.params.courseId);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }
  db.prepare('DELETE FROM progress WHERE courseId = ?').run(course.id);
  res.json(buildCoursePayload(course));
});

// File upload endpoint (Images, Videos, Downloadable Files)
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  res.status(201).json({
    url: `/uploads/${req.file.filename}`,
    fileName: req.file.originalname,
    fileSize: req.file.size,
    mimeType: req.file.mimetype
  });
});

// Serve built frontend in production
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || (isProd ? 8080 : 3001));
const host = process.env.HOST || '0.0.0.0';

app.listen(port, host, () => {
  console.log(`Course Portal server listening at http://localhost:${port}`);
});
