/**
 * @file src/lessons/curriculum.js
 * @description Progressive interactive curriculum that teaches programming from the ground up.
 *
 * Progression:
 *  1. The CPU Is a Calculator (Registers A–D, ALU `LAST_RESULT`, math, printing)
 *  2. Bits, Bytes & Memory Sizes (Switches, 8-bit bytes 0–255, UNICODE, KB/MB/GB)
 *  3. Memory Mailboxes & Static Data (Addresses, `text`, `number`, `[brackets]`)
 *  4. User Input: Numbers, Letters & Text (`input`, `input_char`, `input_text`, `reserve`)
 *  5. Pointers Demystified (Storing addresses in registers, following pointers, pointer math)
 *  6. Decisions, Loops & Sleep (Comparing values, Flags, conditional jumps, `sleep`)
 *  7. Functions & Observing the Stack (How `call`, `return`, `SP`, and `FP` really work!)
 *  8. Recursion & Stacking Frames (Watching multiple Stack Frames pile up & unwind)
 *  9. Dynamic Memory & The Heap (`allocate`, `free`, heap pointers, memory leaks)
 * 10. Putting It All Together (`input`, `sleep`, functions, heap)
 * 11. Video Display — Memory-Mapped Pixels (VRAM `@128–@191`, 8×8 screen, color palette)
 */

export const CURRICULUM = [
  {
    id: 'lesson-1-calculator',
    number: 1,
    title: '1. The CPU Is a Calculator',
    concept: 'Calculator Slots & LAST_RESULT',
    recommendedPanels: [],
    summary:
      'The computer CPU used in our simulation is just a very fast calculator with four scratchpad memory slots (A, B, C, D) and a Calculator Screen called LAST_RESULT. Math instructions never overwrite your inputs — every answer lands in LAST_RESULT!',
    whatToWatch:
      'Watch LAST_RESULT light up inside the Calculator ALU box after each math instruction while A, B, and C keep their values. Try clicking a slot value while paused to edit it live!',
    challenge:
      'Challenge: Change the code so it calculates `(15 + 25) * 3` and prints the result (120).',
    code: `# Lesson 1: A CPU Is Just a Calculator!
# A, B, C, D are memory slots; LAST_RESULT is the calculator screen!

set A, 12                  # Put 12 into Calculator Slot A
set B, 8                   # Put 8 into Calculator Slot B
add A, B                   # LAST_RESULT = 12 + 8 = 20 (A and B stay unchanged!)

set C, 3                   # Put 3 into Slot C
multiply LAST_RESULT, C    # LAST_RESULT = 20 * 3 = 60

subtract LAST_RESULT, 10   # LAST_RESULT = 60 - 10 = 50

print "Calculator Result: "
println LAST_RESULT        # Print the answer from LAST_RESULT!
halt`,
    solution: `# Solution: (15 + 25) * 3 = 120
set A, 15
set B, 25
add A, B                   # LAST_RESULT = 40
multiply LAST_RESULT, 3    # LAST_RESULT = 120

print "(15 + 25) * 3 = "
println LAST_RESULT
halt`,
  },
  {
    id: 'lesson-2-bits-bytes',
    number: 2,
    title: '2. Bits, Bytes & Memory Sizes',
    concept: 'Bits, Bytes & RAM Sizes',
    recommendedPanels: ['bitsLab'],
    summary:
      'Inside every computer, EVERYTHING is built from tiny ON/OFF switches called BITS (0 or 1). Grouping 8 bits makes 1 BYTE, which holds any number from 0 to 255 (256 combinations). That is why Easyn has 256 RAM addresses (@0–@255) — every address fits in 1 byte! Larger memories simply stack bytes into Kilobytes (1,024 B), Megabytes (1,024 KB), and Gigabytes (1,024 MB).',
    whatToWatch:
      'Click "Show Bits & Bytes Lab" below! Step through the code to watch a single `1` bit slide left across the 8 switches (1 → 2 → 4 → 8), see how `65` is `01000001` (`\'A\'`), and try clicking the bit switches yourself!',
    challenge:
      'Challenge: Change `set A, 65` to the byte for the letter `Z` (`90`, which is `64 + 16 + 8 + 2` = `01011010`) and run it!',
    code: `# Lesson 2: Bits, Bytes & Memory Sizes!
# 1 Bit = 0 or 1.  8 Bits = 1 Byte (0 to 255).
# Open the Bits & Bytes Lab and watch Slot A's 8 switches!

set A, 1                     # 00000001  (1)
println A
multiply A, 2                # LAST_RESULT = 2   (00000010)
set A, LAST_RESULT
println A
multiply A, 2                # LAST_RESULT = 4   (00000100)
set A, LAST_RESULT
println A
multiply A, 2                # LAST_RESULT = 8   (00001000)
set A, LAST_RESULT
println A

# Text is JUST bytes too! 65 = 64 + 1 = 01000001 = 'A'
set A, 65
print "Byte 65 (01000001) as a letter is: "
print_char A
println

# All 8 bits ON: 128+64+32+16+8+4+2+1 = 255 (highest address in 256-byte RAM!)
set A, 255
print "All 8 bits ON (11111111) = "
println A
halt`,
    solution: `# Solution: Byte 90 (01011010) is the UNICODE letter 'Z'
set A, 90
print "Byte 90 (01011010) as a letter is: "
print_char A
println
halt`,
  },
  {
    id: 'lesson-3-memory',
    number: 3,
    title: '3. Memory Mailboxes & Text',
    concept: 'Static Data & Addresses',
    recommendedPanels: ['memory'],
    summary:
      'Calculator slots only hold a few bytes! To store bigger things like text or lists, computers have RAM — a row of numbered mailboxes (@0 to @255). Notice the difference between `score` (the mailbox number) and `[score]` (the value INSIDE that mailbox).',
    whatToWatch:
      'Look at the Static Data zone (blue cells @0–@63) in the Memory Map. See how each letter of "Hello, Easyn!" sits in its own numbered cell ending with a 0 (null terminator)!',
    challenge:
      'Challenge: Add 50 to `[score]`, write `LAST_RESULT` back into `[score]`, and print the updated score.',
    code: `# Lesson 3: Memory Mailboxes (Static Data)
# Words declared here get real numbered addresses starting at @0.

text greeting = "Hello, Easyn!"
number score = 100

# External procedures are plain English words — never cryptic codes!
println [greeting]           # Read text starting at address 'greeting'

read A, [score]              # Look INSIDE mailbox [score] -> A = 100
add A, 25                    # LAST_RESULT = 100 + 25 = 125
write [score], LAST_RESULT   # Save 125 back INSIDE mailbox [score]

print "New score: "
println [score]
halt`,
    solution: `# Solution: Add 50 to [score]
text greeting = "Hello, Easyn!"
number score = 100

println [greeting]
read A, [score]
add A, 50
write [score], LAST_RESULT

print "New score: "
println [score]
halt`,
  },
  {
    id: 'lesson-4-input',
    number: 4,
    title: '4. User Input: Numbers, Letters & Text',
    concept: 'Interactive Input & Buffers',
    recommendedPanels: ['memory'],
    summary:
      'Programs get exciting when they talk back! Easyn has three plain-English input words: `input` reads a number into a Calculator Slot or `[memory]` cell, `input_char` reads one letter as its UNICODE code, and `input_text` writes a whole word straight into reserved RAM mailboxes!',
    whatToWatch:
      'Press Run (or Step) and watch the Interactive Console input bar light up! Type your name, a number, and a letter, then open the Memory Map to see your typed name sitting letter-by-letter inside `[name]` ending with a 0!',
    challenge:
      'Challenge: Ask the user for TWO numbers (`input A` and `input B`), add them together with `add A, B`, and print `LAST_RESULT`.',
    code: `# Lesson 4: Asking the User for Input!
# Reserve 16 empty mailboxes in Static Data to hold the user's name.
reserve name, 16

println "What is your name?"
input_text [name]            # Pauses and writes your text into [name]!

println "Pick a lucky number:"
input A                      # Reads a number into Calculator Slot A
multiply A, 2                # LAST_RESULT = A * 2

println "Pick a favorite letter:"
input_char B                 # Reads 1 letter as its UNICODE code into Slot B

print "Hi, "
print [name]
print "! Twice your number is "
print LAST_RESULT
print ", and '"
print_char B
print "' is byte "
println B
halt`,
    solution: `# Solution: Interactive two-number adder
println "Enter the first number:"
input A

println "Enter the second number:"
input B

add A, B
print "Sum = "
println LAST_RESULT
halt`,
  },
  {
    id: 'lesson-5-pointers',
    number: 5,
    title: '5. Pointers Demystified',
    concept: 'Pointers & Pointer Arithmetic',
    recommendedPanels: ['memory'],
    summary:
      'A pointer is NOT magic — it is simply a number that happens to be a mailbox address! When you write `address A, nums`, Slot A holds the ADDRESS of the first number. Adding 1 to A computes the NEXT mailbox address in LAST_RESULT!',
    whatToWatch:
      'Hover over Slot A or LAST_RESULT — a live pink pointer arrow will trace straight to the exact Memory Cell it points at! Watch the arrow hop cell-by-cell as you step forward.',
    challenge:
      'Challenge: Use pointer math (`add A, 2`) to change the 3rd item of `nums` (index 2) from 30 to 999, then print it.',
    code: `# Lesson 5: Pointers Are Just Mailbox Numbers!
array nums = [10, 20, 30, 40]

# Store the ADDRESS of nums[0] into Slot A (no brackets!)
address A, nums              # A is now a POINTER to nums[0] (@0)

# Follow pointer A using brackets [A]
read B, [A]                  # B = value inside @0 -> 10
print "First item: "
println B

# Pointer Arithmetic: increment A puts @1 into LAST_RESULT!
increment A                  # LAST_RESULT now points to nums[1] (@1)
set A, LAST_RESULT           # Move our pointer A to @1
read B, [A]                  # B = value inside @1 -> 20
print "Second item: "
println B

# You can also use an offset without changing A: [A + 1]
read C, [A + 1]              # Looks at @1 + 1 = @2 -> 30
print "Third item via [A + 1]: "
println C

# Modify memory THROUGH a pointer!
write [A + 2], 777           # Changes nums[3] (@3) from 40 to 777!
print "Modified fourth item: "
println [nums + 3]
halt`,
    solution: `# Solution: Change nums[2] to 999 using pointer A
array nums = [10, 20, 30, 40]

address A, nums
add A, 2                     # LAST_RESULT = pointer to nums[2]
set A, LAST_RESULT
write [A], 999               # Write 999 through pointer A

print "nums[2] is now: "
println [A]
halt`,
  },
  {
    id: 'lesson-6-loops',
    number: 6,
    title: '6. Decisions, Loops & Sleep',
    concept: 'Flags, Branches & External Words',
    recommendedPanels: ['timeTravel'],
    summary:
      'Computers make decisions by comparing two numbers, which lights up Indicator Flags (EQUAL, GREATER, LESS, ZERO). Jump instructions check those flags to repeat code in a loop. Notice how `sleep` pauses execution cleanly!',
    whatToWatch:
      'Watch the Calculator Flag LEDs light up on `compare`, and watch `LAST_RESULT` update on `decrement A`. Try Step Backward (⏪) to rewind a loop iteration!',
    challenge:
      'Challenge: Change the countdown so it counts UP from 1 to 5 instead of down from 3.',
    code: `# Lesson 6: Loops, Flags & Readable External Words
text launch_msg = "Liftoff!"
set A, 3                     # Countdown starts at 3

countdown_loop:
    print "T-minus "
    println A
    sleep 0.4                # Pause 0.4 seconds (plain English!)

    decrement A              # LAST_RESULT = A - 1
    set A, LAST_RESULT       # Save updated counter back into A
    compare A, 0             # Light up Calculator Flags (EQUAL / GREATER / ZERO)
    jump_if_greater countdown_loop

println [launch_msg]
halt`,
    solution: `# Solution: Count UP from 1 to 5
set A, 1

count_up:
    println A
    sleep 0.25
    increment A
    set A, LAST_RESULT
    compare A, 5
    jump_if_less_or_equal count_up

println "Done!"
halt`,
  },
  {
    id: 'lesson-7-stack-functions',
    number: 7,
    title: '7. Functions & The Stack',
    concept: 'Stack Frames, SP & FP',
    recommendedPanels: ['stack', 'cpuPointers', 'memory'],
    summary:
      'When you `call` a function, how does the CPU remember where to come back to — and where do parameters and local variables live? They all live on the STACK (purple zone @192–@255)! Every `call` builds a neat Stack Frame and `return` cleans it up.',
    whatToWatch:
      'Step carefully across `call add_and_double(4, 6)` and `local sum, 0`! Watch the Call Stack Frame Inspector AND the violet Stack cells (@255 downward) update together. Click any slot in the Frame Card to spotlight it in RAM!',
    challenge:
      'Challenge: Write a second function `triple(n)` that returns `n * 3`, and call it with `LAST_RESULT`.',
    code: `# Lesson 7: Functions & Observing the Stack
# Watch the Call Stack Inspector and Stack RAM (@255 downward)!

println "Calling add_and_double(4, 6)..."
call add_and_double(4, 6)

# Functions return their result in LAST_RESULT (leaving A–D untouched!)
print "Returned LAST_RESULT = "
println LAST_RESULT
halt

function add_and_double(x, y):
    # Parameters x and y were pushed onto the real Stack before the call!
    # 'local' reserves a new cell inside this function's Stack Frame:
    add x, y                 # LAST_RESULT = 4 + 6 = 10
    local sum, LAST_RESULT   # Save 10 in our Stack Frame's local 'sum'

    multiply sum, 2          # LAST_RESULT = 10 * 2 = 20

    # 'return' stores the return value in LAST_RESULT, wipes locals, restores FP, and jumps back!
    return LAST_RESULT
end`,
    solution: `# Solution: Add a triple(n) function
call add_and_double(4, 6)
call triple(LAST_RESULT)
print "Result = "
println LAST_RESULT
halt

function add_and_double(x, y):
    add x, y
    local sum, LAST_RESULT
    multiply sum, 2
    return LAST_RESULT
end

function triple(n):
    multiply n, 3
    return LAST_RESULT
end`,
  },
  {
    id: 'lesson-8-recursion',
    number: 8,
    title: '8. Recursion & Stacking Frames',
    concept: 'Nested Stack Frames',
    recommendedPanels: ['stack', 'cpuPointers', 'memory', 'timeTravel'],
    summary:
      'Why can a function call ITSELF without mixing up its variables? Because every call gets its OWN Stack Frame with its own copy of `n` and its own `return addr`! Stepping through factorial(4) makes recursion click forever.',
    whatToWatch:
      'Watch 4 separate `factorial` frames stack on top of each other as `SP` moves downward from @255, then watch them unwind one-by-one multiplying 1 × 2 × 3 × 4 = 24!',
    challenge:
      'Challenge: Change `call factorial(4)` to `call factorial(5)` and watch the Stack grow deeper (result: 120).',
    code: `# Lesson 8: Recursion — Watch Multiple Stack Frames Pile Up!
println "Computing factorial(4)..."
call factorial(4)

print "4! = "
println LAST_RESULT
halt

function factorial(n):
    compare n, 1
    jump_if_greater recurse_step
    return 1                 # Base case: factorial(1) = 1

recurse_step:
    # Save our own 'n' safely inside THIS call's Stack Frame
    local my_n, n

    decrement n                  # LAST_RESULT = n - 1
    call factorial(LAST_RESULT)  # Recursive call creates a brand-new Stack Frame!

    # Now LAST_RESULT holds factorial(n - 1). Multiply by OUR frame's saved my_n!
    multiply LAST_RESULT, my_n   # LAST_RESULT = factorial(n - 1) * my_n
    return LAST_RESULT
end`,
    solution: `# Solution: factorial(5) = 120
println "Computing factorial(5)..."
call factorial(5)

print "5! = "
println LAST_RESULT
halt

function factorial(n):
    compare n, 1
    jump_if_greater recurse_step
    return 1

recurse_step:
    local my_n, n
    decrement n
    call factorial(LAST_RESULT)
    multiply LAST_RESULT, my_n
    return LAST_RESULT
end`,
  },
  {
    id: 'lesson-9-heap',
    number: 9,
    title: '9. Dynamic Memory & The Heap',
    concept: 'Allocate, Free & Memory Leaks',
    recommendedPanels: ['memory', 'heap', 'stack', 'cpuPointers'],
    summary:
      'Stack variables disappear as soon as a function returns. When you need memory that survives across functions — or whose size you only know while running — you request a block from the HEAP (amber zone @64–@127) with `allocate` and return it with `free`.',
    whatToWatch:
      'Watch the Heap Blocks panel and amber RAM cells (@64+) light up on `allocate`. Notice how `fill_scores` receives a Heap pointer and writes into Heap memory that survives even after `fill_scores` returns!',
    challenge:
      'Challenge: Comment out `free A` (put `#` before it) and run the program to see Easyn detect a real Memory Leak!',
    code: `# Lesson 9: The Heap — Memory That Outlives Functions!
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
    id: 'lesson-10-interactive',
    number: 10,
    title: '10. Putting It All Together',
    concept: 'User Input, Heap, Stack & Sleep',
    recommendedPanels: ['memory', 'heap', 'stack', 'cpuPointers'],
    summary:
      'Combine everything! Ask the user for a number with `input`, store a dynamic multiplication table on the Heap, use a function on the Stack to print it with a short `sleep`, and `free` the Heap cleanly.',
    whatToWatch:
      'When `input B` runs, type a number (like 7) into the Console input box and press Enter! Then watch your number flow through Registers, LAST_RESULT, Heap, and Stack.',
    challenge:
      'Challenge: Modify the loop to build a 6-item multiplication table instead of 5.',
    code: `# Lesson 10: Putting Everything Together!
text prompt = "Enter a number for its times table:"
println [prompt]

input B                      # Pause and ask the user for a number!
allocate A, 5, "table"       # Allocate 5 Heap cells for the times table

# Fill table[i] = B * (i + 1)
set C, 0                     # index i = 0
fill_loop:
    increment C              # LAST_RESULT = i + 1
    multiply LAST_RESULT, B  # LAST_RESULT = (i + 1) * user_number
    write [A + C], LAST_RESULT  # Store into Heap!
    increment C
    set C, LAST_RESULT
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
    set idx, LAST_RESULT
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
    increment C
    multiply LAST_RESULT, B
    write [A + C], LAST_RESULT
    increment C
    set C, LAST_RESULT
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
    set idx, LAST_RESULT
    compare idx, count
    jump_if_less print_loop
    return
end`,
  },
  {
    id: 'lesson-11-video',
    number: 11,
    title: '11. Video Display (Memory-Mapped Pixels)',
    concept: 'Video RAM (@128–@191) & Pixel Graphics',
    recommendedPanels: ['video', 'memory'],
    autoOpenPanels: ['video'],
    summary:
      'How does a computer draw graphics on a screen? Through Memory-Mapped Video RAM (VRAM)! In Easyn, RAM addresses `@128–@191` are wired directly to an 8×8 pixelated screen (`address = 128 + y * 8 + x`). Just `write` a color number (`0–15`) into VRAM and watch the pixel light up!',
    whatToWatch:
      'Hit Run and watch the Video Display paint a rainbow bar and a glowing smiley face! Open the Memory Map (Video RAM filter) to see the exact same `@128–@191` cells changing in real time — or click any pixel on screen to draw directly into RAM!',
    challenge:
      'Give the smiley rosy pink cheeks (`color 9`) at `@161` and `@166`, plus a bright red nose (`color 2`) at `@163` and `@164`!',
    code: `# Lesson 11: Video Display (Memory-Mapped Pixels!)
# Video RAM lives at @128–@191 (8x8 pixels: addr = 128 + y * 8 + x)
# Colors: 0=off, 1=white, 2=red, 3=orange, 4=yellow, 5=green, 6=cyan, 7=blue, 8=purple, 9=pink

# 1. Paint a rainbow bar across Row 0 (@128..@135) with a pointer loop!
set A, 128                   # Pointer A starts at pixel (0, 0) = @128
set B, 2                     # Start with color 2 (Red)
rainbow_loop:
    write [A], B             # Writing to VRAM lights up the pixel immediately!
    increment A
    set A, LAST_RESULT
    increment B
    set B, LAST_RESULT
    compare A, 136           # Stop after @135 (8 pixels wide)
    jump_if_less rainbow_loop

# 2. Draw two bright Cyan eyes (color 6)
write [146], 6               # Pixel (2, 2)
write [154], 6               # Pixel (2, 3)
write [149], 6               # Pixel (5, 2)
write [157], 6               # Pixel (5, 3)

# 3. Draw a glowing Yellow smile (color 4)
write [169], 4               # Pixel (1, 5)
write [178], 4               # Pixel (2, 6)
write [179], 4               # Pixel (3, 6)
write [180], 4               # Pixel (4, 6)
write [181], 4               # Pixel (5, 6)
write [174], 4               # Pixel (6, 5)

println "Look at the Video Display!"
halt`,
    solution: `# Solution: Smiley with pink cheeks and a red nose!
set A, 128
set B, 2
rainbow_loop:
    write [A], B
    increment A
    set A, LAST_RESULT
    increment B
    set B, LAST_RESULT
    compare A, 136
    jump_if_less rainbow_loop

# Cyan eyes
write [146], 6
write [154], 6
write [149], 6
write [157], 6

# Pink cheeks (color 9) and Red nose (color 2)
write [161], 9
write [166], 9
write [163], 2
write [164], 2

# Yellow smile
write [169], 4
write [178], 4
write [179], 4
write [180], 4
write [181], 4
write [174], 4
halt`,
  },
];

export const SCRATCHPAD_TEMPLATE = `# Easyn Scratchpad — Write anything you want!
# Press F1 anytime to view the Language Reference.

text title = "Welcome to Easyn!"
println [title]

add 21, 21                 # ALU puts 42 into LAST_RESULT!
print "The answer is: "
println LAST_RESULT
halt
`;
