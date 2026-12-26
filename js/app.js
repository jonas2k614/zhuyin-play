import { ProgressStore } from './storage.js';
import { ZhuyinAudioEngine } from './audio.js';
import { ParticleSystem } from './engine/particles.js';
import {
  getSymbolsForLevel,
  createListeningRound,
  createToneRideRound,
  generateMathChallenge,
} from './game.js';

const TYPE_LABELS = {
  initial: '聲母',
  medial: '介音',
  final: '韻母',
};

const LEVEL_SHORT_LABELS = {
  1: 'Lv.1 基礎',
  2: 'Lv.2 進階',
  3: 'Lv.3 挑戰',
};

const TONE_SVG_PATHS = {
  flat: { d: 'M 16 28 L 64 28', color: '#54A0FF' },
  rising: { d: 'M 20 44 L 60 12', color: '#2ECC71' },
  dipping: { d: 'M 16 18 L 40 44 L 64 16', color: '#FF9F43' },
  falling: { d: 'M 20 12 L 60 44', color: '#FF6B6B' },
  dot: { d: 'M 40 28 L 40.1 28', color: '#9B59B6', isDot: true },
};

class ZhuyinPlayApp {
  constructor() {
    this.store = new ProgressStore();
    this.audio = new ZhuyinAudioEngine(
      () => this.store.getState().settings,
      (isSpeaking) => this.setSpeakingVisual(isSpeaking),
    );
    this.particles = new ParticleSystem(document.getElementById('celebration-canvas'));

    this.db = null;
    this.currentView = 'home';
    this.isCoolingDown = false;
    this.cooldownTimer = 0;

    // Double-tap Back buffer
    this.backConfirmArmed = false;
    this.backConfirmTimer = 0;

    // Explore state
    this.exploreIndex = 0;
    this.touchStartX = null;

    // Quiz state
    this.quizRound = [];
    this.quizIndex = 0;
    this.quizSolvedCurrent = false;

    // Tone Ride state
    this.toneRound = [];
    this.toneIndex = 0;
    this.toneSolvedCurrent = false;

    // Parental Gate state
    this.holdTimer = 0;
    this.holdStartTime = 0;
    this.holdTriggered = false;
    this.currentMath = null;
    this.pendingImport = null;

    this.cacheElements();
  }

  cacheElements() {
    this.el = {
      app: document.getElementById('app'),
      btnBack: document.getElementById('btn-back'),
      homeLevelPill: document.getElementById('home-level-pill'),
      homeStarsPill: document.getElementById('home-stars-pill'),
      totalStarsCount: document.getElementById('total-stars-count'),
      roundProgress: document.getElementById('round-progress'),
      btnParentLock: document.getElementById('btn-parent-lock'),
      holdRingFg: document.getElementById('hold-ring-fg'),
      toast: document.getElementById('toast-banner'),

      views: {
        home: document.getElementById('view-home'),
        explore: document.getElementById('view-explore'),
        quiz: document.getElementById('view-quiz'),
        tone: document.getElementById('view-tone'),
      },

      // Explore
      exploreSymbolCard: document.getElementById('explore-symbol-card'),
      btnSymbolPicker: document.getElementById('btn-symbol-picker'),
      exploreTypeBadge: document.getElementById('explore-type-badge'),
      exploreCardStars: document.getElementById('explore-card-stars'),
      exploreSymbolChar: document.getElementById('explore-symbol-char'),
      exploreMouthTip: document.getElementById('explore-mouth-tip'),
      exploreWordsRow: document.getElementById('explore-words-row'),
      btnExplorePrev: document.getElementById('btn-explore-prev'),
      btnExploreNext: document.getElementById('btn-explore-next'),
      btnExploreSpeak: document.getElementById('btn-explore-speak'),
      symbolPickerModal: document.getElementById('symbol-picker-modal'),
      symbolPickerGrid: document.getElementById('symbol-picker-grid'),
      btnPickerClose: document.getElementById('btn-picker-close'),
      speakerBtns: Array.from(document.querySelectorAll('.speaker-btn')),

      // Quiz
      quizPromptText: document.getElementById('quiz-prompt-text'),
      quizBubbles: document.getElementById('quiz-bubbles'),
      btnQuizSpeak: document.getElementById('btn-quiz-speak'),

      // Tone Ride
      toneFamilyBadge: document.getElementById('tone-family-badge'),
      toneTargetEmoji: document.getElementById('tone-target-emoji'),
      toneTargetWord: document.getElementById('tone-target-word'),
      toneTargetZhuyin: document.getElementById('tone-target-zhuyin'),
      toneTracks: document.getElementById('tone-tracks'),
      btnToneSpeak: document.getElementById('btn-tone-speak'),

      // Complete Overlay
      completeOverlay: document.getElementById('round-complete-overlay'),
      completeSummary: document.getElementById('complete-summary'),
      btnPlayAgain: document.getElementById('btn-play-again'),
      btnCompleteHome: document.getElementById('btn-complete-home'),

      // Parental Gate Modal
      gateModal: document.getElementById('parental-gate-modal'),
      gateQuestion: document.getElementById('gate-question'),
      gateAnswerInput: document.getElementById('gate-answer-input'),
      gateError: document.getElementById('gate-error'),
      btnGateCancel: document.getElementById('btn-gate-cancel'),
      btnGateSubmit: document.getElementById('btn-gate-submit'),

      // Parent Settings Modal
      settingsModal: document.getElementById('parent-settings-modal'),
      btnSettingsClose: document.getElementById('btn-settings-close'),
      levelOptBtns: Array.from(document.querySelectorAll('.level-opt-btn')),
      settingSpeechRate: document.getElementById('setting-speech-rate'),
      speechRateVal: document.getElementById('speech-rate-val'),
      settingCooldown: document.getElementById('setting-cooldown'),
      cooldownVal: document.getElementById('cooldown-val'),
      settingSoundFx: document.getElementById('setting-sound-fx'),
      settingTtsFallback: document.getElementById('setting-tts-fallback'),
      settingTtsVoice: document.getElementById('setting-tts-voice'),
      settingsUpdatedAt: document.getElementById('settings-updated-at'),
      btnExportJson: document.getElementById('btn-export-json'),
      inputImportJson: document.getElementById('input-import-json'),
      importPreviewBox: document.getElementById('import-preview-box'),
      importPreviewText: document.getElementById('import-preview-text'),
      btnImportCancel: document.getElementById('btn-import-cancel'),
      btnImportConfirm: document.getElementById('btn-import-confirm'),
      btnResetProgress: document.getElementById('btn-reset-progress'),
    };
  }

  async init() {
    this.registerServiceWorker();
    try {
      const res = await fetch('./data/zhuyin_db.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.db = await res.json();
    } catch (err) {
      this.showToast('題庫載入失敗，請重新整理頁面');
      console.error('Failed to load zhuyin_db.json', err);
      return;
    }

    this.bindEvents();
    this.updateHeaderMeta();
    this.switchView('home');
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('ServiceWorker registration failed:', err);
        });
      });
    }
  }

  bindEvents() {
    // Mode buttons on Home
    document.querySelectorAll('.mode-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playTap();
        const mode = btn.dataset.mode;
        if (mode === 'explore') this.startExplore();
        else if (mode === 'quiz') this.startListeningQuiz();
        else if (mode === 'tone') this.startToneRide();
      });
    });

    // Anti-accidental-touch Back button (double-tap buffer in active games)
    this.el.btnBack.addEventListener('click', () => {
      this.audio.unlock();
      if (this.currentView === 'explore') {
        this.audio.playTap();
        this.goHome();
        return;
      }
      if (!this.backConfirmArmed) {
        this.backConfirmArmed = true;
        this.showToast('再按一次回首頁', 3000);
        clearTimeout(this.backConfirmTimer);
        this.backConfirmTimer = setTimeout(() => {
          this.backConfirmArmed = false;
        }, 3000);
      } else {
        this.backConfirmArmed = false;
        clearTimeout(this.backConfirmTimer);
        this.hideToast();
        this.audio.playTap();
        this.goHome();
      }
    });

    // Explore interactions
    this.el.exploreSymbolCard.addEventListener('click', (e) => {
      if (e.target.closest('#btn-symbol-picker')) return;
      const sym = this.getCurrentExploreSymbol();
      if (!sym) return;
      this.audio.unlock();
      this.audio.playTap();
      this.audio.playSymbol(sym);
    });

    this.el.btnSymbolPicker.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.audio.playTap();
      this.openSymbolPicker();
    });

    this.el.btnPickerClose.addEventListener('click', () => {
      this.el.symbolPickerModal.classList.add('hidden');
    });

    this.el.btnExploreSpeak.addEventListener('click', () => {
      const sym = this.getCurrentExploreSymbol();
      if (!sym) return;
      this.audio.unlock();
      this.audio.playSymbol(sym);
    });

    this.el.btnExplorePrev.addEventListener('click', () => this.stepExplore(-1));
    this.el.btnExploreNext.addEventListener('click', () => this.stepExplore(1));

    // Swipe navigation on Explore stage
    this.el.views.explore.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) this.touchStartX = e.touches[0].clientX;
    }, { passive: true });

    this.el.views.explore.addEventListener('touchend', (e) => {
      if (this.touchStartX === null || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - this.touchStartX;
      this.touchStartX = null;
      if (Math.abs(dx) > 55) {
        this.stepExplore(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    // Quiz & Tone replay speakers
    this.el.btnQuizSpeak.addEventListener('click', () => {
      const q = this.quizRound[this.quizIndex];
      if (!q) return;
      this.audio.unlock();
      this.audio.playSymbol(q.target);
    });

    this.el.btnToneSpeak.addEventListener('click', () => {
      const q = this.toneRound[this.toneIndex];
      if (!q) return;
      this.audio.unlock();
      this.audio.playToneItem(q.family, q.item);
    });

    // Round Complete Overlay
    this.el.btnPlayAgain.addEventListener('click', () => {
      this.el.completeOverlay.classList.add('hidden');
      this.audio.playTap();
      if (this.currentView === 'quiz') this.startListeningQuiz();
      else if (this.currentView === 'tone') this.startToneRide();
    });

    this.el.btnCompleteHome.addEventListener('click', () => {
      this.el.completeOverlay.classList.add('hidden');
      this.audio.playTap();
      this.goHome();
    });

    // Parental Gate Lock: 2-second hold OR click for math challenge
    this.bindParentalGateLock();
    this.bindParentalGateModal();
    this.bindSettingsModal();
  }

  triggerCooldown(customMs) {
    const ms = customMs ?? this.store.getState().settings.cooldownMs ?? 700;
    this.isCoolingDown = true;
    this.el.app.classList.add('is-cooling-down');
    clearTimeout(this.cooldownTimer);
    this.cooldownTimer = setTimeout(() => {
      this.isCoolingDown = false;
      this.el.app.classList.remove('is-cooling-down');
    }, ms);
  }

  showToast(message, durationMs = 2400) {
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.hideToast(), durationMs);
  }

  hideToast() {
    this.el.toast.classList.add('hidden');
  }

  updateHeaderMeta() {
    const state = this.store.getState();
    this.el.homeLevelPill.textContent = LEVEL_SHORT_LABELS[state.activeLevel] || 'Lv.1 基礎';
    this.el.totalStarsCount.textContent = String(this.store.getTotalStars());
  }

  switchView(name) {
    this.currentView = name;
    this.backConfirmArmed = false;
    this.audio.stopSpeech();
    this.el.completeOverlay.classList.add('hidden');

    Object.entries(this.el.views).forEach(([key, section]) => {
      section.classList.toggle('active', key === name);
    });

    const isHome = name === 'home';
    const isRoundMode = name === 'quiz' || name === 'tone';
    this.el.btnBack.classList.toggle('hidden', isHome);
    this.el.homeLevelPill.classList.toggle('hidden', !isHome);
    this.el.homeStarsPill.classList.toggle('hidden', isRoundMode);
    this.el.roundProgress.classList.toggle('hidden', !isRoundMode);

    this.updateHeaderMeta();
  }

  goHome() {
    this.switchView('home');
  }

  renderRoundProgress(total, completed) {
    this.el.roundProgress.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const span = document.createElement('span');
      span.className = `progress-star ${i < completed ? 'filled' : ''}`;
      span.textContent = i < completed ? '⭐' : '☆';
      this.el.roundProgress.appendChild(span);
    }
  }

  /* ================= 1. EXPLORE MODE ================= */
  getUnlockedSymbols() {
    const level = this.store.getState().activeLevel;
    return getSymbolsForLevel(this.db.symbols, level);
  }

  getCurrentExploreSymbol() {
    const list = this.getUnlockedSymbols();
    if (list.length === 0) return null;
    const idx = ((this.exploreIndex % list.length) + list.length) % list.length;
    return list[idx];
  }

  startExplore() {
    this.exploreIndex = 0;
    this.switchView('explore');
    this.renderExploreCard(true);
  }

  stepExplore(delta) {
    if (this.isCoolingDown) return;
    this.triggerCooldown(350);
    this.audio.unlock();
    this.audio.playTap();
    const list = this.getUnlockedSymbols();
    if (list.length === 0) return;
    this.exploreIndex = (this.exploreIndex + delta + list.length) % list.length;
    this.renderExploreCard(true);
  }

  renderExploreCard(autoSpeak = false) {
    const sym = this.getCurrentExploreSymbol();
    if (!sym) return;

    const prog = this.store.getSymbolProgress(sym.id);
    const starsStr = '★'.repeat(prog.stars) + '☆'.repeat(3 - prog.stars);

    this.el.exploreTypeBadge.textContent = `${TYPE_LABELS[sym.type] || '注音'} · ${this.exploreIndex + 1}/${this.getUnlockedSymbols().length}`;
    this.el.exploreCardStars.textContent = starsStr;
    this.el.exploreSymbolChar.textContent = sym.symbol;
    this.el.exploreMouthTip.textContent = sym.mouth_tip;

    this.el.exploreWordsRow.innerHTML = '';
    sym.words.forEach((w, wordIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'word-card';

      const visual = document.createElement('div');
      visual.className = 'word-visual';

      // Fault-tolerant image loader: falls back cleanly to emoji on error
      if (w.image) {
        const img = document.createElement('img');
        img.src = w.image;
        img.alt = w.word;
        img.onerror = () => {
          visual.textContent = w.emoji;
        };
        visual.appendChild(img);
      } else {
        visual.textContent = w.emoji;
      }

      const label = document.createElement('div');
      label.className = 'word-label';
      label.textContent = w.word;

      const zhuyin = document.createElement('div');
      zhuyin.className = 'word-zhuyin';
      zhuyin.textContent = w.zhuyin;

      btn.append(visual, label, zhuyin);
      btn.addEventListener('click', () => {
        if (this.isCoolingDown) return;
        this.audio.unlock();
        this.audio.playTap();
        this.audio.playExploreWord(sym, w, wordIdx);
      });
      this.el.exploreWordsRow.appendChild(btn);
    });

    if (autoSpeak) {
      this.audio.playSymbol(sym);
    }
  }

  setSpeakingVisual(isSpeaking) {
    if (!this.el || !this.el.speakerBtns) return;
    this.el.speakerBtns.forEach((btn) => {
      btn.classList.toggle('is-speaking', isSpeaking);
    });
  }

  openSymbolPicker() {
    const list = this.getUnlockedSymbols();
    this.el.symbolPickerGrid.innerHTML = '';
    list.forEach((sym, idx) => {
      const prog = this.store.getSymbolProgress(sym.id);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `picker-cell ${idx === this.exploreIndex ? 'active' : ''}`;
      cell.innerHTML =
        `<span class="picker-cell-char">${sym.symbol}</span>` +
        `<span class="picker-cell-stars">${'★'.repeat(prog.stars)}${'☆'.repeat(3 - prog.stars)}</span>`;
      cell.addEventListener('click', () => {
        this.exploreIndex = idx;
        this.el.symbolPickerModal.classList.add('hidden');
        this.audio.playTap();
        this.renderExploreCard(true);
      });
      this.el.symbolPickerGrid.appendChild(cell);
    });
    this.el.symbolPickerModal.classList.remove('hidden');
  }

  /* ================= 2. LISTENING QUIZ MODE ================= */
  startListeningQuiz() {
    const state = this.store.getState();
    this.quizRound = createListeningRound(this.db.symbols, state.activeLevel, 5, Math.random, state.progress);
    this.quizIndex = 0;
    this.switchView('quiz');
    this.renderQuizQuestion();
  }

  renderQuizQuestion() {
    const q = this.quizRound[this.quizIndex];
    if (!q) return;

    this.quizSolvedCurrent = false;
    this.renderRoundProgress(this.quizRound.length, this.quizIndex);
    this.el.quizPromptText.textContent = `第 ${this.quizIndex + 1} 題：聽聽看是哪一個注音？`;

    this.el.quizBubbles.innerHTML = '';
    this.el.quizBubbles.classList.toggle('count-3', q.options.length === 3);

    q.options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bubble-btn';
      btn.textContent = opt.symbol;
      btn.dataset.symbolId = opt.id;
      btn.setAttribute('aria-label', `注音 ${opt.symbol}`);

      btn.addEventListener('click', () => this.handleQuizChoice(btn, opt, q));
      this.el.quizBubbles.appendChild(btn);
    });

    setTimeout(() => {
      if (this.currentView === 'quiz' && this.quizRound[this.quizIndex] === q) {
        this.audio.playSymbol(q.target);
      }
    }, 220);
  }

  handleQuizChoice(btn, chosen, question) {
    if (this.isCoolingDown || this.quizSolvedCurrent) return;
    this.audio.unlock();
    this.triggerCooldown();

    if (chosen.id === question.target.id) {
      this.quizSolvedCurrent = true;
      btn.classList.add('is-correct');
      this.audio.playCorrect();

      const rect = btn.getBoundingClientRect();
      this.particles.emitCelebration(rect.left + rect.width / 2, rect.top + rect.height / 2, 28);

      const { earnedNewStar } = this.store.recordAttempt(question.target.id, true);
      this.renderRoundProgress(this.quizRound.length, this.quizIndex + 1);
      this.el.quizPromptText.textContent = earnedNewStar
        ? `太棒了！${question.target.symbol} 獲得一顆新星星 ⭐`
        : `答對了！就是 ${question.target.symbol}！`;

      setTimeout(() => {
        if (this.currentView !== 'quiz') return;
        this.quizIndex += 1;
        if (this.quizIndex >= this.quizRound.length) {
          this.showRoundComplete('你完成了 5 題聽音找泡泡挑戰！');
        } else {
          this.renderQuizQuestion();
        }
      }, 1050);
    } else {
      // Zero-penalty gentle guidance
      btn.classList.add('is-wrong');
      btn.disabled = true;
      this.store.recordAttempt(question.target.id, false);
      this.audio.playGentleRetry();
      this.el.quizPromptText.textContent = '沒關係，再聽一次喔！';
      this.audio.playEncourageRetry().then(() => {
        if (this.currentView === 'quiz' && !this.quizSolvedCurrent) {
          setTimeout(() => this.audio.playSymbol(question.target), 260);
        }
      });
    }
  }

  /* ================= 3. TONE RIDE MODE ================= */
  startToneRide() {
    this.toneRound = createToneRideRound(this.db.tones, this.db.tone_families, 5);
    this.toneIndex = 0;
    this.switchView('tone');
    this.renderToneQuestion();
  }

  renderToneQuestion() {
    const q = this.toneRound[this.toneIndex];
    if (!q) return;

    this.toneSolvedCurrent = false;
    this.renderRoundProgress(this.toneRound.length, this.toneIndex);

    this.el.toneFamilyBadge.textContent = q.family.label;
    this.el.toneTargetEmoji.textContent = q.item.emoji;
    this.el.toneTargetWord.textContent = '聽聽看，這是哪一個溜滑梯？';
    this.el.toneTargetZhuyin.textContent = `${q.family.base} ？`;

    this.el.toneTracks.innerHTML = '';
    this.db.tones.forEach((tone) => {
      const spec = TONE_SVG_PATHS[tone.shape] || TONE_SVG_PATHS.flat;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tone-track-btn';
      btn.dataset.toneId = tone.id;

      const svgHtml = spec.isDot
        ? `<svg class="tone-svg" viewBox="0 0 80 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
             <circle cx="40" cy="28" r="6.5" fill="${spec.color}" />
             <text class="rider-star" x="40" y="28" text-anchor="middle" dominant-baseline="central" font-size="18">⭐</text>
           </svg>`
        : `<svg class="tone-svg" viewBox="0 0 80 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
             <path id="path-${tone.id}" d="${spec.d}" fill="none" stroke="${spec.color}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
             <text class="rider-star" font-size="20" text-anchor="middle" dominant-baseline="central">
               ⭐
               <animateMotion dur="0.75s" repeatCount="1" fill="freeze">
                 <mpath href="#path-${tone.id}" />
               </animateMotion>
             </text>
           </svg>`;

      btn.innerHTML = `${svgHtml}<span class="tone-track-label">${tone.name} ${tone.mark}</span>`;
      btn.addEventListener('click', () => this.handleToneChoice(btn, tone, q));
      this.el.toneTracks.appendChild(btn);
    });

    setTimeout(() => {
      if (this.currentView === 'tone' && this.toneRound[this.toneIndex] === q) {
        this.audio.playToneItem(q.family, q.item);
      }
    }, 240);
  }

  handleToneChoice(btn, tone, question) {
    if (this.isCoolingDown || this.toneSolvedCurrent) return;
    this.audio.unlock();
    this.triggerCooldown();

    if (tone.id === question.targetTone.id) {
      this.toneSolvedCurrent = true;
      btn.classList.add('is-correct', 'is-riding');
      this.audio.playToneSlide(tone.shape);
      setTimeout(() => this.audio.playCorrect(), 260);

      // Trigger SVG animateMotion replay
      const anim = btn.querySelector('animateMotion');
      if (anim && typeof anim.beginElement === 'function') {
        try {
          anim.beginElement();
        } catch {
          // ignore on unsupported engines
        }
      }

      this.el.toneTargetWord.textContent = `${question.item.char}（${question.item.phrase}）`;
      this.el.toneTargetZhuyin.textContent = `${question.item.zhuyin} · ${tone.name}`;

      const rect = btn.getBoundingClientRect();
      this.particles.emitCelebration(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);

      this.store.recordAttempt(tone.id, true);
      this.renderRoundProgress(this.toneRound.length, this.toneIndex + 1);

      setTimeout(() => {
        if (this.currentView !== 'tone') return;
        this.toneIndex += 1;
        if (this.toneIndex >= this.toneRound.length) {
          this.showRoundComplete('太厲害了！5 題聲調溜滑梯全部完成！');
        } else {
          this.renderToneQuestion();
        }
      }, 1250);
    } else {
      btn.classList.add('is-wrong');
      btn.disabled = true;
      this.store.recordAttempt(tone.id, false);
      this.audio.playGentleRetry();
      this.el.toneTargetWord.textContent = '再聽一次聲調喔！';
      this.audio.playEncourageRetry().then(() => {
        if (this.currentView === 'tone' && !this.toneSolvedCurrent) {
          setTimeout(() => this.audio.playToneItem(question.family, question.item), 260);
        }
      });
    }
  }

  showRoundComplete(summaryText) {
    this.audio.playRoundComplete();
    this.particles.emitCelebration(window.innerWidth / 2, window.innerHeight * 0.35, 50);
    this.el.completeSummary.textContent = summaryText;
    this.el.completeOverlay.classList.remove('hidden');
    this.updateHeaderMeta();
  }

  /* ================= PARENTAL GATE (2s HOLD + MATH) ================= */
  bindParentalGateLock() {
    const HOLD_DURATION_MS = 2000;
    const CIRCUMFERENCE = 176;

    const resetRing = () => {
      cancelAnimationFrame(this.holdTimer);
      this.holdTimer = 0;
      this.el.holdRingFg.style.strokeDashoffset = String(CIRCUMFERENCE);
    };

    const startHold = (e) => {
      e.preventDefault();
      this.holdTriggered = false;
      this.holdStartTime = performance.now();

      const step = (now) => {
        const elapsed = now - this.holdStartTime;
        const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
        this.el.holdRingFg.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - ratio));
        if (ratio >= 1) {
          this.holdTriggered = true;
          resetRing();
          this.openSettingsPanel();
          return;
        }
        this.holdTimer = requestAnimationFrame(step);
      };
      this.holdTimer = requestAnimationFrame(step);
    };

    const endHold = () => {
      if (!this.holdTimer) return;
      resetRing();
      if (!this.holdTriggered) {
        this.openMathGate();
      }
    };

    this.el.btnParentLock.addEventListener('pointerdown', startHold);
    this.el.btnParentLock.addEventListener('pointerup', endHold);
    this.el.btnParentLock.addEventListener('pointerleave', resetRing);
    this.el.btnParentLock.addEventListener('pointercancel', resetRing);
  }

  openMathGate() {
    this.currentMath = generateMathChallenge();
    this.el.gateQuestion.textContent = this.currentMath.prompt;
    this.el.gateAnswerInput.value = '';
    this.el.gateError.classList.add('hidden');
    this.el.gateModal.classList.remove('hidden');
    setTimeout(() => this.el.gateAnswerInput.focus(), 60);
  }

  bindParentalGateModal() {
    this.el.btnGateCancel.addEventListener('click', () => {
      this.el.gateModal.classList.add('hidden');
    });

    const verify = () => {
      if (!this.currentMath) return;
      const val = Number(this.el.gateAnswerInput.value.trim());
      if (val === this.currentMath.answer) {
        this.el.gateModal.classList.add('hidden');
        this.openSettingsPanel();
      } else {
        this.el.gateError.textContent = '答案不正確，請再試一次';
        this.el.gateError.classList.remove('hidden');
        this.currentMath = generateMathChallenge();
        this.el.gateQuestion.textContent = this.currentMath.prompt;
        this.el.gateAnswerInput.value = '';
      }
    };

    this.el.btnGateSubmit.addEventListener('click', verify);
    this.el.gateAnswerInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') verify();
    });
  }

  /* ================= PARENT SETTINGS PANEL ================= */
  openSettingsPanel() {
    const state = this.store.getState();
    this.el.levelOptBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.level) === state.activeLevel);
    });
    this.el.settingSpeechRate.value = String(state.settings.speechRate);
    this.el.speechRateVal.textContent = `${state.settings.speechRate.toFixed(2)}x`;
    this.el.settingCooldown.value = String(state.settings.cooldownMs);
    this.el.cooldownVal.textContent = `${state.settings.cooldownMs} ms`;
    this.el.settingSoundFx.checked = state.settings.soundFx;
    this.el.settingTtsFallback.checked = state.settings.useTtsFallback;

    // Populate available Chinese Web Speech voices as fallback option
    const voices = this.audio.getAvailableChineseVoices();
    this.el.settingTtsVoice.innerHTML = '<option value="">自動選擇台灣國語（預設）</option>';
    voices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      this.el.settingTtsVoice.appendChild(opt);
    });
    this.el.settingTtsVoice.value = state.settings.ttsVoiceName || '';

    this.el.settingsUpdatedAt.textContent = `最後更新：${new Date(state.updatedAt).toLocaleString('zh-TW')}`;
    this.el.importPreviewBox.classList.add('hidden');
    this.pendingImport = null;

    this.el.settingsModal.classList.remove('hidden');
  }

  bindSettingsModal() {
    this.el.btnSettingsClose.addEventListener('click', () => {
      this.el.settingsModal.classList.add('hidden');
      this.updateHeaderMeta();
      if (this.currentView === 'explore') {
        this.exploreIndex = 0;
        this.renderExploreCard(false);
      }
    });

    this.el.levelOptBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvl = Number(btn.dataset.level);
        this.store.setActiveLevel(lvl);
        this.el.levelOptBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this.updateHeaderMeta();
        this.showToast(`已切換至 Lv.${lvl}`);
      });
    });

    this.el.settingSpeechRate.addEventListener('input', () => {
      const rate = Number(this.el.settingSpeechRate.value);
      this.el.speechRateVal.textContent = `${rate.toFixed(2)}x`;
      this.store.updateSettings({ speechRate: rate });
    });

    this.el.settingCooldown.addEventListener('input', () => {
      const cooldownMs = Number(this.el.settingCooldown.value);
      this.el.cooldownVal.textContent = `${cooldownMs} ms`;
      this.store.updateSettings({ cooldownMs });
    });

    this.el.settingSoundFx.addEventListener('change', () => {
      this.store.updateSettings({ soundFx: this.el.settingSoundFx.checked });
    });

    this.el.settingTtsFallback.addEventListener('change', () => {
      this.store.updateSettings({ useTtsFallback: this.el.settingTtsFallback.checked });
    });

    this.el.settingTtsVoice.addEventListener('change', () => {
      this.store.updateSettings({ ttsVoiceName: this.el.settingTtsVoice.value });
    });

    // Export JSON
    this.el.btnExportJson.addEventListener('click', () => {
      const json = this.store.exportBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zhuyin-play-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.showToast('已匯出學習進度備份檔');
    });

    // Import JSON with updatedAt comparison preview
    this.el.inputImportJson.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = this.store.parseBackupJson(text);
        this.pendingImport = parsed.state;
        const currentUpdated = new Date(this.store.getState().updatedAt).toLocaleString('zh-TW');
        const backupUpdated = new Date(parsed.summary.updatedAt).toLocaleString('zh-TW');
        this.el.importPreviewText.textContent =
          `備份時間：${backupUpdated}（目前裝置：${currentUpdated}）。` +
          `包含 ${parsed.summary.symbolCount} 個項目、共 ${parsed.summary.totalStars} 顆星，Lv.${parsed.summary.activeLevel}。確定覆蓋嗎？`;
        this.el.importPreviewBox.classList.remove('hidden');
      } catch (err) {
        this.showToast(err.message || '匯入失敗');
      }
    });

    this.el.btnImportCancel.addEventListener('click', () => {
      this.pendingImport = null;
      this.el.importPreviewBox.classList.add('hidden');
    });

    this.el.btnImportConfirm.addEventListener('click', () => {
      if (!this.pendingImport) return;
      this.store.applyImportedState(this.pendingImport);
      this.pendingImport = null;
      this.el.importPreviewBox.classList.add('hidden');
      this.openSettingsPanel();
      this.updateHeaderMeta();
      this.showToast('已成功匯入學習進度！');
    });

    // Reset Progress
    this.el.btnResetProgress.addEventListener('click', () => {
      if (window.confirm('確定要清除所有星星與學習紀錄嗎？此動作無法復原。')) {
        this.store.resetAll();
        this.openSettingsPanel();
        this.updateHeaderMeta();
        this.showToast('已重置學習紀錄');
      }
    });
  }
}

const app = new ZhuyinPlayApp();
app.init();
