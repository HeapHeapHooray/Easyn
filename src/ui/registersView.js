/**
 * @file src/ui/registersView.js
 * @description Interactive CPU & Calculator Slots Panel.
 *
 * Displays:
 *  - Calculator Slots A, B, C, D (click any value to edit live!)
 *  - Pointer Badges on any register currently pointing into RAM (hover to trace!)
 *  - Special CPU Registers: IP (Next Instruction), SP (Stack Top), FP (Frame Base)
 *  - Calculator ALU readout & glowing Flag LEDs
 */

import { ALU_REGISTER, GENERAL_REGISTERS, toHex, toPrintableChar } from '../engine/constants.js';
import { localizeRegister, t } from '../i18n/index.js';

const SPECIAL_META = [
  { name: 'IP', labelKey: 'calc.ipLabel', prefix: '#' },
  { name: 'SP', labelKey: 'calc.spLabel', prefix: '@' },
  { name: 'FP', labelKey: 'calc.fpLabel', prefix: '@' },
];

const FLAG_ORDER = ['EQUAL', 'GREATER', 'LESS', 'ZERO', 'NEGATIVE', 'OVERFLOW'];

export class RegistersView {
  /**
   * @param {{
   *   onEditRegister: (regName: string, value: number) => void,
   *   onPointerHover: (info: { sourceId: string, targetAddr: number, label: string } | null) => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.gridEl = document.getElementById('registers-grid');
    this.specialEl = document.getElementById('special-registers-row');
    this.aluExprEl = document.getElementById('alu-expression');
    this.aluResultEl = document.getElementById('alu-last-result');
    this.flagsEl = document.getElementById('flags-strip');
    this.editingReg = null;
  }

  render(state) {
    if (!state) return;

    // 1. General-purpose Calculator Slots (A, B, C, D)
    this.gridEl.innerHTML = GENERAL_REGISTERS.map((reg) => {
      const val = state.registers[reg];
      const changed = state.changedRegisters.includes(reg);
      const ptr = state.registerPointers[reg];
      const ch = toPrintableChar(val);
      const hex = toHex(val, state.bitWidth);

      const zoneShort = ptr ? t(`memory.cellZone.${ptr.kind}`) : '';
      const zoneFull = ptr ? t(`vm.zone.${ptr.kind}`) : '';
      const ptrBadge = ptr
        ? `<span class="ptr-chip" data-reg="${reg}" data-target="${ptr.targetAddr}" title="${t('calc.ptrBadgeTitle', { addr: ptr.targetAddr, zone: zoneFull })}">&#8599; @${ptr.targetAddr} ${zoneShort}</span>`
        : `<span class="reg-sub">${t('calc.slot', { reg })}</span>`;

      const valueHtml =
        this.editingReg === reg
          ? `<input class="reg-edit-input" data-reg="${reg}" type="number" value="${val}" />`
          : `<button class="reg-value-btn" data-reg="${reg}" title="${t('calc.slotEditTitle', { reg })}">${val}</button>`;

      return `
        <div class="reg-card ${changed ? 'changed' : ''} ${ptr ? 'is-pointer' : ''}" data-reg-card="${reg}" id="reg-card-${reg}">
          <div class="reg-card-top">
            <span class="reg-name">${reg}</span>
            ${ptrBadge}
          </div>
          ${valueHtml}
          <div class="reg-meta">
            <span>${hex}</span>
            <span>${ch ? `'${ch}'` : t('calc.intTag')}</span>
          </div>
        </div>
      `;
    }).join('');

    // Wire click-to-edit and pointer hover events
    this.gridEl.querySelectorAll('.reg-value-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingReg = btn.dataset.reg;
        this.render(state);
        const input = this.gridEl.querySelector(`.reg-edit-input[data-reg="${this.editingReg}"]`);
        if (input) {
          input.focus();
          input.select();
        }
      });
    });

    this.gridEl.querySelectorAll('.reg-edit-input').forEach((input) => {
      const commit = () => {
        const reg = input.dataset.reg;
        const val = Number(input.value);
        this.editingReg = null;
        if (Number.isFinite(val)) {
          this.callbacks.onEditRegister(reg, val);
        } else {
          this.render(state);
        }
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          this.editingReg = null;
          this.render(state);
        }
      });
      input.addEventListener('blur', commit);
    });

    this.gridEl.querySelectorAll('.reg-card.is-pointer').forEach((card) => {
      const reg = card.dataset.regCard;
      const ptr = state.registerPointers[reg];
      if (!ptr) return;
      card.addEventListener('mouseenter', () => {
        this.callbacks.onPointerHover({
          sourceId: `reg-card-${reg}`,
          targetAddr: ptr.targetAddr,
          label: t('calc.regPtrTrace', {
            reg,
            addr: ptr.targetAddr,
            zone: t(`vm.zone.${ptr.kind}`),
          }),
        });
      });
      card.addEventListener('mouseleave', () => {
        this.callbacks.onPointerHover(null);
      });
    });

    // 2. Special CPU Registers (IP, SP, FP)
    this.specialEl.innerHTML = SPECIAL_META.map((item) => {
      const val = state.registers[item.name];
      const changed = state.changedRegisters.includes(item.name);
      return `
        <div class="special-reg ${changed ? 'changed' : ''}" id="reg-card-${item.name}">
          <div class="special-reg-top">
            <span class="special-reg-name">${item.name}</span>
            <span class="special-reg-val">${item.prefix}${val}</span>
          </div>
          <span class="special-reg-label">${t(item.labelKey)}</span>
        </div>
      `;
    }).join('');

    // Hovering SP or FP highlights that exact Stack cell in RAM!
    for (const sReg of ['SP', 'FP']) {
      const addr = state.registers[sReg];
      if (addr >= 0 && addr < 256) {
        const el = document.getElementById(`reg-card-${sReg}`);
        if (el) {
          el.style.cursor = 'pointer';
          el.addEventListener('mouseenter', () => {
            this.callbacks.onPointerHover({
              sourceId: `reg-card-${sReg}`,
              targetAddr: addr,
              label: t('calc.spFpTrace', { reg: sReg, addr }),
            });
          });
          el.addEventListener('mouseleave', () => this.callbacks.onPointerHover(null));
        }
      }
    }

    // 3. Calculator ALU expression, LAST_RESULT register & Flag LEDs
    this.aluExprEl.textContent = state.aluEvent
      ? state.aluEvent.expression
      : t('calc.aluIdle');

    this._renderLastResult(state);

    this.flagsEl.innerHTML = FLAG_ORDER.map((flag) => {
      const lit = Boolean(state.flags[flag]);
      const extraCls = flag === 'OVERFLOW' ? 'flag-overflow' : '';
      const flagLabel = t(`flag.${flag}`);
      const stateLabel = lit ? t('flag.on') : t('flag.off');
      const flagTitle = t('flag.title', { flag: flagLabel, state: stateLabel });
      return `<span class="flag-led ${extraCls} ${lit ? 'lit' : ''}" title="${flagTitle}">${flagLabel}</span>`;
    }).join('');
  }

  _renderLastResult(state) {
    if (!this.aluResultEl) return;
    const reg = ALU_REGISTER;
    const displayReg = localizeRegister(reg);
    const val = state.registers[reg];
    const changed = state.changedRegisters.includes(reg);
    const ptr = state.registerPointers[reg];
    const ch = toPrintableChar(val);
    const hex = toHex(val, state.bitWidth);

    const zoneShort = ptr ? t(`memory.cellZone.${ptr.kind}`) : '';
    const zoneFull = ptr ? t(`vm.zone.${ptr.kind}`) : '';
    const ptrBadge = ptr
      ? `<span class="ptr-chip" data-reg="${reg}" data-target="${ptr.targetAddr}" title="${t('calc.ptrBadgeTitle', { addr: ptr.targetAddr, zone: zoneFull })}">&#8599; @${ptr.targetAddr} ${zoneShort}</span>`
      : `<span>${hex}${ch ? ` '${ch}'` : ''}</span>`;

    const valueHtml =
      this.editingReg === reg
        ? `<input class="alu-result-edit-input" data-reg="${reg}" type="number" value="${val}" />`
        : `<button class="alu-result-val-btn" data-reg="${reg}" title="${t('calc.aluEditTitle')}">${val}</button>`;

    this.aluResultEl.innerHTML = `
      <div class="alu-result-card ${changed ? 'changed' : ''} ${ptr ? 'is-pointer' : ''}" id="reg-card-${reg}">
        <div class="alu-result-left">
          <span class="alu-result-name">${displayReg}</span>
          <span class="alu-result-sub">${t('calc.aluScreen')} &bull; ${ptrBadge}</span>
        </div>
        ${valueHtml}
      </div>
    `;

    const btn = this.aluResultEl.querySelector('.alu-result-val-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        this.editingReg = reg;
        this.render(state);
        const input = this.aluResultEl.querySelector('.alu-result-edit-input');
        if (input) {
          input.focus();
          input.select();
        }
      });
    }

    const input = this.aluResultEl.querySelector('.alu-result-edit-input');
    if (input) {
      const commit = () => {
        const parsed = Number(input.value);
        this.editingReg = null;
        if (Number.isFinite(parsed)) {
          this.callbacks.onEditRegister(reg, parsed);
        } else {
          this.render(state);
        }
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          this.editingReg = null;
          this.render(state);
        }
      });
      input.addEventListener('blur', commit);
    }

    const card = this.aluResultEl.querySelector('.alu-result-card.is-pointer');
    if (card && ptr) {
      card.addEventListener('mouseenter', () => {
        this.callbacks.onPointerHover({
          sourceId: `reg-card-${reg}`,
          targetAddr: ptr.targetAddr,
          label: t('calc.aluPtrTrace', {
            reg: displayReg,
            addr: ptr.targetAddr,
            zone: t(`vm.zone.${ptr.kind}`),
          }),
        });
      });
      card.addEventListener('mouseleave', () => this.callbacks.onPointerHover(null));
    }
  }
}
