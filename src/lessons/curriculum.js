/**
 * @file src/lessons/curriculum.js
 * @description Progressive interactive curriculum that teaches programming from the ground up.
 *
 * Progression:
 *  1. The CPU Is a Calculator (Registers A–D, math, printing)
 *  2. Memory Mailboxes & Static Data (Addresses, `text`, `number`, `[brackets]`)
 *  3. Pointers Demystified (Storing addresses in registers, following pointers, pointer math)
 *  4. Decisions & Loops (Comparing values, Flags, conditional jumps, `sleep`)
 *  5. Functions & Observing the Stack (How `call`, `return`, `SP`, and `FP` really work!)
 *  6. Recursion & Stacking Frames (Watching multiple Stack Frames pile up & unwind)
 *  7. Dynamic Memory & The Heap (`allocate`, `free`, heap pointers, memory leaks)
 *  8. Interactive Sandbox: Calculator Prompt (`input`, `sleep`, functions, heap)
 */

export const CURRICULUM = [
  {
    id: 'lesson-1-calculator',
    number: 1,
    title: '1. The CPU Is a Calculator',
    concept: 'Calculator Slots (Registers)',
    summary:
      'A computer CPU is just a very fast calculator with four scratchpad memory slots named A, B, C, and D. Every instruction performs one tiny step — watch the Calculator Slots light up as you press Step Forward!',
    whatToWatch:
      'Watch Calculator Slots A, B, and C change on each step, and try clicking a slot value while paused to change it yourself!',
    challenge:
      'Challenge: Change the code so it calculates `(15 + 25) * 3` and prints the result (120).',
    code: `# Lesson 1: A CPU Is Just a Calculator!
# Think of A, B, C, D as four memory buttons on a pocket calculator.

set A, 12          # Put 12 into Calculator Slot A
set B, 8           # Put 8 into Calculator Slot B
add A, B           # A = A + B  (12 + 8 = 20)

set C, 3           # Put 3 into Slot C
multiply A, C      # A = A * C  (20 * 3 = 60)

subtract A, 10     # A = A - 10 (60 - 10 = 50)

print "Calculator Result: "
println A          # Print whatever number is in Slot A!
halt`,
    solution: `# Solution: (15 + 25) * 3 = 120
set A, 15
set B, 25
add A, B           # A = 40
multiply A, 3      # A = 120

print "(15 + 25) * 3 = "
println A
halt`,
  },
  {
    id: 'lesson-2-memory',
    number: 2,
    title: '2. Memory Mailboxes & Text',
    concept: 'Static Data & Addresses',
    summary:
      'Calculator slots only hold 4 numbers! To store bigger things like text or lists, computers have RAM — a row of numbered mailboxes (@0 to @255). Notice the difference between `score` (the mailbox number) and `[score]` (the value INSIDE that mailbox).',
    whatToWatch:
      'Look at the Static Data zone (blue cells @0–@63) in the Memory Map. See how each letter of "Hello, Easyn!" sits in its own numbered cell ending with a 0 (null terminator)!',
    challenge:
      'Challenge: Add 50 to `[score]`, write it back into `[score]`, and print the updated score.',
    code: `# Lesson 2: Memory Mailboxes (Static Data)
# Words declared here get real numbered addresses starting at @0.

text greeting = "Hello, Easyn!"
number score = 100

# External procedures are plain English words — never cryptic codes!
println [greeting]       # Read text starting at address 'greeting'

read A, [score]          # Look INSIDE mailbox [score] -> A = 100
add A, 25                # Add 25 in the calculator -> A = 125
write [score], A         # Save 125 back INSIDE mailbox [score]

print "New score: "
println [score]
halt`,
    solution: `# Solution: Add 50 to [score]
text greeting = "Hello, Easyn!"
number score = 100

println [greeting]
read A, [score]
add A, 50
write [score], A

print "New score: "
println [score]
halt`,
  },
  {
    id: 'lesson-3-pointers',
    number: 3,
    title: '3. Pointers Demystified',
    concept: 'Pointers & Pointer Arithmetic',
    summary:
      'A pointer is NOT magic — it is simply a number that happens to be a mailbox address! When you write `set A, nums`, Slot A holds the ADDRESS of the first number. Adding 1 to A moves the pointer to the next mailbox!',
    whatToWatch:
      'Hover over Slot A in the Registers panel — a live pink pointer arrow will trace straight to the exact Memory Cell that A is pointing at! Watch the arrow hop cell-by-cell as `increment A` runs.',
    challenge:
      'Challenge: Use the pointer in A to change the 3rd item of `nums` (index 2) from 30 to 999, then print it.',
    code: `# Lesson 3: Pointers Are Just Mailbox Numbers!
array nums = [10, 20, 30, 40]

# Store the ADDRESS of nums[0] into Slot A (no brackets!)
address A, nums          # A is now a POINTER to nums[0] (@0)

# Follow pointer A using brackets [A]
read B, [A]              # B = value inside @0 -> 10
print "First item: "
println B

# Pointer Arithmetic: add 1 to the address to point at the NEXT cell!
increment A              # A now points to nums[1] (@1)
read B, [A]              # B = value inside @1 -> 20
print "Second item: "
println B

# You can also use an offset without changing A: [A + 1]
read C, [A + 1]          # Looks at @1 + 1 = @2 -> 30
print "Third item via [A + 1]: "
println C

# Modify memory THROUGH a pointer!
write [A + 2], 777       # Changes nums[3] (@3) from 40 to 777!
print "Modified fourth item: "
println [nums + 3]
halt`,
    solution: `# Solution: Change nums[2] to 999 using pointer A
array nums = [10, 20, 30, 40]

address A, nums
add A, 2                 # Move pointer to nums[2]
write [A], 999           # Write 999 through pointer A

print "nums[2] is now: "
println [A]
halt`,
  },
  {
    id: 'lesson-4-loops',
    number: 4,
    title: '4. Decisions, Loops & Sleep',
    concept: 'Flags, Branches & External Words',
    summary:
      'Computers make decisions by comparing two numbers, which lights up Indicator Flags (EQUAL, GREATER, LESS, ZERO). Jump instructions check those flags to repeat code in a loop. Notice how `sleep` pauses execution cleanly!',
    whatToWatch:
      'Watch the Calculator Flag LEDs light up on `compare`, and watch the Console countdown when `sleep 0.4` executes. Try Step Backward (⏪) to rewind a loop iteration!',
    challenge:
      'Challenge: Change the countdown so it counts UP from 1 to 5 instead of down from 3.',
    code: `# Lesson 4: Loops, Flags & Readable External Words
text launch_msg = "Liftoff!"
set A, 3                 # Countdown starts at 3

countdown_loop:
    print "T-minus "
    println A
    sleep 0.4            # Pause 0.4 seconds (plain English!)

    decrement A          # A = A - 1
    compare A, 0         # Light up Calculator Flags (EQUAL / GREATER / ZERO)
    jump_if_greater countdown_loop

println [launch_msg]
halt`,
    solution: `# Solution: Count UP from 1 to 5
set A, 1

count_up:
    println A
    sleep 0.25
    increment A
    compare A, 5
    jump_if_less_or_equal count_up

println "Done!"
halt`,
  },
  {
    id: 'lesson-5-stack-functions',
    number: 5,
    title: '5. Functions & The Stack',
    concept: 'Stack Frames, SP & FP',
    summary:
      'When you `call` a function, how does the CPU remember where to come back to — and where do parameters and local variables live? They all live on the STACK (purple zone @160–@255)! Every `call` builds a neat Stack Frame and `return` cleans it up.',
    whatToWatch:
      'Step carefully across `call add_and_double(4, 6)` and `local sum, 0`! Watch the Call Stack Frame Inspector AND the violet Stack cells (@255 downward) update together. Click any slot in the Frame Card to spotlight it in RAM!',
    challenge:
      'Challenge: Write a second function `triple(n)` that returns `n * 3`, and call it with the result in A.',
    code: `# Lesson 5: Functions & Observing the Stack
# Watch the Call Stack Inspector and Stack RAM (@255 downward)!

println "Calling add_and_double(4, 6)..."
call add_and_double(4, 6)

# Functions return their result in Calculator Slot A
print "Returned result in Slot A = "
println A
halt

function add_and_double(x, y):
    # Parameters x and y were pushed onto the real Stack before the call!
    # 'local' reserves a new cell inside this function's Stack Frame:
    local sum, x
    add sum, y           # sum = x + y (4 + 6 = 10)

    set A, sum
    multiply A, 2        # A = 10 * 2 = 20

    # 'return' wipes locals, restores old FP, pops Return Address, and jumps back!
    return A
end`,
    solution: `# Solution: Add a triple(n) function
call add_and_double(4, 6)
call triple(A)
print "Result = "
println A
halt

function add_and_double(x, y):
    local sum, x
    add sum, y
    set A, sum
    multiply A, 2
    return A
end

function triple(n):
    set A, n
    multiply A, 3
    return A
end`,
  },
  {
    id: 'lesson-6-recursion',
    number: 6,
    title: '6. Recursion & Stacking Frames',
    concept: 'Nested Stack Frames',
    summary:
      'Why can a function call ITSELF without mixing up its variables? Because every call gets its OWN Stack Frame with its own copy of `n` and its own `return addr`! Stepping through factorial(4) makes recursion click forever.',
    whatToWatch:
      'Watch 4 separate `factorial` frames stack on top of each other as `SP` moves downward from @255, then watch them unwind one-by-one multiplying 1 × 2 × 3 × 4 = 24!',
    challenge:
      'Challenge: Change `call factorial(4)` to `call factorial(5)` and watch the Stack grow deeper (result: 120).',
    code: `# Lesson 6: Recursion — Watch Multiple Stack Frames Pile Up!
println "Computing factorial(4)..."
call factorial(4)

print "4! = "
println A
halt

function factorial(n):
    compare n, 1
    jump_if_greater recurse_step
    return 1             # Base case: factorial(1) = 1

recurse_step:
    # Save our own 'n' safely inside THIS call's Stack Frame
    local my_n, n

    set B, n
    decrement B
    call factorial(B)    # Recursive call creates a brand-new Stack Frame!

    # Now A holds factorial(n - 1). Multiply by OUR frame's saved my_n!
    multiply A, my_n
    return A
end`,
    solution: `# Solution: factorial(5) = 120
println "Computing factorial(5)..."
call factorial(5)

print "5! = "
println A
halt

function factorial(n):
    compare n, 1
    jump_if_greater recurse_step
    return 1

recurse_step:
    local my_n, n
    set B, n
    decrement B
    call factorial(B)
    multiply A, my_n
    return A
end`,
  },
  {
    id: 'lesson-7-heap',
    number: 7,
    title: '7. Dynamic Memory & The Heap',
    concept: 'Allocate, Free & Memory Leaks',
    summary:
      'Stack variables disappear as soon as a function returns. When you need memory that survives across functions — or whose size you only know while running — you request a block from the HEAP (amber zone @64–@159) with `allocate` and return it with `free`.',
    whatToWatch:
      'Watch the Heap Blocks panel and amber RAM cells (@64+) light up on `allocate`. Notice how `fill_list` receives a Heap pointer and writes into Heap memory that survives even after `fill_list` returns!',
    challenge:
      'Challenge: Comment out `free A` (put `#` before it) and run the program to see Easyn detect a real Memory Leak!',
    code: `# Lesson 7: The Heap — Memory That Outlives Functions!
# Request 4 cells on the Heap; Slot A gets a pointer to @64.
allocate A, 4, "scores"

# Pass the Heap pointer to a function — the data survives after return!
call fill_scores(A)

# Read back the values stored in the Heap using pointer arithmetic
print "Heap[0] = "
println [A]
print "Heap[1] = "
println [A + 1]
print "Heap[2] = "
println [A + 2]
print "Heap[3] = "
println [A + 3]

# Always give Heap memory back when finished!
free A
println "Heap block freed cleanly!"
halt

function fill_scores(ptr):
    # Inside this function, 'ptr' sits on the Stack,
    # while [ptr] points over into the HEAP!
    write [ptr], 10
    write [ptr + 1], 20
    write [ptr + 2], 30
    write [ptr + 3], 40
    return
end`,
    solution: `# Try observing the Memory Leak Warning!
allocate A, 4, "scores"
call fill_scores(A)
print "Heap[0] = "
println [A]
# free A   <-- Leaked! Watch the Console warning when halted!
halt

function fill_scores(ptr):
    write [ptr], 10
    write [ptr + 1], 20
    write [ptr + 2], 30
    write [ptr + 3], 40
    return
end`,
  },
  {
    id: 'lesson-8-interactive',
    number: 8,
    title: '8. Interactive Input & Put It Together',
    concept: 'User Input, Heap, Stack & Sleep',
    summary:
      'Combine everything! Ask the user for a number with `input`, store a dynamic multiplication table on the Heap, use a function on the Stack to print it with a short `sleep`, and `free` the Heap cleanly.',
    whatToWatch:
      'When `input A` runs, type a number (like 7) into the Console input box and press Enter! Then watch your number flow through Registers, Heap, and Stack.',
    challenge:
      'Challenge: Modify the loop to build a 6-item multiplication table instead of 5.',
    code: `# Lesson 8: Putting Everything Together!
text prompt = "Enter a number for its times table:"
println [prompt]

input B                  # Pause and ask the user for a number!
allocate A, 5, "table"   # Allocate 5 Heap cells for the times table

# Fill table[i] = B * (i + 1)
set C, 0                 # index i = 0
fill_loop:
    set D, C
    increment D          # D = i + 1
    multiply D, B        # D = (i + 1) * user_number
    write [A + C], D     # Store into Heap!
    increment C
    compare C, 5
    jump_if_less fill_loop

# Pass Heap pointer A and length 5 to a function
call print_array(A, 5)

free A
println "All clean — Heap freed!"
halt

function print_array(arr_ptr, count):
    local idx, 0
print_loop:
    set C, idx
    read D, [arr_ptr + C]
    print " -> "
    println D
    sleep 0.2
    increment idx
    compare idx, count
    jump_if_less print_loop
    return
end`,
    solution: `# Solution: 6-item multiplication table
println "Enter a number for its 6-item times table:"
input B
allocate A, 6, "table"

set C, 0
fill_loop:
    set D, C
    increment D
    multiply D, B
    write [A + C], D
    increment C
    compare C, 6
    jump_if_less fill_loop

call print_array(A, 6)
free A
halt

function print_array(arr_ptr, count):
    local idx, 0
print_loop:
    set C, idx
    read D, [arr_ptr + C]
    print " -> "
    println D
    sleep 0.2
    increment idx
    compare idx, count
    jump_if_less print_loop
    return
end`,
  },
];

export const SCRATCHPAD_TEMPLATE = `# Easyn Scratchpad — Write anything you want!
# Press F1 anytime to view the Language Reference.

text title = "Welcome to Easyn!"
println [title]

set A, 21
add A, 21
print "The answer is: "
println A
halt
`;
