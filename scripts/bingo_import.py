#!/usr/bin/env python3
"""
字骨架賓果：把一組原始素材轉成網站用的圖檔。

用法（在專案資料夾執行）：
    python3 scripts/bingo_import.py <素材資料夾> <題組代號> [--title 題組名稱]

例如：
    python3 scripts/bingo_import.py ../九宮格遊戲 zi --title "字"

素材資料夾裡要有（檔名照舊版九宮格的規則，N＝1～9，編號一一對應）：
    字N.jpg            字面（正方形，白底黑字）
    對應字骨架N.jpg     同一個字面＋紫色骨架線

會輸出到 assets/bingo/<題組代號>/：
    face-N.jpg   字面（縮成 340px）
    solved-N.jpg 字面＋骨架（答對後顯示，340px）
    bone-N.png   只有骨架線的透明圖（選項用，220px）
    meta.json    {"title": 題組名稱}

骨架線的抽法：紫色（約 #9628F0）的程度換算成透明度，黑字和白底都會變透明。
需要 Pillow（pip3 install pillow）。
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageFilter

FACE_SIZE = 340
BONE_SIZE = 220
PURPLE = (0x96, 0x28, 0xF0)
# 紫色的「藍減綠」約 200；黑、白、灰都是 0
PURPLE_SPAN = PURPLE[2] - PURPLE[1]
# 骨架線加粗的程度（奇數，越大越粗）
BONE_THICKEN = 5


def find(src: Path, stem: str) -> Path:
    for ext in ('.jpg', '.jpeg', '.png', '.webp', '.JPG', '.PNG'):
        p = src / f'{stem}{ext}'
        if p.exists():
            return p
    sys.exit(f'找不到 {src / stem}.jpg')


def square(im: Image.Image, size: int) -> Image.Image:
    w, h = im.size
    if w != h:
        s = min(w, h)
        im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    return im.resize((size, size), Image.LANCZOS)


def extract_bone(im: Image.Image) -> Image.Image:
    rgb = im.convert('RGB')
    out = Image.new('RGBA', rgb.size, (0, 0, 0, 0))
    src = rgb.load()
    dst = out.load()
    w, h = rgb.size
    for y in range(h):
        for x in range(w):
            r, g, b = src[x, y]
            k = (b - g) / PURPLE_SPAN
            # 紅色也要有一定量，排除純藍
            if k < 0.15 or r < g:
                continue
            a = min(1.0, (k - 0.15) / 0.5)
            dst[x, y] = (*PURPLE, round(a * 255))
    # 線條加粗：縮小成選項後才不會太細、太淡
    alpha = out.getchannel('A').filter(ImageFilter.MaxFilter(BONE_THICKEN))
    solid = Image.new('RGBA', out.size, (*PURPLE, 255))
    solid.putalpha(alpha)
    return solid


def main():
    ap = argparse.ArgumentParser(description='字骨架賓果素材轉檔')
    ap.add_argument('src', type=Path, help='素材資料夾')
    ap.add_argument('set_id', help='題組代號（英數字，例如 zi、yong）')
    ap.add_argument('--title', default='', help='題組名稱（畫面上顯示）')
    a = ap.parse_args()

    if not a.set_id.replace('-', '').replace('_', '').isalnum():
        sys.exit('題組代號只能用英文、數字、- 或 _')
    root = Path(__file__).resolve().parent.parent
    out = root / 'assets' / 'bingo' / a.set_id
    out.mkdir(parents=True, exist_ok=True)

    for n in range(1, 10):
        face = Image.open(find(a.src, f'字{n}')).convert('RGB')
        solved = Image.open(find(a.src, f'對應字骨架{n}')).convert('RGB')
        square(face, FACE_SIZE).save(out / f'face-{n}.jpg', quality=84, optimize=True)
        square(solved, FACE_SIZE).save(out / f'solved-{n}.jpg', quality=84, optimize=True)
        bone = extract_bone(square(solved, BONE_SIZE * 2))
        bone.resize((BONE_SIZE, BONE_SIZE), Image.LANCZOS).save(out / f'bone-{n}.png', optimize=True)
        print(f'  {n}/9')

    (out / 'meta.json').write_text(json.dumps({'title': a.title or a.set_id}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'完成：{out.relative_to(root)}')


if __name__ == '__main__':
    main()
