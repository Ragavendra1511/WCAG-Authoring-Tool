import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  Download,
  FileText,
  Info,
  Lightbulb,
  Play
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import type { CalloutVariant, LessonBlock, UserAnnotation } from '../types';
import {
  applyHighlightsInContainer,
  clearHighlightsInContainer
} from '../utils/highlightDom';
import { formatFileSize, getDownloadHref, parseVideoSource } from '../utils/markdownBlocks';
import { InteractiveBlockRenderer, WidgetBlockRenderer } from './InteractiveBlockRenderer';

interface BlockRendererProps {
  blocks: LessonBlock[];
  annotations?: UserAnnotation[];
  onHighlightClick?: (annotationId: string) => void;
}

const markdownComponents: Components = {
  table: ({ children, ...props }) => (
    <div className="table-scroll-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
      <table {...props}>{children}</table>
    </div>
  )
};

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

type CalloutBlockData = Extract<LessonBlock, { type: 'callout' }>;

function CalloutBlock({
  block,
  onToggleExpand
}: {
  block: CalloutBlockData;
  onToggleExpand?: () => void;
}) {
  const variant = block.variant || 'info';
  const titleText = (block.title || 'Introduction:').trim() || 'Introduction:';
  const cleanLabel = titleText.replace(/:$/, '') || 'content';
  const hasMaxHeight = typeof block.maxHeight === 'number' && block.maxHeight > 0;
  const isCollapsible = Boolean(block.collapsible);
  const [expanded, setExpanded] = useState(!isCollapsible);

  const titleId = `callout-title-${block.id}`;
  const regionId = `callout-region-${block.id}`;

  return (
    <section
      data-block-id={block.id}
      className={`block-callout callout-${variant} ${isCollapsible ? 'is-collapsible' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="callout-badge">
        <span className="callout-badge-icon" aria-hidden="true">
          <CalloutIcon variant={variant} />
        </span>
        <span id={titleId} className="callout-badge-title">
          {titleText}
        </span>
      </div>

      <div className={`callout-card ${isCollapsible && !expanded ? 'collapsed' : ''}`}>
        {isCollapsible ? (
          <button
            type="button"
            className="callout-collapse-toggle"
            aria-expanded={expanded}
            aria-controls={regionId}
            onClick={() => {
              setExpanded((v) => !v);
              window.requestAnimationFrame(() => onToggleExpand?.());
            }}
          >
            <span>{expanded ? `Hide ${cleanLabel}` : `Show ${cleanLabel}`}</span>
            <ChevronDown
              size={16}
              className={`callout-collapse-caret ${expanded ? 'open' : ''}`}
              aria-hidden="true"
            />
          </button>
        ) : null}

        {!isCollapsible || expanded ? (
          <div
            id={regionId}
            className={hasMaxHeight ? 'callout-scroll-region' : 'callout-body-plain'}
            tabIndex={hasMaxHeight ? 0 : undefined}
            role={hasMaxHeight ? 'region' : undefined}
            aria-labelledby={hasMaxHeight ? titleId : undefined}
            style={
              hasMaxHeight
                ? { maxHeight: `min(${Math.round(block.maxHeight!)}px, 60dvh)` }
                : undefined
            }
          >
            <div className="markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw, rehypeSanitize]}
                components={markdownComponents}
              >
                {block.markdown}
              </ReactMarkdown>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function BlockRenderer({ blocks, annotations, onHighlightClick }: BlockRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [reapplyTick, setReapplyTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    applyHighlightsInContainer(el, annotations || []);
    return () => {
      clearHighlightsInContainer(el);
    };
  }, [blocks, annotations, reapplyTick]);

  if (!blocks || blocks.length === 0) {
    return (
      <div className="empty-lesson-state">
        <p>This page doesn&apos;t have any content blocks yet.</p>
      </div>
    );
  }

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onHighlightClick) return;
    const target = (e.target as HTMLElement)?.closest<HTMLElement>('mark.cs-highlight');
    const annId = target?.dataset.annotationId;
    if (annId) {
      onHighlightClick(annId);
    }
  };

  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onHighlightClick) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = (e.target as HTMLElement)?.closest<HTMLElement>('mark.cs-highlight');
    const annId = target?.dataset.annotationId;
    if (annId) {
      e.preventDefault();
      onHighlightClick(annId);
    }
  };

  return (
    <div
      ref={containerRef}
      className="lesson-blocks"
      onClick={handleContainerClick}
      onKeyDown={handleContainerKeyDown}
    >
      {blocks.map((block) => {
        if (block.type === 'text') {
          return (
            <div key={block.id} data-block-id={block.id} className="block-text markdown-body">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw, rehypeSanitize]}
                components={markdownComponents}
              >
                {block.markdown}
              </ReactMarkdown>
            </div>
          );
        }

        if (block.type === 'callout') {
          return (
            <CalloutBlock
              key={block.id}
              block={block}
              onToggleExpand={() => setReapplyTick((t) => t + 1)}
            />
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

        if (block.type === 'interactive') {
          return <InteractiveBlockRenderer key={block.id} block={block} />;
        }

        if (block.type === 'widget') {
          return <WidgetBlockRenderer key={block.id} block={block} />;
        }

        return null;
      })}
    </div>
  );
}
