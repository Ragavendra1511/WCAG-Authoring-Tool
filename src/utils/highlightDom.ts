import type { UserAnnotation } from '../types';

export interface SelectionSnapshot {
  text: string;
  blockId: string;
  prefixText: string;
  suffixText: string;
  contextSentence: string;
  rect: { top: number; left: number; bottom: number; width: number };
}

function getBlockTextOffsets(blockEl: HTMLElement, range: Range): {
  start: number;
  end: number;
  fullText: string;
} {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let fullText = '';
  let start = -1;
  let end = -1;
  let node: Node | null;

  while ((node = walker.nextNode()) !== null) {
    const val = node.nodeValue || '';
    const offsetStart = fullText.length;
    if (node === range.startContainer) {
      start = offsetStart + range.startOffset;
    }
    if (node === range.endContainer) {
      end = offsetStart + range.endOffset;
    }
    fullText += val;
  }

  return { start, end, fullText };
}

export function captureSelectionInside(containerEl: HTMLElement | null): SelectionSnapshot | null {
  if (!containerEl) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  if (!containerEl.contains(range.commonAncestorContainer)) return null;

  const rawText = sel.toString().replace(/\s+/g, ' ').trim();
  if (!rawText || rawText.length > 1200) return null;

  // Ignore selections inside interactive widget headers or buttons
  const anchorEl =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  if (anchorEl?.closest('button, input, textarea, select, .interactive-card')) {
    return null;
  }

  const blockEl = anchorEl?.closest<HTMLElement>('[data-block-id]') || containerEl;
  const blockId = blockEl.dataset.blockId || '';

  const { start, end, fullText } = getBlockTextOffsets(blockEl, range);
  const safeStart = start >= 0 ? start : Math.max(0, fullText.indexOf(rawText));
  const safeEnd = end >= safeStart ? end : safeStart + rawText.length;

  const prefixText = fullText.slice(Math.max(0, safeStart - 40), safeStart);
  const suffixText = fullText.slice(safeEnd, safeEnd + 40);
  const contextSentence = fullText
    .slice(Math.max(0, safeStart - 160), Math.min(fullText.length, safeEnd + 160))
    .replace(/\s+/g, ' ')
    .trim();

  const domRect = range.getBoundingClientRect();
  return {
    text: rawText,
    blockId,
    prefixText,
    suffixText,
    contextSentence: contextSentence || rawText,
    rect: {
      top: domRect.top,
      left: domRect.left,
      bottom: domRect.bottom,
      width: domRect.width
    }
  };
}

export function clearHighlightsInContainer(containerEl: HTMLElement | null): void {
  if (!containerEl) return;
  const marks = containerEl.querySelectorAll('mark.cs-highlight');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

function findQuoteRangeInElement(
  root: HTMLElement,
  quote: string,
  prefix: string,
  suffix: string
): Range | null {
  if (!quote) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Array<{ node: Text; start: number; end: number }> = [];
  let fullText = '';
  let current: Node | null;

  while ((current = walker.nextNode()) !== null) {
    const txt = current as Text;
    if (txt.parentElement?.closest('mark.cs-highlight, button, script, style')) continue;
    const len = txt.nodeValue?.length || 0;
    if (len === 0) continue;
    textNodes.push({ node: txt, start: fullText.length, end: fullText.length + len });
    fullText += txt.nodeValue || '';
  }

  if (!fullText) return null;

  // Collect all occurrences of quote (case-sensitive first, then normalized whitespace)
  const matches: number[] = [];
  let pos = 0;
  while (pos <= fullText.length) {
    const idx = fullText.indexOf(quote, pos);
    if (idx === -1) break;
    matches.push(idx);
    pos = idx + 1;
  }

  if (matches.length === 0) return null;

  let bestStart = matches[0];
  if (matches.length > 1 && (prefix || suffix)) {
    let bestScore = -1;
    for (const idx of matches) {
      let score = 0;
      if (prefix) {
        const tail = prefix.slice(-16);
        if (tail && fullText.slice(Math.max(0, idx - tail.length), idx) === tail) score += 2;
      }
      if (suffix) {
        const head = suffix.slice(0, 16);
        if (head && fullText.slice(idx + quote.length, idx + quote.length + head.length) === head) {
          score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestStart = idx;
      }
    }
  }

  const bestEnd = bestStart + quote.length;
  const startEntry = textNodes.find((n) => bestStart >= n.start && bestStart < n.end);
  const endEntry = textNodes.find((n) => bestEnd > n.start && bestEnd <= n.end);
  if (!startEntry || !endEntry) return null;

  try {
    const range = document.createRange();
    range.setStart(startEntry.node, bestStart - startEntry.start);
    range.setEnd(endEntry.node, bestEnd - endEntry.start);
    return range;
  } catch {
    return null;
  }
}

export function applyHighlightsInContainer(
  containerEl: HTMLElement | null,
  annotations: UserAnnotation[]
): void {
  if (!containerEl) return;
  clearHighlightsInContainer(containerEl);

  for (const ann of annotations) {
    if (!ann.quoteText) continue;
    const blockTarget = ann.blockId
      ? containerEl.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(ann.blockId)}"]`)
      : null;
    const searchRoot = blockTarget || containerEl;
    const range = findQuoteRangeInElement(
      searchRoot,
      ann.quoteText,
      ann.prefixText || '',
      ann.suffixText || ''
    );
    if (!range) continue;

    // Wrap each text segment inside the range safely (handles cross-element selections cleanly)
    const walker = document.createTreeWalker(
      range.commonAncestorContainer.nodeType === Node.TEXT_NODE
        ? range.commonAncestorContainer.parentNode || searchRoot
        : range.commonAncestorContainer,
      NodeFilter.SHOW_TEXT
    );

    const segments: Array<{ node: Text; startOffset: number; endOffset: number }> = [];
    let current: Node | null;
    while ((current = walker.nextNode()) !== null) {
      const txt = current as Text;
      if (!range.intersectsNode(txt)) continue;
      const len = txt.nodeValue?.length || 0;
      const s = txt === range.startContainer ? range.startOffset : 0;
      const e = txt === range.endContainer ? range.endOffset : len;
      if (e > s) {
        segments.push({ node: txt, startOffset: s, endOffset: e });
      }
    }

    for (const seg of segments) {
      try {
        const subRange = document.createRange();
        subRange.setStart(seg.node, seg.startOffset);
        subRange.setEnd(seg.node, seg.endOffset);
        const mark = document.createElement('mark');
        mark.className = `cs-highlight cs-highlight-${ann.color || 'yellow'}`;
        mark.dataset.annotationId = ann.id;
        mark.tabIndex = 0;
        mark.setAttribute('role', 'button');
        mark.setAttribute(
          'aria-label',
          ann.note ? `Highlighted text with note: ${ann.note}` : `Highlighted text: ${ann.quoteText}`
        );
        if (ann.note) {
          mark.title = ann.note;
        }
        subRange.surroundContents(mark);
      } catch {
        // Ignore split failures on unusual nested inline nodes
      }
    }
  }
}
