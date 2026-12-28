# Easyn Studio — Architecture Guide

This document explains how Easyn Studio is organized so contributors and curious learners can read, extend, or customize any layer.

---

## High-Level Architecture

Easyn Studio uses a **zero-build-step modular architecture** (pure ES Modules + Electron IPC):

```text
┌────────────────────────────────────────────────────────────────┐
│ Electron Main Process (electron/main.cjs)                      │
│  • Creates BrowserWindow (contextIsolation: true, sandboxed)   │
│  • Native Application Menu & Keyboard Accelerators             │
│  • Safe IPC handlers: easyn:open-file, easyn:save-file         │
└───────────────────────────┬────────────────────────────────────┘
                            │ contextBridge (`electron/preload.cjs`)
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ Renderer UI (src/ui/*)                                         │
│  • app.js           — Orchestrator, run loop, time-travel bar  │
│  • editor.js        — Highlighted code editor + breakpoints    │
│  • registersView.js — Interactive Calculator Slots, ALU, Flags │
│  • stackView.js     — Call Stack Frames + Stack Event Feed     │
│  • memoryView.js    — 256-cell RAM Grid + Heap + SVG Arrows    │
│  • consoleView.js   — print/println, input form, sleep bar     │
│  • referenceModal.js— Searchable F1 Language Guide             │
└───────────────────────────┬────────────────────────────────────┘
                            │ ES Module Calls (Pure JS, DOM-free)
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ Easyn Engine (src/engine/*)                                    │
│  • constants.js — 256-cell RAM boundaries, registers, helpers  │
│  • parser.js    — Line tokenizer, AST operands, friendly errors│
│  • vm.js        — Deterministic VM, Snapshots, Stack & Heap    │
└────────────────────────────────────────────────────────────────┘
```

Because `src/engine/` has **zero DOM or Electron dependencies**, it runs identically in:
1. **Electron** (`npm start`)
2. **Any browser** (`npm run preview:web`)
3. **Node.js test runner** (`npm test`)

---

## 1. Parser & Assembler (`src/engine/parser.js`)

The parser performs two passes:
1. **Pass 1 (Declaration & Instruction Parsing)**:
   - Strips `#` / `;` comments safely without touching quoted strings.
   - Allocates `number`, `text`, `array`, and `reserve` declarations sequentially in Static Data (`@0–@63`), tagging every cell with rich metadata (`label`, `kind`, `offset`, `isTerminator`).
   - Parses `function name(p1, p2): ... end` blocks, emitting an implicit safe `return` if the author omitted one before `end`.
   - Parses beginner-friendly operands including pointer arithmetic `[base + offset]` and explicit `&label`.
   - Detects accidental classic assembly mnemonics (`mov`, `jmp`, `int`, `malloc`) and displays friendly Easyn equivalents.
2. **Pass 2 (Symbol & Flow Verification)**:
   - Verifies all `jump*` label targets and `call` targets/parameter counts.
   - Computes `entryPoint` (first top-level instruction) and `nextTopLevel` links so functions can be written at either the top or bottom of a file without top-level execution ever falling accidentally into a function body.

---

## 2. Virtual Machine (`src/engine/vm.js`)

### Deterministic Single-Step Execution
`vm.step()` executes one instruction and updates:
- `registers` (`A..D`, `LAST_RESULT`, `IP`, `SP`, `FP`)
- `registerPointers` (live pointer provenance carried through `address`, `allocate`, `set`, and pointer arithmetic!)
- `memory[256]` & `cellMeta[256]`
- `callStack[]` & `stackEvents[]`
- `heapBlocks[]` (first-fit allocator in `@64–@159` with leak & double-free detection)
- `narration` (plain-English description of the exact operation performed)
- `aluEvent`, `changedRegisters`, `changedAddresses`, `accessedAddresses`

### Time-Travel Debugging
Every `step()`, `editRegister()`, `editMemoryCell()`, `completeSleep()`, and `submitInput()` pushes a deep-cloned snapshot onto `vm.history` (capped at `MAX_HISTORY_STEPS = 2000`).
- `vm.stepBack()` decrements `historyIndex` and restores the previous snapshot.
- `vm.jumpToStep(n)` jumps directly to any recorded step (powering the Time-Travel slider).
- Editing or stepping from an earlier point cleanly forks a new timeline from that step.

### Async External Procedures (`sleep`, `input`, `input_text`)
Rather than blocking JavaScript's event loop, `sleep` transitions `vm.state.status` to `'waiting_sleep'` and `input`/`input_text` transition to `'waiting_input'`. The UI drives the visual sleep timer or input prompt and resumes the VM via `vm.completeSleep()` or `vm.submitInput(text)`.

---

## 3. Electron Security Model (`electron/main.cjs`, `electron/preload.cjs`)

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Strict `Content-Security-Policy` in `src/index.html`
- Only two tightly scoped IPC channels (`easyn:open-file`, `easyn:save-file`) plus a read-only menu-action event listener are exposed via `window.easynDesktop`.
