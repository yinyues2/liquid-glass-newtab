/**
 * ipad-cursor (v0.5.2, MIT) — https://github.com/CatsJuice/ipad-cursor
 * Local zero-dependency ESM build with Liquid Glass compatibility fixes:
 * - Uses individual CSS `translate` property instead of overwriting `transform`,
 *   preserving WebGL2 spring `scale(...)` on Liquid Glass cards & pills.
 * - Optional `onBlockMove` hook so WebGL2 glass geometry stays 1:1 locked during magnetic lean.
 * - Supports per-element `data-cursor-strength` for tuned magnetic pull.
 * - Cleanly cancels RAF & all listeners on `disposeCursor()`, pauses when `document.hidden`,
 *   and fades out smoothly when pointer leaves viewport.
 */

let ready = false;
let observer = null;
let cursorEle = null;
let isBlockActive = false;
let isTextActive = false;
let isMouseDown = false;
let isVisible = false;
let rafId = 0;
let styleTag = null;
let latestCursorStyle = {};
let mousedownStyleRecover = {};
const position = { x: -100, y: -100 };
const isServer = typeof document === "undefined";
const registeredNodeSet = new Set();
const eventMap = new Map();
const config = getDefaultConfig();

class Utils {
  static clamp(num, min, max) {
    return Math.min(Math.max(num, min), max);
  }
  static isNum(v) {
    return typeof v === "number" || /^\d+(\.\d+)?$/.test(v);
  }
  static getSize(size) {
    if (this.isNum(size)) return `${size}px`;
    return size;
  }
  static getDuration(duration) {
    if (this.isNum(duration)) return `${duration}ms`;
    return `${duration}`;
  }
  static objectKeys(obj) {
    return Object.keys(obj);
  }
  static style2Vars(style) {
    const map = {
      backdropBlur: "--cursor-bg-blur",
      backdropSaturate: "--cursor-bg-saturate",
      background: "--cursor-bg",
      border: "--cursor-border",
      durationBackdropFilter: "--cursor-blur-duration",
      durationBase: "--cursor-duration",
      durationPosition: "--cursor-position-duration",
      height: "--cursor-height",
      radius: "--cursor-radius",
      scale: "--cursor-scale",
      width: "--cursor-width",
      zIndex: "--cursor-z-index",
    };
    return this.objectKeys(style).reduce((prev, key) => {
      let value = style[key];
      if (value === undefined) return prev;
      const maybeSize = ["width", "height", "radius", "backdropBlur"].includes(key);
      const maybeDuration = key.startsWith("duration");
      if (maybeSize) value = this.getSize(value);
      if (maybeDuration) value = this.getDuration(value);
      const recordKey = map[key] || key;
      return { ...prev, [recordKey]: value };
    }, {});
  }
  static isMergebleObject(obj) {
    return Boolean(obj && typeof obj === "object" && !Array.isArray(obj));
  }
  static mergeDeep(obj, ...sources) {
    if (!sources.length) return obj;
    const source = sources.shift();
    if (!source) return obj;
    if (this.isMergebleObject(obj) && this.isMergebleObject(source)) {
      Utils.objectKeys(source).forEach((key) => {
        if (this.isMergebleObject(source[key])) {
          if (!obj[key]) Object.assign(obj, { [key]: {} });
          this.mergeDeep(obj[key], source[key]);
        } else {
          Object.assign(obj, { [key]: source[key] });
        }
      });
    }
    return this.mergeDeep(obj, ...sources);
  }
}

function getDefaultConfig() {
  const normalStyle = {
    width: "18px",
    height: "18px",
    radius: "50%",
    durationBase: "0.22s",
    durationPosition: "0s",
    durationBackdropFilter: "0s",
    background: "rgba(150, 150, 150, 0.24)",
    scale: 1,
    border: "1px solid rgba(255, 255, 255, 0.48)",
    zIndex: 99999,
    backdropBlur: "0px",
    backdropSaturate: "140%",
  };
  const textStyle = {
    background: "rgba(120, 130, 150, 0.55)",
    scale: 1,
    width: "3px",
    height: "1.25em",
    border: "0px solid transparent",
    durationBackdropFilter: "0.2s",
    radius: "999px",
  };
  const blockStyle = {
    background: "rgba(150, 150, 150, 0.18)",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    backdropBlur: "0px",
    durationBase: "0.22s",
    durationBackdropFilter: "0.1s",
    backdropSaturate: "115%",
    radius: "auto",
  };
  const mouseDownStyle = {
    background: "rgba(150, 150, 150, 0.34)",
    scale: 0.82,
  };
  return {
    blockPadding: 3,
    adsorptionStrength: 6,
    className: "ipad-cursor",
    enableAutoTextCursor: false,
    enableAutoUpdateCursor: false,
    enableLighting: false,
    enableMouseDownEffect: true,
    onBlockMove: null,
    normalStyle,
    textStyle,
    blockStyle,
    mouseDownStyle,
  };
}

function updateCursorStyle(keyOrObj, value) {
  if (!cursorEle) return;
  if (typeof keyOrObj === "string") {
    latestCursorStyle[keyOrObj] = value;
    if (value !== undefined && value !== null) {
      cursorEle.style.setProperty(keyOrObj, value);
    }
  } else {
    Object.entries(keyOrObj).forEach(([k, v]) => {
      if (cursorEle && v !== undefined && v !== null) {
        cursorEle.style.setProperty(k, v);
      }
      latestCursorStyle[k] = v;
    });
  }
}

function setCursorVisible(visible) {
  if (isVisible === visible) return;
  isVisible = visible;
  if (cursorEle) {
    cursorEle.classList.toggle("cursor-visible", visible);
  }
}

function scheduleCursorFrame() {
  if (!ready || !cursorEle || document.hidden || rafId) return;
  rafId = window.requestAnimationFrame(updateCursorPosition);
}

function onMousemove(e) {
  position.x = e.clientX;
  position.y = e.clientY;
  setCursorVisible(true);
  autoApplyTextCursor(e.target);
  if (!isBlockActive) scheduleCursorFrame();
}

function onMouseleaveDoc() {
  setCursorVisible(false);
}

function onMousedown() {
  if (isMouseDown || !config.enableMouseDownEffect || isBlockActive) return;
  isMouseDown = true;
  mousedownStyleRecover = { ...latestCursorStyle };
  updateCursorStyle(Utils.style2Vars(config.mouseDownStyle || {}));
}

function onMouseup() {
  if (!isMouseDown || !config.enableMouseDownEffect || isBlockActive) return;
  isMouseDown = false;
  const target = mousedownStyleRecover;
  const styleToRecover = Utils.objectKeys(Utils.style2Vars(config.mouseDownStyle || {})).reduce(
    (prev, curr) => ({ ...prev, [curr]: target[curr] }),
    {},
  );
  updateCursorStyle(styleToRecover);
}

function onVisibilityChange() {
  if (document.hidden && rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function autoApplyTextCursor(target) {
  if (isBlockActive || isTextActive || !config.enableAutoTextCursor) return;
  if (target && target.childNodes.length === 1) {
    const child = target.childNodes[0];
    if (child.nodeType === 3 && child.textContent?.trim() !== "") {
      target.setAttribute("data-cursor", "text");
      applyTextCursor(target);
      return;
    }
  }
  resetCursorStyle();
}

let lastNode = null;
const scrollHandler = () => {
  if (!isVisible) return;
  const currentNode = document.elementFromPoint(position.x, position.y);
  if (currentNode !== lastNode && lastNode) {
    lastNode.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true, cancelable: true, view: window }));
  }
  lastNode = currentNode;
};

function initCursor(_config) {
  if (isServer || ready) return;
  if (_config) updateConfig(_config);
  ready = true;
  isVisible = false;
  window.addEventListener("mousemove", onMousemove, { passive: true });
  window.addEventListener("mousedown", onMousedown, { passive: true });
  window.addEventListener("mouseup", onMouseup, { passive: true });
  window.addEventListener("scroll", scrollHandler, { passive: true });
  document.documentElement.addEventListener("mouseleave", onMouseleaveDoc, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  createCursor();
  createStyle();
  updateCursor();
  createObserver();
}

function createObserver() {
  if (config.enableAutoUpdateCursor) {
    observer = new MutationObserver(() => updateCursor());
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

function disposeCursor() {
  if (!ready) return;
  ready = false;
  isBlockActive = false;
  isTextActive = false;
  isMouseDown = false;
  isVisible = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  window.removeEventListener("mousemove", onMousemove);
  window.removeEventListener("mousedown", onMousedown);
  window.removeEventListener("mouseup", onMouseup);
  window.removeEventListener("scroll", scrollHandler);
  document.documentElement.removeEventListener("mouseleave", onMouseleaveDoc);
  document.removeEventListener("visibilitychange", onVisibilityChange);
  cursorEle && cursorEle.remove();
  styleTag && styleTag.remove();
  styleTag = null;
  cursorEle = null;
  registeredNodeSet.forEach((node) => unregisterNode(node));
  observer?.disconnect();
  observer = null;
}

function updateConfig(_config) {
  if ("adsorptionStrength" in _config) {
    config.adsorptionStrength = Utils.clamp(_config.adsorptionStrength ?? 6, 0, 30);
  }
  Utils.mergeDeep(config, _config);
  if (ready && !isBlockActive && !isTextActive) {
    resetCursorStyle();
  }
  return config;
}

function createStyle() {
  if (styleTag) return;
  const selector = `.${config.className.split(/\s+/).join(".")}`;
  styleTag = document.createElement("style");
  styleTag.innerHTML = `
    html, body, body * {
      cursor: none !important;
    }
    ${selector} {
      --cursor-transform-duration: 0.22s;
      opacity: 0;
      overflow: hidden;
      pointer-events: none;
      position: fixed;
      left: var(--cursor-x, -100px);
      top: var(--cursor-y, -100px);
      width: var(--cursor-width);
      height: var(--cursor-height);
      border-radius: var(--cursor-radius);
      background-color: var(--cursor-bg);
      border: var(--cursor-border);
      z-index: var(--cursor-z-index);
      font-size: var(--cursor-font-size);
      backdrop-filter: blur(var(--cursor-bg-blur)) saturate(var(--cursor-bg-saturate));
      -webkit-backdrop-filter: blur(var(--cursor-bg-blur)) saturate(var(--cursor-bg-saturate));
      transition:
        opacity 180ms ease,
        width var(--cursor-duration) cubic-bezier(0.22, 1, 0.36, 1),
        height var(--cursor-duration) cubic-bezier(0.22, 1, 0.36, 1),
        border-radius var(--cursor-duration) cubic-bezier(0.22, 1, 0.36, 1),
        border var(--cursor-duration) ease,
        background-color var(--cursor-duration) ease,
        left var(--cursor-position-duration) cubic-bezier(0.22, 1, 0.36, 1),
        top var(--cursor-position-duration) cubic-bezier(0.22, 1, 0.36, 1),
        backdrop-filter var(--cursor-blur-duration) ease,
        transform var(--cursor-transform-duration) cubic-bezier(0.22, 1, 0.36, 1);
      transform:
        translateX(calc(var(--cursor-translateX, 0px) - 50%))
        translateY(calc(var(--cursor-translateY, 0px) - 50%))
        scale(var(--cursor-scale, 1));
      will-change: left, top, width, height, transform;
    }
    ${selector}.cursor-visible {
      opacity: 1;
    }
    ${selector}.block-active {
      --cursor-transform-duration: 0s;
    }
    ${selector} .lighting {
      display: none;
    }
  `;
  document.head.appendChild(styleTag);
}

function createCursor() {
  if (isServer) return;
  cursorEle = document.createElement("div");
  const lightingEle = document.createElement("div");
  cursorEle.classList.add(config.className);
  lightingEle.classList.add("lighting");
  cursorEle.appendChild(lightingEle);
  document.body.appendChild(cursorEle);
  resetCursorStyle();
}

function updateCursorPosition() {
  rafId = 0;
  if (isServer || !ready || !cursorEle || document.hidden) return;
  if (!isBlockActive) {
    updateCursorStyle("--cursor-x", `${position.x}px`);
    updateCursorStyle("--cursor-y", `${position.y}px`);
    updateCursorStyle("--cursor-translateX", "0px");
    updateCursorStyle("--cursor-translateY", "0px");
  }
}

function queryAllTargets() {
  if (isServer || !ready) return [];
  return document.querySelectorAll("[data-cursor]");
}

function updateCursor() {
  if (isServer || !ready) return;
  const nodesMap = new Map();
  const nodes = queryAllTargets();
  nodes.forEach((node) => {
    nodesMap.set(node, true);
    if (registeredNodeSet.has(node)) return;
    registerNode(node);
  });
  registeredNodeSet.forEach((node) => {
    if (nodesMap.has(node)) return;
    unregisterNode(node);
  });
}

function registerNode(node) {
  const type = node.getAttribute("data-cursor");
  registeredNodeSet.add(node);
  if (type === "text") registerTextNode(node);
  else if (type === "block") registerBlockNode(node);
  else registeredNodeSet.delete(node);
}

function unregisterNode(node) {
  registeredNodeSet.delete(node);
  eventMap.get(node)?.forEach(({ event, handler }) => {
    if (event === "mouseleave") handler();
    node.removeEventListener(event, handler);
  });
  eventMap.delete(node);
  node.style.removeProperty("translate");
}

function extractCustomStyle(node) {
  const customStyleRaw = node.getAttribute("data-cursor-style");
  const styleObj = {};
  if (customStyleRaw) {
    customStyleRaw.split(";").forEach((part) => {
      const idx = part.indexOf(":");
      if (idx === -1) return;
      const key = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (key && value) styleObj[key] = value;
    });
  }
  return styleObj;
}

function registerTextNode(node) {
  let timer;
  function toggleTextActive(active) {
    isTextActive = Boolean(active);
    cursorEle && cursorEle.classList.toggle("text-active", isTextActive);
  }
  function onTextOver(e) {
    timer && clearTimeout(timer);
    toggleTextActive(true);
    timer = setTimeout(() => toggleTextActive(true));
    applyTextCursor(e.target);
  }
  function onTextLeave() {
    timer && clearTimeout(timer);
    timer = setTimeout(() => toggleTextActive(false));
    resetCursorStyle();
  }
  node.addEventListener("mouseover", onTextOver, { passive: true });
  node.addEventListener("mouseleave", onTextLeave, { passive: true });
  eventMap.set(node, [
    { event: "mouseover", handler: onTextOver },
    { event: "mouseleave", handler: onTextLeave },
  ]);
}

function registerBlockNode(node) {
  let timer;
  let active = false;

  function toggleBlockActive(next) {
    isBlockActive = Boolean(next);
    cursorEle && cursorEle.classList.toggle("block-active", isBlockActive);
  }

  function getStrength() {
    const attr = node.getAttribute("data-cursor-strength");
    if (attr !== null && attr !== "") {
      const parsed = Number(attr);
      if (Number.isFinite(parsed)) return Utils.clamp(parsed, 0, 30);
    }
    return config.adsorptionStrength ?? 6;
  }

  function onBlockEnter() {
    active = true;
    const rect = node.getBoundingClientRect();
    timer && clearTimeout(timer);
    toggleBlockActive(true);
    timer = setTimeout(() => toggleBlockActive(true));

    const updateStyleObj = { ...(config.blockStyle || {}) };
    const blockPadding = config.blockPadding ?? 3;
    let padding = blockPadding;
    let radius = updateStyleObj.radius;
    if (padding === "auto") {
      const size = Math.min(rect.width, rect.height);
      padding = Math.max(2, Math.floor(size / 25));
    }
    if (radius === "auto") {
      const paddingCss = Utils.getSize(padding);
      const nodeRadius = window.getComputedStyle(node).borderRadius;
      if (!nodeRadius || nodeRadius.startsWith("0px") || nodeRadius === "none") {
        radius = "0px";
      } else {
        radius = `calc(${paddingCss} + ${nodeRadius})`;
      }
      updateStyleObj.radius = radius;
    }

    updateCursorStyle("--cursor-x", `${rect.left + rect.width / 2}px`);
    updateCursorStyle("--cursor-y", `${rect.top + rect.height / 2}px`);
    updateCursorStyle("--cursor-width", `${rect.width + padding * 2}px`);
    updateCursorStyle("--cursor-height", `${rect.height + padding * 2}px`);

    const styleToUpdate = { ...updateStyleObj, ...extractCustomStyle(node) };
    if (styleToUpdate.durationPosition === undefined) {
      styleToUpdate.durationPosition = styleToUpdate.durationBase ?? config.normalStyle?.durationBase;
    }
    updateCursorStyle(Utils.style2Vars(styleToUpdate));
  }

  function onBlockMove() {
    if (!active || !isBlockActive) onBlockEnter();
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const halfHeight = rect.height / 2;
    const topOffset = Utils.clamp((position.y - rect.top - halfHeight) / halfHeight, -1, 1);
    const halfWidth = rect.width / 2;
    const leftOffset = Utils.clamp((position.x - rect.left - halfWidth) / halfWidth, -1, 1);
    const strength = getStrength();

    // Clamp max pull in pixels so wide cards feel subtle and tactile, never sloppy
    const tx = Utils.clamp(leftOffset * ((rect.width / 100) * strength), -7, 7);
    const ty = Utils.clamp(topOffset * ((rect.height / 100) * strength), -5, 5);
    updateCursorStyle("--cursor-translateX", `${tx.toFixed(2)}px`);
    updateCursorStyle("--cursor-translateY", `${ty.toFixed(2)}px`);

    if (strength > 0) {
      node.style.setProperty("translate", `${tx.toFixed(2)}px ${ty.toFixed(2)}px`);
      config.onBlockMove?.(node);
    }
  }

  function onBlockLeave() {
    if (!active) return;
    active = false;
    timer && clearTimeout(timer);
    timer = setTimeout(() => toggleBlockActive(false));
    resetCursorStyle();
    updateCursorStyle("--cursor-translateX", "0px");
    updateCursorStyle("--cursor-translateY", "0px");
    node.style.removeProperty("translate");
    config.onBlockMove?.(node);
  }

  node.addEventListener("mouseenter", onBlockEnter, { passive: true });
  node.addEventListener("mousemove", onBlockMove, { passive: true });
  node.addEventListener("mouseleave", onBlockLeave, { passive: true });
  eventMap.set(node, [
    { event: "mouseenter", handler: onBlockEnter },
    { event: "mousemove", handler: onBlockMove },
    { event: "mouseleave", handler: onBlockLeave },
  ]);
}

function resetCursorStyle() {
  if (config.normalStyle?.radius === "auto") {
    config.normalStyle.radius = config.normalStyle.width;
  }
  updateCursorStyle(Utils.style2Vars(config.normalStyle || {}));
  scheduleCursorFrame();
}

function applyTextCursor(sourceNode) {
  updateCursorStyle(Utils.style2Vars(config.textStyle || {}));
  const fontSize = window.getComputedStyle(sourceNode).fontSize;
  updateCursorStyle("--cursor-font-size", fontSize);
  updateCursorStyle(Utils.style2Vars({ ...config.textStyle, ...extractCustomStyle(sourceNode) }));
}

function customCursorStyle(style) {
  return Object.entries(style)
    .map(([key, value]) => `${key}: ${value}`)
    .join("; ");
}

function resetCursor() {
  isBlockActive = false;
  isTextActive = false;
  resetCursorStyle();
}

const CursorType = { TEXT: "text", BLOCK: "block" };

export {
  CursorType,
  customCursorStyle,
  disposeCursor,
  initCursor,
  resetCursor,
  updateConfig,
  updateCursor,
};
