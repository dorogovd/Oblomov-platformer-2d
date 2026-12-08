
(async () => {
  'use strict';

  const gameDataResponse = await fetch('data/game-data.json?v=blanket-lesson-20261208-1');
  if (!gameDataResponse.ok) throw new Error('Unable to load data/game-data.json');
  const GAME_DATA = await gameDataResponse.json();

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  // Load the boss artwork as a separate visual asset.
  const bossArtImage = new Image();
  bossArtImage.src = 'assets/images/boss-art.png';
  // Illustrated four-frame running sprite, drawn locally without external requests.
  const oblomovRunImage = new Image();
  oblomovRunImage.src = 'assets/images/oblomov-run-4f.webp';
  // Portrait used in the top story panel to identify Oblomov as the speaker.
  const oblomovPortraitImage = new Image();
  oblomovPortraitImage.src = 'assets/images/oblomov-header-sofa.webp';
  const overlay = document.getElementById('overlay');
  const modal = document.getElementById('modal');
  const modalKicker = document.getElementById('modalKicker');
  const modalTitle = document.getElementById('modalTitle');
  const modalText = document.getElementById('modalText');
  const modalNote = document.getElementById('modalNote');
  const mainAction = document.getElementById('mainAction');
  const shopPanel = document.createElement('section');
  shopPanel.className = 'shop-panel';
  shopPanel.hidden = true;
  shopPanel.setAttribute('aria-label', 'Лавка Захара');
  mainAction.parentNode.insertBefore(shopPanel, mainAction);
  const difficultyPicker = document.getElementById('difficultyPicker');
  const difficultySelect = document.getElementById('difficultySelect');
  const difficultyDescription = document.getElementById('difficultyDescription');
  const modalExtraActions = document.getElementById('modalExtraActions');
  const secondaryActionOne = document.getElementById('secondaryActionOne');
  const secondaryActionTwo = document.getElementById('secondaryActionTwo');
  const resultSavePanel = document.getElementById('resultSavePanel');
  const victoryArtwork = document.getElementById('victoryArtwork');
  const victoryCaption = document.getElementById('victoryCaption');
  const playerNameInput = document.getElementById('playerNameInput');
  const saveResultButton = document.getElementById('saveResultButton');
  const resultScorePreview = document.getElementById('resultScorePreview');
  const resultSaveStatus = document.getElementById('resultSaveStatus');
  const leaderboardPanel = document.getElementById('leaderboardPanel');
  const leaderboardBody = document.getElementById('leaderboardBody');
  const musicToggle = document.getElementById('musicToggle');
  const effectsToggle = document.getElementById('effectsToggle');
  const touchPause = document.getElementById('touchPause');

  const W = 960, H = 540;
  const FLOOR = 470;
  const WORLD_GRID = Number(GAME_DATA.layoutGrid?.unit) || 12;
  const GRID_FLOOR = Number(GAME_DATA.layoutGrid?.floorY) || FLOOR;
  const STAND_H = 58, CROUCH_H = 37;
  function snapGridX(v){return Math.round(v/WORLD_GRID)*WORLD_GRID;}
  function snapGridY(v){return GRID_FLOOR+Math.round((v-GRID_FLOOR)/WORLD_GRID)*WORLD_GRID;}
  function snapGridSize(v){return Math.max(WORLD_GRID,Math.round(v/WORLD_GRID)*WORLD_GRID);}
  function ceilGridX(v){return Math.ceil((v-1e-7)/WORLD_GRID)*WORLD_GRID;}
  function floorGridX(v){return Math.floor((v+1e-7)/WORLD_GRID)*WORLD_GRID;}
  function gridRect(r){return {...r,x:snapGridX(r.x),y:r.y===FLOOR?FLOOR:snapGridY(r.y),w:snapGridSize(r.w),h:snapGridSize(r.h)};}
  const keys = new Set();
  let mode = 'menu';
  let levelIndex = 0;
  let lives = 4;
  let totalCoins = 0;
  let levelCoins = 0;
  let bonusLives = 0;
  let blanketCharges = 0;
  let pendingShop = false;
  let pendingBossShop = false;
  let enemyStomps = 0;
  let difficultyId = 'medium';
  let camera = 0;
  let lastTime = 0;
  let elapsed = 0;
  let progressSaveTimer = 0;
  let player;
  let level;
  let wakeState = null;
  let endingSleepState = null;
  let particles = [];
  let toast = '';
  let toastTimer = 0;
  let storyDialogue = '';
  let storyDialogueTimer = 0;
  let storyDialogueDuration = 0;
  let characterSpeech = null;
  let jumpQueued = false;
  const SAVE_KEY = 'oblomov_platformer_save_v1';
  const LEADERBOARD_KEY = 'oblomov_platformer_leaderboard_v1';
  const AUDIO_SETTINGS_KEY = 'oblomov_platformer_audio_settings_v1';
  function readAudioSettings() {
    try {
      const settings = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) || '{}');
      return {musicEnabled:settings.musicEnabled !== false,effectsEnabled:settings.effectsEnabled !== false};
    } catch (_) { return {musicEnabled:true,effectsEnabled:true}; }
  }
  function saveAudioSettings() {
    try { localStorage.setItem(AUDIO_SETTINGS_KEY,JSON.stringify({musicEnabled,effectsEnabled})); } catch (_) {}
  }
  const savedAudioSettings = readAudioSettings();
  let musicEnabled = savedAudioSettings.musicEnabled;
  let effectsEnabled = savedAudioSettings.effectsEnabled;
  let audioContext = null;
  let musicTimer = null;
  let musicBeat = 0;
  let nextMusicBeat = 0;

  function getAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioContext || audioContext.state === 'closed') {
      audioContext = new AudioCtx();
    }
    return audioContext;
  }

  function resumeAudioFromGesture() {
    if (!musicEnabled && !effectsEnabled) return;
    const context = getAudioContext();
    if (!context) return;

    // Первый жест пользователя должен запускать фоновую тему сам по себе:
    // не требуем для этого повторного переключения кнопки музыки.
    const startMusicAfterUnlock = () => {
      if (context.state !== 'running' || !musicEnabled || musicTimer !== null) return;
      if (mode === 'playing') startMusic(false);
      else if (mode === 'menu') startMenuMusic(false);
    };

    if (context.state === 'running') {
      startMusicAfterUnlock();
      return;
    }
    try {
      const resumed = context.resume();
      if (resumed && typeof resumed.then === 'function') {
        resumed.then(startMusicAfterUnlock).catch(() => {});
      } else {
        startMusicAfterUnlock();
      }
    } catch (_) { /* Некоторые браузеры блокируют звук до следующего жеста пользователя. */ }
  }

  function playTone(frequency, start, duration, wave='sine', volume=.025) {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + .018);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(gain); gain.connect(audioContext.destination);
    osc.start(start); osc.stop(start + duration + .025);
  }

  // У каждого мира свой оригинальный тематический мотив. Все партии создаются Web Audio API.
  // 1) Комната — задумчивый салонный вальс; 2) Обломовка — светлая пастораль;
  // 3) Выборгская сторона — более быстрый городской вальс с энергичным ритмом.
  const MUSIC_THEMES = GAME_DATA.musicThemes;
  // Отдельная оригинальная тема главного меню: неторопливый камерный вальс с мотивом старинных часов.
  const MENU_MUSIC_THEME = {
    bpm:68,
    chords:[[43,50,55,59],[48,55,60,64],[41,48,53,57],[43,50,55,59],[46,53,58,62],[48,55,60,64],[43,50,55,59],[41,48,53,57]],
    melody:[74,null,71,69,null,67,69,null,74,76,74,null,71,69,67,null,69,null,72,74,null,76,74,null],
    bassWave:'triangle',chordWave:'sine',melodyWave:'triangle',
    bassVolume:.022,chordVolume:.0055,melodyVolume:.014,melodyDuration:.68
  };

  function scheduleMusicBeat(menuTheme=false) {
    if (!audioContext || !musicEnabled || audioContext.state !== 'running') return;
    const theme = menuTheme ? MENU_MUSIC_THEME : (MUSIC_THEMES[levelIndex] || MUSIC_THEMES[0]);
    const beatLength = 60 / theme.bpm;
    // Не пытаемся проигрывать все пропущенные доли после долгого фонового режима.
    if (nextMusicBeat < audioContext.currentTime - .35) nextMusicBeat = audioContext.currentTime + .06;
    while (nextMusicBeat < audioContext.currentTime + .22) {
      const bar = Math.floor(musicBeat / 3) % theme.chords.length;
      const beat = musicBeat % 3;
      const chord = theme.chords[bar];
      if (beat === 0) {
        playTone(440 * Math.pow(2, (chord[0] - 69 - 12) / 12), nextMusicBeat, beatLength * 1.05, theme.bassWave, theme.bassVolume);
      } else {
        chord.slice(1).forEach(note => playTone(440 * Math.pow(2, (note - 69) / 12), nextMusicBeat, beatLength * .7, theme.chordWave, theme.chordVolume));
      }
      const note = theme.melody[musicBeat % theme.melody.length];
      if (note !== null) {
        playTone(440 * Math.pow(2, (note - 69) / 12), nextMusicBeat, theme.melodyDuration, theme.melodyWave, theme.melodyVolume);
      }
      nextMusicBeat += beatLength;
      musicBeat++;
    }
  }

  function startMusic(restartTheme=false, menuTheme=false) {
    const canPlayInCurrentMode = () => musicEnabled && (menuTheme ? mode === 'menu' : mode === 'playing');
    if (!canPlayInCurrentMode()) return;
    if (musicTimer !== null && !restartTheme) return;
    if (musicTimer !== null) stopMusic();
    const context = getAudioContext();
    if (!context) {
      showToast('Браузер не поддерживает Web Audio API', 2.2);
      return;
    }
    const begin = () => {
      // Не оставляем таймер работающим, если resume() был вызван до разрешённого жеста.
      if (context.state !== 'running' || !canPlayInCurrentMode() || musicTimer !== null) return;
      musicBeat = 0;
      nextMusicBeat = context.currentTime + .08;
      scheduleMusicBeat(menuTheme);
      musicTimer = window.setInterval(() => scheduleMusicBeat(menuTheme), 90);
    };
    if (context.state === 'running') begin();
    else {
      try {
        const resumed = context.resume();
        if (resumed && typeof resumed.then === 'function') resumed.then(begin).catch(() => showToast('Разрешите звук для этой страницы в браузере', 2.4));
        else if (context.state === 'running') begin();
      } catch (_) { showToast('Разрешите звук для этой страницы в браузере', 2.4); }
    }
  }

  function startMenuMusic(restartTheme=true) {
    startMusic(restartTheme,true);
  }

  function stopMusic() {
    if (musicTimer !== null) window.clearInterval(musicTimer);
    musicTimer = null;
  }

  // Звуки игровых событий синтезируются браузером: дополнительные аудиофайлы не нужны.
  function playSound(type) {
    if (!effectsEnabled) return;
    try {
      if (!getAudioContext()) return;
      const now = audioContext.currentTime;
      const presets = {
        uiClick: [[690, 920, .065, 'sine', .022]],
        difficulty: [[520, 660, .085, 'triangle', .025], [660, 880, .12, 'sine', .022]],
        jump: [[420, 620, .11, 'triangle', .045]],
        coin: [[760, 1120, .13, 'sine', .055]],
        hit: [[180, 75, .24, 'sawtooth', .055]],
        stomp: [[260, 110, .12, 'square', .045]],
        level: [[440, 660, .16, 'triangle', .05], [660, 880, .22, 'triangle', .045]],
        win: [[523, 659, .16, 'sine', .05], [659, 784, .18, 'sine', .05], [784, 1047, .3, 'sine', .05]],
        lose: [[330, 220, .22, 'triangle', .05], [220, 110, .35, 'triangle', .045]],
        bossStart: [[110, 82, .35, 'sawtooth', .045], [164, 110, .42, 'triangle', .04]],
        porcelainFall: [[520, 310, .16, 'triangle', .026], [310, 190, .22, 'sine', .02]],
        porcelainBreak: [[260, 120, .12, 'triangle', .05], [180, 72, .24, 'sawtooth', .035]],
        bossHit: [[620, 880, .12, 'triangle', .065], [880, 1175, .18, 'sine', .055]],
        bossThrow: [[520, 270, .16, 'sawtooth', .035], [340, 125, .24, 'triangle', .045]],
        bossPillowHit: [[155, 62, .16, 'square', .055], [310, 125, .22, 'triangle', .035]],
        bossPhase: [[220, 330, .18, 'triangle', .035], [330, 494, .24, 'sine', .04], [494, 659, .3, 'sine', .032]],
        bossRoll: [[92, 48, .42, 'sawtooth', .025], [138, 72, .36, 'triangle', .03]],
        bossRollWindup: [[170, 125, .32, 'triangle', .035], [250, 190, .22, 'sawtooth', .018]],
        bossRollCharge: [[58, 42, .38, 'sawtooth', .04], [116, 72, .3, 'triangle', .035]],
        bossRollStun: [[210, 150, .16, 'triangle', .04], [520, 390, .24, 'sine', .025]],
        bossRollCue: [[740, 980, .10, 'sine', .035], [980, 1240, .13, 'triangle', .03]],
        bossRollHit: [[95, 48, .22, 'sawtooth', .055], [145, 80, .24, 'triangle', .045]],
        bossClockOpen: [[392, 523, .18, 'sine', .035], [523, 784, .24, 'triangle', .045], [784, 1047, .34, 'sine', .04]],
        bossBodyImpact: [[125, 68, .2, 'sawtooth', .055], [82, 48, .3, 'triangle', .04]],
        bossRollImpact: [[72, 42, .28, 'sawtooth', .04], [108, 72, .19, 'triangle', .035]],
        bossTransition: [[196, 294, .16, 'triangle', .035], [294, 440, .22, 'sine', .04], [440, 587, .3, 'sine', .035]],
        blanketWrap: [[220, 330, .14, 'triangle', .035], [330, 440, .18, 'sine', .032]],
        blanketUnwrap: [[440, 330, .14, 'triangle', .025], [330, 220, .16, 'sine', .022]],
        blanketAbsorb: [[260, 390, .09, 'sine', .05], [390, 520, .12, 'triangle', .04]],
        blanketBreak: [[180, 95, .18, 'sawtooth', .055], [125, 60, .28, 'triangle', .05]],
        blanketReady: [[523, 659, .12, 'sine', .028], [659, 784, .16, 'triangle', .025]],
        blanketBossBlock: [[120, 190, .14, 'triangle', .04], [190, 280, .18, 'sine', .035]]
      };
      (presets[type] || []).forEach(([from, to, duration, wave, volume], i) => {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const start = now + i * .12;
        osc.type = wave;
        osc.frequency.setValueAtTime(from, start);
        osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(.001, start + duration);
        osc.connect(gain); gain.connect(audioContext.destination);
        osc.start(start); osc.stop(start + duration + .02);
      });
    } catch (_) { /* Звук необязателен: игра продолжает работать без него. */ }
  }

  const DIFFICULTIES = GAME_DATA.difficulties;

  function updateDifficultyDescription() {
    const selected = DIFFICULTIES[difficultySelect.value] || DIFFICULTIES.medium;
    difficultyDescription.textContent = selected.description;
  }
  difficultySelect.addEventListener('change', () => {
    difficultyId = DIFFICULTIES[difficultySelect.value] ? difficultySelect.value : 'medium';
    updateDifficultyDescription();
    resumeAudioFromGesture();
    playSound('difficulty');
  });

  function readSave() {
    try {
      const data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!data || !Number.isInteger(data.levelIndex) || data.levelIndex < 0 || data.levelIndex >= LEVELS.length) return null;
      if (data.lives !== undefined && Number(data.lives) <= 0) { localStorage.removeItem(SAVE_KEY); return null; }
      if (!DIFFICULTIES[data.difficultyId]) data.difficultyId = 'medium';
      return data;
    } catch (_) { return null; }
  }
  function saveProgress() {
    // Сохраняем время и дополнительные показатели прохождения вместе с контрольной главой.
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        levelIndex, totalCoins, levelCoins, enemyStomps, elapsed, lives, difficultyId,
        bonusLives, blanketCharges, pendingShop, pendingBossShop,
        completedTasks: (level?.tasks || []).filter(task => task.done).map(task => task.id),
        savedAt: Date.now()
      }));
    } catch (_) { /* Например, приватный режим может запрещать localStorage. */ }
  }
  function clearProgress() {
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
  }
  function resumeGame() {
    wakeState=null;
    const saved = readSave();
    if (!saved) { startGame(); return; }
    levelIndex = saved.levelIndex;
    difficultyId = saved.difficultyId || 'medium';
    difficultySelect.value = difficultyId; updateDifficultyDescription();
    totalCoins = Math.max(0, Number(saved.totalCoins) || 0);
    levelCoins = Math.max(0, Number(saved.levelCoins) || 0);
    bonusLives = Math.max(0, Math.min(2, Number(saved.bonusLives) || 0));
    blanketCharges = Math.max(0, Math.min(3, Number(saved.blanketCharges) || 0));
    pendingShop = saved.pendingShop === true;
    pendingBossShop = saved.pendingBossShop === true;
    enemyStomps = Math.max(0, Number(saved.enemyStomps) || 0);
    elapsed = Math.max(0, Number(saved.elapsed) || 0);
    progressSaveTimer = 0;
    // Восстанавливаем фактический запас из сохранения, включая покупки и режим без регенерации.
    lives = Math.max(1, Math.min(getMaxLives(), Number(saved.lives) || DIFFICULTIES[difficultyId].startingLives));
    camera = 0; particles = [];
    level = makeLevel(levelIndex);
    const completedTasks = new Set(Array.isArray(saved.completedTasks) ? saved.completedTasks : []);
    for (const task of (level.tasks || [])) task.done = completedTasks.has(task.id);
    resetPlayer();
    mode = 'playing'; hideOverlay();
    startMusic(true);
    showToast('Продолжаем с главы: ' + level.name, 2);
    if (pendingShop && pendingBossShop && level.boss) {
      player.x = level.boss.triggerX - player.w - 6;
      player.safeX = player.x;
      openBossPreparationShop();
    } else if (pendingShop) {
      openChapterShop('Вы уже собрали монеты этой главы. Решите, какие припасы взять в дорогу.');
    }
    saveProgress();
  }

  const LEVELS = GAME_DATA.levels;

  function createFinalBoss() {
    const settings = DIFFICULTIES[difficultyId] || DIFFICULTIES.medium;
    return {
      active: false, defeated: false, fightStarted: false,
      x: 2530, homeX: 2530, y: FLOOR - 232, w: 350, h: 232,
      triggerX: 0, minX: 2280, maxX: 2790, dir: 1,
      arenaStartX: 2260, arenaEndX: 3160, arenaCameraX: 2220,
      arenaTransition: 0,
      phase: 1, phaseTime: 0, attackTimer: 1.0,
      phaseTransition: null, shotIndex: 0, rollBounceCooldown: 0,
      rollState: 'idle', rollStateTimer: 0, rollTargetX: 0, rollCycles: 0, rollDirection: -1,
      firstFightStart: true,
      hp: settings.bossHp, maxHp: settings.bossHp,
      speed: settings.bossSpeed, openTime: settings.bossOpenTime,
      // Верхняя грань часов доступна обычным прыжком только в третьей фазе.
      clockY: FLOOR - 110, projectiles: [], flash: 0
    };
  }

  function hazardVisualBounds(h,kind){
    // В комнате опасность лежит на полу: это осколки разбитого фарфора, а не невидимая низкая балка.
    if(kind==='room')return {x:h.x-18,y:FLOOR-32,w:h.w+36,h:42};
    if(kind==='garden')return {x:h.x-24,y:h.y-72,w:h.w+48,h:h.h+96};
    return {x:h.x-24,y:h.y-72,w:h.w+48,h:h.h+84};
  }
  function expandRect(r,p=0){return {x:r.x-p,y:r.y-p,w:r.w+2*p,h:r.h+2*p};}
  function enemyVisualBounds(e){
    if(e.type==='spider'){
      // Резервируем весь конверт раскачивания паука, а не его координату текущего кадра.
      const anchorX=e.homeX??e.x,hang=e.hangLength??180;
      return {x:anchorX-20,y:e.ceilingY-12,w:e.w+40,h:e.h+hang+60};
    }
    if(e.type==='dust'){
      const anchorX=e.homeX??e.x;
      return {x:anchorX-12,y:e.baseY-e.flyAmplitude-12,w:e.w+24,h:e.h+e.flyAmplitude*2+24};
    }
    return {x:e.x-12,y:e.y-12,w:e.w+24,h:e.h+24};
  }
  function enemyPlacementBounds(e){
    if(e.type==='spider')return enemyVisualBounds(e);
    const left=Math.min(e.x,e.patrolMin??e.x),right=Math.max(e.x,e.patrolMax??e.x);
    if(e.type==='dust'){
      const b=enemyVisualBounds(e);
      return {...b,x:left-12,w:right-left+e.w+24};
    }
    if(e.type==='bee'){
      const baseY=e.baseY??e.y;
      return {x:left-12,y:baseY-36,w:right-left+e.w+24,h:e.h+72};
    }
    return {x:left-12,y:FLOOR-e.h-14,w:right-left+e.w+24,h:e.h+28};
  }
  function environmentSlotClear(r,occupied){
    const clearance=expandRect(r,WORLD_GRID);
    if(occupied.some(o=>rects(clearance,o)))return false;
    if(level.platforms.some(p=>p.y!==FLOOR&&rects(clearance,p)))return false;
    if(level.hazards.some(h=>rects(clearance,hazardVisualBounds(h,level.kind))))return false;
    if(level.enemies.some(e=>rects(clearance,enemyPlacementBounds(e))))return false;
    if(level.coins.some(c=>rects(clearance,{x:c.x-12,y:c.y-12,w:24,h:24})))return false;
    if(rects(clearance,{x:level.goal-72,y:314,w:144,h:156}))return false;
    if(level.kind==='room'&&levelIndex===0&&rects(clearance,{x:36,y:326,w:216,h:144}))return false;
    if(rects(clearance,{x:48,y:350,w:72,h:120}))return false;
    occupied.push(r);return true;
  }
  function placeHazardsSafely(layout,kind,platforms,goal,settings,furniture=[]){
    const floors=platforms.filter(p=>p.y===FLOOR).sort((a,b)=>a.x-b.x);
    const raised=platforms.filter(p=>p.y!==FLOOR),placed=[];
    const edgeRunway=Math.max(72,WORLD_GRID*6);
    for(const raw of layout){
      const width=kind==='room'?Math.min(84,Math.max(60,snapGridSize(raw.w*settings.hazardScale))):Math.max(24,snapGridSize(raw.w*settings.hazardScale)),height=snapGridSize(raw.h);
      // Комнатные опасности располагаются на полу: осколки нужно перепрыгивать.
      // В остальных мирах сохраняется механика низких препятствий и приседания.
      const maxSafeY=FLOOR-CROUCH_H-height-6;
      const y=kind==='room'?snapGridY(FLOOR-height):Math.min(snapGridY(raw.y),snapGridY(maxSafeY));
      const target=snapGridX(raw.x+(raw.w-width)/2);
      const home=floors.find(p=>target+width/2>=p.x&&target+width/2<=p.x+p.w);
      const ordered=home?[home,...floors.filter(p=>p!==home)]:floors,candidates=[];
      // Keep at least 72 px of runway from both pit edges so the player can land,
      // approach the obstacle, crouch under it, and move clear before the next gap.
      for(const f of ordered){
        const first=ceilGridX(f.x+edgeRunway);
        const last=floorGridX(f.x+f.w-width-edgeRunway);
        for(let x=first;x<=last;x+=WORLD_GRID)candidates.push({x,f});
      }
      candidates.sort((a,b)=>Math.abs(a.x-target)-Math.abs(b.x-target));
      let chosen=null;
      // Prefer a visually clear position. If the scene is too crowded, a small
      // overlap with the decorative envelope of a raised platform is allowed,
      // but never an overlap of the actual collision rectangles.
      for(let visualPass=0;visualPass<2&&!chosen;visualPass++){
        for(const c of candidates){
          if(c.x<180||(kind==='room'&&levelIndex===0&&c.x<300))continue;
          const h={...raw,x:c.x,y,w:width,h:height},v=hazardVisualBounds(h,kind);
          if(raised.some(p=>rects(h,p)))continue;
          const finalVaseOnSideboard=levelIndex===0&&raw.x===2184;
          if(kind==='room'&&!finalVaseOnSideboard&&furniture.some(item=>rects(expandRect(v,8),{x:item.x,y:item.y,w:item.w,h:FLOOR-item.y})))continue;
          if(visualPass===0&&raised.some(p=>rects(v,p)))continue;
          if(placed.some(p=>rects(expandRect(v,12),hazardVisualBounds(p,kind))))continue;
          if(goal&&rects(expandRect(v,12),{x:goal-72,y:314,w:144,h:156}))continue;
          chosen=h;break;
        }
      }
      if(chosen)placed.push(chosen);
    }
    return placed;
  }
  function placeCoinsSafely(source,platforms,hazards,enemies,kind,goal){
    const placed=[],obstacles=hazards.map(h=>hazardVisualBounds(h,kind));
    for(let i=0;i<source.length;i++){
      const [originalX,rawY]=source[i],y=snapGridY(rawY),r=12;
      const boxAt=x=>({x:x-r,y:y-r,w:r*2,h:r*2}),xs=[];
      for(const p of platforms.filter(p=>p.y>=y+r&&p.y-(y+r)<=84)){
        for(let x=ceilGridX(p.x+12);x<=floorGridX(p.x+p.w-12);x+=WORLD_GRID)xs.push(x);
      }
      const candidates=[...new Set(xs)].sort((a,b)=>Math.abs(a-snapGridX(originalX))-Math.abs(b-snapGridX(originalX)));
      let chosen=null;
      for(const x of candidates){
        const b=boxAt(x);
        if(platforms.some(p=>rects(b,p))||obstacles.some(o=>rects(b,o)))continue;
        if(placed.some(c=>rects(b,boxAt(c.x)))||enemies.some(e=>rects(b,enemyPlacementBounds(e))))continue;
        if(goal&&rects(b,{x:goal-72,y:314,w:144,h:156}))continue;
        chosen=x;break;
      }
      if(chosen===null){
        const max=Math.max(...platforms.map(p=>p.x+p.w))-r;
        for(let x=12;x<=max;x+=WORLD_GRID){
          const b=boxAt(x);
          if(platforms.some(p=>rects(b,p))||obstacles.some(o=>rects(b,o)))continue;
          if(placed.some(c=>rects(b,boxAt(c.x)))||enemies.some(e=>rects(b,enemyPlacementBounds(e))))continue;
          if(goal&&rects(b,{x:goal-72,y:314,w:144,h:156}))continue;
          chosen=x;break;
        }
      }
      if(chosen!==null)placed.push({x:chosen,y,r,collected:false,phase:i*.7});
    }
    return placed;
  }

    function makeLevel(index){
    const src=LEVELS[index],settings=DIFFICULTIES[difficultyId]||DIFFICULTIES.medium;
    const platforms=src.platforms.map(gridRect),floors=src.platforms.filter(p=>p.y===FLOOR).map(p=>platforms[src.platforms.indexOf(p)]).sort((a,b)=>a.x-b.x);
    for(let i=0;i<floors.length-1;i++){
      const left=floors[i],right=floors[i+1],adjust=settings.gapDelta/2;
      left.w=Math.max(96,snapGridSize(left.w-adjust));right.x=snapGridX(right.x+adjust);
    }
    const layout=(src.hazardsByDifficulty&&src.hazardsByDifficulty[difficultyId])||src.hazards,goal=snapGridX(src.goal);
    // Reserve obstacle lanes first. Room hazards begin as shelf vases; only their final shard field is damaging.
    const hazards=placeHazardsSafely(layout,src.kind,platforms,goal,settings,src.furniture||[]).map((h,i)=>src.kind==='room'?{...h,vaseId:i,vaseState:'shelf',vaseY:240,vaseVy:0,vaseAngle:0,breakTimer:0}:h);
    const count=src.kind==='city'
      ?Math.min(src.enemies.length,Math.max(2,Math.round(src.enemies.length*Math.min(settings.enemyMultiplier,1))))
      :Math.max(1,Math.round(src.enemies.length*settings.enemyMultiplier));
    const enemies=[];
    for(let i=0;i<count;i++){
      const base=src.enemies[i%src.enemies.length],layer=Math.floor(i/src.enemies.length),type=base.type;
      const dims={dust:[60,48],mouse:[36,24],spider:[36,36],goose:[36,36],bee:[36,24],crowd:[96,60],carriage:[132,72],clerk:[36,36],cab:[48,36]}[type]||[36,36];
      const w=snapGridSize(base.w||dims[0]),h=snapGridSize(base.h||dims[1]);
      const y=snapGridY(type==='bee'?386-layer*72:type==='dust'?(base.y??252):type==='spider'?(base.ceilingY??74)+36:FLOOR-h);
      const target=snapGridX(layer===0?base.x:base.x+layer*144);
      const rawRadius=type==='spider'?0:Math.max(12,Math.min(48,(Number(base.max??base.min??base.x)-Number(base.min??base.x)-w)/2));
      const densityLimitedRadius=settings.enemyMultiplier>1.2?Math.min(rawRadius,12):rawRadius;
      const radius=type==='spider'?0:snapGridSize(densityLimitedRadius),candidates=[];
      for(const f of floors)for(let x=ceilGridX(f.x+24);x<=floorGridX(f.x+f.w-w-24);x+=WORLD_GRID){
        if(x<180||Math.abs(x+w/2-goal)<144)continue;
        const patrolMin=Math.max(f.x+24,snapGridX(x-radius));
        const patrolMax=Math.min(f.x+f.w-w-24,snapGridX(x+radius));
        const candidate={...base,x,y,w,h,type,patrolMin,patrolMax,baseY:y,ceilingY:snapGridY(base.ceilingY??74),hangLength:snapGridSize(base.hangLength??156),flyAmplitude:snapGridSize(base.flyAmplitude??36)};
        const bounds=enemyPlacementBounds(candidate);
        if(platforms.some(p=>p.y!==FLOOR&&rects(expandRect(enemyVisualBounds(candidate),12),p)))continue;
        if(index===0&&rects(expandRect(bounds,12),{x:48,y:350,w:72,h:120}))continue;
        if(src.kind==='room'&&index===0&&rects(expandRect(bounds,12),{x:36,y:326,w:216,h:144}))continue;
        // В комнате противники не размещаются внутри крупной мебели: силуэт и коллизия остаются в свободном игровом коридоре.
        if(src.kind==='room'&&(src.furniture||[]).some(item=>rects(expandRect(bounds,12),{x:item.x,y:item.y,w:item.w,h:FLOOR-item.y})))continue;
        if(hazards.some(hz=>rects(expandRect(bounds,12),hazardVisualBounds(hz,src.kind))))continue;
        if(enemies.some(e=>rects(expandRect(bounds,12),enemyPlacementBounds(e))))continue;
        candidates.push({x,f,patrolMin,patrolMax});
      }
      candidates.sort((a,b)=>Math.abs(a.x-target)-Math.abs(b.x-target));
      const c=candidates[0];if(!c)continue;
      const scale=src.kind==='city'?Math.max(.85,1+(settings.enemyMultiplier-.85)*.35):1;
      enemies.push({...base,x:c.x,y,w,h,speed:(base.speed||0)*scale,dir:i%2?-1:1,alive:true,phase:i*1.7,homeX:c.x,patrolMin:c.patrolMin,patrolMax:c.patrolMax,baseY:y,ceilingY:snapGridY(base.ceilingY??74),hangLength:snapGridSize(base.hangLength??156),flyAmplitude:snapGridSize(base.flyAmplitude??36)});
    }
    if(index===0&&src.blanketLesson){
      // Игровая сценка-переосмысление визитов из первой части романа.
      // Тарантьев, Волков и Судьбинский не сражаются в книге: здесь их напор
      // условно превращён в комический парад гостей, чтобы обучить укрытию.
      for(const [i,visitor] of src.blanketLesson.visitors.entries()){
        const w=48,h=72,x=snapGridX(visitor.x);
        enemies.push({...visitor,type:'visitor',x,y:FLOOR-h,w,h,speed:visitor.speed,dir:-1,alive:false,spawned:false,
          phase:i*1.35,anim:0,homeX:x,patrolMin:snapGridX(visitor.min),patrolMax:snapGridX(visitor.max),
          baseY:FLOOR-h,tutorialVisitor:true,falling:false,vy:0,fellIntoPit:false});
      }
    }
    const coins=placeCoinsSafely(src.coins,platforms,hazards,enemies,src.kind,goal);
    const boss=index===LEVELS.length-1?createFinalBoss():null;if(boss)boss.triggerX=goal;
    const zakhar=src.zakhar?{...src.zakhar,dir:1,anim:0,dialogueIndex:0,wasNear:false}:null;
    const furniture=(src.furniture||[]).map(item=>({...item}));
    return {...src,width:snapGridX(src.width),goal,platforms,coins,enemies,hazards,boss,zakhar,furniture,blanketLesson:src.blanketLesson?{...src.blanketLesson,started:false,completed:false,visitors:src.blanketLesson.visitors.map(visitor=>({...visitor}))}:null,tasks:(src.tasks||[]).map(task=>({...task,done:false}))};
  }

    function resetPlayer() {
    player = {x:55,y:FLOOR-STAND_H,w:38,h:STAND_H,vx:0,vy:0,grounded:true,face:1,crouching:false,invuln:0,bossRecoilT:0,runDust:0,anim:0,collectAnim:0,hurtAnim:0,safeX:55,
      blanketActive:false,blanketUnlocked:levelIndex>0,blanketHits:0,blanketCooldown:0,blanketMustRelease:false,blanketBreakAnim:0,blanketContacts:new Map(),blanketAnchorX:null};
  }

  function startGame() {
    // Начало прохождения остаётся в первом игровом мире, без смены экрана.
    difficultyId = DIFFICULTIES[difficultySelect.value] ? difficultySelect.value : 'medium';
    clearProgress(); stopMusic(); endingSleepState=null;
    levelIndex=0; lives=DIFFICULTIES[difficultyId].startingLives; totalCoins=0; levelCoins=0; bonusLives=0; blanketCharges=0; pendingShop=false; enemyStomps=0; elapsed=0; progressSaveTimer=0; camera=0; particles=[]; storyDialogue=''; storyDialogueTimer=0; storyDialogueDuration=0; characterSpeech=null;
    level=makeLevel(levelIndex); resetPlayer(); mode='playing'; hideOverlay();
    player.x=72;player.safeX=72;
    keys.clear();jumpQueued=false;
    wakeState={time:0,duration:1.75,sleepDuration:1.55};
  }

  function getMaxLives() {
    return (DIFFICULTIES[difficultyId] || DIFFICULTIES.medium).startingLives + bonusLives;
  }

  const SHOP_PRICES = { extraLife: 24, restoreLife: 18, blanketCharge: 8 };
  function renderShop() {
    const settings = DIFFICULTIES[difficultyId] || DIFFICULTIES.medium;
    const maxLives = getMaxLives();
    const items = [];
    if (!settings.restoreLivesOnLevel && lives < maxLives) items.push({id:'restoreLife',title:'Вернуть одну жизнь',description:'Восстанавливает одну потерянную жизнь. Не превышает ваш максимум.',price:SHOP_PRICES.restoreLife});
    if (bonusLives < 2) items.push({id:'extraLife',title:'Увеличить запас жизней',description:'Навсегда добавляет одну ячейку и сразу даёт одну жизнь. Максимум — две покупки за прохождение.',price:SHOP_PRICES.extraLife});
    if (blanketCharges < 3) items.push({id:'blanketCharge',title:'Экстренный заряд одеяла',description:'Позволяет один раз включить одеяло во время 10-секундной перезарядки. Запас — до трёх зарядов.',price:SHOP_PRICES.blanketCharge});
    const itemsHtml = items.length ? items.map(item => `<article class="shop-item"><div class="shop-item-copy"><strong>${item.title}</strong><span>${item.description}</span></div><button class="shop-buy" type="button" data-shop-item="${item.id}" ${totalCoins < item.price ? 'disabled' : ''}>${item.price} монет · Купить</button></article>`).join('') : '<p class="shop-empty">Все доступные улучшения уже приобретены или сейчас не требуются.</p>';
    shopPanel.innerHTML = `<div class="shop-status"><span>Монеты: <strong>${totalCoins}</strong></span><span>Жизни: <strong>${lives}/${maxLives}</strong></span><span>Заряды одеяла: <strong>${blanketCharges}/3</strong></span></div><div class="shop-items">${itemsHtml}</div><p class="shop-footnote">Неизрасходованные монеты и купленные заряды сохраняются между главами.</p>`;
  }
  function buyShopItem(id) {
    const settings = DIFFICULTIES[difficultyId] || DIFFICULTIES.medium;
    if (id === 'restoreLife' && !settings.restoreLivesOnLevel && lives < getMaxLives() && totalCoins >= SHOP_PRICES.restoreLife) {
      totalCoins -= SHOP_PRICES.restoreLife; lives++; playSound('coin'); showToast('Захар нехотя выдал припасы. +1 жизнь.',1.8);
    } else if (id === 'extraLife' && bonusLives < 2 && totalCoins >= SHOP_PRICES.extraLife) {
      totalCoins -= SHOP_PRICES.extraLife; bonusLives++; lives = Math.min(getMaxLives(), lives + 1); playSound('coin'); showToast('Запас сил увеличен: теперь максимум '+getMaxLives()+' жизней.',2);
    } else if (id === 'blanketCharge' && blanketCharges < 3 && totalCoins >= SHOP_PRICES.blanketCharge) {
      totalCoins -= SHOP_PRICES.blanketCharge; blanketCharges++; playSound('coin'); showToast('Получен экстренный заряд одеяла.',1.8);
    }
    renderShop(); saveProgress();
  }
  shopPanel.addEventListener('click', event => {
    const button = event.target.closest('[data-shop-item]');
    if (button && !button.disabled) buyShopItem(button.dataset.shopItem);
  });

  function openChapterShop(chapterStory) {
    pendingShop = true; pendingBossShop = false; mode = 'shop';
    showOverlay('Глава пройдена · лавка Захара', '', chapterStory, 'Продолжить путешествие', '', nextLevel);
    modal.classList.add('chapter-shop');
    shopPanel.hidden = false;
    renderShop();
    saveProgress();
  }

  function startBossFightFromShop() {
    pendingShop = false;
    pendingBossShop = false;
    mode = 'playing';
    hideOverlay();
    if (level && level.boss && player) beginBossArena(level.boss, player);
    saveProgress();
    startMusic(true);
  }

  function openBossPreparationShop() {
    pendingShop = true;
    pendingBossShop = true;
    mode = 'shop';
    showOverlay(
      'Перед финальным испытанием · лавка Захара',
      '',
      'Впереди последнее испытание.',
      'Начать бой',
      '',
      startBossFightFromShop
    );
    modal.classList.add('chapter-shop');
    shopPanel.hidden = false;
    renderShop();
    saveProgress();
  }

  function nextLevel() {
    pendingShop = false;
    pendingBossShop = false;
    wakeState=null;
    endingSleepState=null;
    characterSpeech=null;
    levelIndex++;
    if (levelIndex >= LEVELS.length) { mode='won'; showEnd(true); return; }
    if (DIFFICULTIES[difficultyId].restoreLivesOnLevel) lives=getMaxLives();
    level=makeLevel(levelIndex); levelCoins=0; camera=0; resetPlayer(); mode='playing'; hideOverlay();
    saveProgress(); playSound('level'); startMusic(true);
    showStoryDialogue(levelIndex===1
      ? 'Обломовка! Здесь прошло моё детство. Каждая дорожка хранит знакомые воспоминания.'
      : 'Выборгская сторона шумит мастерскими и экипажами. Неужели и здесь нет места простой человеческой жизни?');
  }

  function showOverlay(kicker,title,text,button,note,action,showDifficulty=false) {
    modal.classList.remove('book-menu');
    modalKicker.textContent=kicker; modalTitle.textContent=title; modalText.textContent=text;
    mainAction.textContent=button; modalNote.textContent=note||''; modalNote.hidden = !note;
    difficultyPicker.hidden = !showDifficulty;
    shopPanel.hidden = true;
    modal.classList.remove('chapter-shop');
    resultSavePanel.hidden = true;
    leaderboardPanel.hidden = true;
    victoryArtwork.hidden = true;
    victoryCaption.hidden = true;
    modal.classList.remove('victory-screen');
    configureModalActions([]);
    mainAction.onclick=action; overlay.classList.remove('hidden');
  }
  function hideOverlay(){overlay.classList.add('hidden');}

  function configureModalActions(actions) {
    const buttons = [secondaryActionOne, secondaryActionTwo];
    buttons.forEach((button,index) => {
      const item = actions[index];
      button.hidden = !item;
      button.onclick = item ? item.action : null;
      if (item) button.textContent = item.label;
    });
    modalExtraActions.hidden = !actions.length;
  }

  function showMainMenu() {
    wakeState=null;
    endingSleepState=null;
    // Не прерываем фоновую тему при переходе из таблицы рекордов обратно в меню.
    if (mode !== 'menu') stopMusic();
    keys.clear();
    jumpQueued = false;
    mode = 'menu';
    const saved = readSave();
    if (saved) {
      difficultyId = DIFFICULTIES[saved.difficultyId] ? saved.difficultyId : 'medium';
      difficultySelect.value = difficultyId;
      updateDifficultyDescription();
      const savedLevelName = LEVELS[saved.levelIndex].name;
      showOverlay('Главное меню','С возвращением, Илья Ильич!','Сохранённый прогресс находится на главе «'+savedLevelName+'». Продолжите путешествие или начните новую попытку.','Продолжить игру','Выберите сложность для новой игры; продолжение использует сохранённый режим.',resumeGame,true);
      configureModalActions([{label:'Начать новую игру',action:startGame},{label:'Таблица рекордов',action:showLeaderboard}]);
    } else {
      showOverlay('Главное меню','Пора просыпаться, Илья Ильич!','Путь начинается в комнате на Гороховой. Помогите Илье Ильичу пройти три мира, собрать монеты и победить Великую Обломовщину, чтобы окончательно проснуться.','Начать путешествие','',startGame,true);
      configureModalActions([{label:'Таблица рекордов',action:showLeaderboard}]);
    }
    modal.classList.add('book-menu');
    // Сохраняем текущую музыкальную последовательность, если меню уже открыто.
    startMenuMusic(false);
  }

  const LEADERBOARD_DB_NAME = 'oblomov_platformer_storage_v1';
  const LEADERBOARD_DB_STORE = 'records';
  const SESSION_LEADERBOARD_KEY = 'oblomov_platformer_leaderboard_session_v1';
  let leaderboardDbPromise = null;
  let leaderboardMemoryCache = null;

  function normalizeLeaderboardRecords(records) {
    if (!Array.isArray(records)) return [];
    return records.filter(record =>
      record && typeof record.name === 'string' &&
      Number.isFinite(Number(record.score))
    );
  }

  function sortLeaderboardRecords(records) {
    return normalizeLeaderboardRecords(records).sort((a,b) =>
      Number(b.score)-Number(a.score) ||
      Number(a.timeSeconds||0)-Number(b.timeSeconds||0) ||
      Number(b.coins||0)-Number(a.coins||0)
    ).slice(0,100);
  }

  function mergeLeaderboardRecords(...lists) {
    const seen = new Set();
    const merged = [];
    for (const list of lists) {
      for (const record of normalizeLeaderboardRecords(list)) {
        const identity = record.createdAt
          ? String(record.createdAt)+'|'+record.name+'|'+record.score
          : [record.name,record.score,record.timeSeconds||0,record.coins||0,record.difficulty||''].join('|');
        if (seen.has(identity)) continue;
        seen.add(identity);
        merged.push(record);
      }
    }
    return sortLeaderboardRecords(merged);
  }

  function openLeaderboardDatabase() {
    if (leaderboardDbPromise) return leaderboardDbPromise;
    leaderboardDbPromise = new Promise((resolve,reject) => {
      let request;
      try {
        if (!window.indexedDB) throw new Error('IndexedDB недоступна в этом браузере или режиме просмотра.');
        request = window.indexedDB.open(LEADERBOARD_DB_NAME,1);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(LEADERBOARD_DB_STORE)) {
          database.createObjectStore(LEADERBOARD_DB_STORE);
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error('Не удалось открыть IndexedDB.'));
      request.onblocked = () => reject(new Error('Открытие IndexedDB заблокировано другой вкладкой.'));
    });
    return leaderboardDbPromise;
  }

  async function readIndexedLeaderboardRecords() {
    const database = await openLeaderboardDatabase();
    return new Promise((resolve,reject) => {
      let transaction;
      try {
        transaction = database.transaction(LEADERBOARD_DB_STORE,'readonly');
        const request = transaction.objectStore(LEADERBOARD_DB_STORE).get('top-records');
        request.onsuccess = () => resolve(normalizeLeaderboardRecords(request.result));
        request.onerror = () => reject(request.error || new Error('Не удалось прочитать IndexedDB.'));
        transaction.onabort = () => reject(transaction.error || new Error('Чтение IndexedDB прервано.'));
      } catch (error) { reject(error); }
    });
  }

  async function writeIndexedLeaderboardRecords(records) {
    const database = await openLeaderboardDatabase();
    return new Promise((resolve,reject) => {
      let transaction;
      try {
        transaction = database.transaction(LEADERBOARD_DB_STORE,'readwrite');
        transaction.objectStore(LEADERBOARD_DB_STORE).put(sortLeaderboardRecords(records),'top-records');
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error || new Error('Не удалось записать IndexedDB.'));
        transaction.onabort = () => reject(transaction.error || new Error('Запись IndexedDB прервана.'));
      } catch (error) { reject(error); }
    });
  }

  async function loadLeaderboardRecords() {
    let localRecords = [];
    try {
      const saved = window.localStorage.getItem(LEADERBOARD_KEY);
      localRecords = normalizeLeaderboardRecords(saved ? JSON.parse(saved) : []);
    } catch (_) {
      // В некоторых браузерных контекстах localStorage недоступен.
    }

    let sessionRecords = [];
    try {
      const saved = window.sessionStorage.getItem(SESSION_LEADERBOARD_KEY);
      sessionRecords = normalizeLeaderboardRecords(saved ? JSON.parse(saved) : []);
    } catch (_) {
      // sessionStorage может быть запрещён вместе с localStorage.
    }

    let indexedRecords = [];
    try { indexedRecords = await readIndexedLeaderboardRecords(); }
    catch (_) { /* IndexedDB может быть недоступна в opaque-origin/sandbox. */ }

    leaderboardMemoryCache = mergeLeaderboardRecords(
      localRecords,sessionRecords,indexedRecords,leaderboardMemoryCache||[]
    );
    return leaderboardMemoryCache.slice();
  }

  async function persistLeaderboardRecords(records) {
    const sortedRecords = sortLeaderboardRecords(records);
    let localStorageError = null;
    try {
      window.localStorage.setItem(LEADERBOARD_KEY,JSON.stringify(sortedRecords));
      leaderboardMemoryCache = sortedRecords;
      return {storage:'localStorage'};
    } catch (error) {
      localStorageError = error;
    }

    let sessionStorageError = null;
    try {
      window.sessionStorage.setItem(SESSION_LEADERBOARD_KEY,JSON.stringify(sortedRecords));
      leaderboardMemoryCache = sortedRecords;
      return {storage:'sessionStorage'};
    } catch (error) {
      sessionStorageError = error;
    }

    try {
      await writeIndexedLeaderboardRecords(sortedRecords);
      leaderboardMemoryCache = sortedRecords;
      return {storage:'IndexedDB'};
    } catch (indexedError) {
      // Даже когда браузер запрещает любое хранилище, запись остаётся
      // доступна в таблице рекордов до перезагрузки/закрытия этой страницы.
      leaderboardMemoryCache = sortedRecords;
      return {
        storage:'memory',
        error:'localStorage: '+(localStorageError && (localStorageError.name+': '+localStorageError.message) || 'ошибка записи')+
          '; sessionStorage: '+(sessionStorageError && (sessionStorageError.name+': '+sessionStorageError.message) || 'ошибка записи')+
          '; IndexedDB: '+(indexedError && (indexedError.name+': '+indexedError.message) || 'ошибка записи')
      };
    }
  }

  function formatRunTime(seconds) {
    const total=Math.max(0,Math.floor(Number(seconds)||0));
    const hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),secs=total%60;
    const mm=String(minutes).padStart(2,'0'),ss=String(secs).padStart(2,'0');
    return hours?hours+':'+mm+':'+ss:mm+':'+ss;
  }

  function calculateRunScore() {
    const timeBonus=Math.max(0,3600-Math.floor(elapsed)*6);
    return 1000 + totalCoins*100 + enemyStomps*50 + lives*250 + timeBonus;
  }

  async function renderLeaderboard() {
    leaderboardBody.textContent='';
    const records=(await loadLeaderboardRecords()).slice(0,20);
    for(let index=0;index<20;index++){
      const record=records[index];
      const row=document.createElement('tr');
      if(!record)row.className='leaderboard-placeholder';
      const difficultyLabel=record
        ? (record.difficultyName || DIFFICULTIES[record.difficulty || record.difficultyId]?.name || '—')
        : '';
      const values=record
        ? [String(index+1),record.name,Number(record.score).toLocaleString('ru-RU'),String(Number(record.coins)||0),formatRunTime(record.timeSeconds),difficultyLabel]
        : [String(index+1),'','','','',''];
      values.forEach(value=>{
        const cell=document.createElement('td');
        cell.textContent=value;
        row.appendChild(cell);
      });
      leaderboardBody.appendChild(row);
    }
  }

  function showLeaderboard() {
    // При переходе между экраном меню и таблицей оставляем таймер и текущую долю музыки.
    if (mode !== 'menu') stopMusic();
    mode='menu';
    keys.clear();jumpQueued=false;
    renderLeaderboard().catch(error=>showToast('Не удалось открыть таблицу рекордов: '+error.message,3));
    showOverlay('Лучшие прохождения','Таблица рекордов','Результаты отсортированы по очкам; при равенстве выше место у более быстрого прохождения.','Главное меню','Очки: победа + монеты + прыжки на противниках + оставшиеся жизни + бонус за время.',showMainMenu);
    leaderboardPanel.hidden=false;
    modal.classList.add('book-menu');
    startMenuMusic(false);
  }

  async function saveRunResult() {
    const name=playerNameInput.value.trim().replace(/\s+/g,' ');
    if(name.length<2||name.length>20||!/^[\p{L}\p{N} ._'-]{2,20}$/u.test(name)){
      resultSaveStatus.textContent='Введите имя длиной от 2 до 20 символов.';
      resultSaveStatus.classList.add('error');
      playerNameInput.focus();
      return;
    }
    saveResultButton.disabled=true;
    saveResultButton.textContent='Сохранение…';
    resultSaveStatus.textContent='';
    resultSaveStatus.classList.remove('error');

    const timeSeconds=Math.round(elapsed);
    const timeBonus=Math.max(0,3600-Math.floor(elapsed)*6);
    const score=calculateRunScore();
    const record={
      name,score,coins:totalCoins,enemyStomps,lives,timeSeconds,
      difficulty:difficultyId,
      difficultyName:(DIFFICULTIES[difficultyId] || DIFFICULTIES.medium).name,
      createdAt:Date.now(),timeBonus
    };
    try {
      const records=await loadLeaderboardRecords();
      records.push(record);
      const sortedRecords=sortLeaderboardRecords(records);
      const saveResult=await persistLeaderboardRecords(sortedRecords);
      const position=sortedRecords.findIndex(item=>item===record)+1;
      if(saveResult.storage==='localStorage'){
        resultSaveStatus.textContent=position<=20?'Результат сохранён — место в таблице: '+position+'.':'Результат сохранён. Пока он за пределами первой двадцатки.';
        saveResultButton.textContent='Сохранено';
      }else if(saveResult.storage==='sessionStorage'){
        resultSaveStatus.textContent=position<=20
          ? 'Результат сохранён в текущей сессии — место в таблице: '+position+'. Он останется после обновления страницы, пока открыта эта вкладка.'
          : 'Результат сохранён в текущей сессии. Он останется после обновления страницы, пока открыта эта вкладка.';
        saveResultButton.textContent='Сохранено в сессии';
      }else if(saveResult.storage==='IndexedDB'){
        resultSaveStatus.textContent=position<=20
          ? 'Результат сохранён в резервном хранилище — место в таблице: '+position+'.'
          : 'Результат сохранён в резервном хранилище.';
        saveResultButton.textContent='Сохранено';
      }else{
        resultSaveStatus.textContent='Результат сохранён в памяти этой страницы и доступен в таблице рекордов до её перезагрузки или закрытия. Для сохранения между запусками откройте игру через http://localhost:8000 или HTTPS. Браузер заблокировал постоянное и сессионное хранилища.';
        saveResultButton.textContent='Сохранено в сессии';
      }
      // Все четыре режима здесь означают, что рекорд уже доступен таблице:
      // localStorage, sessionStorage, IndexedDB или память текущей страницы.
      resultSaveStatus.classList.remove('error');
      saveResultButton.disabled=true;
    } catch (error) {
      resultSaveStatus.textContent='Не удалось сохранить рекорд. Ошибка: '+(error && error.message ? error.message : String(error));
      resultSaveStatus.classList.add('error');
      saveResultButton.disabled=false;
      saveResultButton.textContent='Повторить сохранение';
    }
  }

  function showEnd(win) {
    if (win) {
      clearProgress(); stopMusic(); playSound('win');
      const score=calculateRunScore();
      showOverlay('Финал путешествия','Илья Ильич наконец проснулся!',
        'Вы победили Великую Обломовщину! Собрано монет: '+totalCoins+'. Побеждено противников прыжком: '+enemyStomps+'. Время: '+formatRunTime(elapsed)+'. Предварительный результат: '+score+' очков.',
        'Сыграть ещё раз','',startGame);
      configureModalActions([{label:'Главное меню',action:showMainMenu}]);
      modal.classList.add('victory-screen');
      victoryArtwork.hidden=false;
      victoryCaption.hidden=false;
      playerNameInput.value='';
      saveResultButton.disabled=false;
      saveResultButton.textContent='Сохранить результат';
      resultSaveStatus.textContent='';
      resultSaveStatus.classList.remove('error');
      resultScorePreview.textContent='Сложность: '+(DIFFICULTIES[difficultyId]||DIFFICULTIES.medium).name+' · Время: '+formatRunTime(elapsed)+' · Монеты: '+totalCoins+' · Очки: '+score;
      resultSavePanel.hidden=false;
    } else {
      playSound('lose');
      stopMusic();
      clearProgress();
      showOverlay('Путешествие окончено','Одеяло оказалось сильнее…','Все жизни потрачены. Путешествие окончено: новая попытка начнётся с первого уровня. За это прохождение собрано монет: '+totalCoins+'.','Начать заново','Поражение · Прогресс прохождения сброшен',startGame);
      configureModalActions([{label:'Главное меню',action:showMainMenu}]);
    }
  }

  function showStoryDialogue(message,duration=5.8){
    storyDialogue=message;
    storyDialogueTimer=duration;
    storyDialogueDuration=duration;
  }
  function showCharacterSpeech(speaker,message,duration=4.8){
    characterSpeech={speaker,message,time:0,duration};
  }
  // Обломов реагирует на визит именно в момент появления гостей.
  const ROOM_GUESTS_ARRIVAL_LINE='Опять визиты… То Волков, то Судьбинский, а теперь, верно, Тарантьев пожалует. Неужели нельзя хоть немного покоя?';
  function showToast(message,duration=1.4){toast=message;toastTimer=duration;}

  // Контекстные задания: воспоминания Обломовки и физические преграды городского двора.
  function taskRequirementsMet(task){
    return !task.requires||task.requires.every(id=>level.tasks.some(item=>item.id===id&&item.done));
  }
  // Одна и та же мировая зона используется и для подсказки, и для фактического нажатия F.
  function isTaskNearPlayer(task,p){
    if(!p||!p.grounded)return false;
    const horizontalDistance=Math.abs((p.x+p.w/2)-task.x);
    const verticalDistance=Math.abs((p.y+p.h)-Number(task.platformY??FLOOR));
    return horizontalDistance<=(task.radius||72)&&verticalDistance<=30;
  }
  function updateWorldTasks(p){
    if(!level?.tasks?.length||!keys.has('KeyF')||!p.grounded)return;
    let selected=null,best=Infinity;
    for(const task of level.tasks){
      if(task.done||!taskRequirementsMet(task))continue;
      const distance=Math.abs((p.x+p.w/2)-task.x);
      if(isTaskNearPlayer(task,p)&&distance<best){selected=task;best=distance;}
    }
    if(!selected)return;
    selected.done=true;
    const reward=Math.max(0,Number(selected.reward??1)||0);
    totalCoins+=reward;levelCoins+=reward;
    playSound('coin');
    showToast(selected.doneText||'Дело выполнено. +'+reward+' монета.',2.6);
    keys.delete('KeyF');
    saveProgress();
  }
  function updateCityTasks(p){if(level?.kind==='city')updateWorldTasks(p);}
  function updateGardenTasks(p){if(level?.kind==='garden')updateWorldTasks(p);}
  function wrapCanvasText(context,text,maxWidth){
    const words=String(text??'').trim().split(/\s+/).filter(Boolean);
    const lines=[];
    let line='';
    for(const word of words){
      const candidate=line?line+' '+word:word;
      if(line && context.measureText(candidate).width>maxWidth){
        lines.push(line);
        line=word;
      } else {
        line=candidate;
      }
    }
    if(line)lines.push(line);
    return lines.length?lines:[''];
  }
  function addParticles(x,y,color,count=8){
    for(let i=0;i<count;i++) particles.push({x,y,vx:(Math.random()-.5)*170,vy:-Math.random()*180,life:.55+Math.random()*.35,max:.9,color,size:2+Math.random()*4});
  }

  function isSafeRespawnX(x) {
    if (!level || !player) return false;
    if (level.boss && level.boss.active) {
      return x >= level.boss.arenaStartX + 18 && x <= level.boss.arenaEndX - player.w - 18;
    }
    const probe = {x, y:FLOOR-STAND_H, w:player.w, h:STAND_H};
    const supported = level.platforms.some(platform => platform.y===FLOOR &&
      probe.x >= platform.x+18 && probe.x+probe.w <= platform.x+platform.w-18);
    if (!supported) return false;
    const nearHazard = level.hazards.some(hazard =>
      probe.x+probe.w > hazard.x-42 && probe.x < hazard.x+hazard.w+42);
    if (nearHazard) return false;
    const nearEnemy = level.enemies.some(enemy => enemy.alive &&
      Math.abs((enemy.x+enemy.w/2)-(probe.x+probe.w/2)) < (enemy.w+probe.w)/2+58 &&
      Math.abs((enemy.y+enemy.h)-(FLOOR)) < 65);
    return !nearEnemy;
  }

  function findSafeRespawnX() {
    // На босс-арене всегда возвращаемся на свободную стартовую площадку.
    if (level && level.boss && level.boss.active) return level.boss.arenaStartX + 70;
    // Сначала ищем рядом с последней безопасной точкой, двигаясь назад от опасности.
    const start = Math.min(player.x-24, Number.isFinite(player.safeX) ? player.safeX : player.x-90);
    for (let x=start; x>=Math.max(0,start-760); x-=8) {
      if (isSafeRespawnX(x)) return x;
    }
    // Резервный поиск от начала главы: стартовая площадка всегда безопасна.
    for (let x=40; x<=Math.min(level.width-player.w, start+760); x+=8) {
      if (isSafeRespawnX(x)) return x;
    }
    return 40;
  }

  // Любое завершение активного укрытия запускает перезарядку.
  // Если клавиша всё ещё удерживается (например, после удара), для нового
  // включения сначала потребуется отпустить её и нажать снова.
  function finishBlanketActivation(p, sound = 'blanketUnwrap', requireRelease = false) {
    if (!p || !p.blanketActive) return false;
    p.blanketActive = false;
    p.blanketAnchorX = null;
    if (p.blanketCooldown <= 0) p.blanketCooldown = 10;
    p.blanketMustRelease = requireRelease || keys.has('KeyE');
    if (sound) playSound(sound);
    return true;
  }

  function damagePlayer(soundType='hit') {
    if (player.invuln>0 || mode!=='playing') return;
    lives--;
    if (player.blanketActive) finishBlanketActivation(player);
    player.blanketAnchorX = null;
    player.hurtAnim = .62;
    playSound(soundType);
    addParticles(player.x+player.w/2,player.y+player.h/2,'#d66e55',14);
    if (lives<=0) { mode='lost'; clearProgress(); showEnd(false); return; }

    const respawnX = findSafeRespawnX();
    if (player.blanketContacts) player.blanketContacts.clear();
    player.x=respawnX; player.y=FLOOR-STAND_H; player.h=STAND_H;
    player.vx=0; player.vy=0; player.grounded=true; player.crouching=false;
    player.safeX=respawnX; player.invuln=1.55;
    saveProgress();
    showToast('Осторожнее! Возвращаемся в безопасное место. Жизней: '+lives,1.9);
  }

  function rects(a,b){return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;}

  function updateBlanketAbility(dt, p) {
    if (!p) return;
    const held = keys.has('KeyE');
    if (!p.blanketUnlocked) {
      p.blanketActive=false;p.blanketHits=0;p.blanketCooldown=0;p.blanketMustRelease=held;p.blanketAnchorX=null;
      return;
    }
    if (p.blanketCooldown > 0 && held && !p.blanketMustRelease && blanketCharges > 0) {
      blanketCharges--;
      p.blanketCooldown = 0;
      playSound('blanketReady');
      showToast('Экстренный заряд использован. Одеяло готово!',1.5);
      saveProgress();
    }
    const previousCooldown = p.blanketCooldown || 0;
    if (p.blanketCooldown > 0) {
      p.blanketCooldown = Math.max(0, p.blanketCooldown - dt);
      if (previousCooldown > 0 && p.blanketCooldown === 0) {
        // Не активируем одеяло самопроизвольно, если E удерживается во время перезарядки.
        p.blanketMustRelease = held;
        playSound('blanketReady');
        showToast(p.blanketMustRelease ? 'Одеяло готово — отпустите E и нажмите снова' : 'Одеяло снова готово!', 1.4);
      }
    }
    p.blanketBreakAnim = Math.max(0, (p.blanketBreakAnim || 0) - dt);
    p.blanketFlash = Math.max(0, (p.blanketFlash || 0) - dt);

    if (!held) {
      const wasActive = finishBlanketActivation(p);
      if (wasActive) showToast('Одеяло сложено. Перезарядка — 10 секунд.', 1.8);
      p.blanketActive = false;
      p.blanketAnchorX = null;
      // Клавиша уже отпущена: после окончания перезарядки можно активировать снова.
      p.blanketMustRelease = false;
    } else if (p.blanketCooldown <= 0 && !p.blanketMustRelease) {
      if (!p.blanketActive) {
        p.blanketActive = true;
        p.blanketContacts.clear();
        // Запоминаем точную позицию активации: пока кокон закрыт, Обломов
        // не может ни ходить, ни прыгать, ни сдвигаться от внешних толчков.
        p.blanketAnchorX = p.x;
        p.vx = 0; p.vy = 0;
        playSound('blanketWrap');
        showToast('Обломов спрятался под одеяло и замер: ходить и прыгать нельзя', 1.8);
      }
    } else {
      p.blanketActive = false;
    }
  }

  // Один непрерывный проход одного противника считается одним касанием.
  // Повторный контакт засчитывается только после выхода из хитбокса и повторного входа.
  function handleBlanketContact(source, collisionBox) {
    const p = player;
    if (!p) return false;
    const previousContact = p.blanketContacts.get(source);
    if (previousContact) {
      // Пока источник продолжает контакт, обновляем отметку и не считаем
      // несколько кадров пересечения отдельными ударами.
      p.blanketContacts.set(source, {at:elapsed, box:{...collisionBox}});
      return true;
    }
    if (!p.blanketActive) return false;
    p.blanketContacts.set(source, {at:elapsed, box:{...collisionBox}});
    if (p.blanketHits < 2) {
      p.blanketHits++;
      p.blanketFlash = .32;
      playSound('blanketAbsorb');
      addParticles(p.x+p.w/2,p.y+p.h/2,'#d9c18a',9);
      if(source.tutorialVisitor){
        // Учебные гости не отскакивают: их движение продолжается сквозь кокон.
        source.passedBlanket=true;
        showToast(source.visitorName+' прошёл мимо — прямо к яме!',1.15);
      }else{
        showToast('Одеяло выдержало касание '+p.blanketHits+' / 3',1.05);
      }
      return true;
    }
    // Третье новое касание срывает укрытие: сам контакт не наносит урон
    // и не отнимает жизнь. Этот же проход монстра остаётся поглощённым.
    finishBlanketActivation(p, 'blanketBreak', true);
    p.blanketHits = 0;
    p.blanketBreakAnim = .72;
    addParticles(p.x+p.w/2,p.y+18,'#d9c18a',18);
    showToast('Одеяло сорвано! Перезарядка — 10 секунд. Жизнь сохранена.', 2.0);
    return true;
  }

  function clampValue(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function prepareBossRoll(boss, p) {
    const playerCenter = p.x + p.w / 2;
    const bossCenter = boss.x + boss.w / 2;
    boss.rollDirection = playerCenter < bossCenter ? -1 : 1;
    const overshoot = boss.rollDirection < 0 ? -82 : 82;
    const rawTarget = playerCenter - boss.w / 2 + overshoot;
    let target = clampValue(rawTarget, boss.minX, boss.maxX);
    // Если герой оказался совсем рядом, босс отходит к противоположной стороне,
    // чтобы следующий рывок действительно пересёк арену, а не закончился на месте.
    if (Math.abs(target - boss.x) < 190) {
      target = boss.rollDirection < 0 ? boss.minX : boss.maxX;
    }
    boss.rollTargetX = target;
    boss.rollState = 'windup';
    const windupByDifficulty = {easy:1.12, medium:.96, hard:.82, oblomov:.72};
    boss.rollStateTimer = (windupByDifficulty[difficultyId] || .96) / Math.max(.78, boss.speed);
    boss.rollWarningPulse = 0;
    playSound('bossRollWindup');
    showToast('Босс наводится! Следите за полосой и приготовьтесь перепрыгнуть рывок', 2.0);
  }

  function finishBossRoll(boss, hitPlayer, blockedByBlanket=false) {
    boss.rollState = 'stun';
    boss.rollStateTimer = hitPlayer ? .68 : .92;
    boss.rollCycles = (boss.rollCycles || 0) + 1;
    boss.rollImpactTimer = .55;
    boss.projectiles.length = 0;
    if (player && player.blanketContacts) player.blanketContacts.delete(boss);
    if (blockedByBlanket) playSound('blanketBossBlock');
    else playSound(hitPlayer ? 'bossRollHit' : 'bossRollStun');
    if (!hitPlayer) playSound('bossRollImpact');
    addParticles(boss.x + boss.w / 2, FLOOR - 28, hitPlayer ? '#d9b8a0' : '#dfc58e', hitPlayer ? 16 : 22);
    showToast(blockedByBlanket ? 'Одеяло выдержало таран — босс оглушён!' : hitPlayer ? 'Рывок задел Обломова! Босс теряет темп…' : 'Босс врезался и оглушён — приготовьтесь к следующему рывку', 1.65);
  }

  function setBossPhase(boss, phase) {
    const previousPhase = boss.phase;
    const changing = boss.fightStarted && previousPhase !== phase;
    // Снаряды предыдущей фазы не должны преследовать героя во время трансформации.
    boss.projectiles.length = 0;
    boss.phase = phase;
    boss.phaseTime = 0;
    boss.phaseTransition = changing ? {from:previousPhase,to:phase,elapsed:0,duration:1.28,style:phase===2?'roll':phase===3?'unfurl':'reset'} : null;

    // Убираем ступень предыдущего открытия. Новую поставим ниже, уже после
    // возврата босса в домашнюю позицию: иначе она оставалась там, где босс
    // закончил рывок во II фазе.
    if (level && level.boss === boss && level.boss.active) {
      level.platforms = level.platforms.filter(platform => !platform.bossStep);
    }

    if (changing) toastTimer = 0;
    if (phase === 1) {
      boss.x = boss.homeX;
      // Первый бросок (и первый бросок после возвращения из III фазы)
      // не должен попадать в стартовую неуязвимость героя. Во время анимации
      // перехода таймеры атак остановлены, а invuln продолжает уменьшаться,
      // поэтому учитываем защиту, которая останется к концу трансформации.
      const transitionTime = boss.phaseTransition ? boss.phaseTransition.duration : 0;
      const protectionAtFightResume = Math.max(0, (player.invuln || 0) - transitionTime);
      // Бросок запускается с небольшим запасом после окончания защиты,
      // чтобы снаряд успел долететь и стать опасным, а не «сгореть» на invuln.
      boss.attackTimer = Math.max(.82, protectionAtFightResume + .22);
      boss.firstFightStart = false;
      if (!changing) showToast('Фаза I: «Останься дома!» — уклоняйтесь от подушек на трёх высотах', 2.6);
    } else if (phase === 2) {
      boss.rollCycles = 0;
      boss.rollState = 'idle';
      boss.rollImpactTimer = .55;
      boss.x = boss.homeX;
      if (!changing) showToast('Фаза II: «Завтра всё успеешь!» — следите за прицелом и прыгайте через рывки', 2.8);
    } else {
      boss.x = boss.homeX;
      if (!changing) showToast('Фаза III: «Ещё пять минут!» — часы открыты! Используйте подушку-ступень', 3.1);
    }

    // Подушка-ступень привязана к постоянному месту босса на арене,
    // а не к его временной координате после рывка. Циферблат расположен
    // над правым краем подушки и остаётся достижимым прыжком.
    if (phase === 3 && level && level.boss === boss && boss.active) {
      const fixedStepX = boss.homeX + boss.w/2 - 220;
      level.platforms.push({
        x: fixedStepX, y: FLOOR - 58, w: 150, h: 18, bossStep: true
      });
      boss.stepAnchorX = fixedStepX;
    } else {
      boss.stepAnchorX = null;
    }

    if (phase === 2) prepareBossRoll(boss, player);

    if (changing) {
      playSound('bossTransition');
      playSound('bossPhase');
      if (phase === 2) playSound('bossRoll');
      if (phase === 3) playSound('bossClockOpen');
    }
  }

  function beginBossArena(boss, p) {
    if (boss.active) return;
    // Перед финальным боем восстанавливаем обычный запас жизней,
    // сохраняя все купленные расширения максимума. На «Обломовщине»
    // автоматического восстановления нет — действует правило режима.
    const arenaDifficulty=DIFFICULTIES[difficultyId]||DIFFICULTIES.medium;
    if(arenaDifficulty.restoreLivesOnLevel) lives=getMaxLives();
    boss.active = true;
    boss.fightStarted = false;
    boss.arenaTransition = 0;
    boss.projectiles = [];
    // Арена получает собственный непрерывный физический пол.
    level.platforms = [{
      x: boss.arenaStartX, y: FLOOR,
      w: boss.arenaEndX - boss.arenaStartX, h: 70, arenaFloor: true
    }];
    // На арене нет старых врагов и препятствий с Невского.
    level.hazards = [];
    level.enemies = [];
    level.coins = [];
    p.x = boss.arenaStartX + 70;
    p.y = FLOOR - STAND_H;
    p.h = STAND_H;
    p.vx = 0; p.vy = 0; p.grounded = true; p.crouching = false;
    if (p.blanketActive) p.blanketAnchorX=p.x;
    p.safeX = p.x;
    // Защита действует на вступление босса и первую атаку, чтобы герой
    // не терял жизнь от объекта, прилетевшего одновременно со сменой сцены.
    p.invuln = Math.max(p.invuln || 0, 4.6);
    camera = boss.arenaCameraX;
    showStoryDialogue('Великая Обломовщина… Так вот во что превратилась моя лень. Пора положить ей конец!',6.8);
    saveProgress();
  }

  function updateBoss(dt, p, previousBottom) {
    const boss = level.boss;
    if (!boss || boss.defeated) return;

    if (!boss.active && p.x + p.w >= boss.triggerX) {
      beginBossArena(boss, p);
      return;
    }
    if (!boss.active || !boss.fightStarted) return;

    // Во время превращения управление персонажем остаётся свободным,
    // но атаки следующей фазы не начинаются до окончания визуального перехода.
    if (boss.phaseTransition) {
      boss.phaseTransition.elapsed += dt;
      if (boss.phaseTransition.elapsed < boss.phaseTransition.duration) return;
      boss.phaseTransition = null;
    }

    boss.phaseTime += dt;
    if (boss.flash > 0) boss.flash = Math.max(0, boss.flash - dt);

    if (boss.phase === 1) {
      boss.attackTimer -= dt;
      if (boss.attackTimer <= 0) {
        // Босс прицеливается в текущую горизонтальную позицию героя.
        // Вертикальная высота выбирается по отдельной тактической дорожке:
        // низкая — перепрыгнуть, средняя — присесть, высокая — остаться на земле.
        const lanePattern = [0,1,2,1,0,2];
        const lanes = [
          {name:'низко', targetY:FLOOR-18, dodge:'прыжок'},
          {name:'середина', targetY:FLOOR-78, dodge:'приседание'},
          {name:'высоко', targetY:FLOOR-135, dodge:'остаться на земле'}
        ];
        const lane = lanes[lanePattern[boss.shotIndex % lanePattern.length]];
        boss.shotIndex++;
        const playerCenterX = p.x + p.w/2;
        const bossCenterX = boss.x + boss.w/2;
        const fromLeftSide = playerCenterX < bossCenterX;
        // Выстрел производится из ближайшей к Обломову стороны свернувшегося одеяла.
        const startX = fromLeftSide ? boss.x + 23 : boss.x + boss.w - 23;
        const startY = FLOOR - 137;
        const speed = 385 * boss.speed;
        const dx = playerCenterX - startX;
        const dy = lane.targetY - startY;
        const distance = Math.max(1, Math.hypot(dx,dy));
        const flightTime = distance / speed;
        const velocityX = dx / distance * speed;
        const velocityY = dy / distance * speed;
        boss.projectiles.push({
          x:startX-24, y:startY-16, w:48, h:32,
          vx:velocityX, vy:velocityY, spin:0, lane:lane.name, dodge:lane.dodge,
          targetX:playerCenterX, targetY:lane.targetY,
          ttl:Math.max(1.2,flightTime+1.15), wobble:Math.random()*Math.PI*2
        });
        playSound('bossThrow');
        boss.attackTimer = Math.max(.92, 1.58 / boss.speed);
      }
      // Не завершаем фазу раньше, чем первая отложенная подушка успеет
      // долететь до героя: на лёгком режиме у неё самая длинная траектория.
      if (boss.phaseTime >= 6.4) setBossPhase(boss, 2);
    } else if (boss.phase === 2) {
      // Фаза II — не фоновое катание, а серия прицельных таранов.
      // Босс фиксирует позицию героя, телеграфирует опасную полосу и несётся через неё.
      boss.rollStateTimer = Math.max(0, boss.rollStateTimer - dt);
      boss.rollWarningPulse = (boss.rollWarningPulse || 0) + dt * 7;
      boss.rollImpactTimer = Math.max(0, (boss.rollImpactTimer || 0) - dt);

      if (boss.rollState === 'windup') {
        if (boss.rollStateTimer <= 0) {
          boss.rollState = 'charge';
          boss.rollJumpCueShown = false;
          boss.dir = boss.rollDirection;
          playSound('bossRollCharge');
          showToast('ОН НЕСЁТСЯ! ПРЫГАЙТЕ ЧЕРЕЗ СВЁРНУТЫЙ КОВЁР!', 1.15);
        }
      } else if (boss.rollState === 'charge') {
        const distance = boss.rollTargetX - boss.x;
        const step = Math.sign(distance) * 760 * boss.speed * dt;
        const reachedTarget = Math.abs(distance) <= Math.abs(step) + 2;
        if (reachedTarget) boss.x = boss.rollTargetX;
        else boss.x += step;

        // Низкий хитбокс соответствует катящемуся рулону: перепрыгнуть его можно,
        // но приседание и пассивное ожидание в стороне не спасают от прицельного прохода.
        const gapToHero = boss.rollDirection < 0
          ? boss.x + 34 - (p.x + p.w)
          : p.x - (boss.x + boss.w - 34);
        const jumpCueDistance = 270 * boss.speed;
        if (!boss.rollJumpCueShown && gapToHero <= jumpCueDistance) {
          boss.rollJumpCueShown = true;
          playSound('bossRollCue');
          showToast('СЕЙЧАС! ПРЫГАЙТЕ ЧЕРЕЗ РЫВОК!', .95);
        }
        const rollHitbox = {x:boss.x+34, y:FLOOR-72, w:boss.w-68, h:72};
        if (p.invuln <= 0 && rects(p, rollHitbox)) {
          const blockedByBlanket = handleBlanketContact(boss, rollHitbox);
          if (blockedByBlanket) {
            finishBossRoll(boss, false, true);
          } else {
            damagePlayer('bossRollHit');
            if (mode !== 'playing') return;
            finishBossRoll(boss, true);
          }
        } else if (reachedTarget) {
          finishBossRoll(boss, false);
        }
      } else if (boss.rollState === 'stun') {
        if (boss.rollStateTimer <= 0) {
          if (boss.rollCycles >= 2) {
            setBossPhase(boss, 3);
          } else {
            // После оглушения босс перекатывается на другой край и готовит новый рывок.
            boss.rollState = 'reposition';
            boss.rollTargetX = boss.rollDirection < 0 ? boss.maxX : boss.minX;
            boss.rollStateTimer = 0;
            playSound('bossRoll');
          }
        }
      } else if (boss.rollState === 'reposition') {
        const distance = boss.rollTargetX - boss.x;
        const step = Math.sign(distance) * 610 * boss.speed * dt;
        if (Math.abs(distance) <= Math.abs(step) + 2) {
          boss.x = boss.rollTargetX;
          prepareBossRoll(boss, p);
        } else {
          boss.x += step;
          boss.dir = Math.sign(distance) || boss.dir;
        }
      }
    } else if (boss.phase === 3) {
      if (boss.phaseTime >= boss.openTime) setBossPhase(boss, 1);
    }

    // Часы проверяются первыми: попадание всегда важнее остальных столкновений.
    if (boss.phase === 3) {
      const clockRect = {x:boss.x + boss.w/2 - 88, y:boss.clockY, w:176, h:20};
      const landedOnClock = p.vy > 80 &&
        previousBottom <= clockRect.y + 13 && p.y + p.h >= clockRect.y &&
        p.x + p.w > clockRect.x && p.x < clockRect.x + clockRect.w;
      if (landedOnClock) {
        boss.hp--;
        boss.flash = .48;
        p.y = clockRect.y - p.h;
        p.vy = -480;
        p.grounded = false;
        p.invuln = Math.max(p.invuln || 0, 2.6);
        p.bossRecoilT = .7;
        playSound('bossHit');
        addParticles(boss.x+boss.w/2, clockRect.y, '#ffe18a', 24);
        if (boss.hp <= 0) {
          boss.hp = 0;
          boss.defeated = true;
          boss.projectiles = [];
          boss.phaseTransition = {from:3,to:4,elapsed:0,duration:.85};
          level.platforms = level.platforms.filter(platform => !platform.bossStep);
          addParticles(boss.x+boss.w/2, FLOOR-70, '#d8cbb1', 30);
          addParticles(boss.x+boss.w/2-30, FLOOR-90, '#b39b74', 18);
          playSound('win');
          showToast('Великая Обломовщина рассыпалась! Финальная дверь открыта!', 3.2);
          saveProgress();
        } else {
          showToast('Попадание! Осталось ударов: '+boss.hp, 1.9);
          setBossPhase(boss, 1);
        }
        return;
      }
    }

    // Все снаряды имеют индивидуальную траекторию по X и Y.
    for (const pillow of boss.projectiles) {
      pillow.x += pillow.vx * dt;
      pillow.y += pillow.vy * dt;
      pillow.spin += dt * (5.5 + Math.min(2,Math.abs(pillow.vy)/160));
      pillow.ttl -= dt;
    }
    boss.projectiles = boss.projectiles.filter(pillow => pillow.ttl > 0 && pillow.x + pillow.w > camera - 100 && pillow.x < camera + W + 100 && pillow.y < FLOOR+30 && pillow.y > -80);

    if (boss.phase !== 3) {
      for (let i=boss.projectiles.length-1; i>=0; i--) {
        const pillow = boss.projectiles[i];
        if (rects(p, pillow)) {
          boss.projectiles.splice(i,1);
          if (p.invuln <= 0) {
            if (!handleBlanketContact(pillow, pillow)) { damagePlayer('bossPillowHit'); return; }
          } else playSound('bossPillowHit');
          // Снаряд удалён после попадания: этот источник больше не должен считаться активным.
          p.blanketContacts.delete(pillow);
        }
      }
    } else {      boss.projectiles.length = 0;
    }

    // В первой фазе опасен корпус-одеяло. Во второй отдельный низкий хитбокс
    // активен только во время рывка. В третьей тело открыто для прыжка на часы.
    if (boss.phase === 1) {
      const bodyRect = {x:boss.x+20, y:boss.y+54, w:boss.w-40, h:boss.h-54};
      if (p.bossRecoilT <= 0 && p.vy >= 0 && rects(p, bodyRect)) {
        const absorbedOrAlreadyTouching = handleBlanketContact(boss, bodyRect);
        if (!absorbedOrAlreadyTouching && p.invuln <= 0) damagePlayer('bossBodyImpact');
      } else if (!rects(p, bodyRect)) {
        p.blanketContacts.delete(boss);
      }
    } else if (boss.phase !== 2 || boss.rollState !== 'charge') {
      p.blanketContacts.delete(boss);
    }
  }

  function update(dt) {
    if(mode!=='playing') return;
    if(storyDialogueTimer>0)storyDialogueTimer=Math.max(0,storyDialogueTimer-dt);
    if(characterSpeech){characterSpeech.time+=dt;if(characterSpeech.time>=characterSpeech.duration)characterSpeech=null;}
    if(endingSleepState){
      endingSleepState.time+=dt;
      if(endingSleepState.time>=endingSleepState.duration){
        endingSleepState=null;mode='transition';
        const chapterStory='На Гороховой день прошёл среди визитов и тревог о хозяйстве. Обломов укрылся от суеты — и незаметно погрузился в сон. За порогом сна оживает Обломовка: мир его детства, каким он сохранился в памяти.';
        openChapterShop(chapterStory);
      }
      return;
    }
    if(wakeState){
      wakeState.time+=dt;
      if(wakeState.time>=wakeState.duration){
        wakeState=null;
        player.x=240;player.y=FLOOR-STAND_H;player.vx=0;player.vy=0;
        player.grounded=true;player.crouching=false;player.h=STAND_H;player.safeX=player.x;
        keys.clear();jumpQueued=false;
        startMusic(true);saveProgress();
        showStoryDialogue('Гороховая… Опять полдня прошло. Но, кажется, часы ещё можно догнать.');
      }
      return;
    }
    elapsed+=dt;
    progressSaveTimer+=dt;
    if(progressSaveTimer>=5){saveProgress();progressSaveTimer=0;}
    const p=player;
    if(levelIndex===0&&level.blanketLesson&&!level.blanketLesson.started&&p.x>=level.blanketLesson.triggerX&&p.grounded){
      level.blanketLesson.started=true;player.blanketUnlocked=true;player.blanketHits=0;player.blanketCooldown=0;player.blanketMustRelease=false;player.blanketContacts.clear();
      player.blanketActive=false;player.blanketAnchorX=null;keys.clear();jumpQueued=false;mode='blanketTutorial';stopMusic();
      showOverlay('УРОК ОДЕЯЛА','Как укрыться от гостей?','Удерживайте клавишу E, чтобы Обломов накрылся одеялом. Не отпускайте её, пока гости проходят мимо. Игра продолжится только после нажатия E.','Удерживайте E','',()=>{});
      return;
    }
    updateCityTasks(p);
    updateGardenTasks(p);
    if(level.zakhar){
      const z=level.zakhar;
      z.x+=z.dir*z.speed*dt;
      if(z.x<z.min){z.x=z.min;z.dir=1;}
      if(z.x>z.max){z.x=z.max;z.dir=-1;}
      z.anim=(z.anim||0)+dt*5;
      const nearZakhar=Math.abs((p.x+p.w/2)-z.x)<112;
      if(!nearZakhar&&Math.abs((p.x+p.w/2)-z.x)>156)z.wasNear=false;
      if(nearZakhar&&!z.wasNear&&z.dialogueIndex<3){
        const lines=[
          'И нечистоту не я выдумал. И мышей не я выдумал — этой твари везде много.',
          'За всяким клопом не усмотришь, в щёлку к нему не влезешь.',
          'Уберёшь, а завтра опять наберётся.'
        ];
        if(!characterSpeech&&elapsed>=(z.nextDialogueAt||0)){
          showCharacterSpeech('zakhar',lines[z.dialogueIndex],7.6);
          z.nextDialogueAt=elapsed+9.2;
          z.dialogueIndex++;z.wasNear=true;
        }
      }
    }
    updateBlanketAbility(dt, p);
    if(levelIndex===0&&level.blanketLesson?.started&&!level.blanketLesson.visitorsSpawned&&p.blanketActive){
      const lesson=level.blanketLesson;lesson.visitorsSpawned=true;lesson.protectedStart=true;
      for(const visitor of level.enemies.filter(enemy=>enemy.tutorialVisitor)){visitor.spawned=true;visitor.alive=true;visitor.falling=false;visitor.vy=0;visitor.dir=-1;}
      showCharacterSpeech('player',ROOM_GUESTS_ARRIVAL_LINE,4.2);
      showToast('Гости идут! Не отпускайте E: они пройдут мимо и упадут в яму.',3.0);
    }
    const bossTransition = level && level.boss && level.boss.active && !level.boss.fightStarted;
    if (bossTransition) {
      const boss = level.boss;
      boss.arenaTransition = Math.min(1.65, boss.arenaTransition + dt);
      p.x = boss.arenaStartX + 70;
      p.y = FLOOR - STAND_H; p.h = STAND_H;
      p.vx = 0; p.vy = 0; p.grounded = true; p.crouching = false;
      if (p.blanketActive) p.blanketAnchorX=p.x;
      p.anim += dt * 2.2;
      camera = boss.arenaCameraX;
      particles = particles.filter(part => part.life > 0);
      for (const part of particles) { part.x += part.vx*dt; part.y += part.vy*dt; part.vy += 410*dt; part.life -= dt; }
      if (toastTimer > 0) toastTimer -= dt;
      if (boss.arenaTransition >= 1.65) {
        boss.fightStarted = true;
        setBossPhase(boss, 1);
        playSound('bossStart');
      }
      return;
    }
    // Пока герой укрыт, он полностью замирает: нельзя двигаться, бегать,
    // приседать или прыгать. Гравитация при этом продолжает работать.
    const blanketLocked = p.blanketActive;
    const left=!blanketLocked && (keys.has('ArrowLeft')||keys.has('KeyA'));
    const right=!blanketLocked && (keys.has('ArrowRight')||keys.has('KeyD'));
    const crouch=!blanketLocked && (keys.has('ArrowDown')||keys.has('KeyS'));
    const running=!blanketLocked && (keys.has('ShiftLeft')||keys.has('ShiftRight'));
    const jumpPressed=!blanketLocked && jumpQueued;
    jumpQueued=false;
    const horizontalStartX=p.x;

    if(!blanketLocked && crouch && p.grounded && !p.crouching){p.y += STAND_H-CROUCH_H; p.h=CROUCH_H; p.crouching=true;}
    if(!blanketLocked && !crouch && p.crouching){p.y -= STAND_H-CROUCH_H; p.h=STAND_H; p.crouching=false;}

    const direction=(right?1:0)-(left?1:0);
    const speed=p.crouching?95:(running?355:235);
    const bossRecoil = p.bossRecoilT > 0;
    if (bossRecoil) p.bossRecoilT = Math.max(0, p.bossRecoilT - dt);
    p.vx = blanketLocked ? 0 : (bossRecoil ? -350 : direction*speed);
    if (!blanketLocked && bossRecoil) p.face = -1;
    else if(!blanketLocked && direction!==0)p.face=direction;
    if(jumpPressed && p.grounded && !p.crouching){p.vy=-625;p.grounded=false;playSound('jump');addParticles(p.x+p.w/2,p.y+p.h,'#d4c29a',5);}

    if (blanketLocked) {
      // Кокон фиксирует горизонтальную позицию: нельзя ходить, бегать,
      // приседать или прыгать. Вертикальная гравитация остаётся естественной,
      // поэтому способность не спасает от падения в пропасть.
      if (Number.isFinite(p.blanketAnchorX)) p.x = p.blanketAnchorX;
      p.vx = 0;
    } else {
      p.x+=p.vx*dt;
      if (level.boss && level.boss.active) {
        p.x = Math.max(level.boss.arenaStartX + 18, Math.min(level.boss.arenaEndX - p.w, p.x));
      } else {
        p.x=Math.max(0,Math.min(level.width-p.w,p.x));
      }
      // Перехватываем вход в арену до столкновений со старыми объектами уровня.
      // Это не позволяет последнему экипажу или балке ударить героя в кадре перехода.
      if (level.boss && !level.boss.active && p.x + p.w >= level.boss.triggerX) {
        openBossPreparationShop();
        return;
      }
    }
    // Незавершённые хозяйственные дела становятся высокими физическими преградами.
    // Высота коллизии превышает максимальный прыжок с ближайших доступных платформ;
    // после взаимодействия F препятствие исчезает и проход освобождается.
    if(level.kind==='city'&&!blanketLocked){
      for(const task of (level.tasks||[])){
        if(task.done||!task.blocking)continue;
        const obstacle={x:task.x-(task.obstacleWidth||72)/2,y:FLOOR-(task.obstacleHeight||48),w:task.obstacleWidth||72,h:task.obstacleHeight||48};
        if(rects(p,obstacle)&&p.y+p.h>obstacle.y+10){
          if(p.vx>0&&horizontalStartX+p.w/2<=task.x)p.x=obstacle.x-p.w;
          else if(p.vx<0&&horizontalStartX+p.w/2>=task.x)p.x=obstacle.x+obstacle.w;
          p.vx=0;
        }
      }
    }
    const oldBottom=p.y+p.h;
    p.vy+=1640*dt;
    p.y+=p.vy*dt;
    p.grounded=false;
    for(const platform of level.platforms){
      const horizontal=p.x+p.w>platform.x+3 && p.x<platform.x+platform.w-3;
      const newBottom=p.y+p.h;
      if(horizontal && p.vy>=0 && oldBottom<=platform.y+8 && newBottom>=platform.y){p.y=platform.y-p.h;p.vy=0;p.grounded=true;}
    }

    if(p.y>650){damagePlayer(); if(mode!=='playing') return;}
    if(p.invuln>0)p.invuln-=dt;
    if(p.collectAnim>0)p.collectAnim=Math.max(0,p.collectAnim-dt);
    if(p.hurtAnim>0)p.hurtAnim=Math.max(0,p.hurtAnim-dt);
    p.anim+=dt*(Math.abs(p.vx)>0? (running?15:9):3);
    p.runDust-=dt;
    if(running && direction && p.grounded && p.runDust<=0){addParticles(p.x+(p.face<0?p.w:0),p.y+p.h-3,'#c7b995',2);p.runDust=.12;}

    // Монеты остаются только на маршруте до финальной арены.
    if (!(level.boss && level.boss.active)) for(const coin of level.coins){
      if(!coin.collected){
        const bob=Math.sin(elapsed*3+coin.phase)*4;
        if(rects({x:p.x,y:p.y,w:p.w,h:p.h},{x:coin.x-coin.r,y:coin.y-coin.r+bob,w:coin.r*2,h:coin.r*2})){
          coin.collected=true; totalCoins++; levelCoins++; p.collectAnim=.58; saveProgress(); playSound('coin'); addParticles(coin.x,coin.y,'#f3c75e',10);
        }
      }
    }

    // Обычные противники встречаются до арены; бой с боссом проходит один на один.
    if (!(level.boss && level.boss.active)) for(const enemy of level.enemies){
      if(!enemy.alive||(enemy.tutorialVisitor&&!enemy.spawned))continue;
      if(enemy.type==='spider'){
        // Пауки спускаются на паутине сверху и слегка раскачиваются.
        enemy.x=enemy.homeX+Math.sin(elapsed*1.55+enemy.phase)*7;
        enemy.y=enemy.ceilingY+34+(0.5+0.5*Math.sin(elapsed*1.35+enemy.phase))*enemy.hangLength;
      }else{
        enemy.x+=enemy.dir*enemy.speed*dt;
        if(enemy.tutorialVisitor){
          const supported=level.platforms.some(platform=>platform.y===FLOOR&&enemy.x+enemy.w/2>=platform.x&&enemy.x+enemy.w/2<=platform.x+platform.w);
          if(!supported)enemy.falling=true;
          if(enemy.falling){
            enemy.vy=(enemy.vy||0)+1640*dt;
            enemy.y+=enemy.vy*dt;
            if(enemy.y>FLOOR+86){
              enemy.alive=false;enemy.fellIntoPit=true;
              addParticles(enemy.x+enemy.w/2,FLOOR-4,'#a58a69',10);
            }
          }
        }else{
          const rightBound=enemy.patrolMax??enemy.max;
          if(enemy.x<enemy.patrolMin){enemy.x=enemy.patrolMin;enemy.dir=1;}
          if(enemy.x>rightBound){enemy.x=rightBound;enemy.dir=-1;}
        }
        if(enemy.type==='bee')enemy.y=385+Math.sin(elapsed*3+enemy.phase)*21;
        if(enemy.type==='dust')enemy.y=enemy.baseY+Math.sin(elapsed*2.2+enemy.phase)*enemy.flyAmplitude;
        if(enemy.type==='mouse')enemy.y=FLOOR-enemy.h+Math.abs(Math.sin(elapsed*11+enemy.phase))*1.8;
      }
      enemy.anim=(enemy.anim||0)+dt*(enemy.type==='carriage'?10:enemy.type==='mouse'?15:8);
      const hitbox={x:enemy.x+4,y:enemy.y+3,w:enemy.w-8,h:enemy.h-5};
      if(!enemy.alive) { p.blanketContacts.delete(enemy); continue; }
      if(rects(p,hitbox)){
        if(enemy.tutorialVisitor){
          if(p.blanketActive) {
            handleBlanketContact(enemy,hitbox);
          } else if(p.blanketContacts.has(enemy)) {
            // После срыва одеяла продолжающийся проход гостя всё ещё считается
            // тем же поглощённым касанием. Продлеваем контакт, чтобы общий
            // debounce не истёк, пока гость физически не покинет хитбокс.
            p.blanketContacts.set(enemy,{at:elapsed,box:{...hitbox}});
          } else {
            // Без одеяла новое столкновение с гостем наносит урон.
            if(p.invuln<=0){damagePlayer();if(mode!=='playing')return;}
          }
        }
        else if(p.vy>120 && (p.y+p.h-p.vy*dt)<enemy.y+13){enemy.alive=false;enemy.complaintTriggered=true;p.blanketContacts.delete(enemy);p.vy=-390;enemyStomps++;saveProgress();playSound('stomp');addParticles(enemy.x+enemy.w/2,enemy.y,'#efd17a',12);showToast('Противник побеждён прыжком! +50 очков к результату',1.4);}
        else {
          const absorbedOrAlreadyTouching = handleBlanketContact(enemy, hitbox);
          if (!absorbedOrAlreadyTouching && p.invuln<=0) {
            damagePlayer();
            if(mode!=='playing') return;
          }
        }
      } else {
        // Монстр покинул хитбокс игрока: его следующее сближение будет новым касанием.
        p.blanketContacts.delete(enemy);
      }
    }

    // Вазы в комнате сначала падают с полок; урон появляется только после удара и разбивания.
    if(level.kind==='room'){
      updateRoomVases(dt,p);
      for(const hazard of level.hazards){
        if(hazard.vaseState==='broken'&&!hazard.complaintTriggered&&p.x>hazard.x+hazard.w+24){
          hazard.complaintTriggered=true;
          
        }
      }
    }
    // Низкие препятствия: они прекращаются у входа на арену.
    if (!(level.boss && level.boss.active)) for(const hazard of level.hazards){
      if(level.kind==='room'&&hazard.vaseState!=='broken')continue;
      // Осколки фарфора опасны и при приседании: их нужно именно перепрыгнуть.
      if(rects(p,hazard) && (level.kind==='room'||!p.crouching)){ damagePlayer(); if(mode!=='playing') return; break; }
    }

    // Финальная битва запускается в конце Выборгской стороны.
    if (level.boss) {
      updateBoss(dt, p, oldBottom);
      if (mode !== 'playing') return;
    }

    // Для обычных противников записи удаляются при выходе из хитбокса.
    // Для босса и других кратковременных источников оставляем короткий debounce:
    // непрерывное наложение обновляет timestamp, после разрыва запись истекает.
    if (p.blanketContacts && p.blanketContacts.size) {
      for (const [source, contact] of p.blanketContacts) {
        const lastAt = contact && Number.isFinite(contact.at) ? contact.at : elapsed;
        if (!contact || elapsed - lastAt > .25) p.blanketContacts.delete(source);
      }
    }

    if(levelIndex===0&&level.blanketLesson&&!level.blanketLesson.completed){
      const visitors=level.enemies.filter(enemy=>enemy.tutorialVisitor);
      if(level.blanketLesson.visitorsSpawned&&visitors.length===3&&visitors.every(enemy=>enemy.fellIntoPit||!enemy.alive)){
        level.blanketLesson.completed=true;
        showToast('Гости отступили. Теперь вы знаете, как укрываться одеялом!',2.6);
      }
    }

    // Запоминаем последнюю точку на земле, которая не находится рядом с ямой, балкой, врагом или боссом.
    if(p.grounded && isSafeRespawnX(p.x)) p.safeX=p.x;

    // Частицы
    particles=particles.filter(part=>part.life>0);
    for(const part of particles){part.x+=part.vx*dt;part.y+=part.vy*dt;part.vy+=410*dt;part.life-=dt;}
    if(toastTimer>0)toastTimer-=dt;

    if (level.boss && level.boss.active) {
      camera = level.boss.arenaCameraX;
    } else {
      const target=Math.max(0,Math.min(level.width-W,p.x-W*.32));
      camera+=(target-camera)*Math.min(1,dt*7);
    }

    // В первой главе финальная сцена начинается в центре дивана:
    // Обломов подходит к середине сиденья и останавливается перед укладыванием.
    const sofaCenterX=level.goal-82;
    if(levelIndex===0 && p.x+p.w/2>=sofaCenterX){
      if(!endingSleepState){
        endingSleepState={time:0,duration:2.8};
        p.x=sofaCenterX-p.w/2;p.y=FLOOR-STAND_H;p.vx=0;p.vy=0;p.grounded=true;p.crouching=false;p.h=STAND_H;
          p.blanketActive=false;keys.clear();jumpQueued=false;storyDialogue='';storyDialogueTimer=0;
          characterSpeech=null;
          stopMusic();saveProgress();
        }
    } else if(p.x+p.w>level.goal){
      if(levelIndex===LEVELS.length-1){
        if (level.boss && level.boss.defeated) { mode='won'; showEnd(true); }
        else { p.x = level.goal - p.w - 6; p.vx = 0; showToast('Дверь заперта. Сначала победите Великую Обломовщину!', 2.2); }
      } else {
        mode='transition';
        const chapterStory=levelIndex===0?'На Гороховой день прошёл среди визитов и тревог о хозяйстве. Обломов укрылся от суеты — и незаметно погрузился в сон. За порогом сна оживает Обломовка: мир его детства, каким он сохранился в памяти.':'Воспоминания о детстве возвращают Илью Ильича к истокам его характера. Но сон рассеивается: впереди снова Петербургская жизнь, её дела, знакомые и заботы.';
        openChapterShop(chapterStory);
      }
    }
  }

  function roundRect(c,x,y,w,h,r,fill,stroke){
    c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);
    if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}
  }

  function drawBackground() {
    const k=level.kind;
    let grad=ctx.createLinearGradient(0,0,0,H);
    if(k==='room'){grad.addColorStop(0,'#d9c8a4');grad.addColorStop(1,'#a89170');}
    if(k==='garden'){grad.addColorStop(0,'#9cc4bc');grad.addColorStop(.58,'#d7d6a1');grad.addColorStop(1,'#8eaa6e');}
    if(k==='city'){grad.addColorStop(0,'#8ba2a0');grad.addColorStop(.6,'#d4b995');grad.addColorStop(1,'#9b8067');}
    ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    if(k==='room'){
      // Обои и окна на дальней стене.
      ctx.save();ctx.translate(-camera*.32,0);
      for(let x=-96;x<level.width+288;x+=720){
        ctx.strokeStyle='rgba(102,77,51,.13)';ctx.lineWidth=2;
        for(let xx=x;xx<x+240;xx+=24){ctx.beginPath();ctx.moveTo(xx,0);ctx.lineTo(xx,390);ctx.stroke();}
        for(let yy=38;yy<385;yy+=74){
          ctx.strokeStyle='rgba(129,91,55,.16)';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(x+18,yy);ctx.quadraticCurveTo(x+30,yy-14,x+42,yy);ctx.quadraticCurveTo(x+30,yy+14,x+18,yy);ctx.stroke();
          ctx.beginPath();ctx.moveTo(x+238,yy);ctx.quadraticCurveTo(x+250,yy-14,x+262,yy);ctx.quadraticCurveTo(x+250,yy+14,x+238,yy);ctx.stroke();
        }
        roundRect(ctx,x+60,68,130,198,5,'#614a34','#d2ad71');
        roundRect(ctx,x+68,76,114,182,3,'#b7d0c7','#f0dfb7');
        const windowSky=ctx.createLinearGradient(0,82,0,254);
        windowSky.addColorStop(0,'#c7d7cd');windowSky.addColorStop(.58,'#e1d5b6');windowSky.addColorStop(1,'#879b85');
        ctx.fillStyle=windowSky;ctx.fillRect(x+75,83,100,168);
        ctx.fillStyle='rgba(75,95,78,.30)';
        ctx.beginPath();ctx.moveTo(x+76,222);ctx.lineTo(x+92,204);ctx.lineTo(x+105,216);ctx.lineTo(x+126,190);ctx.lineTo(x+144,213);ctx.lineTo(x+158,199);ctx.lineTo(x+175,224);ctx.lineTo(x+175,251);ctx.lineTo(x+76,251);ctx.closePath();ctx.fill();
        // В оконном проёме — дальняя панорама Петербурга: крыши, трубы и купол.
        // Силуэт приглушён и не конкурирует с героем или игровыми объектами.
        ctx.save();ctx.beginPath();ctx.rect(x+75,83,100,168);ctx.clip();
        // Дальняя панорама движется медленнее оконной рамы: отдельная глубина 0.16x.
        ctx.translate(camera*.16,0);
        ctx.fillStyle='rgba(66,78,69,.36)';ctx.fillRect(x+76,222,100,29);
        ctx.beginPath();ctx.moveTo(x+76,224);ctx.lineTo(x+87,211);ctx.lineTo(x+98,224);ctx.lineTo(x+111,207);ctx.lineTo(x+127,224);ctx.lineTo(x+142,213);ctx.lineTo(x+158,224);ctx.lineTo(x+176,211);ctx.lineTo(x+176,251);ctx.lineTo(x+76,251);ctx.closePath();ctx.fill();
        ctx.fillStyle='rgba(62,73,65,.48)';ctx.fillRect(x+89,204,8,24);ctx.fillRect(x+145,201,7,27);
        ctx.beginPath();ctx.moveTo(x+112,223);ctx.lineTo(x+112,210);ctx.quadraticCurveTo(x+126,184,x+140,210);ctx.lineTo(x+140,223);ctx.closePath();ctx.fill();
        ctx.fillStyle='rgba(76,88,77,.58)';ctx.beginPath();ctx.ellipse(x+126,207,12,5,0,Math.PI,Math.PI*2);ctx.fill();
        ctx.fillRect(x+124,187,4,18);ctx.beginPath();ctx.moveTo(x+124,187);ctx.lineTo(x+126,177);ctx.lineTo(x+128,187);ctx.closePath();ctx.fill();
        ctx.fillStyle='rgba(232,218,184,.32)';for(let lit=0;lit<5;lit++)ctx.fillRect(x+81+lit*19,233+(lit%2)*6,3,5);
        ctx.restore();
        ctx.fillStyle='rgba(244,230,191,.55)';
        for(let wx=x+84;wx<x+170;wx+=22){ctx.fillRect(wx,225,7,13);ctx.fillRect(wx+3,243,5,7);}
        // Переплёты, стеклянные блики и золотые защёлки.
        ctx.fillStyle='#806445';ctx.fillRect(x+122,83,4,168);ctx.fillRect(x+75,164,100,4);
        ctx.strokeStyle='rgba(255,249,221,.65)';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x+83,88);ctx.lineTo(x+83,150);ctx.moveTo(x+91,88);ctx.lineTo(x+110,88);ctx.stroke();
        ctx.fillStyle='#6a4b33';ctx.fillRect(x+65,74,6,188);ctx.fillRect(x+177,74,6,188);
        // Портьеры и складки расположены по краям оконного проёма, а не поверх соседних картин.
        const curtainGrad=ctx.createLinearGradient(x+44,0,x+78,0);
        curtainGrad.addColorStop(0,'#40272a');curtainGrad.addColorStop(.55,'#7c413d');curtainGrad.addColorStop(1,'#4d2e2c');
        ctx.fillStyle=curtainGrad;
        ctx.beginPath();ctx.moveTo(x+47,65);ctx.quadraticCurveTo(x+66,145,x+54,251);ctx.lineTo(x+77,251);ctx.quadraticCurveTo(x+87,145,x+66,65);ctx.closePath();ctx.fill();
        ctx.beginPath();ctx.moveTo(x+203,65);ctx.quadraticCurveTo(x+184,145,x+196,251);ctx.lineTo(x+173,251);ctx.quadraticCurveTo(x+163,145,x+184,65);ctx.closePath();ctx.fill();
        ctx.strokeStyle='rgba(223,185,121,.68)';ctx.lineWidth=1.2;
        for(let fold=0;fold<3;fold++){ctx.beginPath();ctx.moveTo(x+55+fold*5,82);ctx.quadraticCurveTo(x+69+fold*2,155,x+61+fold*4,239);ctx.moveTo(x+195-fold*5,82);ctx.quadraticCurveTo(x+181-fold*2,155,x+189-fold*4,239);ctx.stroke();}
        ctx.fillStyle='#8c7657';ctx.fillRect(x+50,258,151,9);
        ctx.fillStyle='#d5b77d';ctx.fillRect(x+53,258,145,3);
        ctx.fillStyle='#c19b60';ctx.beginPath();ctx.arc(x+55,271,2,0,Math.PI*2);ctx.arc(x+196,271,2,0,Math.PI*2);ctx.fill();
      }
      // Повторные условные шкафы и картины здесь не рисуем: вся настенная мебель
      // размещается единым набором слотов в drawEnvironmentDetails().
      ctx.restore();
      ctx.fillStyle='rgba(63,49,32,.12)';ctx.fillRect(0,392,W,5);
    } else if(k==='garden'){
      // Холмы, облака, деревья.
      ctx.save();ctx.translate(-camera*.18,0);
      ctx.fillStyle='#e8dfb3';ctx.beginPath();ctx.arc(770,105,43,0,Math.PI*2);ctx.fill();
      for(let i=0;i<9;i++){
        const x=i*360-50;
        ctx.fillStyle=i%2?'#7fa27b':'#91b086';ctx.beginPath();ctx.ellipse(x+100,350,210,95,0,Math.PI,Math.PI*2);ctx.fill();
        for(let j=0;j<3;j++){const tx=x+30+j*105;ctx.fillStyle='#765b3e';ctx.fillRect(tx,310,15,80);ctx.fillStyle=j%2?'#638866':'#6d956c';ctx.beginPath();ctx.arc(tx+8,302,43,0,Math.PI*2);ctx.fill();}
      }
      for(let i=0;i<6;i++){
        const x=i*260+70;ctx.fillStyle='rgba(255,255,255,.55)';
        ctx.beginPath();ctx.arc(x,95+(i%3)*36,20,0,Math.PI*2);ctx.arc(x+23,89+(i%3)*36,25,0,Math.PI*2);ctx.arc(x+49,98+(i%3)*36,18,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    } else {
      // Санкт-Петербург конца XIX века: доходные дома, мансарды и исторические доминанты.
      ctx.save();ctx.translate(-camera*.27,0);
      const facades=['#9b6653','#b17a61','#8f7770','#aa7960','#98745c','#b08b70'];
      const roofs=['#3f4543','#4a403a','#55483f','#394342'];
      ctx.fillStyle='rgba(59,63,57,.22)';
      for(let i=0;i<14;i++){
        const rx=i*282-50,rh=112+(i%4)*18;
        ctx.fillRect(rx,356-rh,250,rh);
        ctx.beginPath();ctx.moveTo(rx-8,356-rh);ctx.lineTo(rx+54,356-rh-28);ctx.lineTo(rx+186,356-rh-28);ctx.lineTo(rx+254,356-rh);ctx.closePath();ctx.fill();
      }
      for(let i=0;i<13;i++){
        const bx=i*292-70,bw=270,base=356,height=218+(i%4)*15,top=base-height;
        const facade=facades[i%facades.length],roof=roofs[i%roofs.length];
        ctx.fillStyle='rgba(38,33,27,.22)';ctx.fillRect(bx+9,top+9,bw,height);
        ctx.fillStyle=facade;ctx.fillRect(bx,top,bw,height);
        ctx.fillStyle='rgba(59,48,39,.18)';ctx.fillRect(bx,top,bw,8);ctx.fillRect(bx+bw-9,top,9,height);
        ctx.fillStyle='#776653';
        for(let y=base-50;y<base-4;y+=14){
          ctx.fillRect(bx+4,y,bw-14,1.4);
          for(let xx=bx+8+(Math.floor(y/14)%2)*20;xx<bx+bw-12;xx+=40)ctx.fillRect(xx,y+2,1.3,10);
        }
        for(let row=0;row<3;row++){
          const wy=top+35+row*54;
          for(let col=0;col<6;col++){
            const wx=bx+18+col*41;
            ctx.fillStyle='rgba(52,43,35,.30)';ctx.fillRect(wx-3,wy+2,29,39);
            ctx.fillStyle='#e6d4b3';
            ctx.beginPath();ctx.moveTo(wx,wy+37);ctx.lineTo(wx,wy+12);ctx.quadraticCurveTo(wx+13,wy-8,wx+26,wy+12);ctx.lineTo(wx+26,wy+37);ctx.closePath();ctx.fill();
            ctx.fillStyle=['#7b9691','#718782','#9ca79c'][row%3];
            ctx.beginPath();ctx.moveTo(wx+3,wy+34);ctx.lineTo(wx+3,wy+13);ctx.quadraticCurveTo(wx+13,wy-3,wx+23,wy+13);ctx.lineTo(wx+23,wy+34);ctx.closePath();ctx.fill();
            ctx.strokeStyle='#5e5547';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(wx+13,wy+3);ctx.lineTo(wx+13,wy+36);ctx.moveTo(wx+3,wy+22);ctx.lineTo(wx+23,wy+22);ctx.stroke();
            if(row===1&&col%2===0){ctx.strokeStyle='#5b5347';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(wx-1,wy+40);ctx.lineTo(wx+27,wy+40);ctx.moveTo(wx+3,wy+38);ctx.lineTo(wx+3,wy+47);ctx.moveTo(wx+23,wy+38);ctx.lineTo(wx+23,wy+47);ctx.stroke();}
          }
        }
        ctx.fillStyle='rgba(244,220,181,.60)';
        for(let col=0;col<=6;col++)ctx.fillRect(bx+8+col*41,top+18,3,height-24);
        ctx.fillRect(bx+2,top+25,bw-4,5);ctx.fillRect(bx+2,top+80,bw-4,4);ctx.fillRect(bx-5,base-4,bw+10,8);
        ctx.fillStyle='#6e5d4b';ctx.fillRect(bx-8,top+18,bw+16,7);
        ctx.fillStyle=roof;
        ctx.beginPath();ctx.moveTo(bx-15,top+18);ctx.lineTo(bx+35,top-22);ctx.lineTo(bx+bw-32,top-22);ctx.lineTo(bx+bw+15,top+18);ctx.closePath();ctx.fill();
        ctx.strokeStyle='#b89a6d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(bx-15,top+18);ctx.lineTo(bx+35,top-22);ctx.lineTo(bx+bw-32,top-22);ctx.lineTo(bx+bw+15,top+18);ctx.stroke();
        for(let d=0;d<3;d++){
          const dx=bx+55+d*76,dy=top-16;
          ctx.fillStyle='#d1b894';ctx.beginPath();ctx.moveTo(dx,dy+17);ctx.lineTo(dx,dy+5);ctx.quadraticCurveTo(dx+12,dy-9,dx+24,dy+5);ctx.lineTo(dx+24,dy+17);ctx.closePath();ctx.fill();
          ctx.fillStyle='#758b84';ctx.fillRect(dx+4,dy+5,16,12);ctx.strokeStyle='#534d43';ctx.lineWidth=1.3;ctx.strokeRect(dx+4,dy+5,16,12);
        }
        for(let ch=0;ch<2;ch++){
          const cx=bx+72+ch*128,cy=top-39-(ch%2)*7;
          ctx.fillStyle='#66584a';ctx.fillRect(cx,cy,12,25);ctx.fillRect(cx-3,cy,18,4);
          for(let puff=0;puff<3;puff++){
            const phase=(elapsed*.32+puff*.21+i*.09)%1;
            const sx=cx+6+Math.sin(elapsed*.7+puff+i)*7+phase*8,sy=cy-5-phase*33;
            ctx.globalAlpha=(1-phase)*.21;ctx.fillStyle='#e8dfd1';ctx.beginPath();ctx.arc(sx,sy,4+phase*5,0,Math.PI*2);ctx.fill();
          }
          ctx.globalAlpha=1;
        }
        ctx.fillStyle='#5a4434';ctx.fillRect(bx+18,base-49,34,45);
        ctx.fillStyle='#b89b70';ctx.fillRect(bx+15,base-53,40,5);
        for(let v=0;v<2;v++){
          const vx=bx+80+v*88;
          ctx.fillStyle='#51473b';ctx.fillRect(vx,base-43,66,39);
          ctx.fillStyle='#91a69f';ctx.fillRect(vx+4,base-39,58,31);
          ctx.strokeStyle='#d4b77c';ctx.lineWidth=2;ctx.strokeRect(vx+4,base-39,58,31);
          ctx.strokeStyle='#5e4d3d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(vx+33,base-39);ctx.lineTo(vx+33,base-8);ctx.stroke();
        }
      }
      const ax=850;
      ctx.fillStyle='#d2b58a';ctx.fillRect(ax-45,300,90,54);
      ctx.fillStyle='#74624e';ctx.beginPath();ctx.moveTo(ax-70,302);ctx.lineTo(ax,266);ctx.lineTo(ax+70,302);ctx.closePath();ctx.fill();
      ctx.fillStyle='#d7bf91';ctx.fillRect(ax-17,222,34,79);
      ctx.fillStyle='#5a5a4d';ctx.fillRect(ax-8,152,16,78);
      ctx.fillStyle='#d0b06b';ctx.beginPath();ctx.moveTo(ax-8,152);ctx.lineTo(ax,75);ctx.lineTo(ax+8,152);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#d9b66d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(ax,83);ctx.lineTo(ax,55);ctx.stroke();
      ctx.fillStyle='#e6c578';ctx.beginPath();ctx.arc(ax,53,4,0,Math.PI*2);ctx.fill();
      const dx=2020;
      ctx.fillStyle='#b9a17c';ctx.fillRect(dx-94,294,188,61);
      for(let c=0;c<11;c++){const cx=dx-82+c*16;ctx.fillStyle='#e0ceb0';ctx.fillRect(cx,245,5,53);ctx.fillStyle='#8c765e';ctx.fillRect(cx+5,245,2,53);}
      ctx.fillStyle='#c8ad7b';ctx.fillRect(dx-88,238,176,9);
      ctx.fillStyle='#8b7b62';ctx.beginPath();ctx.ellipse(dx,232,72,17,0,Math.PI,Math.PI*2);ctx.fill();
      ctx.fillStyle='#b99b63';ctx.beginPath();ctx.ellipse(dx,216,63,32,0,Math.PI,Math.PI*2);ctx.fill();
      ctx.fillStyle='#d0ad67';ctx.beginPath();ctx.ellipse(dx,215,58,28,0,Math.PI,Math.PI*2);ctx.fill();
      ctx.fillStyle='#9b8052';ctx.fillRect(dx-12,174,24,44);ctx.fillStyle='#d2b476';ctx.beginPath();ctx.arc(dx,173,10,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#c9a75f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(dx,164);ctx.lineTo(dx,145);ctx.moveTo(dx-6,151);ctx.lineTo(dx+6,151);ctx.stroke();
      ctx.restore();
    }
    // Тёплая виньетка и линия горизонта.
    const vignette=ctx.createLinearGradient(0,0,0,H);vignette.addColorStop(0,'rgba(24,30,25,.02)');vignette.addColorStop(1,'rgba(25,27,22,.20)');ctx.fillStyle=vignette;ctx.fillRect(0,0,W,H);
  }

  function backdropDetailVisible(screenX,halfWidth){
    // Exit area is reserved: foreground decoration is omitted around every level door.
    const exitX=level.goal-camera;
    return Math.abs(screenX-exitX)>halfWidth+72;
  }

  function drawEnvironmentDetails(){
    const parallax=level.kind==='room'?.32:.48;
    const offset=camera*parallax;
    // Проверка в мировых координатах не меняется при прокрутке камеры.
    const clear=(worldX,half=42)=>Math.abs(worldX-level.goal)>half+112;
    const occupied=[];
    ctx.save();

    if(level.kind==='room'){
      // Картины размещаются только в простенках между оконными проёмами.
      for(let wx=384;wx<level.width;wx+=720){
        const sx=wx-offset;
        const nearVaseShelf=level.hazards.some(h=>Math.abs(wx-(h.x+h.w/2))<84);
        if(nearVaseShelf||!clear(wx,48)||!environmentSlotClear({x:wx-48,y:122,w:96,h:132},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='rgba(40,28,21,.18)';ctx.beginPath();ctx.ellipse(0,254,45,7,0,0,Math.PI*2);ctx.fill();
        const frame=ctx.createLinearGradient(-38,120,38,250);
        frame.addColorStop(0,'#d7b775');frame.addColorStop(.3,'#765033');frame.addColorStop(.65,'#c29b5d');frame.addColorStop(1,'#563922');
        roundRect(ctx,-40,118,80,132,3,frame,'#4e3426');
        ctx.fillStyle='#d8c49c';ctx.fillRect(-31,127,62,114);
        const painting=ctx.createLinearGradient(0,132,0,236);
        painting.addColorStop(0,'#9baf9f');painting.addColorStop(.5,'#cdb68a');painting.addColorStop(1,'#514838');
        ctx.fillStyle=painting;ctx.fillRect(-26,132,52,104);
        ctx.fillStyle='rgba(65,91,70,.8)';
        ctx.beginPath();ctx.moveTo(-25,220);ctx.lineTo(-14,197);ctx.lineTo(-5,210);ctx.lineTo(7,180);ctx.lineTo(14,206);ctx.lineTo(25,220);ctx.closePath();ctx.fill();
        ctx.fillStyle='rgba(245,224,177,.8)';ctx.beginPath();ctx.arc(8,156,8,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#ead39b';ctx.lineWidth=1.4;ctx.strokeRect(-31,127,62,114);
        ctx.fillStyle='#d9b675';ctx.beginPath();ctx.arc(-32,132,3,0,Math.PI*2);ctx.arc(32,132,3,0,Math.PI*2);ctx.arc(-32,236,3,0,Math.PI*2);ctx.arc(32,236,3,0,Math.PI*2);ctx.fill();
        ctx.restore();
      }
      // Парные настенные бра — строго в свободных простенках, не на стекле и не на картинах.
      for(let wx=204;wx<level.width;wx+=720){
        const sx=wx-offset;if(!clear(wx,30)||!environmentSlotClear({x:wx-12,y:170,w:24,h:48},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.strokeStyle='#67472e';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,173);ctx.lineTo(0,197);ctx.quadraticCurveTo(-8,202,-14,195);ctx.stroke();
        ctx.fillStyle='#ba9258';ctx.beginPath();ctx.moveTo(-17,199);ctx.quadraticCurveTo(0,186,17,199);ctx.lineTo(10,208);ctx.lineTo(-10,208);ctx.closePath();ctx.fill();
        ctx.fillStyle='#f8d98b';ctx.beginPath();ctx.ellipse(0,194,3,7,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='rgba(255,214,129,.12)';ctx.beginPath();ctx.arc(0,198,30,0,Math.PI*2);ctx.fill();
        ctx.restore();
      }
      // Деревянная обшивка, филёнки и карниз. Карниз прерывается у оконных рам,
      // чтобы декоративные линии не пересекали стекло и переплёты.
      const trimOffset=offset;
      for(let wx=0;wx<level.width;wx+=12){
        const windowCenter=29+720*Math.round((wx-29)/720);
        if(Math.abs(wx-windowCenter)<96)continue;
        const px=wx-trimOffset;
        ctx.fillStyle='rgba(76,51,34,.18)';ctx.fillRect(px,82,12,5);ctx.fillRect(px,270,12,4);
        ctx.fillStyle='#8b6948';ctx.fillRect(px,88,12,3);ctx.fillRect(px,276,12,3);
      }
      ctx.strokeStyle='rgba(218,190,139,.55)';ctx.lineWidth=1;
      for(let wx=24;wx<level.width;wx+=96){
        const px=wx-trimOffset;
        ctx.strokeRect(px,292,72,82);ctx.strokeRect(px+5,297,62,72);
        ctx.fillStyle='rgba(103,74,49,.12)';ctx.fillRect(px+7,299,58,68);
        ctx.fillStyle='#b18b5a';ctx.beginPath();ctx.arc(px+36,284,2,0,Math.PI*2);ctx.fill();
      }
      // Орнамент обоев виден только на глухих участках стены, не поверх окон.
      for(let wx=48;wx<level.width;wx+=48){
        const windowCenter=29+720*Math.round((wx-29)/720);
        if(Math.abs(wx-windowCenter)<96)continue;
        const px=wx-trimOffset;
        ctx.strokeStyle='rgba(130,98,63,.20)';ctx.beginPath();ctx.moveTo(px,108);ctx.lineTo(px+4,114);ctx.lineTo(px,120);ctx.lineTo(px-4,114);ctx.closePath();ctx.stroke();
        ctx.fillStyle='rgba(154,112,68,.22)';ctx.beginPath();ctx.arc(px,114,1.3,0,Math.PI*2);ctx.fill();
      }
      // Книжные шкафы с разноцветными томами, позолоченными корешками и фарфором.
      for(const wx of [480,1032,1584,2160]){
        const sx=wx-offset;if(!clear(wx,88)||!environmentSlotClear({x:wx-72,y:302,w:144,h:84},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='rgba(40,28,21,.22)';ctx.beginPath();ctx.ellipse(0,391,65,7,0,0,Math.PI*2);ctx.fill();
        const wood=ctx.createLinearGradient(0,306,0,389);
        wood.addColorStop(0,'#86603c');wood.addColorStop(.5,'#563c29');wood.addColorStop(1,'#30241c');
        roundRect(ctx,-58,306,116,82,3,wood,'#bd9658');
        ctx.fillStyle='#a98251';ctx.fillRect(-54,341,108,5);ctx.fillRect(-54,383,108,5);
        const colors=['#723d39','#445b50','#9a7446','#354b4a','#875e48','#b08c5b'];
        for(let i=0;i<7;i++){
          const bx=-50+i*15,bh=24+(i%3)*8;
          ctx.fillStyle=colors[i%colors.length];roundRect(ctx,bx,339-bh,11,bh,1,ctx.fillStyle,'#d1b078');
          ctx.fillStyle='rgba(239,214,162,.7)';ctx.fillRect(bx+2,341-bh,7,1.3);ctx.fillRect(bx+2,337,7,1.3);
        }
        ctx.fillStyle='#d0bd9b';ctx.beginPath();ctx.arc(0,315,10,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#78624a';ctx.fillRect(-8,324,16,8);
        ctx.fillStyle='#8a4d3e';roundRect(ctx,-18,365,36,14,4,ctx.fillStyle,'#d1ab71');
        ctx.fillStyle='#ddc28b';ctx.beginPath();ctx.arc(0,362,7,0,Math.PI*2);ctx.fill();
        ctx.restore();
      }
      // Пыль в лучах света у окон — редкая, медленная анимация для ощущения воздуха.
      for(let i=0;i<18;i++){
        const wx=112+(i*149)%level.width,px=wx-offset*.82;
        if(px<-8||px>W+8)continue;
        const py=142+(i*47)%112+Math.sin(elapsed*.42+i)*5;
        ctx.globalAlpha=.12+.08*Math.sin(elapsed*.7+i*1.7);
        ctx.fillStyle='#f7e7c2';ctx.beginPath();ctx.arc(px,py,1+(i%3)*.35,0,Math.PI*2);ctx.fill();
      }
      ctx.globalAlpha=1;

    }else if(level.kind==='garden'){
      // Кованая ограда с пиками, завитками, розетками и девятью цветочными стеблями.
      for(const wx of [252,612,1008,1452,1908,2328,2736]){
        const sx=wx-offset;if(!clear(wx,78)||!environmentSlotClear({x:wx-84,y:386,w:168,h:60},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.strokeStyle='#3f5942';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-68,408);ctx.lineTo(68,408);ctx.moveTo(-68,433);ctx.lineTo(68,433);ctx.stroke();
        ctx.strokeStyle='#b89a67';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-68,405);ctx.lineTo(68,405);ctx.stroke();
        for(let i=-2;i<=2;i++){
          const px=i*25;
          ctx.strokeStyle='#405a43';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(px,440);ctx.lineTo(px,394);ctx.stroke();
          ctx.fillStyle='#a88c5d';ctx.beginPath();ctx.moveTo(px-5,398);ctx.lineTo(px,385);ctx.lineTo(px+5,398);ctx.closePath();ctx.fill();
          ctx.strokeStyle='#5a704e';ctx.lineWidth=2;ctx.beginPath();ctx.arc(px-5,420,7,Math.PI*1.5,Math.PI*.5);ctx.arc(px+5,420,7,Math.PI*.5,Math.PI*1.5);ctx.stroke();
        }
        ctx.fillStyle='#bda273';roundRect(ctx,-72,395,9,47,3,ctx.fillStyle,'#536748');roundRect(ctx,63,395,9,47,3,ctx.fillStyle,'#536748');
        for(const px of [-68,68]){ctx.fillStyle='#d9c18a';ctx.beginPath();ctx.arc(px,395,5,0,Math.PI*2);ctx.fill();}
        for(let i=0;i<9;i++){
          const fx=-58+i*14,phase=elapsed*2.2+i*1.4,top=405+(i%3)*7;
          ctx.strokeStyle='#527b4c';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(fx,439);ctx.quadraticCurveTo(fx+Math.sin(phase)*5,top+12,fx+Math.sin(phase)*2,top);ctx.stroke();
          ctx.fillStyle=['#d8c47e','#b86a59','#e8dfb8','#9b6b82'][i%4];ctx.beginPath();ctx.arc(fx+Math.sin(phase)*2,top,4,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#6f914d';ctx.beginPath();ctx.ellipse(fx+7,top+7,5,2,Math.sin(phase)*.3,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();
      }
      // Каменные чаши и садовые статуэтки.
      for(const wx of [816,1740,2556]){
        const sx=wx-offset;if(!clear(wx,48)||!environmentSlotClear({x:wx-48,y:350,w:96,h:96},occupied))continue;
        ctx.fillStyle='rgba(39,44,31,.18)';ctx.beginPath();ctx.ellipse(sx,438,37,6,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#65513b';ctx.fillRect(sx-4,350,8,86);
        ctx.fillStyle='#b89a68';ctx.beginPath();ctx.ellipse(sx,348,34,8,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#718a72';ctx.beginPath();ctx.ellipse(sx,340,26,6,0,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#a68a59';ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(sx,348,37,10,0,0,Math.PI*2);ctx.stroke();
        for(let i=0;i<7;i++){const a=i*Math.PI*2/7;ctx.fillStyle='#d8c18a';ctx.beginPath();ctx.arc(sx+Math.cos(a)*25,348+Math.sin(a)*5,1.7,0,Math.PI*2);ctx.fill();}
      }
      // Кусты с ягодами и бабочки на ветру.
      for(const wx of [432,1248,2100,2592]){
        const sx=wx-offset;if(!clear(wx,54)||!environmentSlotClear({x:wx-48,y:386,w:96,h:60},occupied))continue;
        ctx.fillStyle='#526e4a';
        for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(sx-26+i*13,397-(i%2)*8,15,11,.2*i,0,Math.PI*2);ctx.fill();}
        ctx.fillStyle='#9f5947';for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(sx-20+i*10,393-(i%2)*7,2.2,0,Math.PI*2);ctx.fill();}
      }
      for(let i=0;i<8;i++){
        const x=(i*149+95-camera*.34)%(W+60)-30,y=175+(i%3)*74+Math.sin(elapsed*2+i)*7,w=Math.sin(elapsed*9+i)*.7;
        ctx.save();ctx.translate(x,y);ctx.rotate(w);
        ctx.fillStyle='rgba(229,192,132,.72)';ctx.beginPath();ctx.ellipse(-4,0,5,3,-.6,0,Math.PI*2);ctx.ellipse(4,0,5,3,.6,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#4d6147';ctx.fillRect(-1,-3,2,6);ctx.restore();
      }

      // Интерактивные воспоминания принадлежат игровому миру, а не дальнему параллаксному фону.
      // Поэтому их экранная координата всегда рассчитывается через полное смещение камеры.
      for(const task of (level.tasks||[])){
        const sx=task.x-camera;if(sx<-100||sx>W+100)continue;
        const available=taskRequirementsMet(task);
        const near=isTaskNearPlayer(task,player);
        const taskPlatformY=Number(task.platformY??FLOOR);
        const taskBaseY=taskPlatformY-FLOOR+(taskPlatformY<FLOOR?20:0);
        const labelVisible=player&&Math.abs((player.x+player.w/2)-task.x)<=260&&Math.abs((player.y+player.h)-Number(task.platformY??FLOOR))<=110;
        ctx.save();ctx.translate(sx,taskBaseY);
        if(task.type==='memory_apple'){
          ctx.strokeStyle='#65452d';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-2,445);ctx.quadraticCurveTo(-8,424,2,410);ctx.stroke();
          ctx.fillStyle='#66804d';ctx.beginPath();ctx.ellipse(-9,421,11,5,-.4,0,Math.PI*2);ctx.ellipse(10,412,12,5,.4,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#ad4e3d';ctx.beginPath();ctx.arc(2,430,10,0,Math.PI*2);ctx.arc(12,430,8,0,Math.PI*2);ctx.fill();ctx.fillStyle='#e7c77f';ctx.fillRect(5,416,3,7);
        }else if(task.type==='memory_dovecote'){
          // Сеновал с крутой лестницей и голубятня — места, куда стремился маленький Илюша.
          ctx.fillStyle='rgba(35,47,35,.18)';ctx.beginPath();ctx.ellipse(0,450,40,6,0,0,Math.PI*2);ctx.fill();
          ctx.strokeStyle='#765338';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(24,448);ctx.lineTo(42,407);ctx.moveTo(35,448);ctx.lineTo(53,407);ctx.stroke();
          for(let i=0;i<5;i++){const y=442-i*8;ctx.beginPath();ctx.moveTo(27+i*3.6,y);ctx.lineTo(38+i*3.6,y);ctx.stroke();}
          ctx.fillStyle='#765238';ctx.fillRect(-34,414,66,36);ctx.fillStyle='#a77a4e';ctx.fillRect(-30,418,58,28);
          ctx.fillStyle='#65452f';ctx.beginPath();ctx.moveTo(-40,416);ctx.lineTo(0,390);ctx.lineTo(39,416);ctx.closePath();ctx.fill();
          ctx.fillStyle='#8e6742';ctx.fillRect(-13,379,26,18);ctx.fillStyle='#5b4431';ctx.beginPath();ctx.arc(0,388,4,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#d5c19a';ctx.fillRect(-25,427,12,10);ctx.fillRect(12,427,12,10);
          ctx.fillStyle='#e2d0a6';ctx.fillRect(-8,431,16,19);
        }else if(task.type==='memory_home'){
          ctx.fillStyle='#78583d';ctx.fillRect(-23,416,46,34);ctx.fillStyle='#a65f49';ctx.beginPath();ctx.moveTo(-30,418);ctx.lineTo(0,393);ctx.lineTo(30,418);ctx.closePath();ctx.fill();
          ctx.fillStyle='#e2d0a6';ctx.fillRect(-15,424,11,12);ctx.fillRect(5,424,11,12);ctx.fillStyle='#4d3b2b';ctx.fillRect(-4,431,9,19);ctx.strokeStyle='#d5b77e';ctx.lineWidth=2;ctx.strokeRect(-23,416,46,34);
        }else if(task.type==='memory_cache'){
          const chest=ctx.createLinearGradient(0,434,0,474);chest.addColorStop(0,available?'#9b7044':'#66543e');chest.addColorStop(1,'#493528');
          roundRect(ctx,-27,436,54,34,5,chest,available?'#e1c17d':'#9a8056');ctx.fillStyle=available?'#d8b36c':'#8c7855';ctx.fillRect(-24,448,48,4);
          ctx.fillStyle=available?'#efd48a':'#a49369';roundRect(ctx,-5,448,10,12,2,ctx.fillStyle,'#513b29');
          if(!available){
            ctx.strokeStyle='#d2c19a';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,441,7,Math.PI,0);ctx.stroke();
          }else{
            ctx.fillStyle='rgba(239,208,129,.22)';ctx.beginPath();ctx.arc(0,451,43,0,Math.PI*2);ctx.fill();
          }
        }
        const landmarkLabel=task.type==='memory_apple'?'ЯБЛОНЕВЫЙ САД':task.type==='memory_dovecote'?'СЕНОВАЛ И ГОЛУБЯТНЯ':task.type==='memory_home'?'РОДНОЙ ДОМ':'СЕМЕЙНЫЙ ЛАРЕЦ';
        if(labelVisible&&task.type!=='memory_cache'){
          ctx.font='bold 9px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
          const labelWidth=ctx.measureText(landmarkLabel).width+14;
          roundRect(ctx,-labelWidth/2,346,labelWidth,17,4,'rgba(35,48,39,.92)','#d1b77f');
          ctx.fillStyle='#f4e7c9';ctx.fillText(landmarkLabel,0,354);
        }
        if(task.done){ctx.fillStyle='rgba(42,72,50,.94)';ctx.beginPath();ctx.arc(0,384,12,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f0dfb8';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-5,384);ctx.lineTo(-1,389);ctx.lineTo(6,379);ctx.stroke();}
        else if(near&&available){ctx.fillStyle='rgba(36,48,39,.94)';roundRect(ctx,-17,365,34,25,5,ctx.fillStyle,'#d7b77c');ctx.fillStyle='#f5e6c6';ctx.font='bold 14px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('F',0,378);}
        else if(near&&!available&&task.type!=='memory_cache'){
          // A fitted, book-like plaque keeps the full task requirement inside its frame.
          const lockLabel='3 ВОСПОМИНАНИЯ';
          ctx.font='bold 9px Georgia';
          const lockLabelWidth=ctx.measureText(lockLabel).width;
          const lockPlaqueWidth=Math.max(96,Math.ceil(lockLabelWidth+24));
          const lockPlaqueY=357;
          ctx.fillStyle='rgba(36,48,39,.96)';
          roundRect(ctx,-lockPlaqueWidth/2,lockPlaqueY,lockPlaqueWidth,29,6,ctx.fillStyle,'#d0b477');
          ctx.strokeStyle='rgba(240,220,174,.48)';ctx.lineWidth=1;
          roundRect(ctx,-lockPlaqueWidth/2+3,lockPlaqueY+3,lockPlaqueWidth-6,23,4,null,ctx.strokeStyle);
          ctx.fillStyle='#f5e6c6';ctx.font='bold 9px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillText(lockLabel,0,lockPlaqueY+14);
        }
        ctx.restore();
      }

      // Дальняя усадьба и яблоневый сад: открытая природная архитектура Обломовки.
      for(const wx of [360,960,2040,2928]){
        const sx=wx-offset;if(sx<-180||sx>W+180||!clear(wx,92))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='rgba(45,57,38,.16)';ctx.beginPath();ctx.ellipse(0,444,62,8,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#75543a';ctx.fillRect(-8,310,16,136);ctx.fillStyle='#52734d';
        for(const leaf of [[-30,292,34],[0,270,42],[30,294,34],[-20,322,31],[22,322,31]]){ctx.beginPath();ctx.ellipse(leaf[0],leaf[1],leaf[2],leaf[2]*.72,0,0,Math.PI*2);ctx.fill();}
        ctx.fillStyle='#a95d49';for(let i=0;i<5;i++){const ax=-24+(i*13)%50,ay=284+(i%3)*17;ctx.beginPath();ctx.arc(ax,ay,3.2,0,Math.PI*2);ctx.fill();}
        ctx.strokeStyle='rgba(223,211,157,.65)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-2,322);ctx.lineTo(-2,430);ctx.stroke();ctx.restore();
      }
      // Небольшой деревянный дом усадьбы — дальний план, не игровой коллайдер.
      {const sx=720-offset;if(sx>-180&&sx<W+180&&clear(720,120)){ctx.save();ctx.translate(sx,0);ctx.fillStyle='rgba(45,49,35,.18)';ctx.beginPath();ctx.ellipse(0,446,116,9,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#b49a70';ctx.fillRect(-92,320,184,126);ctx.strokeStyle='#6b5038';ctx.lineWidth=4;ctx.strokeRect(-92,320,184,126);ctx.fillStyle='#7d4d3b';ctx.beginPath();ctx.moveTo(-112,322);ctx.lineTo(0,246);ctx.lineTo(112,322);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#d5c29a';ctx.fillRect(-66,342,42,38);ctx.fillRect(24,342,42,38);ctx.strokeStyle='#705239';ctx.lineWidth=3;ctx.strokeRect(-66,342,42,38);ctx.strokeRect(24,342,42,38);ctx.fillStyle='#674a34';ctx.fillRect(-15,378,32,68);ctx.fillStyle='#c9a96f';ctx.beginPath();ctx.arc(10,412,2.5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#9b7952';ctx.fillRect(-100,386,200,7);ctx.restore();}}
      // Каменные обрывы оврага видны ниже уровня земли и подчёркивают главное испытание.
      for(const edge of [1128,1692]){const sx=edge-camera;if(sx<-36||sx>W+36)continue;ctx.save();ctx.translate(sx,0);ctx.fillStyle='#75634b';ctx.beginPath();ctx.moveTo(-4,470);ctx.lineTo(24,470);ctx.lineTo(18,490);ctx.lineTo(30,510);ctx.lineTo(12,540);ctx.lineTo(-18,540);ctx.lineTo(-12,510);ctx.closePath();ctx.fill();ctx.fillStyle='#9b8965';ctx.beginPath();ctx.moveTo(-4,470);ctx.lineTo(12,478);ctx.lineTo(2,488);ctx.lineTo(20,501);ctx.lineTo(3,515);ctx.lineTo(-10,498);ctx.closePath();ctx.fill();ctx.strokeStyle='#526b43';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-8,470);ctx.quadraticCurveTo(-15,460,-23,464);ctx.moveTo(6,472);ctx.quadraticCurveTo(16,458,25,463);ctx.stroke();ctx.restore();}

    }else{
      // Чугунные фонари со стеклянными плафонами и орнаментом.
      for(const wx of [336,888,1416,1980,2520,2952]){
        const sx=wx-offset;if(!clear(wx,64)||!environmentSlotClear({x:wx-24,y:254,w:72,h:204},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='rgba(34,31,26,.17)';ctx.beginPath();ctx.ellipse(0,448,22,5,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#4a4b41';ctx.fillRect(-4,266,8,183);
        ctx.fillStyle='#5e5948';ctx.fillRect(-9,438,18,9);
        ctx.strokeStyle='#46483f';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,278);ctx.lineTo(22,252);ctx.lineTo(36,252);ctx.stroke();
        ctx.fillStyle='#d9b66d';ctx.beginPath();ctx.arc(36,252,11,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#f4dd9e';roundRect(ctx,29,239,14,26,4,ctx.fillStyle,'#705a3a');
        ctx.fillStyle='rgba(245,208,129,.14)';ctx.beginPath();ctx.arc(36,252,34,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#b3945a';ctx.lineWidth=2;ctx.beginPath();ctx.arc(36,252,15,Math.PI,Math.PI*2);ctx.stroke();
        ctx.restore();
      }
      // Маркизы, вывески и остеклённые витрины торговых домов.
      for(const wx of [528,1080,1632,2184,2760]){
        const sx=wx-offset;if(!clear(wx,82)||!environmentSlotClear({x:wx-84,y:242,w:168,h:132},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='#74533b';roundRect(ctx,-70,283,140,12,2,ctx.fillStyle,'#cfb37a');
        const awning=['#8c4f43','#64745c','#8a684a'][Math.floor(wx/530)%3];
        ctx.fillStyle=awning;ctx.beginPath();ctx.moveTo(-65,295);ctx.lineTo(-52,265);ctx.lineTo(53,265);ctx.lineTo(66,295);ctx.closePath();ctx.fill();
        ctx.strokeStyle='#d7b779';ctx.lineWidth=2;ctx.stroke();
        for(let i=0;i<7;i++){ctx.beginPath();ctx.moveTo(-56+i*18,269);ctx.lineTo(-56+i*18,293);ctx.stroke();}
        ctx.fillStyle='#e6d6b5';roundRect(ctx,-39,243,78,17,2,ctx.fillStyle,'#77583b');
        ctx.fillStyle='#6f4935';ctx.font='bold 8px Georgia';ctx.textAlign='center';ctx.fillText(['МАСТЕРСКАЯ','ЛИТЕЙНАЯ','СКЛАД'][Math.floor(wx/530)%3],0,255);
        ctx.fillStyle='#554338';ctx.fillRect(-53,299,106,65);
        ctx.fillStyle='#9fb5ad';ctx.fillRect(-46,306,92,50);
        ctx.strokeStyle='#d4b77c';ctx.lineWidth=2;ctx.strokeRect(-46,306,92,50);
        ctx.strokeStyle='#72553a';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,306);ctx.lineTo(0,356);ctx.moveTo(-46,332);ctx.lineTo(46,332);ctx.stroke();
        ctx.fillStyle='rgba(249,231,184,.48)';ctx.fillRect(-41,310,30,4);
        ctx.fillStyle='#6b543b';ctx.fillRect(-58,361,116,7);
        ctx.restore();
      }
      // Каменные балконы с ажурными решётками и розетками.
      for(const wx of [720,1536,2376]){
        const sx=wx-offset;if(!clear(wx,56)||!environmentSlotClear({x:wx-60,y:194,w:120,h:48},occupied))continue;
        ctx.save();ctx.translate(sx,0);
        ctx.fillStyle='#51483b';ctx.fillRect(-48,203,96,7);ctx.fillStyle='#72604c';ctx.fillRect(-53,194,106,7);
        ctx.strokeStyle='#66503b';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-38,203);ctx.lineTo(-38,235);ctx.moveTo(38,203);ctx.lineTo(38,235);ctx.stroke();
        for(let i=-2;i<=2;i++){const xx=i*17;ctx.beginPath();ctx.moveTo(xx,203);ctx.lineTo(xx,231);ctx.arc(xx,235,4,-Math.PI/2,Math.PI/2);ctx.stroke();}
        ctx.strokeStyle='#b29462';ctx.lineWidth=2;ctx.strokeRect(-50,195,100,10);
        ctx.fillStyle='#d3b479';ctx.beginPath();ctx.arc(-44,194,3,0,Math.PI*2);ctx.arc(44,194,3,0,Math.PI*2);ctx.fill();
        ctx.restore();
      }
      // Дом, двор и хозяйственная зона Выборгской стороны — три необязательных бытовых дела.
      for(const task of (level.tasks||[])){
        const sx=task.x-camera;if(sx<-120||sx>W+120)continue;ctx.save();ctx.translate(sx,0);
        if(task.type==='woodpile'){
          ctx.fillStyle='rgba(37,29,22,.20)';ctx.beginPath();ctx.ellipse(0,454,46,6,0,0,Math.PI*2);ctx.fill();
          if(!task.done){
            ctx.fillStyle='#6e4a32';ctx.fillRect(-42,326,84,124);ctx.fillStyle='#9a7148';ctx.fillRect(-36,332,72,8);ctx.strokeStyle='#4b3527';ctx.lineWidth=2;ctx.strokeRect(-42,326,84,124);
            for(let i=0;i<8;i++){const yy=342+i*14,xx=(i%2?7:-7);ctx.fillStyle=i%2?'#9b7048':'#bd9160';ctx.beginPath();ctx.ellipse(xx,yy,32,7,.05,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#593d2b';ctx.stroke();ctx.fillStyle='#e0bd85';ctx.beginPath();ctx.ellipse(xx+27,yy,5,5,0,0,Math.PI*2);ctx.fill();}
          }else{ctx.fillStyle='#765338';for(let i=0;i<2;i++){ctx.beginPath();ctx.ellipse(-12+i*12,441,17,5,.04,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#d0ad78';ctx.stroke();}}
        }else if(task.type==='gate'){
          ctx.fillStyle='#78563a';ctx.fillRect(-58,326,14,144);ctx.fillRect(44,326,14,144);ctx.fillStyle='#b18b58';ctx.fillRect(-62,320,22,8);ctx.fillRect(40,320,22,8);
          if(!task.done){
            ctx.fillStyle='#5b4030';ctx.fillRect(-44,338,88,122);ctx.strokeStyle='#c09a64';ctx.lineWidth=2;ctx.strokeRect(-44,338,88,122);
            for(let i=-3;i<=3;i++){ctx.fillStyle=i%2?'#8a6040':'#9a704a';ctx.fillRect(i*12-3,342,6,114);}ctx.strokeStyle='#d0ad73';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-44,370);ctx.lineTo(44,370);ctx.moveTo(-44,420);ctx.lineTo(44,420);ctx.moveTo(-44,448);ctx.lineTo(44,448);ctx.stroke();
          }else{ctx.save();ctx.translate(-51,392);ctx.rotate(-.82);ctx.fillStyle='#76563b';ctx.fillRect(0,0,88,10);ctx.strokeStyle='#d0ad73';ctx.lineWidth=2;ctx.strokeRect(0,0,88,10);for(let i=0;i<7;i++){ctx.fillStyle='#9a704a';ctx.fillRect(5+i*12,1,6,8);}ctx.restore();}
          ctx.fillStyle='#d5b77e';ctx.beginPath();ctx.arc(task.done?-45:34,424,3,0,Math.PI*2);ctx.fill();
        }else if(task.type==='cow'){
          // Акулина доит корову во дворе Пшеницыной — часть III, глава IX.
          // Это небольшой интерактивный ориентир, а не физическая преграда.
          ctx.fillStyle='rgba(47,39,31,.18)';ctx.beginPath();ctx.ellipse(0,462,48,7,0,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#eee3ce';ctx.beginPath();ctx.ellipse(-3,431,37,22,-.04,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#786653';ctx.lineWidth=2;ctx.stroke();
          ctx.fillStyle='#51443a';ctx.beginPath();ctx.ellipse(-20,425,13,10,-.4,0,Math.PI*2);ctx.ellipse(5,440,12,8,.35,0,Math.PI*2);ctx.ellipse(15,419,9,7,.2,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#eee3ce';ctx.beginPath();ctx.ellipse(29,418,14,15,-.15,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#786653';ctx.stroke();
          ctx.fillStyle='#d5b39a';ctx.beginPath();ctx.ellipse(37,424,9,6,0,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#51443a';ctx.beginPath();ctx.arc(26,411,2.4,0,Math.PI*2);ctx.fill();
          ctx.strokeStyle='#8c7659';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(20,405);ctx.lineTo(17,398);ctx.moveTo(34,405);ctx.lineTo(38,399);ctx.stroke();
          ctx.strokeStyle='#51443a';ctx.lineWidth=5;for(const lx of [-25,-8,12,23]){ctx.beginPath();ctx.moveTo(lx,445);ctx.lineTo(lx-2,466);ctx.stroke();}
          ctx.strokeStyle='#51443a';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-38,425);ctx.quadraticCurveTo(-49,418,-47,410);ctx.stroke();
          ctx.fillStyle='#b9a17c';ctx.fillRect(-48,448,18,17);ctx.fillStyle='#d8c49f';ctx.fillRect(-50,445,22,5);ctx.strokeStyle='#806b4e';ctx.lineWidth=1.5;ctx.strokeRect(-48,448,18,17);
          if(task.done){ctx.fillStyle='#e2d4b8';ctx.beginPath();ctx.ellipse(-39,446,8,2,0,0,Math.PI*2);ctx.fill();}
        }
        const taskMarkerY=task.type==='cow'?386:330;
        if(task.done){ctx.fillStyle='rgba(42,72,50,.92)';ctx.beginPath();ctx.arc(0,taskMarkerY,13,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f0dfb8';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-6,taskMarkerY);ctx.lineTo(-1,taskMarkerY+5);ctx.lineTo(7,taskMarkerY-5);ctx.stroke();}
        else if(isTaskNearPlayer(task,player)){const promptY=task.type==='cow'?372:316;ctx.fillStyle='rgba(36,48,39,.92)';roundRect(ctx,-16,promptY,32,24,5,ctx.fillStyle,'#d7b77c');ctx.fillStyle='#f5e6c6';ctx.font='bold 14px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('F',0,promptY+12);}
        ctx.restore();
      }

    }

    // Передняя полоса оставлена только для сада и мостовой. В комнате паркет
    // уже читается в плоскости пола и не должен превращаться в полосы перед мебелью.
    for(let wx=Math.floor(camera/96)*96;wx<camera+W+120;wx+=96){
      const sx=wx-camera;if(!clear(wx,48))continue;
      if(level.kind==='room'){
        continue;
      }else if(level.kind==='garden'){
        ctx.fillStyle='rgba(61,74,45,.18)';ctx.beginPath();ctx.ellipse(sx,490,27,5,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#80965d';ctx.beginPath();ctx.moveTo(sx-5,478);ctx.lineTo(sx,466-Math.sin(elapsed*2+wx)*2);ctx.lineTo(sx+5,478);ctx.fill();
      }else{
        ctx.strokeStyle='rgba(53,49,43,.30)';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(sx-42,485);ctx.lineTo(sx+43,485);ctx.moveTo(sx-22,510);ctx.lineTo(sx+26,510);ctx.stroke();
        ctx.fillStyle='rgba(218,192,151,.12)';ctx.beginPath();ctx.ellipse(sx,488,18,3,0,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBossArenaBackdrop(boss) {
    const t = Math.max(0, Math.min(1, boss.arenaTransition / 1.65));
    ctx.save();
    ctx.globalAlpha = t;

    const wall = ctx.createLinearGradient(0,0,0,FLOOR);
    wall.addColorStop(0,'#1d292f'); wall.addColorStop(.58,'#26383a'); wall.addColorStop(1,'#4a3530');
    ctx.fillStyle = wall; ctx.fillRect(0,0,W,FLOOR);

    // Большая театральная арка и тёмная бархатная глубина сцены.
    ctx.fillStyle='#18252b';
    ctx.beginPath(); ctx.moveTo(105,390); ctx.lineTo(105,208);
    ctx.quadraticCurveTo(105,40,480,34); ctx.quadraticCurveTo(855,40,855,208);
    ctx.lineTo(855,390); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#b99355'; ctx.lineWidth=7; ctx.stroke();
    ctx.strokeStyle='rgba(236,211,157,.55)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(126,388); ctx.lineTo(126,209); ctx.quadraticCurveTo(126,60,480,55); ctx.quadraticCurveTo(834,60,834,209); ctx.lineTo(834,388); ctx.stroke();

    // Панели задника с дамасским геометрическим орнаментом.
    for (let x=160; x<830; x+=112) {
      ctx.fillStyle=(Math.floor(x/112)%2)?'#2a3b39':'#304342';
      roundRect(ctx,x,105,82,265,9,ctx.fillStyle,'rgba(191,151,88,.55)');
      ctx.strokeStyle='rgba(211,180,119,.35)'; ctx.lineWidth=1.2;
      for(let y=128;y<350;y+=42){
        ctx.beginPath();ctx.moveTo(x+41,y);ctx.lineTo(x+58,y+14);ctx.lineTo(x+41,y+28);ctx.lineTo(x+24,y+14);ctx.closePath();ctx.stroke();
      }
    }

    // Позолоченные колонны и бра по бокам.
    for (const x of [70,890]) {
      ctx.fillStyle='#6b4c32'; roundRect(ctx,x-17,116,34,300,7,ctx.fillStyle,'#c7a263');
      ctx.fillStyle='#c5a36b'; ctx.fillRect(x-25,112,50,12); ctx.fillRect(x-24,405,48,13);
      ctx.strokeStyle='#dfc18a'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(x,210); ctx.lineTo(x,260); ctx.stroke();
      ctx.fillStyle='#f0cb78'; ctx.beginPath(); ctx.arc(x,200,9,0,Math.PI*2); ctx.fill();
      const glow=ctx.createRadialGradient(x,200,2,x,200,78);glow.addColorStop(0,'rgba(250,207,118,.24)');glow.addColorStop(1,'rgba(250,207,118,0)');
      ctx.fillStyle=glow;ctx.fillRect(x-78,122,156,156);
    }

    // Прожекторы и золотая пыль в воздухе.
    for (const x of [245,715]) {
      const beam=ctx.createRadialGradient(x,92,8,x,310,230);
      beam.addColorStop(0,'rgba(255,221,153,.22)');beam.addColorStop(1,'rgba(255,221,153,0)');
      ctx.fillStyle=beam;ctx.fillRect(x-230,80,460,340);
      ctx.fillStyle='#d3b37a';ctx.beginPath();ctx.arc(x,72,8,0,Math.PI*2);ctx.fill();
    }

    // Декоративный медальон в центре пола задаёт место поединка.
    ctx.globalAlpha = t;
    ctx.strokeStyle='rgba(218,184,119,.62)';ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(485,FLOOR-4,212,34,0,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.ellipse(485,FLOOR-4,170,24,0,0,Math.PI*2);ctx.stroke();
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8, px=485+Math.cos(a)*190, py=FLOOR-4+Math.sin(a)*28;
      ctx.fillStyle='rgba(223,190,126,.66)';ctx.beginPath();ctx.arc(px,py,3,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();

    // Бархатный занавес эффектно раздвигается от центра к кулисам.
    const curtain = Math.max(0, 1 - t*1.12);
    if (curtain > 0) {
      const panel = W*.51*curtain;
      ctx.save(); ctx.globalAlpha = curtain;
      const leftGrad=ctx.createLinearGradient(0,0,panel,0);leftGrad.addColorStop(0,'#401f29');leftGrad.addColorStop(1,'#733746');
      const rightGrad=ctx.createLinearGradient(W-panel,0,W,0);rightGrad.addColorStop(0,'#733746');rightGrad.addColorStop(1,'#401f29');
      ctx.fillStyle=leftGrad;ctx.fillRect(0,0,panel,FLOOR);
      ctx.fillStyle=rightGrad;ctx.fillRect(W-panel,0,panel,FLOOR);
      ctx.strokeStyle='rgba(224,188,119,.65)';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(panel-8,0);ctx.lineTo(panel-8,FLOOR);ctx.moveTo(W-panel+8,0);ctx.lineTo(W-panel+8,FLOOR);ctx.stroke();
      for(let x=14;x<panel;x+=26){ctx.strokeStyle='rgba(18,18,22,.20)';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+9,FLOOR);ctx.stroke();}
      for(let x=W-14;x>W-panel;x-=26){ctx.strokeStyle='rgba(18,18,22,.20)';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x-9,FLOOR);ctx.stroke();}
      ctx.restore();
    }
  }

  function drawPlatforms(){
    if (level.boss && level.boss.active) {
      ctx.fillStyle='#392d2b';ctx.fillRect(0,FLOOR,W,H-FLOOR);
      ctx.fillStyle='#9c7547';ctx.fillRect(0,FLOOR,W,6);
      ctx.fillStyle='rgba(223,188,126,.15)';
      for(let x=-80;x<W+120;x+=110){
        ctx.beginPath();ctx.moveTo(x,FLOOR+9);ctx.lineTo(x+42,FLOOR+36);ctx.lineTo(x+84,FLOOR+9);ctx.lineTo(x+42,FLOOR+2);ctx.closePath();ctx.fill();
      }
      ctx.strokeStyle='rgba(222,185,121,.32)';ctx.lineWidth=1;
      for(let x=0;x<W;x+=72){ctx.beginPath();ctx.moveTo(x,FLOOR+7);ctx.lineTo(x,FLOOR+70);ctx.stroke();}
      ctx.strokeStyle='rgba(235,208,157,.22)';ctx.beginPath();ctx.moveTo(0,FLOOR+31);ctx.lineTo(W,FLOOR+31);ctx.stroke();
      return;
    }
    for(const p of level.platforms){
      const x=p.x-camera;if(x+p.w< -20||x>W+20)continue;
      if(p.y===FLOOR){
        let fill=level.kind==='room'?'#6d5038':level.kind==='garden'?'#725d3d':'#66615a';
        ctx.fillStyle=fill;ctx.fillRect(x,p.y,p.w,p.h);
        ctx.fillStyle=level.kind==='room'?'#9a7951':level.kind==='garden'?'#77965d':'#8e8879';ctx.fillRect(x,p.y,p.w,12);
        if(level.kind==='room'){
          // Паркет «ёлочкой»: короткие диагональные стыки вместо длинных линий,
          // которые выглядели как случайные палки на полу.
          ctx.strokeStyle='rgba(42,29,20,.34)';ctx.lineWidth=1.2;
          for(let row=0;row<3;row++){
            const yy=p.y+18+row*18;
            for(let xx=x+12+(row%2)*18;xx<x+p.w-24;xx+=36){
              ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx+9,yy+7);ctx.lineTo(xx+18,yy);ctx.stroke();
            }
          }
          ctx.strokeStyle='rgba(225,186,126,.14)';ctx.lineWidth=1;
          for(let xx=x+36;xx<x+p.w-12;xx+=72){ctx.beginPath();ctx.moveTo(xx,p.y+15);ctx.lineTo(xx-5,p.y+p.h-5);ctx.stroke();}
        } else if(level.kind==='garden'){
          ctx.fillStyle='#9eaa67';for(let xx=x+12;xx<x+p.w;xx+=24){ctx.beginPath();ctx.moveTo(xx,p.y+4);ctx.lineTo(xx+5,p.y-4);ctx.lineTo(xx+8,p.y+5);ctx.fill();}
          ctx.fillStyle='#594d36';ctx.fillRect(x,p.y+13,p.w,p.h-13);
        } else {
          ctx.strokeStyle='rgba(36,38,35,.38)';ctx.lineWidth=2;
          for(let xx=x+12;xx<x+p.w;xx+=36){ctx.beginPath();ctx.moveTo(xx,p.y+12);ctx.lineTo(xx+12,p.y+70);ctx.stroke();}
          ctx.fillStyle='#514e49';ctx.fillRect(x,p.y+11,p.w,p.h-11);
        }
      } else if(level.kind==='room'){
        // Приподнятые поверхности в комнате — крышки сундуков, комодов и низких столиков.
        const furniture=ctx.createLinearGradient(0,p.y,0,p.y+p.h);
        furniture.addColorStop(0,'#b18a57');furniture.addColorStop(.22,'#80603d');furniture.addColorStop(1,'#493122');
        roundRect(ctx,x,p.y,p.w,p.h,4,furniture,'#3a281c');
        ctx.fillStyle='#d7b77d';ctx.fillRect(x+5,p.y+2,p.w-10,3);
        ctx.strokeStyle='rgba(235,204,148,.65)';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(x+9,p.y+8);ctx.lineTo(x+p.w-9,p.y+8);ctx.stroke();
        for(const studX of [x+11,x+p.w-11]){
          ctx.fillStyle='#e3c47f';ctx.beginPath();ctx.arc(studX,p.y+13,1.8,0,Math.PI*2);ctx.fill();
        }
      } else if(level.kind==='garden'){
        // В Обломовке платформы выглядят как толстые корни и старые ветви.
        const bark=ctx.createLinearGradient(0,p.y-2,0,p.y+p.h);
        bark.addColorStop(0,'#9b8a52');bark.addColorStop(.35,'#675638');bark.addColorStop(1,'#403729');
        ctx.fillStyle=bark;ctx.strokeStyle='#51452d';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x+2,p.y+7);ctx.quadraticCurveTo(x+p.w*.2,p.y-3,x+p.w*.42,p.y+3);
        ctx.quadraticCurveTo(x+p.w*.72,p.y-2,x+p.w-2,p.y+6);ctx.lineTo(x+p.w-5,p.y+p.h-3);
        ctx.quadraticCurveTo(x+p.w*.55,p.y+p.h+2,x+4,p.y+p.h-2);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle='#b1b16e';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x+8,p.y+6);ctx.quadraticCurveTo(x+p.w*.5,p.y,x+p.w-8,p.y+6);ctx.stroke();
        for(let leafX=x+24;leafX<x+p.w-12;leafX+=48){
          ctx.fillStyle='#82975c';ctx.beginPath();ctx.ellipse(leafX,p.y+3,7,3,-.25,0,Math.PI*2);ctx.fill();
        }
      } else {
        // На Невском приподнятые поверхности — грубые настилы временных лесов.
        const plank=ctx.createLinearGradient(0,p.y,0,p.y+p.h);
        plank.addColorStop(0,'#b18b5c');plank.addColorStop(.25,'#806044');plank.addColorStop(1,'#4c3a2b');
        roundRect(ctx,x,p.y,p.w,p.h,2,plank,'#3c3025');
        ctx.fillStyle='#d2ad78';ctx.fillRect(x+2,p.y+2,p.w-4,3);
        ctx.strokeStyle='rgba(40,29,21,.55)';ctx.lineWidth=1;
        for(let seam=x+24;seam<x+p.w;seam+=48){ctx.beginPath();ctx.moveTo(seam,p.y+6);ctx.lineTo(seam,p.y+p.h-2);ctx.stroke();}
        ctx.fillStyle='#d0ae7c';
        for(const studX of [x+9,x+p.w-9]){ctx.beginPath();ctx.arc(studX,p.y+11,1.8,0,Math.PI*2);ctx.fill();}
      }
    }
  }

  function drawCoin(coin){
    if(coin.collected)return;
    const y=coin.y+Math.sin(elapsed*3+coin.phase)*3;
    const x=coin.x-camera;
    ctx.save();ctx.translate(x,y);ctx.scale(.78+Math.abs(Math.sin(elapsed*4+coin.phase))*.22,1);
    ctx.fillStyle='rgba(65,49,24,.25)';ctx.beginPath();ctx.ellipse(2,13,9,3,0,0,Math.PI*2);ctx.fill();
    const g=ctx.createRadialGradient(-3,-5,1,0,0,12);g.addColorStop(0,'#fff0a8');g.addColorStop(.55,'#efc45c');g.addColorStop(1,'#a86d27');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#8d5d29';ctx.lineWidth=1.4;ctx.stroke();
    ctx.fillStyle='#8f632e';ctx.font='bold 11px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('₽',0,1);
    ctx.restore();
  }

  function updateRoomVases(dt,p){
    for(const h of level.hazards){
      if(h.vaseState==='shelf'&&Math.abs((p.x+p.w/2)-(h.x+h.w/2))<190){
        h.vaseState='falling';h.vaseVy=0;h.vaseAngle=0;playSound('porcelainFall');
      }
      if(h.vaseState==='falling'){
        h.vaseVy+=980*dt;h.vaseY+=h.vaseVy*dt;h.vaseAngle+=3.8*dt;
        if(h.vaseY>=FLOOR-39){
          h.vaseY=FLOOR-39;h.vaseState='breaking';h.breakTimer=.34;playSound('porcelainBreak');
          const cx=h.x+h.w/2;
          for(let i=0;i<9;i++)particles.push({x:cx+(i-4)*5,y:FLOOR-9,vx:(i-4)*42,vy:-95-Math.abs(i-4)*8,life:.42,max:.42,color:i%2?'#d8e1d7':'#f1e7d2',size:2+(i%3)});
        }
      }else if(h.vaseState==='breaking'){
        h.breakTimer=Math.max(0,h.breakTimer-dt);
        if(h.breakTimer===0)h.vaseState='broken';
      }
    }
  }

  function drawRoomVase(h,x){
    const cx=x+h.w/2, shelfY=278;
    ctx.save();
    // Небольшая настенная полка с кронштейнами делает источник опасности очевидным.
    ctx.fillStyle='rgba(35,25,19,.24)';ctx.beginPath();ctx.ellipse(cx,shelfY+8,28,4,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#5a402b';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(cx-16,shelfY+2);ctx.lineTo(cx-13,shelfY-11);ctx.moveTo(cx+16,shelfY+2);ctx.lineTo(cx+13,shelfY-11);ctx.stroke();
    roundRect(ctx,cx-25,shelfY-5,50,7,2,'#9b7045','#d0aa6d');
    const drawVessel=(vx,vy,angle,alpha=1)=>{
      ctx.save();ctx.globalAlpha=alpha;ctx.translate(vx,vy);ctx.rotate(angle);
      const glaze=ctx.createLinearGradient(-14,-32,14,0);glaze.addColorStop(0,'#f3ead4');glaze.addColorStop(.38,'#b7d0cd');glaze.addColorStop(.72,'#e5e0cc');glaze.addColorStop(1,'#789b9a');
      ctx.fillStyle=glaze;ctx.strokeStyle='#526e6b';ctx.lineWidth=1.8;
      ctx.beginPath();ctx.moveTo(-5,-34);ctx.lineTo(5,-34);ctx.lineTo(7,-25);ctx.quadraticCurveTo(20,-12,13,-2);ctx.quadraticCurveTo(0,5,-13,-2);ctx.quadraticCurveTo(-20,-12,-7,-25);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.strokeStyle='#b48b55';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,-33,6,2,0,0,Math.PI*2);ctx.stroke();
      ctx.strokeStyle='rgba(255,249,225,.9)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(-8,-20);ctx.quadraticCurveTo(0,-25,8,-20);ctx.stroke();
      ctx.fillStyle='#8c5549';ctx.beginPath();ctx.arc(0,-13,3,0,Math.PI*2);ctx.fill();
      ctx.restore();
    };
    if(h.vaseState==='shelf')drawVessel(cx,shelfY-7,0);
    else if(h.vaseState==='falling')drawVessel(cx,h.vaseY+34,h.vaseAngle);
    else if(h.vaseState==='breaking'){
      const t=1-h.breakTimer/.34;ctx.globalAlpha=1-t*.55;
      for(let i=0;i<6;i++){
        ctx.save();ctx.translate(cx+(i-2.5)*11,FLOOR-13-Math.sin(t*Math.PI)*(18+(i%3)*7));ctx.rotate((i-2.5)*.24+t*(i%2?1:-1));
        ctx.fillStyle=i%2?'#d6e0d9':'#f0e7d4';ctx.strokeStyle='#637d7a';ctx.lineWidth=1.2;
        ctx.beginPath();ctx.moveTo(-7,5);ctx.lineTo(-3,-8);ctx.lineTo(2,-3);ctx.lineTo(8,-7);ctx.lineTo(6,7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawHazards(){
    for(const h of level.hazards){
      const x=h.x-camera;
      if(x+h.w<-24||x>W+24)continue;
      const phase=elapsed*7.2+h.x*.017;
      const pulse=.5+.5*Math.sin(phase);
      const flash=Math.max(0,Math.sin(elapsed*12.5+h.x*.031));
      ctx.save();

      // Every obstacle gets a subtle danger glow that pulses independently.
      if(level.kind!=='room'){
        const dangerGlow=ctx.createRadialGradient(x+h.w/2,h.y+h.h*.1,4,x+h.w/2,h.y+h.h*.1,h.w*.78);
        dangerGlow.addColorStop(0,'rgba(188,49,38,'+(.10+.13*pulse)+')');
        dangerGlow.addColorStop(.58,'rgba(135,30,27,'+(.07+.07*pulse)+')');
        dangerGlow.addColorStop(1,'rgba(105,20,20,0)');
        ctx.fillStyle=dangerGlow;ctx.fillRect(x-18,h.y-48,h.w+36,h.h+76);
      }

      // Sage-green arrows below the beam mark the safe crouching passage.
      const routeY=Math.min(FLOOR-12,h.y+h.h+14);
      if(level.kind!=='room'){
      ctx.save();
      ctx.globalAlpha=.5+.3*pulse;
      ctx.fillStyle='rgba(111,157,103,.20)';
      roundRect(ctx,x+12,routeY-6,h.w-24,12,6,ctx.fillStyle,null);
      ctx.strokeStyle='rgba(180,211,143,.86)';ctx.lineWidth=1.6;ctx.lineCap='round';ctx.lineJoin='round';
      ctx.beginPath();ctx.moveTo(x+12,routeY);ctx.lineTo(x+h.w-12,routeY);ctx.stroke();
      const arrowOffset=(elapsed*24+h.x*.07)%24;
      for(let ax=x+24+arrowOffset;ax<x+h.w-12;ax+=24){
        ctx.beginPath();ctx.moveTo(ax-4,routeY-3);ctx.lineTo(ax,routeY);ctx.lineTo(ax-4,routeY+3);ctx.stroke();
      }
      ctx.restore();
      }

      if(level.kind==='room'&&h.vaseState!=='broken'){
        drawRoomVase(h,x);
      }else if(level.kind==='room'){
        // После падения остаются узнаваемые бело-голубые осколки фарфоровой вазы.
        // Контрастные острые края и разбросанные фрагменты читаются как опасность с первого взгляда.
        const pulse=.5+.5*Math.sin(elapsed*4+h.x*.021);
        const floorY=FLOOR-2;
        ctx.fillStyle='rgba(35,25,20,.26)';ctx.beginPath();ctx.ellipse(x+h.w/2,floorY,h.w*.62,5,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='rgba(44,55,53,.28)';ctx.beginPath();ctx.ellipse(x+h.w*.5,floorY-2,h.w*.43,3,0,0,Math.PI*2);ctx.fill();
        const porcelain=ctx.createLinearGradient(0,FLOOR-30,0,FLOOR-3);
        porcelain.addColorStop(0,'#fff0d6');porcelain.addColorStop(.5,'#c9d6d0');porcelain.addColorStop(1,'#829b9a');
        // Крупный фрагмент корпуса вазы помогает прочитать источник осколков, а не принять их за случайные камни.
        const vaseX=x+h.w*.5;
        ctx.fillStyle=porcelain;ctx.strokeStyle='#536d6d';ctx.lineWidth=1.8;
        ctx.beginPath();ctx.moveTo(vaseX-17,FLOOR-3);ctx.lineTo(vaseX-20,FLOOR-14);ctx.lineTo(vaseX-13,FLOOR-23);ctx.lineTo(vaseX-7,FLOOR-15);ctx.lineTo(vaseX-1,FLOOR-27);ctx.lineTo(vaseX+6,FLOOR-16);ctx.lineTo(vaseX+13,FLOOR-22);ctx.lineTo(vaseX+20,FLOOR-12);ctx.lineTo(vaseX+16,FLOOR-3);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle='rgba(69,124,132,.9)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(vaseX-11,FLOOR-9);ctx.quadraticCurveTo(vaseX,FLOOR-16,vaseX+11,FLOOR-8);ctx.stroke();
        const shards=[
          [x+h.w*.12,FLOOR-8,15,20,-.35],[x+h.w*.32,FLOOR-7,18,24,.22],
          [x+h.w*.55,FLOOR-9,16,22,-.18],[x+h.w*.78,FLOOR-7,17,19,.38],
          [x+h.w*.91,FLOOR-5,10,14,-.2]
        ];
        for(let i=0;i<shards.length;i++){
          const [sx,sy,sw,sh,rot]=shards[i];
          ctx.save();ctx.translate(sx,sy);ctx.rotate(rot);
          ctx.fillStyle=porcelain;ctx.strokeStyle='#536d6d';ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(-sw*.55,sh*.42);ctx.lineTo(-sw*.18,-sh*.5);ctx.lineTo(sw*.08,-sh*.12);ctx.lineTo(sw*.52,-sh*.38);ctx.lineTo(sw*.38,sh*.48);ctx.closePath();ctx.fill();ctx.stroke();
          ctx.strokeStyle='rgba(76,132,137,.9)';ctx.lineWidth=1.4;
          ctx.beginPath();ctx.moveTo(-sw*.12,-sh*.28);ctx.lineTo(sw*.12,sh*.22);ctx.stroke();
          ctx.restore();
        }
        // Несколько мелких сколов и холодные блики подчёркивают острые кромки.
        for(let i=0;i<4;i++){
          const sx=x+8+i*(h.w-16)/3,sy=FLOOR-5-(i%2)*3;
          ctx.fillStyle='#e7e2ca';ctx.beginPath();ctx.moveTo(sx-4,sy);ctx.lineTo(sx+1,sy-7-(i%2)*2);ctx.lineTo(sx+5,sy+1);ctx.closePath();ctx.fill();
        }
        ctx.globalAlpha=.35+.4*pulse;ctx.strokeStyle='#e9d8a9';ctx.lineWidth=1.2;
        for(const sx of [x+h.w*.2,x+h.w*.72]){ctx.beginPath();ctx.moveTo(sx-3,FLOOR-25);ctx.lineTo(sx+2,FLOOR-30);ctx.stroke();}
      }else if(level.kind==='garden'){
        // The old branch flexes like a living snare; thorny vines twitch below it.
        const branchSway=Math.sin(elapsed*4.8+h.x*.018)*3.2;
        const twitch=Math.sin(elapsed*11+h.x*.023);
        ctx.fillStyle='rgba(18,30,14,.32)';
        ctx.beginPath();ctx.ellipse(x+h.w/2,h.y+h.h+7,h.w*.58,6,0,0,Math.PI*2);ctx.fill();

        const branch=ctx.createLinearGradient(0,h.y-35,0,h.y+12);
        branch.addColorStop(0,'#927342');branch.addColorStop(.35,'#594329');branch.addColorStop(1,'#29271d');
        ctx.strokeStyle=branch;ctx.lineWidth=18;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(x-9,h.y-8+branchSway*.35);ctx.quadraticCurveTo(x+h.w*.46,h.y-37+branchSway,x+h.w+9,h.y-7-branchSway*.25);ctx.stroke();
        ctx.strokeStyle='#b59456';ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(x+1,h.y-15+branchSway*.35);ctx.quadraticCurveTo(x+h.w*.5,h.y-38+branchSway,x+h.w-1,h.y-14-branchSway*.25);ctx.stroke();

        // Red warning thorns point down from the branch.
        const thornCount=Math.max(4,Math.floor(h.w/17));
        for(let i=0;i<thornCount;i++){
          const tx=x+6+i*(h.w-12)/Math.max(1,thornCount-1);
          const ty=h.y-5+Math.sin(elapsed*7+i*1.3+h.x*.02)*2.4;
          const length=11+(i%2)*4;
          ctx.fillStyle=i%2?'#8f4735':'#b16a3d';
          ctx.beginPath();ctx.moveTo(tx-3,ty-4);ctx.quadraticCurveTo(tx+1,ty+1,tx+2+twitch*1.1,ty+length);ctx.quadraticCurveTo(tx-2,ty+8,tx-3,ty-4);ctx.closePath();ctx.fill();
          ctx.strokeStyle='rgba(221,91,54,'+(.4+.45*pulse)+')';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(tx,ty+2);ctx.lineTo(tx+2+twitch,ty+length-1);ctx.stroke();
        }

        // Leaves shake, curl and flash crimson at the edges.
        const leafCount=Math.max(4,Math.floor(h.w/15));
        for(let i=0;i<leafCount;i++){
          const lx=x+7+i*(h.w-14)/Math.max(1,leafCount-1);
          const sway=Math.sin(elapsed*8.5+i*1.7+h.x*.021)*3.2;
          const ly=h.y-22-Math.sin(i*.8)*7+branchSway*.35;
          ctx.save();ctx.translate(lx+sway,ly);ctx.rotate(Math.sin(elapsed*9+i*2)*.24);
          ctx.fillStyle=i%2?'#456a39':'#6f8247';
          ctx.beginPath();ctx.ellipse(0,0,11,5.5,0,0,Math.PI*2);ctx.fill();
          ctx.strokeStyle='rgba(210,205,130,.7)';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(7,0);ctx.stroke();
          ctx.fillStyle='rgba(176,49,35,'+(.24+.45*pulse)+')';
          ctx.beginPath();ctx.arc(7,0,1.8,0,Math.PI*2);ctx.fill();
          ctx.restore();
        }

        // Biting insects hide in the leaves; ruby eyes and snapping mandibles signal danger from above.
        for(let i=0;i<3;i++){
          const bx=x+h.w*(.2+i*.3);
          const bob=Math.sin(elapsed*5.5+i*1.9+h.x*.02)*2.8;
          const by=h.y-48+Math.abs(Math.sin(elapsed*3+i*1.4))*2.2+bob*.35;
          const bite=.5+.5*Math.sin(elapsed*10+i*2.3+h.x*.015);
          ctx.save();ctx.translate(bx,by);ctx.rotate(Math.sin(elapsed*4+i)*.08);
          ctx.fillStyle='rgba(20,19,14,.28)';ctx.beginPath();ctx.ellipse(0,10,11,3,0,0,Math.PI*2);ctx.fill();
          const shell=ctx.createLinearGradient(-7,-8,8,8);
          shell.addColorStop(0,'#927444');shell.addColorStop(.42,'#3e4c2b');shell.addColorStop(1,'#17271e');
          ctx.fillStyle=shell;ctx.strokeStyle='#c19a5e';ctx.lineWidth=1.3;
          ctx.beginPath();ctx.ellipse(0,0,9,7,0,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.fillStyle='rgba(220,53,39,'+(.65+.3*pulse)+')';
          ctx.beginPath();ctx.arc(-4,-2,2.1,0,Math.PI*2);ctx.arc(4,-2,2.1,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#ffbe75';ctx.beginPath();ctx.arc(-4,-2,.75,0,Math.PI*2);ctx.arc(4,-2,.75,0,Math.PI*2);ctx.fill();
          const mandibleOpen=2+bite*4;
          ctx.strokeStyle='#df9d5a';ctx.lineWidth=2.2;ctx.lineCap='round';
          ctx.beginPath();
          ctx.moveTo(-3,6);ctx.quadraticCurveTo(-6-mandibleOpen,11+bite*2,-2,14+bite*2);
          ctx.moveTo(3,6);ctx.quadraticCurveTo(6+mandibleOpen,11+bite*2,2,14+bite*2);
          ctx.stroke();
          ctx.strokeStyle='#e1b06b';ctx.lineWidth=1.3;
          ctx.beginPath();ctx.moveTo(-4,-5);ctx.quadraticCurveTo(-9,-12-bob,-12,-12-bob);ctx.moveTo(4,-5);ctx.quadraticCurveTo(9,-12-bob,12,-12-bob);ctx.stroke();
          ctx.restore();
        }

        // Two tendrils swing down with pointed thorns at their ends.
        for(let i=0;i<3;i++){
          const vineX=x+(i===0?13:h.w-13);
          const vineSwing=Math.sin(elapsed*6.8+i*2.7+h.x*.019)*4;
          const endY=h.y+h.h-2+Math.sin(elapsed*8+i*2)*1.2;
          ctx.strokeStyle='#506b37';ctx.lineWidth=3;
          ctx.beginPath();ctx.moveTo(vineX,h.y-6);ctx.quadraticCurveTo(vineX-8+vineSwing,h.y+10,vineX+vineSwing,endY-5);ctx.stroke();
          ctx.fillStyle='#a34e35';
          ctx.beginPath();ctx.moveTo(vineX+vineSwing-4,endY-7);ctx.lineTo(vineX+vineSwing,endY+1);ctx.lineTo(vineX+vineSwing+4,endY-7);ctx.closePath();ctx.fill();
        }

      }else{
        // Wooden Nevsky scaffolding shivers under tension; loosened braces swing.
        const shake=Math.sin(elapsed*12+h.x*.024)*2.4;
        const rattle=Math.sin(elapsed*17+h.x*.013)*1.8;
        ctx.fillStyle='rgba(19,18,14,.34)';
        ctx.beginPath();ctx.ellipse(x+h.w/2,h.y+h.h+9,h.w*.57,6,0,0,Math.PI*2);ctx.fill();

        const timber=ctx.createLinearGradient(0,h.y-25,0,h.y+h.h+18);
        timber.addColorStop(0,'#c09255');timber.addColorStop(.4,'#79502f');timber.addColorStop(1,'#30241c');
        ctx.save();ctx.translate(shake,0);
        // Stress glow along the overhead crosspiece.
        ctx.fillStyle='rgba(172,46,30,'+(.10+.16*pulse)+')';
        roundRect(ctx,x-4,h.y-28,h.w+8,10,2,ctx.fillStyle,null);
        roundRect(ctx,x+5,h.y-12,9,h.h+12,2,timber,'#30231b');
        roundRect(ctx,x+h.w-14,h.y-12,9,h.h+12,2,timber,'#30231b');
        roundRect(ctx,x+1,h.y-24,h.w-2,16,2,timber,'#2f241c');

        ctx.strokeStyle='#d6b17b';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x+8,h.y-17);ctx.lineTo(x+h.w-8,h.y-17);ctx.stroke();
        // Broken splinters jut upward from the beam so its top cannot be mistaken for a platform.
        for(let i=0;i<4;i++){
          const sx=x+12+i*(h.w-24)/3;
          const sway=Math.sin(elapsed*11+i*2+h.x*.02)*1.5;
          ctx.fillStyle=i%2?'#95663d':'#bb8950';
          ctx.beginPath();ctx.moveTo(sx-4,h.y-22);ctx.lineTo(sx+sway,h.y-39-(i%2)*5);ctx.lineTo(sx+4,h.y-22);ctx.closePath();ctx.fill();
          ctx.strokeStyle='rgba(229,88,48,'+(.3+.5*flash)+')';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.moveTo(sx,h.y-23);ctx.lineTo(sx+sway,h.y-37);ctx.stroke();
        }

        // A cracked, unstable stack of old bricks teeters on the scaffold.
        for(let i=0;i<3;i++){
          const brickW=h.w*.31,brickH=10,bx=x+8+i*(h.w-16)/3;
          const bob=Math.sin(elapsed*7+i*2.1+h.x*.016)*1.8;
          const tilt=Math.sin(elapsed*5+i*1.7+h.x*.02)*.055;
          ctx.save();ctx.translate(bx+brickW/2,h.y-34+bob);ctx.rotate(tilt);
          const brick=ctx.createLinearGradient(0,-brickH/2,0,brickH/2);
          brick.addColorStop(0,'#b86f4c');brick.addColorStop(1,'#6d392c');
          roundRect(ctx,-brickW/2,-brickH/2,brickW,brickH,2,brick,'#3e2922');
          ctx.strokeStyle='rgba(241,183,135,.62)';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(-brickW*.28,-1);ctx.lineTo(-brickW*.08,-4);ctx.lineTo(brickW*.05,1);ctx.lineTo(brickW*.2,-2);ctx.stroke();
          ctx.restore();
        }
        // A loose stone and a short swinging hook complete the falling-masonry warning.
        ctx.save();ctx.translate(x+h.w*.5,h.y-49+Math.sin(elapsed*8+h.x*.02)*2.5);
        ctx.rotate(Math.sin(elapsed*6+h.x*.01)*.12);
        ctx.fillStyle='#a95d43';ctx.strokeStyle='#e4b080';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(-10,4);ctx.lineTo(-7,-7);ctx.lineTo(5,-9);ctx.lineTo(11,1);ctx.lineTo(3,7);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle='rgba(49,28,21,.85)';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(-4,-4);ctx.lineTo(0,0);ctx.lineTo(-2,5);ctx.moveTo(0,0);ctx.lineTo(7,-3);ctx.stroke();
        ctx.restore();
        // Rope lashings visibly vibrate.
        for(const tieX of [x+10,x+h.w-10]){
          ctx.strokeStyle='#cfb07a';ctx.lineWidth=3;
          ctx.beginPath();ctx.moveTo(tieX-5+shake,h.y-10);ctx.lineTo(tieX+5+shake,h.y-1+rattle);ctx.moveTo(tieX+5+shake,h.y-10);ctx.lineTo(tieX-5+shake,h.y-1+rattle);ctx.stroke();
          ctx.strokeStyle='#e5cda0';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(tieX+shake,h.y-6,5,0,Math.PI*2);ctx.stroke();
        }
        ctx.strokeStyle='#4b3425';ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(x+15,h.y-6);ctx.lineTo(x+h.w-15,h.y+h.h-2);ctx.stroke();
        ctx.restore();

        // A few animated splinters and red stress sparks communicate imminent collapse.
        ctx.fillStyle='rgba(238,91,48,'+(.28+.55*flash)+')';
        for(let i=0;i<3;i++){
          const sx=x+h.w*(.22+i*.28)+Math.sin(elapsed*14+i*2)*3;
          const sy=h.y-22+Math.cos(elapsed*11+i)*3;
          ctx.beginPath();ctx.moveTo(sx-3,sy);ctx.lineTo(sx,sy-5-flash*2);ctx.lineTo(sx+2,sy+2);ctx.closePath();ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function drawEnemy(e){
    if(!e.alive||(e.tutorialVisitor&&!e.spawned))return;
    const x=e.x-camera,y=e.y,step=Math.sin(elapsed*10+e.phase);
    ctx.save();ctx.translate(x+e.w/2,y+e.h/2);if(e.dir<0)ctx.scale(-1,1);
    if(e.type==='dust'){
      // Летящее облако пыли с завихрениями и отдельными пылинками.
      const drift=Math.sin(elapsed*3.1+e.phase)*3;
      ctx.fillStyle='rgba(55,55,49,.12)';ctx.beginPath();ctx.ellipse(0,13,25,5,0,0,Math.PI*2);ctx.fill();
      const cloud=ctx.createRadialGradient(-4,-7,3,0,0,28);
      cloud.addColorStop(0,'rgba(226,219,196,.94)');cloud.addColorStop(.58,'rgba(145,145,128,.78)');cloud.addColorStop(1,'rgba(91,97,88,.12)');
      ctx.fillStyle=cloud;ctx.beginPath();
      ctx.arc(-14,2,12,0,Math.PI*2);ctx.arc(-4,-8,15,0,Math.PI*2);ctx.arc(10,-5,13,0,Math.PI*2);ctx.arc(16,5,9,0,Math.PI*2);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(245,233,199,.72)';ctx.lineWidth=1.3;
      ctx.beginPath();ctx.arc(-2,-4,16+Math.sin(elapsed*4+e.phase)*2,.35,2.1);ctx.stroke();
      ctx.strokeStyle='rgba(70,78,71,.34)';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.arc(3,1,11+Math.cos(elapsed*3+e.phase)*2,3.2,5.7);ctx.stroke();
      for(let i=0;i<8;i++){
        const a=elapsed*1.8+e.phase+i*Math.PI/4,r=13+(i%3)*4;
        const px=Math.cos(a)*r+drift,py=Math.sin(a)*r*.58-2;
        ctx.fillStyle=i%2?'rgba(246,227,181,.85)':'rgba(76,84,76,.58)';
        ctx.beginPath();ctx.arc(px,py,1+(i%3)*.45,0,Math.PI*2);ctx.fill();
      }

    }else if(e.type==='mouse'){
      // Маленькая домовая мышь: мягкая шерсть, ушки, лапки, усы и длинный хвост.
      ctx.fillStyle='rgba(41,32,25,.22)';ctx.beginPath();ctx.ellipse(0,11,22,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#8c6b59';ctx.lineWidth=2.2;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-14,4);ctx.quadraticCurveTo(-27,4+Math.sin(elapsed*8+e.phase)*5,-30,10+Math.sin(elapsed*8+e.phase)*8);ctx.stroke();
      const fur=ctx.createLinearGradient(-10,-8,14,9);
      fur.addColorStop(0,'#b2a292');fur.addColorStop(.55,'#81766b');fur.addColorStop(1,'#514942');
      ctx.fillStyle=fur;ctx.beginPath();ctx.ellipse(-1,1,15,9,-.08,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#a18f80';ctx.beginPath();ctx.ellipse(7,-3,8,7,-.2,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#a98c86';ctx.beginPath();ctx.arc(4,-11,5,0,Math.PI*2);ctx.arc(13,-9,4.5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#d5aaa0';ctx.beginPath();ctx.arc(4,-11,2.5,0,Math.PI*2);ctx.arc(13,-9,2.2,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#2d302e';ctx.beginPath();ctx.arc(13,-5,1.5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#b96e66';ctx.beginPath();ctx.arc(16,-1,2.1,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#e2d4c3';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(27,-4);ctx.moveTo(16,1);ctx.lineTo(28,1);ctx.moveTo(15,2);ctx.lineTo(26,6);ctx.stroke();
      ctx.strokeStyle='#51443b';ctx.lineWidth=2.4;
      for(let i=0;i<2;i++){const lx=-7+i*14,lift=Math.sin(e.anim+i*Math.PI)*3.2;ctx.beginPath();ctx.moveTo(lx,7);ctx.lineTo(lx-2,12);ctx.lineTo(lx+2,12-lift);ctx.stroke();}
      ctx.strokeStyle='rgba(238,218,188,.55)';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(-1,0,11,6,-.08,Math.PI,Math.PI*1.8);ctx.stroke();

    }else if(e.type==='spider'){
      // Паутина спускается от потолка; тело и восемь лапок движутся отдельно.
      const webY=e.ceilingY-(e.y+e.h/2),sway=Math.sin(elapsed*2.8+e.phase)*4;
      ctx.strokeStyle='rgba(230,221,194,.78)';ctx.lineWidth=1.25;
      ctx.beginPath();ctx.moveTo(0,webY);ctx.quadraticCurveTo(sway*.4,webY*.52,sway,-e.h/2+1);ctx.stroke();
      ctx.strokeStyle='rgba(231,222,196,.38)';ctx.lineWidth=.8;
      for(let i=1;i<=3;i++){const yy=webY+(0-webY)*i/4;ctx.beginPath();ctx.moveTo(-4,yy);ctx.lineTo(4,yy);ctx.stroke();}
      ctx.fillStyle='rgba(26,24,21,.24)';ctx.beginPath();ctx.ellipse(0,15,17,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#30251f';ctx.lineWidth=2.5;ctx.lineCap='round';
      for(let i=0;i<4;i++){
        const side=i<2?-1:1,leg=i%2,wave=Math.sin(elapsed*8+e.phase+i*1.8)*4;
        ctx.beginPath();ctx.moveTo(side*5,-3+leg*5);ctx.quadraticCurveTo(side*(13+wave),-10+leg*10,side*(16+wave),-4+leg*12);ctx.stroke();
      }
      const abdomen=ctx.createRadialGradient(-4,-7,1,0,1,14);
      abdomen.addColorStop(0,'#55483b');abdomen.addColorStop(.55,'#252621');abdomen.addColorStop(1,'#0f1715');
      ctx.fillStyle=abdomen;ctx.strokeStyle='#a18864';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.ellipse(0,2,11,13,-.12,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#4b302b';ctx.beginPath();ctx.ellipse(0,-8,7,6,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#b74536';ctx.beginPath();ctx.arc(-3,-9,1.8,0,Math.PI*2);ctx.arc(3,-9,1.8,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#f0c47b';ctx.beginPath();ctx.arc(-3,-9,.7,0,Math.PI*2);ctx.arc(3,-9,.7,0,Math.PI*2);ctx.fill();

    }else if(e.type==='goose'){
      ctx.fillStyle='#f2ead8';ctx.beginPath();ctx.ellipse(0,3,19,12,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#e6e0d1';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(8,-4);ctx.quadraticCurveTo(14,-21,6,-23);ctx.stroke();
      ctx.fillStyle='#f2ead8';ctx.beginPath();ctx.arc(5,-23,7,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#d98943';ctx.beginPath();ctx.moveTo(0,-22);ctx.lineTo(-10,-19);ctx.lineTo(0,-17);ctx.fill();
      ctx.fillStyle='#33362f';ctx.beginPath();ctx.arc(7,-25,1.7,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#b06a37';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-6,13);ctx.lineTo(-7,20);ctx.moveTo(5,13);ctx.lineTo(6,20);ctx.stroke();
    }else if(e.type==='bee'){
      ctx.fillStyle='rgba(244,235,191,.65)';ctx.beginPath();ctx.ellipse(-8,-9,10,6,-.5,0,Math.PI*2);ctx.ellipse(8,-9,10,6,.5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#e6b849';ctx.beginPath();ctx.ellipse(0,0,15,10,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#473e2b';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-5,-8);ctx.lineTo(-5,8);ctx.moveTo(5,-8);ctx.lineTo(5,8);ctx.stroke();
      ctx.fillStyle='#292d27';ctx.beginPath();ctx.arc(10,-2,2,0,Math.PI*2);ctx.fill();

    }else if(e.type==='crowd'){
      // Толпа прохожих: несколько фигур в шинелях, сюртуках и цилиндрах.
      ctx.fillStyle='rgba(34,28,23,.25)';ctx.beginPath();ctx.ellipse(0,29,53,7,0,0,Math.PI*2);ctx.fill();
      const people=[
        {x:-29,y:0,coat:'#46514a',hat:'#292d2a',skin:'#d6b18a',scarf:'#9a5541'},
        {x:-7,y:-4,coat:'#75513d',hat:'#3a3027',skin:'#dfbd9b',scarf:'#b28c52'},
        {x:17,y:0,coat:'#354a4c',hat:'#252d2d',skin:'#c99b79',scarf:'#8a4c3c'},
        {x:37,y:4,coat:'#6b5b43',hat:'#39332b',skin:'#d5b08c',scarf:'#b38d58'}
      ];
      people.forEach((person,i)=>{
        const stride=Math.sin(e.anim+i*1.65)*3.8;
        ctx.save();ctx.translate(person.x,person.y);
        ctx.strokeStyle='#302b26';ctx.lineWidth=4.2;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(-4,17);ctx.lineTo(-5+stride,28);ctx.moveTo(5,17);ctx.lineTo(6-stride,28);ctx.stroke();
        ctx.fillStyle='#201f1d';ctx.beginPath();ctx.ellipse(-5+stride,29,5,2.3,0,0,Math.PI*2);ctx.ellipse(6-stride,29,5,2.3,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=person.coat;ctx.beginPath();ctx.moveTo(-10,-4);ctx.lineTo(10,-4);ctx.lineTo(13,20);ctx.lineTo(-13,20);ctx.closePath();ctx.fill();
        ctx.strokeStyle='rgba(221,196,151,.56)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(0,18);ctx.moveTo(-8,8);ctx.lineTo(8,8);ctx.stroke();
        ctx.fillStyle=person.scarf;ctx.fillRect(-3,-4,6,12);
        ctx.strokeStyle=person.coat;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-9,0);ctx.lineTo(-14+stride*.3,13);ctx.moveTo(9,0);ctx.lineTo(13-stride*.3,12);ctx.stroke();
        ctx.fillStyle=person.skin;ctx.beginPath();ctx.arc(0,-13,7.5,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=person.hat;
        if(i===1||i===3){ctx.fillRect(-10,-23,20,3);ctx.fillRect(-6,-34,12,11);}
        else{ctx.beginPath();ctx.ellipse(0,-22,11,4,0,0,Math.PI*2);ctx.fill();ctx.fillRect(-7,-28,14,7);}
        ctx.fillStyle='#282a28';ctx.beginPath();ctx.arc(3,-14,1.1,0,Math.PI*2);ctx.fill();
        ctx.restore();
      });
      ctx.fillStyle='rgba(203,174,124,.28)';ctx.beginPath();ctx.arc(-43,25+Math.sin(e.anim)*2,2,0,Math.PI*2);ctx.arc(46,27+Math.cos(e.anim)*2,1.6,0,Math.PI*2);ctx.fill();

    }else if(e.type==='carriage'){
      // Нарядный петербургский экипаж: пара гнедых коней, упряжь и закрытая карета.
      const wheelAngle=elapsed*7.5+e.phase;
      const horse=(hx,hy,scale,phase)=>{
        ctx.save();ctx.translate(hx,hy);ctx.scale(scale,scale);
        const stride=Math.sin(e.anim+phase);
        ctx.strokeStyle='#47352b';ctx.lineWidth=4;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(-5,4);ctx.lineTo(-8+stride*4,17);ctx.lineTo(-7-stride*5,25);
        ctx.moveTo(10,4);ctx.lineTo(12-stride*4,17);ctx.lineTo(13+stride*5,25);ctx.stroke();
        const hide=ctx.createLinearGradient(-18,-16,18,14);
        hide.addColorStop(0,'#b67d4e');hide.addColorStop(.42,'#805033');hide.addColorStop(1,'#4c3025');
        ctx.fillStyle=hide;ctx.strokeStyle='#422b22';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.ellipse(0,0,21,11,-.06,0,Math.PI*2);ctx.fill();ctx.stroke();
        ctx.beginPath();ctx.moveTo(12,-5);ctx.quadraticCurveTo(22,-23,28,-19);ctx.lineTo(33,-7);ctx.lineTo(21,1);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.fillStyle='#a76e48';ctx.beginPath();ctx.ellipse(29,-17,9,6,-.25,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#241f1c';ctx.beginPath();ctx.arc(33,-18,1.5,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#37251e';ctx.beginPath();ctx.moveTo(23,-22);ctx.lineTo(21,-31);ctx.lineTo(27,-24);ctx.fill();ctx.moveTo(30,-23);ctx.lineTo(34,-30);ctx.lineTo(34,-21);ctx.fill();
        ctx.strokeStyle='#30231d';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(19,-13);ctx.quadraticCurveTo(13,-23,21,-27);ctx.moveTo(-19,-1);ctx.quadraticCurveTo(-30,-6,-32,7+stride*2);ctx.stroke();
        ctx.strokeStyle='#d7b16b';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(21,-19);ctx.quadraticCurveTo(27,-12,34,-12);ctx.lineTo(37,-7);ctx.stroke();
        ctx.strokeStyle='#69442f';ctx.lineWidth=4;ctx.beginPath();
        ctx.moveTo(-8,5);ctx.lineTo(-10-stride*4,17);ctx.lineTo(-8+stride*5,26);
        ctx.moveTo(8,5);ctx.lineTo(10+stride*4,17);ctx.lineTo(8-stride*5,26);ctx.stroke();
        ctx.fillStyle='#1f1b18';ctx.fillRect(-11+stride*5,24,7,3);ctx.fillRect(6-stride*5,24,7,3);
        ctx.restore();
      };
      ctx.fillStyle='rgba(25,20,16,.22)';ctx.beginPath();ctx.ellipse(4,36,72,5,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#4c3527';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-54,-11);ctx.lineTo(-26,-6);ctx.lineTo(-19,0);ctx.stroke();
      const coach=ctx.createLinearGradient(-55,-35,-5,22);
      coach.addColorStop(0,'#9b5140');coach.addColorStop(.48,'#71382f');coach.addColorStop(1,'#402925');
      roundRect(ctx,-58,-31,51,37,8,coach,'#2f241d');
      ctx.strokeStyle='#d5b16b';ctx.lineWidth=2;ctx.strokeRect(-54,-27,43,29);ctx.strokeRect(-47,-23,24,17);
      ctx.fillStyle='#b8c5b6';ctx.fillRect(-44,-21,18,12);ctx.fillStyle='#d5b16b';ctx.fillRect(-61,-35,57,5);
      ctx.fillStyle='#333a34';roundRect(ctx,-51,-48,32,18,4,ctx.fillStyle,'#b99156');
      ctx.fillStyle='#d4b28e';ctx.beginPath();ctx.arc(-36,-51,6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#302a25';ctx.fillRect(-44,-59,16,3);ctx.fillRect(-40,-65,9,7);
      for(const wx of [-49,-12]){
        ctx.save();ctx.translate(wx,20.5);ctx.rotate(wheelAngle);
        ctx.strokeStyle='#30241e';ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,0,13,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle='#c19a5c';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.stroke();
        for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.beginPath();ctx.moveTo(Math.cos(a)*3,Math.sin(a)*3);ctx.lineTo(Math.cos(a)*10,Math.sin(a)*10);ctx.stroke();}
        ctx.fillStyle='#e0c17f';ctx.beginPath();ctx.arc(0,0,3,0,Math.PI*2);ctx.fill();ctx.restore();
      }
      horse(12,18,.72,0);horse(34,18,.72,1.4);
      ctx.strokeStyle='#d1a767';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-8,-1);ctx.quadraticCurveTo(2,-8,21,2);ctx.moveTo(-8,8);ctx.quadraticCurveTo(7,-2,39,7);ctx.stroke();
      ctx.strokeStyle='#765236';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-34,-43);ctx.quadraticCurveTo(-8,-28,17,3);ctx.moveTo(-34,-43);ctx.quadraticCurveTo(6,-18,39,8);ctx.stroke();

    }else if(e.type==='visitor'){
      // Комические силуэты гостей с Гороховой; одежда и аксессуары различают персонажей.
      const coat=e.visitorRole==='tarantyev'?'#76503b':e.visitorRole==='volkov'?'#344b4c':'#46534b';
      const hat=e.visitorRole==='volkov'?'#292d2a':'#342b25';
      const stride=Math.sin(e.anim)*3.2;
      ctx.fillStyle='rgba(34,28,23,.22)';ctx.beginPath();ctx.ellipse(0,34,21,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#302922';ctx.lineWidth=4;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-7,20);ctx.lineTo(-8+stride,32);ctx.moveTo(7,20);ctx.lineTo(8-stride,32);ctx.stroke();
      ctx.fillStyle=coat;ctx.beginPath();ctx.moveTo(-14,-7);ctx.lineTo(13,-7);ctx.lineTo(17,23);ctx.lineTo(-17,23);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#d2b37b';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(0,20);ctx.stroke();
      if(e.visitorRole==='tarantyev'){
        ctx.fillStyle='#b48b60';ctx.fillRect(-18,-4,36,6);
        ctx.strokeStyle='#5a3b2b';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-12,0);ctx.lineTo(-21,13);ctx.moveTo(12,0);ctx.lineTo(20,12);ctx.stroke();
      }else if(e.visitorRole==='volkov'){
        ctx.fillStyle='#c3a56e';ctx.fillRect(7,-3,5,14);
        ctx.strokeStyle='#b7a16f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-12,-2);ctx.lineTo(-19,-11);ctx.stroke();
      }else if(e.visitorRole==='sudbinsky'){
        ctx.fillStyle='#7a5a3d';ctx.fillRect(9,8,13,12);ctx.strokeStyle='#d1b27b';ctx.lineWidth=1;ctx.strokeRect(9,8,13,12);
      }
      ctx.fillStyle='#d9b795';ctx.beginPath();ctx.arc(0,-18,11,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#49372c';ctx.beginPath();ctx.arc(-2,-22,10,Math.PI,Math.PI*2);ctx.fill();
      ctx.fillStyle=hat;
      if(e.visitorRole==='volkov'){ctx.fillRect(-13,-31,26,4);ctx.fillRect(-8,-42,16,12);}
      else{ctx.fillRect(-12,-30,24,4);ctx.fillRect(-8,-39,16,10);}
      ctx.fillStyle='#302923';ctx.beginPath();ctx.arc(4,-18,1.3,0,Math.PI*2);ctx.fill();
      // Табличка имени остаётся читаемой даже когда сам гость развёрнут
      // в другую сторону: компенсируем зеркальный scale персонажа.
      ctx.save();if(e.dir<0)ctx.scale(-1,1);
      ctx.font='bold 10.5px Georgia, serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const visitorLabel=String(e.visitorName||'ГОСТЬ');
      const visitorLabelWidth=ctx.measureText(visitorLabel).width+16;
      const visitorLabelTop=-69,visitorLabelHeight=18;
      roundRect(ctx,-visitorLabelWidth/2,visitorLabelTop,visitorLabelWidth,visitorLabelHeight,4,'rgba(39,48,40,.98)','#d4b77b');
      ctx.fillStyle='#fff0d4';ctx.fillText(visitorLabel,0,visitorLabelTop+visitorLabelHeight/2);
      ctx.restore();
    }else if(e.type==='clerk'){
      // Legacy fallback for older saved level data.
      ctx.fillStyle='#333f3b';roundRect(ctx,-14,-8,28,29,5,ctx.fillStyle,'#202a26');
      ctx.fillStyle='#d9b994';ctx.beginPath();ctx.arc(0,-17,10,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#393a34';ctx.fillRect(-11,-31,22,5);ctx.fillRect(-7,-41,14,11);
      ctx.fillStyle='#f0e2c6';ctx.fillRect(-7,-8,14,18);ctx.fillStyle='#9d533f';ctx.fillRect(-3,-7,6,16);
      ctx.fillStyle='#252a26';ctx.fillRect(-12,19,8,7);ctx.fillRect(4,19,8,7);
    }else if(e.type==='cab'){
      // Legacy fallback for older saved level data.
      ctx.fillStyle='#49392d';roundRect(ctx,-24,-10,48,25,7,ctx.fillStyle,'#282820');
      ctx.fillStyle='#a98251';roundRect(ctx,-17,-23,34,19,4,ctx.fillStyle,'#443a2d');
      ctx.fillStyle='#c9a878';ctx.fillRect(-11,-20,22,11);
      ctx.fillStyle='#272b27';ctx.beginPath();ctx.arc(-14,15,8,0,Math.PI*2);ctx.arc(15,15,8,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#b59b70';ctx.beginPath();ctx.arc(0,-26,5,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }

  function drawSleepingOblomov(){
    if(!wakeState)return;
    const t=wakeState.time;
    const p=player;
    const previous={x:p.x,y:p.y,h:p.h,vx:p.vx,vy:p.vy,grounded:p.grounded,crouching:p.crouching,
      face:p.face,invuln:p.invuln,blanketActive:p.blanketActive,anim:p.anim,collectAnim:p.collectAnim,hurtAnim:p.hurtAnim};

    // After the short snore, show the exact same standing game sprite.
    if(t >= (wakeState.sleepDuration || 1.55)){
      p.x=276;p.y=FLOOR-STAND_H;p.h=STAND_H;p.vx=0;p.vy=0;
      p.grounded=true;p.crouching=false;p.face=1;p.invuln=0;p.blanketActive=false;
      drawPlayer(true);
      Object.assign(p,previous);
      return;
    }

    // Lie down the real gameplay character: no second face, robe or hair design.
    const cx=124,cy=440;
    p.x=cx-p.w/2;p.y=cy-p.h/2;p.h=STAND_H;
    p.vx=0;p.vy=0;p.grounded=false;p.crouching=false;p.face=1;
    p.invuln=0;p.blanketActive=false;p.anim=0;p.collectAnim=0;p.hurtAnim=0;
    const breathe=Math.sin(t*3.35)*.0055;
    ctx.save();
    ctx.translate(cx-camera,cy);
    ctx.scale(1,1+breathe);
    ctx.rotate(-Math.PI/2);
    ctx.translate(-(cx-camera),-cy);
    drawPlayer(true,true);
    ctx.restore();

    // A small part of the quilt covers the lower half, leaving the same robe,
    // cheek, hair and silhouette readable as in the standing sprite.
    ctx.save();
    ctx.translate(cx+12-camera,442);
    ctx.rotate(-.035);
    const quilt=ctx.createLinearGradient(-8,-9,72,17);
    quilt.addColorStop(0,'#975449');quilt.addColorStop(.5,'#61343a');quilt.addColorStop(1,'#38272d');
    ctx.fillStyle=quilt;ctx.strokeStyle='#d2ae70';ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(-8,-8);ctx.quadraticCurveTo(22,-18,52,-7);
    ctx.quadraticCurveTo(72,0,72,14);ctx.quadraticCurveTo(36,24,-6,14);ctx.closePath();
    ctx.fill();ctx.stroke();
    ctx.strokeStyle='rgba(233,194,130,.62)';ctx.lineWidth=1;
    for(let i=0;i<4;i++){const q=i*17;ctx.beginPath();ctx.moveTo(q,-7);ctx.quadraticCurveTo(q+8,4,q+5,16);ctx.stroke();}
    for(let i=0;i<4;i++){ctx.fillStyle='#d7b578';ctx.beginPath();ctx.arc(i*17,4+Math.sin(t*3+i)*1.1,1.8,0,Math.PI*2);ctx.fill();}
    ctx.restore();

    ctx.save();
    ctx.globalAlpha=.88;
    ctx.fillStyle='#f2e4c6';ctx.font='italic 15px Georgia';ctx.textAlign='center';
    ctx.fillText('хр-р…',cx-34-camera,409-Math.sin(t*3.5)*2);
    ctx.strokeStyle='rgba(241,221,185,.72)';ctx.lineWidth=1.2;
    ctx.beginPath();ctx.arc(cx-10-camera,401,2.4+Math.sin(t*3)*.6,0,Math.PI*2);ctx.stroke();
    ctx.restore();

    Object.assign(p,previous);
  }

      function drawPlayer(skipWake=false,sleepPose=false){
    if(wakeState&&!skipWake){drawSleepingOblomov();return;}
    const p=player;const x=p.x-camera;const y=p.y;
    const collect=p.collectAnim>0 ? Math.sin((1-p.collectAnim/.58)*Math.PI) : 0;
    const hurt=p.hurtAnim>0 ? Math.sin((1-p.hurtAnim/.62)*Math.PI) : 0;
    if(!p.blanketActive && p.invuln>0 && Math.floor(elapsed*13)%2===0 && hurt<.08)return;
    ctx.save();
    const shake=hurt>0 ? Math.sin(elapsed*42)*hurt*4 : 0;
    ctx.translate(x+p.w/2+shake,y+p.h);
    if(p.face<0)ctx.scale(-1,1);
    if(hurt>0)ctx.rotate(-.22*hurt);
    if(collect>0)ctx.scale(1-.055*collect,1+.13*collect);
    ctx.translate(0,-p.h);
    const bob=p.grounded&&Math.abs(p.vx)>0?Math.sin(p.anim)*1.5:0;
    ctx.translate(0,bob);

    // Мягкая тень и округлый, чуть неуклюжий силуэт Ильи Ильича.
    if(!sleepPose){ctx.fillStyle='rgba(37,34,26,.24)';ctx.beginPath();ctx.ellipse(0,p.h+4,p.crouching?24:21,5,0,0,Math.PI*2);ctx.fill();}
    // The hero now uses the same painterly, rounded design as the illustrated manual.
    // Keep the original drawn poses for crouching and blanket states; use the sprite
    // sheet for standing, walking, running and airborne movement.
    if(!p.blanketActive&&!p.crouching&&!sleepPose&&oblomovRunImage.complete&&oblomovRunImage.naturalWidth){
      const frame=!p.grounded?(p.vy<0?0:2):(Math.abs(p.vx)>18?Math.floor(elapsed*10)%4:1);
      ctx.drawImage(oblomovRunImage,frame*80,0,80,80,-30,-62,60,64);
      if(collect>.12){
        ctx.strokeStyle='rgba(255,220,125,'+(collect*.9)+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,13,23+collect*5,-Math.PI*.9,-Math.PI*.1);ctx.stroke();
        ctx.fillStyle='rgba(255,231,157,'+collect+')';ctx.font='bold 14px Georgia';ctx.textAlign='center';ctx.fillText('₽',0,-13-collect*15);
      }
      if(hurt>.12){
        ctx.strokeStyle='rgba(195,83,61,'+hurt+')';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(11,-4);ctx.lineTo(17,-12);ctx.lineTo(14,-17);ctx.stroke();
      }
      ctx.restore();
      return;
    }
    if (p.blanketActive) {
      // Обломов целиком заворачивается в стёганое одеяло; видны только любопытные глаза.
      const sway=Math.sin(elapsed*5.2)*1.8;
      ctx.translate(sway,0);
      const cocoon=ctx.createLinearGradient(-24,0,24,p.h+3);
      cocoon.addColorStop(0,'#739083');cocoon.addColorStop(.28,'#456b60');cocoon.addColorStop(.72,'#294a43');cocoon.addColorStop(1,'#182f2c');
      ctx.fillStyle=cocoon;ctx.strokeStyle='#d5b77b';ctx.lineWidth=2.8;
      ctx.beginPath();ctx.moveTo(-20,10);ctx.quadraticCurveTo(-27,-3,-12,-7);ctx.quadraticCurveTo(0,-14,13,-7);ctx.quadraticCurveTo(27,-1,21,13);ctx.lineTo(22,p.h-8);ctx.quadraticCurveTo(0,p.h+5,-22,p.h-8);ctx.closePath();ctx.fill();ctx.stroke();
      // Мягкий капюшон и складка вокруг лица.
      ctx.fillStyle='#203d38';ctx.strokeStyle='rgba(230,205,158,.86)';ctx.lineWidth=2;
      ctx.beginPath();ctx.ellipse(0,9,18,16,0,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#f3e7d0';ctx.beginPath();ctx.ellipse(-6,8,3.2,4.1,-.08,0,Math.PI*2);ctx.ellipse(6,8,3.2,4.1,.08,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#292720';ctx.beginPath();ctx.arc(-5.3,8.5,1.5,0,Math.PI*2);ctx.arc(6.7,8.5,1.5,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(232,207,159,.78)';ctx.lineWidth=1.5;
      for(let i=-1;i<=1;i++){
        ctx.beginPath();ctx.moveTo(i*9-6,24);ctx.quadraticCurveTo(i*9,31,i*9+5,37);ctx.stroke();
      }
      ctx.strokeStyle='rgba(221,194,143,.68)';ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(-18,40);ctx.quadraticCurveTo(0,47,18,40);ctx.moveTo(-17,50);ctx.quadraticCurveTo(0,56,17,50);ctx.stroke();
      // Две маленькие кисточки подчёркивают край одеяла.
      ctx.strokeStyle='#d4b476';ctx.lineWidth=2;
      for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(side*17,p.h-11);ctx.lineTo(side*22,p.h+1);ctx.stroke();ctx.fillStyle='#d4b476';ctx.beginPath();ctx.arc(side*22,p.h+2,2.4,0,Math.PI*2);ctx.fill();}
      if(p.blanketFlash>0){ctx.strokeStyle='rgba(255,230,164,'+(p.blanketFlash/.32*.8)+')';ctx.lineWidth=3;roundRect(ctx,-25,-10,50,p.h+17,19,null,ctx.strokeStyle);}
      ctx.restore();
      return;
    }
    if(p.crouching){
      const crouchGrad=ctx.createLinearGradient(0,9,0,37);crouchGrad.addColorStop(0,'#527982');crouchGrad.addColorStop(1,'#263f4a');
      ctx.fillStyle=crouchGrad;ctx.beginPath();ctx.ellipse(0,24,25,15,-.08,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#b89a68';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-17,25);ctx.quadraticCurveTo(0,30,18,24);ctx.stroke();
      ctx.fillStyle='#d9ad83';ctx.beginPath();ctx.arc(13,10,12,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#503e32';ctx.beginPath();ctx.arc(10,4,12,Math.PI,Math.PI*2);ctx.quadraticCurveTo(22,0,24,12);ctx.lineTo(18,9);ctx.closePath();ctx.fill();
      // Два глаза даже в присевшей позе: маленькие светлые белки и зрачки.
      ctx.fillStyle='#f4e8d2';ctx.beginPath();ctx.ellipse(12,10,2.7,3.2,-.08,0,Math.PI*2);ctx.ellipse(19,10,2.7,3.2,.08,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#292720';ctx.beginPath();ctx.arc(12.8,10.2,1.35,0,Math.PI*2);ctx.arc(19.8,10.2,1.35,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.85)';ctx.beginPath();ctx.arc(12.2,9.1,.65,0,Math.PI*2);ctx.arc(19.2,9.1,.65,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#49372b';ctx.fillRect(-21,32,18,7);ctx.fillRect(7,32,18,7);
      ctx.strokeStyle='#b58a54';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(15,18);ctx.quadraticCurveTo(10,22,4,19);ctx.stroke();
    } else {
      // Бежевые домашние брюки и мягкие тёмно-коричневые туфли.
      ctx.fillStyle='#bca47d';
      ctx.beginPath();ctx.moveTo(-12,39);ctx.quadraticCurveTo(-15,47,-13,54);ctx.lineTo(-2,55);ctx.lineTo(0,43);ctx.closePath();ctx.fill();
      ctx.beginPath();ctx.moveTo(2,42);ctx.quadraticCurveTo(8,47,7,55);ctx.lineTo(17,54);ctx.lineTo(13,39);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(86,65,46,.42)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(-9,43);ctx.lineTo(-8,52);ctx.moveTo(8,43);ctx.lineTo(11,52);ctx.stroke();
      roundRect(ctx,-18,51,19,8,4,'#604633','#35291f');
      roundRect(ctx,1,51,19,8,4,'#604633','#35291f');
      ctx.fillStyle='#b98e5d';ctx.fillRect(-14,53,11,2);ctx.fillRect(5,53,11,2);

      // Рукава халата с объёмными плечами, манжетами и ладонями.
      const armLift=collect*17;
      ctx.lineCap='round';ctx.lineJoin='round';
      ctx.strokeStyle='#263f4b';ctx.lineWidth=13;
      ctx.beginPath();ctx.moveTo(-12,25);ctx.quadraticCurveTo(-23,29,-22-armLift*.32,41-armLift);ctx.stroke();
      ctx.beginPath();ctx.moveTo(12,25);ctx.quadraticCurveTo(23,29,22+armLift*.32,41-armLift);ctx.stroke();
      ctx.strokeStyle='#557d84';ctx.lineWidth=9;
      ctx.beginPath();ctx.moveTo(-13,25);ctx.quadraticCurveTo(-21,30,-20-armLift*.32,40-armLift);ctx.stroke();
      ctx.beginPath();ctx.moveTo(13,25);ctx.quadraticCurveTo(21,30,20+armLift*.32,40-armLift);ctx.stroke();
      ctx.strokeStyle='#d7c49f';ctx.lineWidth=4;
      ctx.beginPath();ctx.moveTo(-21-armLift*.32,37-armLift);ctx.lineTo(-18-armLift*.32,43-armLift);ctx.moveTo(21+armLift*.32,37-armLift);ctx.lineTo(18+armLift*.32,43-armLift);ctx.stroke();
      ctx.fillStyle='#d5ad85';ctx.beginPath();ctx.arc(-20-armLift*.32,44-armLift,4.7,0,Math.PI*2);ctx.arc(20+armLift*.32,44-armLift,4.7,0,Math.PI*2);ctx.fill();

      // Плотный сине-бирюзовый халат с округлым животом и золотистой окантовкой.
      const robe=ctx.createLinearGradient(-22,18,23,56);robe.addColorStop(0,'#64858a');robe.addColorStop(.38,'#456a73');robe.addColorStop(1,'#263f4a');
      ctx.fillStyle=robe;ctx.strokeStyle='#263c42';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-13,19);ctx.quadraticCurveTo(-23,22,-23,35);ctx.lineTo(-20,51);ctx.quadraticCurveTo(-17,57,0,57);ctx.quadraticCurveTo(18,57,21,51);ctx.lineTo(23,34);ctx.quadraticCurveTo(21,22,13,19);ctx.quadraticCurveTo(0,15,-13,19);ctx.closePath();ctx.fill();ctx.stroke();
      // Внутренние складки и нижний кант.
      ctx.strokeStyle='rgba(198,213,193,.58)';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(-15,30);ctx.quadraticCurveTo(-10,39,-13,51);ctx.moveTo(15,31);ctx.quadraticCurveTo(10,42,14,51);ctx.moveTo(-8,48);ctx.quadraticCurveTo(0,52,9,48);ctx.stroke();
      ctx.strokeStyle='#c2a16a';ctx.lineWidth=2.2;ctx.beginPath();ctx.moveTo(-19,52);ctx.quadraticCurveTo(0,58,20,52);ctx.stroke();
      // Запахнутые полы и широкий домашний пояс.
      ctx.fillStyle='#9bb0a4';ctx.beginPath();ctx.moveTo(-7,21);ctx.lineTo(1,28);ctx.lineTo(7,21);ctx.lineTo(3,19);ctx.lineTo(-2,19);ctx.closePath();ctx.fill();
      ctx.fillStyle='#34535b';ctx.beginPath();ctx.moveTo(-4,27);ctx.lineTo(3,32);ctx.lineTo(9,51);ctx.lineTo(1,54);ctx.lineTo(-2,37);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#d1b078';ctx.lineWidth=2.4;ctx.beginPath();ctx.moveTo(-18,39);ctx.quadraticCurveTo(0,43,19,38);ctx.stroke();
      ctx.fillStyle='#b9945d';ctx.beginPath();ctx.arc(9,40,3.2,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#c9ab75';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(10,42);ctx.quadraticCurveTo(17,47,11,49);ctx.stroke();
      // Пуговицы и маленький карман с платком.
      ctx.fillStyle='#d7b875';for(const by of [31,36,45]){ctx.beginPath();ctx.arc(-2,by,1.5,0,Math.PI*2);ctx.fill();}
      ctx.strokeStyle='rgba(220,205,169,.8)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(9,29);ctx.lineTo(16,30);ctx.lineTo(15,36);ctx.stroke();
      ctx.fillStyle='#e2d5b9';ctx.fillRect(10,27,5,3);

      // Полное округлое лицо, пухлые щёки, нос и взъерошенные тёмные волосы.
      ctx.fillStyle='#d9ad83';ctx.beginPath();ctx.ellipse(0,11,14,15,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#c58e6c';ctx.beginPath();ctx.ellipse(9,16,5.2,5.8,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#574333';ctx.beginPath();ctx.moveTo(-14,10);ctx.quadraticCurveTo(-19,-3,-7,-7);ctx.quadraticCurveTo(1,-12,9,-7);ctx.quadraticCurveTo(18,-7,16,3);ctx.quadraticCurveTo(11,-1,7,-1);ctx.quadraticCurveTo(3,-5,-1,1);ctx.quadraticCurveTo(-6,4,-10,10);ctx.closePath();ctx.fill();
      // Пряди и бакенбарды делают силуэт узнаваемым.
      ctx.strokeStyle='#30271f';ctx.lineWidth=2.2;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-9,-5);ctx.quadraticCurveTo(-5,-10,0,-7);ctx.moveTo(0,-7);ctx.quadraticCurveTo(7,-11,11,-5);ctx.moveTo(-12,1);ctx.lineTo(-13,12);ctx.stroke();
      ctx.fillStyle='#49372a';ctx.beginPath();ctx.ellipse(-12,10,3.2,6,0,0,Math.PI*2);ctx.fill();
      // Два хорошо различимых глаза, слегка направленных в сторону движения.
      // Светлые белки отделяют их от волос и щеки даже в маленьком игровом спрайте.
      ctx.strokeStyle='#513b2d';ctx.lineWidth=1.7;ctx.beginPath();
      ctx.moveTo(-2,5);ctx.quadraticCurveTo(1,2,4,5);
      ctx.moveTo(5,5);ctx.quadraticCurveTo(8,2,11,5);ctx.stroke();
      ctx.fillStyle='#f4e8d2';ctx.beginPath();ctx.ellipse(1,9,2.65,3.1,-.06,0,Math.PI*2);ctx.ellipse(8,9,2.65,3.1,.05,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#292720';ctx.beginPath();ctx.arc(1.7,9.3,1.45,0,Math.PI*2);ctx.arc(8.7,9.3,1.45,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.88)';ctx.beginPath();ctx.arc(1.15,8.35,.68,0,Math.PI*2);ctx.arc(8.15,8.35,.68,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#d6a17a';ctx.beginPath();ctx.moveTo(12,12);ctx.quadraticCurveTo(19,13,17,17);ctx.quadraticCurveTo(14,18,11,16);ctx.fill();
      ctx.strokeStyle='#97694f';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(10,22);ctx.quadraticCurveTo(5,25,0,22);ctx.stroke();
      ctx.fillStyle='rgba(185,91,72,.25)';ctx.beginPath();ctx.ellipse(-5,17,4,2.4,0,0,Math.PI*2);ctx.fill();

      if(collect>.12){
        ctx.strokeStyle='rgba(255,220,125,'+(collect*.9)+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,13,23+collect*5,-Math.PI*.9,-Math.PI*.1);ctx.stroke();
        ctx.fillStyle='rgba(255,231,157,'+collect+')';ctx.font='bold 14px Georgia';ctx.textAlign='center';ctx.fillText('₽',0,-13-collect*15);
      }
      if(hurt>.12){
        ctx.strokeStyle='rgba(195,83,61,'+hurt+')';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(11,-4);ctx.lineTo(17,-12);ctx.lineTo(14,-17);ctx.stroke();
      }
    }
    if(sleepPose){
      // Closed eyelids are drawn over the same face used by the normal gameplay sprite.
      ctx.fillStyle='#d9ad83';ctx.beginPath();
      ctx.ellipse(1,9,3.2,3.7,-.05,0,Math.PI*2);
      ctx.ellipse(8,9,3.2,3.7,.05,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#584132';ctx.lineWidth=1.7;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-2,9);ctx.quadraticCurveTo(1,11,4,9);
      ctx.moveTo(5,9);ctx.quadraticCurveTo(8,11,11,9);ctx.stroke();
    }
    ctx.restore();
  }

  function drawBossPillow(x,y,w,h,angle,fill) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    const shade=ctx.createLinearGradient(0,-h/2,0,h/2);
    shade.addColorStop(0,'#f3e5c7');shade.addColorStop(.24,fill);shade.addColorStop(.76,fill);shade.addColorStop(1,'#806c59');
    roundRect(ctx,-w/2,-h/2,w,h,Math.min(18,h/3),shade,'#70583f');
    ctx.strokeStyle='#e6d1a7';ctx.lineWidth=2.2;
    roundRect(ctx,-w/2+4,-h/2+4,w-8,h-8,Math.min(14,h/3),null,ctx.strokeStyle);
    // Набивные складки и простёжка по краям.
    ctx.strokeStyle='rgba(255,244,218,.56)';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(-w/2+10,-h*.18);ctx.quadraticCurveTo(-w*.18,-h*.42,0,-h*.18);ctx.quadraticCurveTo(w*.18,-h*.42,w/2-10,-h*.18);
    ctx.moveTo(-w/2+10,h*.22);ctx.quadraticCurveTo(-w*.18,h*.43,0,h*.20);ctx.quadraticCurveTo(w*.18,h*.43,w/2-10,h*.22);ctx.stroke();
    ctx.strokeStyle='rgba(95,69,49,.55)';ctx.lineWidth=1.1;
    for(let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(i*11,-h*.26);ctx.lineTo(i*11+8,h*.26);ctx.stroke();}
    // Цветочная вышивка в стиле старинной обивки.
    ctx.save();ctx.translate(0,0);ctx.scale(.72,.72);
    ctx.strokeStyle='#8c7655';ctx.lineWidth=1.5;
    for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.beginPath();ctx.ellipse(Math.cos(a)*7,Math.sin(a)*7,3.5,6,a,0,Math.PI*2);ctx.stroke();}
    ctx.fillStyle='#b48a52';ctx.beginPath();ctx.arc(0,0,3.1,0,Math.PI*2);ctx.fill();
    ctx.restore();
    ctx.fillStyle='rgba(94,71,55,.35)';ctx.beginPath();ctx.arc(0,0,2.3,0,Math.PI*2);ctx.fill();
    // Маленькие золотые кисточки на двух углах.
    ctx.strokeStyle='#c29d62';ctx.lineWidth=2;
    for(const sx of [-w/2+7,w/2-7]){ctx.beginPath();ctx.moveTo(sx,0);ctx.lineTo(sx+(sx<0?-5:5),h*.32);ctx.stroke();}
    ctx.restore();
  }

  function drawQuiltRosette(x,y,scale=1) {
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    ctx.strokeStyle='#d4b77a';ctx.lineWidth=1.6;
    for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.beginPath();ctx.ellipse(Math.cos(a)*8,Math.sin(a)*8,4,8,a,0,Math.PI*2);ctx.stroke();}
    ctx.fillStyle='#d8b979';ctx.beginPath();ctx.arc(0,0,3,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  function drawOpenAlarmClock(boss) {
    const cx=0, cy=boss.clockY-FLOOR+41;
    const glow=ctx.createRadialGradient(cx,cy,12,cx,cy,78);
    glow.addColorStop(0,'rgba(255,218,112,.58)');glow.addColorStop(.58,'rgba(255,194,76,.18)');glow.addColorStop(1,'rgba(255,194,76,0)');
    ctx.fillStyle=glow;ctx.beginPath();ctx.arc(cx,cy,78,0,Math.PI*2);ctx.fill();
    // Колокольчики и ножки старинного будильника.
    ctx.strokeStyle='#76502e';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-24,cy-30);ctx.lineTo(-34,cy-44);ctx.moveTo(24,cy-30);ctx.lineTo(34,cy-44);ctx.stroke();
    ctx.fillStyle='#d8ad5d';ctx.beginPath();ctx.arc(-37,cy-48,11,Math.PI,Math.PI*2);ctx.arc(37,cy-48,11,Math.PI,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#8c622f';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-21,cy+30);ctx.lineTo(-28,cy+41);ctx.moveTo(21,cy+30);ctx.lineTo(28,cy+41);ctx.stroke();
    const metal=ctx.createRadialGradient(-13,cy-17,3,0,cy,43);metal.addColorStop(0,'#fff0b0');metal.addColorStop(.6,'#e7bd67');metal.addColorStop(1,'#92612e');
    ctx.fillStyle=metal;ctx.beginPath();ctx.arc(0,cy,41,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#5e4028';ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle='#f6e8bc';ctx.beginPath();ctx.arc(0,cy,32,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#8d6a3b';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(0,cy,28,0,Math.PI*2);ctx.stroke();
    for(let i=0;i<12;i++){const a=i*Math.PI/6;ctx.strokeStyle='#76532e';ctx.lineWidth=i%3===0?2.5:1;ctx.beginPath();ctx.moveTo(Math.cos(a)*23,cy+Math.sin(a)*23);ctx.lineTo(Math.cos(a)*(i%3===0?29:26),cy+Math.sin(a)*(i%3===0?29:26));ctx.stroke();}
    ctx.strokeStyle='#4b3929';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,cy);ctx.lineTo(12,cy-13);ctx.moveTo(0,cy);ctx.lineTo(-4,cy-19);ctx.stroke();
    ctx.fillStyle='#493827';ctx.beginPath();ctx.arc(0,cy,3.5,0,Math.PI*2);ctx.fill();
    if(boss.flash>0){ctx.fillStyle='rgba(255,250,220,'+(boss.flash/.48*.45)+')';ctx.beginPath();ctx.arc(0,cy,49,0,Math.PI*2);ctx.fill();}
  }

  function drawBossPhaseTwoVisual(boss, screenX) {
    // Фаза II: та же Великая Обломовщина, свернувшаяся в тяжёлый валик из одеял и подушек.
    // Сохраняются бирюзовый бархат, кремовые подушки, золотой кант и вышивка.
    // Это промежуточная форма между I и III фазами: без лица и бытовых предметов.
    const t=boss.phaseTime;
    const state=boss.rollState || 'windup';
    const windupPulse=state==='windup' ? .5+.5*Math.sin((boss.rollWarningPulse||0)*2.1) : 0;
    const chargeShake=state==='charge' ? Math.sin(t*52)*3.4 : 0;
    const stunWobble=state==='stun' ? Math.sin((.92-boss.rollStateTimer)*28)*.10 : 0;
    const bounce=state==='charge' ? Math.abs(Math.sin(t*24)) : Math.abs(Math.sin(t*8));
    const lean=state==='windup' ? -(boss.rollDirection||boss.dir||1)*(.08+.06*windupPulse)
      : state==='charge' ? (boss.dir||1)*(.20+chargeShake*.004) : stunWobble;
    const squash=state==='stun' ? .86 : state==='charge' ? 1.045 : 1+bounce*.018;

    // Полосатая разметка показывает, какую часть арены накроет следующий таран.
    if (state==='windup' && Number.isFinite(boss.rollTargetX)) {
      const laneLeft=Math.min(boss.x,boss.rollTargetX)-camera+24;
      const laneRight=Math.max(boss.x+boss.w,boss.rollTargetX+boss.w)-camera-24;
      const laneW=Math.max(40,laneRight-laneLeft);
      ctx.save();
      ctx.globalAlpha=.22+.20*windupPulse;
      ctx.fillStyle='#d85f4e';
      roundRect(ctx,laneLeft,FLOOR-12,laneW,8,4,'#d85f4e',null);
      ctx.globalAlpha=.5+.3*windupPulse;
      ctx.strokeStyle='#f0bd79';ctx.lineWidth=2;ctx.setLineDash([12,9]);
      ctx.beginPath();ctx.moveTo(laneLeft,FLOOR-18);ctx.lineTo(laneRight,FLOOR-18);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#f4d18c';ctx.font='bold 11px Arial';ctx.textAlign='center';
      ctx.fillText('ЗОНА РЫВКА — ГОТОВЬТЕСЬ ПРЫГАТЬ',(laneLeft+laneRight)/2,FLOOR-28);
      ctx.restore();
    } else if (state==='charge' && boss.rollJumpCueShown && player) {
      const markerX=player.x+player.w/2-camera;
      ctx.save();ctx.globalAlpha=.9;ctx.strokeStyle='#f4cf85';ctx.fillStyle='#f4cf85';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(markerX,FLOOR-42);ctx.lineTo(markerX,FLOOR-17);ctx.stroke();
      ctx.beginPath();ctx.moveTo(markerX-8,FLOOR-26);ctx.lineTo(markerX,FLOOR-16);ctx.lineTo(markerX+8,FLOOR-26);ctx.stroke();
      ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillText('ПРЫЖОК!',markerX,FLOOR-50);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(screenX+boss.w/2+chargeShake,FLOOR-46+(state==='charge'?bounce*1.5:state==='stun'?5:0));
    ctx.rotate(lean);
    ctx.scale(1.04,squash);

    // Тень и пыль от тяжёлого перекатывающегося одеяла.
    ctx.fillStyle='rgba(9,15,14,.38)';ctx.beginPath();ctx.ellipse(0,55,216,20,0,0,Math.PI*2);ctx.fill();
    for(let i=0;i<7;i++){
      const a=t*5+i*1.72, r=170+(i%3)*16;
      const dx=Math.cos(a)*r, dy=38+Math.sin(a*1.4)*13;
      ctx.globalAlpha=.18+(i%3)*.06;ctx.fillStyle=i%2?'#d7c6a5':'#e9dcc2';
      ctx.beginPath();ctx.arc(dx,dy,5+(i%3)*2,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;

    // Задний ряд подушек с кисточками и цветочным рисунком.
    drawBossPillow(-142,-126,105,66,-.32,'#d9c8a9');
    drawBossPillow(-63,-151,112,68,-.12,'#b69c78');
    drawBossPillow(50,-151,116,69,.12,'#e1cfad');
    drawBossPillow(137,-124,105,65,.32,'#c7ae88');
    for(const side of [-1,1]){
      ctx.strokeStyle='#d5b77d';ctx.lineWidth=3;
      for(let j=0;j<3;j++){
        const tx=side*(150+j*8), ty=-109+j*17;
        ctx.beginPath();ctx.moveTo(tx,ty);ctx.quadraticCurveTo(tx+side*7,ty+13,tx+side*4,ty+21);ctx.stroke();
        ctx.fillStyle='#d9bd83';ctx.beginPath();ctx.ellipse(tx+side*4,ty+23,4,7,side*.3,0,Math.PI*2);ctx.fill();
      }
    }

    // Нижний свёрнутый валик — широкая мягкая форма, а не гладкий цилиндр.
    const base=ctx.createLinearGradient(0,-132,0,38);
    base.addColorStop(0,'#506c60');base.addColorStop(.2,'#38594f');base.addColorStop(.54,'#294740');base.addColorStop(.82,'#1c3734');base.addColorStop(1,'#132826');
    ctx.fillStyle=base;ctx.strokeStyle='#d5b477';ctx.lineWidth=5;
    ctx.beginPath();
    ctx.moveTo(-182,-64);ctx.bezierCurveTo(-198,-113,-151,-151,-92,-143);
    ctx.quadraticCurveTo(-25,-166,39,-145);ctx.bezierCurveTo(119,-163,190,-129,188,-65);
    ctx.quadraticCurveTo(194,4,123,24);ctx.quadraticCurveTo(0,51,-123,24);
    ctx.bezierCurveTo(-182,8,-198,-25,-182,-64);ctx.closePath();ctx.fill();ctx.stroke();

    // Три перекрывающихся витка ткани идут по диагонали, как слои тяжёлого одеяла.
    const folds=[
      {y:-118,c:'#648174',w:15,a:-.22},{y:-82,c:'#45675b',w:19,a:.14},{y:-43,c:'#294a43',w:17,a:-.12}
    ];
    for(const f of folds){
      ctx.save();ctx.rotate(f.a);
      ctx.strokeStyle='rgba(10,27,25,.5)';ctx.lineWidth=f.w+7;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-167,f.y+4);ctx.bezierCurveTo(-92,f.y-26,65,f.y+27,168,f.y-4);ctx.stroke();
      ctx.strokeStyle=f.c;ctx.lineWidth=f.w;ctx.beginPath();ctx.moveTo(-167,f.y);ctx.bezierCurveTo(-92,f.y-26,65,f.y+27,168,f.y-4);ctx.stroke();
      ctx.strokeStyle='rgba(232,207,158,.68)';ctx.lineWidth=2.2;ctx.beginPath();ctx.moveTo(-156,f.y-4);ctx.bezierCurveTo(-84,f.y-28,68,f.y+21,156,f.y-8);ctx.stroke();
      ctx.restore();
    }

    // Спиральные торцы свёрнутого одеяла: завитки выглядят как ткань, а не колёса.
    for(const side of [-1,1]){
      const sx=side*145, sy=-55;
      const end=ctx.createRadialGradient(sx-side*12,sy-15,4,sx,sy,62);
      end.addColorStop(0,'#203c37');end.addColorStop(.3,'#547064');end.addColorStop(.66,'#29453f');end.addColorStop(1,'#172d2b');
      ctx.fillStyle=end;ctx.strokeStyle='#d7b97e';ctx.lineWidth=4;
      ctx.beginPath();ctx.ellipse(sx,sy,51,67,side*.12,0,Math.PI*2);ctx.fill();ctx.stroke();
      // Вместо колёсных концентрических окружностей — настоящий спиральный завиток ткани.
      ctx.strokeStyle='rgba(13,30,28,.82)';ctx.lineWidth=8;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(sx-side*25,sy-42);ctx.bezierCurveTo(sx+side*43,sy-67,sx+side*62,sy-12,sx+side*27,sy+12);ctx.bezierCurveTo(sx+side*1,sy+33,sx-side*31,sy+7,sx-side*12,sy-15);ctx.stroke();
      ctx.strokeStyle='rgba(239,217,174,.9)';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(sx-side*25,sy-42);ctx.bezierCurveTo(sx+side*43,sy-67,sx+side*62,sy-12,sx+side*27,sy+12);ctx.bezierCurveTo(sx+side*1,sy+33,sx-side*31,sy+7,sx-side*12,sy-15);ctx.stroke();
      ctx.strokeStyle='#c19d65';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(sx-side*35,sy-44);ctx.quadraticCurveTo(sx-side*57,sy,sx-side*31,sy+43);ctx.stroke();
      // Пуговица-крепление и короткий ручной шов на торце рулона.
      ctx.fillStyle='#d9b979';ctx.beginPath();ctx.arc(sx+side*5,sy+2,4,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(245,224,184,.72)';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(sx-side*3,sy-2);ctx.lineTo(sx+side*10,sy+7);ctx.moveTo(sx+side*10,sy-2);ctx.lineTo(sx-side*3,sy+7);ctx.stroke();
    }

    // Центральная стёганая панель с дамасским узором и ромбовой простёжкой.
    const panel=ctx.createLinearGradient(0,-128,0,28);
    panel.addColorStop(0,'#55796d');panel.addColorStop(.45,'#3b6256');panel.addColorStop(1,'#203c37');
    ctx.fillStyle=panel;ctx.strokeStyle='rgba(226,198,144,.92)';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(-112,-115);ctx.quadraticCurveTo(-68,-148,0,-135);ctx.quadraticCurveTo(72,-148,113,-112);
    ctx.quadraticCurveTo(137,-55,111,-6);ctx.quadraticCurveTo(0,30,-111,-6);ctx.quadraticCurveTo(-137,-55,-112,-115);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.save();ctx.beginPath();ctx.ellipse(0,-59,112,77,0,0,Math.PI*2);ctx.clip();
    ctx.strokeStyle='rgba(231,207,159,.43)';ctx.lineWidth=1.6;
    for(let i=-5;i<=5;i++){
      ctx.beginPath();ctx.moveTo(i*25-38,-142);ctx.lineTo(i*25+42,24);ctx.stroke();
      ctx.beginPath();ctx.moveTo(i*25+38,-142);ctx.lineTo(i*25-42,24);ctx.stroke();
    }
    // Мотивы ветвей и золотых листьев по краям панели.
    ctx.strokeStyle='rgba(218,187,127,.72)';ctx.lineWidth=1.8;
    for(const side of [-1,1]){
      ctx.beginPath();ctx.moveTo(side*80,-94);ctx.quadraticCurveTo(side*55,-70,side*76,-40);ctx.quadraticCurveTo(side*91,-18,side*68,-3);ctx.stroke();
      for(let k=0;k<3;k++){
        const yy=-80+k*25;ctx.beginPath();ctx.ellipse(side*(69+(k%2)*8),yy,5,10,side*.7,0,Math.PI*2);ctx.stroke();
      }
    }
    ctx.restore();
    drawQuiltRosette(-72,-61,.72);drawQuiltRosette(72,-61,.72);
    drawQuiltRosette(0,-117,.62);
    // Дополнительная широкая складка-перехват подчёркивает, что существо именно свернулось в рулон.
    ctx.lineCap='round';
    ctx.strokeStyle='rgba(12,29,27,.68)';ctx.lineWidth=19;
    ctx.beginPath();ctx.moveTo(-145,-93);ctx.bezierCurveTo(-112,-126,-73,-121,-42,-92);ctx.bezierCurveTo(8,-48,66,-61,116,-98);ctx.stroke();
    ctx.strokeStyle='#55776a';ctx.lineWidth=13;
    ctx.beginPath();ctx.moveTo(-145,-96);ctx.bezierCurveTo(-112,-129,-73,-124,-42,-95);ctx.bezierCurveTo(8,-51,66,-64,116,-101);ctx.stroke();
    ctx.strokeStyle='rgba(232,207,159,.8)';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(-145,-102);ctx.bezierCurveTo(-112,-135,-73,-130,-42,-101);ctx.bezierCurveTo(8,-57,66,-70,116,-107);ctx.stroke();
    // Короткие стежки по канту и маленькие листочки на ткани.
    ctx.strokeStyle='rgba(239,217,174,.7)';ctx.lineWidth=1.6;
    for(let i=0;i<9;i++){
      const xx=-92+i*23, yy=-18+Math.sin(i*.72)*5;
      ctx.beginPath();ctx.moveTo(xx,yy);ctx.quadraticCurveTo(xx+7,yy-9,xx+13,yy);ctx.quadraticCurveTo(xx+7,yy+8,xx,yy);ctx.stroke();
    }

    // Центральный геометрический медальон и ромбовая простёжка продолжают узор ткани.
    // Асимметричные швы и единый орнамент не образуют черт лица.
    ctx.save();
    ctx.strokeStyle='rgba(232,207,159,.74)';ctx.lineWidth=1.8;
    for(let i=-3;i<=3;i++){
      const xx=i*24;
      ctx.beginPath();ctx.moveTo(xx-18,-119);ctx.lineTo(xx+18,-34);ctx.stroke();
      ctx.beginPath();ctx.moveTo(xx+18,-119);ctx.lineTo(xx-18,-34);ctx.stroke();
    }
    ctx.strokeStyle='rgba(239,217,174,.82)';ctx.lineWidth=2.2;
    ctx.beginPath();ctx.moveTo(0,-116);ctx.quadraticCurveTo(-17,-98,0,-80);ctx.quadraticCurveTo(17,-98,0,-116);ctx.stroke();
    drawQuiltRosette(0,-98,.72);
    ctx.restore();

    // Кисточки и бахрома вдоль нижней кромки рулона.
    ctx.strokeStyle='#d6b77c';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-136,7);ctx.quadraticCurveTo(0,39,136,7);ctx.stroke();
    for(let i=-7;i<=7;i++){
      const tx=i*18, drop=15+Math.abs(i%3)*3;
      ctx.strokeStyle=i%2?'#d8bd83':'#8d6a4b';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(tx,10+Math.abs(i)*.45);ctx.quadraticCurveTo(tx+3,drop-2,tx+(i%2?7:-5),drop+5);ctx.stroke();
      ctx.fillStyle='#d8bd83';ctx.beginPath();ctx.arc(tx+(i%2?7:-5),drop+5,2.5,0,Math.PI*2);ctx.fill();
    }
    // Движущиеся пылинки и мягкий след перекатывания.
    ctx.globalAlpha=.36;
    for(let i=0;i<6;i++){
      const dx=-195-i*22+((t*110+i*34)%120),dy=22+Math.sin(t*8+i)*8;
      ctx.fillStyle=i%2?'#e7d8bd':'#bfa985';ctx.beginPath();ctx.arc(dx,dy,4+(i%3)*2,0,Math.PI*2);ctx.fill();
    }
    // Во время оглушения вокруг рулона кружатся звёздочки — короткое окно перед новым рывком.
    if (state==='stun') {
      const stunProgress=1-Math.max(0,boss.rollStateTimer)/.92;
      ctx.save();ctx.globalAlpha=.75*(1-stunProgress*.25);ctx.fillStyle='#f4d58c';ctx.strokeStyle='#d6b36f';ctx.lineWidth=2;
      for(let i=0;i<3;i++){
        const a=t*5+i*Math.PI*2/3, sx=Math.cos(a)*150, sy=-154+Math.sin(a*1.4)*15;
        ctx.beginPath();ctx.moveTo(sx,sy-8);ctx.lineTo(sx+3,sy-2);ctx.lineTo(sx+10,sy);ctx.lineTo(sx+3,sy+3);ctx.lineTo(sx,sy+10);ctx.lineTo(sx-3,sy+3);ctx.lineTo(sx-10,sy);ctx.lineTo(sx-3,sy-2);ctx.closePath();ctx.fill();ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // Во время тарана красная рамка точно повторяет физический rollHitbox.
    // Игрок видит не только траекторию, но и конкретный опасный объём босса.
    if (state==='charge') {
      // Рамка подчёркивает ровно тот же физический объём, который проверяет updateBoss.
      const hitX=screenX+34, hitY=FLOOR-72, hitW=boss.w-68, hitH=72;
      const pulse=.5+.5*Math.sin(t*24);
      ctx.save();
      ctx.shadowColor='rgba(255,55,43,.9)';ctx.shadowBlur=13+10*pulse;
      ctx.fillStyle='rgba(194,35,34,'+(.20+.16*pulse)+')';
      ctx.fillRect(hitX,hitY,hitW,hitH);
      ctx.strokeStyle='rgba(255,76,61,'+(.92+.08*pulse)+')';ctx.lineWidth=4;
      ctx.setLineDash([11,5]);ctx.strokeRect(hitX,hitY,hitW,hitH);ctx.setLineDash([]);
      ctx.shadowBlur=0;
      // Внутренние диагонали повторяют направление движения и делают опасную область читаемой.
      ctx.save();ctx.beginPath();ctx.rect(hitX+3,hitY+3,hitW-6,hitH-6);ctx.clip();
      ctx.strokeStyle='rgba(255,211,167,.52)';ctx.lineWidth=2;
      for(let sx=hitX-54;sx<hitX+hitW+54;sx+=25){ctx.beginPath();ctx.moveTo(sx,hitY+hitH);ctx.lineTo(sx+54,hitY);ctx.stroke();}
      ctx.restore();
      // Угловые метки показывают границы хитбокса даже на фоне узора одеяла.
      ctx.strokeStyle='#fff0d3';ctx.lineWidth=3;
      for(const sx of [hitX+2,hitX+hitW-2])for(const sy of [hitY+2,hitY+hitH-2]){
        const dx=sx===hitX+2?1:-1,dy=sy===hitY+2?1:-1;
        ctx.beginPath();ctx.moveTo(sx,sy+dy*13);ctx.lineTo(sx,sy);ctx.lineTo(sx+dx*16,sy);ctx.stroke();
      }
      roundRect(ctx,hitX+hitW/2-127,hitY-24,254,19,5,'rgba(125,29,25,.96)','#ffc29b');
      ctx.fillStyle='#fff4dc';ctx.font='bold 10px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText('ОПАСНАЯ ЗОНА · КАСАНИЕ НАНОСИТ УРОН',hitX+hitW/2,hitY-14);
      ctx.restore();
    }
  }

  function drawBossVector() {
    const boss = level && level.boss;
    if (!boss || !boss.active || boss.defeated) return;
    if (!boss.fightStarted && boss.arenaTransition < .4) return;
    const x = boss.x - camera;
    if (x + boss.w < -70 || x > W + 70) return;
    const entranceAlpha = boss.fightStarted ? 1 : Math.min(1,boss.arenaTransition/.95);

    ctx.save();ctx.globalAlpha=entranceAlpha;
    if (boss.phase === 2) {
      drawBossPhaseTwoVisual(boss, x);
    } else {
      // Тяжёлые тапочки и широкий силуэт под одеялом.
      ctx.translate(x+boss.w/2,FLOOR);
      ctx.fillStyle='rgba(12,17,17,.34)';ctx.beginPath();ctx.ellipse(0,8,196,16,0,0,Math.PI*2);ctx.fill();
      const slipperGrad=ctx.createLinearGradient(0,-35,0,2);slipperGrad.addColorStop(0,'#8e5c48');slipperGrad.addColorStop(.65,'#603b32');slipperGrad.addColorStop(1,'#34251f');
      roundRect(ctx,-151,-36,112,34,16,slipperGrad,'#c8a16b');
      roundRect(ctx,39,-36,112,34,16,slipperGrad,'#c8a16b');
      ctx.strokeStyle='#d8bd83';ctx.lineWidth=2.2;
      ctx.beginPath();ctx.moveTo(-137,-28);ctx.quadraticCurveTo(-96,-43,-55,-28);ctx.moveTo(53,-28);ctx.quadraticCurveTo(94,-43,135,-28);ctx.stroke();
      drawQuiltRosette(-96,-22,.72);drawQuiltRosette(96,-22,.72);
      ctx.fillStyle='#d9c18d';for(const fx of [-143,-125,-67,-49,49,67,125,143]){ctx.beginPath();ctx.arc(fx,-11,2,0,Math.PI*2);ctx.fill();}

      // Массивные мягкие руки, как у существа из старого пухового одеяла.
      ctx.lineCap='round';ctx.lineJoin='round';
      const armPath=(side)=>{
        ctx.beginPath();ctx.moveTo(side*126,-158);ctx.bezierCurveTo(side*174,-165,side*190,-127,side*194,-91);
      };
      ctx.strokeStyle='#172e2d';ctx.lineWidth=56;armPath(-1);ctx.stroke();armPath(1);ctx.stroke();
      ctx.strokeStyle='#304f49';ctx.lineWidth=43;armPath(-1);ctx.stroke();armPath(1);ctx.stroke();
      ctx.strokeStyle='#668074';ctx.lineWidth=22;armPath(-1);ctx.stroke();armPath(1);ctx.stroke();
      ctx.strokeStyle='rgba(224,195,139,.75)';ctx.lineWidth=2.4;
      for(const side of [-1,1]){
        ctx.beginPath();ctx.moveTo(side*143,-156);ctx.quadraticCurveTo(side*174,-132,side*178,-101);ctx.stroke();
        ctx.beginPath();ctx.moveTo(side*154,-148);ctx.quadraticCurveTo(side*181,-126,side*185,-98);ctx.stroke();
      }
      // Большие ладони-варежки и отдельные округлые пальцы.
      for(const side of [-1,1]){
        const hx=side*194, hy=-76;
        const hand=ctx.createRadialGradient(hx-side*8,hy-13,5,hx,hy,42);
        hand.addColorStop(0,'#769080');hand.addColorStop(.62,'#456456');hand.addColorStop(1,'#1d3533');
        ctx.fillStyle=hand;ctx.strokeStyle='#c5a36d';ctx.lineWidth=3;
        ctx.beginPath();ctx.ellipse(hx,hy,37,31,side*.12,0,Math.PI*2);ctx.fill();ctx.stroke();
        ctx.fillStyle='#536f60';
        for(let i=0;i<4;i++){const fx=hx+side*(i-1.5)*12;ctx.beginPath();ctx.ellipse(fx,hy+21,7,12,side*.1,0,Math.PI*2);ctx.fill();}
        ctx.strokeStyle='rgba(235,211,162,.7)';ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(hx,hy,25,Math.PI*.12,Math.PI*.88);ctx.stroke();
        for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(hx+i*13,hy+22);ctx.lineTo(hx+i*12+side*2,hy+34);ctx.stroke();}
        // Три золотые кисточки на манжете.
        ctx.strokeStyle='#d5b77d';ctx.lineWidth=3;
        for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(side*170,hy+25+i*5);ctx.lineTo(side*170+i*7,hy+43+i*4);ctx.stroke();}
      }

      // Подушки и валики за основным туловищем.
      drawBossPillow(-121,-209,92,53,-.25,'#d4c2a0');
      drawBossPillow(-49,-232,98,57,.08,'#a78e70');
      drawBossPillow(62,-229,104,59,-.06,'#d9c9a9');
      drawBossPillow(130,-199,84,48,.22,'#bba783');

      // Многослойное основное одеяло, с золотым кантом.
      ctx.fillStyle='#1f3836';ctx.strokeStyle='#c7a46c';ctx.lineWidth=5;
      ctx.beginPath();ctx.moveTo(-151,-167);ctx.bezierCurveTo(-160,-218,-112,-238,-55,-232);ctx.bezierCurveTo(8,-251,114,-230,151,-179);ctx.bezierCurveTo(178,-140,164,-80,143,-27);ctx.quadraticCurveTo(0,-2,-143,-27);ctx.bezierCurveTo(-166,-87,-178,-130,-151,-167);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.fillStyle='#304f49';ctx.beginPath();ctx.moveTo(-139,-153);ctx.quadraticCurveTo(-103,-200,-48,-197);ctx.quadraticCurveTo(8,-219,126,-176);ctx.quadraticCurveTo(153,-135,133,-53);ctx.quadraticCurveTo(0,-23,-133,-53);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(224,194,137,.7)';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-132,-145);ctx.bezierCurveTo(-82,-173,-54,-165,0,-181);ctx.bezierCurveTo(54,-165,89,-174,132,-144);ctx.stroke();
      ctx.beginPath();ctx.moveTo(-132,-83);ctx.quadraticCurveTo(-65,-57,0,-78);ctx.quadraticCurveTo(72,-56,132,-84);ctx.stroke();
      // Простёжка диагональными линиями и декоративные розетки.
      ctx.strokeStyle='rgba(213,184,126,.42)';ctx.lineWidth=1.5;
      for(let i=-4;i<=4;i++){ctx.beginPath();ctx.moveTo(i*27-70,-157);ctx.lineTo(i*27+40,-62);ctx.stroke();}
      drawQuiltRosette(-100,-115,1.15);drawQuiltRosette(100,-115,1.15);
      // Глубокие складки и повторяющийся дамасский узор придают одеялу объём.
      ctx.strokeStyle='rgba(13,28,28,.48)';ctx.lineWidth=7;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-127,-132);ctx.quadraticCurveTo(-151,-93,-126,-49);ctx.moveTo(127,-132);ctx.quadraticCurveTo(151,-93,126,-49);ctx.stroke();
      ctx.strokeStyle='rgba(233,210,165,.45)';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-120,-139);ctx.quadraticCurveTo(-139,-99,-119,-61);ctx.moveTo(120,-139);ctx.quadraticCurveTo(139,-99,119,-61);ctx.stroke();
      for(let row=0;row<3;row++)for(let col=-3;col<=3;col++){
        const px=col*34+(row%2)*17, py=-171+row*34;
        if(Math.abs(px)<117){
          ctx.strokeStyle='rgba(222,190,130,.52)';ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(px,py-7);ctx.quadraticCurveTo(px+9,py,px,py+7);ctx.quadraticCurveTo(px-9,py,px,py-7);ctx.stroke();
          ctx.fillStyle='rgba(215,180,118,.72)';ctx.beginPath();ctx.arc(px,py,1.6,0,Math.PI*2);ctx.fill();
        }
      }
      // Небольшие складки вокруг раскрывающегося центрального клапана.
      ctx.strokeStyle='rgba(155,178,151,.55)';ctx.lineWidth=3;
      ctx.beginPath();ctx.moveTo(-146,-104);ctx.quadraticCurveTo(-112,-91,-96,-73);ctx.moveTo(146,-104);ctx.quadraticCurveTo(112,-91,96,-73);ctx.stroke();
      // Бахрома и кисточки по нижнему краю.
      ctx.strokeStyle='#d4b77d';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-130,-35);ctx.quadraticCurveTo(0,-11,130,-35);ctx.stroke();
      for(let i=-5;i<=5;i++){const tx=i*23;ctx.strokeStyle=i%2?'#d2b47a':'#8c6b4e';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(tx,-31+Math.abs(i)*1.3);ctx.lineTo(tx+(i%2?3:-3),-10);ctx.stroke();ctx.fillStyle='#d7bd88';ctx.beginPath();ctx.arc(tx+(i%2?3:-3),-8,3,0,Math.PI*2);ctx.fill();}

      // Сонное лицо в глубине верхних складок.
      ctx.fillStyle='#152a29';ctx.beginPath();ctx.ellipse(-38,-194,30,17,-.08,0,Math.PI*2);ctx.ellipse(38,-194,30,17,.08,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=boss.phase===3?'#ffe6a0':'#d7ad5e';ctx.shadowColor='#f4bf62';ctx.shadowBlur=boss.phase===3?17:5;
      ctx.beginPath();ctx.ellipse(-38,-193,18,7,0,0,Math.PI*2);ctx.ellipse(38,-193,18,7,0,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
      ctx.fillStyle='#30251f';ctx.beginPath();ctx.ellipse(-38,-193,4,6,0,0,Math.PI*2);ctx.ellipse(38,-193,4,6,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#c49a5e';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-65,-211);ctx.quadraticCurveTo(-39,-225,-13,-212);ctx.moveTo(13,-212);ctx.quadraticCurveTo(39,-225,65,-211);ctx.stroke();
      // Мягкая мордочка из складок: переносица, щёки и довольная сонная улыбка.
      ctx.fillStyle='rgba(11,25,24,.42)';ctx.beginPath();ctx.ellipse(0,-177,47,19,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#b18b5c';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-12,-177);ctx.quadraticCurveTo(0,-166,12,-177);ctx.stroke();
      ctx.strokeStyle='rgba(223,192,132,.72)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-30,-181);ctx.quadraticCurveTo(-20,-174,-12,-178);ctx.moveTo(30,-181);ctx.quadraticCurveTo(20,-174,12,-178);ctx.stroke();

      if (boss.phase === 3) {
        // Складки расходятся в стороны и впервые полностью открывают будильник.
        ctx.fillStyle='#172927';ctx.strokeStyle='#d5b16b';ctx.lineWidth=5;
        ctx.beginPath();ctx.moveTo(-102,-145);ctx.quadraticCurveTo(-64,-130,-54,-87);ctx.lineTo(-99,-63);ctx.quadraticCurveTo(-130,-105,-102,-145);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.beginPath();ctx.moveTo(102,-145);ctx.quadraticCurveTo(64,-130,54,-87);ctx.lineTo(99,-63);ctx.quadraticCurveTo(130,-105,102,-145);ctx.closePath();ctx.fill();ctx.stroke();
        drawOpenAlarmClock(boss);
      } else {
        // Закрытый центральный клапан одеяла: никаких видимых часов или мишени.
        const flap=ctx.createLinearGradient(0,-161,0,-62);flap.addColorStop(0,'#1d3533');flap.addColorStop(1,'#47635a');
        ctx.fillStyle=flap;ctx.strokeStyle='#d0b279';ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(-88,-150);ctx.quadraticCurveTo(0,-174,88,-150);ctx.quadraticCurveTo(110,-111,70,-66);ctx.quadraticCurveTo(0,-49,-70,-66);ctx.quadraticCurveTo(-110,-111,-88,-150);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle='rgba(231,207,159,.6)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-57,-132);ctx.quadraticCurveTo(0,-146,57,-132);ctx.quadraticCurveTo(43,-95,0,-83);ctx.quadraticCurveTo(-43,-95,-57,-132);ctx.stroke();
        // В закрытой фазе вместо циферблата видна только вышитая веточка: никаких кругов, стрелок или стекла часов.
        ctx.strokeStyle='rgba(226,198,143,.82)';ctx.lineWidth=2;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(0,-124);ctx.quadraticCurveTo(-3,-111,0,-94);
        ctx.moveTo(0,-116);ctx.quadraticCurveTo(-18,-130,-23,-116);ctx.quadraticCurveTo(-12,-106,0,-110);
        ctx.moveTo(1,-108);ctx.quadraticCurveTo(18,-123,24,-110);ctx.quadraticCurveTo(13,-100,1,-102);
        ctx.moveTo(0,-100);ctx.quadraticCurveTo(-11,-109,-16,-98);ctx.moveTo(0,-97);ctx.quadraticCurveTo(12,-108,17,-96);ctx.stroke();
      }

      // Чашка чая на правой ладони — маленькая деталь из концепта.
      ctx.fillStyle='#e7d8b6';ctx.strokeStyle='#8d714c';ctx.lineWidth=2;
      roundRect(ctx,164,-126,42,27,6,ctx.fillStyle,ctx.strokeStyle);
      ctx.beginPath();ctx.arc(207,-113,10,-Math.PI/2,Math.PI/2);ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,.32)';ctx.beginPath();ctx.ellipse(185,-126,17,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#739080';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(185,-113,8,Math.PI*.15,Math.PI*.85);ctx.stroke();
      ctx.fillStyle='#b58c53';ctx.beginPath();ctx.arc(185,-113,2.1,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(242,223,174,.7)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(177,-134);ctx.quadraticCurveTo(169,-147,180,-153);ctx.moveTo(190,-134);ctx.quadraticCurveTo(183,-147,194,-153);ctx.stroke();
    }
    ctx.restore();

    for (const pillow of boss.projectiles) {
      const px=pillow.x-camera, py=pillow.y;
      ctx.save();
      ctx.globalAlpha=.28;ctx.strokeStyle='#e7d7b7';ctx.lineWidth=5;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(px+pillow.w/2-pillow.vx*.055,py+pillow.h/2-pillow.vy*.055);ctx.lineTo(px+pillow.w/2,py+pillow.h/2);ctx.stroke();
      ctx.globalAlpha=1;ctx.translate(px+pillow.w/2,py+pillow.h/2);ctx.rotate(pillow.spin);
      drawBossPillow(0,0,pillow.w,pillow.h,0,pillow.lane==='низко'?'#d8cbb1':pillow.lane==='середина'?'#c9b9a2':'#e5d6bb');
      ctx.restore();
    }
  }

  function drawBossClosedClockFlap(cx, topY) {
    // Плотная складка одеяла закрывает встроенные часы на фазах I-II.
    ctx.save();
    const flap = ctx.createLinearGradient(cx, topY, cx, FLOOR + 14);
    flap.addColorStop(0, '#142d2d'); flap.addColorStop(.38, '#31554d'); flap.addColorStop(1, '#1b3734');
    ctx.fillStyle = flap; ctx.strokeStyle = '#d8b36c'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx-104, topY+15);
    ctx.quadraticCurveTo(cx-75, topY-12, cx, topY+2);
    ctx.quadraticCurveTo(cx+75, topY-12, cx+104, topY+15);
    ctx.quadraticCurveTo(cx+120, topY+74, cx+84, FLOOR+20);
    ctx.quadraticCurveTo(cx, FLOOR+42, cx-84, FLOOR+20);
    ctx.quadraticCurveTo(cx-120, topY+74, cx-104, topY+15);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Вышитая веточка вместо циферблата — никаких стрелок или круглых контуров.
    ctx.strokeStyle = 'rgba(230,201,146,.92)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, topY+32); ctx.quadraticCurveTo(cx-3, topY+63, cx, topY+94);
    ctx.moveTo(cx, topY+54); ctx.quadraticCurveTo(cx-24, topY+34, cx-34, topY+52); ctx.quadraticCurveTo(cx-20, topY+68, cx, topY+63);
    ctx.moveTo(cx+1, topY+68); ctx.quadraticCurveTo(cx+25, topY+46, cx+35, topY+64); ctx.quadraticCurveTo(cx+20, topY+80, cx+1, topY+77);
    ctx.moveTo(cx, topY+83); ctx.quadraticCurveTo(cx-15, topY+70, cx-23, topY+89);
    ctx.moveTo(cx, topY+91); ctx.quadraticCurveTo(cx+14, topY+78, cx+23, topY+96);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,219,177,.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx-78, topY+26); ctx.quadraticCurveTo(cx, topY+48, cx+78, topY+26); ctx.stroke();
    ctx.restore();
  }

  function drawBossStep(boss) {    const step = level.platforms.find(platform => platform.bossStep);
    if (!step) return;
    const x = step.x - camera, y = step.y;
    ctx.save();
    ctx.fillStyle = 'rgba(9,17,17,.32)'; ctx.beginPath(); ctx.ellipse(x+step.w/2,y+22,step.w*.52,12,0,0,Math.PI*2); ctx.fill();
    const cushion = ctx.createLinearGradient(0,y-3,0,y+36);
    cushion.addColorStop(0,'#e1c99b'); cushion.addColorStop(.2,'#59796c'); cushion.addColorStop(.72,'#385b52'); cushion.addColorStop(1,'#203c38');
    roundRect(ctx,x,y,step.w,34,14,cushion,'#d7b477');
    ctx.strokeStyle='rgba(237,213,167,.72)';ctx.lineWidth=2;
    roundRect(ctx,x+6,y+5,step.w-12,23,10,null,ctx.strokeStyle);
    ctx.strokeStyle='rgba(225,197,143,.7)';ctx.lineWidth=1.5;
    for(let i=1;i<10;i++){const sx=x+i*step.w/10;ctx.beginPath();ctx.moveTo(sx,y+8);ctx.lineTo(sx+4,y+25);ctx.stroke();}
    drawQuiltRosette(x+step.w/2,y+16,.7);
    for(const sx of [x+17,x+step.w-17]){ctx.strokeStyle='#c9a46c';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx,y+28);ctx.lineTo(sx-3,y+43);ctx.stroke();}
    ctx.restore();
  }

  function drawBossPhaseTransition(boss) {
    const tr=boss.phaseTransition;
    if(!tr) return;
    const progress=Math.max(0,Math.min(1,tr.elapsed/tr.duration));
    const pulse=Math.sin(progress*Math.PI);
    if(pulse<=0) return;
    const cx=boss.x+boss.w/2-camera, cy=FLOOR-126;
    ctx.save();
    // Световой всплеск и вращающиеся кольца делают сам момент трансформации заметным.
    ctx.globalAlpha=.74*pulse;
    const halo=ctx.createRadialGradient(cx,cy,10,cx,cy,265);
    halo.addColorStop(0,'rgba(255,226,157,.36)');halo.addColorStop(.52,'rgba(211,166,91,.15)');halo.addColorStop(1,'rgba(211,166,91,0)');
    ctx.fillStyle=halo;ctx.fillRect(cx-275,cy-260,550,520);
    ctx.strokeStyle='rgba(237,205,145,.84)';ctx.lineWidth=3;
    for(let ring=0;ring<4;ring++){
      const rx=90+ring*25+progress*18, ry=38+ring*15+progress*10;
      ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,progress*Math.PI*(ring%2?1:-1),.2,Math.PI*1.86);ctx.stroke();
    }

    if(tr.to===2){
      // На входе во II фазу ткань оборачивает босса широкими спиральными лентами.
      for(let side of [-1,1]){
        ctx.save();ctx.translate(cx,cy);ctx.scale(side,1);ctx.rotate(progress*Math.PI*1.6);
        ctx.strokeStyle='rgba(44,78,67,.86)';ctx.lineWidth=18;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(0,-18);ctx.bezierCurveTo(70,-108,188,-42,135,28);ctx.bezierCurveTo(96,83,27,65,41,9);ctx.stroke();
        ctx.strokeStyle='rgba(232,201,143,.92)';ctx.lineWidth=2.4;
        ctx.beginPath();ctx.moveTo(0,-18);ctx.bezierCurveTo(70,-108,188,-42,135,28);ctx.bezierCurveTo(96,83,27,65,41,9);ctx.stroke();
        ctx.restore();
      }
    } else if(tr.to===3){
      // На входе в III фазу две створки одеяла расходятся, открывая золотой свет часов.
      const open=progress;
      for(const side of [-1,1]){
        ctx.save();ctx.translate(cx,cy);ctx.scale(side,1);
        ctx.fillStyle='rgba(33,67,57,'+.56*(1-open)+')';ctx.strokeStyle='rgba(225,193,131,.9)';ctx.lineWidth=3;
        ctx.beginPath();ctx.moveTo(0,-100);ctx.quadraticCurveTo(58,-128,82,-72);ctx.quadraticCurveTo(118,-12,170,32);
        ctx.quadraticCurveTo(92,54,30,12);ctx.quadraticCurveTo(5,-25,0,-100);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha=.66*pulse*(.35+.65*open);
      ctx.strokeStyle='#ffe2a0';ctx.lineWidth=3;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6, r1=35+open*10, r2=68+open*36;
        ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1);ctx.lineTo(cx+Math.cos(a)*r2,cy+Math.sin(a)*r2);ctx.stroke();
      }
    }

    // Вихрь из перьев, пыли и маленьких подушек.
    ctx.globalAlpha=.78*pulse;
    for(let i=0;i<11;i++){
      const a=progress*Math.PI*4+i*Math.PI*2/11;
      const radius=70+((i*23)%92);
      const px=cx+Math.cos(a)*radius, py=cy+Math.sin(a)*radius*.48;
      ctx.save();ctx.translate(px,py);ctx.rotate(a+.7);
      if(i%3===0){
        drawBossPillow(0,0,25,15,a*.08,'#dfcfb2');
      } else {
        ctx.strokeStyle='rgba(225,197,143,.95)';ctx.lineWidth=2.2;
        ctx.beginPath();ctx.moveTo(-9,-4);ctx.quadraticCurveTo(2,-13,11,3);ctx.stroke();
        ctx.fillStyle='rgba(235,222,193,.8)';ctx.beginPath();ctx.ellipse(0,0,5,2,0,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }

    const titles={1:'ОСТАНЬСЯ ДОМА!',2:'ЗАВТРА ВСЁ УСПЕЕШЬ!',3:'ЕЩЁ ПЯТЬ МИНУТ!',4:'ПОКОЙ ПОБЕЖДЁН'};
    const subtitles={1:'Подушки летят в цель',2:'Одеяло сворачивается в живой ковёр',3:'Складки расходятся — часы открыты!',4:'Великая Обломовщина повержена'};
    const bannerY=198;
    ctx.globalAlpha=.92*pulse;
    roundRect(ctx,cx-206,bannerY-25,412,54,15,'rgba(29,38,35,.94)','#e0bd7d');
    ctx.fillStyle='#f0d7a2';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 17px Georgia';ctx.fillText('ФАЗА '+(tr.to===4?'ФИНАЛ':tr.to)+' · '+titles[tr.to],cx,bannerY-7,382);
    ctx.font='12px Georgia';ctx.fillStyle='#e9d8bd';ctx.fillText(subtitles[tr.to],cx,bannerY+13,382);
    ctx.restore();
  }

  function drawBoss() {
    const boss = level && level.boss;
    if (!boss || !boss.active || boss.defeated) return;
    if (!boss.fightStarted && boss.arenaTransition < .4) return;
    if (boss.phase === 2 || !bossArtImage.complete || !bossArtImage.naturalWidth) {
      drawBossVector();
      drawBossPhaseTransition(boss);
      return;
    }
    const centerX = boss.x + boss.w/2 - camera;
    const spriteW = 520;
    const spriteH = spriteW * bossArtImage.naturalHeight / bossArtImage.naturalWidth;
    const clockTopRatio = .382;
    const spriteTop = boss.clockY - spriteH * clockTopRatio;
    const spriteLeft = centerX - spriteW/2;
    const alpha = boss.fightStarted ? 1 : Math.min(1,boss.arenaTransition/.95);
    ctx.save(); ctx.globalAlpha = alpha;
    // Нижняя часть монстра скрывается за передним краем сцены, как на концепт-арте.
    ctx.beginPath(); ctx.rect(0,0,W,FLOOR+1); ctx.clip();
    ctx.fillStyle='rgba(12,17,17,.28)';ctx.beginPath();ctx.ellipse(centerX,FLOOR-2,218,19,0,0,Math.PI*2);ctx.fill();
    ctx.drawImage(bossArtImage,spriteLeft,spriteTop,spriteW,spriteH);
    if (boss.phase !== 3) {
      drawBossClosedClockFlap(centerX,boss.clockY-16);
    } else {
      const clockCenterY = boss.clockY + 68;
      const glow = ctx.createRadialGradient(centerX,clockCenterY,8,centerX,clockCenterY,118);
      glow.addColorStop(0,'rgba(255,215,112,.35)');glow.addColorStop(.55,'rgba(255,190,75,.16)');glow.addColorStop(1,'rgba(255,190,75,0)');
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(centerX,clockCenterY,118,0,Math.PI*2);ctx.fill();
      if (boss.flash > 0) {ctx.fillStyle='rgba(255,248,205,'+(boss.flash/.48*.45)+')';ctx.beginPath();ctx.arc(centerX,clockCenterY,74,0,Math.PI*2);ctx.fill();}
      drawBossStep(boss);
    }
    // Домашние бархатные тапочки видны у кромки сцены.
    const slipperGrad=ctx.createLinearGradient(0,FLOOR-36,0,FLOOR);
    slipperGrad.addColorStop(0,'#8e5047');slipperGrad.addColorStop(.72,'#552f2c');slipperGrad.addColorStop(1,'#30211f');
    for(const sx of [centerX-142,centerX+48]){
      roundRect(ctx,sx,FLOOR-32,94,30,14,slipperGrad,'#d0aa6d');
      ctx.strokeStyle='rgba(236,205,149,.72)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(sx+12,FLOOR-23);ctx.quadraticCurveTo(sx+47,FLOOR-39,sx+82,FLOOR-23);ctx.stroke();
      drawQuiltRosette(sx+47,FLOOR-18,.55);
    }
    ctx.restore();
    drawBossPhaseTransition(boss);
    // Подушки-снаряды отрисовываются поверх основного спрайта.
    for (const pillow of boss.projectiles) {
      const px=pillow.x-camera;
      ctx.save();ctx.translate(px+pillow.w/2,pillow.y+pillow.h/2);ctx.rotate(pillow.spin);
      drawBossPillow(0,0,pillow.w,pillow.h,0,'#d8cbb1');
      ctx.restore();
    }
  }

  function drawBossHud() {
    const boss=level && level.boss;
    if(!boss || !boss.active || !boss.fightStarted || boss.defeated)return;
    roundRect(ctx,285,72,390,51,7,'rgba(28,39,34,.93)','rgba(240,213,151,.55)');
    ctx.fillStyle='#f2e4c4';ctx.font='bold 11px Georgia';ctx.textAlign='center';ctx.fillText('ВЕЛИКАЯ ОБЛОМОВЩИНА',480,87);
    const barX=330, barY=95, barW=300, gap=4, segment=(barW-gap*(boss.maxHp-1))/boss.maxHp;
    for(let i=0;i<boss.maxHp;i++){
      ctx.fillStyle=i<boss.hp?'#c65f50':'rgba(198,95,80,.22)';
      roundRect(ctx,barX+i*(segment+gap),barY,segment,10,3,ctx.fillStyle,'rgba(255,231,195,.25)');
    }
    const phaseNames={1:'I · Останься дома! Часы скрыты',2:'II · Завтра всё успеешь! Часы скрыты',3:'III · Ещё пять минут! Часы открыты — используйте подушку-ступень'};
    ctx.fillStyle='#d9c99f';ctx.font='10px Arial';ctx.textAlign='center';ctx.fillText(phaseNames[boss.phase],480,116,370);
  }

  function drawRoomFurniture(){
    if(level.kind!=='room'||levelIndex!==0)return;
    // Небольшие овальные ковры с медальоном остаются на свободных участках гостиной.
    // У финального дивана ковра нет: он визуально загромождал место отдыха и финальную сцену.
    for(const rx of [960,1608]){
      const rug={x:rx,y:FLOOR-29,w:144,h:26};
      if(level.furniture.some(item=>rects(rug,{x:item.x,y:item.y,w:item.w,h:FLOOR-item.y})))continue;
      if(level.hazards.some(h=>rects(rug,hazardVisualBounds(h,'room'))))continue;
      const sx=rx-camera+72;if(sx>W+120||sx<-220)continue;
      ctx.save();ctx.translate(sx,FLOOR-15);
      ctx.fillStyle='rgba(47,31,24,.24)';ctx.beginPath();ctx.ellipse(0,5,76,13,0,0,Math.PI*2);ctx.fill();
      const rugGrad=ctx.createLinearGradient(0,-13,0,13);rugGrad.addColorStop(0,'#80504a');rugGrad.addColorStop(.5,'#56363a');rugGrad.addColorStop(1,'#382b2c');
      ctx.fillStyle=rugGrad;ctx.strokeStyle='#c9a56d';ctx.lineWidth=1.6;ctx.beginPath();ctx.ellipse(0,0,72,12,0,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.strokeStyle='rgba(226,194,137,.78)';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(0,0,62,8,0,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#d4b578';ctx.beginPath();ctx.ellipse(0,0,12,5,0,0,Math.PI*2);ctx.fill();
      for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.fillStyle='#d4b578';ctx.beginPath();ctx.ellipse(Math.cos(a)*37,Math.sin(a)*5,3.2,1.5,a,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
    for(const item of level.furniture||[]){
      const sx=item.x-camera,y=item.y,w=item.w,h=FLOOR-y;
      if(sx+w<-40||sx>W+40)continue;
      ctx.save();ctx.translate(sx,0);
      ctx.fillStyle='rgba(37,25,18,.24)';ctx.beginPath();ctx.ellipse(w/2,FLOOR-2,w*.56,7,0,0,Math.PI*2);ctx.fill();
      const wood=ctx.createLinearGradient(0,y,0,FLOOR);
      wood.addColorStop(0,'#a77b48');wood.addColorStop(.35,'#68472e');wood.addColorStop(1,'#30231b');
      const edge='#d0aa6d',dark='#4a3022';
      if(item.type==='travel-chest'){
        roundRect(ctx,5,y+10,w-10,h-10,7,wood,edge);
        ctx.fillStyle='#b38a50';ctx.fillRect(8,y+22,w-16,5);ctx.fillRect(8,FLOOR-14,w-16,4);
        ctx.strokeStyle='#d5b879';ctx.lineWidth=2;ctx.strokeRect(13,y+15,w-26,h-28);
        for(const px of [20,w-20]){ctx.fillStyle='#d5b879';ctx.fillRect(px-3,y+15,6,h-28);}
        roundRect(ctx,w/2-9,y+29,18,16,3,'#b68b4d','#513b28');ctx.fillStyle='#513b28';ctx.beginPath();ctx.arc(w/2,y+36,2,0,Math.PI*2);ctx.fill();
      }else if(item.type==='bookcase'){
        roundRect(ctx,5,y+8,w-10,h-8,3,wood,edge);
        ctx.fillStyle='#3b2b21';ctx.fillRect(13,y+18,w-26,h-28);
        for(let sy=y+42;sy<FLOOR-8;sy+=29){
          ctx.fillStyle='#b58c53';ctx.fillRect(12,sy,w-24,4);
          const colors=['#743e3b','#405b50','#a47a45','#354b4a','#8a5e48','#c09a5e'];
          for(let i=0;i<Math.floor((w-32)/16);i++){
            const bh=13+(i%3)*5,bx=17+i*16;
            ctx.fillStyle=colors[(i+Math.floor(sy))%colors.length];roundRect(ctx,bx,sy-bh,11,bh,1,ctx.fillStyle,'#d4b77a');
            ctx.fillStyle='rgba(245,221,173,.7)';ctx.fillRect(bx+2,sy-bh+3,7,1);
          }
        }
        ctx.strokeStyle='#d3b276';ctx.lineWidth=2;ctx.strokeRect(10,y+13,w-20,h-22);
      }else if(item.type==='tea-table'||item.type==='writing-desk'){
        const inset=item.type==='writing-desk'?12:16;
        for(const lx of [inset,w-inset-10]){
          ctx.fillStyle=wood;ctx.beginPath();ctx.moveTo(lx,y+10);ctx.lineTo(lx+10,y+10);ctx.lineTo(lx+7,FLOOR-4);ctx.lineTo(lx+2,FLOOR-4);ctx.closePath();ctx.fill();ctx.strokeStyle=edge;ctx.stroke();
        }
        roundRect(ctx,5,y+9,w-10,12,3,'#7b5636',edge);
        roundRect(ctx,12,y+22,w-24,18,3,'#63432e','#bd955c');
        ctx.fillStyle='#d2ad70';ctx.fillRect(18,y+25,w-36,2);
        if(item.type==='writing-desk'){
          for(const dx of [26,w-42]){roundRect(ctx,dx,y+43,24,17,2,'#765033','#c29a61');ctx.fillStyle='#d5b779';ctx.fillRect(dx+9,y+49,6,2);}
          ctx.fillStyle='#e3d3b0';ctx.fillRect(w/2-20,y+4,40,4);
          ctx.fillStyle='#6b4432';ctx.fillRect(w/2-12,y-8,24,8);
          ctx.fillStyle='#d5b779';ctx.beginPath();ctx.arc(w/2,y-9,3,0,Math.PI*2);ctx.fill();
        }else{
          roundRect(ctx,w/2-22,y-8,44,8,2,'#e1d3b8','#aa8a5b');
          ctx.fillStyle='#7d4a3e';ctx.fillRect(w/2-12,y-6,24,5);
        }
      }else if(item.type==='ottoman'){
        roundRect(ctx,8,y+17,w-16,h-17,7,wood,edge);
        const cushion=ctx.createLinearGradient(0,y,0,y+26);cushion.addColorStop(0,'#a15e54');cushion.addColorStop(1,'#59333a');
        roundRect(ctx,2,y,w-4,24,9,cushion,'#d8b77c');
        ctx.strokeStyle='rgba(242,211,160,.65)';ctx.lineWidth=1.2;
        for(let px=24;px<w-12;px+=28){ctx.beginPath();ctx.moveTo(px,y+5);ctx.quadraticCurveTo(px+5,y+13,px,y+20);ctx.stroke();}
      }else if(item.type==='sideboard'){
        roundRect(ctx,5,y+9,w-10,h-9,4,wood,edge);
        roundRect(ctx,13,y+23,w-26,23,2,'#62432d','#c39a61');
        for(let dx of [15,w/2+3]){roundRect(ctx,dx,y+52,w/2-20,h-62,3,'#62432d','#bd965d');ctx.strokeStyle='#d5b879';ctx.lineWidth=1;ctx.strokeRect(dx+6,y+58,w/2-32,h-74);ctx.fillStyle='#d8b87a';ctx.beginPath();ctx.arc(dx+w/4-10,y+70,2.5,0,Math.PI*2);ctx.fill();}
      }
      // Крышка/столешница совпадает с физической платформой: это и есть маршрут прыжка.
      roundRect(ctx,0,y,w,12,3,'#b58a52',edge);
      ctx.strokeStyle='rgba(255,226,169,.55)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(8,y+3);ctx.lineTo(w-8,y+3);ctx.stroke();
      ctx.restore();
    }
  }

  function drawRoomSofa(){
    if(levelIndex!==0)return;
    const x=level.goal-174-camera,y=FLOOR-58;
    if(x>W+210||x<-220)return;
    ctx.save();
    ctx.fillStyle='rgba(35,25,20,.25)';ctx.beginPath();ctx.ellipse(x+92,FLOOR+5,105,10,0,0,Math.PI*2);ctx.fill();
    const wood=ctx.createLinearGradient(0,y+18,0,FLOOR+2);wood.addColorStop(0,'#9b7043');wood.addColorStop(1,'#39271e');
    roundRect(ctx,x+5,y+22,174,42,8,wood,'#d0a76a');
    for(const lx of [18,158])roundRect(ctx,x+lx,y+48,13,19,3,wood,'#b88d55');
    const upholstery=ctx.createLinearGradient(0,y-18,0,y+42);upholstery.addColorStop(0,'#92534b');upholstery.addColorStop(.55,'#69383a');upholstery.addColorStop(1,'#3f292d');
    roundRect(ctx,x+15,y-12,154,46,15,upholstery,'#d0ad72');
    roundRect(ctx,x,y-5,28,47,10,upholstery,'#d0ad72');roundRect(ctx,x+156,y-5,28,47,10,upholstery,'#d0ad72');
    ctx.strokeStyle='rgba(235,202,145,.7)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x+31,y-4);ctx.quadraticCurveTo(x+90,y+7,x+153,y-4);ctx.stroke();
    for(const px of [x+40,x+90,x+140]){ctx.fillStyle='#d9b879';ctx.beginPath();ctx.arc(px,y+10,2.4,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }

  function drawSleepingOnSofa(){
    if(!endingSleepState)return;
    const p=player,cx=level.goal-82,cy=FLOOR-48,t=endingSleepState.time;
    const previous={x:p.x,y:p.y,h:p.h,vx:p.vx,vy:p.vy,grounded:p.grounded,crouching:p.crouching,face:p.face,invuln:p.invuln,blanketActive:p.blanketActive,anim:p.anim,collectAnim:p.collectAnim,hurtAnim:p.hurtAnim};
    p.x=cx-p.w/2;p.y=cy-p.h/2;p.h=STAND_H;p.vx=0;p.vy=0;p.grounded=false;p.crouching=false;p.face=1;p.invuln=0;p.blanketActive=false;p.anim=0;p.collectAnim=0;p.hurtAnim=0;
    const lieProgress=easeWake(Math.min(1,Math.max(0,(t-.2)/.95)));
    ctx.save();ctx.translate(cx-camera,cy);ctx.scale(1,1+Math.sin(t*3.1)*.004);ctx.rotate(-Math.PI/2*lieProgress);ctx.translate(-(cx-camera),-cy);drawPlayer(true,true);ctx.restore();
    ctx.save();ctx.globalAlpha=Math.min(.92,Math.max(0,(t-1.05)/1.75)*.72);ctx.fillStyle='#18221d';ctx.fillRect(0,0,W,H);ctx.restore();
    Object.assign(p,previous);
  }

  function drawZakhar(){
    const z=level&&level.zakhar;if(!z)return;
    const x=z.x-camera,y=FLOOR;if(x<-80||x>W+80)return;
    const step=Math.sin(z.anim||0);
    ctx.save();ctx.translate(x,y);if(z.dir<0)ctx.scale(-1,1);
    ctx.fillStyle='rgba(35,27,21,.22)';ctx.beginPath();ctx.ellipse(0,3,20,5,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#4b382d';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-7,-22);ctx.lineTo(-9+step*5,-3);ctx.moveTo(7,-22);ctx.lineTo(9-step*5,-3);ctx.stroke();
    const coat=ctx.createLinearGradient(-14,-58,14,-8);coat.addColorStop(0,'#665044');coat.addColorStop(1,'#332b27');
    ctx.fillStyle=coat;ctx.beginPath();ctx.moveTo(-13,-55);ctx.quadraticCurveTo(0,-62,13,-55);ctx.lineTo(17,-12);ctx.quadraticCurveTo(0,-5,-17,-12);ctx.closePath();ctx.fill();ctx.strokeStyle='#b38d5e';ctx.lineWidth=1.4;ctx.stroke();
    // Светлый рабочий передник и раскачивающиеся рукава подчёркивают роль Захара.
    ctx.fillStyle='#b7a58a';ctx.strokeStyle='#e0cba6';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(-7,-47);ctx.lineTo(7,-47);ctx.lineTo(11,-15);ctx.quadraticCurveTo(0,-10,-11,-15);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='#49372c';ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(-12,-49);ctx.lineTo(-17-step*3,-31);ctx.moveTo(12,-49);ctx.lineTo(17+step*3,-31);ctx.stroke();
    ctx.fillStyle='#d7c6a8';ctx.beginPath();ctx.arc(-17-step*3,-30,3,0,Math.PI*2);ctx.arc(17+step*3,-30,3,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#d5b879';for(const by of [-42,-31,-20]){ctx.beginPath();ctx.arc(0,by,1.5,0,Math.PI*2);ctx.fill();}
    ctx.fillStyle='#d2b18b';ctx.beginPath();ctx.arc(0,-67,12,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#4a4036';ctx.beginPath();ctx.arc(0,-72,13,Math.PI,Math.PI*2);ctx.fill();ctx.fillRect(-13,-73,26,5);
    ctx.fillStyle='#c9c0ad';ctx.beginPath();ctx.moveTo(-8,-61);ctx.quadraticCurveTo(0,-48,8,-61);ctx.quadraticCurveTo(5,-48,0,-49);ctx.quadraticCurveTo(-7,-49,-8,-61);ctx.fill();
    ctx.fillStyle='#46362d';ctx.beginPath();ctx.arc(4,-68,1.3,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#9e8059';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-10,-51);ctx.lineTo(10,-51);ctx.stroke();
    ctx.restore();
  }

  function drawCharacterSpeech(){
    if(!characterSpeech||!player)return;
    const speech=characterSpeech;
    let anchorX,anchorY;
    if(speech.speaker==='zakhar'&&level.zakhar){
      anchorX=level.zakhar.x-camera;anchorY=FLOOR-88;
    }else{
      anchorX=player.x+player.w/2-camera;anchorY=player.y-8;
    }
    ctx.save();ctx.font='italic 13px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
    const lines=wrapCanvasText(ctx,speech.message,238);
    const widest=Math.max(...lines.map(line=>ctx.measureText(line).width));
    const boxW=Math.min(278,Math.max(156,widest+28)),lineH=17,boxH=20+lines.length*lineH;
    const boxX=Math.max(10,Math.min(W-boxW-10,anchorX-boxW/2));
    const boxY=Math.max(78,Math.min(H-boxH-16,anchorY-boxH-18));
    const alpha=Math.min(1,speech.time/.12,(speech.duration-speech.time)/.35);
    ctx.globalAlpha=Math.max(0,alpha);
    ctx.fillStyle='#f0e2c5';ctx.strokeStyle='#9b7545';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(Math.max(boxX+16,Math.min(boxX+boxW-16,anchorX-7)),boxY+boxH);
    ctx.lineTo(anchorX,Math.min(H-4,boxY+boxH+12));
    ctx.lineTo(Math.max(boxX+16,Math.min(boxX+boxW-16,anchorX+7)),boxY+boxH);ctx.closePath();ctx.fill();ctx.stroke();
    roundRect(ctx,boxX,boxY,boxW,boxH,7,'#f0e2c5','#9b7545');
    ctx.fillStyle='#4b392b';ctx.font='italic 13px Georgia';
    lines.forEach((line,i)=>ctx.fillText(line,boxX+boxW/2,boxY+13+lineH*(i+.5),boxW-18));
    ctx.restore();
  }

  function drawGoal(){
    const x=level.goal-camera;if(x<-100||x>W+120)return;
    if(level.kind==='room'){
      return;
    } else if(level.kind==='garden'){
      ctx.fillStyle='#70543a';roundRect(ctx,x-36,386,72,84,5,ctx.fillStyle,'#e1d09e');
      ctx.fillStyle='#c1a56f';ctx.fillRect(x-24,398,48,72);ctx.fillStyle='#55674d';ctx.fillRect(x-12,410,24,60);
      ctx.fillStyle='#e7d89f';ctx.beginPath();ctx.arc(x+12,434,3,0,Math.PI*2);ctx.fill();
      
    } else {
      const boss=level.boss;
      const open = !boss || !boss.active || boss.defeated;
      ctx.fillStyle=open?'#526e58':'#455a50';roundRect(ctx,x-36,326,72,144,4,ctx.fillStyle,'#e1c68c');
      ctx.fillStyle='#c1a678';ctx.fillRect(x-24,338,48,132);
      ctx.fillStyle=open?'#789b76':'#344b43';ctx.fillRect(x-12,350,24,120);
      if(open){
        const glow=ctx.createRadialGradient(x,405,3,x,405,42);
        glow.addColorStop(0,'rgba(239,205,121,.34)');glow.addColorStop(1,'rgba(239,205,121,0)');
        ctx.fillStyle=glow;ctx.fillRect(x-43,360,86,92);
      }
      ctx.fillStyle='#f1d17c';ctx.beginPath();ctx.arc(x+13,410,3,0,Math.PI*2);ctx.fill();
      if(!open){ctx.strokeStyle='#e6c46f';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,389,8,Math.PI,0);ctx.lineTo(x+8,403);ctx.lineTo(x-8,403);ctx.closePath();ctx.stroke();}
    }
    ctx.fillStyle='rgba(244,213,133,.18)';ctx.beginPath();ctx.ellipse(x,FLOOR+12,48,12,0,0,Math.PI*2);ctx.fill();
  }

  function drawBlanketLessonPrompt(){
    const lesson=level&&level.blanketLesson;
    if(levelIndex!==0||!lesson||!lesson.started||lesson.completed)return;
    const active=player.blanketActive;
    const spawned=lesson.visitorsSpawned;
    const title=spawned
      ?(lesson.protectedStart?'НЕ СНИМАЙТЕ УКРЫТИЕ':'ГОСТИ НАСТИГЛИ ОБЛОМОВА')
      :'СНАЧАЛА НАКРОЙТЕСЬ ОДЕЯЛОМ';
    const message=spawned
      ?(lesson.protectedStart
        ?'Гости пройдут сквозь одеяло и упадут в яму за вами.'
        :'Вы пропустили приём: гости атакуют и могут отнять здоровье.')
      :'Удерживайте E, чтобы укрыться. Если не успеете, гости появятся перед диваном и атакуют.';
    ctx.save();
    const x=170,y=82,w=620,h=active?66:78;
    roundRect(ctx,x,y,w,h,9,'rgba(39,51,42,.96)','#d5b77b');
    ctx.fillStyle='#e7c98e';ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(title,W/2,y+20);
    ctx.fillStyle='#f4ead5';ctx.font='13px Georgia';
    const lines=wrapCanvasText(ctx,message,560);
    lines.forEach((line,i)=>ctx.fillText(line,W/2,y+43+i*17));
    ctx.restore();
  }

  function drawHud(){
    // Верхняя строка статуса.
    roundRect(ctx,16,14,928,49,8,'rgba(27,42,35,.82)','rgba(238,220,174,.22)');
    ctx.fillStyle='#e9d8b4';ctx.font='bold 12px Arial';ctx.textAlign='left';ctx.fillText('ГЛАВА '+(levelIndex+1)+' / 3',30,34);
    ctx.fillStyle='#f5ecd8';ctx.font='bold 16px Georgia';ctx.fillText(level.name,30,53);
    // Монеты.
    ctx.fillStyle='#e9bd57';ctx.beginPath();ctx.arc(665,38,10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#92622b';ctx.stroke();
    ctx.fillStyle='#fff0b0';ctx.font='bold 12px Georgia';ctx.textAlign='center';ctx.fillText('₽',665,42);
    ctx.fillStyle='#f0e3c8';ctx.font='bold 14px Arial';ctx.textAlign='left';ctx.fillText(String(totalCoins),683,43);
    ctx.fillStyle='#b8c4ac';ctx.font='10px Arial';ctx.fillText('МОНЕТЫ',713,42);
    // Индикатор способности «Одеяло»: доступна, активна с остатком касаний или перезаряжается.
    const bx=414, by=21, bw=222, bh=34;
    const cooling=player.blanketCooldown>0;
    const waitingRelease=player.blanketMustRelease && !cooling;
    const active=player.blanketActive;
    const blanketAtLimit=(player.blanketHits||0)>=2;
    const blanketLocked=!player.blanketUnlocked;
    const panelFill=blanketLocked?'rgba(67,66,59,.96)':blanketAtLimit?'rgba(112,66,43,.97)':active?'rgba(75,111,88,.96)':cooling?'rgba(91,58,51,.94)':waitingRelease?'rgba(76,72,56,.94)':'rgba(46,75,60,.94)';
    const panelStroke=blanketLocked?'#9b927b':blanketAtLimit?'#f0a36d':active?'#e4c57e':cooling?'#d47d67':waitingRelease?'#bea76f':'#a9c49a';
    roundRect(ctx,bx,by,bw,bh,7,panelFill,panelStroke);
    // Иконка меняет сам рисунок вместе с состоянием способности.
    // Готово — сложенное одеяло; активно — маленький кокон; перезарядка — одеяло с часами.
    ctx.save();ctx.translate(bx+19,by+17);ctx.lineCap='round';ctx.lineJoin='round';
    if (active) {
      const cocoon=ctx.createLinearGradient(-10,-10,10,13);
      cocoon.addColorStop(0,'#91a894');cocoon.addColorStop(.42,'#527567');cocoon.addColorStop(1,'#243f39');
      ctx.fillStyle=cocoon;ctx.strokeStyle='#f0d39a';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(-10,-5);ctx.quadraticCurveTo(-12,-14,0,-14);ctx.quadraticCurveTo(12,-14,10,-4);ctx.lineTo(11,9);ctx.quadraticCurveTo(0,15,-11,9);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.fillStyle='#19332f';ctx.beginPath();ctx.ellipse(0,-5,8,6,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#f8e9c9';ctx.beginPath();ctx.arc(-3,-5,1.35,0,Math.PI*2);ctx.arc(3,-5,1.35,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(235,214,174,.85)';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(-7,4);ctx.quadraticCurveTo(0,8,7,4);ctx.stroke();
      const remaining=Math.max(0,2-player.blanketHits);
      for(let i=0;i<2;i++){
        ctx.fillStyle=i<remaining?'#f7d58a':'rgba(55,43,32,.75)';
        ctx.beginPath();ctx.arc(-5+i*10,13,2.1,0,Math.PI*2);ctx.fill();
      }
      if(blanketAtLimit){ctx.strokeStyle='#ffb16d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-8,-12);ctx.lineTo(-2,-5);ctx.lineTo(-5,0);ctx.lineTo(4,5);ctx.stroke();}
    } else {
      ctx.fillStyle=blanketLocked?'#77766d':cooling?'#59605a':waitingRelease?'#8a8064':'#c6b184';
      ctx.strokeStyle=cooling?'#ad9588':'#f1dfb8';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(-11,-4);ctx.quadraticCurveTo(-6,-13,2,-9);ctx.quadraticCurveTo(12,-5,10,5);ctx.quadraticCurveTo(2,12,-9,7);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.strokeStyle=cooling?'#8d948c':'#6b806b';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(-7,-1);ctx.quadraticCurveTo(0,3,7,-1);ctx.moveTo(-6,4);ctx.quadraticCurveTo(0,7,6,4);ctx.stroke();
      if(cooling){
        // Небольшие часы и круговой индикатор оставшегося времени.
        ctx.fillStyle='#ead4c4';ctx.strokeStyle='#7d5148';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.arc(7,-7,6,0,Math.PI*2);ctx.fill();ctx.stroke();
        ctx.strokeStyle='#6a4540';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(7,-7);ctx.lineTo(7,-11);ctx.moveTo(7,-7);ctx.lineTo(10,-6);ctx.stroke();
        const progress=1-clampValue(player.blanketCooldown/10,0,1);
        ctx.strokeStyle='#f0a08a';ctx.lineWidth=2.2;ctx.beginPath();ctx.arc(0,0,15,-Math.PI/2,-Math.PI/2+Math.PI*2*progress);ctx.stroke();
      } else if(waitingRelease){
        // Замок напоминает, что сначала нужно отпустить удерживаемую клавишу.
        ctx.fillStyle='#d9c28e';ctx.strokeStyle='#4b4534';ctx.lineWidth=1.1;
        roundRect(ctx,3,-7,10,10,2,ctx.fillStyle,ctx.strokeStyle);
        ctx.beginPath();ctx.arc(8,-7,3.2,Math.PI,0);ctx.stroke();
      } else if(blanketAtLimit){
        // Трещина остаётся видимой и после ручного отпускания одеяла:
        // защита исчерпана, следующее новое касание сорвёт её.
        ctx.strokeStyle='#ef9b67';ctx.lineWidth=2.2;
        ctx.beginPath();ctx.moveTo(-5,-9);ctx.lineTo(1,-2);ctx.lineTo(-2,3);ctx.lineTo(6,9);ctx.stroke();
      } else {
        const remaining=Math.max(0,3-player.blanketHits);
        for(let i=0;i<2;i++){
          ctx.fillStyle=i<remaining?'#f7d58a':'rgba(86,68,48,.58)';
          ctx.beginPath();ctx.arc(-5+i*10,12,2.2,0,Math.PI*2);ctx.fill();
        }
      }
    }
    ctx.restore();
    ctx.textAlign='left';ctx.textBaseline='middle';
    const remainingTouches=Math.max(0,2-player.blanketHits);
    const touchWord=remainingTouches===1?'КАСАНИЕ':remainingTouches===0?'КАСАНИЙ':'КАСАНИЯ';
    if(blanketLocked){ctx.fillStyle='#e2ddcc';ctx.font='bold 10px Arial';ctx.fillText('ОДЕЯЛО НЕ ИЗУЧЕНО',bx+38,by+11);ctx.font='9px Arial';ctx.fillText('ОСВОИТЕ ПРИЁМ В ПЕРВОМ МИРЕ',bx+38,by+25);}
    else if(cooling){ctx.fillStyle='#ffe0d3';ctx.font='bold 10px Arial';ctx.fillText('ПЕРЕЗАРЯДКА',bx+38,by+11);ctx.font='bold 13px Arial';ctx.fillText(Math.ceil(player.blanketCooldown)+' с',bx+38,by+25);}
    else if(waitingRelease){ctx.fillStyle='#f0dfb8';ctx.font='bold 10px Arial';ctx.fillText('ГОТОВО',bx+38,by+11);ctx.font='bold 11px Arial';ctx.fillText('ОТПУСТИТЕ E',bx+38,by+25);}
    else if(blanketAtLimit && active){ctx.fillStyle='#ffe0c4';ctx.font='bold 10px Arial';ctx.fillText('УКРЫТИЕ НА ПРЕДЕЛЕ',bx+38,by+11);ctx.font='bold 9px Arial';ctx.fillText('СЛЕДУЮЩЕЕ КАСАНИЕ СОРВЁТ',bx+38,by+25);}
    else if(blanketAtLimit){ctx.fillStyle='#ffe0c4';ctx.font='bold 10px Arial';ctx.fillText('ЗАЩИТА ИЗРАСХОДОВАНА',bx+38,by+11);ctx.font='bold 9px Arial';ctx.fillText('СЛЕДУЮЩЕЕ КАСАНИЕ СОРВЁТ',bx+38,by+25);}
    else if(active){ctx.fillStyle='#fff0c7';ctx.font='bold 10px Arial';ctx.fillText('УКРЫТИЕ АКТИВНО',bx+38,by+11);ctx.font='bold 9px Arial';ctx.fillText('СТОЙТЕ НА МЕСТЕ · ОСТ.: '+remainingTouches,bx+38,by+25);}
    else {ctx.fillStyle='#e7eedc';ctx.font='bold 10px Arial';ctx.fillText('ОДЕЯЛО ГОТОВО · [E]',bx+38,by+11);ctx.font='10px Arial';ctx.fillText(remainingTouches===3?'УДЕРЖИВАЙТЕ ДЛЯ ЗАЩИТЫ':'ОСТАЛОСЬ: '+remainingTouches+' '+touchWord,bx+38,by+25);}
    ctx.textBaseline='alphabetic';
    ctx.fillStyle='#c9c4a9';ctx.font='9px Arial';ctx.textAlign='right';ctx.fillText((DIFFICULTIES[difficultyId]||DIFFICULTIES.medium).name.toUpperCase(),805,28);
    ctx.fillStyle='#d5d0ba';ctx.font='10px Arial';ctx.textAlign='left';ctx.fillText('ЖИЗНИ',827,28);
    const maxLives = getMaxLives();
    for(let i=0;i<maxLives;i++){
      const x=850+i*14;ctx.fillStyle=i<lives?'#d96f5d':'rgba(217,111,93,.22)';
      ctx.beginPath();ctx.moveTo(x,42);ctx.bezierCurveTo(x-13,33,x-13,51,x,57);ctx.bezierCurveTo(x+13,51,x+13,33,x,42);ctx.fill();
    }
    ctx.fillStyle='#f0d7a1';ctx.font='9px Arial';ctx.textAlign='left';ctx.fillText('ЗАРЯДЫ ОДЕЯЛА: '+blanketCharges,713,56);
    // Нижняя подсказка. Длинные фразы автоматически переносятся внутри плашки.
    const hint = endingSleepState ? 'ОБЛОМОВ УСТРОИЛСЯ НА ДИВАНЕ И ЗАСЫПАЕТ…' : levelIndex===0 ? 'ЦЕЛЬ: доберитесь до дивана  ·  Вазы падают при приближении — перепрыгните осколки' : level.boss && level.boss.active && !level.boss.defeated
      ? (level.boss.phase===3
        ? 'БОСС: запрыгните на большую подушку слева, затем на открытый будильник сверху'
        : level.boss.phase===2
          ? (level.boss.rollState==='windup' ? 'БОСС ПРИЦЕЛИВАЕТСЯ: красная полоса покажет путь. Приготовьтесь прыгнуть!' : level.boss.rollState==='charge' ? (level.boss.rollJumpCueShown ? 'СЕЙЧАС ПРЫЖОК! КРАСНАЯ РАМКА — ХИТБОКС, КАСАНИЕ ОПАСНО!' : 'БОСС НЕСЁТСЯ: следите за меткой у Обломова и дождитесь команды к прыжку') : level.boss.rollState==='stun' ? 'БОСС ОГЛУШЁН — передохните и приготовьтесь к следующему рывку' : 'БОСС ПЕРЕКАТЫВАЕТСЯ НА ДРУГОЙ КРАЙ — НЕ ОСТАНАВЛИВАЙТЕСЬ')
          : 'БОСС: низкая подушка — ПРЫГАЙТЕ  ·  средняя — ПРИСЕДАЙТЕ  ·  высокая — ОСТАВАЙТЕСЬ НА ЗЕМЛЕ')
      : level.kind==='garden'
        ? (()=>{const found=level.tasks.filter(task=>['memory_apple','memory_basin','memory_home'].includes(task.id)&&task.done).length;const chest=level.tasks.find(task=>task.id==='memory_cache');return 'ОБЛОМОВКА: яблоневый сад · сеновал и голубятня · родной дом. Нажмите F рядом · Воспоминания: '+found+'/3 · '+(chest?.done?'СЕМЕЙНЫЙ ЛАРЕЦ ОТКРЫТ':'все три откроют семейный ларец');})()
        : level.kind==='city'
          ? (()=>{const done=level.tasks.filter(task=>task.done).length;return 'ВЫБОРГСКАЯ СТОРОНА: нажмите F у поленьев, калитки и коровы · Хозяйственные дела: '+done+'/3 · Освободите проходы';})()
          : (levelIndex===0&&level.blanketLesson&&!level.blanketLesson.completed
          ? (level.blanketLesson.visitorsSpawned
             ? 'ГОСТИ ПРОХОДЯТ МИМО: не снимайте одеяло — они упадут в яму.'
             : 'ОБУЧЕНИЕ: удерживайте E, чтобы накрыться одеялом. Гости появятся после активации.')
          : 'ЦЕЛЬ: доберитесь до выхода  ·  Низкие балки: пригнитесь  ·  Прыжок сверху обезвреживает противника');
    const hintFont=level.boss && level.boss.active && !level.boss.defeated?'bold 10px Arial':'11px Arial';
    ctx.font=hintFont;
    const hintLines=wrapCanvasText(ctx,hint,884);
    const hintLineHeight=13;
    const hintHeight=Math.max(31,hintLines.length*hintLineHeight+12);
    const hintY=H-hintHeight-16;
    roundRect(ctx,16,hintY,928,hintHeight,6,'rgba(27,42,35,.70)','rgba(238,220,174,.16)');
    ctx.fillStyle='#c8c8ad';ctx.textAlign='left';ctx.textBaseline='middle';
    const hintStartY=hintY+(hintHeight-hintLines.length*hintLineHeight)/2+hintLineHeight/2;
    hintLines.forEach((line,index)=>ctx.fillText(line,29,hintStartY+index*hintLineHeight,884));
    ctx.textBaseline='alphabetic';
    if(toastTimer>0){
      ctx.save();
      ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      const toastLines=wrapCanvasText(ctx,toast,720);
      const toastLineHeight=16;
      const toastWidth=Math.min(W-32,Math.max(240,Math.max(...toastLines.map(line=>ctx.measureText(line).width))+36));
      const toastHeight=16+toastLines.length*toastLineHeight;
      const preferredToastY=level && level.boss && level.boss.active && !level.boss.defeated?130:77;
      const toastY=Math.min(preferredToastY,H-toastHeight-12);
      roundRect(ctx,(W-toastWidth)/2,toastY,toastWidth,toastHeight,7,'rgba(45,58,47,.94)','rgba(238,213,157,.42)');
      ctx.fillStyle='#f0d99e';
      const toastStartY=toastY+8+toastLineHeight/2;
      toastLines.forEach((line,index)=>ctx.fillText(line,W/2,toastStartY+index*toastLineHeight,toastWidth-28));
      ctx.restore();
    }
  }

  function easeWake(t){
    t=Math.max(0,Math.min(1,t));
    return t*t*(3-2*t);
  }

  function drawBedroomBed(){
    if(level.kind!=='room'||levelIndex!==0)return;
    const x=36-camera;
    if(x>W+240||x+180<-40)return;
    ctx.save();ctx.translate(x,FLOOR);ctx.scale(180/207,56/141);ctx.translate(0,-FLOOR);
    ctx.fillStyle='rgba(34,25,18,.30)';ctx.beginPath();ctx.ellipse(111,461,112,11,0,0,Math.PI*2);ctx.fill();
    const wood=ctx.createLinearGradient(0,332,0,470);
    wood.addColorStop(0,'#a57845');wood.addColorStop(.24,'#704a2d');wood.addColorStop(.62,'#422c20');wood.addColorStop(1,'#261d18');
    // Four carved legs.
    for(const lx of [8,42,156,184]){
      roundRect(ctx,lx,409,12,59,3,wood,'#bd955a');
      ctx.fillStyle='#a98049';ctx.beginPath();ctx.ellipse(lx+6,466,10,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(221,184,119,.62)';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(lx+3,418);ctx.lineTo(lx+3,458);ctx.stroke();
    }
    // High carved headboard.
    roundRect(ctx,0,335,29,105,4,wood,'#d1aa6b');
    roundRect(ctx,6,344,17,84,3,'#563726','#b38b52');
    ctx.fillStyle='#9a7044';ctx.beginPath();ctx.ellipse(14.5,338,18,8,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#dfbd7d';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#d8b775';ctx.beginPath();ctx.arc(14,329,5,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#d1ad70';ctx.lineWidth=1.3;
    ctx.beginPath();ctx.moveTo(8,356);ctx.quadraticCurveTo(14,366,20,356);ctx.moveTo(8,388);ctx.quadraticCurveTo(14,398,20,388);ctx.stroke();
    // Footboard and inset ornaments.
    roundRect(ctx,178,365,29,75,4,wood,'#d1aa6b');
    roundRect(ctx,184,373,17,56,3,'#593a28','#b38b52');
    for(let i=0;i<3;i++){const ry=380+i*19;ctx.fillStyle='#c29a5a';ctx.beginPath();ctx.arc(192,ry,4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#e0c58f';ctx.lineWidth=1;ctx.beginPath();ctx.arc(192,ry,2,0,Math.PI*2);ctx.stroke();}
    ctx.fillStyle='#d8b775';ctx.beginPath();ctx.arc(192,358,5,0,Math.PI*2);ctx.fill();
    // Side rail with gold piping and repeated floral carving.
    roundRect(ctx,23,408,169,28,5,wood,'#c39b60');
    ctx.strokeStyle='rgba(234,197,128,.78)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(30,414);ctx.quadraticCurveTo(107,430,185,414);ctx.stroke();
    for(let i=0;i<9;i++){const px=37+i*17;ctx.fillStyle='#d2ae6b';ctx.beginPath();ctx.ellipse(px,423,3.2,5,0,0,Math.PI*2);ctx.fill();}
    // Thick mattress, pressed cotton sheet and detailed pillow.
    const mattress=ctx.createLinearGradient(0,377,0,419);
    mattress.addColorStop(0,'#f1e4c9');mattress.addColorStop(.48,'#c6b28e');mattress.addColorStop(1,'#85765f');
    roundRect(ctx,25,378,160,43,12,mattress,'#dfc99a');
    ctx.strokeStyle='rgba(117,87,57,.44)';ctx.lineWidth=1.1;
    for(let i=0;i<7;i++){const px=38+i*27;ctx.beginPath();ctx.moveTo(px,387);ctx.quadraticCurveTo(px-4,399,px,412);ctx.stroke();}
    const pillow=ctx.createLinearGradient(34,358,97,399);
    pillow.addColorStop(0,'#f5ecd8');pillow.addColorStop(1,'#b7a486');
    roundRect(ctx,35,359,78,37,12,pillow,'#b68c58');
    ctx.strokeStyle='rgba(151,120,76,.4)';ctx.lineWidth=1;ctx.strokeRect(41,365,66,25);
    for(const px of [48,102]){ctx.fillStyle='#d3b275';ctx.beginPath();ctx.arc(px,378,1.6,0,Math.PI*2);ctx.fill();}
    // Burgundy quilt with repeating embroidered rosettes.
    const quilt=ctx.createLinearGradient(102,383,185,425);
    quilt.addColorStop(0,'#8a4a42');quilt.addColorStop(.5,'#5b3035');quilt.addColorStop(1,'#33242a');
    ctx.fillStyle=quilt;ctx.strokeStyle='#d2ad6f';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(107,380);ctx.quadraticCurveTo(145,369,185,389);ctx.lineTo(185,423);ctx.quadraticCurveTo(145,411,109,421);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='rgba(232,194,135,.6)';ctx.lineWidth=1;
    for(let i=0;i<4;i++){const px=118+i*17;ctx.beginPath();ctx.moveTo(px,385);ctx.quadraticCurveTo(px+8,401,px,416);ctx.stroke();}
    for(let i=0;i<5;i++){const px=116+i*15;ctx.fillStyle='#d6b477';ctx.beginPath();ctx.arc(px,399,2.2,0,Math.PI*2);ctx.fill();}
    ctx.strokeStyle='#d9ba7b';ctx.lineWidth=2;for(const px of [113,183]){ctx.beginPath();ctx.moveTo(px,416);ctx.lineTo(px+5,428);ctx.stroke();}
    ctx.fillStyle='#e0c17f';ctx.beginPath();ctx.arc(8,440,2.5,0,Math.PI*2);ctx.arc(198,440,2.5,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

    // Рисуем статус сундука отдельным передним слоем: декорации и платформы
  // больше не могут перекрыть надпись «Закрыто».
  function drawLockedChestLabel(){
    if(level.kind!=='garden'||!player)return;
    for(const task of (level.tasks||[])){
      if(task.type!=='memory_cache'||task.done||taskRequirementsMet(task))continue;
      const sx=task.x-camera;
      if(sx<-90||sx>W+90)continue;
      const taskPlatformY=Number(task.platformY??FLOOR);
      const taskBaseY=taskPlatformY-FLOOR+(taskPlatformY<FLOOR?20:0);
      ctx.save();
      ctx.font='bold 11px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
      roundRect(ctx,sx-35,taskBaseY+405,70,22,5,'rgba(36,48,39,.98)','#d0b477');
      ctx.fillStyle='#f5e6c6';ctx.fillText('Закрыто',sx,taskBaseY+416);
      ctx.restore();
    }
  }

  function render(){
    ctx.clearRect(0,0,W,H);
    if(!level){
      const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#d8c6a0');g.addColorStop(1,'#6d7962');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.fillStyle='rgba(39,53,43,.22)';ctx.fillRect(0,390,W,150);
      ctx.fillStyle='#ead8b2';ctx.font='bold 32px Georgia';ctx.textAlign='center';ctx.fillText('Обломов: Великий Подъём',W/2,205);
      return;
    }
    drawBackground();
    drawEnvironmentDetails();
    if (level.boss && level.boss.active) drawBossArenaBackdrop(level.boss);
    drawPlatforms();
    // Фиксированный порядок глубины: пол → NPC в среднем плане → мебель и крупные
    // предметы комнаты → опасности/сбор → Обломов и интерфейс.
    if(!(level.boss&&level.boss.active))drawZakhar();
    drawBedroomBed();
    drawRoomSofa();
    drawRoomFurniture();
    if (!(level.boss && level.boss.active)) {
      drawHazards();
      for(const coin of level.coins)drawCoin(coin);
      for(const enemy of level.enemies)drawEnemy(enemy);
    }
    drawLockedChestLabel();
    drawBoss();
    drawGoal();
    if(endingSleepState)drawSleepingOnSofa();else drawPlayer();
    drawCharacterSpeech();
    for(const part of particles){ctx.globalAlpha=Math.max(0,part.life/part.max);ctx.fillStyle=part.color;ctx.beginPath();ctx.arc(part.x-camera,part.y,part.size,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
    drawHud();
    drawBlanketLessonPrompt();
    drawBossHud();
    if(storyDialogueTimer>0&&storyDialogue){
      ctx.save();
      const fade=Math.min(1,storyDialogueTimer/.45,(storyDialogueDuration-storyDialogueTimer)/.22);
      ctx.globalAlpha=Math.max(0,fade);
      ctx.font='italic 16px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
      const textMaxWidth=610;
      const lines=wrapCanvasText(ctx,storyDialogue,textMaxWidth);
      const lineH=19;
      const textWidth=Math.max(...lines.map(line=>ctx.measureText(line).width),0);
      const portraitSize=46,leftColumn=72,rightPadding=20;
      const panelW=Math.min(780,Math.max(300,leftColumn+textWidth+rightPadding));
      const panelH=Math.max(66,lines.length*lineH+20);
      const panelX=(W-panelW)/2,panelY=76;
      roundRect(ctx,panelX,panelY,panelW,panelH,8,'rgba(28,42,35,.96)','rgba(230,198,135,.82)');

      // Portrait medallion: the portrait alone identifies the speaker.
      const portraitX=panelX+14,portraitY=panelY+(panelH-portraitSize)/2;
      ctx.save();
      ctx.beginPath();ctx.arc(portraitX+portraitSize/2,portraitY+portraitSize/2,portraitSize/2,0,Math.PI*2);ctx.clip();
      if(oblomovPortraitImage.complete&&oblomovPortraitImage.naturalWidth>0){
        ctx.drawImage(oblomovPortraitImage,28,0,92,112,portraitX,portraitY,portraitSize,portraitSize);
      }else{
        ctx.fillStyle='#6b8069';ctx.fillRect(portraitX,portraitY,portraitSize,portraitSize);
        ctx.fillStyle='#f4e7ca';ctx.font='bold 20px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText('О',portraitX+portraitSize/2,portraitY+portraitSize/2);
      }
      ctx.restore();
      ctx.strokeStyle='#d4b77a';ctx.lineWidth=2;ctx.beginPath();ctx.arc(portraitX+portraitSize/2,portraitY+portraitSize/2,portraitSize/2,0,Math.PI*2);ctx.stroke();

      // Compact panel: the dialogue is centered in the text area beside the portrait.
      const textLeft=panelX+leftColumn,textRight=panelX+panelW-rightPadding;
      const textCenterX=(textLeft+textRight)/2;
      ctx.fillStyle='#f4e7ca';ctx.font='italic 16px Georgia';ctx.textAlign='center';ctx.textBaseline='middle';
      const textBlockHeight=lines.length*lineH;
      const textStartY=panelY+(panelH-textBlockHeight)/2+lineH/2;
      lines.forEach((line,i)=>ctx.fillText(line,textCenterX,textStartY+i*lineH,textMaxWidth));
      ctx.restore();
    }
    if(mode==='paused'){
      ctx.fillStyle='rgba(17,25,21,.58)';ctx.fillRect(0,0,W,H);ctx.fillStyle='#f4e7c9';ctx.font='bold 34px Georgia';ctx.textAlign='center';ctx.fillText('ПАУЗА',W/2,H/2);
    }
  }

  function frame(timestamp){
    const dt=Math.min(.033,(timestamp-lastTime)/1000||0);lastTime=timestamp;
    if(mode==='playing')update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function resumePausedGame(){
    mode='playing';
    keys.clear();
    jumpQueued=false;
    hideOverlay();
    startMusic();
  }

  function togglePause(){
    if(mode==='playing'){
      saveProgress();
      mode='paused';
      keys.clear();
      jumpQueued=false;
      stopMusic();
      showOverlay('Передышка','Обломов задумался…','Путешествие остановлено. Можно продолжить с того же места, начать прохождение заново или вернуться в главное меню.','Продолжить','Нажмите P или Esc, чтобы вернуться в игру',resumePausedGame);
      configureModalActions([
        {label:'Начать с начала',action:startGame},
        {label:'Главное меню',action:showMainMenu}
      ]);
    } else if(mode==='paused') {
      resumePausedGame();
    }
  }

  function isTextEntryTarget(target){
    if(!target)return false;
    const tag=String(target.tagName||'').toUpperCase();
    return target.isContentEditable===true ||
      target.getAttribute?.('contenteditable')==='true' ||
      tag==='INPUT' || tag==='TEXTAREA' || tag==='SELECT';
  }

  document.addEventListener('keydown',e=>{
    if(wakeState)return;
    // On the Russian layout KeyA/KeyD/KeyW/KeyS type ф/в/ц/ы.
    // Do not handle game shortcuts or call preventDefault while typing a result name.
    if(isTextEntryTarget(e.target))return;
    const relevant=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','ShiftLeft','ShiftRight','KeyA','KeyD','KeyS','KeyW','KeyE','KeyF','KeyP','Escape'];
    resumeAudioFromGesture();
    if(relevant.includes(e.code))e.preventDefault();
    if((e.code==='KeyP'||e.code==='Escape')&&!e.repeat){togglePause();return;}
    if(mode==='blanketTutorial'&&e.code==='KeyE'&&!e.repeat){mode='playing';hideOverlay();keys.clear();keys.add('KeyE');return;}
    if((e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW')&&!e.repeat)jumpQueued=true;
    keys.add(e.code);
  },{passive:false});
  document.addEventListener('keyup',e=>keys.delete(e.code));
  document.addEventListener('pointerdown',resumeAudioFromGesture,{capture:true});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden || !musicEnabled || (mode!=='playing' && mode!=='menu') || !audioContext) return;
    const context=audioContext;
    const continueExistingMusic=()=>{
      if(context!==audioContext || context.state!=='running' || !musicEnabled || (mode!=='playing' && mode!=='menu')) return;
      if(musicTimer===null){
        // Музыка ещё не была запущена (например, автозапуск был заблокирован).
        if(mode==='playing')startMusic(false);
        else startMenuMusic(false);
      }else{
        // Сохраняем musicBeat и существующий таймер. Планировщик сам перенесёт
        // ближайшую ноту вперёд, если браузер задержал таймер в фоновой вкладке.
        scheduleMusicBeat(mode==='menu');
      }
    };
    if(context.state==='running'){
      continueExistingMusic();
    }else{
      try{
        const resumed=context.resume();
        if(resumed && typeof resumed.then==='function')resumed.then(continueExistingMusic).catch(()=>{});
        else continueExistingMusic();
      }catch(_){}
    }
  });
  window.addEventListener('blur',()=>keys.clear());

  document.querySelectorAll('.touch-btn').forEach(button=>{
    const key=button.dataset.key;
    const down=e=>{e.preventDefault();keys.add(key);if(key==='Space')jumpQueued=true;button.classList.add('active');try{button.setPointerCapture(e.pointerId);}catch(_){} };
    const up=e=>{e.preventDefault();keys.delete(key);button.classList.remove('active');};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('lostpointercapture',up);
  });

  // Правильная плотность пикселей на Retina-экранах.
  function fitCanvas(){
    const dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  window.addEventListener('resize',fitCanvas);fitCanvas();

  function updateAudioControls() {
    musicToggle.classList.toggle('is-muted',!musicEnabled);
    effectsToggle.classList.toggle('is-muted',!effectsEnabled);
    musicToggle.setAttribute('aria-pressed',String(musicEnabled));
    effectsToggle.setAttribute('aria-pressed',String(effectsEnabled));
    musicToggle.setAttribute('aria-label','Музыка '+(musicEnabled?'включена':'выключена'));
    effectsToggle.setAttribute('aria-label','Звуковые эффекты '+(effectsEnabled?'включены':'выключены'));
    musicToggle.title='Музыка '+(musicEnabled?'включена':'выключена');
    effectsToggle.title='Звуковые эффекты '+(effectsEnabled?'включены':'выключены');
  }

  saveResultButton.addEventListener('click',saveRunResult);
  touchPause.addEventListener('click',togglePause);
  musicToggle.addEventListener('click',()=>{
    musicEnabled=!musicEnabled;
    saveAudioSettings();updateAudioControls();
    if(musicEnabled){
      // Единственный путь запуска: после успешного resume() helper сам выберет тему меню или игры.
      resumeAudioFromGesture();
    }else stopMusic();
  });
  effectsToggle.addEventListener('click',()=>{
    effectsEnabled=!effectsEnabled;
    saveAudioSettings();updateAudioControls();
    if(effectsEnabled)resumeAudioFromGesture();
  });
  document.addEventListener('click',event=>{
    // Safari can ignore pointerdown in embedded contexts; a trusted click is a second unlock path.
    resumeAudioFromGesture();
    const button=event.target && event.target.closest ? event.target.closest('button') : null;
    if(button && !button.classList.contains('touch-btn'))playSound('uiClick');
  },{capture:true});

  const savedAtLaunch = readSave();
  if (savedAtLaunch) showMainMenu();
  else {
    showOverlay('Литературное приключение','Пора просыпаться, Илья Ильич!','Путь начинается в комнате на Гороховой. Помогите Илье Ильичу пройти три мира, собрать монеты и победить Великую Обломовщину, чтобы окончательно проснуться.','Начать путешествие','',startGame,true);
    configureModalActions([{label:'Таблица рекордов',action:showLeaderboard}]);
    modal.classList.add('book-menu');
    startMenuMusic(true);
  }
  updateAudioControls();
  requestAnimationFrame(frame);
})();
