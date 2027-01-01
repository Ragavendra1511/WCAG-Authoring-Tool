import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { execute, hashPassword, initDb, queryAll, queryGet, verifyPassword } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const uploadsDir = path.join(dataDir, 'uploads');
const distDir = path.join(rootDir, 'dist');

const cloudinaryCloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
const cloudinaryApiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
const cloudinaryApiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
const useCloudinary = Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret);

if (useCloudinary) {
  cloudinary.config({
    cloud_name: cloudinaryCloudName,
    api_key: cloudinaryApiKey,
    api_secret: cloudinaryApiSecret
  });
}

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Serve uploaded media/files cleanly (with optional ?download=1 to force attachment filename)
app.get('/uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(uploadsDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  if (req.query.download === '1') {
    const original =
      typeof req.query.name === 'string' && req.query.name.trim()
        ? path.basename(req.query.name.trim())
        : safeName;
    return res.download(fullPath, original);
  }
  return res.sendFile(fullPath);
});

// Serve seed assets in dev & prod
app.use('/seed', express.static(path.join(rootDir, 'public', 'seed')));

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(uploadsDir, { recursive: true });
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 16);
    const base =
      path
        .basename(file.originalname, ext)
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'file';
    cb(null, `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage: useCloudinary ? multer.memoryStorage() : diskStorage,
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

const SESSION_COOKIE = 'cs_session';

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

async function getSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const row = await queryGet(
    `
      SELECT u.id, u.email, u.name, u.role, s.expiresAt
      FROM sessions s
      JOIN users u ON u.id = s.userId
      WHERE s.token = ?
    `,
    [token]
  );

  if (!row) return null;
  if (new Date(row.expiresAt).getTime() <= Date.now()) {
    await execute('DELETE FROM sessions WHERE token = ?', [token]);
    return null;
  }

  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: String(row.role)
  };
}

async function requireAuth(req, res, next) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

async function requireAdmin(req, res, next) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

async function buildCoursePayload(courseRow, userId) {
  const modules = await queryAll(
    'SELECT * FROM modules WHERE courseId = ? ORDER BY sortOrder ASC, createdAt ASC',
    [courseRow.id]
  );

  const lessons = await queryAll(
    'SELECT * FROM lessons WHERE courseId = ? ORDER BY sortOrder ASC, createdAt ASC',
    [courseRow.id]
  );

  const progressRows = userId
    ? await queryAll(
        'SELECT itemKey, visited, completed, updatedAt FROM progress WHERE courseId = ? AND userId = ?',
        [courseRow.id, userId]
      )
    : [];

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
      sortOrder: Number(lesson.sortOrder || 0)
    });
    lessonsByModule.set(lesson.moduleId, arr);
  }

  const formattedModules = modules.map((mod) => ({
    id: mod.id,
    courseId: mod.courseId,
    title: mod.title,
    bannerImage: mod.bannerImage || '',
    blocks: parseBlocks(mod.blocksJson),
    sortOrder: Number(mod.sortOrder || 0),
    lessons: lessonsByModule.get(mod.id) || []
  }));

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
    sortOrder: Number(courseRow.sortOrder || 0),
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

function normalizeImportedBlocks(rawBlocks) {
  if (!Array.isArray(rawBlocks)) return [];
  const validBlocks = [];
  for (const blk of rawBlocks) {
    if (!blk || typeof blk !== 'object' || typeof blk.type !== 'string') continue;
    const id = makeId('blk');
    switch (blk.type) {
      case 'text':
        validBlocks.push({
          id,
          type: 'text',
          markdown: typeof blk.markdown === 'string' ? blk.markdown : ''
        });
        break;
      case 'callout':
        validBlocks.push({
          id,
          type: 'callout',
          variant: ['info', 'tip', 'note', 'warning'].includes(blk.variant) ? blk.variant : 'info',
          title: typeof blk.title === 'string' && blk.title.trim() ? blk.title : 'Introduction:',
          markdown: typeof blk.markdown === 'string' ? blk.markdown : '',
          maxHeight:
            typeof blk.maxHeight === 'number' && blk.maxHeight > 0
              ? Math.round(blk.maxHeight)
              : undefined,
          collapsible: blk.collapsible ? true : undefined
        });
        break;
      case 'image':
        validBlocks.push({
          id,
          type: 'image',
          url: typeof blk.url === 'string' ? blk.url : '',
          alt: blk.decorative ? '' : typeof blk.alt === 'string' ? blk.alt : '',
          caption: typeof blk.caption === 'string' ? blk.caption : undefined,
          decorative: Boolean(blk.decorative),
          width: typeof blk.width === 'number' && blk.width > 0 ? Math.round(blk.width) : undefined,
          height: typeof blk.height === 'number' && blk.height > 0 ? Math.round(blk.height) : undefined
        });
        break;
      case 'video':
        validBlocks.push({
          id,
          type: 'video',
          url: typeof blk.url === 'string' ? blk.url : '',
          title: typeof blk.title === 'string' ? blk.title : undefined,
          caption: typeof blk.caption === 'string' ? blk.caption : undefined
        });
        break;
      case 'file':
        validBlocks.push({
          id,
          type: 'file',
          url: typeof blk.url === 'string' ? blk.url : '',
          fileName: typeof blk.fileName === 'string' ? blk.fileName : 'Download',
          fileSize: typeof blk.fileSize === 'number' ? blk.fileSize : undefined,
          mimeType: typeof blk.mimeType === 'string' ? blk.mimeType : undefined,
          description: typeof blk.description === 'string' ? blk.description : undefined
        });
        break;
      case 'interactive':
        validBlocks.push({
          id,
          type: 'interactive',
          preset: ['dyslexia', 'vision', 'comparison', 'quiz'].includes(blk.preset)
            ? blk.preset
            : 'dyslexia',
          title: typeof blk.title === 'string' && blk.title.trim() ? blk.title : 'Interactive Activity',
          subtitle: typeof blk.subtitle === 'string' ? blk.subtitle : undefined,
          body: typeof blk.body === 'string' ? blk.body : undefined,
          speedMs: typeof blk.speedMs === 'number' && blk.speedMs > 0 ? Math.round(blk.speedMs) : undefined,
          sampleHeading: typeof blk.sampleHeading === 'string' ? blk.sampleHeading : undefined,
          sampleText: typeof blk.sampleText === 'string' ? blk.sampleText : undefined,
          imageUrl: typeof blk.imageUrl === 'string' ? blk.imageUrl : undefined,
          beforeLabel: typeof blk.beforeLabel === 'string' ? blk.beforeLabel : undefined,
          beforeContent: typeof blk.beforeContent === 'string' ? blk.beforeContent : undefined,
          afterLabel: typeof blk.afterLabel === 'string' ? blk.afterLabel : undefined,
          afterContent: typeof blk.afterContent === 'string' ? blk.afterContent : undefined,
          explanation: typeof blk.explanation === 'string' ? blk.explanation : undefined,
          question: typeof blk.question === 'string' ? blk.question : undefined,
          options: Array.isArray(blk.options)
            ? blk.options.filter((o) => typeof o === 'string')
            : undefined,
          correctIndex: typeof blk.correctIndex === 'number' ? blk.correctIndex : undefined
        });
        break;
      case 'widget':
        validBlocks.push({
          id,
          type: 'widget',
          title:
            typeof blk.title === 'string' && blk.title.trim()
              ? blk.title
              : 'Custom Interactive Widget',
          height:
            typeof blk.height === 'number' && blk.height > 0 ? Math.round(blk.height) : undefined,
          html: typeof blk.html === 'string' ? blk.html : ''
        });
        break;
      default:
        break;
    }
  }
  return validBlocks;
}

async function serializeCourseForBackup(courseRow) {
  const payload = await buildCoursePayload(courseRow, null);
  return {
    title: payload.title,
    subtitle: payload.subtitle,
    description: payload.description,
    category: payload.category,
    coverImage: payload.coverImage,
    sortOrder: payload.sortOrder,
    createdAt: payload.createdAt,
    updatedAt: payload.updatedAt,
    modules: payload.modules.map((mod) => ({
      title: mod.title,
      bannerImage: mod.bannerImage,
      sortOrder: mod.sortOrder,
      blocks: Array.isArray(mod.blocks) ? mod.blocks : [],
      lessons: mod.lessons.map((les) => ({
        title: les.title,
        bannerImage: les.bannerImage,
        sortOrder: les.sortOrder,
        blocks: Array.isArray(les.blocks) ? les.blocks : []
      }))
    }))
  };
}

app.get('/api/health', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true });
});

// Authentication endpoints
app.get('/api/auth/setup-status', async (_req, res, next) => {
  try {
    const row = await queryGet('SELECT COUNT(*) AS count FROM users');
    res.json({ needsSetup: Number(row?.count || 0) === 0 });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/setup', async (req, res, next) => {
  try {
    const row = await queryGet('SELECT COUNT(*) AS count FROM users');
    if (Number(row?.count || 0) > 0) {
      return res.status(403).json({ error: 'Initial setup has already been completed.' });
    }

    const { name, email, password } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'Email is required.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const userId = makeId('user');
    const now = new Date();
    const nowIso = now.toISOString();

    await execute(
      'INSERT INTO users (id, email, name, passwordHash, role, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, normalizedEmail, String(name).trim(), hashPassword(String(password)), 'admin', nowIso]
    );

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
    await execute(
      'INSERT INTO sessions (token, userId, expiresAt, createdAt) VALUES (?, ?, ?, ?)',
      [token, userId, expiresAt, nowIso]
    );

    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
      maxAge: 14 * 24 * 60 * 60 * 1000
    });

    res.status(201).json({
      user: {
        id: userId,
        email: normalizedEmail,
        name: String(name).trim(),
        role: 'admin'
      }
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', async (req, res, next) => {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await queryGet(
      'SELECT id, email, name, passwordHash, role FROM users WHERE LOWER(email) = ?',
      [normalizedEmail]
    );

    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();

    await execute(
      'INSERT INTO sessions (token, userId, expiresAt, createdAt) VALUES (?, ?, ?, ?)',
      [token, user.id, expiresAt, now.toISOString()]
    );

    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
      maxAge: 14 * 24 * 60 * 60 * 1000
    });

    res.json({
      user: {
        id: String(user.id),
        email: String(user.email),
        name: String(user.name),
        role: String(user.role)
      }
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      await execute('DELETE FROM sessions WHERE token = ?', [token]);
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const userRow = await queryGet('SELECT id, passwordHash FROM users WHERE id = ?', [req.user.id]);
    if (!userRow || !verifyPassword(String(currentPassword), userRow.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    await execute('UPDATE users SET passwordHash = ? WHERE id = ?', [
      hashPassword(String(newPassword)),
      req.user.id
    ]);

    // Clear older sessions for this user while keeping the active session logged in
    const cookies = parseCookies(req.headers.cookie);
    const currentToken = cookies[SESSION_COOKIE];
    if (currentToken) {
      await execute('DELETE FROM sessions WHERE userId = ? AND token != ?', [
        req.user.id,
        currentToken
      ]);
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

async function userHasCourseAccess(user, courseId) {
  if (user.role === 'admin') return true;
  const row = await queryGet(
    'SELECT 1 AS ok FROM course_access WHERE userId = ? AND courseId = ?',
    [user.id, courseId]
  );
  return Boolean(row);
}

// Admin User Management endpoints
app.get('/api/users', requireAdmin, async (_req, res, next) => {
  try {
    const users = await queryAll(
      'SELECT id, email, name, role, createdAt FROM users ORDER BY createdAt ASC'
    );
    const accessRows = await queryAll('SELECT userId, courseId FROM course_access');
    const byUser = new Map();
    for (const row of accessRows) {
      const list = byUser.get(row.userId) || [];
      list.push(row.courseId);
      byUser.set(row.userId, list);
    }
    res.json(
      users.map((u) => ({
        ...u,
        assignedCourseIds: byUser.get(u.id) || []
      }))
    );
  } catch (err) {
    next(err);
  }
});

app.post('/api/users', requireAdmin, async (req, res, next) => {
  try {
    const { name, email, password, role = 'learner', courseIds = [] } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Name is required.' });
    }
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'Email is required.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const safeRole = role === 'admin' ? 'admin' : 'learner';
    const normalizedEmail = String(email).trim().toLowerCase();

    const existing = await queryGet('SELECT id FROM users WHERE LOWER(email) = ?', [normalizedEmail]);
    if (existing) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const userId = makeId('user');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO users (id, email, name, passwordHash, role, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, normalizedEmail, String(name).trim(), hashPassword(String(password)), safeRole, now]
    );

    const assignedCourseIds = [];
    if (Array.isArray(courseIds) && courseIds.length > 0) {
      const validCourses = await queryAll('SELECT id FROM courses');
      const validSet = new Set(validCourses.map((c) => c.id));
      for (const cid of courseIds) {
        if (typeof cid === 'string' && validSet.has(cid) && !assignedCourseIds.includes(cid)) {
          await execute(
            'INSERT OR IGNORE INTO course_access (userId, courseId, assignedAt) VALUES (?, ?, ?)',
            [userId, cid, now]
          );
          assignedCourseIds.push(cid);
        }
      }
    }

    const created = await queryGet(
      'SELECT id, email, name, role, createdAt FROM users WHERE id = ?',
      [userId]
    );
    res.status(201).json({ ...created, assignedCourseIds });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/users/:userId', requireAdmin, async (req, res, next) => {
  try {
    const existing = await queryGet('SELECT id, email, name, role FROM users WHERE id = ?', [
      req.params.userId
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { name, role, password } = req.body || {};
    const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
    const nextRole = role === 'admin' || role === 'learner' ? role : existing.role;

    if (existing.id === req.user.id && nextRole !== 'admin') {
      return res.status(400).json({ error: 'You cannot remove your own admin role.' });
    }

    await execute('UPDATE users SET name = ?, role = ? WHERE id = ?', [
      nextName,
      nextRole,
      existing.id
    ]);

    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      await execute('UPDATE users SET passwordHash = ? WHERE id = ?', [
        hashPassword(password),
        existing.id
      ]);
      if (existing.id !== req.user.id) {
        await execute('DELETE FROM sessions WHERE userId = ?', [existing.id]);
      }
    }

    const accessRows = await queryAll('SELECT courseId FROM course_access WHERE userId = ?', [
      existing.id
    ]);
    const updated = await queryGet(
      'SELECT id, email, name, role, createdAt FROM users WHERE id = ?',
      [existing.id]
    );
    res.json({ ...updated, assignedCourseIds: accessRows.map((r) => r.courseId) });
  } catch (err) {
    next(err);
  }
});

app.put('/api/users/:userId/courses', requireAdmin, async (req, res, next) => {
  try {
    const existing = await queryGet('SELECT id, email, name, role, createdAt FROM users WHERE id = ?', [
      req.params.userId
    ]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const courseIds = Array.isArray(req.body?.courseIds) ? req.body.courseIds : [];
    const validCourses = await queryAll('SELECT id FROM courses');
    const validSet = new Set(validCourses.map((c) => c.id));
    const uniqueValid = [...new Set(courseIds.filter((cid) => typeof cid === 'string' && validSet.has(cid)))];

    await execute('DELETE FROM course_access WHERE userId = ?', [existing.id]);
    const now = new Date().toISOString();
    for (const cid of uniqueValid) {
      await execute('INSERT INTO course_access (userId, courseId, assignedAt) VALUES (?, ?, ?)', [
        existing.id,
        cid,
        now
      ]);
    }

    res.json({ ...existing, assignedCourseIds: uniqueValid });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/users/:userId', requireAdmin, async (req, res, next) => {
  try {
    if (req.params.userId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account.' });
    }
    const info = await execute('DELETE FROM users WHERE id = ?', [req.params.userId]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Courses endpoints
app.get('/api/courses', requireAuth, async (req, res, next) => {
  try {
    const rows =
      req.user.role === 'admin'
        ? await queryAll('SELECT * FROM courses ORDER BY sortOrder ASC, createdAt DESC')
        : await queryAll(
            `
              SELECT c.*
              FROM courses c
              INNER JOIN course_access ca ON ca.courseId = c.id
              WHERE ca.userId = ?
              ORDER BY c.sortOrder ASC, c.createdAt DESC
            `,
            [req.user.id]
          );

    const accessCounts = new Map();
    if (req.user.role === 'admin') {
      const counts = await queryAll(
        `
          SELECT ca.courseId, COUNT(*) AS cnt
          FROM course_access ca
          INNER JOIN users u ON u.id = ca.userId
          WHERE u.role = 'learner'
          GROUP BY ca.courseId
        `
      );
      for (const row of counts) {
        accessCounts.set(row.courseId, Number(row.cnt || 0));
      }
    }

    const summaries = await Promise.all(
      rows.map(async (course) => {
        const payload = await buildCoursePayload(course, req.user.id);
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
          stats: payload.stats,
          ...(req.user.role === 'admin'
            ? { assignedLearnerCount: accessCounts.get(payload.id) || 0 }
            : {})
        };
      })
    );
    res.json(summaries);
  } catch (err) {
    next(err);
  }
});

app.get('/api/courses/:courseId/access', requireAdmin, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    const rows = await queryAll('SELECT userId FROM course_access WHERE courseId = ?', [course.id]);
    res.json({
      courseId: course.id,
      assignedUserIds: rows.map((r) => r.userId)
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/courses/:courseId/access', requireAdmin, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    const userIds = Array.isArray(req.body?.userIds) ? req.body.userIds : [];
    const validUsers = await queryAll("SELECT id FROM users WHERE role = 'learner'");
    const validSet = new Set(validUsers.map((u) => u.id));
    const uniqueValid = [...new Set(userIds.filter((uid) => typeof uid === 'string' && validSet.has(uid)))];

    await execute('DELETE FROM course_access WHERE courseId = ?', [course.id]);
    const now = new Date().toISOString();
    for (const uid of uniqueValid) {
      await execute('INSERT INTO course_access (userId, courseId, assignedAt) VALUES (?, ?, ?)', [
        uid,
        course.id,
        now
      ]);
    }

    res.json({
      courseId: course.id,
      assignedUserIds: uniqueValid
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/courses', requireAdmin, async (req, res, next) => {
  try {
    const {
      title,
      subtitle = '',
      description = '',
      category = 'General',
      coverImage = ''
    } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Course title is required.' });
    }

    const now = new Date().toISOString();
    const courseId = makeId('course');
    const maxOrder = await queryGet('SELECT COALESCE(MAX(sortOrder), -1) AS m FROM courses');
    const sortOrder = Number(maxOrder?.m ?? -1) + 1;

    await execute(
      `
      INSERT INTO courses (id, title, subtitle, description, category, coverImage, sortOrder, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        courseId,
        title.trim(),
        String(subtitle).trim(),
        String(description).trim(),
        String(category).trim() || 'General',
        String(coverImage).trim(),
        sortOrder,
        now,
        now
      ]
    );

    const moduleId = makeId('mod');
    await execute(
      `
      INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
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
      ]
    );

    const created = await queryGet('SELECT * FROM courses WHERE id = ?', [courseId]);
    res.status(201).json(await buildCoursePayload(created, req.user.id));
  } catch (err) {
    next(err);
  }
});

// Export all courses as portable JSON backup (admin only)
app.get('/api/courses/export', requireAdmin, async (_req, res, next) => {
  try {
    const rows = await queryAll('SELECT * FROM courses ORDER BY sortOrder ASC, createdAt DESC');
    const courses = await Promise.all(rows.map((row) => serializeCourseForBackup(row)));
    res.json({
      format: 'course-studio-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      courses
    });
  } catch (err) {
    next(err);
  }
});

// Import one or more courses from a backup JSON payload (admin only)
app.post('/api/courses/import', requireAdmin, async (req, res, next) => {
  try {
    const rawBody = req.body?.backup ?? req.body;
    const rawCourses = Array.isArray(rawBody?.courses)
      ? rawBody.courses
      : rawBody && typeof rawBody.title === 'string'
        ? [rawBody]
        : null;

    if (!rawCourses || rawCourses.length === 0) {
      return res
        .status(400)
        .json({ error: 'Backup file must contain at least one course with a title.' });
    }

    const maxOrder = await queryGet('SELECT COALESCE(MAX(sortOrder), -1) AS m FROM courses');
    let nextSortOrder = Number(maxOrder?.m ?? -1) + 1;
    const importedSummaries = [];

    for (const item of rawCourses) {
      if (!item || typeof item !== 'object' || typeof item.title !== 'string' || !item.title.trim()) {
        continue;
      }

      const now = new Date().toISOString();
      const courseId = makeId('course');
      await execute(
        `
        INSERT INTO courses (id, title, subtitle, description, category, coverImage, sortOrder, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          courseId,
          item.title.trim(),
          typeof item.subtitle === 'string' ? item.subtitle.trim() : '',
          typeof item.description === 'string' ? item.description.trim() : '',
          typeof item.category === 'string' && item.category.trim()
            ? item.category.trim()
            : 'General',
          typeof item.coverImage === 'string' ? item.coverImage.trim() : '',
          nextSortOrder++,
          now,
          now
        ]
      );

      const modules = Array.isArray(item.modules) ? item.modules : [];
      for (let mIdx = 0; mIdx < modules.length; mIdx += 1) {
        const mod = modules[mIdx];
        if (!mod || typeof mod !== 'object') continue;
        const moduleId = makeId('mod');
        const modTitle =
          typeof mod.title === 'string' && mod.title.trim() ? mod.title.trim() : `Module ${mIdx + 1}`;
        const modBlocks = normalizeImportedBlocks(mod.blocks);

        await execute(
          `
          INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
          [
            moduleId,
            courseId,
            modTitle,
            typeof mod.bannerImage === 'string' ? mod.bannerImage.trim() : '',
            JSON.stringify(modBlocks),
            mIdx,
            now,
            now
          ]
        );

        const lessons = Array.isArray(mod.lessons) ? mod.lessons : [];
        for (let lIdx = 0; lIdx < lessons.length; lIdx += 1) {
          const les = lessons[lIdx];
          if (!les || typeof les !== 'object') continue;
          const lessonId = makeId('les');
          const lesTitle =
            typeof les.title === 'string' && les.title.trim()
              ? les.title.trim()
              : `Lesson ${lIdx + 1}`;
          const lesBlocks = normalizeImportedBlocks(les.blocks);

          await execute(
            `
            INSERT INTO lessons (id, moduleId, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
            [
              lessonId,
              moduleId,
              courseId,
              lesTitle,
              typeof les.bannerImage === 'string' ? les.bannerImage.trim() : '',
              JSON.stringify(lesBlocks),
              lIdx,
              now,
              now
            ]
          );
        }
      }

      const created = await queryGet('SELECT * FROM courses WHERE id = ?', [courseId]);
      const payload = await buildCoursePayload(created, req.user.id);
      importedSummaries.push({
        id: payload.id,
        title: payload.title,
        subtitle: payload.subtitle,
        description: payload.description,
        category: payload.category,
        coverImage: payload.coverImage,
        sortOrder: payload.sortOrder,
        createdAt: payload.createdAt,
        updatedAt: payload.updatedAt,
        stats: payload.stats,
        assignedLearnerCount: 0
      });
    }

    if (importedSummaries.length === 0) {
      return res.status(400).json({ error: 'No valid courses were found in the backup file.' });
    }

    res.status(201).json({
      importedCount: importedSummaries.length,
      courses: importedSummaries
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/courses/:courseId', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }
    res.json(await buildCoursePayload(course, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.get('/api/courses/:courseId/export', requireAdmin, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    res.json({
      format: 'course-studio-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      courses: [await serializeCourseForBackup(course)]
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/courses/:courseId', requireAdmin, async (req, res, next) => {
  try {
    const existing = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!existing) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const body = req.body || {};
    const title =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
    const subtitle =
      typeof body.subtitle === 'string' ? body.subtitle.trim() : existing.subtitle;
    const description =
      typeof body.description === 'string' ? body.description.trim() : existing.description;
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim()
        : existing.category;
    const coverImage =
      typeof body.coverImage === 'string' ? body.coverImage.trim() : existing.coverImage;
    const now = new Date().toISOString();

    await execute(
      `
      UPDATE courses
      SET title = ?, subtitle = ?, description = ?, category = ?, coverImage = ?, updatedAt = ?
      WHERE id = ?
    `,
      [title, subtitle, description, category, coverImage, now, existing.id]
    );

    const updated = await queryGet('SELECT * FROM courses WHERE id = ?', [existing.id]);
    res.json(await buildCoursePayload(updated, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/courses/:courseId', requireAdmin, async (req, res, next) => {
  try {
    const info = await execute('DELETE FROM courses WHERE id = ?', [req.params.courseId]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Modules endpoints
app.post('/api/courses/:courseId/modules', requireAdmin, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const { title = 'New Module', bannerImage = '', blocks = [] } = req.body || {};
    const now = new Date().toISOString();
    const moduleId = makeId('mod');
    const maxOrder = await queryGet(
      'SELECT COALESCE(MAX(sortOrder), -1) AS m FROM modules WHERE courseId = ?',
      [course.id]
    );
    const sortOrder = Number(maxOrder?.m ?? -1) + 1;

    const initialBlocks =
      Array.isArray(blocks) && blocks.length > 0
        ? blocks
        : [
            {
              id: makeId('blk'),
              type: 'text',
              markdown: `Write content for **${String(title).trim() || 'New Module'}** using Visual Blocks or Markdown.`
            }
          ];

    await execute(
      `
      INSERT INTO modules (id, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        moduleId,
        course.id,
        String(title).trim() || 'New Module',
        String(bannerImage).trim(),
        JSON.stringify(initialBlocks),
        sortOrder,
        now,
        now
      ]
    );

    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, course.id]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [course.id]);
    res.status(201).json({
      createdModuleId: moduleId,
      course: await buildCoursePayload(updatedCourse, req.user.id)
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/modules/:moduleId', requireAdmin, async (req, res, next) => {
  try {
    const mod = await queryGet('SELECT * FROM modules WHERE id = ?', [req.params.moduleId]);
    if (!mod) {
      return res.status(404).json({ error: 'Module not found' });
    }

    const body = req.body || {};
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : mod.title;
    const bannerImage =
      typeof body.bannerImage === 'string' ? body.bannerImage.trim() : mod.bannerImage;
    const blocksJson = Array.isArray(body.blocks) ? JSON.stringify(body.blocks) : mod.blocksJson;
    const sortOrder = typeof body.sortOrder === 'number' ? body.sortOrder : Number(mod.sortOrder);
    const now = new Date().toISOString();

    await execute(
      `
      UPDATE modules
      SET title = ?, bannerImage = ?, blocksJson = ?, sortOrder = ?, updatedAt = ?
      WHERE id = ?
    `,
      [title, bannerImage, blocksJson, sortOrder, now, mod.id]
    );

    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, mod.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [mod.courseId]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/modules/:moduleId', requireAdmin, async (req, res, next) => {
  try {
    const mod = await queryGet('SELECT * FROM modules WHERE id = ?', [req.params.moduleId]);
    if (!mod) {
      return res.status(404).json({ error: 'Module not found' });
    }

    const now = new Date().toISOString();
    await execute('DELETE FROM modules WHERE id = ?', [mod.id]);
    await execute('DELETE FROM progress WHERE courseId = ? AND itemKey = ?', [
      mod.courseId,
      `module:${mod.id}`
    ]);
    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, mod.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [mod.courseId]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.put('/api/courses/:courseId/modules/reorder', requireAdmin, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    for (const [idx, id] of orderedIds.entries()) {
      await execute('UPDATE modules SET sortOrder = ? WHERE id = ? AND courseId = ?', [
        idx,
        id,
        course.id
      ]);
    }
    const now = new Date().toISOString();
    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, course.id]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [course.id]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

// Sub-Lessons endpoints
app.post('/api/modules/:moduleId/lessons', requireAdmin, async (req, res, next) => {
  try {
    const mod = await queryGet('SELECT * FROM modules WHERE id = ?', [req.params.moduleId]);
    if (!mod) {
      return res.status(404).json({ error: 'Module not found' });
    }

    const { title = 'New Lesson', bannerImage = '', blocks = [] } = req.body || {};
    const now = new Date().toISOString();
    const lessonId = makeId('les');
    const maxOrder = await queryGet(
      'SELECT COALESCE(MAX(sortOrder), -1) AS m FROM lessons WHERE moduleId = ?',
      [mod.id]
    );
    const sortOrder = Number(maxOrder?.m ?? -1) + 1;

    const initialBlocks =
      Array.isArray(blocks) && blocks.length > 0
        ? blocks
        : [
            {
              id: makeId('blk'),
              type: 'text',
              markdown: `Start writing **${String(title).trim() || 'New Lesson'}** here.`
            }
          ];

    await execute(
      `
      INSERT INTO lessons (id, moduleId, courseId, title, bannerImage, blocksJson, sortOrder, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        lessonId,
        mod.id,
        mod.courseId,
        String(title).trim() || 'New Lesson',
        String(bannerImage).trim(),
        JSON.stringify(initialBlocks),
        sortOrder,
        now,
        now
      ]
    );

    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, mod.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [mod.courseId]);
    res.status(201).json({
      createdLessonId: lessonId,
      course: await buildCoursePayload(updatedCourse, req.user.id)
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/lessons/:lessonId', requireAdmin, async (req, res, next) => {
  try {
    const lesson = await queryGet('SELECT * FROM lessons WHERE id = ?', [req.params.lessonId]);
    if (!lesson) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    const body = req.body || {};
    const title =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : lesson.title;
    const bannerImage =
      typeof body.bannerImage === 'string' ? body.bannerImage.trim() : lesson.bannerImage;
    const blocksJson = Array.isArray(body.blocks) ? JSON.stringify(body.blocks) : lesson.blocksJson;
    const sortOrder =
      typeof body.sortOrder === 'number' ? body.sortOrder : Number(lesson.sortOrder);
    const now = new Date().toISOString();

    await execute(
      `
      UPDATE lessons
      SET title = ?, bannerImage = ?, blocksJson = ?, sortOrder = ?, updatedAt = ?
      WHERE id = ?
    `,
      [title, bannerImage, blocksJson, sortOrder, now, lesson.id]
    );

    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, lesson.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [lesson.courseId]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/lessons/:lessonId', requireAdmin, async (req, res, next) => {
  try {
    const lesson = await queryGet('SELECT * FROM lessons WHERE id = ?', [req.params.lessonId]);
    if (!lesson) {
      return res.status(404).json({ error: 'Lesson not found' });
    }

    const now = new Date().toISOString();
    await execute('DELETE FROM lessons WHERE id = ?', [lesson.id]);
    await execute('DELETE FROM progress WHERE courseId = ? AND itemKey = ?', [
      lesson.courseId,
      `lesson:${lesson.id}`
    ]);
    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, lesson.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [lesson.courseId]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.put('/api/modules/:moduleId/lessons/reorder', requireAdmin, async (req, res, next) => {
  try {
    const mod = await queryGet('SELECT * FROM modules WHERE id = ?', [req.params.moduleId]);
    if (!mod) {
      return res.status(404).json({ error: 'Module not found' });
    }
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    for (const [idx, id] of orderedIds.entries()) {
      await execute('UPDATE lessons SET sortOrder = ? WHERE id = ? AND moduleId = ?', [
        idx,
        id,
        mod.id
      ]);
    }
    const now = new Date().toISOString();
    await execute('UPDATE courses SET updatedAt = ? WHERE id = ?', [now, mod.courseId]);
    const updatedCourse = await queryGet('SELECT * FROM courses WHERE id = ?', [mod.courseId]);
    res.json(await buildCoursePayload(updatedCourse, req.user.id));
  } catch (err) {
    next(err);
  }
});

// Progress tracking
app.put('/api/courses/:courseId/progress', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }
    const { itemKey, visited, completed } = req.body || {};
    if (!itemKey || typeof itemKey !== 'string') {
      return res.status(400).json({ error: 'itemKey is required' });
    }

    const existing = await queryGet(
      'SELECT visited, completed FROM progress WHERE userId = ? AND courseId = ? AND itemKey = ?',
      [req.user.id, course.id, itemKey]
    );

    const nextVisited =
      typeof visited === 'boolean' ? (visited ? 1 : 0) : Number(existing?.visited ?? 1);
    const nextCompleted =
      typeof completed === 'boolean' ? (completed ? 1 : 0) : Number(existing?.completed ?? 0);
    const now = new Date().toISOString();

    await execute(
      `
      INSERT INTO progress (userId, courseId, itemKey, visited, completed, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(userId, courseId, itemKey) DO UPDATE SET
        visited = excluded.visited,
        completed = excluded.completed,
        updatedAt = excluded.updatedAt
    `,
      [req.user.id, course.id, itemKey, nextVisited, nextCompleted, now]
    );

    res.json(await buildCoursePayload(course, req.user.id));
  } catch (err) {
    next(err);
  }
});

app.post('/api/courses/:courseId/progress/reset', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }
    await execute('DELETE FROM progress WHERE userId = ? AND courseId = ?', [
      req.user.id,
      course.id
    ]);
    res.json(await buildCoursePayload(course, req.user.id));
  } catch (err) {
    next(err);
  }
});

// AI Dictionary lookup powered by Google Gemini API + Turso cache
const GEMINI_DICTIONARY_MODELS = Array.from(
  new Set([
    ...(process.env.GEMINI_MODEL?.trim() ? [process.env.GEMINI_MODEL.trim()] : []),
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-flash-latest'
  ])
);
const aiRateLimiter = new Map();

function checkAiRateLimit(userId) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxPerMinute = 25;
  const timestamps = (aiRateLimiter.get(userId) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxPerMinute) {
    return false;
  }
  timestamps.push(now);
  aiRateLimiter.set(userId, timestamps);
  return true;
}

app.post('/api/ai/dictionary', requireAuth, async (req, res, next) => {
  try {
    const rawWord = typeof req.body?.word === 'string' ? req.body.word.trim() : '';
    const rawContext = typeof req.body?.context === 'string' ? req.body.context.trim() : '';
    const rawLang =
      typeof req.body?.targetLanguage === 'string' && req.body.targetLanguage.trim()
        ? req.body.targetLanguage.trim()
        : 'Tamil';

    if (!rawWord) {
      return res.status(400).json({ error: 'Please select or enter a word to look up.' });
    }
    if (rawWord.length > 120) {
      return res.status(400).json({ error: 'Please select a shorter word or phrase (up to 120 characters).' });
    }

    const word = rawWord.replace(/\s+/g, ' ');
    const targetLanguage = rawLang.slice(0, 40);
    const context = rawContext.replace(/\s+/g, ' ').slice(0, 900);

    const contextHash = crypto
      .createHash('sha256')
      .update(context.toLowerCase())
      .digest('hex')
      .slice(0, 16);
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${word.toLowerCase()}|${targetLanguage.toLowerCase()}|${contextHash}`)
      .digest('hex');

    const cached = await queryGet('SELECT resultJson FROM dictionary_cache WHERE cacheKey = ?', [
      cacheKey
    ]);
    if (cached?.resultJson) {
      try {
        const parsedCached = JSON.parse(cached.resultJson);
        return res.json({ ...parsedCached, targetLanguage, cached: true });
      } catch {
        // Fall through to fresh lookup
      }
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!geminiKey) {
      return res.status(503).json({
        error:
          'AI Dictionary is not configured on this server yet. Add GEMINI_API_KEY to your environment variables.'
      });
    }

    if (!checkAiRateLimit(req.user.id)) {
      return res
        .status(429)
        .json({ error: 'Too many dictionary lookups in a minute. Please wait a moment.' });
    }

    const prompt = [
      'You are a helpful multilingual learning dictionary assistant for an online course platform.',
      `Explain the selected term: ${JSON.stringify(word)}`,
      `Target native language for translation: ${JSON.stringify(targetLanguage)}`,
      context
        ? `Lesson context sentence/paragraph: ${JSON.stringify(context)}`
        : 'Lesson context: (No surrounding sentence provided)',
      '',
      'Return valid JSON ONLY (no markdown fences) with these exact string keys:',
      '- "word": the looked-up word or short phrase (cleaned casing)',
      '- "phonetic": IPA or clear syllable pronunciation guide (e.g. "/ˈlændmɑːrk/")',
      '- "partOfSpeech": grammatical category (e.g. "noun", "verb", "adjective", "phrase")',
      '- "definition": clear, concise 1-2 sentence standard definition in English',
      `- "translation": accurate natural translation into ${targetLanguage} (include Latin transliteration in parentheses if the script is non-Latin)`,
      '- "inContext": 1-2 sentences explaining what this word/phrase specifically means in the given lesson context (or how it is commonly used in learning/accessibility if no context was given)',
      '- "example": one short example sentence using the word naturally'
    ].join('\n');

    let geminiResult = null;
    let lastErrorStatus = 500;
    let lastErrorMessage = 'Gemini API request failed.';

    for (const model of GEMINI_DICTIONARY_MODELS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const apiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.2
              }
            })
          }
        );

        if (!apiRes.ok) {
          lastErrorStatus = apiRes.status;
          const errText = await apiRes.text().catch(() => '');
          try {
            const errJson = JSON.parse(errText);
            lastErrorMessage = errJson?.error?.message || lastErrorMessage;
          } catch {
            if (errText) lastErrorMessage = errText.slice(0, 180);
          }
          if (/api key/i.test(lastErrorMessage)) {
            break;
          }
          if ([400, 404, 410, 429, 500, 502, 503, 504].includes(apiRes.status)) {
            continue;
          }
          break;
        }

        const data = await apiRes.json();
        const parts = Array.isArray(data?.candidates?.[0]?.content?.parts)
          ? data.candidates[0].content.parts
          : [];
        const textPart =
          parts.find((p) => !p?.thought && typeof p?.text === 'string') ||
          parts.find((p) => typeof p?.text === 'string');
        const rawText = textPart?.text || '';
        const cleaned = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned);
        geminiResult = {
          word: typeof parsed.word === 'string' && parsed.word.trim() ? parsed.word.trim() : word,
          phonetic: typeof parsed.phonetic === 'string' ? parsed.phonetic.trim() : '',
          partOfSpeech: typeof parsed.partOfSpeech === 'string' ? parsed.partOfSpeech.trim() : '',
          definition: typeof parsed.definition === 'string' ? parsed.definition.trim() : '',
          translation: typeof parsed.translation === 'string' ? parsed.translation.trim() : '',
          inContext: typeof parsed.inContext === 'string' ? parsed.inContext.trim() : '',
          example: typeof parsed.example === 'string' ? parsed.example.trim() : ''
        };
        break;
      } catch (err) {
        lastErrorMessage = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!geminiResult) {
      return res
        .status(lastErrorStatus >= 400 && lastErrorStatus < 600 ? lastErrorStatus : 502)
        .json({ error: lastErrorMessage });
    }

    await execute(
      `
      INSERT INTO dictionary_cache (cacheKey, word, targetLang, contextHash, resultJson, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(cacheKey) DO UPDATE SET
        resultJson = excluded.resultJson,
        createdAt = excluded.createdAt
    `,
      [
        cacheKey,
        word.toLowerCase(),
        targetLanguage.toLowerCase(),
        contextHash,
        JSON.stringify(geminiResult),
        new Date().toISOString()
      ]
    );

    res.json({ ...geminiResult, targetLanguage, cached: false });
  } catch (err) {
    next(err);
  }
});

// Per-user Highlights & Study Notes
const ALLOWED_HIGHLIGHT_COLORS = new Set(['yellow', 'green', 'blue', 'pink']);

app.get('/api/courses/:courseId/annotations', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }

    const itemKey = typeof req.query.itemKey === 'string' ? req.query.itemKey.trim() : '';
    const rows = itemKey
      ? await queryAll(
          'SELECT * FROM user_annotations WHERE userId = ? AND courseId = ? AND itemKey = ? ORDER BY createdAt ASC',
          [req.user.id, course.id, itemKey]
        )
      : await queryAll(
          'SELECT * FROM user_annotations WHERE userId = ? AND courseId = ? ORDER BY createdAt ASC',
          [req.user.id, course.id]
        );

    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/courses/:courseId/annotations', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }

    const {
      itemKey,
      blockId = '',
      quoteText = '',
      prefixText = '',
      suffixText = '',
      color = 'yellow',
      note = ''
    } = req.body || {};

    if (!itemKey || typeof itemKey !== 'string' || !itemKey.trim()) {
      return res.status(400).json({ error: 'itemKey is required.' });
    }

    const cleanQuote = typeof quoteText === 'string' ? quoteText.trim().slice(0, 1500) : '';
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 4000) : '';
    if (!cleanQuote && !cleanNote) {
      return res.status(400).json({ error: 'Select text to highlight or enter a note.' });
    }

    const cleanColor = ALLOWED_HIGHLIGHT_COLORS.has(color) ? color : 'yellow';
    const id = makeId('ann');
    const now = new Date().toISOString();

    await execute(
      `
      INSERT INTO user_annotations (id, userId, courseId, itemKey, blockId, quoteText, prefixText, suffixText, color, note, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        req.user.id,
        course.id,
        itemKey.trim(),
        typeof blockId === 'string' ? blockId.trim() : '',
        cleanQuote,
        typeof prefixText === 'string' ? prefixText.slice(-40) : '',
        typeof suffixText === 'string' ? suffixText.slice(0, 40) : '',
        cleanColor,
        cleanNote,
        now,
        now
      ]
    );

    const created = await queryGet('SELECT * FROM user_annotations WHERE id = ?', [id]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/annotations/:annotationId', requireAuth, async (req, res, next) => {
  try {
    const existing = await queryGet(
      'SELECT * FROM user_annotations WHERE id = ? AND userId = ?',
      [req.params.annotationId, req.user.id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Annotation not found.' });
    }

    const body = req.body || {};
    const nextColor =
      typeof body.color === 'string' && ALLOWED_HIGHLIGHT_COLORS.has(body.color)
        ? body.color
        : existing.color;
    const nextNote =
      typeof body.note === 'string' ? body.note.trim().slice(0, 4000) : existing.note;

    if (!existing.quoteText && !nextNote) {
      return res.status(400).json({ error: 'Note text cannot be empty.' });
    }

    const now = new Date().toISOString();
    await execute(
      'UPDATE user_annotations SET color = ?, note = ?, updatedAt = ? WHERE id = ? AND userId = ?',
      [nextColor, nextNote, now, existing.id, req.user.id]
    );

    const updated = await queryGet('SELECT * FROM user_annotations WHERE id = ?', [existing.id]);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/annotations/:annotationId', requireAuth, async (req, res, next) => {
  try {
    const info = await execute('DELETE FROM user_annotations WHERE id = ? AND userId = ?', [
      req.params.annotationId,
      req.user.id
    ]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Annotation not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Per-user Saved Dictionary Vocabulary
app.get('/api/courses/:courseId/vocabulary', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }

    const itemKey = typeof req.query.itemKey === 'string' ? req.query.itemKey.trim() : '';
    const rows = itemKey
      ? await queryAll(
          'SELECT * FROM user_vocabulary WHERE userId = ? AND courseId = ? AND itemKey = ? ORDER BY updatedAt DESC',
          [req.user.id, course.id, itemKey]
        )
      : await queryAll(
          'SELECT * FROM user_vocabulary WHERE userId = ? AND courseId = ? ORDER BY updatedAt DESC',
          [req.user.id, course.id]
        );

    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post('/api/courses/:courseId/vocabulary', requireAuth, async (req, res, next) => {
  try {
    const course = await queryGet('SELECT id FROM courses WHERE id = ?', [req.params.courseId]);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    if (!(await userHasCourseAccess(req.user, course.id))) {
      return res.status(403).json({ error: 'You do not have access to this course.' });
    }

    const {
      itemKey = '',
      word = '',
      phonetic = '',
      partOfSpeech = '',
      targetLanguage = 'Tamil',
      translation = '',
      definition = '',
      inContext = '',
      example = '',
      contextQuote = ''
    } = req.body || {};

    const cleanWord = typeof word === 'string' ? word.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
    if (!cleanWord) {
      return res.status(400).json({ error: 'Word is required.' });
    }

    const cleanLang =
      typeof targetLanguage === 'string' && targetLanguage.trim()
        ? targetLanguage.trim().slice(0, 40)
        : 'Tamil';
    const cleanItemKey = typeof itemKey === 'string' ? itemKey.trim().slice(0, 160) : '';
    const cleanPhonetic = typeof phonetic === 'string' ? phonetic.trim().slice(0, 160) : '';
    const cleanPos = typeof partOfSpeech === 'string' ? partOfSpeech.trim().slice(0, 60) : '';
    const cleanTranslation = typeof translation === 'string' ? translation.trim().slice(0, 400) : '';
    const cleanDefinition = typeof definition === 'string' ? definition.trim().slice(0, 2000) : '';
    const cleanInContext = typeof inContext === 'string' ? inContext.trim().slice(0, 2000) : '';
    const cleanExample = typeof example === 'string' ? example.trim().slice(0, 1000) : '';
    const cleanQuote = typeof contextQuote === 'string' ? contextQuote.trim().slice(0, 900) : '';
    const now = new Date().toISOString();

    const existing = await queryGet(
      'SELECT id FROM user_vocabulary WHERE userId = ? AND courseId = ? AND LOWER(word) = ? AND LOWER(targetLanguage) = ?',
      [req.user.id, course.id, cleanWord.toLowerCase(), cleanLang.toLowerCase()]
    );

    if (existing) {
      await execute(
        `
        UPDATE user_vocabulary
        SET itemKey = ?, word = ?, phonetic = ?, partOfSpeech = ?, targetLanguage = ?,
            translation = ?, definition = ?, inContext = ?, example = ?, contextQuote = ?, updatedAt = ?
        WHERE id = ? AND userId = ?
      `,
        [
          cleanItemKey,
          cleanWord,
          cleanPhonetic,
          cleanPos,
          cleanLang,
          cleanTranslation,
          cleanDefinition,
          cleanInContext,
          cleanExample,
          cleanQuote,
          now,
          existing.id,
          req.user.id
        ]
      );
      const updated = await queryGet('SELECT * FROM user_vocabulary WHERE id = ?', [existing.id]);
      return res.status(200).json(updated);
    }

    const id = makeId('voc');
    await execute(
      `
      INSERT INTO user_vocabulary (
        id, userId, courseId, itemKey, word, phonetic, partOfSpeech, targetLanguage,
        translation, definition, inContext, example, contextQuote, createdAt, updatedAt
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        req.user.id,
        course.id,
        cleanItemKey,
        cleanWord,
        cleanPhonetic,
        cleanPos,
        cleanLang,
        cleanTranslation,
        cleanDefinition,
        cleanInContext,
        cleanExample,
        cleanQuote,
        now,
        now
      ]
    );

    const created = await queryGet('SELECT * FROM user_vocabulary WHERE id = ?', [id]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/vocabulary/:vocabId', requireAuth, async (req, res, next) => {
  try {
    const info = await execute('DELETE FROM user_vocabulary WHERE id = ? AND userId = ?', [
      req.params.vocabId,
      req.user.id
    ]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Saved word not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function uploadBufferToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: 'auto', folder: 'course-studio', use_filename: true },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });
}

function makeUploadFilename(originalName) {
  const ext = path.extname(originalName || '').slice(0, 16);
  const base =
    path
      .basename(originalName || 'file', ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'file';
  return `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`;
}

// Signed upload config for direct Cloudinary upload or local fallback
app.post('/api/upload/sign', requireAdmin, (_req, res) => {
  if (!useCloudinary) {
    return res.json({ mode: 'local' });
  }
  const timestamp = Math.round(Date.now() / 1000);
  const folder = 'course-studio';
  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    cloudinaryApiSecret
  );
  res.json({
    mode: 'cloudinary',
    cloudName: cloudinaryCloudName,
    apiKey: cloudinaryApiKey,
    timestamp,
    signature,
    folder
  });
});

// File upload endpoint (multipart/form-data)
app.post('/api/upload', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    if (useCloudinary) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer);
      return res.status(201).json({
        url: uploaded.secure_url,
        fileName: req.file.originalname,
        fileSize: req.file.size,
        mimeType: req.file.mimetype
      });
    }
    res.status(201).json({
      url: `/uploads/${req.file.filename}`,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype
    });
  } catch (err) {
    next(err);
  }
});

// JSON base64 upload fallback (works when proxies/WAFs block multipart/form-data)
app.post('/api/upload-base64', requireAdmin, async (req, res, next) => {
  try {
    const { fileName = 'upload.bin', mimeType = 'application/octet-stream', dataBase64 } =
      req.body || {};
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      return res.status(400).json({ error: 'File data is required.' });
    }

    const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() : dataBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Uploaded file is empty.' });
    }

    if (useCloudinary) {
      const uploaded = await uploadBufferToCloudinary(buffer);
      return res.status(201).json({
        url: uploaded.secure_url,
        fileName: String(fileName),
        fileSize: buffer.length,
        mimeType: String(mimeType)
      });
    }

    fs.mkdirSync(uploadsDir, { recursive: true });
    const savedName = makeUploadFilename(String(fileName));
    fs.writeFileSync(path.join(uploadsDir, savedName), buffer);
    res.status(201).json({
      url: `/uploads/${savedName}`,
      fileName: String(fileName),
      fileSize: buffer.length,
      mimeType: String(mimeType)
    });
  } catch (err) {
    next(err);
  }
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error('API error:', err);
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String(err.message)
        : 'Internal server error';
  res.status(500).json({ error: message });
});

// Android Digital Asset Links (TWA verification)
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const envFingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const envPackage = process.env.ANDROID_PACKAGE_NAME?.trim() || 'com.ragavendra.coursestudio';

  if (envFingerprints.length > 0) {
    return res.set('Cache-Control', 'public, max-age=300').json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: envPackage,
          sha256_cert_fingerprints: envFingerprints
        }
      }
    ]);
  }

  const candidatePaths = [
    path.join(distDir, '.well-known', 'assetlinks.json'),
    path.resolve(process.cwd(), 'public', '.well-known', 'assetlinks.json')
  ];
  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      return res
        .set('Cache-Control', 'public, max-age=300')
        .type('application/json')
        .sendFile(filePath, { dotfiles: 'allow' });
    }
  }

  return res.status(404).json({ error: 'assetlinks.json not configured' });
});

// Serve built frontend in production
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { dotfiles: 'allow' }));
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

initDb()
  .then(() => {
    app.listen(port, host, () => {
      console.log(`Course Portal server listening at http://localhost:${port}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
