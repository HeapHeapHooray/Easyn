/**
 * @file src/ui/editor.js
 * @description Interactive Easyn Code Editor with live syntax highlighting,
 * clickable line-number breakpoints, active instruction highlighting, and
 * beginner-friendly inline error diagnostics.
 */

import { t } from '../i18n/index.js';
import { resolveKeyword, resolveRegister } from '../i18n/lang/index.js';

const IO_WORDS = new Set([
  'print', 'println', 'print_text', 'print_number', 'print_char',
  'sleep', 'input', 'input_char', 'input_text', 'random', 'clear_screen', 'halt', 'stop',
]);

const HEAP_WORDS = new Set(['allocate', 'free']);

const FN_WORDS = new Set(['function', 'end', 'end_function', 'call', 'return', 'local', 'push', 'pop']);

const DATA_WORDS = new Set(['text', 'number', 'array', 'reserve']);

const FLOW_MATH_WORDS = new Set([
  'set', 'copy', 'read', 'write', 'address', 'swap',
  'add', 'subtract', 'multiply', 'divide', 'modulo', 'increment', 'decrement', 'negate',
  'compare', 'jump', 'jump_if_equal', 'jump_if_not_equal',
  'jump_if_greater', 'jump_if_greater_or_equal', 'jump_if_less', 'jump_if_less_or_equal',
  'jump_if_zero', 'jump_if_not_zero',
]);

const REGS = new Set(['A', 'B', 'C', 'D', 'LAST_RESULT', 'SP', 'FP', 'IP']);

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Highlight a single line of Easyn source code into HTML spans.
 * Zero-lookbehind Unicode tokenizer so all 6 languages highlight reliably in every browser.
 * @param {string} line
 * @returns {string}
 */
export function highlightLine(line) {
  // Split off comment while respecting strings
  let commentIdx = -1;
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && (inDouble || inSingle)) { i++; continue; }
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (!inDouble && !inSingle && (ch === '#' || ch === ';')) {
      commentIdx = i;
      break;
    }
  }

  const codePart = commentIdx === -1 ? line : line.slice(0, commentIdx);
  const commentPart = commentIdx === -1 ? '' : line.slice(commentIdx);

  // Identifiers come BEFORE numbers so `arg1`/`my_n2` never split — no lookbehind needed!
  const tokenRegex = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[[^\]]*\]|&[\p{L}_][\p{L}\p{M}\p{N}_]*|[\p{L}_][\p{L}\p{M}\p{N}_]*:|[\p{L}_][\p{L}\p{M}\p{N}_]*|-?(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)/gu;

  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(codePart)) !== null) {
    result += escapeHtml(codePart.slice(lastIndex, match.index));
    const tok = match[0];

    if (tok.startsWith('"') || tok.startsWith("'")) {
      result += `<span class="tok-string">${escapeHtml(tok)}</span>`;
    } else if (tok.startsWith('[') || tok.startsWith('&')) {
      result += `<span class="tok-pointer">${escapeHtml(tok)}</span>`;
    } else if (tok.endsWith(':')) {
      result += `<span class="tok-label">${escapeHtml(tok)}</span>`;
    } else if (/^-?(?:0x[0-9a-fA-F]+|\d)/.test(tok)) {
      result += `<span class="tok-number">${escapeHtml(tok)}</span>`;
    } else {
      const resolvedReg = resolveRegister(tok);
      const resolvedKw = resolveKeyword(tok);
      if (resolvedReg && REGS.has(resolvedReg)) {
        const docAttr = resolvedReg === 'LAST_RESULT' ? ' data-doc-key="LAST_RESULT"' : '';
        result += `<span class="tok-reg"${docAttr}>${escapeHtml(tok)}</span>`;
      } else if (resolvedKw && IO_WORDS.has(resolvedKw)) {
        result += `<span class="tok-io" data-doc-key="${resolvedKw}">${escapeHtml(tok)}</span>`;
      } else if (resolvedKw && HEAP_WORDS.has(resolvedKw)) {
        result += `<span class="tok-heap" data-doc-key="${resolvedKw}">${escapeHtml(tok)}</span>`;
      } else if (resolvedKw && FN_WORDS.has(resolvedKw)) {
        result += `<span class="tok-fn" data-doc-key="${resolvedKw}">${escapeHtml(tok)}</span>`;
      } else if (resolvedKw && (DATA_WORDS.has(resolvedKw) || FLOW_MATH_WORDS.has(resolvedKw))) {
        result += `<span class="tok-keyword" data-doc-key="${resolvedKw}">${escapeHtml(tok)}</span>`;
      } else {
        result += escapeHtml(tok);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  result += escapeHtml(codePart.slice(lastIndex));
  if (commentPart) {
    result += `<span class="tok-comment">${escapeHtml(commentPart)}</span>`;
  }
  return result || '&nbsp;';
}

/**
 * Highlight a multi-line Easyn source snippet into HTML (used by Guide previews too).
 * @param {string} code
 * @returns {string}
 */
export function highlightEasynCode(code) {
  return String(code ?? '')
    .split('\n')
    .map((line) => highlightLine(line))
    .join('\n');
}

export class CodeEditorView {
  /**
   * @param {{
   *   onChange: (code: string) => void,
   *   onToggleBreakpoint: (line: number) => void,
   *   getKeywordDoc?: (canonicalKey: string) => { groupTitle: string, syntax: string, localizedSyntax: string, desc: string, exampleHtml: string, hasUsage: boolean } | null,
   *   onOpenGuideItem?: (syntax: string) => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.textarea = document.getElementById('code-editor');
    this.highlightEl = document.getElementById('editor-highlight');
    this.gutterEl = document.getElementById('editor-gutter');
    this.errorsEl = document.getElementById('parse-errors');

    /** @type {Set<number>} */
    this.breakpoints = new Set();
    this.activeLine = null;
    this.lastLine = null;
    /** @type {Set<number>} */
    this.errorLines = new Set();

    // Floating Guide Hover Card for keywords in code
    this.hoverCardEl = null;
    this.hoverShowTimer = null;
    this.hoverHideTimer = null;
    this.hoveredSpan = null;
    this.activeHoverKey = null;
    this.activeHoverSyntax = null;
    this.isPointerInHoverCard = false;

    this._createHoverCard();
    this._bindEvents();
  }

  _createHoverCard() {
    if (typeof document === 'undefined') return;
    const card = document.createElement('div');
    card.id = 'keyword-hover-card';
    card.className = 'keyword-hover-card hidden';
    card.setAttribute('role', 'tooltip');
    card.addEventListener('mouseenter', () => {
      this.isPointerInHoverCard = true;
      clearTimeout(this.hoverHideTimer);
    });
    card.addEventListener('mouseleave', () => {
      this.isPointerInHoverCard = false;
      this._scheduleHideHover();
    });
    card.addEventListener('click', (e) => {
      const btn = e.target.closest('.khc-open-guide');
      if (btn && this.activeHoverSyntax && this.callbacks.onOpenGuideItem) {
        const syn = this.activeHoverSyntax;
        this._hideHoverCard();
        this.callbacks.onOpenGuideItem(syn);
      }
    });
    document.body.appendChild(card);
    this.hoverCardEl = card;
  }

  _findDocSpanAtPoint(clientX, clientY) {
    const rect = this.textarea.getBoundingClientRect();
    const style = window.getComputedStyle(this.textarea);
    const padTop = parseFloat(style.paddingTop) || 10;
    const lineHeight = parseFloat(style.lineHeight) || 21;
    const relY = clientY - rect.top + this.textarea.scrollTop - padTop;
    if (relY < 0) return null;

    const lineIdx = Math.floor(relY / lineHeight);
    const lineEl = this.highlightEl.children[lineIdx];
    if (!lineEl) return null;

    const spans = lineEl.querySelectorAll('[data-doc-key]');
    for (const span of spans) {
      const r = span.getBoundingClientRect();
      if (clientX >= r.left - 2 && clientX <= r.right + 2 && clientY >= r.top - 1 && clientY <= r.bottom + 1) {
        return span;
      }
    }
    return null;
  }

  _showHoverForSpan(span) {
    if (!this.hoverCardEl || !this.callbacks.getKeywordDoc) return;
    const key = span.dataset.docKey;
    const entry = this.callbacks.getKeywordDoc(key);
    if (!entry) return;

    if (this.hoveredSpan && this.hoveredSpan !== span) {
      this.hoveredSpan.classList.remove('tok-hover-active');
    }
    this.hoveredSpan = span;
    span.classList.add('tok-hover-active');
    this.activeHoverKey = key;
    this.activeHoverSyntax = entry.syntax;

    const actionHtml = entry.hasUsage
      ? `<button type="button" class="btn btn-accent btn-xs khc-open-guide">${escapeHtml(t('guide.seeExample'))}</button>`
      : '';

    this.hoverCardEl.innerHTML = `
      <div class="khc-group">${escapeHtml(entry.groupTitle)}</div>
      <div class="khc-syntax mono">${escapeHtml(entry.localizedSyntax)}</div>
      <div class="khc-desc">${escapeHtml(entry.desc)}</div>
      <pre class="khc-example mono">${entry.exampleHtml}</pre>
      ${actionHtml ? `<div class="khc-actions">${actionHtml}</div>` : ''}
    `;

    this.hoverCardEl.classList.remove('hidden');

    // Position cleanly above the hovered keyword (or below if near the top edge)
    const tokenRect = span.getBoundingClientRect();
    const cardRect = this.hoverCardEl.getBoundingClientRect();
    const margin = 10;
    const gap = 8;

    let top = tokenRect.top - cardRect.height - gap;
    if (top < margin) {
      top = tokenRect.bottom + gap;
    }
    if (top + cardRect.height > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - cardRect.height - margin);
    }

    let left = tokenRect.left;
    if (left + cardRect.width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - cardRect.width - margin);
    }
    if (left < margin) left = margin;

    this.hoverCardEl.style.top = `${Math.round(top)}px`;
    this.hoverCardEl.style.left = `${Math.round(left)}px`;
  }

  _scheduleHideHover() {
    clearTimeout(this.hoverShowTimer);
    clearTimeout(this.hoverHideTimer);
    this.hoverHideTimer = setTimeout(() => {
      if (!this.isPointerInHoverCard) {
        this._hideHoverCard();
      }
    }, 180);
  }

  _hideHoverCard() {
    clearTimeout(this.hoverShowTimer);
    clearTimeout(this.hoverHideTimer);
    if (this.hoveredSpan) {
      this.hoveredSpan.classList.remove('tok-hover-active');
      this.hoveredSpan = null;
    }
    this.activeHoverKey = null;
    this.activeHoverSyntax = null;
    if (this.hoverCardEl) {
      this.hoverCardEl.classList.add('hidden');
    }
  }

  _bindEvents() {
    this.textarea.addEventListener('input', () => {
      this._hideHoverCard();
      this.render();
      this.callbacks.onChange(this.textarea.value);
    });

    this.textarea.addEventListener('scroll', () => {
      this._hideHoverCard();
      this.highlightEl.scrollTop = this.textarea.scrollTop;
      this.highlightEl.scrollLeft = this.textarea.scrollLeft;
      this.gutterEl.scrollTop = this.textarea.scrollTop;
    });

    this.textarea.addEventListener('mousemove', (e) => {
      if (!this.callbacks.getKeywordDoc) return;
      const span = this._findDocSpanAtPoint(e.clientX, e.clientY);
      if (!span) {
        if (this.activeHoverKey) this._scheduleHideHover();
        else clearTimeout(this.hoverShowTimer);
        return;
      }

      clearTimeout(this.hoverHideTimer);
      if (span === this.hoveredSpan && !this.hoverCardEl?.classList.contains('hidden')) {
        return;
      }

      // If card is already open on another keyword, switch immediately; otherwise brief 150ms hover delay
      const delay = this.hoverCardEl && !this.hoverCardEl.classList.contains('hidden') ? 40 : 150;
      clearTimeout(this.hoverShowTimer);
      this.hoverShowTimer = setTimeout(() => {
        this._showHoverForSpan(span);
      }, delay);
    });

    this.textarea.addEventListener('mouseleave', () => {
      this._scheduleHideHover();
    });

    // Insert 4 spaces on Tab key for comfortable assembly formatting
    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this._hideHoverCard();
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        this._hideHoverCard();
        const start = this.textarea.selectionStart;
        const end = this.textarea.selectionEnd;
        const val = this.textarea.value;
        this.textarea.value = val.slice(0, start) + '    ' + val.slice(end);
        this.textarea.selectionStart = this.textarea.selectionEnd = start + 4;
        this.render();
        this.callbacks.onChange(this.textarea.value);
      }
    });

    this.gutterEl.addEventListener('click', (e) => {
      const lineEl = e.target.closest('.gutter-line');
      if (!lineEl) return;
      const lineNum = Number(lineEl.dataset.line);
      if (this.breakpoints.has(lineNum)) {
        this.breakpoints.delete(lineNum);
      } else {
        this.breakpoints.add(lineNum);
      }
      this.render();
      this.callbacks.onToggleBreakpoint(lineNum);
    });
  }

  setCode(code) {
    this.textarea.value = code;
    this.breakpoints.clear();
    this.render();
  }

  getCode() {
    return this.textarea.value;
  }

  insertSnippet(snippet) {
    const start = this.textarea.selectionStart ?? this.textarea.value.length;
    const end = this.textarea.selectionEnd ?? start;
    const val = this.textarea.value;
    this.textarea.value = val.slice(0, start) + snippet + val.slice(end);
    this.textarea.selectionStart = this.textarea.selectionEnd = start + snippet.length;
    this.textarea.focus();
    this.render();
    this.callbacks.onChange(this.textarea.value);
  }

  setExecutionLines(activeLine, lastLine) {
    this.activeLine = activeLine;
    this.lastLine = lastLine;
    this.render();

    // Gently keep the active executing line scrolled into view
    if (activeLine && activeLine > 0) {
      const targetTop = (activeLine - 1) * 21;
      const viewTop = this.textarea.scrollTop;
      const viewBottom = viewTop + this.textarea.clientHeight - 42;
      if (targetTop < viewTop || targetTop > viewBottom) {
        this.textarea.scrollTop = Math.max(0, targetTop - 80);
      }
    }
  }

  setErrors(errors) {
    this.errorLines = new Set(errors.map((e) => e.line));
    if (!errors || errors.length === 0) {
      this.errorsEl.classList.add('hidden');
      this.errorsEl.innerHTML = '';
    } else {
      this.errorsEl.classList.remove('hidden');
      this.errorsEl.innerHTML = errors
        .map(
          (e) =>
            `<div class="parse-error-item"><strong>${escapeHtml(t('editor.line', { line: e.line }))}</strong> ${escapeHtml(e.message)}</div>`
        )
        .join('');
    }
    this.render();
  }

  render() {
    const lines = this.textarea.value.split('\n');
    let gutterHtml = '';
    let highlightHtml = '';

    for (let i = 0; i < lines.length; i++) {
      const lineNum = i + 1;
      const classes = [];
      if (this.activeLine === lineNum) classes.push('active-line');
      else if (this.lastLine === lineNum) classes.push('last-line');
      if (this.errorLines.has(lineNum)) classes.push('error-line');

      const bpClass = this.breakpoints.has(lineNum) ? ' has-bp' : '';
      const clsStr = classes.join(' ');

      gutterHtml += `<div class="gutter-line ${clsStr}${bpClass}" data-line="${lineNum}" title="Click to toggle breakpoint on line ${lineNum}"><span class="bp-dot"></span><span>${lineNum}</span></div>`;
      highlightHtml += `<span class="code-line-bg ${clsStr}">${highlightLine(lines[i])}</span>`;
    }

    this.gutterEl.innerHTML = gutterHtml;
    this.highlightEl.innerHTML = highlightHtml;
    this.highlightEl.scrollTop = this.textarea.scrollTop;
    this.highlightEl.scrollLeft = this.textarea.scrollLeft;
    this.gutterEl.scrollTop = this.textarea.scrollTop;
  }
}
