/**
 * @file src/ui/stackView.js
 * @description Call Stack & Stack Frame Inspector.
 *
 * Visually breaks down every active function call into a Frame Card showing:
 *  - Parameters (and their exact Stack address + `[FP + offset]`)
 *  - Return Address (instruction index where `return` will jump back)
 *  - Saved Frame Pointer (caller's `FP`)
 *  - Local Variables (and their exact Stack address + `[FP - offset]`)
 *
 * Clicking or hovering any slot spotlights that exact cell in the RAM Memory Map!
 */

import { t } from '../i18n/index.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class StackView {
  /**
   * @param {{
   *   onSpotlightAddress: (addr: number, sourceId?: string, label?: string) => void,
   *   onClearSpotlight: () => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.framesEl = document.getElementById('stack-frames-list');
    this.feedEl = document.getElementById('stack-events-feed');
    this.depthBadge = document.getElementById('stack-depth-badge');
  }

  render(state) {
    if (!state) return;

    const frames = state.callStack;
    this.depthBadge.textContent =
      frames.length === 1
        ? t('stack.frameCount', { n: frames.length })
        : t('stack.framesCount', { n: frames.length });

    // Render newest (active) frame at the top, down to `main` at the bottom
    const reversed = [...frames].reverse();
    this.framesEl.innerHTML = reversed
      .map((frame, revIdx) => {
        const isActive = revIdx === 0;
        const slotsHtml = [];

        // Parameters
        for (const p of frame.params) {
          const val = state.memory[p.address];
          const slotId = `frame-slot-${frame.id}-arg-${p.name}`;
          const desc = t('stack.slotDescArg', { name: p.name, addr: p.address, offset: p.fpOffset, val });
          slotsHtml.push(`
            <div class="frame-slot" id="${slotId}" data-addr="${p.address}" data-desc="${escapeHtml(desc)}">
              <span><span class="slot-tag slot-arg">${escapeHtml(t('stack.tagArg'))}</span> ${escapeHtml(p.name)} <span class="muted-tag">[FP+${p.fpOffset}]</span></span>
              <span><strong>${val}</strong> @${p.address}</span>
            </div>
          `);
        }

        // Return Address
        if (frame.returnAddrSlot !== null) {
          const retIp = state.memory[frame.returnAddrSlot];
          const slotId = `frame-slot-${frame.id}-ret`;
          const retDisplay = retIp === -1 ? t('vm.endLabel') : retIp;
          const desc = t('stack.slotDescRet', { ip: retDisplay, addr: frame.returnAddrSlot });
          slotsHtml.push(`
            <div class="frame-slot" id="${slotId}" data-addr="${frame.returnAddrSlot}" data-desc="${escapeHtml(desc)}">
              <span><span class="slot-tag slot-ret">${escapeHtml(t('stack.tagRet'))}</span> ${escapeHtml(t('stack.returnAddr'))}</span>
              <span><strong>#${escapeHtml(String(retDisplay))}</strong> @${frame.returnAddrSlot}</span>
            </div>
          `);
        }

        // Saved FP
        if (frame.savedFpSlot !== null) {
          const savedFp = state.memory[frame.savedFpSlot];
          const slotId = `frame-slot-${frame.id}-fp`;
          const desc = t('stack.slotDescFp', { fp: savedFp, addr: frame.savedFpSlot });
          slotsHtml.push(`
            <div class="frame-slot" id="${slotId}" data-addr="${frame.savedFpSlot}" data-desc="${escapeHtml(desc)}">
              <span><span class="slot-tag slot-fp">FP</span> ${escapeHtml(t('stack.savedFp'))}</span>
              <span><strong>@${savedFp}</strong> @${frame.savedFpSlot}</span>
            </div>
          `);
        }

        // Local Variables
        for (const l of frame.locals) {
          const val = state.memory[l.address];
          const slotId = `frame-slot-${frame.id}-local-${l.name}`;
          const desc = t('stack.slotDescLocal', { name: l.name, addr: l.address, offset: l.fpOffset, val });
          slotsHtml.push(`
            <div class="frame-slot" id="${slotId}" data-addr="${l.address}" data-desc="${escapeHtml(desc)}">
              <span><span class="slot-tag slot-local">${escapeHtml(t('stack.tagLocal'))}</span> ${escapeHtml(l.name)} <span class="muted-tag">[FP${l.fpOffset}]</span></span>
              <span><strong>${val}</strong> @${l.address}</span>
            </div>
          `);
        }

        if (slotsHtml.length === 0) {
          slotsHtml.push(
            `<div class="frame-slot" style="cursor:default;color:#6e83a3;"><span>${escapeHtml(t('stack.mainEmpty'))}</span><span>SP=@${state.registers.SP}</span></div>`
          );
        }

        return `
          <div class="frame-card ${isActive ? 'active-frame' : ''}">
            <div class="frame-header">
              <span class="frame-name">${isActive ? '&#9656; ' : ''}${escapeHtml(frame.name)}()</span>
              <span class="frame-fp">FP=@${frame.fp}</span>
            </div>
            <div class="frame-slots">${slotsHtml.join('')}</div>
          </div>
        `;
      })
      .join('');

    // Wire hover & click spotlighting to RAM
    this.framesEl.querySelectorAll('.frame-slot[data-addr]').forEach((slotEl) => {
      const addr = Number(slotEl.dataset.addr);
      const desc = slotEl.dataset.desc;
      slotEl.addEventListener('mouseenter', () => {
        this.callbacks.onSpotlightAddress(addr, slotEl.id, desc);
      });
      slotEl.addEventListener('mouseleave', () => {
        this.callbacks.onClearSpotlight();
      });
      slotEl.addEventListener('click', () => {
        this.callbacks.onSpotlightAddress(addr, slotEl.id, desc);
      });
    });

    // Stack operations feed
    this.feedEl.innerHTML = state.stackEvents
      .map((evt) => `<li>${escapeHtml(evt)}</li>`)
      .join('');
  }
}
