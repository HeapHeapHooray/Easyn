/**
 * @file src/engine/index.js
 * @description Barrel export for the Easyn language engine (constants, parser, VM).
 */

export * from './constants.js';
export { parseProgram, INSTRUCTION_SPECS } from './parser.js';
export { EasynVM } from './vm.js';
