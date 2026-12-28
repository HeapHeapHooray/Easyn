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
 *  - Transparent **Heap Allocator**: first-fit block allocator in addresses 64..159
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
      this.state.narration = `Switched CPU word size to ${spec.bitWidth}-bit ${spec.signed ? 'Signed' : 'Unsigned'} (${spec.bytes} byte${spec.bytes === 1 ? '' : 's'}, range ${spec.min.toLocaleString()} to ${spec.max.toLocaleString()}).`;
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
        `Initialized Stack empty: SP = ${INITIAL_SP}, FP = ${INITIAL_FP}. First push lands at @${MEMORY_ZONES.STACK.end}.`,
      ],
      consoleOutput: [],
      status: isEmpty ? 'halted' : 'ready', // ready | running | waiting_sleep | waiting_input | halted | error
      error: null,
      waitingFor: null,
      lastInstructionIndex: null,
      lastInstructionLine: null,
      narration: isEmpty
        ? 'No executable instructions yet. Write some Easyn code and press Step or Run!'
        : 'Ready! Press Step Forward to watch each instruction execute, or click any register/memory cell to experiment.',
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
      ? ` (wrapped from ${wrapped.raw} to fit ${this.state.bitWidth}-bit ${this.state.signed ? 'Signed' : 'Unsigned'})`
      : '';
    this.state.narration = `Interactive edit: You manually set Register ${upper} to ${wrapped.value}${wrapNote}.`;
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
      ? ` (wrapped from ${wrapped.raw} to fit ${this.state.bitWidth}-bit)`
      : '';
    this.state.narration = `Interactive edit: You manually wrote ${wrapped.value} into Memory Cell @${addr} (${getMemoryZone(addr)})${wrapNote}.`;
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
      this._haltProgram(`Woke up after sleeping for ${secs} second(s). Program finished!`);
    } else {
      this.state.status = 'ready';
      this.state.narration = `Woke up after sleeping for ${secs} second(s). Ready for the next instruction.`;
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
      return { ok: false, message: 'Program is not currently waiting for input.' };
    }

    const wait = this.state.waitingFor;
    const trimmed = String(rawText ?? '').trim();

    if (wait.mode === 'number') {
      const parsed = Number(trimmed);
      if (trimmed === '' || !Number.isFinite(parsed)) {
        return { ok: false, message: 'Please enter a valid number (for example: 42).' };
      }
      const wrapped = wrapToBitWidth(parsed, this.state.bitWidth, this.state.signed);
      let destDesc;
      if (wait.targetKind === 'memory') {
        this.state.memory[wait.addr] = wrapped.value;
        this.state.changedRegisters = [];
        this.state.changedAddresses = [wait.addr];
        destDesc = `Memory cell @${wait.addr}`;
      } else {
        this.state.registers[wait.destReg] = wrapped.value;
        this.state.registerPointers[wait.destReg] = null;
        this.state.changedRegisters = [wait.destReg];
        this.state.changedAddresses = [];
        destDesc = `Calculator Slot ${wait.destReg}`;
      }
      this.state.consoleOutput.push({
        type: 'input',
        text: `> ${wrapped.value}`,
        step: this.state.stepCount,
      });
      this.state.waitingFor = null;
      const wrapNote = wrapped.overflowed ? ` (wrapped to ${this.state.bitWidth}-bit)` : '';
      if (wait.haltAfter) {
        this._haltProgram(
          `Received input ${wrapped.value}${wrapNote} from the user and stored it in ${destDesc}. Program finished!`
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = `Received input ${wrapped.value}${wrapNote} from the user and stored it in ${destDesc}.`;
      }
      this._pushHistory();
      return { ok: true };
    }

    if (wait.mode === 'char') {
      const text = String(rawText ?? '');
      if (text.length === 0) {
        return { ok: false, message: 'Please type a single character (for example: A).' };
      }
      const ch = text[0];
      const code = wrapToBitWidth(ch.charCodeAt(0), this.state.bitWidth, this.state.signed).value;
      let destDesc;
      if (wait.targetKind === 'memory') {
        this.state.memory[wait.addr] = code;
        this.state.changedRegisters = [];
        this.state.changedAddresses = [wait.addr];
        destDesc = `Memory cell @${wait.addr}`;
      } else {
        this.state.registers[wait.destReg] = code;
        this.state.registerPointers[wait.destReg] = null;
        this.state.changedRegisters = [wait.destReg];
        this.state.changedAddresses = [];
        destDesc = `Calculator Slot ${wait.destReg}`;
      }
      this.state.consoleOutput.push({
        type: 'input',
        text: `> '${ch}' (ASCII ${code})`,
        step: this.state.stepCount,
      });
      this.state.waitingFor = null;
      if (wait.haltAfter) {
        this._haltProgram(
          `Received character '${ch}' (ASCII ${code}) and stored it in ${destDesc}. Program finished!`
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = `Received character '${ch}' (ASCII ${code}) and stored it in ${destDesc}.`;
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
          `Stored user text "${clipped}" (+ null terminator) in memory starting at @${wait.addr}. Program finished!`
        );
      } else {
        this.state.status = 'ready';
        this.state.narration = `Stored user text "${clipped}" (+ null terminator) in memory starting at @${wait.addr}.`;
      }
      this._pushHistory();
      return { ok: true };
    }

    return { ok: false, message: 'Unknown input mode.' };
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
      throw new Error('No program loaded.');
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
      this._haltProgram('Reached the end of the program.');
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
          this._haltProgram(s.narration + ' Program finished!');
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
      s.narration = `Runtime Error on line ${inst.line}: ${s.error.message}`;
      s.consoleOutput.push({
        type: 'error',
        text: `[Error on line ${inst.line}] ${s.error.message}`,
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
        s.narration = `\`${inst.raw}\` → ${evaluated.desc}, then ${writeDesc}.`;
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
        s.narration = `\`${inst.raw}\` → Stored the memory address of ${addrInfo.label} (@${addrInfo.address}) into Slot ${destReg}. ${destReg} is now a pointer!`;
        return undefined;
      }

      case 'swap': {
        if (ops[0].type !== 'register' || ops[1].type !== 'register') {
          throw new Error('`swap` works on two Calculator Registers, e.g. `swap A, B`.');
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
        s.narration = `\`${inst.raw}\` → Swapped Slot ${r1} (now ${s.registers[r1]}) and Slot ${r2} (now ${s.registers[r2]}).`;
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
            throw new Error('Cannot divide by zero! Just like a real calculator, division by 0 is undefined.');
          }
          result = Math.trunc(left.value / right.value);
          symbol = '÷';
        } else {
          if (right.value === 0) {
            throw new Error('Cannot take modulo (remainder) by zero!');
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
          ? ` OVERFLOW! ${result} exceeded ${spec.bitWidth}-bit ${spec.signed ? 'Signed' : 'Unsigned'} (${spec.min}..${spec.max}), wrapped to ${finalVal}!`
          : '';
        s.aluEvent = {
          op: inst.opcode,
          symbol,
          left: left.value,
          right: right.value,
          result: finalVal,
          overflowed: wrapped.overflowed,
          expression: wrapped.overflowed
            ? `${left.value} ${symbol} ${right.value} = ${result} → wrapped to ${finalVal} (OVERFLOW)`
            : `${left.value} ${symbol} ${right.value} = ${finalVal}`,
        };

        const ptrNote = nextPtr
          ? ` (Pointer arithmetic: LAST_RESULT now points to @${finalVal} in ${nextPtr.kind.toUpperCase()}!)`
          : '';
        s.narration = `Calculator ALU: ${left.value} ${symbol} ${right.value} = ${finalVal} → stored in LAST_RESULT.${overflowMsg}${ptrNote}`;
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
          ? ` OVERFLOW! ${rawResult} exceeded ${spec.bitWidth}-bit ${spec.signed ? 'Signed' : 'Unsigned'} (${spec.min}..${spec.max}), wrapped to ${finalVal}!`
          : '';
        s.aluEvent = {
          op: inst.opcode,
          symbol: inst.opcode === 'increment' ? '+1' : inst.opcode === 'decrement' ? '−1' : '±',
          left: cur.value,
          right: inst.opcode === 'negate' ? null : 1,
          result: finalVal,
          overflowed: wrapped.overflowed,
          expression: wrapped.overflowed
            ? `${exprPrefix} = ${rawResult} → wrapped to ${finalVal} (OVERFLOW)`
            : `${exprPrefix} = ${finalVal}`,
        };
        const ptrNote = nextPtr ? ` (Pointer stepped to @${finalVal} in LAST_RESULT!)` : '';
        s.narration = `Calculator ALU: ${exprPrefix} = ${finalVal} → stored in LAST_RESULT.${overflowMsg}${ptrNote}`;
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
          expression: `Compare ${left.value} vs ${right.value} → ${left.value} ${rel} ${right.value}`,
        };
        const lit = Object.entries(s.flags)
          .filter(([, v]) => v)
          .map(([k]) => k)
          .join(', ');
        s.narration = `Compared ${left.value} and ${right.value} (${left.value} ${rel} ${right.value}). Lit flags: ${lit || 'none'}.`;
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
          s.narration = `Condition met → Jumped to label \`${label}:\` (Instruction #${targetIp}).`;
          return targetIp;
        }
        s.narration = `Condition NOT met for \`${inst.opcode}\` → Continuing to the next line.`;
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
        this._recordStackEvent(`push ${valInfo.value} → SP moved down to @${addr}, stored ${valInfo.value}.`);
        s.narration = `Pushed ${valInfo.value} onto the Stack at @${addr} (SP is now ${s.registers.SP}).`;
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
        this._recordStackEvent(`pop ${destReg} ← read ${wrapped} from @${addr}, SP moved up to ${s.registers.SP}.`);
        s.narration = `Popped ${wrapped} off the Stack (@${addr}) into Calculator Slot ${destReg} (SP is now ${s.registers.SP}).`;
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
          s.narration = `Updated local variable \`${varName}\` at Stack @${existing.address} to ${initInfo.value}.`;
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
          `local ${varName} = ${initInfo.value} → reserved Stack cell @${addr} [FP${fpOffset}].`
        );
        s.narration = `Created local variable \`${varName}\` = ${initInfo.value} on the Stack at @${addr} ([FP${fpOffset}]).`;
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
          breakdown.push(`pushed ${pName}=${argVal.value} @${argAddr}`);
        }

        // 2. Push Return Address onto the Stack
        const retSlot = this._pushStack(returnIp === null ? -1 : returnIp, {
          zone: 'stack',
          kind: 'return-address',
          label: 'return addr',
          frameId: newFrameId,
        });
        breakdown.push(`pushed return addr #${returnIp ?? 'END'} @${retSlot}`);

        // 3. Push Caller's Frame Pointer (FP) onto the Stack
        const oldFp = s.registers.FP;
        const savedFpSlot = this._pushStack(oldFp, {
          zone: 'stack',
          kind: 'saved-frame',
          label: 'saved FP',
          frameId: newFrameId,
        });
        breakdown.push(`saved old FP=${oldFp} @${savedFpSlot}`);

        // 4. Establish new Frame Pointer: FP = SP
        s.registers.FP = s.registers.SP;
        s.changedRegisters.push('FP', 'IP');
        breakdown.push(`set FP=SP=${s.registers.FP}`);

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

        this._recordStackEvent(`call ${targetName}(${evaluatedArgs.map((a) => a.value).join(', ')}): ${breakdown.join(' → ')}`);
        s.narration = `Called \`${targetName}\`: ${breakdown.join(', ')}, and jumped to Instruction #${targetIp}.`;
        return targetIp;
      }

      case 'return': {
        // Optional return value placed into Calculator Slot A
        let retValNote = '';
        if (ops.length === 1) {
          const valInfo = this._evalValue(ops[0]);
          const wrapped = wrapToBitWidth(valInfo.value, s.bitWidth, s.signed);
          s.registers.A = wrapped.value;
          s.registerPointers.A = valInfo.pointerInfo;
          s.changedRegisters.push('A');
          retValNote = `Placed return value ${wrapped.value} into Slot A. `;
        }

        if (s.callStack.length <= 1) {
          this._haltProgram(`${retValNote}Returned from top-level \`main\`.`);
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
          steps.push(`cleared locals (SP→${closingFrame.fp})`);
        }

        // 2. Pop Saved FP
        const savedFpPop = this._popStack();
        s.registers.FP = savedFpPop.value;
        s.changedRegisters.push('FP');
        steps.push(`restored FP=${s.registers.FP}`);

        // 3. Pop Return Address
        const retPop = this._popStack();
        const returnIp = retPop.value === -1 ? null : retPop.value;
        s.changedRegisters.push('IP');
        steps.push(`popped return addr #${returnIp ?? 'END'}`);

        // 4. Clean up pushed call arguments
        if (closingFrame.argCount > 0) {
          for (let i = 0; i < closingFrame.argCount; i++) {
            this._popStack();
          }
          steps.push(`cleaned ${closingFrame.argCount} arg(s) (SP→${s.registers.SP})`);
        }

        this._recordStackEvent(`return from ${closingFrame.name}: ${steps.join(' → ')}`);
        s.narration = `${retValNote}Returned from \`${closingFrame.name}\`: ${steps.join(', ')}.`;

        if (returnIp === null) {
          this._haltProgram(`${s.narration} Program finished!`);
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
          throw new Error(`\`allocate\` size must be a positive whole number, got ${sizeInfo.value}.`);
        }

        const startAddr = this._allocateHeap(size, tagLabel);
        s.registers[destReg] = startAddr;
        s.registerPointers[destReg] = { targetAddr: startAddr, kind: 'heap', label: tagLabel };
        s.changedRegisters.push(destReg);
        s.activePointerLinks.push({ from: `reg:${destReg}`, toAddr: startAddr });

        s.narration = `Allocated ${size} cell(s) on the Heap at @${startAddr}–@${startAddr + size - 1} ("${tagLabel}"). Stored pointer @${startAddr} in Slot ${destReg}.`;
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

        s.narration = `Freed Heap Block #${block.id} ("${block.label}", ${block.size} cell(s) at @${block.start}–@${block.start + block.size - 1}). Those cells can now be reused!`;
        return undefined;
      }

      /* ---------------- Built-in External Word Procedures ---------------- */
      case 'print':
      case 'println': {
        const addNewline = inst.opcode === 'println';
        if (ops.length === 0) {
          this._appendConsole('', true);
          s.narration = 'Printed a blank line to the Console.';
          return undefined;
        }
        const arg = ops[0];
        let text = '';
        let desc = '';

        if (arg.type === 'string') {
          text = arg.value;
          desc = `Printed text "${arg.value}"`;
        } else if (arg.type === 'memory') {
          const addr = this._evalMemoryAddress(arg);
          const meta = s.cellMeta[addr];
          // Smart print [addr]: if cell is tagged as text or looks like a null-terminated string, print string; else print number!
          if (this._looksLikeStringAt(addr, meta)) {
            const { str, touched } = this._readNullTerminatedString(addr);
            s.accessedAddresses.push(...touched);
            text = str;
            desc = `Read text "${str}" from Memory starting at @${addr}`;
          } else {
            const val = s.memory[addr];
            s.accessedAddresses.push(addr);
            text = String(val);
            desc = `Read number ${val} from Memory cell @${addr}`;
          }
        } else {
          const valInfo = this._evalValue(arg);
          text = String(valInfo.value);
          desc = `Printed value ${valInfo.value}`;
        }

        this._appendConsole(text, addNewline);
        s.narration = `${desc} to the Console${addNewline ? ' (with newline)' : ''}.`;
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
        s.narration = `Read null-terminated text "${str}" starting at @${addr} and printed it to the Console.`;
        return undefined;
      }

      case 'print_number': {
        const valInfo = this._evalValue(ops[0]);
        this._appendConsole(String(valInfo.value), false);
        s.narration = `Printed number ${valInfo.value} to the Console.`;
        return undefined;
      }

      case 'print_char': {
        const valInfo = this._evalValue(ops[0]);
        const ch = String.fromCharCode(Math.trunc(valInfo.value));
        this._appendConsole(ch, false);
        s.narration = `Printed ASCII character '${toPrintableChar(valInfo.value) ?? ch}' (code ${valInfo.value}) to the Console.`;
        return undefined;
      }

      case 'sleep': {
        const valInfo = this._evalValue(ops[0]);
        const seconds = Number(valInfo.value);
        if (!Number.isFinite(seconds) || seconds < 0) {
          throw new Error(`\`sleep\` duration must be 0 or greater, got ${valInfo.value}.`);
        }
        s.status = 'waiting_sleep';
        s.waitingFor = {
          type: 'sleep',
          seconds,
          startedAt: Date.now(),
        };
        s.narration = `Sleeping for ${seconds} second(s)... (External procedure paused the CPU cleanly!)`;
        return undefined;
      }

      case 'input':
      case 'input_char': {
        const isChar = inst.opcode === 'input_char';
        const dest = ops[0];
        let targetInfo;

        if (dest.type === 'register') {
          if (dest.name === 'IP') {
            throw new Error(`Cannot \`${inst.opcode} IP\` — pick a Calculator Slot (A, B, C, D) or memory cell.`);
          }
          targetInfo = {
            targetKind: 'register',
            destReg: dest.name,
            label: `Slot ${dest.name}`,
          };
        } else if (dest.type === 'memory') {
          const addr = this._evalMemoryAddress(dest);
          targetInfo = {
            targetKind: 'memory',
            addr,
            label: `Memory @${addr}`,
          };
        } else if (dest.type === 'symbol') {
          const frameVar = this._findFrameVariable(dest.name);
          if (frameVar) {
            targetInfo = {
              targetKind: 'memory',
              addr: frameVar.address,
              label: `${frameVar.kind} '${frameVar.name}' (@${frameVar.address})`,
            };
          } else if (this.program.dataSymbols[dest.name]) {
            throw new Error(
              `\`${dest.name}\` is an address (@${this.program.dataSymbols[dest.name].address}). Wrap it in brackets to store input inside it: \`${inst.opcode} [${dest.name}]\`.`
            );
          } else {
            throw new Error(`Unknown input destination \`${dest.name}\`.`);
          }
        }

        s.status = 'waiting_input';
        s.waitingFor = {
          type: 'input',
          mode: isChar ? 'char' : 'number',
          ...targetInfo,
          prompt: isChar
            ? `Type a character for ${targetInfo.label}:`
            : `Enter a number for ${targetInfo.label}:`,
        };
        s.narration = `Waiting for user to enter a ${isChar ? 'character' : 'number'} in the Console (will be stored in ${targetInfo.label}).`;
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
          throw new Error('`input_text` buffer size must be at least 2 cells (1 char + null terminator).');
        }
        s.status = 'waiting_input';
        s.waitingFor = {
          type: 'input',
          mode: 'text',
          addr,
          maxLen,
          prompt: `Type text (up to ${maxLen - 1} chars) for Memory @${addr}:`,
        };
        s.narration = `Waiting for user to type text in the Console (will be stored at Memory @${addr}).`;
        return undefined;
      }

      case 'random': {
        const destReg = ops[0].name;
        const min = Math.trunc(this._evalValue(ops[1]).value);
        const max = Math.trunc(this._evalValue(ops[2]).value);
        if (max < min) {
          throw new Error(`\`random\` max (${max}) cannot be smaller than min (${min}).`);
        }
        const raw = Math.floor(Math.random() * (max - min + 1)) + min;
        const val = wrapToBitWidth(raw, s.bitWidth, s.signed).value;
        s.registers[destReg] = val;
        s.registerPointers[destReg] = null;
        s.changedRegisters.push(destReg);
        s.narration = `Generated random number ${val} (between ${min} and ${max}) and placed it in Slot ${destReg}.`;
        return undefined;
      }

      case 'clear_screen': {
        s.consoleOutput = [];
        s.narration = 'Cleared the Console output.';
        return undefined;
      }

      case 'halt':
      case 'stop': {
        this._haltProgram('Reached `halt` — program stopped cleanly.');
        return undefined;
      }

      default:
        throw new Error(`Unsupported instruction: ${inst.opcode}`);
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
        return { address: frameVar.address, label: `${frameVar.kind} ${frameVar.name}` };
      }
      const dataSym = this.program.dataSymbols[operand.name];
      if (dataSym) {
        return { address: dataSym.address, label: dataSym.name };
      }
      throw new Error(`Unknown variable or data label \`${operand.name}\`.`);
    }
    if (operand.type === 'memory') {
      const addr = this._evalMemoryAddress(operand);
      return { address: addr, label: operand.raw };
    }
    throw new Error(`Cannot take the memory address of \`${operand.raw || operand.value}\`.`);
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
        s.bitWidth === 8 && s.signed && addr < 0
          ? ' Tip: In 8-bit Signed mode, addresses above 127 wrap negative! Switch to 8-bit Unsigned or 16-bit to address all 256 RAM cells.'
          : '';
      throw new Error(
        `Memory address out of bounds: tried to access @${addr}, but valid RAM is @0 to @${MEMORY_SIZE - 1}!${signed8Hint}`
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
      throw new Error(`Unknown memory label \`${atom.name}\`.`);
    }
    throw new Error(`Invalid memory address expression inside brackets.`);
  }

  /**
   * Evaluate any operand into `{ value, pointerInfo, desc }`.
   */
  _evalValue(operand) {
    const s = this.state;

    if (operand.type === 'number') {
      return { value: operand.value, pointerInfo: null, desc: `took number ${operand.value}` };
    }

    if (operand.type === 'char') {
      return {
        value: operand.value,
        pointerInfo: null,
        desc: `took character '${operand.char}' (ASCII ${operand.value})`,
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
        desc: `read Slot ${operand.name} (${val})`,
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
          desc: `took address of ${info.label} (@${info.address})`,
        };
      }

      // Function parameter or local variable evaluates directly to its value on the Stack!
      const frameVar = this._findFrameVariable(operand.name);
      if (frameVar) {
        const val = s.memory[frameVar.address];
        s.accessedAddresses.push(frameVar.address);
        const meta = s.cellMeta[frameVar.address];
        return {
          value: val,
          pointerInfo: meta?.pointerInfo || null,
          desc: `read ${frameVar.kind} \`${frameVar.name}\` from Stack @${frameVar.address} (${val})`,
        };
      }

      // Data label without brackets evaluates to its MEMORY ADDRESS (a pointer!)
      const dataSym = this.program.dataSymbols[operand.name];
      if (dataSym) {
        return {
          value: dataSym.address,
          pointerInfo: { targetAddr: dataSym.address, kind: 'data', label: dataSym.name },
          desc: `took the address of \`${dataSym.name}\` (@${dataSym.address} — a pointer!)`,
        };
      }

      throw new Error(
        `Unknown name \`${operand.name}\`. Did you declare it with \`number\`, \`text\`, \`array\`, \`local\`, or as a function parameter?`
      );
    }

    if (operand.type === 'memory') {
      const addr = this._evalMemoryAddress(operand);
      const val = s.memory[addr];
      s.accessedAddresses.push(addr);
      const meta = s.cellMeta[addr];
      return {
        value: val,
        pointerInfo: meta?.pointerInfo || null,
        desc: `followed address ${operand.raw} → read ${val} from Memory @${addr}`,
      };
    }

    throw new Error(`Cannot evaluate operand of type ${operand.type}.`);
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
        throw new Error('Cannot directly `set IP` — use `jump` or `call` to change the Instruction Pointer!');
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
        ? ` (wrapped from ${wrapped.raw} to fit ${s.bitWidth}-bit)`
        : '';
      return `stored ${wrapped.value} in ${dest.name === ALU_REGISTER ? 'LAST_RESULT' : `Calculator Slot ${dest.name}`}${wrapNote}`;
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
        return `updated ${frameVar.kind} \`${frameVar.name}\` at Stack @${frameVar.address} to ${wrapped.value}`;
      }
      if (this.program.dataSymbols[dest.name]) {
        throw new Error(
          `\`${dest.name}\` is a fixed memory address (@${this.program.dataSymbols[dest.name].address}). To change the value stored INSIDE it, wrap it in brackets: \`set [${dest.name}], ${value}\`!`
        );
      }
      throw new Error(`Cannot write to unknown target \`${dest.name}\`.`);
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
        ? ` (wrapped from ${wrapped.raw} to fit ${s.bitWidth}-bit)`
        : '';
      return `wrote ${wrapped.value} into Memory cell @${addr} (${zone.toUpperCase()})${wrapNote}`;
    }

    throw new Error(`Invalid destination \`${dest.raw || dest.value}\`.`);
  }

  /* ------------------------------------------------------------------------ */
  /* Stack Helpers                                                            */
  /* ------------------------------------------------------------------------ */

  _pushStack(value, meta) {
    const s = this.state;
    const nextSp = s.registers.SP - 1;
    if (nextSp < MEMORY_ZONES.STACK.start) {
      throw new Error(
        `Stack Overflow! SP tried to go below @${MEMORY_ZONES.STACK.start}. Check for infinite recursion or too many \`push\` calls without \`pop\`.`
      );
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
      throw new Error('Stack Underflow! You tried to `pop` or `return`, but the Stack is completely empty.');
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
    this.state.stackEvents.unshift(`Step ${this.state.stepCount}: ${text}`);
    if (this.state.stackEvents.length > 14) {
      this.state.stackEvents.pop();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Heap Allocator (First-Fit in Addresses 64..159)                          */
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
      `Out of Heap memory! Could not find ${size} contiguous free cell(s) in Heap (@${MEMORY_ZONES.HEAP.start}–@${MEMORY_ZONES.HEAP.end}). Remember to \`free\` blocks you no longer need.`
    );
  }

  _freeHeap(addr) {
    const s = this.state;
    const block = s.heapBlocks.find((b) => b.start === addr);
    if (!block) {
      throw new Error(
        `Invalid \`free @${addr}\`: Address @${addr} is not the start of an allocated Heap block.`
      );
    }
    if (!block.allocated) {
      throw new Error(
        `Double-Free Bug! Heap Block #${block.id} at @${addr} ("${block.label}") was already freed at Step ${block.freedAtStep}.`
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
    // At least 2 printable ASCII characters followed eventually by 0
    const mem = this.state.memory;
    let printableCount = 0;
    for (let i = 0; i < 64 && addr + i < MEMORY_SIZE; i++) {
      const v = mem[addr + i];
      if (v === 0) return printableCount >= 2;
      if (v >= 32 && v <= 126 || v === 10 || v === 9) {
        printableCount++;
      } else {
        return false;
      }
    }
    return false;
  }

  _readNullTerminatedString(startAddr) {
    if (startAddr < 0 || startAddr >= MEMORY_SIZE) {
      throw new Error(`Cannot read text from invalid address @${startAddr}.`);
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
      const summary = leaks.map((b) => `"${b.label}" (@${b.start}, ${b.size} cells)`).join(', ');
      s.consoleOutput.push({
        type: 'warning',
        text: `Memory Leak Tip: ${leaks.length} Heap block(s) were never freed: ${summary}. Remember to use \`free\` when done!`,
        step: s.stepCount,
      });
    }
  }
}
