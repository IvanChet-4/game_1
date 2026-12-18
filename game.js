/* ============================================================================
   СЕРВЕРНОЕ ЧИСТИЛИЩЕ — браузерный платформер на чистом Canvas 2D.
   Без внешних библиотек, шрифтов и изображений: вся графика и звук
   синтезируются кодом. Запуск: открыть index.html в браузере.

   Структура файла:
     1. Константы, утилиты, палитры уровней, пиксельный шрифт
     2. SoundEngine  — синтез звука через Web Audio API
     3. Input        — клавиатура, сенсорные кнопки, касание экрана
     4. Фон          — параллакс: небо, ядро, серверные башни, кабели, искры
     5. Тайлы        — отрисовка серверных платформ, кирпичей, труб и т.д.
     6. Camera       — плавное следование за игроком и тряска
     7. Персонажи    — пиксельные герой и ходячие АТС
     8. Player       — физика, анимации, вариативный прыжок
     9. Enemy        — патрулирование, повороты у края, топтание
    10. Level        — карта, коллизии, монеты, блоки, финиш, чекпоинты
    11. Game         — состояния, HUD, экраны, игровой цикл
    12. Данные уровней и запуск
   ========================================================================== */
'use strict';

/* ============================================================================
   1. КОНСТАНТЫ, УТИЛИТЫ, ПАЛИТРЫ, ШРИФТ
   ========================================================================== */

const VIEW_W = 960;
const VIEW_H = 540;
const TILE = 36;
const ROWS = 15;

// Физика (единицы: пиксели и секунды).
const GRAVITY = 2100;
const ENEMY_GRAVITY = 1750;
const MAX_FALL = 980;
const MOVE_ACCEL = 1900;
const AIR_ACCEL = 1450;
const FRICTION = 2500;
const AIR_DRAG = 330;
const MAX_RUN = 265;
const JUMP_VELOCITY = -760;
const JUMP_CUT = 0.42;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.13;
const STOMP_BOUNCE = -460;
const STOMP_BOUNCE_HELD = -625;

const PLAYER_W = 24;
const PLAYER_H = 42;
const INTRO_DURATION = 2.35;
const CLEAR_DURATION = 4.0;

// Наборы тайлов.
const SOLID_TILES = new Set(['#', 'B', '?', 'U', 'V', 'S', 'M', '[', ']', '{', '}']);
const BUMPABLE_TILES = new Set(['?', 'S', 'B']);
const START_LIVES = 3;
const MAX_LIVES = 5;
const MAX_SHIELD = 2;
const COIN_SCORE = 100;
const STOMP_SCORE = 200;
const HEAVY_STOMP_SCORE = 300;
const SECRET_SCORE = 250;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mod = (n, m) => ((n % m) + m) % m;
const padNum = (n, len) => String(Math.max(0, Math.floor(n))).padStart(len, '0');

/** Детерминированное «случайное» число 0..1 (нужно для стабильного фона). */
function rand01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Псевдослучайное число для конкретной клетки карты. */
function rand2(col, row, salt = 0) {
  return rand01(col * 37.17 + row * 91.73 + salt * 53.11 + 7.13);
}

/** Преобразует #rrggbb в rgba(). */
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/* ------------------------------- Палитры -------------------------------- */

const BASE_THEME = {
  id: 'base', name: 'БАЗА', sector: 'СЕКТОР 00',
  sky: ['#03060b', '#08131f', '#1d1218'], horizon: '#321a1c', sunDisc: '#07070c',
  glow: '#ff5b35', accent: '#58e6ff', accent2: '#ffbd5c', danger: '#ff4b3e',
  far1: '#070d15', far2: '#0a131e', tower: '#0a1520', rack: '#0c1b29', rackEdge: '#152b3e',
  windowA: '#58e6ff', windowB: '#ffb454', wire: '#030508', cableGlow: '#ff5b35', smoke: '#101821',
  groundTop: '#33485c', groundBody: '#121a24', groundDeep: '#080d14', groundEdge: '#9db3c7',
  groundRivet: '#596d82', groundVent: '#1f2c3a', groundTrace: '#2a4658',
  brickMain: '#5e2b25', brickHi: '#b9583d', brickLo: '#341713', brickMortar: '#160c0b',
  pipeMain: '#2a6554', pipeHi: '#7bd0a7', pipeLo: '#0f241e', pipeRim: '#3c806d', pipeBand: '#c8a440',
  qMain: '#c4821f', qHi: '#ffe08a', qLo: '#5c3408', qSymbol: '#3b2005',
  usedMain: '#3c4652', usedHi: '#8795a3', usedLo: '#232b34',
  metalMain: '#34495e', metalHi: '#8ba2b8', metalLo: '#15202c',
  spikeMain: '#9aa7b3', spikeHi: '#e7eff5',
  enemyBody: '#84949c', enemyHi: '#c8d5d9', enemyLo: '#3a464f', enemyDark: '#1b242c',
  enemyScreen: '#07131a', enemyEye: '#ff5b35', enemyLed: '#ffb454',
  panel: 'rgba(4,7,12,0.86)', panelLine: 'rgba(88,230,255,0.42)'
};

const THEMES = [
  Object.assign({}, BASE_THEME, {
    id: 'cool', name: 'ОХЛАЖДЕНИЕ', sector: 'СЕКТОР 01'
  }),
  Object.assign({}, BASE_THEME, {
    id: 'heat', name: 'ПЕРЕГРЕВ', sector: 'СЕКТОР 02',
    sky: ['#110506', '#2b0b0b', '#57150e'], horizon: '#6b1f12', sunDisc: '#100506',
    glow: '#ff7a2a', accent: '#ffc15a', accent2: '#ff6a3d', danger: '#ff3b2f',
    far1: '#0f0606', far2: '#1c0a08', tower: '#200c0a', rack: '#25100c', rackEdge: '#451b12',
    windowA: '#ffb454', windowB: '#ff5f3c', wire: '#080404', cableGlow: '#ffb454', smoke: '#2a1410',
    groundTop: '#5a3c2f', groundBody: '#1c120e', groundDeep: '#0b0605', groundEdge: '#d3a57d',
    groundRivet: '#8a6244', groundVent: '#37231a', groundTrace: '#5b3425',
    brickMain: '#7b3320', brickHi: '#e0723c', brickLo: '#3b170e', brickMortar: '#1e0b07',
    pipeMain: '#7d4428', pipeHi: '#e6a56b', pipeLo: '#34180e', pipeRim: '#a25a34', pipeBand: '#ffb454',
    qMain: '#d49224', qHi: '#ffe7a0', qLo: '#693c0a', qSymbol: '#402405',
    usedMain: '#4a3b34', usedHi: '#a08a7c', usedLo: '#2a201b',
    metalMain: '#4a3a34', metalHi: '#b08c71', metalLo: '#1f1612',
    spikeMain: '#b08c74', spikeHi: '#ffe8c7',
    enemyBody: '#958173', enemyHi: '#d9c2ad', enemyLo: '#4b3a30', enemyDark: '#241a15',
    enemyScreen: '#1b0904', enemyEye: '#ff3b2f', enemyLed: '#ffb454',
    panel: 'rgba(12,5,4,0.86)', panelLine: 'rgba(255,193,90,0.42)'
  }),
  Object.assign({}, BASE_THEME, {
    id: 'core', name: 'ЯДРО', sector: 'СЕКТОР 03',
    sky: ['#07030e', '#160927', '#34103f'], horizon: '#4a1554', sunDisc: '#07030c',
    glow: '#ff3d8b', accent: '#8dffec', accent2: '#ff64d8', danger: '#ff3d6e',
    far1: '#0a0613', far2: '#120a20', tower: '#160b24', rack: '#1b0d2d', rackEdge: '#352052',
    windowA: '#8dffec', windowB: '#ff64d8', wire: '#050309', cableGlow: '#ff3d8b', smoke: '#1b1029',
    groundTop: '#4a3a66', groundBody: '#171022', groundDeep: '#090611', groundEdge: '#b8a4e0',
    groundRivet: '#756092', groundVent: '#2b1d3c', groundTrace: '#3f2a5c',
    brickMain: '#5d2a5c', brickHi: '#c06ab0', brickLo: '#2f1430', brickMortar: '#160a18',
    pipeMain: '#443064', pipeHi: '#b199f1', pipeLo: '#1a1128', pipeRim: '#63468b', pipeBand: '#ff64d8',
    qMain: '#c07a2b', qHi: '#ffe49a', qLo: '#5d330e', qSymbol: '#3d2108',
    usedMain: '#3c3a55', usedHi: '#8a86ad', usedLo: '#242238',
    metalMain: '#3e3560', metalHi: '#a391d6', metalLo: '#1a1533',
    spikeMain: '#a99bd0', spikeHi: '#f1e8ff',
    enemyBody: '#8780a4', enemyHi: '#d2c9ef', enemyLo: '#403a58', enemyDark: '#1f1b30',
    enemyScreen: '#0b0714', enemyEye: '#ff3d8b', enemyLed: '#8dffec',
    panel: 'rgba(7,3,14,0.88)', panelLine: 'rgba(141,255,236,0.42)'
  })
];

/* ------------------------------ Шрифт 5×7 -------------------------------
   Каждый символ — 7 строк по 5 пикселей. Строки упакованы в base32:
   один символ = 5 бит одной строки (7 символов на глиф).                     */

const GLYPH_HEX = {
  'A':'EHHVHHH','B':'UHHUHHU','C':'EHGGGHE','D':'UHHHHHU','E':'VGGUGGV','F':'VGGUGGG','G':'EHGNHHF','H':'HHHVHHH',
  'I':'V44444V','J':'72222IC','K':'HIKOKIH','L':'GGGGGGV','M':'HRLLHHH','N':'HPLJHHH','O':'EHHHHHE','P':'UHHUGGG',
  'Q':'EHHHLID','R':'UHHUKIH','S':'FGGE11U','T':'V444444','U':'HHHHHHE','V':'HHHHHA4','W':'HHHLLRH','X':'HHA4AHH',
  'Y':'HHA4444','Z':'V1248GV','0':'EHJLPHE','1':'4C4444E','2':'EH1248V','3':'U11E11U','4':'26AIV22','5':'VGU11HE',
  '6':'EGGUHHE','7':'V124888','8':'EHHEHHE','9':'EHHF11E','А':'EHHVHHH','Б':'UGGUHHU','В':'UHHUHHU','Г':'VGGGGGG',
  'Д':'79999VH','Е':'VGGUGGV','Ж':'LLLVLLL','З':'EH161HE','И':'HHJLPHH','Й':'4AHJLPH','К':'HIKOKIH','Л':'799999H',
  'М':'HRLLHHH','Н':'HHHVHHH','О':'EHHHHHE','П':'VHHHHHH','Р':'UHHUGGG','С':'EHGGGHE','Т':'V444444','У':'HHHF11E',
  'Ф':'4VLLLV4','Х':'HHA4AHH','Ц':'IIIIIV1','Ч':'HHHF111','Ш':'LLLLLLV','Щ':'LLLLLV1','Ъ':'S44EHHE','Ы':'HHHPLLP',
  'Ь':'GGGUHHU','Э':'U11F11U','Ю':'ILLLLLI','Я':'FHHF59H','Ё':'AVGUGGV',' ':'0000000','!':'4444404','?':'EH12404',
  '.':'0000004',',':'0000048',':':'0400040',';':'0400048','-':'000E000','—':'000V000','+':'044V440','/':'122488G',
  '%':'PQ248BJ','(':'2488842',')':'8422248','=':'00V0V00','<':'248G842','>':'8421248','_':'000000V','*':'0LEVEL0',
  '#':'AVAAVA0','·':'0004000','×':'0HA4AH0','«':'05AKA50','»':'0KA5AK0','←':'048V840','→':'042V240','↑':'4EL4444',
  '↓':'4444LE4','•':'00EEE00'
};

const BASE32 = '0123456789ABCDEFGHIJKLMNOPQRSTUV';
const FONT_ROWS = {};
for (const ch in GLYPH_HEX) {
  const data = GLYPH_HEX[ch];
  const rows = [];
  for (let i = 0; i < 7; i++) rows.push(BASE32.indexOf(data[i]));
  FONT_ROWS[ch] = rows;
}

const textBitmapCache = new Map();

function normalizeText(text) {
  return String(text).toUpperCase();
}

/** Ширина строки в пикселях при данном масштабе. */
function textWidth(text, scale = 2) {
  const s = normalizeText(text);
  return Math.max(0, s.length * 6 - 1) * scale;
}

/** Создаёт (и кэширует) растр текста, чтобы не рисовать сотни квадратиков каждый кадр. */
function getTextBitmap(text, scale, color, shadowColor) {
  const s = normalizeText(text);
  const key = scale + '|' + color + '|' + (shadowColor || '-') + '|' + s;
  const cached = textBitmapCache.get(key);
  if (cached) return cached;

  const pad = shadowColor ? scale : 0;
  const width = Math.max(0, s.length * 6 - 1) * scale;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width + pad * 2);
  canvas.height = 7 * scale + pad * 2;
  const g = canvas.getContext('2d');

  const draw = (ox, oy, col) => {
    g.fillStyle = col;
    for (let i = 0; i < s.length; i++) {
      const rows = FONT_ROWS[s[i]] || FONT_ROWS['?'];
      const bx = ox + (i * 6) * scale;
      for (let r = 0; r < 7; r++) {
        const bits = rows[r];
        for (let b = 0; b < 5; b++) {
          if (bits & (1 << (4 - b))) g.fillRect(bx + b * scale, oy + r * scale, scale, scale);
        }
      }
    }
  };

  // Сначала тень со сдвигом на один «пиксель» шрифта, затем основной текст.
  if (shadowColor) draw(pad + scale, pad + scale, shadowColor);
  draw(pad, pad, color);

  const bm = { canvas, width: canvas.width, height: canvas.height };
  if (textBitmapCache.size > 1400) textBitmapCache.clear();
  textBitmapCache.set(key, bm);
  return bm;
}

/**
 * Рисует пиксельный текст.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {string} color
 * @param {'left'|'center'|'right'} align
 * @param {string|null} shadow
 */
function drawText(ctx, text, x, y, scale = 2, color = '#f2f6ff', align = 'left', shadow = '#02040a') {
  if (text === '' || text === null || text === undefined) return 0;
  const bm = getTextBitmap(String(text), scale, color, shadow);
  let dx = x;
  if (align === 'center') dx -= bm.width / 2;
  else if (align === 'right') dx -= bm.width;
  ctx.drawImage(bm.canvas, Math.round(dx), Math.round(y));
  return bm.width;
}

/** Разбивает текст на строки по ширине в пикселях. */
function wrapTextLines(text, scale, maxWidth) {
  const maxUnits = Math.max(1, Math.floor((maxWidth + scale) / (6 * scale)));
  const words = String(text).toUpperCase().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? cur + ' ' + w : w;
    if (candidate.length > maxUnits && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Рисует абзац с переносом и центрированием. Возвращает итоговую высоту. */
function drawParagraph(ctx, text, x, y, scale, color, maxWidth, lineGap = 6, align = 'center', shadow = '#02040a') {
  const lines = wrapTextLines(text, scale, maxWidth);
  const lineH = 7 * scale + lineGap;
  for (let i = 0; i < lines.length; i++) {
    drawText(ctx, lines[i], x, y + i * lineH, scale, color, align, shadow);
  }
  return lines.length * lineH;
}

/** Пиксельный прямоугольник-панель со ступенчатыми углами. */
function drawPanel(ctx, x, y, w, h, fill, border, accent) {
  ctx.fillStyle = fill;
  ctx.fillRect(x + 4, y, w - 8, h);
  ctx.fillRect(x, y + 4, w, h - 8);
  ctx.fillStyle = border;
  ctx.fillRect(x + 4, y, w - 8, 2);
  ctx.fillRect(x + 4, y + h - 2, w - 8, 2);
  ctx.fillRect(x, y + 4, 2, h - 8);
  ctx.fillRect(x + w - 2, y + 4, 2, h - 8);
  ctx.fillRect(x + 2, y + 2, 2, 2);
  ctx.fillRect(x + w - 4, y + 2, 2, 2);
  ctx.fillRect(x + 2, y + h - 4, 2, 2);
  ctx.fillRect(x + w - 4, y + h - 4, 2, 2);
  if (accent) {
    ctx.fillStyle = accent;
    ctx.fillRect(x + 8, y + 6, 14, 2);
    ctx.fillRect(x + w - 22, y + h - 8, 14, 2);
  }
}

/* --------------------------- Сохранение в браузере -------------------------- */

const SAVE_KEY = 'server_purgatory_save_v1';

function loadSaveData() {
  const fallback = { hi: 0, muted: false };
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    return {
      hi: Math.max(0, Math.floor(Number(data.hi) || 0)),
      muted: !!data.muted
    };
  } catch (err) {
    return fallback;
  }
}

function writeSaveData(data) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ hi: data.hi, muted: data.muted }));
  } catch (err) {
    /* Приватный режим или file:// без localStorage — игра всё равно работает. */
  }
}

/* ============================================================================
   2. SOUND ENGINE — весь звук синтезируется Web Audio API
   ========================================================================== */

class SoundEngine {
  constructor(muted) {
    this.muted = !!muted;
    this.ctx = null;
    this.master = null;
    this.humStarted = false;
    this.noiseBuffer = null;
  }

  /** Создаёт AudioContext только после жеста пользователя (требование браузеров). */
  ensure() {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      this.startAmbience();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (err) {
      this.ctx = null;
    }
  }

  /** Тихий гул серверной: две низкие волны через фильтр и медленную LFO. */
  startAmbience() {
    if (!this.ctx || this.humStarted) return;
    this.humStarted = true;
    try {
      const ctx = this.ctx;
      const hum = ctx.createGain();
      hum.gain.value = 0.045;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 190;
      filter.Q.value = 0.8;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 82.41;
      const g2 = ctx.createGain();
      g2.gain.value = 0.22;
      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(hum);
      hum.connect(this.master);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.09;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.022;
      lfo.connect(lfoGain);
      lfoGain.connect(hum.gain);

      osc1.start();
      osc2.start();
      lfo.start();
      this.humGain = hum;
    } catch (err) {
      /* Звук — необязательная часть: игра продолжает работать без него. */
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this.ensure();
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.02);
    }
    return this.muted;
  }

  _tone(type, f0, f1, dur, vol, delay = 0) {
    if (this.muted || !this.ctx || !this.master) return;
    try {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + Math.max(0, delay);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(1, f0), t0);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.02, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (err) {
      /* игнорируем аудио-ошибки */
    }
  }

  _noise(dur, vol, delay = 0, f0 = 600, f1 = 120) {
    if (this.muted || !this.ctx || !this.master) return;
    try {
      const ctx = this.ctx;
      if (!this.noiseBuffer) {
        const len = Math.floor(ctx.sampleRate * 0.6);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buffer;
      }
      const t0 = ctx.currentTime + Math.max(0, delay);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(f0, t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, vol), t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (err) {
      /* игнорируем */
    }
  }

  jump() {
    this._tone('square', 245, 570, 0.16, 0.055);
    this._tone('sine', 490, 920, 0.1, 0.022);
  }

  coin() {
    this._tone('square', 988, 988, 0.065, 0.05);
    this._tone('triangle', 1319, 1319, 0.17, 0.06, 0.065);
  }

  bump() {
    this._tone('triangle', 145, 70, 0.11, 0.075);
    this._noise(0.06, 0.025, 0, 320, 120);
  }

  stomp() {
    this._tone('square', 180, 58, 0.12, 0.07);
    this._noise(0.09, 0.05, 0, 700, 160);
  }

  secret() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this._tone('triangle', f, f, 0.12, 0.055, i * 0.065));
    this._noise(0.22, 0.018, 0.16, 2400, 5200);
  }

  shieldBreak() {
    this._tone('sawtooth', 880, 170, 0.24, 0.055);
    this._tone('square', 1250, 300, 0.13, 0.03, 0.02);
    this._noise(0.18, 0.04, 0, 2200, 350);
  }

  checkpoint() {
    this._tone('triangle', 660, 660, 0.08, 0.05);
    this._tone('triangle', 880, 880, 0.16, 0.05, 0.075);
  }

  death() {
    this._tone('square', 392, 392, 0.11, 0.055, 0);
    this._tone('square', 329.6, 329.6, 0.11, 0.055, 0.11);
    this._tone('square', 261.6, 261.6, 0.14, 0.055, 0.22);
    this._tone('sawtooth', 196, 98, 0.32, 0.05, 0.36);
    this._noise(0.28, 0.035, 0.34, 500, 90);
  }

  clear() {
    const seq = [
      [523.25, 0.0, 0.12], [659.25, 0.11, 0.12], [783.99, 0.22, 0.12],
      [1046.5, 0.33, 0.16], [1318.5, 0.5, 0.4]
    ];
    for (const [f, d, len] of seq) {
      this._tone('square', f, f, len, 0.05, d);
      this._tone('triangle', f / 2, f / 2, len, 0.045, d);
    }
  }

  win() {
    const seq = [
      [392.0, 0.0, 0.14], [523.25, 0.13, 0.14], [659.25, 0.26, 0.14], [783.99, 0.39, 0.14],
      [1046.5, 0.52, 0.2], [1318.5, 0.72, 0.2], [1568.0, 0.92, 0.24], [2093.0, 1.16, 0.65]
    ];
    for (const [f, d, len] of seq) {
      this._tone('square', f, f, len, 0.048, d);
      this._tone('triangle', f / 2, f / 2, len, 0.05, d);
    }
    this._tone('sawtooth', 130.81, 130.81, 1.3, 0.03, 0.95);
  }

  gameOver() {
    this._tone('sawtooth', 220, 220, 0.22, 0.05, 0);
    this._tone('sawtooth', 164.8, 164.8, 0.26, 0.05, 0.22);
    this._tone('sawtooth', 110, 55, 0.5, 0.055, 0.5);
    this._noise(0.5, 0.022, 0.5, 240, 60);
  }

  pause() {
    this._tone('square', 440, 440, 0.06, 0.035);
    this._tone('square', 330, 330, 0.09, 0.035, 0.07);
  }

  resume() {
    this._tone('square', 330, 330, 0.06, 0.035);
    this._tone('square', 440, 440, 0.09, 0.035, 0.07);
  }

  start() {
    this._tone('square', 392, 523.25, 0.11, 0.045);
    this._tone('square', 523.25, 783.99, 0.16, 0.045, 0.11);
  }

  select() {
    this._tone('square', 660, 880, 0.08, 0.035);
  }
}

/* ============================================================================
   3. INPUT — клавиатура, сенсорные кнопки и касания канваса
   ========================================================================== */

class Input {
  constructor(game) {
    this.game = game;
    this.sources = new Map();        // действие -> Set(источников)
    this.pressed = new Set();        // действия, нажатые в этом кадре
    this.actionButtons = [];
    this.keyMap = {
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
      Enter: 'confirm', NumpadEnter: 'confirm',
      KeyP: 'pause', Escape: 'escape',
      KeyR: 'restart', KeyM: 'mute'
    };

    this.bindKeyboard();
    this.bindTouchButtons();
    this.bindMetaButtons();

    // Сенсорный режим включается на устройствах с грубым указателем
    // или при первом реальном касании экрана.
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      document.body.classList.add('touch-enabled');
    }
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') document.body.classList.add('touch-enabled');
    }, { passive: true });
    window.addEventListener('touchstart', () => {
      document.body.classList.add('touch-enabled');
    }, { passive: true });

    // Клик/тап по самому игровому полю: старт, пропуск заставки, возврат из паузы.
    this.game.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      this.game.sound.ensure();
      this.game.onCanvasPointer();
    });
    this.game.stage.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const action = this.keyMap[e.code];
      if (!action) return;
      this.game.sound.ensure();
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.addSource(action, 'key:' + e.code);
      // Пробел удобно использовать и как «подтвердить» в меню и на паузе.
      if (e.code === 'Space') this.addSource('confirm', 'key:Space');
    });
    window.addEventListener('keyup', (e) => {
      const action = this.keyMap[e.code];
      if (action) this.removeSource(action, 'key:' + e.code);
      if (e.code === 'Space') this.removeSource('confirm', 'key:Space');
    });
    window.addEventListener('blur', () => this.clearAll());
  }

  bindTouchButtons() {
    this.actionButtons = Array.from(document.querySelectorAll('[data-action]'));
    for (const btn of this.actionButtons) {
      const action = btn.dataset.action;
      const pointers = new Set();
      const down = (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.game.sound.ensure();
        if (e.pointerType === 'touch') document.body.classList.add('touch-enabled');
        pointers.add(e.pointerId);
        this.addSource(action, 'ptr:' + action + ':' + e.pointerId);
        btn.classList.add('is-down');
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* необязательно */ }
      };
      const up = (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        this.removeSource(action, 'ptr:' + action + ':' + e.pointerId);
        if (pointers.size === 0) btn.classList.remove('is-down');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  bindMetaButtons() {
    const bind = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.game.sound.ensure();
        fn();
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    bind('touchPause', () => this.game.onTouchPause());
    bind('touchMenu', () => this.game.onTouchMenu());
    bind('touchRestart', () => this.game.onTouchRestart());
    bind('touchSound', () => this.game.toggleMute());
  }

  addSource(action, id) {
    let set = this.sources.get(action);
    if (!set) {
      set = new Set();
      this.sources.set(action, set);
    }
    const wasDown = set.size > 0;
    set.add(id);
    if (!wasDown) this.pressed.add(action);
  }

  removeSource(action, id) {
    const set = this.sources.get(action);
    if (!set) return;
    set.delete(id);
    if (set.size === 0) this.sources.delete(action);
  }

  isDown(action) {
    const set = this.sources.get(action);
    return !!(set && set.size > 0);
  }

  wasPressed(action) {
    return this.pressed.has(action);
  }

  /** Сбрасывает зажатые клавиши (например, при потере фокуса окна). */
  clearAll() {
    this.sources.clear();
    this.pressed.clear();
    for (const btn of this.actionButtons) btn.classList.remove('is-down');
  }

  /** Вызывается в конце каждого кадра: события нажатия действуют ровно один кадр. */
  endFrame() {
    this.pressed.clear();
  }
}

/* ============================================================================
   4. ФОН — параллакс и процедурный «серверный ад»
   ========================================================================== */

/** Пиксельный диск (ступенчатые края в духе low-res графики). */
function drawPixelDisc(ctx, cx, cy, r, color, step = 4) {
  if (r <= 0) return;
  ctx.fillStyle = color;
  const r2 = r * r;
  for (let y = -r; y < r; y += step) {
    const yy = y + step / 2;
    const half = Math.sqrt(Math.max(0, r2 - yy * yy));
    if (half > 0.5) {
      const w = Math.round(half * 2);
      ctx.fillRect(Math.round(cx - half), Math.round(cy + y), w, step);
    }
  }
}

/** Ступенчатый пиксельный кабель, провисающий между двумя точками. */
function drawPixelCable(ctx, x0, y0, x1, y1, sag, color, thick, sway, phase) {
  ctx.fillStyle = color;
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const wave = Math.sin(u * Math.PI) * Math.sin(sway + u * 2.6 + phase) * 5;
    const x = lerp(x0, x1, u);
    const y = lerp(y0, y1, u) + Math.sin(u * Math.PI) * sag + wave;
    ctx.fillRect(Math.round(x) - 3, Math.round(y) - Math.floor(thick / 2), 6, thick);
  }
}

/** Светящиеся окна-индикаторы на силуэте серверной башни. */
function drawTowerLeds(ctx, x, y, w, h, idx, theme, t, density = 0.34) {
  const cols = Math.max(2, Math.floor(w / 12));
  const rows = Math.max(2, Math.floor(h / 14));
  const padX = Math.max(3, Math.floor((w - cols * 12) / 2) + 3);
  const padY = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const rnd = rand01(idx * 11.3 + r * 4.7 + c * 9.1);
      if (rnd > density) continue;
      const blink = Math.sin(t * (0.7 + rnd * 2.1) + idx * 1.9 + r * 1.3 + c * 1.7);
      if (rnd < 0.08 && blink < 0.2) continue;
      const alpha = rnd < 0.08 ? 0.45 + 0.5 * (0.5 + 0.5 * blink) : 0.5 + 0.35 * (0.5 + 0.5 * blink);
      ctx.fillStyle = rgba(rnd < 0.24 ? theme.windowB : theme.windowA, alpha * 0.85);
      ctx.fillRect(x + padX + c * 12, y + padY + r * 14, 4, 3);
      if (rnd < 0.08) {
        ctx.fillStyle = rgba(theme.accent2, alpha * 0.35);
        ctx.fillRect(x + padX + c * 12 - 1, y + padY + r * 14 - 1, 6, 5);
      }
    }
  }
}

/** Гиперболоидная градирня — характерный силуэт серверного ада. */
function drawCoolingTower(ctx, x, baseY, w, h, idx, theme, t) {
  const rows = 20;
  ctx.fillStyle = theme.far2;
  for (let i = 0; i < rows; i++) {
    const u = i / (rows - 1);                    // 0 — верх, 1 — низ
    const narrow = 0.56 + 0.44 * Math.abs(u - 0.36) / 0.64;
    const rw = w * narrow;
    ctx.fillRect(Math.round(x + (w - rw) / 2), Math.round(baseY - h + u * h), Math.round(rw), Math.ceil(h / rows) + 1);
  }
  // Верхний обод и технологические полосы.
  ctx.fillStyle = theme.far1;
  ctx.fillRect(Math.round(x + w * 0.24), baseY - h, Math.round(w * 0.52), 4);
  ctx.fillStyle = rgba(theme.rackEdge, 0.5);
  for (let k = 1; k < 4; k++) {
    ctx.fillRect(Math.round(x + w * 0.12), Math.round(baseY - h * (0.16 * k)), Math.round(w * 0.76), 2);
  }
  // Красные огни на градирне.
  const blink = Math.sin(t * 1.7 + idx * 2.1);
  if (blink > 0.2) {
    ctx.fillStyle = rgba(theme.danger, 0.9);
    ctx.fillRect(Math.round(x + w * 0.5 - 2), baseY - Math.round(h * 0.62), 4, 4);
    ctx.fillStyle = rgba(theme.danger, 0.2);
    ctx.fillRect(Math.round(x + w * 0.5 - 6), baseY - Math.round(h * 0.62) - 4, 12, 12);
  }
  // Пар.
  for (let i = 0; i < 4; i++) {
    const rise = mod(t * (9 + i * 3) + i * 21 + idx * 13, 70);
    const px = x + w * (0.34 + i * 0.1) + Math.sin(t * 0.5 + i + idx) * 10;
    const py = baseY - h - rise;
    ctx.fillStyle = rgba(theme.smoke, 0.28 * (1 - rise / 70));
    ctx.fillRect(Math.round(px), Math.round(py), 24 + i * 6, 8);
    ctx.fillRect(Math.round(px + 6), Math.round(py + 6), 34 + i * 4, 8);
  }
}

/**
 * Полный параллакс-фон. Рисуется в экранных координатах.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} theme
 * @param {number} cameraX
 * @param {number} t
 * @param {boolean} menuMode
 */
function drawBackdrop(ctx, theme, cameraX, t, menuMode = false) {
  // --- небо ---
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, theme.sky[0]);
  sky.addColorStop(0.52, theme.sky[1]);
  sky.addColorStop(1, theme.sky[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const horizonY = 418;

  // --- звёзды ---
  for (let i = 0; i < 92; i++) {
    const r1 = rand01(i * 3.17 + 1.3);
    const r2 = rand01(i * 7.73 + 3.7);
    const r3 = rand01(i * 11.39 + 5.1);
    let sx = r1 * VIEW_W * 1.4 - cameraX * 0.022 - t * (1.2 + r3 * 2.5);
    sx = mod(sx, VIEW_W * 1.4) - VIEW_W * 0.2;
    const sy = 6 + r2 * VIEW_H * 0.58;
    const tw = 0.5 + 0.5 * Math.sin(t * (0.7 + r3 * 1.7) + i * 2.1);
    if (r3 < 0.12) {
      ctx.fillStyle = 'rgba(255,231,205,' + (0.28 + 0.55 * tw) + ')';
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    } else if (r3 < 0.5) {
      ctx.fillStyle = 'rgba(200,226,255,' + (0.16 + 0.42 * tw) + ')';
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    } else {
      ctx.fillStyle = 'rgba(180,210,255,' + (0.10 + 0.25 * tw) + ')';
      ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
    }
  }

  // --- «чёрное солнце» — раскалённое ядро дата-центра ---
  const coreX = 720 - cameraX * 0.03 - (menuMode ? 0 : 0);
  const coreY = horizonY - 78 + Math.sin(t * 0.28) * 4;
  const coreR = 84;
  drawPixelDisc(ctx, coreX, coreY, coreR + 62, rgba(theme.glow, 0.055));
  drawPixelDisc(ctx, coreX, coreY, coreR + 36, rgba(theme.glow, 0.10));
  drawPixelDisc(ctx, coreX, coreY, coreR + 16, rgba(theme.glow, 0.17));
  drawPixelDisc(ctx, coreX, coreY, coreR, theme.sunDisc);
  // Горизонтальные «сканлайны» на диске.
  for (let k = -3; k <= 3; k++) {
    const yy = k * 22;
    const half = Math.sqrt(Math.max(0, coreR * coreR - yy * yy));
    ctx.fillStyle = rgba(theme.glow, k % 2 === 0 ? 0.09 : 0.05);
    ctx.fillRect(Math.round(coreX - half * 0.9), Math.round(coreY + yy), Math.round(half * 1.8), 2);
  }
  // Тонкое кольцо-корона.
  for (let a = 0; a < 9; a++) {
    const ang = t * 0.08 + a * (Math.PI * 2 / 9);
    const rx = coreX + Math.cos(ang) * (coreR + 26);
    const ry = coreY + Math.sin(ang) * (coreR + 26);
    ctx.fillStyle = rgba(theme.accent, 0.24);
    ctx.fillRect(Math.round(rx) - 2, Math.round(ry) - 2, 4, 4);
  }

  // --- дымка на горизонте ---
  const haze = ctx.createLinearGradient(0, horizonY - 120, 0, horizonY + 30);
  haze.addColorStop(0, rgba(theme.horizon, 0));
  haze.addColorStop(0.72, rgba(theme.horizon, 0.3));
  haze.addColorStop(1, rgba(theme.horizon, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizonY - 120, VIEW_W, 150);

  // --- низкие облака пара ---
  for (let i = 0; i < 7; i++) {
    const r = rand01(i * 5.31 + 2.2);
    const baseX = mod(r * VIEW_W * 1.4 - cameraX * 0.06 - t * (3 + r * 6), VIEW_W * 1.4) - VIEW_W * 0.2;
    const y = horizonY - 26 - rand01(i * 8.7) * 78;
    const w = 75 + r * 95;
    ctx.fillStyle = rgba(theme.smoke, 0.2);
    ctx.fillRect(Math.round(baseX), Math.round(y), Math.round(w), 10);
    ctx.fillRect(Math.round(baseX + 16), Math.round(y - 8), Math.round(w * 0.64), 9);
    ctx.fillRect(Math.round(baseX + 38), Math.round(y + 9), Math.round(w * 0.56), 7);
  }

  // --- дальний слой: гигантские серверные монолиты ---
  const spacing1 = 172;
  const scroll1 = cameraX * 0.16;
  const start1 = Math.floor(scroll1 / spacing1);
  const frac1 = scroll1 - start1 * spacing1;
  for (let k = -1; k < 8; k++) {
    const idx = start1 + k;
    const x = k * spacing1 - frac1 + rand01(idx * 3.3) * 26;
    const r = rand01(idx * 13.7 + 1.1);
    const w = 68 + Math.floor(rand01(idx * 9.1 + 4.2) * 46);
    const h = 110 + Math.floor(r * 178);
    const baseY = horizonY + 18;
    const topY = baseY - h;
    // корпус
    ctx.fillStyle = theme.far2;
    ctx.fillRect(Math.round(x), Math.round(topY), w, h);
    ctx.fillStyle = theme.far1;
    ctx.fillRect(Math.round(x + w * 0.14), Math.round(topY), Math.max(4, w * 0.2), h);
    ctx.fillRect(Math.round(x), Math.round(topY + h * 0.62), w, Math.max(4, h * 0.18));
    // верхние надстройки и антенны
    ctx.fillStyle = theme.far1;
    const crateW = Math.floor(w * 0.44);
    ctx.fillRect(Math.round(x + w * 0.28), Math.round(topY - 16), crateW, 16);
    ctx.fillRect(Math.round(x + w * 0.44), Math.round(topY - 52), 4, 36);
    if (idx % 3 === 0) ctx.fillRect(Math.round(x + w * 0.3), Math.round(topY - 30), 3, 18);
    drawTowerLeds(ctx, Math.round(x), Math.round(topY + 6), w, h - 12, idx, theme, t, 0.28);
    // аварийный маячок
    if (r > 0.55) {
      const bl = Math.sin(t * 2.0 + idx * 1.7);
      if (bl > 0.55) {
        ctx.fillStyle = rgba(theme.danger, 0.9);
        ctx.fillRect(Math.round(x + w * 0.44), Math.round(topY - 58), 4, 4);
        ctx.fillStyle = rgba(theme.danger, 0.18);
        ctx.fillRect(Math.round(x + w * 0.44) - 5, Math.round(topY - 63), 14, 14);
      }
    }
  }

  // --- ближний слой: градирни и серверные цеха ---
  const spacing2 = 286;
  const scroll2 = cameraX * 0.34;
  const start2 = Math.floor(scroll2 / spacing2);
  const frac2 = scroll2 - start2 * spacing2;
  const base2 = 462;
  for (let k = -1; k < 6; k++) {
    const idx = start2 + k;
    const r = rand01(idx * 7.13 + 2.4);
    const x = k * spacing2 - frac2;
    if (r < 0.42) {
      drawCoolingTower(ctx, x + 30, base2, 128, 158 + r * 70, idx, theme, t);
      // низкие трубы рядом
      ctx.fillStyle = theme.far1;
      ctx.fillRect(Math.round(x + 18), base2 - 42, 12, 42);
      ctx.fillRect(Math.round(x + 14), base2 - 48, 20, 8);
      ctx.fillStyle = rgba(theme.rackEdge, 0.5);
      ctx.fillRect(Math.round(x + 170), base2 - 96, 8, 96);
      ctx.fillRect(Math.round(x + 166), base2 - 100, 16, 6);
    } else {
      // серверный цех с несколькими рядами стоек
      const w = 172 + Math.floor(r * 50);
      const h = 86 + Math.floor(rand01(idx * 5.7) * 78);
      const topY = base2 - h;
      ctx.fillStyle = theme.rack;
      ctx.fillRect(Math.round(x + 22), Math.round(topY), w, h);
      ctx.fillStyle = theme.rackEdge;
      ctx.fillRect(Math.round(x + 22), Math.round(topY), w, 4);
      ctx.fillRect(Math.round(x + 22), Math.round(topY), 4, h);
      ctx.fillStyle = theme.far1;
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(Math.round(x + 36 + i * (w - 30) / 5), Math.round(topY + 18), Math.max(6, (w - 30) / 5 - 10), h - 26);
      }
      drawTowerLeds(ctx, Math.round(x + 34), Math.round(topY + 14), w - 24, h - 24, idx + 50, theme, t, 0.45);
      // антенна
      ctx.fillStyle = theme.rackEdge;
      ctx.fillRect(Math.round(x + 22 + w * 0.5), Math.round(topY - 44), 4, 44);
      ctx.fillRect(Math.round(x + 22 + w * 0.5 - 12), Math.round(topY - 32), 28, 3);
    }
    // трубы, идущие по горизонту
    ctx.fillStyle = theme.far1;
    ctx.fillRect(Math.round(x - 40), base2 - 24 + (idx % 2) * 8, spacing2 + 80, 6);
    ctx.fillStyle = rgba(theme.rackEdge, 0.4);
    ctx.fillRect(Math.round(x - 40), base2 - 24 + (idx % 2) * 8, spacing2 + 80, 2);
  }

  // --- светящаяся линия горизонта ---
  ctx.fillStyle = rgba(theme.glow, 0.18);
  ctx.fillRect(0, horizonY + 22, VIEW_W, 2);
  ctx.fillStyle = rgba(theme.horizon, 0.5);
  ctx.fillRect(0, horizonY + 26, VIEW_W, 30);

  // --- провода на переднем плане ---
  const spacing3 = 520;
  const scroll3 = cameraX * 0.72;
  const start3 = Math.floor(scroll3 / spacing3);
  const frac3 = scroll3 - start3 * spacing3;
  for (let k = -1; k < 3; k++) {
    const idx = start3 + k;
    const x0 = k * spacing3 - frac3;
    const r = rand01(idx * 4.71 + 0.6);
    const sag = 46 + r * 42;
    drawPixelCable(ctx, x0, -8, x0 + spacing3, -8 - (r - 0.5) * 60, sag, theme.wire, 5, t * 0.8, idx * 1.7);
    if (r > 0.4) {
      // гирлянда-индикатор на кабеле
      for (let i = 2; i <= 4; i++) {
        const u = i / 6;
        const px = lerp(x0, x0 + spacing3, u);
        const py = -8 + Math.sin(u * Math.PI) * sag + Math.sin(t * 0.8 + idx + u * 2.6) * 5;
        const on = Math.sin(t * 2.3 + i + idx) > 0;
        ctx.fillStyle = rgba(on ? theme.cableGlow : theme.rackEdge, on ? 0.8 : 0.35);
        ctx.fillRect(Math.round(px) - 2, Math.round(py) - 2, 4, 4);
      }
    }
  }

  // --- взлетающие искры / пепел ---
  for (let i = 0; i < 42; i++) {
    const r = rand01(i * 6.17 + 4.9);
    const speed = 9 + r * 26;
    const px = mod(rand01(i * 12.7) * VIEW_W + Math.sin(t * 0.7 + i) * 22 - cameraX * 0.5, VIEW_W);
    const py = mod(rand01(i * 9.3 + 1.2) * VIEW_H - t * speed, VIEW_H);
    const alpha = 0.22 + 0.48 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.9));
    ctx.fillStyle = rgba(i % 3 === 0 ? theme.accent2 : theme.glow, alpha);
    ctx.fillRect(Math.round(px), Math.round(py), r > 0.76 ? 3 : 2, r > 0.76 ? 3 : 2);
  }
}

/* ============================================================================
   5. ТАЙЛЫ, МОНЕТЫ, ФИНИШ И ЧЕКПОИНТЫ — пиксельная отрисовка мира
   ========================================================================== */

/** Серверная плита пола/стены. top=true — верхний ряд с металлической кромкой. */
function drawGroundTile(ctx, x, y, col, row, theme, top, t) {
  // Базовая тёмная панель.
  ctx.fillStyle = theme.groundBody;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = theme.groundDeep;
  ctx.fillRect(x, y + TILE - 2, TILE, 2);
  ctx.fillRect(x + TILE - 2, y, 2, TILE);

  // Печатные дорожки — у каждой клетки свой рисунок.
  const h = rand2(col, row, 1.7);
  ctx.fillStyle = theme.groundTrace;
  if (h < 0.34) {
    ctx.fillRect(x + 4, y + 13, 15, 2);
    ctx.fillRect(x + 17, y + 13, 2, 9);
    ctx.fillRect(x + 17, y + 20, 7, 2);
  } else if (h < 0.62) {
    ctx.fillRect(x + 22, y + 13, 2, 10);
    ctx.fillRect(x + 22, y + 21, 8, 2);
  }

  if (top) {
    // Верхняя металлическая кромка.
    ctx.fillStyle = theme.groundTop;
    ctx.fillRect(x, y, TILE, 11);
    ctx.fillStyle = theme.groundEdge;
    ctx.fillRect(x, y, TILE, 2);
    ctx.fillStyle = rgba(theme.groundEdge, 0.28);
    ctx.fillRect(x + 2, y + 2, TILE - 4, 1);
    ctx.fillStyle = theme.groundDeep;
    ctx.fillRect(x, y + 11, TILE, 2);
    // Заклёпки.
    ctx.fillStyle = theme.groundRivet;
    ctx.fillRect(x + 4, y + 6, 3, 3);
    ctx.fillRect(x + TILE - 8, y + 6, 3, 3);
    // Вентиляционные прорези.
    ctx.fillStyle = theme.groundDeep;
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 11 + i * 5, y + 5, 2, 4);
    // Индикатор.
    const on = Math.sin(t * 2.4 + col * 1.8 + 0.5) > 0.1;
    ctx.fillStyle = on ? theme.accent : theme.groundVent;
    ctx.fillRect(x + TILE - 6, y + 5, 2, 2);
    // Решётка под кромкой.
    ctx.fillStyle = theme.groundVent;
    ctx.fillRect(x + 6, y + 17, 14, 11);
    ctx.fillStyle = theme.groundDeep;
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 7, y + 19 + i * 3, 12, 1);
    ctx.fillStyle = Math.sin(t * 3.1 + col * 2.3) > 0.4 ? theme.accent2 : theme.groundTrace;
    ctx.fillRect(x + 26, y + 19, 3, 2);
  } else {
    // Внутренние панели: чередуем решётки и «серверные полки».
    const h2 = rand2(col, row, 4.4);
    if (h2 < 0.5) {
      ctx.fillStyle = theme.groundVent;
      ctx.fillRect(x + 7, y + 8, 16, 15);
      ctx.fillStyle = theme.groundDeep;
      for (let i = 0; i < 4; i++) ctx.fillRect(x + 8, y + 10 + i * 3, 14, 1);
      ctx.fillStyle = theme.groundTrace;
      ctx.fillRect(x + 25, y + 9, 5, 2);
      ctx.fillRect(x + 25, y + 14, 5, 2);
      ctx.fillRect(x + 25, y + 19, 5, 2);
    } else {
      ctx.fillStyle = theme.groundDeep;
      ctx.fillRect(x + 9, y + 8, 15, 13);
      ctx.fillStyle = theme.groundVent;
      ctx.fillRect(x + 11, y + 10, 11, 2);
      ctx.fillRect(x + 11, y + 14, 11, 2);
      ctx.fillStyle = h2 > 0.8 ? theme.accent : theme.groundTrace;
      ctx.fillRect(x + 11, y + 18, 4, 2);
      ctx.fillStyle = theme.groundRivet;
      ctx.fillRect(x + 27, y + 8, 2, 2);
      ctx.fillRect(x + 27, y + 18, 2, 2);
    }
    // Редкие вертикальные кабели.
    if (rand2(col, row, 9.1) > 0.72) {
      ctx.fillStyle = theme.groundDeep;
      ctx.fillRect(x + 3, y, 2, TILE);
      ctx.fillStyle = rgba(theme.accent, 0.4);
      ctx.fillRect(x + 3, y + 14, 2, 2);
    }
    if (Math.sin(t * 2.9 + col * 1.3 + row * 1.7) > 0.55) {
      ctx.fillStyle = theme.accent2;
      ctx.fillRect(x + 30, y + 29, 2, 2);
    }
  }

  // Царапины.
  if (h > 0.55) {
    ctx.fillStyle = rgba(theme.groundDeep, 0.75);
    ctx.fillRect(x + 3 + Math.floor(h * 9), y + 27, 5, 1);
  }
}

/** «Кирпич» — панель межсетевого экрана. Кладка рисуется с обрезкой по клетке. */
function drawBrickTile(ctx, x, y, col, row, theme) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, TILE, TILE);
  ctx.clip();
  ctx.fillStyle = theme.brickMortar;
  ctx.fillRect(x, y, TILE, TILE);
  const bh = 13;
  const bw = 19;
  const startRow = -1;
  for (let r = startRow; r < 4; r++) {
    const by = y + r * bh + 2;
    const offset = (r + row) % 2 === 0 ? 0 : 9;
    for (let c = -1; c < 3; c++) {
      const bx = x + c * bw + offset;
      const variation = rand2(col * 3 + c, row * 5 + r, 8.3);
      ctx.fillStyle = variation > 0.55 ? theme.brickMain : rgba(theme.brickMain, 0.9);
      ctx.fillRect(bx, by, bw - 2, bh - 2);
      ctx.fillStyle = theme.brickHi;
      ctx.fillRect(bx, by, bw - 2, 2);
      ctx.fillRect(bx, by, 1, bh - 2);
      ctx.fillStyle = theme.brickLo;
      ctx.fillRect(bx, by + bh - 4, bw - 2, 2);
      ctx.fillRect(bx + bw - 3, by, 1, bh - 2);
      if (variation > 0.76) {
        ctx.fillStyle = rgba(theme.danger, 0.75);
        ctx.fillRect(bx + 6, by + 5, 3, 3);
      }
      if (variation < 0.2) {
        ctx.fillStyle = theme.brickLo;
        ctx.fillRect(bx + 9, by + 3, 2, 5);
      }
    }
  }
  // Верхняя грань блока и лёгкая тень.
  ctx.fillStyle = rgba(theme.brickHi, 0.32);
  ctx.fillRect(x, y, TILE, 2);
  ctx.fillStyle = rgba(theme.brickMortar, 0.7);
  ctx.fillRect(x, y + TILE - 2, TILE, 2);
  ctx.restore();
}

/** Блок с бонусом «?». Пульсирует и мигает огоньками. */
function drawQuestionTile(ctx, x, y, col, row, theme, t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + col * 1.3 + row * 0.7);
  ctx.fillStyle = theme.qLo;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = theme.qMain;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.fillStyle = theme.qHi;
  ctx.fillRect(x + 4, y + 2, TILE - 8, 3);
  ctx.fillRect(x + 2, y + 4, 3, TILE - 8);
  ctx.fillStyle = theme.qLo;
  ctx.fillRect(x + 4, y + TILE - 6, TILE - 8, 4);
  ctx.fillRect(x + TILE - 6, y + 4, 4, TILE - 10);
  // Уголки-заклёпки.
  ctx.fillStyle = theme.qSymbol;
  ctx.fillRect(x + 5, y + 6, 2, 2);
  ctx.fillRect(x + TILE - 7, y + 6, 2, 2);
  ctx.fillRect(x + 5, y + TILE - 8, 2, 2);
  ctx.fillRect(x + TILE - 7, y + TILE - 8, 2, 2);
  // Внутренняя рамка.
  ctx.fillStyle = rgba(theme.qHi, 0.25 + 0.35 * pulse);
  ctx.fillRect(x + 8, y + 8, TILE - 16, 2);
  ctx.fillRect(x + 8, y + 8, 2, TILE - 16);
  // Символ.
  drawText(ctx, '?', x + TILE / 2, y + 9, 2, theme.qSymbol, 'center', theme.qHi);
  // Уголёк-индикатор.
  if (pulse > 0.55) {
    ctx.fillStyle = '#fff7dd';
    ctx.fillRect(x + TILE - 9, y + 7, 2, 2);
  }
}

/** Использованный блок. secret=true — блок, в котором была секретная награда. */
function drawUsedTile(ctx, x, y, col, row, theme, t, secret = false) {
  ctx.fillStyle = theme.usedLo;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = theme.usedMain;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.fillStyle = theme.usedHi;
  ctx.fillRect(x + 4, y + 2, TILE - 8, 2);
  ctx.fillRect(x + 2, y + 4, 2, TILE - 8);
  ctx.fillStyle = theme.usedLo;
  ctx.fillRect(x + 4, y + TILE - 5, TILE - 8, 3);
  ctx.fillRect(x + TILE - 5, y + 4, 3, TILE - 10);
  // Крест-заглушка.
  ctx.fillStyle = theme.usedLo;
  ctx.fillRect(x + 12, y + 15, 12, 2);
  ctx.fillRect(x + 12, y + 19, 12, 2);
  ctx.fillRect(x + 14, y + 12, 2, 12);
  ctx.fillRect(x + 20, y + 12, 2, 12);
  if (secret) {
    // Метка раскрытого секрета — светящееся ядро.
    const pulse = 0.5 + 0.5 * Math.sin(t * 5 + col);
    ctx.fillStyle = rgba(theme.accent, 0.16 + 0.12 * pulse);
    ctx.fillRect(x + 9, y + 9, 18, 18);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(x + 16, y + 13, 4, 4);
    ctx.fillRect(x + 15, y + 17, 6, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 17, y + 14, 2, 2);
  }
  if (Math.sin(t * 2.3 + col + row) > 0.7) {
    ctx.fillStyle = theme.usedHi;
    ctx.fillRect(x + 6, y + 6, 2, 2);
  }
}

/** Металлический ящик (тип 'M'): зарезервирован для дополнительных уровней. */
function drawMetalTile(ctx, x, y, col, row, theme, t) {
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x + 4, y + 2, TILE - 8, 2);
  ctx.fillRect(x + 2, y + 4, 2, TILE - 8);
  // Косые рёбра жёсткости.
  ctx.fillStyle = theme.metalLo;
  for (let i = 0; i < 7; i++) {
    ctx.fillRect(x + 7 + i * 3, y + 8 + i * 3, 3, 3);
    ctx.fillRect(x + TILE - 10 - i * 3, y + 8 + i * 3, 3, 3);
  }
  // Болты.
  ctx.fillStyle = theme.metalHi;
  for (const [dx, dy] of [[5, 5], [TILE - 8, 5], [5, TILE - 8], [TILE - 8, TILE - 8]]) {
    ctx.fillRect(x + dx, y + dy, 3, 3);
  }
  if (Math.sin(t * 3.2 + col) > 0.4) {
    ctx.fillStyle = theme.accent2;
    ctx.fillRect(x + TILE / 2 - 2, y + TILE / 2 - 2, 4, 4);
  }
}

/** Односторонняя металлическая платформа '='. Снизу сквозь неё можно прыгнуть. */
function drawOneWayTile(ctx, x, y, col, row, theme, t) {
  // Ажурные подвесы под настилом.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x + 5, y + 10, 2, TILE - 10);
  ctx.fillRect(x + TILE - 7, y + 10, 2, TILE - 10);
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(x + 8 + i * 4, y + 16 + i * 3, 4, 2);
    ctx.fillRect(x + TILE - 12 - i * 4, y + 16 + i * 3, 4, 2);
  }
  ctx.fillRect(x, y + TILE - 4, TILE, 2);
  // Настил.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x, y, TILE, 11);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(x, y, TILE, 8);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x, y, TILE, 2);
  ctx.fillStyle = rgba(theme.metalHi, 0.35);
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 4 + i * 9, y + 4, 4, 2);
  ctx.fillStyle = theme.groundDeep;
  ctx.fillRect(x, y + 8, TILE, 2);
  // Боковые заклёпки.
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x + 1, y + 8, 2, 2);
  ctx.fillRect(x + TILE - 3, y + 8, 2, 2);
  // Свисающий кабель (декоративный, на коллизии не влияет).
  const cable = rand2(col, row, 6.3);
  if (cable > 0.42) {
    const cx = x + 12 + Math.floor(cable * 10);
    const len = 9 + Math.floor(rand2(col, row, 2.9) * 11);
    ctx.fillStyle = theme.groundDeep;
    ctx.fillRect(cx, y + 10, 2, len);
    ctx.fillRect(cx - 2, y + 10 + len, 4, 2);
    ctx.fillStyle = rgba(theme.accent, 0.5);
    ctx.fillRect(cx, y + 10 + len, 2, 2);
  }
  // Мигающий маркер.
  const on = Math.sin(t * 3 + col * 1.1 + row) > 0.3;
  ctx.fillStyle = on ? theme.accent : theme.metalLo;
  ctx.fillRect(x + TILE / 2 - 2, y + 11, 4, 2);
}

/** Шипы-«обломки стоек». Не твердые, но опасные. */
function drawSpikeTile(ctx, x, y, col, theme, t) {
  const baseY = y + 32;
  const H = 26;
  for (let i = 0; i < 3; i++) {
    const cx = x + 7 + i * 11;
    for (let s = 0; s < 13; s++) {
      const yy = baseY - (s + 1) * 2;
      const half = Math.max(1, Math.round((s + 1) * 5 / 13));
      ctx.fillStyle = theme.spikeMain;
      ctx.fillRect(cx - half, yy, half * 2, 2);
      ctx.fillStyle = theme.spikeHi;
      ctx.fillRect(cx - half, yy, Math.max(1, half), 1);
      if (s < 5) {
        ctx.fillStyle = rgba(theme.danger, 0.75);
        ctx.fillRect(cx - 1, yy, 2, 2);
      }
    }
  }
  // Основание.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x + 1, y + 31, TILE - 2, 5);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(x + 1, y + 31, TILE - 2, 2);
  ctx.fillStyle = Math.sin(t * 5 + col) > 0 ? theme.danger : theme.usedLo;
  ctx.fillRect(x + 3, y + 33, 3, 2);
  ctx.fillRect(x + TILE - 6, y + 33, 3, 2);
}

/** Половина двухклеточной трубы: '[' ']' — верх, '{' '}' — тело. */
function drawPipeTile(ctx, x, y, ch, theme, col, row) {
  const isTop = ch === '[' || ch === ']';
  const isLeft = ch === '[' || ch === '{';

  const drawBody = (bodyX, bodyW, top, height) => {
    // Тёмный контур + основная труба.
    ctx.fillStyle = theme.pipeLo;
    ctx.fillRect(bodyX, top, bodyW, height);
    const innerX = bodyX + 1;
    const innerW = bodyW - 2;
    ctx.fillStyle = theme.pipeMain;
    ctx.fillRect(innerX, top, innerW, height);
    // Блик слева.
    ctx.fillStyle = theme.pipeHi;
    ctx.fillRect(innerX + 2, top, 5, height);
    ctx.fillStyle = rgba(theme.pipeHi, 0.45);
    ctx.fillRect(innerX + 7, top, 2, height);
    // Тень справа.
    ctx.fillStyle = rgba(theme.pipeLo, 0.75);
    ctx.fillRect(innerX + innerW - 6, top, 6, height);
    // Горизонтальный стык внизу клетки.
    ctx.fillStyle = theme.pipeLo;
    ctx.fillRect(innerX, top + height - 4, innerW, 2);
    ctx.fillStyle = rgba(theme.pipeBand, 0.45);
    ctx.fillRect(innerX, top + height - 6, innerW, 1);
    // Заклёпки.
    ctx.fillStyle = theme.pipeRim;
    ctx.fillRect(innerX + 4, top + 7, 2, 2);
    ctx.fillRect(innerX + innerW - 8, top + 7, 2, 2);
  };

  if (isTop) {
    // Корпус под раструбом.
    if (isLeft) drawBody(x + 6, 30, y + 18, TILE - 18);
    else drawBody(x, 30, y + 18, TILE - 18);
    // Раструб (рисуется в обеих клетках и потому выглядит цельным).
    ctx.fillStyle = theme.pipeLo;
    ctx.fillRect(x - 1, y, 38, 23);
    ctx.fillStyle = theme.pipeMain;
    ctx.fillRect(x - 1, y + 2, 38, 18);
    ctx.fillStyle = theme.pipeRim;
    ctx.fillRect(x - 1, y + 2, 38, 4);
    ctx.fillStyle = theme.pipeHi;
    ctx.fillRect(x - 1, y + 6, 38, 3);
    ctx.fillStyle = rgba(theme.pipeHi, 0.5);
    ctx.fillRect(x - 1, y + 9, 6, 10);
    ctx.fillStyle = theme.pipeLo;
    ctx.fillRect(x - 1, y + 17, 38, 4);
    ctx.fillStyle = theme.pipeBand;
    ctx.fillRect(x + 8, y + 12, 20, 2);
    ctx.fillStyle = theme.pipeLo;
    ctx.fillRect(x + 8, y + 14, 20, 1);
    ctx.fillStyle = theme.pipeRim;
    ctx.fillRect(x + 3, y + 4, 3, 3);
    ctx.fillRect(x + TILE - 6, y + 4, 3, 3);
  } else {
    if (isLeft) drawBody(x + 6, 30, y, TILE);
    else drawBody(x, 30, y, TILE);
  }
}

/** Вращающееся «ядро данных» — монета. Золотое, с бирюзовым чипом внутри. */
function drawCoin(ctx, cx, cy, t, seed, theme) {
  const bob = Math.round(Math.sin(t * 3.2 + seed * 2.1) * 2);
  const yy = Math.round(cy) + bob;
  const spin = 0.22 + 0.78 * Math.abs(Math.cos(t * 4.2 + seed * 1.7));
  // Ореол.
  ctx.fillStyle = rgba(theme.accent2, 0.065);
  ctx.fillRect(Math.round(cx) - 14, yy - 14, 28, 28);
  // Искра.
  const glint = mod(t * 1.7 + seed * 3.1, 2.4);
  if (glint < 0.22) {
    ctx.fillStyle = '#fff6cf';
    ctx.fillRect(Math.round(cx) + Math.round(spin * 9), yy - 13, 2, 2);
  }
  for (let dy = -11; dy <= 11; dy += 2) {
    const k = 1 - (dy / 12.5) * (dy / 12.5);
    const half = Math.max(1, Math.round(Math.sqrt(Math.max(0, k)) * 10 * spin));
    ctx.fillStyle = '#6f4510';
    ctx.fillRect(Math.round(cx) - half - 1, yy + dy, half * 2 + 2, 2);
    ctx.fillStyle = '#d69a24';
    ctx.fillRect(Math.round(cx) - half, yy + dy, half * 2, 2);
    if (half > 1) {
      ctx.fillStyle = '#ffd45e';
      ctx.fillRect(Math.round(cx) - half + 1, yy + dy, Math.max(1, half * 2 - 2), 1);
    }
    if (half > 3) {
      ctx.fillStyle = '#a8711a';
      ctx.fillRect(Math.round(cx) - half + 2, yy + dy, Math.max(1, half * 2 - 4), 1);
    }
  }
  // Чип-ядро в центре.
  const cw = Math.max(2, Math.round(4 * spin));
  ctx.fillStyle = '#8a5a10';
  ctx.fillRect(Math.round(cx) - cw, yy - 4, cw * 2, 8);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(Math.round(cx) - Math.max(1, cw - 2), yy - 2, Math.max(2, cw * 2 - 4), 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(cx) - 1, yy - 1, 2, 2);
  // Блик.
  if (spin > 0.6) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(Math.round(cx) - Math.round(5 * spin), yy - 7, 2, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(Math.round(cx) - Math.round(5 * spin), yy - 4, 2, 2);
  }
}

/** Финиш: шест с клетчатым флагом, терминал «ВЫХОД» и столб света. */
function drawFinish(ctx, x, groundY, theme, t) {
  const poleX = x + 22;
  const topY = groundY - 214;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.1);

  // Столб света.
  ctx.fillStyle = rgba(theme.accent, 0.045 + pulse * 0.03);
  ctx.fillRect(x - 18, groundY - 212, 78, 212);
  ctx.fillStyle = rgba(theme.accent, 0.07 + pulse * 0.045);
  ctx.fillRect(x - 4, groundY - 196, 50, 196);
  ctx.fillStyle = rgba(theme.accent2, 0.08 + pulse * 0.03);
  ctx.fillRect(x + 8, groundY - 172, 26, 172);

  // Постамент.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x - 8, groundY - 10, 70, 10);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(x - 4, groundY - 15, 62, 8);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x - 4, groundY - 15, 62, 2);
  ctx.fillStyle = theme.groundDeep;
  ctx.fillRect(x - 4, groundY - 9, 62, 2);
  // Огни постамента.
  for (let i = 0; i < 4; i++) {
    const on = Math.sin(t * 4 + i * 1.7) > 0;
    ctx.fillStyle = on ? (i % 2 ? theme.accent : theme.accent2) : theme.metalLo;
    ctx.fillRect(x + 1 + i * 16, groundY - 6, 3, 3);
  }

  // Шест.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(poleX - 4, topY, 8, groundY - 15 - topY);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(poleX - 4, topY, 3, groundY - 15 - topY);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(poleX + 1, topY, 3, groundY - 15 - topY);
  // Крепления флага.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(poleX - 6, topY + 10, 10, 4);
  ctx.fillRect(poleX - 6, topY + 50, 10, 4);

  // Шар-маяк.
  ctx.fillStyle = pulse > 0.3 ? theme.accent : theme.metalMain;
  ctx.fillRect(poleX - 6, topY - 12, 12, 12);
  ctx.fillStyle = rgba(theme.accent, 0.2);
  ctx.fillRect(poleX - 12, topY - 18, 24, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(poleX - 3, topY - 9, 3, 3);

  // Клетчатый флаг, колышущийся по строкам.
  const flagX = poleX + 4;
  const flagY = topY + 14;
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 8; c++) {
      const light = (r + c) % 2 === 0;
      const off = Math.round(Math.sin(t * 4.6 + c * 0.8 + r * 0.35) * (c / 7) * 3);
      ctx.fillStyle = light ? '#edf2f5' : '#18202a';
      ctx.fillRect(flagX + c * 8 + off, flagY + r * 6, 8, 6);
    }
  }
  ctx.fillStyle = rgba(theme.accent, 0.55);
  ctx.fillRect(flagX, flagY, 64, 2);

  // Табличка «ВЫХОД».
  const signY = topY - 48;
  drawPanel(ctx, x - 10, signY, 100, 28, 'rgba(5,8,12,0.84)', theme.panelLine, null);
  drawText(ctx, 'ВЫХОД', x + 40, signY + 7, 2, theme.accent, 'center', '#000000');
}

/** Чекпоинт-терминал. Активированный светится, неактивный — тусклый. */
function drawCheckpoint(ctx, cp, theme, t) {
  const x = cp.x + TILE / 2;
  const gy = cp.surfaceY;
  const active = cp.active;
  const blink = 0.5 + 0.5 * Math.sin(t * (active ? 4.2 : 1.8) + cp.col);

  // Стойка.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x - 11, gy - 22, 22, 22);
  ctx.fillStyle = theme.metalMain;
  ctx.fillRect(x - 9, gy - 20, 18, 17);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x - 9, gy - 20, 18, 2);
  ctx.fillStyle = theme.groundDeep;
  ctx.fillRect(x - 12, gy - 5, 24, 5);
  // Экран терминала.
  ctx.fillStyle = theme.usedLo;
  ctx.fillRect(x - 7, gy - 17, 14, 9);
  if (active) {
    ctx.fillStyle = rgba(theme.accent, 0.75 + 0.2 * blink);
    ctx.fillRect(x - 5, gy - 15, 10, 5);
    ctx.fillStyle = theme.panel;
    ctx.fillRect(x - 3, gy - 14, 2, 2);
    ctx.fillRect(x - 1, gy - 12, 2, 2);
    ctx.fillRect(x + 1, gy - 10, 2, 2);
  } else {
    ctx.fillStyle = theme.usedMain;
    ctx.fillRect(x - 5, gy - 15, 10, 2);
    ctx.fillRect(x - 5, gy - 12, 6, 2);
  }
  // Антенна-маяк.
  ctx.fillStyle = theme.metalLo;
  ctx.fillRect(x - 2, gy - 44, 4, 22);
  ctx.fillStyle = theme.metalHi;
  ctx.fillRect(x - 2, gy - 44, 2, 22);
  if (active) {
    ctx.fillStyle = rgba(theme.accent, 0.18 + 0.14 * blink);
    ctx.fillRect(x - 9, gy - 52, 18, 18);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(x - 4, gy - 47, 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2, gy - 45, 3, 3);
  } else {
    ctx.fillStyle = rgba(theme.danger, 0.2 + 0.2 * blink);
    ctx.fillRect(x - 3, gy - 46, 6, 6);
    ctx.fillStyle = rgba(theme.danger, 0.55 + 0.35 * blink);
    ctx.fillRect(x - 2, gy - 45, 4, 4);
  }
  // Боковые индикаторы.
  ctx.fillStyle = active ? theme.accent : theme.usedLo;
  ctx.fillRect(x - 11, gy - 9, 2, 2);
  ctx.fillRect(x + 9, gy - 9, 2, 2);
}

/* ============================================================================
   6. CAMERA — плавное слежение по горизонтали и тряска
   ========================================================================== */

class Camera {
  constructor() {
    this.x = 0;
    this.maxX = 0;
    this.shake = 0;
  }

  setBounds(level) {
    this.maxX = Math.max(0, level.pixelWidth - VIEW_W);
  }

  /** Мгновенно поставить камеру на цель (старт уровня, респаун). */
  snap(player) {
    this.x = clamp(player.x + player.w / 2 - VIEW_W * 0.4, 0, this.maxX);
  }

  update(dt, player) {
    const target = player.x + player.w / 2 - VIEW_W * 0.4 + player.vx * 0.2;
    const want = clamp(target, 0, this.maxX);
    // Экспоненциальное сглаживание не зависит от частоты кадров.
    const k = 1 - Math.exp(-dt * 7.5);
    this.x += (want - this.x) * k;
    this.x = clamp(this.x, 0, this.maxX);
  }

  addShake(amount) {
    this.shake = Math.min(16, Math.max(this.shake, amount));
  }

  updateShake(dt) {
    this.shake = Math.max(0, this.shake - dt * 38);
    if (this.shake < 0.05) this.shake = 0;
  }

  offset(time) {
    if (this.shake <= 0) return { x: 0, y: 0 };
    return {
      x: Math.round(Math.sin(time * 91) * this.shake),
      y: Math.round(Math.cos(time * 73) * this.shake * 0.65)
    };
  }
}

/* ============================================================================
   7. ГЕРОЙ И ХОДЯЧИЕ АТС — пиксельная отрисовка персонажей
   ========================================================================== */

/**
 * Рисует героя в локальных координатах: начало — ступни, взгляд вправо.
 * Белая майка, синие джинсы, светлые кроссовки, наушник с бирюзовым огоньком.
 * @param {CanvasRenderingContext2D} ctx
 * @param {'idle'|'run'|'jump'|'fall'|'dead'} state
 */
function drawHeroSprite(ctx, state, animTime, runPhase, theme) {
  const U = 2;
  const R = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x * U), Math.round(y * U), Math.round(w * U), Math.round(h * U));
  };

  const skin = '#e2a676';
  const skinDark = '#b97a50';
  const hair = '#281a18';
  const hairHi = '#4a3129';
  const tank = '#f2efe4';
  const tankShade = '#c9c5b7';
  const tankLight = '#ffffff';
  const jeans = '#2e5da8';
  const jeansHi = '#4f84d4';
  const jeansDark = '#1c386c';
  const shoe = '#f0eee6';
  const shoeFar = '#d2d0c8';
  const sole = '#99988f';
  const stripe = '#ff5b35';
  const eyeDark = '#231310';

  // Дыхание в покое и беговой цикл.
  let d = 0;
  let stride = 0;
  if (state === 'idle') d = Math.sin(animTime * 2.7) > 0.7 ? 1 : 0;
  if (state === 'run') stride = Math.round(Math.sin(runPhase) * 2);

  let farLegX = -3 - stride;
  let nearLegX = 1 + stride;
  let legH = 3;
  let shoeDy = 0;
  let farArmX = -5, farArmY = -13 + d, farArmLen = 4;
  let nearArmX = 4, nearArmY = -13 + d, nearArmLen = 4;

  if (state === 'run') {
    // Руки двигаются в противофазе ногам.
    farArmY = -13 + (stride > 0 ? 0 : 1);
    nearArmY = -13 + (stride > 0 ? 1 : 0);
  } else if (state === 'jump') {
    farLegX = -3;
    nearLegX = 1;
    legH = 2;
    shoeDy = -1;
    farArmX = -5; farArmY = -17; farArmLen = 4;
    nearArmX = 4; nearArmY = -18; nearArmLen = 4;
  } else if (state === 'fall') {
    farLegX = -4;
    nearLegX = 2;
    farArmX = -6; farArmY = -14; farArmLen = 3;
    nearArmX = 4; nearArmY = -15; nearArmLen = 3;
  } else if (state === 'dead') {
    farLegX = -4;
    nearLegX = 2;
    farArmX = -5; farArmY = -18; farArmLen = 4;
    nearArmX = 4; nearArmY = -19; nearArmLen = 4;
  }

  // --- дальняя рука (за корпусом) ---
  R(farArmX, farArmY, 2, farArmLen, skinDark);
  R(farArmX, farArmY + farArmLen - 1, 2, 1, '#9f6641');

  // --- ноги и кроссовки ---
  // Дальняя нога.
  R(farLegX, -5, 2, legH, jeansDark);
  R(farLegX, -2 + shoeDy, 3, 1, shoeFar);
  R(farLegX, -1 + shoeDy, 3, 1, sole);
  R(farLegX + 1, -2 + shoeDy, 1, 1, '#b7442a');
  // Ближняя нога.
  R(nearLegX, -5, 2, legH, jeans);
  R(nearLegX, -5, 1, Math.max(1, legH - 1), jeansHi);
  R(nearLegX, -2 + shoeDy, 3, 1, shoe);
  R(nearLegX, -1 + shoeDy, 3, 1, sole);
  R(nearLegX + 1, -2 + shoeDy, 1, 1, stripe);

  // --- белая майка ---
  const ty = -14 + d;
  R(-3, ty, 6, 6, tank);
  R(-3, ty, 6, 1, tankLight);
  R(2, ty + 1, 1, 4, tankShade);
  R(-3, ty + 5, 6, 1, tankShade);
  // Бретелька и бейдж-чип.
  R(-1, ty + 1, 1, 1, tankShade);
  R(0, ty + 3, 1, 1, theme.accent);
  R(0, ty + 2, 1, 1, '#1c2733');

  // --- джинсы, ремень, пряжка ---
  R(-3, -8, 6, 3, jeans);
  R(-3, -8, 6, 1, '#162846');
  R(0, -8, 1, 1, '#ffd15c');
  R(0, -7, 1, 2, jeansDark);
  R(-3, -7, 1, 2, jeansHi);

  // --- шея и голова ---
  R(-1, -15 + d, 2, 1, skinDark);
  const hy = -21 + d;
  R(-3, hy + 1, 6, 5, skin);
  R(-3, hy, 6, 2, hair);
  R(-2, hy, 3, 1, hairHi);
  R(-3, hy + 2, 1, 2, hair);
  R(2, hy + 1, 1, 2, hair);
  R(-1, hy + 2, 3, 1, hair);
  // Наушник-гарнитура.
  R(-4, hy + 3, 1, 2, '#1b2531');
  R(-4, hy + 3, 1, 1, theme.accent);
  // Глаз, бровь, рот.
  R(1, hy + 2, 2, 1, hair);
  const blink = state === 'idle' && mod(animTime, 3.4) > 3.2;
  if (state === 'dead') {
    R(0, hy + 3, 1, 1, eyeDark);
    R(1, hy + 4, 1, 1, eyeDark);
    R(1, hy + 3, 1, 1, eyeDark);
    R(0, hy + 4, 1, 1, eyeDark);
  } else if (blink) {
    R(0, hy + 4, 2, 1, eyeDark);
  } else {
    R(1, hy + 3, 1, 2, eyeDark);
    R(1, hy + 3, 1, 1, '#5b3a2c');
  }
  R(1, hy + 5, 2, 1, skinDark);
  // Ухо.
  R(-3, hy + 5, 1, 1, skinDark);

  // --- ближняя рука ---
  R(nearArmX, nearArmY, 2, nearArmLen, skin);
  R(nearArmX, nearArmY + nearArmLen - 1, 2, 1, skinDark);
  R(nearArmX, nearArmY + 1, 2, 1, theme.accent);
  R(nearArmX + 2, nearArmY + 3, 1, 1, skinDark);
}

/** Аура резервного щита вокруг игрока. */
function drawShieldAura(ctx, x, y, w, h, theme, t) {
  const a = 0.5 + 0.28 * Math.sin(t * 6);
  const px = Math.round(x) - 4;
  const py = Math.round(y) - 4;
  const pw = w + 8;
  const ph = h + 8;
  ctx.fillStyle = rgba(theme.accent, a);
  // Уголки-скобки.
  ctx.fillRect(px, py, 8, 2);
  ctx.fillRect(px, py, 2, 8);
  ctx.fillRect(px + pw - 8, py, 8, 2);
  ctx.fillRect(px + pw - 2, py, 2, 8);
  ctx.fillRect(px, py + ph - 2, 8, 2);
  ctx.fillRect(px, py + ph - 8, 2, 8);
  ctx.fillRect(px + pw - 8, py + ph - 2, 8, 2);
  ctx.fillRect(px + pw - 2, py + ph - 8, 2, 8);
  // Маленькие орбитальные огоньки.
  const ox = Math.cos(t * 4.4) * (pw / 2 + 5);
  const oy = Math.sin(t * 4.4) * (ph / 2 + 3);
  ctx.fillStyle = rgba('#ffffff', 0.7);
  ctx.fillRect(Math.round(x + w / 2 + ox) - 1, Math.round(y + h / 2 + oy) - 1, 3, 3);
}

/**
 * Отрисовка ходячей АТС в локальных координатах: начало — ступни, взгляд вправо.
 * type: 'ats' (обычная) или 'heavy' (АТС-2, крупнее и опаснее).
 */
function drawEnemyArt(ctx, type, phase, theme, t, dead) {
  const U = 2;
  const R = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x * U), Math.round(y * U), Math.round(w * U), Math.round(h * U));
  };
  const big = type === 'heavy';
  const body = theme.enemyBody;
  const hi = theme.enemyHi;
  const lo = theme.enemyLo;
  const dk = theme.enemyDark;
  const eye = theme.enemyEye;
  const led = theme.enemyLed;
  const scr = theme.enemyScreen;

  if (dead) {
    // Раздавленная АТС с крестиками вместо глаз.
    if (!big) {
      R(-7, -5, 14, 5, dk);
      R(-6, -4, 12, 3, body);
      R(-6, -4, 12, 1, hi);
      R(-4, -4, 8, 2, scr);
      R(-3, -4, 1, 1, eye); R(-2, -3, 1, 1, eye);
      R(-3, -3, 1, 1, eye); R(-2, -4, 1, 1, eye);
      R(1, -4, 1, 1, eye); R(2, -3, 1, 1, eye);
      R(1, -3, 1, 1, eye); R(2, -4, 1, 1, eye);
      if (Math.sin(t * 36) > 0) {
        R(0, -7, 1, 1, led);
        R(-2, -8, 1, 1, led);
      }
    } else {
      R(-9, -6, 18, 6, dk);
      R(-8, -5, 16, 4, body);
      R(-8, -5, 16, 1, hi);
      R(-6, -5, 12, 2, scr);
      R(-5, -5, 1, 1, eye); R(-4, -4, 1, 1, eye);
      R(-5, -4, 1, 1, eye); R(-4, -5, 1, 1, eye);
      R(3, -5, 1, 1, eye); R(4, -4, 1, 1, eye);
      R(3, -4, 1, 1, eye); R(4, -5, 1, 1, eye);
      if (Math.sin(t * 36) > 0) {
        R(0, -8, 1, 1, led);
        R(2, -9, 1, 1, led);
      }
    }
    return;
  }

  const swing = Math.round(Math.sin(phase) * 1.2);
  const lit1 = Math.sin(t * 3.4 + phase) > 0;
  const lit2 = Math.sin(t * 2.7 + phase + 2) > 0;

  if (!big) {
    // Антенны связи.
    R(-3, -20, 1, 4, lo);
    R(2, -22, 1, 6, lo);
    R(2, -23, 1, 1, lit1 ? eye : lo);
    R(-5, -21, 1, 1, lit2 ? led : lo);

    // Ноги-тумбы.
    R(-5 + swing, -4, 2, 3, lo);
    R(-5 + swing, -1, 3, 1, dk);
    R(3 - swing, -4, 2, 3, lo);
    R(3 - swing, -1, 3, 1, dk);

    // Корпус.
    R(-7, -16, 14, 12, dk);
    R(-6, -15, 12, 10, body);
    R(-6, -15, 12, 1, hi);
    R(-6, -6, 12, 1, lo);
    R(5, -14, 1, 8, lo);
    R(-6, -11, 1, 4, lo);

    // Экран-лицо.
    R(-4, -14, 8, 4, scr);
    R(-3, -13, 2, 2, eye);
    R(1, -13, 2, 2, eye);
    R(-3, -13, 1, 1, '#ffffff');
    R(1, -13, 1, 1, '#ffffff');
    R(-4, -14, 2, 1, lo);
    R(2, -14, 2, 1, lo);

    // Кабели-руки.
    const sway = Math.round(Math.sin(phase * 1.2 + 0.7) * 1);
    R(-8, -11, 1, 2, lo);
    R(-9, -9, 1, 2 + sway, lo);
    R(-10, -7, 2, 1, lo);
    R(7, -11, 1, 2, lo);
    R(8, -9, 1, 2 - sway, lo);
    R(8, -7, 2, 1, lo);

    // Панель под экраном (на ней рисуется надпись «АТС»).
    R(-5, -10, 10, 5, dk);
    R(-5, -10, 10, 1, lo);
    R(-4, -10, 2, 1, lit1 ? led : lo);
    R(3, -10, 2, 1, lit2 ? led : lo);
    R(-6, -6, 1, 1, lo);
    R(5, -6, 1, 1, lo);
  } else {
    // --- Тяжёлая АТС-2 ---
    R(-5, -23, 1, 4, lo);
    R(2, -25, 1, 7, lo);
    R(2, -26, 1, 1, lit1 ? eye : lo);
    R(-7, -24, 1, 1, lit2 ? led : lo);

    // Три ноги.
    const s2 = Math.round(Math.sin(phase * 1.15) * 1.2);
    R(-7 + s2, -5, 3, 4, lo);
    R(-7 + s2, -1, 4, 1, dk);
    R(-1, -5, 2, 4, lo);
    R(-1, -1, 3, 1, dk);
    R(4 - s2, -5, 3, 4, lo);
    R(4 - s2, -1, 4, 1, dk);

    // Корпус.
    R(-9, -19, 18, 14, dk);
    R(-8, -18, 16, 12, body);
    R(-8, -18, 16, 1, hi);
    R(-8, -6, 16, 1, lo);
    R(7, -17, 1, 10, lo);
    R(-8, -13, 1, 6, lo);
    // Рёбра жёсткости.
    R(-8, -8, 2, 2, lo);
    R(6, -8, 2, 2, lo);

    // Большой экран с двумя злыми глазами.
    R(-6, -17, 12, 5, scr);
    R(-4, -16, 3, 3, eye);
    R(1, -16, 3, 3, eye);
    R(-4, -16, 1, 1, '#ffffff');
    R(1, -16, 1, 1, '#ffffff');
    R(-6, -17, 3, 1, lo);
    R(3, -17, 3, 1, lo);
    R(-1, -13, 2, 1, led);

    // Кабели.
    const sway = Math.round(Math.sin(phase * 1.2 + 0.7) * 1);
    R(-10, -12, 1, 3, lo);
    R(-11, -9, 1, 2 + sway, lo);
    R(-12, -7, 2, 1, lo);
    R(9, -12, 1, 3, lo);
    R(10, -9, 1, 2 - sway, lo);
    R(10, -7, 2, 1, lo);

    // Панель под экраном (надпись «АТС-2»).
    R(-8, -11, 16, 6, dk);
    R(-8, -11, 16, 1, lo);
    R(-7, -11, 2, 1, lit1 ? led : lo);
    R(5, -11, 2, 1, lit2 ? led : lo);
    R(-9, -6, 1, 1, lo);
    R(8, -6, 1, 1, lo);
  }
}

/** Рисует АТС в мировых координатах; надпись всегда остаётся прямой. */
function drawEnemyAt(ctx, cx, bottom, type, dir, phase, theme, t, dead) {
  const heavy = type === 'heavy';
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(bottom));
  ctx.scale(dir >= 0 ? 1 : -1, 1);
  drawEnemyArt(ctx, type, phase, theme, t, dead);
  ctx.restore();
  if (!dead) {
    drawText(
      ctx,
      heavy ? 'АТС-2' : 'АТС',
      Math.round(cx),
      Math.round(bottom) + (heavy ? -21 : -18),
      1,
      heavy ? '#ffe1b0' : '#f2e8d5',
      'center',
      '#05070b'
    );
  }
}

/* ============================================================================
   8. PLAYER — физика, коллизии, вариативный прыжок и анимации
   ========================================================================== */

class Player {
  constructor(game, x, y) {
    this.game = game;
    this.w = PLAYER_W;
    this.h = PLAYER_H;
    this.x = x;
    this.y = y;
    this.prevY = y;
    this.prevBottom = y + this.h;
    this.vx = 0;
    this.vy = 0;
    this.dir = 1;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpCut = true;
    this.invulnerable = 0;
    this.dying = false;
    this.deathT = 0;
    this.deathCause = '';
    this.animTime = 0;
    this.runPhase = 0;
    this.state = 'idle';
    this.dustTimer = 0;
  }

  get rect() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  /**
   * Обновление игрока.
   * @param {number} dt
   * @param {boolean} control — можно ли управлять (во время заставки уровня нельзя)
   */
  update(dt, control) {
    this.animTime += dt;
    if (this.invulnerable > 0) this.invulnerable = Math.max(0, this.invulnerable - dt);

    // Анимация гибели: герой подлетает вверх и падает (кроме пропасти).
    if (this.dying) {
      this.deathT += dt;
      if (this.deathCause !== 'pit') {
        this.vy += GRAVITY * 0.72 * dt;
        this.y += this.vy * dt;
        this.x += this.vx * dt;
      }
      return;
    }

    this.prevY = this.y;
    this.prevBottom = this.y + this.h;

    const input = this.game.input;
    const level = this.game.level;
    const left = control && input.isDown('left');
    const right = control && input.isDown('right');
    const move = (right ? 1 : 0) - (left ? 1 : 0);

    // Буфер прыжка: нажатие чуть раньше приземления не пропадает.
    if (control && input.wasPressed('jump')) this.jumpBuffer = JUMP_BUFFER;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // --- горизонтальное ускорение, инерция и торможение ---
    if (move !== 0) {
      const accel = this.onGround ? MOVE_ACCEL : AIR_ACCEL;
      this.vx += move * accel * dt;
      // Разворот происходит быстрее, чем разгон.
      if (this.vx * move < 0) this.vx += move * accel * 0.85 * dt;
      this.dir = move;
    } else {
      const drag = (this.onGround ? FRICTION : AIR_DRAG) * dt;
      if (Math.abs(this.vx) <= drag) this.vx = 0;
      else this.vx -= Math.sign(this.vx) * drag;
    }
    this.vx = clamp(this.vx, -MAX_RUN, MAX_RUN);

    // Coyote time: короткое время после схода с края ещё можно прыгнуть.
    if (this.onGround) this.coyote = COYOTE_TIME;
    else this.coyote = Math.max(0, this.coyote - dt);

    // --- прыжок ---
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.vy = JUMP_VELOCITY;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumpCut = false;
      this.game.sound.jump();
      this.game.spawnDust(this.x + this.w / 2, this.y + this.h, 4, 0);
    }
    // Переменная высота прыжка: отпустил кнопку — восходящая скорость срезается.
    if ((!control || !input.isDown('jump')) && this.vy < 0 && !this.jumpCut) {
      this.vy *= JUMP_CUT;
      this.jumpCut = true;
    }

    // Гравитация.
    this.vy = Math.min(this.vy + GRAVITY * dt, MAX_FALL);

    // --- движение и коллизии по осям ---
    const impactSpeed = this.vy;
    this.x += this.vx * dt;
    this.collideX(level);
    this.y += this.vy * dt;
    const landed = this.collideY(level);
    if (landed && impactSpeed > 520) {
      this.game.spawnDust(this.x + this.w / 2, this.y + this.h, 6, 0);
    }

    // --- выбор анимации ---
    if (this.onGround) {
      if (Math.abs(this.vx) > 18) {
        this.state = 'run';
        this.runPhase += Math.abs(this.vx) * dt * 0.09;
      } else {
        this.state = 'idle';
        this.runPhase = 0;
      }
    } else {
      this.state = this.vy < 0 ? 'jump' : 'fall';
    }

    // Пыль из-под кроссовок при быстром беге.
    if (this.onGround && Math.abs(this.vx) > 205) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.16;
        this.game.spawnDust(this.x + this.w / 2 - this.dir * 8, this.y + this.h, 2, -this.dir);
      }
    } else {
      this.dustTimer = 0;
    }
  }

  /** Горизонтальные коллизии: только твёрдые тайлы, односторонние платформы не мешают. */
  collideX(level) {
    if (this.vx === 0) return;
    const rowA = Math.floor(this.y / TILE);
    const rowB = Math.floor((this.y + this.h - 0.001) / TILE);
    if (this.vx > 0) {
      const col = Math.floor((this.x + this.w - 0.001) / TILE);
      for (let r = rowA; r <= rowB; r++) {
        if (level.isSolid(col, r)) {
          this.x = col * TILE - this.w;
          this.vx = 0;
          return;
        }
      }
    } else {
      const col = Math.floor(this.x / TILE);
      for (let r = rowA; r <= rowB; r++) {
        if (level.isSolid(col, r)) {
          this.x = (col + 1) * TILE;
          this.vx = 0;
          return;
        }
      }
    }
  }

  /**
   * Вертикальные коллизии. Возвращает true, если игрок приземлился.
   * При ударе головой снизу вызывает game.onHeadBump для ближайшего блока.
   */
  collideY(level) {
    const prevBottom = this.prevBottom;
    this.onGround = false;
    const colA = Math.floor((this.x + 0.001) / TILE);
    const colB = Math.floor((this.x + this.w - 0.001) / TILE);

    if (this.vy >= 0) {
      // Падение: ищем самую верхнюю поверхность, которую пересёк игрок.
      let bestTop = Infinity;
      const rowMin = Math.max(0, Math.floor(prevBottom / TILE) - 1);
      const rowMax = Math.min(ROWS - 1, Math.floor((this.y + this.h - 0.001) / TILE));
      for (let r = rowMin; r <= rowMax; r++) {
        for (let c = colA; c <= colB; c++) {
          const ch = level.getTile(c, r);
          if (!level.isSolidChar(ch) && ch !== '=') continue;
          const top = r * TILE;
          // Односторонние платформы и твёрдые тайлы ловят игрока только при падении сверху.
          if (prevBottom <= top + 0.75) {
            if (top < bestTop) bestTop = top;
          }
        }
      }
      if (bestTop !== Infinity) {
        this.y = bestTop - this.h;
        this.vy = 0;
        this.onGround = true;
        return true;
      }
      return false;
    }

    // Подъём: ищем твёрдые тайлы, которые пересёк верх головы.
    let hitBottom = -Infinity;
    let hitCol = -1;
    let hitRow = -1;
    const rowA = Math.max(0, Math.floor(this.y / TILE));
    const rowB = Math.min(ROWS - 1, Math.floor((this.y + this.h - 0.001) / TILE));
    let headCol = Math.floor((this.x + this.w / 2) / TILE);
    const candidates = [];
    for (let r = rowA; r <= rowB; r++) {
      for (let c = colA; c <= colB; c++) {
        if (!level.isSolid(c, r)) continue;
        const bottom = (r + 1) * TILE;
        if (this.y < bottom && this.y + this.h > r * TILE) {
          candidates.push({ c, r, bottom });
        }
      }
    }
    if (candidates.length === 0) return false;

    for (const cand of candidates) {
      if (cand.bottom > hitBottom) hitBottom = cand.bottom;
    }
    // Из блоков на одной высоте выбираем тот, что ближе к центру головы.
    let bestDist = Infinity;
    for (const cand of candidates) {
      if (cand.bottom !== hitBottom) continue;
      const center = cand.c * TILE + TILE / 2;
      const dist = Math.abs(center - (this.x + this.w / 2)) + (cand.c === headCol ? 0 : 0.5);
      if (dist < bestDist) {
        bestDist = dist;
        hitCol = cand.c;
        hitRow = cand.r;
      }
    }
    this.y = hitBottom;
    this.vy = 0;
    this.onGround = false;
    if (hitCol >= 0) this.game.onHeadBump(hitCol, hitRow);
    return false;
  }

  /** Отскок после топтания врага. Если прыжок зажат — отскок выше. */
  bounce(held) {
    this.vy = held ? STOMP_BOUNCE_HELD : STOMP_BOUNCE;
    this.onGround = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpCut = true; // чтобы отскок не срезался переменной высотой прыжка
    this.state = 'jump';
  }

  /** Начать гибель. Причина: 'enemy', 'spike', 'time' или 'pit'. */
  die(cause) {
    if (this.dying) return;
    this.dying = true;
    this.deathT = 0;
    this.deathCause = cause;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.state = 'dead';
    if (cause !== 'pit') this.vy = -520;
  }

  draw(ctx, t) {
    if (this.dying && this.deathCause === 'pit') return;
    // Мигание при неуязвимости (косметика, на коллизии не влияет).
    if (this.invulnerable > 0 && !this.dying && Math.floor(t * 22) % 2 === 0) return;

    const cx = Math.round(this.x + this.w / 2);
    const bottom = Math.round(this.y + this.h);
    if (this.onGround && !this.dying) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(cx - 12, bottom - 2, 24, 2);
      ctx.fillRect(cx - 8, bottom, 16, 2);
    }
    if (this.game.shield > 0 && !this.dying) {
      drawShieldAura(ctx, this.x, this.y, this.w, this.h, this.game.theme, t);
    }
    ctx.save();
    ctx.translate(cx, bottom);
    ctx.scale(this.dir, 1);
    drawHeroSprite(ctx, this.dying ? 'dead' : this.state, this.animTime, this.runPhase, this.game.theme);
    ctx.restore();
  }
}

/* ============================================================================
   9. ENEMY — ходячая АТС: патрулирует площадку, поворачивает у края,
      погибает от прыжка сверху. Тип 'heavy' — более крупная АТС-2.
   ========================================================================== */

class Enemy {
  /**
   * @param {Game} game
   * @param {{col:number, feet:number, dir?:number, speed?:number, type?:string}} opts
   */
  constructor(game, opts) {
    this.game = game;
    this.type = opts.type === 'heavy' ? 'heavy' : 'ats';
    this.w = this.type === 'heavy' ? 36 : 30;
    this.h = this.type === 'heavy' ? 40 : 32;
    this.x = opts.col * TILE + TILE / 2 - this.w / 2;
    this.y = opts.feet * TILE - this.h;
    this.dir = opts.dir === 1 ? 1 : -1;
    this.speed = opts.speed || 55;
    this.vx = this.dir * this.speed;
    this.vy = 0;
    this.onGround = false;
    this.dead = false;
    this.deathT = 0;
    this.phase = rand01(opts.col * 2.17 + opts.feet * 0.91) * Math.PI * 2;
    this.animTime = 0;
    this.fell = false;
  }

  get rect() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  /** Перевернуть направление патрулирования. */
  turn() {
    this.vx = -Math.sign(this.vx || this.dir) * this.speed;
    this.dir = Math.sign(this.vx) || 1;
  }

  update(dt, level) {
    if (this.dead) {
      this.deathT += dt;
      return;
    }
    this.animTime += dt;
    this.vy = Math.min(this.vy + ENEMY_GRAVITY * dt, MAX_FALL);

    // --- горизонтальное движение ---
    this.x += this.vx * dt;
    if (this.collideX(level)) {
      this.vx *= -1;
      this.dir = Math.sign(this.vx);
    }

    // --- вертикальное движение ---
    const prevBottom = this.y + this.h;
    this.y += this.vy * dt;
    this.collideY(level, prevBottom);

    // --- не даём упасть с платформы ---
    if (this.onGround) {
      const lookX = this.vx > 0 ? this.x + this.w + 2 : this.x - 2;
      const col = Math.floor(lookX / TILE);
      const row = Math.floor((this.y + this.h + 4) / TILE);
      const ch = level.getTile(col, row);
      if (!level.isSolidChar(ch) && ch !== '=') {
        this.vx *= -1;
        this.dir = Math.sign(this.vx);
      }
    }

    // Ноги перебираются тем быстрее, чем быстрее АТС.
    this.phase += Math.abs(this.vx) * dt * 0.085;

    // Страховка от падения за пределы уровня.
    if (this.y > VIEW_H + 180) {
      this.dead = true;
      this.deathT = 1;
      this.fell = true;
    }
  }

  collideX(level) {
    const rowA = Math.floor(this.y / TILE);
    const rowB = Math.floor((this.y + this.h - 0.001) / TILE);
    if (this.vx > 0) {
      const col = Math.floor((this.x + this.w - 0.001) / TILE);
      for (let r = rowA; r <= rowB; r++) {
        if (level.isSolid(col, r)) {
          this.x = col * TILE - this.w;
          return true;
        }
      }
    } else {
      const col = Math.floor(this.x / TILE);
      for (let r = rowA; r <= rowB; r++) {
        if (level.isSolid(col, r)) {
          this.x = (col + 1) * TILE;
          return true;
        }
      }
    }
    return false;
  }

  collideY(level, prevBottom) {
    this.onGround = false;
    const colA = Math.floor((this.x + 0.001) / TILE);
    const colB = Math.floor((this.x + this.w - 0.001) / TILE);

    if (this.vy >= 0) {
      let bestTop = Infinity;
      const rowMin = Math.max(0, Math.floor(prevBottom / TILE) - 1);
      const rowMax = Math.min(ROWS - 1, Math.floor((this.y + this.h - 0.001) / TILE));
      for (let r = rowMin; r <= rowMax; r++) {
        for (let c = colA; c <= colB; c++) {
          const ch = level.getTile(c, r);
          if (!level.isSolidChar(ch) && ch !== '=') continue;
          const top = r * TILE;
          if (prevBottom <= top + 0.75) {
            if (top < bestTop) bestTop = top;
          }
        }
      }
      if (bestTop !== Infinity) {
        this.y = bestTop - this.h;
        this.vy = 0;
        this.onGround = true;
        return true;
      }
      return false;
    }

    // Вверх АТС не прыгают, но на всякий случай не проходим сквозь потолок.
    const rowA = Math.max(0, Math.floor(this.y / TILE));
    const rowB = Math.min(ROWS - 1, Math.floor((this.y + this.h - 0.001) / TILE));
    let hitBottom = -Infinity;
    for (let r = rowA; r <= rowB; r++) {
      for (let c = colA; c <= colB; c++) {
        if (level.isSolid(c, r)) hitBottom = Math.max(hitBottom, (r + 1) * TILE);
      }
    }
    if (hitBottom > -Infinity) {
      this.y = hitBottom;
      this.vy = 0;
    }
    return false;
  }

  stomp() {
    if (this.dead) return;
    this.dead = true;
    this.deathT = 0;
    this.vx = 0;
    this.vy = 0;
  }

  draw(ctx, t) {
    drawEnemyAt(
      ctx,
      this.x + this.w / 2,
      this.y + this.h,
      this.type,
      this.dir,
      this.phase,
      this.game.theme,
      t,
      this.dead
    );
  }
}

/* ============================================================================
   10. LEVEL — карта, тайлы, коллизии, монеты, финиш и чекпоинты
   ========================================================================== */

class Level {
  constructor(def, theme, game) {
    this.def = def;
    this.theme = theme;
    this.game = game;
    this.rows = ROWS;
    this.cols = Math.max.apply(null, def.map.map((row) => row.length));
    this.pixelWidth = this.cols * TILE;
    this.height = ROWS * TILE;

    this.tiles = [];
    for (let r = 0; r < ROWS; r++) {
      const src = (def.map[r] || '').padEnd(this.cols, ' ').slice(0, this.cols);
      this.tiles.push(src.split(''));
    }

    this.bumps = [];
    this.enemies = (def.enemies || []).map((opts) => new Enemy(game, opts));
    this.checkpoints = (def.checkpoints || []).map((col) => ({
      col,
      x: col * TILE,
      surfaceY: this.findSurfaceY(col),
      active: false
    }));

    this.startCol = def.startCol === undefined ? 2 : def.startCol;
    this.startX = this.startCol * TILE + (TILE - PLAYER_W) / 2;
    this.startY = this.findSurfaceY(this.startCol) - PLAYER_H;

    this.finishCol = def.finishCol;
    this.finishX = this.finishCol * TILE;
    this.finishGroundY = this.findSurfaceY(this.finishCol);

    this.secretCount = 0;
  }

  /** Первая твёрдая плита сверху в указанном столбце (для спауна и чекпоинтов). */
  findSurfaceY(col) {
    for (let r = 0; r < ROWS; r++) {
      if (this.isSolidChar(this.getTile(col, r))) return r * TILE;
    }
    return (ROWS - 1) * TILE;
  }

  getTile(col, row) {
    if (col < 0 || col >= this.cols) return '#';
    if (row < 0 || row >= ROWS) return ' ';
    return this.tiles[row][col];
  }

  isSolidChar(ch) {
    return SOLID_TILES.has(ch);
  }

  isSolid(col, row) {
    return SOLID_TILES.has(this.getTile(col, row));
  }

  addBump(col, row) {
    // Не плодим дубликаты, если игрок в одном кадре коснулся блока дважды.
    if (this.bumps.some((b) => b.col === col && b.row === row && b.t < b.dur * 0.8)) return;
    this.bumps.push({ col, row, t: 0, dur: 0.24 });
  }

  update(dt) {
    if (this.bumps.length === 0) return;
    for (const b of this.bumps) b.t += dt;
    this.bumps = this.bumps.filter((b) => b.t < b.dur);
  }

  /**
   * Собирает монеты, задетые прямоугольником игрока. Возвращает true, если что-то собрано.
   * Монеты — тайлы 'o': удаляем тайл и сообщаем игре.
   */
  collectCoins(player) {
    const c0 = Math.floor(player.x / TILE);
    const c1 = Math.floor((player.x + player.w - 0.001) / TILE);
    const r0 = Math.floor(player.y / TILE);
    const r1 = Math.floor((player.y + player.h - 0.001) / TILE);
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(this.cols - 1, c1); c++) {
        if (this.tiles[r][c] !== 'o') continue;
        const coinRect = {
          x: c * TILE + 8,
          y: r * TILE + 8,
          w: TILE - 16,
          h: TILE - 16
        };
        if (overlaps(player.rect, coinRect)) {
          this.tiles[r][c] = ' ';
          this.game.onCoin(c, r);
        }
      }
    }
  }

  /** Проверка шипов. Возвращает прямоугольник первого задетого шипа или null. */
  checkHazards(player) {
    const c0 = Math.floor(player.x / TILE);
    const c1 = Math.floor((player.x + player.w - 0.001) / TILE);
    const r0 = Math.floor(player.y / TILE);
    const r1 = Math.floor((player.y + player.h - 0.001) / TILE);
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(this.cols - 1, c1); c++) {
        if (this.tiles[r][c] !== '^') continue;
        const spikeRect = {
          x: c * TILE + 3,
          y: r * TILE + 12,
          w: TILE - 6,
          h: TILE - 14
        };
        if (overlaps(player.rect, spikeRect)) return spikeRect;
      }
    }
    return null;
  }

  /** Активирует пройденные чекпоинты. */
  checkCheckpoints(player) {
    for (const cp of this.checkpoints) {
      if (cp.active) continue;
      if (player.x + player.w / 2 >= cp.x + TILE / 2) {
        cp.active = true;
        this.game.onCheckpoint(cp);
      }
    }
  }

  /** Точка возрождения: последний активный чекпоинт, иначе старт уровня. */
  getSpawnPoint() {
    let best = null;
    for (const cp of this.checkpoints) {
      if (cp.active && (!best || cp.x > best.x)) best = cp;
    }
    if (best) {
      return {
        x: best.x + TILE / 2 - PLAYER_W / 2,
        y: best.surfaceY - PLAYER_H
      };
    }
    return { x: this.startX, y: this.startY };
  }

  /** Падение в пропасть. */
  checkPit(player) {
    return player.y > this.height + 44;
  }

  /** Достигнут ли финиш. */
  checkFinish(player) {
    // Финиш — вертикальная линия у стойки с флагом. Её нельзя перепрыгнуть:
    // уровень засчитывается в момент пересечения, даже если герой в воздухе.
    return player.x + player.w / 2 >= this.finishX + 18;
  }

  draw(ctx, camX, t) {
    const c0 = Math.max(0, Math.floor(camX / TILE) - 1);
    const c1 = Math.min(this.cols - 1, Math.ceil((camX + VIEW_W) / TILE) + 1);

    // Смещения анимируемых блоков.
    const bumpOffsets = new Map();
    for (const b of this.bumps) {
      const k = b.col + ',' + b.row;
      const u = clamp(b.t / b.dur, 0, 1);
      bumpOffsets.set(k, -Math.round(Math.sin(u * Math.PI) * 8));
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = c0; c <= c1; c++) {
        const ch = this.tiles[r][c];
        if (ch === ' ' || ch === 'S') continue;
        const x = c * TILE;
        const y = r * TILE;
        if (ch === 'o') {
          drawCoin(ctx, x + TILE / 2, y + TILE / 2, t, c * 0.73 + r * 0.41, this.theme);
          continue;
        }
        const dy = bumpOffsets.get(c + ',' + r) || 0;
        const py = y + dy;
        switch (ch) {
          case '#':
            drawGroundTile(ctx, x, py, c, r, this.theme, this.getTile(c, r - 1) !== '#', t);
            break;
          case 'B':
            drawBrickTile(ctx, x, py, c, r, this.theme);
            break;
          case '?':
            drawQuestionTile(ctx, x, py, c, r, this.theme, t);
            break;
          case 'U':
            drawUsedTile(ctx, x, py, c, r, this.theme, t, false);
            break;
          case 'V':
            drawUsedTile(ctx, x, py, c, r, this.theme, t, true);
            break;
          case 'M':
            drawMetalTile(ctx, x, py, c, r, this.theme, t);
            break;
          case '=':
            drawOneWayTile(ctx, x, py, c, r, this.theme, t);
            break;
          case '^':
            drawSpikeTile(ctx, x, py, c, this.theme, t);
            break;
          case '[':
          case ']':
          case '{':
          case '}':
            drawPipeTile(ctx, x, py, ch, this.theme, c, r);
            break;
          default:
            // Неизвестный символ не должен ломать игру: рисуем как металлический блок.
            drawMetalTile(ctx, x, py, c, r, this.theme, t);
        }
      }
    }

    // Чекпоинты и финиш (за игроком, но перед фоном).
    for (const cp of this.checkpoints) {
      if (cp.x > camX - 120 && cp.x < camX + VIEW_W + 120) {
        drawCheckpoint(ctx, cp, this.theme, t);
      }
    }
    if (this.finishX > camX - 160 && this.finishX < camX + VIEW_W + 160) {
      drawFinish(ctx, this.finishX, this.finishGroundY, this.theme, t);
    }
  }
}

/* ============================================================================
   11. GAME — состояния, HUD, экраны, игровой цикл и вся логика забега
   ========================================================================== */

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.stage = document.getElementById('stage');

    const saved = loadSaveData();
    this.highScore = saved.hi;
    this.sound = new SoundEngine(saved.muted);
    this.input = new Input(this);
    this.camera = new Camera();

    this.uiTime = 0;
    this.lastTime = 0;
    this.state = 'MENU';

    this.level = null;
    this.player = null;
    this.theme = THEMES[0];
    this.levelIndex = 0;
    this.score = 0;
    this.coins = 0;
    this.lives = START_LIVES;
    this.shield = 0;
    this.timeLeft = 0;
    this.timeBonus = 0;
    this.introT = 0;
    this.clearT = 0;
    this.levelSnapshot = null;
    this.runStartHigh = this.highScore;
    this.newRecord = false;
    this.winStart = 0;

    this.particles = [];
    this.popups = [];
    this.toast = null;

    this.setState('MENU');
    this.updateTouchSoundLabel();

    // Если вкладка скрыта — ставим игру на паузу и отпускаем «залипшие» клавиши.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'PLAYING') this.pauseGame();
        this.input.clearAll();
      }
    });

    this.boundLoop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.boundLoop);
  }

  /* --------------------------- Состояния и интерфейс -------------------------- */

  setState(state) {
    this.state = state;
    if (this.stage) {
      this.stage.dataset.state = state;
      this.stage.classList.toggle('game-active', state === 'PLAYING' || state === 'PAUSED');
    }
    const pauseBtn = document.getElementById('touchPause');
    const menuBtn = document.getElementById('touchMenu');
    const restartBtn = document.getElementById('touchRestart');
    if (pauseBtn) pauseBtn.textContent = state === 'PAUSED' ? '▶' : 'II';
    if (menuBtn) menuBtn.classList.toggle('is-hidden', state !== 'PAUSED');
    if (restartBtn) restartBtn.classList.toggle('is-hidden', state !== 'PAUSED');
    this.updateTouchSoundLabel();
  }

  updateTouchSoundLabel() {
    const btn = document.getElementById('touchSound');
    if (!btn) return;
    btn.classList.toggle('is-muted', this.sound.muted);
    btn.setAttribute('aria-label', this.sound.muted ? 'Включить звук' : 'Выключить звук');
  }

  persistSave() {
    writeSaveData({ hi: this.highScore, muted: this.sound.muted });
  }

  toggleMute() {
    const muted = this.sound.toggleMute();
    this.persistSave();
    this.updateTouchSoundLabel();
    this.showToast(muted ? 'ЗВУК ВЫКЛЮЧЕН' : 'ЗВУК ВКЛЮЧЁН', muted ? '#9fb4c7' : this.theme.accent, 1.4);
  }

  showToast(text, color = '#f2f6ff', dur = 1.3) {
    this.toast = { text, color, t: dur, dur };
  }

  popup(text, x, y, color = '#ffe08a', scale = 2, life = 0.95) {
    // Несколько одновременных одинаковых надписей (например, +100 за монеты)
    // выстраиваем лесенкой вверх, чтобы они не сливались в одну кашу.
    let nearby = 0;
    for (const q of this.popups) {
      if (q.text === text && Math.abs(q.x - x) < 80 && q.life > 0.15) nearby++;
    }
    const oy = -Math.min(4, nearby) * 18;
    this.popups.push({ text, x, y: y + oy, color, scale, life, maxLife: life });
    if (this.popups.length > 40) this.popups.shift();
  }

  addScore(points) {
    if (!points) return;
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.persistSave();
    }
  }

  /* ------------------------------ Запуск и рестарт ----------------------------- */

  startNewGame() {
    this.sound.ensure();
    this.sound.start();
    this.runStartHigh = this.highScore;
    this.newRecord = false;
    this.score = 0;
    this.coins = 0;
    this.lives = START_LIVES;
    this.shield = 0;
    this.timeBonus = 0;
    this.popups = [];
    this.particles = [];
    this.toast = null;
    this.levelIndex = 0;
    this.loadLevel(0);
  }

  loadLevel(index) {
    this.levelIndex = index;
    const def = LEVELS[index];
    this.theme = THEMES[def.theme];
    this.level = new Level(def, this.theme, this);
    this.camera.setBounds(this.level);
    this.timeLeft = def.time;
    this.introT = INTRO_DURATION;
    this.clearT = 0;
    this.timeBonus = 0;
    this.player = new Player(this, this.level.startX, this.level.startY);
    // Старт уровня безопасен, поэтому мигание неуязвимости здесь не нужно.
    this.player.invulnerable = 0;
    this.camera.snap(this.player);
    this.particles = [];
    this.popups = [];
    this.levelSnapshot = { score: this.score, coins: this.coins, lives: this.lives };
    this.setState('PLAYING');
  }

  /** R во время игры — заново пройти текущий уровень (счёт и жизни на его старте). */
  restartLevel() {
    if (!this.levelSnapshot) return;
    this.score = this.levelSnapshot.score;
    this.coins = this.levelSnapshot.coins;
    this.lives = this.levelSnapshot.lives;
    this.shield = 0;
    this.loadLevel(this.levelIndex);
  }

  pauseGame() {
    if (this.state !== 'PLAYING') return;
    this.setState('PAUSED');
    // Отпускаем все «зажатые» действия, чтобы после паузы герой не убежал сам.
    this.input.clearAll();
    this.sound.pause();
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    this.setState('PLAYING');
    this.sound.resume();
  }

  goToMenu() {
    this.persistSave();
    this.level = null;
    this.player = null;
    this.levelSnapshot = null;
    this.introT = 0;
    this.clearT = 0;
    this.particles = [];
    this.popups = [];
    this.toast = null;
    this.camera.shake = 0;
    this.theme = THEMES[0];
    this.setState('MENU');
  }

  onTouchPause() {
    if (this.state === 'PLAYING') this.pauseGame();
    else if (this.state === 'PAUSED') this.resumeGame();
  }

  onTouchMenu() {
    if (this.state === 'PAUSED') this.goToMenu();
  }

  onTouchRestart() {
    if (this.state === 'PAUSED') this.restartLevel();
  }

  onCanvasPointer() {
    if (this.state === 'MENU' || this.state === 'GAME_OVER' || this.state === 'WIN') {
      this.startNewGame();
    } else if (this.state === 'PAUSED') {
      this.resumeGame();
    } else if (this.state === 'LEVEL_CLEAR') {
      // Небольшая задержка, чтобы случайное касание не пропустило экран мгновенно.
      if (this.clearT <= CLEAR_DURATION - 0.55) this.advanceLevel();
    }
  }

  /* ------------------------------- Игровые события ------------------------------ */

  onCoin(col, row) {
    const cx = col * TILE + TILE / 2;
    const cy = row * TILE + TILE / 2;
    this.coins++;
    this.addScore(COIN_SCORE);
    this.popup('+100', cx, cy - 12, '#ffe08a', 2, 0.8);
    this.sound.coin();
    this.spawnBurst(cx, cy, 6, ['#ffd45e', '#fff3b0', this.theme.accent], { speed: 110, up: 1, gravity: 380, size: 2 });
  }

  /** Удар головой снизу по блоку. */
  onHeadBump(col, row) {
    if (this.state !== 'PLAYING' || !this.level) return;
    const tile = this.level.getTile(col, row);
    if (!BUMPABLE_TILES.has(tile)) return;
    this.level.addBump(col, row);
    const cx = col * TILE + TILE / 2;
    const top = row * TILE;

    if (tile === '?') {
      this.level.tiles[row][col] = 'U';
      this.coins++;
      this.addScore(COIN_SCORE);
      this.popup('+100', cx, top - 14, '#ffe08a', 2, 0.95);
      this.sound.bump();
      this.sound.coin();
      this.spawnBurst(cx, top - 4, 9, ['#ffe08a', this.theme.accent, '#ffffff'], { speed: 140, up: 1, gravity: 520, size: 2 });
    } else if (tile === 'S') {
      // Секретный блок: становится использованным, но со светящейся меткой.
      this.level.tiles[row][col] = 'V';
      this.level.secretCount++;
      const index = this.level.secretCount;
      const wantShield = index % 2 === 1;
      let rewardText;
      let rewardColor = this.theme.accent;

      this.addScore(SECRET_SCORE);
      if (wantShield) {
        if (this.shield < MAX_SHIELD) {
          this.shield++;
          rewardText = 'СЕКРЕТ: РЕЗЕРВ +1';
        } else {
          this.addScore(300);
          rewardText = 'СЕКРЕТ: +300';
          rewardColor = this.theme.accent2;
        }
      } else if (this.lives < MAX_LIVES) {
        this.lives++;
        rewardText = 'СЕКРЕТ: ЖИЗНЬ +1';
        rewardColor = '#ff9a86';
      } else {
        this.addScore(300);
        rewardText = 'СЕКРЕТ: +300';
        rewardColor = this.theme.accent2;
      }

      this.popup(rewardText, cx, top - 20, rewardColor, 2, 1.9);
      this.popup('+' + SECRET_SCORE, cx, top + 10, '#ffe08a', 2, 1.2);
      this.sound.secret();
      this.camera.addShake(5);
      this.spawnBurst(cx, top - 6, 28, [this.theme.accent, this.theme.accent2, '#ffffff', this.theme.glow], { speed: 230, up: 1, gravity: 620, size: 3 });
    } else if (tile === 'B') {
      this.sound.bump();
      this.spawnBurst(cx, top - 2, 4, [this.theme.brickHi, '#d7c2ac'], { speed: 70, up: 0.6, gravity: 500, size: 2 });
    }
  }

  onCheckpoint(cp) {
    this.sound.checkpoint();
    this.popup('СОХРАНЕНО', cp.x + TILE / 2, cp.surfaceY - 64, this.theme.accent, 2, 1.2);
    this.spawnBurst(cp.x + TILE / 2, cp.surfaceY - 46, 12, [this.theme.accent, '#ffffff'], { speed: 95, up: 1, gravity: 210, size: 2 });
  }

  /* --------------------------------- Частицы --------------------------------- */

  trimParticles() {
    if (this.particles.length > 280) this.particles.splice(0, this.particles.length - 280);
  }

  spawnDust(x, y, count = 3, drift = 0) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() * 12 - 6),
        y: y - 1,
        vx: drift * 55 + (Math.random() * 2 - 1) * 32,
        vy: -Math.random() * 26 - 4,
        gravity: 70,
        life: 0.25 + Math.random() * 0.3,
        maxLife: 0.55,
        size: Math.random() < 0.5 ? 2 : 3,
        color: i % 2 ? '#aebbc7' : '#7e8d9b',
        dust: true
      });
    }
    this.trimParticles();
  }

  spawnBurst(x, y, count, colors, opts = {}) {
    const speed = opts.speed || 160;
    const gravity = opts.gravity === undefined ? 600 : opts.gravity;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - speed * 0.35 * (opts.up === undefined ? 0.5 : opts.up),
        gravity,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        size: opts.size || 2,
        color: colors[Math.floor(Math.random() * colors.length)],
        dust: false
      });
    }
    this.trimParticles();
  }

  updateParticles(dt) {
    if (this.particles.length === 0) return;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.dust) p.vx *= 1 - Math.min(1, dt * 3);
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  updatePopups(dt) {
    if (this.popups.length === 0) return;
    for (const p of this.popups) p.life -= dt;
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  /* ----------------------------- Урон, смерть, победа ---------------------------- */

  hurtPlayer(source, cause = 'enemy') {
    if (this.state !== 'PLAYING' || !this.player || this.player.dying || this.player.invulnerable > 0) return;
    const player = this.player;

    if (this.shield > 0) {
      // Резервный щит поглощает удар и отбрасывает героя.
      this.shield--;
      player.invulnerable = 2.2;
      let dir = -player.dir;
      if (source && source.x !== undefined) {
        const d = (player.x + player.w / 2) - (source.x + (source.w || 0) / 2);
        dir = d === 0 ? -player.dir : Math.sign(d);
      }
      player.vx = dir * 230;
      player.vy = -360;
      player.onGround = false;
      player.jumpCut = true;
      this.popup('РЕЗЕРВ -1', player.x + player.w / 2, player.y - 10, this.theme.accent, 2, 1.1);
      this.sound.shieldBreak();
      this.camera.addShake(8);
      this.spawnBurst(player.x + player.w / 2, player.y + player.h / 2, 22, [this.theme.accent, '#ffffff'], { speed: 220, up: 1, gravity: 420, size: 3 });
      return;
    }

    this.killPlayer(cause, source);
  }

  killPlayer(cause, source) {
    if (this.state !== 'PLAYING' || !this.player || this.player.dying) return;
    this.lives = Math.max(0, this.lives - 1);
    this.player.die(cause);
    this.sound.death();
    this.camera.addShake(12);
    this.spawnBurst(
      this.player.x + this.player.w / 2,
      this.player.y + this.player.h / 2,
      16,
      ['#ffd45e', this.theme.danger, '#ffffff'],
      { speed: 220, up: 1, gravity: 500, size: 3 }
    );
  }

  finishDeath() {
    if (this.lives > 0) {
      const spawn = this.level.getSpawnPoint();
      this.player = new Player(this, spawn.x, spawn.y);
      this.player.invulnerable = 2.2;
      this.timeLeft = this.level.def.time;
      this.camera.snap(this.player);
      this.particles = [];
      this.popups = [];
      this.input.clearAll(); // чтобы зажатая клавиша не «дёрнула» нового героя
    } else {
      this.gameOver();
    }
  }

  completeLevel() {
    if (this.state !== 'PLAYING') return;
    this.timeBonus = Math.max(0, Math.floor(this.timeLeft)) * 10;
    this.addScore(this.timeBonus);
    // Если финиш пересечён в прыжке, аккуратно ставим героя к основанию стойки.
    this.player.y = this.level.finishGroundY - this.player.h;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.state = 'idle';
    this.player.onGround = true;
    this.setState('LEVEL_CLEAR');
    this.clearT = CLEAR_DURATION;
    this.sound.clear();
    this.camera.addShake(4);
    this.spawnBurst(
      this.player.x + this.player.w / 2,
      this.player.y + this.player.h / 2 - 18,
      38,
      [this.theme.accent, this.theme.accent2, '#ffffff', this.theme.glow],
      { speed: 260, up: 1, gravity: 480, size: 3 }
    );
  }

  advanceLevel() {
    if (this.levelIndex + 1 < LEVELS.length) {
      this.loadLevel(this.levelIndex + 1);
    } else {
      this.finishWin();
    }
  }

  finishWin() {
    this.newRecord = this.score > this.runStartHigh && this.score >= this.highScore;
    this.highScore = Math.max(this.highScore, this.score);
    this.persistSave();
    this.winStart = this.uiTime;
    this.camera.shake = 0;
    this.setState('WIN');
    this.sound.win();
  }

  gameOver() {
    this.newRecord = this.score > this.runStartHigh && this.score >= this.highScore;
    this.highScore = Math.max(this.highScore, this.score);
    this.persistSave();
    this.camera.shake = 0;
    this.setState('GAME_OVER');
    this.sound.gameOver();
  }

  /* ----------------------------- Обновление и цикл ---------------------------- */

  update(dt) {
    this.uiTime += dt;
    if (this.toast) {
      this.toast.t -= dt;
      if (this.toast.t <= 0) this.toast = null;
    }
    const input = this.input;

    if (input.wasPressed('mute')) this.toggleMute();

    switch (this.state) {
      case 'MENU':
        if (input.wasPressed('confirm') || input.wasPressed('jump') || input.wasPressed('restart')) {
          this.startNewGame();
        }
        break;

      case 'PLAYING':
        if (input.wasPressed('escape') || input.wasPressed('pause')) {
          this.pauseGame();
          break;
        }
        if (input.wasPressed('restart')) {
          this.restartLevel();
          break;
        }
        this.updatePlaying(dt);
        break;

      case 'PAUSED':
        if (input.wasPressed('escape')) {
          this.goToMenu();
          break;
        }
        if (input.wasPressed('restart')) {
          this.restartLevel();
          break;
        }
        if (input.wasPressed('pause') || input.wasPressed('confirm') || input.wasPressed('jump')) {
          this.resumeGame();
          break;
        }
        this.camera.updateShake(dt);
        break;

      case 'LEVEL_CLEAR':
        this.clearT -= dt;
        this.level.update(dt);
        this.updateParticles(dt);
        this.updatePopups(dt);
        this.camera.updateShake(dt);
        if (input.wasPressed('escape')) {
          this.goToMenu();
          break;
        }
        if (this.clearT <= CLEAR_DURATION - 0.55 && (input.wasPressed('confirm') || input.wasPressed('jump'))) {
          this.advanceLevel();
          break;
        }
        if (this.clearT <= 0) this.advanceLevel();
        break;

      case 'GAME_OVER':
      case 'WIN':
        this.updateParticles(dt);
        this.updatePopups(dt);
        this.camera.updateShake(dt);
        if (input.wasPressed('escape')) {
          this.goToMenu();
          break;
        }
        if (input.wasPressed('confirm') || input.wasPressed('restart') || input.wasPressed('jump')) {
          this.startNewGame();
        }
        break;

      default:
        break;
    }
  }

  updatePlaying(dt) {
    const level = this.level;
    const player = this.player;
    if (!level || !player) return;

    // Заставка уровня: мир замер, герой только «дышит».
    if (this.introT > 0) {
      this.introT = Math.max(0, this.introT - dt);
      player.animTime += dt;
      this.camera.updateShake(dt);
      return;
    }

    // Анимация гибели.
    if (player.dying) {
      player.update(dt, false);
      this.level.update(dt);
      this.updateParticles(dt);
      this.updatePopups(dt);
      this.camera.updateShake(dt);
      if (player.deathT >= 1.15) this.finishDeath();
      return;
    }

    // Таймер уровня.
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.killPlayer('time');
      return;
    }

    // Игрок.
    player.update(dt, true);
    level.collectCoins(player);
    level.checkCheckpoints(player);

    // Враги и столкновения с ними.
    for (const e of level.enemies) e.update(dt, level);
    this.resolveEnemyCollisions(player);
    level.enemies = level.enemies.filter((e) => !(e.dead && e.deathT > 0.5));

    // Шипы.
    if (!player.dying) {
      const hazard = level.checkHazards(player);
      if (hazard) this.hurtPlayer(hazard, 'spike');
    }

    // Пропасть и финиш.
    if (!player.dying && level.checkPit(player)) this.killPlayer('pit');
    if (!player.dying && level.checkFinish(player)) this.completeLevel();

    // Камера и эффекты.
    if (!player.dying) this.camera.update(dt, player);
    this.camera.updateShake(dt);
    this.level.update(dt);
    this.updateParticles(dt);
    this.updatePopups(dt);
  }

  resolveEnemyCollisions(player) {
    const level = this.level;
    for (const e of level.enemies) {
      if (e.dead) continue;
      if (!overlaps(player.rect, e.rect)) continue;

      const falling = player.vy > 35;
      // Достаточно пересечения верхней грани врага ступнями: это надёжнее
      // при просадках кадров, чем проверка глубины погружения.
      const stomp = falling && player.prevBottom <= e.y + 14;

      if (stomp) {
        e.stomp();
        player.bounce(this.input.isDown('jump'));
        const points = e.type === 'heavy' ? HEAVY_STOMP_SCORE : STOMP_SCORE;
        this.addScore(points);
        this.popup('+' + points, e.x + e.w / 2, e.y - 6, '#ffe08a', 2, 0.9);
        this.sound.stomp();
        this.camera.addShake(6);
        this.spawnBurst(
          e.x + e.w / 2,
          e.y + 10,
          14,
          [this.theme.enemyHi, this.theme.enemyBody, this.theme.enemyLed],
          { speed: 190, up: 1, gravity: 650, size: 3 }
        );
      } else {
        this.hurtPlayer(e, 'enemy');
        if (player.dying) break;
      }
    }
  }

  loop(now) {
    requestAnimationFrame(this.boundLoop);
    if (!this.lastTime) this.lastTime = now;
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    // Ограничение шага защищает физику при подвисаниях вкладки.
    if (dt > 0.05) dt = 0.05;
    try {
      this.update(dt);
      this.render();
    } finally {
      this.input.endFrame();
    }
  }

  /* ==========================================================================
     ОТРИСОВКА: мир, HUD и экраны состояний
     ========================================================================== */

  render() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    if (this.state === 'MENU' || !this.level || !this.player) {
      this.drawMenu(ctx);
      return;
    }
    this.drawGameWorld(ctx);
    this.drawHud(ctx);
    if (this.toast && this.state === 'PLAYING') this.drawToast(ctx);
    if (this.state === 'PLAYING' && this.introT > 0) this.drawIntro(ctx);
    else if (this.state === 'PAUSED') this.drawPause(ctx);
    else if (this.state === 'LEVEL_CLEAR') this.drawLevelClear(ctx);
    else if (this.state === 'GAME_OVER') this.drawGameOver(ctx);
    else if (this.state === 'WIN') this.drawWin(ctx);
  }

  drawGameWorld(ctx) {
    const level = this.level;
    drawBackdrop(ctx, this.theme, this.camera.x, this.uiTime, false);
    const camX = Math.floor(this.camera.x);
    const off = this.camera.offset(this.uiTime);

    ctx.save();
    ctx.translate(-camX + off.x, off.y);
    level.draw(ctx, camX, this.uiTime);
    for (const e of level.enemies) {
      if (e.x + e.w < camX - 60 || e.x > camX + VIEW_W + 60) continue;
      e.draw(ctx, this.uiTime);
    }
    if (this.player) this.player.draw(ctx, this.uiTime);
    this.drawParticles(ctx);
    this.drawPopups(ctx);
    ctx.restore();
  }

  drawParticles(ctx) {
    if (this.particles.length === 0) return;
    for (const p of this.particles) {
      const a = clamp(p.life * 3, 0, 1) * (p.dust ? 0.62 : 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      const s = p.size;
      ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
    }
    ctx.globalAlpha = 1;
  }

  drawPopups(ctx) {
    if (this.popups.length === 0) return;
    for (const p of this.popups) {
      const u = clamp(p.life / p.maxLife, 0, 1);
      const rise = (1 - u) * 34;
      ctx.globalAlpha = clamp(p.life * 3.2, 0, 1);
      drawText(ctx, p.text, Math.round(p.x), Math.round(p.y - rise), p.scale, p.color, 'center', '#02040a');
    }
    ctx.globalAlpha = 1;
  }

  drawHud(ctx) {
    const theme = this.theme;
    // Тёмная плашка HUD.
    ctx.fillStyle = 'rgba(3,5,9,0.62)';
    ctx.fillRect(0, 0, VIEW_W, 52);
    ctx.fillStyle = rgba(theme.accent, 0.35);
    ctx.fillRect(0, 51, VIEW_W, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 52, VIEW_W, 4);

    // Слева: очки, ядра, резерв.
    drawText(ctx, 'ОЧКИ ' + padNum(this.score, 6), 16, 8, 2, '#f4f7fb', 'left', '#000000');
    drawText(ctx, 'ЯДРА ' + padNum(this.coins, 2) + '  РЕЗЕРВ ' + this.shield, 16, 29, 1, theme.accent, 'left', '#000000');

    // Центр: таймер и уровень.
    const lowTime = this.timeLeft <= 20;
    let timeColor = '#f4f7fb';
    if (lowTime) timeColor = Math.floor(this.uiTime * 4) % 2 === 0 ? '#ff6b55' : '#ffd27a';
    drawText(ctx, 'ВРЕМЯ ' + padNum(Math.ceil(this.timeLeft), 3), VIEW_W / 2, 8, 2, timeColor, 'center', '#000000');
    drawText(ctx, 'УРОВЕНЬ ' + (this.levelIndex + 1) + '/' + LEVELS.length + '  ' + this.theme.name, VIEW_W / 2, 29, 1, '#9fb4c7', 'center', '#000000');

    // Справа: жизни и рекорд.
    drawText(ctx, 'ЖИЗНИ X' + this.lives, VIEW_W - 16, 8, 2, this.lives <= 1 ? '#ff8a6f' : '#f4f7fb', 'right', '#000000');
    drawText(ctx, 'РЕКОРД ' + padNum(this.highScore, 6), VIEW_W - 16, 29, 1, '#ffcf7a', 'right', '#000000');
  }

  drawToast(ctx) {
    const toast = this.toast;
    if (!toast) return;
    const alpha = clamp(Math.min((toast.dur - toast.t) / 0.15, toast.t / 0.3), 0, 1);
    const w = textWidth(toast.text, 2) + 30;
    ctx.save();
    ctx.globalAlpha = alpha;
    drawPanel(ctx, VIEW_W / 2 - w / 2, 60, w, 30, 'rgba(4,7,12,0.86)', this.theme.panelLine, null);
    drawText(ctx, toast.text, VIEW_W / 2, 68, 2, toast.color, 'center', '#000000');
    ctx.restore();
  }

  drawIntro(ctx) {
    const alpha = clamp(Math.min((INTRO_DURATION - this.introT) / 0.25, this.introT / 0.45), 0, 1);
    const theme = this.theme;
    const def = this.level.def;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(1,3,6,0.58)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 170, 92, 620, 354, 'rgba(4,7,12,0.84)', theme.panelLine, theme.accent);

    drawText(ctx, 'УРОВЕНЬ ' + (this.levelIndex + 1) + ' / ' + LEVELS.length, VIEW_W / 2, 116, 2, theme.accent, 'center');
    drawText(ctx, theme.name, VIEW_W / 2, 148, 5, '#fff6e6', 'center', '#5a1a10');
    drawText(ctx, theme.sector, VIEW_W / 2, 200, 2, theme.accent2, 'center');
    ctx.fillStyle = rgba(theme.accent, 0.32);
    ctx.fillRect(250, 226, 460, 2);
    drawParagraph(ctx, def.tip, VIEW_W / 2, 240, 2, '#cfdbe8', 540, 8, 'center');

    drawText(
      ctx, 'ПРИГОТОВЬСЯ', VIEW_W / 2, 382, 2,
      Math.floor(this.uiTime * 2.2) % 2 === 0 ? '#ffffff' : '#9fb4c7',
      'center', '#000000'
    );
    const touch = document.body.classList.contains('touch-enabled');
    drawText(
      ctx,
      touch ? 'КНОПКИ НА ЭКРАНЕ: БЕГ И ПРЫЖОК' : '← → БЕГ   SPACE / ↑ ПРЫЖОК',
      VIEW_W / 2, 414, 1, '#8fa3b6', 'center'
    );
    ctx.restore();
  }

  drawPause(ctx) {
    const theme = this.theme;
    const touch = document.body.classList.contains('touch-enabled');
    ctx.save();
    ctx.fillStyle = 'rgba(1,3,6,0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 270, 122, 420, 300, theme.panel, theme.panelLine, theme.accent);
    drawText(ctx, 'ПАУЗА', VIEW_W / 2, 146, 5, theme.accent, 'center', '#000000');

    if (touch) {
      drawText(ctx, 'КОСНИСЬ ЭКРАНА - ПРОДОЛЖИТЬ', VIEW_W / 2, 206, 2, '#f2f6ff', 'center');
      drawText(ctx, 'ЗАНОВО - УРОВЕНЬ С НАЧАЛА', VIEW_W / 2, 246, 2, '#f2f6ff', 'center');
      drawText(ctx, 'МЕНЮ - ВЫХОД В МЕНЮ', VIEW_W / 2, 282, 2, '#f2f6ff', 'center');
      drawText(ctx, 'ЗВУК: ' + (this.sound.muted ? 'ВЫКЛЮЧЕН' : 'ВКЛЮЧЁН'), VIEW_W / 2, 322, 2, theme.accent2, 'center');
    } else {
      drawText(ctx, 'ПРОДОЛЖИТЬ: P / ENTER', VIEW_W / 2, 212, 2, '#f2f6ff', 'center');
      drawText(ctx, 'R - НАЧАТЬ УРОВЕНЬ ЗАНОВО', VIEW_W / 2, 252, 2, '#f2f6ff', 'center');
      drawText(ctx, 'ESC - В МЕНЮ', VIEW_W / 2, 288, 2, '#f2f6ff', 'center');
      drawText(ctx, 'M - ЗВУК: ' + (this.sound.muted ? 'ВЫКЛЮЧЕН' : 'ВКЛЮЧЁН'), VIEW_W / 2, 324, 2, theme.accent2, 'center');
    }
    drawText(ctx, 'УРОВЕНЬ ' + (this.levelIndex + 1) + ' / ' + LEVELS.length, VIEW_W / 2, 368, 1, '#8295a8', 'center');
    ctx.restore();
  }

  drawLevelClear(ctx) {
    const theme = this.theme;
    let nextText;
    if (this.levelIndex + 1 < LEVELS.length) {
      nextText = 'ДАЛЕЕ: УРОВЕНЬ ' + (this.levelIndex + 2) + ' - ' + THEMES[LEVELS[this.levelIndex + 1].theme].name;
    } else {
      nextText = 'ДАЛЕЕ: ВЫХОД ИЗ ЧИСТИЛИЩА';
    }
    ctx.save();
    ctx.fillStyle = 'rgba(1,3,6,0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 238, 104, 484, 336, theme.panel, theme.panelLine, theme.accent);
    drawText(ctx, 'УРОВЕНЬ ПРОЙДЕН', VIEW_W / 2, 126, 4, theme.accent, 'center', '#000000');
    drawText(ctx, 'БОНУС ЗА ВРЕМЯ  +' + padNum(this.timeBonus, 4), VIEW_W / 2, 184, 2, '#ffe08a', 'center');
    drawText(ctx, 'ОЧКИ  ' + padNum(this.score, 6), VIEW_W / 2, 214, 3, '#f3f7fb', 'center');
    drawText(ctx, nextText, VIEW_W / 2, 264, 2, theme.accent2, 'center');
    ctx.fillStyle = rgba(theme.accent, 0.3);
    ctx.fillRect(278, 296, 404, 2);
    drawText(
      ctx, 'ENTER / КОСНИСЬ ЭКРАНА - ДАЛЬШЕ', VIEW_W / 2, 318, 2,
      Math.floor(this.uiTime * 2.4) % 2 === 0 ? '#f2f6ff' : '#9fb4c7',
      'center'
    );
    const secondsLeft = Math.max(1, Math.ceil(this.clearT));
    drawText(ctx, 'АВТОПЕРЕХОД ЧЕРЕЗ ' + secondsLeft + ' СЕК', VIEW_W / 2, 370, 1, '#8295a8', 'center');
    ctx.restore();
  }

  drawGameOver(ctx) {
    const theme = this.theme;
    const touch = document.body.classList.contains('touch-enabled');
    const blink = Math.floor(this.uiTime * 2.4) % 2 === 0;
    ctx.save();
    ctx.fillStyle = 'rgba(18,3,3,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 205, 70, 550, 400, 'rgba(12,5,5,0.94)', rgba(theme.danger, 0.55), theme.danger);
    drawText(ctx, 'GAME OVER', VIEW_W / 2, 92, 6, theme.danger, 'center', '#160404');
    drawText(ctx, 'СЕАНС ЗАВЕРШЁН', VIEW_W / 2, 148, 2, '#f2f6ff', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(248, 178, 464, 2);
    drawText(ctx, 'УРОВЕНЬ ' + (this.levelIndex + 1) + ' / ' + LEVELS.length, VIEW_W / 2, 194, 2, '#cdd9e5', 'center');
    drawText(ctx, 'ОЧКИ  ' + padNum(this.score, 6), VIEW_W / 2, 222, 3, '#ffe08a', 'center');
    drawText(ctx, 'ЯДРА ' + padNum(this.coins, 2) + '   РЕКОРД ' + padNum(this.highScore, 6), VIEW_W / 2, 260, 2, '#f2f6ff', 'center');
    if (this.newRecord) {
      drawText(ctx, 'НОВЫЙ РЕКОРД!', VIEW_W / 2, 290, 2, blink ? '#ffe08a' : '#ffb454', 'center');
    }
    if (touch) {
      drawText(ctx, 'КОСНИСЬ ЭКРАНА - НАЧАТЬ ЗАНОВО', VIEW_W / 2, 336, 2, blink ? '#ffffff' : '#bfd0de', 'center');
    } else {
      drawText(ctx, 'R / ENTER - НАЧАТЬ ЗАНОВО', VIEW_W / 2, 336, 2, blink ? '#ffffff' : '#bfd0de', 'center');
      drawText(ctx, 'ESC - В МЕНЮ', VIEW_W / 2, 370, 2, '#9fb4c7', 'center');
    }
    drawText(ctx, 'ЗВУК: ' + (this.sound.muted ? 'ВЫКЛЮЧЕН' : 'ВКЛЮЧЁН') + '   M - ПЕРЕКЛЮЧИТЬ', VIEW_W / 2, 414, 1, '#7f93a8', 'center');
    ctx.restore();
  }

  drawWin(ctx) {
    const theme = this.theme;
    const touch = document.body.classList.contains('touch-enabled');
    const blink = Math.floor(this.uiTime * 2.4) % 2 === 0;
    const elapsed = Math.max(0, this.uiTime - this.winStart);
    const colors = [theme.accent, theme.accent2, '#ffe08a', '#ffffff', theme.glow];

    ctx.save();
    ctx.fillStyle = 'rgba(2,7,7,0.64)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Праздничное конфетти.
    for (let i = 0; i < 70; i++) {
      const rx = rand01(i * 4.7 + 1.3);
      const rp = rand01(i * 9.2 + 2.1);
      const rs = rand01(i * 6.4 + 5.7);
      const x = mod(rx * VIEW_W + Math.sin(elapsed * (1 + rs * 2) + i) * 34, VIEW_W);
      const y = mod(rp * VIEW_H + elapsed * (46 + rs * 92), VIEW_H + 24) - 12;
      const w = 3 + (i % 3) * 2;
      const h = 6 + (i % 2) * 4;
      ctx.fillStyle = rgba(colors[i % colors.length], 0.5 + 0.35 * Math.sin(elapsed * 3 + i));
      ctx.fillRect(Math.round(x), Math.round(y), w, h);
    }

    drawPanel(ctx, 190, 56, 580, 428, 'rgba(3,8,10,0.93)', theme.panelLine, theme.accent);
    drawText(ctx, 'ПОБЕДА', VIEW_W / 2, 78, 7, theme.accent, 'center', '#001014');
    drawText(ctx, 'ТЫ ВЫБРАЛСЯ ИЗ СЕРВЕРНОГО ЧИСТИЛИЩА', VIEW_W / 2, 144, 2, '#f2f6ff', 'center');
    drawText(ctx, 'ИТОГОВЫЙ СЧЁТ', VIEW_W / 2, 180, 2, '#9fb4c7', 'center');
    drawText(ctx, padNum(this.score, 6), VIEW_W / 2, 202, 5, '#ffe08a', 'center', '#3a2504');
    drawText(ctx, 'ЯДРА ' + padNum(this.coins, 2) + '   УРОВНЕЙ ' + LEVELS.length, VIEW_W / 2, 250, 2, '#f2f6ff', 'center');
    drawText(ctx, 'ЛУЧШИЙ РЕЗУЛЬТАТ ' + padNum(this.highScore, 6), VIEW_W / 2, 278, 2, '#ffcf7a', 'center');
    if (this.newRecord) {
      drawText(ctx, 'НОВЫЙ РЕКОРД!', VIEW_W / 2, 306, 2, blink ? '#ffffff' : '#ffe08a', 'center');
    }
    if (touch) {
      drawText(ctx, 'КОСНИСЬ ЭКРАНА - НОВАЯ ИГРА', VIEW_W / 2, 352, 2, blink ? '#ffffff' : '#bfd0de', 'center');
    } else {
      drawText(ctx, 'R / ENTER - НОВАЯ ИГРА', VIEW_W / 2, 352, 2, blink ? '#ffffff' : '#bfd0de', 'center');
      drawText(ctx, 'ESC - В МЕНЮ', VIEW_W / 2, 384, 2, '#9fb4c7', 'center');
    }
    drawText(ctx, 'СПАСИБО ЗА ИГРУ', VIEW_W / 2, 434, 1, '#8fa3b6', 'center');
    ctx.restore();
  }

  drawMenu(ctx) {
    const t = this.uiTime;
    const theme = THEMES[0];
    const groundY = 468;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);

    drawBackdrop(ctx, theme, t * 16, t, true);

    // Пол из серверных плит.
    for (let c = 0; c < Math.ceil(VIEW_W / TILE) + 1; c++) {
      drawGroundTile(ctx, c * TILE, groundY, c, 13, theme, true, t);
      drawGroundTile(ctx, c * TILE, groundY + TILE, c, 14, theme, false, t);
    }

    // Парящие ядра данных.
    drawCoin(ctx, 688, 392, t, 1.3, theme);
    drawCoin(ctx, 726, 364, t, 2.9, theme);

    // Герой в белой майке и синих джинсах.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(132 - 12, groundY - 2, 24, 2);
    ctx.fillRect(132 - 8, groundY, 16, 2);
    ctx.save();
    ctx.translate(132, groundY);
    drawHeroSprite(ctx, 'idle', t, 0, theme);
    ctx.restore();

    // Ходячая АТС на заднем плане меню.
    drawEnemyAt(ctx, 846, groundY, 'ats', -1, t * 4.2, theme, t, false);

    // Заголовок.
    drawText(ctx, 'СЕРВЕРНОЕ', VIEW_W / 2, 26, 6, '#eef5fb', 'center', '#02040a');
    drawText(ctx, 'ЧИСТИЛИЩЕ', VIEW_W / 2, 70, 7, '#ff7a42', 'center', '#3b0d09');
    ctx.fillStyle = rgba(theme.accent, 0.45);
    ctx.fillRect(350, 133, 260, 2);
    drawText(ctx, 'ПЕРЕЗАГРУЗКА ГРЕШНИКА', VIEW_W / 2, 142, 2, '#9fb4c7', 'center');

    // Призыв к старту.
    drawPanel(
      ctx, 286, 168, 388, 44,
      'rgba(5,9,14,0.86)',
      rgba(theme.accent, 0.25 + 0.45 * pulse),
      theme.accent
    );
    drawText(ctx, 'ENTER / КОСНИСЬ ЭКРАНА', VIEW_W / 2, 183, 2, pulse > 0.25 ? '#ffffff' : '#bfeaf5', 'center');

    drawText(ctx, 'РЕКОРД  ' + padNum(this.highScore, 6), VIEW_W / 2, 228, 2, '#ffcf7a', 'center');
    drawText(ctx, '← → БЕГ   SPACE / ↑ ПРЫЖОК', VIEW_W / 2, 262, 2, '#dbe7f2', 'center');
    drawText(ctx, 'R РЕСТАРТ   P ПАУЗА   M ЗВУК', VIEW_W / 2, 286, 2, '#a9bbcc', 'center');
    drawText(ctx, 'СКРЫТЫЕ БЛОКИ ПРЯЧУТ РЕЗЕРВ И ЖИЗНЬ', VIEW_W / 2, 316, 1, '#ffcf7a', 'center');
    drawText(ctx, 'ЗВУК: ' + (this.sound.muted ? 'ВЫКЛЮЧЕН' : 'ВКЛЮЧЁН'), VIEW_W / 2, 336, 1, this.sound.muted ? '#7a8794' : theme.accent, 'center');
  }
}

/* ============================================================================
   12. ДАННЫЕ УРОВНЕЙ
   Легенда карты:
     #  серверная плита (твёрдая)      B  кирпич-фаервол (твёрдый)
     ?  блок с бонусом (твёрдый)       S  СЕКРЕТНЫЙ блок (невидимый, твёрдый)
     U  использованный блок            V  использованный секретный блок
     =  односторонняя платформа        M  металлический ящик
     [ ] верх трубы, { } тело трубы     ^  шипы (опасны, не твёрдые)
     o  ядро данных (монета)
   ========================================================================== */

const LEVELS = [
  {
    name: 'ОХЛАЖДЕНИЕ',
    theme: 0,
    time: 200,
    startCol: 4,
    finishCol: 153,
    checkpoints: [29, 66, 106, 130],
    tip: 'БЕГИ, ПРЫГАЙ И ТОПЧИ ХОДЯЧИЕ АТС. СКРЫТЫЕ БЛОКИ В ПУСТОТЕ ДАЮТ РЕЗЕРВ ИЛИ ЖИЗНЬ. ФИНИШ: СТОЙКА С ФЛАГОМ «ВЫХОД».',
    enemies: [
      { col: 15, feet: 13, dir: -1, speed: 44 },
      { col: 39, feet: 13, dir: -1, speed: 50 },
      { col: 51, feet: 12, dir: 1, speed: 44 },
      { col: 74, feet: 13, dir: -1, speed: 54 },
      { col: 96, feet: 13, dir: 1, speed: 52 },
      { col: 143, feet: 13, dir: -1, speed: 60 }
    ],
        map: [
    '',
    '',
    '',
    '',
    '',
    '                                                                                   S',
    '                   o o                                                                                                                  S',
    '                   ? ?                                                           ooooo',
    '            S                                   B?B                        oooo  =====  oooo                          B?B',
    '        B?B                                                          oooo  ====         ====  oooo                             oo     oooo  ?B?',
    '     ooo          ====   ooo                        ooo       ooo    ====                     ====    ooo                             ====       ooo',
    '                                []           ooo                                                            []     oooooooooo',
    '                                {}          ############                                                    {}    ###########  ^^',
    '#########################   ##################################   #####################################   #######################################################',
    '#########################   ##################################   #####################################   #######################################################',
  ]
  },
  {
    name: 'ПЕРЕГРЕВ',
    theme: 1,
    time: 190,
    startCol: 4,
    finishCol: 168,
    checkpoints: [26, 66, 100, 131, 150],
    tip: 'ПЕРЕГРЕВ УСКОРЯЕТ АТС. ДЛИННЫЕ ПРОПАСТИ ПЕРЕПРЫГИВАЙ С РАЗБЕГА, А ТЯЖЁЛЫЕ АТС-2 ТОПЧИ СВЕРХУ.',
    enemies: [
      { col: 15, feet: 13, dir: -1, speed: 58 },
      { col: 36, feet: 13, dir: -1, speed: 62 },
      { col: 45, feet: 13, dir: 1, speed: 60 },
      { col: 52, feet: 13, dir: -1, speed: 50, type: 'heavy' },
      { col: 62, feet: 8, dir: 1, speed: 42 },
      { col: 80, feet: 12, dir: 1, speed: 58 },
      { col: 87, feet: 12, dir: -1, speed: 55 },
      { col: 103, feet: 10, dir: -1, speed: 45 },
      { col: 108, feet: 9, dir: 1, speed: 48 },
      { col: 138, feet: 12, dir: -1, speed: 64 },
      { col: 157, feet: 13, dir: -1, speed: 68 }
    ],
        map: [
    '',
    '',
    '',
    '',
    '',
    '                                                              S                                                    S',
    '',
    '                                                            ooooo                                                ooooo',
    '            S                                         oooo  =====             ?B?                          oooo  =====  oooo',
    '       ?B?                              oo      oooo  ====                                           oooo  ====         ====  oooo                        ?B?     oooo',
    '     ooo              ooo                       ====                oooo          ooooo     oooo     ====                     ====    oooo     oooo           ooo ====',
    '                              []                                                    ^^                                                 ^^',
    '                              {}        ^^                                 ###############                                          ###########',
    '######################   ###########################################    ####################    ###############################################    #########################',
    '######################   ###########################################    ####################    ###############################################    #########################',
  ]
  },
  {
    name: 'ЯДРО',
    theme: 2,
    time: 180,
    startCol: 4,
    finishCol: 181,
    checkpoints: [28, 73, 96, 135, 156],
    tip: 'ЯДРО ЧИСТИЛИЩА. МАКСИМУМ ШИПОВ, ПРОПАСТЕЙ И ТЯЖЁЛЫХ АТС-2. НЕ ОСТАНАВЛИВАЙСЯ, ФИНИШ ЖДЁТ.',
    enemies: [
      { col: 14, feet: 13, dir: -1, speed: 58 },
      { col: 20, feet: 13, dir: 1, speed: 66 },
      { col: 40, feet: 13, dir: -1, speed: 48, type: 'heavy' },
      { col: 57, feet: 13, dir: 1, speed: 68 },
      { col: 66, feet: 13, dir: -1, speed: 65 },
      { col: 80, feet: 12, dir: 1, speed: 56, type: 'heavy' },
      { col: 87, feet: 12, dir: -1, speed: 60 },
      { col: 100, feet: 10, dir: 1, speed: 44 },
      { col: 108, feet: 13, dir: -1, speed: 74 },
      { col: 122, feet: 13, dir: 1, speed: 70 },
      { col: 129, feet: 13, dir: -1, speed: 64 },
      { col: 140, feet: 12, dir: 1, speed: 50, type: 'heavy' },
      { col: 148, feet: 12, dir: -1, speed: 60 },
      { col: 164, feet: 13, dir: -1, speed: 74 },
      { col: 173, feet: 13, dir: 1, speed: 52, type: 'heavy' }
    ],
        map: [
    '',
    '',
    '',
    '',
    '                                                                                                                      S ?',
    '                                                      S',
    '                                                                                                                     oooo                                      S',
    '                                                    ooooo                                                     ooooo  ====',
    '           S                                  oooo  =====                     B?B                       oooo  =====                             B?B',
    '       ?B?                              oooo  ====        ooo       oooo                          oooo  ====                ooo                               oooo        ?B?',
    '     ooo                ooo       []    ====                                      ooooo     oooo  ====                            oooo     ooooo       oooo   ====           ooo',
    '                                  {}                                                ^^                                                       ^^                        []',
    '                                  {}                      ^^^               #############                                   ^^^          ##############                {}',
    '########################   #########################################    ####################    ##################################    #################    #################################',
    '########################   #########################################    ####################    ##################################    #################    #################################',
  ]
  }
];

/* ============================================================================
   13. ЗАПУСК
   ========================================================================== */

function bootGame() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  try {
    const game = new Game(canvas);
    window.__game = game; // удобно для отладки из консоли браузера
  } catch (err) {
    console.error('Не удалось запустить игру:', err);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#05070c';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      drawText(ctx, 'ОШИБКА ЗАПУСКА', VIEW_W / 2, 200, 3, '#ff5b3d', 'center');
      drawText(ctx, 'ОТКРОЙТЕ КОНСОЛЬ БРАУЗЕРА', VIEW_W / 2, 250, 2, '#f2f6ff', 'center');
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootGame);
} else {
  bootGame();
}
