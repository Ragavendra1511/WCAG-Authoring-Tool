import { useState } from 'react';
import { Eye, EyeOff, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import type { InteractivePreset, LessonBlock } from '../types';
import {
  WIDGET_STARTER_TEMPLATES,
  createDefaultInteractiveBlock
} from '../utils/interactiveTemplates';
import { InteractiveBlockRenderer, WidgetBlockRenderer } from './InteractiveBlockRenderer';

type InteractiveBlockData = Extract<LessonBlock, { type: 'interactive' }>;
type WidgetBlockData = Extract<LessonBlock, { type: 'widget' }>;

interface InteractiveBlockEditorProps {
  block: InteractiveBlockData;
  onChange: (patch: Partial<InteractiveBlockData>) => void;
}

export function InteractiveBlockEditor({ block, onChange }: InteractiveBlockEditorProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handlePresetChange = (nextPreset: InteractivePreset) => {
    const defaults = createDefaultInteractiveBlock(nextPreset);
    onChange({
      preset: nextPreset,
      title: defaults.title,
      subtitle: defaults.subtitle,
      body: defaults.body,
      speedMs: defaults.speedMs,
      sampleHeading: defaults.sampleHeading,
      sampleText: defaults.sampleText,
      imageUrl: defaults.imageUrl,
      beforeLabel: defaults.beforeLabel,
      beforeContent: defaults.beforeContent,
      afterLabel: defaults.afterLabel,
      afterContent: defaults.afterContent,
      explanation: defaults.explanation,
      question: defaults.question,
      options: defaults.options,
      correctIndex: defaults.correctIndex
    });
  };

  const handleUploadSampleImage = async (file: File) => {
    setUploadingImage(true);
    setUploadError(null);
    try {
      const res = await api.uploadFile(file);
      onChange({ imageUrl: res.url });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const quizOptions = block.options && block.options.length > 0 ? block.options : ['Option A', 'Option B'];

  return (
    <>
      <div className="interactive-editor-top">
        <div className="field-group" style={{ flex: 1 }}>
          <label>Interactive Preset</label>
          <select
            className="input-field"
            value={block.preset}
            onChange={(e) => handlePresetChange(e.target.value as InteractivePreset)}
          >
            <option value="dyslexia">Dyslexia Reading Simulation (Play/Pause Animation)</option>
            <option value="vision">Vision &amp; Color Filter Simulation</option>
            <option value="comparison">Before / After Pattern Comparison</option>
            <option value="quiz">Quick Knowledge Check (Quiz)</option>
          </select>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowPreview((v) => !v)}
        >
          {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
          <span>{showPreview ? 'Hide Preview' : 'Test Interactive'}</span>
        </button>
      </div>

      {block.preset === 'dyslexia' ? (
        <>
          <div className="field-row-2">
            <div className="field-group">
              <label>Simulation Title</label>
              <input
                type="text"
                className="input-field"
                value={block.title}
                onChange={(e) => onChange({ title: e.target.value })}
                placeholder="Dyslexia Reading Simulation"
              />
            </div>
            <div className="field-group">
              <label>Scramble Speed (ms, lower = faster)</label>
              <input
                type="number"
                min={70}
                max={800}
                step={10}
                className="input-field"
                value={block.speedMs ?? 140}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChange({ speedMs: Number.isFinite(v) && v >= 70 ? Math.round(v) : 140 });
                }}
              />
            </div>
          </div>
          <div className="field-group">
            <label>Subtitle / Lead Line (optional)</label>
            <input
              type="text"
              className="input-field"
              value={block.subtitle || ''}
              onChange={(e) => onChange({ subtitle: e.target.value })}
              placeholder="Difficulty reading..."
            />
          </div>
          <div className="field-group">
            <label>Paragraph Text (letters animate when Play Animation is clicked)</label>
            <textarea
              className="textarea-field"
              rows={4}
              value={block.body || ''}
              onChange={(e) => onChange({ body: e.target.value })}
              placeholder="Enter readable text that learners can animate..."
            />
          </div>
        </>
      ) : null}

      {block.preset === 'vision' ? (
        <>
          <div className="field-row-2">
            <div className="field-group">
              <label>Simulation Title</label>
              <input
                type="text"
                className="input-field"
                value={block.title}
                onChange={(e) => onChange({ title: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Sample Card Heading</label>
              <input
                type="text"
                className="input-field"
                value={block.sampleHeading || ''}
                onChange={(e) => onChange({ sampleHeading: e.target.value })}
              />
            </div>
          </div>
          <div className="field-group">
            <label>Instructions / Subtitle (optional)</label>
            <input
              type="text"
              className="input-field"
              value={block.subtitle || ''}
              onChange={(e) => onChange({ subtitle: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label>Sample Text</label>
            <textarea
              className="textarea-field"
              rows={3}
              value={block.sampleText || ''}
              onChange={(e) => onChange({ sampleText: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label>Sample Image (optional URL or Upload)</label>
            <div className="input-with-action">
              <input
                type="text"
                className="input-field"
                value={block.imageUrl || ''}
                onChange={(e) => onChange({ imageUrl: e.target.value })}
                placeholder="Optional image to preview under color/blur filters..."
              />
              <label className="btn btn-secondary upload-label">
                {uploadingImage ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadSampleImage(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {uploadError ? <span className="field-hint wcag-hint">{uploadError}</span> : null}
          </div>
        </>
      ) : null}

      {block.preset === 'comparison' ? (
        <>
          <div className="field-group">
            <label>Comparison Title</label>
            <input
              type="text"
              className="input-field"
              value={block.title}
              onChange={(e) => onChange({ title: e.target.value })}
            />
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label>Before Label</label>
              <input
                type="text"
                className="input-field"
                value={block.beforeLabel || ''}
                onChange={(e) => onChange({ beforeLabel: e.target.value })}
                placeholder="Before (Issue)"
              />
            </div>
            <div className="field-group">
              <label>After Label</label>
              <input
                type="text"
                className="input-field"
                value={block.afterLabel || ''}
                onChange={(e) => onChange({ afterLabel: e.target.value })}
                placeholder="After (WCAG Fix)"
              />
            </div>
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label>Before Example / Snippet</label>
              <textarea
                className="textarea-field mono-soft"
                rows={4}
                value={block.beforeContent || ''}
                onChange={(e) => onChange({ beforeContent: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>After Example / Snippet</label>
              <textarea
                className="textarea-field mono-soft"
                rows={4}
                value={block.afterContent || ''}
                onChange={(e) => onChange({ afterContent: e.target.value })}
              />
            </div>
          </div>
          <div className="field-group">
            <label>Takeaway / Explanation (optional)</label>
            <input
              type="text"
              className="input-field"
              value={block.explanation || ''}
              onChange={(e) => onChange({ explanation: e.target.value })}
            />
          </div>
        </>
      ) : null}

      {block.preset === 'quiz' ? (
        <>
          <div className="field-group">
            <label>Quiz Title</label>
            <input
              type="text"
              className="input-field"
              value={block.title}
              onChange={(e) => onChange({ title: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label>Question</label>
            <input
              type="text"
              className="input-field"
              value={block.question || ''}
              onChange={(e) => onChange({ question: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label>Answer Options (select the correct answer)</label>
            <div className="quiz-editor-options">
              {quizOptions.map((opt, idx) => (
                <div key={idx} className="quiz-editor-option-row">
                  <input
                    type="radio"
                    name={`correct-${block.id}`}
                    checked={(block.correctIndex ?? 0) === idx}
                    aria-label={`Mark option ${idx + 1} as correct`}
                    onChange={() => onChange({ correctIndex: idx })}
                  />
                  <input
                    type="text"
                    className="input-field"
                    value={opt}
                    onChange={(e) => {
                      const next = [...quizOptions];
                      next[idx] = e.target.value;
                      onChange({ options: next });
                    }}
                    placeholder={`Option ${idx + 1}`}
                  />
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Remove option"
                    disabled={quizOptions.length <= 2}
                    onClick={() => {
                      const next = quizOptions.filter((_, i) => i !== idx);
                      const currentCorrect = block.correctIndex ?? 0;
                      const nextCorrect =
                        currentCorrect === idx
                          ? 0
                          : currentCorrect > idx
                            ? currentCorrect - 1
                            : currentCorrect;
                      onChange({ options: next, correctIndex: nextCorrect });
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {quizOptions.length < 6 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() =>
                    onChange({ options: [...quizOptions, `Option ${quizOptions.length + 1}`] })
                  }
                >
                  <Plus size={14} />
                  <span>Add Option</span>
                </button>
              ) : null}
            </div>
          </div>
          <div className="field-group">
            <label>Feedback Explanation (shown after checking answer)</label>
            <input
              type="text"
              className="input-field"
              value={block.explanation || ''}
              onChange={(e) => onChange({ explanation: e.target.value })}
            />
          </div>
        </>
      ) : null}

      {showPreview ? (
        <div className="interactive-editor-preview">
          <InteractiveBlockRenderer block={block} />
        </div>
      ) : null}
    </>
  );
}

interface WidgetBlockEditorProps {
  block: WidgetBlockData;
  onChange: (patch: Partial<WidgetBlockData>) => void;
}

export function WidgetBlockEditor({ block, onChange }: WidgetBlockEditorProps) {
  const [showPreview, setShowPreview] = useState(false);

  return (
    <>
      <div className="interactive-editor-top">
        <div className="field-group" style={{ flex: 1 }}>
          <label>Load Starter Template (optional)</label>
          <div className="image-preset-btns">
            {WIDGET_STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="preset-chip"
                title={tpl.description}
                onClick={() =>
                  onChange({
                    title: tpl.title,
                    height: tpl.height,
                    html: tpl.html
                  })
                }
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowPreview((v) => !v)}
        >
          {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
          <span>{showPreview ? 'Hide Preview' : 'Test Widget'}</span>
        </button>
      </div>

      <div className="field-row-2">
        <div className="field-group">
          <label>Accessible Widget Title (WCAG iframe title)</label>
          <input
            type="text"
            className="input-field"
            value={block.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="Custom Interactive Widget"
          />
        </div>
        <div className="field-group">
          <label>Height (px, optional — blank = auto-size)</label>
          <input
            type="number"
            min={80}
            max={1200}
            className="input-field"
            value={block.height ?? ''}
            onChange={(e) => {
              const val = e.target.value ? Number(e.target.value) : undefined;
              onChange({
                height: val && Number.isFinite(val) && val >= 80 ? Math.round(val) : undefined
              });
            }}
            placeholder="Auto-fit height"
          />
        </div>
      </div>

      <div className="field-group">
        <label>HTML / CSS / JS Code (runs in sandboxed iframe)</label>
        <textarea
          className="textarea-field mono-soft"
          rows={9}
          spellCheck={false}
          value={block.html}
          onChange={(e) => onChange({ html: e.target.value })}
          placeholder="<button type='button'>Click me</button>"
        />
        <span className="field-hint">
          Runs safely inside <code>sandbox=&quot;allow-scripts&quot;</code> without access to user
          sessions or parent page DOM.
        </span>
      </div>

      {showPreview ? (
        <div className="interactive-editor-preview">
          <WidgetBlockRenderer block={block} />
        </div>
      ) : null}
    </>
  );
}
