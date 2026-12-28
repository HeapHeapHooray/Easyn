# Teaching Programming From the Ground Up (Pedagogical Guide)

Easyn Studio is designed around one core belief: **low-level concepts are NOT hard — bad abstractions and invisible state make them seem hard.**

When learners can *see* every register, every mailbox in RAM, every arrow from a pointer to a cell, and every stack frame growing and shrinking as they step forward and backward, five notorious "scary" topics become effortless.

---

## 1. Start With a Pocket Calculator (Lesson 1)

Everyone already understands a pocket calculator:
- It has a display screen where every calculation's answer appears (**the ALU & `LAST_RESULT` register**).
- It has memory buttons `M1`, `M2`, `M3`, `M4` (**Calculator Slots `A`, `B`, `C`, `D`**) that hold values without being overwritten when you do math.
- You press one button at a time (**Step Forward**).

Because learners can click any Calculator Slot value to edit it live, registers stop feeling abstract within 30 seconds.

---

## 2. Introduce Mailboxes Before Pointers (Lesson 2)

A calculator with 4 slots can't hold a sentence like `"Hello, Easyn!"`. So we add a wall of 256 numbered mailboxes (`@0` to `@255`).
- Learners visually see `"Hello, Easyn!"` laid out as individual character codes ending in `0` (null terminator).
- They learn the single visual rule of brackets:
  - `score` = the **mailbox number** written on the outside of the door (e.g. `@14`).
  - `[score]` = the **value sitting inside** mailbox `@14` (e.g. `100`).

---

## 3. Demystify Pointers Visually (Lesson 3)

Once mailboxes make sense, **a pointer is trivial**:
> *A pointer is just a mailbox number saved inside a Calculator Slot (or another mailbox).*

In Easyn Studio:
- Running `address A, nums` puts `@0` into Slot `A` and immediately gives `A` a pink pointer badge (`↗ @0 data`).
- A live curved **SVG arrow** physically connects Slot `A` to cell `@0` in RAM.
- Running `increment A` computes `@1` in `LAST_RESULT` (moving a live pointer arrow to `@1`), and `set A, LAST_RESULT` moves Slot `A`'s arrow from `@0` to `@1` — **pointer arithmetic becomes visually obvious!**

---

## 4. Demystify Functions & The Stack (Lessons 5 & 6)

In high-level languages, recursion and local variables feel like magic. In Easyn Studio, nothing is hidden:
- Every `call` visibly pushes **Arguments**, the **Return Address**, and the **Saved Frame Pointer (`FP`)** onto the violet Stack cells (`@255` downward).
- Every `local` pushes a labeled slot directly inside that frame (`[FP - 1]`, `[FP - 2]`).
- The **Call Stack & Frame Inspector** sits right beside the raw Stack RAM. Hovering any slot in a Frame Card draws an arrow to the exact cell in RAM — proving that *a Call Stack is not a separate magical device; it's just structured cells in RAM!*
- Stepping backward (`Shift+F10`) through `factorial(4)` lets students rewind recursion in slow motion.

---

## 5. Contrast Stack vs. Heap (Lesson 7)

Now the reason **the Heap** exists clicks immediately:
1. Stack frames vanish the instant a function runs `return`.
2. So when data must **outlive a function** (or its size isn't known upfront), we request space from the **Heap** (`@64–@159`) with `allocate`.
3. `allocate` returns a **pointer** to the reserved amber cells, which can be safely passed between functions.
4. Forgetting `free` triggers a friendly **Memory Leak Tip** when the program halts, and freeing twice explains a **Double-Free Bug** right in context!
