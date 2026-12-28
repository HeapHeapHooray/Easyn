/**
 * @file src/ui/app.js
 * @description Main UI Controller for Easyn Studio.
 *
 * Orchestrates:
 *  - Re-assembling code on edits (debounced) & syncing with the EasynVM.
 *  - Run / Pause loop, Step Forward, Step Backward (Time-Travel), & History Scrubber.
 *  - Sleep countdown timers & interactive Console Input resumption.
 *  - Cross-panel Pointer Tracing (Registers -> RAM, Stack Frames -> RAM, RAM -> RAM).
 *  - Guided Curriculum switching & native Electron Open/Save `.easyn` file dialogs
 *    (with graceful browser fallback when running outside Electron!).
 */

import { EasynVM, parseProgram } from '../engine/index.js';
import { CURRICULUM, SCRATCHPAD_TEMPLATE } from '../lessons/curriculum.js';
import { CodeEditorView } from './editor.js';
import { RegistersView } from './registersView.js';
import { StackView } from './stackView.js';
import { MemoryView } from './memoryView.js';
import { ConsoleView } from './consoleView.js';
import { ReferenceModal, getGuideEntryForKeyword } from './referenceModal.js';
import { ShowcaseModal } from './showcaseModal.js';
import { BitsView } from './bitsView.js';
import { VideoView } from './videoView.js';
import { WelcomeAndTour } from './tour.js';
import {
  LANGUAGES,
  applyDomTranslations,
  getLang,
  getLocalizedLesson,
  onLangChange,
  setLang,
  t,
  translateCodeComments,
} from '../i18n/index.js';

const PANEL_LABEL_KEYS = {
  video: 'panels.video.name',
  bitsLab: 'panels.bitsLab.name',
  memory: 'panels.memory.name',
  stack: 'panels.stack.name',
  heap: 'panels.heap.name',
  cpuPointers: 'panels.cpuPointers.name',
  timeTravel: 'panels.timeTravel.name',
  fileTools: 'panels.fileTools.name',
  lessonCard: 'panels.lessonCard.name',
};

const ESSENTIAL_PANELS = {
  video: false,
  bitsLab: false,
  memory: false,
  stack: false,
  heap: false,
  cpuPointers: false,
  timeTravel: false,
  fileTools: false,
  lessonCard: true,
};

const ALL_PANELS = {
  video: true,
  bitsLab: true,
  memory: true,
  stack: true,
  heap: true,
  cpuPointers: true,
  timeTravel: true,
  fileTools: true,
  lessonCard: true,
};

class EasynApp {
  constructor() {
    this.vm = new EasynVM();
    this.isRunning = false;
    this.runTimer = null;
    this.sleepInterval = null;
    this.compileTimer = null;
    this.currentLesson = CURRICULUM[0];
    this.currentFileName = 'lesson_1.easyn';
    this.hasCompileErrors = false;
    this.baseSourceCode = null;
    this.isUserModified = false;

    // Start in calm Essential mode so only Code, Console & Calculator show on open
    this.panels = { ...ESSENTIAL_PANELS };
    this.mobileTab = 'code';

    // DOM elements
    this.workspaceEl = document.getElementById('workspace');
    this.mobileTabsEl = document.getElementById('mobile-tabs');
    this.dotTabCalc = document.getElementById('dot-tab-calc');
    this.dotTabMemory = document.getElementById('dot-tab-memory');
    this.paneMemoryEl = document.getElementById('pane-memory');
    this.videoPanelEl = document.getElementById('video-panel');
    this.bitsPanelEl = document.getElementById('bits-panel');
    this.stackPanelEl = document.getElementById('stack-panel');
    this.heapSubpanelEl = document.getElementById('heap-subpanel');
    this.specialRegsEl = document.getElementById('special-registers-row');
    this.timelineScrubberEl = document.getElementById('timeline-scrubber');
    this.speedControlWrapEl = document.getElementById('speed-control-wrap');
    this.fileToolsGroupEl = document.getElementById('file-tools-group');
    this.exploreMoreCardEl = document.getElementById('explore-more-card');

    this.viewMenuWrap = document.getElementById('view-menu-wrap');
    this.btnViewMenu = document.getElementById('btn-view-menu');
    this.viewPopover = document.getElementById('view-popover');
    this.viewCountBadge = document.getElementById('view-count-badge');

    this.lessonSelect = document.getElementById('lesson-select');
    this.langSelect = document.getElementById('lang-select');
    this.fileBadge = document.getElementById('file-badge');
    this.statusPill = document.getElementById('status-pill');
    this.narrationEl = document.getElementById('narration-text');
    this.historySlider = document.getElementById('history-slider');
    this.historyLabel = document.getElementById('history-label');
    this.speedSlider = document.getElementById('speed-slider');
    this.speedLabel = document.getElementById('speed-label');
    this.bitWidthSelect = document.getElementById('bit-width-select');
    this.signedModeSelect = document.getElementById('signed-mode-select');

    this.btnRun = document.getElementById('btn-run');
    this.btnStepForward = document.getElementById('btn-step-forward');
    this.btnStepBack = document.getElementById('btn-step-back');
    this.btnReset = document.getElementById('btn-reset');
    this.btnThemeToggle = document.getElementById('btn-theme-toggle');

    // Lesson card elements
    this.lessonCard = document.getElementById('lesson-card');
    this.lessonCardBody = document.getElementById('lesson-card-body');
    this.lessonTitle = document.getElementById('lesson-title');
    this.lessonConcept = document.getElementById('lesson-concept');
    this.lessonSummary = document.getElementById('lesson-summary');
    this.lessonWatch = document.getElementById('lesson-watch');
    this.lessonChallenge = document.getElementById('lesson-challenge');
    this.lessonPanelHint = document.getElementById('lesson-panel-hint');
    this.lessonPanelHintText = document.getElementById('lesson-panel-hint-text');
    this.btnLessonRevealPanels = document.getElementById('btn-lesson-reveal-panels');
    this.btnLessonToggle = document.getElementById('btn-lesson-toggle');

    // Initialize modular views
    this.editor = new CodeEditorView({
      onChange: () => {
        this.isUserModified = true;
        this._scheduleCompile();
      },
      onToggleBreakpoint: () => {},
      getKeywordDoc: (key) => getGuideEntryForKeyword(key),
      onOpenGuideItem: (syntax) => this.referenceModal.openToItem(syntax),
    });

    this.memoryView = new MemoryView({
      onEditCell: (addr, val) => {
        this.pause();
        this.vm.editMemoryCell(addr, val);
        this.renderAll();
      },
      onPointerHover: (info) => this.memoryView.setPointerHover(info),
    });

    this.registersView = new RegistersView({
      onEditRegister: (reg, val) => {
        this.pause();
        this.vm.editRegister(reg, val);
        this.renderAll();
      },
      onPointerHover: (info) => this.memoryView.setPointerHover(info),
    });

    this.stackView = new StackView({
      onSpotlightAddress: (addr, sourceId, label) => {
        if (!this.panels.memory) return;
        this.memoryView.revealAddress(addr, sourceId, label);
      },
      onClearSpotlight: () => this.memoryView.setPointerHover(null),
    });

    this.consoleView = new ConsoleView({
      onSubmitInput: (text) => this._handleConsoleInput(text),
      onSkipSleep: () => this._finishSleep(true),
      onClear: () => {
        if (this.vm.state) {
          this.vm.state.consoleOutput = [];
          this.consoleView.render(this.vm.state);
        }
      },
    });

    this.referenceModal = new ReferenceModal({
      onInsertSnippet: (snippet) => this.editor.insertSnippet(snippet),
      onLoadExample: ({ title, code, panels }) => this.loadGuideExample(title, code, panels),
    });

    this.showcaseModal = new ShowcaseModal({
      onLoadDemo: ({ id, code, panels }) => this.loadShowcaseDemo(id, code, panels),
    });

    this.bitsView = new BitsView({
      onEditRegister: (reg, val) => {
        this.pause();
        this.vm.editRegister(reg, val);
        this.renderAll();
      },
    });

    this.videoView = new VideoView({
      onPaintPixel: (addr, colorIdx) => {
        this.pause();
        this.vm.editMemoryCell(addr, colorIdx);
        this.renderAll();
      },
      onClearVideo: () => {
        this.pause();
        this.vm.clearVideoMemory();
        this.renderAll();
      },
      onSpotlightAddress: (addr, sourceId, label) => {
        if (!this.panels.memory) return;
        this.memoryView.revealAddress(addr, sourceId, label);
      },
      onClearSpotlight: () => this.memoryView.setPointerHover(null),
    });

    this.welcomeTour = new WelcomeAndTour({
      getPanels: () => this.panels,
      setPanels: (nextPanels) => this.setPanelPreset(nextPanels),
      setMobileTab: (tab) => this.setMobileTab(tab),
      isMobile: () => this._isMobileViewport(),
    });

    this._initLanguageSelector();
    this._populateLessons();
    this._bindControls();
    this._bindViewControls();
    this._bindMobileTabs();
    this._bindKeyboardAndDesktop();
    applyDomTranslations();
    this.bitsView.refreshLocale();
    this.videoView.refreshLocale();
    this.applyPanelVisibility();

    // Load Lesson 1 on startup (calm Essential view!) and always show Welcome page
    this.loadLesson(CURRICULUM[0].id);
    this.welcomeTour.showWelcome();
  }

  /* ------------------------------------------------------------------------ */
  /* Internationalization (Language Switcher)                                 */
  /* ------------------------------------------------------------------------ */

  _initLanguageSelector() {
    if (!this.langSelect) return;
    this.langSelect.innerHTML = LANGUAGES.map(
      (l) => `<option value="${l.code}">${l.label} · ${l.nativeName}</option>`
    ).join('');
    this.langSelect.value = getLang();
    document.documentElement.lang = getLang();
    document.title = t('app.pageTitle');

    this.langSelect.addEventListener('change', () => {
      setLang(this.langSelect.value);
    });

    onLangChange(() => {
      if (this.langSelect) this.langSelect.value = getLang();
      this.welcomeTour?.syncLanguage();
      this._populateLessons();
      if (this.currentLesson) {
        this.lessonSelect.value = this.currentLesson.id;
        this._renderLessonCard(this.currentLesson);
      } else {
        this.lessonSelect.value = 'scratchpad';
      }
      // Translate code comments & printed strings live if the user hasn't edited the code
      if (!this.isUserModified && this.baseSourceCode !== null) {
        const translated = translateCodeComments(this.baseSourceCode);
        if (!this.vm.state || this.vm.state.stepCount === 0) {
          this.editor.setCode(translated);
          this.compileAndReset();
        } else {
          this.editor.textarea.value = translated;
          this.editor.render();
        }
      } else if (this.vm.state && this.vm.state.stepCount === 0) {
        this.compileAndReset();
      }
      this.editor.render();
      this.bitsView.refreshLocale();
      this.videoView.refreshLocale();
      this.referenceModal.render(this.referenceModal.searchEl.value);
      this.showcaseModal.render();
      this.applyPanelVisibility();
      this.renderAll();
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Mobile Tab Navigation (<= 860px)                                         */
  /* ------------------------------------------------------------------------ */

  _isMobileViewport() {
    return window.matchMedia('(max-width: 860px)').matches;
  }

  setMobileTab(tab) {
    if (!['code', 'calc', 'memory'].includes(tab)) return;
    this.mobileTab = tab;
    this.workspaceEl.dataset.mobileTab = tab;

    // On mobile, tapping the RAM Memory tab automatically enables the Memory Map so it's never empty
    if (tab === 'memory' && !this.panels.memory) {
      this.setPanelVisible('memory', true);
    }

    if (this.mobileTabsEl) {
      this.mobileTabsEl.querySelectorAll('.mobile-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mobileTab === tab);
      });
    }

    if (tab === 'calc' && this.dotTabCalc) this.dotTabCalc.classList.add('hidden');
    if (tab === 'memory' && this.dotTabMemory) this.dotTabMemory.classList.add('hidden');
  }

  _bindMobileTabs() {
    if (!this.mobileTabsEl) return;
    this.mobileTabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.mobile-tab');
      if (!btn) return;
      this.setMobileTab(btn.dataset.mobileTab);
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Progressive Disclosure (Essential vs Optional Panels)                    */
  /* ------------------------------------------------------------------------ */

  setPanelVisible(panelKey, visible) {
    if (!(panelKey in this.panels)) return;
    this.panels[panelKey] = Boolean(visible);

    // Helpful dependencies so sub-panels are never orphaned
    if (panelKey === 'heap' && visible) {
      this.panels.memory = true;
    }
    if (panelKey === 'memory' && !visible) {
      this.panels.heap = false;
    }
    if (panelKey === 'stack' && visible) {
      this.panels.cpuPointers = true;
    }

    this.applyPanelVisibility();
  }

  setPanelPreset(preset) {
    this.panels = { ...preset };
    this.applyPanelVisibility();
  }

  applyPanelVisibility() {
    const p = this.panels;

    // Column 3: RAM Memory Map & Heap subpanel
    this.paneMemoryEl.classList.toggle('hidden', !p.memory);
    this.workspaceEl.classList.toggle('mode-2col', !p.memory);
    this.heapSubpanelEl.classList.toggle('hidden', !p.heap);

    // Column 2: Optional Video Display, Bits Lab, Stack Panel & CPU Pointer Registers (IP/SP/FP)
    this.videoPanelEl.classList.toggle('hidden', !p.video);
    this.bitsPanelEl.classList.toggle('hidden', !p.bitsLab);
    this.stackPanelEl.classList.toggle('hidden', !p.stack);
    this.specialRegsEl.classList.toggle('hidden', !p.cpuPointers);

    // Toolbar & Narrator optional debugging/file tools
    this.btnStepBack.classList.toggle('hidden', !p.timeTravel);
    this.timelineScrubberEl.classList.toggle('hidden', !p.timeTravel);
    this.speedControlWrapEl.classList.toggle('hidden', !p.timeTravel);
    this.fileToolsGroupEl.classList.toggle('hidden', !p.fileTools);

    // Lesson card visibility (only if a lesson is active)
    this.lessonCard.classList.toggle('hidden', !p.lessonCard || !this.currentLesson);

    // Sync popover checkboxes
    this.viewPopover.querySelectorAll('input[data-panel]').forEach((cb) => {
      cb.checked = Boolean(p[cb.dataset.panel]);
    });

    // Update topbar badge ("Essential", "All On", or "+N Extra")
    const optionalKeys = ['video', 'bitsLab', 'memory', 'stack', 'heap', 'cpuPointers', 'timeTravel', 'fileTools'];
    const openCount = optionalKeys.filter((k) => p[k]).length;
    if (openCount === 0) {
      this.viewCountBadge.textContent = t('panels.essential');
    } else if (openCount === optionalKeys.length) {
      this.viewCountBadge.textContent = t('panels.allOn');
    } else {
      this.viewCountBadge.textContent = t('panels.extraCount', { count: openCount });
    }

    // Update calm "Want to look deeper?" tray (only show chips for hidden panels; hide tray when Stack/Bits/Video is open)
    const quickChips = this.exploreMoreCardEl.querySelectorAll('[data-quick-panel]');
    let visibleChips = 0;
    quickChips.forEach((chip) => {
      const key = chip.dataset.quickPanel;
      const shouldShow = !p[key];
      chip.classList.toggle('hidden', !shouldShow);
      if (shouldShow) visibleChips++;
    });
    this.exploreMoreCardEl.classList.toggle('hidden', p.video || p.stack || p.bitsLab || visibleChips === 0);

    this._updateLessonPanelHint();
    requestAnimationFrame(() => this.memoryView.drawPointerOverlay());
  }

  _updateLessonPanelHint() {
    if (!this.currentLesson || !Array.isArray(this.currentLesson.recommendedPanels)) {
      this.lessonPanelHint.classList.add('hidden');
      return;
    }

    const missing = this.currentLesson.recommendedPanels.filter((key) => !this.panels[key]);
    if (missing.length === 0) {
      this.lessonPanelHint.classList.add('hidden');
      return;
    }

    const names = missing.map((k) => t(PANEL_LABEL_KEYS[k] || k)).join(', ');
    this.lessonPanelHintText.textContent = t('lesson.tipUses', { panels: names });
    this.btnLessonRevealPanels.textContent =
      missing.length === 1
        ? t('lesson.showOne', { panel: t(PANEL_LABEL_KEYS[missing[0]] || missing[0]) })
        : t('lesson.showRecommended');
    this.lessonPanelHint.classList.remove('hidden');
  }

  _bindViewControls() {
    const closePopover = () => {
      this.viewPopover.classList.add('hidden');
      this.btnViewMenu.setAttribute('aria-expanded', 'false');
    };

    this.btnViewMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = this.viewPopover.classList.contains('hidden');
      this.viewPopover.classList.toggle('hidden', !willOpen);
      this.btnViewMenu.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (!this.viewMenuWrap.contains(e.target)) {
        closePopover();
      }
    });

    this.viewPopover.querySelectorAll('input[data-panel]').forEach((cb) => {
      cb.addEventListener('change', () => {
        this.setPanelVisible(cb.dataset.panel, cb.checked);
      });
    });

    document.getElementById('btn-preset-essential').addEventListener('click', () => {
      this.setPanelPreset(ESSENTIAL_PANELS);
      closePopover();
    });

    document.getElementById('btn-preset-all').addEventListener('click', () => {
      this.setPanelPreset(ALL_PANELS);
      closePopover();
    });

    // Quick reveal chips inside the calm Essential tray
    this.exploreMoreCardEl.querySelectorAll('[data-quick-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.quickPanel;
        this.setPanelVisible(key, true);
        if (this._isMobileViewport() && (key === 'memory' || key === 'heap')) {
          this.setMobileTab('memory');
        }
      });
    });

    // Panel close '×' buttons on optional panels
    document.querySelectorAll('[data-hide-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setPanelVisible(btn.dataset.hidePanel, false);
      });
    });

    // Lesson-specific 1-click panel reveal button
    this.btnLessonRevealPanels.addEventListener('click', () => {
      if (!this.currentLesson?.recommendedPanels) return;
      const rec = this.currentLesson.recommendedPanels;
      for (const key of rec) {
        this.panels[key] = true;
      }
      if (this.panels.heap) this.panels.memory = true;
      this.applyPanelVisibility();

      if (this._isMobileViewport()) {
        if (rec.includes('video') || rec.includes('bitsLab') || rec.includes('stack')) {
          this.setMobileTab('calc');
        } else if (rec.includes('memory') || rec.includes('heap')) {
          this.setMobileTab('memory');
        }
      }
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Lesson & File Management                                                 */
  /* ------------------------------------------------------------------------ */

  _populateLessons() {
    const prev = this.lessonSelect.value;
    const opts = CURRICULUM.map((l) => {
      const loc = getLocalizedLesson(l);
      return `<option value="${l.id}">${loc.title}</option>`;
    });
    opts.push(`<option value="scratchpad">${t('nav.scratchpad')}</option>`);
    this.lessonSelect.innerHTML = opts.join('');
    if (prev) this.lessonSelect.value = prev;
  }

  _renderLessonCard(lesson) {
    const loc = getLocalizedLesson(lesson);
    this.lessonCard.classList.toggle('hidden', !this.panels.lessonCard);
    this.lessonConcept.textContent = loc.concept;
    this.lessonTitle.textContent = loc.title;
    this.lessonSummary.textContent = loc.summary;
    this.lessonWatch.innerHTML = `<strong>${t('lesson.whatToWatch')}</strong> ${loc.whatToWatch}`;
    this.lessonChallenge.textContent = loc.challenge;
    const collapsed = this.lessonCardBody.classList.contains('hidden');
    this.btnLessonToggle.textContent = collapsed ? t('lesson.show') : t('lesson.hide');
    this._updateLessonPanelHint();
  }

  loadLesson(lessonId) {
    this.pause();
    if (lessonId === 'scratchpad') {
      this.currentLesson = null;
      this.currentFileName = 'scratchpad.easyn';
      this.lessonCard.classList.add('hidden');
      this.baseSourceCode = SCRATCHPAD_TEMPLATE;
      this.isUserModified = false;
      this.editor.setCode(translateCodeComments(SCRATCHPAD_TEMPLATE));
      this.fileBadge.textContent = this.currentFileName;
      this.compileAndReset();
      return;
    }

    const lesson = CURRICULUM.find((l) => l.id === lessonId) || CURRICULUM[0];
    this.currentLesson = lesson;
    this.currentFileName = `${lesson.id}.easyn`;
    this.lessonSelect.value = lesson.id;

    this._renderLessonCard(lesson);

    this.fileBadge.textContent = this.currentFileName;
    this.baseSourceCode = lesson.code;
    this.isUserModified = false;
    this.editor.setCode(translateCodeComments(lesson.code));

    if (Array.isArray(lesson.autoOpenPanels) && lesson.autoOpenPanels.length > 0) {
      for (const key of lesson.autoOpenPanels) {
        if (key in this.panels) this.panels[key] = true;
      }
      this.applyPanelVisibility();
    }

    this.compileAndReset();
  }

  async openFile() {
    this.pause();
    if (window.easynDesktop?.openFile) {
      const res = await window.easynDesktop.openFile();
      if (!res.canceled && res.content !== undefined) {
        this._loadExternalProgram(res.fileName || 'program.easyn', res.content);
      }
      return;
    }

    // Browser preview fallback using a temporary file input
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.easyn,.txt';
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const content = await file.text();
      this._loadExternalProgram(file.name, content);
    };
    picker.click();
  }

  async saveFile() {
    const content = this.editor.getCode();
    if (window.easynDesktop?.saveFile) {
      const res = await window.easynDesktop.saveFile(content, this.currentFileName);
      if (!res.canceled && res.fileName) {
        this.currentFileName = res.fileName;
        this.fileBadge.textContent = res.fileName;
      }
      return;
    }

    // Browser preview fallback using Blob download
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.currentFileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  _loadExternalProgram(fileName, content, { translatable = false } = {}) {
    this.currentLesson = null;
    this.currentFileName = fileName;
    this.lessonSelect.value = 'scratchpad';
    this.lessonCard.classList.add('hidden');
    this.fileBadge.textContent = fileName;
    this.baseSourceCode = translatable ? content : null;
    this.isUserModified = false;
    this.editor.setCode(translatable ? translateCodeComments(content) : content);
    this.compileAndReset();
  }

  loadGuideExample(title, code, recommendedPanels = []) {
    this.pause();
    const safeName = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24);
    this._loadExternalProgram(`example_${safeName || 'demo'}.easyn`, code, { translatable: true });
    if (Array.isArray(recommendedPanels) && recommendedPanels.length > 0) {
      for (const key of recommendedPanels) {
        if (key in this.panels) this.panels[key] = true;
      }
      if (this.panels.heap) this.panels.memory = true;
      this.applyPanelVisibility();
    }
    if (this._isMobileViewport()) {
      this.setMobileTab('code');
    }
  }

  loadShowcaseDemo(id, code, recommendedPanels = []) {
    this.pause();
    this._loadExternalProgram(`showcase_${id}.easyn`, code, { translatable: true });
    if (Array.isArray(recommendedPanels) && recommendedPanels.length > 0) {
      for (const key of recommendedPanels) {
        if (key in this.panels) this.panels[key] = true;
      }
      if (this.panels.heap) this.panels.memory = true;
      this.applyPanelVisibility();
    }
    if (this._isMobileViewport()) {
      this.setMobileTab('code');
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Compilation & Execution Controls                                         */
  /* ------------------------------------------------------------------------ */

  _scheduleCompile() {
    clearTimeout(this.compileTimer);
    this.compileTimer = setTimeout(() => {
      this.pause();
      this.compileAndReset();
    }, 260);
  }

  compileAndReset() {
    this._clearSleepTimer();
    const source = this.editor.getCode();
    const parsed = parseProgram(source);

    if (!parsed.ok) {
      this.hasCompileErrors = true;
      this.editor.setErrors(parsed.errors);
      this.statusPill.textContent = t('status.syntaxError');
      this.statusPill.className = 'status-pill status-error';
      this.narrationEl.textContent = `${t('editor.line', { line: parsed.errors[0].line })} ${parsed.errors[0].message}`;
      this._updateControlButtons();
      return false;
    }

    this.hasCompileErrors = false;
    this.editor.setErrors([]);
    this.vm.load(parsed.program);
    this.renderAll();
    return true;
  }

  stepForward() {
    if (this.hasCompileErrors) return;
    if (!this.vm.state) this.compileAndReset();
    if (this.vm.state.status === 'waiting_sleep') {
      this._finishSleep(false);
      return;
    }
    if (this.vm.state.status === 'waiting_input') {
      this.consoleView.inputField.focus();
      return;
    }
    if (this.vm.state.status === 'halted' || this.vm.state.status === 'error') {
      return;
    }

    this.vm.step();
    this.renderAll();

    if (this.vm.state.status === 'waiting_sleep') {
      this._beginSleepTimer();
    }
  }

  stepBack() {
    this.pause();
    this._clearSleepTimer();
    if (this.vm.stepBack()) {
      this.renderAll();
    }
  }

  toggleRun() {
    if (this.hasCompileErrors) return;
    if (this.isRunning) {
      this.pause();
      return;
    }

    // If program already finished, auto-reset before running again
    if (this.vm.state && (this.vm.state.status === 'halted' || this.vm.state.status === 'error')) {
      this.compileAndReset();
    }

    this.isRunning = true;
    this._updateControlButtons();
    this._scheduleNextRunTick();
  }

  pause() {
    this.isRunning = false;
    clearTimeout(this.runTimer);
    this.runTimer = null;
    this._updateControlButtons();
  }

  _getStepDelayMs() {
    const val = Number(this.speedSlider.value);
    // Slider 1..10 maps to 1/s, 2/s, 3/s, 4/s, 6/s, 10/s, 15/s, 25/s, 50/s, Max
    const rates = [1, 1, 2, 3, 4, 6, 10, 15, 25, 50, 120];
    const rate = rates[val] || 4;
    return Math.round(1000 / rate);
  }

  _scheduleNextRunTick() {
    if (!this.isRunning) return;
    clearTimeout(this.runTimer);

    this.runTimer = setTimeout(() => {
      if (!this.isRunning) return;

      const nextInst = this.vm.getNextInstruction();
      // Pause cleanly if we hit a user breakpoint (unless we're already stepping off it)
      if (
        nextInst &&
        this.editor.breakpoints.has(nextInst.line) &&
        this.vm.state.lastInstructionLine !== nextInst.line
      ) {
        this.pause();
        this.vm.state.narration = t('vm.pausedBreakpoint', { line: nextInst.line });
        this.renderAll();
        return;
      }

      this.vm.step();
      this.renderAll();

      const st = this.vm.state.status;
      if (st === 'halted' || st === 'error') {
        this.pause();
      } else if (st === 'waiting_sleep') {
        this._beginSleepTimer();
      } else if (st === 'waiting_input') {
        // Wait for user input; keep `isRunning` true so it resumes after submission!
        this._updateControlButtons();
      } else {
        this._scheduleNextRunTick();
      }
    }, this._getStepDelayMs());
  }

  /* ------------------------------------------------------------------------ */
  /* Async External Procedures (`sleep`, `input`)                             */
  /* ------------------------------------------------------------------------ */

  _beginSleepTimer() {
    this._clearSleepTimer();
    const wait = this.vm.state?.waitingFor;
    if (!wait || wait.type !== 'sleep') return;

    const totalMs = Math.max(0, wait.seconds * 1000);
    const startTime = performance.now();

    if (totalMs === 0) {
      this._finishSleep(this.isRunning);
      return;
    }

    this.consoleView.updateSleepProgress(0, wait.seconds);
    this.sleepInterval = setInterval(() => {
      const elapsedMs = performance.now() - startTime;
      this.consoleView.updateSleepProgress(elapsedMs / 1000, wait.seconds);
      if (elapsedMs >= totalMs) {
        this._finishSleep(this.isRunning);
      }
    }, 40);
  }

  _finishSleep(resumeIfRunning) {
    this._clearSleepTimer();
    if (this.vm.state?.status === 'waiting_sleep') {
      this.vm.completeSleep();
      this.renderAll();
      if (resumeIfRunning && this.isRunning) {
        this._scheduleNextRunTick();
      }
    }
  }

  _clearSleepTimer() {
    if (this.sleepInterval) {
      clearInterval(this.sleepInterval);
      this.sleepInterval = null;
    }
  }

  _handleConsoleInput(rawText) {
    const res = this.vm.submitInput(rawText);
    if (res.ok) {
      this.renderAll();
      if (this.isRunning) {
        this._scheduleNextRunTick();
      }
    }
    return res;
  }

  /* ------------------------------------------------------------------------ */
  /* Rendering & UI Binding                                                   */
  /* ------------------------------------------------------------------------ */

  renderAll() {
    const state = this.vm.state;
    if (!state) return;

    // 1. Status Pill & Narrator
    const statusLabelMap = {
      ready: this.isRunning ? t('status.running') : t('status.ready'),
      running: t('status.running'),
      waiting_sleep: t('status.waiting_sleep'),
      waiting_input: t('status.waiting_input'),
      halted: t('status.halted'),
      error: t('status.error'),
    };
    const pillClass = this.isRunning && state.status === 'ready' ? 'running' : state.status;
    this.statusPill.textContent = statusLabelMap[state.status] || state.status.toUpperCase();
    this.statusPill.className = `status-pill status-${pillClass}`;
    this.narrationEl.textContent = state.narration;

    // 2. Time-Travel History Slider
    const maxStep = Math.max(0, this.vm.history.length - 1);
    this.historySlider.max = String(maxStep);
    this.historySlider.value = String(this.vm.historyIndex);
    this.historyLabel.textContent = t('timeline.step', { cur: this.vm.historyIndex, max: maxStep });

    // 3. Editor active/last line highlighting
    const nextInst = this.vm.getNextInstruction();
    this.editor.setExecutionLines(nextInst ? nextInst.line : null, state.lastInstructionLine);

    // Sync CPU bit-width & signedness controls with current snapshot (important during time-travel!)
    if (this.bitWidthSelect) this.bitWidthSelect.value = String(state.bitWidth);
    if (this.signedModeSelect) this.signedModeSelect.value = state.signed ? 'signed' : 'unsigned';

    // 4. Panels
    this.registersView.render(state);
    this.videoView.render(state);
    this.bitsView.render(state);
    this.stackView.render(state);
    this.memoryView.render(state);
    this.consoleView.render(state);
    this._updateControlButtons();

    // Pulse mobile tab indicator dots when off-screen tabs update
    if (this._isMobileViewport()) {
      if (this.dotTabCalc && this.mobileTab !== 'calc' && state.changedRegisters.length > 0) {
        this.dotTabCalc.classList.remove('hidden');
      }
      if (this.dotTabMemory && this.mobileTab !== 'memory' && state.changedAddresses.length > 0) {
        this.dotTabMemory.classList.remove('hidden');
      }
    }
  }

  _updateControlButtons() {
    const st = this.vm.state?.status;
    const blocked = this.hasCompileErrors;

    this.btnRun.disabled = blocked;
    this.btnRun.classList.toggle('running', this.isRunning);
    this.btnRun.innerHTML = this.isRunning
      ? `<span class="icon">&#9208;</span> ${t('nav.pause')}`
      : `<span class="icon">&#9654;</span> ${t('nav.run')}`;

    this.btnStepForward.disabled =
      blocked || st === 'halted' || st === 'error' || st === 'waiting_input';

    this.btnStepBack.disabled = blocked || this.vm.historyIndex <= 0;
  }

  _bindControls() {
    this.lessonSelect.addEventListener('change', () => {
      this.loadLesson(this.lessonSelect.value);
    });

    this.bitWidthSelect.addEventListener('change', () => {
      this.pause();
      this.vm.setWordConfig({ bitWidth: Number(this.bitWidthSelect.value) });
      this.renderAll();
    });

    this.signedModeSelect.addEventListener('change', () => {
      this.pause();
      this.vm.setWordConfig({ signed: this.signedModeSelect.value === 'signed' });
      this.renderAll();
    });

    this.btnRun.addEventListener('click', () => this.toggleRun());
    this.btnStepForward.addEventListener('click', () => {
      this.pause();
      this.stepForward();
    });
    this.btnStepBack.addEventListener('click', () => this.stepBack());
    this.btnReset.addEventListener('click', () => {
      this.pause();
      this.compileAndReset();
    });

    document.getElementById('btn-open-file').addEventListener('click', () => this.openFile());
    document.getElementById('btn-save-file').addEventListener('click', () => this.saveFile());
    document.getElementById('btn-reference').addEventListener('click', () => {
      this.showcaseModal.close();
      this.referenceModal.toggle();
    });
    document.getElementById('btn-start-tour')?.addEventListener('click', () => {
      this.referenceModal.close();
      this.showcaseModal.close();
      this.welcomeTour.hideWelcome();
      this.welcomeTour.startTour();
    });
    document.getElementById('btn-showcase')?.addEventListener('click', () => {
      this.referenceModal.close();
      this.showcaseModal.toggle();
    });

    this.btnThemeToggle.addEventListener('click', () => {
      const isDark = document.body.classList.toggle('theme-dark');
      this.btnThemeToggle.innerHTML = isDark ? '&#9728;' : '&#9790;';
      this.btnThemeToggle.title = isDark ? t('nav.themeToLight') : t('nav.themeToDark');
    });

    // Lesson card buttons
    document.getElementById('btn-lesson-solution').addEventListener('click', () => {
      if (!this.currentLesson) return;
      this.pause();
      this.baseSourceCode = this.currentLesson.solution;
      this.isUserModified = false;
      this.editor.setCode(translateCodeComments(this.currentLesson.solution));
      this.compileAndReset();
    });
    document.getElementById('btn-lesson-reset').addEventListener('click', () => {
      if (!this.currentLesson) return;
      this.pause();
      this.baseSourceCode = this.currentLesson.code;
      this.isUserModified = false;
      this.editor.setCode(translateCodeComments(this.currentLesson.code));
      this.compileAndReset();
    });
    this.btnLessonToggle.addEventListener('click', () => {
      const collapsed = this.lessonCardBody.classList.toggle('hidden');
      this.btnLessonToggle.textContent = collapsed ? t('lesson.show') : t('lesson.hide');
    });

    // Speed slider readout
    const updateSpeedLabel = () => {
      const rates = ['1/s', '1/s', '2/s', '3/s', '4/s', '6/s', '10/s', '15/s', '25/s', '50/s', 'Max'];
      this.speedLabel.textContent = rates[Number(this.speedSlider.value)] || '4/s';
    };
    this.speedSlider.addEventListener('input', updateSpeedLabel);
    updateSpeedLabel();

    // Time-travel scrubber
    this.historySlider.addEventListener('input', () => {
      this.pause();
      this._clearSleepTimer();
      const idx = Number(this.historySlider.value);
      if (this.vm.jumpToStep(idx)) {
        this.renderAll();
      }
    });
  }

  _bindKeyboardAndDesktop() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F1') {
        e.preventDefault();
        this.referenceModal.toggle();
      } else if (e.key === 'Escape') {
        this.referenceModal.close();
        this.showcaseModal.close();
        this.viewPopover.classList.add('hidden');
        this.btnViewMenu.setAttribute('aria-expanded', 'false');
      } else if (e.key === 'F5') {
        e.preventDefault();
        this.toggleRun();
      } else if (e.key === 'F10' && e.shiftKey) {
        e.preventDefault();
        this.stepBack();
      } else if (e.key === 'F10') {
        e.preventDefault();
        this.pause();
        this.stepForward();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveFile();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        this.openFile();
      }
    });

    // Electron native menu actions
    if (window.easynDesktop?.onMenuAction) {
      window.easynDesktop.onMenuAction(({ action }) => {
        switch (action) {
          case 'new-file':
            this.loadLesson('scratchpad');
            break;
          case 'open-file':
            this.openFile();
            break;
          case 'save-file':
            this.saveFile();
            break;
          case 'toggle-run':
            this.toggleRun();
            break;
          case 'step-forward':
            this.pause();
            this.stepForward();
            break;
          case 'step-back':
            this.stepBack();
            break;
          case 'reset':
            this.pause();
            this.compileAndReset();
            break;
          case 'toggle-reference':
            this.referenceModal.toggle();
            break;
        }
      });
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__easynApp = new EasynApp();
});
