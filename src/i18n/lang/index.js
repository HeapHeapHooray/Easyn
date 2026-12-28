/**
 * @file src/i18n/lang/index.js
 * @description Bidirectional Easyn language keyword, register, and identifier resolver
 * supporting English plus German, Spanish, Brazilian Portuguese, Japanese, and Simplified Chinese.
 *
 * Key guarantees:
 *  - English keywords & `LAST_RESULT` ALWAYS work in every language mode.
 *  - Localized keywords & `LAST_RESULT` aliases work with or without diacritics
 *    (e.g. `função` or `funcao`, `número` or `numero`, `zurück` or `zuruck`).
 *  - Every localized keyword resolves uniquely back to its canonical English opcode.
 */

import langDe from './de.js';
import langEs from './es.js';
import langPtBR from './pt-BR.js';
import langJa from './ja.js';
import langZhCN from './zh-CN.js';

export const LANG_TABLES = Object.freeze({
  de: langDe,
  es: langEs,
  'pt-BR': langPtBR,
  ja: langJa,
  'zh-CN': langZhCN,
});

/** Canonical English Easyn keywords (all 50) */
export const CANONICAL_KEYWORDS = Object.freeze(Object.keys(langDe.keywords));

/** Strip diacritics for forgiving accented input (`função` == `funcao`) */
export function stripAccents(str) {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** @type {Map<string, string>} exact lowercase alias -> canonical English keyword */
const KEYWORD_EXACT_MAP = new Map();
/** @type {Map<string, string>} accent-folded lowercase alias -> canonical English keyword */
const KEYWORD_FOLDED_MAP = new Map();
/** @type {Map<string, string>} exact uppercase alias -> canonical English register */
const REGISTER_EXACT_MAP = new Map();
/** @type {Map<string, string>} accent-folded uppercase alias -> canonical English register */
const REGISTER_FOLDED_MAP = new Map();

for (const kw of CANONICAL_KEYWORDS) {
  KEYWORD_EXACT_MAP.set(kw, kw);
  KEYWORD_FOLDED_MAP.set(stripAccents(kw), kw);
}

for (const reg of ['A', 'B', 'C', 'D', 'LAST_RESULT', 'IP', 'SP', 'FP']) {
  REGISTER_EXACT_MAP.set(reg, reg);
  REGISTER_FOLDED_MAP.set(stripAccents(reg), reg);
}

for (const table of Object.values(LANG_TABLES)) {
  for (const [canonical, localized] of Object.entries(table.keywords)) {
    const low = localized.toLowerCase();
    if (!KEYWORD_EXACT_MAP.has(low)) {
      KEYWORD_EXACT_MAP.set(low, canonical);
    }
    const folded = stripAccents(low);
    if (!KEYWORD_FOLDED_MAP.has(folded)) {
      KEYWORD_FOLDED_MAP.set(folded, canonical);
    }
  }
  if (table.extraAliases) {
    for (const [alias, canonical] of Object.entries(table.extraAliases)) {
      const low = alias.toLowerCase();
      if (!KEYWORD_EXACT_MAP.has(low)) KEYWORD_EXACT_MAP.set(low, canonical);
      const folded = stripAccents(low);
      if (!KEYWORD_FOLDED_MAP.has(folded)) KEYWORD_FOLDED_MAP.set(folded, canonical);
    }
  }
  for (const [canonical, localized] of Object.entries(table.registers)) {
    const up = localized.toUpperCase();
    REGISTER_EXACT_MAP.set(up, canonical);
    REGISTER_FOLDED_MAP.set(stripAccents(up), canonical);
  }
}

/**
 * Resolve any English or localized Easyn keyword to its canonical English keyword,
 * or return `null` if the token is not a keyword.
 * @param {string} word
 * @returns {string | null}
 */
export function resolveKeyword(word) {
  if (!word) return null;
  const low = String(word).toLowerCase();
  return KEYWORD_EXACT_MAP.get(low) || KEYWORD_FOLDED_MAP.get(stripAccents(low)) || null;
}

/**
 * Resolve any English or localized Easyn register name to its canonical uppercase name
 * (`A`, `B`, `C`, `D`, `LAST_RESULT`, `IP`, `SP`, `FP`), or return `null`.
 * @param {string} word
 * @returns {string | null}
 */
export function resolveRegister(word) {
  if (!word) return null;
  const up = String(word).toUpperCase();
  return REGISTER_EXACT_MAP.get(up) || REGISTER_FOLDED_MAP.get(stripAccents(up)) || null;
}

/**
 * Get the localized form of a canonical Easyn keyword for a given language code.
 * @param {string} canonicalKeyword
 * @param {string} langCode
 * @returns {string}
 */
export function getLocalizedKeyword(canonicalKeyword, langCode) {
  const table = LANG_TABLES[langCode];
  if (!table) return canonicalKeyword;
  return table.keywords[canonicalKeyword] || canonicalKeyword;
}

/**
 * Get the localized form of a canonical register name (e.g. `LAST_RESULT`) for a language code.
 * @param {string} canonicalReg
 * @param {string} langCode
 * @returns {string}
 */
export function getLocalizedRegister(canonicalReg, langCode) {
  const table = LANG_TABLES[langCode];
  if (!table) return canonicalReg;
  return table.registers[canonicalReg] || canonicalReg;
}
