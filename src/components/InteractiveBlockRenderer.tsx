import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Columns2,
  Eye,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { LessonBlock } from '../types';

type InteractiveBlockData = Extract<LessonBlock, { type: 'interactive' }>;
type WidgetBlockData = Extract<LessonBlock, { type: 'widget' }>;

function scrambleText(input: string): string {
  return input.replace(/[A-Za-z]{4,}/g, (word) => {
    const chars = word.split('');
    // Swap adjacent inner letters randomly while keeping first & last letter anchored
    const middleStart = 1;
    const middleEnd = chars.length - 1;
    if (middleEnd - middleStart >= 2) {
      const i = middleStart + Math.floor(Math.random() * (middleEnd - middleStart - 1));
      const tmp = chars[i];
      chars[i] = chars[i + 1];
      chars[i + 1] = tmp;
    }
    return chars.join('');
  });
}

function DyslexiaSimulator({ block }: { block: InteractiveBlockData }) {
  const sourceTitle = block.title || 'Dyslexia Reading Simulation';
  const sourceSubtitle = block.subtitle || '';
  const sourceBody =
    block.body ||
    'Clear typography, generous line spacing, and audio alternatives make digital learning materials dramatically easier to process.';
  const speedMs = Math.max(70, Math.min(800, block.speedMs || 140));

  const [playing, setPlaying] = useState(false);
  const [displayTitle, setDisplayTitle] = useState(sourceTitle);
  const [displaySubtitle, setDisplaySubtitle] = useState(sourceSubtitle);
  const [displayBody, setDisplayBody] = useState(sourceBody);
  const [statusNotice, setStatusNotice] = useState('');

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setDisplayTitle(scrambleText(sourceTitle));
      setDisplaySubtitle(sourceSubtitle ? scrambleText(sourceSubtitle) : '');
      setDisplayBody(scrambleText(sourceBody));
    }, speedMs);
    return () => window.clearInterval(id);
  }, [playing, sourceTitle, sourceSubtitle, sourceBody, speedMs]);

  const handleToggle = () => {
    if (playing) {
      setPlaying(false);
      setStatusNotice('Simulation paused.');
    } else {
      setPlaying(true);
      setStatusNotice('Dyslexia simulation playing.');
    }
  };

  const handleReset = () => {
    setPlaying(false);
    setDisplayTitle(sourceTitle);
    setDisplaySubtitle(sourceSubtitle);
    setDisplayBody(sourceBody);
    setStatusNotice('Text reset to original readable state.');
  };

  const shownTitle = playing ? displayTitle : displayTitle !== sourceTitle ? displayTitle : sourceTitle;
  const shownSubtitle = playing
    ? displaySubtitle
    : displaySubtitle !== sourceSubtitle
      ? displaySubtitle
      : sourceSubtitle;
  const shownBody = playing ? displayBody : displayBody !== sourceBody ? displayBody : sourceBody;
  const isModified =
    shownTitle !== sourceTitle || shownSubtitle !== sourceSubtitle || shownBody !== sourceBody;

  return (
    <section className="interactive-card" aria-label={sourceTitle}>
      <div className="interactive-card-header">
        <div className="interactive-badge">
          <Sparkles size={14} aria-hidden="true" />
          <span>Interactive Simulation</span>
        </div>

        <div className="interactive-controls">
          <button
            type="button"
            className={`btn btn-sm ${playing ? 'btn-secondary' : 'btn-primary'}`}
            aria-pressed={playing}
            onClick={handleToggle}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            <span>{playing ? 'Pause Animation' : 'Play Animation'}</span>
          </button>

          {playing || isModified ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          ) : null}
        </div>
      </div>

      {prefersReducedMotion && !playing ? (
        <p className="interactive-motion-hint">
          Reduced motion is enabled on your device — animation stays paused until you press Play.
        </p>
      ) : null}

      {/* Screen reader polite status + clean text fallback while visual layer scrambles */}
      <div className="sr-only" role="status" aria-live="polite">
        {statusNotice}
      </div>
      {playing || isModified ? (
        <div className="sr-only">
          <h4>{sourceTitle}</h4>
          {sourceSubtitle ? <p>{sourceSubtitle}</p> : null}
          <p>{sourceBody}</p>
        </div>
      ) : null}

      <div
        className="dyslexia-stage"
        aria-hidden={playing || isModified ? true : undefined}
      >
        <h3 className="dyslexia-stage-title">{shownTitle}</h3>
        {shownSubtitle ? <p className="dyslexia-stage-subtitle">{shownSubtitle}</p> : null}
        <p className="dyslexia-stage-body">{shownBody}</p>
      </div>
    </section>
  );
}

type VisionMode = 'normal' | 'deuteranopia' | 'protanopia' | 'tritanopia' | 'low-contrast' | 'blur';

const VISION_MODES: Array<{ id: VisionMode; label: string; hint: string }> = [
  { id: 'normal', label: 'Normal Vision', hint: 'Standard full-color contrast and sharp focus.' },
  { id: 'deuteranopia', label: 'Deuteranopia', hint: 'Reduced sensitivity to green light (common red-green deficiency).' },
  { id: 'protanopia', label: 'Protanopia', hint: 'Reduced sensitivity to red light; red alerts lose salience.' },
  { id: 'tritanopia', label: 'Tritanopia', hint: 'Reduced sensitivity to blue-yellow hues.' },
  { id: 'low-contrast', label: 'Low Contrast', hint: 'Simulates glare or insufficient text-to-background contrast.' },
  { id: 'blur', label: 'Blurred Vision', hint: 'Simulates mild low visual acuity (20/70 blur).' }
];

function VisionSimulator({ block }: { block: InteractiveBlockData }) {
  const [mode, setMode] = useState<VisionMode>('normal');
  const filterPrefix = `vision-${block.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const previewStyle = useMemo<React.CSSProperties>(() => {
    switch (mode) {
      case 'deuteranopia':
        return { filter: `url(#${filterPrefix}-deuteranopia)` };
      case 'protanopia':
        return { filter: `url(#${filterPrefix}-protanopia)` };
      case 'tritanopia':
        return { filter: `url(#${filterPrefix}-tritanopia)` };
      case 'low-contrast':
        return { filter: 'contrast(0.42) brightness(1.08)' };
      case 'blur':
        return { filter: 'blur(2.2px)' };
      default:
        return {};
    }
  }, [mode, filterPrefix]);

  const activeMeta = VISION_MODES.find((m) => m.id === mode) || VISION_MODES[0];

  return (
    <section className="interactive-card" aria-label={block.title || 'Vision Simulation'}>
      {/* Scoped inline SVG color-vision matrices */}
      <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <filter id={`${filterPrefix}-deuteranopia`}>
            <feColorMatrix
              type="matrix"
              values="0.625 0.375 0 0 0  0.70 0.30 0 0 0  0 0.30 0.70 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id={`${filterPrefix}-protanopia`}>
            <feColorMatrix
              type="matrix"
              values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id={`${filterPrefix}-tritanopia`}>
            <feColorMatrix
              type="matrix"
              values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>

      <div className="interactive-card-header">
        <div className="interactive-badge">
          <Eye size={14} aria-hidden="true" />
          <span>{block.title || 'Vision & Color Simulator'}</span>
        </div>
      </div>

      {block.subtitle ? <p className="interactive-subtitle">{block.subtitle}</p> : null}

      <div className="vision-filter-bar" role="group" aria-label="Vision simulation filters">
        {VISION_MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`preset-chip ${mode === item.id ? 'active' : ''}`}
            aria-pressed={mode === item.id}
            onClick={() => setMode(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <p className="vision-mode-note" role="status" aria-live="polite">
        <strong>{activeMeta.label}:</strong> {activeMeta.hint}
      </p>

      <div className="vision-preview-stage" style={previewStyle}>
        {block.imageUrl ? (
          <img
            src={block.imageUrl}
            alt={block.sampleHeading || 'Sample visual preview'}
            className="vision-preview-image"
          />
        ) : null}
        <div className="vision-sample-ui">
          <h4>{block.sampleHeading || 'Order Confirmation & Status'}</h4>
          <p>
            {block.sampleText ||
              'Success items in green and errors in red must never rely on color alone. Pair color cues with clear icons and text labels.'}
          </p>
          <div className="vision-status-chips">
            <span className="vision-chip success">
              <CheckCircle2 size={14} aria-hidden="true" /> Saved
            </span>
            <span className="vision-chip error">
              <XCircle size={14} aria-hidden="true" /> Error: Missing Alt
            </span>
            <span className="vision-chip warning">
              <AlertCircle size={14} aria-hidden="true" /> Needs Review
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function ComparisonInteractive({ block }: { block: InteractiveBlockData }) {
  const [view, setView] = useState<'split' | 'before' | 'after'>('split');

  return (
    <section className="interactive-card" aria-label={block.title || 'Before and After Comparison'}>
      <div className="interactive-card-header">
        <div className="interactive-badge">
          <Columns2 size={14} aria-hidden="true" />
          <span>{block.title || 'Accessible vs. Inaccessible Pattern'}</span>
        </div>

        <div className="interactive-controls" role="group" aria-label="Comparison view mode">
          <button
            type="button"
            className={`preset-chip ${view === 'split' ? 'active' : ''}`}
            aria-pressed={view === 'split'}
            onClick={() => setView('split')}
          >
            Side by Side
          </button>
          <button
            type="button"
            className={`preset-chip ${view === 'before' ? 'active' : ''}`}
            aria-pressed={view === 'before'}
            onClick={() => setView('before')}
          >
            {block.beforeLabel || 'Before'}
          </button>
          <button
            type="button"
            className={`preset-chip ${view === 'after' ? 'active' : ''}`}
            aria-pressed={view === 'after'}
            onClick={() => setView('after')}
          >
            {block.afterLabel || 'After'}
          </button>
        </div>
      </div>

      <div className={`comparison-grid ${view === 'split' ? 'split' : 'single'}`}>
        {view === 'split' || view === 'before' ? (
          <div className="comparison-panel before">
            <div className="comparison-panel-label">
              <XCircle size={15} aria-hidden="true" />
              <span>{block.beforeLabel || 'Before (Issue)'}</span>
            </div>
            <pre className="comparison-code">{block.beforeContent || ''}</pre>
          </div>
        ) : null}

        {view === 'split' || view === 'after' ? (
          <div className="comparison-panel after">
            <div className="comparison-panel-label">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{block.afterLabel || 'After (WCAG Fix)'}</span>
            </div>
            <pre className="comparison-code">{block.afterContent || ''}</pre>
          </div>
        ) : null}
      </div>

      {block.explanation ? (
        <p className="comparison-explanation">{block.explanation}</p>
      ) : null}
    </section>
  );
}

function QuizInteractive({ block }: { block: InteractiveBlockData }) {
  const options = block.options && block.options.length > 0 ? block.options : ['Option A', 'Option B'];
  const correctIndex = typeof block.correctIndex === 'number' ? block.correctIndex : 0;
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const isCorrect = submitted && selected === correctIndex;

  return (
    <section className="interactive-card" aria-label={block.title || 'Knowledge Check'}>
      <div className="interactive-card-header">
        <div className="interactive-badge">
          <HelpCircle size={14} aria-hidden="true" />
          <span>{block.title || 'Quick Knowledge Check'}</span>
        </div>
      </div>

      <fieldset className="quiz-fieldset">
        <legend className="quiz-question">{block.question || 'Select the best answer:'}</legend>
        <div className="quiz-options">
          {options.map((opt, idx) => {
            const optionId = `quiz-${block.id}-${idx}`;
            return (
              <label
                key={optionId}
                htmlFor={optionId}
                className={`quiz-option ${selected === idx ? 'selected' : ''} ${
                  submitted && idx === correctIndex ? 'correct' : ''
                } ${submitted && selected === idx && idx !== correctIndex ? 'incorrect' : ''}`}
              >
                <input
                  id={optionId}
                  type="radio"
                  name={`quiz-${block.id}`}
                  checked={selected === idx}
                  onChange={() => {
                    setSelected(idx);
                    setSubmitted(false);
                  }}
                />
                <span>{opt}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="quiz-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={selected === null}
          onClick={() => setSubmitted(true)}
        >
          Check Answer
        </button>
        {submitted ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSelected(null);
              setSubmitted(false);
            }}
          >
            <RotateCcw size={14} />
            <span>Try Again</span>
          </button>
        ) : null}
      </div>

      {submitted ? (
        <div
          className={`quiz-feedback ${isCorrect ? 'correct' : 'incorrect'}`}
          role="status"
          aria-live="polite"
        >
          <strong>{isCorrect ? 'Correct!' : 'Not quite — try reviewing the options.'}</strong>
          {block.explanation ? <p>{block.explanation}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

export function InteractiveBlockRenderer({ block }: { block: InteractiveBlockData }) {
  switch (block.preset) {
    case 'dyslexia':
      return <DyslexiaSimulator block={block} />;
    case 'vision':
      return <VisionSimulator block={block} />;
    case 'comparison':
      return <ComparisonInteractive block={block} />;
    case 'quiz':
      return <QuizInteractive block={block} />;
    default:
      return <DyslexiaSimulator block={block} />;
  }
}

export function WidgetBlockRenderer({ block }: { block: WidgetBlockData }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [autoHeight, setAutoHeight] = useState(220);

  const srcDoc = useMemo(() => {
    const widgetId = JSON.stringify(block.id);
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body>
${block.html || ''}
<script>
(function () {
  var id = ${widgetId};
  function sendHeight() {
    var h = Math.max(
      document.body ? document.body.scrollHeight : 0,
      document.documentElement ? document.documentElement.scrollHeight : 0
    );
    if (h > 0 && window.parent) {
      window.parent.postMessage({ type: 'cs-widget-height', widgetId: id, height: h }, '*');
    }
  }
  window.addEventListener('load', sendHeight);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(sendHeight).observe(document.documentElement);
  }
  setTimeout(sendHeight, 50);
  setTimeout(sendHeight, 250);
})();
</script>
</body>
</html>`;
  }, [block.html, block.id]);

  useEffect(() => {
    const handleMsg = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      if (e.data && e.data.type === 'cs-widget-height' && e.data.widgetId === block.id) {
        const next = Number(e.data.height);
        if (Number.isFinite(next) && next > 40) {
          setAutoHeight(Math.max(80, Math.min(1200, Math.ceil(next) + 4)));
        }
      }
    };
    window.addEventListener('message', handleMsg);
    return () => window.removeEventListener('message', handleMsg);
  }, [block.id]);

  const resolvedHeight =
    typeof block.height === 'number' && block.height > 0 ? block.height : autoHeight;

  return (
    <section className="widget-frame-wrap" aria-label={block.title || 'Custom Interactive Widget'}>
      <div className="widget-frame-header">
        <Code2 size={14} aria-hidden="true" />
        <span>{block.title || 'Interactive Widget'}</span>
      </div>
      <iframe
        ref={iframeRef}
        className="widget-sandbox-iframe"
        title={block.title || 'Custom Interactive Widget'}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        style={{ height: `${resolvedHeight}px` }}
      />
    </section>
  );
}
