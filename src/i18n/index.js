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
 * Look up a dotted translation key with optional `{var}` interpolation.
 * Falls back cleanly to English if a key is missing.
 * @param {string} key
 * @param {Record<string, string | number>} [vars]
 * @returns {string}
 */
export function t(key, vars) {
  const dict = LOCALES[currentLang]?.ui || {};
  const fallback = LOCALES.en.ui || {};
  let template = dict[key] !== undefined ? dict[key] : fallback[key];
  if (template === undefined) return key;

  if (vars) {
    template = String(template).replace(/\{(\w+)\}/g, (_, k) =>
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
 * Get localized Guide item description & usage notes by syntax key.
 * @param {string} syntax
 * @param {{ desc: string, notes?: string }} fallback
 */
export function getLocalizedGuideItem(syntax, fallback) {
  const entry = LOCALES[currentLang]?.guideItems?.[syntax];
  if (!entry) return fallback;
  return {
    desc: entry.desc || fallback.desc,
    notes: entry.notes || fallback.notes,
  };
}

/**
 * Get localized Memory Size Ladder entries.
 */
export function getMemoryLadder() {
  return LOCALES[currentLang]?.memoryLadder || LOCALES.en.memoryLadder;
}

/**
 * Translate both double-quoted string literals (`"..."`) and `# ...` comments inside
 * Easyn source code into the active language while keeping all Easyn keywords,
 * identifiers, indentation, and line numbers intact.
 * @param {string} code
 * @returns {string}
 */
export function translateCodeComments(code) {
  const commentDict = CODE_COMMENTS[currentLang];
  const stringDict = CODE_STRINGS[currentLang];
  if ((!commentDict && !stringDict) || !code) return code;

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

      // 1. Translate double-quoted string literals in codePart
      if (stringDict && codePart.includes('"')) {
        codePart = codePart.replace(/"((?:\\.|[^"\\])*)"/g, (full, inner) => {
          const translated = stringDict[inner];
          if (translated === undefined) return full;
          return `"${translated.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        });
      }

      // 2. Translate unquoted `# ...` comment
      if (commentPart && commentDict) {
        const afterHash = commentPart.slice(1);
        const leadingSpaceMatch = afterHash.match(/^\s*/);
        const leadingSpace = leadingSpaceMatch ? leadingSpaceMatch[0] : ' ';
        const trimmed = afterHash.trim();
        if (trimmed && commentDict[trimmed]) {
          commentPart = `#${leadingSpace || ' '}${commentDict[trimmed]}`;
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
