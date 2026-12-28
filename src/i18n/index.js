/**
 * @file src/i18n/index.js
 * @description Lightweight, zero-dependency internationalization (i18n) module for Easyn.
 *
 * Supported languages:
 *  - en    : English
 *  - de    : Deutsch (German)
 *  - es    : Español (Spanish)
 *  - pt-BR : Português (Brasil)
 *  - ja    : 日本語 (Japanese)
 *  - zh-CN : 中文 (简体) (Simplified Chinese)
 */

import en from './locales/en.js';
import de from './locales/de.js';
import es from './locales/es.js';
import ptBR from './locales/pt-BR.js';
import ja from './locales/ja.js';
import zhCN from './locales/zh-CN.js';

import commentsDe from './comments/de.js';
import commentsEs from './comments/es.js';
import commentsPtBR from './comments/pt-BR.js';
import commentsJa from './comments/ja.js';
import commentsZhCN from './comments/zh-CN.js';

import stringsDe from './strings/de.js';
import stringsEs from './strings/es.js';
import stringsPtBR from './strings/pt-BR.js';
import stringsJa from './strings/ja.js';
import stringsZhCN from './strings/zh-CN.js';

import vmEn from './vm/en.js';
import vmDe from './vm/de.js';
import vmEs from './vm/es.js';
import vmPtBR from './vm/pt-BR.js';
import vmJa from './vm/ja.js';
import vmZhCN from './vm/zh-CN.js';

import guideNotesDe from './guideNotes/de.js';
import guideNotesEs from './guideNotes/es.js';
import guideNotesPtBR from './guideNotes/pt-BR.js';
import guideNotesJa from './guideNotes/ja.js';
import guideNotesZhCN from './guideNotes/zh-CN.js';

import {
  LANG_TABLES,
  getLocalizedKeyword,
  getLocalizedRegister,
} from './lang/index.js';

export const LANGUAGES = Object.freeze([
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'de', label: 'DE', nativeName: 'Deutsch' },
  { code: 'es', label: 'ES', nativeName: 'Español' },
  { code: 'pt-BR', label: 'PT-BR', nativeName: 'Português (BR)' },
  { code: 'ja', label: '日本語', nativeName: '日本語' },
  { code: 'zh-CN', label: '中文', nativeName: '中文 (简体)' },
]);

const LOCALES = {
  en,
  de,
  es,
  'pt-BR': ptBR,
  ja,
  'zh-CN': zhCN,
};

const CODE_COMMENTS = {
  de: commentsDe,
  es: commentsEs,
  'pt-BR': commentsPtBR,
  ja: commentsJa,
  'zh-CN': commentsZhCN,
};

const CODE_STRINGS = {
  de: stringsDe,
  es: stringsEs,
  'pt-BR': stringsPtBR,
  ja: stringsJa,
  'zh-CN': stringsZhCN,
};

const VM_MESSAGES = {
  en: vmEn,
  de: vmDe,
  es: vmEs,
  'pt-BR': vmPtBR,
  ja: vmJa,
  'zh-CN': vmZhCN,
};

const GUIDE_NOTES = {
  de: guideNotesDe,
  es: guideNotesEs,
  'pt-BR': guideNotesPtBR,
  ja: guideNotesJa,
  'zh-CN': guideNotesZhCN,
};

const SYNTAX_PLACEHOLDERS = {
  de: {
    dest: 'ziel', value: 'wert', left: 'links', right: 'rechts', label: 'marke',
    seconds: 'sekunden', size: 'groesse', count: 'anzahl', addr: 'adresse',
    var_name: 'var_name', initial_val: 'startwert', ptr_reg: 'zeiger_reg',
    arg: 'wert', max_len: 'max_laenge', reg: 'reg', reg1: 'reg1', reg2: 'reg2',
    val: 'wert', min: 'min', max: 'max',
  },
  es: {
    dest: 'destino', value: 'valor', left: 'izq', right: 'der', label: 'etiqueta',
    seconds: 'segundos', size: 'tamano', count: 'cantidad', addr: 'dir',
    var_name: 'var_nombre', initial_val: 'valor_inicial', ptr_reg: 'reg_puntero',
    arg: 'arg', max_len: 'tam_max', reg: 'reg', reg1: 'reg1', reg2: 'reg2',
    val: 'valor', min: 'min', max: 'max',
  },
  'pt-BR': {
    dest: 'destino', value: 'valor', left: 'esq', right: 'dir', label: 'rotulo',
    seconds: 'segundos', size: 'tamanho', count: 'quantidade', addr: 'end',
    var_name: 'nome_var', initial_val: 'valor_inicial', ptr_reg: 'reg_ponteiro',
    arg: 'arg', max_len: 'tam_max', reg: 'reg', reg1: 'reg1', reg2: 'reg2',
    val: 'valor', min: 'min', max: 'max',
  },
  ja: {
    dest: '代入先', value: '値', left: '左辺', right: '右辺', label: 'ラベル',
    seconds: '秒数', size: 'サイズ', count: '個数', addr: '番地',
    var_name: '変数名', initial_val: '初期値', ptr_reg: 'ポインタ',
    arg: '値', max_len: '最大長', reg: 'レジスタ', reg1: 'レジスタ1', reg2: 'レジスタ2',
    val: '値', min: '最小', max: '最大',
  },
  'zh-CN': {
    dest: '目标', value: '值', left: '左值', right: '右值', label: '标签',
    seconds: '秒数', size: '大小', count: '数量', addr: '地址',
    var_name: '变量名', initial_val: '初始值', ptr_reg: '指针寄存器',
    arg: '参数', max_len: '最大长度', reg: '寄存器', reg1: '寄存器1', reg2: '寄存器2',
    val: '值', min: '最小值', max: '最大值',
  },
};

const SYNTAX_STRINGS = {
  de: { 'Hello!': 'Hallo!', label: 'name' },
  es: { 'Hello!': 'Hola!', label: 'etiqueta' },
  'pt-BR': { 'Hello!': 'Ola!', label: 'rotulo' },
  ja: { 'Hello!': 'こんにちは！', label: 'ラベル' },
  'zh-CN': { 'Hello!': '你好！', label: '标签' },
};

/** Unambiguous English Easyn opcodes safe to localize even when unbackticked inside comments */
const COMMENT_STANDALONE_KEYWORDS = new Set([
  'set', 'copy', 'address', 'swap',
  'add', 'subtract', 'multiply', 'divide', 'modulo', 'increment', 'decrement', 'negate',
  'compare', 'jump_if_equal', 'jump_if_not_equal', 'jump_if_greater', 'jump_if_greater_or_equal',
  'jump_if_less', 'jump_if_less_or_equal', 'jump_if_zero', 'jump_if_not_zero',
  'push', 'pop', 'return', 'allocate', 'free',
  'print', 'println', 'print_text', 'print_number', 'print_char',
  'sleep', 'input', 'input_char', 'input_text', 'random', 'clear_screen', 'halt',
]);

/** Unambiguous English example identifiers safe to localize inside comments */
const COMMENT_STANDALONE_IDENTIFIERS = new Set([
  'nums', 'values', 'my_n', 'secret', 'box', 'ptr', 'score', 'greeting', 'arr_ptr',
  'add_and_double', 'add_two', 'target_spot', 'countdown_loop', 'loop_start', 'skip_line',
  'square_plus_one', 'fill_scores', 'print_array', 'launch_msg',
]);

const STORAGE_KEY = 'easyn:lang';

/** @type {string} */
let currentLang = detectInitialLanguage();

/** @type {Set<(lang: string) => void>} */
const listeners = new Set();

function detectInitialLanguage() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (saved && LOCALES[saved]) return saved;
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  if (typeof navigator !== 'undefined' && navigator.language) {
    const nav = navigator.language.toLowerCase();
    if (nav.startsWith('pt')) return 'pt-BR';
    if (nav.startsWith('de')) return 'de';
    if (nav.startsWith('es')) return 'es';
    if (nav.startsWith('ja')) return 'ja';
    if (nav.startsWith('zh')) return 'zh-CN';
  }
  return 'en';
}

/**
 * Get the active language code.
 * @returns {string}
 */
export function getLang() {
  return currentLang;
}

/**
 * Get the full locale dictionary object for the active language.
 */
export function getLocale() {
  return LOCALES[currentLang] || LOCALES.en;
}

/**
 * Switch the active language, persist to localStorage, update `<html lang>`, and notify listeners.
 * @param {string} langCode
 */
export function setLang(langCode) {
  if (!LOCALES[langCode]) return;
  currentLang = langCode;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, langCode);
    }
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = langCode;
    document.title = t('app.pageTitle');
    applyDomTranslations();
  }
  for (const fn of listeners) fn(langCode);
}

/**
 * Subscribe to language changes.
 * @param {(lang: string) => void} fn
 * @returns {() => void}
 */
export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Localize a canonical Easyn keyword (e.g. `set`, `print`, `allocate`) into the active language.
 * @param {string} keyword
 * @returns {string}
 */
export function localizeKeyword(keyword) {
  return getLocalizedKeyword(keyword, currentLang);
}

/**
 * Localize a canonical register name (e.g. `LAST_RESULT`) into the active language.
 * @param {string} regName
 * @returns {string}
 */
export function localizeRegister(regName) {
  return getLocalizedRegister(regName, currentLang);
}

/**
 * Translate Easyn keywords, `LAST_RESULT`, and known identifiers inside a raw code snippet
 * (outside string/char literals).
 * @param {string} snippet
 * @param {boolean} [includeIdentifiers=true]
 * @returns {string}
 */
function translateUnquotedCode(snippet, includeIdentifiers = true) {
  const table = LANG_TABLES[currentLang];
  if (!table || !snippet) return snippet;

  // Split by quoted strings/chars so we never alter string/char interiors here
  const segRegex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
  const parts = String(snippet).split(segRegex);

  return parts
    .map((part, idx) => {
      // Odd indices are quoted literals
      if (idx % 2 === 1) return part;
      return part.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (tok) => {
        if (table.registers[tok]) return table.registers[tok];
        const low = tok.toLowerCase();
        if (table.keywords[low]) return table.keywords[low];
        if (includeIdentifiers && table.identifiers[tok]) return table.identifiers[tok];
        return tok;
      });
    })
    .join('');
}

const FLAG_NAMES = ['EQUAL', 'GREATER', 'LESS', 'ZERO', 'NEGATIVE', 'OVERFLOW'];

/**
 * Translate inline backticked Easyn code (`...`), single-quoted keywords/identifiers,
 * bracketed/indexed identifiers (`[score]`, `nums[0]`), `LAST_RESULT`, and ALL-CAPS flag names
 * inside localized prose (lesson cards, Guide descriptions, notes, comments, and VM templates).
 * @param {string} text
 * @returns {string}
 */
export function localizeInlineCode(text) {
  const table = LANG_TABLES[currentLang];
  if (!table || !text) return text;
  const uiDict = LOCALES[currentLang]?.ui || {};

  // 1. Backticked code spans
  let out = String(text).replace(/`([^`]+)`/g, (_, inner) => {
    return '`' + translateUnquotedCode(inner, true) + '`';
  });

  // 2. Single-quoted multi-char keywords or example identifiers (never single letters like 'A')
  out = out.replace(/'([A-Za-z_][A-Za-z0-9_]+)'/g, (full, word) => {
    const low = word.toLowerCase();
    if (table.keywords[low]) return `'${table.keywords[low]}'`;
    if (table.identifiers[word]) return `'${table.identifiers[word]}'`;
    return full;
  });

  // 3. Bracketed example variables like `[score]`, `[name]`, `[box]`, `[ptr]`, `[nums + 1]`
  out = out.replace(/\[([A-Za-z_][A-Za-z0-9_]*)(\s*[+-]\s*[A-Za-z0-9_]+)?\]/g, (full, id, tail) => {
    if (table.identifiers[id]) return `[${table.identifiers[id]}${tail || ''}]`;
    return full;
  });

  // 4. Indexed example arrays like `nums[0]`, `values[1]`
  out = out.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\[([^\]]+)\]/g, (full, id, idx) => {
    if (table.identifiers[id]) return `${table.identifiers[id]}[${idx}]`;
    return full;
  });

  // 5. Function-call style example names like `triple(n)`, `factorial(4)`, `double(x)`
  out = out.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\(/g, (full, id) => {
    if (table.identifiers[id]) return `${table.identifiers[id]}(`;
    return full;
  });

  // 6. Standalone LAST_RESULT
  if (table.registers.LAST_RESULT) {
    out = out.replace(/\bLAST_RESULT\b/g, table.registers.LAST_RESULT);
  }

  // 7. Standalone ALL-CAPS Flag names (`EQUAL`, `GREATER`, `LESS`, `ZERO`, `NEGATIVE`, `OVERFLOW`)
  for (const flag of FLAG_NAMES) {
    const locFlag = uiDict[`flag.${flag}`];
    if (locFlag && locFlag !== flag) {
      out = out.replace(new RegExp(`\\b${flag}\\b`, 'g'), locFlag);
    }
  }

  return out;
}

/**
 * Localize a translated `# ...` comment, also rewriting unbackticked English opcodes
 * and example identifiers that appear in translated comment prose.
 * @param {string} text
 * @returns {string}
 */
function localizeCommentText(text) {
  const table = LANG_TABLES[currentLang];
  if (!table || !text) return text;
  let out = localizeInlineCode(text);
  out = out.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (tok) => {
    const low = tok.toLowerCase();
    if (tok === low && COMMENT_STANDALONE_KEYWORDS.has(low) && table.keywords[low]) {
      return table.keywords[low];
    }
    if (COMMENT_STANDALONE_IDENTIFIERS.has(tok) && table.identifiers[tok]) {
      return table.identifiers[tok];
    }
    return tok;
  });
  return out;
}

/**
 * Translate a Guide syntax header (e.g. `number name = 42`, `allocate reg, size, "label"`, `LAST_RESULT`).
 * @param {string} syntax
 * @param {boolean} [isCode=true]
 * @returns {string}
 */
export function translateGuideSyntax(syntax, isCode = true) {
  const table = LANG_TABLES[currentLang];
  if (!table || !syntax) return syntax;
  if (!isCode) return syntax;
  if (/^(1 Bit|1 Byte|Selectable Register|Memory Sizes)/.test(syntax)) {
    return syntax;
  }
  const placeholders = SYNTAX_PLACEHOLDERS[currentLang] || {};
  const strMap = SYNTAX_STRINGS[currentLang] || {};
  const segRegex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
  return String(syntax)
    .split(segRegex)
    .map((part, idx) => {
      if (idx % 2 === 1) {
        if (part.startsWith('"') && part.endsWith('"')) {
          const inner = part.slice(1, -1);
          if (strMap[inner]) return `"${strMap[inner]}"`;
        }
        return part;
      }
      return part.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (tok) => {
        if (table.registers[tok]) return table.registers[tok];
        const low = tok.toLowerCase();
        if (table.keywords[low]) return table.keywords[low];
        if (placeholders[tok]) return placeholders[tok];
        if (table.identifiers[tok]) return table.identifiers[tok];
        return tok;
      });
    })
    .join('');
}

/**
 * Look up a dotted translation key with optional `{var}` interpolation.
 * Falls back cleanly to English if a key is missing.
 * @param {string} key
 * @param {Record<string, string | number>} [vars]
 * @returns {string}
 */
export function t(key, vars) {
  const dict = LOCALES[currentLang]?.ui || {};
  const fallback = LOCALES.en.ui || {};
  const vmDict = VM_MESSAGES[currentLang] || {};
  const vmFallback = VM_MESSAGES.en || {};
  let template =
    dict[key] !== undefined
      ? dict[key]
      : vmDict[key] !== undefined
        ? vmDict[key]
        : fallback[key] !== undefined
          ? fallback[key]
          : vmFallback[key];
  if (template === undefined) return key;

  // Localize static inline Easyn keywords & LAST_RESULT before substituting user values
  template = localizeInlineCode(String(template));

  if (vars) {
    template = template.replace(/\{(\w+)\}/g, (_, k) =>
      vars[k] !== undefined ? String(vars[k]) : `{${k}}`
    );
  }
  return String(template);
}

/**
 * Get localized lesson metadata (`title`, `concept`, `summary`, `whatToWatch`, `challenge`) for a lesson ID.
 * Falls back to the English lesson object for any missing field.
 * @param {object} lesson
 */
export function getLocalizedLesson(lesson) {
  const override = LOCALES[currentLang]?.lessons?.[lesson.id];
  if (!override) return lesson;
  return {
    ...lesson,
    ...override,
    title: localizeInlineCode(override.title || lesson.title),
    concept: localizeInlineCode(override.concept || lesson.concept),
    summary: localizeInlineCode(override.summary || lesson.summary),
    whatToWatch: localizeInlineCode(override.whatToWatch || lesson.whatToWatch),
    challenge: localizeInlineCode(override.challenge || lesson.challenge),
  };
}

/**
 * Get localized Guide group title by group index (`0..7`).
 * @param {number} groupIndex
 * @param {string} fallbackTitle
 */
export function getLocalizedGuideGroupTitle(groupIndex, fallbackTitle) {
  return LOCALES[currentLang]?.guideGroups?.[groupIndex] || fallbackTitle;
}

/**
 * Get localized Guide item metadata (`syntax`, `example`, `desc`, `notes`) by syntax key.
 * @param {string} syntax
 * @param {{ desc: string, notes?: string }} fallback
 */
export function getLocalizedGuideItem(syntax, fallback) {
  const entry = LOCALES[currentLang]?.guideItems?.[syntax];
  const noteOverride = GUIDE_NOTES[currentLang]?.[syntax];
  const desc = entry?.desc || fallback.desc;
  const notes = entry?.notes || noteOverride || fallback.notes;
  return {
    syntax: entry?.syntax ? localizeInlineCode(entry.syntax) : undefined,
    example: entry?.example ? localizeInlineCode(entry.example) : undefined,
    desc: localizeInlineCode(desc),
    notes: notes ? localizeInlineCode(notes) : notes,
  };
}

/**
 * Get localized Showcase demo metadata (`title`, `summary`) by demo ID.
 * Falls back to the English demo object.
 * @param {{ id: string, title: string, summary: string }} demo
 */
export function getLocalizedShowcaseDemo(demo) {
  const override = LOCALES[currentLang]?.showcaseDemos?.[demo.id];
  return {
    title: localizeInlineCode(override?.title || demo.title),
    summary: localizeInlineCode(override?.summary || demo.summary),
  };
}

/**
 * Get localized Memory Size Ladder entries.
 */
export function getMemoryLadder() {
  return LOCALES[currentLang]?.memoryLadder || LOCALES.en.memoryLadder;
}

/**
 * Translate an entire Easyn source program into the active language:
 *  - Easyn keywords & operations (`set`, `add`, `print`, `function`, `allocate`, `halt`, ...)
 *  - `LAST_RESULT` register (`ULTIMO_RESULTADO`, `LETZTES_ERGEBNIS`, `前回結果`, `上次结果`)
 *  - Example variable, parameter, function, and label names
 *  - Double-quoted string literals (`"..."`)
 *  - `# ...` comments (including inline backticked keywords & `LAST_RESULT`)
 * Preserves indentation, line numbers, numeric/char literals, and program semantics 100%.
 * @param {string} code
 * @returns {string}
 */
export function translateCodeComments(code) {
  const table = LANG_TABLES[currentLang];
  const commentDict = CODE_COMMENTS[currentLang];
  const stringDict = CODE_STRINGS[currentLang];
  if ((!table && !commentDict && !stringDict) || !code) return code;

  return String(code)
    .split('\n')
    .map((line) => {
      let inDouble = false;
      let inSingle = false;
      let commentIdx = -1;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '\\' && (inDouble || inSingle)) {
          i++;
          continue;
        }
        if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (!inDouble && !inSingle && ch === '#') {
          commentIdx = i;
          break;
        }
      }

      let codePart = commentIdx === -1 ? line : line.slice(0, commentIdx);
      let commentPart = commentIdx === -1 ? '' : line.slice(commentIdx);

      // 1. Translate double-quoted string literals AND unquoted keywords/registers/identifiers
      if (codePart) {
        const segRegex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
        const parts = codePart.split(segRegex);
        codePart = parts
          .map((part, idx) => {
            if (idx % 2 === 1) {
              // Double-quoted string literal
              if (stringDict && part.startsWith('"') && part.endsWith('"')) {
                const inner = part.slice(1, -1);
                const translated = stringDict[inner];
                if (translated !== undefined) {
                  return `"${translated.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
                }
              }
              return part;
            }
            if (!table) return part;
            return part.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (tok) => {
              if (table.registers[tok]) return table.registers[tok];
              const low = tok.toLowerCase();
              if (table.keywords[low]) return table.keywords[low];
              if (table.identifiers[tok]) return table.identifiers[tok];
              return tok;
            });
          })
          .join('');
      }

      // 2. Translate unquoted `# ...` comment (always localize code tokens like LAST_RESULT/opcodes/vars too!)
      if (commentPart) {
        const afterHash = commentPart.slice(1);
        const leadingSpaceMatch = afterHash.match(/^\s*/);
        const leadingSpace = leadingSpaceMatch ? leadingSpaceMatch[0] : ' ';
        const trimmed = afterHash.trim();
        if (trimmed) {
          const baseComment = (commentDict && commentDict[trimmed]) || trimmed;
          commentPart = `#${leadingSpace || ' '}${localizeCommentText(baseComment)}`;
        }
      }

      return codePart + commentPart;
    })
    .join('\n');
}

/**
 * Apply translations to all static DOM elements annotated with `data-i18n`,
 * `data-i18n-placeholder`, and `data-i18n-title`.
 */
export function applyDomTranslations() {
  if (typeof document === 'undefined') return;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (key) el.setAttribute('placeholder', t(key));
  });

  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.dataset.i18nTitle;
    if (key) el.setAttribute('title', t(key));
  });
}
