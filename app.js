/**
 * iOS 27 Liquid Glass New Tab — Application Engine
 * Powered by open-source Oliverrr2424/webgl-apple-liquid-glass (v2.6.0, MIT).
 *
 * Architecture:
 * - One fixed full-viewport WebGL2 canvas renders both the user's custom wallpaper
 *   (or pure neutral monochrome studio backdrop) and all visible Liquid Glass surfaces.
 * - Viewport culling keeps GPU cost tiny even with 300+ bookmarks.
 * - Layer-1 spring-physics Liquid Glass Lens glides over the Layer-0 category bar,
 *   and Layer-1 Settings/Edit sheets refract cards underneath on the GPU.
 * - Pure-mouse workflow with auto-click frequency tracking (left + middle click),
 *   per-site real Chrome _favicon loading, and curated brand-color identity.
 */

import { LiquidGlassWebGLV2 } from './vendor/liquid-glass/v2.js';
import {
  PAPER_GROUPS,
  loadPaperPresets,
  getPaperPresets,
  normalizePaperWallpaperId,
  PaperWallpaperController,
  isPaperWallpaperId,
} from './paper-wallpapers.js';
import {
  initCursor,
  updateCursor,
  disposeCursor,
  updateConfig,
  resetCursor,
} from './vendor/ipad-cursor/index.js';
import {
  EXPIRED_CATEGORY_ID,
  EXPIRED_CATEGORY_DEF,
  cleanBookmarkTitle,
  classifyBookmarkLocal,
  classifyBookmarkWithLLM,
  normalizeUrlForDedup,
  dedupeBookmarkItems,
  detectPossiblyExpiredBookmark,
  probeBookmarkHealth,
  extractDominantColorFromImage,
  extractColorFromSrc,
  resolveIconAndColorForUrl,
  flattenChromeBookmarkTree,
  isChromeDefaultGlobeImage,
} from './smart-bookmark.js';

const STORAGE_KEYS = {
  PREFS: 'lg_newtab_prefs_v1',
  CLICKS: 'lg_newtab_clicks_v1',
  BOOKMARKS_OVERRIDE: 'lg_newtab_bookmarks_v1',
  CATEGORIES_OVERRIDE: 'lg_newtab_categories_v1',
  COLOR_CAL_VER: 'lg_newtab_color_cal_ver',
  CHROME_SYNC_AT: 'lg_newtab_chrome_sync_at_v1',
  BOOT_BG: 'lg_newtab_boot_bg_v1',
  NOTES: 'lg_newtab_notes_v1',
  TOUR_DISMISSED: 'lg_newtab_tour_dismissed_v1',
};

const COLOR_CAL_VERSION = 'v5_real_icons_parallel';
const CLOCK_STYLE_DEFAULT_WEIGHT = {
  classic: 700,
  tall: 750,
  thin: 200,
  editorial: 600,
};
const PERF_PROFILES = {
  eco:      { maxShaderPixels: 768 * 432,  maxDpr: 1.0, ambientFps: 30, pauseOnBlur: true },
  balanced: { maxShaderPixels: 1024 * 576, maxDpr: 1.5, ambientFps: 45, pauseOnBlur: true },
  ultra:    { maxShaderPixels: 1440 * 810, maxDpr: 2.0, ambientFps: 0,  pauseOnBlur: false },
};
const IDB_NAME = 'LiquidGlassNewTabWallpapers';
const IDB_STORE = 'wallpapers';

const DEFAULT_PREFS = {
  frost: 0,            // 0 (Max Clear) .. 100 (Max Frosted/Tinted) — crystal clear default
  refraction: 0,       // 0 .. 110
  dispersion: 50,      // 0 .. 50 (maps to 0.0 .. 5.0 prismatic edge)
  brandStrength: 38,   // 0 .. 100
  wallpaperDim: 0,     // 0 .. 45 (default 0: pure unaltered wallpaper)
  perfMode: 'balanced',// 'eco' | 'balanced' | 'ultra'
  tone: 'auto',        // 'auto' | 'light' | 'dark'
  density: 'normal',   // 'normal' | 'compact'
  freqCount: 12,       // 0 .. 36
  showCounts: true,
  sortCatByClicks: true,
  activeCat: 'ai',
  activeWallpaperId: 'paper:warp:default',
  shaderSpeed: 10,     // 2..20 -> 0.2x .. 2.0x
  videoPaused: false,
  ipadCursor: true,
  // iOS 27 Liquid Glass Clock prefs
  clockLayout: 'bar',       // 'bar' | 'hero'
  clockMaterial: 'solid',   // 'glass' | 'solid'
  clockStyle: 'thin',       // 'classic' | 'tall' | 'thin' | 'editorial'
  clockWeight: 450,         // 200 .. 800
  clockGlassOpacity: 100,   // 30 .. 100
  zenClockScale: 95,        // 60 .. 180 (%)
  clock24h: true,
  clockSeconds: true,
  // Smart bookmark auto-classification & Chrome star sync
  chromeSyncEnabled: true,
  llmEnabled: false,
  llmBaseUrl: '',
  llmApiKey: '',
  llmModel: '',
};

const state = {
  categories: [],
  bookmarks: [],
  clicks: {},          // { [id]: { count: number, lastAt: number } }
  prefs: { ...DEFAULT_PREFS },
  wallpapers: [],      // [{ id, name, kind, mime, blob, thumbBlob, isDark, url, thumbUrl }]
  activeShaderGroup: 'featured',
  activeSub: '全部',
  searchQuery: '',
  detectedDark: false,
  zenMode: false,
  lensX: 0,
  lensW: 0,
  lensTargetX: 0,
  lensTargetW: 0,
  lensVx: 0,
  lensVw: 0,
  lensAnimating: false,
  lensPulse: 0,        // 0..1 liquid lens swell during category tab switch
  lensPulseV: 0,
  lensPulseTarget: 0,
  activeVideoEl: null,
  activeVideoWpId: null,
  activeLiveImgEl: null,
  videoDimCanvas: null,
  ctxTargetId: null,
  modalAnalyzeToken: 0,
  modalAutoFilledTitle: false,
  modalAutoFilledDesc: false,
  suppressNextCardClickId: null,
  suppressBlankClickUntil: 0,
  zenControlsTimer: 0,
  tourOpen: false,
  tourStep: 0,
  backdropReady: false,
  windowBlurred: false,
  lastLiveRenderAt: 0,
  cachedGlassNodes: null,
};

function getPerfProfile() {
  return PERF_PROFILES[state.prefs.perfMode] || PERF_PROFILES.balanced;
}

function getRenderDpr() {
  const maxDpr = getPerfProfile().maxDpr;
  return Math.max(0.75, Math.min(window.devicePixelRatio || 1, maxDpr));
}

function invalidateGlassNodeCache() {
  state.cachedGlassNodes = null;
}

function revealGlassCanvasWhenReady() {
  state.backdropReady = true;
  if (glass) {
    layoutDirty = false;
    syncGlassElementsAndRender();
  }
  document.getElementById('lg-canvas')?.classList.add('is-ready');
}

// Active per-element Apple Liquid Glass springs keyed by unique DOM key (e.g. "card_12", "sub_全部")
const surfaceSprings = new Map();
const reduceMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
let surfaceUid = 0;

let glass = null;
let paperCtrl = null;
let rafId = 0;
let lastFrameNow = 0;
let layoutDirty = true;
let toastTimer = 0;
let clockTimer = 0;
let lastClockKey = '';
let lastClockSyncAt = 0;

/* ============================================================================
   UTILITIES
   ============================================================================ */
function hexToRgb(hex) {
  const clean = (hex || '#6366F1').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, duration = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-open');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-open'), duration);
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function isFaviconProxyUrl(src) {
  return !src || String(src).includes('/_favicon/');
}

function getFaviconUrl(pageUrl) {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
    const url = new URL(chrome.runtime.getURL('/_favicon/'));
    url.searchParams.set('pageUrl', pageUrl);
    url.searchParams.set('size', '64');
    return url.toString();
  }
  return null;
}

// Clean vector fallback icon for brand-new manually added bookmarks if favicon is unavailable (never a plain letter)
function makeFallbackGlobeSvg(hex) {
  const safe = encodeURIComponent(hex || '#6366F1');
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${hex || '#6366F1'}"/><g fill="none" stroke="#fff" stroke-width="2.8"><circle cx="32" cy="32" r="16"/><path d="M16 32h32M32 16a22 22 0 0 1 0 32M32 16a22 22 0 0 0 0 32"/></g></svg>`
  )}`;
}

function getClickCount(id) {
  return state.clicks[id]?.count || 0;
}

function getClickLastAt(id) {
  return state.clicks[id]?.lastAt || 0;
}

function recordClick(id) {
  const prev = state.clicks[id] || { count: 0, lastAt: 0 };
  state.clicks[id] = { count: prev.count + 1, lastAt: Date.now() };
  saveJSON(STORAGE_KEYS.CLICKS, state.clicks);
}

/* ============================================================================
   INDEXEDDB CUSTOM WALLPAPER STORE (Supports 4K/8K local anime images offline)
   ============================================================================ */
function openWallpaperDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAllWallpapers() {
  try {
    const db = await openWallpaperDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbPutWallpaper(record) {
  const db = await openWallpaperDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDeleteWallpaper(id) {
  const db = await openWallpaperDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function captureBootWallpaperSnapshot(source, isDark) {
  try {
    const sw = source?.naturalWidth || source?.videoWidth || source?.width || 0;
    const sh = source?.naturalHeight || source?.videoHeight || source?.height || 0;
    if (!sw || !sh) return;
    const tw = 160;
    const th = 90;
    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const scale = Math.max(tw / sw, th / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, (tw - dw) / 2, (th - dh) / 2, dw, dh);
    if (state.prefs.wallpaperDim > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(state.prefs.wallpaperDim / 100).toFixed(2)})`;
      ctx.fillRect(0, 0, tw, th);
    }
    const d = ctx.getImageData(0, 0, tw, th).data;
    let r = 0, g = 0, b = 0;
    const count = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]; g += d[i + 1]; b += d[i + 2];
    }
    const bgColor = rgbToHex(r / count, g / count, b / count);
    const snapshot = c.toDataURL('image/jpeg', 0.66);
    localStorage.setItem(STORAGE_KEYS.BOOT_BG, JSON.stringify({ bgColor, isDark: Boolean(isDark), snapshot }));
    document.documentElement.style.backgroundColor = bgColor;
    document.documentElement.style.backgroundImage = `url("${snapshot}")`;
  } catch {}
}

function sampleCanvasDarkness(source) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 32;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, 48, 32);
  const d = ctx.getImageData(0, 0, 48, 32).data;
  let lum = 0;
  for (let i = 0; i < d.length; i += 4) {
    lum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  }
  return (lum / (d.length / 4)) < 134;
}

function sampleImageDarkness(img) {
  return sampleCanvasDarkness(img);
}

async function extractVideoMetadata(url) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('视频解码超时')), 12000);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('浏览器无法解码此视频格式，建议使用 H.264 MP4 或 WebM'));
    }, { once: true });
    video.load();
  });

  // Seek slightly past 0s to avoid pure-black fade-in frames as gallery poster
  if (Number.isFinite(video.duration) && video.duration > 0.4) {
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1200);
      video.addEventListener('seeked', () => { clearTimeout(t); resolve(); }, { once: true });
      try {
        video.currentTime = Math.min(0.3, video.duration * 0.15);
      } catch {
        clearTimeout(t);
        resolve();
      }
    });
  }

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;
  const tw = 320;
  const th = 180;
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  const scale = Math.max(tw / vw, th / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  ctx.drawImage(video, (tw - dw) / 2, (th - dh) / 2, dw, dh);

  const isDark = sampleCanvasDarkness(canvas);
  const thumbBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.84));

  video.pause();
  video.removeAttribute('src');
  video.load();
  return { isDark, thumbBlob, width: vw, height: vh };
}

/**
 * Pure neutral monochrome studio backdrop when user hasn't picked a wallpaper yet.
 * Zero artificial green/colored tint — purely clean light or dark neutral studio lighting
 * with soft subtle tonal geometry so real WebGL2 glass refraction stays visibly crisp.
 */
function buildNeutralBackdropCanvas(isDark) {
  const w = 1600;
  const h = 900;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  if (isDark) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#121316');
    bg.addColorStop(0.5, '#17191D');
    bg.addColorStop(1, '#0E0F12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const soft = [
      [w * 0.22, h * 0.18, 520, 'rgba(255,255,255,0.065)'],
      [w * 0.78, h * 0.28, 580, 'rgba(255,255,255,0.05)'],
      [w * 0.50, h * 0.84, 620, 'rgba(255,255,255,0.045)'],
    ];
    for (const [cx, cy, r, col] of soft) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle monochrome architectural grid lines so edge refraction is unmistakable
    ctx.strokeStyle = 'rgba(255,255,255,0.032)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 120) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 120) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#F3F4F6');
    bg.addColorStop(0.5, '#ECEEF2');
    bg.addColorStop(1, '#E5E7EC');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const soft = [
      [w * 0.20, h * 0.16, 560, 'rgba(255,255,255,0.85)'],
      [w * 0.82, h * 0.24, 520, 'rgba(255,255,255,0.70)'],
      [w * 0.48, h * 0.88, 640, 'rgba(203,213,225,0.42)'],
    ];
    for (const [cx, cy, r, col] of soft) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.strokeStyle = 'rgba(15,23,42,0.038)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 120) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 120) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  }
  return c;
}

function applyDimToImage(img, dimPercent) {
  if (!dimPercent || dimPercent <= 0) return img;
  const maxDim = 2560;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  ctx.fillStyle = `rgba(0, 0, 0, ${(dimPercent / 100).toFixed(2)})`;
  ctx.fillRect(0, 0, w, h);
  return c;
}

/* ============================================================================
   WEBGL2 APPLE LIQUID GLASS ENGINE BRIDGE
   ============================================================================ */
function isDarkToneActive() {
  if (state.prefs.tone === 'dark') return true;
  if (state.prefs.tone === 'light') return false;
  return state.detectedDark;
}

function getMaterialFromPrefs() {
  const f = state.prefs.frost / 100; // 0 = Clear, 1 = Frosted/Tinted (iOS 27 continuous slider)
  return {
    refraction: Number(state.prefs.refraction),
    edgeReach: 0.14 + (1 - f) * 0.04,
    edgeWidth: 0.21,
    dispersion: Number(state.prefs.dispersion) / 10,
    frost: Number((0.02 + f * 0.44).toFixed(3)),
    backdropBlur: Number((f * 10).toFixed(1)),
    body: 0.72,
    absorption: 0.52,
    tint: Number((0.06 + f * 0.70).toFixed(3)),
    rim: 0.26 + f * 0.10,
    reflection: 0.34,
    highlight: 0.36 + f * 0.08,
    lightAngle: 136,
    echo: 0.28,
    hairline: 0.94,
    hairWidth: 0.54,
    roundness: 0.48,
  };
}

function initWebGLGlass() {
  const canvas = document.getElementById('lg-canvas');
  if (!LiquidGlassWebGLV2.isSupported()) {
    document.body.classList.add('lg-fallback');
    return;
  }
  try {
    document.body.classList.remove('lg-fallback');
    glass = new LiquidGlassWebGLV2(canvas, {
      compositeMode: 'replace',
      autoResize: false,
      autoStart: false,
      preserveDrawingBuffer: false,
      material: getMaterialFromPrefs(),
    });
  } catch (err) {
    console.error('[LiquidGlass] WebGL2 init failed, falling back to CSS:', err);
    glass = null;
    document.body.classList.add('lg-fallback');
  }
}

function stopActiveLiveMedia() {
  if (state.activeVideoEl) {
    try {
      state.activeVideoEl.pause();
      state.activeVideoEl.removeAttribute('src');
      state.activeVideoEl.load();
    } catch {}
    state.activeVideoEl = null;
  }
  state.activeVideoWpId = null;
  state.activeLiveImgEl = null;
  const host = document.getElementById('live-media-host');
  if (host) {
    host.classList.remove('fallback-video-bg');
    host.innerHTML = '';
  }
  if (paperCtrl) {
    paperCtrl.dispose();
  }
  const paperHost = document.getElementById('paper-shader-host');
  if (paperHost) {
    paperHost.style.opacity = '';
    paperHost.style.zIndex = '';
  }
  updateVideoControlUI();
}

function updateVideoControlUI() {
  const row = document.getElementById('video-ctrl-row');
  const btn = document.getElementById('btn-toggle-video');
  const speedRow = document.getElementById('shader-speed-row');
  const hasVideo = Boolean(state.activeVideoEl);
  const hasAnimatedShader = Boolean(paperCtrl?.preset?.animated);
  const hasLive = hasVideo || hasAnimatedShader;
  if (row && btn) {
    row.classList.toggle('hidden', !hasLive);
    if (hasLive) {
      btn.textContent = state.prefs.videoPaused ? '继续动态壁纸' : '暂停动态壁纸';
    }
  }
  if (speedRow) {
    speedRow.classList.toggle('hidden', !hasAnimatedShader);
  }
}

function ensureDimCanvasForLive(sourceW, sourceH) {
  const maxW = 1920;
  const scale = Math.min(1, maxW / Math.max(1, sourceW));
  const w = Math.max(2, Math.round(sourceW * scale));
  const h = Math.max(2, Math.round(sourceH * scale));
  if (!state.videoDimCanvas) state.videoDimCanvas = document.createElement('canvas');
  if (state.videoDimCanvas.width !== w || state.videoDimCanvas.height !== h) {
    state.videoDimCanvas.width = w;
    state.videoDimCanvas.height = h;
  }
  return state.videoDimCanvas;
}

function drawDimmedLiveFrame(mediaSource, sourceW, sourceH) {
  if (!sourceW || !sourceH) return null;
  const canvas = ensureDimCanvasForLive(sourceW, sourceH);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mediaSource, 0, 0, canvas.width, canvas.height);
  if (state.prefs.wallpaperDim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(state.prefs.wallpaperDim / 100).toFixed(2)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function hasActiveLiveBackdrop() {
  if (document.hidden || state.prefs.videoPaused) return false;
  if (getPerfProfile().pauseOnBlur && state.windowBlurred) return false;
  if (paperCtrl?.isAnimated && paperCtrl.canvas) return true;
  if (state.activeVideoEl) {
    return !state.activeVideoEl.paused && !state.activeVideoEl.ended && state.activeVideoEl.readyState >= 2;
  }
  return Boolean(state.activeLiveImgEl);
}

async function applyActiveWallpaper(options = {}) {
  const wpId = state.prefs.activeWallpaperId;
  const isPaperWp = isPaperWallpaperId(wpId);
  const activeWp = !isPaperWp ? state.wallpapers.find(w => w.id === wpId) : null;
  const isVideoWp = Boolean(activeWp && (activeWp.kind === 'video' || activeWp.mime?.startsWith('video/')));
  const isGifWp = Boolean(activeWp && (activeWp.kind === 'gif' || activeWp.mime === 'image/gif'));

  // Fast path 1: keep running Paper Shader intact when only dim slider changed
  if (options.dimOnly && isPaperWp && paperCtrl?.preset?.id === wpId && paperCtrl.canvas) {
    const rawDark = paperCtrl.preset.isDark;
    state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
    applyBodyClasses();
    if (glass) {
      const updateMode = paperCtrl.preset.animated ? 'live' : 'static';
      if (state.prefs.wallpaperDim > 0) {
        const dimCanvas = drawDimmedLiveFrame(paperCtrl.canvas, paperCtrl.canvas.width, paperCtrl.canvas.height);
        if (dimCanvas) {
          glass.setBackdrop(dimCanvas, { update: updateMode, scale: 1, autoStart: false, shouldRender: false });
        }
      } else {
        glass.setBackdrop(paperCtrl.canvas, { update: updateMode, scale: 1, autoStart: false, shouldRender: false });
      }
      glass.markBackdropDirty();
    }
    requestGlassSync();
    return;
  }

  // Fast path 2: keep existing video playing seamlessly when only dim slider changed
  if (options.dimOnly && isVideoWp && state.activeVideoEl && state.activeVideoWpId === activeWp.id) {
    const rawDark = activeWp.isDark ?? true;
    state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
    applyBodyClasses();
    if (glass) {
      if (state.prefs.wallpaperDim > 0) {
        const dimCanvas = drawDimmedLiveFrame(
          state.activeVideoEl,
          state.activeVideoEl.videoWidth,
          state.activeVideoEl.videoHeight,
        );
        if (dimCanvas) {
          glass.setBackdrop(dimCanvas, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
        }
      } else {
        glass.setBackdrop(state.activeVideoEl, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
      }
      glass.markBackdropDirty();
    }
    requestGlassSync();
    return;
  }

  stopActiveLiveMedia();

  if (isPaperWp && paperCtrl) {
    const res = await paperCtrl.activate(wpId, {
      speedMultiplier: (state.prefs.shaderSpeed || 10) / 10,
      paused: state.prefs.videoPaused,
      maxPixels: getPerfProfile().maxShaderPixels,
    });
    if (res && res.canvas) {
      let rawDark = res.preset.isDark;
      try {
        rawDark = sampleCanvasDarkness(res.canvas);
      } catch {}
      state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
      applyBodyClasses();
      updateVideoControlUI();

      if (glass) {
        glass.setMaterial(getMaterialFromPrefs(), false);
        const updateMode = res.preset.animated ? 'live' : 'static';
        if (state.prefs.wallpaperDim > 0) {
          const dimCanvas = drawDimmedLiveFrame(res.canvas, res.canvas.width, res.canvas.height);
          glass.setBackdrop(dimCanvas, { update: updateMode, scale: 1, autoStart: false, shouldRender: false });
        } else {
          // Zero-copy WebGL2 canvas -> WebGL2 Liquid Glass GPU live refraction
          glass.setBackdrop(res.canvas, { update: updateMode, scale: 1, autoStart: false, shouldRender: false });
        }
        glass.markBackdropDirty();
      } else {
        const paperHost = document.getElementById('paper-shader-host');
        if (paperHost) {
          paperHost.style.opacity = '1';
          paperHost.style.zIndex = '0';
        }
      }
      revealGlassCanvasWhenReady();
      captureBootWallpaperSnapshot(res.canvas, isDarkToneActive());
      setTimeout(() => {
        if (paperCtrl?.canvas && paperCtrl?.preset?.id === wpId) {
          captureBootWallpaperSnapshot(paperCtrl.canvas, isDarkToneActive());
        }
      }, 360);
      requestGlassSync();
      return;
    }
  }

  if (isVideoWp) {
    const host = document.getElementById('live-media-host');
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = activeWp.url;
    host.appendChild(video);

    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 4000);
      const ready = () => { clearTimeout(timer); resolve(); };
      if (video.readyState >= 2) { ready(); return; }
      video.addEventListener('loadeddata', ready, { once: true });
      video.addEventListener('canplay', ready, { once: true });
      video.addEventListener('error', ready, { once: true });
      video.load();
    });

    state.activeVideoEl = video;
    state.activeVideoWpId = activeWp.id;
    const rawDark = activeWp.isDark ?? (video.videoWidth > 0 ? sampleCanvasDarkness(video) : true);
    state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
    applyBodyClasses();
    updateVideoControlUI();

    if (!state.prefs.videoPaused && !document.hidden) {
      try { await video.play(); } catch {}
    }

    if (glass) {
      glass.setMaterial(getMaterialFromPrefs(), false);
      if (state.prefs.wallpaperDim > 0 && video.videoWidth > 0) {
        const dimCanvas = drawDimmedLiveFrame(video, video.videoWidth, video.videoHeight);
        glass.setBackdrop(dimCanvas, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
      } else {
        // Direct GPU-to-GPU zero-copy ANGLE/D3D11 video upload on Windows Chrome
        glass.setBackdrop(video, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
      }
      glass.markBackdropDirty();
    } else {
      document.body.style.backgroundImage = 'none';
      host.classList.add('fallback-video-bg');
    }
    if (video.videoWidth > 0) captureBootWallpaperSnapshot(video, isDarkToneActive());
  } else if (isGifWp) {
    const host = document.getElementById('live-media-host');
    const img = document.createElement('img');
    img.src = activeWp.url;
    host.appendChild(img);
    await new Promise((resolve, reject) => {
      if (img.complete && img.naturalWidth > 0) { resolve(); return; }
      img.onload = resolve;
      img.onerror = reject;
    });
    state.activeLiveImgEl = img;
    const rawDark = activeWp.isDark ?? sampleImageDarkness(img);
    state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
    applyBodyClasses();
    if (glass) {
      glass.setMaterial(getMaterialFromPrefs(), false);
      if (state.prefs.wallpaperDim > 0) {
        const dimCanvas = drawDimmedLiveFrame(img, img.naturalWidth, img.naturalHeight);
        glass.setBackdrop(dimCanvas, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
      } else {
        glass.setBackdrop(img, { update: 'live', scale: 1, autoStart: false, shouldRender: false });
      }
      glass.markBackdropDirty();
    } else {
      document.body.style.backgroundImage = `url('${activeWp.url}')`;
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center center';
      document.body.style.backgroundRepeat = 'no-repeat';
      document.body.style.backgroundAttachment = 'fixed';
    }
    captureBootWallpaperSnapshot(img, isDarkToneActive());
  } else if (activeWp) {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = activeWp.url;
    });
    const rawDark = activeWp.isDark ?? sampleImageDarkness(img);
    state.detectedDark = rawDark || state.prefs.wallpaperDim >= 26;
    applyBodyClasses();
    const source = applyDimToImage(img, state.prefs.wallpaperDim);
    if (glass) {
      glass.setMaterial(getMaterialFromPrefs(), false);
      glass.setBackdrop(source, { update: 'static', scale: 1, autoStart: false, shouldRender: false });
      glass.markBackdropDirty();
    } else {
      document.body.style.backgroundImage = `url('${activeWp.url}')`;
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center center';
      document.body.style.backgroundRepeat = 'no-repeat';
      document.body.style.backgroundAttachment = 'fixed';
    }
    captureBootWallpaperSnapshot(source, isDarkToneActive());
  } else {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    state.detectedDark = state.prefs.tone === 'dark' ? true : (state.prefs.tone === 'light' ? false : prefersDark);
    applyBodyClasses();
    const neutralCanvas = buildNeutralBackdropCanvas(isDarkToneActive());
    if (glass) {
      glass.setMaterial(getMaterialFromPrefs(), false);
      glass.setBackdrop(neutralCanvas, { update: 'static', scale: 1, autoStart: false, shouldRender: false });
      glass.markBackdropDirty();
    } else {
      document.body.style.backgroundImage = 'none';
      document.body.style.backgroundColor = isDarkToneActive() ? '#121316' : '#ECEEF2';
    }
    captureBootWallpaperSnapshot(neutralCanvas, isDarkToneActive());
  }
  revealGlassCanvasWhenReady();
  requestGlassSync();
}

function getIpadCursorTheme(dark) {
  if (dark) {
    return {
      normalStyle: {
        width: '18px',
        height: '18px',
        radius: '50%',
        background: 'rgba(255, 255, 255, 0.24)',
        border: '1px solid rgba(255, 255, 255, 0.36)',
        backdropBlur: '0px',
        backdropSaturate: '130%',
      },
      blockStyle: {
        background: 'rgba(255, 255, 255, 0.14)',
        border: '1px solid rgba(255, 255, 255, 0.24)',
        backdropBlur: '0px',
        backdropSaturate: '115%',
        radius: 'auto',
      },
      textStyle: {
        background: 'rgba(255, 255, 255, 0.78)',
        width: '3px',
        height: '1.2em',
        radius: '999px',
      },
      mouseDownStyle: {
        background: 'rgba(255, 255, 255, 0.38)',
        scale: 0.80,
      },
    };
  }
  return {
    normalStyle: {
      width: '18px',
      height: '18px',
      radius: '50%',
      background: 'rgba(15, 23, 42, 0.18)',
      border: '1px solid rgba(255, 255, 255, 0.65)',
      backdropBlur: '0px',
      backdropSaturate: '130%',
    },
    blockStyle: {
      background: 'rgba(15, 23, 42, 0.08)',
      border: '1px solid rgba(255, 255, 255, 0.55)',
      backdropBlur: '0px',
      backdropSaturate: '115%',
      radius: 'auto',
    },
    textStyle: {
      background: 'rgba(15, 23, 42, 0.65)',
      width: '3px',
      height: '1.2em',
      radius: '999px',
    },
    mouseDownStyle: {
      background: 'rgba(15, 23, 42, 0.28)',
      scale: 0.80,
    },
  };
}

function syncIpadCursor() {
  if (state.prefs.ipadCursor) {
    const theme = getIpadCursorTheme(isDarkToneActive());
    initCursor({
      adsorptionStrength: 6,
      blockPadding: 3,
      enableLighting: false,
      enableMouseDownEffect: true,
      onBlockMove: () => requestGlassSync(),
      ...theme,
    });
    updateConfig(theme);
    updateCursor();
  } else {
    disposeCursor();
  }
}

function refreshIpadCursorTargets() {
  if (state.prefs.ipadCursor) {
    updateCursor();
  }
}

function applyClockAppearance() {
  const style = state.prefs.clockStyle || 'classic';
  const mat = state.prefs.clockMaterial || 'glass';
  const weight = Number(state.prefs.clockWeight || 700);
  const alpha = Math.max(0.3, Math.min(1, Number(state.prefs.clockGlassOpacity ?? 76) / 100));
  const zenPct = Math.max(60, Math.min(180, Number(state.prefs.zenClockScale ?? 100)));
  const isHero = state.prefs.clockLayout === 'hero';

  document.documentElement.style.setProperty('--clock-weight', String(weight));
  document.documentElement.style.setProperty('--clock-glass-alpha', alpha.toFixed(2));
  document.documentElement.style.setProperty('--zen-scale', (zenPct / 100).toFixed(2));
  document.body.classList.toggle('clock-layout-hero', isHero);
  document.body.classList.toggle('zen-mode', state.zenMode);

  const zenValBtn = document.getElementById('btn-zen-zoom-reset');
  if (zenValBtn) zenValBtn.textContent = `${zenPct}%`;

  const heroWrap = document.getElementById('hero-clock-wrap');
  if (heroWrap) {
    heroWrap.classList.toggle('hidden', !isHero && !state.zenMode);
  }

  for (const id of ['clock-time', 'hero-clock-time']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.remove(
      'clock-style-classic', 'clock-style-tall', 'clock-style-thin', 'clock-style-editorial',
      'clock-mat-glass', 'clock-mat-solid',
    );
    el.classList.add(`clock-style-${style}`, `clock-mat-${mat}`);
  }

  lastClockKey = '';
  updateClock();
}

function awakeZenControlsBriefly() {
  const bar = document.getElementById('zen-controls');
  if (!bar) return;
  bar.classList.add('is-awake');
  clearTimeout(state.zenControlsTimer);
  state.zenControlsTimer = setTimeout(() => bar.classList.remove('is-awake'), 1600);
}

function setZenScale(nextPct, awakeBar = false) {
  const clamped = Math.max(60, Math.min(180, Math.round(Number(nextPct) / 5) * 5));
  state.prefs.zenClockScale = clamped;
  saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  applyClockAppearance();
  const slider = document.getElementById('slider-zen-scale');
  if (slider) {
    slider.value = clamped;
    updateRangeFill(slider);
  }
  const out = document.getElementById('val-zen-scale');
  if (out) out.textContent = `${clamped}%`;
  if (awakeBar) awakeZenControlsBriefly();
}

function setZenMode(active) {
  const next = Boolean(active);
  if (state.zenMode === next) return;
  if (next) {
    closeSettings();
    closeEditModal();
    closeContextMenu();
    closeNotes();
  }
  state.zenMode = next;
  applyClockAppearance();
  resetCursor();
  requestGlassSync();
  if (!next) {
    state.suppressBlankClickUntil = Date.now() + 220;
    setTimeout(() => {
      syncCategoryLensTarget(false);
      requestGlassSync();
    }, 340);
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  } else {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
}

function syncFullscreenUI() {
  const isFs = Boolean(document.fullscreenElement);
  document.getElementById('icon-fs-enter')?.classList.toggle('hidden', isFs);
  document.getElementById('icon-fs-exit')?.classList.toggle('hidden', !isFs);
  const lbl = document.getElementById('label-fullscreen');
  if (lbl) lbl.textContent = isFs ? '退出' : '全屏';
  const zenFs = document.getElementById('btn-zen-fullscreen');
  if (zenFs) zenFs.textContent = isFs ? '退出全屏' : '全屏';
  requestGlassSync();
}

async function pickRandomWallpaper() {
  const pool = [
    ...getPaperPresets().map(p => ({ id: p.id, label: `${p.engineCn} · ${p.presetName}` })),
    ...state.wallpapers.map(w => ({ id: w.id, label: w.name || '本地壁纸' })),
  ];
  if (!pool.length) return;
  const candidates = pool.filter(x => x.id !== state.prefs.activeWallpaperId);
  const pick = (candidates.length ? candidates : pool)[Math.floor(Math.random() * (candidates.length || pool.length))];
  state.prefs.activeWallpaperId = pick.id;
  state.prefs.videoPaused = false;
  saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  renderShaderGallery();
  renderWallpaperGallery();
  await applyActiveWallpaper();
  showToast(`已随机切换：${pick.label}`);
}

function applyBodyClasses() {
  const dark = isDarkToneActive();
  document.body.classList.toggle('tone-dark', dark);
  document.body.classList.toggle('tone-light', !dark);
  document.body.classList.toggle('density-compact', state.prefs.density === 'compact');
  document.body.classList.toggle('hide-counts', !state.prefs.showCounts);
  document.documentElement.style.setProperty('--brand-strength', (state.prefs.brandStrength / 100).toFixed(2));
  applyClockAppearance();
  if (state.prefs.ipadCursor) {
    updateConfig(getIpadCursorTheme(dark));
  }
}

function setSurfaceSpring(key, el, patch) {
  let entry = surfaceSprings.get(key);
  if (!entry) {
    entry = {
      el,
      hover: 0,
      hoverV: 0,
      hoverTarget: 0,
      press: 0,
      pressV: 0,
      pressTarget: 0,
    };
    surfaceSprings.set(key, entry);
  }
  entry.el = el;
  if ('hoverTarget' in patch) entry.hoverTarget = patch.hoverTarget;
  if ('pressTarget' in patch) entry.pressTarget = patch.pressTarget;
  requestGlassSync();
}

function pruneDetachedSprings() {
  for (const [key, entry] of surfaceSprings.entries()) {
    if (!entry.el || !entry.el.isConnected) {
      surfaceSprings.delete(key);
    }
  }
}

function requestGlassSync() {
  layoutDirty = true;
  if (!rafId && !document.hidden) {
    lastFrameNow = performance.now();
    rafId = requestAnimationFrame(tickGlass);
  }
}

function stepSpring(val, vel, target, stiffness, damping, dt, reduced) {
  if (reduced) return [target, 0];
  let nextV = vel + (target - val) * stiffness * dt;
  nextV *= Math.exp(-damping * dt);
  let nextVal = val + nextV * dt;
  // Apple Liquid Glass signature soft overshoot ("duang") clamped to 0..1.12
  nextVal = Math.max(0, Math.min(1.12, nextVal));
  if (Math.abs(target - nextVal) < 0.0025 && Math.abs(nextV) < 0.015) {
    return [target, 0];
  }
  return [nextVal, nextV];
}

function tickGlass(now) {
  rafId = 0;
  if (document.hidden) return;

  const ts = now || performance.now();
  const dt = Math.min(0.034, Math.max(0.001, (ts - (lastFrameNow || ts)) / 1000));
  lastFrameNow = ts;
  const reduced = Boolean(reduceMotionQuery?.matches);
  let keepRunning = false;

  // 1. Advance spring-physics Sliding Liquid Glass Category Lens + transit liquid swell
  if (state.lensAnimating) {
    const k = 380;
    const d = 28;
    state.lensVx += ((state.lensTargetX - state.lensX) * k - state.lensVx * d) * dt;
    state.lensVw += ((state.lensTargetW - state.lensW) * k - state.lensVw * d) * dt;
    state.lensX += state.lensVx * dt;
    state.lensW += state.lensVw * dt;

    const settled =
      Math.abs(state.lensTargetX - state.lensX) < 0.25 &&
      Math.abs(state.lensVx) < 0.8 &&
      Math.abs(state.lensTargetW - state.lensW) < 0.25 &&
      Math.abs(state.lensVw) < 0.8;

    if (settled) {
      state.lensX = state.lensTargetX;
      state.lensW = state.lensTargetW;
      state.lensVx = 0;
      state.lensVw = 0;
      state.lensAnimating = false;
      state.lensPulseTarget = 0;
    } else {
      keepRunning = true;
    }
    layoutDirty = true;
  }

  if (state.lensPulse > 0.002 || state.lensPulseTarget > 0 || Math.abs(state.lensPulseV) > 0.015) {
    const [pVal, pVel] = stepSpring(
      state.lensPulse, state.lensPulseV, state.lensPulseTarget,
      state.lensPulseTarget ? 480 : 320,
      state.lensPulseTarget ? 26 : 24,
      dt, reduced,
    );
    state.lensPulse = pVal;
    state.lensPulseV = pVel;
    if (state.lensPulseTarget > 0 && state.lensPulse > 0.72 && !state.lensAnimating) {
      state.lensPulseTarget = 0;
    }
    if (state.lensPulse !== state.lensPulseTarget || Math.abs(state.lensPulseV) > 0.015) {
      keepRunning = true;
    }
    layoutDirty = true;
  }

  // 2. Advance Apple Liquid Glass hover & press elastic springs for every active card / pill
  for (const [key, s] of surfaceSprings.entries()) {
    if (!s.el || !s.el.isConnected) {
      surfaceSprings.delete(key);
      continue;
    }
    const prevH = s.hover;
    const prevP = s.press;
    [s.hover, s.hoverV] = stepSpring(
      s.hover, s.hoverV, s.hoverTarget,
      s.hoverTarget ? 440 : 480,
      s.hoverTarget ? 26 : 30,
      dt, reduced,
    );
    [s.press, s.pressV] = stepSpring(
      s.press, s.pressV, s.pressTarget,
      s.pressTarget ? 520 : 540,
      s.pressTarget ? 28 : 31,
      dt, reduced,
    );

    const hMoving = s.hover !== s.hoverTarget || Math.abs(s.hoverV) > 0.015;
    const pMoving = s.press !== s.pressTarget || Math.abs(s.pressV) > 0.015;
    if (s.hover !== prevH || s.press !== prevP || hMoving || pMoving) {
      layoutDirty = true;
    }
    if (hMoving || pMoving) {
      keepRunning = true;
    } else if (s.hoverTarget === 0 && s.pressTarget === 0 && s.hover === 0 && s.press === 0) {
      s.el.style.transform = '';
      s.el.style.zIndex = '';
      s.el.dataset.lgScale = '1';
      surfaceSprings.delete(key);
      layoutDirty = true;
    }
  }

  // 3. Adaptive Frame-Paced Live Dynamic Wallpaper (Single unified RAF loop!)
  //    Full monitor refresh rate during interactive motion; smart ambient FPS cap at rest.
  const liveActive = hasActiveLiveBackdrop();
  const profile = getPerfProfile();
  const minLiveInterval = profile.ambientFps > 0 ? (1000 / profile.ambientFps) : 0;
  const elapsedLive = ts - (state.lastLiveRenderAt || 0);
  const shouldStepLive = liveActive && (minLiveInterval === 0 || elapsedLive >= minLiveInterval - 1.5);

  if (liveActive) {
    keepRunning = true;
    if (shouldStepLive) {
      const stepDtMs = Math.min(100, Math.max(4, state.lastLiveRenderAt ? elapsedLive : dt * 1000));
      state.lastLiveRenderAt = ts;
      if (paperCtrl?.isAnimated) {
        paperCtrl.step(stepDtMs, ts);
      }
      if (state.prefs.wallpaperDim > 0) {
        if (paperCtrl?.canvas) {
          drawDimmedLiveFrame(paperCtrl.canvas, paperCtrl.canvas.width, paperCtrl.canvas.height);
        } else if (state.activeVideoEl && state.activeVideoEl.videoWidth > 0) {
          drawDimmedLiveFrame(state.activeVideoEl, state.activeVideoEl.videoWidth, state.activeVideoEl.videoHeight);
        } else if (state.activeLiveImgEl && state.activeLiveImgEl.naturalWidth > 0) {
          drawDimmedLiveFrame(state.activeLiveImgEl, state.activeLiveImgEl.naturalWidth, state.activeLiveImgEl.naturalHeight);
        }
      }
    }
  }

  // 4. Render WebGL2 Liquid Glass (strictly gated on backdropReady so we NEVER paint a blank frame!)
  if (glass && state.backdropReady) {
    if (layoutDirty) {
      layoutDirty = false;
      syncGlassElementsAndRender();
    } else if (shouldStepLive) {
      glass.render({ dpr: getRenderDpr() });
    }
  }

  if (keepRunning && !document.hidden) {
    rafId = requestAnimationFrame(tickGlass);
  }
}

function syncGlassElementsAndRender() {
  if (!glass || !state.backdropReady) return;
  const dpr = getRenderDpr();
  if (state.zenMode) {
    glass.setElements([], false);
    glass.render({ force: true, dpr });
    return;
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const toneMode = state.prefs.tone === 'auto' ? 'auto' : state.prefs.tone;
  const f = state.prefs.frost / 100;
  const baseFrost = 0.02 + f * 0.44;
  const baseTint = 0.06 + f * 0.70;
  const compact = state.prefs.density === 'compact';
  const cardRadius = compact ? 19 : 24;

  if (!state.cachedGlassNodes) {
    state.cachedGlassNodes = Array.from(document.querySelectorAll('[data-lg-shape]'));
  }

  // PHASE 1 (READ ONLY): Batch all bounding-box reads cleanly to guarantee ZERO layout thrashing
  const readings = [];
  for (const el of state.cachedGlassNodes) {
    if (!el.isConnected || el.classList.contains('hidden')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    // Viewport culling: only render elements intersecting viewport (+90px margin)
    if (rect.bottom < -90 || rect.top > vh + 90 || rect.right < -90 || rect.left > vw + 90) continue;
    readings.push({ el, rect });
  }

  const catBar = document.getElementById('category-bar');
  const navHidden = document.getElementById('nav-controls')?.classList.contains('hidden');
  const barRect = (catBar && !navHidden) ? catBar.getBoundingClientRect() : null;
  const barScrollLeft = barRect ? catBar.scrollLeft : 0;

  // PHASE 2 (COMPUTE + WRITE ONLY): Defer style writes so no read ever follows a write
  const elements = [];
  const domWrites = [];
  let idx = 0;

  for (const { el, rect } of readings) {
    const prevDomScale = Number(el.dataset.lgScale || 1) || 1;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const restW = rect.width / prevDomScale;
    const restH = rect.height / prevDomScale;

    const shape = el.dataset.lgShape || 'rect';
    let layer = Number(el.dataset.lgLayer || 0);
    const role = el.dataset.lgRole || '';
    const lgKey = el.dataset.lgKey || '';
    const spring = lgKey ? surfaceSprings.get(lgKey) : null;

    let radius = shape === 'pill' ? restH * 0.5 : (role === 'card' ? cardRadius : 20);
    let tint = undefined;
    let frost = undefined;
    let pressure = 0;
    let pressureAxes = [0.76, 0.92];
    let gw = restW;
    let gh = restH;

    if (role === 'sub-active') {
      tint = Math.min(0.95, 0.28 + f * 0.50);
    }

    if (spring && (spring.hover > 0.001 || spring.press > 0.001)) {
      const hAmt = spring.hover;
      const pAmt = spring.press;
      const hOpt = Math.max(0, Math.min(1, hAmt));
      const pOpt = Math.max(0, Math.min(1, pAmt));
      const act = Math.min(1, hOpt * 0.58 + pOpt * 0.92);

      if (role === 'card') {
        const scaleX = 1 + hAmt * 0.032 + pAmt * 0.024;
        const scaleY = 1 + hAmt * 0.056 + pAmt * 0.040;
        gw = restW * scaleX;
        gh = restH * scaleY;
        radius = radius * ((scaleX + scaleY) * 0.5);

        const nextDomScale = 1 + hAmt * 0.026 + pAmt * 0.018;
        domWrites.push({ el, scale: nextDomScale.toFixed(4), z: act > 0.04 ? '4' : '' });
        if (act > 0.04) layer = 1;

        pressure = Math.min(1, hOpt * 0.44 + pOpt * 0.56);
        pressureAxes = [0.74, 0.92];
        frost = Math.max(0.015, baseFrost * (1 - act * 0.72));
        tint = baseTint >= 0.26
          ? Math.max(0.08, baseTint * (1 - act * 0.36))
          : Math.min(0.32, baseTint + hOpt * 0.05 + pOpt * 0.04);
      } else if (role === 'sub' || role === 'sub-active') {
        const scaleX = 1 + hAmt * 0.045 + pAmt * 0.04;
        const scaleY = 1 + hAmt * 0.085 + pAmt * 0.08;
        gw = restW * scaleX;
        gh = restH * scaleY;

        const nextDomScale = 1 + hAmt * 0.035 + pAmt * 0.03;
        domWrites.push({ el, scale: nextDomScale.toFixed(4), z: act > 0.04 ? '4' : '' });
        if (act > 0.04) layer = 1;

        pressure = Math.min(1, hOpt * 0.30 + pOpt * 0.65);
        pressureAxes = [0.72, 0.94];
        frost = Math.max(0.015, baseFrost * (1 - act * 0.72));
        const curTint = tint !== undefined ? tint : baseTint;
        tint = Math.max(0.06, curTint * (1 - act * 0.42));
      }
    } else if (prevDomScale !== 1) {
      domWrites.push({ el, scale: '1', z: '', reset: true });
    }

    elements.push({
      id: el.id || lgKey || `lg-${role}-${idx++}`,
      shape,
      x: cx - gw * 0.5,
      y: cy - gh * 0.5,
      w: gw,
      h: gh,
      radius,
      layer,
      tintTone: toneMode,
      ...(tint !== undefined ? { tint } : {}),
      ...(frost !== undefined ? { frost } : {}),
      ...(pressure > 0.002 ? { pressure, pressureAxes } : {}),
    });
  }

  for (const w of domWrites) {
    w.el.dataset.lgScale = w.scale;
    w.el.style.transform = w.reset ? '' : `scale(${w.scale})`;
    w.el.style.zIndex = w.z;
  }

  // Layer-1 Sliding Liquid Glass Lens Capsule over active category tab (iOS 26/27 Tab Bar lens)
  if (barRect && barRect.bottom > -40 && barRect.top < vh + 40 && state.lensW > 8) {
    const lensLeft = barRect.left + state.lensX - barScrollLeft;
    if (lensLeft + state.lensW > barRect.left && lensLeft < barRect.right) {
      const pulse = Math.max(0, Math.min(1, state.lensPulse));
      const baseW = state.lensW;
      const baseH = Math.max(32, barRect.height - 12);
      const lw = baseW * (1 + pulse * 0.075);
      const lh = baseH + pulse * 10;
      const lx = lensLeft - (lw - baseW) * 0.5;
      const ly = barRect.top + 6 - (lh - baseH) * 0.5;
      const restLensTint = Math.min(0.92, 0.24 + f * 0.42);
      const restLensFrost = Math.max(0.02, f * 0.22);

      elements.push({
        id: 'cat-active-lens',
        shape: 'pill',
        x: lx,
        y: ly,
        w: lw,
        h: lh,
        layer: 1,
        tintTone: toneMode,
        tint: restLensTint * (1 - pulse * 0.72),
        frost: Math.max(0.012, restLensFrost * (1 - pulse * 0.85)),
        ...(pulse > 0.005 ? { pressure: pulse * 0.78, pressureAxes: [0.68, 0.90] } : {}),
      });
    }
  }

  glass.setElements(elements, false);
  glass.render({ force: true, dpr });
}

/* ============================================================================
   CLOCK & STATS (Drift-free 1-second sync + instant tab/prerender/focus wakeup)
   ============================================================================ */
function updateClock() {
  const now = new Date();
  lastClockSyncAt = Date.now();
  const use24h = state.prefs.clock24h !== false;
  const showSec = Boolean(state.prefs.clockSeconds);
  const rawH = now.getHours();
  const hh = use24h ? String(rawH).padStart(2, '0') : String(rawH % 12 || 12);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${hh}:${mm}:${showSec ? ss : ''}:${use24h ? '24' : '12'}`;
  if (key === lastClockKey) return;
  lastClockKey = key;

  const formattedTime = showSec ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const formattedDate = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]}`;

  const timeEl = document.getElementById('clock-time');
  const heroTimeEl = document.getElementById('hero-clock-time');
  const dateEl = document.getElementById('clock-date');
  const heroDateEl = document.getElementById('hero-clock-date');
  if (timeEl) timeEl.textContent = formattedTime;
  if (heroTimeEl) heroTimeEl.textContent = formattedTime;
  if (dateEl) dateEl.textContent = formattedDate;
  if (heroDateEl) heroDateEl.textContent = formattedDate;
}

function scheduleNextClockTick() {
  clearTimeout(clockTimer);
  const msToNextSecond = 1000 - (Date.now() % 1000) + 16;
  clockTimer = setTimeout(() => {
    updateClock();
    scheduleNextClockTick();
  }, msToNextSecond);
}

function startPreciseClock() {
  updateClock();
  scheduleNextClockTick();

  const syncClockImmediately = () => {
    if (!document.hidden) {
      updateClock();
      scheduleNextClockTick();
    }
  };
  document.addEventListener('visibilitychange', syncClockImmediately);
  document.addEventListener('prerenderingchange', syncClockImmediately);
  window.addEventListener('focus', syncClockImmediately);
  window.addEventListener('pageshow', syncClockImmediately);
  window.addEventListener('pointermove', () => {
    if (Date.now() - lastClockSyncAt > 1500) updateClock();
  }, { passive: true });
}

/* ============================================================================
   DATA QUERIES & RENDERING
   ============================================================================ */
function setFreqCount(val) {
  const clamped = Math.max(0, Math.min(36, Math.round(Number(val) || 0)));
  state.prefs.freqCount = clamped;
  saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  const slider = document.getElementById('slider-freq-count');
  if (slider) {
    slider.value = clamped;
    updateRangeFill(slider);
  }
  const input = document.getElementById('input-freq-count');
  if (input) input.value = String(clamped);
  renderFrequent();
}

function togglePinBookmark(bmId) {
  const bm = state.bookmarks.find(b => b.id === bmId);
  if (!bm) return;
  bm.pinned = !bm.pinned;
  bm.pinnedAt = bm.pinned ? Date.now() : 0;
  persistBookmarks();
  if (bm.pinned && state.prefs.freqCount === 0) {
    setFreqCount(6);
  } else {
    renderFrequent();
  }
  renderMainGrid(false);
  showToast(bm.pinned ? `已置顶「${bm.title}」到常用高频` : `已取消「${bm.title}」高频置顶`);
}

function getFrequentBookmarks() {
  const limit = Number(state.prefs.freqCount ?? 12);
  if (limit <= 0) return [];
  const sorted = state.bookmarks.filter(b => b.pinned || b.cat !== EXPIRED_CATEGORY_ID).sort((a, b) => {
    const pa = a.pinned ? 1 : 0;
    const pb = b.pinned ? 1 : 0;
    if (pb !== pa) return pb - pa;
    if (pa && pb) {
      const pta = a.pinnedAt || 0;
      const ptb = b.pinnedAt || 0;
      if (ptb !== pta) return ptb - pta;
    }
    const ca = getClickCount(a.id);
    const cb = getClickCount(b.id);
    if (cb !== ca) return cb - ca;
    const la = getClickLastAt(a.id);
    const lb = getClickLastAt(b.id);
    if (lb !== la) return lb - la;
    const sa = a.starterRank ?? 9999;
    const sb = b.starterRank ?? 9999;
    return sa - sb;
  });
  const pinnedCount = sorted.filter(b => b.pinned).length;
  return sorted.slice(0, Math.max(limit, pinnedCount));
}

function createBookmarkCardEl(bm, revealIndex = -1) {
  const a = document.createElement('a');
  const lgKey = `card_${++surfaceUid}`;
  a.className = 'bm-card';
  if (bm.pinned) a.classList.add('is-pinned');
  if (revealIndex >= 0) {
    a.classList.add('reveal');
    a.style.setProperty('--reveal-delay', `${Math.min(revealIndex * 12, 156)}ms`);
    a.addEventListener('animationend', () => a.classList.remove('reveal'), { once: true });
  }
  a.href = bm.url;
  a.dataset.lgShape = 'rect';
  a.dataset.lgRole = 'card';
  a.dataset.lgKey = lgKey;
  a.dataset.lgScale = '1';
  a.dataset.bmId = bm.id;
  // iPadOS magnetic cursor hugs the card contour with a crisp glass hairline (zero gray/white fill)
  a.dataset.cursor = 'block';
  a.dataset.cursorStrength = '2';
  a.dataset.cursorStyle = 'background: transparent; border: 1.5px solid var(--cursor-card-ring); backdropBlur: 0px';

  const hex = bm.color || '#6366F1';
  const rgb = hexToRgb(hex);
  a.style.setProperty('--bm-hex', hex);
  a.style.setProperty('--bm-rgb', rgb);

  const count = getClickCount(bm.id);
  const isCustomSvg = Boolean(bm.iconIsCustomSvg);
  const iconSrc = bm.icon || getFaviconUrl(bm.url) || makeFallbackGlobeSvg(hex);
  const pinHtml = bm.pinned
    ? `<span class="bm-pin-badge" title="已置顶高频（长按可取消）"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 3l5 5-2 2-2.5-.5L13 13l1.5 5-1.5 1.5-4-4-4.5 4.5-1.5-1.5L7.5 14l-4-4L5 8.5 10 10l3.5-3.5L13 4l3-1z"/></svg></span>`
    : '';

  a.innerHTML = `
    <span class="bm-brand-glow" aria-hidden="true"></span>
    <span class="bm-ribbon" aria-hidden="true"></span>
    <span class="bm-hold-bar" aria-hidden="true"></span>
    <span class="bm-icon-box ${isCustomSvg ? 'is-custom-svg' : ''}">
      <img class="bm-favicon" src="${escapeHtml(iconSrc)}" alt="" decoding="async" loading="lazy" />
    </span>
    <span class="bm-info">
      <span class="bm-title-row">
        <span class="bm-title">${escapeHtml(bm.title)}</span>
        <span class="bm-badges">${pinHtml}${count > 0 ? `<span class="bm-count">${count}</span>` : ''}</span>
      </span>
      <span class="bm-desc">${escapeHtml(bm.desc || '')}</span>
    </span>
  `;

  // Guaranteed real/vector icon fallback chain + live upgrade when Chrome /_favicon/ returns its default gray globe
  const imgEl = a.querySelector('.bm-favicon');
  const iconBox = a.querySelector('.bm-icon-box');
  imgEl.addEventListener('load', async () => {
    if (!isFaviconProxyUrl(bm.icon) || imgEl.dataset.fallbackStage === '2') return;
    if (Date.now() - (bm.iconProbeAt || 0) < 86400000) return;
    if (await isChromeDefaultGlobeImage(imgEl)) {
      enqueueIconHydration(bm);
    }
  });
  imgEl.addEventListener('error', () => {
    if (imgEl.dataset.fallbackStage === '2') return;
    if (!imgEl.dataset.fallbackStage) {
      imgEl.dataset.fallbackStage = '1';
      const chromeFav = getFaviconUrl(bm.url);
      if (chromeFav && imgEl.src !== chromeFav) {
        imgEl.src = chromeFav;
        return;
      }
    }
    imgEl.dataset.fallbackStage = '2';
    iconBox.classList.add('is-custom-svg');
    imgEl.src = makeFallbackGlobeSvg(hex);
    if (Date.now() - (bm.iconProbeAt || 0) >= 86400000) {
      enqueueIconHydration(bm);
    }
  });

  // Long-press (0.52s) pin/unpin to Frequent + Apple iOS Liquid Glass elastic press physics
  let holdVisualTimer = 0;
  let holdTriggerTimer = 0;
  let holdStartX = 0;
  let holdStartY = 0;
  let holdTriggered = false;

  const cancelLongPress = () => {
    clearTimeout(holdVisualTimer);
    clearTimeout(holdTriggerTimer);
    holdVisualTimer = 0;
    holdTriggerTimer = 0;
    a.classList.remove('is-holding');
  };

  a.addEventListener('pointerenter', () => {
    setSurfaceSpring(lgKey, a, { hoverTarget: 1 });
  });
  a.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    setSurfaceSpring(lgKey, a, { hoverTarget: 1, pressTarget: 1 });
    if (e.button === 0) {
      holdStartX = e.clientX;
      holdStartY = e.clientY;
      holdTriggered = false;
      cancelLongPress();
      holdVisualTimer = setTimeout(() => {
        a.classList.add('is-holding');
      }, 110);
      holdTriggerTimer = setTimeout(() => {
        holdTriggered = true;
        cancelLongPress();
        setSurfaceSpring(lgKey, a, { pressTarget: 0 });
        state.suppressNextCardClickId = bm.id;
        state.suppressBlankClickUntil = Date.now() + 400;
        togglePinBookmark(bm.id);
      }, 540);
    }
  });
  a.addEventListener('pointermove', (e) => {
    if (!holdTriggerTimer) return;
    if (Math.hypot(e.clientX - holdStartX, e.clientY - holdStartY) > 9) {
      cancelLongPress();
    }
  });
  a.addEventListener('pointerup', () => {
    cancelLongPress();
    setSurfaceSpring(lgKey, a, { pressTarget: 0 });
  });
  a.addEventListener('pointerleave', () => {
    cancelLongPress();
    setSurfaceSpring(lgKey, a, { hoverTarget: 0, pressTarget: 0 });
  });
  a.addEventListener('pointercancel', () => {
    cancelLongPress();
    setSurfaceSpring(lgKey, a, { hoverTarget: 0, pressTarget: 0 });
  });

  // Auto click-frequency tracking (BOTH left-click AND middle-click!)
  a.addEventListener('click', (e) => {
    if (holdTriggered || state.suppressNextCardClickId === bm.id) {
      e.preventDefault();
      e.stopPropagation();
      holdTriggered = false;
      state.suppressNextCardClickId = null;
      return;
    }
    if (e.button !== 0) return;
    recordClick(bm.id);
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      renderFrequent();
      renderMainGrid(false);
    }
  });

  a.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    recordClick(bm.id);
    renderFrequent();
    renderMainGrid(false);
  });

  // Right-click context menu for easy mouse maintenance
  a.addEventListener('contextmenu', (e) => {
    cancelLongPress();
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY, bm.id);
  });

  return a;
}

function renderFrequent() {
  const sec = document.getElementById('frequent-section');
  const grid = document.getElementById('frequent-grid');
  const freqLimit = Number(state.prefs.freqCount ?? 12);
  if (state.searchQuery.trim() || freqLimit <= 0) {
    sec.classList.add('hidden');
    requestGlassSync();
    return;
  }
  sec.classList.remove('hidden');

  const totalClicks = Object.values(state.clicks).reduce((acc, v) => acc + (v.count || 0), 0);
  const pinnedCount = state.bookmarks.filter(b => b.pinned).length;
  const parts = [];
  if (pinnedCount > 0) parts.push(`已置顶 ${pinnedCount} 个`);
  if (totalClicks > 0) parts.push(`自动记录 ${totalClicks} 次点击`);
  else parts.push('自动统计左键/中键点击');
  parts.push('长按卡片可置顶');
  document.getElementById('freq-hint').textContent = parts.join(' · ');

  const frag = document.createDocumentFragment();
  for (const bm of getFrequentBookmarks()) {
    frag.appendChild(createBookmarkCardEl(bm));
  }
  grid.innerHTML = '';
  grid.appendChild(frag);
  invalidateGlassNodeCache();
  pruneDetachedSprings();
  refreshIpadCursorTargets();
  requestGlassSync();
}

function ensureCategoriesWithExpired(rawList, fallbackList = []) {
  const src = Array.isArray(rawList) && rawList.length ? rawList : fallbackList;
  const cleaned = [];
  const seen = new Set();
  for (const item of src) {
    if (!item || !item.id || !item.name) continue;
    const id = String(item.id).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    cleaned.push({
      id,
      name: String(item.name).trim(),
      accent: /^#[0-9a-fA-F]{6}$/.test(item.accent || '') ? item.accent : '#6366F1',
      ...(item.optional || id === EXPIRED_CATEGORY_ID ? { optional: true } : {}),
    });
  }
  if (!seen.has(EXPIRED_CATEGORY_ID)) {
    cleaned.push({ ...EXPIRED_CATEGORY_DEF });
  }
  return cleaned;
}

function getVisibleCategories(counts = null) {
  const map = counts || (() => {
    const c = {};
    for (const b of state.bookmarks) c[b.cat] = (c[b.cat] || 0) + 1;
    return c;
  })();
  return state.categories.filter(c => !c.optional || (map[c.id] || 0) > 0);
}

function renderCategoryBar(animateLens = false) {
  const wrap = document.getElementById('category-buttons');
  const counts = {};
  for (const b of state.bookmarks) counts[b.cat] = (counts[b.cat] || 0) + 1;
  const visibleCats = getVisibleCategories(counts);

  if (visibleCats.length && !visibleCats.some(c => c.id === state.prefs.activeCat)) {
    const fallback = visibleCats.find(c => (counts[c.id] || 0) > 0) || visibleCats[0];
    state.prefs.activeCat = fallback.id;
    state.activeSub = '全部';
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
  }

  wrap.innerHTML = visibleCats.map(c => {
    const active = c.id === state.prefs.activeCat;
    return `
      <button type="button" class="cat-btn ${active ? 'active' : ''}" data-cat="${c.id}" data-cursor="block" data-cursor-strength="5">
        <span class="cat-dot" style="background:${c.accent}; color:${c.accent};"></span>
        <span>${escapeHtml(c.name)}</span>
        <span class="cat-count">${counts[c.id] || 0}</span>
      </button>
    `;
  }).join('');

  wrap.querySelectorAll('.cat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.cat;
      if (next === state.prefs.activeCat) return;
      state.prefs.activeCat = next;
      state.activeSub = '全部';
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      updateActiveCategoryVisuals(true);
      renderSubBar();
      renderMainGrid(true);
    });
  });

  refreshIpadCursorTargets();
  requestAnimationFrame(() => syncCategoryLensTarget(animateLens));
}

function updateActiveCategoryVisuals(animate) {
  document.querySelectorAll('#category-buttons .cat-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cat === state.prefs.activeCat);
  });
  syncCategoryLensTarget(animate);
}

function syncCategoryLensTarget(animate) {
  const activeBtn = document.querySelector(`#category-buttons .cat-btn[data-cat="${state.prefs.activeCat}"]`);
  if (!activeBtn) return;
  const targetX = activeBtn.offsetLeft + 6;
  const targetW = activeBtn.offsetWidth;
  state.lensTargetX = targetX;
  state.lensTargetW = targetW;

  if (!animate || state.lensW === 0) {
    state.lensX = targetX;
    state.lensW = targetW;
    state.lensVx = 0;
    state.lensVw = 0;
    state.lensAnimating = false;
    state.lensPulse = 0;
    state.lensPulseV = 0;
    state.lensPulseTarget = 0;
  } else {
    state.lensAnimating = true;
    state.lensPulseTarget = 1;
  }
  requestGlassSync();
}

function renderSubBar() {
  const bar = document.getElementById('sub-bar');
  const catItems = state.bookmarks.filter(b => b.cat === state.prefs.activeCat);
  const subOrder = [];
  const subCounts = {};
  for (const item of catItems) {
    const s = item.sub || '其他';
    if (!(s in subCounts)) subOrder.push(s);
    subCounts[s] = (subCounts[s] || 0) + 1;
  }

  if (subOrder.length <= 1) {
    bar.innerHTML = '';
    invalidateGlassNodeCache();
    return;
  }

  const allSubs = ['全部', ...subOrder];
  if (!allSubs.includes(state.activeSub)) state.activeSub = '全部';

  bar.innerHTML = allSubs.map(sub => {
    const active = sub === state.activeSub;
    const cnt = sub === '全部' ? catItems.length : subCounts[sub];
    const lgKey = `sub_${++surfaceUid}`;
    return `
      <button type="button" class="sub-pill ${active ? 'active' : ''}"
        data-sub="${escapeHtml(sub)}"
        data-cursor="block"
        data-cursor-strength="4"
        data-lg-shape="pill"
        data-lg-key="${lgKey}"
        data-lg-scale="1"
        data-lg-role="${active ? 'sub-active' : 'sub'}">
        ${escapeHtml(sub)} <span class="cat-count">${cnt}</span>
      </button>
    `;
  }).join('');

  bar.querySelectorAll('.sub-pill').forEach(btn => {
    const lgKey = btn.dataset.lgKey;
    btn.addEventListener('pointerenter', () => setSurfaceSpring(lgKey, btn, { hoverTarget: 1 }));
    btn.addEventListener('pointerdown', (e) => {
      if (e.button === 0) setSurfaceSpring(lgKey, btn, { hoverTarget: 1, pressTarget: 1 });
    });
    btn.addEventListener('pointerup', () => setSurfaceSpring(lgKey, btn, { pressTarget: 0 }));
    btn.addEventListener('pointerleave', () => setSurfaceSpring(lgKey, btn, { hoverTarget: 0, pressTarget: 0 }));
    btn.addEventListener('pointercancel', () => setSurfaceSpring(lgKey, btn, { hoverTarget: 0, pressTarget: 0 }));
    btn.addEventListener('click', () => {
      state.activeSub = btn.dataset.sub;
      renderSubBar();
      renderMainGrid(true);
    });
  });
  invalidateGlassNodeCache();
  pruneDetachedSprings();
  refreshIpadCursorTargets();
  requestGlassSync();
}

function renderMainGrid(animateReveal = false) {
  const grid = document.getElementById('main-grid');
  const navCtrl = document.getElementById('nav-controls');
  const searchBanner = document.getElementById('search-banner');
  const q = state.searchQuery.trim().toLowerCase();

  let list = [];
  if (q) {
    navCtrl.classList.add('hidden');
    searchBanner.classList.remove('hidden');
    list = state.bookmarks.filter(b =>
      (b.title || '').toLowerCase().includes(q) ||
      (b.desc || '').toLowerCase().includes(q) ||
      (b.url || '').toLowerCase().includes(q) ||
      (b.sub || '').toLowerCase().includes(q)
    );
    document.getElementById('search-summary').textContent = `辅助搜索「${state.searchQuery.trim()}」：匹配 ${list.length} 条`;
  } else {
    navCtrl.classList.remove('hidden');
    searchBanner.classList.add('hidden');
    list = state.bookmarks.filter(b => b.cat === state.prefs.activeCat);
    if (state.activeSub !== '全部') {
      list = list.filter(b => (b.sub || '其他') === state.activeSub);
    }
  }

  if (state.prefs.sortCatByClicks) {
    list = [...list].sort((a, b) => {
      const ca = getClickCount(a.id);
      const cb = getClickCount(b.id);
      if (cb !== ca) return cb - ca;
      return 0;
    });
  }

  const frag = document.createDocumentFragment();
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = q ? '没有找到匹配的书签，换个关键词试试' : '当前分类暂无书签';
    frag.appendChild(empty);
  } else {
    list.forEach((bm, idx) => {
      frag.appendChild(createBookmarkCardEl(bm, animateReveal ? idx : -1));
    });
  }

  grid.innerHTML = '';
  grid.appendChild(frag);
  invalidateGlassNodeCache();
  pruneDetachedSprings();
  refreshIpadCursorTargets();
  document.getElementById('stats-line').textContent = `${state.bookmarks.length} 个书签 · 自动高频排序`;
  requestGlassSync();
  if (animateReveal) {
    setTimeout(requestGlassSync, 460);
  }
}

/* ============================================================================
   SETTINGS SHEET & WALLPAPER GALLERY
   ============================================================================ */
function openSettings() {
  const backdrop = document.getElementById('settings-backdrop');
  const sheet = document.getElementById('settings-sheet');
  backdrop.classList.add('is-open');
  sheet.classList.add('is-open');
  sheet.setAttribute('aria-hidden', 'false');
  syncSettingsControls();
  renderShaderGallery();
  renderWallpaperGallery();
  resetCursor();
  refreshIpadCursorTargets();
  requestGlassSync();
}

function closeSettings() {
  state.suppressBlankClickUntil = Date.now() + 260;
  const backdrop = document.getElementById('settings-backdrop');
  const sheet = document.getElementById('settings-sheet');
  backdrop.classList.remove('is-open');
  sheet.classList.remove('is-open');
  sheet.setAttribute('aria-hidden', 'true');
  resetCursor();
  requestGlassSync();
}

function updateRangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--pct', `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`);
}

function syncSettingsControls() {
  const bindVal = (sliderId, valId, value, text) => {
    const el = document.getElementById(sliderId);
    if (!el) return;
    el.value = value;
    updateRangeFill(el);
    const out = document.getElementById(valId);
    if (out) out.textContent = text;
  };

  bindVal('slider-frost', 'val-frost', state.prefs.frost, `${state.prefs.frost}%`);
  bindVal('slider-refract', 'val-refract', state.prefs.refraction, String(state.prefs.refraction));
  bindVal('slider-disp', 'val-disp', state.prefs.dispersion, (state.prefs.dispersion / 10).toFixed(1));
  bindVal('slider-brand', 'val-brand', state.prefs.brandStrength, `${state.prefs.brandStrength}%`);
  bindVal('slider-dim', 'val-dim', state.prefs.wallpaperDim, `${state.prefs.wallpaperDim}%`);
  const speedVal = state.prefs.shaderSpeed || 10;
  bindVal('slider-shader-speed', 'val-shader-speed', speedVal, `${(speedVal / 10).toFixed(1)}×`);

  // iOS 27 Clock controls
  bindVal('slider-clock-weight', 'val-clock-weight', state.prefs.clockWeight ?? 700, String(state.prefs.clockWeight ?? 700));
  bindVal('slider-clock-opacity', 'val-clock-opacity', state.prefs.clockGlassOpacity ?? 76, `${state.prefs.clockGlassOpacity ?? 76}%`);
  bindVal('slider-zen-scale', 'val-zen-scale', state.prefs.zenClockScale ?? 100, `${state.prefs.zenClockScale ?? 100}%`);
  const c24 = document.getElementById('chk-clock-24h');
  if (c24) c24.checked = state.prefs.clock24h !== false;
  const cSec = document.getElementById('chk-clock-seconds');
  if (cSec) cSec.checked = Boolean(state.prefs.clockSeconds);

  document.querySelectorAll('#clock-style-grid .clock-style-card').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.val === (state.prefs.clockStyle || 'classic'));
  });

  // Display & interaction switches + customizable frequent count
  const freqSlider = document.getElementById('slider-freq-count');
  const freqInput = document.getElementById('input-freq-count');
  const freqCount = Math.max(0, Math.min(36, Number(state.prefs.freqCount ?? 12)));
  if (freqSlider) {
    freqSlider.value = freqCount;
    updateRangeFill(freqSlider);
  }
  if (freqInput) freqInput.value = String(freqCount);

  const cursorChk = document.getElementById('chk-ipad-cursor');
  if (cursorChk) cursorChk.checked = Boolean(state.prefs.ipadCursor);
  document.getElementById('chk-show-counts').checked = state.prefs.showCounts;
  document.getElementById('chk-sort-cat-clicks').checked = state.prefs.sortCatByClicks;

  // Smart bookmark sync & optional LLM config
  const syncChk = document.getElementById('chk-chrome-sync');
  if (syncChk) syncChk.checked = state.prefs.chromeSyncEnabled !== false;
  const llmChk = document.getElementById('chk-llm-enabled');
  if (llmChk) llmChk.checked = Boolean(state.prefs.llmEnabled);
  const llmFields = document.getElementById('llm-config-fields');
  if (llmFields) llmFields.classList.toggle('hidden', !state.prefs.llmEnabled);
  const baseEl = document.getElementById('llm-base-url');
  if (baseEl && baseEl.value !== (state.prefs.llmBaseUrl || '')) baseEl.value = state.prefs.llmBaseUrl || '';
  const keyEl = document.getElementById('llm-api-key');
  if (keyEl && keyEl.value !== (state.prefs.llmApiKey || '')) keyEl.value = state.prefs.llmApiKey || '';
  const modelEl = document.getElementById('llm-model');
  if (modelEl && modelEl.value !== (state.prefs.llmModel || '')) modelEl.value = state.prefs.llmModel || '';

  const setSeg = (id, val) => {
    document.querySelectorAll(`#${id} button`).forEach(b => {
      b.classList.toggle('active', String(b.dataset.val) === String(val));
    });
  };
  setSeg('seg-clock-layout', state.prefs.clockLayout || 'bar');
  setSeg('seg-clock-material', state.prefs.clockMaterial || 'glass');
  setSeg('seg-perf', state.prefs.perfMode || 'balanced');
  setSeg('seg-tone', state.prefs.tone);
  setSeg('seg-density', state.prefs.density);
}

function renderShaderGroupTabs() {
  const wrap = document.getElementById('shader-group-tabs');
  if (!wrap) return;
  wrap.innerHTML = PAPER_GROUPS.map(g => `
    <button type="button" class="filter-pill ${state.activeShaderGroup === g.id ? 'active' : ''}"
      data-group="${g.id}" data-cursor="block" data-cursor-strength="3">${escapeHtml(g.name)}</button>
  `).join('');

  wrap.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeShaderGroup = btn.dataset.group;
      renderShaderGroupTabs();
      renderShaderGallery();
    });
  });
}

function renderShaderGallery() {
  renderShaderGroupTabs();
  const gal = document.getElementById('shader-gallery');
  if (!gal) return;
  const all = getPaperPresets();
  const group = state.activeShaderGroup || 'featured';
  const filtered = group === 'all'
    ? all
    : (group === 'featured' ? all.filter(p => p.featured) : all.filter(p => p.group === group));

  const activeId = normalizePaperWallpaperId(state.prefs.activeWallpaperId);
  gal.innerHTML = filtered.map(p => {
    const active = activeId === p.id;
    const label = `${p.engineCn}`;
    const sub = p.presetName;
    return `
      <button type="button" class="shader-chip ${active ? 'active' : ''}"
        data-shader-id="${p.id}"
        data-cursor="block"
        data-cursor-strength="3"
        title="${escapeHtml(label)} · ${escapeHtml(sub)}（${escapeHtml(p.engine)}）">
        <img class="shader-chip-img" src="${escapeHtml(p.thumb)}" alt="" loading="lazy" decoding="async" />
        ${p.animated ? '<span class="shader-chip-dot" title="实时动态壁纸"></span>' : ''}
        <span class="shader-chip-meta">
          <span class="shader-chip-name">${escapeHtml(label)}</span>
          <span class="shader-chip-engine">${escapeHtml(sub)}</span>
        </span>
      </button>
    `;
  }).join('');

  gal.querySelectorAll('.shader-chip').forEach(btn => {
    btn.addEventListener('click', async () => {
      const nextId = btn.dataset.shaderId;
      state.prefs.activeWallpaperId = nextId;
      state.prefs.videoPaused = false;
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      renderShaderGallery();
      renderWallpaperGallery();
      await applyActiveWallpaper();
      const item = getPaperPresets().find(x => x.id === nextId);
      showToast(`已切换：${item ? `${item.engineCn} · ${item.presetName}` : '动态壁纸'}`);
    });
  });
  refreshIpadCursorTargets();
}

function renderWallpaperGallery() {
  const gal = document.getElementById('wallpaper-gallery');
  if (!state.wallpapers.length) {
    gal.innerHTML = `<div class="wp-empty-hint">还没有导入本地壁纸，点「+ 图片 / 视频」或直接把图片 / MP4 / WebM 拖进窗口即可。</div>`;
    updateVideoControlUI();
    return;
  }
  gal.innerHTML = state.wallpapers.map(wp => {
    const isDynamic = wp.kind === 'video' || wp.kind === 'gif' || wp.mime?.startsWith('video/');
    const previewUrl = wp.thumbUrl || wp.url;
    return `
      <div class="wp-thumb ${wp.id === state.prefs.activeWallpaperId ? 'active' : ''}"
        data-wp-id="${wp.id}"
        data-cursor="block"
        data-cursor-strength="3"
        title="${escapeHtml(wp.name || '自定义壁纸')}"
        style="background-image:url('${previewUrl}')">
        ${isDynamic ? '<span class="wp-thumb-badge">动态</span>' : ''}
        <button type="button" class="wp-thumb-del" data-wp-del="${wp.id}" title="删除此壁纸">×</button>
      </div>
    `;
  }).join('');
  updateVideoControlUI();

  gal.querySelectorAll('.wp-thumb').forEach(el => {
    el.addEventListener('click', async (e) => {
      if (e.target.closest('.wp-thumb-del')) return;
      state.prefs.activeWallpaperId = el.dataset.wpId;
      state.prefs.videoPaused = false;
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      renderShaderGallery();
      renderWallpaperGallery();
      await applyActiveWallpaper();
      showToast('已切换壁纸');
    });
  });

  gal.querySelectorAll('.wp-thumb-del').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const delId = btn.dataset.wpDel;
      await idbDeleteWallpaper(delId);
      const idx = state.wallpapers.findIndex(w => w.id === delId);
      if (idx >= 0) {
        if (state.wallpapers[idx].url) URL.revokeObjectURL(state.wallpapers[idx].url);
        if (state.wallpapers[idx].thumbUrl) URL.revokeObjectURL(state.wallpapers[idx].thumbUrl);
        state.wallpapers.splice(idx, 1);
      }
      if (state.prefs.activeWallpaperId === delId) {
        state.prefs.activeWallpaperId = state.wallpapers[0]?.id || 'paper:mesh-gradient:default';
        saveJSON(STORAGE_KEYS.PREFS, state.prefs);
        await applyActiveWallpaper();
      }
      renderShaderGallery();
      renderWallpaperGallery();
      showToast('已移除壁纸');
    });
  });
  refreshIpadCursorTargets();
}

async function handleWallpaperFile(file) {
  if (!file) return;
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name);

  if (!isVideo && !isImage) {
    showToast('请选择图片（PNG / JPG / WebP / GIF）或动态视频（MP4 / WebM）');
    return;
  }

  const url = URL.createObjectURL(file);
  const id = 'wp_' + Date.now();

  if (isVideo) {
    try {
      showToast('正在解析动态视频壁纸…');
      const meta = await extractVideoMetadata(url);
      const thumbUrl = meta.thumbBlob ? URL.createObjectURL(meta.thumbBlob) : null;
      const record = {
        id,
        name: file.name,
        kind: 'video',
        mime: file.type || 'video/mp4',
        blob: file,
        thumbBlob: meta.thumbBlob,
        isDark: meta.isDark,
        createdAt: Date.now(),
      };
      await idbPutWallpaper(record);
      state.wallpapers.unshift({ ...record, url, thumbUrl });
      state.prefs.activeWallpaperId = id;
      state.prefs.videoPaused = false;
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      renderShaderGallery();
      renderWallpaperGallery();
      await applyActiveWallpaper();
      showToast(`已应用动态壁纸：${file.name}`);
    } catch (err) {
      URL.revokeObjectURL(url);
      console.error('[LiquidGlassNewTab] video wallpaper error:', err);
      showToast(err?.message || '动态视频壁纸解析失败，请换用 MP4 / WebM');
    }
    return;
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
    const isDark = sampleImageDarkness(img);
    const record = {
      id,
      name: file.name,
      kind: isGif ? 'gif' : 'image',
      mime: file.type || 'image/png',
      blob: file,
      isDark,
      createdAt: Date.now(),
    };
    await idbPutWallpaper(record);
    state.wallpapers.unshift({ ...record, url });
    state.prefs.activeWallpaperId = id;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    renderShaderGallery();
    renderWallpaperGallery();
    await applyActiveWallpaper();
    showToast(`已应用${isGif ? '动态' : ''}壁纸：${file.name}`);
  } catch (err) {
    URL.revokeObjectURL(url);
    showToast('图片解析失败，请确认文件未损坏');
  }
}

/* ============================================================================
   CONTEXT MENU, SMART ADD/EDIT MODAL & CHROME STAR AUTO-SYNC
   ============================================================================ */
function getLlmConfig() {
  return {
    baseUrl: (state.prefs.llmBaseUrl || '').trim(),
    apiKey: (state.prefs.llmApiKey || '').trim(),
    model: (state.prefs.llmModel || '').trim(),
  };
}

function isLlmConfigured() {
  const c = getLlmConfig();
  return Boolean(state.prefs.llmEnabled && c.baseUrl && c.apiKey && c.model);
}

function getCategoryName(catId) {
  return state.categories.find(c => c.id === catId)?.name || catId;
}

function normalizeUrlForCompare(raw) {
  return normalizeUrlForDedup(raw);
}

function setEditModalColor(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return;
  const upper = hex.toUpperCase();
  const cIn = document.getElementById('edit-color');
  const hIn = document.getElementById('edit-color-hex');
  if (cIn) cIn.value = upper;
  if (hIn) hIn.value = upper;
}

function setEditSmartStatus(text) {
  const el = document.getElementById('edit-smart-status');
  if (el) el.textContent = text;
}

function openContextMenu(x, y, bmId) {
  state.ctxTargetId = bmId;
  const bm = state.bookmarks.find(b => b.id === bmId);
  const pinBtn = document.getElementById('ctx-pin-btn');
  if (pinBtn) pinBtn.textContent = bm?.pinned ? '取消高频置顶' : '置顶到常用高频';
  const menu = document.getElementById('ctx-menu');
  const w = menu.offsetWidth || 196;
  const h = menu.offsetHeight || 228;
  const left = Math.min(x, window.innerWidth - w - 12);
  const top = Math.min(y, window.innerHeight - h - 12);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.classList.add('is-open');
  menu.setAttribute('aria-hidden', 'false');
}

/* ============================================================================
   LIQUID GLASS QUICK SCRATCHPAD & STEP-BY-STEP SPOTLIGHT ONBOARDING TOUR
   ============================================================================ */
function updateNotesIndicators(text) {
  const clean = String(text || '');
  const meta = document.getElementById('notes-meta');
  if (meta) meta.textContent = `输入即自动保存在本机 · ${clean.length} 字`;
  const dot = document.getElementById('notes-dot');
  if (dot) dot.classList.toggle('hidden', clean.trim().length === 0);
}

function initNotes() {
  const ta = document.getElementById('notes-textarea');
  if (!ta) return;
  let saved = '';
  try { saved = localStorage.getItem(STORAGE_KEYS.NOTES) || ''; } catch {}
  ta.value = saved;
  updateNotesIndicators(saved);
}

function openNotes() {
  closeSettings();
  closeContextMenu();
  const bd = document.getElementById('notes-backdrop');
  const modal = document.getElementById('notes-modal');
  bd?.classList.add('is-open');
  modal?.classList.add('is-open');
  modal?.setAttribute('aria-hidden', 'false');
  resetCursor();
  refreshIpadCursorTargets();
  setTimeout(() => document.getElementById('notes-textarea')?.focus(), 120);
}

function closeNotes() {
  state.suppressBlankClickUntil = Date.now() + 260;
  document.getElementById('notes-backdrop')?.classList.remove('is-open');
  const modal = document.getElementById('notes-modal');
  modal?.classList.remove('is-open');
  modal?.setAttribute('aria-hidden', 'true');
  resetCursor();
}

const TOUR_STEPS = [
  {
    selector: '#frequent-section',
    title: '常用高频 · 自动统计 + 长按置顶',
    desc: '每次左键或中键打开网站都会自动记录次数，越常用越自动靠前。想把最常去的站固定在最前面？直接长按任意卡片 0.5 秒就能置顶或取消置顶。',
    tip: '💡 高频展示数量可在「调节 → 显示与交互」里自由设定（0 ~ 36 个）。',
  },
  {
    selector: '#category-bar',
    title: '纯鼠标液态玻璃分类栏',
    desc: '首次安装会自动读取并智能归类你的 Chrome 书签（支持 6 大分类与子标签），鼠标点一点即可顺滑切换，搭配每站专属品牌配色，扫一眼就能精准定位。',
    tip: '💡 实在找不到的冷门链接，可用右上角辅助搜索框瞬时过滤。',
  },
  {
    selector: '#btn-zen-mode',
    title: '单击空白纯享锁屏 · 中键空白全屏',
    desc: '在页面任意空白背景处单击鼠标左键（或点「纯享」），即可进入超大 iOS 27 液态玻璃锁屏时钟；纯享模式下可用鼠标滚轮或底部悬停条自由放大缩小。',
    tip: '💡 在空白处点击「鼠标中键」或右上角「全屏」按钮，可一键全屏或退出全屏。',
  },
  {
    selector: '#btn-settings',
    title: '零遮罩控制中心 · 106 款动态壁纸',
    desc: '点击「调节」打开右侧控制中心：无遮罩实时预览 106 款 Paper Shaders 动态壁纸、4 款 iOS 27 时钟字形与液态玻璃折射材质，还能一键随机换壁纸。',
    tip: '💡 直接把电脑里的图片、GIF 或 MP4/WebM 拖进窗口，即可永久设为壁纸。',
  },
  {
    selector: '#btn-notes',
    title: '轻便签随手记 · Ctrl+V 智能收录',
    desc: '点击「便签」可随时记下临时命令、提示词或待看链接；在空白处直接按 Ctrl+V 粘贴网址，或点 Chrome 地址栏 ☆ 收藏，都会自动分类、抓真实图标并提取主题色。',
    tip: '💡 本地引擎开箱即用，也可在设置里选配 OpenAI 兼容大模型进一步精修中文短名。',
  },
  {
    selector: '#main-grid .bm-card',
    title: '右键卡片自由维护，随时开用！',
    desc: '右键任意书签卡片可快捷置顶、改名、上传自定义图标或微调配色。',
    tip: '✨ 本新手引导仅首次自动展示，随时可在「调节 → 书签与数据 → 重看新手教程」中再次打开。',
  },
];

function positionTourStep(stepIndex) {
  const step = TOUR_STEPS[stepIndex];
  const spot = document.getElementById('tour-spotlight');
  const card = document.getElementById('tour-card');
  if (!step || !spot || !card) return;

  const target = document.querySelector(step.selector);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cw = Math.min(392, vw - 32);
  const ch = card.offsetHeight || 270;

  let rect;
  if (target && !target.classList.contains('hidden')) {
    const raw = target.getBoundingClientRect();
    // Clamp tall targets (like frequent-section) so spotlight remains tidy
    const pad = 10;
    const left = Math.max(8, raw.left - pad);
    const top = Math.max(8, raw.top - pad);
    const width = Math.min(vw - left - 8, raw.width + pad * 2);
    const height = Math.min(vh * 0.48, raw.height + pad * 2);
    rect = { left, top, width, height, right: left + width, bottom: top + height };
  } else {
    rect = { left: vw / 2 - 20, top: vh / 2 - 20, width: 40, height: 40, right: vw / 2 + 20, bottom: vh / 2 + 20 };
  }

  spot.style.left = `${rect.left}px`;
  spot.style.top = `${rect.top}px`;
  spot.style.width = `${rect.width}px`;
  spot.style.height = `${rect.height}px`;
  spot.style.borderRadius = rect.height < 64 ? '999px' : '22px';

  // Smartly place popover below, above, or to the side with zero overlap
  const gap = 16;
  let cardLeft = rect.left + rect.width / 2 - cw / 2;
  let cardTop = rect.bottom + gap;
  if (cardTop + ch > vh - 16) {
    if (rect.top - gap - ch >= 16) {
      cardTop = rect.top - gap - ch;
    } else {
      cardTop = Math.max(16, Math.min(vh - ch - 16, rect.top));
    }
  }
  cardLeft = Math.max(16, Math.min(vw - cw - 16, cardLeft));
  card.style.left = `${cardLeft}px`;
  card.style.top = `${cardTop}px`;
}

function renderTourStep(idx) {
  const total = TOUR_STEPS.length;
  state.tourStep = Math.max(0, Math.min(total - 1, idx));
  const step = TOUR_STEPS[state.tourStep];

  document.getElementById('tour-step-badge').textContent = `${state.tourStep + 1} / ${total}`;
  document.getElementById('tour-title').textContent = step.title;
  document.getElementById('tour-desc').textContent = step.desc;
  document.getElementById('tour-tip').textContent = step.tip;

  const prevBtn = document.getElementById('btn-tour-prev');
  const nextBtn = document.getElementById('btn-tour-next');
  if (prevBtn) prevBtn.classList.toggle('hidden', state.tourStep === 0);
  if (nextBtn) nextBtn.textContent = state.tourStep === total - 1 ? '完成体验' : '下一步';

  const dotsWrap = document.getElementById('tour-dots');
  if (dotsWrap) {
    dotsWrap.innerHTML = TOUR_STEPS.map((_, i) =>
      `<button type="button" class="tour-dot ${i === state.tourStep ? 'active' : ''}" data-tour-idx="${i}" aria-label="第 ${i + 1} 步"></button>`
    ).join('');
    dotsWrap.querySelectorAll('.tour-dot').forEach(btn => {
      btn.addEventListener('click', () => renderTourStep(Number(btn.dataset.tourIdx)));
    });
  }

  requestAnimationFrame(() => positionTourStep(state.tourStep));
}

function startTour(stepIndex = 0) {
  if (state.zenMode) setZenMode(false);
  closeSettings();
  closeEditModal();
  closeNotes();
  closeContextMenu();
  window.scrollTo({ top: 0, behavior: 'instant' });

  // Mark as shown immediately so the tour auto-launches strictly once by default
  try { localStorage.setItem(STORAGE_KEYS.TOUR_DISMISSED, '1'); } catch {}

  state.tourOpen = true;
  const overlay = document.getElementById('tour-overlay');
  overlay?.classList.add('is-open');
  overlay?.setAttribute('aria-hidden', 'false');
  renderTourStep(stepIndex);
  resetCursor();
  refreshIpadCursorTargets();
}

function closeTour() {
  try { localStorage.setItem(STORAGE_KEYS.TOUR_DISMISSED, '1'); } catch {}
  state.tourOpen = false;
  state.suppressBlankClickUntil = Date.now() + 250;
  const overlay = document.getElementById('tour-overlay');
  overlay?.classList.remove('is-open');
  overlay?.setAttribute('aria-hidden', 'true');
  resetCursor();
}

function closeContextMenu() {
  const menu = document.getElementById('ctx-menu');
  if (!menu) return;
  if (menu.classList.contains('is-open')) {
    state.suppressBlankClickUntil = Date.now() + 220;
  }
  menu.classList.remove('is-open');
  menu.setAttribute('aria-hidden', 'true');
  state.ctxTargetId = null;
  resetCursor();
}

function openEditModal(bmId = null, prefillUrl = null) {
  const modal = document.getElementById('edit-modal');
  const catSel = document.getElementById('edit-cat');
  const previewImg = document.getElementById('edit-icon-preview');
  const iconVal = document.getElementById('edit-icon-val');
  catSel.innerHTML = state.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  state.modalAnalyzeToken++;
  state.modalAutoFilledTitle = false;
  state.modalAutoFilledDesc = false;

  if (bmId) {
    const bm = state.bookmarks.find(b => b.id === bmId);
    if (!bm) return;
    document.getElementById('edit-modal-title').textContent = '编辑书签';
    document.getElementById('edit-id').value = bm.id;
    document.getElementById('edit-title').value = bm.title;
    document.getElementById('edit-desc').value = bm.desc || '';
    document.getElementById('edit-url').value = bm.url;
    catSel.value = bm.cat;
    document.getElementById('edit-sub').value = bm.sub || '';
    setEditModalColor(bm.color || '#6366F1');
    iconVal.value = bm.icon || '';
    previewImg.src = bm.icon || getFaviconUrl(bm.url) || makeFallbackGlobeSvg(bm.color || '#6366F1');
    setEditSmartStatus('可点左侧图标上传自定义图，或重新抓图标提取配色');
  } else {
    document.getElementById('edit-modal-title').textContent = '新增书签';
    document.getElementById('edit-id').value = '';
    document.getElementById('edit-title').value = '';
    document.getElementById('edit-desc').value = '';
    document.getElementById('edit-url').value = prefillUrl || 'https://';
    catSel.value = state.prefs.activeCat;
    document.getElementById('edit-sub').value = state.activeSub === '全部' ? '' : state.activeSub;
    setEditModalColor('#007AFF');
    iconVal.value = '';
    previewImg.src = makeFallbackGlobeSvg('#007AFF');
    setEditSmartStatus('粘贴网址后将自动抓取图标、提取主题色并智能归类');
  }

  document.getElementById('edit-backdrop').classList.add('is-open');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  resetCursor();
  refreshIpadCursorTargets();
  requestGlassSync();

  if (prefillUrl) {
    runSmartAnalyzeModal({ useLlm: isLlmConfigured(), fetchIcon: true, onlyFillEmpty: false });
  }
}

function closeEditModal() {
  state.suppressBlankClickUntil = Date.now() + 260;
  state.modalAnalyzeToken++;
  document.getElementById('edit-backdrop').classList.remove('is-open');
  const modal = document.getElementById('edit-modal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  resetCursor();
  requestGlassSync();
}

async function runSmartAnalyzeModal({ useLlm = false, fetchIcon = true, onlyFillEmpty = true } = {}) {
  const rawUrl = document.getElementById('edit-url')?.value.trim() || '';
  if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(rawUrl) && !/^https?:\/\/(localhost|\d+\.\d+\.\d+\.\d+)/i.test(rawUrl)) {
    return;
  }
  const token = ++state.modalAnalyzeToken;
  const titleEl = document.getElementById('edit-title');
  const descEl = document.getElementById('edit-desc');
  const catSel = document.getElementById('edit-cat');
  const subEl = document.getElementById('edit-sub');
  const previewImg = document.getElementById('edit-icon-preview');
  const iconVal = document.getElementById('edit-icon-val');

  // Step 1: Instant local classification (<1ms)
  const localRes = classifyBookmarkLocal(rawUrl, titleEl.value.trim(), descEl.value.trim(), state.bookmarks);
  if (catSel && state.categories.some(c => c.id === localRes.cat)) {
    catSel.value = localRes.cat;
  }
  if (subEl) subEl.value = localRes.sub;
  if (!onlyFillEmpty || !titleEl.value.trim() || state.modalAutoFilledTitle) {
    titleEl.value = localRes.title;
    state.modalAutoFilledTitle = true;
  }
  if (!onlyFillEmpty || !descEl.value.trim() || state.modalAutoFilledDesc) {
    descEl.value = localRes.desc;
    state.modalAutoFilledDesc = true;
  }
  if (localRes.matchedIcon) {
    iconVal.value = localRes.matchedIcon;
    previewImg.src = localRes.matchedIcon;
  }
  if (localRes.matchedColor) {
    setEditModalColor(localRes.matchedColor);
  }
  setEditSmartStatus(`已归类至「${getCategoryName(localRes.cat)} · ${localRes.sub}」(${localRes.reason})，正在提取图标配色…`);

  // Step 2: Live real favicon & dominant theme color extraction
  if (fetchIcon) {
    const resolved = await resolveIconAndColorForUrl(rawUrl, localRes.matchedIcon || null);
    if (token !== state.modalAnalyzeToken) return;
    if (resolved.icon) {
      iconVal.value = resolved.icon;
      previewImg.src = resolved.icon;
    } else {
      previewImg.src = getFaviconUrl(rawUrl) || makeFallbackGlobeSvg(resolved.color || '#007AFF');
    }
    if (resolved.color) {
      setEditModalColor(resolved.color);
    }
    setEditSmartStatus(`✓ 归类「${getCategoryName(catSel.value)} · ${subEl.value}」· 已实时提取主题色 ${resolved.color}`);
  }

  // Step 3: Optional OpenAI-compatible LLM upgrade for concise Chinese title & subtle sites
  if (useLlm && isLlmConfigured()) {
    setEditSmartStatus('正在调用 LLM 精准重命名与归类…');
    try {
      const llmRes = await classifyBookmarkWithLLM(rawUrl, titleEl.value.trim(), state.categories, getLlmConfig());
      if (token !== state.modalAnalyzeToken) return;
      titleEl.value = llmRes.title;
      descEl.value = llmRes.desc;
      catSel.value = llmRes.cat;
      subEl.value = llmRes.sub;
      state.modalAutoFilledTitle = true;
      state.modalAutoFilledDesc = true;
      setEditSmartStatus(`✨ AI 归类「${getCategoryName(llmRes.cat)} · ${llmRes.sub}」(${getLlmConfig().model})`);
    } catch (err) {
      if (token !== state.modalAnalyzeToken) return;
      setEditSmartStatus(`已使用本地归类（AI 调用失败：${err?.message || '网络错误'}）`);
    }
  }
}

async function importChromeBookmarkNodes(nodes, manualTrigger = false) {
  const onlyDemoCurrently = state.bookmarks.length > 0 && state.bookmarks.every(b => b.isDemoStarter);
  const existing = new Set(onlyDemoCurrently ? [] : state.bookmarks.map(b => normalizeUrlForCompare(b.url)));
  const candidates = (nodes || []).filter(n => {
    if (!n || !n.url || !/^https?:\/\//i.test(n.url)) return false;
    const norm = normalizeUrlForCompare(n.url);
    if (existing.has(norm)) return false;
    existing.add(norm);
    return true;
  });

  if (!candidates.length) {
    if (manualTrigger) showToast('暂未发现新的 Chrome 星标收藏');
    return 0;
  }

  if (onlyDemoCurrently) {
    state.bookmarks = [];
  }

  let added = 0;
  let lastTitle = '';
  let lastCatName = '';
  for (const node of candidates) {
    let classified = classifyBookmarkLocal(node.url, node.title || '', '', state.bookmarks, node.folder || '');
    if (isLlmConfigured()) {
      try {
        classified = await classifyBookmarkWithLLM(node.url, node.title || '', state.categories, getLlmConfig());
      } catch {}
    }
    const { icon, color } = await resolveIconAndColorForUrl(node.url, classified.matchedIcon || null);
    const bm = {
      id: `bm_chrome_${node.id || Date.now()}_${added}`,
      cat: state.categories.some(c => c.id === classified.cat) ? classified.cat : 'other',
      sub: classified.sub || '常用',
      title: classified.title || cleanBookmarkTitle(node.title, node.url),
      desc: classified.desc || '',
      url: node.url,
      color: color || '#475569',
      ...(icon ? { icon } : {}),
      ...(node.folder ? { sourceFolder: node.folder } : {}),
      starterRank: null,
      addedFromChrome: true,
    };
    state.bookmarks.unshift(bm);
    added++;
    lastTitle = bm.title;
    lastCatName = getCategoryName(bm.cat);
  }

  if (added > 0) {
    persistBookmarks();
    try { localStorage.setItem(STORAGE_KEYS.CHROME_SYNC_AT, String(Date.now())); } catch {}
    renderCategoryBar(false);
    renderSubBar();
    renderFrequent();
    renderMainGrid();
    showToast(
      added === 1
        ? `已自动收录并归类：${lastTitle} → ${lastCatName}`
        : `已自动收录并归类 ${added} 个 Chrome 新收藏`,
      3400,
    );
  }
  return added;
}

const iconHydrateQueue = [];
const iconHydrateQueuedIds = new Set();
let iconHydrateActive = 0;
let persistDebounceTimer = 0;

function schedulePersistBookmarks() {
  clearTimeout(persistDebounceTimer);
  persistDebounceTimer = setTimeout(() => persistBookmarks(), 450);
}

function applyHydratedIconToDom(bm) {
  const safeId = CSS.escape ? CSS.escape(bm.id) : bm.id.replace(/"/g, '\\"');
  document.querySelectorAll(`.bm-card[data-bm-id="${safeId}"]`).forEach(card => {
    const img = card.querySelector('.bm-favicon');
    const box = card.querySelector('.bm-icon-box');
    if (img && bm.icon) {
      img.dataset.fallbackStage = '';
      img.src = bm.icon;
      box?.classList.toggle('is-custom-svg', Boolean(bm.iconIsCustomSvg));
    }
    if (bm.color) {
      card.style.setProperty('--bm-hex', bm.color);
      card.style.setProperty('--bm-rgb', hexToRgb(bm.color));
    }
  });
}

function pumpIconHydrationQueue() {
  while (iconHydrateActive < 4 && iconHydrateQueue.length > 0) {
    const bm = iconHydrateQueue.shift();
    iconHydrateActive++;
    resolveIconAndColorForUrl(bm.url).then((res) => {
      bm.iconProbeAt = Date.now();
      if (res?.foundReal && res.icon) {
        bm.icon = res.icon;
        bm.iconIsCustomSvg = res.icon.startsWith('data:image/svg');
        if (!bm.colorEdited && res.color) {
          bm.color = res.color;
        }
        applyHydratedIconToDom(bm);
      }
      schedulePersistBookmarks();
    }).catch(() => {
      bm.iconProbeAt = Date.now();
    }).finally(() => {
      iconHydrateActive--;
      iconHydrateQueuedIds.delete(bm.id);
      pumpIconHydrationQueue();
    });
  }
}

function enqueueIconHydration(bm) {
  if (!bm || !bm.url || iconHydrateQueuedIds.has(bm.id)) return;
  iconHydrateQueuedIds.add(bm.id);
  iconHydrateQueue.push(bm);
  pumpIconHydrationQueue();
}

async function progressiveExtractColors(items) {
  const batchSize = 6;
  let changed = 0;
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    await Promise.all(slice.map(async (bm) => {
      const res = await resolveIconAndColorForUrl(bm.url);
      bm.iconProbeAt = Date.now();
      if (res?.foundReal && res.icon) {
        bm.icon = res.icon;
        bm.iconIsCustomSvg = res.icon.startsWith('data:image/svg');
        changed++;
      }
      if (!bm.colorEdited && res?.color && res.color.toUpperCase() !== (bm.color || '').toUpperCase()) {
        bm.color = res.color;
        changed++;
      }
      if (res?.foundReal || res?.color) {
        applyHydratedIconToDom(bm);
      }
    }));
    if (changed > 0) {
      persistBookmarks();
      changed = 0;
    }
    await new Promise(r => setTimeout(r, 35));
  }
}

async function importAllChromeBookmarks({ replaceExisting = false, silentIfEmpty = false } = {}) {
  if (typeof chrome === 'undefined' || !chrome.bookmarks?.getTree) {
    if (!silentIfEmpty) showToast('请在 Chrome 扩展环境中导入浏览器书签');
    return 0;
  }
  try {
    const tree = await chrome.bookmarks.getTree();
    const flat = flattenChromeBookmarkTree(tree);
    const { kept: unique, removed: dupRemoved } = dedupeBookmarkItems(flat, {
      getUrl: (item) => item.url,
    });
    if (!unique.length) {
      if (!silentIfEmpty) showToast('当前 Chrome 书签栏为空，已保留默认示例站点');
      return 0;
    }

    const baseList = replaceExisting ? [] : state.bookmarks.filter(b => !b.isDemoStarter);
    const existingSet = new Set(baseList.map(b => normalizeUrlForCompare(b.url)));
    const imported = [];
    const validCatIds = new Set(state.categories.map(c => c.id));
    const catAccentMap = new Map(state.categories.map(c => [c.id, c.accent || '#6366F1']));
    let expiredCount = 0;

    for (let i = 0; i < unique.length; i++) {
      const item = unique[i];
      const norm = normalizeUrlForCompare(item.url);
      if (existingSet.has(norm)) continue;
      existingSet.add(norm);
      const classified = classifyBookmarkLocal(item.url, item.title, '', baseList, item.folder);
      const resolvedCat = validCatIds.has(classified.cat) ? classified.cat : 'other';
      if (resolvedCat === EXPIRED_CATEGORY_ID) expiredCount++;
      imported.push({
        id: `bm_imp_${item.id || i}_${Date.now()}`,
        cat: resolvedCat,
        sub: classified.sub || '常用',
        title: classified.title,
        desc: classified.desc,
        url: item.url,
        color: catAccentMap.get(resolvedCat) || '#475569',
        ...(item.folder ? { sourceFolder: item.folder } : {}),
        ...(classified.isExpiredCandidate ? { expiredReason: classified.reason } : {}),
        starterRank: i + 1,
        addedFromChrome: true,
      });
    }

    if (!imported.length) {
      if (!silentIfEmpty) showToast('你的 Chrome 书签已全部在列表中');
      return 0;
    }

    state.bookmarks = [...imported, ...baseList];
    // Pick the most populated non-expired category so the page immediately feels alive
    const catCounts = {};
    for (const b of state.bookmarks) {
      if (b.cat !== EXPIRED_CATEGORY_ID) catCounts[b.cat] = (catCounts[b.cat] || 0) + 1;
    }
    const topCat = Object.entries(catCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topCat) {
      state.prefs.activeCat = topCat;
      state.activeSub = '全部';
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    }

    persistBookmarks();
    try { localStorage.setItem(STORAGE_KEYS.CHROME_SYNC_AT, String(Date.now())); } catch {}
    renderCategoryBar(false);
    renderSubBar();
    renderFrequent();
    renderMainGrid();
    const extras = [];
    if (dupRemoved.length > 0) extras.push(`已去重 ${dupRemoved.length} 条`);
    if (expiredCount > 0) extras.push(`疑似过期 ${expiredCount} 条待处理`);
    showToast(
      `已自动导入并分类 ${imported.length} 个 Chrome 书签${extras.length ? `（${extras.join('，')}）` : ''}`,
      3800,
    );

    // Non-blocking background HSV color extraction from Chrome's local /_favicon/
    progressiveExtractColors(imported);
    return imported.length;
  } catch (err) {
    console.warn('[SmartBookmark] Chrome full import failed:', err);
    if (!silentIfEmpty) showToast('导入 Chrome 书签失败，请确认扩展权限已启用');
    return 0;
  }
}

function reorganizeAllBookmarks() {
  if (!state.bookmarks.length) {
    showToast('当前暂无书签可整理');
    return;
  }
  const clickCountOf = (id) => state.clicks[id]?.count || 0;
  const { kept, removed } = dedupeBookmarkItems(state.bookmarks, {
    getUrl: (b) => b.url,
    getScore: (b) => {
      let s = 0;
      if (b.pinned) s += 10000;
      s += clickCountOf(b.id) * 50;
      if (b.catEdited) s += 300;
      if (b.colorEdited) s += 80;
      if (b.icon && !isFaviconProxyUrl(b.icon)) s += 40;
      if (/^https:\/\//i.test(b.url || '')) s += 20;
      if (!detectPossiblyExpiredBookmark(b.url, b.title, b.desc)) s += 30;
      if (!/\/(index|default)\.(html?|php|aspx?)$/i.test(String(b.url || '').split('?')[0])) s += 8;
      return s;
    },
    onDuplicate: (winner, loser) => {
      const lc = state.clicks[loser.id];
      if (lc?.count) {
        const wc = state.clicks[winner.id] || { count: 0, lastAt: 0 };
        state.clicks[winner.id] = {
          count: (wc.count || 0) + lc.count,
          lastAt: Math.max(wc.lastAt || 0, lc.lastAt || 0),
        };
        delete state.clicks[loser.id];
      }
      if (loser.pinned && !winner.pinned) {
        winner.pinned = true;
        winner.pinnedAt = loser.pinnedAt || Date.now();
      }
      if (!winner.sourceFolder && loser.sourceFolder) {
        winner.sourceFolder = loser.sourceFolder;
      }
    },
  });

  const validCatIds = new Set(state.categories.map(c => c.id));
  let recategorized = 0;
  let expiredFlagged = 0;

  for (const bm of kept) {
    if (bm.isDemoStarter || bm.catEdited) continue;
    const folderHint = bm.sourceFolder || '';
    const next = classifyBookmarkLocal(bm.url, bm.title, '', [], folderHint);
    const targetCat = validCatIds.has(next.cat) ? next.cat : 'other';
    if (bm.cat !== targetCat || (targetCat === EXPIRED_CATEGORY_ID && bm.sub !== next.sub)) {
      bm.cat = targetCat;
      bm.sub = next.sub || bm.sub || '常用';
      if (targetCat === EXPIRED_CATEGORY_ID) {
        bm.expiredReason = next.reason;
        bm.desc = next.desc || bm.desc;
        expiredFlagged++;
      } else {
        delete bm.expiredReason;
      }
      recategorized++;
    }
  }

  state.bookmarks = kept;
  saveJSON(STORAGE_KEYS.CLICKS, state.clicks);
  persistBookmarks();
  renderCategoryBar(false);
  renderSubBar();
  renderFrequent();
  renderMainGrid(false);

  const summary = [];
  if (removed.length > 0) summary.push(`剔除重复 ${removed.length} 条`);
  if (recategorized > 0) summary.push(`重新归类 ${recategorized} 条`);
  if (expiredFlagged > 0) summary.push(`移入疑似过期 ${expiredFlagged} 条`);
  showToast(summary.length ? `整理完成：${summary.join(' · ')}` : '全部书签已去重且归类整齐', 3600);
}

let expiredScanAbort = false;
let expiredScanRunning = false;

async function scanExpiredBookmarks() {
  const btn = document.getElementById('btn-scan-expired');
  if (expiredScanRunning) {
    expiredScanAbort = true;
    if (btn) btn.textContent = '正在停止检测…';
    return;
  }
  const candidates = state.bookmarks.filter(b => !b.isDemoStarter && b.cat !== EXPIRED_CATEGORY_ID && !b.catEdited);
  if (!candidates.length) {
    showToast('当前没有需要检测的书签');
    return;
  }

  expiredScanRunning = true;
  expiredScanAbort = false;
  let checked = 0;
  let foundExpired = 0;
  const total = candidates.length;
  const updateBtn = () => {
    if (btn) btn.textContent = `停止检测 (${checked}/${total})`;
  };
  updateBtn();
  showToast(`开始检测 ${total} 条书签连通性，仅标记疑似过期项供你处理…`, 3200);

  try {
    const batchSize = 6;
    for (let i = 0; i < candidates.length; i += batchSize) {
      if (expiredScanAbort) break;
      const slice = candidates.slice(i, i + batchSize);
      await Promise.all(slice.map(async (bm) => {
        if (expiredScanAbort) return;
        const staticHit = detectPossiblyExpiredBookmark(bm.url, bm.title, bm.desc);
        if (staticHit) {
          bm.cat = EXPIRED_CATEGORY_ID;
          bm.sub = staticHit.sub;
          bm.desc = staticHit.desc;
          bm.expiredReason = staticHit.reason;
          foundExpired++;
          checked++;
          updateBtn();
          return;
        }
        const health = await probeBookmarkHealth(bm.url, 6500);
        if (!expiredScanAbort && health.status === 'expired') {
          bm.cat = EXPIRED_CATEGORY_ID;
          bm.sub = health.sub || '疑似失效';
          bm.desc = `疑似过期（${health.reason}）· 右键可删除或移回`;
          bm.expiredReason = health.reason;
          foundExpired++;
        }
        checked++;
        updateBtn();
      }));
    }

    if (foundExpired > 0) {
      state.prefs.activeCat = EXPIRED_CATEGORY_ID;
      state.activeSub = '全部';
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      persistBookmarks();
      renderCategoryBar(false);
      renderSubBar();
      renderFrequent();
      renderMainGrid(false);
    }
    showToast(
      expiredScanAbort
        ? `已中止检测（已检 ${checked}/${total}，发现 ${foundExpired} 条疑似过期）`
        : (foundExpired > 0
          ? `检测完成：发现 ${foundExpired} 条疑似过期/失效，已归入「待清理 · 疑似过期」供你处理`
          : `检测完成（${checked} 条）：未发现明显失效链接`),
      4200,
    );
  } finally {
    expiredScanRunning = false;
    expiredScanAbort = false;
    if (btn) btn.textContent = '检测失效 / 过期';
  }
}

async function syncNewChromeBookmarks(manualTrigger = false) {
  if (typeof chrome === 'undefined' || !chrome.bookmarks?.getRecent) {
    if (manualTrigger) showToast('请在 Chrome 扩展环境中同步浏览器星标收藏');
    return 0;
  }
  const rawWatermark = localStorage.getItem(STORAGE_KEYS.CHROME_SYNC_AT);
  if (!rawWatermark) {
    // First-run safety watermark: never retroactively import historical excluded bookmarks
    try { localStorage.setItem(STORAGE_KEYS.CHROME_SYNC_AT, String(Date.now())); } catch {}
    if (manualTrigger) showToast('已开启 Chrome 新收藏监听，后续点击地址栏 ☆ 将自动归类');
    return 0;
  }
  const watermark = Number(rawWatermark) || Date.now();
  try {
    const recent = await chrome.bookmarks.getRecent(25);
    const newer = recent.filter(n => n.url && (n.dateAdded || 0) > watermark);
    const count = await importChromeBookmarkNodes(newer, manualTrigger);
    try { localStorage.setItem(STORAGE_KEYS.CHROME_SYNC_AT, String(Date.now())); } catch {}
    return count;
  } catch (err) {
    console.warn('[SmartBookmark] Chrome sync failed:', err);
    if (manualTrigger) showToast('同步 Chrome 书签失败，请确认已在扩展管理页刷新扩展');
    return 0;
  }
}

function setupChromeBookmarkSync() {
  if (typeof chrome === 'undefined' || !chrome.bookmarks) return;
  if (!localStorage.getItem(STORAGE_KEYS.CHROME_SYNC_AT)) {
    try { localStorage.setItem(STORAGE_KEYS.CHROME_SYNC_AT, String(Date.now())); } catch {}
  }
  if (chrome.bookmarks.onCreated) {
    chrome.bookmarks.onCreated.addListener((_id, node) => {
      if (state.prefs.chromeSyncEnabled === false) return;
      if (node && node.url) {
        importChromeBookmarkNodes([node], false);
      }
    });
  }
  if (state.prefs.chromeSyncEnabled !== false) {
    syncNewChromeBookmarks(false);
  }
}

async function recalibrateAllBookmarkColors() {
  showToast('正在补全缺失网站图标并重新分析主题色…', 3200);
  let colorUpdated = 0;
  let iconUpdated = 0;
  const targets = [...state.bookmarks];
  const batchSize = 6;
  for (let i = 0; i < targets.length; i += batchSize) {
    const slice = targets.slice(i, i + batchSize);
    await Promise.all(slice.map(async (bm) => {
      bm.iconProbeAt = 0;
      const needsRealIcon = isFaviconProxyUrl(bm.icon) || bm.iconIsCustomSvg || String(bm.icon).startsWith('data:image/svg');
      if (needsRealIcon) {
        const res = await resolveIconAndColorForUrl(bm.url);
        if (res?.foundReal && res.icon) {
          bm.icon = res.icon;
          bm.iconIsCustomSvg = res.icon.startsWith('data:image/svg');
          iconUpdated++;
          if (!bm.colorEdited && res.color && res.color.toUpperCase() !== (bm.color || '').toUpperCase()) {
            bm.color = res.color;
            colorUpdated++;
          }
          applyHydratedIconToDom(bm);
          return;
        }
      }
      if (bm.colorEdited) return;
      const src = bm.icon || getFaviconUrl(bm.url);
      if (!src) return;
      const res = await extractColorFromSrc(src);
      if (res?.hex && res.hex.toUpperCase() !== (bm.color || '').toUpperCase()) {
        bm.color = res.hex;
        colorUpdated++;
        applyHydratedIconToDom(bm);
      }
    }));
  }
  if (iconUpdated > 0 || colorUpdated > 0) {
    persistBookmarks();
    renderFrequent();
    renderMainGrid(false);
  }
  showToast(
    iconUpdated > 0 || colorUpdated > 0
      ? `已补全 ${iconUpdated} 个真实图标 · 校准 ${colorUpdated} 个主题色`
      : '全部图标与主题色均已是最新状态',
    3200,
  );
}

function persistBookmarks() {
  saveJSON(STORAGE_KEYS.BOOKMARKS_OVERRIDE, state.bookmarks);
}

/* ============================================================================
   EVENT WIRING
   ============================================================================ */
function bindGlobalEvents() {
  // Auxiliary search
  const searchInput = document.getElementById('aux-search');
  const clearBtn = document.getElementById('search-clear');
  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    clearBtn.classList.toggle('hidden', !state.searchQuery);
    renderFrequent();
    renderMainGrid();
  });
  const resetSearch = () => {
    state.searchQuery = '';
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    renderFrequent();
    renderMainGrid();
  };
  clearBtn.addEventListener('click', resetSearch);
  document.getElementById('btn-exit-search').addEventListener('click', resetSearch);

  // Zen Lock-Screen Clock Mode (button + single-click blank space + click anywhere to exit)
  const hasAnyFloatingOpen = () =>
    state.tourOpen ||
    document.getElementById('settings-sheet')?.classList.contains('is-open') ||
    document.getElementById('edit-modal')?.classList.contains('is-open') ||
    document.getElementById('notes-modal')?.classList.contains('is-open') ||
    document.getElementById('ctx-menu')?.classList.contains('is-open');

  const isBlankAreaTarget = (target) => {
    if (!target || !(target instanceof Element)) return false;
    if (target.closest('.bm-card, .top-bar, .category-bar, .sub-bar, .search-banner, .settings-sheet, .sheet-backdrop, .edit-modal, .notes-modal, .ctx-menu, .tour-overlay, .zen-controls, .section-head, button, a, input, select, textarea, label')) {
      return false;
    }
    return true;
  };

  document.getElementById('btn-zen-mode')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setZenMode(true);
  });

  // Zen mode floating hover control bar (stopPropagation so interactions never exit Zen mode)
  document.getElementById('zen-controls')?.addEventListener('click', (e) => e.stopPropagation());
  document.getElementById('btn-zen-zoom-out')?.addEventListener('click', () => {
    setZenScale((state.prefs.zenClockScale ?? 100) - 10, true);
  });
  document.getElementById('btn-zen-zoom-in')?.addEventListener('click', () => {
    setZenScale((state.prefs.zenClockScale ?? 100) + 10, true);
  });
  document.getElementById('btn-zen-zoom-reset')?.addEventListener('click', () => {
    setZenScale(100, true);
  });
  document.getElementById('btn-zen-random-wp')?.addEventListener('click', () => {
    awakeZenControlsBriefly();
    pickRandomWallpaper();
  });
  document.getElementById('btn-zen-fullscreen')?.addEventListener('click', () => {
    awakeZenControlsBriefly();
    toggleFullscreen();
  });
  document.getElementById('btn-zen-exit')?.addEventListener('click', () => setZenMode(false));

  // Mouse wheel smoothly zooms the Zen Lock-Screen clock in real time
  window.addEventListener('wheel', (e) => {
    if (!state.zenMode) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 5 : -5;
    setZenScale((state.prefs.zenClockScale ?? 100) + delta, true);
  }, { passive: false });

  // Single left-click blank wallpaper space -> enter Zen Mode; click anywhere in Zen Mode -> exit
  document.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    if (Date.now() < state.suppressBlankClickUntil) return;
    if (state.zenMode) {
      if (e.target.closest('#zen-controls')) return;
      setZenMode(false);
      return;
    }
    if (hasAnyFloatingOpen()) return;
    if (window.getSelection && window.getSelection().toString().trim()) return;
    if (isBlankAreaTarget(e.target)) {
      setZenMode(true);
    }
  });

  // Fullscreen button + Middle-click on blank space toggles Fullscreen (suppresses Windows autoscroll!)
  document.getElementById('btn-fullscreen')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', syncFullscreenUI);
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 1) return;
    // Let middle-clicking any bookmark card or control work normally
    if (e.target instanceof Element && e.target.closest('a, button, input, textarea, select, label, .settings-sheet, .edit-modal, .notes-modal, .ctx-menu, .tour-card, .zen-controls')) {
      return;
    }
    e.preventDefault();
    toggleFullscreen();
  });
  document.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    if (e.target instanceof Element && e.target.closest('a, button, input, textarea, select, label, .settings-sheet, .edit-modal, .notes-modal, .ctx-menu, .tour-card, .zen-controls')) {
      return;
    }
    e.preventDefault();
  });

  // Quick Liquid Glass Scratchpad
  document.getElementById('btn-notes')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = document.getElementById('notes-modal')?.classList.contains('is-open');
    if (isOpen) closeNotes();
    else openNotes();
  });
  document.getElementById('btn-close-notes')?.addEventListener('click', closeNotes);
  document.getElementById('notes-backdrop')?.addEventListener('click', closeNotes);
  document.getElementById('notes-textarea')?.addEventListener('input', (e) => {
    const val = e.target.value;
    try { localStorage.setItem(STORAGE_KEYS.NOTES, val); } catch {}
    updateNotesIndicators(val);
  });
  document.getElementById('btn-copy-notes')?.addEventListener('click', async () => {
    const text = document.getElementById('notes-textarea')?.value || '';
    if (!text) { showToast('便签目前为空'); return; }
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制全部便签内容');
    } catch {
      showToast('复制失败，请手动 Ctrl+C');
    }
  });
  document.getElementById('btn-clear-notes')?.addEventListener('click', () => {
    const ta = document.getElementById('notes-textarea');
    if (ta) ta.value = '';
    try { localStorage.setItem(STORAGE_KEYS.NOTES, ''); } catch {}
    updateNotesIndicators('');
    showToast('便签已清空');
  });

  // Step-by-Step Spotlight Onboarding Tour controls
  document.getElementById('btn-tour-close')?.addEventListener('click', () => closeTour(false));
  document.getElementById('btn-tour-prev')?.addEventListener('click', () => renderTourStep(state.tourStep - 1));
  document.getElementById('btn-tour-next')?.addEventListener('click', () => {
    if (state.tourStep >= TOUR_STEPS.length - 1) {
      closeTour(true);
      showToast('新手引导已完成，可在「调节」中随时重看');
    } else {
      renderTourStep(state.tourStep + 1);
    }
  });
  document.getElementById('btn-replay-tour')?.addEventListener('click', () => {
    closeSettings();
    startTour(0);
  });

  // Random Wallpaper button in Settings
  document.getElementById('btn-random-wallpaper')?.addEventListener('click', pickRandomWallpaper);

  // Quick wallpaper button -> open wallpaper drawer at top (106 built-in Paper Shaders + local upload)
  document.getElementById('btn-wallpaper-quick').addEventListener('click', () => {
    openSettings();
    const body = document.querySelector('#settings-sheet .sheet-body');
    if (body) body.scrollTop = 0;
  });

  // Settings drawer
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
  document.getElementById('settings-backdrop').addEventListener('click', closeSettings);

  // File input for custom wallpaper
  document.getElementById('wallpaper-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await handleWallpaperFile(file);
  });

  document.getElementById('btn-clear-wallpaper').addEventListener('click', async () => {
    state.prefs.activeWallpaperId = null;
    state.prefs.videoPaused = false;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    renderShaderGallery();
    renderWallpaperGallery();
    await applyActiveWallpaper();
    showToast('已恢复纯净无图底');
  });

  document.getElementById('btn-toggle-video').addEventListener('click', async () => {
    if (!state.activeVideoEl && !paperCtrl?.preset?.animated) return;
    state.prefs.videoPaused = !state.prefs.videoPaused;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    if (state.activeVideoEl) {
      if (state.prefs.videoPaused) {
        state.activeVideoEl.pause();
      } else {
        try { await state.activeVideoEl.play(); } catch {}
      }
    }
    if (paperCtrl?.preset?.animated) {
      paperCtrl.setPaused(state.prefs.videoPaused);
    }
    updateVideoControlUI();
    requestGlassSync();
  });

  document.getElementById('slider-shader-speed').addEventListener('input', (e) => {
    state.prefs.shaderSpeed = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-shader-speed').textContent = `${(state.prefs.shaderSpeed / 10).toFixed(1)}×`;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    if (paperCtrl) {
      paperCtrl.setSpeedMultiplier(state.prefs.shaderSpeed / 10);
      requestGlassSync();
    }
  });

  // Drag-and-drop wallpaper anywhere onto the New Tab window
  let dragDepth = 0;
  const overlay = document.getElementById('drop-overlay');
  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      dragDepth++;
      overlay.classList.remove('hidden');
    }
  });
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.classList.add('hidden');
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    overlay.classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (file) await handleWallpaperFile(file);
  });

  // Optical Material Sliders (live WebGL2 updates!)
  const updateMaterial = () => {
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    if (glass) glass.setMaterial(getMaterialFromPrefs(), false);
    requestGlassSync();
  };

  document.getElementById('slider-frost').addEventListener('input', (e) => {
    state.prefs.frost = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-frost').textContent = `${state.prefs.frost}%`;
    updateMaterial();
  });
  document.getElementById('slider-refract').addEventListener('input', (e) => {
    state.prefs.refraction = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-refract').textContent = String(state.prefs.refraction);
    updateMaterial();
  });
  document.getElementById('slider-disp').addEventListener('input', (e) => {
    state.prefs.dispersion = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-disp').textContent = (state.prefs.dispersion / 10).toFixed(1);
    updateMaterial();
  });
  document.getElementById('slider-brand').addEventListener('input', (e) => {
    state.prefs.brandStrength = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-brand').textContent = `${state.prefs.brandStrength}%`;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyBodyClasses();
  });
  document.getElementById('slider-dim').addEventListener('input', async (e) => {
    state.prefs.wallpaperDim = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-dim').textContent = `${state.prefs.wallpaperDim}%`;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    await applyActiveWallpaper({ dimOnly: true });
  });

  // Segmented controls
  const wireSeg = (id, key, onAfter) => {
    document.querySelectorAll(`#${id} button`).forEach(btn => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.val;
        state.prefs[key] = /^\d+$/.test(raw) ? Number(raw) : raw;
        saveJSON(STORAGE_KEYS.PREFS, state.prefs);
        syncSettingsControls();
        onAfter();
      });
    });
  };
  wireSeg('seg-clock-layout', 'clockLayout', () => {
    applyClockAppearance();
    requestAnimationFrame(() => {
      syncCategoryLensTarget(false);
      requestGlassSync();
    });
  });
  wireSeg('seg-clock-material', 'clockMaterial', () => {
    applyClockAppearance();
  });
  document.querySelectorAll('#clock-style-grid .clock-style-card').forEach(btn => {
    btn.addEventListener('click', () => {
      const style = btn.dataset.val;
      state.prefs.clockStyle = style;
      if (CLOCK_STYLE_DEFAULT_WEIGHT[style]) {
        state.prefs.clockWeight = CLOCK_STYLE_DEFAULT_WEIGHT[style];
      }
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      syncSettingsControls();
      applyClockAppearance();
    });
  });
  document.getElementById('slider-clock-weight')?.addEventListener('input', (e) => {
    state.prefs.clockWeight = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-clock-weight').textContent = String(state.prefs.clockWeight);
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyClockAppearance();
  });
  document.getElementById('slider-clock-opacity')?.addEventListener('input', (e) => {
    state.prefs.clockGlassOpacity = Number(e.target.value);
    updateRangeFill(e.target);
    document.getElementById('val-clock-opacity').textContent = `${state.prefs.clockGlassOpacity}%`;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyClockAppearance();
  });
  document.getElementById('slider-zen-scale')?.addEventListener('input', (e) => {
    setZenScale(Number(e.target.value), false);
  });
  document.getElementById('chk-clock-24h')?.addEventListener('change', (e) => {
    state.prefs.clock24h = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyClockAppearance();
  });
  document.getElementById('chk-clock-seconds')?.addEventListener('change', (e) => {
    state.prefs.clockSeconds = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyClockAppearance();
  });

  wireSeg('seg-perf', 'perfMode', async () => {
    const modeLabel = { eco: '省电低占 (30fps)', balanced: '平衡流畅 (智能帧率)', ultra: '极致画质 (原生刷新率)' }[state.prefs.perfMode] || '平衡';
    if (isPaperWallpaperId(state.prefs.activeWallpaperId)) {
      await applyActiveWallpaper();
    } else {
      requestGlassSync();
    }
    showToast(`性能档位已切换：${modeLabel}`);
  });
  wireSeg('seg-tone', 'tone', async () => {
    applyBodyClasses();
    if (glass) glass.setMaterial(getMaterialFromPrefs(), false);
    if (!state.prefs.activeWallpaperId) await applyActiveWallpaper();
    else requestGlassSync();
  });
  wireSeg('seg-density', 'density', () => {
    applyBodyClasses();
    requestGlassSync();
  });

  // Customizable Frequent Count (slider + numeric stepper + free input 0..36)
  document.getElementById('slider-freq-count')?.addEventListener('input', (e) => {
    setFreqCount(Number(e.target.value));
  });
  document.getElementById('input-freq-count')?.addEventListener('change', (e) => {
    setFreqCount(Number(e.target.value));
  });
  document.getElementById('btn-freq-dec')?.addEventListener('click', () => {
    setFreqCount((state.prefs.freqCount ?? 12) - 1);
  });
  document.getElementById('btn-freq-inc')?.addEventListener('click', () => {
    setFreqCount((state.prefs.freqCount ?? 12) + 1);
  });

  document.getElementById('chk-ipad-cursor').addEventListener('change', (e) => {
    state.prefs.ipadCursor = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    syncIpadCursor();
    showToast(state.prefs.ipadCursor ? '已开启 iPadOS 磁吸光标' : '已切换为系统光标');
  });
  document.getElementById('chk-show-counts').addEventListener('change', (e) => {
    state.prefs.showCounts = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    applyBodyClasses();
  });
  document.getElementById('chk-sort-cat-clicks').addEventListener('change', (e) => {
    state.prefs.sortCatByClicks = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    renderMainGrid();
  });

  // Smart bookmark sync & optional LLM config wiring
  document.getElementById('chk-chrome-sync')?.addEventListener('change', (e) => {
    state.prefs.chromeSyncEnabled = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    showToast(state.prefs.chromeSyncEnabled ? '已开启 Chrome 新星标自动分类收录' : '已暂停 Chrome 新星标自动同步');
  });
  document.getElementById('btn-import-chrome-all')?.addEventListener('click', () => {
    importAllChromeBookmarks({ replaceExisting: true, silentIfEmpty: false });
  });
  document.getElementById('btn-reorganize-bookmarks')?.addEventListener('click', () => {
    reorganizeAllBookmarks();
  });
  document.getElementById('btn-scan-expired')?.addEventListener('click', () => {
    scanExpiredBookmarks();
  });
  document.getElementById('btn-sync-chrome-now')?.addEventListener('click', () => {
    syncNewChromeBookmarks(true);
  });
  document.getElementById('btn-recal-colors')?.addEventListener('click', () => {
    recalibrateAllBookmarkColors();
  });
  document.getElementById('chk-llm-enabled')?.addEventListener('change', (e) => {
    state.prefs.llmEnabled = e.target.checked;
    saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    document.getElementById('llm-config-fields')?.classList.toggle('hidden', !state.prefs.llmEnabled);
  });
  const bindLlmInput = (id, key) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      state.prefs[key] = e.target.value.trim();
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
    });
  };
  bindLlmInput('llm-base-url', 'llmBaseUrl');
  bindLlmInput('llm-api-key', 'llmApiKey');
  bindLlmInput('llm-model', 'llmModel');
  document.getElementById('btn-test-llm')?.addEventListener('click', async () => {
    try {
      showToast('正在测试模型连通性…');
      const res = await classifyBookmarkWithLLM('https://github.com/vercel/next.js', 'Next.js by Vercel', state.categories, getLlmConfig());
      showToast(`✓ 模型正常：${res.title} → ${getCategoryName(res.cat)}`, 3200);
    } catch (err) {
      showToast(`测试失败：${err?.message || '请检查地址、Key 与模型名'}`, 3400);
    }
  });

  // Bookmark maintenance buttons
  document.getElementById('btn-add-bm').addEventListener('click', () => {
    closeSettings();
    openEditModal(null);
  });
  document.getElementById('btn-export-data').addEventListener('click', () => {
    const safePrefs = { ...state.prefs, llmApiKey: '' };
    const dump = {
      exportedAt: new Date().toISOString(),
      categories: state.categories.filter(c => !c.optional),
      prefs: safePrefs,
      clicks: state.clicks,
      bookmarks: state.bookmarks,
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `liquid-glass-newtab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast('已导出备份文件');
  });
  document.getElementById('import-json-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.categories) && parsed.categories.length) {
        state.categories = ensureCategoriesWithExpired(parsed.categories, state.categories);
        saveJSON(STORAGE_KEYS.CATEGORIES_OVERRIDE, state.categories.filter(c => !c.optional));
      }
      if (Array.isArray(parsed.bookmarks)) {
        state.bookmarks = parsed.bookmarks;
        persistBookmarks();
      }
      if (parsed.clicks && typeof parsed.clicks === 'object') {
        state.clicks = parsed.clicks;
        saveJSON(STORAGE_KEYS.CLICKS, state.clicks);
      }
      if (parsed.prefs && typeof parsed.prefs === 'object') {
        state.prefs = { ...DEFAULT_PREFS, ...parsed.prefs };
        saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      }
      applyBodyClasses();
      renderCategoryBar(false);
      renderSubBar();
      renderFrequent();
      renderMainGrid();
      syncSettingsControls();
      showToast('备份已恢复');
      // Hydrate missing icons/colors cleanly after importing a curated JSON without embedded data URLs
      const needIcons = state.bookmarks.filter(b => !b.icon || isFaviconProxyUrl(b.icon));
      if (needIcons.length) progressiveExtractColors(needIcons);
    } catch {
      showToast('备份 JSON 格式无效');
    }
  });
  document.getElementById('btn-reset-clicks').addEventListener('click', () => {
    state.clicks = {};
    saveJSON(STORAGE_KEYS.CLICKS, state.clicks);
    renderFrequent();
    renderMainGrid();
    showToast('点击统计已清零');
  });

  // Context menu actions
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctx-menu')) closeContextMenu();
  });
  document.getElementById('ctx-menu').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || !state.ctxTargetId) return;
    const id = state.ctxTargetId;
    const bm = state.bookmarks.find(b => b.id === id);
    closeContextMenu();
    if (!bm) return;

    const act = btn.dataset.act;
    if (act === 'open-tab') {
      recordClick(id);
      window.open(bm.url, '_blank', 'noopener');
      renderFrequent();
      renderMainGrid();
    } else if (act === 'pin') {
      togglePinBookmark(id);
    } else if (act === 'edit') {
      openEditModal(id);
    } else if (act === 'copy') {
      navigator.clipboard?.writeText(bm.url);
      showToast('已复制网址');
    } else if (act === 'zero') {
      delete state.clicks[id];
      saveJSON(STORAGE_KEYS.CLICKS, state.clicks);
      renderFrequent();
      renderMainGrid();
      showToast(`已清零「${bm.title}」点击次数`);
    } else if (act === 'delete') {
      state.bookmarks = state.bookmarks.filter(b => b.id !== id);
      persistBookmarks();
      renderCategoryBar(false);
      renderSubBar();
      renderFrequent();
      renderMainGrid();
      showToast(`已删除「${bm.title}」`);
    }
  });

  // Edit modal + live smart URL auto-classification & icon color extraction
  document.getElementById('btn-close-edit').addEventListener('click', closeEditModal);
  document.getElementById('btn-cancel-edit').addEventListener('click', closeEditModal);
  document.getElementById('edit-backdrop').addEventListener('click', closeEditModal);
  document.getElementById('edit-color').addEventListener('input', (e) => {
    document.getElementById('edit-color-hex').value = e.target.value.toUpperCase();
  });
  document.getElementById('edit-color-hex').addEventListener('input', (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      document.getElementById('edit-color').value = e.target.value;
    }
  });
  document.getElementById('edit-title')?.addEventListener('input', () => {
    state.modalAutoFilledTitle = false;
  });
  document.getElementById('edit-desc')?.addEventListener('input', () => {
    state.modalAutoFilledDesc = false;
  });

  let urlAnalyzeTimer = 0;
  document.getElementById('edit-url')?.addEventListener('input', () => {
    if (document.getElementById('edit-id').value) return; // Don't overwrite existing bookmark on casual edit
    clearTimeout(urlAnalyzeTimer);
    urlAnalyzeTimer = setTimeout(() => {
      runSmartAnalyzeModal({ useLlm: false, fetchIcon: true, onlyFillEmpty: true });
    }, 380);
  });
  document.getElementById('edit-url')?.addEventListener('paste', () => {
    if (document.getElementById('edit-id').value) return;
    clearTimeout(urlAnalyzeTimer);
    setTimeout(() => {
      runSmartAnalyzeModal({ useLlm: isLlmConfigured(), fetchIcon: true, onlyFillEmpty: true });
    }, 30);
  });

  document.getElementById('btn-reextract-color')?.addEventListener('click', async () => {
    const url = document.getElementById('edit-url').value.trim();
    if (!/^https?:\/\//i.test(url)) {
      showToast('请先输入完整网址（含 https://）');
      return;
    }
    setEditSmartStatus('正在抓取真实网站图标并分析主题色…');
    const res = await resolveIconAndColorForUrl(url);
    if (res.icon) {
      document.getElementById('edit-icon-val').value = res.icon;
      document.getElementById('edit-icon-preview').src = res.icon;
    }
    if (res.color) setEditModalColor(res.color);
    setEditSmartStatus(`✓ 已更新真实图标与主题色 ${res.color}`);
    showToast(`已提取主题色 ${res.color}`);
  });

  document.getElementById('btn-llm-classify')?.addEventListener('click', () => {
    const url = document.getElementById('edit-url').value.trim();
    if (!/^https?:\/\//i.test(url)) {
      showToast('请先输入完整网址（含 https://）');
      return;
    }
    runSmartAnalyzeModal({ useLlm: isLlmConfigured(), fetchIcon: true, onlyFillEmpty: false });
  });

  document.getElementById('edit-icon-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = objUrl;
      });
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const dataUrl = c.toDataURL('image/png');
      document.getElementById('edit-icon-val').value = dataUrl;
      document.getElementById('edit-icon-preview').src = dataUrl;
      const extracted = extractDominantColorFromImage(img);
      if (extracted?.hex) {
        setEditModalColor(extracted.hex);
        setEditSmartStatus(`✓ 已应用自定义图标并提取主题色 ${extracted.hex}`);
      } else {
        setEditSmartStatus('✓ 已应用自定义图标');
      }
    } catch {
      showToast('图标文件无法解析，请换用 PNG / SVG / WebP');
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  });

  document.getElementById('edit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-id').value;
    const title = document.getElementById('edit-title').value.trim();
    const desc = document.getElementById('edit-desc').value.trim();
    const url = document.getElementById('edit-url').value.trim();
    const cat = document.getElementById('edit-cat').value;
    const sub = document.getElementById('edit-sub').value.trim() || '常用';
    const color = document.getElementById('edit-color').value;
    const iconVal = document.getElementById('edit-icon-val').value.trim();

    if (id) {
      const target = state.bookmarks.find(b => b.id === id);
      if (target) {
        const colorChanged = color.toUpperCase() !== (target.color || '').toUpperCase();
        const catChanged = cat !== target.cat;
        Object.assign(target, { title, desc, url, cat, sub, color });
        if (iconVal) {
          target.icon = iconVal;
          target.iconIsCustomSvg = iconVal.startsWith('data:image/svg');
        }
        if (colorChanged) target.colorEdited = true;
        if (catChanged) {
          target.catEdited = true;
          if (cat !== EXPIRED_CATEGORY_ID) delete target.expiredReason;
        }
      }
      showToast(`已更新「${title}」`);
    } else {
      state.bookmarks.unshift({
        id: 'bm_custom_' + Date.now(),
        cat, sub, title, desc, url, color,
        ...(iconVal ? { icon: iconVal, iconIsCustomSvg: iconVal.startsWith('data:image/svg') } : {}),
        starterRank: null,
      });
      state.prefs.activeCat = cat;
      state.activeSub = '全部';
      saveJSON(STORAGE_KEYS.PREFS, state.prefs);
      showToast(`已添加至「${getCategoryName(cat)}」：${title}`);
    }
    persistBookmarks();
    closeEditModal();
    renderCategoryBar(false);
    renderSubBar();
    renderFrequent();
    renderMainGrid();
  });

  // Global Ctrl+V paste URL anywhere on page -> instant Smart Add Bookmark
  window.addEventListener('paste', (e) => {
    if (state.zenMode) return;
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
    if (document.getElementById('edit-modal')?.classList.contains('is-open')) return;
    const text = (e.clipboardData?.getData('text/plain') || '').trim();
    if (/^https?:\/\/\S+$/i.test(text) && !/\s/.test(text)) {
      e.preventDefault();
      closeSettings();
      openEditModal(null, text);
    }
  });

  // Re-sync WebGL2 geometry smoothly on scroll / resize / horizontal bar scroll / Esc
  window.addEventListener('scroll', requestGlassSync, { passive: true });
  window.addEventListener('resize', () => {
    syncCategoryLensTarget(false);
    requestGlassSync();
    if (state.tourOpen) positionTourStep(state.tourStep);
  }, { passive: true });
  document.getElementById('category-bar').addEventListener('scroll', requestGlassSync, { passive: true });

  // Auto-pause live video & RAF when tab is hidden OR window loses focus (0% GPU while gaming/working!)
  const pauseForIdle = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (state.activeVideoEl && !state.activeVideoEl.paused) {
      state.activeVideoEl.pause();
    }
  };
  const resumeFromIdle = () => {
    if (document.hidden) return;
    if (state.activeVideoEl && !state.prefs.videoPaused && state.activeVideoEl.paused) {
      state.activeVideoEl.play().catch(() => {});
    }
    state.lastLiveRenderAt = 0;
    requestGlassSync();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseForIdle();
    else {
      state.windowBlurred = false;
      resumeFromIdle();
    }
  });
  window.addEventListener('blur', () => {
    state.windowBlurred = true;
    if (getPerfProfile().pauseOnBlur) pauseForIdle();
  });
  window.addEventListener('focus', () => {
    if (!state.windowBlurred) return;
    state.windowBlurred = false;
    resumeFromIdle();
  });
  document.documentElement.addEventListener('pointerenter', () => {
    if (!state.windowBlurred) return;
    state.windowBlurred = false;
    resumeFromIdle();
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.tourOpen) {
        closeTour(false);
        return;
      }
      if (state.zenMode) {
        setZenMode(false);
        return;
      }
      closeContextMenu();
      closeSettings();
      closeEditModal();
      closeNotes();
    }
  });
}

/* ============================================================================
   BOOT
   ============================================================================ */
async function boot() {
  try {
    // Immediately align body polarity with synchronous early-paint.js (zero flash!)
    const bootDark = document.documentElement.dataset.bootTone !== 'light';
    state.detectedDark = bootDark;
    document.body.classList.toggle('tone-dark', bootDark);
    document.body.classList.toggle('tone-light', !bootDark);

    startPreciseClock();
    initNotes();
    syncFullscreenUI();

    state.prefs = { ...DEFAULT_PREFS, ...loadJSON(STORAGE_KEYS.PREFS, {}) };
    state.prefs.activeWallpaperId = normalizePaperWallpaperId(state.prefs.activeWallpaperId);
    state.clicks = loadJSON(STORAGE_KEYS.CLICKS, {});

    // Initialize WebGL2 engine immediately in parallel with JSON fetches for fastest possible first paint
    paperCtrl = new PaperWallpaperController(document.getElementById('paper-shader-host'));
    initWebGLGlass();

    const [resp] = await Promise.all([
      fetch('./data/bookmarks.json'),
      loadPaperPresets(),
    ]);
    if (!resp.ok) throw new Error(`Failed to load bookmarks.json: ${resp.status}`);
    const bundled = await resp.json();
    const savedCats = loadJSON(STORAGE_KEYS.CATEGORIES_OVERRIDE, null);
    state.categories = ensureCategoriesWithExpired(savedCats, bundled.categories);
    const savedOverride = loadJSON(STORAGE_KEYS.BOOKMARKS_OVERRIDE, null);
    let didIconMigration = false;
    if (Array.isArray(savedOverride) && savedOverride.length) {
      const bundledById = new Map(bundled.bookmarks.map(b => [b.id, b]));
      const needsColorSync = localStorage.getItem(STORAGE_KEYS.COLOR_CAL_VER) !== COLOR_CAL_VERSION;
      didIconMigration = needsColorSync;
      state.bookmarks = savedOverride.map(b => {
        const src = bundledById.get(b.id);
        const next = { ...b };
        if (needsColorSync) {
          next.iconProbeAt = 0;
          if (isFaviconProxyUrl(next.icon)) {
            delete next.icon;
            delete next.iconIsCustomSvg;
          }
        }
        if (src) {
          if (!next.icon) {
            next.icon = src.icon;
            next.iconIsCustomSvg = src.iconIsCustomSvg;
          }
          if (needsColorSync && !next.colorEdited && src.color) {
            next.color = src.color;
          }
        }
        return next;
      });
      if (needsColorSync) {
        persistBookmarks();
        try { localStorage.setItem(STORAGE_KEYS.COLOR_CAL_VER, COLOR_CAL_VERSION); } catch {}
      }
    } else {
      state.bookmarks = bundled.bookmarks;
      try { localStorage.setItem(STORAGE_KEYS.COLOR_CAL_VER, COLOR_CAL_VERSION); } catch {}
    }

    // Render bookmarks immediately so UI never waits on IndexedDB/WebGL
    applyBodyClasses();
    bindGlobalEvents();
    renderCategoryBar(false);
    renderSubBar();
    renderFrequent();
    renderMainGrid();
    syncIpadCursor();

    const hydrateStoredWallpapers = async () => {
      const storedWps = await Promise.race([
        idbGetAllWallpapers(),
        new Promise(res => setTimeout(() => res([]), 1500)),
      ]);
      storedWps.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      state.wallpapers = storedWps.map(w => ({
        ...w,
        url: URL.createObjectURL(w.blob),
        thumbUrl: w.thumbBlob ? URL.createObjectURL(w.thumbBlob) : null,
      }));
    };

    // Instant first paint for built-in Paper Shaders or neutral backdrop (don't block on IndexedDB!)
    const activeId = state.prefs.activeWallpaperId;
    if (!activeId || isPaperWallpaperId(activeId)) {
      await applyActiveWallpaper();
      hydrateStoredWallpapers().then(() => {
        if (document.getElementById('settings-sheet').classList.contains('is-open')) {
          renderWallpaperGallery();
        }
      });
    } else {
      await hydrateStoredWallpapers();
      await applyActiveWallpaper();
    }

    // First-run OSS UX: if user has real Chrome bookmarks, immediately replace the public demo starter sites!
    if (!Array.isArray(savedOverride) || !savedOverride.length) {
      await importAllChromeBookmarks({ replaceExisting: true, silentIfEmpty: true });
    }

    // Listen for newly starred Chrome bookmarks (strictly after initial watermark)
    setupChromeBookmarkSync();

    // After an icon-engine upgrade, gently hydrate any bookmarks lacking a real cached icon in background
    if (didIconMigration) {
      for (const bm of state.bookmarks) {
        if (isFaviconProxyUrl(bm.icon)) enqueueIconHydration(bm);
      }
    }

    // Final settled layout sync once fonts/layout settle
    requestAnimationFrame(() => {
      syncCategoryLensTarget(false);
      requestGlassSync();
    });
    setTimeout(() => {
      syncCategoryLensTarget(false);
      requestGlassSync();
    }, 150);

    // Launch step-by-step interactive onboarding tour on first run unless user checked "不再提醒"
    if (localStorage.getItem(STORAGE_KEYS.TOUR_DISMISSED) !== '1') {
      setTimeout(() => {
        if (!state.zenMode && !document.getElementById('settings-sheet')?.classList.contains('is-open')) {
          startTour(0);
        }
      }, 650);
    }
  } catch (err) {
    console.error('[LiquidGlassNewTab] boot error:', err);
  }
}

boot();
