// ============================================================================
// 筋トレNOW スタジオ v4.9.4 — 石井亜美180°横開脚ストレッチ（1番ガニ股30秒〜全14種目フル構成・挨拶/末尾カット）
// （建設NOWニュースUI × ハイブリッド音声 × 発話中YouTube自動減衰 × 字幕完全OFF × 自動更新）
// ============================================================================

(function () {
  'use strict';

  const APP_VERSION = '4.9.4';
  const APP_BUILD_ID = '20261231-v494';
  const SHOKO_DUCK_VOLUME = 18; // ショウコさん発話中のYouTube背景音量（発話終了で100/85へ自動復帰）
  const PUBLIC_CDN_BASE = 'https://mattuuuuuuuuu75.github.io/workout-flow/';
  const HOTEL_CLOUD_META_ID = '_hotel_load_state';

  function configurePlaybackAudioSession() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}
  }
  configurePlaybackAudioSession();

  const DATA = window.WORKOUT_DATA;
  const STATIC_VOICES = window.SHOKO_AUDIO_MANIFEST || {};
  const RELAY_BASE_URL = 'https://workout-flow-gw-6z0fumwa.an.gateway.dev';
  const STORAGE_KEYS = {
    locationMode: 'flow40_location_mode_v2',
    durationMode: 'flow40_duration_mode_v1',
    durationModeDate: 'flow40_duration_mode_date_v1',
    plates: 'flow40_irotec_plates_v1',
    loadMap: 'flow40_bodyweight_load_v1',
    repsMap: 'flow40_reps_map_v1',
    sessionSetRepsLegacy: 'flow40_session_set_reps_v1',
    sessionSets: 'flow40_session_sets_v2',
    rpeMap: 'flow40_rpe_map_v1',
    morningCond: 'flow40_morning_cond_v1',
    customStretches: 'flow40_custom_stretches_v1',
    fixedStretchId: 'flow40_fixed_stretch_id_v1',
    lastStretchId: 'flow40_last_stretch_id_v1',
    lastMeditationId: 'flow40_last_meditation_id_v1',
    addonConfig: 'flow40_addon_config_v1',
    logs: 'flow40_workout_logs_v1',
    voiceEnabled: 'flow40_voice_enabled_v1',
    syncKey: 'flow40_sync_key_v1',
    pendingQueue: 'flow40_sync_pending_v1',
    lastSyncedAt: 'flow40_last_synced_at_v1',
    updateGuard: 'flow40_update_guard_v1',
    activeSession: 'flow40_active_session_v1'
  };

  // 出張ホテル・自重種目用の5段階負荷レベル定義
  const MAX_LOAD_LV = 5;
  const DEFAULT_LOAD_LV = 3;
  const BODYWEIGHT_LOAD_LEVELS = {
    1: { short: '軽め', detail: '膝つき・浅め角度（フォーム確認）' },
    2: { short: 'やや軽', detail: '通常角度・反動なしテンポ' },
    3: { short: '標準', detail: '標準負荷・3秒スロー戻し' },
    4: { short: '強め', detail: '足上げ高角度・タオル全力張力' },
    5: { short: '最大', detail: '片側高負荷・1秒静止・ジム重量' }
  };

  function getTodayJst() {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  // 自宅IROTECマシン12種目のメタ辞書
  const HOME_PLATE_EXERCISES = {};
  Object.values(DATA.homePlans || {}).forEach((plan) => {
    (plan.blocks || []).forEach((b) => {
      if (b.type === 'machine' && b.id && !b.hidePlates) {
        HOME_PLATE_EXERCISES[b.id] = {
          id: b.id,
          title: b.title,
          defaultPlates: b.defaultPlates || 5,
          sets: b.sets || 3
        };
      }
    });
  });

  let bootedFromAutoUpdate = false;

  function consumeSyncKeyFromUrl() {
    let foundKey = '';
    try {
      if (window.location.hash && window.location.hash.length > 1) {
        const hp = new URLSearchParams(window.location.hash.slice(1));
        foundKey = (hp.get('key') || hp.get('syncKey') || '').trim();
      }
      const sp = new URLSearchParams(window.location.search);
      if (!foundKey) {
        foundKey = (sp.get('key') || sp.get('syncKey') || '').trim();
      }
      const hadAutoUpdateParam = sp.has('_v');
      if (hadAutoUpdateParam) {
        bootedFromAutoUpdate = true;
        sp.delete('_v');
      }
      if (foundKey) {
        localStorage.setItem(STORAGE_KEYS.syncKey, foundKey);
        sp.delete('key');
        sp.delete('syncKey');
      }
      if (foundKey || hadAutoUpdateParam) {
        const qs = sp.toString();
        const cleanUrl = window.location.pathname + (qs ? '?' + qs : '');
        window.history.replaceState(null, '', cleanUrl);
      }
    } catch (_) {}
    return foundKey || (localStorage.getItem(STORAGE_KEYS.syncKey) || '').trim();
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function loadBool(key, fallback) {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === 'true';
  }

  function loadTodaySessionSets(initialPlateMap) {
    const todayIso = getTodayJst();
    const savedV2 = loadJson(STORAGE_KEYS.sessionSets, null);
    if (savedV2 && savedV2.date === todayIso && savedV2.sets && typeof savedV2.sets === 'object') {
      return savedV2.sets;
    }
    // v4.1 の同日セット回数データがあればシームレス引き継ぎ
    const legacy = loadJson(STORAGE_KEYS.sessionSetRepsLegacy, null);
    if (legacy && legacy.date === todayIso && legacy.sets && typeof legacy.sets === 'object') {
      const migrated = {};
      Object.entries(legacy.sets).forEach(([exId, setObj]) => {
        if (!setObj || typeof setObj !== 'object') return;
        migrated[exId] = {};
        const baseP = HOME_PLATE_EXERCISES[exId]
          ? initialPlateMap[exId] || HOME_PLATE_EXERCISES[exId].defaultPlates
          : null;
        Object.entries(setObj).forEach(([sIdx, rVal]) => {
          const rNum = Math.round(Number(rVal));
          if (Number.isFinite(rNum) && rNum > 0) {
            migrated[exId][sIdx] = { plates: baseP, reps: rNum };
          }
        });
      });
      return migrated;
    }
    return {};
  }

  // 筋トレ効率黄金順（大筋群 → 中筋群 → 小筋群・体幹）
  const STRENGTH_GOLDEN_ORDER = [1, 2, 4, 5];
  const STRENGTH_PART_META = {
    1: { dayKey: 1, dayName: '月曜', shortName: '胸', fullName: '胸（大胸筋）', isoDow: 1 },
    2: { dayKey: 2, dayName: '火曜', shortName: '背中', fullName: '背中（広背筋）', isoDow: 2 },
    4: { dayKey: 4, dayName: '木曜', shortName: '肩', fullName: '肩（三角筋・美姿勢）', isoDow: 4 },
    5: { dayKey: 5, dayName: '金曜', shortName: '腕・腹', fullName: '腕・加重腹筋', isoDow: 5 }
  };

  const SPLIT_LEVEL_DISPLAY = {
    1: '🌱 Lv.1 骨盤立て',
    2: '🖐️ Lv.2 指先タッチ',
    3: '✋ Lv.3 手のひら',
    4: '💪 Lv.4 肘がついた！',
    5: '🔥 Lv.5 胸ベター！',
    6: '🌟 Lv.6 160°大開脚！',
    7: '👑 Lv.7 180°完全股割り！'
  };

  function createDefaultAddonConfig(dateStr = getTodayJst()) {
    return {
      date: dateStr,
      addonDays: [],
      volumeMode: 'addon2', // 'addon2' | 'both2' | 'full'
      reverseOrder: false,
      excludedExIds: []
    };
  }

  function loadTodayAddonConfig() {
    const todayIso = getTodayJst();
    const raw = loadJson(STORAGE_KEYS.addonConfig, null);
    if (!raw || raw.date !== todayIso || typeof raw !== 'object') {
      return createDefaultAddonConfig(todayIso);
    }
    return {
      date: todayIso,
      addonDays: Array.isArray(raw.addonDays)
        ? raw.addonDays.map(Number).filter((d) => STRENGTH_GOLDEN_ORDER.includes(d))
        : [],
      volumeMode: ['addon2', 'both2', 'full'].includes(raw.volumeMode) ? raw.volumeMode : 'addon2',
      reverseOrder: Boolean(raw.reverseOrder),
      excludedExIds: Array.isArray(raw.excludedExIds) ? raw.excludedExIds.map(String) : []
    };
  }

  function saveTodayAddonConfig(cfg) {
    saveJson(STORAGE_KEYS.addonConfig, {
      ...createDefaultAddonConfig(getTodayJst()),
      ...(cfg || {}),
      date: getTodayJst()
    });
  }

  function saveTodaySessionSets(setsObj) {
    saveJson(STORAGE_KEYS.sessionSets, {
      date: getTodayJst(),
      sets: setsObj || {}
    });
  }

  // -------------------- State --------------------
  const initialPlateMap = loadJson(STORAGE_KEYS.plates, {});
  const state = {
    locationMode: resolveInitialLocation(), // 'home' | 'hotel'
    durationMode: resolveInitialDurationMode(), // 'full' | 'short' | 'care'
    selectedDay: resolveInitialDay(),
    selectedStretchId: null,
    selectedMeditationId: null,
    steps: [],
    currentIndex: 0,
    remainingSec: 0,
    stepTotalSec: 0,
    isRunning: false,
    hasStartedOnce: false,
    hasResumableSession: false,
    stepEndAtMs: 0,
    halfwayCueFired: false,
    lastBeepRemainSec: null,
    keepAliveOsc: null,
    keepAliveGain: null,
    voiceEnabled: loadBool(STORAGE_KEYS.voiceEnabled, true),
    showDemoPip: false,
    plateMap: initialPlateMap, // 自宅マシンの「次回初期セット枚数（＝最高枚数）」
    loadMap: loadJson(STORAGE_KEYS.loadMap, {}), // 出張ホテル・自重種目の「次回初期負荷Lv（＝最高Lv）」
    repsMap: loadJson(STORAGE_KEYS.repsMap, {}),
    todaySets: loadTodaySessionSets(initialPlateMap), // { [exId]: { [setIdx]: { plates, reps } } }
    editingSetOverride: null,
    editingSetExId: null,
    rpeMap: loadJson(STORAGE_KEYS.rpeMap, {}),
    morningCondition: (() => {
      const cached = loadJson(STORAGE_KEYS.morningCond, null);
      // 旧基準（objectiveScore10 未搭載・旧68bpm上限クランプ時代）のローカルキャッシュは破棄して新API基準へ即時更新
      if (cached && cached.objectiveScore10 === undefined) {
        try {
          localStorage.removeItem(STORAGE_KEYS.morningCond);
        } catch (_) {}
        return null;
      }
      return cached;
    })(),
    morningHealthPollTimer: null,
    morningHealthPollCount: 0,
    isRefreshingMorningHealth: false,
    addonConfig: loadTodayAddonConfig(),
    addonDraft: null,
    customStretches: loadJson(STORAGE_KEYS.customStretches, []),
    logs: loadJson(STORAGE_KEYS.logs, []),
    syncKey: consumeSyncKeyFromUrl(),
    syncStatus: 'unconfigured',
    lastSyncedAt: localStorage.getItem(STORAGE_KEYS.lastSyncedAt) || '',
    lastPullMs: 0,
    bootDateJst: getTodayJst(),
    sessionCompleted: false,
    pendingAppUpdate: null,
    lastUpdateCheckMs: 0,
    isCheckingUpdate: false,
    toastTimer: null,
    plateSyncTimers: {},
    plateSyncFns: {},
    timerHandle: null,
    demoLoopHandle: null,
    videoMonitorHandle: null,
    wakeLock: null,
    audioCtx: null,
    webAudioPrimed: false,
    htmlAudioBlessed: false,
    htmlAudioActivePlay: false,
    shokoSourceNode: null,
    shokoSpeakSeq: 0,
    isShokoSpeaking: false,
    ytVolumeRampTimer: null,
    duckSafetyTimer: null,
    shokoAudio: new Audio(),
    ytPlayer: null,
    ytReady: false,
    ytStepFailed: false,
    ytAudioUnlocked: false,
    ytPrimingInFlight: false,
    ytPrimingPromise: null,
    ytPrimingResolve: null,
    ytPrimeTimer: null,
    ytPrimedVideoId: '',
    ytPrimeTargetId: '',
    ytPrimeTargetStart: 0,
    ytLastPrimedAtMs: 0,
    videoLoadSeq: 0,
    videoStepLoadedAtMs: 0,
    videoStepSeekVerified: false,
    videoStepConfirmedPlaying: false,
    videoEffectiveEndSec: 0,
    lastAutoAdvancedStep: null,
    pendingVideoLoad: null
  };

  state.shokoAudio.preload = 'auto';
  state.shokoAudio.playsInline = true;
  try {
    state.shokoAudio.setAttribute('playsinline', '');
    state.shokoAudio.setAttribute('webkit-playsinline', '');
  } catch (_) {}

  // -------------------- DOM Elements --------------------
  const el = {
    body: document.body,
    appUpdateToast: document.getElementById('appUpdateToast'),
    appUpdateToastText: document.getElementById('appUpdateToastText'),
    appVersionBadge: document.getElementById('appVersionBadge'),
    locHomeBtn: document.getElementById('locHomeBtn'),
    locHotelBtn: document.getElementById('locHotelBtn'),
    appViewportLock: document.getElementById('appViewportLock'),
    durFullBtn: document.getElementById('durFullBtn'),
    durBurnBtn: document.getElementById('durBurnBtn'),
    durShortBtn: document.getElementById('durShortBtn'),
    durCareBtn: document.getElementById('durCareBtn'),
    daySwitcher: document.getElementById('daySwitcher'),
    overallStepText: document.getElementById('overallStepText'),
    overallRemainText: document.getElementById('overallRemainText'),
    overallProgressBar: document.getElementById('overallProgressBar'),
    openTimelineBtn: document.getElementById('openTimelineBtn'),
    openSyncModalBtn: document.getElementById('openSyncModalBtn'),
    syncIconEmoji: document.getElementById('syncIconEmoji'),
    syncStatusLabel: document.getElementById('syncStatusLabel'),
    voiceToggleBtn: document.getElementById('voiceToggleBtn'),
    openPoolModalBtn: document.getElementById('openPoolModalBtn'),
    openLogModalBtn: document.getElementById('openLogModalBtn'),
    streakBadge: document.getElementById('streakBadge'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),

    stagePane: document.getElementById('stagePane'),
    ytBadge: document.getElementById('ytBadge'),
    ytSafetyTip: document.getElementById('ytSafetyTip'),
    ytUnblockBtn: document.getElementById('ytUnblockBtn'),

    dayTag: document.getElementById('dayTag'),
    workoutMainTitle: document.getElementById('workoutMainTitle'),
    openAddonModalBtn: document.getElementById('openAddonModalBtn'),
    toggleDemoPipBtn: document.getElementById('toggleDemoPipBtn'),
    exerciseGuideImg: document.getElementById('exerciseGuideImg'),
    hwPulley: document.getElementById('hwPulley'),
    hwAttachment: document.getElementById('hwAttachment'),
    hwPinDisplay: document.getElementById('hwPinDisplay'),
    actionStepsRow: document.getElementById('actionStepsRow'),
    setupInstruction: document.getElementById('setupInstruction'),
    replayVoiceBtn: document.getElementById('replayVoiceBtn'),
    shokoAvatar: document.querySelector('.shoko-avatar'),
    idleHeroBanner: document.getElementById('idleHeroBanner'),
    heroResetBtn: document.getElementById('heroResetBtn'),
    heroStartBtn: document.getElementById('heroStartBtn'),

    morningConditionBar: document.getElementById('morningConditionBar'),
    controlPane: document.querySelector('.control-pane'),
    mcBadge: document.getElementById('mcBadge'),
    mcVitals: document.getElementById('mcVitals'),
    mcMessage: document.getElementById('mcMessage'),
    mcActionBtn: document.getElementById('mcActionBtn'),
    weeklyMissedBar: document.getElementById('weeklyMissedBar'),
    wmbText: document.getElementById('wmbText'),
    wmbOpenBtn: document.getElementById('wmbOpenBtn'),

    phasePill: document.getElementById('phasePill'),
    setDots: document.getElementById('setDots'),
    currentStepTitle: document.getElementById('currentStepTitle'),
    currentStepSub: document.getElementById('currentStepSub'),
    timerStateLabel: document.getElementById('timerStateLabel'),
    timerDigits: document.getElementById('timerDigits'),
    stepProgressFill: document.getElementById('stepProgressFill'),
    minus10Btn: document.getElementById('minus10Btn'),
    plus15Btn: document.getElementById('plus15Btn'),
    wakeIndicator: document.getElementById('wakeIndicator'),

    plateSelector: document.getElementById('plateSelector'),
    plateHeadingTitle: document.getElementById('plateHeadingTitle'),
    plateKgHint: document.getElementById('plateKgHint'),
    overloadBanner: document.getElementById('overloadBanner'),
    overloadText: document.getElementById('overloadText'),
    overloadAcceptBtn: document.getElementById('overloadAcceptBtn'),
    setLogStrip: document.getElementById('setLogStrip'),
    twinStepperGrid: document.getElementById('twinStepperGrid'),
    plateStepperWrap: document.getElementById('plateStepperWrap'),
    plateMinusBtn: document.getElementById('plateMinusBtn'),
    platePlusBtn: document.getElementById('platePlusBtn'),
    plateCountNum: document.getElementById('plateCountNum'),
    plateUnitLabel: document.getElementById('plateUnitLabel'),
    repsStepperWrap: document.getElementById('repsStepperWrap'),
    repsMinusBtn: document.getElementById('repsMinusBtn'),
    repsPlusBtn: document.getElementById('repsPlusBtn'),
    repsCountNum: document.getElementById('repsCountNum'),
    hotelInlineCue: document.getElementById('hotelInlineCue'),

    rpeFeedbackBox: document.getElementById('rpeFeedbackBox'),
    rpeHeadingTitle: document.getElementById('rpeHeadingTitle'),
    rpeRepsMinusBtn: document.getElementById('rpeRepsMinusBtn'),
    rpeRepsPlusBtn: document.getElementById('rpeRepsPlusBtn'),
    rpeRepsValueText: document.getElementById('rpeRepsValueText'),
    rpeStreakHint: document.getElementById('rpeStreakHint'),
    repQuickRow: document.getElementById('repQuickRow'),
    rpeBtnRow: document.getElementById('rpeBtnRow'),

    hotelTipBox: document.getElementById('hotelTipBox'),
    hotelTipText: document.getElementById('hotelTipText'),

    inlineSplitCheckBox: document.getElementById('inlineSplitCheckBox'),
    inlineSplitStatus: document.getElementById('inlineSplitStatus'),
    inlineSplitLevelBtns: document.getElementById('inlineSplitLevelBtns'),
    inlineSplitChips: document.getElementById('inlineSplitChips'),

    videoContextBox: document.getElementById('videoContextBox'),
    videoChannelTag: document.getElementById('videoChannelTag'),
    ytExternalLink: document.getElementById('ytExternalLink'),
    shuffleStretchBtn: document.getElementById('shuffleStretchBtn'),
    replayStepVideoBtn: document.getElementById('replayStepVideoBtn'),

    nextUpBar: document.getElementById('nextUpBar'),
    nextStepTitle: document.getElementById('nextStepTitle'),
    prevStepBtn: document.getElementById('prevStepBtn'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    nextStepBtn: document.getElementById('nextStepBtn'),

    timelineModal: document.getElementById('timelineModal'),
    timelineModalTitle: document.getElementById('timelineModalTitle'),
    timelineList: document.getElementById('timelineList'),

    poolModal: document.getElementById('poolModal'),
    meditationPoolGrid: document.getElementById('meditationPoolGrid'),
    stretchPoolGrid: document.getElementById('stretchPoolGrid'),
    addVideoForm: document.getElementById('addVideoForm'),
    customVideoUrl: document.getElementById('customVideoUrl'),
    customVideoTitle: document.getElementById('customVideoTitle'),
    customVideoStart: document.getElementById('customVideoStart'),
    customVideoMinutes: document.getElementById('customVideoMinutes'),

    logModal: document.getElementById('logModal'),
    logModalHeading: document.getElementById('logModalHeading'),
    logModalSyncBadge: document.getElementById('logModalSyncBadge'),
    hmStrength: document.getElementById('hmStrength'),
    hmCardio: document.getElementById('hmCardio'),
    hmFlex: document.getElementById('hmFlex'),
    hmMeditation: document.getElementById('hmMeditation'),
    sessionWeightsEditor: document.getElementById('sessionWeightsEditor'),
    sessionWeightsList: document.getElementById('sessionWeightsList'),
    manualSaveSessionBtn: document.getElementById('manualSaveSessionBtn'),
    manualSaveMeditationBtn: document.getElementById('manualSaveMeditationBtn'),
    logSyncFeedback: document.getElementById('logSyncFeedback'),
    weeklyStampRow: document.getElementById('weeklyStampRow'),
    splitLevelBtns: document.getElementById('splitLevelBtns'),
    splitQuickChips: document.getElementById('splitQuickChips'),
    splitMemoForm: document.getElementById('splitMemoForm'),
    splitMemoInput: document.getElementById('splitMemoInput'),
    recentLogsList: document.getElementById('recentLogsList'),

    syncModal: document.getElementById('syncModal'),
    syncModalBadge: document.getElementById('syncModalBadge'),
    syncModalDetail: document.getElementById('syncModalDetail'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    syncKeyForm: document.getElementById('syncKeyForm'),
    syncKeyInput: document.getElementById('syncKeyInput'),

    addonModal: document.getElementById('addonModal'),
    addonModalTitle: document.getElementById('addonModalTitle'),
    addonWeeklyGrid: document.getElementById('addonWeeklyGrid'),
    addonVolumeBtns: document.getElementById('addonVolumeBtns'),
    addonExDetails: document.getElementById('addonExDetails'),
    addonExGroups: document.getElementById('addonExGroups'),
    addonOrderPreview: document.getElementById('addonOrderPreview'),
    addonSwapOrderBtn: document.getElementById('addonSwapOrderBtn'),
    addonResetBtn: document.getElementById('addonResetBtn'),
    addonApplyBtn: document.getElementById('addonApplyBtn')
  };

  // -------------------- Fullscreen & Viewport Stabilization --------------------
  function isScrollablePortraitViewport() {
    return window.innerWidth <= 679 && window.innerHeight >= window.innerWidth;
  }

  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function isTextInputFocused() {
    const ae = document.activeElement;
    if (!ae || !ae.tagName) return false;
    const tag = ae.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(ae.isContentEditable);
  }

  // セッション開始前かつ最初の画面（STEP 1）の時だけコンディション切替・部位合体案内を表示し、開始後・次画面以降は右ペインを重量/回数操作に専念させる
  function isInitialPreStartStandby() {
    return !state.hasStartedOnce && !state.isRunning && state.currentIndex === 0;
  }

  function stabilizeFullscreenViewport() {
    const fs = isFullscreenActive();
    if (document.documentElement) {
      document.documentElement.dataset.fullscreen = fs ? '1' : '0';
    }
    if (el.fullscreenBtn) {
      el.fullscreenBtn.classList.toggle('fs-active', fs);
    }

    const lockEl = el.appViewportLock;
    if (lockEl) {
      // 旧仕様の visualViewport.offsetTop インライン top 指定は iPad Chrome 全画面＋YouTube再生時に下ずれ・上部黒帯を生むため常にクリアし CSS inset:0!important で物理上端(0px)に完全密着させる
      if (lockEl.style.top || lockEl.style.left || lockEl.style.width || lockEl.style.height) {
        lockEl.style.top = '';
        lockEl.style.left = '';
        lockEl.style.width = '';
        lockEl.style.height = '';
      }
    }

    if (isScrollablePortraitViewport() || isTextInputFocused()) {
      return;
    }

    try {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    } catch (_) {}
    if (
      document.documentElement &&
      (document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0)
    ) {
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
    }
    if (document.body && (document.body.scrollTop !== 0 || document.body.scrollLeft !== 0)) {
      document.body.scrollTop = 0;
      document.body.scrollLeft = 0;
    }
    if (lockEl && (lockEl.scrollTop !== 0 || lockEl.scrollLeft !== 0)) {
      lockEl.scrollTop = 0;
      lockEl.scrollLeft = 0;
    }
  }

  // -------------------- Helpers --------------------
  function resolveInitialLocation() {
    const params = new URLSearchParams(window.location.search);
    const qLoc = params.get('loc');
    if (qLoc === 'hotel' || qLoc === 'home') return qLoc;
    const saved = localStorage.getItem(STORAGE_KEYS.locationMode);
    return saved === 'hotel' ? 'hotel' : 'home';
  }

  function resolveInitialDurationMode() {
    const params = new URLSearchParams(window.location.search);
    const qMode = params.get('mode') || params.get('dur');
    if (qMode === 'full' || qMode === 'burn' || qMode === 'short' || qMode === 'care') return qMode;
    const savedDate = localStorage.getItem(STORAGE_KEYS.durationModeDate);
    const savedMode = localStorage.getItem(STORAGE_KEYS.durationMode);
    if (savedDate === getTodayJst() && (savedMode === 'burn' || savedMode === 'short' || savedMode === 'care')) {
      return savedMode;
    }
    return 'full';
  }

  function resolveInitialDay() {
    const params = new URLSearchParams(window.location.search);
    const qDay = params.get('day');
    if (qDay !== null && DATA.homePlans[Number(qDay)]) {
      return Number(qDay);
    }
    const jstDay = new Date(Date.now() + 9 * 3600 * 1000).getUTCDay();
    return jstDay;
  }

  function getActivePlan(dayKey) {
    if (state.locationMode === 'hotel' && DATA.hotelPlans[dayKey]) {
      return DATA.hotelPlans[dayKey];
    }
    return DATA.homePlans[dayKey];
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function getAllStretches() {
    return [...DATA.stretchPool, ...state.customStretches];
  }

  function getAllMeditations() {
    return DATA.meditationPool || [];
  }

  // 次回初期セット用（＝最高枚数 / 最高負荷Lv）を取得
  function getPresetPlatesForExercise(exId, defaultPlates) {
    if (exId && typeof state.plateMap[exId] === 'number' && state.plateMap[exId] > 0) {
      return state.plateMap[exId];
    }
    return defaultPlates || HOME_PLATE_EXERCISES[exId]?.defaultPlates || 5;
  }

  function getPresetLoadLevelForExercise(exId) {
    const v = Number(state.loadMap[exId] || state.rpeMap[exId]?.lastLoadLv || 0);
    if (exId && Number.isFinite(v) && v >= 1 && v <= MAX_LOAD_LV) {
      return Math.round(v);
    }
    return DEFAULT_LOAD_LV;
  }

  function formatLoadLevelDetail(lv) {
    const cleanLv = Math.max(1, Math.min(MAX_LOAD_LV, Math.round(Number(lv) || DEFAULT_LOAD_LV)));
    const meta = BODYWEIGHT_LOAD_LEVELS[cleanLv] || BODYWEIGHT_LOAD_LEVELS[DEFAULT_LOAD_LV];
    return { lv: cleanLv, short: meta.short, detail: meta.detail };
  }

  function formatPlateDetail(plates) {
    const lbs = plates * DATA.plateStepLbs;
    const kg = (plates * DATA.plateStepKg).toFixed(1).replace(/\.0$/, '');
    return { lbs, kg, text: `${lbs} lbs / 約${kg} kg` };
  }

  function getDefaultRepsForExercise(exId, fallbackReps = 10) {
    if (exId && Number.isFinite(Number(state.repsMap[exId])) && Number(state.repsMap[exId]) > 0) {
      return Math.round(Number(state.repsMap[exId]));
    }
    const rpeReps = Number(state.rpeMap[exId]?.lastReps);
    if (Number.isFinite(rpeReps) && rpeReps > 0) {
      return Math.round(rpeReps);
    }
    return fallbackReps;
  }

  // -------------------- セット別「重量(負荷Lv)×回数」データヘルパー --------------------
  function getTodaySetEntry(exId, setIndex) {
    if (!exId || !setIndex) return null;
    const entry = state.todaySets[exId]?.[setIndex];
    return entry && typeof entry === 'object' ? entry : null;
  }

  function getEffectivePlatesForSet(exId, setIndex, defaultPlates) {
    const cur = getTodaySetEntry(exId, setIndex);
    if (cur && Number.isFinite(Number(cur.plates)) && Number(cur.plates) > 0) {
      return Math.round(Number(cur.plates));
    }
    for (let s = (setIndex || 1) - 1; s >= 1; s--) {
      const prev = getTodaySetEntry(exId, s);
      if (prev && Number.isFinite(Number(prev.plates)) && Number(prev.plates) > 0) {
        return Math.round(Number(prev.plates));
      }
    }
    return getPresetPlatesForExercise(exId, defaultPlates);
  }

  function getEffectiveLoadLevelForSet(exId, setIndex) {
    const cur = getTodaySetEntry(exId, setIndex);
    if (cur && Number.isFinite(Number(cur.loadLv)) && Number(cur.loadLv) > 0) {
      return Math.round(Number(cur.loadLv));
    }
    for (let s = (setIndex || 1) - 1; s >= 1; s--) {
      const prev = getTodaySetEntry(exId, s);
      if (prev && Number.isFinite(Number(prev.loadLv)) && Number(prev.loadLv) > 0) {
        return Math.round(Number(prev.loadLv));
      }
    }
    return getPresetLoadLevelForExercise(exId);
  }

  function getEffectiveRepsForSet(exId, setIndex, fallbackReps = 10) {
    const cur = getTodaySetEntry(exId, setIndex);
    if (cur && Number.isFinite(Number(cur.reps)) && Number(cur.reps) > 0) {
      return Math.round(Number(cur.reps));
    }
    for (let s = (setIndex || 1) - 1; s >= 1; s--) {
      const prev = getTodaySetEntry(exId, s);
      if (prev && Number.isFinite(Number(prev.reps)) && Number(prev.reps) > 0) {
        return Math.round(Number(prev.reps));
      }
    }
    return getDefaultRepsForExercise(exId, fallbackReps);
  }

  function upsertTodaySetEntry(exId, setIndex, patch, defaultPlates, isWeightEx = true) {
    if (!exId || !setIndex) return;
    if (!state.todaySets[exId] || typeof state.todaySets[exId] !== 'object') {
      state.todaySets[exId] = {};
    }
    const existing = state.todaySets[exId][setIndex] || {};
    const basePlates = isWeightEx
      ? existing.plates || getEffectivePlatesForSet(exId, setIndex, defaultPlates)
      : null;
    const baseLoadLv = !isWeightEx
      ? existing.loadLv || getEffectiveLoadLevelForSet(exId, setIndex)
      : null;

    const nextEntry = {
      plates:
        patch.plates !== undefined
          ? patch.plates !== null
            ? Math.max(1, Math.min(DATA.maxPlates, Math.round(Number(patch.plates))))
            : null
          : basePlates,
      loadLv:
        patch.loadLv !== undefined
          ? patch.loadLv !== null
            ? Math.max(1, Math.min(MAX_LOAD_LV, Math.round(Number(patch.loadLv))))
            : null
          : baseLoadLv,
      reps:
        patch.reps !== undefined
          ? patch.reps !== null
            ? Math.max(1, Math.min(60, Math.round(Number(patch.reps))))
            : null
          : existing.reps ?? null
    };
    state.todaySets[exId][setIndex] = nextEntry;
    saveTodaySessionSets(state.todaySets);
  }

  function ensureSetLoadInitialized(exId, setIndex, defaultPlates, isWeightEx = true) {
    if (!exId || !setIndex) return;
    const cur = getTodaySetEntry(exId, setIndex);
    if (isWeightEx && HOME_PLATE_EXERCISES[exId]) {
      if (!cur || !cur.plates) {
        const inherited = getEffectivePlatesForSet(exId, setIndex, defaultPlates);
        upsertTodaySetEntry(exId, setIndex, { plates: inherited }, defaultPlates, true);
      }
    } else if (!isWeightEx) {
      if (!cur || !cur.loadLv) {
        const inheritedLv = getEffectiveLoadLevelForSet(exId, setIndex);
        upsertTodaySetEntry(exId, setIndex, { loadLv: inheritedLv }, defaultPlates, false);
      }
    }
  }

  function getTodayCleanSetsList(exId) {
    if (!exId || !state.todaySets[exId] || typeof state.todaySets[exId] !== 'object') {
      return [];
    }
    return Object.entries(state.todaySets[exId])
      .map(([k, v]) => {
        const setNum = Number(k);
        if (!Number.isFinite(setNum) || setNum < 1 || !v || typeof v !== 'object') return null;
        const p = Number.isFinite(Number(v.plates)) && Number(v.plates) > 0 ? Math.round(Number(v.plates)) : null;
        const lv = Number.isFinite(Number(v.loadLv)) && Number(v.loadLv) > 0 ? Math.round(Number(v.loadLv)) : null;
        const r = Number.isFinite(Number(v.reps)) && Number(v.reps) > 0 ? Math.round(Number(v.reps)) : null;
        if (p === null && lv === null && r === null) return null;
        return {
          set: setNum,
          plates: p,
          kg: p !== null ? Number((p * DATA.plateStepKg).toFixed(1)) : null,
          loadLv: lv,
          reps: r
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.set - b.set);
  }

  function computeMaxPlatesForExercise(exId, defaultPlates) {
    const sets = getTodayCleanSetsList(exId);
    const pVals = sets.map((s) => s.plates).filter((p) => typeof p === 'number' && p > 0);
    if (pVals.length > 0) {
      return Math.max(...pVals);
    }
    return getPresetPlatesForExercise(exId, defaultPlates);
  }

  function computeMaxLoadLevelForExercise(exId) {
    const sets = getTodayCleanSetsList(exId);
    const lvVals = sets.map((s) => s.loadLv).filter((lv) => typeof lv === 'number' && lv > 0);
    if (lvVals.length > 0) {
      return Math.max(...lvVals);
    }
    return getPresetLoadLevelForExercise(exId);
  }

  function formatExerciseSetsSummary(exId, { includeKg = false, defaultPlates = 5, defaultReps = 10, isWeightEx = true } = {}) {
    const sets = getTodayCleanSetsList(exId);
    const recordedWithReps = sets.filter((s) => s.reps !== null);

    if (isWeightEx) {
      if (sets.length > 0) {
        const pVals = sets.map((s) => s.plates || getPresetPlatesForExercise(exId, defaultPlates));
        const firstP = pVals[0];
        const allSameP = pVals.every((p) => p === firstP);

        if (allSameP) {
          const det = formatPlateDetail(firstP);
          const kgPart = includeKg ? `(${det.kg}kg)` : '';
          if (recordedWithReps.length >= 2) {
            return `${firstP}枚${kgPart}×${recordedWithReps.map((s) => s.reps).join('/')}回`;
          }
          const singleRep = recordedWithReps[0]?.reps || getDefaultRepsForExercise(exId, defaultReps);
          return `${firstP}枚${kgPart}×${singleRep}回`;
        }

        const groups = [];
        sets.forEach((s) => {
          const p = s.plates || firstP;
          const repLabel = s.reps !== null ? String(s.reps) : `${getDefaultRepsForExercise(exId, defaultReps)}`;
          const prev = groups[groups.length - 1];
          if (prev && prev.plates === p) {
            prev.repsList.push(repLabel);
          } else {
            groups.push({ plates: p, repsList: [repLabel] });
          }
        });
        return groups
          .map((g) => {
            const det = formatPlateDetail(g.plates);
            const kgPart = includeKg ? `(${det.kg}kg)` : '';
            return `${g.plates}枚${kgPart}×${g.repsList.join('/')}回`;
          })
          .join('→');
      }

      const presetP = getPresetPlatesForExercise(exId, defaultPlates);
      const det = formatPlateDetail(presetP);
      const kgPart = includeKg ? `(${det.kg}kg)` : '';
      const prevSetTxt = String(state.rpeMap[exId]?.setRepsText || '').trim();
      if (prevSetTxt && prevSetTxt.includes('→')) {
        return includeKg ? `最高${presetP}枚(${det.kg}kg) [前回 ${prevSetTxt}]` : prevSetTxt;
      }
      if (prevSetTxt && prevSetTxt.includes('/')) {
        const core = prevSetTxt.replace(/回$/u, '');
        return `${presetP}枚${kgPart}×${core}回`;
      }
      return `${presetP}枚${kgPart}×${getDefaultRepsForExercise(exId, defaultReps)}回`;
    }

    // 出張ホテル・自重種目（負荷Lv.1〜5 × 回数）
    if (sets.length > 0) {
      const lvVals = sets.map((s) => s.loadLv || getPresetLoadLevelForExercise(exId));
      const firstLv = lvVals[0];
      const allSameLv = lvVals.every((lv) => lv === firstLv);

      if (allSameLv) {
        const lvMeta = formatLoadLevelDetail(firstLv);
        const descPart = includeKg ? `(${lvMeta.short})` : '';
        if (recordedWithReps.length >= 2) {
          return `Lv.${firstLv}${descPart}×${recordedWithReps.map((s) => s.reps).join('/')}回`;
        }
        const singleRep = recordedWithReps[0]?.reps || getDefaultRepsForExercise(exId, defaultReps);
        return `Lv.${firstLv}${descPart}×${singleRep}回`;
      }

      const groups = [];
      sets.forEach((s) => {
        const lv = s.loadLv || firstLv;
        const repLabel = s.reps !== null ? String(s.reps) : `${getDefaultRepsForExercise(exId, defaultReps)}`;
        const prev = groups[groups.length - 1];
        if (prev && prev.lv === lv) {
          prev.repsList.push(repLabel);
        } else {
          groups.push({ lv, repsList: [repLabel] });
        }
      });
      return groups
        .map((g) => {
          const lvMeta = formatLoadLevelDetail(g.lv);
          const descPart = includeKg ? `(${lvMeta.short})` : '';
          return `Lv.${g.lv}${descPart}×${g.repsList.join('/')}回`;
        })
        .join('→');
    }

    const presetLv = getPresetLoadLevelForExercise(exId);
    const lvMeta = formatLoadLevelDetail(presetLv);
    const descPart = includeKg ? `(${lvMeta.short})` : '';
    return `Lv.${presetLv}${descPart}×${getDefaultRepsForExercise(exId, defaultReps)}回`;
  }

  function hasSubTenOrDroppedWeight(exId, isWeightEx = true) {
    if (!exId) return false;
    const sets = getTodayCleanSetsList(exId);
    if (sets.length > 0) {
      const loadVals = sets
        .map((s) => (isWeightEx ? s.plates : s.loadLv))
        .filter((v) => typeof v === 'number' && v > 0);
      const maxL = loadVals.length ? Math.max(...loadVals) : 0;
      if (loadVals.some((v) => v < maxL)) return true;
      if (sets.some((s) => s.reps !== null && s.reps < 10)) return true;
      if (sets.some((s) => s.reps !== null)) return false;
    }

    const prevLastSets = state.rpeMap[exId]?.lastSets;
    if (Array.isArray(prevLastSets) && prevLastSets.length > 0) {
      const loadVals = prevLastSets
        .map((s) => Number(isWeightEx ? s.plates : s.loadLv))
        .filter((n) => n > 0);
      const maxL = loadVals.length ? Math.max(...loadVals) : 0;
      if (loadVals.some((v) => v < maxL)) return true;
      if (prevLastSets.some((s) => Number(s.reps) > 0 && Number(s.reps) < 10)) return true;
    }

    const prevTxt = String(state.rpeMap[exId]?.setRepsText || '');
    if (prevTxt.includes('→')) return true;
    if (prevTxt.includes('/')) {
      const nums = prevTxt
        .replace(/回$/u, '')
        .split('/')
        .map((x) => Number(x.replace(/^.*×/, '').trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (nums.some((n) => n < 10)) return true;
    }

    return getDefaultRepsForExercise(exId, isWeightEx ? 10 : 12) < 10;
  }

  function cleanExerciseShortTitle(title) {
    return String(title || '').replace(/^[①②③④⑤]\s*/, '');
  }

  function resolveVideoTiming(srcObj, { allowShortCut = false } = {}) {
    const startSec = Math.max(0, Math.round(Number(srcObj.startSeconds) || 0));
    const fullEnd =
      Number(srcObj.endSeconds) > startSec
        ? Math.round(Number(srcObj.endSeconds))
        : startSec + Math.max(30, Math.round(Number(srcObj.durationSeconds) || 300));
    const chosenEnd =
      allowShortCut && Number(srcObj.shortEndSeconds) > startSec
        ? Math.min(fullEnd, Math.round(Number(srcObj.shortEndSeconds)))
        : fullEnd;
    const durationSec = Math.max(20, chosenEnd - startSec);
    return {
      startSeconds: startSec,
      endSeconds: chosenEnd,
      durationSeconds: durationSec
    };
  }

  // -------------------- マイ定番固定股割り ＆ 5分瞑想選出 ＋ 部位合体ロジック --------------------
  function resolveFixedStretchId() {
    const pool = getAllStretches();
    if (!pool.length) return null;
    const savedFixed = localStorage.getItem(STORAGE_KEYS.fixedStretchId);
    if (savedFixed && pool.some((s) => s.id === savedFixed)) {
      return savedFixed;
    }
    return pool[0].id;
  }

  function pickSmartMeditation(dayKey) {
    const pool = getAllMeditations();
    if (!pool.length) return null;
    const plan = getActivePlan(dayKey);
    const lastId = localStorage.getItem(STORAGE_KEYS.lastMeditationId);
    const todaySeed = Math.floor(Date.now() / 86400000) + dayKey;
    let candidate = pool.find((m) => m.id === plan.defaultMeditationId) || pool[todaySeed % pool.length];

    if (pool.length > 1 && candidate.id === lastId) {
      const idx = pool.findIndex((m) => m.id === candidate.id);
      candidate = pool[(idx + 1) % pool.length];
    }
    return candidate.id;
  }

  // 今週（月曜〜日曜）の実施済み筋トレ部位 ＆ 本日時点で未実施の部位を判定
  function getWeeklyStrengthPartsStatus() {
    const todayIso = getTodayJst();
    const todayUtc = new Date(todayIso + 'T00:00:00Z');
    const jstDow = todayUtc.getUTCDay(); // 0:Sun .. 6:Sat
    const todayIsoDow = ((jstDow + 6) % 7) + 1; // 1:Mon .. 7:Sun
    const monUtc = new Date(todayUtc);
    monUtc.setUTCDate(todayUtc.getUTCDate() - (todayIsoDow - 1));
    const sunUtc = new Date(monUtc);
    sunUtc.setUTCDate(monUtc.getUTCDate() + 6);
    const monIso = monUtc.toISOString().slice(0, 10);
    const sunIso = sunUtc.toISOString().slice(0, 10);

    const completedDatesByPart = new Map();
    const markPart = (pk, dStr) => {
      if (!STRENGTH_GOLDEN_ORDER.includes(pk)) return;
      if (!completedDatesByPart.has(pk) || dStr > completedDatesByPart.get(pk)) {
        completedDatesByPart.set(pk, dStr);
      }
    };

    (state.logs || []).forEach((l) => {
      if (!l || !l.date || l.date < monIso || l.date > sunIso) return;
      if (Array.isArray(l.trainedParts)) {
        l.trainedParts.forEach((pk) => markPart(Number(pk), l.date));
      }
      if (l.weightsMap && typeof l.weightsMap === 'object') {
        Object.keys(l.weightsMap).forEach((exId) => {
          if (/^(?:hotel_)?mon_/.test(exId)) markPart(1, l.date);
          else if (/^(?:hotel_)?tue_/.test(exId)) markPart(2, l.date);
          else if (/^(?:hotel_)?thu_/.test(exId)) markPart(4, l.date);
          else if (/^(?:hotel_)?fri_/.test(exId)) markPart(5, l.date);
        });
      }
      const wSum = String(l.weightsSummary || '');
      if (/チェスト|バタフライ|プッシュアップ/.test(wSum)) markPart(1, l.date);
      if (/ラットプル|プルダウン|ケーブルロー|タオルロー/.test(wSum)) markPart(2, l.date);
      if (/フェイスプル|アップライトロー|フロントレイズ|パイク|サイドレイズ|リアデルト/.test(wSum)) markPart(4, l.date);
      if (/プッシュダウン|アブクランチ|アームカール|ディップス|スロークランチ|抵抗カール/.test(wSum)) markPart(5, l.date);

      if (l.durationMode !== 'care' && Number(l.strengthMin || 0) > 0 && STRENGTH_GOLDEN_ORDER.includes(l.dayKey)) {
        markPart(l.dayKey, l.date);
      }
      const th = String(l.theme || '');
      if (/[+＋].*胸/.test(th) || /^胸/.test(th)) markPart(1, l.date);
      if (/[+＋].*背中/.test(th) || /^背中/.test(th)) markPart(2, l.date);
      if (/[+＋].*肩/.test(th) || /^肩/.test(th)) markPart(4, l.date);
      if (/[+＋].*腕/.test(th) || /^腕/.test(th)) markPart(5, l.date);
    });

    const missedOverdueParts = STRENGTH_GOLDEN_ORDER.filter((pk) => {
      if (completedDatesByPart.has(pk)) return false;
      const schedIso = STRENGTH_PART_META[pk].isoDow;
      return schedIso < todayIsoDow;
    });

    const allUncompletedParts = STRENGTH_GOLDEN_ORDER.filter((pk) => !completedDatesByPart.has(pk));

    return {
      monIso,
      sunIso,
      todayIsoDow,
      completedDatesByPart,
      missedOverdueParts,
      allUncompletedParts
    };
  }

  function getPartMachineBlocks(partDayKey, locMode = state.locationMode) {
    const p = locMode === 'hotel' && DATA.hotelPlans[partDayKey] ? DATA.hotelPlans[partDayKey] : DATA.homePlans[partDayKey];
    return Array.isArray(p?.blocks) ? p.blocks.filter((b) => b.type === 'machine' && b.id) : [];
  }

  function getOrderedActiveStrengthParts(
    baseDayKey = state.selectedDay,
    cfg = state.addonConfig,
    durMode = state.durationMode,
    locMode = state.locationMode
  ) {
    if (durMode === 'care') return [];
    const baseIsStrength = STRENGTH_GOLDEN_ORDER.includes(baseDayKey);
    const addonDays = Array.isArray(cfg?.addonDays)
      ? cfg.addonDays.filter((d) => STRENGTH_GOLDEN_ORDER.includes(d) && d !== baseDayKey)
      : [];
    const excluded = new Set(cfg?.excludedExIds || []);
    const candidates = baseIsStrength ? [baseDayKey, ...addonDays] : [...addonDays];
    const keptParts = candidates.filter((pk) => {
      const mBlocks = getPartMachineBlocks(pk, locMode);
      return mBlocks.some((b) => !excluded.has(b.id));
    });

    const goldenSorted = [...keptParts].sort(
      (a, b) => STRENGTH_GOLDEN_ORDER.indexOf(a) - STRENGTH_GOLDEN_ORDER.indexOf(b)
    );
    if (!cfg?.reverseOrder || goldenSorted.length <= 1) {
      return goldenSorted;
    }
    if (baseIsStrength && goldenSorted.includes(baseDayKey)) {
      if (goldenSorted[0] !== baseDayKey) {
        return [baseDayKey, ...goldenSorted.filter((k) => k !== baseDayKey)];
      }
      return [...goldenSorted.filter((k) => k !== baseDayKey), baseDayKey];
    }
    return [...goldenSorted].reverse();
  }

  function isPartTwoSetInConfig(partKey, baseDayKey, orderedParts, cfg, durMode) {
    if (durMode === 'short' || durMode === 'burn') return true;
    const vol = cfg?.volumeMode || 'addon2';
    if (partKey === baseDayKey) {
      return orderedParts.length > 1 && vol === 'both2';
    }
    return vol !== 'full';
  }

  function getActiveSessionMachineBlocks(
    baseDayKey = state.selectedDay,
    cfg = state.addonConfig,
    durMode = state.durationMode,
    locMode = state.locationMode
  ) {
    const orderedParts = getOrderedActiveStrengthParts(baseDayKey, cfg, durMode, locMode);
    if (!orderedParts.length) return [];
    const excluded = new Set(cfg?.excludedExIds || []);
    const list = [];
    orderedParts.forEach((pk) => {
      const twoSet = isPartTwoSetInConfig(pk, baseDayKey, orderedParts, cfg, durMode);
      getPartMachineBlocks(pk, locMode).forEach((b) => {
        if (excluded.has(b.id)) return;
        list.push({
          ...b,
          _partKey: pk,
          _forceTwoSets: twoSet,
          effectiveSets: twoSet ? Math.min(2, b.sets || 3) : b.sets || 3
        });
      });
    });
    return list;
  }

  function hasActiveAddonCustomization(baseDayKey = state.selectedDay, cfg = state.addonConfig) {
    if (!cfg) return false;
    const validAddons = (cfg.addonDays || []).filter((d) => STRENGTH_GOLDEN_ORDER.includes(d) && d !== baseDayKey);
    if (validAddons.length > 0) return true;
    if (Array.isArray(cfg.excludedExIds) && cfg.excludedExIds.length > 0) {
      const baseMachines = getPartMachineBlocks(baseDayKey);
      if (baseMachines.some((b) => cfg.excludedExIds.includes(b.id))) return true;
    }
    return false;
  }

  function getEffectiveSessionShortTheme(baseDayKey = state.selectedDay, cfg = state.addonConfig) {
    const plan = getActivePlan(baseDayKey);
    const baseTheme = plan?.shortTheme || '';
    const orderedParts = getOrderedActiveStrengthParts(baseDayKey, cfg, state.durationMode, state.locationMode);
    const extraParts = orderedParts.filter((pk) => pk !== baseDayKey);
    if (!extraParts.length) return baseTheme;
    const extraLabel = extraParts.map((pk) => STRENGTH_PART_META[pk]?.shortName || '').filter(Boolean).join('・');
    return extraLabel ? `${baseTheme}＋${extraLabel}` : baseTheme;
  }

  // -------------------- タイムライン構築（通常 / 燃焼25分 / 時短20分 / ケア15分 ＋ 部位合体 ＋ 60秒部位ケア ＋ 開脚確認対応） --------------------
  function buildSessionSteps(dayKey, stretchIdOverride, meditationIdOverride, cfgOverride) {
    const activeCfg = cfgOverride || state.addonConfig || createDefaultAddonConfig();
    const plan = getActivePlan(dayKey);
    const stretchPool = getAllStretches();
    const medPool = getAllMeditations();

    const chosenStretchId = stretchIdOverride || state.selectedStretchId || resolveFixedStretchId();
    state.selectedStretchId = chosenStretchId;
    const stretchObj = stretchPool.find((s) => s.id === chosenStretchId) || stretchPool[0];

    const chosenMedId = meditationIdOverride || state.selectedMeditationId || pickSmartMeditation(dayKey);
    state.selectedMeditationId = chosenMedId;
    const medObj = medPool.find((m) => m.id === chosenMedId) || medPool[0];

    const durMode = state.durationMode || 'full';
    const splitCheckDef = DATA.splitMaxCheckStep || {};

    // ① 🧘 ケア＆瞑想 15分編成（開脚ストレッチ直後に開脚マックス確認タイムつき）
    if (durMode === 'care') {
      const careSteps = [
        {
          kind: 'warmup',
          themePhase: 'PREP',
          phaseLabel: 'MORNING CARE PREP',
          title: '🌅 朝一リカバリー深呼吸 ＆ 肩・骨盤ゆらし',
          image: './images/exercises/warmup_shoulder_roll.jpg',
          actionSteps: ['① 鼻から4秒かけて深く吸う', '② 口から6秒かけて脱力しながら吐く', '③ 肩と股関節をやさしく揺らす'],
          subtitle: '無理に追い込まず、朝の関節ケアと自律神経リセットに特化したケア編成です。',
          setupNote: '今朝は身体を労わる15分ケア編成です。深い呼吸で全身に酸素を巡らせましょう。',
          durationSeconds: 35,
          pulley: 'ヨガマット / ベッド可',
          attachment: 'リカバリー・ケア編成',
          cues: ['疲労がある朝でも「ゼロにしない」ことが最大の継続力になります'],
          speechText: 'おはようございます！今朝は身体をいたわる15分ケア編成ですね。まずは深く息を吸って、肩と骨盤まわりをゆったりほぐしていきましょう。'
        }
      ];

      if (stretchObj) {
        const vt = resolveVideoTiming(stretchObj, { allowShortCut: false });
        careSteps.push({
          kind: 'video',
          isDailyStretch: true,
          isDailyMeditation: false,
          stretchId: stretchObj.id,
          themePhase: 'STRETCH',
          phaseLabel: 'PHASE 1: SPLIT & CARE',
          badge: `${stretchObj.badge}（朝一ケア編成）`,
          title: stretchObj.title,
          subtitle: `${stretchObj.channel}｜${stretchObj.focus}`,
          channel: stretchObj.channel,
          videoId: stretchObj.videoId,
          startSeconds: vt.startSeconds,
          endSeconds: vt.endSeconds,
          durationSeconds: vt.durationSeconds,
          safetyTip: '🤸 朝はまだ筋肉が硬めなので、痛気持ちいい6〜7割の伸びで呼吸を続けます',
          speechText:
            'それでは股割り・柔軟ケアに入りましょう。朝一番の身体をやさしく目覚めさせるように、息を吐きながら伸ばしていきますよ。'
        });
      }

      careSteps.push({
        kind: 'transition',
        isSplitCheck: true,
        themePhase: 'STRETCH',
        phaseLabel: splitCheckDef.phase || 'SPLIT MAX CHECK',
        title: splitCheckDef.title || '🤸 開脚マックス到達チェック ＆ ワンタップ記録 → 瞑想へ',
        image: splitCheckDef.image || './images/exercises/split_max_check.jpg',
        actionSteps: splitCheckDef.actionSteps || [
          '① 一番ほぐれた今、限界の角度まで開脚＆前屈！',
          '② 肘・胸の深さと角度（140°〜180°）を確かめる',
          '③ 右パネルで1タップ記録し、楽な姿勢で瞑想へ'
        ],
        subtitle: splitCheckDef.setupNote || 'ストレッチ直後のピーク状態で今日の到達度をチェック！',
        setupNote: splitCheckDef.setupNote || '右パネルで開脚Lvと角度を記録したら5分瞑想へ入ります。',
        durationSeconds: splitCheckDef.durationSeconds || 45,
        pulley: splitCheckDef.pulley || 'ヨガマット（開脚チェック → 瞑想姿勢）',
        attachment: splitCheckDef.attachment || '右パネルで1タップ記録',
        cues: splitCheckDef.cues || ['記録が終わったら「⏭」で即瞑想へ進んでもOKです'],
        speechText:
          splitCheckDef.speech ||
          '股割りストレッチお疲れ様でした！体が一番ほぐれている今、最後に限界まで開いて今日の開脚レベルと角度を確かめてみましょう！右のパネルで記録したら、楽な姿勢になって仕上げの瞑想に入りますよ。'
      });

      if (medObj) {
        const mt = resolveVideoTiming(medObj, { allowShortCut: false });
        careSteps.push({
          kind: 'video',
          isDailyStretch: false,
          isDailyMeditation: true,
          meditationId: medObj.id,
          themePhase: 'MEDITATION',
          phaseLabel: 'PHASE 2: 5min MEDITATION',
          badge: `${medObj.badge}`,
          title: medObj.title,
          subtitle: `${medObj.channel}｜${medObj.focus}`,
          channel: medObj.channel,
          videoId: medObj.videoId,
          startSeconds: mt.startSeconds,
          endSeconds: mt.endSeconds,
          durationSeconds: mt.durationSeconds,
          safetyTip: '🧘 5分間瞑想：目を閉じて肩の力を抜き、ゆっくりと自然な呼吸に意識を向けます',
          speechText:
            medObj.speech ||
            '仕上げの5分間は、マイ瞑想音楽、の時間です。ゆっくりと深い呼吸を続けながら、穏やかな時間をお過ごしください。'
        });
      }
      return careSteps;
    }

    // ② ⏱️ 通常フル / 🔥 燃焼25分 / ⚡ 時短20分（部位合体・60秒部位ケア・開脚確認タイム対応）
    const isShort = durMode === 'short';
    const isBurn = durMode === 'burn';
    const isTwoSetMode = isShort || isBurn;
    const orderedParts = getOrderedActiveStrengthParts(dayKey, activeCfg, durMode, state.locationMode);
    const excludedSet = new Set(activeCfg.excludedExIds || []);
    const baseOriginallyHasMachines = plan.blocks.some((b) => b.type === 'machine');

    // A) まずベース＋追加部位を統合した rawBlocks を組み立てる
    let rawBlocks = [];
    if (orderedParts.length > 0) {
      const firstPartPlan = getActivePlan(orderedParts[0]);
      const firstWarmup = firstPartPlan.blocks.find((b) => b.type === 'warmup') || plan.blocks.find((b) => b.type === 'warmup');
      if (firstWarmup) {
        rawBlocks.push({ ...firstWarmup });
      }

      orderedParts.forEach((pk, pIdx) => {
        const pPlan = getActivePlan(pk);
        const twoSet = isPartTwoSetInConfig(pk, dayKey, orderedParts, activeCfg, durMode);

        if (pIdx > 0) {
          const trMeta =
            DATA.partTransitionMeta?.[state.locationMode]?.[pk] ||
            DATA.partTransitionMeta?.home?.[pk];
          if (trMeta) {
            rawBlocks.push({
              type: 'setup',
              phase: 'PART SWITCH',
              ...trMeta
            });
          }
        }

        let emittedInPart = 0;
        pPlan.blocks.forEach((blk, bIdx) => {
          if (blk.type === 'machine' && !excludedSet.has(blk.id)) {
            rawBlocks.push({
              ...blk,
              _partKey: pk,
              _forceTwoSets: twoSet
            });
            emittedInPart += 1;
          } else if (blk.type === 'setup') {
            const nextBlk = pPlan.blocks[bIdx + 1];
            if (emittedInPart > 0 && nextBlk && nextBlk.type === 'machine' && !excludedSet.has(nextBlk.id)) {
              rawBlocks.push({ ...blk });
            }
          }
        });
      });

      if (baseOriginallyHasMachines) {
        let lastMachineIdx = -1;
        plan.blocks.forEach((b, idx) => {
          if (b.type === 'machine') lastMachineIdx = idx;
        });
        const tailBlocks = lastMachineIdx >= 0 ? plan.blocks.slice(lastMachineIdx + 1) : [];
        tailBlocks.forEach((b) => rawBlocks.push({ ...b }));
      } else {
        // 水・土・日などの動画ベース日に筋トレ部位を追加した場合：筋トレ完了→マット移動→当日メニュー本体へ
        const toMatMeta =
          DATA.partTransitionMeta?.[state.locationMode]?.toMat ||
          DATA.partTransitionMeta?.home?.toMat;
        if (toMatMeta) {
          rawBlocks.push({
            type: 'transition',
            phase: 'TRANSITION',
            ...toMatMeta
          });
        }
        plan.blocks.forEach((b) => {
          if (b.type !== 'warmup') rawBlocks.push({ ...b });
        });
      }
    } else {
      rawBlocks = plan.blocks.map((b) => ({ ...b }));
    }

    const hasMachineBlocks = rawBlocks.some((b) => b.type === 'machine');
    const hasDailyStretch = rawBlocks.some((b) => b.type === 'daily_stretch');

    const isBlockKept = (block) => {
      if (isBurn) {
        if (block.type === 'daily_stretch') return false;
        if (block.type === 'daily_meditation') return true;
        if (block.type === 'video') {
          if (hasMachineBlocks) {
            return block.categoryType !== 'stretch_video';
          }
          return (
            block.categoryType === 'strength_video' ||
            block.categoryType === 'cardio_video' ||
            Boolean(block.includeInBurnMode)
          );
        }
        return true;
      }
      if (isShort) {
        if (hasMachineBlocks && block.type === 'video') return false;
        return true;
      }
      return true;
    };

    const activeBlocks = [];
    let shortNonMachineVideoCount = 0;
    rawBlocks.forEach((block, idx) => {
      if (!isBlockKept(block)) return;
      if (isShort && !hasMachineBlocks && block.type === 'video') {
        shortNonMachineVideoCount += 1;
        if (shortNonMachineVideoCount > 1 && hasDailyStretch) {
          return;
        }
        if (shortNonMachineVideoCount > 2) return;
      }
      if (block.type === 'transition') {
        const nextOriginal = rawBlocks[idx + 1];
        if (!nextOriginal || !isBlockKept(nextOriginal)) return;
        if (isShort && !hasMachineBlocks && nextOriginal.type === 'video') {
          const videosSoFar = activeBlocks.filter((b) => b.type === 'video').length;
          const maxVideos = hasDailyStretch ? 1 : 2;
          if (videosSoFar >= maxVideos) return;
        }
      }
      activeBlocks.push(block);
    });

    // B) 筋トレを実施した日（通常・時短モード）は、股割り直前の汎用30秒トランジションを「鍛えた部位の60秒（合体時は45秒）クールダウンストレッチ」に置換挿入
    if (!isBurn && orderedParts.length > 0 && DATA.partCooldownStretches) {
      const stretchIdx = activeBlocks.findIndex(
        (b) => b.type === 'daily_stretch' || (dayKey === 0 && b.categoryType === 'stretch_video')
      );
      const cdDur = orderedParts.length === 1 && !isShort ? 60 : 45;
      const cdBlocks = orderedParts
        .map((pk) => DATA.partCooldownStretches[pk])
        .filter(Boolean)
        .map((cd) => ({
          type: 'cooldown_stretch',
          isCooldownStretch: true,
          phase: cd.phase || 'COOLDOWN CARE',
          title: cd.title,
          image: cd.image,
          durationSeconds: cdDur,
          pulley: cd.pulley,
          attachment: cd.attachment,
          switchHalfway: Boolean(cd.switchHalfway),
          actionSteps: cd.actionSteps,
          setupNote: cd.setupNote,
          cues: cd.cues,
          speech: cd.speech
        }));

      if (cdBlocks.length > 0 && stretchIdx >= 0) {
        const prevBlk = stretchIdx > 0 ? activeBlocks[stretchIdx - 1] : null;
        if (prevBlk && prevBlk.type === 'transition') {
          activeBlocks.splice(stretchIdx - 1, 1, ...cdBlocks);
        } else {
          activeBlocks.splice(stretchIdx, 0, ...cdBlocks);
        }
      }
    }

    // C) 股割り動画(daily_stretch)が含まれるセッションでは、瞑想直前のトランジションを「45秒 開脚マックス到達チェック＆ワンタップ記録」に進化
    const finalStretchIdx = activeBlocks.findIndex((b) => b.type === 'daily_stretch');
    if (finalStretchIdx >= 0 && splitCheckDef.title) {
      const afterStretch = activeBlocks[finalStretchIdx + 1];
      const splitCheckBlk = {
        type: 'transition',
        isSplitCheck: true,
        phase: splitCheckDef.phase || 'SPLIT MAX CHECK',
        title: splitCheckDef.title,
        image: splitCheckDef.image || './images/exercises/split_max_check.jpg',
        durationSeconds: splitCheckDef.durationSeconds || 45,
        pulley: splitCheckDef.pulley,
        attachment: splitCheckDef.attachment,
        actionSteps: splitCheckDef.actionSteps,
        setupNote: splitCheckDef.setupNote,
        cues: splitCheckDef.cues,
        speech: splitCheckDef.speech
      };
      if (afterStretch && afterStretch.type === 'transition') {
        activeBlocks.splice(finalStretchIdx + 1, 1, splitCheckBlk);
      } else {
        activeBlocks.splice(finalStretchIdx + 1, 0, splitCheckBlk);
      }
    }

    const steps = [];
    const restVoices = [
      '休憩しましょう！深く息を吸って、ゆっくり吐いてくださいね。',
      'インターバルです。肩の力を抜いてリラックスしましょうね。',
      'いいペースですよ！呼吸を整えて、次のセットに備えましょう。'
    ];
    const setStartVoices = {
      2: 'セット2、いきましょう！イラストの矢印を意識して丁寧に動かしますよ。スタート！',
      3: 'セット3です！きつくなってきたところからが一番効きますよ、一緒に頑張りましょう！',
      4: 'ラスト、セット4です！反動を使わずに最後まで絞り切っていきましょう。スタートです！'
    };

    let lastFinishedMachine = null;

    activeBlocks.forEach((block, actIdx) => {
      if (
        block.type === 'warmup' ||
        block.type === 'setup' ||
        block.type === 'transition' ||
        block.type === 'cooldown_stretch'
      ) {
        const isCooldown = Boolean(block.isCooldownStretch || block.type === 'cooldown_stretch');
        const isSplitCheck = Boolean(block.isSplitCheck);
        const themePhase =
          block.type === 'warmup'
            ? 'PREP'
            : isCooldown || isSplitCheck
            ? 'STRETCH'
            : 'SETUP';
        const nextActive = activeBlocks[actIdx + 1];
        const isBurnPreMeditation =
          isBurn &&
          block.type === 'transition' &&
          nextActive &&
          nextActive.type === 'daily_meditation' &&
          plan.blocks.some((b) => b.type === 'daily_stretch');
        const durSec =
          isCooldown || isSplitCheck
            ? block.durationSeconds
            : isTwoSetMode
            ? Math.min(block.durationSeconds, block.type === 'transition' ? 25 : 30)
            : block.durationSeconds;
        const stepTitle = isBurnPreMeditation
          ? '燃焼パート完了！呼吸を整えて仕上げの5分間瞑想へ'
          : block.title;
        const stepNote = isBurnPreMeditation
          ? 'しっかり汗をかいた後は、5分間の瞑想で高まった心拍と自律神経を穏やかに整えて締めくくります。'
          : block.setupNote;
        const stepSpeech = isBurnPreMeditation
          ? '燃焼パート完走、お疲れ様でした！最後は5分間の瞑想で、高まった心拍と自律神経を穏やかに整えていきましょう。楽な姿勢になって、そっと目を閉じてくださいね。'
          : block.speech || `${block.title}。${block.setupNote || ''}`;
        const stepObj = {
          kind: isCooldown ? 'transition' : block.type,
          isCooldownStretch: isCooldown,
          isSplitCheck,
          switchHalfway: Boolean(block.switchHalfway),
          themePhase,
          phaseLabel: block.phase,
          title: stepTitle,
          image: block.image || './images/exercises/warmup_shoulder_roll.jpg',
          actionSteps: block.actionSteps || [],
          subtitle: stepNote,
          setupNote: stepNote,
          durationSeconds: durSec,
          pulley: block.pulley || 'マット / 準備',
          attachment: block.attachment || '準備・移動',
          cues: block.cues || [],
          speechText: stepSpeech
        };
        if (lastFinishedMachine && !isSplitCheck) {
          stepObj.prevExerciseId = lastFinishedMachine.id;
          stepObj.prevExerciseTitle = lastFinishedMachine.title;
          stepObj.prevDefaultPlates = lastFinishedMachine.defaultPlates;
          stepObj.prevHidePlates = Boolean(lastFinishedMachine.hidePlates);
          stepObj.prevTotalSets = lastFinishedMachine.totalSets || lastFinishedMachine.sets || 3;
        }
        lastFinishedMachine = null;
        steps.push(stepObj);
      } else if (block.type === 'machine') {
        const switchHalfway = block.title.includes('前半右・後半左');
        const forceTwo = Boolean(block._forceTwoSets || isTwoSetMode);
        const totalSets = forceTwo ? Math.min(2, block.sets) : block.sets;
        const workSec = isShort ? Math.min(40, block.workSeconds) : block.workSeconds;
        const restSec = isShort
          ? Math.min(35, block.restSeconds)
          : isBurn || forceTwo
          ? Math.min(40, block.restSeconds)
          : block.restSeconds;
        const modePhaseSuffix = isBurn
          ? ' (🔥燃焼2Set)'
          : isShort
          ? ' (時短2Set)'
          : forceTwo
          ? ' (合体2Set)'
          : '';

        for (let s = 1; s <= totalSets; s++) {
          steps.push({
            kind: 'work',
            themePhase: 'WORK',
            phaseLabel: `${block.phase}${modePhaseSuffix}`,
            exerciseId: block.id,
            hidePlates: Boolean(block.hidePlates),
            switchHalfway,
            title: block.title,
            image: block.image || './images/exercises/irotec_chest_wide.jpg',
            actionSteps: block.actionSteps || [],
            subtitle: `${block.targetMuscle}｜セット ${s} / ${totalSets}`,
            setIndex: s,
            totalSets,
            durationSeconds: workSec,
            defaultPlates: block.defaultPlates,
            pulley: block.pulley,
            attachment: block.attachment,
            demoRange: block.demoRange || [122, 132],
            setupNote: block.setupNote,
            cues: block.cues || [],
            speechText:
              s === 1
                ? block.speechIntro || `${block.title}、スタートです！`
                : setStartVoices[s] || `セット${s}、スタートです！`
          });

          if (s < totalSets) {
            steps.push({
              kind: 'rest',
              themePhase: 'REST',
              phaseLabel: 'REST / インターバル',
              exerciseId: block.id,
              hidePlates: Boolean(block.hidePlates),
              title: `${block.title}（休憩）`,
              image: block.image || './images/exercises/irotec_chest_wide.jpg',
              actionSteps: ['① 深い呼吸で酸素を送る', `② 次は セット ${s + 1} / ${totalSets}`, '③ 直前回数の記録＆次ピン調整OK'],
              subtitle: `次は セット ${s + 1} / ${totalSets}`,
              setIndex: s,
              totalSets,
              durationSeconds: restSec,
              defaultPlates: block.defaultPlates,
              pulley: block.pulley,
              attachment: block.attachment,
              demoRange: block.demoRange || [122, 132],
              setupNote: restVoices[(s - 1) % restVoices.length],
              cues: block.cues || [],
              speechText: restVoices[(s - 1) % restVoices.length]
            });
          }
        }
        lastFinishedMachine = { ...block, totalSets };
      } else if (block.type === 'video') {
        lastFinishedMachine = null;
        const isStrengthVideo = block.categoryType === 'strength_video';
        const isRelaxOrStretch =
          block.categoryType === 'stretch_video' ||
          (!block.categoryType &&
            (block.phase.includes('YOGA') ||
              block.phase.includes('STRETCH') ||
              block.phase.includes('MOBILITY') ||
              block.phase.includes('RELEASE') ||
              block.phase.includes('RESET') ||
              block.phase.includes('SPLIT')));
        const vt = resolveVideoTiming(block, { allowShortCut: isShort });
        const videoThemePhase = isStrengthVideo ? 'WORK' : isRelaxOrStretch ? 'STRETCH' : 'HIIT';
        const videoSafetyTip = isStrengthVideo
          ? '🍑 膝保護・寝たまま下半身強化：スクワットなし！腰が反らないようお腹に軽く力を入れてお尻と内ももに効かせます'
          : isRelaxOrStretch
          ? '🧘 呼吸を止めず、膝に違和感がある角度は無理せず緩めてキープ'
          : '🛡️ 膝保護：しゃがむ動き（屈伸・ダッキング）やジャンプが出たら、膝を曲げず上半身パンチやツイストに置換OK';
        steps.push({
          kind: 'video',
          isDailyStretch: false,
          isDailyMeditation: false,
          themePhase: videoThemePhase,
          phaseLabel: block.phase,
          badge: block.badge || block.phase,
          title: block.title,
          subtitle: `${block.channel}｜${block.note || ''}`,
          channel: block.channel,
          videoId: block.videoId,
          startSeconds: vt.startSeconds,
          endSeconds: vt.endSeconds,
          durationSeconds: vt.durationSeconds,
          safetyTip: videoSafetyTip,
          speechText: block.speech || `${block.title}、スタートです！`
        });
      } else if (block.type === 'daily_stretch' && stretchObj) {
        lastFinishedMachine = null;
        const vt = resolveVideoTiming(stretchObj, { allowShortCut: isShort });
        const fixedLabel = '（マイ定番固定）';
        steps.push({
          kind: 'video',
          isDailyStretch: true,
          isDailyMeditation: false,
          stretchId: stretchObj.id,
          themePhase: 'STRETCH',
          phaseLabel: block.phase,
          badge: `${stretchObj.badge}${fixedLabel}`,
          title: stretchObj.title,
          subtitle: `${stretchObj.channel}｜${stretchObj.focus}`,
          channel: stretchObj.channel,
          videoId: stretchObj.videoId,
          startSeconds: vt.startSeconds,
          endSeconds: vt.endSeconds,
          durationSeconds: vt.durationSeconds,
          safetyTip: '🤸 股割りタイム：吐く息ごとに内ももの力を抜き、足先と膝の向きを揃えて伸ばします',
          speechText:
            stretchObj.speech ||
            `本日の股割りストレッチは、${stretchObj.category}、のメニューです！息をふーっと吐きながら、気持ちよく伸ばしていきましょうね。`
        });
      } else if (block.type === 'daily_meditation' && medObj) {
        lastFinishedMachine = null;
        const mt = resolveVideoTiming(medObj, { allowShortCut: false });
        steps.push({
          kind: 'video',
          isDailyStretch: false,
          isDailyMeditation: true,
          meditationId: medObj.id,
          themePhase: 'MEDITATION',
          phaseLabel: block.phase,
          badge: `${medObj.badge}`,
          title: medObj.title,
          subtitle: `${medObj.channel}｜${medObj.focus}`,
          channel: medObj.channel,
          videoId: medObj.videoId,
          startSeconds: mt.startSeconds,
          endSeconds: mt.endSeconds,
          durationSeconds: mt.durationSeconds,
          safetyTip: '🧘 5分間瞑想：目を閉じて肩の力を抜き、ゆっくりと自然な呼吸に意識を向けます',
          speechText:
            medObj.speech ||
            '仕上げの5分間は、マイ瞑想音楽、の時間です。ゆっくりと深い呼吸を続けながら、穏やかな時間をお過ごしください。'
        });
      }
    });

    return steps;
  }

  // -------------------- ショウコさん音声（WebAudio即時再生 ＆ YouTube自動音量ダッキング） --------------------
  const rawAudioBytesCache = new Map();
  const decodedAudioBufferCache = new Map();

  function getNormalYouTubeVolumeForStep(step) {
    return step && step.themePhase === 'MEDITATION' ? 85 : 100;
  }

  function stepWillHaveShokoVoice(step) {
    return Boolean(state.voiceEnabled && step && step.speechText && String(step.speechText).trim());
  }

  function resolveShokoAudioUrl(cleanText) {
    if (!cleanText) return null;
    const staticMp3 = STATIC_VOICES[cleanText];
    if (staticMp3) return staticMp3;
    const isStaticHost = window.location.hostname.endsWith('github.io') || window.location.protocol === 'file:';
    return !isStaticHost ? `/api/tts?text=${encodeURIComponent(cleanText)}` : null;
  }

  function fetchAudioBytes(url) {
    if (!url || window.location.protocol === 'file:') return Promise.resolve(null);
    if (rawAudioBytesCache.has(url)) return rawAudioBytesCache.get(url);
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null)
      .then((buf) => {
        if (!buf || !buf.byteLength) {
          rawAudioBytesCache.delete(url);
          return null;
        }
        return buf;
      });
    rawAudioBytesCache.set(url, p);
    return p;
  }

  async function getOrDecodeAudioBuffer(url) {
    if (!url || !state.audioCtx) return null;
    if (decodedAudioBufferCache.has(url)) {
      return decodedAudioBufferCache.get(url);
    }
    const rawBuf = await fetchAudioBytes(url);
    if (!rawBuf) return null;
    try {
      const decoded = await state.audioCtx.decodeAudioData(rawBuf.slice(0));
      if (decoded) {
        decodedAudioBufferCache.set(url, decoded);
      }
      return decoded;
    } catch (_) {
      return null;
    }
  }

  function prefetchUpcomingStepAudioBuffers(fromIdx = state.currentIndex) {
    if (window.location.protocol === 'file:') return;
    const endIdx = Math.min(state.steps.length, Math.max(0, fromIdx) + 4);
    const queueUrl = (txt) => {
      const url = resolveShokoAudioUrl((txt || '').trim());
      if (url) {
        fetchAudioBytes(url).then(() => {
          if (state.audioCtx) getOrDecodeAudioBuffer(url);
        });
      }
    };
    for (let i = Math.max(0, fromIdx); i < endIdx; i++) {
      const stepItem = state.steps[i];
      queueUrl(stepItem?.speechText);
      if (stepItem?.switchHalfway) {
        queueUrl(
          stepItem.isCooldownStretch
            ? 'はい、ここで左右を入れ替えましょう！反対側も気持ちよく伸ばしていきますよ！'
            : 'はい、ここで左右の手を入れ替えましょう！反対側も丁寧に効かせていきますよ！'
        );
      }
    }
    if (endIdx >= state.steps.length) {
      queueUrl('瞑想まで含めたフルセッション完走、本当にお疲れ様でした！体も心もスッキリ整いましたね。最後に今日の記録も残しておきましょう！');
    }

    // 非YouTubeステップ待機中は HTMLAudioElement にも現在のMP3を事前セットして即時再生可能にしておく
    if (!state.htmlAudioActivePlay && !state.isShokoSpeaking) {
      const curStep = state.steps[Math.max(0, fromIdx)];
      if (curStep && curStep.kind !== 'video') {
        const curUrl = resolveShokoAudioUrl((curStep.speechText || '').trim());
        if (curUrl && state.shokoAudio.getAttribute('data-loaded-src') !== curUrl) {
          try {
            state.shokoAudio.src = curUrl;
            state.shokoAudio.setAttribute('data-loaded-src', curUrl);
            state.shokoAudio.load();
          } catch (_) {}
        }
      }
    }
  }

  // ショウコさんが喋っている間だけYouTube音量を下げ（18%）、発話終了後（または発話なし時）は本来の音量へ戻す
  function applyActiveYouTubeVolume({ smooth = false } = {}) {
    clearInterval(state.ytVolumeRampTimer);
    const curStep = state.steps[state.currentIndex];
    if (
      !curStep ||
      curStep.kind !== 'video' ||
      !state.ytReady ||
      !state.ytPlayer ||
      typeof state.ytPlayer.setVolume !== 'function'
    ) {
      return;
    }

    const fullVol = getNormalYouTubeVolumeForStep(curStep);
    if (state.isShokoSpeaking) {
      try {
        state.ytPlayer.unMute();
        state.ytPlayer.setVolume(SHOKO_DUCK_VOLUME);
      } catch (_) {}
      return;
    }

    if (!smooth) {
      try {
        state.ytPlayer.unMute();
        state.ytPlayer.setVolume(fullVol);
      } catch (_) {}
      return;
    }

    const stages = [38, 60, 82, fullVol].filter((v, idx, arr) => v <= fullVol && arr.indexOf(v) === idx);
    if (!stages.includes(fullVol)) stages.push(fullVol);
    let idx = 0;
    state.ytVolumeRampTimer = setInterval(() => {
      if (state.isShokoSpeaking) {
        clearInterval(state.ytVolumeRampTimer);
        return;
      }
      const latestStep = state.steps[state.currentIndex];
      if (!latestStep || latestStep.kind !== 'video' || !state.ytPlayer) {
        clearInterval(state.ytVolumeRampTimer);
        return;
      }
      const v = stages[idx++];
      try {
        state.ytPlayer.setVolume(v);
      } catch (_) {}
      if (idx >= stages.length) {
        clearInterval(state.ytVolumeRampTimer);
      }
    }, 125);
  }

  function onShokoSpeechStart() {
    state.isShokoSpeaking = true;
    el.shokoAvatar?.classList.add('speaking');
    applyActiveYouTubeVolume({ smooth: false });
    clearTimeout(state.duckSafetyTimer);
    state.duckSafetyTimer = setTimeout(() => {
      if (state.isShokoSpeaking) {
        onShokoSpeechEnd();
      }
    }, 15000);
  }

  function onShokoSpeechEnd({ smoothRestore = true } = {}) {
    clearTimeout(state.duckSafetyTimer);
    state.isShokoSpeaking = false;
    el.shokoAvatar?.classList.remove('speaking');

    const curStep = state.steps[state.currentIndex];
    if (
      state.isRunning &&
      curStep &&
      curStep.kind === 'video' &&
      state.ytReady &&
      state.ytPlayer &&
      !state.ytStepFailed &&
      window.YT &&
      window.YT.PlayerState &&
      typeof state.ytPlayer.getPlayerState === 'function'
    ) {
      const ps = state.ytPlayer.getPlayerState();
      if (ps === window.YT.PlayerState.PAUSED || ps === window.YT.PlayerState.CUED) {
        try {
          state.ytPlayer.playVideo();
        } catch (_) {}
      }
      applyActiveYouTubeVolume({ smooth: smoothRestore });
    }
  }

  function stopShokoSpeech({ restoreYoutube = true } = {}) {
    state.shokoSpeakSeq += 1;
    state.htmlAudioActivePlay = false;
    clearTimeout(state.duckSafetyTimer);
    if (state.shokoSourceNode) {
      try {
        state.shokoSourceNode.onended = null;
        state.shokoSourceNode.stop(0);
        state.shokoSourceNode.disconnect();
      } catch (_) {}
      state.shokoSourceNode = null;
    }
    try {
      state.shokoAudio.onended = null;
      state.shokoAudio.onerror = null;
      state.shokoAudio.pause();
    } catch (_) {}
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (_) {}

    state.isShokoSpeaking = false;
    el.shokoAvatar?.classList.remove('speaking');
    if (restoreYoutube) {
      applyActiveYouTubeVolume({ smooth: false });
    }
  }

  // ※ iOS/iPadOS WebKit (Chrome含む) では pointerdown/touchstart は音声アンロック対象外のため、必ず click / touchend 内で呼ぶ
  function ensureAudioUnlocked({ blessHtmlAudio = true } = {}) {
    try {
      configurePlaybackAudioSession();
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !state.audioCtx) {
        state.audioCtx = new AC();
        state.audioCtx.onstatechange = () => {
          if (
            (state.isRunning || state.isShokoSpeaking) &&
            state.audioCtx &&
            state.audioCtx.state !== 'running'
          ) {
            state.audioCtx.resume().catch(() => {});
          }
        };
      }
      if (state.audioCtx) {
        const playSilentWebAudioFrame = () => {
          try {
            const silentBuf = state.audioCtx.createBuffer(1, 1, 22050);
            const silentSrc = state.audioCtx.createBufferSource();
            silentSrc.buffer = silentBuf;
            silentSrc.connect(state.audioCtx.destination);
            silentSrc.start(0);
            if (state.audioCtx.state === 'running') {
              state.webAudioPrimed = true;
            }
          } catch (_) {}
        };

        if (state.audioCtx.state !== 'running') {
          const rp = state.audioCtx.resume();
          if (rp && typeof rp.then === 'function') {
            rp.then(() => {
              state.webAudioPrimed = true;
            }).catch(() => {});
          }
        }
        if (!state.webAudioPrimed) {
          playSilentWebAudioFrame();
        }
      }

      // iPad/iPhone 消音モード(Silent Mode)でもマシンパート(非YouTubeステップ)で確実にスピーカー再生させるため、
      // 同期クリックイベント内で HTMLAudioElement (Playbackカテゴリ) も事前アンロックしておく
      state.shokoAudio.muted = false;
      if (blessHtmlAudio && !state.htmlAudioBlessed && !state.htmlAudioActivePlay) {
        const curSp = (state.steps[state.currentIndex]?.speechText || '').trim();
        const blessUrl = resolveShokoAudioUrl(curSp) || Object.values(STATIC_VOICES)[0];
        if (blessUrl) {
          if (state.shokoAudio.getAttribute('data-loaded-src') !== blessUrl) {
            state.shokoAudio.src = blessUrl;
            state.shokoAudio.setAttribute('data-loaded-src', blessUrl);
          }
          state.shokoAudio.volume = 0.01;
          state.htmlAudioBlessed = true;
          const p = state.shokoAudio.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (!state.htmlAudioActivePlay) {
                state.shokoAudio.pause();
                try {
                  state.shokoAudio.currentTime = 0;
                } catch (_) {}
                state.shokoAudio.volume = 1;
              }
            }).catch(() => {
              state.htmlAudioBlessed = false;
              state.shokoAudio.volume = 1;
            });
          }
        }
      }

      const curSp = (state.steps[state.currentIndex]?.speechText || '').trim();
      const curUrl = resolveShokoAudioUrl(curSp);
      if (curUrl && state.audioCtx) {
        getOrDecodeAudioBuffer(curUrl);
      }
    } catch (_) {}
  }

  function playBeep(freq = 880, durationMs = 110, gainVal = 0.12) {
    if (!state.voiceEnabled || !state.audioCtx) return;
    try {
      configurePlaybackAudioSession();
      if (state.audioCtx.state !== 'running') {
        state.audioCtx.resume().catch(() => {});
      }
      const osc = state.audioCtx.createOscillator();
      const gain = state.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainVal, state.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, state.audioCtx.currentTime + durationMs / 1000);
      osc.connect(gain);
      gain.connect(state.audioCtx.destination);
      osc.start();
      osc.stop(state.audioCtx.currentTime + durationMs / 1000);
    } catch (_) {}
  }

  function playCalmChime() {
    if (!state.voiceEnabled || !state.audioCtx) return;
    [528, 660, 792].forEach((f, idx) => {
      setTimeout(() => playBeep(f, 420, 0.09), idx * 240);
    });
  }

  function resolveShokoFallbackCdnUrl(audioSrc) {
    if (!audioSrc || typeof audioSrc !== 'string') return null;
    if (audioSrc.startsWith('./audio/')) {
      const isGithubPages = window.location.hostname.endsWith('github.io');
      if (!isGithubPages) {
        return PUBLIC_CDN_BASE + audioSrc.slice(2);
      }
      return `${audioSrc}?r=${Date.now()}`;
    }
    return null;
  }

  async function playViaWebAudioBuffer(audioSrc, cleanText, mySeq, delayMs = 0, { allowHtmlFallback = true, retriedCdn = false } = {}) {
    if (!state.audioCtx || window.location.protocol === 'file:') {
      if (allowHtmlFallback) playViaHtmlAudioPrimary(audioSrc, cleanText, mySeq, { allowWebAudioFallback: false, retriedCdn });
      else onShokoSpeechEnd({ smoothRestore: true });
      return;
    }

    try {
      let audioBuf = await getOrDecodeAudioBuffer(audioSrc);
      if (!audioBuf && !retriedCdn) {
        const altUrl = resolveShokoFallbackCdnUrl(audioSrc);
        if (altUrl) {
          audioBuf = await getOrDecodeAudioBuffer(altUrl);
        }
      }
      if (mySeq !== state.shokoSpeakSeq || !state.voiceEnabled) return;

      if (audioBuf) {
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
          if (mySeq !== state.shokoSpeakSeq || !state.voiceEnabled) return;
        }
        configurePlaybackAudioSession();
        if (state.audioCtx.state !== 'running') {
          await state.audioCtx.resume().catch(() => {});
        }

        const srcNode = state.audioCtx.createBufferSource();
        const gainNode = state.audioCtx.createGain();
        gainNode.gain.value = 1.05;
        srcNode.buffer = audioBuf;
        srcNode.connect(gainNode);
        gainNode.connect(state.audioCtx.destination);
        state.shokoSourceNode = srcNode;

        srcNode.onended = () => {
          if (state.shokoSourceNode === srcNode) {
            state.shokoSourceNode = null;
          }
          if (mySeq === state.shokoSpeakSeq) {
            onShokoSpeechEnd({ smoothRestore: true });
          }
        };

        srcNode.start(0);
        return;
      }
    } catch (_) {}

    if (allowHtmlFallback) {
      playViaHtmlAudioPrimary(audioSrc, cleanText, mySeq, { allowWebAudioFallback: false, retriedCdn });
    } else if (!STATIC_VOICES[cleanText]) {
      fallbackBrowserSpeech(cleanText, mySeq);
    } else {
      // ショウコさんのMP3が登録されているセリフでは絶対にOS標準の別人の機械音声（speechSynthesis）へフォールバックさせない
      onShokoSpeechEnd({ smoothRestore: true });
    }
  }

  function playViaHtmlAudioPrimary(audioSrc, cleanText, mySeq, { allowWebAudioFallback = true, retriedCdn = false } = {}) {
    if (mySeq !== state.shokoSpeakSeq || !state.voiceEnabled) return;
    const handleHtmlFailure = () => {
      state.htmlAudioActivePlay = false;
      if (mySeq !== state.shokoSpeakSeq) return;
      if (!retriedCdn) {
        const altUrl = resolveShokoFallbackCdnUrl(audioSrc);
        if (altUrl) {
          playViaHtmlAudioPrimary(altUrl, cleanText, mySeq, { allowWebAudioFallback, retriedCdn: true });
          return;
        }
      }
      if (allowWebAudioFallback) {
        playViaWebAudioBuffer(audioSrc, cleanText, mySeq, 0, { allowHtmlFallback: false, retriedCdn: true });
      } else if (!STATIC_VOICES[cleanText]) {
        fallbackBrowserSpeech(cleanText, mySeq);
      } else {
        onShokoSpeechEnd({ smoothRestore: true });
      }
    };

    try {
      configurePlaybackAudioSession();
      state.htmlAudioActivePlay = true;
      state.shokoAudio.muted = false;
      state.shokoAudio.volume = 1;
      if (state.shokoAudio.getAttribute('data-loaded-src') !== audioSrc) {
        state.shokoAudio.src = audioSrc;
        state.shokoAudio.setAttribute('data-loaded-src', audioSrc);
      } else {
        try {
          state.shokoAudio.currentTime = 0;
        } catch (_) {}
      }

      state.shokoAudio.onended = () => {
        state.htmlAudioActivePlay = false;
        state.htmlAudioBlessed = true;
        if (mySeq === state.shokoSpeakSeq) onShokoSpeechEnd({ smoothRestore: true });
      };
      state.shokoAudio.onerror = handleHtmlFailure;

      const p = state.shokoAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          state.htmlAudioBlessed = true;
        }).catch(handleHtmlFailure);
      }
    } catch (_) {
      handleHtmlFailure();
    }
  }

  async function speakShoko(text, { delayMs = 0 } = {}) {
    const clean = String(text || '').trim();
    if (!state.voiceEnabled || !clean) {
      onShokoSpeechEnd({ smoothRestore: false });
      return;
    }

    stopShokoSpeech({ restoreYoutube: false });
    const mySeq = state.shokoSpeakSeq;
    onShokoSpeechStart();

    const audioSrc = resolveShokoAudioUrl(clean);
    if (!audioSrc) {
      fallbackBrowserSpeech(clean, mySeq);
      return;
    }

    const curStep = state.steps[state.currentIndex];
    const isVideoStep = Boolean(curStep && curStep.kind === 'video');

    // A) YouTube動画ステップ中：YouTube(<video>)と一切競合しない WebAudio で重ねて再生し、YouTube音量を18%に減衰
    if (isVideoStep) {
      await playViaWebAudioBuffer(audioSrc, clean, mySeq, delayMs, { allowHtmlFallback: true });
      return;
    }

    // B) 非YouTubeステップ（ウォームアップ・マシン本番・休憩・準備・完走）：
    //    遅延待機前に同期タップイベント内で HTMLAudioElement を確実にアンロック保持しておく（stopShokoSpeech 後のため中断されない）
    if (!state.htmlAudioBlessed && (state.ytPrimingInFlight || delayMs > 0)) {
      try {
        state.shokoAudio.muted = false;
        state.shokoAudio.volume = 0.01;
        if (state.shokoAudio.getAttribute('data-loaded-src') !== audioSrc) {
          state.shokoAudio.src = audioSrc;
          state.shokoAudio.setAttribute('data-loaded-src', audioSrc);
        }
        const bp = state.shokoAudio.play();
        if (bp && typeof bp.then === 'function') {
          bp.then(() => {
            state.htmlAudioBlessed = true;
            if (!state.htmlAudioActivePlay) {
              state.shokoAudio.pause();
              try {
                state.shokoAudio.currentTime = 0;
              } catch (_) {}
              state.shokoAudio.volume = 1;
            }
          }).catch(() => {});
        }
      } catch (_) {}
    }

    if (state.ytPrimingInFlight && state.ytPrimingPromise) {
      await state.ytPrimingPromise;
      if (mySeq !== state.shokoSpeakSeq || !state.voiceEnabled) return;
    } else if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
      if (mySeq !== state.shokoSpeakSeq || !state.voiceEnabled) return;
    }

    playViaHtmlAudioPrimary(audioSrc, clean, mySeq, { allowWebAudioFallback: true });
  }

  function fallbackBrowserSpeech(text, expectedSeq) {
    if (!state.voiceEnabled || !('speechSynthesis' in window)) {
      onShokoSpeechEnd({ smoothRestore: true });
      return;
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = 1.05;
      u.onend = () => {
        if (!expectedSeq || expectedSeq === state.shokoSpeakSeq) {
          onShokoSpeechEnd({ smoothRestore: true });
        }
      };
      u.onerror = () => {
        if (!expectedSeq || expectedSeq === state.shokoSpeakSeq) {
          onShokoSpeechEnd({ smoothRestore: true });
        }
      };
      window.speechSynthesis.speak(u);
    } catch (_) {
      onShokoSpeechEnd({ smoothRestore: true });
    }
  }

  function prefetchSessionVoices() {
    prefetchUpcomingStepAudioBuffers(state.currentIndex);

    if (
      !window.location.protocol.startsWith('http') ||
      window.location.hostname.endsWith('github.io')
    ) {
      return;
    }

    const unmapped = [];
    const seen = new Set();
    const checkTxt = (t) => {
      const clean = (t || '').trim();
      if (clean && !STATIC_VOICES[clean] && !seen.has(clean)) {
        seen.add(clean);
        unmapped.push(clean);
      }
    };

    state.steps.forEach((s) => {
      checkTxt(s.speechText);
      if (s.switchHalfway) {
        checkTxt(
          s.isCooldownStretch
            ? 'はい、ここで左右を入れ替えましょう！反対側も気持ちよく伸ばしていきますよ！'
            : 'はい、ここで左右の手を入れ替えましょう！反対側も丁寧に効かせていきますよ！'
        );
      }
    });
    checkTxt('瞑想まで含めたフルセッション完走、本当にお疲れ様でした！体も心もスッキリ整いましたね。最後に今日の記録も残しておきましょう！');

    if (!unmapped.length) return;

    fetch('/api/tts/prefetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: unmapped })
    }).catch(() => {});
  }

  // -------------------- Screen Wake Lock & Audio Keep-Alive --------------------
  function startAudioKeepAlive() {
    if (!state.audioCtx || state.keepAliveOsc) return;
    try {
      const osc = state.audioCtx.createOscillator();
      const gain = state.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1;
      gain.gain.value = 0.00001;
      osc.connect(gain);
      gain.connect(state.audioCtx.destination);
      osc.start(0);
      state.keepAliveOsc = osc;
      state.keepAliveGain = gain;
    } catch (_) {}
  }

  function stopAudioKeepAlive() {
    if (state.keepAliveOsc) {
      try {
        state.keepAliveOsc.stop(0);
        state.keepAliveOsc.disconnect();
      } catch (_) {}
      state.keepAliveOsc = null;
    }
    if (state.keepAliveGain) {
      try {
        state.keepAliveGain.disconnect();
      } catch (_) {}
      state.keepAliveGain = null;
    }
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) {
      if (el.wakeIndicator) {
        el.wakeIndicator.textContent = state.isRunning ? '🔊 音声維持ON' : '📱 常時表示推奨';
      }
      return;
    }
    if (state.wakeLock && !state.wakeLock.released) {
      if (el.wakeIndicator) el.wakeIndicator.textContent = '💡 画面スリープ防止 ON';
      return;
    }
    try {
      const wl = await navigator.wakeLock.request('screen');
      if (!state.isRunning) {
        try {
          wl.release();
        } catch (_) {}
        return;
      }
      state.wakeLock = wl;
      if (el.wakeIndicator) el.wakeIndicator.textContent = '💡 画面スリープ防止 ON';
      wl.addEventListener('release', () => {
        if (state.wakeLock === wl) {
          state.wakeLock = null;
        }
        if (state.isRunning && document.visibilityState === 'visible') {
          requestWakeLock();
        } else if (el.wakeIndicator) {
          el.wakeIndicator.textContent = '📱 スリープ防止待機';
        }
      });
    } catch (_) {
      if (el.wakeIndicator) {
        el.wakeIndicator.textContent = state.isRunning ? '🔊 進行維持モード' : '📱 スリープ防止待機';
      }
    }
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      try {
        state.wakeLock.release();
      } catch (_) {}
      state.wakeLock = null;
    }
    if (el.wakeIndicator) {
      el.wakeIndicator.textContent = '📱 スリープ防止待機';
    }
  }

  // -------------------- 当日セッション進行位置の自動保存・途中再開（レジューム） --------------------
  function persistActiveSessionProgress() {
    if ((!state.hasStartedOnce && !state.hasResumableSession) || state.sessionCompleted) {
      return;
    }
    saveJson(STORAGE_KEYS.activeSession, {
      date: getTodayJst(),
      dayKey: state.selectedDay,
      locationMode: state.locationMode,
      durationMode: state.durationMode,
      addonConfig: state.addonConfig,
      selectedStretchId: state.selectedStretchId,
      selectedMeditationId: state.selectedMeditationId,
      currentIndex: state.currentIndex,
      remainingSec: Math.max(1, Math.round(state.remainingSec || 1)),
      stepTotalSec: state.stepTotalSec,
      savedAt: Date.now()
    });
  }

  function clearActiveSessionProgress() {
    state.hasResumableSession = false;
    try {
      localStorage.removeItem(STORAGE_KEYS.activeSession);
    } catch (_) {}
  }

  function isMidSessionActive() {
    return Boolean(
      (state.hasStartedOnce || state.hasResumableSession) &&
        !state.sessionCompleted &&
        (state.isRunning || state.currentIndex > 0)
    );
  }

  function confirmMidSessionReset(targetLabel) {
    if (!isMidSessionActive()) return true;
    const stepStr = `STEP ${state.currentIndex + 1} / ${state.steps.length}`;
    return window.confirm(
      `現在セッションの途中です（${stepStr}）。\n「${targetLabel}」に切り替えて STEP 1 からやり直しますか？`
    );
  }

  // -------------------- 自動アップデート検知・自動リロード ＆ 翌朝自動切り替え --------------------
  function showAppToast(message, durationMs = 2800) {
    if (!el.appUpdateToast || !el.appUpdateToastText) return;
    el.appUpdateToastText.textContent = message;
    el.appUpdateToast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    if (durationMs > 0) {
      state.toastTimer = setTimeout(() => {
        el.appUpdateToast.classList.add('hidden');
      }, durationMs);
    }
  }

  function flushAllDebounceTimers() {
    persistActiveSessionProgress();
    Object.keys(state.plateSyncTimers || {}).forEach((exId) => {
      clearTimeout(state.plateSyncTimers[exId]);
      delete state.plateSyncTimers[exId];
      const fn = state.plateSyncFns?.[exId];
      if (typeof fn === 'function') {
        delete state.plateSyncFns[exId];
        try {
          fn();
        } catch (_) {}
      }
    });
  }

  function isSafeForImmediateAutoReload() {
    if (state.isRunning) return false;
    if (state.syncStatus === 'syncing') return false;
    const isSameDay = state.bootDateJst === getTodayJst();
    if (isSameDay) {
      if (state.hasStartedOnce && !state.sessionCompleted) return false;
      if (el.logModal && !el.logModal.classList.contains('hidden')) return false;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return false;
    }
    return true;
  }

  function canAttemptUpdateReload(targetBuildId) {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.updateGuard);
      const guard = raw ? JSON.parse(raw) : null;
      const now = Date.now();
      if (guard && guard.buildId === targetBuildId) {
        if (guard.count >= 2 && now - guard.firstAt < 5 * 60 * 1000) {
          return false;
        }
        if (guard.count >= 1 && now - guard.lastAt < 12000) {
          return false;
        }
        const nextCount = now - guard.firstAt >= 5 * 60 * 1000 ? 1 : (guard.count || 0) + 1;
        sessionStorage.setItem(
          STORAGE_KEYS.updateGuard,
          JSON.stringify({
            buildId: targetBuildId,
            count: nextCount,
            firstAt: nextCount === 1 ? now : guard.firstAt,
            lastAt: now
          })
        );
        return true;
      }
      sessionStorage.setItem(
        STORAGE_KEYS.updateGuard,
        JSON.stringify({
          buildId: targetBuildId,
          count: 1,
          firstAt: now,
          lastAt: now
        })
      );
      return true;
    } catch (_) {
      return true;
    }
  }

  function performAutoUpdateReload(remoteMeta) {
    if (!remoteMeta) return;
    const targetId = String(remoteMeta.buildId || remoteMeta.version || Date.now());
    if (!canAttemptUpdateReload(targetId)) return;

    flushAllDebounceTimers();
    const verLabel = remoteMeta.version ? `v${remoteMeta.version}` : '最新版';
    showAppToast(`🔄 新バージョン (${verLabel}) を検知しました。最新画面へ自動更新します...`, 0);

    setTimeout(() => {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', targetId);
        window.location.replace(nextUrl.toString());
      } catch (_) {
        window.location.reload();
      }
    }, 350);
  }

  async function checkForAppUpdate({ force = false } = {}) {
    if (window.location.protocol === 'file:') return false;
    if (state.isCheckingUpdate) return false;
    const now = Date.now();
    if (!force && now - state.lastUpdateCheckMs < 15000) return false;

    state.isCheckingUpdate = true;
    state.lastUpdateCheckMs = now;
    try {
      const resp = await fetch(`./version.json?_cb=${now}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache'
        }
      });
      if (!resp.ok) return false;
      const meta = await resp.json();
      if (!meta || (!meta.buildId && !meta.version)) return false;

      const isDifferent =
        (meta.buildId && meta.buildId !== APP_BUILD_ID) ||
        (meta.version && meta.version !== APP_VERSION);

      if (!isDifferent) {
        state.pendingAppUpdate = null;
        return false;
      }

      if (isSafeForImmediateAutoReload()) {
        performAutoUpdateReload(meta);
        return true;
      }

      // セッション実行中の場合は中断せず保留し、終了・モーダル閉鎖後に自動適用
      state.pendingAppUpdate = meta;
      return false;
    } catch (_) {
      return false;
    } finally {
      state.isCheckingUpdate = false;
    }
  }

  function applyPendingUpdateIfIdle() {
    if (state.pendingAppUpdate && isSafeForImmediateAutoReload()) {
      const pending = state.pendingAppUpdate;
      state.pendingAppUpdate = null;
      performAutoUpdateReload(pending);
      return true;
    }
    return false;
  }

  async function handleScreenWakeUp({ forceCheck = false } = {}) {
    if (document.visibilityState === 'hidden') return;
    if (state.isRunning) {
      requestWakeLock();
      tick();
      return;
    }

    // 1) まず最新バージョンがあれば自動でキャッシュ破棄リロード
    const reloading = await checkForAppUpdate({ force: forceCheck });
    if (reloading) return;

    // 2) タブを開きっぱなしで翌朝になった場合、自動で今日の曜日・初期状態へ切り替え
    const todayIso = getTodayJst();
    if (state.bootDateJst !== todayIso && state.syncStatus !== 'syncing') {
      state.bootDateJst = todayIso;
      state.sessionCompleted = false;
      state.hasStartedOnce = false;
      clearActiveSessionProgress();
      state.addonConfig = createDefaultAddonConfig(todayIso);
      saveTodayAddonConfig(state.addonConfig);
      state.todaySets = loadTodaySessionSets(state.plateMap);
      state.durationMode = resolveInitialDurationMode();
      [el.timelineModal, el.poolModal, el.logModal, el.syncModal, el.addonModal].forEach((m) =>
        m?.classList.add('hidden')
      );
      selectDay(resolveInitialDay(), false, { skipConfirm: true });
      showAppToast('🌅 おはようございます！本日の朝一メニューへ自動更新しました', 3000);
      if (state.syncKey) {
        pullCloudState({ silent: true });
      }
      return;
    }

    // 3) 同日内の復帰でもクラウド最新データを取り込み
    if (state.syncKey && Date.now() - state.lastPullMs > 30000) {
      pullCloudState({ silent: true });
    }
  }

  // -------------------- YouTube IFrame API & Locked Timer Sync --------------------
  function initYouTubeApi() {
    if (new URLSearchParams(window.location.search).get('noyt') === '1') return;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }

  function getLoadedYouTubeVideoId() {
    try {
      const vd =
        state.ytPlayer && typeof state.ytPlayer.getVideoData === 'function'
          ? state.ytPlayer.getVideoData()
          : null;
      return vd && vd.video_id ? String(vd.video_id) : '';
    } catch (_) {
      return '';
    }
  }

  function findNextUpcomingVideoStep(fromIndex = state.currentIndex) {
    for (let i = Math.max(0, fromIndex); i < state.steps.length; i++) {
      if (state.steps[i] && state.steps[i].kind === 'video' && state.steps[i].videoId) {
        return state.steps[i];
      }
    }
    return null;
  }

  // YouTube側の自動字幕・CC字幕モジュールを完全にアンロード＆無効化する
  function forceDisableYouTubeCaptions() {
    if (!state.ytPlayer) return;
    try {
      if (typeof state.ytPlayer.setOption === 'function') {
        state.ytPlayer.setOption('captions', 'track', {});
        state.ytPlayer.setOption('cc', 'track', {});
      }
    } catch (_) {}
    try {
      if (typeof state.ytPlayer.unloadModule === 'function') {
        state.ytPlayer.unloadModule('captions');
        state.ytPlayer.unloadModule('cc');
      }
    } catch (_) {}
  }

  function resolvePrimingWaiter() {
    if (typeof state.ytPrimingResolve === 'function') {
      const fn = state.ytPrimingResolve;
      state.ytPrimingResolve = null;
      state.ytPrimingPromise = null;
      try {
        fn();
      } catch (_) {}
    } else {
      state.ytPrimingPromise = null;
    }
  }

  function cancelYouTubePriming() {
    state.ytPrimingInFlight = false;
    clearTimeout(state.ytPrimeTimer);
    resolvePrimingWaiter();
  }

  function finishYouTubePriming(targetVid, targetStartSec) {
    if (!state.ytPrimingInFlight) {
      resolvePrimingWaiter();
      return;
    }
    state.ytPrimingInFlight = false;
    clearTimeout(state.ytPrimeTimer);
    const curStep = state.steps[state.currentIndex];
    if (!curStep || curStep.kind === 'video' || (state.showDemoPip && state.locationMode === 'home')) {
      resolvePrimingWaiter();
      return;
    }
    try {
      if (typeof targetStartSec === 'number') {
        state.ytPlayer.seekTo(targetStartSec, true);
      }
      state.ytPlayer.pauseVideo();
      forceDisableYouTubeCaptions();
      state.ytAudioUnlocked = true;
      state.ytPrimedVideoId = targetVid || getLoadedYouTubeVideoId();
      state.ytLastPrimedAtMs = Date.now();
      if ((state.isRunning || state.isShokoSpeaking) && state.audioCtx && state.audioCtx.state !== 'running') {
        state.audioCtx.resume().catch(() => {});
      }
      setTimeout(() => {
        const latestStep = state.steps[state.currentIndex];
        if (
          !state.ytPrimingInFlight &&
          latestStep &&
          latestStep.kind !== 'video' &&
          !(state.showDemoPip && state.locationMode === 'home')
        ) {
          try {
            state.ytPlayer.pauseVideo();
          } catch (_) {}
        }
      }, 200);
    } catch (_) {}
    resolvePrimingWaiter();
  }

  // セッション開始タップ（および筋トレ中のボタン操作）の同期クリックイベント内で、
  // 本日1本目のYouTube動画を一瞬だけ無音で起動→一時停止待機させ、iPad/iPhoneでも1本目から完全自動再生を実現する
  function primeYouTubeOnUserGesture() {
    if (!state.ytReady || !state.ytPlayer || typeof state.ytPlayer.playVideo !== 'function') return;
    const curStep = state.steps[state.currentIndex];
    if (!curStep || curStep.kind === 'video') {
      state.ytAudioUnlocked = true;
      state.ytLastPrimedAtMs = Date.now();
      return;
    }
    if (state.showDemoPip && state.locationMode === 'home') return;
    // 既に初回アンロック済みでショウコさんが発話中のときは発話を邪魔しない
    if (state.ytAudioUnlocked && state.isShokoSpeaking) return;

    const upcomingVid = findNextUpcomingVideoStep(state.currentIndex);
    if (!upcomingVid) return;

    if (
      state.ytAudioUnlocked &&
      state.ytPrimedVideoId === upcomingVid.videoId &&
      Date.now() - (state.ytLastPrimedAtMs || 0) < 180000
    ) {
      return;
    }
    if (state.ytPrimingInFlight) return;

    try {
      const startSec = upcomingVid.startSeconds || 0;
      const loadedVid = getLoadedYouTubeVideoId();
      state.ytPrimingInFlight = true;
      state.ytPrimeTargetId = upcomingVid.videoId;
      state.ytPrimeTargetStart = startSec;
      state.ytPrimingPromise = new Promise((resolve) => {
        state.ytPrimingResolve = resolve;
      });

      if (loadedVid && loadedVid !== upcomingVid.videoId) {
        state.ytPlayer.loadVideoById({
          videoId: upcomingVid.videoId,
          startSeconds: startSec
        });
      }
      state.ytPlayer.unMute();
      state.ytPlayer.setVolume(0);
      state.ytPlayer.playVideo();

      clearTimeout(state.ytPrimeTimer);
      state.ytPrimeTimer = setTimeout(() => {
        finishYouTubePriming(upcomingVid.videoId, startSec);
      }, 700);
    } catch (_) {
      cancelYouTubePriming();
    }
  }

  function autoAdvanceFromVideo(stepRef) {
    if (!state.isRunning) return;
    if (state.steps[state.currentIndex] !== stepRef) return;
    if (state.lastAutoAdvancedStep === stepRef) return;
    state.lastAutoAdvancedStep = stepRef;
    clearInterval(state.videoMonitorHandle);
    advanceStep(1);
  }

  function monitorActiveVideoStep(step, expectedSeq) {
    if (!state.isRunning) return;
    if (expectedSeq !== state.videoLoadSeq) return;
    if (state.steps[state.currentIndex] !== step || !step || step.kind !== 'video') return;
    if (
      !state.ytReady ||
      !state.ytPlayer ||
      state.ytStepFailed ||
      !window.YT ||
      !window.YT.PlayerState ||
      typeof state.ytPlayer.getPlayerState !== 'function'
    ) {
      return;
    }

    // 連続する動画ステップ切替直後（900ms未満）は前動画のキャッシュ時刻・ENDED誤検知を厳密ブロック
    const elapsedSinceLoad = Date.now() - state.videoStepLoadedAtMs;
    if (elapsedSinceLoad < 900) return;

    const loadedVid = getLoadedYouTubeVideoId();
    if (loadedVid && loadedVid !== step.videoId) return;

    const pState = state.ytPlayer.getPlayerState();
    const startSec = step.startSeconds || 0;
    const endSec = state.videoEffectiveEndSec || step.endSeconds || startSec + step.durationSeconds;

    if (pState === window.YT.PlayerState.PLAYING) {
      el.ytUnblockBtn.classList.add('hidden');
      const cur = typeof state.ytPlayer.getCurrentTime === 'function' ? state.ytPlayer.getCurrentTime() : startSec;

      if (!state.videoStepSeekVerified) {
        state.videoStepSeekVerified = true;
        if (cur < startSec - 2 || cur > startSec + 10) {
          try {
            state.ytPlayer.seekTo(startSec, true);
          } catch (_) {}
          return;
        }
      }

      if (!state.videoStepConfirmedPlaying) {
        if (cur >= Math.max(0, startSec - 2.5) && cur < endSec - 2) {
          state.videoStepConfirmedPlaying = true;
          forceDisableYouTubeCaptions();
        } else {
          return;
        }
      }

      if (cur >= endSec - 0.15) {
        autoAdvanceFromVideo(step);
      }
      return;
    }

    if (
      pState === window.YT.PlayerState.ENDED &&
      state.videoStepConfirmedPlaying &&
      elapsedSinceLoad >= 3000
    ) {
      autoAdvanceFromVideo(step);
    }
  }

  window.onYouTubeIframeAPIReady = function () {
    const firstUpcoming = findNextUpcomingVideoStep(0);
    const initialVideoId = firstUpcoming ? firstUpcoming.videoId : DATA.irotecDemoVideoId;
    const vars = {
      playsinline: 1,
      fs: 0,
      disablekb: 1,
      rel: 0,
      modestbranding: 1,
      controls: 1,
      enablejsapi: 1,
      cc_load_policy: 0,
      iv_load_policy: 3,
      hl: 'ja'
    };
    if (firstUpcoming && Number(firstUpcoming.startSeconds) > 0) {
      vars.start = Math.round(Number(firstUpcoming.startSeconds));
    }
    if (window.location.protocol.startsWith('http')) {
      vars.origin = window.location.origin;
    }

    state.ytPlayer = new window.YT.Player('ytPlayer', {
      videoId: initialVideoId,
      playerVars: vars,
      events: {
        onReady: () => {
          state.ytReady = true;
          forceDisableYouTubeCaptions();
          try {
            const ifr = state.ytPlayer.getIframe && state.ytPlayer.getIframe();
            if (ifr) {
              // picture-in-picture / fullscreen 権限を外し、iPadOS AVKit が動画再生開始時に全画面インセットを再構成して画面を押し下げる挙動を封殺
              ifr.setAttribute('allow', 'autoplay; encrypted-media');
              ifr.removeAttribute('allowfullscreen');
              ifr.setAttribute('tabindex', '-1');
              ifr.setAttribute('scrolling', 'no');
            }
          } catch (_) {}
          stabilizeFullscreenViewport();
          if (state.pendingVideoLoad) {
            const fn = state.pendingVideoLoad;
            state.pendingVideoLoad = null;
            fn();
          }
        },
        onApiChange: () => {
          forceDisableYouTubeCaptions();
        },
        onStateChange: (ev) => {
          stabilizeFullscreenViewport();
          if (
            ev.data === window.YT.PlayerState.PLAYING ||
            ev.data === window.YT.PlayerState.BUFFERING ||
            ev.data === window.YT.PlayerState.CUED
          ) {
            forceDisableYouTubeCaptions();
            setTimeout(stabilizeFullscreenViewport, 180);
            setTimeout(stabilizeFullscreenViewport, 500);
          }

          const step = state.steps[state.currentIndex];
          if (!step) return;

          if (ev.data === window.YT.PlayerState.PLAYING && state.ytPrimingInFlight) {
            setTimeout(() => {
              finishYouTubePriming(state.ytPrimeTargetId, state.ytPrimeTargetStart);
            }, 140);
            return;
          }

          if (ev.data === window.YT.PlayerState.PLAYING) {
            el.ytUnblockBtn.classList.add('hidden');
            state.ytStepFailed = false;
            setTimeout(forceDisableYouTubeCaptions, 600);
            setTimeout(forceDisableYouTubeCaptions, 1800);
            if (step.kind === 'video') {
              state.ytAudioUnlocked = true;
              applyActiveYouTubeVolume({ smooth: false });
              monitorActiveVideoStep(step, state.videoLoadSeq);
            }
          }

          if (ev.data === window.YT.PlayerState.ENDED && step.kind === 'video' && state.isRunning) {
            monitorActiveVideoStep(step, state.videoLoadSeq);
          }
        },
        onError: () => {
          cancelYouTubePriming();
          state.ytStepFailed = true;
          el.ytUnblockBtn.classList.add('hidden');
        }
      }
    });
  };

  function syncYouTubeForStep(step, autoPlayNow) {
    stabilizeFullscreenViewport();
    clearInterval(state.demoLoopHandle);
    clearInterval(state.videoMonitorHandle);
    el.ytUnblockBtn.classList.add('hidden');
    state.ytStepFailed = false;
    state.videoLoadSeq += 1;
    const seq = state.videoLoadSeq;
    state.videoStepLoadedAtMs = Date.now();
    state.videoStepSeekVerified = false;
    state.videoStepConfirmedPlaying = false;
    state.videoEffectiveEndSec =
      step && step.kind === 'video'
        ? step.endSeconds || (step.startSeconds || 0) + step.durationSeconds
        : 0;

    const run = () => {
      if (seq !== state.videoLoadSeq) return;
      if (!state.ytPlayer || typeof state.ytPlayer.loadVideoById !== 'function') return;

      if (step.kind === 'video') {
        cancelYouTubePriming();
        const startSec = step.startSeconds || 0;
        const initialVol = state.isShokoSpeaking ? SHOKO_DUCK_VOLUME : getNormalYouTubeVolumeForStep(step);
        state.videoStepLoadedAtMs = Date.now();

        if (autoPlayNow) {
          const loadedVid = getLoadedYouTubeVideoId();
          const pState = state.ytPlayer.getPlayerState ? state.ytPlayer.getPlayerState() : -1;

          // 既に同一動画IDで事前アンロック＆待機済みの場合はストリームを破棄せずそのまま再生再開
          if (
            loadedVid === step.videoId &&
            (state.ytPrimedVideoId === step.videoId ||
              pState === window.YT.PlayerState.PAUSED ||
              pState === window.YT.PlayerState.CUED)
          ) {
            state.ytPrimedVideoId = '';
            try {
              const cur = state.ytPlayer.getCurrentTime ? state.ytPlayer.getCurrentTime() : startSec;
              if (Math.abs(cur - startSec) > 1.5) {
                state.ytPlayer.seekTo(startSec, true);
              }
            } catch (_) {}
            state.ytPlayer.unMute();
            state.ytPlayer.setVolume(initialVol);
            state.ytPlayer.playVideo();
          } else {
            state.ytPrimedVideoId = '';
            state.ytPlayer.loadVideoById({
              videoId: step.videoId,
              startSeconds: startSec
            });
            state.ytPlayer.unMute();
            state.ytPlayer.setVolume(initialVol);
            state.ytPlayer.playVideo();
          }

          state.videoMonitorHandle = setInterval(() => {
            monitorActiveVideoStep(step, seq);
          }, 250);

          setTimeout(() => {
            if (seq !== state.videoLoadSeq || !state.isRunning || state.steps[state.currentIndex] !== step) return;
            const curState = state.ytPlayer.getPlayerState ? state.ytPlayer.getPlayerState() : -1;
            if (curState !== window.YT.PlayerState.PLAYING && curState !== window.YT.PlayerState.BUFFERING) {
              el.ytUnblockBtn.classList.remove('hidden');
            }
          }, 2600);
        } else {
          const loadedVid = getLoadedYouTubeVideoId();
          if (loadedVid !== step.videoId) {
            state.ytPrimedVideoId = '';
            state.ytPlayer.cueVideoById({
              videoId: step.videoId,
              startSeconds: startSec
            });
          }
        }
      } else {
        const [dStart, dEnd] = step.demoRange || [122, 132];
        if (state.showDemoPip && state.locationMode === 'home') {
          cancelYouTubePriming();
          state.ytPrimedVideoId = '';
          state.ytPlayer.mute();
          state.ytPlayer.loadVideoById({
            videoId: DATA.irotecDemoVideoId,
            startSeconds: dStart
          });
          state.ytPlayer.playVideo();
          state.demoLoopHandle = setInterval(() => {
            if (!state.ytPlayer || !state.showDemoPip) return;
            const cur = state.ytPlayer.getCurrentTime ? state.ytPlayer.getCurrentTime() : 0;
            if (cur >= dEnd - 0.2 || cur < dStart - 1.5) {
              state.ytPlayer.seekTo(dStart, true);
            }
          }, 500);
        } else {
          // 事前アンロック処理中は停止させず完了を待つ
          if (state.ytPrimingInFlight) return;
          const upcomingVid = findNextUpcomingVideoStep(state.currentIndex);
          try {
            if (upcomingVid) {
              const loadedVid = getLoadedYouTubeVideoId();
              const pState = state.ytPlayer.getPlayerState ? state.ytPlayer.getPlayerState() : -1;
              if (loadedVid && loadedVid !== upcomingVid.videoId) {
                state.ytPrimedVideoId = '';
                state.ytPlayer.cueVideoById({
                  videoId: upcomingVid.videoId,
                  startSeconds: upcomingVid.startSeconds || 0
                });
              } else if (
                window.YT &&
                window.YT.PlayerState &&
                (pState === window.YT.PlayerState.PLAYING || pState === window.YT.PlayerState.BUFFERING)
              ) {
                state.ytPlayer.pauseVideo();
              }
            } else {
              state.ytPlayer.pauseVideo();
            }
          } catch (_) {}
        }
      }
    };

    if (state.ytReady) {
      run();
    } else {
      state.pendingVideoLoad = run;
    }
  }

  // -------------------- UI Rendering --------------------
  function renderLocationToggle() {
    el.locHomeBtn.classList.toggle('active', state.locationMode === 'home');
    el.locHotelBtn.classList.toggle('active', state.locationMode === 'hotel');
  }

  function renderDurationToggle() {
    if (!el.durFullBtn) return;
    el.durFullBtn.classList.toggle('active', state.durationMode === 'full');
    if (el.durBurnBtn) el.durBurnBtn.classList.toggle('active', state.durationMode === 'burn');
    el.durShortBtn.classList.toggle('active', state.durationMode === 'short');
    el.durCareBtn.classList.toggle('active', state.durationMode === 'care');

    if (el.heroResetBtn) {
      el.heroResetBtn.classList.toggle('hidden', state.hasStartedOnce || !state.hasResumableSession);
    }

    if (el.heroStartBtn) {
      if (!state.hasStartedOnce && state.hasResumableSession) {
        const curStep = state.steps[state.currentIndex];
        const shortName = cleanExerciseShortTitle(curStep?.title || '').slice(0, 14);
        el.heroStartBtn.textContent = `▶ 続きから再開（STEP ${state.currentIndex + 1}/${state.steps.length}：${shortName}）`;
      } else if (state.durationMode === 'burn') {
        const hasWeight = [1, 2, 4, 5].includes(state.selectedDay);
        el.heroStartBtn.textContent = hasWeight
          ? '▶ 朝一スタート（🔥燃焼25分：2Set＋燃焼YouTube＋5分瞑想）'
          : '▶ 朝一スタート（🔥燃焼25分：下半身＆有酸素＋5分瞑想）';
      } else if (state.durationMode === 'short') {
        el.heroStartBtn.textContent = '▶ 朝一スタート（⚡時短20分：2Set＋股割り＋5分瞑想）';
      } else if (state.durationMode === 'care') {
        el.heroStartBtn.textContent = '▶ 朝一スタート（🧘ケア15分：股割り＋5分瞑想）';
      } else {
        el.heroStartBtn.textContent = '▶ 朝一セッション開始（筋トレ・燃焼・股割り・瞑想）';
      }
    }
  }

  function isTodayMorningConditionReady(mc = state.morningCondition) {
    if (!mc || !mc.date) return false;
    const hasObjectiveOrSleep =
      (mc.objectiveScore10 !== null && mc.objectiveScore10 !== undefined) ||
      mc.sleepScore !== null ||
      mc.sleepHours !== null;
    return mc.date === getTodayJst() && mc.isToday !== false && hasObjectiveOrSleep;
  }

  function formatMorningScoreToastSuffix(mc) {
    if (!mc) return '';
    if (mc.objectiveScore10 !== null && mc.objectiveScore10 !== undefined) {
      const scStr = Number(mc.objectiveScore10).toFixed(1);
      const lbl = mc.statusLabel ? ` ${mc.statusLabel}` : '';
      return `（客観 ${scStr}/10${lbl}）`;
    }
    return mc.sleepScore ? `（睡眠スコア ${mc.sleepScore}点）` : '';
  }

  function isOverloadSuppressedByMorningFatigue(mc = state.morningCondition) {
    if (!isTodayMorningConditionReady(mc)) return false;
    if (mc.allowOverload === false) return true;
    if (mc.tier === 'recovery' || mc.tier === 'depletion') return true;
    if (typeof mc.objectiveScore10 === 'number' && mc.objectiveScore10 < 5.2) return true;
    return false;
  }

  async function refreshMorningConditionOnly({ manual = false } = {}) {
    if (!state.syncKey || state.isRefreshingMorningHealth) return false;
    state.isRefreshingMorningHealth = true;
    if (manual) renderMorningCondition();
    try {
      const resp = await fetch(`${RELAY_BASE_URL}/api/state?scope=morning&forceHealth=1&_t=${Date.now()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Workout-Key': state.syncKey
        }
      });
      if (!resp.ok) return false;
      const data = await resp.json().catch(() => null);
      if (data && data.ok && data.morningCondition) {
        const wasReady = isTodayMorningConditionReady(state.morningCondition);
        state.morningCondition = data.morningCondition;
        saveJson(STORAGE_KEYS.morningCond, data.morningCondition);
        const nowReady = isTodayMorningConditionReady(data.morningCondition);
        renderMorningCondition();
        if (nowReady) {
          stopMorningHealthPolling();
          if (!wasReady || manual) {
            const sc = formatMorningScoreToastSuffix(data.morningCondition);
            showAppToast(`🌅 今朝のコンディション${sc}を反映しました！`, 3400);
          }
          return true;
        }
        if (manual) {
          showAppToast('⏳ Pixel Watch から今朝の睡眠データがまだ届いていません（自動で再チェックします）', 3000);
        }
      }
      return false;
    } catch (_) {
      return false;
    } finally {
      state.isRefreshingMorningHealth = false;
      renderMorningCondition();
    }
  }

  function stopMorningHealthPolling() {
    if (state.morningHealthPollTimer) {
      clearInterval(state.morningHealthPollTimer);
      state.morningHealthPollTimer = null;
    }
  }

  function ensureMorningHealthPollingIfNeeded() {
    if (!state.syncKey) return;
    if (isTodayMorningConditionReady()) {
      stopMorningHealthPolling();
      return;
    }
    if (state.morningHealthPollTimer) return;
    state.morningHealthPollCount = 0;
    // 起床直後でPixel Watchがまだ計算中の場合、セッション実行中も含めて90秒おきに最大10回（約15分間）自動で取りに行く
    state.morningHealthPollTimer = setInterval(() => {
      if (isTodayMorningConditionReady()) {
        stopMorningHealthPolling();
        return;
      }
      if (document.visibilityState === 'hidden') return;
      state.morningHealthPollCount += 1;
      if (state.morningHealthPollCount > 10) {
        stopMorningHealthPolling();
        return;
      }
      refreshMorningConditionOnly({ manual: false });
    }, 90000);
  }

  function renderMorningCondition() {
    if (!el.morningConditionBar) return;
    // 最初の待機画面（STEP 1・開始前）でのみ表示し、セッション開始後またはSTEP 2以降は非表示にして重量・回数パネルを1画面に収める
    if (!isInitialPreStartStandby()) {
      el.morningConditionBar.classList.add('hidden');
      return;
    }
    const mc = state.morningCondition;
    if (!mc || !mc.badge) {
      el.morningConditionBar.classList.add('hidden');
      return;
    }

    const readyToday = isTodayMorningConditionReady(mc);
    el.morningConditionBar.classList.remove(
      'hidden',
      'tier-boost',
      'tier-recovery',
      'tier-depletion',
      'tier-pending'
    );
    el.mcActionBtn.classList.remove('is-applied');

    if (!readyToday) {
      el.morningConditionBar.classList.add('tier-pending');
      el.mcBadge.textContent = state.isRefreshingMorningHealth
        ? '🔄 今朝の客観スコアを確認中...'
        : '⏳ 今朝の客観スコア同期待ち';
      const rawVitals = String(mc.vitalsSummary || '').replace(/^(今朝:\s*|前日参考:\s*)/, '');
      el.mcVitals.textContent = rawVitals ? `前日参考: ${rawVitals}` : '';
      el.mcMessage.textContent =
        'Pixel Watch から今朝のデータが上がり次第、自動で本日の客観スコアへ切り替わります（右ボタンで即時再取得）';
      el.mcActionBtn.classList.remove('hidden');
      el.mcActionBtn.textContent = state.isRefreshingMorningHealth ? '確認中...' : '🔄 今すぐ再取得';
      el.mcActionBtn.dataset.targetMode = 'refresh_health';
      return;
    }

    if (mc.tier === 'boost') el.morningConditionBar.classList.add('tier-boost');
    else if (mc.tier === 'depletion') el.morningConditionBar.classList.add('tier-depletion');
    else if (mc.tier === 'recovery') el.morningConditionBar.classList.add('tier-recovery');

    el.mcBadge.textContent = mc.badge;
    const cleanVitals = String(mc.vitalsSummary || '');
    el.mcVitals.textContent = cleanVitals.startsWith('今朝:') ? cleanVitals : `今朝: ${cleanVitals}`;
    el.mcMessage.textContent = mc.message || '';

    const recMode = mc.recommendedMode || 'full';
    const curMode = state.durationMode || 'full';

    if (recMode === 'care' && curMode !== 'care') {
      // 客観スコア < 4.0（🚨身体消耗 / 🆘強い身体消耗）または4.5h未満の深刻な短眠：通常・燃焼・時短いずれからでもケア15mを提案
      el.mcActionBtn.classList.remove('hidden');
      el.mcActionBtn.textContent = '🧘 ケア15mへ切替';
      el.mcActionBtn.dataset.targetMode = 'care';
    } else if (recMode === 'short' && (curMode === 'full' || curMode === 'burn')) {
      // 客観スコア 4.0〜5.1（🟠やや疲労・自律神経負荷）：通常40m・燃焼25mからHIIT省略の時短20mを提案
      el.mcActionBtn.classList.remove('hidden');
      el.mcActionBtn.textContent = '⚡ 時短20mへ切替';
      el.mcActionBtn.dataset.targetMode = 'short';
    } else if (curMode !== 'full') {
      el.mcActionBtn.classList.remove('hidden');
      el.mcActionBtn.classList.add('is-applied');
      el.mcActionBtn.textContent =
        curMode === 'burn'
          ? '✓ 燃焼25m中 (通常へ)'
          : curMode === 'short'
          ? '✓ 時短20m中 (通常へ)'
          : '✓ ケア15m中 (通常へ)';
      el.mcActionBtn.dataset.targetMode = 'full';
    } else {
      el.mcActionBtn.classList.add('hidden');
      el.mcActionBtn.dataset.targetMode = '';
    }
  }

  function renderDaySwitcher() {
    const order = [1, 2, 3, 4, 5, 6, 0];
    el.daySwitcher.innerHTML = '';
    order.forEach((dKey) => {
      const p = getActivePlan(dKey);
      const btn = document.createElement('button');
      btn.className = 'day-pill' + (dKey === state.selectedDay ? ' active' : '');
      const cleanShort = p.shortTheme.replace('(ホテル)', '').replace(' 集中', '');
      const pillShort = cleanShort.slice(0, 4).replace(/[・＆+＋]$/, '');
      btn.textContent = `${p.dayLabel.replace('曜', '')}:${pillShort}`;
      btn.title = `${p.dayLabel}｜${p.title}`;
      btn.addEventListener('click', () => {
        if (state.selectedDay === dKey) return;
        selectDay(dKey);
      });
      el.daySwitcher.appendChild(btn);
    });
    requestAnimationFrame(() => {
      const act = el.daySwitcher.querySelector('.day-pill.active');
      const navBar = el.daySwitcher.parentElement;
      if (act && navBar) {
        const targetLeft = act.offsetLeft - (navBar.clientWidth - act.clientWidth) / 2;
        navBar.scrollLeft = Math.max(0, targetLeft);
      }
      stabilizeFullscreenViewport();
    });
  }

  function renderOverallProgress() {
    const totalRemaining =
      state.steps.slice(state.currentIndex + 1).reduce((acc, s) => acc + s.durationSeconds, 0) +
      state.remainingSec;

    el.overallStepText.textContent = `STEP ${state.currentIndex + 1} / ${state.steps.length}`;
    el.overallRemainText.textContent = `残り ${formatMMSS(totalRemaining)}`;

    el.overallProgressBar.innerHTML = '';
    const totalAll = state.steps.reduce((a, s) => a + s.durationSeconds, 0) || 1;
    const colMap = {
      WORK: 'var(--col-work)',
      REST: 'var(--col-rest)',
      SETUP: 'var(--col-setup)',
      PREP: 'var(--col-setup)',
      HIIT: 'var(--col-hiit)',
      STRETCH: 'var(--col-stretch)',
      MEDITATION: 'var(--col-meditation)'
    };

    state.steps.forEach((s, idx) => {
      const seg = document.createElement('div');
      seg.className =
        'seg-item' +
        (idx < state.currentIndex ? ' done' : '') +
        (idx === state.currentIndex ? ' current' : '');
      seg.style.width = `${Math.max(1.2, (s.durationSeconds / totalAll) * 100)}%`;
      seg.style.background = colMap[s.themePhase] || 'var(--col-work)';
      el.overallProgressBar.appendChild(seg);
    });
  }

  function resolveActiveExerciseTarget(step) {
    if (!step || step.kind === 'video') return null;

    // 1. 本番セット中：いま実施している Set のピン枚数・負荷Lvを表示
    if (step.kind === 'work' && step.exerciseId) {
      return {
        exerciseId: step.exerciseId,
        title: step.title,
        defaultPlates: step.defaultPlates || 5,
        hidePlates: Boolean(step.hidePlates || state.locationMode === 'hotel'),
        setIndex: step.setIndex || 1,
        totalSets: step.totalSets || 3,
        cues: step.cues || [],
        isLiveSet: true,
        targetRole: 'current_work'
      };
    }

    // 2. セット間の休憩中：直前セットの記録は上段(#rpeFeedbackBox)に任せ、下段は「次のセット」のピン・負荷Lv準備を担当！
    if (step.kind === 'rest' && step.exerciseId) {
      const nextSetIdx = Math.min(step.totalSets || 3, (step.setIndex || 1) + 1);
      return {
        exerciseId: step.exerciseId,
        title: step.title.replace(/（休憩）$/, ''),
        defaultPlates: step.defaultPlates || 5,
        hidePlates: Boolean(step.hidePlates || state.locationMode === 'hotel'),
        setIndex: nextSetIdx,
        totalSets: step.totalSets || 3,
        cues: step.cues || [],
        isLiveSet: true,
        isNextSetPrep: true,
        targetRole: 'next_set_prep'
      };
    }

    // 3. 待機・ウォームアップ・種目切替(SETUP)中：これから始まる次の種目があればその Set 1 の初期ピン・負荷Lv準備を表示
    const upcoming = state.steps
      .slice(state.currentIndex + 1)
      .find((s) => Boolean(s.exerciseId));
    if (upcoming) {
      return {
        exerciseId: upcoming.exerciseId,
        title: upcoming.title,
        defaultPlates: upcoming.defaultPlates || 5,
        hidePlates: Boolean(upcoming.hidePlates || state.locationMode === 'hotel'),
        setIndex: 1,
        totalSets: upcoming.totalSets || 3,
        cues: upcoming.cues || step.cues || [],
        isLiveSet: false,
        targetRole: 'upcoming_exercise'
      };
    }

    // 4. 全マシン種目終了直後の移動ステップ（ヨガマット移動等）：直前種目の全セット記録確認チップを表示
    if ((step.kind === 'setup' || step.kind === 'transition') && step.prevExerciseId) {
      return {
        exerciseId: step.prevExerciseId,
        title: step.prevExerciseTitle || step.prevExerciseId,
        defaultPlates: step.prevDefaultPlates || 5,
        hidePlates: Boolean(step.prevHidePlates || state.locationMode === 'hotel'),
        setIndex: step.prevTotalSets || 3,
        totalSets: step.prevTotalSets || 3,
        cues: step.cues || [],
        isLiveSet: true,
        isPostExercise: true,
        targetRole: 'post_exercise_review'
      };
    }
    return null;
  }

  function getActiveEditingSetIndex(target) {
    if (!target) return 1;
    if (
      state.editingSetExId === target.exerciseId &&
      Number.isFinite(state.editingSetOverride) &&
      state.editingSetOverride >= 1 &&
      state.editingSetOverride <= target.totalSets
    ) {
      return state.editingSetOverride;
    }
    return target.setIndex || 1;
  }

  // 休憩中（直前セット完了後）および種目切替直後（最終セット完了後）のみ表示（本番セット中は非表示）
  function resolveRpeTargetForStep(step) {
    if (!step) return null;
    if (step.kind === 'rest' && step.exerciseId) {
      return {
        exerciseId: step.exerciseId,
        title: step.title.replace(/（休憩）$/, ''),
        defaultPlates: step.defaultPlates || 5,
        hidePlates: Boolean(step.hidePlates || state.locationMode === 'hotel'),
        setIndex: step.setIndex || 1,
        totalSets: step.totalSets || 3
      };
    }
    if ((step.kind === 'setup' || step.kind === 'transition') && step.prevExerciseId) {
      return {
        exerciseId: step.prevExerciseId,
        title: step.prevExerciseTitle || step.prevExerciseId,
        defaultPlates: step.prevDefaultPlates || 5,
        hidePlates: Boolean(step.prevHidePlates || state.locationMode === 'hotel'),
        setIndex: step.prevTotalSets || 3,
        totalSets: step.prevTotalSets || 3
      };
    }
    return null;
  }

  function renderSetLogStrip(activeTarget) {
    if (!el.setLogStrip) return;
    if (!activeTarget || activeTarget.totalSets < 1) {
      el.setLogStrip.classList.add('hidden');
      el.setLogStrip.innerHTML = '';
      return;
    }

    const total = activeTarget.totalSets;
    const editingSet = getActiveEditingSetIndex(activeTarget);
    el.setLogStrip.classList.remove('hidden');
    el.setLogStrip.style.setProperty('--set-cols', String(total));
    el.setLogStrip.innerHTML = '';

    for (let s = 1; s <= total; s++) {
      const entry = getTodaySetEntry(activeTarget.exerciseId, s);
      const hasRep = entry && entry.reps !== null;
      const isEditing = s === editingSet;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'set-log-chip' +
        (hasRep ? ' recorded' : '') +
        (isEditing ? ' editing' : '');

      if (activeTarget.hidePlates) {
        const effLv = getEffectiveLoadLevelForSet(activeTarget.exerciseId, s);
        btn.textContent = hasRep ? `S${s} Lv${effLv}×${entry.reps}` : `S${s} Lv${effLv}`;
        btn.title = `タップして Set ${s} の負荷Lv・回数を編集`;
      } else {
        const effP = getEffectivePlatesForSet(activeTarget.exerciseId, s, activeTarget.defaultPlates);
        btn.textContent = hasRep ? `S${s} ${effP}枚×${entry.reps}` : `S${s} ${effP}枚`;
        btn.title = `タップして Set ${s} の重量・回数を編集`;
      }
      btn.addEventListener('click', () => {
        state.editingSetExId = activeTarget.exerciseId;
        state.editingSetOverride = s;
        renderCurrentStep();
      });
      el.setLogStrip.appendChild(btn);
    }
  }

  function renderOverloadAndRpe(step, activeTarget) {
    // 1. 漸進性過負荷（ピン＋1枚 / ホテル負荷＋1Lv提案）バナー（客観スコア < 5.2 の疲労・消耗日は無理な増量提案を自動保留）
    if (el.overloadBanner) {
      el.overloadBanner.classList.add('hidden');
      el.overloadBanner.classList.remove('fatigue-hold');
      if (el.overloadAcceptBtn) el.overloadAcceptBtn.classList.remove('hidden');
      if (activeTarget && !activeTarget.isPostExercise) {
        const exId = activeTarget.exerciseId;
        const isWeightEx = !activeTarget.hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);
        const rpe = state.rpeMap[exId] || {};
        const todayIso = getTodayJst();
        const fatigueHold = isOverloadSuppressedByMorningFatigue();
        const objScTxt =
          state.morningCondition?.objectiveScore10 != null
            ? `客観${Number(state.morningCondition.objectiveScore10).toFixed(1)}/10`
            : '疲労ケア推奨';

        if (isWeightEx) {
          const curMaxPlates = computeMaxPlatesForExercise(exId, activeTarget.defaultPlates);
          if (
            Number(rpe.easyStreak || 0) >= 2 &&
            !hasSubTenOrDroppedWeight(exId, true) &&
            rpe.lastUpgradeDate !== todayIso &&
            curMaxPlates < DATA.maxPlates
          ) {
            el.overloadBanner.classList.remove('hidden');
            if (fatigueHold) {
              el.overloadBanner.classList.add('fatigue-hold');
              if (el.overloadAcceptBtn) el.overloadAcceptBtn.classList.add('hidden');
              delete el.overloadBanner.dataset.exerciseId;
              el.overloadText.textContent = `🛡️ ${rpe.easyStreak}連続「余裕」達成中ですが、今朝は${objScTxt}のため増量せず${curMaxPlates}枚目キープ推奨（回復日に＋1枚提案します）`;
            } else {
              const nextPlates = curMaxPlates + 1;
              const nextDet = formatPlateDetail(nextPlates);
              el.overloadBanner.dataset.exerciseId = exId;
              el.overloadBanner.dataset.nextPlates = String(nextPlates);
              el.overloadBanner.dataset.isWeightEx = '1';
              el.overloadBanner.dataset.exerciseName = activeTarget.title;
              el.overloadText.textContent = `🚀 全Set10回＆${rpe.easyStreak}連続「余裕😊」！${curMaxPlates}→${nextPlates}枚目(${nextDet.kg}kg)へ上げますか？`;
            }
          }
        } else {
          const curMaxLv = computeMaxLoadLevelForExercise(exId);
          if (
            Number(rpe.easyStreak || 0) >= 2 &&
            !hasSubTenOrDroppedWeight(exId, false) &&
            rpe.lastUpgradeDate !== todayIso &&
            curMaxLv < MAX_LOAD_LV
          ) {
            el.overloadBanner.classList.remove('hidden');
            if (fatigueHold) {
              el.overloadBanner.classList.add('fatigue-hold');
              if (el.overloadAcceptBtn) el.overloadAcceptBtn.classList.add('hidden');
              delete el.overloadBanner.dataset.exerciseId;
              el.overloadText.textContent = `🛡️ ${rpe.easyStreak}連続「余裕」達成中ですが、今朝は${objScTxt}のためLv.${curMaxLv}キープ推奨（回復日に＋1Lv提案します）`;
            } else {
              const nextLv = curMaxLv + 1;
              const nextMeta = formatLoadLevelDetail(nextLv);
              el.overloadBanner.dataset.exerciseId = exId;
              el.overloadBanner.dataset.nextPlates = String(nextLv);
              el.overloadBanner.dataset.isWeightEx = '0';
              el.overloadBanner.dataset.exerciseName = activeTarget.title;
              el.overloadText.textContent = `🚀 全Setクリア＆${rpe.easyStreak}連続「余裕😊」！Lv.${curMaxLv}→Lv.${nextLv}(${nextMeta.short})へ上げますか？`;
            }
          }
        }
      }
    }

    // 2. 直前セットの回数ワンタップ ＆ 手応えワンタップ（休憩中・種目完了直後に最上段へ集約表示）
    if (el.rpeFeedbackBox) {
      const target = resolveRpeTargetForStep(step);
      if (!target) {
        el.rpeFeedbackBox.classList.add('hidden');
      } else {
        const targetSetIdx =
          target.exerciseId === state.editingSetExId &&
          step.kind !== 'rest' &&
          Number.isFinite(state.editingSetOverride) &&
          state.editingSetOverride >= 1 &&
          state.editingSetOverride <= target.totalSets
            ? state.editingSetOverride
            : target.setIndex || 1;

        el.rpeFeedbackBox.classList.remove('hidden');
        el.rpeFeedbackBox.dataset.exerciseId = target.exerciseId;
        el.rpeFeedbackBox.dataset.exerciseName = target.title;
        el.rpeFeedbackBox.dataset.defaultPlates = String(target.defaultPlates || 5);
        el.rpeFeedbackBox.dataset.setIndex = String(targetSetIdx);
        el.rpeFeedbackBox.dataset.hidePlates = target.hidePlates ? '1' : '0';

        const shortName = cleanExerciseShortTitle(target.title);
        if (step.kind === 'setup' || step.kind === 'transition') {
          el.rpeHeadingTitle.textContent = `✅ 直前「${shortName}」Set ${targetSetIdx} 回数＆手応え`;
        } else {
          el.rpeHeadingTitle.textContent = `✅ 直前の Set ${targetSetIdx}：回数 ＆ 手応え`;
        }

        const isHomeWeightEx = !target.hidePlates && Boolean(HOME_PLATE_EXERCISES[target.exerciseId]);
        const setEntry = getTodaySetEntry(target.exerciseId, targetSetIdx);
        const setRepVal = setEntry ? setEntry.reps : null;
        const shownRepNum =
          setRepVal !== null
            ? setRepVal
            : getEffectiveRepsForSet(target.exerciseId, targetSetIdx, isHomeWeightEx ? 10 : 12);

        if (el.rpeRepsValueText) {
          el.rpeRepsValueText.textContent = setRepVal !== null ? `${shownRepNum}回✓` : `${shownRepNum}回`;
        }

        if (el.repQuickRow) {
          el.repQuickRow.querySelectorAll('.rep-pill').forEach((pill) => {
            pill.classList.toggle('selected', setRepVal !== null && Number(pill.dataset.reps) === setRepVal);
          });
        }
        if (el.rpeBtnRow) {
          el.rpeBtnRow.classList.remove('hidden');
        }

        const rpeInfo = state.rpeMap[target.exerciseId] || {};
        const todayIso = getTodayJst();
        const ratedToday = rpeInfo.lastRatedDate === todayIso ? rpeInfo.lastRpe : null;

        el.rpeBtnRow.querySelectorAll('.rpe-btn').forEach((btn) => {
          btn.classList.toggle('selected', Boolean(ratedToday && btn.dataset.rpe === ratedToday));
        });

        const streak = Number(rpeInfo.easyStreak || 0);
        const maxLabel = isHomeWeightEx
          ? `最高${computeMaxPlatesForExercise(target.exerciseId, target.defaultPlates)}枚`
          : `最高Lv.${computeMaxLoadLevelForExercise(target.exerciseId)}`;
        const upUnit = isHomeWeightEx ? '＋1枚' : '＋1Lv';

        if (hasSubTenOrDroppedWeight(target.exerciseId, isHomeWeightEx)) {
          el.rpeStreakHint.textContent = `🎯 次回初期: ${maxLabel}`;
        } else if (streak >= 2) {
          el.rpeStreakHint.textContent = `🔥 次回${upUnit}提案ON！`;
        } else if (streak === 1) {
          el.rpeStreakHint.textContent = `✨ あと1回「余裕」で${upUnit}提案`;
        } else if (ratedToday) {
          el.rpeStreakHint.textContent = `✓ 次回初期: ${maxLabel}`;
        } else {
          el.rpeStreakHint.textContent = `10回×余裕2連続で${upUnit}提案`;
        }
      }
    }
  }

  function renderAddonStatusAndMissedUI() {
    const customActive = hasActiveAddonCustomization(state.selectedDay, state.addonConfig);
    const orderedParts = getOrderedActiveStrengthParts(
      state.selectedDay,
      state.addonConfig,
      state.durationMode,
      state.locationMode
    );
    const extraParts = orderedParts.filter((pk) => pk !== state.selectedDay);

    if (el.openAddonModalBtn) {
      el.openAddonModalBtn.classList.toggle('hidden', !isInitialPreStartStandby());
      el.openAddonModalBtn.classList.toggle('active', customActive);
      if (extraParts.length > 0) {
        const names = extraParts.map((pk) => STRENGTH_PART_META[pk]?.shortName || '').join('・');
        el.openAddonModalBtn.textContent = `➕ 合体中:${names}`;
      } else if (customActive) {
        el.openAddonModalBtn.textContent = '➕ 種目調整中';
      } else {
        el.openAddonModalBtn.textContent = '➕ 部位合体';
      }
    }

    if (!el.weeklyMissedBar || !el.wmbText || !el.wmbOpenBtn) return;

    // 最初の待機画面（STEP 1・開始前）でのみ表示し、セッション開始後またはSTEP 2以降は非表示にして右ペインを1画面完結させる
    if (!isInitialPreStartStandby()) {
      el.weeklyMissedBar.classList.add('hidden');
      return;
    }

    if (customActive && state.durationMode !== 'care') {
      const seqLabel = orderedParts.length
        ? orderedParts.map((pk) => STRENGTH_PART_META[pk]?.shortName || '').join(' → ')
        : 'カスタム';
      el.weeklyMissedBar.classList.remove('hidden');
      el.weeklyMissedBar.classList.add('mode-active-merge');
      el.wmbText.textContent = `🔗 合体編成中：${seqLabel}`;
      el.wmbOpenBtn.textContent = '⚙️ 変更・解除';
      return;
    }

    el.weeklyMissedBar.classList.remove('mode-active-merge');
    const wkStatus = getWeeklyStrengthPartsStatus();
    // 本日選択中の曜日以外の「今週予定日を過ぎて未実施の部位」をコンパクト通知
    const missedToRemind = wkStatus.missedOverdueParts.filter((pk) => pk !== state.selectedDay);
    if (missedToRemind.length > 0) {
      const names = missedToRemind.map((pk) => STRENGTH_PART_META[pk]?.shortName || '').join('・');
      el.weeklyMissedBar.classList.remove('hidden');
      el.wmbText.textContent = `💡 今週未実施の部位：${names}`;
      el.wmbOpenBtn.textContent = '＋今日に合体';
    } else {
      el.weeklyMissedBar.classList.add('hidden');
    }
  }

  function renderInlineSplitTracker() {
    if (!el.inlineSplitCheckBox) return;
    const todayIso = getTodayJst();
    const todayRec =
      state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay) ||
      state.logs.find((l) => l.date === todayIso);
    const curLv = todayRec?.splitLevel ? Number(todayRec.splitLevel) : null;
    const curMemo = String(todayRec?.splitMemo || '');

    if (el.inlineSplitLevelBtns) {
      el.inlineSplitLevelBtns.querySelectorAll('button').forEach((btn) => {
        btn.classList.toggle('saved', Boolean(curLv && Number(btn.dataset.level) === curLv));
      });
    }
    if (el.inlineSplitChips) {
      el.inlineSplitChips.querySelectorAll('.split-chip').forEach((chip) => {
        chip.classList.toggle('active', curMemo.includes(chip.dataset.memo));
      });
    }
    if (el.inlineSplitStatus) {
      if (curLv || curMemo) {
        const lvTxt = curLv ? `Lv.${curLv}` : '';
        const memoShort = curMemo ? ` ${curMemo.split(' / ')[0]}` : '';
        el.inlineSplitStatus.textContent = `✓ ${lvTxt}${memoShort}`.trim();
        el.inlineSplitStatus.classList.add('saved');
      } else {
        el.inlineSplitStatus.textContent = 'タップで即時保存';
        el.inlineSplitStatus.classList.remove('saved');
      }
    }
  }

  function renderCurrentStep() {
    const plan = getActivePlan(state.selectedDay);
    const step = state.steps[state.currentIndex];
    if (!step) return;

    el.body.dataset.phase = state.hasStartedOnce ? step.themePhase : 'IDLE';
    renderMorningCondition();
    renderAddonStatusAndMissedUI();
    if (el.controlPane && !isScrollablePortraitViewport()) {
      el.controlPane.scrollTop = 0;
    }
    stabilizeFullscreenViewport();

    const hasStrengthSteps = state.steps.some((s) => Boolean(s.exerciseId));
    const locBadge =
      state.locationMode === 'hotel' && ((state.selectedDay >= 1 && state.selectedDay <= 5) || hasStrengthSteps)
        ? '🏨 ホテル｜'
        : '🏠 自宅｜';
    const durSuffix =
      state.durationMode === 'burn'
        ? ' [🔥燃焼25m]'
        : state.durationMode === 'short'
        ? ' [⚡時短20m]'
        : state.durationMode === 'care'
        ? ' [🧘ケア15m]'
        : '';
    const effTheme = getEffectiveSessionShortTheme(state.selectedDay, state.addonConfig);
    el.dayTag.textContent = `${locBadge}${plan.dayLabel}・${effTheme}${durSuffix}`;
    el.workoutMainTitle.textContent = step.title;
    el.idleHeroBanner.classList.toggle('hidden', state.hasStartedOnce);

    const canShowIrotecDemo =
      state.locationMode === 'home' &&
      state.durationMode !== 'care' &&
      state.steps.some((s) => Boolean(s.exerciseId && !s.hidePlates));
    el.toggleDemoPipBtn.classList.toggle('hidden', !canShowIrotecDemo);

    const isVideoStep = step.kind === 'video';
    el.stagePane.classList.toggle('mode-video', isVideoStep);
    el.stagePane.classList.toggle('show-demo-pip', !isVideoStep && state.showDemoPip && canShowIrotecDemo);
    el.toggleDemoPipBtn.classList.toggle('active', state.showDemoPip && canShowIrotecDemo);

    if (isVideoStep) {
      el.ytBadge.textContent = step.badge || step.phaseLabel;
      el.ytSafetyTip.textContent = step.safetyTip || '';
    } else {
      if (step.image) {
        const versionedImg = step.image.includes('?') ? step.image : `${step.image}?v=${APP_VERSION}`;
        if (el.exerciseGuideImg.getAttribute('src') !== versionedImg) {
          el.exerciseGuideImg.src = versionedImg;
        }
      }
      el.hwPulley.textContent = step.pulley || 'マット / 準備';
      el.hwAttachment.textContent = step.attachment || '--';

      if (step.exerciseId && !step.hidePlates && state.locationMode === 'home') {
        const isRestStep = step.kind === 'rest';
        const dispSetIdx = isRestStep
          ? Math.min(step.totalSets || 3, (step.setIndex || 1) + 1)
          : step.setIndex || 1;
        const curPlates = getEffectivePlatesForSet(step.exerciseId, dispSetIdx, step.defaultPlates);
        const maxPlates = computeMaxPlatesForExercise(step.exerciseId, step.defaultPlates);
        const detail = formatPlateDetail(curPlates);
        const maxNote = maxPlates > curPlates ? ` [最高${maxPlates}枚]` : '';
        el.hwPinDisplay.classList.remove('hidden');
        el.hwPinDisplay.textContent = isRestStep
          ? `次 Set${dispSetIdx} ピン：${curPlates}枚目 (約${detail.kg}kg)${maxNote}`
          : `Set${dispSetIdx} ピン：${curPlates}枚目 (約${detail.kg}kg)${maxNote}`;
      } else if (step.exerciseId) {
        const isRestStep = step.kind === 'rest';
        const dispSetIdx = isRestStep
          ? Math.min(step.totalSets || 3, (step.setIndex || 1) + 1)
          : step.setIndex || 1;
        const curLv = getEffectiveLoadLevelForSet(step.exerciseId, dispSetIdx);
        const maxLv = computeMaxLoadLevelForExercise(step.exerciseId);
        const lvMeta = formatLoadLevelDetail(curLv);
        const maxNote = maxLv > curLv ? ` [最高Lv.${maxLv}]` : '';
        el.hwPinDisplay.classList.remove('hidden');
        el.hwPinDisplay.textContent = isRestStep
          ? `次 Set${dispSetIdx} 負荷：Lv.${curLv}(${lvMeta.short})${maxNote}`
          : `Set${dispSetIdx} 負荷：Lv.${curLv}(${lvMeta.short})${maxNote}`;
      } else {
        const upcomingEx = state.steps
          .slice(state.currentIndex + 1)
          .find((s) => Boolean(s.exerciseId));
        if (upcomingEx && !upcomingEx.hidePlates && state.locationMode === 'home') {
          const s1Plates = getEffectivePlatesForSet(upcomingEx.exerciseId, 1, upcomingEx.defaultPlates);
          const detail = formatPlateDetail(s1Plates);
          el.hwPinDisplay.classList.remove('hidden');
          el.hwPinDisplay.textContent = `次種目ピン：${s1Plates}枚目 (約${detail.kg}kg)`;
        } else if (upcomingEx) {
          const s1Lv = getEffectiveLoadLevelForSet(upcomingEx.exerciseId, 1);
          const lvMeta = formatLoadLevelDetail(s1Lv);
          el.hwPinDisplay.classList.remove('hidden');
          el.hwPinDisplay.textContent = `次種目負荷：Lv.${s1Lv} (${lvMeta.short})`;
        } else {
          el.hwPinDisplay.classList.add('hidden');
        }
      }

      el.actionStepsRow.innerHTML = '';
      const chips = step.actionSteps && step.actionSteps.length ? step.actionSteps : (step.cues || []).slice(0, 3);
      chips.slice(0, 3).forEach((txt) => {
        const div = document.createElement('div');
        div.className = 'action-step-chip';
        div.textContent = txt;
        el.actionStepsRow.appendChild(div);
      });

      el.setupInstruction.textContent = step.speechText || step.setupNote || '';
    }

    el.phasePill.textContent = step.phaseLabel;
    el.currentStepTitle.textContent = step.title;
    el.currentStepSub.textContent = step.subtitle || '';

    el.setDots.innerHTML = '';
    if (step.totalSets) {
      for (let i = 1; i <= step.totalSets; i++) {
        const dot = document.createElement('span');
        dot.className = 'set-dot' + (i < step.setIndex ? ' done' : '') + (i === step.setIndex ? ' active' : '');
        el.setDots.appendChild(dot);
      }
      const txt = document.createElement('span');
      txt.textContent = `${step.setIndex}/${step.totalSets}`;
      el.setDots.appendChild(txt);
    }

    if (!state.isRunning) {
      el.timerStateLabel.textContent = state.hasStartedOnce
        ? '\\ PAUSED・一時停止中 /'
        : '\\ READY・朝一スタート待機中 /';
    } else if (step.totalSets) {
      el.timerStateLabel.textContent =
        step.kind === 'rest'
          ? `\\ 休憩中・次はセット ${step.setIndex + 1}/${step.totalSets} /`
          : `\\ セット ${step.setIndex}/${step.totalSets}・残り時間 /`;
    } else {
      const microMap = {
        WORK: isVideoStep ? '\\ 動画と一緒に下半身強化中！ /' : '\\ 本番セット・残り時間 /',
        REST: '\\ インターバル休憩 /',
        SETUP: '\\ フォーム＆器具セット /',
        PREP: '\\ ウォームアップ準備 /',
        HIIT: '\\ 動画と一緒に燃焼中！ /',
        STRETCH: '\\ 股割り・深呼吸キープ /',
        MEDITATION: '\\ 仕上げ5分間・静かな瞑想 /'
      };
      el.timerStateLabel.textContent = microMap[step.themePhase] || '\\ ACTIVE /';
    }

    if (el.minus10Btn && el.plus15Btn) {
      el.minus10Btn.title = isVideoStep ? '動画を10秒先へ進める' : '残り時間を10秒減らす';
      el.plus15Btn.title = isVideoStep ? '動画を15秒巻き戻す' : '時間を15秒延長する';
    }

    updateTimerUI();

    const activeTarget = resolveActiveExerciseTarget(step);

    el.plateSelector.classList.add('hidden');
    el.hotelTipBox.classList.add('hidden');
    el.videoContextBox.classList.add('hidden');
    if (el.inlineSplitCheckBox) el.inlineSplitCheckBox.classList.add('hidden');

    if (isVideoStep) {
      el.videoContextBox.classList.remove('hidden');
      el.videoChannelTag.textContent = `📺 ${step.channel || 'YouTube'}`;
      el.ytExternalLink.href = `https://www.youtube.com/watch?v=${step.videoId}&t=${step.startSeconds || 0}s`;
      const canShuffle = step.isDailyStretch || step.isDailyMeditation;
      el.shuffleStretchBtn.classList.toggle('hidden', !canShuffle);
      if (step.isDailyMeditation) {
        el.shuffleStretchBtn.textContent = '🎲 もう一方の瞑想音楽へ';
      } else {
        el.shuffleStretchBtn.textContent = '🎲 別の股割り定番動画へ';
      }
      if (el.rpeFeedbackBox) el.rpeFeedbackBox.classList.add('hidden');
    } else if (step.isSplitCheck && el.inlineSplitCheckBox) {
      if (el.rpeFeedbackBox) el.rpeFeedbackBox.classList.add('hidden');
      el.inlineSplitCheckBox.classList.remove('hidden');
      renderInlineSplitTracker();
    } else if (activeTarget) {
      el.plateSelector.classList.remove('hidden');
      renderSetLogStrip(activeTarget);

      const editSet = getActiveEditingSetIndex(activeTarget);
      const defReps = activeTarget.hidePlates ? 12 : 10;
      const shownReps = getEffectiveRepsForSet(activeTarget.exerciseId, editSet, defReps);
      if (el.repsCountNum) el.repsCountNum.textContent = String(shownReps);

      const rpeTargetNow = resolveRpeTargetForStep(step);
      const manualChipEditing =
        state.editingSetExId === activeTarget.exerciseId &&
        Number.isFinite(state.editingSetOverride) &&
        !(
          rpeTargetNow &&
          rpeTargetNow.exerciseId === activeTarget.exerciseId &&
          (rpeTargetNow.setIndex || 1) === editSet
        );

      // 通常時はピン枚数・負荷Lvのみに絞り（重複する回数ステッパーは非表示）、過去セットチップ(S1等)を手動選択した時のみ回数編集も出す
      el.plateStepperWrap?.classList.remove('hidden');
      el.repsStepperWrap?.classList.toggle('hidden', !manualChipEditing);
      el.twinStepperGrid?.classList.remove('reps-only');
      el.twinStepperGrid?.classList.toggle('load-only', !manualChipEditing);

      const shortExTitle = cleanExerciseShortTitle(activeTarget.title);

      if (activeTarget.hidePlates) {
        const setLv = getEffectiveLoadLevelForSet(activeTarget.exerciseId, editSet);
        const maxLv = computeMaxLoadLevelForExercise(activeTarget.exerciseId);
        const lvMeta = formatLoadLevelDetail(setLv);
        el.plateCountNum.textContent = `Lv.${setLv}`;
        if (el.plateUnitLabel) el.plateUnitLabel.textContent = lvMeta.short;

        if (el.plateHeadingTitle) {
          if (manualChipEditing) {
            el.plateHeadingTitle.textContent = `✏️ Set ${editSet}/${activeTarget.totalSets} 負荷Lv＆回数を修正`;
          } else if (activeTarget.isPostExercise) {
            el.plateHeadingTitle.textContent = `直前「${shortExTitle}」全セット確認`;
          } else if (activeTarget.isNextSetPrep) {
            el.plateHeadingTitle.textContent = `⏭ 次の Set ${editSet}/${activeTarget.totalSets}：負荷Lv準備`;
          } else if (activeTarget.isLiveSet) {
            el.plateHeadingTitle.textContent = `実施中：Set ${editSet}/${activeTarget.totalSets} 負荷レベル`;
          } else {
            el.plateHeadingTitle.textContent = `⏭ 次種目「${shortExTitle}」初期負荷準備`;
          }
        }
        const maxHint = maxLv > setLv ? ` ｜次回:最高Lv.${maxLv}` : '';
        el.plateKgHint.textContent = `${lvMeta.detail}${maxHint}`;

        if (el.hotelInlineCue) {
          const cueTxt = (activeTarget.cues && activeTarget.cues[0]) || (step.cues && step.cues[0]) || '';
          if (cueTxt) {
            el.hotelInlineCue.classList.remove('hidden');
            el.hotelInlineCue.textContent = `💡 ${cueTxt}`;
          } else {
            el.hotelInlineCue.classList.add('hidden');
          }
        }
      } else {
        const setPlates = getEffectivePlatesForSet(activeTarget.exerciseId, editSet, activeTarget.defaultPlates);
        const maxPlates = computeMaxPlatesForExercise(activeTarget.exerciseId, activeTarget.defaultPlates);
        const pDetail = formatPlateDetail(setPlates);
        el.plateCountNum.textContent = String(setPlates);
        if (el.plateUnitLabel) el.plateUnitLabel.textContent = '枚目';
        if (el.hotelInlineCue) el.hotelInlineCue.classList.add('hidden');

        if (el.plateHeadingTitle) {
          if (manualChipEditing) {
            el.plateHeadingTitle.textContent = `✏️ Set ${editSet}/${activeTarget.totalSets} ピン＆回数を修正`;
          } else if (activeTarget.isPostExercise) {
            el.plateHeadingTitle.textContent = `直前「${shortExTitle}」全セット確認`;
          } else if (activeTarget.isNextSetPrep) {
            el.plateHeadingTitle.textContent = `⏭ 次の Set ${editSet}/${activeTarget.totalSets}：ピン枚数準備`;
          } else if (activeTarget.isLiveSet) {
            el.plateHeadingTitle.textContent = `実施中：Set ${editSet}/${activeTarget.totalSets} ピン枚数`;
          } else {
            el.plateHeadingTitle.textContent = `⏭ 次種目「${shortExTitle}」初期ピン準備`;
          }
        }
        const maxHint = maxPlates > setPlates ? ` ｜次回初期:最高${maxPlates}枚` : '';
        el.plateKgHint.textContent = `約${pDetail.kg} kg${maxHint}`;
      }

      renderOverloadAndRpe(step, activeTarget);
    } else {
      const rpeTarget = resolveRpeTargetForStep(step);
      if (rpeTarget) {
        renderOverloadAndRpe(step, null);
      } else {
        if (el.rpeFeedbackBox) el.rpeFeedbackBox.classList.add('hidden');
        el.hotelTipBox.classList.remove('hidden');
        el.hotelTipText.textContent =
          (step.cues && step.cues[0]) || '反動を使わずゆっくり動かすことで、器具なしでもしっかり筋肉に効きます。';
      }
    }

    const nextStep = state.steps[state.currentIndex + 1];
    el.nextStepTitle.textContent = nextStep
      ? `${nextStep.title} (${formatMMSS(nextStep.durationSeconds)})`
      : '🏆 フルセッション完了';

    el.playPauseBtn.textContent = state.isRunning
      ? '⏸ 一時停止'
      : state.hasStartedOnce
      ? '▶ 再開'
      : state.hasResumableSession
      ? '▶ 続きから再開'
      : '▶ スタート';

    renderDurationToggle();
    renderMorningCondition();
    renderAddonStatusAndMissedUI();
    renderOverallProgress();
  }

  function updateTimerUI() {
    el.timerDigits.textContent = formatMMSS(state.remainingSec);
    const pct = state.stepTotalSec > 0 ? (state.remainingSec / state.stepTotalSec) * 100 : 0;
    el.stepProgressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;

    const totalRemaining =
      state.steps.slice(state.currentIndex + 1).reduce((acc, s) => acc + s.durationSeconds, 0) +
      state.remainingSec;
    el.overallRemainText.textContent = `残り ${formatMMSS(totalRemaining)}`;
  }

  // -------------------- Session Flow Control --------------------
  function syncStepDeadlineFromRemaining() {
    state.stepEndAtMs = Date.now() + Math.max(0, state.remainingSec) * 1000;
  }

  function setLocationMode(mode, { skipConfirm = false } = {}) {
    if (state.locationMode === mode) return;
    const label = mode === 'hotel' ? '🏨 ホテルモード' : '🏠 自宅モード';
    if (!skipConfirm && !confirmMidSessionReset(label)) return;
    pauseSession({ skipPersist: true });
    clearActiveSessionProgress();
    state.locationMode = mode;
    localStorage.setItem(STORAGE_KEYS.locationMode, mode);
    state.hasStartedOnce = false;
    state.editingSetOverride = null;
    state.editingSetExId = null;
    state.steps = buildSessionSteps(state.selectedDay);
    state.currentIndex = 0;
    state.stepTotalSec = state.steps[0].durationSeconds;
    state.remainingSec = state.stepTotalSec;
    state.halfwayCueFired = false;
    state.lastBeepRemainSec = null;
    renderLocationToggle();
    renderDurationToggle();
    renderDaySwitcher();
    renderCurrentStep();
    syncYouTubeForStep(state.steps[0], false);
    prefetchSessionVoices();
  }

  function setDurationMode(mode, { skipConfirm = false } = {}) {
    if (!['full', 'burn', 'short', 'care'].includes(mode) || state.durationMode === mode) return;
    const modeLabel =
      mode === 'burn'
        ? '🔥 燃焼25分編成（＋5分瞑想）'
        : mode === 'short'
        ? '⚡ 時短20分編成'
        : mode === 'care'
        ? '🧘 ケア15分編成'
        : '⏱️ 通常編成';
    if (!skipConfirm && !confirmMidSessionReset(modeLabel)) return;
    pauseSession({ skipPersist: true });
    clearActiveSessionProgress();
    state.durationMode = mode;
    localStorage.setItem(STORAGE_KEYS.durationMode, mode);
    localStorage.setItem(STORAGE_KEYS.durationModeDate, getTodayJst());
    state.hasStartedOnce = false;
    state.editingSetOverride = null;
    state.editingSetExId = null;
    state.steps = buildSessionSteps(state.selectedDay, state.selectedStretchId, state.selectedMeditationId);
    state.currentIndex = 0;
    state.stepTotalSec = state.steps[0].durationSeconds;
    state.remainingSec = state.stepTotalSec;
    state.halfwayCueFired = false;
    state.lastBeepRemainSec = null;
    renderDurationToggle();
    renderMorningCondition();
    renderCurrentStep();
    syncYouTubeForStep(state.steps[0], false);
    prefetchSessionVoices();
  }

  function selectDay(dayKey, keepSelections = false, { skipConfirm = false } = {}) {
    const planLabel = getActivePlan(dayKey)?.dayLabel || '別曜日';
    if (!skipConfirm && !confirmMidSessionReset(`${planLabel}メニュー`)) return;
    pauseSession({ skipPersist: true });
    clearActiveSessionProgress();
    state.selectedDay = dayKey;
    state.hasStartedOnce = false;
    state.editingSetOverride = null;
    state.editingSetExId = null;
    if (!keepSelections) {
      state.selectedStretchId = resolveFixedStretchId();
      state.selectedMeditationId = null;
    }
    state.steps = buildSessionSteps(dayKey);
    state.currentIndex = 0;
    state.stepTotalSec = state.steps[0].durationSeconds;
    state.remainingSec = state.stepTotalSec;
    state.halfwayCueFired = false;
    state.lastBeepRemainSec = null;
    renderLocationToggle();
    renderDurationToggle();
    renderDaySwitcher();
    renderCurrentStep();
    syncYouTubeForStep(state.steps[0], false);
    prefetchSessionVoices();
  }

  function restoreActiveSessionIfAny() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('day') || params.has('loc') || params.has('mode') || params.has('dur')) {
      return false;
    }
    const saved = loadJson(STORAGE_KEYS.activeSession, null);
    if (!saved || saved.date !== getTodayJst()) {
      return false;
    }
    if (saved.locationMode === 'home' || saved.locationMode === 'hotel') {
      state.locationMode = saved.locationMode;
    }
    if (['full', 'burn', 'short', 'care'].includes(saved.durationMode)) {
      state.durationMode = saved.durationMode;
    }
    if (typeof saved.dayKey === 'number' && DATA.homePlans[saved.dayKey]) {
      state.selectedDay = saved.dayKey;
    }
    if (saved.addonConfig && typeof saved.addonConfig === 'object') {
      state.addonConfig = {
        ...createDefaultAddonConfig(getTodayJst()),
        ...saved.addonConfig,
        date: getTodayJst()
      };
      saveTodayAddonConfig(state.addonConfig);
    }

    state.steps = buildSessionSteps(
      state.selectedDay,
      saved.selectedStretchId || null,
      saved.selectedMeditationId || null
    );
    if (!state.steps.length) return false;

    const idx = Math.min(Math.max(0, Math.round(Number(saved.currentIndex) || 0)), state.steps.length - 1);
    const step = state.steps[idx];
    const savedRemain = Math.round(Number(saved.remainingSec) || step.durationSeconds);
    const isMeaningfulProgress = idx > 0 || savedRemain < step.durationSeconds - 3;
    if (!isMeaningfulProgress) {
      clearActiveSessionProgress();
      return false;
    }

    state.currentIndex = idx;
    state.stepTotalSec = step.durationSeconds;
    state.remainingSec = Math.min(step.durationSeconds, Math.max(5, savedRemain));
    state.halfwayCueFired = Boolean(step.switchHalfway && state.remainingSec < Math.floor(step.durationSeconds / 2));
    state.lastBeepRemainSec = null;
    state.hasStartedOnce = false;
    state.hasResumableSession = true;

    renderLocationToggle();
    renderDurationToggle();
    renderDaySwitcher();
    renderCurrentStep();
    syncYouTubeForStep(step, false);
    prefetchSessionVoices();
    return true;
  }

  function loadStep(index, autoPlay) {
    if (index < 0 || index >= state.steps.length) return;
    stopShokoSpeech({ restoreYoutube: false });
    state.currentIndex = index;
    state.editingSetOverride = null;
    state.editingSetExId = null;

    const step = state.steps[index];
    state.stepTotalSec = step.durationSeconds;
    state.remainingSec = step.durationSeconds;
    state.halfwayCueFired = false;
    state.lastBeepRemainSec = null;
    if (state.isRunning) {
      syncStepDeadlineFromRemaining();
    } else {
      state.stepEndAtMs = 0;
    }
    persistActiveSessionProgress();
    prefetchUpcomingStepAudioBuffers(index);

    // 本番セット突入時：直前セットの枚数/負荷Lvを自動引き継ぎ（Set1は前回の最高値から開始）
    if (step.kind === 'work' && step.exerciseId) {
      const isWeightEx = !step.hidePlates && state.locationMode === 'home' && Boolean(HOME_PLATE_EXERCISES[step.exerciseId]);
      ensureSetLoadInitialized(step.exerciseId, step.setIndex || 1, step.defaultPlates, isWeightEx);
    }

    if (step.isDailyStretch && step.stretchId) {
      localStorage.setItem(STORAGE_KEYS.lastStretchId, step.stretchId);
    }
    if (step.isDailyMeditation && step.meditationId) {
      localStorage.setItem(STORAGE_KEYS.lastMeditationId, step.meditationId);
    }

    const willSpeak = autoPlay && stepWillHaveShokoVoice(step);
    state.isShokoSpeaking = willSpeak;

    renderCurrentStep();
    syncYouTubeForStep(step, autoPlay);

    if (autoPlay) {
      if (step.themePhase === 'MEDITATION') {
        playBeep(528, 300, 0.08);
      } else {
        playBeep(1174.66, 130, 0.12);
      }
      if (willSpeak) {
        speakShoko(step.speechText, { delayMs: 140 });
      }
    }
  }

  function startSession() {
    ensureAudioUnlocked();
    const firstLaunch = !state.hasStartedOnce;
    state.sessionCompleted = false;
    state.hasResumableSession = false;
    state.hasStartedOnce = true;
    state.isRunning = true;
    requestWakeLock();
    startAudioKeepAlive();
    syncStepDeadlineFromRemaining();
    persistActiveSessionProgress();

    const step = state.steps[state.currentIndex];
    // スタートタップの同期ジェスチャー内で本日1本目のYouTube動画を無音事前アンロック＆プリロード
    if (step && step.kind !== 'video') {
      primeYouTubeOnUserGesture();
    }

    if (step && step.kind === 'work' && step.exerciseId) {
      const isWeightEx = !step.hidePlates && state.locationMode === 'home' && Boolean(HOME_PLATE_EXERCISES[step.exerciseId]);
      ensureSetLoadInitialized(step.exerciseId, step.setIndex || 1, step.defaultPlates, isWeightEx);
    }
    renderCurrentStep();

    if (firstLaunch) {
      const willSpeak = stepWillHaveShokoVoice(step);
      state.isShokoSpeaking = willSpeak;
      playBeep(1046.5, 130, 0.12);
      syncYouTubeForStep(step, true);
      if (willSpeak) {
        speakShoko(step.speechText, { delayMs: 165 });
      }
      prefetchSessionVoices();
    } else if (step.kind === 'video' && state.ytReady && state.ytPlayer) {
      const pState = state.ytPlayer.getPlayerState ? state.ytPlayer.getPlayerState() : -1;
      const loadedVid = getLoadedYouTubeVideoId();
      if (
        loadedVid === step.videoId &&
        (pState === window.YT.PlayerState.PAUSED || pState === window.YT.PlayerState.BUFFERING)
      ) {
        state.ytPlayer.unMute();
        applyActiveYouTubeVolume({ smooth: false });
        state.ytPlayer.playVideo();
        clearInterval(state.videoMonitorHandle);
        const seq = state.videoLoadSeq;
        state.videoMonitorHandle = setInterval(() => {
          monitorActiveVideoStep(step, seq);
        }, 250);
      } else {
        syncYouTubeForStep(step, true);
      }
    } else {
      syncYouTubeForStep(step, true);
    }

    clearInterval(state.timerHandle);
    state.timerHandle = setInterval(tick, 400);
  }

  function pauseSession({ skipPersist = false } = {}) {
    const curStep = state.steps[state.currentIndex];
    if (state.isRunning && state.stepEndAtMs > 0 && (!curStep || curStep.kind !== 'video' || state.ytStepFailed)) {
      state.remainingSec = Math.max(1, Math.ceil((state.stepEndAtMs - Date.now()) / 1000));
    }
    state.stepEndAtMs = 0;
    state.isRunning = false;
    clearInterval(state.timerHandle);
    clearInterval(state.videoMonitorHandle);
    stopAudioKeepAlive();
    releaseWakeLock();
    stopShokoSpeech({ restoreYoutube: true });
    if (state.ytPlayer && state.ytPlayer.pauseVideo) {
      try {
        state.ytPlayer.pauseVideo();
      } catch (_) {}
    }
    if (!skipPersist && !state.sessionCompleted) {
      persistActiveSessionProgress();
    }
    renderCurrentStep();
  }

  function tick() {
    if (!state.isRunning) return;
    if (!isScrollablePortraitViewport()) {
      stabilizeFullscreenViewport();
    }
    const step = state.steps[state.currentIndex];
    if (!step) return;

    if (step.kind === 'video' && !state.ytStepFailed) {
      // YouTube API 初期化待ちの間は残り秒数を勝手に減らさず待機（最大10秒）
      if (
        !state.ytReady ||
        !state.ytPlayer ||
        !window.YT ||
        !window.YT.PlayerState ||
        typeof state.ytPlayer.getPlayerState !== 'function'
      ) {
        if (Date.now() - state.videoStepLoadedAtMs < 10000) {
          updateTimerUI();
          return;
        }
        state.ytStepFailed = true;
        syncStepDeadlineFromRemaining();
      } else {
        monitorActiveVideoStep(step, state.videoLoadSeq);
        if (state.steps[state.currentIndex] !== step) return;

        const pState = state.ytPlayer.getPlayerState();
        const startSec = step.startSeconds || 0;
        const endSec = state.videoEffectiveEndSec || step.endSeconds || startSec + step.durationSeconds;

        if (pState === window.YT.PlayerState.PLAYING && state.videoStepConfirmedPlaying) {
          const cur = typeof state.ytPlayer.getCurrentTime === 'function' ? state.ytPlayer.getCurrentTime() : startSec;
          const nextRemain = Math.max(1, Math.ceil(endSec - cur));
          const changed = nextRemain !== state.remainingSec;
          if (
            step.themePhase !== 'MEDITATION' &&
            changed &&
            nextRemain > 0 &&
            nextRemain <= 3 &&
            state.lastBeepRemainSec !== nextRemain
          ) {
            state.lastBeepRemainSec = nextRemain;
            playBeep(880, 95, 0.07);
          }
          state.remainingSec = nextRemain;
          state.stepTotalSec = Math.max(state.stepTotalSec, endSec - startSec);
          if (changed && nextRemain % 5 === 0) {
            persistActiveSessionProgress();
          }
        }

        updateTimerUI();
        return;
      }
    }

    // 実時刻差分（目標終了時刻 - 現在時刻）でカウント：通知確認や画面ロックでも秒数が遅れない
    if (!state.stepEndAtMs) {
      syncStepDeadlineFromRemaining();
    }
    const prevRemain = state.remainingSec;
    const nextRemain = Math.max(0, Math.ceil((state.stepEndAtMs - Date.now()) / 1000));
    state.remainingSec = nextRemain;

    const halfPoint = Math.floor(state.stepTotalSec / 2);
    if (step.switchHalfway && !state.halfwayCueFired && nextRemain <= halfPoint && nextRemain > 2) {
      state.halfwayCueFired = true;
      playBeep(987.77, 130, 0.14);
      speakShoko(
        step.isCooldownStretch
          ? 'はい、ここで左右を入れ替えましょう！反対側も気持ちよく伸ばしていきますよ！'
          : 'はい、ここで左右の手を入れ替えましょう！反対側も丁寧に効かせていきますよ！'
      );
    }

    if (
      step.themePhase !== 'MEDITATION' &&
      nextRemain > 0 &&
      nextRemain <= 3 &&
      state.lastBeepRemainSec !== nextRemain &&
      prevRemain - nextRemain <= 2
    ) {
      state.lastBeepRemainSec = nextRemain;
      playBeep(880, 95, step.kind === 'video' ? 0.07 : 0.13);
    }

    if (nextRemain <= 0) {
      advanceStep(1);
      return;
    }
    if (nextRemain !== prevRemain) {
      updateTimerUI();
      if (nextRemain % 5 === 0) {
        persistActiveSessionProgress();
      }
    }
  }

  function advanceStep(delta) {
    const nextIdx = state.currentIndex + delta;
    if (nextIdx < 0) {
      loadStep(0, state.isRunning);
      return;
    }
    if (nextIdx >= state.steps.length) {
      completeWorkoutSession();
      return;
    }
    loadStep(nextIdx, state.isRunning);
  }

  // -------------------- Notion Cloud Sync & Multi-Device State --------------------
  function computeCurrentSessionMetrics() {
    const hasWorkStep = state.steps.some((s) => s.themePhase === 'WORK');
    let secStrength = 0;
    let secCardio = 0;
    let secFlex = 0;
    let secMeditation = 0;

    state.steps.forEach((s) => {
      if (s.themePhase === 'WORK' || s.themePhase === 'REST') {
        secStrength += s.durationSeconds;
      } else if (s.themePhase === 'SETUP' || s.themePhase === 'PREP') {
        if (hasWorkStep) secStrength += s.durationSeconds;
        else secFlex += s.durationSeconds;
      } else if (s.themePhase === 'HIIT') {
        secCardio += s.durationSeconds;
      } else if (s.themePhase === 'STRETCH') {
        secFlex += s.durationSeconds;
      } else if (s.themePhase === 'MEDITATION') {
        secMeditation += s.durationSeconds;
      }
    });

    const weightsMap = {};
    const weightParts = [];
    const sessionMachineBlocks = getActiveSessionMachineBlocks();
    if (state.durationMode !== 'care' && sessionMachineBlocks.length > 0) {
      sessionMachineBlocks.forEach((b) => {
        if (!b.id) return;
        const shortTitle = b.title.replace(/（.*?）/g, (m) =>
          m.includes('横') ? '(横)' : m.includes('縦') ? '(縦)' : ''
        );

        if (state.locationMode === 'home' && !b.hidePlates) {
          const maxP = computeMaxPlatesForExercise(b.id, b.defaultPlates);
          const maxDet = formatPlateDetail(maxP);
          const cleanSets = getTodayCleanSetsList(b.id);
          const reps = getDefaultRepsForExercise(b.id, 10);
          const summaryCore = formatExerciseSetsSummary(b.id, {
            includeKg: true,
            defaultPlates: b.defaultPlates,
            defaultReps: 10,
            isWeightEx: true
          });
          const compactSetRepsTxt = formatExerciseSetsSummary(b.id, {
            includeKg: false,
            defaultPlates: b.defaultPlates,
            defaultReps: 10,
            isWeightEx: true
          });

          const rpeObj = state.rpeMap[b.id] || {};
          const todayRpe = rpeObj.lastRatedDate === getTodayJst() ? rpeObj.lastRpe : undefined;
          weightsMap[b.id] = {
            title: b.title,
            plates: maxP,
            kg: Number(maxDet.kg),
            reps,
            sets: cleanSets.length ? cleanSets : undefined,
            setReps: cleanSets.filter((s) => s.reps !== null).map((s) => s.reps),
            setRepsText: compactSetRepsTxt,
            rpe: todayRpe,
            rpeInfo: {
              ...rpeObj,
              lastReps: reps,
              lastSets: cleanSets.length ? cleanSets : rpeObj.lastSets,
              setRepsText: compactSetRepsTxt
            }
          };
          const rpeIcon =
            todayRpe === 'easy' ? '😊' : todayRpe === 'good' ? '👍' : todayRpe === 'hard' ? '🔥' : '';
          weightParts.push(`${shortTitle}: ${summaryCore}${rpeIcon}`);
        } else {
          // 出張ホテル種目・自重種目もセット別「負荷Lv×回数」を保存・同期
          const maxLv = computeMaxLoadLevelForExercise(b.id);
          const cleanSets = getTodayCleanSetsList(b.id);
          const reps = getDefaultRepsForExercise(b.id, 12);
          const rpeObj = state.rpeMap[b.id] || {};
          const todayRpe = rpeObj.lastRatedDate === getTodayJst() ? rpeObj.lastRpe : undefined;
          const shouldRecord =
            state.locationMode === 'hotel' ||
            state.loadMap[b.id] !== undefined ||
            state.repsMap[b.id] !== undefined ||
            cleanSets.length > 0 ||
            Boolean(todayRpe);

          if (shouldRecord) {
            const summaryCore = formatExerciseSetsSummary(b.id, {
              includeKg: true,
              defaultReps: 12,
              isWeightEx: false
            });
            const compactSetTxt = formatExerciseSetsSummary(b.id, {
              includeKg: false,
              defaultReps: 12,
              isWeightEx: false
            });
            weightsMap[b.id] = {
              title: b.title,
              loadLv: maxLv,
              reps,
              sets: cleanSets.length ? cleanSets : undefined,
              setReps: cleanSets.filter((s) => s.reps !== null).map((s) => s.reps),
              setRepsText: compactSetTxt,
              rpe: todayRpe,
              rpeInfo: {
                ...rpeObj,
                lastLoadLv: maxLv,
                lastReps: reps,
                lastSets: cleanSets.length ? cleanSets : rpeObj.lastSets,
                setRepsText: compactSetTxt
              }
            };
            const rpeIcon =
              todayRpe === 'easy' ? '😊' : todayRpe === 'good' ? '👍' : todayRpe === 'hard' ? '🔥' : '';
            weightParts.push(`${shortTitle}: ${summaryCore}${rpeIcon}`);
          }
        }
      });
    }

    const medObj = getAllMeditations().find((m) => m.id === state.selectedMeditationId);
    return {
      strengthMin: Math.round(secStrength / 60),
      cardioMin: Math.round(secCardio / 60),
      flexMin: Math.round(secFlex / 60),
      meditationMin: Math.max(5, Math.round(secMeditation / 60) || 5),
      weightsMap,
      weightsSummary: weightParts.join(' / '),
      meditationTitle: medObj ? medObj.title : '5分間の瞑想'
    };
  }

  function updateSyncUI(feedbackMessage) {
    if (!el.openSyncModalBtn) return;

    el.openSyncModalBtn.classList.remove('sync-on', 'sync-busy', 'sync-err');
    const badges = [el.logModalSyncBadge, el.syncModalBadge].filter(Boolean);
    badges.forEach((b) => b.classList.remove('connected', 'syncing', 'error'));

    const hasKey = Boolean(state.syncKey);
    if (!hasKey) {
      state.syncStatus = 'unconfigured';
      el.syncIconEmoji.textContent = '☁️';
      el.syncStatusLabel.textContent = '未連携';
      badges.forEach((b) => {
        b.textContent = '端末ローカル保存のみ（未連携）';
      });
      if (el.syncModalDetail) {
        el.syncModalDetail.textContent =
          'Notion「🏃 健康ダッシュボード」上部の専用ワンクリックリンクから開くと、スマホ・PC・タブレット間で自動同期が有効になります。';
      }
    } else if (state.syncStatus === 'syncing') {
      el.openSyncModalBtn.classList.add('sync-busy');
      el.syncIconEmoji.textContent = '🔄';
      el.syncStatusLabel.textContent = '同期中';
      badges.forEach((b) => {
        b.textContent = '🔄 Notion同期中...';
        b.classList.add('syncing');
      });
    } else if (state.syncStatus === 'unauthorized') {
      el.openSyncModalBtn.classList.add('sync-err');
      el.syncIconEmoji.textContent = '⚠️';
      el.syncStatusLabel.textContent = '要再設定';
      badges.forEach((b) => {
        b.textContent = '⚠️ 同期キー不一致';
        b.classList.add('error');
      });
      if (el.syncModalDetail) {
        el.syncModalDetail.textContent =
          '同期キーが一致しません。Notion「🏃 健康ダッシュボード」の専用リンクから再度開くか、正しいキーを入力してください。';
      }
    } else if (state.syncStatus === 'offline') {
      el.openSyncModalBtn.classList.add('sync-busy');
      el.syncIconEmoji.textContent = '📡';
      el.syncStatusLabel.textContent = '待機中';
      badges.forEach((b) => {
        b.textContent = '📡 オフライン保留中（復帰時自動送信）';
        b.classList.add('syncing');
      });
    } else {
      state.syncStatus = 'connected';
      el.openSyncModalBtn.classList.add('sync-on');
      el.syncIconEmoji.textContent = '☁️';
      el.syncStatusLabel.textContent = '同期ON';
      badges.forEach((b) => {
        b.textContent = '✅ Notion クラウド同期ON';
        b.classList.add('connected');
      });
      if (el.syncModalDetail) {
        const lastTxt = state.lastSyncedAt ? `（最終同期: ${state.lastSyncedAt}）` : '';
        el.syncModalDetail.textContent = `Notion「🏃 健康ダッシュボード」および全端末と自動同期中です${lastTxt}。`;
      }
    }

    if (feedbackMessage && el.logSyncFeedback) {
      el.logSyncFeedback.textContent = feedbackMessage;
    }
  }

  function enqueuePendingSync(endpoint, payload) {
    const queue = loadJson(STORAGE_KEYS.pendingQueue, []);
    const deduped = queue.filter((item) => {
      if (item.endpoint !== endpoint) return true;
      if (endpoint === '/api/plates' && item.payload?.exerciseId === payload?.exerciseId) return false;
      if (
        endpoint === '/api/session' &&
        item.payload?.date === payload?.date &&
        item.payload?.dayKey === payload?.dayKey
      ) {
        return false;
      }
      if (endpoint === '/api/split-level' && item.payload?.date === payload?.date) return false;
      return true;
    });
    deduped.push({ endpoint, payload, queuedAt: Date.now() });
    saveJson(STORAGE_KEYS.pendingQueue, deduped.slice(-25));
  }

  function getLogSessionKey(entry) {
    if (!entry || !entry.date) return '';
    if (entry.sessionId && /_d[0-6]$/.test(String(entry.sessionId))) {
      return String(entry.sessionId);
    }
    if (typeof entry.dayKey === 'number' && entry.dayKey >= 0 && entry.dayKey <= 6) {
      return `wf_${entry.date}_d${entry.dayKey}`;
    }
    return entry.sessionId ? String(entry.sessionId) : `wf_${entry.date}`;
  }

  async function relayRequest(endpoint, method = 'GET', payload = null, { allowQueue = true } = {}) {
    if (!state.syncKey || !RELAY_BASE_URL || RELAY_BASE_URL.includes('placeholder')) {
      return null;
    }

    state.syncStatus = 'syncing';
    updateSyncUI();

    try {
      const resp = await fetch(RELAY_BASE_URL + endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Workout-Key': state.syncKey
        },
        body: payload ? JSON.stringify(payload) : undefined
      });

      if (resp.status === 401) {
        state.syncStatus = 'unauthorized';
        updateSyncUI('⚠️ 同期キーが無効です。右上の「☁️」から同期キーを確認してください。');
        return null;
      }

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }

      const nowStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
      state.lastSyncedAt = nowStr;
      localStorage.setItem(STORAGE_KEYS.lastSyncedAt, nowStr);
      state.syncStatus = 'connected';
      updateSyncUI();
      return data;
    } catch (_) {
      if (method === 'POST' && allowQueue) {
        enqueuePendingSync(endpoint, payload);
      }
      state.syncStatus = 'offline';
      updateSyncUI('📡 通信待機中：この端末に保存しました（オンライン復帰時に自動でNotionへ送信されます）。');
      return null;
    }
  }

  async function flushPendingSyncQueue() {
    if (!state.syncKey) return;
    const queue = loadJson(STORAGE_KEYS.pendingQueue, []);
    if (!queue.length) return;

    const remain = [];
    for (const item of queue) {
      const res = await relayRequest(item.endpoint, 'POST', item.payload, { allowQueue: false });
      if (!res) {
        remain.push(item);
      }
    }
    saveJson(STORAGE_KEYS.pendingQueue, remain);
  }

  async function pullCloudState({ silent = false } = {}) {
    if (!state.syncKey) {
      updateSyncUI();
      return;
    }

    await flushPendingSyncQueue();
    const data = await relayRequest('/api/state', 'GET', null, { allowQueue: false });
    if (!data) return;

    state.lastPullMs = Date.now();
    const todayIso = getTodayJst();

    if (data.morningCondition) {
      const wasReady = isTodayMorningConditionReady(state.morningCondition);
      state.morningCondition = data.morningCondition;
      saveJson(STORAGE_KEYS.morningCond, data.morningCondition);
      ensureMorningHealthPollingIfNeeded();
      if (!wasReady && isTodayMorningConditionReady(data.morningCondition) && data.morningCondition.liveSyncedNow) {
        const sc = formatMorningScoreToastSuffix(data.morningCondition);
        showAppToast(`🌅 今朝のコンディション${sc}をリアルタイム取得しました！`, 3400);
      }
    }

    if (data.plates && typeof data.plates === 'object') {
      const cleanPlates = {};
      Object.entries(data.plates).forEach(([k, v]) => {
        if (k !== HOTEL_CLOUD_META_ID && HOME_PLATE_EXERCISES[k] && typeof v === 'number' && v > 0) {
          cleanPlates[k] = v;
        }
      });
      state.plateMap = { ...state.plateMap, ...cleanPlates };
      saveJson(STORAGE_KEYS.plates, state.plateMap);
    }
    if (data.repsMap && typeof data.repsMap === 'object') {
      const cleanReps = { ...data.repsMap };
      delete cleanReps[HOTEL_CLOUD_META_ID];
      state.repsMap = { ...state.repsMap, ...cleanReps };
      saveJson(STORAGE_KEYS.repsMap, state.repsMap);
    }
    if (data.rpeMap && typeof data.rpeMap === 'object') {
      // 出張ホテルモードの途中クラウド同期メタデータがあれば復元
      const hotelMeta = data.rpeMap[HOTEL_CLOUD_META_ID];
      if (hotelMeta && hotelMeta.isHotelMeta) {
        if (hotelMeta.loadMap && typeof hotelMeta.loadMap === 'object') {
          state.loadMap = { ...state.loadMap, ...hotelMeta.loadMap };
          saveJson(STORAGE_KEYS.loadMap, state.loadMap);
        }
        if (hotelMeta.repsMap && typeof hotelMeta.repsMap === 'object') {
          state.repsMap = { ...state.repsMap, ...hotelMeta.repsMap };
        }
        if (hotelMeta.rpeMap && typeof hotelMeta.rpeMap === 'object') {
          state.rpeMap = { ...state.rpeMap, ...hotelMeta.rpeMap };
        }
        if (hotelMeta.todaySetsDate === todayIso && hotelMeta.todaySets && typeof hotelMeta.todaySets === 'object') {
          let mergedAnyHotelSet = false;
          Object.entries(hotelMeta.todaySets).forEach(([hExId, hSets]) => {
            if (hSets && typeof hSets === 'object' && !state.todaySets[hExId]) {
              state.todaySets[hExId] = hSets;
              mergedAnyHotelSet = true;
            }
          });
          if (mergedAnyHotelSet) {
            saveTodaySessionSets(state.todaySets);
          }
        }
      }

      const cleanRpeMap = { ...data.rpeMap };
      delete cleanRpeMap[HOTEL_CLOUD_META_ID];
      state.rpeMap = { ...state.rpeMap, ...cleanRpeMap };

      Object.entries(cleanRpeMap).forEach(([exId, info]) => {
        if (!info) return;
        if (Number.isFinite(Number(info.lastLoadLv)) && Number(info.lastLoadLv) >= 1 && !state.loadMap[exId]) {
          state.loadMap[exId] = Math.round(Number(info.lastLoadLv));
        }
        if (Number.isFinite(Number(info.lastReps)) && Number(info.lastReps) > 0 && !state.repsMap[exId]) {
          state.repsMap[exId] = Math.round(Number(info.lastReps));
        }
        // 当日他の端末で記録したセット別重量・負荷Lv×回数があればマージ
        if (info.lastSetDate === todayIso && Array.isArray(info.lastSets) && !state.todaySets[exId]) {
          state.todaySets[exId] = {};
          info.lastSets.forEach((s) => {
            if (s && s.set) {
              state.todaySets[exId][s.set] = {
                plates: s.plates || null,
                loadLv: s.loadLv || null,
                reps: s.reps || null
              };
            }
          });
          saveTodaySessionSets(state.todaySets);
        }
      });
      saveJson(STORAGE_KEYS.loadMap, state.loadMap);
      saveJson(STORAGE_KEYS.repsMap, state.repsMap);
      saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);
    }

    if (Array.isArray(data.customStretches) && data.customStretches.length > 0) {
      const byVid = new Map();
      [...state.customStretches, ...data.customStretches].forEach((c) => {
        if (c && c.videoId) byVid.set(c.videoId, c);
      });
      state.customStretches = [...byVid.values()];
      saveJson(STORAGE_KEYS.customStretches, state.customStretches);
    }

    if (Array.isArray(data.logs)) {
      const logMap = new Map();
      state.logs.forEach((l) => {
        if (!l || !l.date) return;
        logMap.set(getLogSessionKey(l), { ...l });
      });
      data.logs.forEach((cl, cloudIdx) => {
        if (!cl || !cl.date) return;
        const key = getLogSessionKey(cl);
        const legacyKey = `wf_${cl.date}`;
        const legacyEntry = key !== legacyKey ? logMap.get(legacyKey) : null;
        if (legacyEntry && legacyEntry.dayKey === undefined) {
          logMap.delete(legacyKey);
        }
        const prev = logMap.get(key) || legacyEntry || {};
        logMap.set(key, {
          ...prev,
          ...cl,
          sessionId: cl.sessionId || key,
          cloudOrder: cloudIdx,
          splitLevel: cl.splitLevel || prev.splitLevel || null,
          splitMemo: cl.splitMemo || prev.splitMemo || '',
          meditationDone: Boolean(cl.meditationDone || prev.meditationDone)
        });
        // 当日のセッションログ内にsets配列があれば補完し、過去ホテルログからも負荷Lv初期値を復元
        if (cl.weightsMap && typeof cl.weightsMap === 'object') {
          Object.entries(cl.weightsMap).forEach(([exId, wItem]) => {
            if (!wItem || typeof wItem !== 'object') return;
            if (typeof wItem.loadLv === 'number' && wItem.loadLv >= 1 && !state.loadMap[exId]) {
              state.loadMap[exId] = Math.round(wItem.loadLv);
            }
            if (typeof wItem.reps === 'number' && wItem.reps >= 1 && !state.repsMap[exId]) {
              state.repsMap[exId] = Math.round(wItem.reps);
            }
            if (wItem.rpeInfo && typeof wItem.rpeInfo === 'object' && !state.rpeMap[exId]) {
              state.rpeMap[exId] = wItem.rpeInfo;
            }
            if (cl.date === todayIso && Array.isArray(wItem.sets) && !state.todaySets[exId]) {
              state.todaySets[exId] = {};
              wItem.sets.forEach((s) => {
                if (s && s.set) {
                  state.todaySets[exId][s.set] = {
                    plates: s.plates || null,
                    loadLv: s.loadLv || null,
                    reps: s.reps || null
                  };
                }
              });
              saveTodaySessionSets(state.todaySets);
            }
          });
          saveJson(STORAGE_KEYS.loadMap, state.loadMap);
          saveJson(STORAGE_KEYS.repsMap, state.repsMap);
          saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);
        }
      });
      state.logs = [...logMap.values()].sort((a, b) => {
        const cmp = String(b.date).localeCompare(String(a.date));
        if (cmp !== 0) return cmp;
        if (typeof a.cloudOrder === 'number' && typeof b.cloudOrder === 'number') {
          return a.cloudOrder - b.cloudOrder;
        }
        return Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0);
      });
      saveJson(STORAGE_KEYS.logs, state.logs);
    }

    updateStreakBadge();
    renderMorningCondition();
    renderCurrentStep();
    if (!el.logModal.classList.contains('hidden')) {
      renderSessionWeightsEditor();
      renderWeeklyStamps();
      renderSplitHistory();
    }
    if (!silent) {
      updateSyncUI('✅ Notion「健康ダッシュボード」＆Pixel Watch体調データを最新同期しました！');
    }
  }

  function upsertLocalLog(dateStr, patch) {
    const targetDayKey = typeof patch?.dayKey === 'number' ? patch.dayKey : null;
    const targetKey =
      patch?.sessionId && /_d[0-6]$/.test(String(patch.sessionId))
        ? String(patch.sessionId)
        : targetDayKey !== null
        ? `wf_${dateStr}_d${targetDayKey}`
        : `wf_${dateStr}`;

    let idx = state.logs.findIndex((l) => getLogSessionKey(l) === targetKey);
    if (idx < 0 && targetDayKey === null) {
      idx = state.logs.findIndex((l) => l.date === dateStr);
    }
    if (idx < 0 && targetDayKey !== null) {
      idx = state.logs.findIndex((l) => l.date === dateStr && l.dayKey === undefined);
    }

    const nextEntry = {
      ...(idx >= 0 ? state.logs[idx] : { date: dateStr, splitLevel: null, splitMemo: '' }),
      ...patch,
      date: dateStr,
      sessionId: patch?.sessionId || targetKey,
      updatedAtMs: Date.now()
    };

    if (idx >= 0) {
      state.logs[idx] = nextEntry;
    } else {
      state.logs.unshift(nextEntry);
    }
    state.logs.sort((a, b) => {
      const cmp = String(b.date).localeCompare(String(a.date));
      if (cmp !== 0) return cmp;
      return Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0);
    });
    saveJson(STORAGE_KEYS.logs, state.logs);
  }

  async function syncFullSessionToCloud({ fromManualBtn = false } = {}) {
    const todayIso = getTodayJst();
    const plan = getActivePlan(state.selectedDay);
    const metrics = computeCurrentSessionMetrics();
    const exactExisting = state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay);
    const anyToday = state.logs.find((l) => l.date === todayIso);

    const hasMeditationInSession = metrics.meditationMin > 0;
    const medDone = Boolean(hasMeditationInSession || exactExisting?.meditationDone);
    const inheritedSplitLevel = exactExisting?.splitLevel || anyToday?.splitLevel || null;
    const inheritedSplitMemo = exactExisting?.splitMemo || anyToday?.splitMemo || '';
    const effectiveTheme = getEffectiveSessionShortTheme(state.selectedDay, state.addonConfig);
    const trainedParts = getOrderedActiveStrengthParts(
      state.selectedDay,
      state.addonConfig,
      state.durationMode,
      state.locationMode
    );

    upsertLocalLog(todayIso, {
      sessionId: `wf_${todayIso}_d${state.selectedDay}`,
      dayKey: state.selectedDay,
      trainedParts,
      locationMode: state.locationMode,
      durationMode: state.durationMode,
      theme: effectiveTheme,
      strengthMin: metrics.strengthMin,
      cardioMin: metrics.cardioMin,
      flexMin: metrics.flexMin,
      meditationMin: metrics.meditationMin,
      meditationDone: medDone,
      weightsSummary: metrics.weightsSummary,
      weightsMap: metrics.weightsMap,
      splitLevel: inheritedSplitLevel,
      splitMemo: inheritedSplitMemo
    });
    updateStreakBadge();
    renderAddonStatusAndMissedUI();
    renderWeeklyStamps();
    renderSplitHistory();

    const res = await relayRequest('/api/session', 'POST', {
      date: todayIso,
      locationMode: state.locationMode,
      durationMode: state.durationMode,
      dayKey: state.selectedDay,
      dayLabel: plan.dayLabel,
      theme: effectiveTheme,
      trainedParts,
      strengthMin: metrics.strengthMin,
      cardioMin: metrics.cardioMin,
      flexMin: metrics.flexMin,
      meditationMin: metrics.meditationMin,
      meditationDone: medDone,
      splitLevel: inheritedSplitLevel || undefined,
      splitMemo: inheritedSplitMemo || undefined,
      weightsMap: metrics.weightsMap,
      weightsSummary: metrics.weightsSummary,
      meditationTitle: hasMeditationInSession ? metrics.meditationTitle : ''
    });

    if (res) {
      updateSyncUI(
        fromManualBtn
          ? '✅ セット別の重量×回数（次回初期＝最高枚数）＆5分瞑想をNotionへ記録しました！'
          : '🎉 Notionへ自動保存しました！下のセット別「重量×回数」や開脚レベルも微調整できます。'
      );
    }
  }

  async function syncStandaloneMeditationToCloud() {
    const todayIso = getTodayJst();
    const plan = getActivePlan(state.selectedDay);
    const medObj = getAllMeditations().find((m) => m.id === state.selectedMeditationId);
    const existing =
      state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay) ||
      state.logs.find((l) => l.date === todayIso);

    upsertLocalLog(todayIso, {
      sessionId: existing?.sessionId,
      dayKey: existing?.dayKey ?? state.selectedDay,
      locationMode: existing?.locationMode || state.locationMode,
      durationMode: existing?.durationMode || state.durationMode,
      theme: existing?.theme || '5分間の瞑想',
      meditationMin: Math.max(5, existing?.meditationMin || 5),
      meditationDone: true
    });
    updateStreakBadge();
    renderWeeklyStamps();

    const res = await relayRequest('/api/meditation', 'POST', {
      date: todayIso,
      locationMode: state.locationMode,
      durationMode: existing?.durationMode || state.durationMode,
      dayKey: existing?.dayKey ?? state.selectedDay,
      dayLabel: plan.dayLabel,
      meditationMin: 5,
      meditationDone: true,
      meditationOnly: !existing,
      meditationTitle: medObj ? medObj.title : '5分間の瞑想'
    });

    if (res) {
      updateSyncUI('🧘 本日の「5分間の瞑想」をNotion（健康ダッシュボード＆マインドフルネスログ）へ記録しました！');
    } else if (!state.syncKey) {
      updateSyncUI('📝 この端末に瞑想を記録しました（Notion連携は右上の「☁️」から有効化できます）。');
    }
  }

  function completeWorkoutSession() {
    state.sessionCompleted = true;
    clearActiveSessionProgress();
    pauseSession({ skipPersist: true });
    playCalmChime();
    if (state.durationMode === 'burn') {
      speakShoko('燃焼時短と5分瞑想の完走、お疲れ様でした！短時間でしっかり燃やして心もスッキリ整いましたね。今日の記録も残しておきましょう！');
    } else {
      speakShoko('瞑想まで含めたフルセッション完走、本当にお疲れ様でした！体も心もスッキリ整いましたね。最後に今日の記録も残しておきましょう！');
    }

    openLogModal(true);
    syncFullSessionToCloud({ fromManualBtn: false });
  }

  // -------------------- セット別「重量(負荷Lv)×回数」更新 ＆ 次回最高値プリセット同期 --------------------
  function recomputeMaxAndSyncExercise(exId, exName, defaultPlates, { immediate = false, isWeightEx = true } = {}) {
    if (!exId) return;

    const cleanSets = getTodayCleanSetsList(exId);
    const recordedWithReps = cleanSets.filter((s) => s.reps !== null);

    if (!isWeightEx || !HOME_PLATE_EXERCISES[exId]) {
      // 出張ホテル・自重種目：最高負荷Lvと代表回数を保存し、途中でもクラウドへ即時同期
      const maxLv = computeMaxLoadLevelForExercise(exId);
      state.loadMap[exId] = maxLv;
      saveJson(STORAGE_KEYS.loadMap, state.loadMap);

      if (recordedWithReps.length > 0) {
        const lvVals = cleanSets.map((s) => s.loadLv).filter(Boolean);
        const allSameLv = lvVals.every((lv) => lv === maxLv);
        let repAtMax;
        if (allSameLv) {
          repAtMax = recordedWithReps[recordedWithReps.length - 1].reps;
        } else {
          const atMax = recordedWithReps.filter((s) => s.loadLv === maxLv);
          repAtMax = atMax.length > 0 ? Math.max(...atMax.map((s) => s.reps)) : recordedWithReps[0].reps;
        }
        state.repsMap[exId] = repAtMax;
        saveJson(STORAGE_KEYS.repsMap, state.repsMap);
      }

      const curReps = getDefaultRepsForExercise(exId, 12);
      const setSummaryTxt = formatExerciseSetsSummary(exId, {
        includeKg: false,
        defaultReps: 12,
        isWeightEx: false
      });
      const prevRpe = state.rpeMap[exId] || {};
      const holdLoad = hasSubTenOrDroppedWeight(exId, false);
      state.rpeMap[exId] = {
        ...prevRpe,
        lastLoadLv: maxLv,
        lastReps: curReps,
        lastSets: cleanSets.length ? cleanSets : prevRpe.lastSets,
        lastSetDate: cleanSets.length ? getTodayJst() : prevRpe.lastSetDate,
        setRepsText: setSummaryTxt,
        easyStreak: holdLoad ? 0 : Number(prevRpe.easyStreak || 0)
      };
      saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);

      if (!state.syncKey) return;

      const sendHotelFn = () => {
        const hotelRepsFiltered = {};
        Object.entries(state.repsMap || {}).forEach(([k, v]) => {
          if (k !== HOTEL_CLOUD_META_ID && !HOME_PLATE_EXERCISES[k] && Number.isFinite(Number(v))) {
            hotelRepsFiltered[k] = Number(v);
          }
        });
        const hotelRpeFiltered = {};
        Object.entries(state.rpeMap || {}).forEach(([k, v]) => {
          if (k !== HOTEL_CLOUD_META_ID && !HOME_PLATE_EXERCISES[k] && v) {
            hotelRpeFiltered[k] = v;
          }
        });
        const hotelTodaySets = {};
        Object.entries(state.todaySets || {}).forEach(([k, v]) => {
          if (!HOME_PLATE_EXERCISES[k] && v) {
            hotelTodaySets[k] = v;
          }
        });

        relayRequest('/api/plates', 'POST', {
          exerciseId: HOTEL_CLOUD_META_ID,
          exerciseName: '🏨 出張ホテル負荷・回数同期データ',
          bodyPart: 'カスタム動画',
          plates: Math.max(1, Math.min(5, maxLv || 3)),
          reps: curReps || 12,
          setRepsText: `${cleanExerciseShortTitle(exName || exId)}: ${setSummaryTxt}`,
          rpeInfo: {
            isHotelMeta: true,
            updatedAtMs: Date.now(),
            loadMap: { ...state.loadMap },
            repsMap: hotelRepsFiltered,
            rpeMap: hotelRpeFiltered,
            todaySetsDate: getTodayJst(),
            todaySets: hotelTodaySets
          }
        });
      };

      clearTimeout(state.plateSyncTimers[HOTEL_CLOUD_META_ID]);
      if (immediate) {
        delete state.plateSyncFns[HOTEL_CLOUD_META_ID];
        sendHotelFn();
      } else {
        state.plateSyncFns[HOTEL_CLOUD_META_ID] = sendHotelFn;
        state.plateSyncTimers[HOTEL_CLOUD_META_ID] = setTimeout(() => {
          delete state.plateSyncTimers[HOTEL_CLOUD_META_ID];
          delete state.plateSyncFns[HOTEL_CLOUD_META_ID];
          sendHotelFn();
        }, 500);
      }
      return;
    }

    const maxPlates = computeMaxPlatesForExercise(exId, defaultPlates || HOME_PLATE_EXERCISES[exId].defaultPlates);

    // 次回初期セット枚数は常に「全セット中の最高枚数」を保存
    state.plateMap[exId] = maxPlates;
    saveJson(STORAGE_KEYS.plates, state.plateMap);

    if (recordedWithReps.length > 0) {
      const pVals = cleanSets.map((s) => s.plates).filter(Boolean);
      const allSameP = pVals.every((p) => p === maxPlates);
      let repAtMax;
      if (allSameP) {
        repAtMax = recordedWithReps[recordedWithReps.length - 1].reps;
      } else {
        const atMax = recordedWithReps.filter((s) => s.plates === maxPlates);
        repAtMax = atMax.length > 0 ? Math.max(...atMax.map((s) => s.reps)) : recordedWithReps[0].reps;
      }
      state.repsMap[exId] = repAtMax;
      saveJson(STORAGE_KEYS.repsMap, state.repsMap);
    }

    const curReps = getDefaultRepsForExercise(exId, 10);
    const setSummaryTxt = formatExerciseSetsSummary(exId, {
      includeKg: false,
      defaultPlates,
      defaultReps: 10,
      isWeightEx: true
    });

    const prevRpe = state.rpeMap[exId] || {};
    const holdWeight = hasSubTenOrDroppedWeight(exId, true);
    const updatedRpe = {
      ...prevRpe,
      lastReps: curReps,
      lastSets: cleanSets.length ? cleanSets : prevRpe.lastSets,
      lastSetDate: cleanSets.length ? getTodayJst() : prevRpe.lastSetDate,
      setRepsText: setSummaryTxt,
      easyStreak: holdWeight ? 0 : Number(prevRpe.easyStreak || 0)
    };
    state.rpeMap[exId] = updatedRpe;
    saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);

    if (!state.syncKey) return;

    const sendFn = () => {
      relayRequest('/api/plates', 'POST', {
        exerciseId: exId,
        plates: maxPlates,
        reps: curReps,
        sets: cleanSets.length ? cleanSets : undefined,
        setRepsText: setSummaryTxt,
        exerciseName: exName || HOME_PLATE_EXERCISES[exId].title,
        rpeInfo: updatedRpe
      });
    };

    clearTimeout(state.plateSyncTimers[exId]);
    if (immediate) {
      delete state.plateSyncFns[exId];
      sendFn();
    } else {
      state.plateSyncFns[exId] = sendFn;
      state.plateSyncTimers[exId] = setTimeout(() => {
        delete state.plateSyncTimers[exId];
        delete state.plateSyncFns[exId];
        sendFn();
      }, 500);
    }
  }

  function adjustPlates(delta) {
    primeYouTubeOnUserGesture();
    const step = state.steps[state.currentIndex];
    const target = resolveActiveExerciseTarget(step);
    if (!target) return;

    const exId = target.exerciseId;
    const editSet = getActiveEditingSetIndex(target);
    const isWeightEx = !target.hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);

    if (isWeightEx) {
      const curSetPlates = getEffectivePlatesForSet(exId, editSet, target.defaultPlates);
      const nextPlates = Math.max(1, Math.min(DATA.maxPlates, curSetPlates + delta));
      for (let s = 1; s < editSet; s++) {
        ensureSetLoadInitialized(exId, s, target.defaultPlates, true);
      }
      upsertTodaySetEntry(exId, editSet, { plates: nextPlates }, target.defaultPlates, true);
      // まだ未実施（回数未記録）の後続セットがあれば同じピン枚数を引き継ぐ
      for (let s = editSet + 1; s <= (target.totalSets || 4); s++) {
        const later = getTodaySetEntry(exId, s);
        if (later && later.reps === null) {
          upsertTodaySetEntry(exId, s, { plates: nextPlates }, target.defaultPlates, true);
        }
      }
      recomputeMaxAndSyncExercise(exId, target.title, target.defaultPlates, { isWeightEx: true });
    } else {
      const curLv = getEffectiveLoadLevelForSet(exId, editSet);
      const nextLv = Math.max(1, Math.min(MAX_LOAD_LV, curLv + delta));
      for (let s = 1; s < editSet; s++) {
        ensureSetLoadInitialized(exId, s, target.defaultPlates, false);
      }
      upsertTodaySetEntry(exId, editSet, { loadLv: nextLv }, target.defaultPlates, false);
      for (let s = editSet + 1; s <= (target.totalSets || 4); s++) {
        const later = getTodaySetEntry(exId, s);
        if (later && later.reps === null) {
          upsertTodaySetEntry(exId, s, { loadLv: nextLv }, target.defaultPlates, false);
        }
      }
      recomputeMaxAndSyncExercise(exId, target.title, target.defaultPlates, { isWeightEx: false });
    }
    renderCurrentStep();
  }

  function adjustReps(delta) {
    primeYouTubeOnUserGesture();
    const step = state.steps[state.currentIndex];
    const target = resolveActiveExerciseTarget(step);
    if (!target) return;

    const exId = target.exerciseId;
    const editSet = getActiveEditingSetIndex(target);
    const isWeightEx = !target.hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);
    const defReps = isWeightEx ? 10 : 12;
    const curReps = getEffectiveRepsForSet(exId, editSet, defReps);
    const nextReps = Math.max(1, Math.min(60, curReps + delta));

    for (let s = 1; s <= editSet; s++) {
      ensureSetLoadInitialized(exId, s, target.defaultPlates, isWeightEx);
    }
    upsertTodaySetEntry(exId, editSet, { reps: nextReps }, target.defaultPlates, isWeightEx);
    state.repsMap[exId] = nextReps;
    saveJson(STORAGE_KEYS.repsMap, state.repsMap);

    recomputeMaxAndSyncExercise(exId, target.title, target.defaultPlates, { isWeightEx });
    renderCurrentStep();
  }

  function adjustRpeTargetReps(delta) {
    if (!el.rpeFeedbackBox) return;
    const exId = el.rpeFeedbackBox.dataset.exerciseId;
    const setIndex = Number(el.rpeFeedbackBox.dataset.setIndex || 1);
    const hidePlates = el.rpeFeedbackBox.dataset.hidePlates === '1';
    const isWeightEx = !hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);
    if (!exId) return;
    const curReps = getEffectiveRepsForSet(exId, setIndex, isWeightEx ? 10 : 12);
    recordQuickSetReps(Math.max(1, Math.min(60, curReps + delta)));
  }

  function recordQuickSetReps(repsNum) {
    primeYouTubeOnUserGesture();
    if (!el.rpeFeedbackBox) return;
    const exId = el.rpeFeedbackBox.dataset.exerciseId;
    const exName = el.rpeFeedbackBox.dataset.exerciseName || exId;
    const defPlates = Number(el.rpeFeedbackBox.dataset.defaultPlates || 5);
    const setIndex = Number(el.rpeFeedbackBox.dataset.setIndex || 1);
    const hidePlates = el.rpeFeedbackBox.dataset.hidePlates === '1';
    const isWeightEx = !hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);
    const cleanReps = Math.max(1, Math.min(60, Math.round(Number(repsNum) || 10)));
    if (!exId) return;

    for (let s = 1; s <= setIndex; s++) {
      ensureSetLoadInitialized(exId, s, defPlates, isWeightEx);
    }
    upsertTodaySetEntry(exId, setIndex, { reps: cleanReps }, defPlates, isWeightEx);
    recomputeMaxAndSyncExercise(exId, exName, defPlates, { isWeightEx });

    playBeep(cleanReps >= 10 ? 987.77 : 783.99, 75, 0.08);
    renderCurrentStep();
  }

  function acceptOverloadUpgrade() {
    primeYouTubeOnUserGesture();
    if (!el.overloadBanner) return;
    const exId = el.overloadBanner.dataset.exerciseId;
    const nextVal = Number(el.overloadBanner.dataset.nextPlates);
    const isWeightEx = el.overloadBanner.dataset.isWeightEx !== '0';
    const exName = el.overloadBanner.dataset.exerciseName || exId;
    if (!exId || !nextVal) return;

    const todayIso = getTodayJst();
    const defReps = isWeightEx ? 10 : 12;

    if (isWeightEx) {
      state.plateMap[exId] = nextVal;
      saveJson(STORAGE_KEYS.plates, state.plateMap);
      state.todaySets[exId] = { 1: { plates: nextVal, loadLv: null, reps: null } };
    } else {
      state.loadMap[exId] = nextVal;
      saveJson(STORAGE_KEYS.loadMap, state.loadMap);
      state.todaySets[exId] = { 1: { plates: null, loadLv: nextVal, reps: null } };
    }
    state.repsMap[exId] = defReps;
    saveTodaySessionSets(state.todaySets);

    const updatedRpe = {
      ...(state.rpeMap[exId] || {}),
      easyStreak: 0,
      lastUpgradeDate: todayIso,
      lastRpe: 'good',
      lastReps: defReps,
      lastSets: [],
      setRepsText: ''
    };
    state.rpeMap[exId] = updatedRpe;
    saveJson(STORAGE_KEYS.repsMap, state.repsMap);
    saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);

    ensureAudioUnlocked();
    playBeep(1046.5, 130, 0.12);
    if (isWeightEx) {
      speakShoko('ナイスチャレンジです！ピンを1枚上げて、丁寧なフォームで効かせていきましょう！');
    }
    renderCurrentStep();

    recomputeMaxAndSyncExercise(exId, exName, nextVal, { immediate: true, isWeightEx });
  }

  function recordExerciseRpe(rpeValue) {
    primeYouTubeOnUserGesture();
    if (!el.rpeFeedbackBox || !['easy', 'good', 'hard'].includes(rpeValue)) return;
    const exId = el.rpeFeedbackBox.dataset.exerciseId;
    const exName = el.rpeFeedbackBox.dataset.exerciseName || exId;
    const defPlates = Number(el.rpeFeedbackBox.dataset.defaultPlates || 5);
    const hidePlates = el.rpeFeedbackBox.dataset.hidePlates === '1';
    const isWeightEx = !hidePlates && Boolean(HOME_PLATE_EXERCISES[exId]);
    if (!exId) return;

    const todayIso = getTodayJst();
    const prev = state.rpeMap[exId] || {};
    const baseStreak =
      prev.baseStreakDate === todayIso ? Number(prev.baseStreak || 0) : Number(prev.easyStreak || 0);
    const canCountEasy = rpeValue === 'easy' && !hasSubTenOrDroppedWeight(exId, isWeightEx);
    const nextEasyStreak = canCountEasy ? baseStreak + 1 : 0;

    state.rpeMap[exId] = {
      ...prev,
      lastRpe: rpeValue,
      easyStreak: nextEasyStreak,
      baseStreak,
      baseStreakDate: todayIso,
      lastRatedDate: todayIso
    };
    saveJson(STORAGE_KEYS.rpeMap, state.rpeMap);

    playBeep(rpeValue === 'easy' ? 1046.5 : 880, 80, 0.08);
    recomputeMaxAndSyncExercise(exId, exName, defPlates, { isWeightEx });
    renderCurrentStep();
  }

  // -------------------- Shuffle Daily Stretch / Meditation --------------------
  function shuffleCurrentPoolVideo() {
    const curStep = state.steps[state.currentIndex];
    if (curStep && curStep.isDailyMeditation) {
      const medPool = getAllMeditations();
      if (medPool.length <= 1) return;
      const idx = medPool.findIndex((m) => m.id === state.selectedMeditationId);
      const nextMed = medPool[(idx + 1) % medPool.length];
      applySelectedMeditation(nextMed.id);
      return;
    }

    const pool = getAllStretches();
    if (pool.length <= 1) return;
    const idx = pool.findIndex((s) => s.id === state.selectedStretchId);
    const nextStretch = pool[(idx + 1) % pool.length];
    applySelectedStretch(nextStretch.id);
  }

  function applySelectedStretch(stretchId) {
    state.selectedStretchId = stretchId;
    try {
      localStorage.setItem(STORAGE_KEYS.fixedStretchId, stretchId);
      localStorage.setItem(STORAGE_KEYS.lastStretchId, stretchId);
    } catch (_) {}
    const wasDaily = state.steps[state.currentIndex] && state.steps[state.currentIndex].isDailyStretch;
    const savedIndex = state.currentIndex;
    const savedRemain = state.remainingSec;

    state.steps = buildSessionSteps(state.selectedDay, stretchId, state.selectedMeditationId);
    state.currentIndex = Math.min(savedIndex, state.steps.length - 1);

    if (wasDaily) {
      loadStep(state.currentIndex, state.isRunning);
    } else {
      state.remainingSec = savedRemain;
      renderCurrentStep();
      prefetchSessionVoices();
    }
    renderPoolModal();
  }

  function applySelectedMeditation(meditationId) {
    state.selectedMeditationId = meditationId;
    const wasMed = state.steps[state.currentIndex] && state.steps[state.currentIndex].isDailyMeditation;
    const savedIndex = state.currentIndex;
    const savedRemain = state.remainingSec;

    state.steps = buildSessionSteps(state.selectedDay, state.selectedStretchId, meditationId);
    state.currentIndex = Math.min(savedIndex, state.steps.length - 1);

    if (wasMed) {
      loadStep(state.currentIndex, state.isRunning);
    } else {
      state.remainingSec = savedRemain;
      renderCurrentStep();
      prefetchSessionVoices();
    }
    renderPoolModal();
  }

  // -------------------- Modals --------------------
  function openTimelineModal() {
    const plan = getActivePlan(state.selectedDay);
    const durTag =
      state.durationMode === 'burn'
        ? '（🔥燃焼25分・瞑想つき）'
        : state.durationMode === 'short'
        ? '（⚡時短20分）'
        : state.durationMode === 'care'
        ? '（🧘ケア15分）'
        : '';
    const effTheme = getEffectiveSessionShortTheme(state.selectedDay, state.addonConfig);
    const mergeLabel = effTheme !== plan.shortTheme ? ` [${effTheme}]` : '';
    el.timelineModalTitle.textContent = `${plan.dayLabel}｜${plan.title}${mergeLabel}${durTag}`;
    el.timelineList.innerHTML = '';

    state.steps.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'timeline-item' + (idx === state.currentIndex ? ' active' : '');
      row.innerHTML = `
        <span class="tl-idx">#${idx + 1}</span>
        <span class="tl-badge">${s.themePhase}</span>
        <span class="tl-main">${s.title}${s.setIndex ? ` (Set ${s.setIndex}/${s.totalSets})` : ''}</span>
        <span class="tl-dur">${formatMMSS(s.durationSeconds)}</span>
      `;
      row.addEventListener('click', () => {
        el.timelineModal.classList.add('hidden');
        ensureAudioUnlocked();
        state.sessionCompleted = false;
        state.hasResumableSession = false;
        state.hasStartedOnce = true;
        state.isRunning = true;
        requestWakeLock();
        startAudioKeepAlive();
        clearInterval(state.timerHandle);
        state.timerHandle = setInterval(tick, 400);
        loadStep(idx, true);
      });
      el.timelineList.appendChild(row);
    });

    el.timelineModal.classList.remove('hidden');
  }

  function renderPoolModal() {
    const medPool = getAllMeditations();
    el.meditationPoolGrid.innerHTML = '';
    medPool.forEach((item) => {
      const selected = item.id === state.selectedMeditationId;
      const card = document.createElement('div');
      card.className = 'pool-card meditation-card' + (selected ? ' selected' : '');
      card.innerHTML = `
        <div>
          <div class="pool-card-cat">${item.category}</div>
          <div class="pool-card-title">${item.title}</div>
          <div class="pool-card-meta">${item.channel} ・ ${Math.round(item.durationSeconds / 60)}分</div>
        </div>
        <button class="pool-select-btn" type="button">
          ${selected ? '✓ 本日の瞑想に選択中' : '今日の仕上げ瞑想にセット'}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        applySelectedMeditation(item.id);
      });
      el.meditationPoolGrid.appendChild(card);
    });

    const pool = getAllStretches();
    el.stretchPoolGrid.innerHTML = '';
    pool.forEach((item) => {
      const selected = item.id === state.selectedStretchId;
      const mins = Math.floor(item.durationSeconds / 60);
      const secs = item.durationSeconds % 60;
      const durTxt = secs > 0 ? `${mins}分${secs}秒` : `${mins}分`;
      const card = document.createElement('div');
      card.className = 'pool-card' + (selected ? ' selected' : '');
      card.innerHTML = `
        <div>
          <div class="pool-card-cat">${item.category}</div>
          <div class="pool-card-title">${item.title}</div>
          <div class="pool-card-meta">${item.channel} ・ ${durTxt}</div>
        </div>
        <button class="pool-select-btn" type="button">
          ${selected ? '📌 マイ定番に固定中' : 'この動画をマイ定番に固定'}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        applySelectedStretch(item.id);
        showAppToast(`📌 「${item.title.slice(0, 18)}…」をマイ定番に固定しました`, 2400);
      });
      el.stretchPoolGrid.appendChild(card);
    });
  }

  // -------------------- ➕ 部位合体 ＆ 週1ノルマ回収ポップアップ制御 --------------------
  function openAddonModal() {
    if (!el.addonModal) return;
    state.addonDraft = {
      date: getTodayJst(),
      addonDays: [...(state.addonConfig?.addonDays || [])].filter((d) => d !== state.selectedDay),
      volumeMode: state.addonConfig?.volumeMode || 'addon2',
      reverseOrder: Boolean(state.addonConfig?.reverseOrder),
      excludedExIds: [...(state.addonConfig?.excludedExIds || [])]
    };
    renderAddonModalDraft();
    el.addonModal.classList.remove('hidden');
  }

  function renderAddonModalDraft() {
    if (!el.addonModal || !state.addonDraft) return;
    const draft = state.addonDraft;
    const basePlan = getActivePlan(state.selectedDay);
    const baseIsStrength = STRENGTH_GOLDEN_ORDER.includes(state.selectedDay);
    const wkStatus = getWeeklyStrengthPartsStatus();

    if (el.addonModalTitle) {
      el.addonModalTitle.textContent = `➕ 部位合体 ＆ 週1ノルマ回収（本日ベース：${basePlan.dayLabel}・${basePlan.shortTheme}）`;
    }

    // ① 今週の部位別消化ステータス＆ワンタップ追加カード
    if (el.addonWeeklyGrid) {
      el.addonWeeklyGrid.innerHTML = '';
      STRENGTH_GOLDEN_ORDER.forEach((pk) => {
        const meta = STRENGTH_PART_META[pk];
        const isBase = pk === state.selectedDay;
        const isSelected = !isBase && draft.addonDays.includes(pk);
        const doneDate = wkStatus.completedDatesByPart.get(pk);
        const isMissedOverdue = wkStatus.missedOverdueParts.includes(pk);

        const card = document.createElement('button');
        card.type = 'button';
        card.className =
          'addon-part-card' +
          (isBase ? ' is-base' : '') +
          (isSelected ? ' is-selected' : '');

        let badgeTxt = '＋追加';
        if (isBase) badgeTxt = '本日メイン';
        else if (isSelected) badgeTxt = '✓ 追加ON';

        let statusClass = 'apc-status';
        let statusTxt = `${meta.dayName}メニュー`;
        if (doneDate) {
          statusClass += ' done';
          statusTxt = `✅ 今週済 (${doneDate.slice(5).replace('-', '/')})`;
        } else if (isMissedOverdue) {
          statusClass += ' missed';
          statusTxt = '💡 今週未実施（おすすめ）';
        } else {
          statusTxt = `⬜ 未実施（${meta.dayName}）`;
        }

        card.innerHTML = `
          <div class="apc-top">
            <span class="apc-name">${meta.shortName}</span>
            <span class="apc-check">${badgeTxt}</span>
          </div>
          <div class="${statusClass}">${statusTxt}</div>
        `;

        if (!isBase) {
          card.addEventListener('click', () => {
            const partExIds = getPartMachineBlocks(pk).map((b) => b.id);
            if (draft.addonDays.includes(pk)) {
              draft.addonDays = draft.addonDays.filter((d) => d !== pk);
              draft.excludedExIds = draft.excludedExIds.filter((id) => !partExIds.includes(id));
            } else {
              draft.addonDays.push(pk);
              // 部位カードをONにしたときはその部位の3種目をすべてONにする
              draft.excludedExIds = draft.excludedExIds.filter((id) => !partExIds.includes(id));
            }
            renderAddonModalDraft();
          });
        }
        el.addonWeeklyGrid.appendChild(card);
      });
    }

    // ② ボリューム選択ボタン
    if (el.addonVolumeBtns) {
      el.addonVolumeBtns.querySelectorAll('.addon-vol-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.vol === draft.volumeMode);
      });
    }

    // ③ 種目ごとの個別ON/OFFチェックリスト（案3）
    if (el.addonExGroups) {
      el.addonExGroups.innerHTML = '';
      STRENGTH_GOLDEN_ORDER.forEach((pk) => {
        const meta = STRENGTH_PART_META[pk];
        const isBase = pk === state.selectedDay;
        const partActive = isBase || draft.addonDays.includes(pk);
        const mBlocks = getPartMachineBlocks(pk);

        const grp = document.createElement('div');
        grp.className = 'addon-ex-group';
        const tagTxt = isBase ? '（本日メイン）' : partActive ? '（追加中）' : '（チェックで個別追加）';
        grp.innerHTML = `<div class="addon-ex-group-title">${meta.fullName} <small style="color:#64748b">${tagTxt}</small></div>`;

        mBlocks.forEach((b) => {
          const checked = partActive && !draft.excludedExIds.includes(b.id);
          const lbl = document.createElement('label');
          lbl.className = 'addon-ex-item';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = checked;
          cb.addEventListener('change', () => {
            const allIds = mBlocks.map((x) => x.id);
            if (cb.checked) {
              if (!isBase && !draft.addonDays.includes(pk)) {
                draft.addonDays.push(pk);
                // 未選択部位から1種目だけチェックした場合は他の2種目を除外状態にして1種目だけONにする
                allIds.forEach((oid) => {
                  if (oid !== b.id && !draft.excludedExIds.includes(oid)) {
                    draft.excludedExIds.push(oid);
                  }
                });
              }
              draft.excludedExIds = draft.excludedExIds.filter((id) => id !== b.id);
            } else {
              if (!draft.excludedExIds.includes(b.id)) {
                draft.excludedExIds.push(b.id);
              }
              const anyRemain = allIds.some((oid) => !draft.excludedExIds.includes(oid));
              if (!anyRemain && !isBase) {
                draft.addonDays = draft.addonDays.filter((d) => d !== pk);
                draft.excludedExIds = draft.excludedExIds.filter((id) => !allIds.includes(id));
              }
            }
            renderAddonModalDraft();
          });
          const txt = document.createElement('span');
          txt.textContent = b.title;
          lbl.appendChild(cb);
          lbl.appendChild(txt);
          grp.appendChild(lbl);
        });
        el.addonExGroups.appendChild(grp);
      });
    }

    // ④ プレビュー（進行順 ＆ 予想合計分数）
    const previewDurMode = state.durationMode === 'care' && draft.addonDays.length > 0 ? 'full' : state.durationMode;
    const orderedParts = getOrderedActiveStrengthParts(state.selectedDay, draft, previewDurMode, state.locationMode);
    if (el.addonSwapOrderBtn) {
      el.addonSwapOrderBtn.classList.toggle('hidden', orderedParts.length <= 1);
    }

    const prevSteps = state.selectedStretchId;
    const simSteps = buildSessionSteps(state.selectedDay, prevSteps, state.selectedMeditationId, draft);
    const totalSec = simSteps.reduce((a, s) => a + (s.durationSeconds || 0), 0);
    const totalMin = Math.round(totalSec / 60);

    const flowParts = [];
    orderedParts.forEach((pk) => {
      const twoSet = isPartTwoSetInConfig(pk, state.selectedDay, orderedParts, draft, previewDurMode);
      const exCount = getPartMachineBlocks(pk).filter((b) => !draft.excludedExIds.includes(b.id)).length;
      const exNote = exCount < 3 ? `・${exCount}種` : '';
      flowParts.push(`${STRENGTH_PART_META[pk].shortName}(${twoSet ? '2Set' : 'フル'}${exNote})`);
    });
    if (!baseIsStrength) {
      flowParts.push(`${basePlan.shortTheme}`);
    } else if (previewDurMode !== 'short') {
      flowParts.push('有酸素');
    }
    if (orderedParts.length > 0 && previewDurMode !== 'burn') {
      flowParts.push('部位ケア');
    }
    if (previewDurMode !== 'burn' && state.selectedDay !== 0) {
      flowParts.push('股割り → 開脚確認');
    }
    flowParts.push('5分瞑想');

    if (el.addonOrderPreview) {
      el.addonOrderPreview.textContent = `${flowParts.join(' → ')}（計 約${totalMin}分）`;
    }
  }

  function applyAddonModalDraft() {
    if (!state.addonDraft) return;
    if (!confirmMidSessionReset('合体・カスタム編成メニュー')) return;

    pauseSession({ skipPersist: true });
    clearActiveSessionProgress();

    state.addonConfig = {
      ...state.addonDraft,
      date: getTodayJst()
    };
    saveTodayAddonConfig(state.addonConfig);

    // ケア15分モード中に筋トレ部位を追加した場合は通常モードへ自動切替
    if (state.durationMode === 'care' && state.addonConfig.addonDays.length > 0) {
      state.durationMode = 'full';
      localStorage.setItem(STORAGE_KEYS.durationMode, 'full');
      localStorage.setItem(STORAGE_KEYS.durationModeDate, getTodayJst());
    }

    state.hasStartedOnce = false;
    state.editingSetOverride = null;
    state.editingSetExId = null;
    state.steps = buildSessionSteps(state.selectedDay, state.selectedStretchId, state.selectedMeditationId);
    state.currentIndex = 0;
    if (state.steps[0]) {
      state.stepTotalSec = state.steps[0].durationSeconds;
      state.remainingSec = state.stepTotalSec;
    }
    state.halfwayCueFired = false;
    state.lastBeepRemainSec = null;

    el.addonModal?.classList.add('hidden');
    renderDurationToggle();
    renderCurrentStep();
    if (state.steps[0]) syncYouTubeForStep(state.steps[0], false);
    prefetchSessionVoices();

    const effTheme = getEffectiveSessionShortTheme(state.selectedDay, state.addonConfig);
    showAppToast(`✅ 「${effTheme}」編成をセットしました！`, 2600);
  }

  function resetAddonConfig() {
    if (!confirmMidSessionReset('通常メニュー')) return;
    pauseSession({ skipPersist: true });
    clearActiveSessionProgress();

    state.addonConfig = createDefaultAddonConfig(getTodayJst());
    saveTodayAddonConfig(state.addonConfig);
    state.addonDraft = createDefaultAddonConfig(getTodayJst());

    state.hasStartedOnce = false;
    state.editingSetOverride = null;
    state.editingSetExId = null;
    state.steps = buildSessionSteps(state.selectedDay, state.selectedStretchId, state.selectedMeditationId);
    state.currentIndex = 0;
    if (state.steps[0]) {
      state.stepTotalSec = state.steps[0].durationSeconds;
      state.remainingSec = state.stepTotalSec;
    }
    el.addonModal?.classList.add('hidden');
    renderCurrentStep();
    if (state.steps[0]) syncYouTubeForStep(state.steps[0], false);
    prefetchSessionVoices();
    showAppToast('↺ 通常の曜日メニューに戻しました', 2200);
  }

  function extractYoutubeId(input) {
    const trimmed = input.trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
    const m = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function renderWeeklyStamps() {
    const dayNames = ['月', '火', '水', '木', '金', '土', '日'];
    const todayStr = getTodayJst();
    const todayUtc = new Date(todayStr + 'T00:00:00Z');
    const dowFromMon = (todayUtc.getUTCDay() + 6) % 7;
    const monUtc = new Date(todayUtc);
    monUtc.setUTCDate(todayUtc.getUTCDate() - dowFromMon);

    const logDates = new Set(state.logs.map((l) => l.date));
    el.weeklyStampRow.innerHTML = '';
    for (let i = 0; i < 7; i++) {
      const d = new Date(monUtc);
      d.setUTCDate(monUtc.getUTCDate() + i);
      const dIso = d.toISOString().slice(0, 10);
      const done = logDates.has(dIso);
      const cell = document.createElement('div');
      cell.className = 'stamp-cell' + (done ? ' done' : '');
      cell.title = dIso;
      cell.innerHTML = `<div>${dayNames[i]}</div><div>${done ? '✅' : '・'}</div>`;
      el.weeklyStampRow.appendChild(cell);
    }
  }

  function syncSplitQuickChipsUI(memoStr) {
    if (!el.splitQuickChips) return;
    const current = String(memoStr || '');
    el.splitQuickChips.querySelectorAll('.split-chip').forEach((chip) => {
      chip.classList.toggle('active', current.includes(chip.dataset.memo));
    });
  }

  // 🏆 記録モーダル内：種目別・全セット別（Set1〜Set4）の重量×回数インラインエディタ（合体種目すべて対応）
  function renderSessionWeightsEditor() {
    if (!el.sessionWeightsEditor || !el.sessionWeightsList) return;
    const machineBlocks = state.durationMode !== 'care' ? getActiveSessionMachineBlocks() : [];

    if (!machineBlocks.length) {
      el.sessionWeightsEditor.classList.add('hidden');
      el.sessionWeightsList.innerHTML = '';
      return;
    }

    el.sessionWeightsEditor.classList.remove('hidden');
    el.sessionWeightsList.innerHTML = '';

    machineBlocks.forEach((b) => {
      const isWeightEx = state.locationMode === 'home' && !b.hidePlates;
      const numSets = b.effectiveSets || (state.durationMode === 'short' || state.durationMode === 'burn' ? Math.min(2, b.sets || 3) : b.sets || 3);
      const defReps = isWeightEx ? 10 : 12;
      const maxP = isWeightEx ? computeMaxPlatesForExercise(b.id, b.defaultPlates) : null;
      const maxDet = isWeightEx ? formatPlateDetail(maxP) : null;
      const maxLv = !isWeightEx ? computeMaxLoadLevelForExercise(b.id) : null;
      const maxLvMeta = !isWeightEx ? formatLoadLevelDetail(maxLv) : null;
      const holdWeight = hasSubTenOrDroppedWeight(b.id, isWeightEx);

      const exCard = document.createElement('div');
      exCard.className = 'swe-ex-card';

      const topBar = document.createElement('div');
      topBar.className = 'swe-ex-top';

      const titleSpan = document.createElement('div');
      titleSpan.className = 'swe-title';
      titleSpan.textContent = b.title;
      if (holdWeight) {
        const hBadge = document.createElement('span');
        hBadge.className = 'swe-badge-hold';
        hBadge.textContent = '🎯 10回挑戦中';
        titleSpan.appendChild(hBadge);
      }
      topBar.appendChild(titleSpan);

      const maxBadge = document.createElement('span');
      maxBadge.className = 'swe-badge-max';
      maxBadge.textContent = isWeightEx
        ? `次回初期: 最高 ${maxP}枚 (${maxDet.kg}kg)`
        : `次回初期: 最高 Lv.${maxLv} (${maxLvMeta.short})`;
      topBar.appendChild(maxBadge);
      exCard.appendChild(topBar);

      const setsGrid = document.createElement('div');
      setsGrid.className = 'swe-sets-grid';

      const materializeAllSetsIfNeeded = () => {
        for (let idx = 1; idx <= numSets; idx++) {
          const cur = getTodaySetEntry(b.id, idx);
          if (!cur) {
            upsertTodaySetEntry(
              b.id,
              idx,
              {
                plates: isWeightEx ? getEffectivePlatesForSet(b.id, idx, b.defaultPlates) : null,
                loadLv: !isWeightEx ? getEffectiveLoadLevelForSet(b.id, idx) : null,
                reps: getEffectiveRepsForSet(b.id, idx, defReps)
              },
              b.defaultPlates,
              isWeightEx
            );
          }
        }
      };

      for (let sIdx = 1; sIdx <= numSets; sIdx++) {
        const sPlates = isWeightEx ? getEffectivePlatesForSet(b.id, sIdx, b.defaultPlates) : null;
        const sLv = !isWeightEx ? getEffectiveLoadLevelForSet(b.id, sIdx) : null;
        const sReps = getEffectiveRepsForSet(b.id, sIdx, defReps);

        const sCard = document.createElement('div');
        sCard.className = 'swe-set-card';

        const lbl = document.createElement('span');
        lbl.className = 'swe-set-lbl';
        lbl.textContent = `Set ${sIdx}`;
        sCard.appendChild(lbl);

        const ctrls = document.createElement('div');
        ctrls.className = 'swe-set-ctrls';

        const wStep = document.createElement('div');
        wStep.className = 'swe-mini-step';
        if (isWeightEx) {
          wStep.innerHTML = `
            <button type="button" class="swe-mini-btn" data-act="p-minus" aria-label="Set${sIdx}を1枚減らす">－</button>
            <span class="swe-mini-val">${sPlates}枚</span>
            <button type="button" class="swe-mini-btn" data-act="p-plus" aria-label="Set${sIdx}を1枚増やす">＋</button>
          `;
          wStep.querySelector('[data-act="p-minus"]').addEventListener('click', () => {
            materializeAllSetsIfNeeded();
            upsertTodaySetEntry(b.id, sIdx, { plates: Math.max(1, sPlates - 1) }, b.defaultPlates, true);
            recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx: true });
            renderCurrentStep();
            renderSessionWeightsEditor();
          });
          wStep.querySelector('[data-act="p-plus"]').addEventListener('click', () => {
            materializeAllSetsIfNeeded();
            upsertTodaySetEntry(b.id, sIdx, { plates: Math.min(DATA.maxPlates, sPlates + 1) }, b.defaultPlates, true);
            recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx: true });
            renderCurrentStep();
            renderSessionWeightsEditor();
          });
        } else {
          wStep.innerHTML = `
            <button type="button" class="swe-mini-btn" data-act="lv-minus" aria-label="Set${sIdx}の負荷Lvを下げる">－</button>
            <span class="swe-mini-val">Lv.${sLv}</span>
            <button type="button" class="swe-mini-btn" data-act="lv-plus" aria-label="Set${sIdx}の負荷Lvを上げる">＋</button>
          `;
          wStep.querySelector('[data-act="lv-minus"]').addEventListener('click', () => {
            materializeAllSetsIfNeeded();
            upsertTodaySetEntry(b.id, sIdx, { loadLv: Math.max(1, sLv - 1) }, b.defaultPlates, false);
            recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx: false });
            renderCurrentStep();
            renderSessionWeightsEditor();
          });
          wStep.querySelector('[data-act="lv-plus"]').addEventListener('click', () => {
            materializeAllSetsIfNeeded();
            upsertTodaySetEntry(b.id, sIdx, { loadLv: Math.min(MAX_LOAD_LV, sLv + 1) }, b.defaultPlates, false);
            recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx: false });
            renderCurrentStep();
            renderSessionWeightsEditor();
          });
        }
        ctrls.appendChild(wStep);

        const rStep = document.createElement('div');
        rStep.className = 'swe-mini-step';
        rStep.innerHTML = `
          <button type="button" class="swe-mini-btn" data-act="r-minus" aria-label="Set${sIdx}の回数を1減らす">－</button>
          <span class="swe-mini-val reps-val">${sReps}回</span>
          <button type="button" class="swe-mini-btn" data-act="r-plus" aria-label="Set${sIdx}の回数を1増やす">＋</button>
        `;
        rStep.querySelector('[data-act="r-minus"]').addEventListener('click', () => {
          materializeAllSetsIfNeeded();
          upsertTodaySetEntry(b.id, sIdx, { reps: Math.max(1, sReps - 1) }, b.defaultPlates, isWeightEx);
          recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx });
          renderCurrentStep();
          renderSessionWeightsEditor();
        });
        rStep.querySelector('[data-act="r-plus"]').addEventListener('click', () => {
          materializeAllSetsIfNeeded();
          upsertTodaySetEntry(b.id, sIdx, { reps: Math.min(60, sReps + 1) }, b.defaultPlates, isWeightEx);
          recomputeMaxAndSyncExercise(b.id, b.title, b.defaultPlates, { isWeightEx });
          renderCurrentStep();
          renderSessionWeightsEditor();
        });
        ctrls.appendChild(rStep);

        sCard.appendChild(ctrls);
        setsGrid.appendChild(sCard);
      }

      exCard.appendChild(setsGrid);
      el.sessionWeightsList.appendChild(exCard);
    });
  }

  function openLogModal(justFinished = false) {
    el.logModalHeading.textContent = justFinished
      ? '🎉 朝一ルーティン完走！お疲れ様でした！'
      : '🏆 ワークアウト記録 ＆ 股割りトラッカー';

    const m = computeCurrentSessionMetrics();
    el.hmStrength.textContent = `${m.strengthMin} 分`;
    el.hmCardio.textContent = `${m.cardioMin} 分`;
    el.hmFlex.textContent = `${m.flexMin} 分`;
    el.hmMeditation.textContent = `${m.meditationMin} 分`;

    renderSessionWeightsEditor();

    const todayIso = getTodayJst();
    const todayRec =
      state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay) ||
      state.logs.find((l) => l.date === todayIso);
    el.splitLevelBtns.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('saved', Boolean(todayRec && Number(b.dataset.level) === Number(todayRec.splitLevel)));
    });

    const curMemo = todayRec?.splitMemo || '';
    if (el.splitMemoInput) el.splitMemoInput.value = curMemo;
    syncSplitQuickChipsUI(curMemo);

    updateSyncUI();
    renderWeeklyStamps();
    renderSplitHistory();
    el.logModal.classList.remove('hidden');
  }

  function saveSplitProgress({ splitLevel, splitMemo }) {
    const todayIso = getTodayJst();
    const plan = getActivePlan(state.selectedDay);
    const existing =
      state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay) ||
      state.logs.find((l) => l.date === todayIso);
    const nextLv = splitLevel !== undefined ? splitLevel : existing?.splitLevel || null;
    const nextMemo = splitMemo !== undefined ? splitMemo : existing?.splitMemo || '';

    upsertLocalLog(todayIso, {
      sessionId: existing?.sessionId,
      dayKey: existing?.dayKey ?? state.selectedDay,
      locationMode: existing?.locationMode || state.locationMode,
      durationMode: existing?.durationMode || state.durationMode,
      theme: existing?.theme || plan.shortTheme,
      splitLevel: nextLv,
      splitMemo: nextMemo
    });

    // 同日の別メニュー記録がある場合も当日の開脚レベル・メモを揃える
    state.logs.forEach((l) => {
      if (l.date === todayIso) {
        l.splitLevel = nextLv;
        l.splitMemo = nextMemo;
      }
    });
    saveJson(STORAGE_KEYS.logs, state.logs);

    updateStreakBadge();
    renderInlineSplitTracker();
    renderWeeklyStamps();
    renderSplitHistory();
    syncSplitQuickChipsUI(nextMemo);
    el.splitLevelBtns?.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('saved', Boolean(nextLv && Number(b.dataset.level) === Number(nextLv)));
    });

    if (state.syncKey) {
      relayRequest('/api/split-level', 'POST', {
        date: todayIso,
        splitLevel: nextLv || undefined,
        splitMemo: nextMemo,
        dayKey: existing?.dayKey ?? state.selectedDay,
        dayLabel: plan.dayLabel,
        locationMode: state.locationMode,
        durationMode: state.durationMode,
        theme: getEffectiveSessionShortTheme(state.selectedDay, state.addonConfig)
      }).then((res) => {
        if (res) {
          const lvPart = nextLv ? `Lv.${nextLv}` : '';
          const memoPart = nextMemo ? `「${nextMemo}」` : '';
          updateSyncUI(`🤸 開脚進捗 ${lvPart} ${memoPart} をNotion「健康ダッシュボード」へ保存しました！`);
        }
      });
    } else {
      updateSyncUI('📝 開脚進捗をこの端末に保存しました。');
    }
  }

  function renderSplitHistory() {
    const levelLabels = SPLIT_LEVEL_DISPLAY;
    const dowLabels = ['日曜', '月曜', '火曜', '水曜', '木曜', '金曜', '土曜'];
    const recent = state.logs.slice(0, 6);
    el.recentLogsList.innerHTML = recent.length
      ? recent
          .map((l) => {
            const locIcon = l.locationMode === 'hotel' ? '🏨' : '🏠';
            const durIcon =
              l.durationMode === 'burn'
                ? '🔥燃焼25m '
                : l.durationMode === 'short'
                ? '⚡時短 '
                : l.durationMode === 'care'
                ? '🧘ケア '
                : '';
            const medTag = l.meditationDone ? ' ・ 🧘瞑想済' : '';
            const wTag = l.weightsSummary ? ` ・ 🏋️${l.weightsSummary}` : '';
            const splitTag = l.splitLevel ? ` ・ <strong>${levelLabels[l.splitLevel]}</strong>` : '';
            const memoTag = l.splitMemo ? ` ・ 💬${l.splitMemo}` : '';
            const rawTheme = l.theme || '実践';
            const dayName = typeof l.dayKey === 'number' && dowLabels[l.dayKey] ? dowLabels[l.dayKey] : '';
            const menuLabel =
              dayName && !rawTheme.startsWith(dayName) && rawTheme !== '5分間の瞑想'
                ? `${dayName}・${rawTheme}`
                : rawTheme;
            return `<div>📅 ${l.date} ${locIcon}${durIcon}（${menuLabel}）${wTag}${medTag}${splitTag}${memoTag}</div>`;
          })
          .join('')
      : '<div>まだ記録がありません。セッション完走または上の記録ボタンから残せます！</div>';
  }

  function updateStreakBadge() {
    el.streakBadge.textContent = `${state.logs.length}回`;
  }

  // -------------------- Event Listeners --------------------
  function bindEvents() {
    el.locHomeBtn.addEventListener('click', () => setLocationMode('home'));
    el.locHotelBtn.addEventListener('click', () => setLocationMode('hotel'));

    if (el.durFullBtn) el.durFullBtn.addEventListener('click', () => setDurationMode('full'));
    if (el.durBurnBtn) el.durBurnBtn.addEventListener('click', () => setDurationMode('burn'));
    if (el.durShortBtn) el.durShortBtn.addEventListener('click', () => setDurationMode('short'));
    if (el.durCareBtn) el.durCareBtn.addEventListener('click', () => setDurationMode('care'));

    if (el.mcActionBtn) {
      el.mcActionBtn.addEventListener('click', () => {
        const target = el.mcActionBtn.dataset.targetMode;
        if (target === 'refresh_health') {
          refreshMorningConditionOnly({ manual: true });
          return;
        }
        if (target) setDurationMode(target);
      });
    }

    // ※ pointerdown / touchstart での先行呼び出しは iOS WebKit で AudioContext 初期化をブロックさせる原因になるため廃止し、
    //    画面上のあらゆる有効タップ（click / touchend）で確実にオーディオ回路をアンロックする
    const onGlobalUserActivation = (e) => {
      if (!state.webAudioPrimed || !state.htmlAudioBlessed) {
        const isDirectVoiceBtn = Boolean(e?.target?.closest?.('#replayVoiceBtn'));
        ensureAudioUnlocked({ blessHtmlAudio: !state.isShokoSpeaking && !isDirectVoiceBtn });
      }
      if (state.isRunning && (!state.wakeLock || state.wakeLock.released)) {
        requestWakeLock();
      }
    };
    document.addEventListener('touchend', onGlobalUserActivation, { capture: true, passive: true });
    document.addEventListener('click', onGlobalUserActivation, { capture: true });

    el.heroStartBtn.addEventListener('click', () => startSession());
    if (el.heroResetBtn) {
      el.heroResetBtn.addEventListener('click', () => {
        clearActiveSessionProgress();
        state.hasStartedOnce = false;
        state.editingSetOverride = null;
        state.editingSetExId = null;
        state.currentIndex = 0;
        if (state.steps[0]) {
          state.stepTotalSec = state.steps[0].durationSeconds;
          state.remainingSec = state.stepTotalSec;
        }
        renderDurationToggle();
        renderCurrentStep();
        if (state.steps[0]) syncYouTubeForStep(state.steps[0], false);
        showAppToast('↺ STEP 1（最初）へ戻しました', 2200);
      });
    }
    el.playPauseBtn.addEventListener('click', () => {
      if (state.isRunning) pauseSession();
      else startSession();
    });

    el.replayVoiceBtn.addEventListener('click', () => {
      ensureAudioUnlocked({ blessHtmlAudio: false });
      primeYouTubeOnUserGesture();
      const step = state.steps[state.currentIndex];
      if (step && step.speechText) speakShoko(step.speechText);
    });

    el.prevStepBtn.addEventListener('click', () => {
      primeYouTubeOnUserGesture();
      advanceStep(-1);
    });
    el.nextStepBtn.addEventListener('click', () => {
      primeYouTubeOnUserGesture();
      advanceStep(1);
    });

    el.minus10Btn.addEventListener('click', () => {
      const step = state.steps[state.currentIndex];
      if (
        step &&
        step.kind === 'video' &&
        state.ytReady &&
        state.ytPlayer &&
        !state.ytStepFailed &&
        typeof state.ytPlayer.getCurrentTime === 'function'
      ) {
        const endSec = state.videoEffectiveEndSec || step.endSeconds || (step.startSeconds || 0) + step.durationSeconds;
        const cur = state.ytPlayer.getCurrentTime() || step.startSeconds || 0;
        const target = Math.min(endSec - 1, cur + 10);
        state.videoStepSeekVerified = true;
        state.videoStepConfirmedPlaying = true;
        state.ytPlayer.seekTo(target, true);
        state.remainingSec = Math.max(1, Math.ceil(endSec - target));
        updateTimerUI();
        return;
      }
      state.remainingSec = Math.max(1, state.remainingSec - 10);
      if (state.isRunning) syncStepDeadlineFromRemaining();
      persistActiveSessionProgress();
      updateTimerUI();
    });

    el.plus15Btn.addEventListener('click', () => {
      const step = state.steps[state.currentIndex];
      if (
        step &&
        step.kind === 'video' &&
        state.ytReady &&
        state.ytPlayer &&
        !state.ytStepFailed &&
        typeof state.ytPlayer.getCurrentTime === 'function'
      ) {
        const endSec = state.videoEffectiveEndSec || step.endSeconds || (step.startSeconds || 0) + step.durationSeconds;
        const cur = state.ytPlayer.getCurrentTime() || step.startSeconds || 0;
        const target = Math.max(0, cur - 15);
        state.videoStepSeekVerified = true;
        state.videoStepConfirmedPlaying = true;
        state.ytPlayer.seekTo(target, true);
        state.remainingSec = Math.max(1, Math.ceil(endSec - target));
        state.stepTotalSec = Math.max(state.stepTotalSec, state.remainingSec);
        updateTimerUI();
        return;
      }
      state.remainingSec += 15;
      state.stepTotalSec = Math.max(state.stepTotalSec, state.remainingSec);
      if (state.isRunning) syncStepDeadlineFromRemaining();
      persistActiveSessionProgress();
      updateTimerUI();
    });

    el.plateMinusBtn.addEventListener('click', () => adjustPlates(-1));
    el.platePlusBtn.addEventListener('click', () => adjustPlates(1));

    if (el.repsMinusBtn) el.repsMinusBtn.addEventListener('click', () => adjustReps(-1));
    if (el.repsPlusBtn) el.repsPlusBtn.addEventListener('click', () => adjustReps(1));
    if (el.rpeRepsMinusBtn) el.rpeRepsMinusBtn.addEventListener('click', () => adjustRpeTargetReps(-1));
    if (el.rpeRepsPlusBtn) el.rpeRepsPlusBtn.addEventListener('click', () => adjustRpeTargetReps(1));

    if (el.overloadAcceptBtn) {
      el.overloadAcceptBtn.addEventListener('click', acceptOverloadUpgrade);
    }

    if (el.repQuickRow) {
      el.repQuickRow.querySelectorAll('.rep-pill').forEach((pill) => {
        pill.addEventListener('click', () => recordQuickSetReps(pill.dataset.reps));
      });
    }

    if (el.rpeBtnRow) {
      el.rpeBtnRow.querySelectorAll('.rpe-btn').forEach((btn) => {
        btn.addEventListener('click', () => recordExerciseRpe(btn.dataset.rpe));
      });
    }

    el.toggleDemoPipBtn.addEventListener('click', () => {
      state.showDemoPip = !state.showDemoPip;
      renderCurrentStep();
      syncYouTubeForStep(state.steps[state.currentIndex], state.isRunning);
      if (!state.showDemoPip) {
        primeYouTubeOnUserGesture();
      }
    });

    el.ytUnblockBtn.addEventListener('click', () => {
      el.ytUnblockBtn.classList.add('hidden');
      state.ytAudioUnlocked = true;
      state.ytLastPrimedAtMs = Date.now();
      if (state.ytPlayer && state.ytPlayer.playVideo) {
        state.ytPlayer.unMute();
        applyActiveYouTubeVolume({ smooth: false });
        state.ytPlayer.playVideo();
      }
    });

    el.shuffleStretchBtn.addEventListener('click', () => shuffleCurrentPoolVideo());
    el.replayStepVideoBtn.addEventListener('click', () => {
      const step = state.steps[state.currentIndex];
      if (step && step.kind === 'video') {
        state.videoEffectiveEndSec = step.endSeconds || (step.startSeconds || 0) + step.durationSeconds;
        state.videoStepSeekVerified = true;
        state.videoStepConfirmedPlaying = true;
        state.remainingSec = step.durationSeconds;
        state.stepTotalSec = step.durationSeconds;
        updateTimerUI();
        if (state.ytReady && state.ytPlayer && state.ytPlayer.seekTo) {
          applyActiveYouTubeVolume({ smooth: false });
          state.ytPlayer.seekTo(step.startSeconds || 0, true);
          if (state.isRunning) state.ytPlayer.playVideo();
        }
      }
    });

    el.voiceToggleBtn.addEventListener('click', () => {
      state.voiceEnabled = !state.voiceEnabled;
      localStorage.setItem(STORAGE_KEYS.voiceEnabled, String(state.voiceEnabled));
      updateVoiceBtnUI();
      if (!state.voiceEnabled) {
        stopShokoSpeech({ restoreYoutube: true });
      } else {
        ensureAudioUnlocked();
      }
    });

    el.fullscreenBtn.addEventListener('click', () => {
      // モーダル・トーストも含むルート固定ラッパー #appViewportLock (div:not(:root)) を直接 Top-Layer 全画面化する
      const targetEl =
        el.appViewportLock && (el.appViewportLock.requestFullscreen || el.appViewportLock.webkitRequestFullscreen)
          ? el.appViewportLock
          : document.body && (document.body.requestFullscreen || document.body.webkitRequestFullscreen)
          ? document.body
          : document.documentElement;
      const fsActive = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsActive) {
        const req = targetEl.requestFullscreen || targetEl.webkitRequestFullscreen;
        if (typeof req === 'function') {
          try {
            const p = req.call(targetEl);
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (_) {}
        }
      } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof exit === 'function') {
          try {
            const p = exit.call(document);
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (_) {}
        }
      }
      setTimeout(stabilizeFullscreenViewport, 60);
      setTimeout(stabilizeFullscreenViewport, 220);
      setTimeout(stabilizeFullscreenViewport, 600);
    });

    el.openTimelineBtn.addEventListener('click', openTimelineModal);
    el.nextUpBar.addEventListener('click', openTimelineModal);

    if (el.openAddonModalBtn) {
      el.openAddonModalBtn.addEventListener('click', openAddonModal);
    }
    if (el.wmbOpenBtn) {
      el.wmbOpenBtn.addEventListener('click', openAddonModal);
    }
    if (el.addonVolumeBtns) {
      el.addonVolumeBtns.querySelectorAll('.addon-vol-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!state.addonDraft) return;
          state.addonDraft.volumeMode = btn.dataset.vol || 'addon2';
          renderAddonModalDraft();
        });
      });
    }
    if (el.addonSwapOrderBtn) {
      el.addonSwapOrderBtn.addEventListener('click', () => {
        if (!state.addonDraft) return;
        state.addonDraft.reverseOrder = !state.addonDraft.reverseOrder;
        renderAddonModalDraft();
      });
    }
    if (el.addonApplyBtn) {
      el.addonApplyBtn.addEventListener('click', applyAddonModalDraft);
    }
    if (el.addonResetBtn) {
      el.addonResetBtn.addEventListener('click', resetAddonConfig);
    }

    el.openPoolModalBtn.addEventListener('click', () => {
      renderPoolModal();
      el.poolModal.classList.remove('hidden');
    });

    el.openLogModalBtn.addEventListener('click', () => openLogModal(false));

    el.openSyncModalBtn.addEventListener('click', () => {
      updateSyncUI();
      if (el.syncKeyInput) {
        el.syncKeyInput.value = state.syncKey || '';
      }
      el.syncModal.classList.remove('hidden');
    });

    el.syncNowBtn.addEventListener('click', async () => {
      await pullCloudState({ silent: false });
      checkForAppUpdate({ force: true });
    });

    el.syncKeyForm.addEventListener('submit', (e) => {
      e.preventDefault();
      let raw = (el.syncKeyInput.value || '').trim();
      const m = raw.match(/(?:key|syncKey)=([A-Za-z0-9_-]+)/);
      if (m) raw = m[1];
      state.syncKey = raw;
      if (raw) {
        localStorage.setItem(STORAGE_KEYS.syncKey, raw);
        pullCloudState({ silent: false });
      } else {
        localStorage.removeItem(STORAGE_KEYS.syncKey);
        updateSyncUI();
      }
    });

    el.manualSaveSessionBtn.addEventListener('click', () => {
      syncFullSessionToCloud({ fromManualBtn: true });
    });

    el.manualSaveMeditationBtn.addEventListener('click', () => {
      syncStandaloneMeditationToCloud();
    });

    window.addEventListener('online', () => {
      handleScreenWakeUp({ forceCheck: true });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        handleScreenWakeUp({ forceCheck: false });
      }
    });

    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        handleScreenWakeUp({ forceCheck: true });
      } else {
        handleScreenWakeUp({ forceCheck: false });
      }
    });

    window.addEventListener('focus', () => {
      handleScreenWakeUp({ forceCheck: false });
    });

    // 待機中のバックグラウンド定期バージョン＆日付チェック（3分間隔）
    setInterval(() => {
      if (document.visibilityState === 'visible' && !state.isRunning) {
        handleScreenWakeUp({ forceCheck: false });
      }
    }, 180000);

    const onFullscreenTransition = () => {
      stabilizeFullscreenViewport();
      setTimeout(stabilizeFullscreenViewport, 120);
      setTimeout(stabilizeFullscreenViewport, 400);
    };
    document.addEventListener('fullscreenchange', onFullscreenTransition);
    document.addEventListener('webkitfullscreenchange', onFullscreenTransition);
    window.addEventListener('resize', stabilizeFullscreenViewport);
    window.addEventListener('scroll', stabilizeFullscreenViewport, { passive: true });
    document.addEventListener('scroll', stabilizeFullscreenViewport, { capture: true, passive: true });
    window.addEventListener('blur', () => {
      // YouTube クロスオリジン iframe が再生切替時にフォーカスを取得した瞬間の親ドキュメントスクロールを即時0pxへ引き戻す
      stabilizeFullscreenViewport();
      setTimeout(stabilizeFullscreenViewport, 50);
      setTimeout(stabilizeFullscreenViewport, 200);
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(stabilizeFullscreenViewport, 100);
      setTimeout(stabilizeFullscreenViewport, 350);
    });
    document.addEventListener('focusout', () => {
      setTimeout(stabilizeFullscreenViewport, 80);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', stabilizeFullscreenViewport);
      window.visualViewport.addEventListener('scroll', stabilizeFullscreenViewport);
    }

    document.querySelectorAll('.close-modal-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.close);
        if (target) target.classList.add('hidden');
        stabilizeFullscreenViewport();
        setTimeout(applyPendingUpdateIfIdle, 200);
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          backdrop.classList.add('hidden');
          stabilizeFullscreenViewport();
          setTimeout(applyPendingUpdateIfIdle, 200);
        }
      });
    });

    el.addVideoForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const vid = extractYoutubeId(el.customVideoUrl.value);
      if (!vid) {
        alert('有効なYouTubeのURLまたは11文字の動画IDを入力してください。');
        return;
      }
      const title = el.customVideoTitle.value.trim() || 'マイストレッチ動画';
      const startSec = Number(el.customVideoStart.value) || 0;
      const mins = Number(el.customVideoMinutes.value) || 10;

      const newEntry = {
        id: 'custom_' + Date.now(),
        category: 'マイ追加動画',
        badge: 'マイ登録ストレッチ',
        title,
        channel: 'Custom YouTube',
        videoId: vid,
        startSeconds: startSec,
        endSeconds: startSec + mins * 60,
        durationSeconds: mins * 60,
        focus: 'カスタム登録したお気に入りストレッチ動画です。'
      };
      state.customStretches.push(newEntry);
      saveJson(STORAGE_KEYS.customStretches, state.customStretches);
      el.customVideoUrl.value = '';
      el.customVideoTitle.value = '';
      applySelectedStretch(newEntry.id);
      if (state.syncKey) {
        relayRequest('/api/custom-stretches', 'POST', { customStretches: state.customStretches });
      }
    });

    el.splitLevelBtns.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.level);
        el.splitLevelBtns.querySelectorAll('button').forEach((b) => b.classList.remove('saved'));
        btn.classList.add('saved');
        saveSplitProgress({ splitLevel: lv });
      });
    });

    if (el.inlineSplitLevelBtns) {
      el.inlineSplitLevelBtns.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lv = Number(btn.dataset.level);
          playBeep(987.77, 80, 0.08);
          saveSplitProgress({ splitLevel: lv });
          showAppToast(`🤸 開脚 ${SPLIT_LEVEL_DISPLAY[lv] || `Lv.${lv}`} を記録しました！`, 2000);
        });
      });
    }

    const toggleSplitMemoPhrase = (phrase) => {
      const todayIso = getTodayJst();
      const todayRec =
        state.logs.find((l) => l.date === todayIso && l.dayKey === state.selectedDay) ||
        state.logs.find((l) => l.date === todayIso);
      const curVal = ((el.splitMemoInput?.value ?? todayRec?.splitMemo) || '').trim();
      const parts = curVal ? curVal.split(' / ').map((s) => s.trim()).filter(Boolean) : [];
      const idx = parts.indexOf(phrase);
      if (idx >= 0) parts.splice(idx, 1);
      else parts.push(phrase);
      const nextMemo = parts.join(' / ');
      if (el.splitMemoInput) el.splitMemoInput.value = nextMemo;
      saveSplitProgress({ splitMemo: nextMemo });
    };

    if (el.splitQuickChips) {
      el.splitQuickChips.querySelectorAll('.split-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          toggleSplitMemoPhrase(chip.dataset.memo);
        });
      });
    }

    if (el.inlineSplitChips) {
      el.inlineSplitChips.querySelectorAll('.split-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          playBeep(880, 70, 0.07);
          toggleSplitMemoPhrase(chip.dataset.memo);
        });
      });
    }

    if (el.splitMemoForm) {
      el.splitMemoForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const nextMemo = (el.splitMemoInput?.value || '').trim();
        saveSplitProgress({ splitMemo: nextMemo });
      });
    }
  }

  function updateVoiceBtnUI() {
    el.voiceToggleBtn.classList.toggle('muted', !state.voiceEnabled);
    el.voiceToggleBtn.innerHTML = state.voiceEnabled
      ? '🎙️ <span class="btn-sublabel">ショウコON</span>'
      : '🔇 <span class="btn-sublabel">消音中</span>';
  }

  // -------------------- Boot --------------------
  function applyLocalhostDemoConditionIfRequested() {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') return;
    const demoCond = new URLSearchParams(window.location.search).get('demoCond');
    if (!demoCond) return;
    const todayIso = getTodayJst();
    state.durationMode = 'full';
    state.rpeMap = {
      ...state.rpeMap,
      mon_chest_press_wide: { easyStreak: 2, lastRpe: 'easy', lastReps: 10, setRepsText: '10/10/10/10回' }
    };
    const presets = {
      mild: {
        date: todayIso,
        isToday: true,
        tier: 'recovery',
        statusKey: 'mild_dip',
        statusLabel: 'やや疲労・自律神経負荷',
        objectiveScore10: 4.7,
        allowOverload: false,
        recommendedMode: 'short',
        badge: '🟠 客観 4.7/10｜やや疲労・時短推奨',
        vitalsSummary: '今朝: 睡眠 10h29m(85点)💤 ・ HRV 25.6ms(基準29) ・ 心拍 79bpm(基準71)',
        message: '反動長眠・自律神経が回復途上です。増量は控え、HIITを省く「⚡時短20m（2Set＋開脚＋瞑想）」で整えるのがおすすめです。'
      },
      depletion: {
        date: todayIso,
        isToday: true,
        tier: 'depletion',
        statusKey: 'depletion',
        statusLabel: '身体消耗・休養推奨',
        objectiveScore10: 3.5,
        allowOverload: false,
        recommendedMode: 'care',
        badge: '🚨 客観 3.5/10｜身体消耗・ケア推奨',
        vitalsSummary: '今朝: 睡眠 7h01m(89点) ・ HRV 12.2ms(基準29) ・ 心拍 81bpm(基準71)',
        message: '生体バイタルが消耗圏です。気力で押し切らず、ウエイト休止の「🧘ケア15m（開脚＋5分瞑想）」への切替をおすすめします。'
      },
      boost: {
        date: todayIso,
        isToday: true,
        tier: 'boost',
        statusKey: 'peak',
        statusLabel: '高回復・充実',
        objectiveScore10: 8.6,
        allowOverload: true,
        recommendedMode: 'full',
        badge: '🔥 客観 8.6/10｜高回復・充実',
        vitalsSummary: '今朝: 睡眠 7h30m(91点) ・ HRV 39.2ms(基準29) ・ 心拍 67bpm(基準71)',
        message: '睡眠・自律神経ともに高回復！通常40分フル編成で、余裕種目はピン＋1枚への挑戦日和です。'
      }
    };
    if (presets[demoCond]) {
      state.morningCondition = presets[demoCond];
    }
  }

  function init() {
    if (el.appVersionBadge) {
      el.appVersionBadge.textContent = `v${APP_VERSION} (自動更新ON)`;
    }
    applyLocalhostDemoConditionIfRequested();
    stabilizeFullscreenViewport();
    updateVoiceBtnUI();
    updateSyncUI();
    updateStreakBadge();
    renderMorningCondition();
    bindEvents();
    const restored = restoreActiveSessionIfAny();
    if (!restored) {
      selectDay(state.selectedDay, false, { skipConfirm: true });
    }
    initYouTubeApi();
    if (bootedFromAutoUpdate) {
      showAppToast(
        restored
          ? `✨ 最新版 (v${APP_VERSION}) に更新しました（STEP ${state.currentIndex + 1} から再開できます）`
          : `✨ 最新バージョン (v${APP_VERSION}) に自動更新しました`,
        3200
      );
    } else if (restored) {
      showAppToast(`📌 本日の途中経過（STEP ${state.currentIndex + 1} / ${state.steps.length}）を復元しました`, 3200);
    }
    if (state.syncKey) {
      pullCloudState({ silent: true });
    }
    // 初回表示時にも最新バージョンを確認（キャッシュ残存対策）
    setTimeout(() => {
      checkForAppUpdate({ force: true });
    }, 600);
  }

  init();
})();
