# Lighting Card 项目 — 待修复问题记录

> 首次记录：2026-08-09 ｜ 更新：2026-08-10（渲染架构已重构）
> 状态：**部分修复，仍有待处理项**
> 记录人：GitHub Copilot（与用户共同排查）

---

## 项目概况

- 三国杀卡牌全息（holo）效果展示页，纯静态 HTML/CSS/JS
- 核心功能：卡片全息光效、卡片流转轮播（滚轮/点击切换）、右下角折叠选择器、本地图片上传（前端 Canvas 出血裁切）
- 运行：`python3 -m http.server 8000` → http://localhost:8000（8000 被占用时用 8001）
- 文件：`index.html` / `styles.css` / `script.js` / `crop_card.sh` / `assets/`（已初始化 Git）

---

## ✅ 渲染架构已重构（2026-08-10）——旧问题大概率已解决

**旧架构**：动画时隐藏真实卡片，用 6 个「复制图片的流动层」（只含 img 无全息）做动画 → 导致复制品与真实卡画质/对齐/闪烁差异（即旧问题 1/2/3）。

**新架构（FLIP + CardView 角色重排）**：
- `CardView` 类：每张卡统一含 `root/rotator/front/img/shine/glare`（完整全息结构）
- 5 个槽位（farL/left/center/right/farR）各持有自己的 CardView，另有 1 个 `bufferView` 做进入卡
- 动画 = **卡片本体 FLIP**：`moveToStage()` 把真实 CardView 移到全屏 `card-stage`，用 Web Animations 从 from-rect 飞到 to-rect，结束后 `mount()` 回新槽位（角色重排，卡片带内容移动）
- `CSS.registerProperty` 注册全息 CSS 变量（`--effect-intensity` 等），使 WAAPI 可连续插值
- 不再创建第二套卡片节点 → 从根本消除画质/对齐/闪烁问题

**已验证（自动化）**：
- ✅ 初始渲染：5 槽位 + 1 buffer，内容顺序正确
- ✅ 单次 FLIP：动画中 6 张真实卡全部移入舞台同步移动（18 个动画运行），结束 mount 回槽位、角色重排正确
- ✅ 全息效果在动画中保留（每张卡都是真实卡）
- ⚠️ 快速滚动打断有 bug（见下「问题 4」）

**待真机确认**：旧问题 1（整体黑屏）、2（模糊↔清晰画质切换）、3（中心对齐）是否已被新架构彻底解决——新架构理论上去掉了这些根源，需真实浏览器验证。

---

## 待修复问题（按优先级）

### 问题 5：从中心飞出的卡，全息效果（闪光/打灯/虹彩）动画结束瞬间突变 ✅ 已修复（2026-08-10）

**现象**：大卡从中心飞到两侧小卡时，动画过程中保留中心全息效果（闪光 + 指针打灯 + 虹彩），动画结束瞬间全部消失，突变突兀。

**根因**：`--effect-intensity` / `--pointer-from-center` 两个核心变量驱动**所有**全息图层（`.card__shine` 闪光 `opacity: var(--effect-intensity)`、`.card__shine::after` 虹彩、`.card__glare` 指针打灯 `opacity: calc(...)`）。旧修复只对 `.card__shine` 单层做 opacity 动画，打灯/虹彩等其他图层仍在动画结束瞬间突变。

**修复**：改为直接动画核心驱动变量——`view.rotator.animate([{ "--effect-intensity": 当前值, "--pointer-from-center": 当前值 }, { 0, 0 }], 420ms)`。所有全息图层都经由 CSS 依赖这两个变量，动画变量即同步平滑消退全部效果。

**相关代码**：`script.js` → `playFlow()` 中 `if (item.fromIdx === 2)` 分支

**待真机确认**：WAAPI 对已 `registerProperty` 的自定义属性插值可靠（之前测试失败是 hidden 页面时间加速所致，非代码问题）。

---

### 问题 4：快速滚动打断时状态卡死/错位 ✅ 已修复（2026-08-10）

**现象**：动画进行中（420ms 内）再次滚动触发打断，最终卡片卡在舞台（`stage=6, slot=0`）或中心卡与 `currentIndex` 错位一格（每次滚动 +1 偏差）。

**三个根因与修复**：

1. **完成回调丢失（卡死）**：`playFlow` 末尾用 `firstAnimation.finished.then(finish)`，打断时 `cancelViewAnimations()` 使旧动画 `finished` promise reject，新动画回调竞态丢失 → 改为 `leadAnimation.onfinish = finish`（cancel 不触发 onfinish，只有正常完成触发）+ `setTimeout(finish, 500)` 兜底 + `settled` 防重入 + `token` 校验。

2. **打断丢步（内容不回退）**：打断时 `restoreSlotViews()` 把卡片回退到动画前槽位，导致每轮打断动画原地重放 → 提取 `applyRoles(plan)` 角色重排函数，打断时先应用上一轮未提交的 `pendingPlan`（内容前进一格）再重建。

3. **索引偏移一格（+3 应为 +2）**：`makePlan` 里 buffer 卡（新进入 farR/farL）的 src 用 `getCardSrc(currentIndex ± 3)`，但 `currentIndex` 已是目标中心，新 farR 应为 **+2**（-2）→ 修正为 `±2`。这个 bug 导致每次滚动 farR 错位一格、连续滚动中心 +1 偏差。

**验证（自动化）**：慢速 4 步、正向/反向/混合快速打断，center 均与 `currentIndex` 精确匹配，槽位序列连续无跳格。

**相关代码**：`script.js` → `playFlow()` / `applyRoles()` / `makePlan()`

---

## 旧问题记录（已被新架构修复/待真机确认）

### 问题 1（旧）：网页整体偶尔黑屏闪烁
- 新架构不再隐藏真实卡/切换合成层，理论上已解决 → **待真机确认**

### 问题 2（旧）：动画模糊 ↔ 静止清晰画质瞬间切换
- 新架构动画的就是真实卡（无复制品画质差异），理论上已解决 → **待真机确认**

### 问题 3（旧）：中心卡牌对不齐
- 新架构用真实卡片 FLIP（`getRect` offset 坐标 + 本体动画），对齐由浏览器布局保证 → **待真机确认**

---

## 相关代码位置

| 功能 | 位置 |
|------|------|
| CardView 类（卡片本体） | `script.js` → `class CardView` |
| 槽位 + 舞台 | `script.js` → `slotViews` / `cardStage` |
| FLIP 流转动画 | `script.js` → `playFlow()` / `makePlan()` / `moveToStage()` / `mount()` |
| 完成回调 | `script.js` → `playFlow` 末尾 `firstAnimation.finished.then(finish)` ⚠️ bug 位置 |
| 全息变量注册 | `script.js` → `CSS.registerProperty` |
| 样式 | `styles.css` → `.card-view` / `.card-stage` / `.card__rotator` 等 |
