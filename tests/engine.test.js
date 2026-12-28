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
function runToHalt(source, { maxSteps = 2000, inputs = [] } = {}) {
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
      assert.ok(inputIdx < inputs.length, 'Program requested more inputs than supplied in test');
      const res = vm.submitInput(String(inputs[inputIdx++]));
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

test('4. Functions, stack frames, locals & unwinding', () => {
  const vm = runToHalt(`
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
  assert.equal(vm.state.registers.A, 20);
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
    println A
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, 21);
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
        multiply A, saved_n
        return LAST_RESULT
    end
  `);

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, 120);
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

test('9. External procedures: sleep & interactive input', () => {
  const vm = runToHalt(
    `
    input A
    sleep 0.1
    multiply A, 2
    println LAST_RESULT
    halt
    `,
    { inputs: [21] }
  );

  assert.equal(vm.state.status, 'halted');
  assert.equal(vm.state.registers.A, 21);
  assert.equal(vm.state.registers.LAST_RESULT, 42);
  assert.equal(
    vm.state.consoleOutput.some((e) => e.type === 'output' && e.text === '42'),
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
    const vmCode = runToHalt(lesson.code, { inputs: [5] });
    assert.equal(
      vmCode.state.status,
      'halted',
      `Lesson "${lesson.title}" starter code failed: ${vmCode.state.error?.message}`
    );

    const vmSol = runToHalt(lesson.solution, { inputs: [5] });
    assert.equal(
      vmSol.state.status,
      'halted',
      `Lesson "${lesson.title}" solution failed: ${vmSol.state.error?.message}`
    );
  }
});
