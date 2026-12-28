# Easyn Language Guide

Easyn is an intentionally simple, readable, assembly-like language where **every instruction is a plain English word**. There are no cryptic abbreviations (`mov`, `jmp`, `jne`, `lea`) and no opaque interrupt numbers (`int 0x80`).

---

## 1. The Machine Model

### Calculator Slots (Registers)
| Register | Role |
|---|---|
| `A`, `B`, `C`, `D` | General-purpose Calculator Slots. Hold numbers, UNICODE character codes, or memory addresses (pointers). |
| `LAST_RESULT` | **Calculator ALU & Function Output Register** — Automatically receives the result of every math operation (`add`, `subtract`, `multiply`, `divide`, `modulo`, `increment`, `decrement`, `negate`) and every `return <val>` from a function without overwriting Slots `A–D`! |
| `IP` | **Instruction Pointer** — Index of the next instruction to run. |
| `SP` | **Stack Pointer** — Address of the current top of the Stack (starts at `256`, moves downward to `192`). |
| `FP` | **Frame Pointer** — Base address of the currently active function's Stack Frame. |

### Calculator Flags
Updated by `compare` (and math instructions update `ZERO`, `NEGATIVE`, and `OVERFLOW`):
- `EQUAL`, `GREATER`, `LESS`, `ZERO`, `NEGATIVE`, `OVERFLOW`

### Selectable Register Bit Width (`8-bit`, `16-bit`, `32-bit`)
You can choose the CPU register/word size and signedness right in the Calculator panel header:

| Mode | Bytes | Signed Range (Two's Complement) | Unsigned Range |
|---|---|---|---|
| **8-bit** | 1 Byte | `-128` to `127` | `0` to `255` |
| **16-bit** *(default)* | 2 Bytes | `-32,768` to `32,767` | `0` to `65,535` |
| **32-bit** | 4 Bytes | `-2,147,483,648` to `2,147,483,647` | `0` to `4,294,967,295` |

When an arithmetic result exceeds the selected range, the ALU wraps the result just like real hardware and lights up the **`OVERFLOW`** Flag LED!

### Bits, Bytes & Memory Sizes
At the hardware level, computers store everything as **bits** (tiny `0` / `1` switches):
- **1 Bit**: `0` (OFF) or `1` (ON).
- **1 Byte = 8 Bits**: Place values `128, 64, 32, 16, 8, 4, 2, 1`. Holds **`2^8 = 256`** possible values (`0` through `255`), which is enough for one UNICODE letter (`'A' = 65 = 01000001`) or one Easyn RAM address (`@0`–`@255`).
- **Larger Units**:
  - **1 Kilobyte (KB)** = `1,024` Bytes
  - **1 Megabyte (MB)** = `1,024` KB (`1,048,576` Bytes)
  - **1 Gigabyte (GB)** = `1,024` MB (`1,073,741,824` Bytes)
- **Why 32-bit / 64-bit Computers Exist**: Just as 1 byte (8 bits) can address `256` mailboxes, a 32-bit pointer (4 bytes) can address ~4 GB of RAM, and a 64-bit pointer (8 bytes) can address virtually unlimited memory. Open **Panels ▾ → Bits, Bytes & Memory Sizes** (or switch Memory Map to **Binary (8-bit)**) to flip live bits!

### Unified 256-Cell RAM (`@0` – `@255`)
| Zone | Address Range | Size | Purpose |
|---|---|---|---|
| **Static Data** | `@0` – `@63` | 64 cells | `number`, `text`, `array`, `reserve` declarations |
| **Heap** | `@64` – `@127` | 64 cells | Dynamic blocks created with `allocate` and released with `free` |
| **Video RAM** | `@128` – `@191` | 64 cells | Memory-mapped 8×8 pixelated Video Display (`address = 128 + y * 8 + x`, colors `0–15`) |
| **Stack** | `@192` – `@255` | 64 cells | Function frames (args, return address, saved `FP`, locals) & `push`/`pop` |

---

## 2. Comments & Static Data Declarations

Comments begin with `#` or `;` and run to the end of the line.

Declare static memory at top-level (outside functions):

```easyn
number score = 100              # 1 cell storing 100
text greeting = "Hello!"        # 7 cells: 'H','e','l','l','o','!',0
array primes = [2, 3, 5, 7]     # 4 consecutive cells
reserve input_buf, 16           # 16 zero-initialized cells
```

---

## 3. Addresses vs. Values (Pointers)

Understanding pointers comes down to one single rule:

- **Without brackets** (`score`, `A`, `primes`): refers to the **address** (for static labels) or the **number stored in the register**.
- **With brackets** (`[score]`, `[A]`, `[A + 2]`): means **"go to that mailbox address in RAM and look inside!"**

```easyn
array nums = [10, 20, 30]

address A, nums      # A = 0  (A is now a pointer to nums[0])
read B, [A]          # B = 10 (follow pointer A -> read cell @0)
increment A          # LAST_RESULT = 1 (pointer arithmetic! points to @1)
set A, LAST_RESULT   # A = 1
read C, [A]          # C = 20 (follow pointer A -> read cell @1)
write [A + 1], 99    # Write 99 into cell @(1 + 1) = @2 (nums[2]!)
```

You can also use `&name` anywhere to explicitly take the memory address of a static variable, parameter, or stack `local`.

---

## 4. Instruction Reference

### Data Movement & Memory
| Instruction | Description | Example |
|---|---|---|
| `set dest, src` | Store `src` into register, local, or `[memory]`. (`copy` is an alias.) | `set A, 42` / `set [A], B` |
| `read reg, [addr]` | Explicitly read a RAM cell into a register. | `read B, [score]` |
| `write [addr], val` | Explicitly write a value into a RAM cell. | `write [A + 1], 50` |
| `address reg, target` | Put the memory address of `target` into `reg`. | `address A, nums` |
| `swap reg1, reg2` | Exchange the values (and pointer tags) of two registers. | `swap A, B` |

### Calculator Math (ALU → `LAST_RESULT`)
All ALU math operations store their answer in **`LAST_RESULT`** instead of overwriting their input operands (just like a pocket calculator screen!).

| Instruction | Description | Example |
|---|---|---|
| `add left, right` | `LAST_RESULT = left + right` (supports pointer arithmetic!) | `add A, B` |
| `subtract left, right` | `LAST_RESULT = left - right` | `subtract A, 5` |
| `multiply left, right` | `LAST_RESULT = left * right` | `multiply LAST_RESULT, 3` |
| `divide left, right` | Integer division `LAST_RESULT = trunc(left / right)` | `divide A, 2` |
| `modulo left, right` | Remainder `LAST_RESULT = left % right` | `modulo A, 10` |
| `increment val` | `LAST_RESULT = val + 1` | `increment A` |
| `decrement val` | `LAST_RESULT = val - 1` | `decrement C` |
| `negate val` | `LAST_RESULT = -val` | `negate A` |

### Comparisons & Flow Control
Define jump targets with `label_name:`.

| Instruction | Description |
|---|---|
| `compare left, right` | Compare two values and update the Calculator Flags. |
| `jump label` | Unconditional jump to `label:`. |
| `jump_if_equal label` | Jump if `EQUAL` flag is ON. |
| `jump_if_not_equal label` | Jump if `EQUAL` flag is OFF. |
| `jump_if_greater label` | Jump if `GREATER` flag is ON. |
| `jump_if_greater_or_equal label` | Jump if `GREATER` or `EQUAL` is ON. |
| `jump_if_less label` | Jump if `LESS` flag is ON. |
| `jump_if_less_or_equal label` | Jump if `LESS` or `EQUAL` is ON. |
| `jump_if_zero label` | Jump if `ZERO` flag is ON. |
| `jump_if_not_zero label` | Jump if `ZERO` flag is OFF. |

### Functions & The Stack
Functions may be defined anywhere in the file (top or bottom).

```easyn
function add_pair(x, y):
    add x, y
    local total, LAST_RESULT
    return total
end
```

What happens on `call add_pair(4, 6)` — completely visible on the real Stack:
1. Arguments are pushed onto the Stack (`y = 6`, then `x = 4`) so `x` sits at `[FP + 2]` and `y` at `[FP + 3]`.
2. The **Return Address** (`IP + 1`) is pushed onto the Stack.
3. The caller's **`FP`** is pushed onto the Stack.
4. `FP` is set equal to `SP`.
5. `local total, x` pushes a cell below `FP` (`[FP - 1]`).
6. `return total` puts `total` in `LAST_RESULT`, resets `SP = FP` (discarding locals), pops saved `FP`, pops Return Address into `IP`, and cleans up arguments!

| Instruction | Description |
|---|---|
| `function name(p1, p2): ... end` | Define a function with 0 or more stack-backed parameters. |
| `call name(a1, a2)` / `call name` | Push args, return address, and saved FP; jump into `name`. |
| `local name, initial_val` | Push a named local variable into the active Stack Frame. |
| `return` / `return val` | Optionally set `LAST_RESULT = val`, unwind the Stack Frame, and return to caller. |
| `push val` | Push a value onto the top of the Stack (`SP` decrements by 1). |
| `pop reg` | Pop the top of the Stack into `reg` (`SP` increments by 1). |

### The Heap (Dynamic Memory)
| Instruction | Description | Example |
|---|---|---|
| `allocate reg, size` | Reserve `size` contiguous Heap cells; store starting pointer in `reg`. | `allocate A, 4` |
| `allocate reg, size, "label"` | Same as above with a friendly label shown in the Heap Inspector. | `allocate A, 4, "scores"` |
| `free ptr` | Free the Heap block starting at `ptr`. Detects double-free and invalid addresses. | `free A` |

If the program halts while Heap blocks are still allocated, Easyn prints an educational **Memory Leak Tip** in the Console.

### External Procedures (Plain Words — No `int 0x80`!)
| Instruction | Description | Example |
|---|---|---|
| `print arg` | Print text from `[addr]`, `"string"`, or number/register. | `print [greeting]` |
| `println [arg]` | Same as `print`, followed by a newline. | `println A` |
| `print_text [addr]` | Always print null-terminated UNICODE text starting at `addr`. | `print_text [A]` |
| `print_number val` | Always print `val` as a number. | `print_number [score]` |
| `print_char val` | Print a single UNICODE character (`65` → `'A'`). | `print_char 65` |
| `sleep seconds` | Pause execution for `seconds` (accepts decimals, registers, or `[addr]`). | `sleep 0.5` |
| `input dest` | Prompt the user for a number in the Console and store in `A`, `[addr]`, or a local. | `input A` / `input [score]` |
| `input_char dest` | Prompt the user for a single character and store its UNICODE code in `dest`. | `input_char A` |
| `input_text [addr] [, max]` | Prompt the user for text and write it null-terminated at `addr` (`max` auto-detected from `reserve` / Heap block if omitted). | `input_text [buf]` |
| `random reg, min, max` | Put a random integer in `[min, max]` into `reg`. | `random A, 1, 6` |
| `clear_screen` | Clear the Console output. | `clear_screen` |
| `halt` / `stop` | Stop program execution cleanly. | `halt` |
