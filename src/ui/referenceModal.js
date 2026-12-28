/**
 * @file src/ui/referenceModal.js
 * @description Searchable Interactive Language Reference modal with click-to-insert snippets.
 */

const REFERENCE_GROUPS = [
  {
    title: '1. Static Data Declarations (Addresses @0–@63)',
    items: [
      {
        syntax: 'number name = 42',
        desc: 'Store a number in Static Data. `name` is its address; `[name]` is its value.',
        example: 'number score = 100',
      },
      {
        syntax: 'text name = "Hello!"',
        desc: 'Store null-terminated ASCII characters starting at address `name`.',
        example: 'text msg = "Hello, Easyn!"',
      },
      {
        syntax: 'array name = [10, 20, 30]',
        desc: 'Store a consecutive list of numbers starting at address `name`.',
        example: 'array nums = [10, 20, 30]',
      },
      {
        syntax: 'reserve name, count',
        desc: 'Reserve `count` zeroed memory cells for writing text or numbers later.',
        example: 'reserve buffer, 16',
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
      },
      {
        syntax: 'address reg, label',
        desc: 'Store the memory ADDRESS (a pointer!) of a variable or local into a register.',
        example: 'address A, nums',
      },
      {
        syntax: 'read reg, [addr]',
        desc: 'Follow a pointer / mailbox address and load its stored value into a register.',
        example: 'read B, [A + 1]',
      },
      {
        syntax: 'write [addr], value',
        desc: 'Follow a pointer / mailbox address and write a value directly into RAM.',
        example: 'write [A], 999',
      },
      {
        syntax: 'swap reg1, reg2',
        desc: 'Swap the values (and pointer tags) of two Calculator Slots.',
        example: 'swap A, B',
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
      },
      {
        syntax: 'add left, right',
        desc: 'Compute `left + right` into `LAST_RESULT`. Also supports pointer arithmetic!',
        example: 'add A, B',
      },
      {
        syntax: 'subtract left, right',
        desc: 'Compute `left - right` into `LAST_RESULT`.',
        example: 'subtract A, 10',
      },
      {
        syntax: 'multiply / divide / modulo',
        desc: 'Multiply, integer-divide, or compute remainder into `LAST_RESULT`.',
        example: 'multiply LAST_RESULT, 3',
      },
      {
        syntax: 'increment / decrement / negate',
        desc: 'Compute `val + 1`, `val - 1`, or `-val` into `LAST_RESULT`.',
        example: 'increment A\nset A, LAST_RESULT',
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
      },
      {
        syntax: 'jump label',
        desc: 'Jump unconditionally to `label:`.',
        example: 'jump loop_start',
      },
      {
        syntax: 'jump_if_equal / jump_if_not_equal',
        desc: 'Jump to `label:` based on the EQUAL flag from `compare`.',
        example: 'jump_if_equal done',
      },
      {
        syntax: 'jump_if_greater / jump_if_less',
        desc: 'Jump based on GREATER/LESS flags. Also supports `_or_equal`, `_zero`, `_not_zero`.',
        example: 'jump_if_greater loop_start',
      },
    ],
  },
  {
    title: '5. Functions & The Stack (@160–@255)',
    items: [
      {
        syntax: 'function name(p1, p2): ... end',
        desc: 'Define a reusable function. Parameters are real cells pushed onto the Stack Frame!',
        example: 'function double(x):\n    add x, x\n    return LAST_RESULT\nend',
      },
      {
        syntax: 'call name(arg1, arg2)',
        desc: 'Push arguments, Return Address, and Saved FP onto the Stack, then enter the function.',
        example: 'call double(21)',
      },
      {
        syntax: 'local var_name, initial_val',
        desc: 'Create a named local variable inside the current function\'s Stack Frame.',
        example: 'local sum, 0',
      },
      {
        syntax: 'return [value]',
        desc: 'Optionally place `value` in Slot A, unwind locals & frame, and jump back to caller.',
        example: 'return A',
      },
      {
        syntax: 'push val / pop reg',
        desc: 'Manually push a value onto the top of the Stack or pop it back into a register.',
        example: 'push A',
      },
    ],
  },
  {
    title: '6. The Heap — Dynamic Memory (@64–@159)',
    items: [
      {
        syntax: 'allocate reg, size, "label"',
        desc: 'Reserve `size` contiguous cells on the Heap and store the starting pointer in `reg`.',
        example: 'allocate A, 4, "scores"',
      },
      {
        syntax: 'free ptr_reg',
        desc: 'Release a Heap block back to the allocator. Easyn warns you on leaks or double-frees!',
        example: 'free A',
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
      },
      {
        syntax: 'print_text / print_number / print_char',
        desc: 'Explicitly print a null-terminated string, number, or single ASCII character.',
        example: 'print_char 65',
      },
      {
        syntax: 'sleep seconds',
        desc: 'Pause execution for `seconds` (accepts decimals, registers, or `[address]`).',
        example: 'sleep 0.5',
      },
      {
        syntax: 'input reg / input_text [addr], max',
        desc: 'Prompt the user in the Console for a number or text string.',
        example: 'input A',
      },
      {
        syntax: 'random reg, min, max',
        desc: 'Generate a random whole number between `min` and `max` into `reg`.',
        example: 'random A, 1, 6',
      },
      {
        syntax: 'clear_screen / halt',
        desc: 'Clear the Console output or stop program execution cleanly.',
        example: 'halt',
      },
    ],
  },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class ReferenceModal {
  /**
   * @param {{ onInsertSnippet: (snippet: string) => void }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.modalEl = document.getElementById('reference-modal');
    this.searchEl = document.getElementById('ref-search');
    this.contentEl = document.getElementById('ref-content');

    document.getElementById('btn-close-reference').addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });
    this.searchEl.addEventListener('input', () => this.render(this.searchEl.value));

    this.render('');
  }

  open() {
    this.modalEl.classList.remove('hidden');
    this.searchEl.focus();
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  toggle() {
    if (this.modalEl.classList.contains('hidden')) this.open();
    else this.close();
  }

  render(query) {
    const q = String(query || '').trim().toLowerCase();
    const html = REFERENCE_GROUPS.map((group) => {
      const matches = group.items.filter(
        (item) =>
          !q ||
          item.syntax.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          item.example.toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q)
      );
      if (matches.length === 0) return '';

      const cards = matches
        .map(
          (item, i) => `
          <div class="ref-card">
            <div class="ref-syntax">${escapeHtml(item.syntax)}</div>
            <div class="ref-desc">${escapeHtml(item.desc)}</div>
            <div class="ref-example">${escapeHtml(item.example)}</div>
            <button class="btn btn-ghost btn-xs ref-insert-btn" data-snippet="${encodeURIComponent(item.example + '\n')}" style="align-self:flex-end;">+ Insert Example</button>
          </div>
        `
        )
        .join('');

      return `
        <div class="ref-group">
          <h3>${escapeHtml(group.title)}</h3>
          <div class="ref-cards">${cards}</div>
        </div>
      `;
    }).join('');

    this.contentEl.innerHTML =
      html || '<p style="color:#8ea1bd;text-align:center;">No matching instructions found.</p>';

    this.contentEl.querySelectorAll('.ref-insert-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const snippet = decodeURIComponent(btn.dataset.snippet);
        this.callbacks.onInsertSnippet(snippet);
        this.close();
      });
    });
  }
}
