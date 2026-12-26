"""Textures procedurales PLA MILES (v3.1) - tuile 0,25 m, 2048x2048.

Genere dans build/v3/tex/ :
  pla_rough.png  : rugosite (smudges doigts, voiles, grain fin) - BOX projection
  pla_bump.png   : hauteur micro (orange peel, micro-rayures, poussieres)
  pla_color.png  : variation de teinte (voiles plus clairs / plus sombres)
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / "build" / "v3" / "tex"
N = 2048
TILE_M = 0.25  # 0.122 mm / px


def fbm(res, seed, base_sigma=8.0, octaves=4, persistence=0.55, aniso=1.0):
    """Bruit fractal 0..1 par octaves de bruit gaussien floute."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((res, res), np.float32)
    amp = 1.0
    norm = 0.0
    sigma = base_sigma
    for _ in range(octaves):
        n = rng.standard_normal((res, res)).astype(np.float32)
        sx = sigma
        sy = max(0.6, sigma / max(aniso, 1e-3))
        pad = int(max(sx, sy) * 3) + 1
        np_ = np.pad(n, pad, mode="wrap")
        np_ = cv2.GaussianBlur(np_, (0, 0), sigmaX=sx, sigmaY=sy)
        n = np_[pad:-pad, pad:-pad]
        n /= (n.std() + 1e-6)
        acc += n * amp
        norm += amp
        amp *= persistence
        sigma *= 0.5
    acc /= norm
    return acc


def norm01(a):
    lo, hi = np.percentile(a, 0.5), np.percentile(a, 99.5)
    return np.clip((a - lo) / (hi - lo + 1e-6), 0.0, 1.0)


def wrap_blur(a, sigma):
    pad = int(sigma * 3) + 1
    p = np.pad(a, pad, mode="wrap")
    b = cv2.GaussianBlur(p, (0, 0), sigma)
    return b[pad:-pad, pad:-pad]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(7)

    # ---------------- rugosite : voiles + traces de doigts + grain
    smudge = norm01(fbm(N, 11, base_sigma=110.0, octaves=4, persistence=0.5))
    smudge2 = norm01(fbm(N, 12, base_sigma=34.0, octaves=3, persistence=0.55))
    # traces directionnelles (doigts / essuyage) : bruit etire
    streak = norm01(fbm(N, 13, base_sigma=26.0, octaves=3, persistence=0.5, aniso=7.0))
    streak = cv2.warpAffine(streak, cv2.getRotationMatrix2D((N / 2, N / 2), 24.0, 1.0), (N, N), borderMode=cv2.BORDER_WRAP)
    fine = norm01(fbm(N, 14, base_sigma=1.6, octaves=2, persistence=0.5))
    rough = 0.50 + 0.26 * (smudge - 0.5) + 0.16 * (streak - 0.5) + 0.10 * (smudge2 - 0.5) + 0.06 * (fine - 0.5)
    # quelques zones plus mates (poussieres/voile) et zones plus brillantes (doigts)
    rough = np.clip(rough, 0.0, 1.0)
    cv2.imwrite(str(OUT / "pla_rough.png"), (rough * 255).astype(np.uint8))

    # ---------------- hauteur micro : orange peel + micro-rayures + poussieres
    peel = fbm(N, 21, base_sigma=2.2, octaves=3, persistence=0.5)
    h = 0.5 + 0.085 * peel
    # micro-rayures
    for _ in range(55):
        x0, y0 = rng.integers(0, N, 2)
        ang = rng.normal(0.6, 0.5)
        length = rng.uniform(18, 160)
        x1 = int(x0 + length * np.cos(ang))
        y1 = int(y0 + length * np.sin(ang))
        val = int(rng.uniform(-28, -10))
        cv2.line(h, (int(x0), int(y0)), (x1, y1), val, thickness=1, lineType=cv2.LINE_AA)
    # poussieres (petits points clairs)
    for _ in range(260):
        x0, y0 = rng.integers(0, N, 2)
        r = int(rng.integers(1, 3))
        cv2.circle(h, (int(x0), int(y0)), r, int(rng.uniform(30, 80)), -1, lineType=cv2.LINE_AA)
    h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 0.6)
    h = norm01(h)
    # hauteur encodee 16 bits pour un bump propre
    cv2.imwrite(str(OUT / "pla_bump.png"), (np.clip(h, 0, 1) * 65535).astype(np.uint16))

    # ---------------- variation de teinte (0 = plus sombre, 1 = plus clair)
    tone = 0.5 + 0.34 * (smudge - 0.5) + 0.22 * (smudge2 - 0.5) + 0.10 * (peel - peel.mean())
    tone = norm01(tone)
    cv2.imwrite(str(OUT / "pla_color.png"), (tone * 255).astype(np.uint8))
    print("TEX_PLA_OK", OUT, "tile", TILE_M, "m", N, "px")


if __name__ == "__main__":
    main()
