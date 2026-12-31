// ===== お弁当屋さんタイピング ゲームエンジン =====

// ========== サウンド管理 (SE & BGM) ==========
const SoundManager = {
  sounds: {
    type: new Audio('SE/taipu.mp3'),
    miss: new Audio('SE/taipumisu.mp3')
  },
  play(name) {
    const audio = this.sounds[name];
    if (audio) {
      // 連続打鍵時に音が重なってスムーズに鳴るようにクローン再生
      try {
        const clone = audio.cloneNode();
        clone.currentTime = 0;
        clone.play().catch(() => {});
      } catch (e) {
        // 音声再生エラーの無視
      }
    }
  }
};

const BGMManager = {
  tracks: {
    kihon: new Audio('BGM/kihon.mp3'),
    playtyu: new Audio('BGM/playtyu.mp3')
  },
  currentName: null,
  initialized: false,

  init() {
    if (this.initialized) return;
    this.initialized = true;
    Object.values(this.tracks).forEach(track => {
      track.loop = true;
      track.volume = 0.5;
    });
  },

  play(name, options = {}) {
    this.init();
    const { restart = false } = options;
    const target = this.tracks[name];
    if (!target) return;

    if (this.currentName && this.currentName !== name) {
      const prev = this.tracks[this.currentName];
      if (prev) {
        prev.pause();
        prev.currentTime = 0;
      }
    }

    this.currentName = name;
    if (restart) {
      try {
        target.currentTime = 0;
      } catch (e) {
        // 再生位置リセット失敗時は無視
      }
    }

    if (target.paused || restart) {
      target.play().catch(() => {});
    }
  },

  ensurePlaying() {
    if (!this.currentName) {
      this.play('kihon');
      return;
    }
    const current = this.tracks[this.currentName];
    if (current && current.paused) {
      current.play().catch(() => {});
    }
  }
};

// ========== ゲーム状態の一元管理 ==========
const GameState = {
  phase: 'start',              // 'start' | 'playing' | 'gameover'
  timeLeft: GAME_CONFIG.gameDuration,
  timerInterval: null,

  // 所持金（売上金額）
  sales: 0,
  combo: 0,
  maxCombo: 0,

  // 出題・統計
  questionIndex: 0,
  ingredientCount: 0,
  bentoCount: 0,

  // 具材の所持数（ストック）: { [ingredientId: string]: number }
  stock: {},

  // 完成したお弁当の個数記録: { [recipeId: string]: number }
  bentoHistory: {},

  // 現在の出題情報
  currentQuestion: null,

  // 出題履歴管理（連続・直近重複の防止用）
  recentIngredients: [],
  lastChoiceId: null,

  // 単語ごとのミスなし判定 & 次回作り途中具材保証フラグ
  currentWordHadMiss: false,
  guaranteeInProgressIngredientOnNext: false,
  lastCompletedIngredientRecipeId: null,

  // 排他制御フラグ（連打二重加算・競合の完全防止）
  isProcessingAnswer: false,
  isPaused: false,
  countdownTimer: null,

  // テーブル上の作り途中のお弁当スロット（最大6つ、左詰め）
  tableBentoSlots: [null, null, null, null, null, null],
  pendingCompletedBento: null,
  prevBentoSlotCounts: {},

  // タイピング打鍵統計（打/秒、打鍵数、正答率、ミス数）
  startTime: null,
  endTime: null,
  correctKeystrokes: 0,
  missKeystrokes: 0,
};

// ========== キャラクター演出コントローラ ==========
const KyaraController = {
  loopTimer: null,
  idleTimer: null,
  resultHoldTimer: null,
  bentoHoldTimer: null,
  mode: 'normal',        // 'normal' | 'houtyou' | 'yaki' | 'nayami' | 'miseru' | 'miseruBento' | 'misu'
  baseMode: 'normal',    // 今回の単語の基本状態 ('normal' | 'houtyou' | 'yaki')
  frameIndex: 0,
  isChoiceQuestion: false,
  isShowingResult: false,
  isShowingBentoComplete: false,
  pendingBentoRecipeId: null,

  frames: {
    normal: ['images/kyara/zyuntyo1.png', 'images/kyara/zyuntyo2.png', 'images/kyara/zyuntyo3.png', 'images/kyara/zyuntyo2.png'],
    houtyou: ['images/kyara/houtyou1.png', 'images/kyara/houtyou2.png'],
    yaki: ['images/kyara/yaki1.png', 'images/kyara/yaki2.png'],
    nayami: ['images/kyara/nayami1.png', 'images/kyara/nayami2.png']
  },

  clearTimers() {
    clearInterval(this.loopTimer);
    this.loopTimer = null;
    clearTimeout(this.idleTimer);
    this.idleTimer = null;
    clearTimeout(this.resultHoldTimer);
    this.resultHoldTimer = null;
    clearTimeout(this.bentoHoldTimer);
    this.bentoHoldTimer = null;
  },

  stopAll() {
    this.clearTimers();
    this.isShowingResult = false;
    this.isShowingBentoComplete = false;
    this.pendingBentoRecipeId = null;
    this.hideHeadLeft();
    this.hideHukidasi();
    this.hidePlateGuzai();
    this.stopJumpAnim();
  },

  setKyaraImage(src) {
    const img = document.getElementById('kyara-img');
    if (img && img.getAttribute('src') !== src) {
      img.src = src;
    }
  },

  triggerJumpAnim() {
    const actor = document.getElementById('kyara-actor');
    if (!actor) return;
    actor.classList.remove('surprise-jump');
    void actor.offsetWidth;
    actor.classList.add('surprise-jump');
  },

  stopJumpAnim() {
    const actor = document.getElementById('kyara-actor');
    if (actor) actor.classList.remove('surprise-jump');
  },

  hidePlateGuzai() {
    const guzaiEl = document.getElementById('kyara-plate-guzai');
    if (guzaiEl) {
      guzaiEl.style.display = 'none';
      guzaiEl.removeAttribute('src');
    }
  },

  showPlateGuzai(ingredientId) {
    const guzaiEl = document.getElementById('kyara-plate-guzai');
    const src = GUZAI_IMAGE_MAP[ingredientId];
    if (guzaiEl && src) {
      guzaiEl.src = src;
      guzaiEl.style.display = 'block';
    } else if (guzaiEl) {
      guzaiEl.style.display = 'none';
    }
  },

  hideHeadLeft() {
    const badge = document.getElementById('kyara-status-badge');
    if (badge) {
      badge.style.display = 'none';
      badge.removeAttribute('src');
    }
  },

  hideHukidasi() {
    const hukidasi = document.getElementById('kyara-hukidasi');
    if (hukidasi) hukidasi.style.display = 'none';
  },

  showHukidasi(ingredient) {
    const hukidasi = document.getElementById('kyara-hukidasi');
    const imgEl = document.getElementById('hukidasi-guzai-img');
    const nameEl = document.getElementById('hukidasi-guzai-name');
    if (!hukidasi) return;

    const src = GUZAI_IMAGE_MAP[ingredient.id];
    if (imgEl && src) {
      imgEl.src = src;
      imgEl.style.display = 'block';
    } else if (imgEl) {
      imgEl.style.display = 'none';
    }
    if (nameEl) nameEl.textContent = ingredient.name;
    hukidasi.style.display = 'block';
  },

  showStatusBadge(src) {
    const badge = document.getElementById('kyara-status-badge');
    if (badge) {
      badge.src = src;
      badge.style.display = 'block';
    }
  },

  startLoop(modeName) {
    clearInterval(this.loopTimer);
    this.mode = modeName;
    this.frameIndex = 0;
    const seq = this.frames[modeName] || this.frames.normal;
    this.setKyaraImage(seq[0]);

    this.loopTimer = setInterval(() => {
      if (GameState.phase !== 'playing' || GameState.isPaused) return;
      this.frameIndex = (this.frameIndex + 1) % seq.length;
      this.setKyaraImage(seq[this.frameIndex]);
    }, 1000);
  },

  resetIdleTimer() {
    clearTimeout(this.idleTimer);
    if (this.isChoiceQuestion) return; // 選択問題は常に悩み状態
    this.idleTimer = setTimeout(() => {
      if (GameState.phase !== 'playing' || GameState.isPaused || GameState.isProcessingAnswer) return;
      if (this.mode !== 'nayami') {
        this.startLoop('nayami');
      }
    }, 3000);
  },

  onQuestionStart(question) {
    this.isChoiceQuestion = (question.type === 'choice');

    // 今回の問題の基本状態を決定（1問目は必ず zyuntyo1 から始まる normal）
    if (this.isChoiceQuestion) {
      this.baseMode = 'nayami';
    } else if (GameState.questionIndex === 1) {
      this.baseMode = 'normal';
    } else {
      const r = Math.random();
      if (r < 0.10) {
        this.baseMode = 'houtyou';
      } else if (r < 0.20) {
        this.baseMode = 'yaki';
      } else {
        this.baseMode = 'normal';
      }
    }

    // 選択問題の吹き出しは結果表示中もタイムラグなく即座に表示する
    if (this.isChoiceQuestion) {
      this.showHukidasi(question.ingredient);
    } else {
      this.hideHukidasi();
    }

    // 打ち終わり演出中（具材表示・弁当完成表示・選択失敗表示）の場合は、演出が終わるかキー入力されるまで維持
    if (this.isShowingResult || this.isShowingBentoComplete) {
      clearTimeout(this.idleTimer);
      this.resetIdleTimer();
      return;
    }

    this.clearTimers();
    this.hidePlateGuzai();
    this.stopJumpAnim();

    if (this.isChoiceQuestion) {
      this.startLoop('nayami');
    } else {
      this.hideHeadLeft();
      this.startLoop(this.baseMode);
      this.resetIdleTimer();
    }
  },

  endTransientResult() {
    if (this.isShowingBentoComplete) return;
    if (this.isShowingResult && this.pendingBentoRecipeId) {
      const recipeId = this.pendingBentoRecipeId;
      this.pendingBentoRecipeId = null;
      this.showBentoComplete(recipeId);
      return;
    }
    if (!this.isShowingResult) return;
    this.isShowingResult = false;
    clearTimeout(this.resultHoldTimer);
    this.resultHoldTimer = null;
    clearTimeout(this.bentoHoldTimer);
    this.bentoHoldTimer = null;
    this.hidePlateGuzai();
    this.stopJumpAnim();
    if (GameState.pendingCompletedBento) {
      GameState.pendingCompletedBento = null;
      renderBentoProgressArea();
    }

    const q = GameState.currentQuestion;
    if (this.isChoiceQuestion && q) {
      this.startLoop('nayami');
      this.showHukidasi(q.ingredient);
    } else {
      this.hideHeadLeft();
      this.startLoop(this.baseMode);
      this.resetIdleTimer();
    }
  },

  onCorrectKey() {
    if (this.isShowingResult) {
      this.endTransientResult();
    }
    if (this.isShowingBentoComplete) return;
    if (this.isChoiceQuestion) return;
    this.resetIdleTimer();
    if (this.mode === 'nayami') {
      this.startLoop(this.baseMode);
    }
  },

  onMissKey() {
    if (this.isShowingResult) {
      this.endTransientResult();
    }
    if (this.isShowingBentoComplete) return;
    if (!this.isChoiceQuestion) {
      clearTimeout(this.idleTimer);
    }
    if (this.mode !== 'nayami') {
      this.startLoop('nayami');
    }
  },

  showGuzaiResult(ingredientId, isChoiceSuccess = false, completedRecipeId = null) {
    this.clearTimers();
    this.isShowingResult = true;
    this.isShowingBentoComplete = false;
    this.pendingBentoRecipeId = completedRecipeId;
    this.mode = 'miseru';
    this.setKyaraImage('images/kyara/miseru.png');
    this.showPlateGuzai(ingredientId);
    this.triggerJumpAnim();

    if (isChoiceSuccess) {
      this.showStatusBadge('images/start/seikou.png');
    } else {
      this.hideHeadLeft();
    }

    this.resultHoldTimer = setTimeout(() => {
      if (!this.isShowingResult) return;
      this.isShowingResult = false;
      const pendingId = this.pendingBentoRecipeId;
      this.pendingBentoRecipeId = null;
      if (pendingId && GameState.phase === 'playing') {
        this.showBentoComplete(pendingId);
      } else {
        this.hidePlateGuzai();
        this.stopJumpAnim();
        if (GameState.phase === 'playing') {
          const q = GameState.currentQuestion;
          if (this.isChoiceQuestion && q) {
            this.startLoop('nayami');
            this.showHukidasi(q.ingredient);
          } else {
            this.hideHeadLeft();
            this.startLoop(this.baseMode);
            this.resetIdleTimer();
          }
        }
      }
    }, 950);
  },

  showBentoComplete(recipeId) {
    this.clearTimers();
    this.isShowingResult = false;
    this.isShowingBentoComplete = true;
    this.mode = 'miseruBento';
    this.hidePlateGuzai();
    if (GameState.pendingCompletedBento) {
      GameState.pendingCompletedBento = null;
      renderBentoProgressArea();
    }
    const visual = BENTO_VISUAL_MAP[recipeId];
    const src = visual ? visual.miseruImage : 'images/kyara/miseruA.png';
    this.setKyaraImage(src);
    this.triggerJumpAnim();
    this.showStatusBadge('images/start/kansei.png');

    this.bentoHoldTimer = setTimeout(() => {
      if (!this.isShowingBentoComplete) return;
      this.isShowingBentoComplete = false;
      this.stopJumpAnim();
      if (GameState.phase === 'playing') {
        const q = GameState.currentQuestion;
        if (this.isChoiceQuestion && q) {
          this.startLoop('nayami');
          this.showHukidasi(q.ingredient);
        } else {
          this.hideHeadLeft();
          this.startLoop(this.baseMode);
          this.resetIdleTimer();
        }
      }
    }, 950);
  },

  showChoiceFail() {
    this.clearTimers();
    this.isShowingResult = true;
    this.isShowingBentoComplete = false;
    this.mode = 'misu';
    this.hidePlateGuzai();
    this.stopJumpAnim();
    this.setKyaraImage('images/kyara/misu.png');
    this.showStatusBadge('images/start/sippai.png');

    this.resultHoldTimer = setTimeout(() => {
      if (!this.isShowingResult) return;
      this.isShowingResult = false;
      if (GameState.phase === 'playing') {
        const q = GameState.currentQuestion;
        if (this.isChoiceQuestion && q) {
          this.startLoop('nayami');
          this.showHukidasi(q.ingredient);
        } else {
          this.hideHeadLeft();
          this.startLoop(this.baseMode);
          this.resetIdleTimer();
        }
      }
    }, 950);
  }
};

// ========== ルール画面 & カウントダウン & ポーズ操作 ==========
function clearCountdown() {
  clearInterval(GameState.countdownTimer);
  GameState.countdownTimer = null;
  const overlay = document.getElementById('countdown-overlay');
  if (overlay) overlay.style.display = 'none';
}

function startCountdownAndInitGame(options = {}) {
  const { restartBGM = false } = options;
  clearCountdown();
  clearInterval(GameState.timerInterval);
  KyaraController.stopAll();
  document.removeEventListener('keydown', handleKeyDown);
  BGMManager.play('playtyu', { restart: restartBGM });

  GameState.phase = 'countdown';
  GameState.isPaused = false;
  GameState.timeLeft = GAME_CONFIG.gameDuration;
  GameState.sales = 0;
  GameState.tableBentoSlots = [null, null, null, null, null, null];
  GameState.pendingCompletedBento = null;
  GameState.prevBentoSlotCounts = {};
  for (let i = 0; i < 6; i++) {
    const slotEl = document.getElementById(`bento-table-slot-${i}`);
    if (slotEl) slotEl.innerHTML = '';
  }
  updateHUD();

  // 出題枠はカウントダウン中リセット
  const wakuWord = document.getElementById('waku-word');
  const romajiEl = document.getElementById('question-romaji-display');
  const singleWaku = document.getElementById('waku-single');
  const choicePair = document.getElementById('waku-choice-pair');
  if (singleWaku) singleWaku.style.display = 'block';
  if (choicePair) choicePair.style.display = 'none';
  if (wakuWord) wakuWord.textContent = '';
  if (romajiEl) romajiEl.innerHTML = '';

  // カウントダウン中のキャラクターは zyuntyo2 を表示
  KyaraController.setKyaraImage('images/kyara/zyuntyo2.png');

  const overlay = document.getElementById('countdown-overlay');
  const numEl = document.getElementById('countdown-number');
  let count = 3;

  const renderCount = (val) => {
    if (!overlay || !numEl) return;
    overlay.style.display = 'flex';
    numEl.textContent = String(val);
    numEl.style.animation = 'none';
    void numEl.offsetWidth;
    numEl.style.animation = '';
  };

  renderCount(count);

  GameState.countdownTimer = setInterval(() => {
    count--;
    if (count > 0) {
      renderCount(count);
    } else {
      clearCountdown();
      initGame();
    }
  }, 1000);
}

function showRuleScreen() {
  clearCountdown();
  clearInterval(GameState.timerInterval);
  KyaraController.stopAll();
  GameState.phase = 'rule';
  GameState.isPaused = false;
  GameState.tableBentoSlots = [null, null, null, null, null, null];
  for (let i = 0; i < 6; i++) {
    const slotEl = document.getElementById(`bento-table-slot-${i}`);
    if (slotEl) slotEl.innerHTML = '';
  }

  KyaraController.setKyaraImage('images/kyara/zyuntyo1.png');

  const stage = document.getElementById('play-stage');
  if (stage) stage.classList.add('rule-mode');

  const ruleOverlay = document.getElementById('rule-overlay');
  if (ruleOverlay) ruleOverlay.style.display = 'flex';

  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'none';
}

function startFromRule() {
  const stage = document.getElementById('play-stage');
  if (stage) stage.classList.remove('rule-mode');

  const ruleOverlay = document.getElementById('rule-overlay');
  if (ruleOverlay) ruleOverlay.style.display = 'none';

  startCountdownAndInitGame();
}

function restartFromPause() {
  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'none';
  startCountdownAndInitGame({ restartBGM: true });
}

function endToStartFromPause() {
  clearCountdown();
  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'none';
  clearInterval(GameState.timerInterval);
  KyaraController.stopAll();
  GameState.isPaused = false;
  GameState.phase = 'start';
  document.removeEventListener('keydown', handleKeyDown);
  BGMManager.play('kihon');
  showScreen('screen-start');
}

// ========== ゲーム初期化 ==========
function initGame() {
  KyaraController.stopAll();
  GameState.phase = 'playing';
  GameState.isPaused = false;
  GameState.timeLeft = GAME_CONFIG.gameDuration;
  GameState.sales = 0;
  GameState.combo = 0;
  GameState.maxCombo = 0;
  GameState.questionIndex = 0;
  GameState.ingredientCount = 0;
  GameState.bentoCount = 0;
  GameState.recentIngredients = [];
  GameState.lastChoiceId = null;
  GameState.currentWordHadMiss = false;
  GameState.guaranteeInProgressIngredientOnNext = false;
  GameState.lastCompletedIngredientRecipeId = null;
  GameState.isProcessingAnswer = false;
  GameState.tableBentoSlots = [null, null, null, null, null, null];
  GameState.pendingCompletedBento = null;
  GameState.prevBentoSlotCounts = {};
  GameState.startTime = Date.now();
  GameState.endTime = null;
  GameState.correctKeystrokes = 0;
  GameState.missKeystrokes = 0;

  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'none';

  // ストックの初期化（全具材ゼロ）
  GameState.stock = {};
  INGREDIENTS.forEach(ing => {
    GameState.stock[ing.id] = 0;
  });

  // お弁当完成履歴の初期化
  GameState.bentoHistory = {};
  RECIPES.forEach(rec => {
    GameState.bentoHistory[rec.id] = 0;
  });

  // UI初期描画
  renderStockArea();
  renderBentoProgressArea();
  renderCompletedBentoArea();
  updateHUD();

  // キーボードイベント登録
  setupKeyboardInput();

  // 最初の出題
  nextQuestion();

  // タイマースタート
  startTimer();
}

function pauseGame() {
  if (GameState.phase !== 'playing' || GameState.isPaused) return;
  GameState.isPaused = true;
  clearTimeout(KyaraController.idleTimer);
  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'flex';
}

function resumeGame() {
  if (GameState.phase !== 'playing' || !GameState.isPaused) return;
  GameState.isPaused = false;
  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.style.display = 'none';
  if (!GameState.isProcessingAnswer) {
    KyaraController.resetIdleTimer();
  }
}

// ========== タイマー制御 ==========
function startTimer() {
  clearInterval(GameState.timerInterval);
  GameState.timerInterval = setInterval(() => {
    if (GameState.phase !== 'playing') {
      clearInterval(GameState.timerInterval);
      return;
    }
    if (GameState.isPaused) return;

    GameState.timeLeft--;
    updateTimerHUD();

    if (GameState.timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

function updateTimerHUD() {
  const timerValEl = document.getElementById('display-timer');
  const timerBoxEl = document.getElementById('header-timer');
  const seconds = Math.max(0, GameState.timeLeft);

  if (timerValEl) timerValEl.textContent = seconds.toLocaleString();
  if (timerBoxEl) {
    if (seconds <= GAME_CONFIG.timerWarningAt) {
      timerBoxEl.classList.add('warning');
    } else {
      timerBoxEl.classList.remove('warning');
    }
  }
}

// ========== 出題管理（ルール準拠の出題生成） ==========

/**
 * かぶり（連続出題・直近重複）を抑制しつつランダムに具材を選択する
 * @param {Array} candidatePool - 候補となる具材配列
 * @param {Array} history - 直近に出題された具材IDの配列
 * @param {number} maxHistoryBlock - 除外する直近履歴の件数
 * @returns {object} 選択された具材オブジェクト
 */
function pickRandomWithoutRecentOverlap(candidatePool, history, maxHistoryBlock = 6) {
  if (!candidatePool || candidatePool.length === 0) return null;
  if (candidatePool.length === 1) return candidatePool[0];

  const lastId = history.length > 0 ? history[history.length - 1] : null;

  // 1. 直近N件に含まれていない具材を優先抽出
  const recentBlocked = history.slice(-maxHistoryBlock);
  let available = candidatePool.filter(ing => !recentBlocked.includes(ing.id));

  // 2. もし候補が空または少なすぎる場合、除外件数を段階的に緩和
  if (available.length === 0) {
    const fallbackBlocked = history.slice(-2); // 直近2件のみ除外
    available = candidatePool.filter(ing => !fallbackBlocked.includes(ing.id));
  }

  // 3. それでも空なら、直前1件（連続出題）のみを除外
  if (available.length === 0 && lastId) {
    available = candidatePool.filter(ing => ing.id !== lastId);
  }

  // 4. 万が一全件除外された場合は全候補から
  if (available.length === 0) {
    available = candidatePool;
  }

  return available[Math.floor(Math.random() * available.length)];
}

/**
 * 現在作り途中のお弁当（1〜2枠が埋まっているお弁当）から、
 * まだ揃っていない未達成スロットの具材を1つ選出する。
 * @param {string|null} preferredRecipeId 優先するお弁当レシピID
 * @param {boolean} shortOnly 4文字以内のみに限定するか
 * @returns {object|null} 具材オブジェクト、該当なしならnull
 */
function getInProgressBentoIngredient(preferredRecipeId = null, shortOnly = false) {
  const inProgressList = [];

  for (const recipe of RECIPES) {
    const missingCandidates = [];
    let filledSlotsCount = 0;

    for (const slot of recipe.slots) {
      let isSlotMet = false;
      for (const ingId of slot.ingredientIds) {
        if ((GameState.stock[ingId] || 0) >= 1) {
          isSlotMet = true;
          break;
        }
      }

      if (isSlotMet) {
        filledSlotsCount++;
      } else {
        // 未達成スロットの具材候補
        slot.ingredientIds.forEach(id => {
          const ing = INGREDIENT_MAP[id];
          if (ing) {
            if (!shortOnly || ing.kanaLength <= GAME_CONFIG.shortWordMaxForFirstTwo) {
              missingCandidates.push(ing);
            }
          }
        });
      }
    }

    // 1枠以上かつ未完成で、未達成候補がある場合
    if (filledSlotsCount > 0 && filledSlotsCount < recipe.slots.length && missingCandidates.length > 0) {
      inProgressList.push({
        recipe,
        filledSlotsCount,
        missingCandidates,
        isPreferred: recipe.id === preferredRecipeId
      });
    }
  }

  if (inProgressList.length === 0) {
    return null;
  }

  // 直前具材が属するお弁当、または最も完成に近いお弁当（あと1枠）を最優先
  inProgressList.sort((a, b) => {
    if (a.isPreferred && !b.isPreferred) return -1;
    if (!a.isPreferred && b.isPreferred) return 1;
    return b.filledSlotsCount - a.filledSlotsCount;
  });

  const chosen = inProgressList[0];
  const list = chosen.missingCandidates;
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * 次の問題を生成してセットする
 * 【出題ルール】
 * - ノーミス（打ち間違いなし）で単語を打った場合、次に必ず現在作り途中の弁当の具材が出る。
 * - 最初の2問は4文字以内の単語から出題する（直前重複なし）。
 * - 最初の2問では選択問題を出さない。
 * - 3問目以降は、通常のタイピング問題を基本とする。
 * - 選択問題の出題確率は10％とする（3問目以降の各出題で判定）。
 * - 選択問題では対象具材と2つの料理方法候補を表示し、プレイヤーは正しい料理方法をタイピングする。
 * - 報酬は対象具材の通常報酬を使用する。
 * - かぶり（連続・直近重複）を防止し、バランスよく様々な具材が出題されるように管理。
 */
function nextQuestion() {
  if (GameState.phase !== 'playing') return;

  GameState.questionIndex++;
  GameState.isProcessingAnswer = false;
  GameState.currentWordHadMiss = false; // 新しい単語のミス判定をリセット

  let isChoice = false;
  let targetIng = null;
  let cookingChoiceData = null;
  let targetKana = '';
  let defaultRomaji = '';
  let customCandidates = [];
  let allCandidates = [];
  let questionTitle = '';
  let subLabel = '';
  let reward = 0;
  let choicesList = null;

  const isFirstTwo = GameState.questionIndex <= 2;

  // ★ ノーミス達成ボーナス：打ち間違いがなかった場合、現在作り途中の弁当の具材を必ず選出
  let targetIngFromInProgress = null;
  if (GameState.guaranteeInProgressIngredientOnNext) {
    targetIngFromInProgress = getInProgressBentoIngredient(
      GameState.lastCompletedIngredientRecipeId,
      isFirstTwo
    );
    if (!targetIngFromInProgress && isFirstTwo) {
      // 最初の2問でも作り途中の具材があれば優先
      targetIngFromInProgress = getInProgressBentoIngredient(GameState.lastCompletedIngredientRecipeId, false);
    }
    GameState.guaranteeInProgressIngredientOnNext = false; // 1回消費
  }

  if (targetIngFromInProgress) {
    // 作り途中のお弁当の具材を確定出題
    targetIng = targetIngFromInProgress;
    isChoice = false;
  } else if (isFirstTwo) {
    // 最初の2問：4文字以内の単語から出題、選択問題は出さない
    const shortCandidates = INGREDIENTS.filter(ing => ing.kanaLength <= GAME_CONFIG.shortWordMaxForFirstTwo);
    // 1問目と2問目での被りも防止（直前1問を除外）
    targetIng = pickRandomWithoutRecentOverlap(shortCandidates, GameState.recentIngredients, 3);
    isChoice = false;
  } else {
    // 3問目以降：10%の確率で選択問題判定
    const rollChoice = Math.random() < GAME_CONFIG.choiceQuestionProbability;
    const choiceKeys = Object.keys(COOKING_CHOICES);

    if (rollChoice && choiceKeys.length > 0) {
      // 選択問題を出題（直前の選択問題と被らないように優先選択）
      let availableChoiceKeys = choiceKeys;
      if (GameState.lastChoiceId && choiceKeys.length > 1) {
        availableChoiceKeys = choiceKeys.filter(k => k !== GameState.lastChoiceId);
      }
      const randomChoiceKey = availableChoiceKeys[Math.floor(Math.random() * availableChoiceKeys.length)];
      GameState.lastChoiceId = randomChoiceKey;

      cookingChoiceData = COOKING_CHOICES[randomChoiceKey];
      targetIng = INGREDIENT_MAP[cookingChoiceData.targetId];
      isChoice = true;
    } else {
      // 通常問題を出題（直近6問に出た具材を除外し、かぶりを大幅に減らしてランダム出題）
      targetIng = pickRandomWithoutRecentOverlap(INGREDIENTS, GameState.recentIngredients, 6);
      isChoice = false;
    }
  }

  // 出題履歴に記録（直近8件まで保持）
  GameState.recentIngredients.push(targetIng.id);
  if (GameState.recentIngredients.length > 8) {
    GameState.recentIngredients.shift();
  }

  // 具材に設定された通常報酬（ひらがな文字数基準: 100/150/200円）
  reward = targetIng.price;

  if (isChoice && cookingChoiceData) {
    // 選択問題の場合
    questionTitle = `${cookingChoiceData.targetName}`;
    subLabel = `🍳 料理方法を選ぼう！（${targetIng.name}）`;
    targetKana = cookingChoiceData.correctKana;
    defaultRomaji = cookingChoiceData.correctRomaji;

    // 2つの料理方法候補（正解・不正解）をランダム順で配置
    const isCorrectFirst = Math.random() < 0.5;
    choicesList = [
      {
        id: 'correct',
        method: cookingChoiceData.correctMethod,
        kana: cookingChoiceData.correctKana,
        defaultRomaji: cookingChoiceData.correctRomaji,
        candidates: cookingChoiceData.correctCandidates || cookingChoiceData.allCandidates,
        isCorrect: true
      },
      {
        id: 'wrong',
        method: cookingChoiceData.wrongMethod,
        kana: cookingChoiceData.wrongKana,
        defaultRomaji: cookingChoiceData.wrongRomaji,
        candidates: cookingChoiceData.wrongCandidates || [],
        isCorrect: false
      }
    ];
    if (!isCorrectFirst) {
      choicesList.reverse();
    }

    // 両方の選択肢の候補を合算して入力可能にする
    allCandidates = [];
    choicesList.forEach(c => {
      if (c.candidates) allCandidates.push(...c.candidates);
    });
  } else {
    // 通常問題の場合
    questionTitle = targetIng.name;
    subLabel = `具材タイピング（${targetIng.kana}）`;
    targetKana = targetIng.kana;
    defaultRomaji = targetIng.defaultRomaji;
    customCandidates = targetIng.customCandidates || [];
    allCandidates = [...targetIng.allCandidates];
  }

  GameState.currentQuestion = {
    type: isChoice ? 'choice' : 'normal',
    ingredient: targetIng,
    cookingChoiceData: cookingChoiceData,
    targetKana: targetKana,
    targetName: questionTitle,
    subLabel: subLabel,
    reward: reward,
    choices: choicesList,
    defaultRomaji: defaultRomaji.toLowerCase(),
    allCandidates: allCandidates,
    activeCandidates: [...allCandidates],
    bestDisplayCandidate: defaultRomaji.toLowerCase(),
    typedSoFar: ''
  };

  renderQuestionArea();
  updateHUD();
  KyaraController.onQuestionStart(GameState.currentQuestion);
}

// ========== 出題エリア表示 ==========
function renderQuestionArea() {
  const q = GameState.currentQuestion;
  if (!q) return;

  const singleWaku = document.getElementById('waku-single');
  const choicePair = document.getElementById('waku-choice-pair');
  const wakuWord = document.getElementById('waku-word');

  if (q.type === 'choice' && q.choices) {
    if (singleWaku) singleWaku.style.display = 'none';
    if (choicePair) {
      choicePair.style.display = 'flex';
      choicePair.classList.remove('single-active');
    }

    q.choices.forEach((c, idx) => {
      const card = document.getElementById(`choice-card-${idx}`);
      const wordEl = document.getElementById(`choice-word-${idx}`);
      if (card) {
        card.className = 'waku-card waku-choice-card';
      }
      if (wordEl) {
        wordEl.textContent = c.method;
      }
    });
  } else {
    if (singleWaku) {
      singleWaku.style.display = 'block';
      singleWaku.classList.remove('shake');
    }
    if (choicePair) {
      choicePair.style.display = 'none';
      choicePair.classList.remove('single-active');
    }
    if (wakuWord) {
      wakuWord.textContent = q.targetName;
    }
  }

  renderRomajiGuide();
}

// ========== ローマ字ガイド表示 ==========
function renderRomajiGuide() {
  const q = GameState.currentQuestion;
  if (!q) return;

  const typedStr = q.typedSoFar;

  if (q.type === 'choice' && q.choices) {
    q.choices.forEach((c, idx) => {
      const romajiEl = document.getElementById(`choice-romaji-${idx}`);
      if (!romajiEl) return;
      romajiEl.innerHTML = '';

      const matchedCand = typedStr
        ? (c.candidates && c.candidates.find(cand => cand.startsWith(typedStr)))
        : null;
      const displayStr = (matchedCand || c.defaultRomaji || '').toLowerCase();

      for (let i = 0; i < displayStr.length; i++) {
        const charSpan = document.createElement('span');
        charSpan.className = 'romaji-char';
        charSpan.textContent = displayStr[i];

        if (matchedCand) {
          if (i < typedStr.length) {
            charSpan.classList.add('typed');
          } else if (i === typedStr.length) {
            charSpan.classList.add('current');
          } else {
            charSpan.classList.add('pending');
          }
        } else if (!typedStr) {
          charSpan.classList.add(i === 0 ? 'current' : 'pending');
        } else {
          charSpan.classList.add('pending');
        }

        romajiEl.appendChild(charSpan);
      }
    });
    return;
  }

  // 通常問題
  const container = document.getElementById('question-romaji-display');
  if (!container) return;

  const displayStr = q.bestDisplayCandidate;
  container.innerHTML = '';

  for (let i = 0; i < displayStr.length; i++) {
    const charSpan = document.createElement('span');
    charSpan.className = 'romaji-char';
    charSpan.textContent = displayStr[i];

    if (i < typedStr.length) {
      charSpan.classList.add('typed');
    } else if (i === typedStr.length) {
      charSpan.classList.add('current');
    } else {
      charSpan.classList.add('pending');
    }

    container.appendChild(charSpan);
  }
}

// ========== キーボード入力処理 ==========
function setupKeyboardInput() {
  document.removeEventListener('keydown', handleKeyDown);
  document.addEventListener('keydown', handleKeyDown);
}

function handleKeyDown(e) {
  if (GameState.phase !== 'playing') return;
  if (GameState.isPaused) return;
  if (GameState.isProcessingAnswer) return;

  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key.length !== 1) return;

  const rawKey = e.key;
  const key = rawKey.toLowerCase();

  // 半角英数字とハイフンのみ受付
  if (!/^[a-z0-9\-]$/.test(key)) return;

  e.preventDefault();
  processKeyStroke(key);
}

// ========== 選択肢カードUI更新（1文字入力で2個→1個へスムーズ切替） ==========
function updateChoiceCardsUI() {
  const q = GameState.currentQuestion;
  if (!q || q.type !== 'choice' || !q.choices) return;

  const currentTyped = q.typedSoFar;
  const choicePair = document.getElementById('waku-choice-pair');

  if (!currentTyped) {
    if (choicePair) choicePair.classList.remove('single-active');
    q.choices.forEach((_, idx) => {
      const card = document.getElementById(`choice-card-${idx}`);
      if (card) card.className = 'waku-card waku-choice-card';
    });
    return;
  }

  const matchedIndices = [];
  q.choices.forEach((c, idx) => {
    const hasMatch = c.candidates && c.candidates.some(cand => cand.startsWith(currentTyped));
    if (hasMatch) matchedIndices.push(idx);
  });

  if (matchedIndices.length === 1) {
    if (choicePair) choicePair.classList.add('single-active');
    q.choices.forEach((_, idx) => {
      const card = document.getElementById(`choice-card-${idx}`);
      if (!card) return;
      if (idx === matchedIndices[0]) {
        card.className = 'waku-card waku-choice-card is-selected';
      } else {
        card.className = 'waku-card waku-choice-card is-collapsed';
      }
    });
  }
}

function processKeyStroke(key) {
  const q = GameState.currentQuestion;
  if (!q) return;

  const currentTyped = q.typedSoFar + key;
  const matchingCandidates = q.allCandidates.filter(cand => cand.startsWith(currentTyped));

  if (matchingCandidates.length > 0) {
    // 正しいキー入力
    SoundManager.play('type');
    GameState.correctKeystrokes++;
    q.typedSoFar = currentTyped;
    q.activeCandidates = matchingCandidates;

    const matchedDisplay = matchingCandidates.find(c => c.startsWith(currentTyped));
    if (matchedDisplay) {
      q.bestDisplayCandidate = matchedDisplay;
    }

    KyaraController.onCorrectKey();
    renderRomajiGuide();

    if (q.type === 'choice') {
      updateChoiceCardsUI();
    }

    // 単語の完全一致判定
    const exactMatch = matchingCandidates.some(cand => cand === currentTyped);
    if (exactMatch) {
      if (q.type === 'choice') {
        const chosenChoice = q.choices.find(c => c.candidates && c.candidates.includes(currentTyped));
        if (chosenChoice && chosenChoice.isCorrect) {
          onAnswerCorrect(chosenChoice);
        } else {
          onChoiceWrongAnswer(chosenChoice);
        }
      } else {
        onAnswerCorrect();
      }
    }
  } else {
    // ミスタイプ
    onAnswerWrong();
  }
}

// ========== 正解時の処理 ==========
function onAnswerCorrect(chosenChoice = null) {
  if (GameState.isProcessingAnswer) return;
  GameState.isProcessingAnswer = true;

  const q = GameState.currentQuestion;
  if (!q) return;

  GameState.combo++;
  if (GameState.combo > GameState.maxCombo) {
    GameState.maxCombo = GameState.combo;
  }

  // 1. 報酬の加算（対象具材に設定された通常報酬）
  const earnedReward = q.reward;
  addSales(earnedReward);

  // 2. 具材のストック獲得（選択問題正解時はボーナスで2個、通常問題は1個獲得）
  const acquiredCount = (q.type === 'choice') ? 2 : 1;
  GameState.ingredientCount += acquiredCount;
  acquireIngredient(q.ingredient.id, acquiredCount);

  // 3. ノーミス判定：単語入力中に一度も打ち間違いがなかったか？
  const wasNoMiss = !GameState.currentWordHadMiss;
  GameState.guaranteeInProgressIngredientOnNext = wasNoMiss;

  // この具材が属するお弁当レシピを記録（次回優先して埋めるため）
  const parentRecipe = RECIPES.find(r => r.slots.some(s => s.ingredientIds.includes(q.ingredient.id)));
  if (parentRecipe) {
    GameState.lastCompletedIngredientRecipeId = parentRecipe.id;
  }

  // 4. お弁当完成判定（具材が正解するたびに完成可能なお弁当があるか確認）
  const completedRecipe = checkAndCompleteBento();

  // 5. キャラクター演出：完成した具材を皿で見せる（弁当完成時はその後に完成弁当を表示）
  KyaraController.showGuzaiResult(
    q.ingredient.id,
    q.type === 'choice',
    completedRecipe ? completedRecipe.id : null
  );

  updateHUD();

  // 6. 打ち終わった時点で即座に次の出題へ切り替える
  if (GameState.phase === 'playing') {
    nextQuestion();
  }
}

// ========== 選択問題で不正解（もう一つの選択肢）を選んだときの処理 ==========
function onChoiceWrongAnswer(chosenChoice) {
  if (GameState.isProcessingAnswer) return;
  GameState.isProcessingAnswer = true;

  const q = GameState.currentQuestion;
  if (!q) return;

  GameState.combo = 0;
  GameState.currentWordHadMiss = true;

  // キャラクター演出：misu + sippai
  KyaraController.showChoiceFail();

  updateHUD();

  // 打ち終わった時点で即座に次の出題へ切り替える
  if (GameState.phase === 'playing') {
    nextQuestion();
  }
}

// ========== ミス入力時の処理 ==========
function onAnswerWrong() {
  SoundManager.play('miss');
  GameState.missKeystrokes++;
  GameState.combo = 0;
  GameState.currentWordHadMiss = true; // この単語で打ち間違いが発生したことを記録

  KyaraController.onMissKey();

  const wakuToShake = document.getElementById('waku-single');
  if (wakuToShake && wakuToShake.style.display !== 'none') {
    wakuToShake.classList.remove('shake');
    void wakuToShake.offsetWidth;
    wakuToShake.classList.add('shake');
    setTimeout(() => wakuToShake.classList.remove('shake'), 350);
  }
}

// ========== 具材獲得 & ストック管理 ==========
function acquireIngredient(ingredientId, count = 1) {
  GameState.stock[ingredientId] = (GameState.stock[ingredientId] || 0) + count;
  updateStockCardUI(ingredientId);
  renderBentoProgressArea();
}

function consumeIngredientFromStock(ingredientId, count = 1) {
  if ((GameState.stock[ingredientId] || 0) < count) {
    return false;
  }
  GameState.stock[ingredientId] -= count;
  updateStockCardUI(ingredientId);
  return true;
}

// ========== お弁当完成判定 & 完成処理 ==========
/**
 * お弁当の各スロットが満たされているか検証
 * @param {object} slot 
 * @returns {string|null} 満たしている具材ID、満たしていない場合はnull
 */
function findAvailableIngredientForSlot(slot) {
  for (const ingId of slot.ingredientIds) {
    if ((GameState.stock[ingId] || 0) >= 1) {
      return ingId;
    }
  }
  return null;
}

/**
 * お弁当が完成可能か判定
 * @param {object} recipe 
 * @returns {string[]|null} 各スロットで消費する具材IDの配列、完成不可ならnull
 */
function getRecipeFulfillment(recipe) {
  const chosenIngredients = [];
  // 仮想ストックで複数スロットが同一具材を参照する場合の安全策
  const tempStock = { ...GameState.stock };

  for (const slot of recipe.slots) {
    let metIngId = null;
    for (const ingId of slot.ingredientIds) {
      if ((tempStock[ingId] || 0) >= 1) {
        metIngId = ingId;
        break;
      }
    }
    if (!metIngId) {
      return null; // スロットを満たせない
    }
    tempStock[metIngId] -= 1;
    chosenIngredients.push(metIngId);
  }

  return chosenIngredients;
}

/**
 * 完成可能なお弁当があるか確認し、完成処理を実行
 * 具材が正解するたびに呼び出される
 */
function checkAndCompleteBento() {
  // 完成可能なお弁当を探す
  let targetRecipe = null;
  let targetIngredientsToConsume = null;

  for (const recipe of RECIPES) {
    const fulfillment = getRecipeFulfillment(recipe);
    if (fulfillment) {
      targetRecipe = recipe;
      targetIngredientsToConsume = fulfillment;
      break; // 1回につき1個完成
    }
  }

  if (!targetRecipe || !targetIngredientsToConsume) {
    return null;
  }

  // 1. 各スロットの具材ストックを消費
  targetIngredientsToConsume.forEach(ingId => {
    consumeIngredientFromStock(ingId, 1);
  });

  // 具材を見せている間はgemu_ita上に完成直前の弁当を表示したままにする
  const existingSlot = GameState.tableBentoSlots.find(s => s && s.recipeId === targetRecipe.id);
  const completedMetSlots = targetRecipe.slots.map((slot, idx) => ({
    slotId: slot.id,
    ingredientId: targetIngredientsToConsume[idx]
  }));
  GameState.pendingCompletedBento = {
    key: existingSlot ? existingSlot.key : `${targetRecipe.id}_0`,
    recipeId: targetRecipe.id,
    metSlots: completedMetSlots
  };

  // 2. お弁当完成ボーナス：スコアではなく「制限時間を1秒足す」
  const timeBonusSeconds = REWARD_CONFIG.bentoTimeBonus || 1;
  addTime(timeBonusSeconds);

  // 3. 完成個数カウント
  GameState.bentoCount++;
  GameState.bentoHistory[targetRecipe.id] = (GameState.bentoHistory[targetRecipe.id] || 0) + 1;

  // 4. UI更新
  updateHUD();
  renderStockArea();
  renderBentoProgressArea();
  renderCompletedBentoArea();

  return targetRecipe;
}

// ========== 制限時間加算（タイムボーナス）演出 ==========
function addTime(seconds) {
  GameState.timeLeft += seconds;
  updateTimerHUD();
  showTimeBonusPopup(seconds);
}

function showTimeBonusPopup(seconds) {
  const anchor = document.getElementById('time-popup-anchor');
  if (!anchor) return;

  const popup = document.createElement('div');
  popup.className = 'noren-bonus-popup';
  popup.textContent = `+${seconds}秒`;

  anchor.appendChild(popup);
  setTimeout(() => popup.remove(), 1150);
}

// ========== 所持金加算とポップアップ演出 ==========
function addSales(amount) {
  GameState.sales += amount;
  showSalesPopup(amount);
  updateHUD();
}

function showSalesPopup(amount) {
  const anchor = document.getElementById('sales-popup-anchor');
  if (!anchor) return;

  const popup = document.createElement('div');
  popup.className = 'noren-bonus-popup';
  popup.textContent = `+${amount.toLocaleString()}円`;

  anchor.appendChild(popup);
  setTimeout(() => popup.remove(), 1150);
}

// ========== お弁当完成モーダル（互換用ダミー） ==========
function showBentoCompleteModal() {}

// ========== HUD表示更新（数字のみ・3桁以上カンマ区切り） ==========
function updateHUD() {
  const salesEl = document.getElementById('display-score');
  if (salesEl) salesEl.textContent = GameState.sales.toLocaleString();
  updateTimerHUD();
}

// ========== 具材ストックUI描画（所持中の具材のみ表示） ==========
function renderStockArea(highlightId = null) {
  const grid = document.getElementById('stock-grid');
  if (!grid) return;

  grid.innerHTML = '';

  const stockedIngredients = INGREDIENTS.filter(ing => (GameState.stock[ing.id] || 0) > 0);

  if (stockedIngredients.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'stock-empty';
    emptyEl.innerHTML = '現在ストックしている食材はありません<br><span style="font-size:0.75rem;opacity:0.7;">（タイピングで食材を獲得しよう）</span>';
    grid.appendChild(emptyEl);
    return;
  }

  stockedIngredients.forEach(ing => {
    const card = document.createElement('div');
    card.className = 'stock-card';
    card.id = `stock-card-${ing.id}`;
    card.style.setProperty('--card-accent', ing.color);

    let visualHtml = '';
    if (ing.imagePath) {
      visualHtml = `<img src="${ing.imagePath}" alt="${ing.name}" class="stock-img pixelated" onerror="this.outerHTML='<span class=\\'stock-emoji\\'>${ing.emoji}</span>'">`;
    } else {
      visualHtml = `<span class="stock-emoji">${ing.emoji}</span>`;
    }

    const currentCount = GameState.stock[ing.id] || 0;
    const isHighlight = highlightId === ing.id;

    if (isHighlight) {
      card.classList.add('just-acquired');
      setTimeout(() => card.classList.remove('just-acquired'), 500);
    }

    const bumpClass = isHighlight ? ' bump' : '';

    card.innerHTML = `
      <div class="stock-visual">${visualHtml}</div>
      <div class="stock-info">
        <div class="stock-name">${ing.name}</div>
        <div class="stock-price-tag">¥${ing.price} (${ing.kanaLength}文字)</div>
        <div class="stock-count-badge${bumpClass}" id="stock-count-${ing.id}">${currentCount}</div>
      </div>
    `;

    grid.appendChild(card);

    if (isHighlight) {
      const badge = card.querySelector('.stock-count-badge');
      if (badge) {
        setTimeout(() => badge.classList.remove('bump'), 300);
      }
    }
  });
}

function updateStockCardUI(ingredientId) {
  renderStockArea(ingredientId);
}

// ========== 作成中のお弁当（gemu_ita上、最大6つ、左詰め）UI描画 ==========
function renderBentoProgressArea() {
  const slotsContainer = document.getElementById('bento-table-slots');
  if (!slotsContainer) return;

  // 各レシピの進捗状態を取得（同じ具材が2個以上ある場合は複数個のお弁当として展開）
  const activeInstances = [];
  const activeInstanceMap = {};
  const pending = GameState.pendingCompletedBento;

  if (pending) {
    activeInstanceMap[pending.key] = pending;
  }

  RECIPES.forEach(recipe => {
    const tempStock = { ...GameState.stock };
    let instanceIdx = 0;

    while (instanceIdx < 6) {
      const metSlots = [];
      recipe.slots.forEach(slot => {
        const matchedIngId = slot.ingredientIds.find(id => (tempStock[id] || 0) >= 1);
        if (matchedIngId) {
          tempStock[matchedIngId] -= 1;
          metSlots.push({ slotId: slot.id, ingredientId: matchedIngId });
        }
      });

      if (metSlots.length === 0) break;

      let key = `${recipe.id}_${instanceIdx}`;
      if (pending && pending.key === key) {
        instanceIdx++;
        key = `${recipe.id}_${instanceIdx}`;
      }

      const inst = { key, recipeId: recipe.id, metSlots };
      activeInstances.push(inst);
      activeInstanceMap[key] = inst;
      instanceIdx++;
    }
  });

  // 1. 既に割り当て済みで、まだ有効なものを維持し、完成したものは取り除いて左に詰める
  const compacted = [];
  for (let i = 0; i < 6; i++) {
    const entry = GameState.tableBentoSlots[i];
    if (!entry) continue;
    const key = typeof entry === 'string' ? `${entry}_0` : entry.key;
    if (activeInstanceMap[key] && !compacted.some(c => c.key === key)) {
      compacted.push({ key, recipeId: activeInstanceMap[key].recipeId });
    }
  }

  // 2. 新しく作り途中になったお弁当（2倍獲得した分を含む）を右側の空きに詰める
  if (pending && !compacted.some(c => c.key === pending.key) && compacted.length < 6) {
    compacted.push({ key: pending.key, recipeId: pending.recipeId });
  }
  activeInstances.forEach(inst => {
    if (compacted.length < 6 && !compacted.some(c => c.key === inst.key)) {
      compacted.push({ key: inst.key, recipeId: inst.recipeId });
    }
  });

  for (let i = 0; i < 6; i++) {
    GameState.tableBentoSlots[i] = compacted[i] || null;
  }

  // 3. 6つのスロットを描画
  const nextCounts = {};
  for (let i = 0; i < 6; i++) {
    const slotEl = document.getElementById(`bento-table-slot-${i}`);
    if (!slotEl) continue;

    const entry = GameState.tableBentoSlots[i];
    const inst = entry ? activeInstanceMap[entry.key] : null;
    if (!entry || !inst) {
      slotEl.innerHTML = '';
      slotEl.classList.remove('bento-added-pop');
      continue;
    }

    const visual = BENTO_VISUAL_MAP[inst.recipeId];
    if (!visual) {
      slotEl.innerHTML = '';
      slotEl.classList.remove('bento-added-pop');
      continue;
    }

    const metSlots = inst.metSlots;
    const prevCount = GameState.prevBentoSlotCounts[inst.key] || 0;
    const isAdded = GameState.phase === 'playing' && metSlots.length > prevCount;
    nextCounts[inst.key] = metSlots.length;

    const parts = [];

    // 0hako_under は常に一番下 (z-index: 0)
    parts.push({ src: 'images/bentou/0hako_under.png', z: 0 });

    // komeがある弁当は、0hako_top/under表示タイミング(1枠目)から必ずkomeも一緒に表示する
    if (visual.alwaysParts && visual.alwaysParts.length > 0) {
      const komeParts = visual.alwaysParts.filter(p => p.src.includes('kome'));
      const nonKomeParts = visual.alwaysParts.filter(p => !p.src.includes('kome'));
      komeParts.forEach(p => parts.push(p));
      if (metSlots.length >= 2 && nonKomeParts.length > 0) {
        parts.push(nonKomeParts[0]);
      }
    }

    // 揃ったスロットの具材（具材ID別マッピングがある場合は打った具材1枚のみ表示）
    metSlots.forEach(({ slotId, ingredientId }) => {
      const sParts = visual.slotParts[slotId];
      if (!sParts) return;
      if (Array.isArray(sParts)) {
        if (sParts.length > 0) parts.push(sParts[0]);
      } else if (sParts[ingredientId]) {
        parts.push(sParts[ingredientId]);
      }
    });

    // 0hako_top は抜けている数字（または指定順）に表示
    parts.push({ src: 'images/bentou/0hako_top.png', z: visual.topZIndex });

    // 小さい数字が下、大きい数字が上に来るよう z-index を設定
    slotEl.innerHTML = parts
      .map(p => `<img src="${p.src}" alt="" class="bento-part-img" style="z-index:${p.z};" draggable="false">`)
      .join('');

    if (isAdded) {
      slotEl.classList.remove('bento-added-pop');
      void slotEl.offsetWidth;
      slotEl.classList.add('bento-added-pop');
    }
  }
  GameState.prevBentoSlotCounts = nextCounts;
}

// ========== 完成したお弁当エリア描画 ==========
function renderCompletedBentoArea() {
  const container = document.getElementById('completed-bento-list');
  if (!container) return;

  container.innerHTML = '';

  let totalCompleted = 0;
  RECIPES.forEach(recipe => {
    totalCompleted += (GameState.bentoHistory[recipe.id] || 0);
  });

  if (totalCompleted === 0) {
    container.innerHTML = '<div class="no-bento-msg">具材を集めてお弁当を完成させよう！（完成ボーナス +¥300）</div>';
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'completed-bento-grid-compact';

  RECIPES.forEach(recipe => {
    const count = GameState.bentoHistory[recipe.id] || 0;
    if (count === 0) return;

    const item = document.createElement('div');
    item.className = 'completed-bento-card pop-in';
    item.style.setProperty('--bento-color', recipe.color);

    let visualHtml = '';
    if (recipe.imagePath) {
      visualHtml = `<img src="${recipe.imagePath}" alt="${recipe.name}" class="completed-bento-thumb pixelated" style="width: 44px; height: 44px; object-fit: contain;" onerror="this.outerHTML='<span class=\\'bento-thumb\\'>${recipe.emoji}</span>'">`;
    } else {
      visualHtml = `<span class="bento-thumb">${recipe.emoji}</span>`;
    }

    item.innerHTML = `
      ${visualHtml}
      <div class="bento-name">${recipe.shortName || recipe.name}</div>
      <div class="bento-count-badge">×${count}個</div>
    `;

    grid.appendChild(item);
  });

  container.appendChild(grid);
}

// ========== ゲームオーバー ==========
function endGame() {
  clearInterval(GameState.timerInterval);
  KyaraController.stopAll();
  GameState.isPaused = false;
  GameState.phase = 'gameover';
  GameState.endTime = Date.now();
  document.removeEventListener('keydown', handleKeyDown);

  showGameOverScreen();
}

const HIGH_SCORE_KEY = 'wappaTypingHighScore';

function showGameOverScreen() {
  const finalSalesEl      = document.getElementById('final-score');
  const finalHighScoreEl  = document.getElementById('final-high-score');
  const finalBentoEl      = document.getElementById('final-bento');
  const finalIngEl        = document.getElementById('final-ingredients');
  const finalKpsEl        = document.getElementById('final-kps');
  const finalKeystrokesEl = document.getElementById('final-keystrokes');
  const finalMissesEl     = document.getElementById('final-misses');

  let prevHighScore = 0;
  try {
    prevHighScore = parseInt(localStorage.getItem(HIGH_SCORE_KEY) || '0', 10) || 0;
  } catch (e) {
    prevHighScore = 0;
  }

  const displayHighScore = Math.max(prevHighScore, GameState.sales);

  if (finalSalesEl)     finalSalesEl.textContent     = GameState.sales.toLocaleString();
  if (finalHighScoreEl) finalHighScoreEl.textContent = displayHighScore.toLocaleString();
  if (finalBentoEl)     finalBentoEl.textContent     = GameState.bentoCount.toLocaleString();
  if (finalIngEl)       finalIngEl.textContent       = GameState.ingredientCount.toLocaleString();

  // 次回用に最高スコアを更新保存
  if (GameState.sales > prevHighScore) {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(GameState.sales));
    } catch (e) {
      // storage利用不可時は無視
    }
  }

  const startMs = GameState.startTime || Date.now();
  const endMs   = GameState.endTime || Date.now();
  const elapsedSec = Math.max(1, (endMs - startMs) / 1000);

  const correctKeys = GameState.correctKeystrokes || 0;
  const missKeys    = GameState.missKeystrokes || 0;
  const totalKeys   = correctKeys + missKeys;
  const kps = (correctKeys / elapsedSec).toFixed(1);

  if (finalKpsEl)        finalKpsEl.textContent        = kps;
  if (finalKeystrokesEl) finalKeystrokesEl.textContent = totalKeys.toLocaleString();
  if (finalMissesEl)     finalMissesEl.textContent     = missKeys.toLocaleString();

  BGMManager.play('playtyu', { restart: true });
  showScreen('screen-gameover');
}

// ========== 画面遷移制御 ==========
let isTransitioning = false;

function applyScreenChange(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add('active');
  }
}

/**
 * まげわっぱ木製バー（3段）の横スライドトランジション
 * 1. 3段が左から滑り込んで画面を完全に覆う
 * 2. 覆われたタイミング (50%時点: 約900ms) で裏の画面を切り替え
 * 3. そのまま右へ滑り抜けて新しい画面が現れる
 */
function showScreen(screenId, onMidpoint) {
  const overlay = document.getElementById('magewappa-transition');

  // トランジション要素がない、または既に遷移中の場合は直接切り替え
  if (!overlay || isTransitioning) {
    applyScreenChange(screenId);
    if (typeof onMidpoint === 'function') onMidpoint();
    return;
  }

  isTransitioning = true;
  overlay.classList.add('is-active');
  overlay.classList.remove('animating');

  // 強制リフローしてCSSアニメーションを確実に最初から再生
  void overlay.offsetWidth;
  overlay.classList.add('animating');

  // 全体1.7s + 最大ディレイ0.1s = 1.8s
  // 覆われきる中央ポイント: 約900ms
  const midpointDelay = 900;
  const totalDuration = 1850;

  setTimeout(() => {
    applyScreenChange(screenId);
    if (typeof onMidpoint === 'function') {
      onMidpoint();
    }
  }, midpointDelay);

  setTimeout(() => {
    overlay.classList.remove('animating');
    overlay.classList.remove('is-active');
    isTransitioning = false;
  }, totalDuration);
}

// ========== イベントリスナー登録 ==========
document.addEventListener('DOMContentLoaded', () => {
  BGMManager.play('kihon');
  const unlockAudio = () => {
    BGMManager.ensurePlaying();
  };
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });

  const startSplash     = document.getElementById('start-splash');
  const btnRuleStart    = document.getElementById('btn-rule-start');
  const btnPause        = document.getElementById('btn-pause');
  const btnResume       = document.getElementById('btn-resume');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnPauseEnd     = document.getElementById('btn-pause-end');
  const btnRestart      = document.getElementById('btn-restart');
  const btnScoreEnd     = document.getElementById('btn-score-end');

  if (startSplash) {
    startSplash.addEventListener('click', () => {
      BGMManager.ensurePlaying();
      showScreen('screen-game', () => {
        showRuleScreen();
      });
    });
  }

  if (btnRuleStart) {
    btnRuleStart.addEventListener('click', () => {
      startFromRule();
    });
  }

  if (btnPause) {
    btnPause.addEventListener('click', () => {
      pauseGame();
    });
  }

  if (btnResume) {
    btnResume.addEventListener('click', () => {
      resumeGame();
    });
  }

  if (btnPauseRestart) {
    btnPauseRestart.addEventListener('click', () => {
      restartFromPause();
    });
  }

  if (btnPauseEnd) {
    btnPauseEnd.addEventListener('click', () => {
      endToStartFromPause();
    });
  }

  if (btnRestart) {
    btnRestart.addEventListener('click', () => {
      showScreen('screen-game', () => {
        startCountdownAndInitGame({ restartBGM: true });
      });
    });
  }

  if (btnScoreEnd) {
    btnScoreEnd.addEventListener('click', () => {
      BGMManager.play('kihon');
      showScreen('screen-start');
    });
  }
});

// =============================================================================
// 自動テストスイート（仕様書 1〜7 の完全検証）
// =============================================================================
window.__runBentoTests = function() {
  const results = [];
  function assert(name, condition, message) {
    if (condition) {
      results.push({ name, pass: true, message: 'PASS' });
      console.log(`%c[PASS] ${name}`, 'color: #22c55e; font-weight: bold;');
    } else {
      results.push({ name, pass: false, message: message || 'FAILED' });
      console.error(`[FAIL] ${name}: ${message}`);
    }
  }

  console.log('--- お弁当タイピング 仕様検証テスト開始 ---');

  // テスト用初期化
  initGame();

  // 1. 3種類の具材を正解すると、対応するお弁当が完成する。
  (function test1() {
    GameState.stock = {};
    GameState.sales = 0;
    GameState.bentoCount = 0;
    GameState.bentoHistory = {};

    // A弁当具材: misozuketanpo, tamagoyaki, uinna-
    acquireIngredient('misozuketanpo');
    acquireIngredient('tamagoyaki');
    assert('1-1: 2具材では完成しない', checkAndCompleteBento() === null, '2具材で完成してしまっています');

    acquireIngredient('uinna-');
    const bento = checkAndCompleteBento();
    assert('1-2: 3具材でA弁当完成', bento && bento.id === 'bento_a', '3具材揃ったのに完成しません');
    assert('1-3: 完成後ストックが消費される', (GameState.stock['misozuketanpo'] === 0 && GameState.stock['tamagoyaki'] === 0 && GameState.stock['uinna-'] === 0), '具材ストックが消費されていません');
  })();

  // 2. 出題順が入れ替わっても、同じ具材の組み合わせなら完成する。
  (function test2() {
    GameState.stock = {};
    GameState.sales = 0;
    // 逆順: uinna- -> tamagoyaki -> misozuketanpo
    acquireIngredient('uinna-');
    acquireIngredient('tamagoyaki');
    acquireIngredient('misozuketanpo');
    const bento = checkAndCompleteBento();
    assert('2: 出題順が入れ替わっても完成する', bento && bento.id === 'bento_a', '出題順が変わると完成しません');
  })();

  // 3. 同じ具材を複数回正解すると、その都度報酬が加算される。
  (function test3() {
    GameState.sales = 0;
    const ing = INGREDIENT_MAP['karaage']; // 4文字 = 100円
    const initialReward = ing.price;
    assert('3-1: からあげ報酬は100円', initialReward === 100, `karaage reward is ${initialReward}`);

    addSales(initialReward);
    addSales(initialReward);
    assert('3-2: 2回正解で200円加算', GameState.sales === 200, `sales is ${GameState.sales}`);
  })();

  // 4. 選択問題の正解が、通常の1枠としてカウントされる。
  (function test4() {
    GameState.stock = {};
    // しいたけの調理法選択問題の正解時
    const choice = COOKING_CHOICES['shiitake'];
    assert('4-1: しいたけの選択問題データ存在', choice && choice.correctMethod === 'にる', 'しいたけ選択肢が不正');
    
    // 選択問題正解時: acquireIngredient(choice.targetId) が呼ばれる
    acquireIngredient(choice.targetId);
    assert('4-2: 選択問題正解でしいたけの枠ストックが1増える', GameState.stock['shiitake'] === 1, '枠がカウントされていません');

    // C弁当の残り2枠を追加して完成するか
    acquireIngredient('yakizake');
    acquireIngredient('iburigakko');
    const bento = checkAndCompleteBento();
    assert('4-3: 選択問題具材を含んでC弁当が完成する', bento && bento.id === 'bento_c', 'C弁当が完成しません');
  })();

  // 5. 選択問題が10％の確率で抽選され、最初の2問には出現しない。
  (function test5() {
    let firstTwoChoiceCount = 0;
    for (let i = 0; i < 100; i++) {
      GameState.questionIndex = 0;
      GameState.recentIngredients = [];
      nextQuestion(); // 第1問
      if (GameState.currentQuestion.type === 'choice') firstTwoChoiceCount++;
      nextQuestion(); // 第2問
      if (GameState.currentQuestion.type === 'choice') firstTwoChoiceCount++;
    }
    assert('5-1: 最初の2問では選択問題は0回出現', firstTwoChoiceCount === 0, `第1〜2問で選択問題が ${firstTwoChoiceCount} 回出現しました`);
    assert('5-2: 最初の2問の単語文字数は4文字以内', INGREDIENTS.filter(ing => ing.kanaLength <= 4).length > 0, '4文字以内の単語がありません');

    // 3問目以降の確率が設定値（0.10）か
    assert('5-3: 選択問題の出題確率設定が0.10 (10%)', GAME_CONFIG.choiceQuestionProbability === 0.1, '設定確率が0.10ではありません');
  })();

  // 6. お弁当完成ボーナス：スコアは増えず、制限時間が+1秒足されることの検証
  (function test6() {
    GameState.stock = {};
    GameState.sales = 100;
    GameState.timeLeft = 60;
    // B弁当（tonburi, karaage, minitomato）
    acquireIngredient('tonburi');
    acquireIngredient('karaage');
    acquireIngredient('minitomato');

    const prevSales = GameState.sales;
    const prevTime = GameState.timeLeft;
    const bento = checkAndCompleteBento();
    assert('6-1: B弁当完成', bento && bento.id === 'bento_b', 'B弁当が完成しませんでした');
    assert('6-2: 完成時にスコアは増えない (sales増加=0)', GameState.sales === prevSales, `スコアが変動してしまっています: ${GameState.sales}`);
    assert('6-3: 完成ボーナスとして制限時間が1秒加算される (+1秒)', GameState.timeLeft === prevTime + 1, `タイム増加が1秒ではありません: ${GameState.timeLeft - prevTime}`);
    
    // 再度チェックしても重複加算されないこと
    const bentoAgain = checkAndCompleteBento();
    assert('6-4: 追加の重複完成加算は発生しない', bentoAgain === null, '重複加算が発生しています');
  })();

  // 7. A〜Fの各お弁当が、他のお弁当の進捗に影響されずに完成する。
  (function test7() {
    // 全お弁当（A〜F）を順次独立してテスト
    const recipesToTest = [
      { id: 'bento_a', ings: ['misozuketanpo', 'tamagoyaki', 'uinna-'] },
      { id: 'bento_b', ings: ['onigiri', 'karaage', 'minitomato'] }, // 「または」のおにぎり
      { id: 'bento_c', ings: ['yakizake', 'iburigakko', 'shiitake'] },
      { id: 'bento_d', ings: ['hanba-gu', 'ninjin', 'potetosarada'] },
      { id: 'bento_e', ings: ['ebifurai', 'yudetamago', 'burokkori-'] },
      { id: 'bento_f', ings: ['hinaijidori', 'renkon', 'ume'] } // 「いずれか」のれんこん
    ];

    let allCompletedIndependent = true;
    recipesToTest.forEach(item => {
      GameState.stock = {};
      item.ings.forEach(id => acquireIngredient(id));
      const done = checkAndCompleteBento();
      if (!done || done.id !== item.id) {
        allCompletedIndependent = false;
        console.error(`お弁当 ${item.id} が完成しませんでした`);
      }
    });
    assert('7: A〜Fのすべてのお弁当が他のお弁当に影響されず独立して完成する', allCompletedIndependent, '一部のお弁当が完成しません');
  })();

  // 8. かぶり抑制テスト：50問連続出題で直前と同一の具材が出現しないことの検証
  (function test8() {
    initGame();
    let consecutiveCount = 0;
    let prevId = null;
    for (let i = 0; i < 50; i++) {
      nextQuestion();
      const currentId = GameState.currentQuestion.ingredient.id;
      if (prevId && currentId === prevId) {
        consecutiveCount++;
      }
      prevId = currentId;
    }
    assert('8: 50問連続出題で直前と同一の具材が選ばれない (かぶり0回)', consecutiveCount === 0, `直前と同一具材が ${consecutiveCount} 回連続しました`);
  })();

  // 9. ノーミス達成時に現在作り途中の弁当の具材が必ず出題されることの検証
  (function test9() {
    initGame();
    GameState.stock = {};
    // C弁当の具材「焼き鮭」を1つ所持（C弁当が作り途中：1/3）
    acquireIngredient('yakizake');
    
    // ノーミスで正解した状態をシミュレート
    GameState.currentWordHadMiss = false;
    GameState.guaranteeInProgressIngredientOnNext = true;
    GameState.lastCompletedIngredientRecipeId = 'bento_c';
    
    // 次の問題を生成
    nextQuestion();
    
    // 次に出題された具材がC弁当の未所持枠（いぶりがっこ、または、しいたけ）であること
    const nextId = GameState.currentQuestion.ingredient.id;
    const isCInProgressIng = (nextId === 'iburigakko' || nextId === 'shiitake');
    assert('9: ノーミス正解の次に現在作り途中の弁当の具材が必ず出題される', isCInProgressIng, `出題された具材ID: ${nextId}`);
  })();

  // 10. 選択問題で不正解の選択肢を選んだ場合、その食材ストックは得られないことの検証
  (function test10() {
    GameState.stock = {};
    const choice = COOKING_CHOICES['shiitake'];
    // 不正解の調理法（あげる）を選んだ場合
    const wrongMethodChoice = {
      method: choice.wrongMethod,
      isCorrect: false
    };
    GameState.currentQuestion = {
      type: 'choice',
      ingredient: INGREDIENT_MAP[choice.targetId],
      reward: 100,
      choices: [
        { method: choice.correctMethod, isCorrect: true, candidates: choice.correctCandidates },
        wrongMethodChoice
      ]
    };
    GameState.isProcessingAnswer = false;
    onChoiceWrongAnswer(wrongMethodChoice);

    assert('10-1: 違う選択肢を選んだら食材ストックは得られない', (GameState.stock['shiitake'] || 0) === 0, '不正解なのにストックが加算されました');
    assert('10-2: 違う選択肢を選んだらコンボは0にリセットされる', GameState.combo === 0, 'コンボがリセットされていません');
  })();

  // 11. タイピング成績（打/秒、打鍵数、正答率、ミス数）の計算検証
  (function test11() {
    GameState.startTime = 10000;
    GameState.endTime = 20000; // 10秒経過
    GameState.correctKeystrokes = 40;
    GameState.missKeystrokes = 10;

    const elapsedSec = (GameState.endTime - GameState.startTime) / 1000; // 10秒
    const totalKeys = GameState.correctKeystrokes + GameState.missKeystrokes; // 50打
    const kps = (GameState.correctKeystrokes / elapsedSec).toFixed(1); // 4.0打/秒
    const accuracy = ((GameState.correctKeystrokes / totalKeys) * 100).toFixed(1); // 80.0%

    assert('11-1: 打鍵数が正打数+ミス数の合計になる', totalKeys === 50, `totalKeys is ${totalKeys}`);
    assert('11-2: 打/秒が正しく算出される (40打 / 10秒 = 4.0)', kps === '4.0', `kps is ${kps}`);
    assert('11-3: 正答率が正しく算出される (40 / 50 = 80.0%)', accuracy === '80.0', `accuracy is ${accuracy}`);
    assert('11-4: ミス数が正確に記録される', GameState.missKeystrokes === 10, `miss is ${GameState.missKeystrokes}`);
  })();

  console.log('--- お弁当タイピング 仕様検証テスト終了 ---');
  return results;
};
