import { AlertTriangle, Bookmark, Download, FileText, Info, Lightbulb, Play } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { CalloutVariant, LessonBlock } from '../types';
import { formatFileSize, getDownloadHref, parseVideoSource } from '../utils/markdownBlocks';

interface BlockRendererProps {
  blocks: LessonBlock[];
}

function CalloutIcon({ variant }: { variant: CalloutVariant }) {
  switch (variant) {
    case 'tip':
      return <Lightbulb size={16} strokeWidth={2.2} />;
    case 'warning':
      return <AlertTriangle size={16} strokeWidth={2.2} />;
    case 'note':
      return <Bookmark size={16} strokeWidth={2.2} />;
    default:
      return <Info size={16} strokeWidth={2.2} />;
  }
}

export function BlockRenderer({ blocks }: BlockRendererProps) {
  if (!blocks || blocks.length === 0) {
    return (
      <div className="empty-lesson-state">
        <p>This page doesn&apos;t have any content blocks yet.</p>
      </div>
    );
  }

  return (
    <div className="lesson-blocks">
      {blocks.map((block) => {
        if (block.type === 'text') {
          return (
            <div key={block.id} className="block-text markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{block.markdown}</ReactMarkdown>
            </div>
          );
        }

        if (block.type === 'callout') {
          const variant = block.variant || 'info';
          return (
            <section
              key={block.id}
              className={`block-callout callout-${variant}`}
              aria-label={block.title || 'Callout'}
            >
              <div className="callout-badge">
                <span className="callout-badge-icon" aria-hidden="true">
                  <CalloutIcon variant={variant} />
                </span>
                <span className="callout-badge-title">{block.title || 'Introduction:'}</span>
              </div>
              <div className="callout-card">
                <div className="markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{block.markdown}</ReactMarkdown>
                </div>
              </div>
            </section>
          );
        }

        if (block.type === 'image') {
          if (!block.url) return null;
          const isDecorative = Boolean(block.decorative) || !block.alt?.trim();
          const hasWidth = typeof block.width === 'number' && block.width > 0;
          const hasHeight = typeof block.height === 'number' && block.height > 0;
          const imgStyle: React.CSSProperties = {
            ...(hasWidth ? { width: `${block.width}px` } : {}),
            ...(hasHeight ? { height: `${block.height}px` } : {}),
            ...(hasWidth && !hasHeight ? { height: 'auto' } : {}),
            ...(hasHeight && !hasWidth ? { width: 'auto' } : {}),
            ...(hasWidth && hasHeight ? { objectFit: 'contain' } : {}),
            maxWidth: '100%'
          };
          return (
            <figure key={block.id} className="block-image">
              <div
                className={`block-image-frame ${hasWidth || hasHeight ? 'custom-sized' : ''}`}
              >
                <img
                  src={block.url}
                  alt={isDecorative ? '' : block.alt.trim()}
                  aria-hidden={isDecorative ? true : undefined}
                  style={imgStyle}
                  loading="lazy"
                />
              </div>
              {block.caption ? <figcaption>{block.caption}</figcaption> : null}
            </figure>
          );
        }

        if (block.type === 'video') {
          const parsed = parseVideoSource(block.url);
          if (!parsed) return null;
          return (
            <figure key={block.id} className="block-video">
              {block.title ? (
                <div className="block-media-header">
                  <Play size={15} />
                  <span>{block.title}</span>
                </div>
              ) : null}
              <div className="video-aspect">
                {parsed.kind === 'direct' ? (
                  <video src={parsed.src} controls preload="metadata" />
                ) : (
                  <iframe
                    src={parsed.embedUrl}
                    title={block.title || 'Embedded video'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
              {block.caption ? <figcaption>{block.caption}</figcaption> : null}
            </figure>
          );
        }

        if (block.type === 'file') {
          const sizeLabel = formatFileSize(block.fileSize);
          const ext = block.fileName?.includes('.')
            ? block.fileName.split('.').pop()?.toUpperCase()
            : 'FILE';
          return (
            <div key={block.id} className="block-file">
              <div className="block-file-icon" aria-hidden="true">
                <FileText size={20} />
              </div>
              <div className="block-file-meta">
                <div className="block-file-title-row">
                  <span className="block-file-name">{block.fileName || 'Downloadable Resource'}</span>
                  <span className="block-file-badge">{ext}</span>
                  {sizeLabel ? <span className="block-file-size">{sizeLabel}</span> : null}
                </div>
                {block.description ? (
                  <p className="block-file-desc">{block.description}</p>
                ) : null}
              </div>
              <a
                className="btn btn-secondary block-file-btn"
                href={getDownloadHref(block.url, block.fileName)}
                download={block.fileName || true}
                target={block.url.startsWith('/uploads/') ? undefined : '_blank'}
                rel={block.url.startsWith('/uploads/') ? undefined : 'noopener noreferrer'}
              >
                <Download size={15} />
                <span>Download</span>
              </a>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
