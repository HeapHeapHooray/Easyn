/**
 * @file src/ui/tour.js
 * @description Welcome Page overlay (always displayed on entry) and Visual Spotlight Tour.
 *
 * Guides newcomers visually through Easyn's interface with an animated cutout spotlight,
 * smart viewport-clamped callouts, mobile tab switching, and temporary panel previews.
 */

import { LANGUAGES, getLang, setLang, t } from '../i18n/index.js';

const TOUR_STEPS = [
  {
    selector: '#lesson-select',
    titleKey: 'tour.step1.title',
    bodyKey: 'tour.step1.body',
    mobileTab: 'code',
  },
  {
    selector: '.editor-panel',
    titleKey: 'tour.step2.title',
    bodyKey: 'tour.step2.body',
    mobileTab: 'code',
  },
  {
    selector: '.topbar-controls',
    titleKey: 'tour.step3.title',
    bodyKey: 'tour.step3.body',
    mobileTab: 'code',
  },
  {
    selector: '.console-panel',
    titleKey: 'tour.step4.title',
    bodyKey: 'tour.step4.body',
    mobileTab: 'code',
  },
  {
    selector: '.registers-panel',
    titleKey: 'tour.step5.title',
    bodyKey: 'tour.step5.body',
    mobileTab: 'calc',
  },
  {
    selector: '#btn-view-menu',
    titleKey: 'tour.step6.title',
    bodyKey: 'tour.step6.body',
    mobileTab: 'calc',
  },
  {
    selector: '#pane-memory',
    titleKey: 'tour.step7.title',
    bodyKey: 'tour.step7.body',
    mobileTab: 'memory',
    previewPanels: { memory: true, stack: true, cpuPointers: true, heap: true },
  },
  {
    selector: '#btn-reference',
    titleKey: 'tour.step8.title',
    bodyKey: 'tour.step8.body',
    mobileTab: 'code',
  },
];

export class WelcomeAndTour {
  /**
   * @param {{
   *   getPanels: () => object,
   *   setPanels: (panels: object) => void,
   *   setMobileTab: (tab: string) => void,
   *   isMobile: () => boolean,
   * }} host
   */
  constructor(host) {
    this.host = host;

    // Welcome page elements
    this.welcomeOverlay = document.getElementById('welcome-overlay');
    this.welcomeLangSelect = document.getElementById('welcome-lang-select');
    this.btnTakeTour = document.getElementById('btn-take-tour');
    this.btnSkipTour = document.getElementById('btn-skip-tour');

    // Tour elements
    this.backdrop = document.getElementById('tour-backdrop');
    this.spotlight = document.getElementById('tour-spotlight');
    this.popover = document.getElementById('tour-popover');
    this.counterEl = document.getElementById('tour-step-counter');
    this.titleEl = document.getElementById('tour-step-title');
    this.bodyEl = document.getElementById('tour-step-body');
    this.dotsEl = document.getElementById('tour-dots');
    this.btnPrev = document.getElementById('btn-tour-prev');
    this.btnNext = document.getElementById('btn-tour-next');
    this.btnSkip = document.getElementById('btn-tour-skip');
    this.btnClose = document.getElementById('btn-tour-close');

    this.active = false;
    this.stepIndex = 0;
    this.savedPanels = null;

    this._initWelcomeLanguage();
    this._bindEvents();
  }

  _initWelcomeLanguage() {
    if (!this.welcomeLangSelect) return;
    this.welcomeLangSelect.innerHTML = LANGUAGES.map(
      (l) => `<option value="${l.code}">${l.label} · ${l.nativeName}</option>`
    ).join('');
    this.welcomeLangSelect.value = getLang();

    this.welcomeLangSelect.addEventListener('change', () => {
      setLang(this.welcomeLangSelect.value);
    });
  }

  syncLanguage() {
    if (this.welcomeLangSelect) {
      this.welcomeLangSelect.value = getLang();
    }
    if (this.active) {
      this._renderStep();
    }
  }

  _bindEvents() {
    this.btnTakeTour?.addEventListener('click', () => {
      this.hideWelcome();
      this.startTour();
    });

    this.btnSkipTour?.addEventListener('click', () => {
      this.hideWelcome();
    });

    this.btnPrev?.addEventListener('click', () => this.goToStep(this.stepIndex - 1));
    this.btnNext?.addEventListener('click', () => {
      if (this.stepIndex >= TOUR_STEPS.length - 1) {
        this.endTour();
      } else {
        this.goToStep(this.stepIndex + 1);
      }
    });

    this.btnSkip?.addEventListener('click', () => this.endTour());
    this.btnClose?.addEventListener('click', () => this.endTour());
    this.backdrop?.addEventListener('click', () => this.endTour());

    window.addEventListener('resize', () => {
      if (this.active) this._positionOverlay();
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.endTour();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (this.stepIndex >= TOUR_STEPS.length - 1) this.endTour();
        else this.goToStep(this.stepIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (this.stepIndex > 0) this.goToStep(this.stepIndex - 1);
      }
    });
  }

  /** Always show the welcome page on entry */
  showWelcome() {
    this.welcomeOverlay?.classList.remove('hidden');
  }

  hideWelcome() {
    this.welcomeOverlay?.classList.add('hidden');
  }

  startTour() {
    this.savedPanels = { ...this.host.getPanels() };
    this.active = true;
    this.stepIndex = 0;

    this.backdrop.classList.remove('hidden');
    this.spotlight.classList.remove('hidden');
    this.popover.classList.remove('hidden');

    this.goToStep(0);
  }

  endTour() {
    if (!this.active) return;
    this.active = false;
    this.backdrop.classList.add('hidden');
    this.spotlight.classList.add('hidden');
    this.popover.classList.add('hidden');

    if (this.savedPanels) {
      this.host.setPanels(this.savedPanels);
      this.savedPanels = null;
    }
    if (this.host.isMobile()) {
      this.host.setMobileTab('code');
    }
  }

  goToStep(idx) {
    if (idx < 0 || idx >= TOUR_STEPS.length) return;
    this.stepIndex = idx;
    const step = TOUR_STEPS[idx];

    // Temporarily reveal preview panels for Step 7 (RAM & Stack), otherwise keep calm Essential panels
    if (this.savedPanels) {
      if (step.previewPanels) {
        this.host.setPanels({ ...this.savedPanels, ...step.previewPanels });
      } else {
        this.host.setPanels({ ...this.savedPanels });
      }
    }

    if (this.host.isMobile() && step.mobileTab) {
      this.host.setMobileTab(step.mobileTab);
    }

    this._renderStep();
    requestAnimationFrame(() => {
      const target = document.querySelector(step.selector);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      requestAnimationFrame(() => this._positionOverlay());
    });
  }

  _renderStep() {
    const step = TOUR_STEPS[this.stepIndex];
    const total = TOUR_STEPS.length;

    this.counterEl.textContent = t('tour.counter', { cur: this.stepIndex + 1, total });
    this.titleEl.textContent = t(step.titleKey);
    this.bodyEl.textContent = t(step.bodyKey);

    this.btnPrev.disabled = this.stepIndex === 0;
    this.btnPrev.textContent = t('tour.prev');
    this.btnNext.textContent =
      this.stepIndex === total - 1 ? t('tour.finish') : t('tour.next');
    this.btnSkip.textContent = t('tour.skip');

    this.dotsEl.innerHTML = TOUR_STEPS.map(
      (_, i) => `<span class="tour-dot ${i === this.stepIndex ? 'active' : ''}"></span>`
    ).join('');
  }

  _positionOverlay() {
    if (!this.active) return;
    const step = TOUR_STEPS[this.stepIndex];
    const target = document.querySelector(step.selector);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;

    if (!target || target.offsetParent === null) {
      // Fallback: center popover nicely if element isn't visible
      this.spotlight.style.top = '-200px';
      this.spotlight.style.left = '-200px';
      this.spotlight.style.width = '0px';
      this.spotlight.style.height = '0px';

      const pRect = this.popover.getBoundingClientRect();
      this.popover.style.left = `${Math.max(12, (vw - pRect.width) / 2)}px`;
      this.popover.style.top = `${Math.max(12, (vh - pRect.height) / 2)}px`;
      return;
    }

    const rect = target.getBoundingClientRect();
    const sTop = Math.max(4, rect.top - pad);
    const sLeft = Math.max(4, rect.left - pad);
    const sWidth = Math.min(vw - sLeft - 4, rect.width + pad * 2);
    const sHeight = Math.min(vh - sTop - 4, rect.height + pad * 2);

    this.spotlight.style.top = `${sTop}px`;
    this.spotlight.style.left = `${sLeft}px`;
    this.spotlight.style.width = `${Math.max(24, sWidth)}px`;
    this.spotlight.style.height = `${Math.max(24, sHeight)}px`;

    // Smart placement for callout popover (below -> above -> left -> right -> clamped center)
    const pRect = this.popover.getBoundingClientRect();
    const pw = pRect.width || 340;
    const ph = pRect.height || 185;
    const gap = 14;

    let top;
    let left;

    if (sTop + sHeight + gap + ph <= vh - 10) {
      // Place below target
      top = sTop + sHeight + gap;
      left = sLeft + sWidth / 2 - pw / 2;
    } else if (sTop - gap - ph >= 10) {
      // Place above target
      top = sTop - gap - ph;
      left = sLeft + sWidth / 2 - pw / 2;
    } else if (sLeft - gap - pw >= 10) {
      // Place to the left of target (great for Column 3 RAM Map!)
      left = sLeft - gap - pw;
      top = sTop + Math.min(40, sHeight / 4);
    } else if (sLeft + sWidth + gap + pw <= vw - 10) {
      // Place to the right of target (great for Column 1 Editor!)
      left = sLeft + sWidth + gap;
      top = sTop + Math.min(40, sHeight / 4);
    } else {
      // Compact mobile fallback: anchor neatly at bottom of screen
      left = (vw - pw) / 2;
      top = vh - ph - 14;
    }

    left = Math.max(12, Math.min(vw - pw - 12, left));
    top = Math.max(12, Math.min(vh - ph - 12, top));

    this.popover.style.left = `${Math.round(left)}px`;
    this.popover.style.top = `${Math.round(top)}px`;
  }
}
