import type { InteractivePreset, LessonBlock } from '../types';
import { makeBlockId } from './markdownBlocks';

export type InteractiveBlockData = Extract<LessonBlock, { type: 'interactive' }>;
export type WidgetBlockData = Extract<LessonBlock, { type: 'widget' }>;

export interface WidgetStarterTemplate {
  id: string;
  label: string;
  description: string;
  title: string;
  height?: number;
  html: string;
}

export function createDefaultInteractiveBlock(preset: InteractivePreset = 'dyslexia'): InteractiveBlockData {
  switch (preset) {
    case 'dyslexia':
      return {
        id: makeBlockId(),
        type: 'interactive',
        preset: 'dyslexia',
        title: 'Dyslexia Reading Simulation',
        subtitle: 'Experience how moving or swapping letters can affect reading speed and comprehension.',
        body: 'Clear typography, generous line spacing, and audio alternatives make digital learning materials dramatically easier to process. When letters appear to shift or swap places mid-word, even familiar sentences require intense concentration.',
        speedMs: 140
      };
    case 'vision':
      return {
        id: makeBlockId(),
        type: 'interactive',
        preset: 'vision',
        title: 'Vision & Color Filter Simulation',
        subtitle: 'Switch filters to see how color vision deficiency, low contrast, or blur affect UI readability.',
        sampleHeading: 'Order Confirmation & Status',
        sampleText:
          'Success items in green and errors in red must never rely on color alone. Pair color cues with clear icons and text labels.',
        imageUrl: ''
      };
    case 'comparison':
      return {
        id: makeBlockId(),
        type: 'interactive',
        preset: 'comparison',
        title: 'Accessible vs. Inaccessible Pattern',
        beforeLabel: 'Before (Issue)',
        beforeContent:
          '<div onclick="submitForm()">Submit</div>\n\nProblems: Not keyboard-focusable with Tab, no Enter/Space activation, and screen readers do not announce it as a button.',
        afterLabel: 'After (WCAG Fix)',
        afterContent:
          '<button type="button" onclick="submitForm()">Submit</button>\n\nWhy it works: Native focus ring, Tab navigation, Enter & Space support, and automatic Button role announcement.',
        explanation: 'Always prefer native semantic HTML controls before adding custom ARIA roles.'
      };
    case 'quiz':
      return {
        id: makeBlockId(),
        type: 'interactive',
        preset: 'quiz',
        title: 'Quick Knowledge Check',
        question: 'Which WCAG principle ensures an animation like a reading simulation can be stopped by the learner?',
        options: [
          'Provide a Pause, Stop, or Hide control (SC 2.2.2)',
          'Auto-play animations continuously at high speed',
          'Hide all interactive controls from keyboard users'
        ],
        correctIndex: 0,
        explanation:
          'WCAG 2.2.2 requires a mechanism to pause, stop, or hide moving or blinking content that lasts more than 5 seconds.'
      };
  }
}

export const WIDGET_STARTER_TEMPLATES: WidgetStarterTemplate[] = [
  {
    id: 'button-demo',
    label: 'Interactive Button & State Toggle',
    description: 'Accessible button that updates live visual feedback and screen-reader announcement.',
    title: 'Interactive Button Demo',
    html: `<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; color: #1e293b; background: #ffffff; }
  .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; background: #f8fafc; }
  .btn { background: #175bc4; color: #fff; border: 0; border-radius: 8px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
  .btn:hover { background: #0f469e; }
  .btn:focus-visible { outline: 3px solid #93c5fd; outline-offset: 2px; }
  .output { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: #fff; border: 1px solid #e2e8f0; min-height: 22px; }
</style>
<div class="card">
  <button id="toggleBtn" class="btn" type="button" aria-pressed="false">Activate Demo</button>
  <div id="statusBox" class="output" role="status" aria-live="polite">Click the button above to trigger an accessible state change.</div>
</div>
<script>
  const btn = document.getElementById('toggleBtn');
  const box = document.getElementById('statusBox');
  let active = false;
  btn.addEventListener('click', () => {
    active = !active;
    btn.setAttribute('aria-pressed', String(active));
    btn.textContent = active ? 'Reset Demo' : 'Activate Demo';
    box.textContent = active
      ? 'Demo active! Screen readers hear this update politely without losing focus.'
      : 'Demo reset to initial state.';
  });
</script>`
  },
  {
    id: 'aria-live',
    label: 'ARIA Live Region Tester',
    description: 'Compare polite announcements vs. silent DOM updates.',
    title: 'ARIA Live Region Simulator',
    html: `<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; color: #1e293b; background: #fff; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  button { padding: 8px 12px; border-radius: 6px; border: 1px solid #94a3b8; background: #f1f5f9; cursor: pointer; font-weight: 600; }
  button.primary { background: #175bc4; color: #fff; border-color: #175bc4; }
  .log { padding: 12px; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 14px; }
</style>
<div class="row">
  <button type="button" class="primary" id="politeBtn">Trigger Polite Announcement</button>
  <button type="button" id="silentBtn">Update Silently (No ARIA)</button>
</div>
<div class="log" id="politeRegion" aria-live="polite">Ready for announcement...</div>
<script>
  let count = 0;
  document.getElementById('politeBtn').addEventListener('click', () => {
    count += 1;
    document.getElementById('politeRegion').textContent = 'Polite status update #' + count + ': Saved successfully.';
  });
  document.getElementById('silentBtn').addEventListener('click', () => {
    const el = document.getElementById('politeRegion');
    el.removeAttribute('aria-live');
    el.textContent = 'Updated visually only — screen readers were not notified.';
    setTimeout(() => el.setAttribute('aria-live', 'polite'), 200);
  });
</script>`
  },
  {
    id: 'focus-comparison',
    label: 'Keyboard Focus Comparison',
    description: 'Let learners Tab through a broken link/div vs. a proper focusable button.',
    title: 'Keyboard Focus & Tab Order Demo',
    html: `<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; color: #1e293b; background: #fff; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .panel { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
  .fake-btn { display: inline-block; padding: 8px 12px; background: #e2e8f0; border-radius: 6px; cursor: pointer; }
  .good-btn { padding: 8px 12px; background: #175bc4; color: #fff; border: 0; border-radius: 6px; cursor: pointer; font-weight: 600; }
  .good-btn:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }
</style>
<div class="grid">
  <div class="panel">
    <strong>Inaccessible &lt;div&gt;</strong>
    <p style="font-size:13px;color:#475569;">Press Tab: keyboard skips this element.</p>
    <div class="fake-btn" onclick="alert('Mouse only!')">Fake Button</div>
  </div>
  <div class="panel">
    <strong>Accessible &lt;button&gt;</strong>
    <p style="font-size:13px;color:#475569;">Press Tab + Enter/Space.</p>
    <button type="button" class="good-btn" onclick="document.getElementById('msg').textContent='Activated via keyboard or mouse!'">Real Button</button>
    <div id="msg" aria-live="polite" style="margin-top:8px;font-size:13px;color:#166534;"></div>
  </div>
</div>`
  },
  {
    id: 'blank',
    label: 'Blank HTML / CSS / JS Widget',
    description: 'Start fresh with a clean minimal HTML/CSS/JS template.',
    title: 'Custom Interactive Widget',
    html: `<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; color: #1e293b; background: #ffffff; }
  button { padding: 8px 14px; border-radius: 6px; border: 0; background: #175bc4; color: #fff; font-weight: 600; cursor: pointer; }
</style>
<div>
  <button type="button" id="actionBtn">Click Me</button>
  <p id="result">Build any custom button or interactive HTML/JS experience here.</p>
</div>
<script>
  document.getElementById('actionBtn').addEventListener('click', () => {
    document.getElementById('result').textContent = 'Button clicked at ' + new Date().toLocaleTimeString();
  });
</script>`
  }
];

export function createDefaultWidgetBlock(templateId = 'button-demo'): WidgetBlockData {
  const tpl =
    WIDGET_STARTER_TEMPLATES.find((t) => t.id === templateId) || WIDGET_STARTER_TEMPLATES[0];
  return {
    id: makeBlockId(),
    type: 'widget',
    title: tpl.title,
    height: tpl.height,
    html: tpl.html
  };
}
