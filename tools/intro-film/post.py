#!/usr/bin/env python3
"""Post-traitement du film d'ouverture MILES (étalonnage cinéma).

Entrée  : images PNG rendues par Blender Cycles (AgX, 8 bits RGB).
Sortie  : images PNG étalonnées prêtes pour l'encodage (ffmpeg).

Effets (dans l'ordre) :
  1. Bloom multi-échelle sur les hautes lumières (reflets acier, néons)
  2. Streak anamorphique bleu-cyan très discret
  3. Halo bleu nuit derrière le mot + brume de sol
  4. Poussière lumineuse flottante (additive, déterministe)
  5. Éclat de bascule L -> barre à t = 4,95 s (flare radial + streak)
  6. Aberration chromatique latérale subtile
  7. Vignettage doux
  8. Étalonnage : noirs bleu nuit (#020308), contraste doux, saturation froide
  9. Grain filmique animé (déterministe par image)
 10. Fondu au blanc final (6,00 -> 6,17 s) pour le raccord avec le site

Usage :
  python post.py --single build/render/frame_0150.png --t 2.5 --out build/graded_0150.png
  python post.py --in build/frames --out build/graded --start 0 --end 371 --workers 4
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

FPS = 60.0
T_FLASH = 4.95      # bascule L -> barre
T_WHITE_START = 6.00
T_WHITE_END = 6.17

_CTX_CACHE: dict[tuple[int, int], "PostContext"] = {}


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


class PostContext:
    def __init__(self, w: int, h: int):
        self.w, self.h = w, h
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        xn = (xx + 0.5) / w
        yn = (yy + 0.5) / h
        self.xn, self.yn = xn, yn

        # Halo bleu nuit derrière le mot (centre ~ 50 %, 47 %)
        r = np.sqrt(((xn - 0.5) / 0.60) ** 2 + ((yn - 0.46) / 0.40) ** 2)
        halo = np.exp(-2.4 * r * r).astype(np.float32)
        # brume de sol (bande horizontale basse, très douce)
        haze = np.exp(-(((yn - 0.66) / 0.11) ** 2)) * np.exp(-(((xn - 0.5) / 0.66) ** 2))
        self.halo_rgb = (halo[..., None] * np.array([0.030, 0.095, 0.310], np.float32)
                         + haze[..., None] * np.array([0.010, 0.032, 0.090], np.float32))

        # Vignette
        rv = np.sqrt(((xn - 0.5) * 1.04) ** 2 + ((yn - 0.5) * 1.0) ** 2) / 0.7071
        self.vignette = (1.0 - 0.36 * (smoothstep(rv) ** 1.5)).astype(np.float32)[..., None]

        # Flare de bascule (radial + streak horizontal)
        aspect = w / h
        rc = np.sqrt(((xn - 0.5) * aspect) ** 2 + (yn - 0.5) ** 2) / 0.55
        self.flash_radial = np.exp(-(rc * rc) * 2.6).astype(np.float32)
        self.flash_core = np.exp(-(rc * rc) * 16.0).astype(np.float32)
        self.flash_streak = (np.exp(-((yn - 0.5) / 0.0085) ** 2)
                             * np.exp(-np.abs((xn - 0.5) / 0.30) ** 1.5)).astype(np.float32)

        # Poussière (déterministe)
        rng = np.random.default_rng(20261225)
        n = 78
        self.dust_x0 = rng.uniform(0.02, 0.98, n).astype(np.float32)
        self.dust_y0 = rng.uniform(0.02, 0.98, n).astype(np.float32)
        self.dust_vx = rng.uniform(-0.004, 0.004, n).astype(np.float32)
        self.dust_vy = rng.uniform(-0.006, 0.006, n).astype(np.float32)
        self.dust_r = ((1.1 + 8.5 * rng.uniform(0, 1, n) ** 2.4) * (h / 1440.0)).astype(np.float32)
        self.dust_a = ((0.045 + 0.26 * rng.uniform(0, 1, n) ** 2.0) * 0.62).astype(np.float32)
        self.dust_ph = rng.uniform(0, 2 * math.pi, n).astype(np.float32)
        self.dust_fr = rng.uniform(0.25, 0.9, n).astype(np.float32)
        self.dust_amp = rng.uniform(0.002, 0.008, n).astype(np.float32)
        self.dust_tint = np.array([0.62, 0.80, 1.0], np.float32)

        # Matrices d'aberration chromatique (échelle autour du centre)
        cx, cy = w * 0.5, h * 0.5
        self.ca_r = np.float32([[1.0016, 0, -0.0016 * cx], [0, 1.0016, -0.0016 * cy]])
        self.ca_b = np.float32([[0.9984, 0, 0.0016 * cx], [0, 0.9984, 0.0016 * cy]])

    def blur(self, img: np.ndarray, sigma: float) -> np.ndarray:
        if sigma <= 0.5:
            return img
        return cv2.GaussianBlur(img, (0, 0), sigmaX=sigma, sigmaY=sigma, borderType=cv2.BORDER_REFLECT)

    def downsample_blur(self, img: np.ndarray, sigma: float, factor: int = 4) -> np.ndarray:
        h, w = img.shape[:2]
        small = cv2.resize(img, (max(1, w // factor), max(1, h // factor)), interpolation=cv2.INTER_AREA)
        small = cv2.GaussianBlur(small, (0, 0), sigmaX=sigma / factor, sigmaY=sigma / factor,
                                 borderType=cv2.BORDER_REFLECT)
        return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def grade_rgb(rgb: np.ndarray, t: float, frame_idx: int, ctx: PostContext) -> np.ndarray:
    """rgb: float32 HxWx3 [0,1] -> float32 [0,1]."""
    h, w = rgb.shape[:2]
    img = np.clip(rgb, 0.0, 1.0).copy()

    lum = 0.2126 * img[..., 0] + 0.7152 * img[..., 1] + 0.0722 * img[..., 2]

    # ---- 1) Bloom multi-échelle ------------------------------------------
    m = np.clip((lum - 0.68) / 0.30, 0.0, 1.0)
    bright = img * (m * m)[..., None]
    g = (0.46 * ctx.downsample_blur(bright, 7.0, 2)
         + 0.30 * ctx.downsample_blur(bright, 24.0, 4)
         + 0.24 * ctx.downsample_blur(bright, 78.0, 4))
    img = 1.0 - (1.0 - img) * (1.0 - np.clip(g * 0.62, 0.0, 0.95))

    # ---- 2) Streak anamorphique ------------------------------------------
    m2 = np.clip((lum - 0.82) / 0.18, 0.0, 1.0)
    mono = lum * m2 * m2
    sw, sh = max(1, w // 4), max(1, h // 4)
    small = cv2.resize(mono, (sw, sh), interpolation=cv2.INTER_AREA)
    streak = cv2.GaussianBlur(small, (0, 0), sigmaX=sw * 0.065, sigmaY=max(0.6, sh * 0.0035),
                              borderType=cv2.BORDER_REFLECT)
    streak = cv2.resize(streak, (w, h), interpolation=cv2.INTER_LINEAR)
    streak_rgb = streak[..., None] * np.array([0.42, 0.66, 1.0], np.float32) * 0.34
    img = 1.0 - (1.0 - img) * (1.0 - np.clip(streak_rgb, 0.0, 0.9))

    # ---- 3) Halo bleu nuit -----------------------------------------------
    img += ctx.halo_rgb * 0.50

    # ---- 4) Poussière lumineuse ------------------------------------------
    dust_gain = float(smoothstep(min(1.0, t / 0.5)) * (1.0 - smoothstep(max(0.0, (t - 4.55) / 0.45))))
    if dust_gain > 0.001:
        for i in range(len(ctx.dust_r)):
            x = (ctx.dust_x0[i] + ctx.dust_vx[i] * t
                 + ctx.dust_amp[i] * math.sin(t * ctx.dust_fr[i] + ctx.dust_ph[i])) % 1.0
            y = (ctx.dust_y0[i] + ctx.dust_vy[i] * t
                 + ctx.dust_amp[i] * 0.7 * math.cos(t * ctx.dust_fr[i] * 1.3 + ctx.dust_ph[i])) % 1.0
            px, py = x * w, y * h
            rad = float(ctx.dust_r[i])
            R = int(max(2, math.ceil(rad * 3.0)))
            x0, x1 = max(0, int(px) - R), min(w, int(px) + R + 1)
            y0, y1 = max(0, int(py) - R), min(h, int(py) + R + 1)
            if x1 <= x0 or y1 <= y0:
                continue
            gx = np.exp(-((np.arange(x0, x1, dtype=np.float32) - px) ** 2) / (rad * rad))
            gy = np.exp(-((np.arange(y0, y1, dtype=np.float32) - py) ** 2) / (rad * rad))
            twinkle = 0.65 + 0.35 * math.sin(t * ctx.dust_fr[i] * 5.0 + ctx.dust_ph[i])
            amp = float(ctx.dust_a[i]) * dust_gain * twinkle
            img[y0:y1, x0:x1, :] += (gy[:, None] * gx[None, :] * amp)[..., None] * ctx.dust_tint

    # ---- 5) Éclat de bascule L -> barre -----------------------------------
    fl = math.exp(-(((t - T_FLASH) / 0.050) ** 2))
    if fl > 0.002:
        flare = (ctx.flash_radial * 0.60 + ctx.flash_core * 0.85)[..., None] * np.array([0.58, 0.78, 1.0], np.float32)
        flare = flare + ctx.flash_streak[..., None] * np.array([0.72, 0.86, 1.0], np.float32) * 0.85
        flare = np.clip(flare * fl, 0.0, 1.0)
        img = 1.0 - (1.0 - img) * (1.0 - flare)
        # léger boost de bloom autour de l'éclat
        img += ctx.flash_radial[..., None] * np.array([0.20, 0.30, 0.45], np.float32) * (0.35 * fl)

    # ---- 6) Aberration chromatique ----------------------------------------
    if t < 6.0:
        ch = cv2.split(np.clip(img, 0.0, 1.0).astype(np.float32))
        r_ch = cv2.warpAffine(ch[0], ctx.ca_r, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        b_ch = cv2.warpAffine(ch[2], ctx.ca_b, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        img = np.dstack([r_ch, ch[1], b_ch])

    # ---- 7) Vignette ------------------------------------------------------
    img *= ctx.vignette

    # ---- 8) Étalonnage ----------------------------------------------------
    # noirs bleu nuit #020308
    lift = np.array([0.004, 0.008, 0.022], np.float32)
    img = img * 0.975 + lift
    # contraste doux (S-curve)
    img = np.clip(img, 0.0, 1.0)
    img = 0.72 * img + 0.28 * (img * img * (3.0 - 2.0 * img))
    # saturation froide
    l2 = 0.2126 * img[..., 0] + 0.7152 * img[..., 1] + 0.0722 * img[..., 2]
    img = l2[..., None] + 1.09 * (img - l2[..., None])
    img[..., 2] += 0.012 * l2  # hautes lumières très légèrement bleutées
    img[..., 0] -= 0.004 * l2
    img = np.clip(img, 0.0, 1.0)

    # ---- 9) Grain animé ---------------------------------------------------
    seed = (frame_idx * 7919 + 1234567) & 0x7FFFFFFF
    rng = np.random.default_rng(seed)
    grain_amp = 0.0085 + 0.0115 * (1.0 - l2)
    grain = rng.standard_normal((h, w), dtype=np.float32) * grain_amp
    cgrain = rng.standard_normal((h, w, 3), dtype=np.float32) * 0.0028
    img = np.clip(img + grain[..., None] + cgrain, 0.0, 1.0)

    # ---- 10) Fondu au blanc final -----------------------------------------
    if t >= T_WHITE_START:
        u = float(smoothstep(min(1.0, (t - T_WHITE_START) / (T_WHITE_END - T_WHITE_START))))
        white = np.array([0.955, 0.975, 1.0], np.float32)
        img = img * (1.0 - u) + white * u

    return np.clip(img, 0.0, 1.0)


def _ctx_for(w: int, h: int) -> PostContext:
    key = (w, h)
    if key not in _CTX_CACHE:
        _CTX_CACHE[key] = PostContext(w, h)
    return _CTX_CACHE[key]


def load_rgb(path: Path) -> np.ndarray:
    bgr = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(f"Image illisible : {path}")
    return bgr[..., ::-1].astype(np.float32) / 255.0


def save_rgb(path: Path, rgb: np.ndarray, quality: int = 0) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bgr = (np.clip(rgb[..., ::-1], 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)
    ext = path.suffix.lower()
    if ext in (".jpg", ".jpeg"):
        cv2.imwrite(str(path), bgr, [cv2.IMWRITE_JPEG_QUALITY, quality or 92])
    elif ext == ".webp":
        cv2.imwrite(str(path), bgr, [cv2.IMWRITE_WEBP_QUALITY, quality or 88])
    else:
        cv2.imwrite(str(path), bgr, [cv2.IMWRITE_PNG_COMPRESSION, 3])


def process_one(in_path: Path, out_path: Path, t: float, frame_idx: int) -> None:
    rgb = load_rgb(in_path)
    h, w = rgb.shape[:2]
    ctx = _ctx_for(w, h)
    out = grade_rgb(rgb, t, frame_idx, ctx)
    save_rgb(out_path, out)


def process_chunk(jobs: list[tuple[str, str, int]]) -> list[str]:
    done = []
    for in_path, out_path, frame_idx in jobs:
        t = frame_idx / FPS
        process_one(Path(in_path), Path(out_path), t, frame_idx)
        done.append(out_path)
    return done


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--single", default="")
    ap.add_argument("--t", type=float, default=None)
    ap.add_argument("--out", default="")
    ap.add_argument("--in", dest="indir", default="")
    ap.add_argument("--outdir", default="")
    ap.add_argument("--pattern", default="frame_%04d.png")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=371)
    ap.add_argument("--workers", type=int, default=min(4, os.cpu_count() or 1))
    ap.add_argument("--resume", action="store_true")
    args = ap.parse_args()

    if args.single:
        if not args.out:
            raise SystemExit("--out requis avec --single")
        in_path = Path(args.single)
        rgb = load_rgb(in_path)
        h, w = rgb.shape[:2]
        ctx = _ctx_for(w, h)
        # t déduit du nom frame_XXXX.png si non fourni
        t = args.t
        if t is None:
            import re
            m = re.search(r"(\d{4})", in_path.stem)
            t = int(m.group(1)) / FPS if m else 0.0
        frame_idx = int(round(t * FPS))
        out = grade_rgb(rgb, t, frame_idx, ctx)
        save_rgb(Path(args.out), out)
        print(f"POST single {in_path.name} t={t:.2f}s ({w}x{h}) -> {args.out}")
        return 0

    if not args.indir or not args.outdir:
        raise SystemExit("--in et --outdir requis (ou --single/--out)")
    indir, outdir = Path(args.indir), Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    jobs = []
    for f in range(args.start, args.end + 1):
        in_path = indir / (args.pattern % f)
        out_path = outdir / (args.pattern % f)
        if not in_path.exists():
            continue
        if args.resume and out_path.exists() and out_path.stat().st_size > 1000:
            continue
        jobs.append((str(in_path), str(out_path), f))
    if not jobs:
        print("POST nothing to do")
        return 0
    print(f"POST {len(jobs)} images ({args.workers} workers)")
    t0 = time.time()
    workers = max(1, min(args.workers, len(jobs)))
    if workers == 1:
        process_chunk(jobs)
    else:
        # gros lots pour limiter les allers-retours de processus
        chunks = [jobs[i::workers] for i in range(workers)]
        with ProcessPoolExecutor(max_workers=workers) as ex:
            list(ex.map(process_chunk, chunks))
    dt = time.time() - t0
    print(f"POST done {len(jobs)} images in {dt:.1f}s ({dt / len(jobs):.2f}s/img)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
