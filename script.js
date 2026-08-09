const card = document.querySelector(".card");
const rotator = document.querySelector(".card__rotator");

// State
const rotationSpring = createSpring({ x: 0, y: 0 });
const backgroundSpring = createSpring({ x: 50, y: 50 });
const pointerSpring = createSpring({ x: 50, y: 50, effectIntensity: 0 });
const springs = [rotationSpring, backgroundSpring, pointerSpring];

let frameId = null;
let lastTimestamp = 0;
let resetTimer = null;
let springSettings;

// Configuration
const springInteractSettings = {
  stiffness: 0.066,
  damping: 0.25
};

const springReturnSettings = {
  stiffness: 0.01,
  damping: 0.06
};

// Main flow
springSettings = springInteractSettings;

if (card && rotator) {
  card.addEventListener("pointermove", handlePointerMove);
  card.addEventListener("pointerleave", handlePointerLeave);
  card.addEventListener("pointercancel", handlePointerLeave);
}

// Visual updates
function setRotation({ x, y }) {
  rotator.style.setProperty("--tilt-left-right", `${x}deg`);
  rotator.style.setProperty("--tilt-up-down", `${y}deg`);
}

function setShineBackground({ x, y }) {
  rotator.style.setProperty("--background-x", `${x}%`);
  rotator.style.setProperty("--background-y", `${y}%`);
}

function getPointerDistanceFromCenter(x, y) {
  const distance = Math.hypot(x - 50, y - 50) / 50;

  return round(clamp(distance, 0, 1));
}

function setPointer({ x, y, effectIntensity }) {
  rotator.style.setProperty("--pointer-x", `${x}%`);
  rotator.style.setProperty("--pointer-y", `${y}%`);
  rotator.style.setProperty(
    "--pointer-from-center",
    getPointerDistanceFromCenter(x, y)
  );
  rotator.style.setProperty("--effect-intensity", effectIntensity);
}

function applyVisualState() {
  setRotation({
    x: round(rotationSpring.current.x),
    y: round(rotationSpring.current.y)
  });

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

// Animation loop
function animateCard(timestamp) {
  if (!lastTimestamp) {
    lastTimestamp = timestamp;
  }

  const deltaTime = Math.min((timestamp - lastTimestamp) / 16.666, 4);
  lastTimestamp = timestamp;

  springs.forEach((spring) => {
    updateSpring(spring, deltaTime);
  });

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
  if (frameId === null) {
    frameId = requestAnimationFrame(animateCard);
  }
}

// Pointer interaction
function handlePointerMove(event) {
  clearTimeout(resetTimer);
  resetTimer = null;
  springSettings = springInteractSettings;

  const rect = card.getBoundingClientRect();
  const pointerPosition = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };

  const pointer = {
    x: round(clamp((pointerPosition.x / rect.width) * 100)),
    y: round(clamp((pointerPosition.y / rect.height) * 100))
  };

  const center = {
    x: pointer.x - 50,
    y: pointer.y - 50
  };

  setSpringTarget(rotationSpring, {
    // Same tilt strength: 50% center offset becomes about 14deg.
    x: round(-(center.x / 3.5)),
    y: round(center.y / 3.5)
  });
  setSpringTarget(backgroundSpring, {
    x: mapRange(pointer.x, 0, 100, 37, 63),
    y: mapRange(pointer.y, 0, 100, 33, 67)
  });
  setSpringTarget(pointerSpring, {
    x: pointer.x,
    y: pointer.y,
    effectIntensity: 1
  });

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

// Utility functions
function mapRange(value, fromMin, fromMax, toMin, toMax) {
  const progress = (value - fromMin) / (fromMax - fromMin);

  return round(toMin + progress * (toMax - toMin));
}

function clamp(value, min = 0, max = 100) {
  return Math.min(Math.max(value, min), max);
}

function round(value, precision = 3) {
  return Number(value.toFixed(precision));
}

// Custom spring implementation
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

function resetSpringVelocity(spring) {
  spring.axes.forEach((axis) => {
    spring.velocity[axis] = 0;
  });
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
  return spring.axes.every((axis) => {
    const distance = Math.abs(spring.target[axis] - spring.current[axis]);
    const speed = Math.abs(spring.velocity[axis]);

    return distance < STOP_THRESHOLD && speed < STOP_THRESHOLD;
  });
}

function finishSpringAtTarget(spring) {
  spring.current = { ...spring.target };
  resetSpringVelocity(spring);
}

// ============================================================
// 卡牌选择功能：上传本地图片 + 切换预设卡牌
// ============================================================
const cardImg = document.querySelector(".card__front img");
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

// 点击面板外部时收起
window.addEventListener("click", (event) => {
  if (!picker.contains(event.target)) {
    setPickerOpen(false);
  }
});

// 预设卡牌列表（新增卡牌时在此追加）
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

// 渲染预设缩略图
const presetButtons = PRESETS.map((preset) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "picker__preset";
  btn.title = preset.name;

  const thumb = document.createElement("img");
  thumb.src = preset.src;
  thumb.alt = preset.name;
  btn.appendChild(thumb);

  btn.addEventListener("click", () => {
    cardImg.src = preset.src;
    setActivePreset(btn);
    setPickerOpen(false);
  });

  presetsEl.appendChild(btn);
  return btn;
});

function setActivePreset(activeBtn) {
  presetButtons.forEach((btn) =>
    btn.classList.toggle("is-active", btn === activeBtn)
  );
}

// 默认标记当前显示的卡牌
setActivePreset(presetButtons[0]);

// 上传本地图片
pickBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const image = new Image();
    image.onload = () => {
      // 按出血规则裁切（含 2mm 出血 91x66 -> 实际 87x62），并清除预设高亮
      cardImg.src = cropBleed(image);
      setActivePreset(null);
    };
    image.src = event.target.result;
  };
  reader.readAsDataURL(file);
  fileInput.value = "";
  setPickerOpen(false);
});

// 居中裁掉四周 2mm 出血，输出实际卡牌比例（62/87）的图片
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
  canvas
    .getContext("2d")
    .drawImage(image, offsetX, offsetY, cropW, cropH, 0, 0, cropW, cropH);

  return canvas.toDataURL("image/png");
}
