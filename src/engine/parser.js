/**
 * @file src/engine/parser.js
 * @description Tokenizer and Assembler for the Easyn programming language.
 *
 * Design Philosophy:
 *  - Every instruction is a plain, readable English word — zero cryptic mnemonics.
 *  - Errors are written for beginners: they cite the line number, explain what
 *    went wrong in plain language, and suggest how to fix it.
 *  - Functions can be defined anywhere in the file (top or bottom) and support
 *    named parameters backed by real Stack Frame offsets (`[FP + 2]`, etc.).
 */

import { ALL_REGISTERS, MEMORY_ZONES } from './constants.js';
import { resolveKeyword, resolveRegister } from '../i18n/lang/index.js';

const REGISTER_SET = new Set(ALL_REGISTERS);
const IDENT_REGEX = /^[\p{L}_][\p{L}\p{M}\p{N}_]*$/u;

/**
 * Complete catalog of valid Easyn opcodes and their expected argument counts.
 * `min` and `max` refer to comma-separated operands after the instruction word.
 */
export const INSTRUCTION_SPECS = Object.freeze({
  // Data movement & memory
  set: { min: 2, max: 2, category: 'memory' },
  copy: { min: 2, max: 2, category: 'memory' },
  read: { min: 2, max: 2, category: 'memory' },
  write: { min: 2, max: 2, category: 'memory' },
  address: { min: 2, max: 2, category: 'memory' },
  swap: { min: 2, max: 2, category: 'memory' },

  // Calculator math (ALU)
  add: { min: 2, max: 2, category: 'math' },
  subtract: { min: 2, max: 2, category: 'math' },
  multiply: { min: 2, max: 2, category: 'math' },
  divide: { min: 2, max: 2, category: 'math' },
  modulo: { min: 2, max: 2, category: 'math' },
  increment: { min: 1, max: 1, category: 'math' },
  decrement: { min: 1, max: 1, category: 'math' },
  negate: { min: 1, max: 1, category: 'math' },

  // Comparisons & flow control
  compare: { min: 2, max: 2, category: 'flow' },
  jump: { min: 1, max: 1, category: 'flow' },
  jump_if_equal: { min: 1, max: 1, category: 'flow' },
  jump_if_not_equal: { min: 1, max: 1, category: 'flow' },
  jump_if_greater: { min: 1, max: 1, category: 'flow' },
  jump_if_greater_or_equal: { min: 1, max: 1, category: 'flow' },
  jump_if_less: { min: 1, max: 1, category: 'flow' },
  jump_if_less_or_equal: { min: 1, max: 1, category: 'flow' },
  jump_if_zero: { min: 1, max: 1, category: 'flow' },
  jump_if_not_zero: { min: 1, max: 1, category: 'flow' },

  // Stack & functions
  push: { min: 1, max: 1, category: 'stack' },
  pop: { min: 1, max: 1, category: 'stack' },
  local: { min: 1, max: 2, category: 'stack' },
  call: { min: 1, max: 1, category: 'stack' }, // call fn OR call fn(a, b) parsed specially
  return: { min: 0, max: 1, category: 'stack' },

  // Heap (dynamic memory)
  allocate: { min: 2, max: 3, category: 'heap' },
  free: { min: 1, max: 1, category: 'heap' },

  // Built-in external procedures (real words — no int 0x80!)
  print: { min: 1, max: 1, category: 'io' },
  println: { min: 0, max: 1, category: 'io' },
  print_text: { min: 1, max: 1, category: 'io' },
  print_number: { min: 1, max: 1, category: 'io' },
  print_char: { min: 1, max: 1, category: 'io' },
  sleep: { min: 1, max: 1, category: 'io' },
  input: { min: 1, max: 1, category: 'io' },
  input_char: { min: 1, max: 1, category: 'io' },
  input_text: { min: 1, max: 2, category: 'io' },
  random: { min: 3, max: 3, category: 'io' },
  clear_screen: { min: 0, max: 0, category: 'io' },
  halt: { min: 0, max: 0, category: 'flow' },
  stop: { min: 0, max: 0, category: 'flow' },
});

/** Helpful hints when someone accidentally types a classic assembly mnemonic */
const MNEMONIC_HINTS = {
  mov: 'Easyn uses plain words! Try `set A, 10` or `copy A, B` instead of `mov`.',
  lea: 'Easyn uses plain words! Try `address A, my_var` or `set A, my_var` instead of `lea`.',
  sub: 'Easyn uses full words! Try `subtract A, B` instead of `sub`.',
  mul: 'Easyn uses full words! Try `multiply A, B` instead of `mul`.',
  div: 'Easyn uses full words! Try `divide A, B` instead of `div`.',
  mod: 'Easyn uses full words! Try `modulo A, B` instead of `mod`.',
  inc: 'Easyn uses full words! Try `increment A` instead of `inc`.',
  dec: 'Easyn uses full words! Try `decrement A` instead of `dec`.',
  cmp: 'Easyn uses full words! Try `compare A, B` instead of `cmp`.',
  jmp: 'Easyn uses full words! Try `jump label_name` instead of `jmp`.',
  je: 'Easyn uses full words! Try `jump_if_equal label_name` instead of `je`.',
  jne: 'Easyn uses full words! Try `jump_if_not_equal label_name` instead of `jne`.',
  jg: 'Easyn uses full words! Try `jump_if_greater label_name` instead of `jg`.',
  jl: 'Easyn uses full words! Try `jump_if_less label_name` instead of `jl`.',
  jz: 'Easyn uses full words! Try `jump_if_zero label_name` instead of `jz`.',
  jnz: 'Easyn uses full words! Try `jump_if_not_zero label_name` instead of `jnz`.',
  ret: 'Easyn uses full words! Try `return` instead of `ret`.',
  int: 'Easyn has no cryptic interrupts like `int 0x80`! Use plain words like `print [msg]`, `sleep 1`, `input A`, or `allocate A, 4`.',
  syscall: 'Easyn has no cryptic syscalls! Use plain words like `print [msg]`, `sleep 1`, `input A`, or `allocate A, 4`.',
  malloc: 'Try `allocate A, 4` to request Heap memory in Easyn!',
  scanf: 'Easyn uses plain words! Try `input A` for a number, `input_char A` for a character, or `input_text [buffer]` for text.',
  gets: 'Try `input_text [buffer]` to read user text safely into memory!',
  readline: 'Try `input_text [buffer]` to read user text into memory!',
  cin: 'Try `input A` (number), `input_char A` (character), or `input_text [buffer]` (text)!',
};

/**
 * Strip `#` or `;` comments from a line while preserving quoted strings and chars.
 * @param {string} line
 * @returns {string}
 */
function stripComment(line) {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && (inDouble || inSingle)) {
      i++;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (!inDouble && !inSingle && (ch === '#' || ch === ';')) {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Split an argument list by top-level commas (ignoring commas inside quotes, brackets, or parens).
 * @param {string} text
 * @returns {string[]}
 */
function splitArguments(text) {
  const result = [];
  let current = '';
  let inDouble = false;
  let inSingle = false;
  let bracketDepth = 0;
  let parenDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && (inDouble || inSingle)) {
      current += ch;
      if (i + 1 < text.length) current += text[++i];
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
    } else if (!inDouble && !inSingle) {
      if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth--;
      else if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;

      if (ch === ',' && bracketDepth === 0 && parenDepth === 0) {
        result.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    } else {
      current += ch;
    }
  }

  if (current.trim().length > 0 || result.length > 0) {
    result.push(current.trim());
  }
  return result;
}

/**
 * Unescape a double-quoted string literal.
 * @param {string} raw
 * @param {number} line
 * @returns {string}
 */
function parseStringLiteral(raw, line) {
  if (!raw.startsWith('"') || !raw.endsWith('"') || raw.length < 2) {
    throw createParseError(line, `Expected a double-quoted text string, found \`${raw}\`.`);
  }
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\' && i + 1 < inner.length) {
      const next = inner[++i];
      if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else if (next === '"') out += '"';
      else if (next === '\\') out += '\\';
      else if (next === '0') out += '\0';
      else out += next;
    } else {
      out += inner[i];
    }
  }
  return out;
}

/**
 * Parse a single-quoted character literal such as `'A'` or `'\n'`.
 * @param {string} raw
 * @param {number} line
 * @returns {{ type: 'char', value: number, char: string }}
 */
function parseCharLiteral(raw, line) {
  if (!raw.startsWith("'") || !raw.endsWith("'") || raw.length < 3) {
    throw createParseError(line, `Invalid character literal \`${raw}\`. Example: 'A'`);
  }
  const inner = raw.slice(1, -1);
  let ch;
  if (inner === '\\n') ch = '\n';
  else if (inner === '\\t') ch = '\t';
  else if (inner === '\\0') ch = '\0';
  else if (inner === "\\'") ch = "'";
  else if (inner === '\\\\') ch = '\\';
  else if (inner.length === 1) ch = inner;
  else {
    throw createParseError(
      line,
      `Character literal \`${raw}\` must contain a single character. Use double quotes for text strings like "${inner}".`
    );
  }
  return { type: 'char', value: ch.charCodeAt(0), char: ch };
}

/**
 * Parse an atomic value (number, char, register, or symbol — never brackets).
 * @param {string} token
 * @param {number} line
 */
function parseAtom(token, line) {
  const t = token.trim();
  if (!t) {
    throw createParseError(line, 'Expected a value, register, or variable name.');
  }

  // String literal
  if (t.startsWith('"')) {
    return { type: 'string', value: parseStringLiteral(t, line) };
  }

  // Char literal
  if (t.startsWith("'")) {
    return parseCharLiteral(t, line);
  }

  // Explicit address-of operator (&name)
  if (t.startsWith('&')) {
    const sym = t.slice(1).trim();
    if (!IDENT_REGEX.test(sym)) {
      throw createParseError(line, `Invalid address-of target \`${t}\`. Expected something like &score.`);
    }
    return { type: 'symbol', name: sym, explicitAddress: true };
  }

  // Hex number (e.g., 0x10)
  if (/^-?0x[0-9a-fA-F]+$/.test(t)) {
    return { type: 'number', value: parseInt(t, 16) };
  }

  // Decimal number (integer or float like 0.5 for sleep)
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    return { type: 'number', value: Number(t) };
  }

  // Register (supports English & localized aliases like ULTIMO_RESULTADO, LETZTES_ERGEBNIS, 前回結果, 上次结果)
  const resolvedReg = resolveRegister(t);
  if (resolvedReg && REGISTER_SET.has(resolvedReg)) {
    return { type: 'register', name: resolvedReg };
  }

  // Identifier (data label, code label, function parameter, or local variable — full Unicode support!)
  if (IDENT_REGEX.test(t)) {
    return { type: 'symbol', name: t, explicitAddress: false };
  }

  throw createParseError(
    line,
    `Could not understand \`${t}\`. Expected a number, register (A-D), label, or [memory_address].`
  );
}

/**
 * Parse any Easyn operand, including bracketed memory dereferences `[base + offset]`.
 * @param {string} raw
 * @param {number} line
 */
function parseOperand(raw, line) {
  const t = raw.trim();
  if (!t) {
    throw createParseError(line, 'Missing argument after comma.');
  }

  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim();
    if (!inner) {
      throw createParseError(line, 'Empty brackets `[]`. Put a memory address, register, or label inside, e.g. `[A]` or `[greeting]`.');
    }

    // Check for pointer arithmetic inside brackets: `base + offset` or `base - offset`
    const arithMatch = inner.match(/^(.+?)\s*([+-])\s*(.+)$/);
    if (arithMatch) {
      const base = parseAtom(arithMatch[1], line);
      const op = arithMatch[2];
      const offset = parseAtom(arithMatch[3], line);
      return {
        type: 'memory',
        base,
        op,
        offset,
        raw: t,
      };
    }

    return {
      type: 'memory',
      base: parseAtom(inner, line),
      op: null,
      offset: null,
      raw: t,
    };
  }

  if (t.startsWith('[') || t.endsWith(']')) {
    throw createParseError(line, `Unmatched bracket in \`${t}\`. Memory lookups need both \`[\` and \`]\`, like \`[A]\`.`);
  }

  return parseAtom(t, line);
}

/**
 * Create a structured, beginner-friendly parse error.
 * @param {number} line
 * @param {string} message
 * @returns {{ line: number, message: string, isEasynError: true }}
 */
function createParseError(line, message) {
  return { line, message, isEasynError: true };
}

/**
 * Validate identifier names so users don't accidentally shadow registers.
 * @param {string} name
 * @param {number} line
 * @param {string} kind
 */
function assertValidIdentifier(name, line, kind) {
  if (!IDENT_REGEX.test(name)) {
    throw createParseError(
      line,
      `Invalid ${kind} name \`${name}\`. Use letters, numbers, and underscores (starting with a letter or _).`
    );
  }
  const resolvedReg = resolveRegister(name);
  if (resolvedReg && REGISTER_SET.has(resolvedReg)) {
    throw createParseError(
      line,
      `Cannot name a ${kind} \`${name}\` because \`${name}\` is a Calculator Register.`
    );
  }
}

/**
 * Parse and assemble an Easyn source string into an executable program object.
 *
 * @param {string} source
 * @returns {{
 *   ok: boolean,
 *   errors: Array<{ line: number, message: string }>,
 *   program?: {
 *     source: string,
 *     instructions: Array<object>,
 *     initialMemory: number[],
 *     initialCellMeta: Array<object | null>,
 *     dataSymbols: Record<string, { name: string, address: number, type: string, length: number }>,
 *     labels: Record<string, number>,
 *     functions: Record<string, { name: string, params: string[], startIndex: number, endIndex: number, line: number }>,
 *     entryPoint: number | null,
 *     nextTopLevel: Record<number, number | null>,
 *     dataUsed: number,
 *   }
 * }}
 */
export function parseProgram(source) {
  const lines = String(source ?? '').split(/\r?\n/);
  const errors = [];

  const initialMemory = new Array(256).fill(0);
  const initialCellMeta = new Array(256).fill(null);
  let nextDataAddress = MEMORY_ZONES.DATA.start;

  /** @type {Record<string, { name: string, address: number, type: string, length: number }>} */
  const dataSymbols = {};
  /** @type {Record<string, number>} */
  const labels = {};
  /** @type {Record<string, { name: string, params: string[], startIndex: number, endIndex: number, line: number }>} */
  const functions = {};
  /** @type {Array<object>} */
  const instructions = [];

  /** @type {{ name: string, params: string[], startIndex: number, line: number } | null} */
  let currentFunction = null;

  const allocStaticData = (count, line, name) => {
    if (nextDataAddress + count - 1 > MEMORY_ZONES.DATA.end) {
      throw createParseError(
        line,
        `Out of Static Data memory while declaring \`${name}\` (Static Data holds addresses ${MEMORY_ZONES.DATA.start}–${MEMORY_ZONES.DATA.end}). Tip: Use \`allocate\` for larger dynamic Heap memory!`
      );
    }
    const addr = nextDataAddress;
    nextDataAddress += count;
    return addr;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const cleaned = stripComment(lines[idx]).trim();
    if (!cleaned) continue;

    try {
      const firstSpace = cleaned.search(/\s/);
      const firstWord = firstSpace === -1 ? cleaned : cleaned.slice(0, firstSpace);
      const afterFirstWord = firstSpace === -1 ? '' : cleaned.slice(firstSpace + 1).trim();
      const canonicalFirst = resolveKeyword(firstWord);

      /* ---------------- Data Declarations ---------------- */
      // 1. text greeting = "Hello!" (or localized: texto / 文字列 / 文本)
      if (canonicalFirst === 'text') {
        const textMatch = afterFirstWord.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(.+)$/u);
        if (textMatch) {
          if (currentFunction) {
            throw createParseError(lineNum, 'Declare `text` data outside of functions (at the top of your program).');
          }
          const name = textMatch[1];
          assertValidIdentifier(name, lineNum, 'data label');
          if (dataSymbols[name]) {
            throw createParseError(lineNum, `Data name \`${name}\` is already defined.`);
          }
          const strVal = parseStringLiteral(textMatch[2].trim(), lineNum);
          const startAddr = allocStaticData(strVal.length + 1, lineNum, name);

          for (let i = 0; i < strVal.length; i++) {
            const code = strVal.charCodeAt(i);
            initialMemory[startAddr + i] = code;
            initialCellMeta[startAddr + i] = {
              zone: 'data',
              label: i === 0 ? name : `${name}[${i}]`,
              baseLabel: name,
              kind: 'text',
              offset: i,
            };
          }
          // Null terminator
          initialMemory[startAddr + strVal.length] = 0;
          initialCellMeta[startAddr + strVal.length] = {
            zone: 'data',
            label: `${name}[end]`,
            baseLabel: name,
            kind: 'text',
            offset: strVal.length,
            isTerminator: true,
          };

          dataSymbols[name] = {
            name,
            address: startAddr,
            type: 'text',
            length: strVal.length + 1,
          };
          continue;
        }
      }

      // 2. number score = 42 (or localized: zahl / número / 数値 / 数字)
      if (canonicalFirst === 'number') {
        const numMatch = afterFirstWord.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*=\s*(.+)$/u);
        if (numMatch) {
          if (currentFunction) {
            throw createParseError(lineNum, 'Declare `number` static data outside of functions, or use `local` inside a function!');
          }
          const name = numMatch[1];
          assertValidIdentifier(name, lineNum, 'data label');
          if (dataSymbols[name]) {
            throw createParseError(lineNum, `Data name \`${name}\` is already defined.`);
          }
          const atom = parseAtom(numMatch[2].trim(), lineNum);
          if (atom.type !== 'number' && atom.type !== 'char') {
            throw createParseError(lineNum, `\`number ${name}\` must be initialized with a number or character (e.g., \`number score = 42\`).`);
          }
          const startAddr = allocStaticData(1, lineNum, name);
          initialMemory[startAddr] = atom.value;
          initialCellMeta[startAddr] = {
            zone: 'data',
            label: name,
            baseLabel: name,
            kind: 'number',
            offset: 0,
          };
          dataSymbols[name] = { name, address: startAddr, type: 'number', length: 1 };
          continue;
        }
      }

      // 3. array scores = [10, 20, 30] (or localized: liste / lista / 配列 / 数组)
      if (canonicalFirst === 'array') {
        const arrMatch = afterFirstWord.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*=\s*\[(.*)\]$/u);
        if (arrMatch) {
          if (currentFunction) {
            throw createParseError(lineNum, 'Declare `array` static data outside of functions (or use `allocate` for dynamic Heap arrays).');
          }
          const name = arrMatch[1];
          assertValidIdentifier(name, lineNum, 'data label');
          if (dataSymbols[name]) {
            throw createParseError(lineNum, `Data name \`${name}\` is already defined.`);
          }
          const rawItems = arrMatch[2].trim() ? splitArguments(arrMatch[2]) : [];
          if (rawItems.length === 0) {
            throw createParseError(lineNum, `Array \`${name}\` needs at least one value, e.g. \`array ${name} = [10, 20, 30]\`.`);
          }
          const values = rawItems.map((item) => {
            const atom = parseAtom(item, lineNum);
            if (atom.type !== 'number' && atom.type !== 'char') {
              throw createParseError(lineNum, `Array items must be numbers or characters, found \`${item}\`.`);
            }
            return atom.value;
          });
          const startAddr = allocStaticData(values.length, lineNum, name);
          values.forEach((val, i) => {
            initialMemory[startAddr + i] = val;
            initialCellMeta[startAddr + i] = {
              zone: 'data',
              label: i === 0 ? `${name}[0]` : `${name}[${i}]`,
              baseLabel: name,
              kind: 'array',
              offset: i,
            };
          });
          dataSymbols[name] = { name, address: startAddr, type: 'array', length: values.length };
          continue;
        }
      }

      // 4. reserve buffer, 8 (or localized: reserviere / reservar / 予約 / 预留)
      if (canonicalFirst === 'reserve') {
        const resMatch = afterFirstWord.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*,\s*(.+)$/u);
        if (resMatch) {
          if (currentFunction) {
            throw createParseError(lineNum, 'Declare `reserve` static buffers outside of functions (or use `allocate` for Heap memory).');
          }
          const name = resMatch[1];
          assertValidIdentifier(name, lineNum, 'buffer label');
          if (dataSymbols[name]) {
            throw createParseError(lineNum, `Data name \`${name}\` is already defined.`);
          }
          const countAtom = parseAtom(resMatch[2].trim(), lineNum);
          if (countAtom.type !== 'number' || !Number.isInteger(countAtom.value) || countAtom.value <= 0) {
            throw createParseError(lineNum, `\`reserve\` size must be a positive whole number (e.g., \`reserve ${name}, 8\`).`);
          }
          const startAddr = allocStaticData(countAtom.value, lineNum, name);
          for (let i = 0; i < countAtom.value; i++) {
            initialMemory[startAddr + i] = 0;
            initialCellMeta[startAddr + i] = {
              zone: 'data',
              label: `${name}[${i}]`,
              baseLabel: name,
              kind: 'buffer',
              offset: i,
            };
          }
          dataSymbols[name] = { name, address: startAddr, type: 'buffer', length: countAtom.value };
          continue;
        }
      }

      /* ---------------- Function Definitions ---------------- */
      if (canonicalFirst === 'function') {
        const fnMatch = afterFirstWord.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*(?:\(([^)]*)\))?\s*:$/u);
        if (fnMatch) {
          if (currentFunction) {
            throw createParseError(
              lineNum,
              `Cannot start function \`${fnMatch[1]}\` inside function \`${currentFunction.name}\`. Close \`${currentFunction.name}\` with \`end\` first.`
            );
          }
          const fnName = fnMatch[1];
          assertValidIdentifier(fnName, lineNum, 'function');
          if (functions[fnName]) {
            throw createParseError(lineNum, `Function \`${fnName}\` is already defined.`);
          }
          const rawParams = fnMatch[2] ? fnMatch[2].trim() : '';
          const params = rawParams
            ? splitArguments(rawParams).map((p) => {
                assertValidIdentifier(p, lineNum, 'parameter');
                return p;
              })
            : [];

          const uniqueParams = new Set(params);
          if (uniqueParams.size !== params.length) {
            throw createParseError(lineNum, `Function \`${fnName}\` has duplicate parameter names.`);
          }

          currentFunction = {
            name: fnName,
            params,
            startIndex: instructions.length,
            endIndex: instructions.length,
            line: lineNum,
          };
          functions[fnName] = currentFunction;
          continue;
        }
      }

      if (firstSpace === -1 && (canonicalFirst === 'end' || canonicalFirst === 'end_function')) {
        if (!currentFunction) {
          throw createParseError(lineNum, 'Found `end` without a matching `function name:` block.');
        }
        // Emit an implicit safe return if the function body didn't end with one
        const lastInst = instructions[instructions.length - 1];
        if (!lastInst || lastInst.fnContext !== currentFunction.name || lastInst.opcode !== 'return') {
          instructions.push({
            index: instructions.length,
            line: lineNum,
            opcode: 'return',
            operands: [],
            raw: `${firstWord} (implicit return)`,
            fnContext: currentFunction.name,
            implicit: true,
          });
        }
        currentFunction.endIndex = instructions.length - 1;
        currentFunction = null;
        continue;
      }

      /* ---------------- Labels ---------------- */
      const labelMatch = cleaned.match(/^([\p{L}_][\p{L}\p{N}_]*):$/u);
      if (labelMatch) {
        const labelName = labelMatch[1];
        assertValidIdentifier(labelName, lineNum, 'label');
        if (labels[labelName] !== undefined) {
          throw createParseError(lineNum, `Label \`${labelName}:\` is already defined.`);
        }
        labels[labelName] = instructions.length;
        continue;
      }

      /* ---------------- Instructions ---------------- */
      const typedOpcode = firstWord.toLowerCase();
      const rawOpcode = canonicalFirst || typedOpcode;
      const rest = afterFirstWord;

      if (!INSTRUCTION_SPECS[rawOpcode]) {
        if (MNEMONIC_HINTS[typedOpcode]) {
          throw createParseError(lineNum, MNEMONIC_HINTS[typedOpcode]);
        }
        throw createParseError(
          lineNum,
          `Unknown instruction \`${firstWord}\`. Open the Language Reference (F1) to see all beginner-friendly Easyn words.`
        );
      }

      // Special syntax for `call fn(arg1, arg2)` or `call fn`
      if (rawOpcode === 'call') {
        const callMatch = rest.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*(?:\((.*)\))?$/u);
        if (!callMatch) {
          throw createParseError(
            lineNum,
            `Invalid \`call\` syntax: \`${cleaned}\`. Use \`call my_func\` or \`call my_func(10, 20)\`.`
          );
        }
        const target = callMatch[1];
        const argStr = callMatch[2] !== undefined ? callMatch[2].trim() : '';
        const callArgs = argStr ? splitArguments(argStr).map((a) => parseOperand(a, lineNum)) : [];
        instructions.push({
          index: instructions.length,
          line: lineNum,
          opcode: 'call',
          operands: [{ type: 'symbol', name: target, explicitAddress: false }],
          callArgs,
          raw: cleaned,
          fnContext: currentFunction ? currentFunction.name : null,
        });
        continue;
      }

      // Parse standard comma-separated operands
      const rawArgs = rest ? splitArguments(rest) : [];
      const spec = INSTRUCTION_SPECS[rawOpcode];
      if (rawArgs.length < spec.min || rawArgs.length > spec.max) {
        const expected = spec.min === spec.max ? `${spec.min}` : `${spec.min} to ${spec.max}`;
        throw createParseError(
          lineNum,
          `\`${rawOpcode}\` expects ${expected} argument(s), but got ${rawArgs.length}.`
        );
      }

      const operands = rawArgs.map((arg) => parseOperand(arg, lineNum));

      // Extra friendly validation for common beginner mistakes
      if (rawOpcode === 'local') {
        if (!currentFunction) {
          throw createParseError(
            lineNum,
            '`local` creates a Stack Frame variable inside a `function`. For top-level variables, use `number name = 0` or `push`!'
          );
        }
        if (operands[0].type !== 'symbol') {
          throw createParseError(lineNum, 'First argument to `local` must be a variable name, e.g. `local total, 0`.');
        }
      }

      if (rawOpcode === 'read') {
        if (operands[0].type !== 'register') {
          throw createParseError(lineNum, '`read` needs a Calculator Register (A, B, C, or D) first, e.g. `read A, [score]`.');
        }
        if (operands[1].type !== 'memory') {
          throw createParseError(lineNum, '`read` needs a bracketed memory address, e.g. `read A, [score]` or `read B, [A]`.');
        }
      }

      if (rawOpcode === 'write' && operands[0].type !== 'memory') {
        throw createParseError(lineNum, '`write` needs a bracketed memory address first, e.g. `write [A], 42`.');
      }

      if ((rawOpcode === 'pop' || rawOpcode === 'allocate' || rawOpcode === 'address' || rawOpcode === 'random') && operands[0].type !== 'register') {
        throw createParseError(lineNum, `First argument to \`${rawOpcode}\` must be a Calculator Register (A, B, C, or D).`);
      }

      if ((rawOpcode === 'input' || rawOpcode === 'input_char') &&
          operands[0].type !== 'register' && operands[0].type !== 'memory' && operands[0].type !== 'symbol') {
        throw createParseError(lineNum, `\`${rawOpcode}\` needs a register (e.g. \`${rawOpcode} A\`), memory cell (\`${rawOpcode} [score]\`), or local variable.`);
      }

      instructions.push({
        index: instructions.length,
        line: lineNum,
        opcode: rawOpcode,
        operands,
        raw: cleaned,
        fnContext: currentFunction ? currentFunction.name : null,
      });
    } catch (err) {
      if (err && err.isEasynError) {
        errors.push({ line: err.line, message: err.message });
      } else {
        errors.push({ line: lineNum, message: err.message || String(err) });
      }
    }
  }

  if (currentFunction) {
    errors.push({
      line: currentFunction.line,
      message: `Function \`${currentFunction.name}\` was never closed. Add \`end\` at the bottom of the function.`,
    });
  }

  // Validate jump targets and function calls in a second pass
  const jumpOpcodes = new Set([
    'jump',
    'jump_if_equal',
    'jump_if_not_equal',
    'jump_if_greater',
    'jump_if_greater_or_equal',
    'jump_if_less',
    'jump_if_less_or_equal',
    'jump_if_zero',
    'jump_if_not_zero',
  ]);

  for (const inst of instructions) {
    if (jumpOpcodes.has(inst.opcode)) {
      const target = inst.operands[0];
      if (target.type !== 'symbol' || labels[target.name] === undefined) {
        errors.push({
          line: inst.line,
          message: `Jump target \`${target.name || target.raw}\` does not exist. Define it with \`${target.name || 'my_label'}:\`.`,
        });
      }
    } else if (inst.opcode === 'call') {
      const targetName = inst.operands[0].name;
      const fn = functions[targetName];
      if (!fn && labels[targetName] === undefined) {
        errors.push({
          line: inst.line,
          message: `Cannot call \`${targetName}\` — no function with that name was defined. Define it with \`function ${targetName}:\`.`,
        });
      } else if (fn && fn.params.length !== inst.callArgs.length) {
        errors.push({
          line: inst.line,
          message: `Function \`${targetName}\` expects ${fn.params.length} parameter(s) (${fn.params.join(', ') || 'none'}), but \`call\` passed ${inst.callArgs.length}.`,
        });
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  // Build top-level execution flow map so functions can live anywhere in the file
  const topLevelIndices = instructions
    .filter((inst) => inst.fnContext === null)
    .map((inst) => inst.index);

  const entryPoint = topLevelIndices.length > 0 ? topLevelIndices[0] : null;
  /** @type {Record<number, number | null>} */
  const nextTopLevel = {};
  for (let i = 0; i < topLevelIndices.length; i++) {
    nextTopLevel[topLevelIndices[i]] = i + 1 < topLevelIndices.length ? topLevelIndices[i + 1] : null;
  }

  return {
    ok: true,
    errors: [],
    program: {
      source,
      instructions,
      initialMemory,
      initialCellMeta,
      dataSymbols,
      labels,
      functions,
      entryPoint,
      nextTopLevel,
      dataUsed: nextDataAddress - MEMORY_ZONES.DATA.start,
    },
  };
}
