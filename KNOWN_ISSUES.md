# Lighting Card 项目 — 待修复问题记录

> 首次记录：2026-08-09 ｜ 更新：2026-08-14（常驻舞台与中断连续性优化）
> 状态：**核心问题已修复，仍需真机确认**
> 记录人：GitHub Copilot（与用户共同排查）

---

## 项目概况

- 三国杀卡牌全息（holo）效果展示页，纯静态 HTML/CSS/JS
- 核心功能：卡片全息光效、卡片流转轮播（滚轮/点击切换）、右下角折叠选择器、本地图片上传（前端 Canvas 出血裁切）
- 运行：`python3 -m http.server 8000` → http://localhost:8000（8000 被占用时用 8001）
- 文件：`index.html` / `styles.css` / `script.js` / `crop_card.sh` / `assets/`（已初始化 Git）

---

## ✅ 统一渲染架构（2026-08-14）

**旧架构**：动画时隐藏真实卡片，用复制图片的流动层做动画 → 导致复制品与真实卡画质、对齐、闪烁效果不一致。

**当前架构（常驻舞台 + CardView 角色重排）**：
- 6 个 `CardView` 始终挂在固定的 `card-stage`，槽位只负责提供布局位置、点击和悬停事件。
- 每张卡都统一含 `root/rotator/front/img/shine/glare`，静态显示和动画显示使用同一套节点与渲染层。
- `place()` 使用槽位的视口坐标定位卡片；窗口缩放、页面滚动和移动端视口变化会触发一次合并后的重新布局。
- 动画中断时先读取卡片当前的矩形、根变换、倾斜矩阵和全息变量，再从真实当前状态继续下一段 FLIP，避免从完整槽位起点重新跳播。
- `CSS.registerProperty` 注册全息 CSS 变量（`--effect-intensity` 等），使 WAAPI 可以连续插值。
- `flowToken`、`pendingPlan` 和可取消的兜底计时器共同保证旧动画回调不会污染新状态。

**已验证（自动化）**：
- ✅ 初始渲染：5 槽位 + 1 buffer，内容顺序正确
- ✅ 单次 FLIP：6 张真实卡在舞台上同步移动，结束后角色重排正确
- ✅ 快速打断：从中断瞬间的实际位置、倾斜和全息状态继续播放
- ✅ 响应式布局：缩放、滚动和移动端 visual viewport 变化后重新对齐
- ✅ 全息效果在动画中保留（每张卡都是真实卡）

**待真机确认**：旧问题 1（整体黑屏）、2（模糊↔清晰画质切换）、3（中心对齐）是否已被新架构彻底解决——新架构理论上去掉了这些根源，需真实浏览器验证。

---

## 待修复问题（按优先级）

### 问题 6：滚动时两侧小卡偶发闪烁 ✅ 已修复（2026-08-14）

**现象**：连续滚动过程中，左侧或右侧小卡偶尔出现一帧透明、亮度突变或重新绘制。

**根因与修复**：

1. 普通卡使用 `filter: none`，远景卡使用 blur/brightness/saturate；切换时浏览器可能临时销毁并重建滤镜合成层 → 普通状态也改用等价的 `blur(0px) brightness(1) saturate(1)`，让整个动画始终使用同一条滤镜管线。
2. 旧逻辑以第一张卡的动画完成作为整组结束信号，其他小卡可能还差一帧就被 `cancel()` → 改为等待本轮全部 root、rotator 和全息变量动画 `Promise.allSettled()` 后再落定静态状态。
3. `setSource()` 会重复给未变化的图片设置相同 `src` → 相同资源直接跳过，并给图片启用异步解码，减少无意义重绘。
4. 为卡片根节点、倾斜层和正面层补充 `backface-visibility: hidden`，降低 3D 合成过程中的背面闪烁。

**验证（2026-08-14）**：自动化连续 20 次正向、12 次反向滚轮后，始终保持 5 张可见卡 + 1 张隐藏缓冲卡；两侧滤镜和透明度状态正确，控制台无错误。

**相关代码**：`script.js` → `CardView.setSource()` / `NORMAL_CARD_FILTER` / `playFlow()` 完成同步；`styles.css` → `.card-view` / `.card__rotator` / `.card__front`

---

### 问题 5：从中心飞出的卡，全息效果（闪光/打灯/虹彩）动画结束瞬间突变 ✅ 已修复（2026-08-10）

**现象**：大卡从中心飞到两侧小卡时，动画过程中保留中心全息效果（闪光 + 指针打灯 + 虹彩），动画结束瞬间全部消失，突变突兀。

**根因**：`--effect-intensity` / `--pointer-from-center` 两个核心变量驱动**所有**全息图层（`.card__shine` 闪光 `opacity: var(--effect-intensity)`、`.card__shine::after` 虹彩、`.card__glare` 指针打灯 `opacity: calc(...)`）。旧修复只对 `.card__shine` 单层做 opacity 动画，打灯/虹彩等其他图层仍在动画结束瞬间突变。

**修复**：改为直接动画核心驱动变量——`view.rotator.animate([{ "--effect-intensity": 当前值, "--pointer-from-center": 当前值 }, { 0, 0 }], 420ms)`。所有全息图层都经由 CSS 依赖这两个变量，动画变量即同步平滑消退全部效果。

**相关代码**：`script.js` → `playFlow()` 中 `if (item.fromIdx === 2)` 分支

**待真机确认**：WAAPI 对已 `registerProperty` 的自定义属性插值可靠（之前测试失败是 hidden 页面时间加速所致，非代码问题）。

---

### 问题 4：快速滚动打断时状态卡死、错位或跳动 ✅ 已修复（2026-08-14）

**现象**：动画进行中（420ms 内）再次滚动触发打断，最终卡片卡在舞台（`stage=6, slot=0`）或中心卡与 `currentIndex` 错位一格（每次滚动 +1 偏差）。

**根因与修复**：

1. **完成回调竞态（卡死）**：取消动画时使旧完成 promise 失效 → 使用 `onfinish`、可取消兜底计时器、`settled` 防重入和 `flowToken` 校验。

2. **打断丢步（内容不回退）**：打断时先应用上一轮未提交的 `pendingPlan`，保持内容角色已经前进一格。

3. **索引偏移一格（+3 应为 +2）**：buffer 卡使用目标中心的 `±2`，避免远景卡错位。

4. **视觉跳动**：旧逻辑取消后重新从完整槽位矩形开始 → 打断时读取每张卡当前的 `getBoundingClientRect()`、根变换、rotator 倾斜矩阵及全息变量，再从该真实状态计算新的 FLIP 起点。

5. **快速滚轮重复打断/动画积压**：一次触控板滑动会连续产生多个 `wheel` 事件。逐帧重建 FLIP 会导致卡片挤压跳动，顺序队列又会在停止滚动后继续播放。当前改为“最新输入优先”：70ms 内的高频事件合并，同向输入直接把当前动画加速完成而不追加任务，反向输入只保留一次反转；滚轮空闲 120ms 后进一步加速收尾。

**验证（2026-08-14）**：自动化连续发送 8 次快速正向滚轮，输入停止后约 85ms 落定；动画中快速正向再反向，约 186ms 落定并回到正确卡牌。两组测试均无控制台错误，动画中卡片轨迹保持连续。

**相关代码**：`script.js` → `playFlow()` / `applyRoles()` / `makePlan()` / `scheduleWheelStep()` / `dispatchWheelStep()` / `flushPendingWheelStep()`

---

## 旧问题记录（已被新架构修复/待真机确认）

### 问题 1（旧）：网页整体偶尔黑屏闪烁
- 新架构不再隐藏真实卡/切换合成层，理论上已解决 → **待真机确认**

### 问题 2（旧）：动画模糊 ↔ 静止清晰画质瞬间切换
- 新架构动画的就是真实卡（无复制品画质差异），理论上已解决 → **待真机确认**

### 问题 3（旧）：中心卡牌对不齐
- 新架构用真实卡片 FLIP（`getBoundingClientRect()` 视口坐标 + 本体动画），对齐由浏览器布局保证 → **待真机确认**

---

## 相关代码位置

| 功能 | 位置 |
|------|------|
| CardView 类（卡片本体） | `script.js` → `class CardView` / `place()` |
| 槽位 + 舞台 | `script.js` → `slotViews` / `cardStage` |
| FLIP 流转动画 | `script.js` → `playFlow()` / `makePlan()` / `snapshotViewMotion()` |
| 响应式重排 | `script.js` → `getRect()` / `scheduleLayoutSync()` |
| 完成回调 | `script.js` → `invalidateFlow()` / `playFlow()` 末尾 |
| 全息变量注册 | `script.js` → `CSS.registerProperty` |
| 样式 | `styles.css` → `.card-view` / `.card-stage` / `.card__rotator` 等 |
