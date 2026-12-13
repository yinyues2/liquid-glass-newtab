/**
 * Paper Shaders Dynamic Wallpaper Catalog & Engine Controller (Full 106-Preset Suite)
 * Powered by open-source paper-design/shaders (v0.0.84, Apache-2.0).
 *
 * Covers all 23 standalone wallpaper shaders (98 official presets) + Water & Fluted Glass (8 presets)
 * from https://shaders.paper.design/, with pre-rendered real WebGL2 thumbnails and GPU-to-GPU
 * live refraction into Apple V2 Liquid Glass.
 */

import {
  ShaderMount,
  ShaderFitOptions,
  getShaderColorFromString,
  getShaderNoiseTexture,
  emptyPixel,
  WarpPatterns,
  GrainGradientShapes,
  DitheringShapes,
  DitheringTypes,
  PulsingBorderAspectRatios,
  DotGridShapes,
  LiquidMetalShapes,
  GemSmokeShapes,
  GlassDistortionShapes,
  GlassGridShapes,
  meshGradientFragmentShader,
  warpFragmentShader,
  grainGradientFragmentShader,
  godRaysFragmentShader,
  colorPanelsFragmentShader,
  neuroNoiseFragmentShader,
  smokeRingFragmentShader,
  simplexNoiseFragmentShader,
  metaballsFragmentShader,
  swirlFragmentShader,
  voronoiFragmentShader,
  perlinNoiseFragmentShader,
  liquidMetalFragmentShader,
  gemSmokeFragmentShader,
  pulsingBorderFragmentShader,
  dotOrbitFragmentShader,
  spiralFragmentShader,
  ditheringFragmentShader,
  wavesFragmentShader,
  staticMeshGradientFragmentShader,
  staticRadialGradientFragmentShader,
  dotGridFragmentShader,
  paperTextureFragmentShader,
  waterFragmentShader,
  flutedGlassFragmentShader,
} from './vendor/paper-shaders/index.js';

export const PAPER_GROUPS = [
  { id: 'featured', name: '精选' },
  { id: 'gradient', name: '流光渐变' },
  { id: 'fluid',    name: '流体光影' },
  { id: 'organic',  name: '有机波纹' },
  { id: 'geo',      name: '艺术几何' },
  { id: 'all',      name: '全部 106' },
];

// Backward-compatible mapping from v4 short IDs to full canonical preset IDs
const LEGACY_ID_MAP = {
  'paper:mesh-silk': 'paper:mesh-gradient:default',
  'paper:mesh-beach': 'paper:mesh-gradient:beach',
  'paper:mesh-purple': 'paper:mesh-gradient:purple',
  'paper:warp-violet': 'paper:warp:default',
  'paper:warp-nectar': 'paper:warp:nectar',
  'paper:warp-passion': 'paper:warp:passion',
  'paper:grain-aurora': 'paper:grain-gradient:default',
  'paper:grain-wave': 'paper:grain-gradient:wave',
  'paper:godrays-aurora': 'paper:god-rays:default',
  'paper:godrays-ether': 'paper:god-rays:ether',
  'paper:panels-prism': 'paper:color-panels:default',
  'paper:panels-glass': 'paper:color-panels:glass',
  'paper:neuro-electric': 'paper:neuro-noise:default',
  'paper:smoke-solar': 'paper:smoke-ring:solar',
  'paper:smoke-cloud': 'paper:smoke-ring:cloud',
  'paper:simplex-bubble': 'paper:simplex-noise:bubblegum',
  'paper:metaballs-nebula': 'paper:metaballs:background',
  'paper:swirl-candy': 'paper:swirl:candy',
  'paper:voronoi-bubbles': 'paper:voronoi:bubbles',
  'paper:perlin-water': 'paper:perlin-noise:nintendo-water',
  'paper:liquid-metal': 'paper:liquid-metal:backdrop',
  'paper:gem-smoke': 'paper:gem-smoke:infrared',
  'paper:pulsing-aurora': 'paper:pulsing-border:northern-lights',
  'paper:dot-orbit-shine': 'paper:dot-orbit:shine',
  'paper:spiral-droplet': 'paper:spiral:droplet',
  'paper:dithering-warp': 'paper:dithering:warp',
  'paper:waves-minimal': 'paper:waves:tangled-up',
  'paper:static-mesh-sea': 'paper:static-mesh-gradient:sea',
  'paper:static-radial-glow': 'paper:static-radial-gradient:default',
  'paper:dot-grid-luxe': 'paper:dot-grid:wallpaper',
};

let presetsCache = [];
let cachedNoiseImg = null;
let cachedEmptyImg = null;
let cachedArtImg = null;

function loadImageOnce(img) {
  if (img.complete && img.naturalWidth > 0) return Promise.resolve(img);
  return new Promise((resolve) => {
    const done = () => resolve(img);
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  });
}

function buildDefaultArtDataUrl() {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');
  // Luminous Apple-style twilight coastal aurora gradient canvas for Water & Fluted Glass shaders
  const bg = ctx.createLinearGradient(0, 0, 1280, 720);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.32, '#1e3a8a');
  bg.addColorStop(0.62, '#7c3aed');
  bg.addColorStop(0.84, '#ec4899');
  bg.addColorStop(1, '#fbbf24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1280, 720);

  const orbs = [
    [280, 220, 340, 'rgba(56, 189, 248, 0.72)'],
    [760, 180, 380, 'rgba(244, 114, 182, 0.65)'],
    [980, 480, 420, 'rgba(251, 191, 36, 0.62)'],
    [420, 560, 360, 'rgba(129, 140, 248, 0.58)'],
    [640, 360, 260, 'rgba(255, 255, 255, 0.35)'],
  ];
  for (const [x, y, r, col] of orbs) {
    const g = ctx.createRadialGradient(x, y, 8, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1280, 720);
  }
  return c.toDataURL('image/jpeg', 0.92);
}

async function ensureSharedTextures({ needsNoise = false, needsEmpty = false, needsArt = false } = {}) {
  const pending = [];
  if (needsNoise) {
    if (!cachedNoiseImg) cachedNoiseImg = getShaderNoiseTexture();
    pending.push(loadImageOnce(cachedNoiseImg));
  }
  if (needsEmpty) {
    if (!cachedEmptyImg) {
      cachedEmptyImg = new Image();
      cachedEmptyImg.src = emptyPixel;
    }
    pending.push(loadImageOnce(cachedEmptyImg));
  }
  if (needsArt) {
    if (!cachedArtImg) {
      cachedArtImg = new Image();
      cachedArtImg.src = buildDefaultArtDataUrl();
    }
    pending.push(loadImageOnce(cachedArtImg));
  }
  if (pending.length) await Promise.all(pending);
  return {
    noiseTexture: cachedNoiseImg,
    emptyImage: cachedEmptyImg,
    artImage: cachedArtImg,
  };
}

function sizing(p) {
  return {
    u_fit: ShaderFitOptions[p.fit ?? 'contain'] ?? 0,
    u_scale: p.scale ?? 1,
    u_rotation: p.rotation ?? 0,
    u_offsetX: p.offsetX ?? 0,
    u_offsetY: p.offsetY ?? 0,
    u_originX: p.originX ?? 0.5,
    u_originY: p.originY ?? 0.5,
    u_worldWidth: p.worldWidth ?? 0,
    u_worldHeight: p.worldHeight ?? 0,
  };
}

const ENGINE_BUILDERS = {
  'mesh-gradient': {
    shader: meshGradientFragmentShader,
    build: (p) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_distortion: p.distortion,
      u_swirl: p.swirl,
      u_grainMixer: p.grainMixer ?? 0,
      u_grainOverlay: p.grainOverlay ?? 0,
      ...sizing(p),
    }),
  },
  'warp': {
    shader: warpFragmentShader,
    build: (p, tex) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_proportion: p.proportion,
      u_softness: p.softness,
      u_distortion: p.distortion,
      u_swirl: p.swirl,
      u_swirlIterations: p.swirlIterations,
      u_shapeScale: p.shapeScale,
      u_shape: WarpPatterns[p.shape] ?? 0,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'grain-gradient': {
    shader: grainGradientFragmentShader,
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_softness: p.softness,
      u_intensity: p.intensity,
      u_noise: p.noise,
      u_shape: GrainGradientShapes[p.shape] ?? 0,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'god-rays': {
    shader: godRaysFragmentShader,
    build: (p, tex) => ({
      u_colorBloom: getShaderColorFromString(p.colorBloom),
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_density: p.density,
      u_spotty: p.spotty,
      u_midIntensity: p.midIntensity,
      u_midSize: p.midSize,
      u_intensity: p.intensity,
      u_bloom: p.bloom,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'color-panels': {
    shader: colorPanelsFragmentShader,
    build: (p) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_angle1: p.angle1,
      u_angle2: p.angle2,
      u_length: p.length,
      u_edges: Boolean(p.edges),
      u_blur: p.blur,
      u_fadeIn: p.fadeIn,
      u_fadeOut: p.fadeOut,
      u_density: p.density,
      u_gradient: p.gradient,
      ...sizing(p),
    }),
  },
  'liquid-metal': {
    shader: liquidMetalFragmentShader,
    mipmaps: ['u_image'],
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorTint: getShaderColorFromString(p.colorTint),
      u_image: tex.emptyImage,
      u_contour: p.contour,
      u_distortion: p.distortion,
      u_softness: p.softness,
      u_repetition: p.repetition,
      u_shiftRed: p.shiftRed,
      u_shiftBlue: p.shiftBlue,
      u_angle: p.angle,
      u_isImage: false,
      u_shape: LiquidMetalShapes[p.shape] ?? 0,
      ...sizing(p),
    }),
  },
  'gem-smoke': {
    shader: gemSmokeFragmentShader,
    mipmaps: ['u_image'],
    build: (p, tex) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorInner: getShaderColorFromString(p.colorInner),
      u_image: tex.emptyImage,
      u_innerDistortion: p.innerDistortion,
      u_outerDistortion: p.outerDistortion,
      u_outerGlow: p.outerGlow,
      u_innerGlow: p.innerGlow,
      u_offset: p.offset,
      u_angle: p.angle,
      u_size: p.size,
      u_isImage: false,
      u_shape: GemSmokeShapes[p.shape] ?? 0,
      ...sizing(p),
    }),
  },
  'smoke-ring': {
    shader: smokeRingFragmentShader,
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_noiseScale: p.noiseScale,
      u_thickness: p.thickness,
      u_radius: p.radius,
      u_innerShape: p.innerShape,
      u_noiseIterations: p.noiseIterations,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'neuro-noise': {
    shader: neuroNoiseFragmentShader,
    build: (p) => ({
      u_colorFront: getShaderColorFromString(p.colorFront),
      u_colorMid: getShaderColorFromString(p.colorMid),
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_brightness: p.brightness,
      u_contrast: p.contrast,
      ...sizing(p),
    }),
  },
  'metaballs': {
    shader: metaballsFragmentShader,
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_size: p.size,
      u_count: p.count,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'simplex-noise': {
    shader: simplexNoiseFragmentShader,
    build: (p) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_stepsPerColor: p.stepsPerColor,
      u_softness: p.softness,
      ...sizing(p),
    }),
  },
  'swirl': {
    shader: swirlFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_bandCount: p.bandCount,
      u_twist: p.twist,
      u_center: p.center,
      u_proportion: p.proportion,
      u_softness: p.softness,
      u_noiseFrequency: p.noiseFrequency,
      u_noise: p.noise,
      ...sizing(p),
    }),
  },
  'voronoi': {
    shader: voronoiFragmentShader,
    build: (p, tex) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_stepsPerColor: p.stepsPerColor,
      u_colorGlow: getShaderColorFromString(p.colorGlow),
      u_colorGap: getShaderColorFromString(p.colorGap),
      u_distortion: p.distortion,
      u_gap: p.gap,
      u_glow: p.glow,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'pulsing-border': {
    shader: pulsingBorderFragmentShader,
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_roundness: p.roundness,
      u_thickness: p.thickness,
      u_marginLeft: p.marginLeft ?? p.margin ?? 0,
      u_marginRight: p.marginRight ?? p.margin ?? 0,
      u_marginTop: p.marginTop ?? p.margin ?? 0,
      u_marginBottom: p.marginBottom ?? p.margin ?? 0,
      u_aspectRatio: PulsingBorderAspectRatios[p.aspectRatio] ?? 0,
      u_softness: p.softness,
      u_intensity: p.intensity,
      u_bloom: p.bloom,
      u_spots: p.spots,
      u_spotSize: p.spotSize,
      u_pulse: p.pulse,
      u_smoke: p.smoke,
      u_smokeSize: p.smokeSize,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'perlin-noise': {
    shader: perlinNoiseFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorFront: getShaderColorFromString(p.colorFront),
      u_proportion: p.proportion,
      u_softness: p.softness ?? 0.1,
      u_octaveCount: p.octaveCount ?? 1,
      u_persistence: p.persistence ?? 1,
      u_lacunarity: p.lacunarity ?? 1.5,
      ...sizing(p),
    }),
  },
  'dot-orbit': {
    shader: dotOrbitFragmentShader,
    build: (p, tex) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_size: p.size,
      u_sizeRange: p.sizeRange,
      u_spreading: p.spreading,
      u_stepsPerColor: p.stepsPerColor,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'spiral': {
    shader: spiralFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorFront: getShaderColorFromString(p.colorFront),
      u_density: p.density,
      u_distortion: p.distortion,
      u_strokeWidth: p.strokeWidth,
      u_strokeTaper: p.strokeTaper,
      u_strokeCap: p.strokeCap,
      u_noiseFrequency: p.noiseFrequency,
      u_noise: p.noise,
      u_softness: p.softness,
      ...sizing(p),
    }),
  },
  'dithering': {
    shader: ditheringFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorFront: getShaderColorFromString(p.colorFront),
      u_shape: DitheringShapes[p.shape] ?? 0,
      u_type: DitheringTypes[p.type] ?? 0,
      u_pxSize: p.size ?? p.pxSize ?? 2,
      ...sizing(p),
    }),
  },
  'waves': {
    shader: wavesFragmentShader,
    build: (p) => ({
      u_colorFront: getShaderColorFromString(p.colorFront),
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_shape: p.shape,
      u_frequency: p.frequency,
      u_amplitude: p.amplitude,
      u_spacing: p.spacing,
      u_proportion: p.proportion,
      u_softness: p.softness,
      ...sizing(p),
    }),
  },
  'static-mesh-gradient': {
    shader: staticMeshGradientFragmentShader,
    build: (p) => ({
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_positions: p.positions,
      u_waveX: p.waveX,
      u_waveXShift: p.waveXShift,
      u_waveY: p.waveY,
      u_waveYShift: p.waveYShift,
      u_mixing: p.mixing,
      u_grainMixer: p.grainMixer ?? 0,
      u_grainOverlay: p.grainOverlay ?? 0,
      ...sizing(p),
    }),
  },
  'static-radial-gradient': {
    shader: staticRadialGradientFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colors: p.colors.map(getShaderColorFromString),
      u_colorsCount: p.colors.length,
      u_radius: p.radius,
      u_focalDistance: p.focalDistance,
      u_focalAngle: p.focalAngle,
      u_falloff: p.falloff,
      u_mixing: p.mixing,
      u_distortion: p.distortion,
      u_distortionShift: p.distortionShift,
      u_distortionFreq: p.distortionFreq,
      u_grainMixer: p.grainMixer ?? 0,
      u_grainOverlay: p.grainOverlay ?? 0,
      ...sizing(p),
    }),
  },
  'dot-grid': {
    shader: dotGridFragmentShader,
    build: (p) => ({
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorFill: getShaderColorFromString(p.colorFill),
      u_colorStroke: getShaderColorFromString(p.colorStroke),
      u_dotSize: p.size,
      u_gapX: p.gapX,
      u_gapY: p.gapY,
      u_strokeWidth: p.strokeWidth,
      u_sizeRange: p.sizeRange,
      u_opacityRange: p.opacityRange,
      u_shape: DotGridShapes[p.shape] ?? 0,
      ...sizing(p),
    }),
  },
  'paper-texture': {
    shader: paperTextureFragmentShader,
    mipmaps: ['u_image'],
    build: (p, tex) => ({
      u_image: tex.emptyImage,
      u_isImage: false,
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorPaper: getShaderColorFromString(p.colorPaper),
      u_colorShadow: getShaderColorFromString(p.colorShadow),
      u_blending: p.blending,
      u_distortion: p.distortion,
      u_clip: Boolean(p.clip),
      u_angle: p.angle,
      u_seed: p.seed,
      u_roughness: p.roughness,
      u_roughnessSize: p.roughnessSize,
      u_roughnessRows: p.roughnessRows,
      u_fiber: p.fiber,
      u_fiberSize: p.fiberSize ?? 0.2,
      u_folds: p.folds,
      u_foldSizeX: p.foldSizeX,
      u_foldSizeY: p.foldSizeY,
      u_foldOffsetX: p.foldOffsetX,
      u_foldOffsetY: p.foldOffsetY,
      u_wrinkles: p.wrinkles,
      u_wrinkleSize: p.wrinkleSize,
      u_crumples: p.crumples,
      u_crumpleCount: p.crumpleCount ?? 5,
      u_drops: p.drops,
      u_noiseTexture: tex.noiseTexture,
      ...sizing(p),
    }),
  },
  'water': {
    shader: waterFragmentShader,
    mipmaps: ['u_image'],
    build: (p, tex) => ({
      u_image: tex.artImage,
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorHighlight: getShaderColorFromString(p.colorHighlight),
      u_highlights: p.highlights,
      u_layering: p.layering,
      u_waves: p.waves,
      u_edges: p.edges,
      u_caustic: p.caustic,
      u_size: p.size ?? 1,
      ...sizing(p),
    }),
  },
  'fluted-glass': {
    shader: flutedGlassFragmentShader,
    mipmaps: ['u_image'],
    build: (p, tex) => ({
      u_image: tex.artImage,
      u_colorBack: getShaderColorFromString(p.colorBack),
      u_colorShadow: getShaderColorFromString(p.colorShadow),
      u_colorHighlight: getShaderColorFromString(p.colorHighlight),
      u_shadows: p.shadows,
      u_size: p.size ?? 0.5,
      u_angle: p.angle,
      u_distortion: p.distortion,
      u_shift: p.shift,
      u_blur: p.blur,
      u_edges: p.edges,
      u_stretch: p.stretch,
      u_distortionShape: GlassDistortionShapes[p.distortionShape] ?? 0,
      u_highlights: p.highlights,
      u_shape: GlassGridShapes[p.shape] ?? 0,
      u_marginLeft: p.marginLeft ?? p.margin ?? 0,
      u_marginRight: p.marginRight ?? p.margin ?? 0,
      u_marginTop: p.marginTop ?? p.margin ?? 0,
      u_marginBottom: p.marginBottom ?? p.margin ?? 0,
      u_grainMixer: p.grainMixer ?? 0,
      u_grainOverlay: p.grainOverlay ?? 0,
      ...sizing(p),
    }),
  },
};

export async function loadPaperPresets() {
  if (presetsCache.length) return presetsCache;
  const resp = await fetch('./data/paper-presets.json');
  if (!resp.ok) throw new Error(`Failed to load paper-presets.json: ${resp.status}`);
  const data = await resp.json();
  presetsCache = data.presets || [];
  return presetsCache;
}

export function getPaperPresets() {
  return presetsCache;
}

export function normalizePaperWallpaperId(id) {
  if (!id || typeof id !== 'string') return id;
  return LEGACY_ID_MAP[id] || id;
}

export function isPaperWallpaperId(id) {
  return typeof id === 'string' && id.startsWith('paper:');
}

export function getPaperWallpaperById(id) {
  const norm = normalizePaperWallpaperId(id);
  return presetsCache.find(p => p.id === norm) || null;
}

export class PaperWallpaperController {
  constructor(hostEl) {
    this.hostEl = hostEl;
    this.mount = null;
    this.preset = null;
    this.speedMultiplier = 1;
    this.paused = false;
    this.effectiveSpeed = 0;
  }

  get canvas() {
    return this.mount?.canvasElement || null;
  }

  get isAnimated() {
    return Boolean(this.preset?.animated && !this.paused && this.effectiveSpeed > 0);
  }

  _recomputeEffectiveSpeed() {
    if (!this.preset) { this.effectiveSpeed = 0; return; }
    const baseSpeed = this.preset.params.speed ?? (this.preset.animated ? 1 : 0);
    this.effectiveSpeed = this.preset.animated && !this.paused ? baseSpeed * this.speedMultiplier : 0;
  }

  async activate(presetId, { speedMultiplier = 1, paused = false, width = 0, height = 0, maxPixels = 1024 * 576, initialFrame = 2500 } = {}) {
    await loadPaperPresets();
    const preset = getPaperWallpaperById(presetId);
    if (!preset) return null;
    const builder = ENGINE_BUILDERS[preset.engine];
    if (!builder) return null;

    this.dispose();
    this.preset = preset;
    this.speedMultiplier = speedMultiplier;
    this.paused = paused;
    this._recomputeEffectiveSpeed();

    const eng = preset.engine;
    const textures = await ensureSharedTextures({
      needsNoise: ['warp', 'grain-gradient', 'god-rays', 'smoke-ring', 'metaballs', 'voronoi', 'pulsing-border', 'dot-orbit', 'paper-texture'].includes(eng),
      needsEmpty: ['liquid-metal', 'gem-smoke', 'paper-texture'].includes(eng),
      needsArt: ['water', 'fluted-glass'].includes(eng),
    });
    const uniforms = builder.build(preset.params, textures);

    const budget = width && height ? width * height : maxPixels;
    // Pass speed = 0 so ShaderMount NEVER spawns a competing unthrottled RAF loop;
    // app.js drives step(dtMs) synchronously inside its unified frame-paced render loop!
    const mount = new ShaderMount(
      this.hostEl,
      builder.shader,
      uniforms,
      { preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' },
      0,
      preset.animated ? initialFrame : (preset.params.frame ?? 0),
      1,
      budget,
      builder.mipmaps || [],
    );

    const targetW = width || Math.max(320, window.innerWidth || 1280);
    const targetH = height || Math.max(180, window.innerHeight || 720);
    const scale = Math.min(1, Math.sqrt(budget / (targetW * targetH)));
    const cw = Math.max(2, Math.round(targetW * scale));
    const ch = Math.max(2, Math.round(targetH * scale));
    mount.parentWidth = targetW;
    mount.parentHeight = targetH;
    mount.canvasElement.width = cw;
    mount.canvasElement.height = ch;
    mount.renderScale = cw / targetW;
    mount.resolutionChanged = true;
    mount.gl.viewport(0, 0, cw, ch);
    mount.render(performance.now());

    this.mount = mount;
    return { canvas: mount.canvasElement, preset };
  }

  /** Advance shader animation synchronously in lockstep with LiquidGlassWebGLV2 */
  step(dtMs, now = performance.now()) {
    if (!this.mount || !this.isAnimated) return false;
    this.mount.currentFrame += dtMs * this.effectiveSpeed;
    this.mount.render(now);
    return true;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this._recomputeEffectiveSpeed();
  }

  setSpeedMultiplier(mult) {
    this.speedMultiplier = Math.max(0.1, Math.min(3, Number(mult) || 1));
    this._recomputeEffectiveSpeed();
  }

  dispose() {
    if (this.mount) {
      try {
        this.mount.dispose();
      } catch {}
      this.mount = null;
    }
    this.preset = null;
    this.effectiveSpeed = 0;
    if (this.hostEl) this.hostEl.innerHTML = '';
  }
}
