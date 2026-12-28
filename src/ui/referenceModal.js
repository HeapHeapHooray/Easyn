/**
 * @file src/ui/referenceModal.js
 * @description Searchable Interactive Language Reference modal with "See usage example"
 * full runnable demos and click-to-insert snippets.
 */

import {
  getLocalizedGuideGroupTitle,
  getLocalizedGuideItem,
  t,
  translateCodeComments,
  translateGuideSyntax,
} from '../i18n/index.js';
import { highlightEasynCode } from './editor.js';

const REFERENCE_GROUPS = [
  {
    title: '0. Bits, Bytes & Memory Sizes (How Computers Store Everything)',
    items: [
      {
        syntax: '1 Bit = 0 or 1',
        desc: 'The smallest unit of information in a computer — a single electrical switch that is OFF (0) or ON (1).',
        example: '0 = OFF   |   1 = ON',
        isCode: false,
      },
      {
        syntax: '1 Byte = 8 Bits (0 to 255)',
        desc: 'Eight switches with place values 128, 64, 32, 16, 8, 4, 2, 1. Holds 256 values (0–255), enough for a UNICODE character (0–255) or any Easyn RAM address!',
        example: "set A, 65      # 01000001 = 64+1 = 'A'\nprint_char A",
        usage: {
          notes: 'Stores byte 65 (binary 01000001) in Slot A, prints it as both a number and the UNICODE letter \'A\', then doubles 1 through 8 so you can watch the bit shift in the Bits & Bytes Lab.',
          panels: ['bitsLab'],
          code: `# 1 Byte = 8 Bits (0 to 255)
set A, 65              # 01000001 = 64 + 1 = 'A'
print "Byte value: "
println A
print "As UNICODE letter: "
print_char A
println

# Watch a single 1-bit shift left in the Bits & Bytes Lab:
set A, 1               # 00000001
multiply A, 2          # 00000010 (2)
set A, LAST_RESULT
multiply A, 2          # 00000100 (4)
set A, LAST_RESULT
println A
halt`,
        },
      },
      {
        syntax: 'Selectable Register Width: 8 / 16 / 32-bit',
        desc: 'Switch registers between 8-bit (1 Byte), 16-bit (2 Bytes, default), and 32-bit (4 Bytes) in Signed or Unsigned mode right from the Calculator header — and watch the OVERFLOW flag light up when math wraps around!',
        example: '# Try 8-bit Signed: 127 + 1 wraps to -128!\nset A, 127\nadd A, 1\nprintln LAST_RESULT',
        usage: {
          notes: 'Switch the Calculator header to 8-bit Signed and step through this program to watch 127 + 1 overflow and wrap to -128 (or switch to 8-bit Unsigned and try 255 + 1 = 0)!',
          panels: ['bitsLab'],
          code: `# Switch Calculator header to "8-bit (1B)" + "Signed" to watch OVERFLOW!
set A, 127             # Max 8-bit Signed number (01111111)
add A, 1               # In 8-bit Signed, wraps to -128 (10000000)!
print "127 + 1 = "
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'Memory Sizes: B → KB → MB → GB',
        desc: '1 KB = 1,024 Bytes · 1 MB = 1,024 KB (~1 million bytes) · 1 GB = 1,024 MB (~1 billion bytes). Easyn uses 256 cells so every single address fits in 1 byte (@0–@255)!',
        example: '1 Byte = 8 Bits · 1 KB = 1,024 B · 1 MB = 1,024 KB · 1 GB = 1,024 MB',
        isCode: false,
      },
    ],
  },
  {
    title: '1. Static Data Declarations (Addresses @0–@63)',
    items: [
      {
        syntax: 'number name = 42',
        desc: 'Store a number in Static Data. `name` is its address; `[name]` is its value.',
        example: 'number score = 100',
        usage: {
          notes: 'Declares a static number at @0, reads its value into Slot A, adds 25 via the ALU, and saves LAST_RESULT back into `[score]`.',
          panels: ['memory'],
          code: `# Using a Static Data number variable
number score = 100

print "Starting score: "
println [score]

read A, [score]
add A, 25
write [score], LAST_RESULT

print "Updated score: "
println [score]
halt`,
        },
      },
      {
        syntax: 'text name = "Hello!"',
        desc: 'Store null-terminated UNICODE characters starting at address `name`.',
        example: 'text msg = "Hello, Easyn!"',
        usage: {
          notes: 'Stores each letter of "Hello, Easyn!" as consecutive UNICODE codes ending with 0 (null terminator) in Static Data, then prints the text from memory.',
          panels: ['memory'],
          code: `# Static text is stored as UNICODE codes ending with 0
text greeting = "Hello, Easyn!"

println [greeting]
print "First letter code: "
read A, [greeting]
println A
halt`,
        },
      },
      {
        syntax: 'array name = [10, 20, 30]',
        desc: 'Store a consecutive list of numbers starting at address `name`.',
        example: 'array nums = [10, 20, 30]',
        usage: {
          notes: 'Stores three consecutive numbers in Static Data and reads each element using offset notation `[nums]`, `[nums + 1]`, and `[nums + 2]`.',
          panels: ['memory'],
          code: `# Static array in consecutive RAM cells
array nums = [10, 20, 30]

print "nums[0] = "
println [nums]
print "nums[1] = "
println [nums + 1]
print "nums[2] = "
println [nums + 2]
halt`,
        },
      },
      {
        syntax: 'reserve name, count',
        desc: 'Reserve `count` zeroed memory cells for writing text or numbers later.',
        example: 'reserve buffer, 16',
        usage: {
          notes: 'Reserves 8 empty cells in Static Data, writes characters into the first three cells + a null terminator `0`, and prints the resulting text!',
          panels: ['memory'],
          code: `# Reserve empty RAM cells and fill them yourself
reserve word, 8

write [word], 'H'
write [word + 1], 'i'
write [word + 2], '!'
write [word + 3], 0

println [word]
halt`,
        },
      },
    ],
  },
  {
    title: '2. Calculator Slots, Memory & Pointers',
    items: [
      {
        syntax: 'set dest, value',
        desc: 'Put a value into a register (A–D), local variable, or memory cell `[addr]`. (`copy` is an alias.)',
        example: 'set A, 25',
        usage: {
          notes: 'Loads values into Calculator Slots A and B, copies A into C, and writes directly to a static memory cell.',
          panels: ['memory'],
          code: `# Moving values with set / copy
number box = 0

set A, 25
copy B, A              # B now also holds 25
set [box], B           # Store 25 into memory cell [box]

print "Slot B = "
println B
print "Memory [box] = "
println [box]
halt`,
        },
      },
      {
        syntax: 'address reg, label',
        desc: 'Store the memory ADDRESS (a pointer!) of a variable or local into a register.',
        example: 'address A, nums',
        usage: {
          notes: 'Takes the address of `secret` and puts it into Slot A. Hover over Slot A in the Calculator panel to trace the live pointer arrow straight to RAM!',
          panels: ['memory'],
          code: `# Creating and following a pointer with address
number secret = 42

address A, secret      # A holds the ADDRESS of secret (@0)
print "Pointer A points to address @"
println A

read B, [A]            # Follow pointer A to read the value inside!
print "Value at [A] = "
println B
halt`,
        },
      },
      {
        syntax: 'read reg, [addr]',
        desc: 'Follow a pointer / mailbox address and load its stored value into a register.',
        example: 'read B, [A + 1]',
        usage: {
          notes: 'Uses a pointer in Slot A with offsets `[A]`, `[A + 1]`, and `[A + 2]` to read values from an array into Calculator Slots.',
          panels: ['memory'],
          code: `# Reading memory through a pointer + offset
array scores = [100, 200, 300]

address A, scores
read B, [A]            # B = 100
read C, [A + 1]        # C = 200
read D, [A + 2]        # D = 300

print "Middle score = "
println C
halt`,
        },
      },
      {
        syntax: 'write [addr], value',
        desc: 'Follow a pointer / mailbox address and write a value directly into RAM.',
        example: 'write [A], 999',
        usage: {
          notes: 'Modifies an array element directly through a pointer using `write [A + 1], 999`.',
          panels: ['memory'],
          code: `# Writing into RAM through a pointer
array values = [10, 20, 30]

address A, values
write [A + 1], 999     # Overwrites values[1] (20 -> 999)

print "values[1] is now: "
println [values + 1]
halt`,
        },
      },
      {
        syntax: 'swap reg1, reg2',
        desc: 'Swap the values (and pointer tags) of two Calculator Slots.',
        example: 'swap A, B',
        usage: {
          notes: 'Exchanges Calculator Slots A and B in a single step without needing a temporary third slot.',
          code: `# Swapping two Calculator Slots
set A, 10
set B, 99

swap A, B              # Now A = 99 and B = 10!
print "A = "
println A
print "B = "
println B
halt`,
        },
      },
    ],
  },
  {
    title: '3. Calculator Math (ALU → LAST_RESULT)',
    items: [
      {
        syntax: 'LAST_RESULT',
        desc: 'Dedicated Calculator ALU display register. Every math operation puts its answer in `LAST_RESULT` without modifying your inputs!',
        example: 'add A, B\nset C, LAST_RESULT',
        usage: {
          notes: 'Shows how `add` and `multiply` leave A and B intact while sending every result to the `LAST_RESULT` ALU screen.',
          code: `# Every ALU math op outputs to LAST_RESULT
set A, 7
set B, 5

add A, B                   # LAST_RESULT = 12 (A is still 7, B is still 5!)
set C, LAST_RESULT         # Save 12 into Slot C
multiply C, 10             # LAST_RESULT = 120

print "A="
print A
print ", B="
print B
print ", LAST_RESULT="
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'add left, right',
        desc: 'Compute `left + right` into `LAST_RESULT`. Also supports pointer arithmetic!',
        example: 'add A, B',
        usage: {
          notes: 'Adds two slots together and chains another addition using `LAST_RESULT`.',
          code: `# Adding numbers into LAST_RESULT
set A, 15
set B, 27
add A, B                   # LAST_RESULT = 42
add LAST_RESULT, 8         # LAST_RESULT = 50

print "Total = "
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'subtract left, right',
        desc: 'Compute `left - right` into `LAST_RESULT`.',
        example: 'subtract A, 10',
        usage: {
          notes: 'Subtracts two numbers and shows the NEGATIVE flag lighting up when the result is below zero.',
          code: `# Subtracting into LAST_RESULT
set A, 10
set B, 25
subtract A, B              # LAST_RESULT = -15 (lights up NEGATIVE flag!)

print "10 - 25 = "
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'multiply / divide / modulo',
        desc: 'Multiply, integer-divide, or compute remainder into `LAST_RESULT`.',
        example: 'multiply LAST_RESULT, 3',
        usage: {
          notes: 'Demonstrates `multiply`, integer `divide`, and `modulo` (remainder) with 17 ÷ 5 = 3 remainder 2.',
          code: `# Multiply, Divide & Modulo (Remainder)
set A, 17
set B, 5

divide A, B                # LAST_RESULT = 3 (whole quotient)
print "17 / 5 = "
println LAST_RESULT

modulo A, B                # LAST_RESULT = 2 (remainder)
print "17 % 5 = "
println LAST_RESULT

multiply A, B              # LAST_RESULT = 85
print "17 * 5 = "
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'increment / decrement / negate',
        desc: 'Compute `val + 1`, `val - 1`, or `-val` into `LAST_RESULT`.',
        example: 'increment A\nset A, LAST_RESULT',
        usage: {
          notes: 'Applies unary math (`increment`, `decrement`, `negate`) to Slot A while keeping A unchanged until you explicitly save `LAST_RESULT`.',
          code: `# Unary ALU math: increment, decrement, negate
set A, 10

increment A                # LAST_RESULT = 11
print "10 + 1 = "
println LAST_RESULT

decrement A                # LAST_RESULT = 9
print "10 - 1 = "
println LAST_RESULT

negate A                   # LAST_RESULT = -10
print "-10 = "
println LAST_RESULT
halt`,
        },
      },
    ],
  },
  {
    title: '4. Comparisons & Loops',
    items: [
      {
        syntax: 'compare left, right',
        desc: 'Compare two values and light up the Calculator Flags (EQUAL, GREATER, LESS, ZERO).',
        example: 'compare A, 0',
        usage: {
          notes: 'Compares A against B and prints whether A is smaller, equal, or greater by checking the Calculator Flags.',
          code: `# Comparing values lights up the Calculator Flags
set A, 12
set B, 20

compare A, B
jump_if_equal same
jump_if_greater bigger
println "A is LESS than B!"
halt

bigger:
println "A is GREATER than B!"
halt

same:
println "A and B are EQUAL!"
halt`,
        },
      },
      {
        syntax: 'jump label',
        desc: 'Jump unconditionally to `label:`.',
        example: 'jump skip_line',
        usage: {
          notes: 'Uses `jump` to hop straight over an instruction to a named label.',
          code: `# Unconditional jump skips over code
println "Before jump"
jump target_spot

println "This line is skipped!"

target_spot:
println "Landed at target_spot!"
halt`,
        },
      },
      {
        syntax: 'jump_if_equal / jump_if_not_equal',
        desc: 'Jump to `label:` based on the EQUAL flag from `compare`.',
        example: 'jump_if_equal done',
        usage: {
          notes: 'Repeats a loop with `jump_if_not_equal` until the counter reaches 4.',
          code: `# Loop until A equals 4
set A, 1

repeat:
    println A
    increment A
    set A, LAST_RESULT
    compare A, 4
    jump_if_not_equal repeat

println "Reached 4!"
halt`,
        },
      },
      {
        syntax: 'jump_if_greater / jump_if_less',
        desc: 'Jump based on GREATER/LESS flags. Also supports `_or_equal`, `_zero`, `_not_zero`.',
        example: 'jump_if_greater loop_start',
        usage: {
          notes: 'Counts down from 5 to 1 using `compare` and `jump_if_greater`.',
          code: `# Countdown loop using jump_if_greater
set A, 5

loop_start:
    println A
    decrement A
    set A, LAST_RESULT
    compare A, 0
    jump_if_greater loop_start

println "Blast off!"
halt`,
        },
      },
    ],
  },
  {
    title: '5. Functions & The Stack (@192–@255)',
    items: [
      {
        syntax: 'function name(p1, p2): ... end',
        desc: 'Define a reusable function. Parameters are real cells pushed onto the Stack Frame!',
        example: 'function double(x):\n    add x, x\n    return LAST_RESULT\nend',
        usage: {
          notes: 'Defines `double(x)` and calls it twice. Open the Call Stack & Memory panels to watch its Stack Frame appear and unwind!',
          panels: ['stack', 'cpuPointers', 'memory'],
          code: `# Defining and calling a function
call double(21)
print "double(21) = "
println LAST_RESULT

call double(100)
print "double(100) = "
println LAST_RESULT
halt

function double(x):
    add x, x
    return LAST_RESULT
end`,
        },
      },
      {
        syntax: 'call name(arg1, arg2)',
        desc: 'Push arguments, Return Address, and Saved FP onto the Stack, then enter the function.',
        example: 'call add_two(10, 25)',
        usage: {
          notes: 'Calls `add_two(10, 25)` — watch both arguments, the Return Address, and Saved FP get pushed onto the Stack!',
          panels: ['stack', 'cpuPointers', 'memory'],
          code: `# Passing multiple arguments to a function on the Stack
call add_two(10, 25)
print "10 + 25 = "
println LAST_RESULT
halt

function add_two(x, y):
    add x, y
    return LAST_RESULT
end`,
        },
      },
      {
        syntax: 'local var_name, initial_val',
        desc: 'Create a named local variable inside the current function\'s Stack Frame.',
        example: 'local sum, 0',
        usage: {
          notes: 'Creates two local variables (`sq` and `result`) right inside the function\'s Stack Frame and watches them disappear automatically on `return`.',
          panels: ['stack', 'cpuPointers', 'memory'],
          code: `# Local variables live inside the active Stack Frame
call square_plus_one(6)
print "6^2 + 1 = "
println LAST_RESULT
halt

function square_plus_one(n):
    multiply n, n
    local sq, LAST_RESULT      # Allocated at [FP - 1]
    add sq, 1
    local result, LAST_RESULT  # Allocated at [FP - 2]
    return result
end`,
        },
      },
      {
        syntax: 'return [value]',
        desc: 'Optionally place `value` in `LAST_RESULT`, unwind locals & frame, and jump back to caller.',
        example: 'return LAST_RESULT',
        usage: {
          notes: 'Demonstrates early `return` when a condition is met — placing the return value in `LAST_RESULT` and unwinding the frame cleanly.',
          panels: ['stack', 'cpuPointers'],
          code: `# Returning early from a function
call max_of(14, 29)
print "Larger number = "
println LAST_RESULT
halt

function max_of(x, y):
    compare x, y
    jump_if_greater x_wins
    return y
x_wins:
    return x
end`,
        },
      },
      {
        syntax: 'push val / pop reg',
        desc: 'Manually push a value onto the top of the Stack or pop it back into a register.',
        example: 'push A',
        usage: {
          notes: 'Pushes 10, 20, 30 onto the Stack and pops them back in Last-In-First-Out (LIFO) order: 30, then 20, then 10!',
          panels: ['memory', 'cpuPointers'],
          code: `# Manual Stack push & pop (LIFO: Last In, First Out!)
push 10
push 20
push 30

pop A                  # Pops 30
pop B                  # Pops 20
pop C                  # Pops 10

print "Popped order: "
print A
print ", "
print B
print ", "
println C
halt`,
        },
      },
    ],
  },
  {
    title: '6. The Heap — Dynamic Memory (@64–@127)',
    items: [
      {
        syntax: 'allocate reg, size, "label"',
        desc: 'Reserve `size` contiguous cells on the Heap and store the starting pointer in `reg`.',
        example: 'allocate A, 4, "scores"',
        usage: {
          notes: 'Allocates 3 cells on the Heap, writes values via pointer arithmetic, reads them back, and frees the block cleanly.',
          panels: ['memory', 'heap'],
          code: `# Dynamic Heap memory with allocate & free
allocate A, 3, "scores"

write [A], 88
write [A + 1], 95
write [A + 2], 100

print "Scores in Heap: "
print [A]
print ", "
print [A + 1]
print ", "
println [A + 2]

free A
halt`,
        },
      },
      {
        syntax: 'free ptr_reg',
        desc: 'Release a Heap block back to the allocator. Easyn warns you on leaks or double-frees!',
        example: 'free A',
        usage: {
          notes: 'Allocates two Heap blocks, frees the first one, then allocates a third block to show how freed Heap cells are immediately reused!',
          panels: ['memory', 'heap'],
          code: `# Freeing a Heap block lets new allocations reuse its cells
allocate A, 3, "first"
allocate B, 2, "second"

free A                     # @64..@66 are now free again!
allocate C, 2, "reused"    # Reuses @64..@65!

print "Reused block starts at @"
println C

free B
free C
halt`,
        },
      },
    ],
  },
  {
    title: '7. External Procedures (Plain Words — No int 0x80!)',
    items: [
      {
        syntax: 'print / println arg',
        desc: 'Print text from `[address]`, a string `"hi"`, or a number/register to the Console.',
        example: 'println [greeting]',
        usage: {
          notes: 'Prints a static string from memory, an inline string, and a register value without any cryptic syscall numbers.',
          code: `# Printing text and numbers to the Console
text title = "Easyn Console Demo"
set A, 42

println [title]
print "Value in Slot A: "
println A
halt`,
        },
      },
      {
        syntax: 'print_text / print_number / print_char',
        desc: 'Explicitly print a null-terminated string, number, or single UNICODE character.',
        example: 'print_char 65',
        usage: {
          notes: 'Shows the difference between printing 65 as a number (`print_number`) vs as a UNICODE letter (`print_char`), plus explicit `print_text`.',
          code: `# Explicit print procedures
text word = "UNICODE"

print_text [word]
print " code "
print_number 65
print " is the letter '"
print_char 65
println "'"
halt`,
        },
      },
      {
        syntax: 'sleep seconds',
        desc: 'Pause execution for `seconds` (accepts decimals, registers, or `[address]`).',
        example: 'sleep 0.5',
        usage: {
          notes: 'Pauses smoothly between lines with a live countdown bar in the Console.',
          code: `# Pausing execution with plain-English sleep
println "Ready..."
sleep 0.5
println "Set..."
sleep 0.5
println "Go!"
halt`,
        },
      },
      {
        syntax: 'input dest / input_char dest',
        desc: 'Ask the user for a number (`input`) or single character UNICODE code (`input_char`) into a register (`A`), memory cell (`[score]`), or local.',
        example: 'input A\ninput_char B',
        usage: {
          notes: 'Prompts you in the Console for a number and a character, doubles your number via the ALU, and prints both!',
          code: `# Interactive number & character input
println "Enter any number:"
input A

multiply A, 2
print "Double that is: "
println LAST_RESULT

println "Now type any single letter:"
input_char B
print "You typed '"
print_char B
print "' (UNICODE code "
print B
println ")"
halt`,
        },
      },
      {
        syntax: 'input_text [addr] [, max_len]',
        desc: 'Ask the user for a line of text and write it null-terminated into memory (`max_len` auto-detected from `reserve` or Heap blocks!).',
        example: 'reserve name, 16\ninput_text [name]\nprintln [name]',
        usage: {
          notes: 'Reserves a 16-cell Static Data buffer, reads your name straight into RAM, and greets you!',
          panels: ['memory'],
          code: `# Reading user text directly into a RAM buffer
reserve name, 16

println "What is your name?"
input_text [name]

print "Nice to meet you, "
print [name]
println "!"
halt`,
        },
      },
      {
        syntax: 'random reg, min, max',
        desc: 'Generate a random whole number between `min` and `max` into `reg`.',
        example: 'random A, 1, 6',
        usage: {
          notes: 'Simulates rolling two 6-sided dice and adds them with the ALU!',
          code: `# Rolling two 6-sided dice with random
random A, 1, 6
random B, 1, 6
add A, B

print "Die 1: "
println A
print "Die 2: "
println B
print "Total: "
println LAST_RESULT
halt`,
        },
      },
      {
        syntax: 'clear_screen / halt',
        desc: 'Clear the Console output or stop program execution cleanly.',
        example: 'halt',
        usage: {
          notes: 'Prints a temporary message, waits half a second, clears the Console with `clear_screen`, prints a fresh message, and stops cleanly with `halt`.',
          code: `# Clearing the Console and halting cleanly
println "This message will vanish in 0.6s..."
sleep 0.6
clear_screen
println "Fresh screen! Stopping with halt."
halt`,
        },
      },
    ],
  },
  {
    title: '8. Video Display — Memory-Mapped Pixels (@128–@191)',
    items: [
      {
        syntax: 'write [128 + y*8 + x], color',
        desc: 'RAM addresses `@128–@191` form an 8×8 pixelated Video Display. Writing color numbers `0–15` into Video RAM immediately paints pixels on screen!',
        example: 'write [128], 6   # Top-left pixel (0,0) = Cyan\nwrite [191], 9   # Bottom-right (7,7) = Pink',
        usage: {
          notes: 'Draws a diagonal Cyan-to-Pink line across the 8×8 Video Display by stepping a VRAM pointer by +9 each iteration (`+8` down one row, `+1` right one column)!',
          panels: ['video', 'memory'],
          code: `# Draw a colorful diagonal line on the 8x8 Video Display!
set A, 128             # Pixel (0, 0) = @128
set B, 6               # Start at color 6 (Cyan)
set C, 0               # Counter 0..7
diag_loop:
    write [A], B       # Paint pixel at VRAM address A
    add A, 9           # +8 (next row) + 1 (next col) = diagonal!
    set A, LAST_RESULT
    increment B
    set B, LAST_RESULT
    increment C
    set C, LAST_RESULT
    compare C, 8
    jump_if_less diag_loop
halt`,
        },
      },
    ],
  },
];

const KEYWORD_TO_GUIDE_SYNTAX = Object.freeze({
  number: 'number name = 42',
  text: 'text name = "Hello!"',
  array: 'array name = [10, 20, 30]',
  reserve: 'reserve name, count',
  set: 'set dest, value',
  copy: 'set dest, value',
  address: 'address reg, label',
  read: 'read reg, [addr]',
  write: 'write [addr], value',
  swap: 'swap reg1, reg2',
  LAST_RESULT: 'LAST_RESULT',
  add: 'add left, right',
  subtract: 'subtract left, right',
  multiply: 'multiply / divide / modulo',
  divide: 'multiply / divide / modulo',
  modulo: 'multiply / divide / modulo',
  increment: 'increment / decrement / negate',
  decrement: 'increment / decrement / negate',
  negate: 'increment / decrement / negate',
  compare: 'compare left, right',
  jump: 'jump label',
  jump_if_equal: 'jump_if_equal / jump_if_not_equal',
  jump_if_not_equal: 'jump_if_equal / jump_if_not_equal',
  jump_if_zero: 'jump_if_equal / jump_if_not_equal',
  jump_if_not_zero: 'jump_if_equal / jump_if_not_equal',
  jump_if_greater: 'jump_if_greater / jump_if_less',
  jump_if_greater_or_equal: 'jump_if_greater / jump_if_less',
  jump_if_less: 'jump_if_greater / jump_if_less',
  jump_if_less_or_equal: 'jump_if_greater / jump_if_less',
  function: 'function name(p1, p2): ... end',
  end: 'function name(p1, p2): ... end',
  end_function: 'function name(p1, p2): ... end',
  call: 'call name(arg1, arg2)',
  local: 'local var_name, initial_val',
  return: 'return [value]',
  push: 'push val / pop reg',
  pop: 'push val / pop reg',
  allocate: 'allocate reg, size, "label"',
  free: 'free ptr_reg',
  print: 'print / println arg',
  println: 'print / println arg',
  print_text: 'print_text / print_number / print_char',
  print_number: 'print_text / print_number / print_char',
  print_char: 'print_text / print_number / print_char',
  sleep: 'sleep seconds',
  input: 'input dest / input_char dest',
  input_char: 'input dest / input_char dest',
  input_text: 'input_text [addr] [, max_len]',
  random: 'random reg, min, max',
  clear_screen: 'clear_screen / halt',
  halt: 'clear_screen / halt',
  stop: 'clear_screen / halt',
});

/**
 * Look up the localized Guide section & item for any canonical Easyn keyword or `LAST_RESULT`.
 * @param {string} canonicalKey
 * @returns {{ groupTitle: string, syntax: string, localizedSyntax: string, desc: string, exampleHtml: string, hasUsage: boolean } | null}
 */
export function getGuideEntryForKeyword(canonicalKey) {
  const targetSyntax = KEYWORD_TO_GUIDE_SYNTAX[canonicalKey];
  if (!targetSyntax) return null;

  for (let groupIdx = 0; groupIdx < REFERENCE_GROUPS.length; groupIdx++) {
    const group = REFERENCE_GROUPS[groupIdx];
    const item = group.items.find((it) => it.syntax === targetSyntax);
    if (item) {
      const loc = getLocalizedGuideItem(item.syntax, {
        desc: item.desc,
        notes: item.usage?.notes,
      });
      const localizedSyntax =
        loc.syntax || translateGuideSyntax(item.syntax, item.isCode !== false);
      const locExample =
        loc.example ||
        (item.isCode !== false ? translateCodeComments(item.example) : item.example);
      return {
        groupTitle: getLocalizedGuideGroupTitle(groupIdx, group.title),
        syntax: item.syntax,
        localizedSyntax,
        desc: loc.desc,
        exampleHtml:
          item.isCode !== false ? highlightEasynCode(locExample) : escapeHtml(locExample),
        hasUsage: item.isCode !== false && Boolean(item.usage),
      };
    }
  }
  return null;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class ReferenceModal {
  /**
   * @param {{
   *   onInsertSnippet: (snippet: string) => void,
   *   onLoadExample: (example: { title: string, code: string, panels?: string[] }) => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.modalEl = document.getElementById('reference-modal');
    this.searchEl = document.getElementById('ref-search');
    this.contentEl = document.getElementById('ref-content');
    this.activeUsageItem = null;

    document.getElementById('btn-close-reference').addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });
    this.searchEl.addEventListener('input', () => {
      this.activeUsageItem = null;
      this.render(this.searchEl.value);
    });

    this.render('');
  }

  open() {
    this.activeUsageItem = null;
    this.render(this.searchEl.value);
    this.modalEl.classList.remove('hidden');
    this.searchEl.focus();
  }

  /**
   * Open the Guide modal directly to a specific item's usage example (used by Editor hover cards).
   * @param {string} targetSyntax
   */
  openToItem(targetSyntax) {
    for (const group of REFERENCE_GROUPS) {
      const item = group.items.find((it) => it.syntax === targetSyntax);
      if (item) {
        this.modalEl.classList.remove('hidden');
        if (item.usage) {
          this.activeUsageItem = item;
          this._renderUsageView(item);
        } else {
          this.activeUsageItem = null;
          this.render('');
        }
        return;
      }
    }
    this.open();
  }

  close() {
    this.modalEl.classList.add('hidden');
    this.activeUsageItem = null;
  }

  toggle() {
    if (this.modalEl.classList.contains('hidden')) this.open();
    else this.close();
  }

  _renderUsageView(item) {
    const usage = item.usage;
    const loc = getLocalizedGuideItem(item.syntax, { desc: item.desc, notes: usage.notes });
    const localizedSyntax = loc.syntax || translateGuideSyntax(item.syntax, item.isCode !== false);
    const localizedCode = translateCodeComments(usage.code);
    this.contentEl.innerHTML = `
      <div class="ref-usage-view">
        <div class="ref-usage-top">
          <button id="btn-ref-back" class="btn btn-ghost btn-sm">${escapeHtml(t('guide.back'))}</button>
          <div class="panel-header-actions">
            <button id="btn-ref-insert-short" class="btn btn-secondary btn-sm">${escapeHtml(t('guide.insertShort'))}</button>
            <button id="btn-ref-try-editor" class="btn btn-primary btn-sm">${escapeHtml(t('guide.tryEditor'))}</button>
          </div>
        </div>

        <div class="ref-usage-card">
          <div class="ref-usage-syntax mono">${escapeHtml(localizedSyntax)}</div>
          <p class="ref-usage-desc">${escapeHtml(loc.desc)}</p>
          <p class="ref-usage-notes"><strong>${escapeHtml(t('guide.howWorks'))}</strong> ${escapeHtml(loc.notes || usage.notes)}</p>
          <pre class="ref-usage-code mono">${highlightEasynCode(localizedCode)}</pre>
        </div>
      </div>
    `;

    document.getElementById('btn-ref-back').addEventListener('click', () => {
      this.activeUsageItem = null;
      this.render(this.searchEl.value);
    });

    document.getElementById('btn-ref-insert-short').addEventListener('click', () => {
      const snippet = item.isCode !== false ? translateCodeComments(item.example) : item.example;
      this.callbacks.onInsertSnippet(snippet + '\n');
      this.close();
    });

    document.getElementById('btn-ref-try-editor').addEventListener('click', () => {
      this.callbacks.onLoadExample({
        title: localizedSyntax,
        code: usage.code,
        panels: usage.panels || [],
      });
      this.close();
    });
  }

  render(query) {
    if (this.activeUsageItem) {
      this._renderUsageView(this.activeUsageItem);
      return;
    }

    const q = String(query || '').trim().toLowerCase();
    /** @type {Array<object>} */
    const renderedItems = [];

    const html = REFERENCE_GROUPS.map((group, groupIdx) => {
      const groupTitle = getLocalizedGuideGroupTitle(groupIdx, group.title);
      const matches = group.items.filter((item) => {
        const loc = getLocalizedGuideItem(item.syntax, { desc: item.desc });
        const locSyntax = loc.syntax || translateGuideSyntax(item.syntax, item.isCode !== false);
        const locExample =
          loc.example || (item.isCode !== false ? translateCodeComments(item.example) : item.example);
        return (
          !q ||
          item.syntax.toLowerCase().includes(q) ||
          locSyntax.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          loc.desc.toLowerCase().includes(q) ||
          item.example.toLowerCase().includes(q) ||
          locExample.toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q) ||
          groupTitle.toLowerCase().includes(q)
        );
      });
      if (matches.length === 0) return '';

      const cards = matches
        .map((item) => {
          const itemIdx = renderedItems.push(item) - 1;
          const loc = getLocalizedGuideItem(item.syntax, { desc: item.desc });
          const locSyntax = loc.syntax || translateGuideSyntax(item.syntax, item.isCode !== false);
          const locExample =
            loc.example || (item.isCode !== false ? translateCodeComments(item.example) : item.example);
          const isCoding = item.isCode !== false && Boolean(item.usage);
          const actionsHtml = isCoding
            ? `
              <div class="ref-card-actions">
                <button class="btn btn-accent btn-xs ref-usage-btn" data-item-idx="${itemIdx}">${escapeHtml(t('guide.seeExample'))}</button>
                <button class="btn btn-ghost btn-xs ref-insert-btn" data-item-idx="${itemIdx}">${escapeHtml(t('guide.insert'))}</button>
              </div>
            `
            : '';

          const exampleHtml =
            item.isCode !== false ? highlightEasynCode(locExample) : escapeHtml(locExample);

          return `
            <div class="ref-card">
              <div class="ref-syntax">${escapeHtml(locSyntax)}</div>
              <div class="ref-desc">${escapeHtml(loc.desc)}</div>
              <div class="ref-example">${exampleHtml}</div>
              ${actionsHtml}
            </div>
          `;
        })
        .join('');

      return `
        <div class="ref-group">
          <h3>${escapeHtml(groupTitle)}</h3>
          <div class="ref-cards">${cards}</div>
        </div>
      `;
    }).join('');

    this.contentEl.innerHTML =
      html || `<p style="color:#7b88ab;text-align:center;">${escapeHtml(t('guide.noMatches'))}</p>`;

    this.contentEl.querySelectorAll('.ref-usage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = renderedItems[Number(btn.dataset.itemIdx)];
        if (item?.usage) {
          this.activeUsageItem = item;
          this._renderUsageView(item);
        }
      });
    });

    this.contentEl.querySelectorAll('.ref-insert-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = renderedItems[Number(btn.dataset.itemIdx)];
        if (item) {
          this.callbacks.onInsertSnippet(translateCodeComments(item.example) + '\n');
          this.close();
        }
      });
    });
  }
}
