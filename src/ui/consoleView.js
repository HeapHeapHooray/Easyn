/**
 * @file src/ui/consoleView.js
 * @description Interactive Console Panel for `print`, `println`, `input`, `input_text`, and `sleep`.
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
    this.inputError = document.getElementById('console-input-error');

    this.sleepBanner = document.getElementById('sleep-banner');
    this.sleepText = document.getElementById('sleep-text');
    this.sleepProgress = document.getElementById('sleep-progress');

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
      this.outputEl.innerHTML = `<div class="console-empty">Console output from <code>print</code> and <code>println</code> will appear here...</div>`;
    } else {
      this.outputEl.innerHTML = state.consoleOutput
        .map((entry) => `<div class="console-line type-${entry.type}">${escapeHtml(entry.text)}</div>`)
        .join('');
      this.outputEl.scrollTop = this.outputEl.scrollHeight;
    }

    // 2. Interactive Input Prompt
    if (state.status === 'waiting_input' && state.waitingFor) {
      const wasHidden = this.inputForm.classList.contains('hidden');
      this.inputPrompt.textContent = state.waitingFor.prompt;
      this.inputForm.classList.remove('hidden');
      if (wasHidden) {
        this.inputError.classList.add('hidden');
        this.inputField.focus();
      }
    } else {
      this.inputForm.classList.add('hidden');
    }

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
