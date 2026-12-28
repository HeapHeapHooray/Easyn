/**
 * @file src/ui/consoleView.js
 * @description Interactive Console Panel for `print`, `println`, `input`, `input_char`, `input_text`, and `sleep`.
 */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class ConsoleView {
  /**
   * @param {{
   *   onSubmitInput: (value: string) => { ok: boolean, message?: string },
   *   onSkipSleep: () => void,
   *   onClear: () => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.outputEl = document.getElementById('console-output');
    this.inputForm = document.getElementById('console-input-form');
    this.inputPrompt = document.getElementById('console-input-prompt');
    this.inputField = document.getElementById('console-input-field');
    this.inputSubmit = document.getElementById('console-input-submit');
    this.inputError = document.getElementById('console-input-error');

    this.sleepBanner = document.getElementById('sleep-banner');
    this.sleepText = document.getElementById('sleep-text');
    this.sleepProgress = document.getElementById('sleep-progress');

    this.wasWaiting = false;
    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-clear-console').addEventListener('click', () => {
      this.callbacks.onClear();
    });

    document.getElementById('btn-skip-sleep').addEventListener('click', () => {
      this.callbacks.onSkipSleep();
    });

    this.inputForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.inputField.disabled) return;
      const res = this.callbacks.onSubmitInput(this.inputField.value);
      if (!res.ok) {
        this.inputError.textContent = res.message || 'Invalid input.';
        this.inputError.classList.remove('hidden');
      } else {
        this.inputError.classList.add('hidden');
        this.inputField.value = '';
      }
    });
  }

  render(state) {
    if (!state) return;

    // 1. Console Output Lines
    if (state.consoleOutput.length === 0) {
      this.outputEl.innerHTML = `<div class="console-empty">Output from <code>print</code> / <code>println</code> appears here. Use <code>input A</code>, <code>input_char A</code>, or <code>input_text [buf]</code> to ask for user input!</div>`;
    } else {
      this.outputEl.innerHTML = state.consoleOutput
        .map((entry) => `<div class="console-line type-${entry.type}">${escapeHtml(entry.text)}</div>`)
        .join('');
      this.outputEl.scrollTop = this.outputEl.scrollHeight;
    }

    // 2. Always-visible Interactive Input Bar (highlights & activates when waiting for input)
    const isWaiting = state.status === 'waiting_input' && Boolean(state.waitingFor);
    this.inputForm.classList.toggle('waiting', isWaiting);
    this.inputForm.classList.toggle('idle', !isWaiting);
    this.inputField.disabled = !isWaiting;
    if (this.inputSubmit) this.inputSubmit.disabled = !isWaiting;

    if (isWaiting) {
      this.inputPrompt.textContent = state.waitingFor.prompt;
      this.inputField.placeholder =
        state.waitingFor.mode === 'number'
          ? 'Type a number and press Enter...'
          : state.waitingFor.mode === 'char'
          ? 'Type a single character and press Enter...'
          : 'Type text and press Enter...';
      if (!this.wasWaiting) {
        this.inputError.classList.add('hidden');
        this.inputField.focus();
      }
    } else {
      this.inputPrompt.textContent = 'Program Input (use `input A`, `input_char A`, or `input_text [buf]`)';
      this.inputField.placeholder = 'Ready — runs when your code asks for input...';
      this.inputError.classList.add('hidden');
    }
    this.wasWaiting = isWaiting;

    // 3. Sleep Banner visibility
    if (state.status !== 'waiting_sleep') {
      this.sleepBanner.classList.add('hidden');
    }
  }

  updateSleepProgress(elapsedSec, totalSec) {
    this.sleepBanner.classList.remove('hidden');
    const remaining = Math.max(0, totalSec - elapsedSec);
    const pct = totalSec > 0 ? Math.min(100, (elapsedSec / totalSec) * 100) : 100;
    this.sleepText.textContent = `Sleeping (${remaining.toFixed(2)}s left of ${totalSec}s)...`;
    this.sleepProgress.style.width = `${pct}%`;
  }
}
