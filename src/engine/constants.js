/**
 * @file src/engine/constants.js
 * @description Core architectural constants for the Easyn Virtual Machine.
 *
 * Easyn uses a small, completely viewable 256-cell RAM partitioned into three
 * clear, color-coded zones so learners can see every single cell in memory:
 *
 *   [  0 ..  63 ]  Static Data Zone  (64 cells) — text, numbers, arrays, buffers
 *   [ 64 .. 159 ]  Heap Zone         (96 cells) — dynamic allocate / free blocks
 *   [160 .. 255 ]  Stack Zone        (96 cells) — grows downward from 255 -> 160
 */

export const MEMORY_SIZE = 256;

export const MEMORY_ZONES = Object.freeze({
  DATA: Object.freeze({
    id: 'data',
    label: 'Static Data',
    start: 0,
    end: 63,
    description: 'Variables, arrays, and text declared before the program runs.',
  }),
  HEAP: Object.freeze({
    id: 'heap',
    label: 'Heap (Dynamic)',
    start: 64,
    end: 159,
    description: 'Memory requested on demand with `allocate` and returned with `free`.',
  }),
  STACK: Object.freeze({
    id: 'stack',
    label: 'Stack (Frames)',
    start: 160,
    end: 255,
    description: 'Temporary workspace for function calls, parameters, and local variables. Grows downward.',
  }),
});

/** Supported hardware register / word bit widths */
export const BIT_WIDTHS = Object.freeze([8, 16, 32]);
export const DEFAULT_BIT_WIDTH = 16;
export const DEFAULT_SIGNED = true;

/** General-purpose "Calculator Slots" */
export const GENERAL_REGISTERS = Object.freeze(['A', 'B', 'C', 'D']);

/** Dedicated ALU output register (holds the result of math operations) */
export const ALU_REGISTER = 'LAST_RESULT';

/** Registers that hold user/math values and can be edited live in the UI */
export const EDITABLE_REGISTERS = Object.freeze([...GENERAL_REGISTERS, ALU_REGISTER]);

/** Special CPU bookkeeping registers */
export const SPECIAL_REGISTERS = Object.freeze(['IP', 'SP', 'FP']);

/** All named registers */
export const ALL_REGISTERS = Object.freeze([
  ...GENERAL_REGISTERS,
  ALU_REGISTER,
  ...SPECIAL_REGISTERS,
]);

/** Stack starts empty just past the top of RAM (first push lands at address 255) */
export const INITIAL_SP = MEMORY_SIZE;
export const INITIAL_FP = MEMORY_SIZE;

/** Maximum time-travel snapshots kept in memory */
export const MAX_HISTORY_STEPS = 2000;

/** Maximum steps in a single runaway safeguard check */
export const MAX_RUN_STEPS = 50000;

/**
 * Determine which memory zone an address belongs to.
 * @param {number} addr
 * @returns {'data' | 'heap' | 'stack' | null}
 */
export function getMemoryZone(addr) {
  if (!Number.isInteger(addr) || addr < 0 || addr >= MEMORY_SIZE) {
    return null;
  }
  if (addr <= MEMORY_ZONES.DATA.end) return 'data';
  if (addr <= MEMORY_ZONES.HEAP.end) return 'heap';
  return 'stack';
}

/**
 * Format a numeric cell value as a printable UNICODE character if applicable.
 * @param {number} val
 * @returns {string | null}
 */
export function toPrintableChar(val) {
  if (!Number.isInteger(val)) return null;
  if (val === 10) return '\\n';
  if (val === 9) return '\\t';
  if (val === 0) return '\\0';
  if ((val >= 32 && val <= 126) || (val >= 160 && val <= 0xffff)) {
    return String.fromCharCode(val);
  }
  return null;
}

/**
 * Compute the exact numeric range and byte size for a given bit width and signedness.
 * @param {number} bitWidth 8 | 16 | 32
 * @param {boolean} signed
 * @returns {{ bitWidth: number, bytes: number, signed: boolean, min: number, max: number, mod: number }}
 */
export function getBitWidthSpec(bitWidth = DEFAULT_BIT_WIDTH, signed = DEFAULT_SIGNED) {
  const bits = BIT_WIDTHS.includes(bitWidth) ? bitWidth : DEFAULT_BIT_WIDTH;
  const mod = 2 ** bits;
  const min = signed ? -(mod / 2) : 0;
  const max = signed ? mod / 2 - 1 : mod - 1;
  return {
    bitWidth: bits,
    bytes: bits / 8,
    signed: Boolean(signed),
    min,
    max,
    mod,
  };
}

/**
 * Wrap an integer value to the selected bit width (Two's Complement if signed,
 * modulo 2^N if unsigned), reporting whether hardware overflow occurred.
 * @param {number} value
 * @param {number} [bitWidth=16]
 * @param {boolean} [signed=true]
 * @returns {{ value: number, overflowed: boolean, raw: number }}
 */
export function wrapToBitWidth(value, bitWidth = DEFAULT_BIT_WIDTH, signed = DEFAULT_SIGNED) {
  const intVal = Number.isFinite(value) ? Math.trunc(value) : 0;
  const spec = getBitWidthSpec(bitWidth, signed);
  let wrapped = ((intVal % spec.mod) + spec.mod) % spec.mod;
  if (spec.signed && wrapped > spec.max) {
    wrapped -= spec.mod;
  }
  return {
    value: wrapped,
    overflowed: wrapped !== intVal,
    raw: intVal,
  };
}

/**
 * Format an integer as a fixed-width N-bit binary string (grouped in 8-bit bytes if > 8).
 * @param {number} val
 * @param {number} [bitWidth=8]
 * @returns {string}
 */
export function toBinaryWidth(val, bitWidth = 8) {
  const bits = BIT_WIDTHS.includes(bitWidth) ? bitWidth : 8;
  const mod = 2 ** bits;
  const intVal = Number.isFinite(val) ? Math.trunc(val) : 0;
  const unsigned = ((intVal % mod) + mod) % mod;
  return unsigned.toString(2).padStart(bits, '0');
}

/**
 * Format a number as a compact hex string (e.g., 0x2A).
 * @param {number} val
 * @param {number} [bitWidth=8]
 * @returns {string}
 */
export function toHex(val, bitWidth = 8) {
  if (!Number.isFinite(val)) return 'NaN';
  const intVal = Math.trunc(val);
  const digits = Math.max(2, Math.ceil(bitWidth / 4));
  const sign = intVal < 0 ? '-' : '';
  return `${sign}0x${Math.abs(intVal).toString(16).toUpperCase().padStart(digits, '0')}`;
}

/**
 * Format an integer as an 8-bit binary string (low byte, e.g. 65 -> "01000001").
 * @param {number} val
 * @returns {string}
 */
export function toBinary8(val) {
  return toBinaryWidth(val, 8);
}
