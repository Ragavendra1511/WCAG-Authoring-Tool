import type { CalloutVariant, InteractivePreset, LessonBlock } from '../types';

export function makeBlockId(): string {
  return `blk-${Math.random().toString(36).slice(2, 10)}`;
}

function escapeAttr(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function parseAttrs(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /(\w+)="((?:\\.|[^"\\])*)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return attrs;
}

export function blocksToMarkdown(blocks: LessonBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case 'text':
          return block.markdown.trim();
        case 'callout': {
          const variant = block.variant || 'info';
          const title = block.title || 'Introduction:';
          const attrs = [
            `title="${escapeAttr(title)}"`,
            `variant="${escapeAttr(variant)}"`
          ];
          if (typeof block.maxHeight === 'number' && block.maxHeight > 0) {
            attrs.push(`maxHeight="${Math.round(block.maxHeight)}"`);
          }
          if (block.collapsible) {
            attrs.push('collapsible="true"');
          }
          return `:::callout{${attrs.join(' ')}}\n${block.markdown.trim()}\n:::`;
        }
        case 'image': {
          const altText = block.decorative ? '' : (block.alt || '').trim();
          const hasDimensions =
            (typeof block.width === 'number' && block.width > 0) ||
            (typeof block.height === 'number' && block.height > 0);
          if (hasDimensions) {
            const attrs = [`src="${escapeAttr(block.url)}"`];
            if (altText) attrs.push(`alt="${escapeAttr(altText)}"`);
            if (block.decorative) attrs.push('decorative="true"');
            if (typeof block.width === 'number' && block.width > 0) {
              attrs.push(`width="${block.width}"`);
            }
            if (typeof block.height === 'number' && block.height > 0) {
              attrs.push(`height="${block.height}"`);
            }
            const body = block.caption ? `\n${block.caption.trim()}` : '';
            return `:::image{${attrs.join(' ')}}${body}\n:::`;
          }
          const captionPart = block.caption ? ` "${escapeAttr(block.caption)}"` : '';
          return `![${altText}](${block.url}${captionPart})`;
        }
        case 'video': {
          const attrs = [`src="${escapeAttr(block.url)}"`];
          if (block.title) attrs.push(`title="${escapeAttr(block.title)}"`);
          const body = block.caption ? `\n${block.caption.trim()}` : '';
          return `:::video{${attrs.join(' ')}}${body}\n:::`;
        }
        case 'file': {
          const attrs = [
            `src="${escapeAttr(block.url)}"`,
            `name="${escapeAttr(block.fileName || 'Download')}"`
          ];
          if (typeof block.fileSize === 'number') attrs.push(`size="${block.fileSize}"`);
          if (block.mimeType) attrs.push(`mime="${escapeAttr(block.mimeType)}"`);
          const body = block.description ? `\n${block.description.trim()}` : '';
          return `:::file{${attrs.join(' ')}}${body}\n:::`;
        }
        case 'interactive': {
          const { id: _id, type: _type, preset, ...rest } = block;
          const payloadJson = JSON.stringify(rest, null, 2);
          return `:::interactive{preset="${escapeAttr(preset)}"}\n${payloadJson}\n:::`;
        }
        case 'widget': {
          const attrs = [`title="${escapeAttr(block.title || 'Custom Interactive Widget')}"`];
          if (typeof block.height === 'number' && block.height > 0) {
            attrs.push(`height="${Math.round(block.height)}"`);
          }
          return `:::widget{${attrs.join(' ')}}\n${(block.html || '').trim()}\n:::`;
        }
      }
    })
    .filter(Boolean)
    .join('\n\n');
}

export function markdownToBlocks(markdown: string): LessonBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: LessonBlock[] = [];
  let textBuffer: string[] = [];

  const flushText = () => {
    const content = textBuffer.join('\n').trim();
    if (content) {
      blocks.push({
        id: makeBlockId(),
        type: 'text',
        markdown: content
      });
    }
    textBuffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Check for directive fence: :::callout{...}, :::image{...}, :::video{...}, :::file{...}, :::interactive{...}, :::widget{...}
    const directiveMatch = line.match(
      /^:::(callout|image|video|file|interactive|widget)\{(.*)\}\s*$/
    );
    if (directiveMatch) {
      flushText();
      const kind = directiveMatch[1];
      const attrs = parseAttrs(directiveMatch[2]);
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== ':::') {
        bodyLines.push(lines[i]);
        i += 1;
      }
      // skip closing :::
      if (i < lines.length && lines[i].trim() === ':::') {
        i += 1;
      }
      const body = bodyLines.join('\n').trim();

      if (kind === 'callout') {
        const variant = (['info', 'tip', 'note', 'warning'].includes(attrs.variant)
          ? attrs.variant
          : 'info') as CalloutVariant;
        const parsedMaxHeight = attrs.maxHeight ? Number(attrs.maxHeight) : undefined;
        blocks.push({
          id: makeBlockId(),
          type: 'callout',
          variant,
          title: attrs.title || 'Introduction:',
          markdown: body,
          maxHeight:
            parsedMaxHeight && Number.isFinite(parsedMaxHeight) && parsedMaxHeight > 0
              ? Math.round(parsedMaxHeight)
              : undefined,
          collapsible: attrs.collapsible === 'true' ? true : undefined
        });
      } else if (kind === 'image') {
        const parsedWidth = attrs.width ? Number(attrs.width) : undefined;
        const parsedHeight = attrs.height ? Number(attrs.height) : undefined;
        const alt = attrs.alt || '';
        const decorative = attrs.decorative === 'true' || alt.trim() === '';
        blocks.push({
          id: makeBlockId(),
          type: 'image',
          url: attrs.src || '',
          alt: decorative ? '' : alt,
          decorative,
          width: Number.isFinite(parsedWidth) && parsedWidth! > 0 ? parsedWidth : undefined,
          height: Number.isFinite(parsedHeight) && parsedHeight! > 0 ? parsedHeight : undefined,
          caption: body
        });
      } else if (kind === 'video') {
        blocks.push({
          id: makeBlockId(),
          type: 'video',
          url: attrs.src || '',
          title: attrs.title || '',
          caption: body
        });
      } else if (kind === 'file') {
        const parsedSize = attrs.size ? Number(attrs.size) : undefined;
        blocks.push({
          id: makeBlockId(),
          type: 'file',
          url: attrs.src || '',
          fileName: attrs.name || 'Downloadable File',
          fileSize: Number.isFinite(parsedSize) ? parsedSize : undefined,
          mimeType: attrs.mime || '',
          description: body
        });
      } else if (kind === 'interactive') {
        const preset = (
          ['dyslexia', 'vision', 'comparison', 'quiz'].includes(attrs.preset)
            ? attrs.preset
            : 'dyslexia'
        ) as InteractivePreset;
        let parsedBody: Record<string, unknown> = {};
        try {
          const json = JSON.parse(body || '{}');
          if (json && typeof json === 'object') parsedBody = json as Record<string, unknown>;
        } catch {
          parsedBody = { title: attrs.title || 'Interactive Activity', body };
        }
        blocks.push({
          id: makeBlockId(),
          type: 'interactive',
          preset,
          title:
            typeof parsedBody.title === 'string' && parsedBody.title.trim()
              ? parsedBody.title
              : attrs.title || 'Interactive Activity',
          subtitle: typeof parsedBody.subtitle === 'string' ? parsedBody.subtitle : undefined,
          body: typeof parsedBody.body === 'string' ? parsedBody.body : undefined,
          speedMs:
            typeof parsedBody.speedMs === 'number' && parsedBody.speedMs > 0
              ? Math.round(parsedBody.speedMs)
              : undefined,
          sampleHeading:
            typeof parsedBody.sampleHeading === 'string' ? parsedBody.sampleHeading : undefined,
          sampleText: typeof parsedBody.sampleText === 'string' ? parsedBody.sampleText : undefined,
          imageUrl: typeof parsedBody.imageUrl === 'string' ? parsedBody.imageUrl : undefined,
          beforeLabel:
            typeof parsedBody.beforeLabel === 'string' ? parsedBody.beforeLabel : undefined,
          beforeContent:
            typeof parsedBody.beforeContent === 'string' ? parsedBody.beforeContent : undefined,
          afterLabel: typeof parsedBody.afterLabel === 'string' ? parsedBody.afterLabel : undefined,
          afterContent:
            typeof parsedBody.afterContent === 'string' ? parsedBody.afterContent : undefined,
          explanation:
            typeof parsedBody.explanation === 'string' ? parsedBody.explanation : undefined,
          question: typeof parsedBody.question === 'string' ? parsedBody.question : undefined,
          options: Array.isArray(parsedBody.options)
            ? parsedBody.options.filter((o): o is string => typeof o === 'string')
            : undefined,
          correctIndex:
            typeof parsedBody.correctIndex === 'number' ? parsedBody.correctIndex : undefined
        });
      } else if (kind === 'widget') {
        const parsedHeight = attrs.height ? Number(attrs.height) : undefined;
        blocks.push({
          id: makeBlockId(),
          type: 'widget',
          title: attrs.title || 'Custom Interactive Widget',
          height: Number.isFinite(parsedHeight) && parsedHeight! > 0 ? Math.round(parsedHeight!) : undefined,
          html: body
        });
      }
      continue;
    }

    // Check for standalone markdown image line: ![alt](url "caption")
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"((?:\\.|[^"\\])*)")?\)$/);
    if (imgMatch) {
      flushText();
      const alt = imgMatch[1] || '';
      const decorative = alt.trim() === '';
      blocks.push({
        id: makeBlockId(),
        type: 'image',
        alt: decorative ? '' : alt,
        decorative,
        url: imgMatch[2],
        caption: imgMatch[3] ? imgMatch[3].replace(/\\"/g, '"') : ''
      });
      i += 1;
      continue;
    }

    textBuffer.push(line);
    i += 1;
  }

  flushText();
  return blocks;
}

export function parseVideoSource(url: string):
  | { kind: 'youtube'; embedUrl: string }
  | { kind: 'vimeo'; embedUrl: string }
  | { kind: 'direct'; src: string }
  | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  // YouTube
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch) {
    return { kind: 'youtube', embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }

  // Vimeo
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return { kind: 'vimeo', embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }

  return { kind: 'direct', src: trimmed };
}

export function formatFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getDownloadHref(url: string, fileName?: string): string {
  if (!url) return '#';
  if (url.startsWith('/uploads/')) {
    const param = fileName ? `&name=${encodeURIComponent(fileName)}` : '';
    return `${url}?download=1${param}`;
  }
  return url;
}
