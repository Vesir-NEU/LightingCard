const card = document.querySelector(".card");
const SLOT_ELS = {
  farL: document.getElementById("prev-side-far"),
  left: document.getElementById("prev-side"),
  center: card,
  right: document.getElementById("next-side"),
  farR: document.getElementById("next-side-far")
};
const SLOT_KEYS = ["farL", "left", "center", "right", "farR"];

const cardStage = document.createElement("div");
cardStage.className = "card-stage";
document.body.appendChild(cardStage);

// 注册后，全息变量和倾斜角度可以由 Web Animations 连续插值。
[
  ["--effect-intensity", "<number>", "0"],
  ["--pointer-from-center", "<number>", "0"],
  ["--pointer-x", "<percentage>", "50%"],
  ["--pointer-y", "<percentage>", "50%"],
  ["--background-x", "<percentage>", "50%"],
  ["--background-y", "<percentage>", "50%"],
  ["--tilt-left-right", "<angle>", "0deg"],
  ["--tilt-up-down", "<angle>", "0deg"]
].forEach(([name, syntax, initialValue]) => {
  if (typeof CSS === "undefined" || typeof CSS.registerProperty !== "function") return;
  try {
    CSS.registerProperty({ name, syntax, inherits: true, initialValue });
  } catch (error) {
    // 属性可能已被宿主页面注册，保留当前 CSS 行为即可。
  }
});

// ============================================================
// 统一卡片视图
// ============================================================
class CardView {
  constructor(hidden = false) {
    this.root = document.createElement("div");
    this.root.className = "card-view";
    this.rotator = document.createElement("div");
    this.rotator.className = "card__rotator";
    this.front = document.createElement("div");
    this.front.className = "card__front";
    this.img = document.createElement("img");
    this.img.alt = "三国杀卡牌";
    this.shine = document.createElement("div");
    this.shine.className = "card__shine";
    this.glare = document.createElement("div");
    this.glare.className = "card__glare";

    this.front.append(this.img, this.shine, this.glare);
    this.rotator.appendChild(this.front);
    this.root.appendChild(this.rotator);
    this.src = "";
    // 卡片常驻舞台：位置完全由 JS 控制（place），动画与静态同一渲染路径
    cardStage.appendChild(this.root);
    if (hidden) this.root.style.visibility = "hidden";
  }

  // JS 定位到舞台坐标（动画/静态统一入口）
  place(rect) {
    this.root.style.position = "absolute";
    this.root.style.left = `${rect.x}px`;
    this.root.style.top = `${rect.y}px`;
    this.root.style.width = `${rect.w}px`;
    this.root.style.height = `${rect.h}px`;
    this.root.style.pointerEvents = "none";
    this.root.style.visibility = "visible";
  }

  setSource(src) {
    this.src = src;
    this.img.src = src;
  }

  setPose(pose) {
    this.rotator.style.setProperty("--tilt-left-right", `${pose.tiltY}deg`);
    this.rotator.style.setProperty("--tilt-up-down", `${pose.tiltX}deg`);
  }
}

const slotViews = {
  farL: new CardView(),
  left: new CardView(),
  center: new CardView(),
  right: new CardView(),
  farR: new CardView()
};
let currentSlotViews = slotViews;
let bufferView = new CardView(true);
const allCardViews = [...Object.values(slotViews), bufferView];
let centerRotator = currentSlotViews.center.rotator;

// ============================================================
// 主卡全息交互：始终作用于当前处于 center 槽位的 CardView
// ============================================================
const rotationSpring = createSpring({ x: 0, y: 0 });
const backgroundSpring = createSpring({ x: 50, y: 50 });
const pointerSpring = createSpring({ x: 50, y: 50, effectIntensity: 0 });
const springs = [rotationSpring, backgroundSpring, pointerSpring];

const springInteractSettings = { stiffness: 0.066, damping: 0.25 };
const springReturnSettings = { stiffness: 0.01, damping: 0.06 };
let springSettings = springInteractSettings;
let frameId = null;
let lastTimestamp = 0;
let resetTimer = null;

function setRotation({ x, y }) {
  centerRotator.style.setProperty("--tilt-left-right", `${x}deg`);
  centerRotator.style.setProperty("--tilt-up-down", `${y}deg`);
}

function setShineBackground({ x, y }) {
  centerRotator.style.setProperty("--background-x", `${x}%`);
  centerRotator.style.setProperty("--background-y", `${y}%`);
}

function pointerDistance(x, y) {
  return round(clamp(Math.hypot(x - 50, y - 50) / 50, 0, 1));
}

function setPointer({ x, y, effectIntensity }) {
  centerRotator.style.setProperty("--pointer-x", `${x}%`);
  centerRotator.style.setProperty("--pointer-y", `${y}%`);
  centerRotator.style.setProperty("--pointer-from-center", pointerDistance(x, y));
  centerRotator.style.setProperty("--effect-intensity", effectIntensity);
}

function applyVisualState() {
  setRotation({ x: round(rotationSpring.current.x), y: round(rotationSpring.current.y) });
  setShineBackground({
    x: round(backgroundSpring.current.x),
    y: round(backgroundSpring.current.y)
  });
  setPointer({
    x: round(pointerSpring.current.x),
    y: round(pointerSpring.current.y),
    effectIntensity: round(pointerSpring.current.effectIntensity)
  });
}

function animateCard(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const deltaTime = Math.min((timestamp - lastTimestamp) / 16.666, 4);
  lastTimestamp = timestamp;
  springs.forEach((spring) => updateSpring(spring, deltaTime));

  if (springs.every(isCloseToTarget)) {
    springs.forEach(finishSpringAtTarget);
    applyVisualState();
    frameId = null;
    lastTimestamp = 0;
    return;
  }

  applyVisualState();
  frameId = requestAnimationFrame(animateCard);
}

function startAnimation() {
  if (frameId === null) frameId = requestAnimationFrame(animateCard);
}

function handlePointerMove(event) {
  clearTimeout(resetTimer);
  resetTimer = null;
  springSettings = springInteractSettings;
  const rect = card.getBoundingClientRect();
  const x = round(clamp(((event.clientX - rect.left) / rect.width) * 100));
  const y = round(clamp(((event.clientY - rect.top) / rect.height) * 100));
  const centerX = x - 50;
  const centerY = y - 50;

  setSpringTarget(rotationSpring, { x: round(-(centerX / 3.5)), y: round(centerY / 3.5) });
  setSpringTarget(backgroundSpring, {
    x: mapRange(x, 0, 100, 37, 63),
    y: mapRange(y, 0, 100, 33, 67)
  });
  setSpringTarget(pointerSpring, { x, y, effectIntensity: 1 });
  startAnimation();
}

function handlePointerLeave(event, delay = 500) {
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => {
    springSettings = springReturnSettings;
    setSpringTarget(rotationSpring, { x: 0, y: 0 });
    setSpringTarget(backgroundSpring, { x: 50, y: 50 });
    setSpringTarget(pointerSpring, { x: 50, y: 50, effectIntensity: 0 });
    resetTimer = null;
    startAnimation();
  }, delay);
}

card.addEventListener("pointermove", handlePointerMove);
card.addEventListener("pointerleave", handlePointerLeave);
card.addEventListener("pointercancel", handlePointerLeave);

// ============================================================
// 通用工具和弹簧
// ============================================================
function mapRange(value, fromMin, fromMax, toMin, toMax) {
  return round(toMin + ((value - fromMin) / (fromMax - fromMin)) * (toMax - toMin));
}

function clamp(value, min = 0, max = 100) {
  return Math.min(Math.max(value, min), max);
}

function round(value, precision = 3) {
  return Number(value.toFixed(precision));
}

function createSpring(initialValue) {
  const axes = Object.keys(initialValue);
  return {
    axes,
    current: { ...initialValue },
    target: { ...initialValue },
    velocity: Object.fromEntries(axes.map((axis) => [axis, 0]))
  };
}

function setSpringTarget(spring, value) {
  Object.assign(spring.target, value);
}

function updateSpring(spring, deltaTime) {
  spring.axes.forEach((axis) => {
    const distance = spring.target[axis] - spring.current[axis];
    spring.velocity[axis] += distance * springSettings.stiffness * deltaTime;
    spring.velocity[axis] *= Math.pow(1 - springSettings.damping, deltaTime);
    spring.current[axis] += spring.velocity[axis] * deltaTime;
  });
}

const STOP_THRESHOLD = 0.001;
function isCloseToTarget(spring) {
  return spring.axes.every((axis) =>
    Math.abs(spring.target[axis] - spring.current[axis]) < STOP_THRESHOLD &&
    Math.abs(spring.velocity[axis]) < STOP_THRESHOLD
  );
}

function finishSpringAtTarget(spring) {
  spring.current = { ...spring.target };
  spring.axes.forEach((axis) => { spring.velocity[axis] = 0; });
}

// ============================================================
// 预设、上传和选择器
// ============================================================
const PRESETS = [
  { name: "刘备", src: "assets/cards/刘备.png" },
  { name: "曹操", src: "assets/cards/曹操.png" },
  { name: "孙权", src: "assets/cards/孙权.png" },
  { name: "张角", src: "assets/cards/张角.png" },
  { name: "袁绍", src: "assets/cards/袁绍.png" },
  { name: "董卓", src: "assets/cards/董卓.png" },
  { name: "曹丕", src: "assets/cards/曹丕.png" },
  { name: "钟会", src: "assets/cards/钟会.png" },
  { name: "诸葛亮", src: "assets/cards/诸葛亮.png" },
  { name: "周瑜", src: "assets/cards/周瑜.png" },
  { name: "郭嘉", src: "assets/cards/郭嘉.png" },
  { name: "姜维", src: "assets/cards/姜维.png" },
  { name: "曹髦", src: "assets/cards/曹髦.png" },
  { name: "夏侯渊", src: "assets/cards/夏侯渊.png" },
  { name: "华雄", src: "assets/cards/华雄.png" },
  { name: "关羽", src: "assets/cards/关羽.png" },
  { name: "沮授", src: "assets/cards/沮授.png" },
  { name: "陈宫", src: "assets/cards/陈宫.png" },
  { name: "马谡", src: "assets/cards/马谡.png" },
  { name: "杨修", src: "assets/cards/杨修.png" },
  { name: "麴义", src: "assets/cards/麴义.png" },
  { name: "荀彧", src: "assets/cards/荀彧.png" },
  { name: "宝可梦", src: "assets/card.png" }
];

const imagePreloads = new Set();
PRESETS.forEach(({ src }) => {
  if (imagePreloads.has(src)) return;
  imagePreloads.add(src);
  const image = new Image();
  image.src = src;
  image.decode().catch(() => {});
});

let currentIndex = Math.max(0, PRESETS.findIndex((preset) => preset.name === "诸葛亮"));
let currentCardSrc = getCardSrc(currentIndex);

const pickBtn = document.getElementById("pick-btn");
const fileInput = document.getElementById("file-input");
const presetsEl = document.getElementById("presets");
const picker = document.getElementById("picker");
const pickerToggle = document.getElementById("picker-toggle");

function setPickerOpen(open) {
  picker.classList.toggle("is-open", open);
  pickerToggle.setAttribute("aria-expanded", String(open));
}

pickerToggle.addEventListener("click", (event) => {
  event.stopPropagation();
  setPickerOpen(!picker.classList.contains("is-open"));
});

window.addEventListener("click", (event) => {
  if (!picker.contains(event.target)) setPickerOpen(false);
});

const presetButtons = PRESETS.map((preset) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "picker__preset";
  button.title = preset.name;
  const thumb = document.createElement("img");
  thumb.src = preset.src;
  thumb.alt = preset.name;
  button.appendChild(thumb);
  button.addEventListener("click", () => {
    currentIndex = PRESETS.indexOf(preset);
    currentCardSrc = preset.src;
    updateCarousel(0, true);
    setPickerOpen(false);
  });
  presetsEl.appendChild(button);
  return button;
});

function setActivePreset(activeButton) {
  presetButtons.forEach((button) => button.classList.toggle("is-active", button === activeButton));
}

pickBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    const image = new Image();
    image.onload = () => {
      currentCardSrc = cropBleed(image);
      currentSlotViews.center.setSource(currentCardSrc);
      setActivePreset(null);
    };
    image.src = event.target.result;
  };
  reader.readAsDataURL(file);
  fileInput.value = "";
  setPickerOpen(false);
});

function cropBleed(image) {
  const sourceW = image.naturalWidth;
  const sourceH = image.naturalHeight;
  const cropW = Math.round((sourceW * 62) / 66);
  const cropH = Math.round((sourceH * 87) / 91);
  const offsetX = Math.round((sourceW - cropW) / 2);
  const offsetY = Math.round((sourceH - cropH) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = cropW;
  canvas.height = cropH;
  canvas.getContext("2d").drawImage(image, offsetX, offsetY, cropW, cropH, 0, 0, cropW, cropH);
  return canvas.toDataURL("image/png");
}

// ============================================================
// 轮播和 FLIP 动画
// ============================================================
function getCardSrc(index) {
  return PRESETS[((index % PRESETS.length) + PRESETS.length) % PRESETS.length].src;
}

function getRect(element) {
  let x = 0;
  let y = 0;
  let node = element;
  while (node && node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y, w: element.offsetWidth, h: element.offsetHeight };
}

function wrapIndex(index) {
  return ((index % PRESETS.length) + PRESETS.length) % PRESETS.length;
}

function getCenterTilt() {
  return {
    tiltX: round(rotationSpring.current.y),
    tiltY: round(rotationSpring.current.x)
  };
}

function getSlotPose(index) {
  if (index === 0) return { rotateZ: 0, translateY: 10, tiltX: 0, tiltY: 0 };
  if (index === 1) return { rotateZ: -2, translateY: 0, tiltX: 0, tiltY: 0 };
  if (index === 3) return { rotateZ: 2, translateY: 0, tiltX: 0, tiltY: 0 };
  if (index === 4) return { rotateZ: 0, translateY: 10, tiltX: 0, tiltY: 0 };
  return { rotateZ: 0, translateY: 0, ...getCenterTilt() };
}

const CARD_VISUAL_VARIABLES = [
  "--foil", "--imgsize", "--space", "--angle", "--pointer-x", "--pointer-y",
  "--pointer-from-center", "--effect-intensity", "--background-x", "--background-y"
];

function getCardVisualState(slotIndex) {
  const sourceStyle = getComputedStyle(centerRotator);
  const state = {};
  CARD_VISUAL_VARIABLES.forEach((name) => {
    state[name] = sourceStyle.getPropertyValue(name).trim();
  });
  if (slotIndex !== 2) {
    state["--effect-intensity"] = "0";
    state["--pointer-from-center"] = "0";
  }
  return state;
}

function applyCardVisualState(view, state) {
  CARD_VISUAL_VARIABLES.forEach((name) => {
    if (state[name]) view.rotator.style.setProperty(name, state[name]);
  });
}

function effectKeyframe(state) {
  return {
    "--effect-intensity": state["--effect-intensity"],
    "--pointer-from-center": state["--pointer-from-center"],
    "--pointer-x": state["--pointer-x"],
    "--pointer-y": state["--pointer-y"],
    "--background-x": state["--background-x"],
    "--background-y": state["--background-y"]
  };
}

function flyTransform(from, to) {
  return {
    dx: to.x + to.w / 2 - (from.x + from.w / 2),
    dy: to.y + to.h / 2 - (from.y + from.h / 2),
    scaleX: to.w / from.w,
    scaleY: to.h / from.h
  };
}

function flowTransform(from, to, pose) {
  const { dx, dy, scaleX, scaleY } = flyTransform(from, to);
  return `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY}) rotate(${pose.rotateZ}deg) translateY(${pose.translateY}px)`;
}

function tiltTransform(pose) {
  return `rotateY(${pose.tiltY}deg) rotateX(${pose.tiltX}deg)`;
}

function cancelViewAnimations() {
  allCardViews.forEach((view) => {
    [view.root, view.rotator].forEach((element) => {
      if (typeof element.getAnimations === "function") {
        element.getAnimations().forEach((animation) => animation.cancel());
      }
    });
  });
}

function slotRect(key) {
  return getRect(SLOT_ELS[key]);
}

// 静态渲染：JS 定位 + 姿态 + 视觉。
// 与动画终点（place 目标 rect + 姿态 transform）完全同一条渲染路径，零差异。
function renderViewStatic(key, view) {
  const slotIndex = SLOT_KEYS.indexOf(key);
  const rect = slotRect(key);
  view.place(rect);
  const pose = getSlotPose(slotIndex);
  view.root.style.transform = `rotate(${pose.rotateZ}deg) translateY(${pose.translateY}px)`;
  view.setPose(pose);
  applyCardVisualState(view, getCardVisualState(slotIndex));
  const far = slotIndex === 0 || slotIndex === 4;
  view.root.style.opacity = far ? "0.28" : "1";
  view.root.style.filter = far ? "blur(2px) brightness(0.6) saturate(0.7)" : "none";
}

function syncCenterView() {
  centerRotator = currentSlotViews.center.rotator;
  applyVisualState();
  currentSlotViews.center.setPose(getSlotPose(2));
}

function commitFlow() {
  cancelViewAnimations();
  currentSlotViews.farL.setSource(getCardSrc(currentIndex - 2));
  currentSlotViews.left.setSource(getCardSrc(currentIndex - 1));
  currentSlotViews.center.setSource(getCardSrc(currentIndex));
  currentSlotViews.right.setSource(getCardSrc(currentIndex + 1));
  currentSlotViews.farR.setSource(getCardSrc(currentIndex + 2));
  SLOT_KEYS.forEach((key) => renderViewStatic(key, currentSlotViews[key]));
  bufferView.root.style.visibility = "hidden";
  currentCardSrc = currentSlotViews.center.src;
  syncCenterView();
  setActivePreset(presetButtons[currentIndex]);
}

function canFlowAnimate() {
  return SLOT_ELS.right.getBoundingClientRect().width > 0;
}

function updateCarousel(direction = 0, instant = false) {
  if (instant || !canFlowAnimate()) commitFlow();
  else playFlow(direction);
}

function makePlan(direction, rects, currentViews, sources) {
  const gapX = Math.abs(rects[1].x - rects[0].x) || 100;
  const leftOut = { x: rects[0].x - gapX, y: rects[0].y, w: rects[0].w, h: rects[0].h };
  const rightIn = { x: rects[4].x + gapX, y: rects[4].y, w: rects[4].w, h: rects[4].h };
  const plan = direction > 0
    ? [
        { view: currentViews[0], src: sources[0], from: rects[0], to: leftOut, fromIdx: 0, toIdx: -1 },
        { view: currentViews[1], src: sources[1], from: rects[1], to: rects[0], fromIdx: 1, toIdx: 0, target: "farL" },
        { view: currentViews[2], src: sources[2], from: rects[2], to: rects[1], fromIdx: 2, toIdx: 1, target: "left" },
        { view: currentViews[3], src: sources[3], from: rects[3], to: rects[2], fromIdx: 3, toIdx: 2, target: "center" },
        { view: currentViews[4], src: sources[4], from: rects[4], to: rects[3], fromIdx: 4, toIdx: 3, target: "right" },
        { view: bufferView, src: getCardSrc(currentIndex + 2), from: rightIn, to: rects[4], fromIdx: -1, toIdx: 4, target: "farR" }
      ]
    : [
        { view: bufferView, src: getCardSrc(currentIndex - 2), from: leftOut, to: rects[0], fromIdx: -1, toIdx: 0, target: "farL" },
        { view: currentViews[0], src: sources[0], from: rects[0], to: rects[1], fromIdx: 0, toIdx: 1, target: "left" },
        { view: currentViews[1], src: sources[1], from: rects[1], to: rects[2], fromIdx: 1, toIdx: 2, target: "center" },
        { view: currentViews[2], src: sources[2], from: rects[2], to: rects[3], fromIdx: 2, toIdx: 3, target: "right" },
        { view: currentViews[3], src: sources[3], from: rects[3], to: rects[4], fromIdx: 3, toIdx: 4, target: "farR" },
        { view: currentViews[4], src: sources[4], from: rects[4], to: rightIn, fromIdx: 4, toIdx: -1 }
      ];

  return plan;
}

let flowToken = 0;
let pendingPlan = null;

// 应用角色重排（只更新槽位映射，不动 DOM 位置）
function applyRoles(plan) {
  const nextSlotViews = {};
  let outgoingView = bufferView;
  plan.forEach((item) => {
    if (item.target) nextSlotViews[item.target] = item.view;
    else outgoingView = item.view;
  });
  currentSlotViews = nextSlotViews;
  bufferView = outgoingView;
}

function playFlow(direction) {
  const token = ++flowToken;
  cancelViewAnimations();

  // 上一轮动画未完成即被打断：先应用其角色重排（内容前进一格），避免打断丢步
  if (pendingPlan) {
    applyRoles(pendingPlan);
    pendingPlan = null;
  }

  const currentViews = SLOT_KEYS.map((key) => currentSlotViews[key]);
  const sources = currentViews.map((view) => view.src);
  const rects = SLOT_KEYS.map((key) => getRect(SLOT_ELS[key]));
  const plan = makePlan(direction, rects, currentViews, sources);
  const isFar = (index) => index === 0 || index === 4;

  let leadAnimation = null;
  // 记录中心卡动画终点倾斜，动画结束后用于让弹簧平滑归位（无突变）
  let flowEndTilt = null;

  plan.forEach((item, index) => {
    const view = item.view;
    view.setSource(item.src);

    const fromPose = item.fromIdx < 0 ? getSlotPose(item.toIdx) : getSlotPose(item.fromIdx);
    const toPose = item.toIdx < 0 ? getSlotPose(item.fromIdx) : getSlotPose(item.toIdx);
    if (item.target === "center") {
      flowEndTilt = { tiltX: toPose.tiltX, tiltY: toPose.tiltY };
    }
    const fromVisual = getCardVisualState(item.fromIdx < 0 ? item.toIdx : item.fromIdx);
    const toVisual = getCardVisualState(item.toIdx < 0 ? item.fromIdx : item.toIdx);
    // 动画中中心卡的全息变量由弹簧系统实时驱动（跟随鼠标），
    // 初始直接同步弹簧当前值，避免闪光“动画结束才补上”
    if (item.target === "center") {
      // 先读取当前弹簧值（此时 centerRotator 还是旧中心卡），再应用到飞向中心的卡
      const liveState = getCardVisualState(2);
      applyCardVisualState(view, liveState);
      centerRotator = view.rotator;
    } else {
      applyCardVisualState(view, fromVisual);
    }

    const fromFar = isFar(item.fromIdx);
    const toFar = isFar(item.toIdx);
    const fromOpacity = item.fromIdx < 0 ? 0 : fromFar ? 0.28 : 1;
    const toOpacity = item.toIdx < 0 ? 0 : toFar ? 0.28 : 1;
    const fromFilter = fromFar ? "blur(2px) brightness(0.6) saturate(0.7)" : "none";
    const toFilter = toFar ? "blur(2px) brightness(0.6) saturate(0.7)" : "none";

    // 关键：卡片常驻舞台，先 JS 定位到目标槽位坐标（逻辑到位），
    // 再用 transform 从起点偏移动画到「目标姿态 transform」——
    // 动画终点即静态状态，二者同一渲染路径，零差异
    view.place(item.to);
    // 卡片已在目标（to）坐标，起点变换需把视觉移回来源（from），即反向变换
    const f = flyTransform(item.to, item.from);

    const rootAnim = view.root.animate([
      {
        transform: `translate(${f.dx}px, ${f.dy}px) scale(${f.scaleX}, ${f.scaleY}) rotate(${fromPose.rotateZ}deg) translateY(${fromPose.translateY}px)`,
        opacity: fromOpacity,
        filter: fromFilter,
        offset: 0
      },
      {
        transform: `rotate(${toPose.rotateZ}deg) translateY(${toPose.translateY}px)`,
        opacity: toOpacity,
        filter: toFilter,
        offset: 1
      }
    ], { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });
    if (index === 0) leadAnimation = rootAnim;

    view.rotator.animate([
      { transform: tiltTransform(fromPose), offset: 0 },
      { transform: tiltTransform(toPose), offset: 1 }
    ], { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });

    // 从中心飞出的卡：闪光（.card__shine）、虹彩（.card__shine::after）、
    // 指针打灯（.card__glare）等所有全息渲染效果都由
    // --effect-intensity / --pointer-from-center 两个核心变量驱动。
    // 直接动画这两个变量从当前值平滑归 0，全部图层同步平滑消退，
    // 避免动画结束瞬间闪光/打灯骤然消失造成突兀。
    if (item.fromIdx === 2) {
      view.rotator.animate([
        {
          "--effect-intensity": fromVisual["--effect-intensity"] || "0",
          "--pointer-from-center": fromVisual["--pointer-from-center"] || "0"
        },
        {
          "--effect-intensity": "0",
          "--pointer-from-center": "0"
        }
      ], { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });
    }
  });

  // 记录当前轮 plan，打断时用于先应用角色重排
  pendingPlan = plan;

  // 完成回调：用 onfinish 事件（打断 cancel 不会触发 onfinish，只有正常完成才触发，
  // 避免打断竞态导致回调丢失）；token 校验防止旧轮回调提交新状态；
  // setTimeout 兜底防止异常情况下永久卡死
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    if (token !== flowToken) return;
    pendingPlan = null;
    applyRoles(plan);
    // 卡片已在目标槽位坐标（place 过），动画终点 transform 与静态 transform 相同；
    // 取消动画残留并用静态渲染精确落定，保证与动画最后帧无缝
    cancelViewAnimations();
    SLOT_KEYS.forEach((key) => renderViewStatic(key, currentSlotViews[key]));
    bufferView.root.style.visibility = "hidden";
    currentCardSrc = currentSlotViews.center.src;
    // 倾斜丝滑归位：把弹簧当前值重置为动画终点倾斜，
    // 弹簧从该值平滑“追赶”鼠标当前位置，避免动画结束瞬间突变
    if (flowEndTilt) {
      rotationSpring.current.x = flowEndTilt.tiltY;
      rotationSpring.current.y = flowEndTilt.tiltX;
      rotationSpring.velocity.x = 0;
      rotationSpring.velocity.y = 0;
    }
    syncCenterView();
    startAnimation();
    setActivePreset(presetButtons[currentIndex]);
  };

  if (leadAnimation) {
    leadAnimation.onfinish = finish;
  } else {
    finish();
  }
  // 兜底：动画时长后仍未提交则强制 finish（旧轮 token 不匹配会自动忽略）
  setTimeout(finish, 500);
}

function switchCard(direction) {
  currentIndex = wrapIndex(currentIndex + direction);
  updateCarousel(direction);
}

let scrollAccumulator = 0;
const SCROLL_STEP = 80;
const CLICK_STEP = 50;
card.addEventListener("wheel", (event) => {
  event.preventDefault();
  let delta = event.deltaY;
  if (event.deltaMode === 1) delta *= 16;
  else if (event.deltaMode === 2) delta *= window.innerHeight;
  const direction = delta > 0 ? 1 : -1;

  if (Math.abs(delta) >= CLICK_STEP) {
    scrollAccumulator = 0;
    switchCard(direction);
    return;
  }

  scrollAccumulator += delta;
  const steps = Math.floor(Math.abs(scrollAccumulator) / SCROLL_STEP);
  if (steps === 0) return;
  scrollAccumulator -= direction * steps * SCROLL_STEP;
  currentIndex = wrapIndex(currentIndex + direction * steps);
  updateCarousel(direction, steps > 1);
}, { passive: false });

SLOT_ELS.left.addEventListener("click", () => switchCard(-1));
SLOT_ELS.right.addEventListener("click", () => switchCard(1));

// 两侧小卡悬停动态效果（v3：卡片常驻舞台，由槽位 hover 驱动对应舞台卡片）
function bindSideHover(slotKey) {
  const slotEl = SLOT_ELS[slotKey];
  slotEl.addEventListener("pointerenter", () => {
    const view = currentSlotViews[slotKey];
    if (!view || view.root.style.visibility !== "visible") return;
    // 变亮、摆正、上浮（覆盖静态姿态 transform）
    view.root.style.transition = "transform 200ms ease, opacity 200ms ease, filter 200ms ease";
    view.root.style.transform = "translateY(-6px)";
    view.root.style.opacity = "1";
    view.root.style.filter = "brightness(1.1) saturate(1.05)";
  });
  slotEl.addEventListener("pointerleave", () => {
    const view = currentSlotViews[slotKey];
    if (!view) return;
    // 平滑恢复静态姿态，随后清除过渡
    renderViewStatic(slotKey, view);
    setTimeout(() => {
      if (view.root.style.transition) view.root.style.transition = "none";
    }, 220);
  });
}
bindSideHover("left");
bindSideHover("right");

// 初始渲染：五个槽位此时已经挂载了同一种 CardView。
commitFlow();
