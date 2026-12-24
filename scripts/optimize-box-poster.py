"""Convertit le poster transparent PNG en WebP alpha (960 et 1600 px de large)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
src = root / "public/assets/img/box-hero-transparent.png"
img = Image.open(src).convert("RGBA")
# Recadre sur le contenu visible avec une petite marge, sans jamais rogner le boîtier.
bbox = img.getbbox()
if bbox:
    pad = 48
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(img.width, bbox[2] + pad)
    bottom = min(img.height, bbox[3] + pad)
    # Conserve le ratio 3:2 pour un cadrage stable entre les tailles.
    w, h = right - left, bottom - top
    target_ratio = 3 / 2
    if w / h < target_ratio:
        new_w = int(round(h * target_ratio))
        left = max(0, left - (new_w - w) // 2)
        right = min(img.width, left + new_w)
    else:
        new_h = int(round(w / target_ratio))
        top = max(0, top - (new_h - h) // 2)
        bottom = min(img.height, top + new_h)
    img = img.crop((left, top, right, bottom))

for width in (960, 1600):
    height = round(img.height * width / img.width)
    resized = img.resize((width, height), Image.LANCZOS)
    out = root / f"public/assets/img/box-hero-transparent-{width}.webp"
    resized.save(out, "WEBP", quality=90, method=6, lossless=False)
    print(out.name, resized.size, out.stat().st_size, "octets")
