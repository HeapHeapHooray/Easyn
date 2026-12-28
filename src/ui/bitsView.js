/**
 * @file src/ui/bitsView.js
 * @description Interactive Bits, Bytes & Memory Sizes Lab — dynamically adapts to 8-bit, 16-bit, or 32-bit!
 *
 * Teaches the physical foundation of computer memory interactively:
 *  - Dynamically shows 1 Byte (8 switches), 2 Bytes (16 switches), or 4 Bytes (32 switches)
 *    matching the selected CPU register bit width!
 *  - In Signed mode (Two's Complement), highlights the leftmost Sign Bit (pink, negative weight!)
 *    so learners can flip Signed <-> Unsigned and immediately see how negative numbers work in binary!
 *  - Synced live with any Calculator Register (`A`, `B`, `C`, `D`, `LAST_RESULT`) or Sandbox mode.
 *  - Visual Memory Size Ladder connecting 1 Bit -> 1 Byte -> Easyn RAM -> KB -> MB -> GB.
 */

import {
  DEFAULT_BIT_WIDTH,
  DEFAULT_SIGNED,
  getBitWidthSpec,
  toBinaryWidth,
  toHex,
  toPrintableChar,
  wrapToBitWidth,
} from '../engine/constants.js';
import { getMemoryLadder, t } from '../i18n/index.js';

function compactWeight(bitPos, isSignBit) {
  const val = 2 ** bitPos;
  const prefix = isSignBit ? '−' : '';
  if (val >= 1_000_000_000) return `${prefix}${(val / 1e9).toFixed(1)}G`;
  if (val >= 1_000_000) return `${prefix}${Math.round(val / 1e6)}M`;
  if (val >= 10_000) return `${prefix}${Math.round(val / 1024)}K`;
  return `${prefix}${val}`;
}

export class BitsView {
  /**
   * @param {{ onEditRegister: (regName: string, value: number) => void }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.sourceSelect = document.getElementById('bits-source-select');
    this.introEl = document.getElementById('bits-intro');
    this.switchesEl = document.getElementById('bits-switches');
    this.formulaEl = document.getElementById('bits-formula');
    this.readoutEl = document.getElementById('bits-readout');
    this.ladderEl = document.getElementById('memory-size-ladder');

    this.source = 'A'; // 'A' | 'B' | 'C' | 'D' | 'LAST_RESULT' | 'playground'
    this.playgroundVal = 65; // 'A'
    this.lastState = null;

    this._renderLadder();
    this._bindEvents();
  }

  _bindEvents() {
    if (this.sourceSelect) {
      this.sourceSelect.addEventListener('change', () => {
        this.source = this.sourceSelect.value;
        this.render(this.lastState);
      });
    }
  }

  _renderLadder() {
    if (!this.ladderEl) return;
    this.ladderEl.innerHTML = getMemoryLadder()
      .map(
        (row) => `
      <div class="ladder-row">
        <span class="ladder-unit">${row.unit}</span>
        <span class="ladder-size mono">${row.size}</span>
        <span class="ladder-note">${row.note}</span>
      </div>
    `
      )
      .join('');
  }

  _updateSourceOptions() {
    if (!this.sourceSelect) return;
    const cur = this.source;
    this.sourceSelect.innerHTML = [
      `<option value="A">${t('bits.inspectSlot', { reg: 'A' })}</option>`,
      `<option value="B">${t('bits.inspectSlot', { reg: 'B' })}</option>`,
      `<option value="C">${t('bits.inspectSlot', { reg: 'C' })}</option>`,
      `<option value="D">${t('bits.inspectSlot', { reg: 'D' })}</option>`,
      `<option value="LAST_RESULT">${t('bits.inspectLast')}</option>`,
      `<option value="playground">${t('bits.sandbox')}</option>`,
    ].join('');
    this.sourceSelect.value = cur;
  }

  refreshLocale() {
    this._updateSourceOptions();
    this._renderLadder();
    this.render(this.lastState);
  }

  _getCurrentValue(state) {
    if (this.source === 'playground' || !state) {
      return this.playgroundVal;
    }
    return state.registers[this.source] ?? 0;
  }

  render(state) {
    this.lastState = state;
    if (!this.switchesEl) return;

    const bitWidth = state?.bitWidth ?? DEFAULT_BIT_WIDTH;
    const signed = state?.signed ?? DEFAULT_SIGNED;
    const spec = getBitWidthSpec(bitWidth, signed);

    const rawVal = this._getCurrentValue(state);
    const { value: displayVal } = wrapToBitWidth(rawVal, bitWidth, signed);
    const binStr = toBinaryWidth(displayVal, bitWidth);
    const hexStr = toHex(displayVal, bitWidth);
    const ch = toPrintableChar(displayVal);

    if (this.introEl) {
      this.introEl.textContent = t('bits.intro', {
        bits: spec.bitWidth,
        mode: spec.signed ? t('calc.signed') : t('calc.unsigned'),
        bytes: spec.bytes,
        byteWord: spec.bytes === 1 ? t('bits.byte') : t('bits.bytes'),
        min: spec.min.toLocaleString(),
        max: spec.max.toLocaleString(),
      });
    }

    // Group bits into 8-bit Bytes (Byte N-1 down to Byte 0)
    const numBytes = bitWidth / 8;
    let groupsHtml = '';
    for (let byteIdx = numBytes - 1; byteIdx >= 0; byteIdx--) {
      const startBit = byteIdx * 8 + 7; // MSB of this byte
      const endBit = byteIdx * 8;       // LSB of this byte
      let buttonsHtml = '';

      for (let bitPos = startBit; bitPos >= endBit; bitPos--) {
        const strIdx = bitWidth - 1 - bitPos;
        const bit = binStr[strIdx] === '1' ? 1 : 0;
        const isSignBit = signed && bitPos === bitWidth - 1;
        const fullWeight = isSignBit ? -(2 ** bitPos) : 2 ** bitPos;
        const weightLabel = compactWeight(bitPos, isSignBit);

        buttonsHtml += `
          <button
            type="button"
            class="bit-switch ${bit ? 'on' : 'off'} ${isSignBit ? 'sign-bit' : ''}"
            data-bit-pos="${bitPos}"
            title="Bit ${bitPos} (worth ${fullWeight.toLocaleString()}${isSignBit ? ' — Sign Bit!' : ''}) — click to toggle"
          >
            <span class="bit-weight">${weightLabel}</span>
            <span class="bit-digit mono">${bit}</span>
          </button>
        `;
      }

      const byteSlice = binStr.slice((numBytes - 1 - byteIdx) * 8, (numBytes - byteIdx) * 8);
      const byteUnsigned = parseInt(byteSlice, 2);
      groupsHtml += `
        <div class="byte-group">
          <div class="byte-group-label">
            <span>${t('bits.byteGroup', { idx: byteIdx, start: startBit, end: endBit })}</span>
            <span>0x${byteUnsigned.toString(16).toUpperCase().padStart(2, '0')}</span>
          </div>
          <div class="bits-switches">${buttonsHtml}</div>
        </div>
      `;
    }

    this.switchesEl.innerHTML = groupsHtml;

    // Wire click-to-flip using BigInt so 32-bit bit-flipping is 100% exact!
    this.switchesEl.querySelectorAll('.bit-switch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bitPos = BigInt(Number(btn.dataset.bitPos));
        const modBig = 1n << BigInt(bitWidth);
        const curUnsigned = ((BigInt(displayVal) % modBig) + modBig) % modBig;
        const toggledUnsigned = curUnsigned ^ (1n << bitPos);
        const nextVal = wrapToBitWidth(Number(toggledUnsigned), bitWidth, signed).value;

        if (this.source === 'playground') {
          this.playgroundVal = nextVal;
          this.render(this.lastState);
        } else {
          this.callbacks.onEditRegister(this.source, nextVal);
        }
      });
    });

    // Live binary place-value sum equation
    const activeTerms = [];
    for (let bitPos = bitWidth - 1; bitPos >= 0; bitPos--) {
      const strIdx = bitWidth - 1 - bitPos;
      if (binStr[strIdx] === '1') {
        const isSignBit = signed && bitPos === bitWidth - 1;
        const termVal = isSignBit ? -(2 ** bitPos) : 2 ** bitPos;
        activeTerms.push(termVal.toLocaleString());
      }
    }
    const sumFormula =
      activeTerms.length > 0
        ? `${activeTerms.join(' + ').replace(/\+ -/g, '− ')} = ${displayVal.toLocaleString()}`
        : t('bits.allOff');

    this.formulaEl.innerHTML = `<strong>${t('bits.binaryMath')}</strong> <span class="mono">${sumFormula}</span>`;

    this.readoutEl.innerHTML = `
      <span class="bits-pill">Dec: <strong>${displayVal.toLocaleString()}</strong></span>
      <span class="bits-pill">Hex: <strong>${hexStr}</strong></span>
      <span class="bits-pill">UNICODE: <strong>${ch ? `'${ch}'` : '—'}</strong></span>
    `;
  }
}
