#!/bin/bash
# ============================================================
# 三国杀卡牌出血裁切工具
# 将「含 2mm 出血」的卡牌图（91mm × 66mm）居中裁切为
# 实际卡牌尺寸（87mm × 62mm），四周各裁掉 2mm 出血。
#
# 用法: ./crop_card.sh <输入图片> <输出图片>
# 例:   ./crop_card.sh "assets/新图.png" "assets/card.png"
# ============================================================
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "用法: $0 <输入图片> <输出图片>"
  exit 1
fi

INPUT="$1"
OUTPUT="$2"

# 读取原图像素尺寸
W=$(sips -g pixelWidth "$INPUT" | awk '/pixelWidth/{print $2}')
H=$(sips -g pixelHeight "$INPUT" | awk '/pixelHeight/{print $2}')

# 出血换算：含出血 66mm(宽) x 91mm(高) -> 实际 62mm x 87mm
# 裁切后像素（四舍五入取整）
CW=$(python3 -c "print(round($W * 62 / 66))")
CH=$(python3 -c "print(round($H * 87 / 91))")

# sips 从图像中心裁剪（参数顺序：先高后宽）
sips -c "$CH" "$CW" "$INPUT" --out "$OUTPUT" >/dev/null

echo "完成: $INPUT (${W}x${H}) -> $OUTPUT (${CW}x${CH})"
