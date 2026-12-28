/**
 * @file src/ui/showcaseModal.js
 * @description Real-World Application Showcase Modal featuring playable, runnable Easyn demos
 * (2D Video Display animation, interactive games, banking state machine, Heap bar chart,
 * pointer-based Caesar cipher, and live Bubble Sort visualizer).
 */

import { getLocalizedShowcaseDemo, t, translateCodeComments } from '../i18n/index.js';
import { highlightEasynCode } from './editor.js';

export const SHOWCASE_DEMOS = [
  {
    id: 'bouncing-ball',
    icon: '🎮',
    categoryKey: 'showcase.cat.graphics',
    title: 'Bouncing Pixel Ball',
    summary:
      'Real-time 2D game physics on the 8×8 Video Display! Tracks position and velocity in RAM, bounces off all four walls, and paints a glowing motion trail.',
    panels: ['video', 'memory'],
    code: `# Showcase: Bouncing Pixel Ball (2D Animation in Video RAM!)
number ball_x = 1            # X position (0..7)
number ball_y = 2            # Y position (0..7)
number vel_x = 1             # Horizontal speed (+1 or -1)
number vel_y = 1             # Vertical speed (+1 or -1)
number frames = 22           # Number of animation frames

println "Animating bouncing ball on Video Display..."

anim_loop:
    # Leave a subtle blue trail where the ball was
    call draw_pixel([ball_x], [ball_y], 14)

    # Move X and bounce off left/right walls (0 or 7)
    read A, [ball_x]
    read B, [vel_x]
    add A, B
    write [ball_x], LAST_RESULT
    set A, LAST_RESULT
    compare A, 0
    jump_if_equal flip_x
    compare A, 7
    jump_if_equal flip_x
    jump move_y
flip_x:
    read B, [vel_x]
    negate B
    write [vel_x], LAST_RESULT

move_y:
    # Move Y and bounce off top/bottom walls (0 or 7)
    read A, [ball_y]
    read B, [vel_y]
    add A, B
    write [ball_y], LAST_RESULT
    set A, LAST_RESULT
    compare A, 0
    jump_if_equal flip_y
    compare A, 7
    jump_if_equal flip_y
    jump draw_ball
flip_y:
    read B, [vel_y]
    negate B
    write [vel_y], LAST_RESULT

draw_ball:
    call draw_pixel([ball_x], [ball_y], 6)
    sleep 0.12

    read C, [frames]
    decrement C
    write [frames], LAST_RESULT
    compare LAST_RESULT, 0
    jump_if_greater anim_loop

println "Animation complete!"
halt

function draw_pixel(px, py, col):
    multiply py, 8           # Row offset = y * 8
    add LAST_RESULT, px      # + column x
    add LAST_RESULT, 128     # + Video RAM base (@128)
    set D, LAST_RESULT
    write [D], col
    return
end`,
  },
  {
    id: 'bubble-sort',
    icon: '📊',
    categoryKey: 'showcase.cat.algorithm',
    title: 'Bubble Sort Visualizer',
    summary:
      'Allocates 8 unsorted rainbow bars on the Heap and sorts them step by step right on the 8×8 Video Display — watch every swap happen in RAM and on screen!',
    panels: ['video', 'memory', 'heap'],
    code: `# Showcase: Live Bubble Sort Visualizer (Heap + Video Display!)
allocate A, 8, "bars"        # 8 dynamic bars on the Heap (@64..@71)
write [A + 0], 7
write [A + 1], 3
write [A + 2], 8
write [A + 3], 2
write [A + 4], 6
write [A + 5], 1
write [A + 6], 5
write [A + 7], 4

println "Sorting 8 bars live on the Video Display..."
call draw_all_bars(A)
sleep 0.25

# Bubble Sort: repeatedly swap out-of-order neighbor bars
set B, 0                     # Outer pass (0..6)
outer_pass:
    set C, 0                 # Inner column index (0..6)
inner_cmp:
    call try_swap(A, C)
    increment C
    set C, LAST_RESULT
    compare C, 7
    jump_if_less inner_cmp
    increment B
    set B, LAST_RESULT
    compare B, 7
    jump_if_less outer_pass

println "All 8 bars sorted!"
free A
halt

# Compare bars[col] and bars[col + 1]; swap & redraw if needed
function try_swap(base_ptr, col):
    local left_val, 0
    local right_val, 0
    local next_col, 0
    add col, 1
    set next_col, LAST_RESULT
    read D, [base_ptr + col]
    set left_val, D
    read D, [base_ptr + next_col]
    set right_val, D
    compare left_val, right_val
    jump_if_less_or_equal no_swap
    write [base_ptr + col], right_val
    write [base_ptr + next_col], left_val
    call draw_col(col, right_val)
    call draw_col(next_col, left_val)
    sleep 0.08
no_swap:
    return
end

# Draw all 8 columns from Heap onto the 8x8 Video Display
function draw_all_bars(base_ptr):
    local col_i, 0
all_bars_loop:
    read D, [base_ptr + col_i]
    call draw_col(col_i, D)
    increment col_i
    set col_i, LAST_RESULT
    compare col_i, 8
    jump_if_less all_bars_loop
    return
end

# Draw one vertical bar at column x with height h (1..8)
function draw_col(col_x, bar_h):
    local row_y, 0
    local cut_row, 0
    local bar_col, 0
    subtract 8, bar_h        # Rows >= cut_row are lit
    set cut_row, LAST_RESULT
    add bar_h, 1             # Unique rainbow color per height!
    set bar_col, LAST_RESULT
col_row_loop:
    multiply row_y, 8
    add LAST_RESULT, col_x
    add LAST_RESULT, 128
    set D, LAST_RESULT
    compare row_y, cut_row
    jump_if_less clear_px
    write [D], bar_col
    jump next_px
clear_px:
    write [D], 0
next_px:
    increment row_y
    set row_y, LAST_RESULT
    compare row_y, 8
    jump_if_less col_row_loop
    return
end`,
  },
  {
    id: 'guess-number',
    icon: '🎲',
    categoryKey: 'showcase.cat.game',
    title: 'Guess the Secret Number',
    summary:
      'A classic interactive game! Uses `random` to pick a hidden number from 1 to 20, reads your guesses from the Console, gives High/Low hints, and counts attempts.',
    panels: [],
    code: `# Showcase: Guess the Secret Number (Interactive Game!)
number tries = 0
random A, 1, 20              # Slot A holds the secret number (1..20)!

println "I picked a secret number between 1 and 20!"

guess_loop:
    println "Enter your guess:"
    input B                  # Read player's guess into Slot B
    read C, [tries]
    increment C
    write [tries], LAST_RESULT

    compare B, A
    jump_if_equal won_game
    jump_if_less too_low

    println "Too high! Try a smaller number."
    jump guess_loop

too_low:
    println "Too low! Try a bigger number."
    jump guess_loop

won_game:
    print "You got it in "
    print [tries]
    println " tries!"
halt`,
  },
  {
    id: 'atm-machine',
    icon: '🏦',
    categoryKey: 'showcase.cat.finance',
    title: 'ATM Cash Machine',
    summary:
      'A real menu-driven banking state machine! Stores your account balance in Static Data RAM and supports live deposits, withdrawals, and overdraft protection.',
    panels: ['memory'],
    code: `# Showcase: ATM Cash Machine (Interactive Banking App!)
number balance = 500         # Starting account balance in Static Data!

println "=== EASYN BANK ATM ==="

atm_menu:
    print "Current balance: $"
    println [balance]
    println "Choose: 1=Deposit  2=Withdraw  3=Exit"
    input A

    compare A, 1
    jump_if_equal do_deposit
    compare A, 2
    jump_if_equal do_withdraw
    compare A, 3
    jump_if_equal atm_exit

    println "Invalid option. Enter 1, 2, or 3."
    jump atm_menu

do_deposit:
    println "Amount to deposit:"
    input B
    compare B, 0
    jump_if_less_or_equal bad_amount
    read C, [balance]
    add C, B
    write [balance], LAST_RESULT
    println "Deposit complete!"
    jump atm_menu

do_withdraw:
    println "Amount to withdraw:"
    input B
    compare B, 0
    jump_if_less_or_equal bad_amount
    read C, [balance]
    compare B, C
    jump_if_greater no_funds
    subtract C, B
    write [balance], LAST_RESULT
    println "Cash dispensed!"
    jump atm_menu

no_funds:
    println "Insufficient funds!"
    jump atm_menu

bad_amount:
    println "Please enter a positive amount."
    jump atm_menu

atm_exit:
    println "Thank you for using Easyn Bank!"
halt`,
  },
  {
    id: 'bar-chart',
    icon: '📈',
    categoryKey: 'showcase.cat.data',
    title: 'Sales Bar Chart',
    summary:
      'Allocates quarterly sales figures on the Heap and renders 4 color-coded double-wide vertical bars on the 8×8 Video Display using pointer arithmetic.',
    panels: ['video', 'memory', 'heap'],
    code: `# Showcase: Quarterly Sales Bar Chart (Heap + Video Display!)
allocate A, 4, "sales"       # Allocate 4 quarterly metrics on the Heap
write [A + 0], 3             # Q1 = 3
write [A + 1], 6             # Q2 = 6
write [A + 2], 4             # Q3 = 4
write [A + 3], 8             # Q4 = 8

println "Rendering quarterly bar chart on Video Display..."

# Draw 4 double-wide colored bars across columns 0..7
read B, [A + 0]
call draw_wide_bar(0, B, 2)  # Q1: Red
read B, [A + 1]
call draw_wide_bar(2, B, 4)  # Q2: Yellow
read B, [A + 2]
call draw_wide_bar(4, B, 5)  # Q3: Green
read B, [A + 3]
call draw_wide_bar(6, B, 6)  # Q4: Cyan

println "Chart complete! Freeing Heap memory..."
free A
halt

# Draw a 2-pixel-wide bar bottom-up at columns col_x & col_x+1
function draw_wide_bar(col_x, bar_h, bar_col):
    local step_i, 0
    local row_y, 0
wide_bar_loop:
    compare step_i, bar_h
    jump_if_greater_or_equal wide_bar_done
    subtract 7, step_i       # Bottom row is y=7, grow upward!
    set row_y, LAST_RESULT
    multiply row_y, 8
    add LAST_RESULT, col_x
    add LAST_RESULT, 128
    set D, LAST_RESULT
    write [D], bar_col
    write [D + 1], bar_col
    sleep 0.06
    increment step_i
    set step_i, LAST_RESULT
    jump wide_bar_loop
wide_bar_done:
    return
end`,
  },
  {
    id: 'caesar-cipher',
    icon: '🔐',
    categoryKey: 'showcase.cat.security',
    title: 'Caesar Cipher Encryptor',
    summary:
      'Real low-level string cryptography! Reads your message into a Static Data RAM buffer and walks a pointer byte-by-byte to shift each character by your secret key.',
    panels: ['memory'],
    code: `# Showcase: Caesar Cipher Encryptor (Pointers & Strings in RAM!)
reserve msg_buf, 16          # 16-cell text buffer in Static Data (@0..@15)

println "Type a secret word to encrypt:"
input_text [msg_buf]

println "Enter a shift key (e.g. 3):"
input B                      # Slot B holds the shift key

set A, msg_buf               # Pointer A starts at the first character (@0)

cipher_loop:
    read C, [A]              # Read current character's UNICODE code
    compare C, 0             # Reached null terminator (0)?
    jump_if_equal cipher_done
    compare C, 32            # Keep spaces untouched
    jump_if_equal next_char
    add C, B                 # Shift character by key B!
    write [A], LAST_RESULT
next_char:
    increment A              # Advance pointer A to the next byte
    set A, LAST_RESULT
    jump cipher_loop

cipher_done:
    print "Encrypted message: "
    print_text [msg_buf]
    println
halt`,
  },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class ShowcaseModal {
  /**
   * @param {{
   *   onLoadDemo: (demo: { id: string, title: string, code: string, panels: string[] }) => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.modalEl = document.getElementById('showcase-modal');
    this.contentEl = document.getElementById('showcase-content');
    this.expandedId = null;

    document.getElementById('btn-close-showcase')?.addEventListener('click', () => this.close());
    this.modalEl?.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });

    this.render();
  }

  open() {
    this.render();
    this.modalEl?.classList.remove('hidden');
  }

  close() {
    this.modalEl?.classList.add('hidden');
  }

  toggle() {
    if (this.modalEl?.classList.contains('hidden')) this.open();
    else this.close();
  }

  render() {
    if (!this.contentEl) return;

    const panelLabelMap = {
      video: 'panels.video.name',
      memory: 'panels.memory.name',
      heap: 'panels.heap.name',
      stack: 'panels.stack.name',
      bitsLab: 'panels.bitsLab.name',
    };

    this.contentEl.innerHTML = `
      <div class="showcase-grid">
        ${SHOWCASE_DEMOS.map((demo) => {
          const loc = getLocalizedShowcaseDemo(demo);
          const isOpen = this.expandedId === demo.id;
          const localizedCode = translateCodeComments(demo.code);
          const panelBadges =
            demo.panels.length > 0
              ? demo.panels
                  .map(
                    (p) =>
                      `<span class="showcase-panel-pill">${escapeHtml(t(panelLabelMap[p] || p))}</span>`
                  )
                  .join('')
              : `<span class="showcase-panel-pill">${escapeHtml(t('console.title'))}</span>`;

          return `
            <article class="showcase-card ${isOpen ? 'is-expanded' : ''}" data-demo-id="${demo.id}">
              <div class="showcase-card-top">
                <span class="showcase-icon" aria-hidden="true">${demo.icon}</span>
                <span class="showcase-cat">${escapeHtml(t(demo.categoryKey))}</span>
              </div>
              <h3 class="showcase-card-title">${escapeHtml(loc.title)}</h3>
              <p class="showcase-card-summary">${escapeHtml(loc.summary)}</p>
              <div class="showcase-panels">${panelBadges}</div>
              <div class="showcase-actions">
                <button type="button" class="btn btn-primary btn-sm showcase-load-btn" data-demo-id="${demo.id}">
                  ${escapeHtml(t('showcase.loadDemo'))}
                </button>
                <button type="button" class="btn btn-ghost btn-sm showcase-code-btn" data-demo-id="${demo.id}">
                  ${escapeHtml(isOpen ? t('showcase.hideCode') : t('showcase.viewCode'))}
                </button>
              </div>
              ${
                isOpen
                  ? `<pre class="showcase-code-preview mono">${highlightEasynCode(localizedCode)}</pre>`
                  : ''
              }
            </article>
          `;
        }).join('')}
      </div>
    `;

    this.contentEl.querySelectorAll('.showcase-load-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const demo = SHOWCASE_DEMOS.find((d) => d.id === btn.dataset.demoId);
        if (!demo) return;
        const loc = getLocalizedShowcaseDemo(demo);
        this.callbacks.onLoadDemo({
          id: demo.id,
          title: loc.title,
          code: demo.code,
          panels: demo.panels,
        });
        this.close();
      });
    });

    this.contentEl.querySelectorAll('.showcase-code-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.demoId;
        this.expandedId = this.expandedId === id ? null : id;
        this.render();
      });
    });
  }
}
