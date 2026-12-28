/**
 * @file src/ui/editor.js
 * @description Interactive Easyn Code Editor with live syntax highlighting,
 * clickable line-number breakpoints, active instruction highlighting, and
 * beginner-friendly inline error diagnostics.
 */

import { t } from '../i18n/index.js';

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
 * @param {string} line
 * @returns {string}
 */
function highlightLine(line) {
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

  // Tokenize codePart cleanly
  const tokenRegex = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[[^\]]*\]|&[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*:|\b-?(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b[A-Za-z_][A-Za-z0-9_]*\b/g;

  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(codePart)) !== null) {
    result += escapeHtml(codePart.slice(lastIndex, match.index));
    const tok = match[0];
    const lower = tok.toLowerCase();

    if (tok.startsWith('"') || tok.startsWith("'")) {
      result += `<span class="tok-string">${escapeHtml(tok)}</span>`;
    } else if (tok.startsWith('[') || tok.startsWith('&')) {
      result += `<span class="tok-pointer">${escapeHtml(tok)}</span>`;
    } else if (tok.endsWith(':')) {
      result += `<span class="tok-label">${escapeHtml(tok)}</span>`;
    } else if (/^-?(?:0x[0-9a-fA-F]+|\d)/.test(tok)) {
      result += `<span class="tok-number">${escapeHtml(tok)}</span>`;
    } else if (REGS.has(tok.toUpperCase())) {
      result += `<span class="tok-reg">${escapeHtml(tok)}</span>`;
    } else if (IO_WORDS.has(lower)) {
      result += `<span class="tok-io">${escapeHtml(tok)}</span>`;
    } else if (HEAP_WORDS.has(lower)) {
      result += `<span class="tok-heap">${escapeHtml(tok)}</span>`;
    } else if (FN_WORDS.has(lower)) {
      result += `<span class="tok-fn">${escapeHtml(tok)}</span>`;
    } else if (DATA_WORDS.has(lower) || FLOW_MATH_WORDS.has(lower)) {
      result += `<span class="tok-keyword">${escapeHtml(tok)}</span>`;
    } else {
      result += escapeHtml(tok);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  result += escapeHtml(codePart.slice(lastIndex));
  if (commentPart) {
    result += `<span class="tok-comment">${escapeHtml(commentPart)}</span>`;
  }
  return result || '&nbsp;';
}

export class CodeEditorView {
  /**
   * @param {{ onChange: (code: string) => void, onToggleBreakpoint: (line: number) => void }} callbacks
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

    this._bindEvents();
  }

  _bindEvents() {
    this.textarea.addEventListener('input', () => {
      this.render();
      this.callbacks.onChange(this.textarea.value);
    });

    this.textarea.addEventListener('scroll', () => {
      this.highlightEl.scrollTop = this.textarea.scrollTop;
      this.highlightEl.scrollLeft = this.textarea.scrollLeft;
      this.gutterEl.scrollTop = this.textarea.scrollTop;
    });

    // Insert 4 spaces on Tab key for comfortable assembly formatting
    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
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
