/**
 * @file src/ui/videoView.js
 * @description Interactive 8×8 Memory-Mapped Video Display (`@128–@191`).
 *
 * Teaches Memory-Mapped I/O (MMIO) / Video RAM (VRAM):
 *  - Every pixel `(x, y)` on the 8×8 display reads directly from RAM address `128 + y * 8 + x`.
 *  - Writing color numbers `0..15` to `@128–@191` immediately lights up pixels on screen!
 *  - Learners can also pick a color from the 16-color palette bar and click pixels directly
 *    to write straight into VRAM (and watch the Memory Panel update in lockstep!).
 *  - Hovering any pixel shows its `(x, y)` coordinates, RAM `@addr`, and color value, and
 *    spotlights that exact cell in the Memory Panel.
 */

import {
  VIDEO_HEIGHT,
  VIDEO_PALETTE,
  VIDEO_START,
  VIDEO_WIDTH,
  getVideoColor,
} from '../engine/constants.js';
import { t } from '../i18n/index.js';

export class VideoView {
  /**
   * @param {{
   *   onPaintPixel: (addr: number, colorIndex: number) => void,
   *   onClearVideo: () => void,
   *   onSpotlightAddress: (addr: number, sourceId: string, label: string) => void,
   *   onClearSpotlight: () => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.gridEl = document.getElementById('video-pixel-grid');
    this.paletteEl = document.getElementById('video-palette');
    this.readoutEl = document.getElementById('video-readout');
    this.gridToggle = document.getElementById('toggle-video-grid');
    this.btnClear = document.getElementById('btn-clear-video');

    this.selectedColor = 6; // Default bright cyan brush
    this.showGrid = true;
    this.lastState = null;

    this._buildGrid();
    this._buildPalette();
    this._bindEvents();
  }

  _buildGrid() {
    if (!this.gridEl) return;
    const cells = [];
    for (let y = 0; y < VIDEO_HEIGHT; y++) {
      for (let x = 0; x < VIDEO_WIDTH; x++) {
        const addr = VIDEO_START + y * VIDEO_WIDTH + x;
        cells.push(
          `<button type="button" class="video-pixel" id="video-px-${addr}" data-addr="${addr}" data-x="${x}" data-y="${y}" aria-label="Pixel (${x},${y}) @${addr}"></button>`
        );
      }
    }
    this.gridEl.innerHTML = cells.join('');
    this.gridEl.classList.toggle('show-grid', this.showGrid);
  }

  _buildPalette() {
    if (!this.paletteEl) return;
    this.paletteEl.innerHTML = VIDEO_PALETTE.map((hex, idx) => {
      const lightText = idx === 0 || idx === 7 || idx === 8 || idx === 10 || idx === 12 || idx === 13 || idx === 14;
      const activeCls = idx === this.selectedColor ? 'active' : '';
      return `
        <button
          type="button"
          class="palette-swatch ${activeCls}"
          data-color-idx="${idx}"
          style="background:${hex};color:${lightText ? '#f8fafc' : '#0f172a'};"
          title="${t('video.colorTitle', { idx })}"
        >${idx}</button>
      `;
    }).join('');
  }

  _bindEvents() {
    if (this.gridEl) {
      this.gridEl.addEventListener('click', (e) => {
        const px = e.target.closest('.video-pixel');
        if (!px) return;
        const addr = Number(px.dataset.addr);
        const curVal = this.lastState ? this.lastState.memory[addr] : 0;
        const curIdx = getVideoColor(curVal).index;
        // Clicking an already-same-colored pixel toggles it off (0) for convenient drawing!
        const nextColor = curIdx === this.selectedColor ? 0 : this.selectedColor;
        this.callbacks.onPaintPixel(addr, nextColor);
      });

      this.gridEl.addEventListener('mouseover', (e) => {
        const px = e.target.closest('.video-pixel');
        if (!px || !this.lastState) return;
        const addr = Number(px.dataset.addr);
        const x = Number(px.dataset.x);
        const y = Number(px.dataset.y);
        const val = this.lastState.memory[addr];
        const { index } = getVideoColor(val);
        if (this.readoutEl) {
          this.readoutEl.textContent = t('video.pixelHover', { x, y, addr, val, color: index });
        }
        this.callbacks.onSpotlightAddress(
          addr,
          px.id,
          t('video.pixelTrace', { x, y, addr, color: index })
        );
      });

      this.gridEl.addEventListener('mouseleave', () => {
        if (this.readoutEl) {
          this.readoutEl.textContent = t('video.hint');
        }
        this.callbacks.onClearSpotlight();
      });
    }

    if (this.paletteEl) {
      this.paletteEl.addEventListener('click', (e) => {
        const swatch = e.target.closest('.palette-swatch');
        if (!swatch) return;
        this.selectedColor = Number(swatch.dataset.colorIdx);
        this._buildPalette();
      });
    }

    if (this.gridToggle) {
      this.gridToggle.addEventListener('change', () => {
        this.showGrid = this.gridToggle.checked;
        this.gridEl?.classList.toggle('show-grid', this.showGrid);
      });
    }

    if (this.btnClear) {
      this.btnClear.addEventListener('click', () => {
        this.callbacks.onClearVideo();
      });
    }
  }

  refreshLocale() {
    this._buildPalette();
    if (this.readoutEl) {
      this.readoutEl.textContent = t('video.hint');
    }
    if (this.lastState) this.render(this.lastState);
  }

  render(state) {
    if (!state || !this.gridEl) return;
    this.lastState = state;

    const changedSet = new Set(state.changedAddresses || []);
    const pixels = this.gridEl.children;
    for (let i = 0; i < pixels.length; i++) {
      const px = pixels[i];
      const addr = VIDEO_START + i;
      const val = state.memory[addr];
      const { index, color } = getVideoColor(val);
      px.style.backgroundColor = color;
      px.classList.toggle('is-lit', index !== 0);
      px.classList.toggle('is-changed', changedSet.has(addr));
      const x = i % VIDEO_WIDTH;
      const y = Math.floor(i / VIDEO_WIDTH);
      px.title = `(${x}, ${y}) · @${addr} = ${val}`;
    }

    if (this.readoutEl && !this.gridEl.matches(':hover')) {
      this.readoutEl.textContent = t('video.hint');
    }
  }
}
