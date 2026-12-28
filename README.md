<p align="center">
  <img src="assets/title_logo.png" alt="Easyn Logo" width="280" />
</p>

<p align="center">
  <a href="https://easyn.vercel.app/"><strong>Try Live Online: easyn.vercel.app</strong></a>
  &nbsp;&bull;&nbsp;
  <a href="https://github.com/HeapHeapHooray/Easyn"><strong>github.com/HeapHeapHooray/Easyn</strong></a>
</p>

# Easyn Studio

> **Learn programming the right way — from the ground up.**
> An interactive, visual Electron desktop environment for **Easyn**, a beginner-friendly assembly-like language that demystifies CPUs, pointers, the stack, and the heap by starting from a simple pocket calculator.

---

## Why Easyn?

Most beginners either start so high-level that **pointers, stack frames, and heap memory feel like black magic**, or they jump into raw x86 assembly and drown in cryptic mnemonics (`mov`, `lea`, `jne`, `int 0x80`, `0x7fff5fbff8c0`).

**Easyn bridges the gap:**

- **Zero cryptic mnemonics** — Every instruction is a real English word (`set`, `add`, `subtract`, `compare`, `jump_if_greater`, `allocate`, `free`, `function`, `call`, `return`).
- **Zero cryptic syscalls** — No `int 0x80` or magic register numbers. External procedures are readable words like `print [greeting]`, `sleep 0.5`, `input A`, and `allocate A, 4`.
- **The Calculator Metaphor** — Registers `A`, `B`, `C`, `D` act as four scratchpad memory slots on a pocket calculator, and every math operation outputs its answer to the dedicated **`LAST_RESULT`** ALU screen register (never overwriting your inputs!), complete with glowing Flag LEDs (`EQUAL`, `GREATER`, `LESS`, `ZERO`, `NEGATIVE`).
- **Transparent Stack & Functions** — Define functions easily (`function add(x, y): ... end`), and watch `call`, `local`, and `return` build and unwind **real Stack Frames** cell-by-cell in RAM (`@192–@255`), complete with Return Addresses, Saved Frame Pointers (`FP`), Arguments, and Local Variables.
- **Calm Essential View by Default** — Opens cleanly with just the **Code Editor**, **Interactive Console**, and **Calculator (`A–D` + `LAST_RESULT`)**. Reveal the **RAM Memory Map**, **Call Stack & Frames**, **Heap Inspector**, **CPU Pointers (`IP/SP/FP`)**, and **Time Travel** anytime via **Panels ▾** or one-click lesson hints.
- **Everything Is Viewable & Interactive**:
  - **256-cell Unified RAM Map** color-coded into Static Data (`@0–@63`), Heap (`@64–@127`), Video RAM (`@128–@191`, mapped live to the 8×8 pixelated **Video Display**), and Stack (`@192–@255`).
  - **Live SVG Pointer Tracing** — Hover any register or cell holding an address to trace an arrow straight to its target cell in RAM.
  - **Live Editing** — Click *any* Calculator Slot or *any* RAM cell while paused to change its value on the fly.
  - **Time-Travel Debugging** — Step forward, step backward, or scrub the timeline slider to inspect any past state.
  - **Built-in 10-Lesson Interactive Curriculum** — Guided lessons from Calculator Basics → **Bits, Bytes & Memory Sizes** → Memory → **User Input** → Pointers → Loops → Stack Frames → Recursion → Heap → Putting It All Together.
- **Multi-Language Interface** — Built-in translations for **English**, **Deutsch (German)**, **Español (Spanish)**, **Português (PT-BR)**, **日本語 (Japanese)**, and **中文 (简体 Chinese)** right in the top toolbar.
- **Interactive Bits & Bytes Lab + Selectable Register Sizes** — Switch CPU registers between **8-bit (1B)**, **16-bit (2B, default)**, and **32-bit (4B)** in **Signed** or **Unsigned** mode with real hardware overflow wrapping & `OVERFLOW` flag, flip live bit switches (`1–4` bytes), view Memory cells in **Binary**, and explore the Memory Size Ladder (`Bit → Byte → KB → MB → GB`).

---

## Quick Start

### Try It Online (No Install Needed)
Easyn Studio is hosted live on the web at **[https://easyn.vercel.app/](https://easyn.vercel.app/)** — works on desktop and mobile browsers right out of the box!

### Prerequisites (Local Desktop App)
- **Node.js 18+** (includes `npm`) to run the Electron desktop app and automated tests.

### Run the Electron Desktop App
```bash
npm install
npm start
```

### Run Automated Engine Tests
```bash
npm test
```

### Zero-Install Browser Preview (Optional)
Because Easyn Studio uses zero-build-step ES Modules, you can also preview the full interactive UI directly in any modern browser (with file Open/Save falling back to standard browser pickers):
```bash
npm run preview:web
# Then open http://localhost:8080 in your browser
```

---

## A Taste of Easyn

```easyn
# Data lives in Static Data (@0–@63)
text greeting = "Hello from Easyn!"

println [greeting]           # External procedure: plain word, no int 0x80!
call double_and_add(10, 5)   # Watch the Stack Frame appear live!

print "Result = "
println LAST_RESULT
halt

function double_and_add(x, y):
    add x, y                     # ALU puts x + y into LAST_RESULT
    local total, LAST_RESULT     # Allocated right inside this Stack Frame!
    multiply total, 2            # ALU puts total * 2 into LAST_RESULT
    return LAST_RESULT           # Unwinds locals, restores FP, returns to caller!
end
```

---

## Project Structure

```text
Easyn/
├── package.json                # Electron scripts & metadata
├── electron/
│   ├── main.cjs                # Electron main process, native menus, Open/Save IPC
│   └── preload.cjs             # Secure contextBridge API (`window.easynDesktop`)
├── src/
│   ├── index.html              # 3-column interactive workspace layout
│   ├── styles/main.css         # Hardware-inspired dark theme & zone color coding
│   ├── engine/
│   │   ├── constants.js        # 256-cell RAM map, registers, formatting helpers
│   │   ├── parser.js           # Beginner-friendly tokenizer & assembler
│   │   ├── vm.js               # Time-traveling Virtual Machine, Stack Frames & Heap
│   │   └── index.js            # Engine barrel export
│   ├── lessons/
│   │   └── curriculum.js       # 8 progressive guided lessons + challenges
│   └── ui/
│       ├── app.js              # Main UI controller, run loop, keyboard shortcuts
│       ├── editor.js           # Syntax-highlighted editor, breakpoints, active line
│       ├── registersView.js    # Interactive Calculator Slots, ALU, Flags
│       ├── stackView.js        # Call Stack & Frame Inspector + Stack Event Feed
│       ├── memoryView.js       # 256-cell RAM grid, Heap inspector, SVG pointer arrows
│       ├── consoleView.js      # Interactive Console (print, input, sleep timer)
│       └── referenceModal.js   # Searchable Language Guide modal (F1)
├── examples/                   # Standalone `.easyn` programs ready to open
├── docs/
│   ├── LANGUAGE_GUIDE.md       # Complete Easyn language specification
│   ├── TEACHING_GUIDE.md       # Pedagogical guide: Calculator -> Pointers -> Stack -> Heap
│   └── ARCHITECTURE.md         # Internal design of Parser, VM, Time-Travel & Electron IPC
└── tests/
    └── engine.test.js          # Comprehensive unit & integration tests
```

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `F5` | Run / Pause |
| `F10` | Step Forward (1 instruction) |
| `Shift + F10` | Step Backward (Time-Travel Undo) |
| `Ctrl / Cmd + R` | Reset & Re-assemble |
| `F1` | Toggle Interactive Language Guide |
| `Ctrl / Cmd + O` | Open `.easyn` file |
| `Ctrl / Cmd + S` | Save `.easyn` file |

---

## Documentation

- [**Language Guide**](docs/LANGUAGE_GUIDE.md) — Every instruction, addressing mode, data type, function rule, and external procedure.
- [**Teaching Guide**](docs/TEACHING_GUIDE.md) — How Easyn teaches programming from first principles using the calculator analogy.
- [**Architecture Guide**](docs/ARCHITECTURE.md) — Deep dive into the parser, VM memory model, time-travel snapshots, and Electron security model.

---

## License

[MIT](LICENSE)
