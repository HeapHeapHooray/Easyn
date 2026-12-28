/**
 * @file src/ui/memoryView.js
 * @description Interactive 256-cell Unified RAM Map, Heap Block Inspector, and Live SVG Pointer Tracer.
 *
 * Features:
 *  - Shows Static Data (@0-63), Heap (@64-159), and Stack (@160-255) with zone usage counters.
 *  - Filter modes: Active Cells (uncluttered!), All 256, Data, Heap, Stack.
 *  - Click ANY cell to edit its value directly in RAM!
 *  - Hover any cell that holds a pointer (or any Register holding a pointer) to draw a live
 *    curved pink SVG arrow pointing directly to the destination memory cell.
 *  - Displays all Heap blocks (`allocate` / `free`) with click-to-focus.
 */

import {
  INITIAL_SP,
  MEMORY_SIZE,
  MEMORY_ZONES,
  getMemoryZone,
  toBinaryWidth,
  toHex,
  toPrintableChar,
} from '../engine/constants.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class MemoryView {
  /**
   * @param {{
   *   onEditCell: (addr: number, value: number) => void,
   *   onPointerHover: (info: { sourceId: string, targetAddr: number, label: string } | null) => void,
   * }} callbacks
   */
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.gridEl = document.getElementById('memory-grid');
    this.heapListEl = document.getElementById('heap-blocks-list');
    this.heapCountEl = document.getElementById('heap-block-count');
    this.inspectorEl = document.getElementById('pointer-inspector');
    this.overlaySvg = document.getElementById('pointer-overlay');
    this.workspaceEl = document.getElementById('workspace');

    this.usageDataEl = document.getElementById('usage-data');
    this.usageHeapEl = document.getElementById('usage-heap');
    this.usageStackEl = document.getElementById('usage-stack');

    this.formatSelect = document.getElementById('memory-format');
    this.arrowsToggle = document.getElementById('toggle-pointer-arrows');
    this.filterContainer = document.getElementById('memory-filters');

    this.filter = 'active'; // active | all | data | heap | stack
    this.format = 'dec'; // dec | hex | ascii
    this.editingAddr = null;
    this.hoveredPointer = null; // { sourceId, targetAddr, label }
    this.lastState = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.filterContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      this.filter = btn.dataset.filter;
      this.filterContainer.querySelectorAll('.filter-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      if (this.lastState) this.render(this.lastState);
    });

    this.formatSelect.addEventListener('change', () => {
      this.format = this.formatSelect.value;
      if (this.lastState) this.render(this.lastState);
    });

    this.arrowsToggle.addEventListener('change', () => {
      this.drawPointerOverlay();
    });

    // Redraw pointer arrows when scrolling or resizing
    this.gridEl.addEventListener('scroll', () => this.drawPointerOverlay());
    window.addEventListener('resize', () => this.drawPointerOverlay());
  }

  /**
   * Ensure a specific address is visible and spotlight it (used by Stack/Heap/Pointer hover).
   * @param {{ sourceId: string, targetAddr: number, label: string } | null} info
   * @param {boolean} [scrollIntoView=false]
   */
  setPointerHover(info, scrollIntoView = false) {
    this.hoveredPointer = info;

    // Update target cell highlighting
    this.gridEl.querySelectorAll('.mem-cell.pointer-target').forEach((el) => {
      el.classList.remove('pointer-target');
    });

    if (info && this.lastState) {
      const targetEl = document.getElementById(`mem-cell-${info.targetAddr}`);
      if (targetEl) {
        targetEl.classList.add('pointer-target');
        if (scrollIntoView) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
      const val = this.lastState.memory[info.targetAddr];
      const ch = toPrintableChar(val);
      const chStr = ch ? ` ('${ch}')` : '';
      this.inspectorEl.innerHTML = `<strong>Pointer Trace:</strong> ${escapeHtml(info.label)} &rarr; Value inside <code>[@${info.targetAddr}]</code> is <strong>${val}${chStr}</strong>`;
    } else {
      this.inspectorEl.innerHTML =
        'Hover over a <strong>pointer</strong> (pink badge) to trace its arrow to RAM, or <strong>click any cell</strong> to edit its value!';
    }

    this.drawPointerOverlay();
  }

  /**
   * Reveal an address by switching filter if it's currently hidden, then spotlighting it.
   */
  revealAddress(addr, sourceId, label) {
    if (!document.getElementById(`mem-cell-${addr}`)) {
      const zone = getMemoryZone(addr);
      if (zone) {
        this.filter = zone;
        this.filterContainer.querySelectorAll('.filter-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.filter === zone);
        });
        if (this.lastState) this.render(this.lastState);
      }
    }
    this.setPointerHover({ sourceId, targetAddr: addr, label }, true);
  }

  render(state) {
    if (!state) return;
    this.lastState = state;

    // 1. Zone usage stats
    let dataUsed = 0;
    for (let a = MEMORY_ZONES.DATA.start; a <= MEMORY_ZONES.DATA.end; a++) {
      if (state.cellMeta[a] || state.memory[a] !== 0) dataUsed++;
    }
    const heapUsed = state.heapBlocks
      .filter((b) => b.allocated)
      .reduce((acc, b) => acc + b.size, 0);
    const stackUsed = Math.max(0, INITIAL_SP - state.registers.SP);

    this.usageDataEl.textContent = String(dataUsed);
    this.usageHeapEl.textContent = String(heapUsed);
    this.usageStackEl.textContent = String(stackUsed);

    // 2. Select addresses to display based on filter
    const addresses = [];
    for (let addr = 0; addr < MEMORY_SIZE; addr++) {
      const zone = getMemoryZone(addr);
      const meta = state.cellMeta[addr];
      const val = state.memory[addr];
      const isActive =
        meta !== null ||
        val !== 0 ||
        addr === state.registers.SP ||
        addr === state.registers.FP ||
        state.changedAddresses.includes(addr) ||
        state.accessedAddresses.includes(addr);

      if (this.filter === 'active' && !isActive) continue;
      if (this.filter === 'data' && zone !== 'data') continue;
      if (this.filter === 'heap' && zone !== 'heap') continue;
      if (this.filter === 'stack' && zone !== 'stack') continue;

      addresses.push(addr);
    }

    if (addresses.length === 0) {
      this.gridEl.innerHTML = `<div class="memory-empty">No active cells in this view yet. Switch to <strong>All 256</strong> or run your program!</div>`;
    } else {
      this.gridEl.innerHTML = addresses
        .map((addr) => this._renderCell(addr, state))
        .join('');
      this._bindCellEvents(state);
    }

    // 3. Render Heap Blocks list
    const blocks = state.heapBlocks;
    const liveCount = blocks.filter((b) => b.allocated).length;
    this.heapCountEl.textContent = `${liveCount} active / ${blocks.length} total`;

    if (blocks.length === 0) {
      this.heapListEl.innerHTML = `<div class="muted-tag" style="padding:4px 6px;">No Heap allocations yet. Use <code>allocate A, 4</code> to reserve dynamic memory!</div>`;
    } else {
      this.heapListEl.innerHTML = blocks
        .map((b) => {
          const vals = [];
          for (let i = 0; i < b.size; i++) {
            vals.push(state.memory[b.start + i]);
          }
          const preview = `[${vals.join(', ')}]`;
          return `
            <div class="heap-block-row ${b.allocated ? '' : 'freed'}" id="heap-block-${b.id}" data-start="${b.start}" data-label="${escapeHtml(b.label)}">
              <span><strong>${escapeHtml(b.label)}</strong> @${b.start}..@${b.start + b.size - 1} (${b.size})</span>
              <span>${preview} <span class="heap-status ${b.allocated ? 'live' : 'freed'}">${b.allocated ? 'LIVE' : 'FREED'}</span></span>
            </div>
          `;
        })
        .join('');

      this.heapListEl.querySelectorAll('.heap-block-row').forEach((row) => {
        const start = Number(row.dataset.start);
        const label = row.dataset.label;
        row.addEventListener('click', () => {
          this.revealAddress(start, row.id, `Heap block "${label}" starts at @${start}`);
        });
      });
    }

    // 4. Redraw SVG Pointer Arrows after layout settles
    requestAnimationFrame(() => this.drawPointerOverlay());
  }

  _renderCell(addr, state) {
    const zone = getMemoryZone(addr);
    const val = state.memory[addr];
    const meta = state.cellMeta[addr];
    const isSp = state.registers.SP === addr;
    const isFp = state.registers.FP === addr;
    const isChanged = state.changedAddresses.includes(addr);
    const isAccessed = state.accessedAddresses.includes(addr);
    const isFreed = Boolean(meta && meta.freed);
    const isTarget = this.hoveredPointer && this.hoveredPointer.targetAddr === addr;
    const ptrInfo = meta?.pointerInfo || null;

    const ch = toPrintableChar(val);
    let mainVal;
    let secondary = '';
    if (this.format === 'hex') {
      mainVal = toHex(val, state.bitWidth);
      secondary = String(val);
    } else if (this.format === 'bin') {
      mainVal = toBinaryWidth(val, Math.min(state.bitWidth, 16));
      secondary = String(val);
    } else if (this.format === 'ascii') {
      mainVal = ch ? `'${ch}'` : String(val);
      secondary = String(val);
    } else {
      mainVal = String(val);
      secondary = ch ? `'${ch}'` : '';
    }

    const markers = [];
    if (isSp) markers.push('<span class="marker-badge marker-sp" title="Stack Pointer (SP)">SP</span>');
    if (isFp) markers.push('<span class="marker-badge marker-fp" title="Frame Pointer (FP)">FP</span>');

    const labelText = meta?.label || zone;
    const ptrBadge = ptrInfo
      ? `<span class="ptr-chip" style="font-size:9px;padding:0 4px;" title="Holds pointer to @${ptrInfo.targetAddr}">&#8599;@${ptrInfo.targetAddr}</span>`
      : '';

    const valHtml =
      this.editingAddr === addr
        ? `<input class="mem-edit-input" data-addr="${addr}" type="number" value="${val}" />`
        : `<div class="mem-cell-val"><span>${escapeHtml(mainVal)}</span><span class="mem-char">${escapeHtml(secondary)}</span></div>`;

    const classes = [
      'mem-cell',
      `zone-${zone}`,
      isFreed ? 'freed' : '',
      isChanged ? 'changed' : '',
      isAccessed ? 'accessed' : '',
      isTarget ? 'pointer-target' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <div class="${classes}" id="mem-cell-${addr}" data-addr="${addr}" ${ptrInfo ? `data-ptr-target="${ptrInfo.targetAddr}"` : ''} title="Address @${addr} (${zone}) — Click to edit value">
        <div class="mem-cell-top">
          <span>@${addr}</span>
          <span class="mem-markers">${markers.join('')}${ptrBadge}</span>
        </div>
        ${valHtml}
        <div class="mem-cell-label">${escapeHtml(labelText)}</div>
      </div>
    `;
  }

  _bindCellEvents(state) {
    this.gridEl.querySelectorAll('.mem-cell').forEach((cell) => {
      const addr = Number(cell.dataset.addr);
      const ptrTarget = cell.dataset.ptrTarget !== undefined ? Number(cell.dataset.ptrTarget) : null;

      cell.addEventListener('click', (e) => {
        if (e.target.classList.contains('mem-edit-input')) return;
        this.editingAddr = addr;
        this.render(state);
        const input = this.gridEl.querySelector(`.mem-edit-input[data-addr="${addr}"]`);
        if (input) {
          input.focus();
          input.select();
        }
      });

      if (ptrTarget !== null) {
        cell.addEventListener('mouseenter', () => {
          this.callbacks.onPointerHover({
            sourceId: `mem-cell-${addr}`,
            targetAddr: ptrTarget,
            label: `Memory cell @${addr} stores pointer @${ptrTarget}`,
          });
        });
        cell.addEventListener('mouseleave', () => {
          this.callbacks.onPointerHover(null);
        });
      }
    });

    this.gridEl.querySelectorAll('.mem-edit-input').forEach((input) => {
      const commit = () => {
        const addr = Number(input.dataset.addr);
        const val = Number(input.value);
        this.editingAddr = null;
        if (Number.isFinite(val)) {
          this.callbacks.onEditCell(addr, val);
        } else {
          this.render(state);
        }
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          this.editingAddr = null;
          this.render(state);
        }
      });
      input.addEventListener('blur', commit);
    });
  }

  /**
   * Draw smooth curved SVG arrows connecting live pointers (Registers or Cells) to their target RAM cell.
   */
  drawPointerOverlay() {
    if (!this.overlaySvg || !this.workspaceEl) return;
    this.overlaySvg.innerHTML = '';

    // Do not draw pointer arrows when the Memory Map pane is hidden
    if (!this.gridEl || this.gridEl.offsetParent === null) return;

    const showAll = this.arrowsToggle && this.arrowsToggle.checked;
    const links = [];

    // 1. Always show the actively hovered pointer (bright emphasis)
    if (this.hoveredPointer) {
      links.push({
        sourceId: this.hoveredPointer.sourceId,
        targetId: `mem-cell-${this.hoveredPointer.targetAddr}`,
        emphasis: true,
      });
    }

    // 2. If toggle enabled, also draw subtle live arrows for Registers currently holding pointers
    if (showAll && this.lastState) {
      for (const [reg, ptr] of Object.entries(this.lastState.registerPointers)) {
        if (!ptr) continue;
        if (this.hoveredPointer && this.hoveredPointer.sourceId === `reg-card-${reg}`) continue;
        links.push({
          sourceId: `reg-card-${reg}`,
          targetId: `mem-cell-${ptr.targetAddr}`,
          emphasis: false,
        });
      }
    }

    if (links.length === 0) return;

    const wsRect = this.workspaceEl.getBoundingClientRect();
    const gridRect = this.gridEl.getBoundingClientRect();

    let pathsHtml = `
      <defs>
        <linearGradient id="ptr-ribbon-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#7c2ae8" />
          <stop offset="55%" stop-color="#c026d3" />
          <stop offset="100%" stop-color="#0891b2" />
        </linearGradient>
        <marker id="ptr-arrow-bright" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0891b2" />
        </marker>
        <marker id="ptr-arrow-soft" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(124, 42, 232, 0.55)" />
        </marker>
      </defs>
    `;

    for (const link of links) {
      const srcEl = document.getElementById(link.sourceId);
      const tgtEl = document.getElementById(link.targetId);
      if (!srcEl || !tgtEl) continue;

      const sRect = srcEl.getBoundingClientRect();
      const tRect = tgtEl.getBoundingClientRect();

      // Skip target cells scrolled outside the memory grid viewport
      if (tRect.bottom < gridRect.top || tRect.top > gridRect.bottom) continue;

      const x1 = sRect.right - wsRect.left;
      const y1 = sRect.top + sRect.height / 2 - wsRect.top;
      const x2 = tRect.left - wsRect.left;
      const y2 = tRect.top + tRect.height / 2 - wsRect.top;

      const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
      const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

      const stroke = link.emphasis ? 'url(#ptr-ribbon-grad)' : 'rgba(168, 117, 255, 0.48)';
      const dotFill = link.emphasis ? '#a875ff' : 'rgba(168, 117, 255, 0.6)';
      const width = link.emphasis ? 2.8 : 1.7;
      const dash = link.emphasis ? '' : 'stroke-dasharray="5 4"';
      const marker = link.emphasis ? 'url(#ptr-arrow-bright)' : 'url(#ptr-arrow-soft)';

      pathsHtml += `
        <circle cx="${x1}" cy="${y1}" r="${link.emphasis ? 4 : 3}" fill="${dotFill}" />
        <path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${dash} marker-end="${marker}" />
      `;
    }

    this.overlaySvg.innerHTML = pathsHtml;
  }
}
