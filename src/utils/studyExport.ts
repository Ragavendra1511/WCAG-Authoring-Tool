import type { SavedWord, UserAnnotation } from '../types';

function slugifyTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'course';
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string): string {
  const raw = String(value || '');
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateLabel(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

interface GroupedAnnotationSection {
  itemKey: string;
  label: string;
  items: UserAnnotation[];
}

export function groupAnnotationsByLesson(
  annotations: UserAnnotation[],
  itemLabelsByKey: Record<string, string>
): GroupedAnnotationSection[] {
  const orderedKeys = Object.keys(itemLabelsByKey);
  const map = new Map<string, UserAnnotation[]>();

  for (const ann of annotations) {
    const bucket = map.get(ann.itemKey) || [];
    bucket.push(ann);
    map.set(ann.itemKey, bucket);
  }

  const sections: GroupedAnnotationSection[] = [];
  for (const key of orderedKeys) {
    const items = map.get(key);
    if (items && items.length > 0) {
      sections.push({ itemKey: key, label: itemLabelsByKey[key] || key, items });
      map.delete(key);
    }
  }
  for (const [key, items] of map.entries()) {
    sections.push({ itemKey: key, label: itemLabelsByKey[key] || key, items });
  }
  return sections;
}

function buildNotesMarkdownBody(
  annotations: UserAnnotation[],
  itemLabelsByKey: Record<string, string>
): string[] {
  const lines: string[] = [];
  const sections = groupAnnotationsByLesson(annotations, itemLabelsByKey);

  for (const section of sections) {
    lines.push(`## ${section.label}`, '');
    for (const ann of section.items) {
      const dateLabel = formatDateLabel(ann.updatedAt || ann.createdAt);
      const badge = ann.quoteText
        ? `${ann.color.charAt(0).toUpperCase() + ann.color.slice(1)} Highlight`
        : 'Study Note';
      lines.push(`### ${badge}${dateLabel ? ` (${dateLabel})` : ''}`);
      if (ann.quoteText) {
        lines.push(`> ${ann.quoteText.replace(/\n+/g, '\n> ')}`);
      }
      if (ann.note) {
        if (ann.quoteText) lines.push('');
        lines.push(ann.note);
      }
      lines.push('');
    }
  }
  return lines;
}

function buildVocabularyMarkdownBody(
  words: SavedWord[],
  itemLabelsByKey: Record<string, string>
): string[] {
  const lines: string[] = [];
  for (const w of words) {
    const meta: string[] = [];
    if (w.partOfSpeech) meta.push(`*${w.partOfSpeech}*`);
    if (w.phonetic) meta.push(`\`${w.phonetic}\``);
    const metaSuffix = meta.length > 0 ? ` — ${meta.join(' · ')}` : '';
    lines.push(`### ${w.word}${metaSuffix}`);

    const lessonLabel = w.itemKey ? itemLabelsByKey[w.itemKey] || w.itemKey : '';
    if (w.translation) {
      lines.push(`- **Translation (${w.targetLanguage}):** ${w.translation}`);
    }
    if (w.definition) {
      lines.push(`- **Definition:** ${w.definition}`);
    }
    if (w.inContext) {
      lines.push(`- **In Context:** ${w.inContext}`);
    }
    if (w.example) {
      lines.push(`- **Example:** "${w.example}"`);
    }
    if (lessonLabel) {
      lines.push(`- **Lesson:** ${lessonLabel}`);
    }
    lines.push('');
  }
  return lines;
}

export function exportNotesMarkdown(
  courseTitle: string,
  annotations: UserAnnotation[],
  itemLabelsByKey: Record<string, string>
): void {
  const lines = [
    `# Study Notes & Highlights — ${courseTitle}`,
    `*Exported ${new Date().toLocaleDateString()}*`,
    '',
    ...buildNotesMarkdownBody(annotations, itemLabelsByKey)
  ];
  downloadTextFile(
    `${slugifyTitle(courseTitle)}-notes.md`,
    lines.join('\n'),
    'text/markdown;charset=utf-8'
  );
}

export function exportNotesCsv(
  courseTitle: string,
  annotations: UserAnnotation[],
  itemLabelsByKey: Record<string, string>
): void {
  const header = ['Lesson', 'Type', 'Highlight Color', 'Highlighted Text', 'Note', 'Updated At'];
  const rows = [header.map(escapeCsvCell).join(',')];

  for (const section of groupAnnotationsByLesson(annotations, itemLabelsByKey)) {
    for (const ann of section.items) {
      rows.push(
        [
          section.label,
          ann.quoteText ? 'Highlight' : 'Note',
          ann.quoteText ? ann.color : '',
          ann.quoteText,
          ann.note,
          ann.updatedAt || ann.createdAt
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  downloadTextFile(
    `${slugifyTitle(courseTitle)}-notes.csv`,
    `\uFEFF${rows.join('\r\n')}`,
    'text/csv;charset=utf-8'
  );
}

export function exportVocabularyMarkdown(
  courseTitle: string,
  words: SavedWord[],
  itemLabelsByKey: Record<string, string>
): void {
  const lines = [
    `# Saved Vocabulary — ${courseTitle}`,
    `*Exported ${new Date().toLocaleDateString()} · ${words.length} ${words.length === 1 ? 'word' : 'words'}*`,
    '',
    ...buildVocabularyMarkdownBody(words, itemLabelsByKey)
  ];
  downloadTextFile(
    `${slugifyTitle(courseTitle)}-vocabulary.md`,
    lines.join('\n'),
    'text/markdown;charset=utf-8'
  );
}

export function exportVocabularyCsv(
  courseTitle: string,
  words: SavedWord[],
  itemLabelsByKey: Record<string, string>
): void {
  const header = [
    'Word',
    'Phonetic',
    'Part of Speech',
    'Language',
    'Translation',
    'Definition',
    'In Context',
    'Example',
    'Lesson',
    'Updated At'
  ];
  const rows = [header.map(escapeCsvCell).join(',')];

  for (const w of words) {
    const lessonLabel = w.itemKey ? itemLabelsByKey[w.itemKey] || w.itemKey : '';
    rows.push(
      [
        w.word,
        w.phonetic,
        w.partOfSpeech,
        w.targetLanguage,
        w.translation,
        w.definition,
        w.inContext,
        w.example,
        lessonLabel,
        w.updatedAt || w.createdAt
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  downloadTextFile(
    `${slugifyTitle(courseTitle)}-vocabulary.csv`,
    `\uFEFF${rows.join('\r\n')}`,
    'text/csv;charset=utf-8'
  );
}

export function exportStudyPackMarkdown(
  courseTitle: string,
  annotations: UserAnnotation[],
  words: SavedWord[],
  itemLabelsByKey: Record<string, string>
): void {
  const lines = [
    `# Course Study Pack — ${courseTitle}`,
    `*Exported ${new Date().toLocaleDateString()}*`,
    ''
  ];

  if (annotations.length > 0) {
    lines.push('# 1. Highlights & Study Notes', '', ...buildNotesMarkdownBody(annotations, itemLabelsByKey));
  }
  if (words.length > 0) {
    lines.push('# 2. Saved Vocabulary', '', ...buildVocabularyMarkdownBody(words, itemLabelsByKey));
  }

  downloadTextFile(
    `${slugifyTitle(courseTitle)}-study-pack.md`,
    lines.join('\n'),
    'text/markdown;charset=utf-8'
  );
}

const COLOR_SWATCH: Record<string, string> = {
  yellow: '#fef08a',
  green: '#bbf7d0',
  blue: '#bfdbfe',
  pink: '#fbcfe8'
};

export function openPrintableStudyDocument(
  title: string,
  courseTitle: string,
  annotations: UserAnnotation[],
  words: SavedWord[],
  itemLabelsByKey: Record<string, string>
): void {
  const sections = groupAnnotationsByLesson(annotations, itemLabelsByKey);

  const notesHtml =
    sections.length > 0
      ? `
      <section>
        <h2>Highlights &amp; Study Notes (${annotations.length})</h2>
        ${sections
          .map(
            (sec) => `
          <div class="lesson-group">
            <h3>${escapeHtml(sec.label)}</h3>
            ${sec.items
              .map(
                (ann) => `
              <article class="card">
                ${
                  ann.quoteText
                    ? `<blockquote style="background:${COLOR_SWATCH[ann.color] || '#fef08a'}">&ldquo;${escapeHtml(ann.quoteText)}&rdquo;</blockquote>`
                    : ''
                }
                ${ann.note ? `<p class="note-text">${escapeHtml(ann.note)}</p>` : ''}
              </article>
            `
              )
              .join('')}
          </div>
        `
          )
          .join('')}
      </section>
    `
      : '';

  const vocabHtml =
    words.length > 0
      ? `
      <section>
        <h2>Saved Dictionary Words (${words.length})</h2>
        ${words
          .map((w) => {
            const lesson = w.itemKey ? itemLabelsByKey[w.itemKey] || w.itemKey : '';
            return `
            <article class="card">
              <div class="word-head">
                <strong>${escapeHtml(w.word)}</strong>
                ${w.partOfSpeech ? `<span class="pill">${escapeHtml(w.partOfSpeech)}</span>` : ''}
                ${w.phonetic ? `<code>${escapeHtml(w.phonetic)}</code>` : ''}
                ${lesson ? `<span class="lesson">${escapeHtml(lesson)}</span>` : ''}
              </div>
              ${
                w.translation
                  ? `<p><strong>Translation (${escapeHtml(w.targetLanguage)}):</strong> ${escapeHtml(w.translation)}</p>`
                  : ''
              }
              ${w.definition ? `<p><strong>Definition:</strong> ${escapeHtml(w.definition)}</p>` : ''}
              ${w.inContext ? `<p><strong>In Context:</strong> ${escapeHtml(w.inContext)}</p>` : ''}
              ${w.example ? `<p class="example"><strong>Example:</strong> &ldquo;${escapeHtml(w.example)}&rdquo;</p>` : ''}
            </article>
          `;
          })
          .join('')}
      </section>
    `
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)} — ${escapeHtml(courseTitle)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #18202c; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.55; }
  h1 { margin: 0 0 4px; font-size: 1.6rem; }
  .subtitle { color: #5b6574; font-size: 0.9rem; margin-bottom: 24px; }
  h2 { margin: 28px 0 12px; padding-bottom: 6px; border-bottom: 2px solid #e2e8f0; font-size: 1.2rem; }
  h3 { margin: 18px 0 8px; font-size: 1rem; color: #175bc4; }
  .card { border: 1px solid #dbe2ea; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; break-inside: avoid; }
  blockquote { margin: 0 0 8px; padding: 8px 10px; border-radius: 6px; font-size: 0.95rem; }
  .note-text { margin: 0; white-space: pre-wrap; }
  .word-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 1.05rem; }
  .pill { background: #e8f1ff; color: #175bc4; font-size: 0.75rem; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
  .lesson { margin-left: auto; color: #5b6574; font-size: 0.8rem; }
  p { margin: 4px 0; font-size: 0.92rem; }
  .example { color: #475569; }
  @media print { body { margin: 0; max-width: none; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="subtitle">${escapeHtml(courseTitle)} &middot; Exported ${escapeHtml(new Date().toLocaleDateString())}</div>
  ${notesHtml}
  ${vocabHtml}
</body>
</html>`;

  const win = window.open('', '_blank', 'noopener,noreferrer');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      try {
        win.print();
      } catch {
        // Ignore print error if window closed
      }
    }, 250);
  } else {
    downloadTextFile(`${slugifyTitle(courseTitle)}-study-notes.html`, html, 'text/html;charset=utf-8');
  }
}
