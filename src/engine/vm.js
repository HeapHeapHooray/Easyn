/**
 * @file src/engine/vm.js
 * @description The Easyn Virtual Machine — transparent, inspectable, time-traveling execution engine.
 *
 * Key Educational Features:
 *  - Every step produces a plain-English `narration` explaining exactly what
 *    happened to Registers, Memory, Pointers, the Stack, or the Heap.
 *  - Full **Time-Travel Debugging**: every state transition is snapshotted so
 *    learners can step backward (`stepBack()`) or jump to any step (`jumpToStep(n)`).
 *  - Live **Stack Frame Tracking**: `call`, `local`, `push`, `pop`, and `return`
 *    operate on the real 256-cell RAM Stack while maintaining a synchronized
 *    Call Stack view with Return Addresses, Saved Frame Pointers, Arguments, and Locals.
 *  - Transparent **Heap Allocator**: first-fit block allocator in addresses 64..127
 *    with leak detection, double-free diagnostics, and live block visualization.
 *  - Live **Pointer Provenance**: tracks which registers and memory cells currently
 *    hold memory addresses (including pointer arithmetic!) so the UI can trace them.
 *  - Direct **Interactive Editing**: learners can modify any register or RAM cell
 *    live while paused and watch how the next instruction responds.
 */

import {
  ALU_REGISTER,
  BIT_WIDTHS,
  DEFAULT_BIT_WIDTH,
  DEFAULT_SIGNED,
  EDITABLE_REGISTERS,
  INITIAL_FP,
  INITIAL_SP,
  MAX_HISTORY_STEPS,
  MEMORY_SIZE,
  MEMORY_ZONES,
  getBitWidthSpec,
  getMemoryZone,
  toPrintableChar,
  wrapToBitWidth,
} from './constants.js';
import { localizeKeyword, t } from '../i18n/index.js';

function localizeZone(zone) {
  if (!zone) return '';
  return t(`vm.zone.${zone}`);
}

/**
 * Deep-clone a VM state snapshot for time-travel debugging.
 * @param {object} state
 * @returns {object}
 */
function cloneState(state) {
  return {
    stepCount: state.stepCount,
    bitWidth: state.bitWidth,
    signed: state.signed,
    registers: { ...state.registers },
    registerPointers: { ...state.registerPointers },
    flags: { ...state.flags },
    memory: state.memory.slice(),
    cellMeta: state.cellMeta.map((m) => (m ? { ...m } : null)),
    heapBlocks: state.heapBlocks.map((b) => ({ ...b })),
    nextHeapBlockId: state.nextHeapBlockId,
    callStack: state.callStack.map((f) => ({
      ...f,
      params: f.params.map((p) => ({ ...p })),
      locals: f.locals.map((l) => ({ ...l })),
    })),
    stackEvents: state.stackEvents.slice(),
    consoleOutput: state.consoleOutput.map((e) => ({ ...e })),
    status: state.status,
    error: state.error ? { ...state.error } : null,
    waitingFor: state.waitingFor ? { ...state.waitingFor } : null,
    lastInstructionIndex: state.lastInstructionIndex,
    lastInstructionLine: state.lastInstructionLine,
    narration: state.narration,
    aluEvent: state.aluEvent ? { ...state.aluEvent } : null,
    changedRegisters: state.changedRegisters.slice(),
    changedAddresses: state.changedAddresses.slice(),
    accessedAddresses: state.accessedAddresses.slice(),
    activePointerLinks: state.activePointerLinks.map((l) => ({ ...l })),
  };
}

export class EasynVM {
  /**
   * @param {{ bitWidth?: 8 | 16 | 32, signed?: boolean }} [options]
   */
  constructor(options = {}) {
    /** @type {object | null} */
    this.program = null;
    /** @type {object | null} */
    this.state = null;
    /** @type {Array<object>} */
    this.history = [];
    /** @type {number} */
    this.historyIndex = -1;
    this.bitWidth = BIT_WIDTHS.includes(options.bitWidth) ? options.bitWidth : DEFAULT_BIT_WIDTH;
    this.signed = options.signed !== undefined ? Boolean(options.signed) : DEFAULT_SIGNED;
  }

  /**
   * Change the CPU register / word bit width (8, 16, or 32) and signedness.
   * Re-wraps live register values and records a snapshot so learners can see the effect immediately.
   * @param {{ bitWidth?: number, signed?: boolean }} config
   */
  setWordConfig({ bitWidth, signed }) {
    if (bitWidth !== undefined && BIT_WIDTHS.includes(Number(bitWidth))) {
      this.bitWidth = Number(bitWidth);
    }
    if (signed !== undefined) {
      this.signed = Boolean(signed);
    }

    if (this.state) {
      const spec = getBitWidthSpec(this.bitWidth, this.signed);
      this.state.bitWidth = spec.bitWidth;
      this.state.signed = spec.signed;

      const changed = [];
      for (const reg of EDITABLE_REGISTERS) {
        const { value } = wrapToBitWidth(this.state.registers[reg], spec.bitWidth, spec.signed);
        if (value !== this.state.registers[reg]) {
          this.state.registers[reg] = value;
          changed.push(reg);
        }
      }
      this.state.changedRegisters = changed;
      this.state.changedAddresses = [];
      this.state.narration = t('vm.switchedWordSize', {
        bitWidth: spec.bitWidth,
        mode: spec.signed ? t('vm.modeSigned') : t('vm.modeUnsigned'),
        bytes: spec.bytes,
        byteUnit: spec.bytes === 1 ? t('vm.byteSingular') : t('vm.bytePlural'),
        min: spec.min.toLocaleString(),
        max: spec.max.toLocaleString(),
      });
      this._pushHistory();
    }
  }

  /**
   * Load an assembled program and initialize a fresh machine state.
   * @param {object} program Output of `parseProgram(source).program`
   */
  load(program) {
    this.program = program;
    const isEmpty = program.entryPoint === null;

    this.state = {
      stepCount: 0,
      bitWidth: this.bitWidth,
      signed: this.signed,
      registers: {
        A: 0,
        B: 0,
        C: 0,
        D: 0,
        [ALU_REGISTER]: 0,
        IP: isEmpty ? 0 : program.entryPoint,
        SP: INITIAL_SP,
        FP: INITIAL_FP,
      },
      /** Maps register name -> { targetAddr, kind } when the register holds a known pointer */
      registerPointers: {
        A: null,
        B: null,
        C: null,
        D: null,
        [ALU_REGISTER]: null,
      },
      flags: {
        EQUAL: false,
        GREATER: false,
        LESS: false,
        ZERO: false,
        NEGATIVE: false,
        OVERFLOW: false,
      },
      memory: program.initialMemory.slice(),
      cellMeta: program.initialCellMeta.map((m) => (m ? { ...m } : null)),
      heapBlocks: [],
      nextHeapBlockId: 1,
      callStack: [
        {
          id: 0,
          name: 'main',
          fp: INITIAL_FP,
          entryIp: isEmpty ? 0 : program.entryPoint,
          returnIp: null,
          returnAddrSlot: null,
          savedFpSlot: null,
          argCount: 0,
          params: [],
          locals: [],
        },
      ],
      stackEvents: [
        t('vm.stackInit', {
          sp: INITIAL_SP,
          fp: INITIAL_FP,
          end: MEMORY_ZONES.STACK.end,
        }),
      ],
      consoleOutput: [],
      status: isEmpty ? 'halted' : 'ready', // ready | running | waiting_sleep | waiting_input | halted | error
      error: null,
      waitingFor: null,
      lastInstructionIndex: null,
      lastInstructionLine: null,
      narration: isEmpty ? t('vm.narrationEmpty') : t('vm.narrationReady'),
      aluEvent: null,
      changedRegisters: [],
      changedAddresses: [],
      accessedAddresses: [],
      activePointerLinks: [],
    };

    this.history = [cloneState(this.state)];
    this.historyIndex = 0;
  }

  /**
   * Reset to initial state of currently loaded program.
   */
  reset() {
    if (this.program) {
      this.load(this.program);
    }
  }

  /**
   * Get the instruction about to execute next, or null if halted/finished.
   */
  getNextInstruction() {
    if (!this.program || !this.state) return null;
    if (this.state.status === 'halted' || this.state.status === 'error') return null;
    return this.program.instructions[this.state.registers.IP] || null;
  }

  /**
   * Step backward one instruction in time-travel history.
   * @returns {boolean}
   */
  stepBack() {
    if (this.historyIndex <= 0) return false;
    this.historyIndex--;
    this.state = cloneState(this.history[this.historyIndex]);
    return true;
  }

  /**
   * Jump directly to a recorded step index in time-travel history.
   * @param {number} index
   * @returns {boolean}
   */
  jumpToStep(index) {
    if (index < 0 || index >= this.history.length) return false;
    this.historyIndex = index;
    this.state = cloneState(this.history[index]);
    return true;
  }

  /**
   * Record the current state into history (truncating any future redo branch).
   */
  _pushHistory() {
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push(cloneState(this.state));
    if (this.history.length > MAX_HISTORY_STEPS) {
      this.history.shift();
    }
    this.historyIndex = this.history.length - 1;
  }

  /* ------------------------------------------------------------------------ */
  /* Interactive Live Editing (Registers & Memory Cells)                      */
  /* ------------------------------------------------------------------------ */

  /**
   * Let the user edit any general-purpose register live in the UI.
   * @param {string} regName
   * @param {number} value
   */
  editRegister(regName, value) {
    if (!this.state) return;
    const upper = regName.toUpperCase();
    if (!EDITABLE_REGISTERS.includes(upper)) return;
    const num = Number(value);
    if (!Number.isFinite(num)) return;

    const wrapped = wrapToBitWidth(num, this.state.bitWidth, this.state.signed);
    this.state.registers[upper] = wrapped.value;
    const zone = getMemoryZone(wrapped.value);
    this.state.registerPointers[upper] = zone ? { targetAddr: wrapped.value, kind: zone } : null;
    this.state.changedRegisters = [upper];
    this.state.changedAddresses = [];
    const wrapNote = wrapped.overflowed
      ? t('vm.wrapBitMode', {
          raw: wrapped.raw,
          bitWidth: this.state.bitWidth,
          mode: this.state.signed ? t('vm.modeSigned') : t('vm.modeUnsigned'),
        })
      : '';
    this.state.narration = t('vm.editRegister', {
      reg: upper,
      val: wrapped.value,
      wrapNote,
    });
    this._pushHistory();
  }

  /**
   * Let the user edit any RAM memory cell live in the UI.
   * @param {number} addr
   * @param {number} value
   */
  editMemoryCell(addr, value) {
    if (!this.state) return;
    if (!Number.isInteger(addr) || addr < 0 || addr >= MEMORY_SIZE) return;
    const num = Number(value);
    if (!Number.isFinite(num)) return;

    const wrapped = wrapToBitWidth(num, this.state.bitWidth, this.state.signed);
    this.state.memory[addr] = wrapped.value;
    if (!this.state.cellMeta[addr]) {
      this.state.cellMeta[addr] = {
        zone: getMemoryZone(addr),
        label: `edited`,
        kind: 'manual',
      };
    }
    this.state.changedRegisters = [];
    this.state.changedAddresses = [addr];
    const wrapNote = wrapped.overflowed
      ? t('vm.wrapBit', { raw: wrapped.raw, bitWidth: this.state.bitWidth })
      : '';
    this.state.narration = t('vm.editMemory', {
      val: wrapped.value,
      addr,
      zone: localizeZone(getMemoryZone(addr)),
      wrapNote,
    });
    this._pushHistory();
  }

  /**
   * Clear all Video RAM cells (`@128–@191`) back to 0 (off).
   */
  clearVideoMemory() {
    if (!this.state) return;
    const cleared = [];
    for (let addr = MEMORY_ZONES.VRAM.start; addr <= MEMORY_ZONES.VRAM.end; addr++) {
      if (this.state.memory[addr] !== 0) {
        this.state.memory[addr] = 0;
        cleared.push(addr);
      }
      if (this.state.cellMeta[addr]?.kind === 'manual' || this.state.cellMeta[addr]?.kind === 'value') {
        this.state.cellMeta[addr] = null;
      }
    }
    this.state.changedRegisters = [];
    this.state.changedAddresses = cleared;
    this.state.narration = t('vm.clearedVideo');
    this._pushHistory();
  }

  /* ------------------------------------------------------------------------ */
  /* Async External Procedure Completion (`sleep`, `input`, `input_text`)     */
  /* ------------------------------------------------------------------------ */

  /**
   * Complete a pending `sleep` pause so execution can resume.
   */
  completeSleep() {
    if (!this.state || this.state.status !== 'waiting_sleep') return;
    const wait = this.state.waitingFor;
    const secs = wait?.seconds ?? 0;
    const haltAfter = Boolean(wait?.haltAfter);
    this.state.waitingFor = null;
    if (haltAfter) {
      this._haltProgram(t('vm.wokeHalt', { secs }));
    } else {
      this.state.status = 'ready';
      this.state.narration = t('vm.wokeReady', { secs });
    }
    this._pushHistory();
  }

  /**
   * Deliver user input from the Console for a pending `input` or `input_text`.
   * @param {string} rawText
   * @returns {{ ok: boolean, message?: string }}
   */
  submitInput(rawText) {
    if (!this.state || this.state.status !== 'waiting_input' || !this.state.waitingFor) {
      return { ok: false, message: t('vm.errNotWaitingInput') };
    }

    const wait = this.state.waitingFor;
    const trimmed = String(rawText ?? '').trim();

    if (wait.mode === 'number') {
      const parsed = Number(trimmed);
      if (trimmed === '' || !Number.isFinite(parsed)) {
        return { ok: false, message: t('vm.errInvalidNumber') };
      }
      const wrapped = wrapToBitWidth(parsed, this.state.bitWidth, this.state.signed);
      let destDesc;
      if (wait.targetKind === 'memory') {
        this.state.memory[wait.addr] = wrapped.value;
        this.state.changedRegisters = [];
        this.state.changedAddresses = [wait.addr];
        destDesc = t('vm.destMemoryCell', { addr: wait.addr });
      } else {
        this.state.registers[wait.destReg] = wrapped.value;
        this.state.registerPointers[wait.destReg] = null;
        this.state.changedRegisters = [wait.destReg];
        this.state.changedAddresses = [];
        destDesc = t('vm.destSlot', { reg: wait.destReg });
      }
      this.state.consoleOutput.push({
        type: 'input',
        text: `> ${wrapped.value}`,
        step: this.state.stepCount,
      });
      this.state.waitingFor = null;
      const wrapNote = wrapped.overflowed
        ? t('vm.wrapToBit', { bitWidth: this.state.bitWidth })
        : '';
      if (wait.haltAfter) {
        this._haltProgram(
          t('vm.receivedInputHalt', { val: wrapped.value, wrapNote, dest: destDesc })
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = t('vm.receivedInput', {
          val: wrapped.value,
          wrapNote,
          dest: destDesc,
        });
      }
      this._pushHistory();
      return { ok: true };
    }

    if (wait.mode === 'char') {
      const text = String(rawText ?? '');
      if (text.length === 0) {
        return { ok: false, message: t('vm.errInvalidChar') };
      }
      const ch = text[0];
      const code = wrapToBitWidth(ch.charCodeAt(0), this.state.bitWidth, this.state.signed).value;
      let destDesc;
      if (wait.targetKind === 'memory') {
        this.state.memory[wait.addr] = code;
        this.state.changedRegisters = [];
        this.state.changedAddresses = [wait.addr];
        destDesc = t('vm.destMemoryCell', { addr: wait.addr });
      } else {
        this.state.registers[wait.destReg] = code;
        this.state.registerPointers[wait.destReg] = null;
        this.state.changedRegisters = [wait.destReg];
        this.state.changedAddresses = [];
        destDesc = t('vm.destSlot', { reg: wait.destReg });
      }
      this.state.consoleOutput.push({
        type: 'input',
        text: `> '${ch}' (UNICODE ${code})`,
        step: this.state.stepCount,
      });
      this.state.waitingFor = null;
      if (wait.haltAfter) {
        this._haltProgram(
          t('vm.receivedCharHalt', { ch, code, dest: destDesc })
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = t('vm.receivedChar', { ch, code, dest: destDesc });
      }
      this._pushHistory();
      return { ok: true };
    }

    if (wait.mode === 'text') {
      const text = String(rawText ?? '');
      const maxChars = Math.max(1, wait.maxLen - 1);
      const clipped = text.slice(0, maxChars);
      const written = [];
      for (let i = 0; i < clipped.length; i++) {
        const addr = wait.addr + i;
        if (addr >= MEMORY_SIZE) break;
        this.state.memory[addr] = clipped.charCodeAt(i);
        written.push(addr);
      }
      const termAddr = wait.addr + clipped.length;
      if (termAddr < MEMORY_SIZE) {
        this.state.memory[termAddr] = 0;
        written.push(termAddr);
      }
      this.state.changedRegisters = [];
      this.state.changedAddresses = written;
      this.state.consoleOutput.push({
        type: 'input',
        text: `> "${clipped}"`,
        step: this.state.stepCount,
      });
      this.state.waitingFor = null;
      if (wait.haltAfter) {
        this._haltProgram(
          t('vm.storedTextHalt', { text: clipped, addr: wait.addr })
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = t('vm.storedText', { text: clipped, addr: wait.addr });
      }
      this._pushHistory();
      return { ok: true };
    }

    return { ok: false, message: t('vm.errUnknownInputMode') };
  }

  /* ------------------------------------------------------------------------ */
  /* Single-Step Execution Core                                               */
  /* ------------------------------------------------------------------------ */

  /**
   * Execute exactly one Easyn instruction and snapshot the resulting state.
   * @returns {object} Current VM state after stepping
   */
  step() {
    if (!this.program || !this.state) {
      throw new Error(t('vm.errNoProgram'));
    }

    if (
      this.state.status === 'halted' ||
      this.state.status === 'error' ||
      this.state.status === 'waiting_sleep' ||
      this.state.status === 'waiting_input'
    ) {
      return this.state;
    }

    const inst = this.program.instructions[this.state.registers.IP];
    if (!inst) {
      this._haltProgram(t('vm.reachedEnd'));
      this._pushHistory();
      return this.state;
    }

    // Reset per-step visual tracking
    const s = this.state;
    s.stepCount++;
    s.lastInstructionIndex = inst.index;
    s.lastInstructionLine = inst.line;
    s.changedRegisters = [];
    s.changedAddresses = [];
    s.accessedAddresses = [];
    s.activePointerLinks = [];
    s.aluEvent = null;

    // Default next IP (respects top-level skipping over function definitions!)
    let nextIp;
    if (inst.fnContext === null) {
      nextIp = this.program.nextTopLevel[inst.index];
    } else {
      nextIp = inst.index + 1;
    }

    try {
      const overrideIp = this._executeInstruction(inst, nextIp);
      if (overrideIp !== undefined) {
        nextIp = overrideIp;
      }

      if (s.status === 'waiting_sleep' || s.status === 'waiting_input') {
        if (nextIp === null || nextIp === undefined || nextIp >= this.program.instructions.length) {
          s.waitingFor.haltAfter = true;
        } else {
          s.registers.IP = nextIp;
        }
      } else if (s.status !== 'halted' && s.status !== 'error') {
        if (nextIp === null || nextIp === undefined || nextIp >= this.program.instructions.length) {
          this._haltProgram(t('vm.programFinishedSuffix', { narration: s.narration }));
        } else {
          s.registers.IP = nextIp;
        }
      }
    } catch (err) {
      s.status = 'error';
      s.error = {
        line: inst.line,
        instruction: inst.raw,
        message: err.message || String(err),
      };
      s.narration = t('vm.runtimeError', { line: inst.line, message: s.error.message });
      s.consoleOutput.push({
        type: 'error',
        text: t('vm.consoleError', { line: inst.line, message: s.error.message }),
        step: s.stepCount,
      });
    }

    this._pushHistory();
    return this.state;
  }

  /**
   * Internal instruction dispatcher.
   * Returns a replacement `nextIp` if control flow changed (jump / call / return),
   * or `undefined` to proceed to default `nextIp`.
   */
  _executeInstruction(inst, defaultNextIp) {
    const s = this.state;
    const ops = inst.operands;

    switch (inst.opcode) {
      /* ---------------- Data Movement & Memory ---------------- */
      case 'set':
      case 'copy':
      case 'read':
      case 'write': {
        const dest = ops[0];
        const src = ops[1];
        const evaluated = this._evalValue(src);
        const writeDesc = this._writeDestination(dest, evaluated.value, evaluated.pointerInfo);
        s.narration = t('vm.moveNarration', {
          raw: inst.raw,
          evalDesc: evaluated.desc,
          writeDesc,
        });
        return undefined;
      }

      case 'address': {
        const destReg = ops[0].name;
        const target = ops[1];
        const addrInfo = this._resolveAddressOf(target);
        s.registers[destReg] = addrInfo.address;
        s.registerPointers[destReg] = {
          targetAddr: addrInfo.address,
          kind: getMemoryZone(addrInfo.address) || 'data',
          label: addrInfo.label,
        };
        s.changedRegisters.push(destReg);
        s.activePointerLinks.push({ from: `reg:${destReg}`, toAddr: addrInfo.address });
        s.narration = t('vm.addressNarration', {
          raw: inst.raw,
          label: addrInfo.label,
          addr: addrInfo.address,
          reg: destReg,
        });
        return undefined;
      }

      case 'swap': {
        if (ops[0].type !== 'register' || ops[1].type !== 'register') {
          throw new Error(t('vm.errSwapRegisters'));
        }
        const r1 = ops[0].name;
        const r2 = ops[1].name;
        const tmpVal = s.registers[r1];
        const tmpPtr = s.registerPointers[r1];
        s.registers[r1] = s.registers[r2];
        s.registerPointers[r1] = s.registerPointers[r2];
        s.registers[r2] = tmpVal;
        s.registerPointers[r2] = tmpPtr;
        s.changedRegisters.push(r1, r2);
        s.narration = t('vm.swapNarration', {
          raw: inst.raw,
          r1,
          v1: s.registers[r1],
          r2,
          v2: s.registers[r2],
        });
        return undefined;
      }

      /* ---------------- Calculator Math (ALU -> LAST_RESULT) ---------------- */
      case 'add':
      case 'subtract':
      case 'multiply':
      case 'divide':
      case 'modulo': {
        const left = this._evalValue(ops[0]);
        const right = this._evalValue(ops[1]);

        let result;
        let symbol;
        if (inst.opcode === 'add') {
          result = left.value + right.value;
          symbol = '+';
        } else if (inst.opcode === 'subtract') {
          result = left.value - right.value;
          symbol = '−';
        } else if (inst.opcode === 'multiply') {
          result = left.value * right.value;
          symbol = '×';
        } else if (inst.opcode === 'divide') {
          if (right.value === 0) {
            throw new Error(t('vm.errDivZero'));
          }
          result = Math.trunc(left.value / right.value);
          symbol = '÷';
        } else {
          if (right.value === 0) {
            throw new Error(t('vm.errModZero'));
          }
          result = left.value % right.value;
          symbol = '%';
        }

        const wrapped = wrapToBitWidth(result, s.bitWidth, s.signed);
        const finalVal = wrapped.value;

        // Preserve pointer provenance on pointer arithmetic (`add A, 1` or `subtract A, 2`)
        let nextPtr = null;
        if ((inst.opcode === 'add' || inst.opcode === 'subtract') && left.pointerInfo) {
          const zone = getMemoryZone(finalVal);
          if (zone) {
            nextPtr = { targetAddr: finalVal, kind: zone, label: left.pointerInfo.label };
          }
        }

        this._writeAluResult(finalVal, nextPtr);
        this._updateMathFlags(finalVal, wrapped.overflowed);
        const spec = getBitWidthSpec(s.bitWidth, s.signed);
        const overflowMsg = wrapped.overflowed
          ? t('vm.aluOverflowNote', {
              result,
              bitWidth: spec.bitWidth,
              mode: spec.signed ? t('vm.modeSigned') : t('vm.modeUnsigned'),
              min: spec.min,
              max: spec.max,
              finalVal,
            })
          : '';
        s.aluEvent = {
          op: inst.opcode,
          symbol,
          left: left.value,
          right: right.value,
          result: finalVal,
          overflowed: wrapped.overflowed,
          expression: wrapped.overflowed
            ? t('vm.aluExprOverflow', {
                left: left.value,
                symbol,
                right: right.value,
                result,
                finalVal,
              })
            : `${left.value} ${symbol} ${right.value} = ${finalVal}`,
        };

        const ptrNote = nextPtr
          ? t('vm.aluPtrArith', { addr: finalVal, zone: localizeZone(nextPtr.kind) })
          : '';
        s.narration = t('vm.aluBinaryNarration', {
          left: left.value,
          symbol,
          right: right.value,
          finalVal,
          overflowMsg,
          ptrNote,
        });
        return undefined;
      }

      case 'increment':
      case 'decrement':
      case 'negate': {
        const cur = this._evalValue(ops[0]);
        let rawResult;
        let exprPrefix;
        if (inst.opcode === 'increment') {
          rawResult = cur.value + 1;
          exprPrefix = `${cur.value} + 1`;
        } else if (inst.opcode === 'decrement') {
          rawResult = cur.value - 1;
          exprPrefix = `${cur.value} − 1`;
        } else {
          rawResult = -cur.value;
          exprPrefix = `−(${cur.value})`;
        }

        const wrapped = wrapToBitWidth(rawResult, s.bitWidth, s.signed);
        const finalVal = wrapped.value;

        let nextPtr = null;
        if (inst.opcode !== 'negate' && cur.pointerInfo) {
          const zone = getMemoryZone(finalVal);
          if (zone) nextPtr = { targetAddr: finalVal, kind: zone, label: cur.pointerInfo.label };
        }

        this._writeAluResult(finalVal, nextPtr);
        this._updateMathFlags(finalVal, wrapped.overflowed);
        const spec = getBitWidthSpec(s.bitWidth, s.signed);
        const overflowMsg = wrapped.overflowed
          ? t('vm.aluOverflowNote', {
              result: rawResult,
              bitWidth: spec.bitWidth,
              mode: spec.signed ? t('vm.modeSigned') : t('vm.modeUnsigned'),
              min: spec.min,
              max: spec.max,
              finalVal,
            })
          : '';
        s.aluEvent = {
          op: inst.opcode,
          symbol: inst.opcode === 'increment' ? '+1' : inst.opcode === 'decrement' ? '−1' : '±',
          left: cur.value,
          right: inst.opcode === 'negate' ? null : 1,
          result: finalVal,
          overflowed: wrapped.overflowed,
          expression: wrapped.overflowed
            ? t('vm.aluUnaryExprOverflow', {
                expr: exprPrefix,
                result: rawResult,
                finalVal,
              })
            : `${exprPrefix} = ${finalVal}`,
        };
        const ptrNote = nextPtr ? t('vm.aluPtrStepped', { addr: finalVal }) : '';
        s.narration = t('vm.aluUnaryNarration', {
          expr: exprPrefix,
          finalVal,
          overflowMsg,
          ptrNote,
        });
        return undefined;
      }

      /* ---------------- Comparisons & Jumps ---------------- */
      case 'compare': {
        const left = this._evalValue(ops[0]);
        const right = this._evalValue(ops[1]);
        const diff = left.value - right.value;

        s.flags.EQUAL = left.value === right.value;
        s.flags.GREATER = left.value > right.value;
        s.flags.LESS = left.value < right.value;
        s.flags.ZERO = diff === 0;
        s.flags.NEGATIVE = diff < 0;

        const rel = s.flags.EQUAL ? '==' : s.flags.GREATER ? '>' : '<';
        s.aluEvent = {
          op: 'compare',
          symbol: '?',
          left: left.value,
          right: right.value,
          result: rel,
          expression: t('vm.compareExpr', { left: left.value, right: right.value, rel }),
        };
        const lit = Object.entries(s.flags)
          .filter(([, v]) => v)
          .map(([k]) => t(`flag.${k}`))
          .join(', ');
        s.narration = t('vm.compareNarration', {
          left: left.value,
          right: right.value,
          rel,
          flags: lit || t('vm.none'),
        });
        return undefined;
      }

      case 'jump':
      case 'jump_if_equal':
      case 'jump_if_not_equal':
      case 'jump_if_greater':
      case 'jump_if_greater_or_equal':
      case 'jump_if_less':
      case 'jump_if_less_or_equal':
      case 'jump_if_zero':
      case 'jump_if_not_zero': {
        const label = ops[0].name;
        const targetIp = this.program.labels[label];
        const shouldJump = this._checkJumpCondition(inst.opcode);
        if (shouldJump) {
          s.changedRegisters.push('IP');
          s.narration = t('vm.jumpTaken', { label, ip: targetIp });
          return targetIp;
        }
        s.narration = t('vm.jumpNotTaken', { opcode: localizeKeyword(inst.opcode) });
        return undefined;
      }

      /* ---------------- Stack & Functions ---------------- */
      case 'push': {
        const valInfo = this._evalValue(ops[0]);
        const addr = this._pushStack(valInfo.value, {
          zone: 'stack',
          kind: 'value',
          label: 'pushed',
          frameId: this._currentFrame().id,
          pointerInfo: valInfo.pointerInfo,
        });
        this._recordStackEvent(t('vm.stackEventPush', { val: valInfo.value, addr }));
        s.narration = t('vm.pushNarration', { val: valInfo.value, addr, sp: s.registers.SP });
        return undefined;
      }

      case 'pop': {
        const destReg = ops[0].name;
        const { value, addr, meta } = this._popStack();
        const wrapped = EDITABLE_REGISTERS.includes(destReg)
          ? wrapToBitWidth(value, s.bitWidth, s.signed).value
          : value;
        s.registers[destReg] = wrapped;
        s.registerPointers[destReg] = meta?.pointerInfo || null;
        s.changedRegisters.push(destReg);
        this._recordStackEvent(
          t('vm.stackEventPop', { reg: destReg, val: wrapped, addr, sp: s.registers.SP })
        );
        s.narration = t('vm.popNarration', {
          val: wrapped,
          addr,
          reg: destReg,
          sp: s.registers.SP,
        });
        return undefined;
      }

      case 'local': {
        const frame = this._currentFrame();
        const varName = ops[0].name;
        const initInfo = ops[1] ? this._evalValue(ops[1]) : { value: 0, pointerInfo: null, desc: '0' };
        const existing = frame.locals.find((l) => l.name === varName);
        if (existing) {
          // Re-assign existing local slot in this frame
          s.memory[existing.address] = initInfo.value;
          s.changedAddresses.push(existing.address);
          s.narration = t('vm.localUpdated', {
            name: varName,
            addr: existing.address,
            val: initInfo.value,
          });
          return undefined;
        }

        const addr = this._pushStack(initInfo.value, {
          zone: 'stack',
          kind: 'local',
          label: `local: ${varName}`,
          varName,
          frameId: frame.id,
          pointerInfo: initInfo.pointerInfo,
        });
        const fpOffset = addr - frame.fp; // negative offset like -1, -2
        frame.locals.push({ name: varName, address: addr, fpOffset });
        this._recordStackEvent(
          t('vm.stackEventLocal', { name: varName, val: initInfo.value, addr, offset: fpOffset })
        );
        s.narration = t('vm.localCreated', {
          name: varName,
          val: initInfo.value,
          addr,
          offset: fpOffset,
        });
        return undefined;
      }

      case 'call': {
        const targetName = ops[0].name;
        const fn = this.program.functions[targetName];
        const targetIp = fn ? fn.startIndex : this.program.labels[targetName];
        const callArgs = inst.callArgs || [];
        const returnIp = defaultNextIp;

        const breakdown = [];
        const newFrameId = s.callStack.length;
        const paramEntries = [];

        // 1. Push arguments onto the REAL Stack in reverse order so param 0 is closest to FP ([FP + 2])
        const evaluatedArgs = callArgs.map((arg) => this._evalValue(arg));
        for (let i = evaluatedArgs.length - 1; i >= 0; i--) {
          const pName = fn && fn.params[i] ? fn.params[i] : `arg${i}`;
          const argVal = evaluatedArgs[i];
          const argAddr = this._pushStack(argVal.value, {
            zone: 'stack',
            kind: 'argument',
            label: `arg: ${pName}`,
            varName: pName,
            frameId: newFrameId,
            pointerInfo: argVal.pointerInfo,
          });
          paramEntries.unshift({ name: pName, address: argAddr, fpOffset: 2 + i });
          breakdown.push(t('vm.callStepArg', { name: pName, val: argVal.value, addr: argAddr }));
        }

        // 2. Push Return Address onto the Stack
        const retSlot = this._pushStack(returnIp === null ? -1 : returnIp, {
          zone: 'stack',
          kind: 'return-address',
          label: 'return addr',
          frameId: newFrameId,
        });
        breakdown.push(
          t('vm.callStepRet', { ip: returnIp ?? t('vm.endLabel'), addr: retSlot })
        );

        // 3. Push Caller's Frame Pointer (FP) onto the Stack
        const oldFp = s.registers.FP;
        const savedFpSlot = this._pushStack(oldFp, {
          zone: 'stack',
          kind: 'saved-frame',
          label: 'saved FP',
          frameId: newFrameId,
        });
        breakdown.push(t('vm.callStepSavedFp', { fp: oldFp, addr: savedFpSlot }));

        // 4. Establish new Frame Pointer: FP = SP
        s.registers.FP = s.registers.SP;
        s.changedRegisters.push('FP', 'IP');
        breakdown.push(t('vm.callStepNewFp', { fp: s.registers.FP }));

        // 5. Push Call Stack frame record
        s.callStack.push({
          id: newFrameId,
          name: targetName,
          fp: s.registers.FP,
          entryIp: targetIp,
          returnIp,
          returnAddrSlot: retSlot,
          savedFpSlot,
          argCount: evaluatedArgs.length,
          params: paramEntries,
          locals: [],
        });

        this._recordStackEvent(`${localizeKeyword('call')} ${targetName}(${evaluatedArgs.map((a) => a.value).join(', ')}): ${breakdown.join(' → ')}`);
        s.narration = t('vm.callNarration', {
          name: targetName,
          steps: breakdown.join(', '),
          ip: targetIp,
        });
        return targetIp;
      }

      case 'return': {
        // Optional return value placed into LAST_RESULT
        let retValNote = '';
        if (ops.length === 1) {
          const valInfo = this._evalValue(ops[0]);
          const wrapped = wrapToBitWidth(valInfo.value, s.bitWidth, s.signed);
          this._writeAluResult(wrapped.value, valInfo.pointerInfo);
          retValNote = t('vm.returnValNote', { val: wrapped.value });
        }

        if (s.callStack.length <= 1) {
          this._haltProgram(t('vm.returnMain', { retValNote }));
          return undefined;
        }

        const closingFrame = s.callStack.pop();
        const steps = [];

        // 1. Discard any locals / temporary pushes above FP (`SP = FP`)
        if (s.registers.SP < closingFrame.fp) {
          for (let a = s.registers.SP; a < closingFrame.fp; a++) {
            this._markStackCellFreed(a);
          }
          s.registers.SP = closingFrame.fp;
          s.changedRegisters.push('SP');
          steps.push(t('vm.retStepClearedLocals', { fp: closingFrame.fp }));
        }

        // 2. Pop Saved FP
        const savedFpPop = this._popStack();
        s.registers.FP = savedFpPop.value;
        s.changedRegisters.push('FP');
        steps.push(t('vm.retStepRestoredFp', { fp: s.registers.FP }));

        // 3. Pop Return Address
        const retPop = this._popStack();
        const returnIp = retPop.value === -1 ? null : retPop.value;
        s.changedRegisters.push('IP');
        steps.push(t('vm.retStepPoppedRet', { ip: returnIp ?? t('vm.endLabel') }));

        // 4. Clean up pushed call arguments
        if (closingFrame.argCount > 0) {
          for (let i = 0; i < closingFrame.argCount; i++) {
            this._popStack();
          }
          steps.push(
            t('vm.retStepCleanedArgs', { count: closingFrame.argCount, sp: s.registers.SP })
          );
        }

        this._recordStackEvent(
          t('vm.stackEventReturn', { name: closingFrame.name, steps: steps.join(' → ') })
        );
        s.narration = t('vm.returnNarration', {
          retValNote,
          name: closingFrame.name,
          steps: steps.join(', '),
        });

        if (returnIp === null) {
          this._haltProgram(t('vm.programFinishedSuffix', { narration: s.narration }));
          return undefined;
        }
        return returnIp;
      }

      /* ---------------- Heap (Dynamic Memory) ---------------- */
      case 'allocate': {
        const destReg = ops[0].name;
        const sizeInfo = this._evalValue(ops[1]);
        const size = Math.trunc(sizeInfo.value);
        const tagLabel = ops[2] && ops[2].type === 'string' ? ops[2].value : `heap#${s.nextHeapBlockId}`;

        if (!Number.isInteger(size) || size <= 0) {
          throw new Error(t('vm.errAllocateSize', { val: sizeInfo.value }));
        }

        const startAddr = this._allocateHeap(size, tagLabel);
        s.registers[destReg] = startAddr;
        s.registerPointers[destReg] = { targetAddr: startAddr, kind: 'heap', label: tagLabel };
        s.changedRegisters.push(destReg);
        s.activePointerLinks.push({ from: `reg:${destReg}`, toAddr: startAddr });

        s.narration = t('vm.allocateNarration', {
          size,
          start: startAddr,
          end: startAddr + size - 1,
          label: tagLabel,
          reg: destReg,
        });
        return undefined;
      }

      case 'free': {
        const ptrInfo = this._evalValue(ops[0]);
        const addr = Math.trunc(ptrInfo.value);
        const block = this._freeHeap(addr);

        // Clear pointer hint if the operand was a register
        if (ops[0].type === 'register') {
          s.registerPointers[ops[0].name] = null;
        }

        s.narration = t('vm.freeNarration', {
          id: block.id,
          label: block.label,
          size: block.size,
          start: block.start,
          end: block.start + block.size - 1,
        });
        return undefined;
      }

      /* ---------------- Built-in External Word Procedures ---------------- */
      case 'print':
      case 'println': {
        const addNewline = inst.opcode === 'println';
        if (ops.length === 0) {
          this._appendConsole('', true);
          s.narration = t('vm.printBlank');
          return undefined;
        }
        const arg = ops[0];
        const nl = addNewline ? t('vm.withNewline') : '';
        let text = '';

        if (arg.type === 'string') {
          text = arg.value;
          s.narration = t('vm.printText', { text: arg.value, nl });
        } else if (arg.type === 'memory') {
          const addr = this._evalMemoryAddress(arg);
          const meta = s.cellMeta[addr];
          // Smart print [addr]: if cell is tagged as text or looks like a null-terminated string, print string; else print number!
          if (this._looksLikeStringAt(addr, meta)) {
            const { str, touched } = this._readNullTerminatedString(addr);
            s.accessedAddresses.push(...touched);
            text = str;
            s.narration = t('vm.printReadText', { text: str, addr, nl });
          } else {
            const val = s.memory[addr];
            s.accessedAddresses.push(addr);
            text = String(val);
            s.narration = t('vm.printReadNumber', { val, addr, nl });
          }
        } else {
          const valInfo = this._evalValue(arg);
          text = String(valInfo.value);
          s.narration = t('vm.printValue', { val: valInfo.value, nl });
        }

        this._appendConsole(text, addNewline);
        return undefined;
      }

      case 'print_text': {
        const arg = ops[0];
        let addr;
        if (arg.type === 'memory') {
          addr = this._evalMemoryAddress(arg);
        } else {
          addr = Math.trunc(this._evalValue(arg).value);
        }
        const { str, touched } = this._readNullTerminatedString(addr);
        s.accessedAddresses.push(...touched);
        this._appendConsole(str, false);
        s.narration = t('vm.printTextExplicit', { text: str, addr });
        return undefined;
      }

      case 'print_number': {
        const valInfo = this._evalValue(ops[0]);
        this._appendConsole(String(valInfo.value), false);
        s.narration = t('vm.printNumberExplicit', { val: valInfo.value });
        return undefined;
      }

      case 'print_char': {
        const valInfo = this._evalValue(ops[0]);
        const ch = String.fromCharCode(Math.trunc(valInfo.value));
        this._appendConsole(ch, false);
        s.narration = t('vm.printCharExplicit', {
          ch: toPrintableChar(valInfo.value) ?? ch,
          code: valInfo.value,
        });
        return undefined;
      }

      case 'sleep': {
        const valInfo = this._evalValue(ops[0]);
        const seconds = Number(valInfo.value);
        if (!Number.isFinite(seconds) || seconds < 0) {
          throw new Error(t('vm.errSleepDuration', { val: valInfo.value }));
        }
        s.status = 'waiting_sleep';
        s.waitingFor = {
          type: 'sleep',
          seconds,
          startedAt: Date.now(),
        };
        s.narration = t('vm.sleepNarration', { secs: seconds });
        return undefined;
      }

      case 'input':
      case 'input_char': {
        const isChar = inst.opcode === 'input_char';
        const dest = ops[0];
        let targetInfo;

        if (dest.type === 'register') {
          if (dest.name === 'IP') {
            throw new Error(t('vm.errInputIp', { opcode: localizeKeyword(inst.opcode) }));
          }
          targetInfo = {
            targetKind: 'register',
            destReg: dest.name,
            label: t('vm.slotLabel', { reg: dest.name }),
          };
        } else if (dest.type === 'memory') {
          const addr = this._evalMemoryAddress(dest);
          targetInfo = {
            targetKind: 'memory',
            addr,
            label: t('vm.memoryLabel', { addr }),
          };
        } else if (dest.type === 'symbol') {
          const frameVar = this._findFrameVariable(dest.name);
          if (frameVar) {
            const kindLabel = frameVar.kind === 'local' ? t('vm.kindLocal') : t('vm.kindArgument');
            targetInfo = {
              targetKind: 'memory',
              addr: frameVar.address,
              label: `${kindLabel} '${frameVar.name}' (@${frameVar.address})`,
            };
          } else if (this.program.dataSymbols[dest.name]) {
            throw new Error(
              t('vm.errInputBracketHint', {
                name: dest.name,
                addr: this.program.dataSymbols[dest.name].address,
                opcode: localizeKeyword(inst.opcode),
              })
            );
          } else {
            throw new Error(t('vm.errInputUnknown', { name: dest.name }));
          }
        }

        s.status = 'waiting_input';
        s.waitingFor = {
          type: 'input',
          mode: isChar ? 'char' : 'number',
          ...targetInfo,
          prompt: isChar
            ? t('vm.promptChar', { target: targetInfo.label })
            : t('vm.promptNumber', { target: targetInfo.label }),
        };
        s.narration = isChar
          ? t('vm.waitCharNarration', { target: targetInfo.label })
          : t('vm.waitNumberNarration', { target: targetInfo.label });
        return undefined;
      }

      case 'input_text': {
        const addr = ops[0].type === 'memory'
          ? this._evalMemoryAddress(ops[0])
          : Math.trunc(this._evalValue(ops[0]).value);

        let maxLen;
        if (ops[1]) {
          maxLen = Math.trunc(this._evalValue(ops[1]).value);
        } else {
          // Auto-detect reserved static symbol length or Heap block length, else default to 16
          const matchingData = Object.values(this.program.dataSymbols).find((d) => d.address === addr);
          const matchingHeap = s.heapBlocks.find((b) => b.allocated && b.start === addr);
          maxLen = matchingData?.length || matchingHeap?.size || 16;
        }

        if (maxLen <= 1) {
          throw new Error(t('vm.errInputTextSize'));
        }
        s.status = 'waiting_input';
        s.waitingFor = {
          type: 'input',
          mode: 'text',
          addr,
          maxLen,
          prompt: t('vm.promptText', { max: maxLen - 1, addr }),
        };
        s.narration = t('vm.waitTextNarration', { addr });
        return undefined;
      }

      case 'random': {
        const destReg = ops[0].name;
        const min = Math.trunc(this._evalValue(ops[1]).value);
        const max = Math.trunc(this._evalValue(ops[2]).value);
        if (max < min) {
          throw new Error(t('vm.errRandomRange', { max, min }));
        }
        const raw = Math.floor(Math.random() * (max - min + 1)) + min;
        const val = wrapToBitWidth(raw, s.bitWidth, s.signed).value;
        s.registers[destReg] = val;
        s.registerPointers[destReg] = null;
        s.changedRegisters.push(destReg);
        s.narration = t('vm.randomNarration', { val, min, max, reg: destReg });
        return undefined;
      }

      case 'clear_screen': {
        s.consoleOutput = [];
        s.narration = t('vm.clearScreenNarration');
        return undefined;
      }

      case 'halt':
      case 'stop': {
        this._haltProgram(t('vm.haltNarration'));
        return undefined;
      }

      default:
        throw new Error(t('vm.errUnsupportedInst', { opcode: inst.opcode }));
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Operand Evaluation & Pointer Resolution                                  */
  /* ------------------------------------------------------------------------ */

  _currentFrame() {
    return this.state.callStack[this.state.callStack.length - 1];
  }

  /**
   * Look up a named parameter or local variable in the current Stack Frame.
   */
  _findFrameVariable(name) {
    const frame = this._currentFrame();
    if (!frame) return null;
    const local = frame.locals.find((l) => l.name === name);
    if (local) return { ...local, kind: 'local' };
    const param = frame.params.find((p) => p.name === name);
    if (param) return { ...param, kind: 'argument' };
    return null;
  }

  /**
   * Resolve the memory address of a label, parameter, or local variable.
   */
  _resolveAddressOf(operand) {
    if (operand.type === 'symbol') {
      const frameVar = this._findFrameVariable(operand.name);
      if (frameVar) {
        const kindLabel = frameVar.kind === 'local' ? t('vm.kindLocal') : t('vm.kindArgument');
        return { address: frameVar.address, label: `${kindLabel} ${frameVar.name}` };
      }
      const dataSym = this.program.dataSymbols[operand.name];
      if (dataSym) {
        return { address: dataSym.address, label: dataSym.name };
      }
      throw new Error(t('vm.errUnknownSymbol', { name: operand.name }));
    }
    if (operand.type === 'memory') {
      const addr = this._evalMemoryAddress(operand);
      return { address: addr, label: operand.raw };
    }
    throw new Error(t('vm.errCannotAddr', { target: operand.raw || operand.value }));
  }

  /**
   * Evaluate a bracketed `[...]` operand into a valid RAM address `0..255`.
   */
  _evalMemoryAddress(memOperand) {
    const s = this.state;
    const baseVal = this._evalAtomForAddress(memOperand.base);
    let addr = baseVal.value;

    if (memOperand.offset) {
      const offVal = this._evalValue(memOperand.offset);
      addr = memOperand.op === '+' ? addr + offVal.value : addr - offVal.value;
    }

    addr = Math.trunc(addr);
    if (addr < 0 || addr >= MEMORY_SIZE) {
      const signed8Hint =
        s.bitWidth === 8 && s.signed && addr < 0 ? t('vm.signed8Hint') : '';
      throw new Error(
        t('vm.errOutOfBounds', { addr, max: MEMORY_SIZE - 1, hint: signed8Hint })
      );
    }

    // Track live pointer link for visual highlighting
    if (memOperand.base.type === 'register') {
      s.activePointerLinks.push({ from: `reg:${memOperand.base.name}`, toAddr: addr });
    } else if (baseVal.sourceAddr !== undefined) {
      s.activePointerLinks.push({ from: `mem:${baseVal.sourceAddr}`, toAddr: addr });
    }

    return addr;
  }

  /**
   * Evaluate the base inside `[base + offset]`.
   * Note: `[score]` means address of `score`, `[A]` means the address stored in Register A,
   * and `[local_ptr]` uses the value stored in that local variable (if it's a pointer) OR its address?
   * Wait: for clarity:
   *  - Data label `[score]` → address of `score` (just like assembly!)
   *  - Register `[A]` → value inside register `A`
   *  - Frame param/local `[n]` → if `n` is a pointer holding an address (e.g. passed pointer), dereference that pointer; otherwise read `n`'s value as an address!
   */
  _evalAtomForAddress(atom) {
    if (atom.type === 'number' || atom.type === 'char') {
      return { value: atom.value };
    }
    if (atom.type === 'register') {
      return { value: this.state.registers[atom.name] };
    }
    if (atom.type === 'symbol') {
      if (atom.explicitAddress) {
        return { value: this._resolveAddressOf(atom).address };
      }
      const frameVar = this._findFrameVariable(atom.name);
      if (frameVar) {
        // Inside a function, `[ptr_param]` dereferences the pointer address stored inside `ptr_param`!
        this.state.accessedAddresses.push(frameVar.address);
        return { value: this.state.memory[frameVar.address], sourceAddr: frameVar.address };
      }
      const dataSym = this.program.dataSymbols[atom.name];
      if (dataSym) {
        return { value: dataSym.address };
      }
      throw new Error(t('vm.errUnknownMemLabel', { name: atom.name }));
    }
    throw new Error(t('vm.errInvalidMemExpr'));
  }

  /**
   * Evaluate any operand into `{ value, pointerInfo, desc }`.
   */
  _evalValue(operand) {
    const s = this.state;

    if (operand.type === 'number') {
      return {
        value: operand.value,
        pointerInfo: null,
        desc: t('vm.evalNumber', { val: operand.value }),
      };
    }

    if (operand.type === 'char') {
      return {
        value: operand.value,
        pointerInfo: null,
        desc: t('vm.evalChar', { ch: operand.char, code: operand.value }),
      };
    }

    if (operand.type === 'register') {
      const val = s.registers[operand.name];
      const ptr =
        operand.name === 'SP' || operand.name === 'FP'
          ? { targetAddr: val, kind: 'stack', label: operand.name }
          : s.registerPointers[operand.name] || null;
      return {
        value: val,
        pointerInfo: ptr,
        desc: t('vm.evalSlot', { reg: operand.name, val }),
      };
    }

    if (operand.type === 'symbol') {
      // Explicit `&var` always evaluates to the address
      if (operand.explicitAddress) {
        const info = this._resolveAddressOf(operand);
        const zone = getMemoryZone(info.address) || 'data';
        return {
          value: info.address,
          pointerInfo: { targetAddr: info.address, kind: zone, label: info.label },
          desc: t('vm.evalAddrOf', { label: info.label, addr: info.address }),
        };
      }

      // Function parameter or local variable evaluates directly to its value on the Stack!
      const frameVar = this._findFrameVariable(operand.name);
      if (frameVar) {
        const val = s.memory[frameVar.address];
        s.accessedAddresses.push(frameVar.address);
        const meta = s.cellMeta[frameVar.address];
        const kindLabel = frameVar.kind === 'local' ? t('vm.kindLocal') : t('vm.kindArgument');
        return {
          value: val,
          pointerInfo: meta?.pointerInfo || null,
          desc: t('vm.evalFrameVar', {
            kind: kindLabel,
            name: frameVar.name,
            addr: frameVar.address,
            val,
          }),
        };
      }

      // Data label without brackets evaluates to its MEMORY ADDRESS (a pointer!)
      const dataSym = this.program.dataSymbols[operand.name];
      if (dataSym) {
        return {
          value: dataSym.address,
          pointerInfo: { targetAddr: dataSym.address, kind: 'data', label: dataSym.name },
          desc: t('vm.evalDataAddr', { name: dataSym.name, addr: dataSym.address }),
        };
      }

      throw new Error(t('vm.errUnknownName', { name: operand.name }));
    }

    if (operand.type === 'memory') {
      const addr = this._evalMemoryAddress(operand);
      const val = s.memory[addr];
      s.accessedAddresses.push(addr);
      const meta = s.cellMeta[addr];
      return {
        value: val,
        pointerInfo: meta?.pointerInfo || null,
        desc: t('vm.evalMemory', { raw: operand.raw, val, addr }),
      };
    }

    throw new Error(t('vm.errEvalType', { type: operand.type }));
  }

  /**
   * Store an ALU operation result into the dedicated `LAST_RESULT` register.
   * @param {number} value
   * @param {object | null} pointerInfo
   */
  _writeAluResult(value, pointerInfo) {
    const s = this.state;
    s.registers[ALU_REGISTER] = value;
    s.registerPointers[ALU_REGISTER] = pointerInfo ? { ...pointerInfo, targetAddr: value } : null;
    if (pointerInfo) {
      s.activePointerLinks.push({ from: `reg:${ALU_REGISTER}`, toAddr: value });
    }
    s.changedRegisters.push(ALU_REGISTER);
  }

  /**
   * Write a value into a destination operand (register, stack local/param, or `[memory]`).
   */
  _writeDestination(dest, value, pointerInfo) {
    const s = this.state;

    if (dest.type === 'register') {
      if (dest.name === 'IP') {
        throw new Error(t('vm.errSetIp'));
      }
      const isUserReg = EDITABLE_REGISTERS.includes(dest.name);
      const wrapped = isUserReg
        ? wrapToBitWidth(value, s.bitWidth, s.signed)
        : { value: Math.trunc(value), overflowed: false, raw: value };
      s.registers[dest.name] = wrapped.value;
      if (isUserReg) {
        s.registerPointers[dest.name] = pointerInfo
          ? { ...pointerInfo, targetAddr: wrapped.value }
          : null;
        if (pointerInfo) {
          s.activePointerLinks.push({ from: `reg:${dest.name}`, toAddr: wrapped.value });
        }
      }
      s.changedRegisters.push(dest.name);
      const wrapNote = wrapped.overflowed
        ? t('vm.wrapBit', { raw: wrapped.raw, bitWidth: s.bitWidth })
        : '';
      return dest.name === ALU_REGISTER
        ? t('vm.writeLastResult', { val: wrapped.value, wrapNote })
        : t('vm.writeSlot', { val: wrapped.value, reg: dest.name, wrapNote });
    }

    if (dest.type === 'symbol') {
      const frameVar = this._findFrameVariable(dest.name);
      if (frameVar) {
        const wrapped = wrapToBitWidth(value, s.bitWidth, s.signed);
        s.memory[frameVar.address] = wrapped.value;
        if (s.cellMeta[frameVar.address]) {
          s.cellMeta[frameVar.address].pointerInfo = pointerInfo
            ? { ...pointerInfo, targetAddr: wrapped.value }
            : null;
        }
        s.changedAddresses.push(frameVar.address);
        const kindLabel = frameVar.kind === 'local' ? t('vm.kindLocal') : t('vm.kindArgument');
        return t('vm.writeFrameVar', {
          kind: kindLabel,
          name: frameVar.name,
          addr: frameVar.address,
          val: wrapped.value,
        });
      }
      if (this.program.dataSymbols[dest.name]) {
        throw new Error(
          t('vm.errWriteDataAddr', {
            name: dest.name,
            addr: this.program.dataSymbols[dest.name].address,
            val: value,
          })
        );
      }
      throw new Error(t('vm.errWriteUnknown', { name: dest.name }));
    }

    if (dest.type === 'memory') {
      const addr = this._evalMemoryAddress(dest);
      const wrapped = wrapToBitWidth(value, s.bitWidth, s.signed);
      s.memory[addr] = wrapped.value;
      s.changedAddresses.push(addr);

      // Update cell metadata gently without erasing existing labels
      const existing = s.cellMeta[addr];
      const zone = getMemoryZone(addr);
      if (existing) {
        existing.pointerInfo = pointerInfo ? { ...pointerInfo, targetAddr: wrapped.value } : null;
      } else {
        s.cellMeta[addr] = {
          zone,
          label: `${zone}@${addr}`,
          kind: 'value',
          pointerInfo: pointerInfo ? { ...pointerInfo, targetAddr: wrapped.value } : null,
        };
      }
      if (pointerInfo) {
        s.activePointerLinks.push({ from: `mem:${addr}`, toAddr: wrapped.value });
      }
      const wrapNote = wrapped.overflowed
        ? t('vm.wrapBit', { raw: wrapped.raw, bitWidth: s.bitWidth })
        : '';
      return t('vm.writeMemory', {
        val: wrapped.value,
        addr,
        zone: localizeZone(zone),
        wrapNote,
      });
    }

    throw new Error(t('vm.errInvalidDest', { dest: dest.raw || dest.value }));
  }

  /* ------------------------------------------------------------------------ */
  /* Stack Helpers                                                            */
  /* ------------------------------------------------------------------------ */

  _pushStack(value, meta) {
    const s = this.state;
    const nextSp = s.registers.SP - 1;
    if (nextSp < MEMORY_ZONES.STACK.start) {
      throw new Error(t('vm.errStackOverflow', { min: MEMORY_ZONES.STACK.start }));
    }
    s.registers.SP = nextSp;
    s.memory[nextSp] = value;
    s.cellMeta[nextSp] = { ...meta, active: true };
    if (!s.changedRegisters.includes('SP')) s.changedRegisters.push('SP');
    s.changedAddresses.push(nextSp);
    return nextSp;
  }

  _popStack() {
    const s = this.state;
    if (s.registers.SP >= INITIAL_SP) {
      throw new Error(t('vm.errStackUnderflow'));
    }
    const addr = s.registers.SP;
    const value = s.memory[addr];
    const meta = s.cellMeta[addr];
    this._markStackCellFreed(addr);
    s.registers.SP = addr + 1;
    if (!s.changedRegisters.includes('SP')) s.changedRegisters.push('SP');
    s.accessedAddresses.push(addr);
    return { value, addr, meta };
  }

  _markStackCellFreed(addr) {
    const existing = this.state.cellMeta[addr];
    if (existing) {
      this.state.cellMeta[addr] = {
        ...existing,
        active: false,
        freed: true,
      };
    }
  }

  _recordStackEvent(text) {
    this.state.stackEvents.unshift(
      t('vm.stackStepPrefix', { step: this.state.stepCount, text })
    );
    if (this.state.stackEvents.length > 14) {
      this.state.stackEvents.pop();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Heap Allocator (First-Fit in Addresses 64..127)                          */
  /* ------------------------------------------------------------------------ */

  _allocateHeap(size, label) {
    const s = this.state;
    const occupied = new Array(MEMORY_SIZE).fill(false);
    for (const block of s.heapBlocks) {
      if (block.allocated) {
        for (let a = block.start; a < block.start + block.size; a++) {
          occupied[a] = true;
        }
      }
    }

    let runStart = -1;
    let runLen = 0;
    for (let addr = MEMORY_ZONES.HEAP.start; addr <= MEMORY_ZONES.HEAP.end; addr++) {
      if (!occupied[addr]) {
        if (runStart === -1) runStart = addr;
        runLen++;
        if (runLen === size) {
          const blockId = s.nextHeapBlockId++;
          s.heapBlocks.push({
            id: blockId,
            start: runStart,
            size,
            label,
            allocated: true,
            allocatedAtStep: s.stepCount,
            freedAtStep: null,
          });
          for (let i = 0; i < size; i++) {
            const cellAddr = runStart + i;
            s.memory[cellAddr] = 0;
            s.cellMeta[cellAddr] = {
              zone: 'heap',
              kind: 'heap',
              blockId,
              label: size === 1 ? label : `${label}[${i}]`,
              baseLabel: label,
              offset: i,
              allocated: true,
              freed: false,
            };
            s.changedAddresses.push(cellAddr);
          }
          return runStart;
        }
      } else {
        runStart = -1;
        runLen = 0;
      }
    }

    throw new Error(
      t('vm.errHeapOom', {
        size,
        start: MEMORY_ZONES.HEAP.start,
        end: MEMORY_ZONES.HEAP.end,
      })
    );
  }

  _freeHeap(addr) {
    const s = this.state;
    const block = s.heapBlocks.find((b) => b.start === addr);
    if (!block) {
      throw new Error(t('vm.errFreeInvalid', { addr }));
    }
    if (!block.allocated) {
      throw new Error(
        t('vm.errDoubleFree', {
          id: block.id,
          addr,
          label: block.label,
          step: block.freedAtStep,
        })
      );
    }

    block.allocated = false;
    block.freedAtStep = s.stepCount;
    for (let i = 0; i < block.size; i++) {
      const cellAddr = block.start + i;
      if (s.cellMeta[cellAddr]) {
        s.cellMeta[cellAddr] = {
          ...s.cellMeta[cellAddr],
          allocated: false,
          freed: true,
        };
      }
      s.changedAddresses.push(cellAddr);
    }
    return block;
  }

  /* ------------------------------------------------------------------------ */
  /* Helpers (Flags, Console, Strings, Halt Leak Detection)                   */
  /* ------------------------------------------------------------------------ */

  _updateMathFlags(result, overflowed = false) {
    this.state.flags.ZERO = result === 0;
    this.state.flags.NEGATIVE = result < 0;
    this.state.flags.OVERFLOW = Boolean(overflowed);
  }

  _checkJumpCondition(opcode) {
    const f = this.state.flags;
    switch (opcode) {
      case 'jump':
        return true;
      case 'jump_if_equal':
        return f.EQUAL;
      case 'jump_if_not_equal':
        return !f.EQUAL;
      case 'jump_if_greater':
        return f.GREATER;
      case 'jump_if_greater_or_equal':
        return f.GREATER || f.EQUAL;
      case 'jump_if_less':
        return f.LESS;
      case 'jump_if_less_or_equal':
        return f.LESS || f.EQUAL;
      case 'jump_if_zero':
        return f.ZERO;
      case 'jump_if_not_zero':
        return !f.ZERO;
      default:
        return false;
    }
  }

  _looksLikeStringAt(addr, meta) {
    if (meta && meta.kind === 'text') return true;
    if (meta && (meta.kind === 'number' || meta.kind === 'array')) return false;
    // Heuristic for dynamically built strings in buffers/heap:
    // At least 2 printable UNICODE characters followed eventually by 0
    const mem = this.state.memory;
    let printableCount = 0;
    for (let i = 0; i < 64 && addr + i < MEMORY_SIZE; i++) {
      const v = mem[addr + i];
      if (v === 0) return printableCount >= 2;
      if ((v >= 32 && v <= 126) || (v >= 160 && v <= 0xffff) || v === 10 || v === 9) {
        printableCount++;
      } else {
        return false;
      }
    }
    return false;
  }

  _readNullTerminatedString(startAddr) {
    if (startAddr < 0 || startAddr >= MEMORY_SIZE) {
      throw new Error(t('vm.errReadTextAddr', { addr: startAddr }));
    }
    let out = '';
    const touched = [];
    for (let addr = startAddr; addr < MEMORY_SIZE; addr++) {
      const code = this.state.memory[addr];
      touched.push(addr);
      if (code === 0) break;
      out += String.fromCharCode(code);
      if (out.length >= 128) break;
    }
    return { str: out, touched };
  }

  _appendConsole(text, newline) {
    const out = this.state.consoleOutput;
    const last = out[out.length - 1];
    if (last && last.type === 'output' && !last.closed) {
      last.text += text;
      if (newline) last.closed = true;
    } else {
      out.push({
        type: 'output',
        text,
        closed: newline,
        step: this.state.stepCount,
      });
    }
  }

  _haltProgram(message) {
    const s = this.state;
    s.status = 'halted';
    s.narration = message;

    // Educational Memory Leak Check on Halt!
    const leaks = s.heapBlocks.filter((b) => b.allocated);
    if (leaks.length > 0) {
      const summary = leaks
        .map((b) => t('vm.leakItem', { label: b.label, start: b.start, size: b.size }))
        .join(', ');
      s.consoleOutput.push({
        type: 'warning',
        text: t('vm.memoryLeakTip', { count: leaks.length, summary }),
        step: s.stepCount,
      });
    }
  }
}
