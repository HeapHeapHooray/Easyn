/**
 * @file tests/engine.test.js
 * @description Automated unit & integration tests for the Easyn Parser and Virtual Machine.
 * Run with: `npm test` (requires Node.js 18+).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseProgram, EasynVM, MEMORY_ZONES, INITIAL_SP } from '../src/engine/index.js';
import { CURRICULUM } from '../src/lessons/curriculum.js';

/**
 * Helper to assemble and run a program to completion (auto-completing `sleep`).
 */
function runToHalt(source, { maxSteps = 2000, inputs = [], autoInput = false } = {}) {
  const parsed = parseProgram(source);
  assert.equal(parsed.ok, true, `Parse failed: ${JSON.stringify(parsed.errors)}`);

  const vm = new EasynVM();
  vm.load(parsed.program);

  let steps = 0;
  let inputIdx = 0;

  while (vm.state.status !== 'halted' && vm.state.status !== 'error' && steps < maxSteps) {
    if (vm.state.status === 'waiting_sleep') {
      vm.completeSleep();
    } else if (vm.state.status === 'waiting_input') {
      let nextVal;
      if (inputIdx < inputs.length) {
        nextVal = String(inputs[inputIdx++]);
      } else if (autoInput) {
        const mode = vm.state.waitingFor?.mode;
        nextVal = mode === 'text' ? 'Ada' : mode === 'char' ? 'Z' : '5';
      } else {
        assert.fail('Program requested more inputs than supplied in test');
      }
      const res = vm.submitInput(nextVal);
      assert.equal(res.ok, true, `Input rejected: ${res.message}`);
    } else {
      vm.step();
      steps++;
    }
  }

  return vm;
}

test('1. Calculator ALU writes to LAST_RESULT without overwriting inputs', () => {
  const vm = runToHalt(`
    set A, 12
    set B, 8
    add A, B
    multiply LAST_RESULT, 3
    subtract LAST_RESULT, 10
    divide LAST_RESULT, 5
    modulo LAST_RESULT, 4
    halt
  `);

  assert.equal(vm.state.status, 'halted');
  // Inputs A and B must remain untouched!
  assert.equal(vm.state.registers.A, 12);
  assert.equal(vm.state.registers.B, 8);
  // ((12 + 8) * 3 - 10) = 50 -> / 5 = 10 -> % 4 = 2
  assert.equal(vm.state.registers.LAST_RESULT, 2);
});

test('1b. ALU works on immediate literals and unary ops (increment/decrement/negate)', () => {
  const vm = runToHalt(`
    set A, 10
    increment A
    set B, LAST_RESULT
    decrement A
    set C, LAST_RESULT
    negate A
    set D, LAST_RESULT
    add 20, 22
    halt
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, 10); // untouched!
  assert.equal(vm.state.registers.B, 11);
  assert.equal(vm.state.registers.C, 9);
  assert.equal(vm.state.registers.D, -10);
  assert.equal(vm.state.registers.LAST_RESULT, 42);
});

test('2. Static data, text printing & bracketed memory access', () => {
  const vm = runToHalt(`
    text greeting = "Hi!"
    number score = 100
    println [greeting]
    read A, [score]
    add A, 25
    write [score], LAST_RESULT
    println [score]
    halt
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.consoleOutput[0].text, 'Hi!');
  assert.equal(vm.state.consoleOutput[1].text, '125');
});

test('3. Pointers & pointer arithmetic via LAST_RESULT', () => {
  const vm = runToHalt(`
    array nums = [10, 20, 30, 40]
    address A, nums
    increment A
    set A, LAST_RESULT
    read B, [A]
    read C, [A + 1]
    write [A + 2], 999
    read D, [nums + 3]
    halt
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.B, 20);
  assert.equal(vm.state.registers.C, 30);
  assert.equal(vm.state.registers.D, 999);
  assert.equal(vm.state.registerPointers.A.targetAddr, 1);
  assert.equal(vm.state.registerPointers.LAST_RESULT.targetAddr, 1);
});

test('4. Functions, stack frames, locals & unwinding (return -> LAST_RESULT)', () => {
  const vm = runToHalt(`
    set A, 99
    call add_and_double(4, 6)
    halt

    function add_and_double(x, y):
        add x, y
        local sum, LAST_RESULT
        multiply sum, 2
        return LAST_RESULT
    end
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.LAST_RESULT, 20);
  // Function return must leave Slot A untouched!
  assert.equal(vm.state.registers.A, 99);
  // Stack must be completely unwound back to INITIAL_SP and 1 frame (`main`)!
  assert.equal(vm.state.registers.SP, INITIAL_SP);
  assert.equal(vm.state.callStack.length, 1);
});

test('5. Functions defined BEFORE top-level code still start at top-level', () => {
  const vm = runToHalt(`
    function triple(n):
        multiply n, 3
        return LAST_RESULT
    end

    call triple(7)
    println LAST_RESULT
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.LAST_RESULT, 21);
  assert.equal(vm.state.consoleOutput[0].text, '21');
});

test('6. Recursive factorial builds & unwinds multiple Stack Frames', () => {
  const vm = runToHalt(`
    call factorial(5)
    halt

    function factorial(n):
        compare n, 1
        jump_if_greater recurse
        return 1
    recurse:
        local saved_n, n
        decrement n
        call factorial(LAST_RESULT)
        multiply LAST_RESULT, saved_n
        return LAST_RESULT
    end
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.LAST_RESULT, 120);
  assert.equal(vm.state.registers.SP, INITIAL_SP);
  assert.equal(vm.state.callStack.length, 1);
});

test('7. Heap allocate, reuse, free, double-free & leak detection', () => {
  const vm = runToHalt(`
    allocate A, 4, "first"
    allocate B, 2, "second"
    write [A + 2], 77
    read C, [A + 2]
    free A
    allocate D, 3, "reused"
    free B
    free D
    halt
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, MEMORY_ZONES.HEAP.start);
  assert.equal(vm.state.registers.B, MEMORY_ZONES.HEAP.start + 4);
  assert.equal(vm.state.registers.C, 77);
  assert.equal(vm.state.registers.D, MEMORY_ZONES.HEAP.start);
  assert.equal(
    vm.state.consoleOutput.some((e) => e.type === 'warning'),
    false,
    'Should not warn about leaks when all blocks are freed'
  );

  // Leak warning when un-freed
  const leakVm = runToHalt(`
    allocate A, 3, "forgotten"
    halt
  `);
  assert.equal(
    leakVm.state.consoleOutput.some((e) => e.type === 'warning' && e.text.includes('Memory Leak')),
    true
  );

  // Double-free diagnostic
  const doubleFreeVm = runToHalt(`
    allocate A, 2
    free A
    free A
    halt
  `);
  assert.equal(doubleFreeVm.state.status, 'error');
  assert.match(doubleFreeVm.state.error.message, /Double-Free/i);
});

test('8. Time-travel debugging (stepBack & jumpToStep) and live editing', () => {
  const parsed = parseProgram(`
    set A, 10
    add A, 5
    multiply LAST_RESULT, 2
    halt
  `);
  const vm = new EasynVM();
  vm.load(parsed.program);

  vm.step(); // A = 10
  vm.step(); // LAST_RESULT = 15
  vm.step(); // LAST_RESULT = 30
  assert.equal(vm.state.registers.LAST_RESULT, 30);

  // Step backward!
  assert.equal(vm.stepBack(), true);
  assert.equal(vm.state.registers.LAST_RESULT, 15);

  // Live-edit LAST_RESULT to 100 and continue!
  vm.editRegister('LAST_RESULT', 100);
  vm.step(); // multiply LAST_RESULT, 2 -> 200
  assert.equal(vm.state.registers.LAST_RESULT, 200);

  // Jump back to step 1 (A = 10, LAST_RESULT = 0)
  assert.equal(vm.jumpToStep(1), true);
  assert.equal(vm.state.registers.A, 10);
  assert.equal(vm.state.registers.LAST_RESULT, 0);
});

test('9. External procedures: sleep, input (reg & memory), input_char & input_text', () => {
  const vm = runToHalt(
    `
    reserve name, 12
    number age = 0
    input_text [name]
    input [age]
    input_char A
    sleep 0.1
    println [name]
    add [age], 1
    println LAST_RESULT
    print_char A
    halt
    `,
    { inputs: ['Ada', '21', 'Z'] }
  );

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, 90); // 'Z'
  assert.equal(vm.state.registers.LAST_RESULT, 22);
  assert.equal(
    vm.state.consoleOutput.some((e) => e.type === 'output' && e.text === 'Ada'),
    true
  );
  assert.equal(
    vm.state.consoleOutput.some((e) => e.type === 'output' && e.text === '22'),
    true
  );
  assert.equal(
    vm.state.consoleOutput.some((e) => e.type === 'output' && e.text === 'Z'),
    true
  );
});

test('10. Friendly error hints when classic assembly mnemonics are typed', () => {
  const bad1 = parseProgram('mov A, 5');
  assert.equal(bad1.ok, false);
  assert.match(bad1.errors[0].message, /set A, 10/);

  const bad2 = parseProgram('int 0x80');
  assert.equal(bad2.ok, false);
  assert.match(bad2.errors[0].message, /print/);
});

test('11. Every built-in curriculum lesson and solution parses & runs cleanly', () => {
  for (const lesson of CURRICULUM) {
    const vmCode = runToHalt(lesson.code, { autoInput: true });
    assert.equal(
      vmCode.state.status,
      'halted',
      `Lesson "${lesson.title}" starter code failed: ${vmCode.state.error?.message}`
    );

    const vmSol = runToHalt(lesson.solution, { autoInput: true });
    assert.equal(
      vmSol.state.status,
      'halted',
      `Lesson "${lesson.title}" solution failed: ${vmSol.state.error?.message}`
    );
  }
});

test('12. Selectable register bit widths (8/16/32-bit, Signed & Unsigned) & OVERFLOW flag', () => {
  // 8-bit Signed overflow: 127 + 1 -> -128
  const p1 = parseProgram(`
    set A, 127
    add A, 1
    halt
  `);
  const vm8s = new EasynVM({ bitWidth: 8, signed: true });
  vm8s.load(p1.program);
  vm8s.step();
  vm8s.step();
  assert.equal(vm8s.state.registers.LAST_RESULT, -128);
  assert.equal(vm8s.state.flags.OVERFLOW, true);

  // 8-bit Unsigned wrap: 255 + 1 -> 0, and 0 - 1 -> 255
  const p2 = parseProgram(`
    set A, 255
    add A, 1
    subtract LAST_RESULT, 1
    halt
  `);
  const vm8u = new EasynVM({ bitWidth: 8, signed: false });
  vm8u.load(p2.program);
  vm8u.step();
  vm8u.step();
  assert.equal(vm8u.state.registers.LAST_RESULT, 0);
  assert.equal(vm8u.state.flags.OVERFLOW, true);
  vm8u.step();
  assert.equal(vm8u.state.registers.LAST_RESULT, 255);
  assert.equal(vm8u.state.flags.OVERFLOW, true);

  // 16-bit Signed overflow: 32767 + 1 -> -32768
  const p3 = parseProgram(`
    set A, 32767
    increment A
    halt
  `);
  const vm16s = new EasynVM({ bitWidth: 16, signed: true });
  vm16s.load(p3.program);
  vm16s.step();
  vm16s.step();
  assert.equal(vm16s.state.registers.LAST_RESULT, -32768);
  assert.equal(vm16s.state.flags.OVERFLOW, true);

  // Live switching from 16-bit to 8-bit re-wraps registers
  vm16s.setWordConfig({ bitWidth: 8, signed: false });
  assert.equal(vm16s.state.bitWidth, 8);
  assert.equal(vm16s.state.signed, false);
  assert.equal(vm16s.state.registers.A, 255); // 32767 & 0xFF = 255
  assert.equal(vm16s.state.registers.LAST_RESULT, 0); // -32768 & 0xFF = 0

  // 32-bit Signed overflow: 2147483647 + 1 -> -2147483648
  const p4 = parseProgram(`
    set A, 2147483647
    increment A
    halt
  `);
  const vm32s = new EasynVM({ bitWidth: 32, signed: true });
  vm32s.load(p4.program);
  vm32s.step();
  vm32s.step();
  assert.equal(vm32s.state.registers.LAST_RESULT, -2147483648);
  assert.equal(vm32s.state.flags.OVERFLOW, true);
});
