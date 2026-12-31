import JSZip from 'jszip';
import { api } from '../api';
import type { CourseBackupItem, CourseBackupPayload, CourseDetail, LessonBlock } from '../types';
import { blocksToMarkdown } from './markdownBlocks';

export interface AssetManifestEntry {
  url: string;
  archivePath: string;
  mimeType: string;
  size: number;
}

export interface ZipExportResult {
  assetCount: number;
  skippedAssets: Array<{ url: string; reason: string }>;
}

export interface ParsedBackupUpload {
  backup: CourseBackupPayload;
  zipAssets: Map<string, { file: File; originalUrl: string; mimeType: string }>;
  hasManifest: boolean;
}

export function slugifyFilename(value: string): string {
  const clean = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || 'course';
}

function formatDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function courseDetailToBackupItem(course: CourseDetail): CourseBackupItem {
  return {
    title: course.title,
    subtitle: course.subtitle,
    description: course.description,
    category: course.category,
    coverImage: course.coverImage,
    sortOrder: course.sortOrder,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
    modules: course.modules.map((mod) => ({
      title: mod.title,
      bannerImage: mod.bannerImage,
      sortOrder: mod.sortOrder,
      blocks: mod.blocks,
      lessons: mod.lessons.map((les) => ({
        title: les.title,
        bannerImage: les.bannerImage,
        sortOrder: les.sortOrder,
        blocks: les.blocks
      }))
    }))
  };
}

export function courseToMarkdown(course: CourseBackupItem | CourseDetail): string {
  const headerParts: string[] = [`# ${course.title}`];
  if (course.subtitle) {
    headerParts.push(`> ${course.subtitle}`);
  }
  if (course.category) {
    headerParts.push(`**Category:** ${course.category}`);
  }
  if (course.description) {
    headerParts.push(course.description);
  }
  if (course.coverImage) {
    headerParts.push(`![Course cover: ${course.title}](${course.coverImage})`);
  }

  const sections = course.modules.map((mod) => {
    const modParts: string[] = [`## ${mod.title}`];
    if (mod.bannerImage) {
      modParts.push(`![Module banner: ${mod.title}](${mod.bannerImage})`);
    }
    const modBody = blocksToMarkdown(mod.blocks);
    if (modBody) {
      modParts.push(modBody);
    }

    const lessonParts = mod.lessons
      .map((les) => {
        const lesHeader: string[] = [`### ${les.title}`];
        if (les.bannerImage) {
          lesHeader.push(`![Lesson banner: ${les.title}](${les.bannerImage})`);
        }
        const lesBody = blocksToMarkdown(les.blocks);
        if (lesBody) {
          lesHeader.push(lesBody);
        }
        return lesHeader.join('\n\n');
      })
      .filter(Boolean);

    if (lessonParts.length > 0) {
      modParts.push(lessonParts.join('\n\n'));
    }

    return modParts.join('\n\n');
  });

  const body = sections.length > 0 ? `\n\n---\n\n${sections.join('\n\n---\n\n')}` : '';
  return `${headerParts.join('\n\n')}${body}\n`;
}

export function downloadMarkdownForCourse(course: CourseBackupItem | CourseDetail): void {
  const doc = courseToMarkdown(course);
  const blob = new Blob([doc], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFilename(course.title)}.md`);
}

export function downloadJsonBackup(payload: CourseBackupPayload, filename?: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const defaultName =
    payload.courses.length === 1
      ? `${slugifyFilename(payload.courses[0].title)}-backup-${formatDateStamp()}.json`
      : `course-studio-backup-${formatDateStamp()}.json`;
  triggerBlobDownload(blob, filename || defaultName);
}

export async function downloadMarkdownZip(
  payload: CourseBackupPayload,
  filename?: string
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  payload.courses.forEach((course, idx) => {
    let base = `${String(idx + 1).padStart(2, '0')}-${slugifyFilename(course.title)}`;
    while (usedNames.has(base)) {
      base = `${base}-copy`;
    }
    usedNames.add(base);
    zip.file(`${base}.md`, courseToMarkdown(course));
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, filename || `course-studio-markdown-${formatDateStamp()}.zip`);
}

function isEmbeddableStreamUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be|vimeo\.com)/i.test(url);
}

function extractInlineMarkdownUrls(markdown: string): string[] {
  const urls: string[] = [];
  const regex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    if (match[1]) urls.push(match[1]);
  }
  return urls;
}

function collectUrlsFromBlocks(blocks: LessonBlock[], urls: Set<string>): void {
  for (const blk of blocks) {
    if (blk.type === 'image' && blk.url) {
      urls.add(blk.url);
    } else if (blk.type === 'file' && blk.url) {
      urls.add(blk.url);
    } else if (blk.type === 'video' && blk.url && !isEmbeddableStreamUrl(blk.url)) {
      urls.add(blk.url);
    } else if (blk.type === 'interactive' && blk.imageUrl) {
      urls.add(blk.imageUrl);
    } else if (blk.type === 'text' || blk.type === 'callout') {
      for (const inlineUrl of extractInlineMarkdownUrls(blk.markdown || '')) {
        urls.add(inlineUrl);
      }
    }
  }
}

export function collectBackupAssetUrls(courses: CourseBackupItem[]): string[] {
  const urls = new Set<string>();
  for (const course of courses) {
    if (course.coverImage) urls.add(course.coverImage);
    for (const mod of course.modules || []) {
      if (mod.bannerImage) urls.add(mod.bannerImage);
      collectUrlsFromBlocks(mod.blocks || [], urls);
      for (const les of mod.lessons || []) {
        if (les.bannerImage) urls.add(les.bannerImage);
        collectUrlsFromBlocks(les.blocks || [], urls);
      }
    }
  }
  return [...urls].filter((u) => {
    const trimmed = u.trim();
    return Boolean(trimmed) && !trimmed.startsWith('data:');
  });
}

function guessExtensionFromMime(mime: string): string {
  const clean = mime.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'application/pdf': '.pdf',
    'text/markdown': '.md',
    'text/vtt': '.vtt',
    'text/plain': '.txt',
    'application/zip': '.zip'
  };
  return map[clean] || '';
}

function makeArchiveAssetFilename(
  rawUrl: string,
  mimeType: string,
  usedNames: Set<string>,
  index: number
): string {
  let baseName = '';
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    const segment = parsed.pathname.split('/').filter(Boolean).pop() || '';
    baseName = decodeURIComponent(segment);
  } catch {
    baseName = '';
  }

  const sanitized = baseName
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);

  let candidate = sanitized || `asset-${index + 1}`;
  if (!/\.[a-zA-Z0-9]{2,6}$/.test(candidate)) {
    candidate += guessExtensionFromMime(mimeType);
  }

  let finalName = candidate;
  let counter = 2;
  while (usedNames.has(finalName.toLowerCase())) {
    const dot = candidate.lastIndexOf('.');
    finalName =
      dot > 0
        ? `${candidate.slice(0, dot)}-${counter}${candidate.slice(dot)}`
        : `${candidate}-${counter}`;
    counter += 1;
  }
  usedNames.add(finalName.toLowerCase());
  return finalName;
}

export async function downloadFullArchiveZip(
  payload: CourseBackupPayload,
  options?: {
    filename?: string;
    onProgress?: (done: number, total: number, label: string) => void;
  }
): Promise<ZipExportResult> {
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(payload, null, 2));

  const mdFolder = zip.folder('markdown');
  const usedMdNames = new Set<string>();
  payload.courses.forEach((course, idx) => {
    let base = `${String(idx + 1).padStart(2, '0')}-${slugifyFilename(course.title)}`;
    while (usedMdNames.has(base)) {
      base = `${base}-copy`;
    }
    usedMdNames.add(base);
    mdFolder?.file(`${base}.md`, courseToMarkdown(course));
  });

  const assetUrls = collectBackupAssetUrls(payload.courses);
  const assetsFolder = zip.folder('assets');
  const usedAssetNames = new Set<string>();
  const manifest: AssetManifestEntry[] = [];
  const skippedAssets: Array<{ url: string; reason: string }> = [];

  for (let i = 0; i < assetUrls.length; i += 1) {
    const url = assetUrls[i];
    options?.onProgress?.(i, assetUrls.length, `Downloading media (${i + 1}/${assetUrls.length})...`);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        skippedAssets.push({ url, reason: `HTTP ${res.status}` });
        continue;
      }
      const blob = await res.blob();
      const fileName = makeArchiveAssetFilename(url, blob.type || '', usedAssetNames, i);
      const archivePath = `assets/${fileName}`;
      assetsFolder?.file(fileName, blob);
      manifest.push({
        url,
        archivePath,
        mimeType: blob.type || 'application/octet-stream',
        size: blob.size
      });
    } catch (err) {
      skippedAssets.push({
        url,
        reason: err instanceof Error ? err.message : 'Network or CORS error'
      });
    } finally {
      window.clearTimeout(timer);
    }
  }

  zip.file('assets-manifest.json', JSON.stringify(manifest, null, 2));
  zip.file(
    'README.txt',
    [
      'Course Studio Backup Archive',
      `Exported: ${payload.exportedAt}`,
      `Courses: ${payload.courses.length}`,
      `Archived media files: ${manifest.length}`,
      `Skipped media URLs: ${skippedAssets.length}`,
      '',
      'How to restore:',
      '1. Sign in as Admin on any Course Studio server.',
      '2. Open your User menu -> Backup & Restore -> Import Course Backup.',
      '3. Select either this .zip file or backup.json inside it.',
      ...(skippedAssets.length > 0
        ? [
            '',
            'Skipped assets (still referenced by URL in backup.json):',
            ...skippedAssets.map((s) => `- ${s.url} (${s.reason})`)
          ]
        : [])
    ].join('\n')
  );

  options?.onProgress?.(assetUrls.length, assetUrls.length, 'Packaging ZIP archive...');
  const blob = await zip.generateAsync({ type: 'blob' });
  const defaultName =
    payload.courses.length === 1
      ? `${slugifyFilename(payload.courses[0].title)}-archive-${formatDateStamp()}.zip`
      : `course-studio-archive-${formatDateStamp()}.zip`;
  triggerBlobDownload(blob, options?.filename || defaultName);

  return {
    assetCount: manifest.length,
    skippedAssets
  };
}

function normalizeBackupObject(raw: unknown): CourseBackupPayload {
  const obj = raw as Record<string, unknown> | null;
  if (!obj || typeof obj !== 'object') {
    throw new Error('Invalid backup file format.');
  }

  let courses: CourseBackupItem[] = [];
  if (Array.isArray(obj.courses)) {
    courses = obj.courses.filter(
      (c): c is CourseBackupItem =>
        Boolean(c && typeof c === 'object' && typeof (c as CourseBackupItem).title === 'string')
    );
  } else if (typeof obj.title === 'string') {
    courses = [obj as unknown as CourseBackupItem];
  }

  if (courses.length === 0) {
    throw new Error('No courses were found inside the backup file.');
  }

  return {
    format: 'course-studio-backup',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    courses
  };
}

export async function parseBackupUpload(file: File): Promise<ParsedBackupUpload> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
    const zip = await JSZip.loadAsync(file);
    const backupEntry =
      zip.file('backup.json') ||
      Object.values(zip.files).find(
        (entry) =>
          !entry.dir &&
          entry.name.toLowerCase().endsWith('.json') &&
          !entry.name.toLowerCase().endsWith('assets-manifest.json')
      );

    if (!backupEntry) {
      throw new Error('Could not find backup.json inside this ZIP archive.');
    }

    const parsedJson = JSON.parse(await backupEntry.async('string')) as unknown;
    const backup = normalizeBackupObject(parsedJson);
    const zipAssets = new Map<string, { file: File; originalUrl: string; mimeType: string }>();

    const manifestEntry = zip.file('assets-manifest.json');
    if (manifestEntry) {
      try {
        const manifest = JSON.parse(await manifestEntry.async('string')) as AssetManifestEntry[];
        if (Array.isArray(manifest)) {
          for (const item of manifest) {
            if (!item?.url || !item?.archivePath) continue;
            const fileEntry = zip.file(item.archivePath);
            if (!fileEntry) continue;
            const blob = await fileEntry.async('blob');
            const name = item.archivePath.split('/').pop() || 'asset.bin';
            const mimeType = item.mimeType || blob.type || 'application/octet-stream';
            zipAssets.set(item.url, {
              originalUrl: item.url,
              mimeType,
              file: new File([blob], name, { type: mimeType })
            });
          }
        }
      } catch {
        // Ignore malformed optional manifest
      }
    }

    return {
      backup,
      zipAssets,
      hasManifest: Boolean(manifestEntry)
    };
  }

  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  return {
    backup: normalizeBackupObject(parsed),
    zipAssets: new Map(),
    hasManifest: false
  };
}

function replaceUrlInMarkdown(markdown: string, urlMap: Map<string, string>): string {
  let updated = markdown;
  for (const [oldUrl, newUrl] of urlMap.entries()) {
    if (updated.includes(oldUrl)) {
      updated = updated.split(oldUrl).join(newUrl);
    }
  }
  return updated;
}

function rewriteBlocksUrls(blocks: LessonBlock[], urlMap: Map<string, string>): LessonBlock[] {
  return blocks.map((blk) => {
    if (blk.type === 'image' || blk.type === 'video' || blk.type === 'file') {
      const mapped = urlMap.get(blk.url);
      return mapped ? { ...blk, url: mapped } : blk;
    }
    if (blk.type === 'interactive' && blk.imageUrl) {
      const mapped = urlMap.get(blk.imageUrl);
      return mapped ? { ...blk, imageUrl: mapped } : blk;
    }
    if (blk.type === 'text' || blk.type === 'callout') {
      return { ...blk, markdown: replaceUrlInMarkdown(blk.markdown, urlMap) };
    }
    return blk;
  });
}

export async function reuploadZipAssetsIntoBackup(
  backup: CourseBackupPayload,
  zipAssets: Map<string, { file: File; originalUrl: string; mimeType: string }>,
  mode: 'none' | 'relative-only' | 'all',
  onProgress?: (done: number, total: number, label: string) => void
): Promise<{ backup: CourseBackupPayload; uploadedCount: number }> {
  if (mode === 'none' || zipAssets.size === 0) {
    return { backup, uploadedCount: 0 };
  }

  const targets = [...zipAssets.values()].filter((asset) => {
    if (mode === 'all') return true;
    return asset.originalUrl.startsWith('/uploads/') || asset.originalUrl.startsWith('/seed/');
  });

  if (targets.length === 0) {
    return { backup, uploadedCount: 0 };
  }

  const urlMap = new Map<string, string>();
  for (let i = 0; i < targets.length; i += 1) {
    const asset = targets[i];
    onProgress?.(i, targets.length, `Restoring media (${i + 1}/${targets.length})...`);
    const uploaded = await api.uploadFile(asset.file);
    urlMap.set(asset.originalUrl, uploaded.url);
  }

  const updatedCourses: CourseBackupItem[] = backup.courses.map((course) => ({
    ...course,
    coverImage: urlMap.get(course.coverImage) || course.coverImage,
    modules: course.modules.map((mod) => ({
      ...mod,
      bannerImage: urlMap.get(mod.bannerImage) || mod.bannerImage,
      blocks: rewriteBlocksUrls(mod.blocks || [], urlMap),
      lessons: mod.lessons.map((les) => ({
        ...les,
        bannerImage: urlMap.get(les.bannerImage) || les.bannerImage,
        blocks: rewriteBlocksUrls(les.blocks || [], urlMap)
      }))
    }))
  }));

  return {
    backup: {
      ...backup,
      courses: updatedCourses
    },
    uploadedCount: urlMap.size
  };
}
