#!/usr/bin/env python3
"""Post-traitement linéaire « école Squirrel View » pour l'ouverture MILES v2.

Entrée : EXR linéaire (beauty) rendu par Cycles (miles_intro_film.py).
Sortie : images PNG 8 bits étalonnées (graded/), prêtes pour l'encodage ffmpeg.
Ordre (référence : post.py de squirrel-view-opus-5-6, adapté à MILES) :
  0. Halo bleu nuit derrière le mot + poussière lumineuse (linéaire)
  1. Glare : PSF 1/r² (rayons irréguliers) + bloom multi-échelle (linéaire)
  2. Streak anamorphique horizontal discret (linéaire)
  3. Vignette (linéaire)
  4. Franges chromatiques radiales (±0,055 %)
  5. Tone map AgX Medium High Contrast via LUT 3D 65³ (export OCIO)
  6. Étalonnage : hauts froids MILES, ombres bleu nuit, saturation 1,08
  7. Grain filmique (tuiles de bruit prégaussé, amplitude ∝ luminance)
  8. Pulse de bloom à l'embrasement de la barre (4,985 s) + blanc final (5,98→6,15 s)

Usage :
  python post.py --indir build/frames_exr --outdir build/graded --workers 4 --resume
  python post.py --exr build/frames_exr/frame_0150.exr --out build/test.png
"""
from __future__ import annotations

import argparse
import math
import os
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DEFAULT_LUT = str(HERE / "assets" / "agx.npz")


# ------------------------------------------------------------------ chargement EXR
def load_exr(path: Path) -> np.ndarray:
    import OpenEXR
    with OpenEXR.File(str(path)) as f:
        ch = f.parts[0].channels
        if "RGB" in ch:
            arr = np.asarray(ch["RGB"].pixels, dtype=np.float32)
        elif all(k in ch for k in ("R", "G", "B")):
            arr = np.stack([np.asarray(ch[k].pixels, dtype=np.float32) for k in ("R", "G", "B")], -1)
        else:
            arr = np.asarray(next(iter(ch.values())).pixels, dtype=np.float32)[..., :3]
    arr = np.nan_to_num(arr, nan=0.0, posinf=200.0, neginf=0.0)
    return np.clip(arr, 0.0, 200.0).astype(np.float32)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ------------------------------------------------------------------ LUT AgX
class AgxLUT:
    def __init__(self, path: Path, key: str = "mhc"):
        z = np.load(path)
        self.lut = z[key].astype(np.float32)
        self.lo = float(z["lo"])
        self.hi = float(z["hi"])
        self.n = self.lut.shape[0] - 1
        self.lut_ch = [np.ascontiguousarray(self.lut[..., c]) for c in range(3)]

    def apply(self, c: np.ndarray, gain: float) -> np.ndarray:
        c = np.maximum(c * gain, 0.0)
        mn = 2.0 ** self.lo
        v = (np.log2(np.maximum(c, mn)) - self.lo) * (self.n / (self.hi - self.lo))
        v = np.clip(v, 0.0, self.n - 1e-4)
        idx = v.astype(np.int32)
        fr = (v - idx).astype(np.float32)
        out = np.empty(c.shape, dtype=np.float32)
        for ch in range(3):
            L = self.lut_ch[ch]
            q = idx[..., ch]
            p = fr[..., ch]
            acc = np.zeros(c.shape[:2], dtype=np.float32)
            for dx in (0, 1):
                wx = p if dx else (1.0 - p)
                ix = q + dx
                for dy in (0, 1):
                    wy = p if dy else (1.0 - p)
                    iy = q + dy
                    for dz in (0, 1):
                        wz = p if dz else (1.0 - p)
                        iz = q + dz
                        acc += wx * wy * wz * L[ix, iy, iz]
            out[..., ch] = acc
        return np.clip(out, 0.0, 1.0)


# ------------------------------------------------------------------ PSF & glare
_PSF_CACHE: dict[tuple[int, int], np.ndarray] = {}


def psf_kernel(fh: int, fw: int, scale: float, seed: int = 8) -> np.ndarray:
    key = (fh, fw, int(round(scale * 1000)))
    if key in _PSF_CACHE:
        return _PSF_CACHE[key]
    y, x = np.mgrid[0:fh, 0:fw].astype(np.float32)
    y -= fh // 2
    x -= fw // 2
    r2 = (x * x + y * y) / (scale * scale)
    a = np.arctan2(y, x)
    g = np.random.default_rng(seed)
    ray = np.zeros_like(a)
    for n in (7, 11, 17, 26, 41, 63, 90):
        ray += np.cos(n * a + g.uniform(0, 6.28)) * g.uniform(0.5, 1.0)
    rr = np.sqrt(r2)
    ray = np.exp(0.55 * ray / ray.std() * np.clip(rr / 14, 0, 1))
    ker = np.fft.ifftshift(0.030 / (r2 + 60.0) * ray / ray.mean() * np.exp(-rr / 420.0))
    _PSF_CACHE[key] = ker.astype(np.float32)
    return _PSF_CACHE[key]


def glare(c: np.ndarray, hot_t: float = 1.1, hot_clip: float = 14.0, psf_w: float = 1.0,
          bloom_w: float = 1.3, streak_w: float = 0.35, keep: float = 0.97) -> np.ndarray:
    H, W, _ = c.shape
    h2, w2 = H // 2, W // 2
    scale = H / 1080.0
    s = cv2.resize(c, (w2, h2), interpolation=cv2.INTER_AREA)
    hot = np.clip(s - hot_t, 0.0, hot_clip) / hot_clip
    out = np.zeros_like(s)
    if hot.max() > 0:
        fh = cv2.getOptimalDFTSize(h2 + int(700 * scale))
        fw = cv2.getOptimalDFTSize(w2 + int(700 * scale))
        ker = psf_kernel(fh, fw, scale)
        F = np.fft.rfft2(ker)
        for k in range(3):
            out[..., k] = np.maximum(np.fft.irfft2(np.fft.rfft2(hot[..., k], (fh, fw)) * F, (fh, fw))[:h2, :w2], 0)
        # teinte froide du halo (MILES)
        out *= np.array([0.72, 0.86, 1.0], np.float32)[None, None, :]
    # bloom multi-échelle (valeurs linéaires, seuil doux)
    q = np.minimum(s, hot_clip)
    lo = cv2.resize(q, (max(1, w2 // 4), max(1, h2 // 4)), interpolation=cv2.INTER_AREA)
    b = (0.016 * cv2.GaussianBlur(q, (0, 0), 1.6 * scale)
         + 0.012 * cv2.GaussianBlur(q, (0, 0), 6.0 * scale)
         + cv2.resize(0.011 * cv2.GaussianBlur(lo, (0, 0), 6.5 * scale)
                      + 0.011 * cv2.GaussianBlur(lo, (0, 0), 24.0 * scale),
                      (w2, h2), interpolation=cv2.INTER_LINEAR))
    b *= np.array([0.82, 0.92, 1.0], np.float32)[None, None, :]
    add = cv2.resize(out * psf_w + b * bloom_w, (W, H), interpolation=cv2.INTER_LINEAR)
    res = c * keep + add

    # streak anamorphique : hautes lumières étirées horizontalement
    if streak_w > 0 and hot.max() > 0:
        hl = hot.max(-1)  # demi-rés
        sw = max(1, w2 // 2)
        sh = max(1, h2 // 2)
        hs = cv2.resize(hl, (sw, sh), interpolation=cv2.INTER_AREA)
        st = cv2.GaussianBlur(hs, (0, 0), sigmaX=sw * 0.055, sigmaY=max(0.55, sh * 0.003), borderType=cv2.BORDER_REFLECT)
        st = cv2.resize(st, (W, H), interpolation=cv2.INTER_LINEAR)
        tint = np.array([0.42, 0.66, 1.0], np.float32) * (streak_w * 0.85)
        res = res + st[..., None] * tint[None, None, :]
    return res


# ------------------------------------------------------------------ optique / print
def fringe(c: np.ndarray, a: float = 0.00055) -> np.ndarray:
    H, W, _ = c.shape
    out = c.copy()
    for k, s in ((0, 1 - a), (2, 1 + a)):
        out[..., k] = cv2.warpAffine(
            c[..., k], np.float32([[s, 0, (1 - s) * W / 2], [0, s, (1 - s) * H / 2]]),
            (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return np.maximum(out, 0)


def grade(x: np.ndarray, sat: float = 1.08) -> np.ndarray:
    l = (x @ np.array([0.2627, 0.678, 0.0593], np.float32))[..., None]
    x = l + (x - l) * sat
    hi = np.array([0.004, 0.010, 0.022], np.float32) * smoothstep(0.35, 0.95, l)
    sh = np.array([-0.003, 0.000, 0.008], np.float32) * (1.0 - smoothstep(0.0, 0.38, l))
    return x + hi + sh


def make_grain(H: int, W: int, n: int = 6, seed0: int = 90) -> list[np.ndarray]:
    sc = H / 1080.0
    tiles = []
    for k in range(n):
        g = cv2.GaussianBlur(np.random.default_rng(seed0 + k).normal(size=(H, W, 3)).astype(np.float32), (0, 0), 0.62 * sc)
        g = 0.72 * g.mean(-1, keepdims=True) * 1.7 + 0.28 * g
        tiles.append((g / (g.std() + 1e-6)).astype(np.float32))
    return tiles


_ATM: dict[tuple[int, int], dict] = {}


def _atm(H: int, W: int) -> dict:
    k = (H, W)
    if k in _ATM:
        return _ATM[k]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = (xx + 0.5) / W
    yn = (yy + 0.5) / H
    r = np.sqrt(((xn - 0.5) / 0.46) ** 2 + ((yn - 0.455) / 0.27) ** 2)
    halo = np.exp(-(r * r) * 1.9).astype(np.float32)
    haze = np.exp(-(((yn - 0.70) / 0.10) ** 2)) * np.exp(-(((xn - 0.5) / 0.55) ** 2))
    halo_rgb = (halo[..., None] * np.array([0.010, 0.027, 0.080], np.float32)
                + haze[..., None] * np.array([0.004, 0.012, 0.036], np.float32))
    rng = np.random.default_rng(20261226)
    n = 64
    sc = H / 1440.0
    data = dict(halo_rgb=halo_rgb,
                x0=rng.uniform(0.02, 0.98, n).astype(np.float32),
                y0=rng.uniform(0.06, 0.95, n).astype(np.float32),
                vx=rng.uniform(-0.004, 0.004, n).astype(np.float32),
                vy=rng.uniform(-0.006, 0.001, n).astype(np.float32),
                rad=((1.0 + 5.5 * rng.uniform(0, 1, n) ** 2.2) * sc).astype(np.float32),
                amp=((0.04 + 0.22 * rng.uniform(0, 1, n) ** 2.0)).astype(np.float32),
                ph=rng.uniform(0, 6.283, n).astype(np.float32),
                fr=rng.uniform(0.25, 0.9, n).astype(np.float32),
                wamp=rng.uniform(0.002, 0.008, n).astype(np.float32))
    _ATM[k] = data
    return data


def add_atmosphere(c: np.ndarray, t: float, halo_w: float = 0.85, dust_w: float = 1.0) -> np.ndarray:
    H, W, _ = c.shape
    d = _atm(H, W)
    out = c + d["halo_rgb"] * halo_w
    fade = float(smoothstep(0.0, 0.5, t) * (1.0 - smoothstep(4.55, 4.98, t)))
    if dust_w > 0 and fade > 0.001:
        for i in range(len(d["rad"])):
            x = (d["x0"][i] + d["vx"][i] * t + d["wamp"][i] * math.sin(t * d["fr"][i] + d["ph"][i])) % 1.0
            y = (d["y0"][i] + d["vy"][i] * t + d["wamp"][i] * 0.7 * math.cos(t * d["fr"][i] * 1.3 + d["ph"][i])) % 1.0
            px, py = x * W, y * H
            rad = float(d["rad"][i])
            R = int(max(2, math.ceil(rad * 3.0)))
            x0, x1 = max(0, int(px) - R), min(W, int(px) + R + 1)
            y0, y1 = max(0, int(py) - R), min(H, int(py) + R + 1)
            if x1 <= x0 or y1 <= y0:
                continue
            gx = np.exp(-((np.arange(x0, x1, dtype=np.float32) - px) ** 2) / (rad * rad))
            gy = np.exp(-((np.arange(y0, y1, dtype=np.float32) - py) ** 2) / (rad * rad))
            tw = 0.6 + 0.4 * math.sin(t * d["fr"][i] * 4.0 + d["ph"][i])
            amp = float(d["amp"][i]) * fade * tw * dust_w
            out[y0:y1, x0:x1, :] += (gy[:, None] * gx[None, :] * amp)[..., None] * np.array([0.62, 0.76, 1.0], np.float32)
    return out


# ------------------------------------------------------------------ pipeline
def finish(c: np.ndarray, lut: AgxLUT, gain: float = 0.90, hot_t: float = 1.1, bloom_w: float = 1.3,
           streak_w: float = 0.35, psf_w: float = 1.0, vig_amt: float = 0.28, ca: float = 0.00055,
           grain_amt: float = 0.32, sat: float = 1.12, frame_idx: int = 150, force_no_grain: bool = False,
           t: float | None = None, pulse: float = 0.75, white_fade: bool = True, halo_w: float = 0.85, dust_w: float = 1.0) -> np.ndarray:
    H, W, _ = c.shape
    if t is None:
        t = frame_idx / 60.0
    # léger regain de bloom au moment où la tige du L s'embrase (4,98 s)
    ig = math.exp(-(((t - 4.985) / 0.045) ** 2))
    bw = bloom_w * (1.0 + pulse * ig)
    pw = psf_w * (1.0 + 0.35 * pulse * ig)
    c = glare(c, hot_t=hot_t, psf_w=pw, bloom_w=bw, streak_w=streak_w)
    if halo_w > 0 or dust_w > 0:
        c = add_atmosphere(c, t, halo_w=halo_w, dust_w=dust_w)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    rr = np.sqrt((xx - W / 2) ** 2 + (yy - H / 2) ** 2) / math.hypot(W / 2, H / 2)
    vig = (1.0 - vig_amt * smoothstep(0.35, 1.12, rr) ** 1.2).astype(np.float32)[..., None]
    c = fringe((c * vig).astype(np.float32), ca)
    x = lut.apply(c, gain)
    x = grade(x, sat)
    x = np.clip(x, 0.0, 1.0)
    if grain_amt > 0 and not force_no_grain:
        tiles = make_grain(H, W)
        g = np.random.default_rng(frame_idx)
        tile = tiles[frame_idx % len(tiles)]
        if g.integers(0, 2):
            tile = tile[:, ::-1]
        if g.integers(0, 2):
            tile = tile[::-1]
        tile = np.roll(tile, (int(g.integers(H)), int(g.integers(W))), (0, 1))
        l = x.mean(-1, keepdims=True)
        amp = (0.0035 + 0.0125 * np.sqrt(np.clip(l, 0, 1)) * (1.0 - 0.75 * np.clip(l, 0, 1)))
        x = np.clip(x + tile * amp * grain_amt, 0.0, 1.0)
    if white_fade and t >= 5.98:
        u = float(smoothstep(5.98, 6.15, t))
        x = x * (1.0 - u) + np.array([0.955, 0.975, 1.0], np.float32) * u
    return np.clip(x, 0.0, 1.0)


_LUT_CACHE: dict[tuple[str, str], AgxLUT] = {}


def _get_lut(path: str, key: str) -> AgxLUT:
    k = (path, key)
    if k not in _LUT_CACHE:
        _LUT_CACHE[k] = AgxLUT(Path(path), key)
    return _LUT_CACHE[k]


def _dir_job(job):
    exr_path, out_path, frame_idx, opts = job
    c = load_exr(Path(exr_path))
    lut = _get_lut(opts["lut"], opts["lut_key"])
    t = frame_idx / 60.0
    x = finish(c, lut, gain=opts["gain"], hot_t=opts["hot_t"], psf_w=opts["psf"], bloom_w=opts["bloom"],
               streak_w=opts["streak"], vig_amt=opts["vig"], ca=opts["ca"], grain_amt=opts["grain"],
               sat=opts["sat"], frame_idx=frame_idx, force_no_grain=opts["no_grain"], t=t,
               white_fade=opts["white_fade"], halo_w=opts["halo"], dust_w=opts["dust"])
    img8 = (np.clip(x, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    cv2.imwrite(out_path, img8[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 2])
    return frame_idx


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--exr", default="")
    ap.add_argument("--indir", default="")
    ap.add_argument("--outdir", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=371)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--no-white-fade", action="store_true")
    ap.add_argument("--pulse", type=float, default=0.75)
    ap.add_argument("--halo", type=float, default=0.85)
    ap.add_argument("--dust", type=float, default=1.0)
    ap.add_argument("--lut", default=DEFAULT_LUT)
    ap.add_argument("--lut-key", default="mhc")
    ap.add_argument("--gain", type=float, default=0.90)
    ap.add_argument("--hot-t", type=float, default=1.1)
    ap.add_argument("--psf", type=float, default=1.0)
    ap.add_argument("--bloom", type=float, default=1.3)
    ap.add_argument("--streak", type=float, default=0.35)
    ap.add_argument("--vig", type=float, default=0.28)
    ap.add_argument("--ca", type=float, default=0.00055)
    ap.add_argument("--grain", type=float, default=0.32)
    ap.add_argument("--sat", type=float, default=1.12)
    ap.add_argument("--frame", type=int, default=150)
    ap.add_argument("--no-grain", action="store_true")
    ap.add_argument("--preview", default="")
    args = ap.parse_args()
    t0 = time.time()
    if args.indir:
        from concurrent.futures import ProcessPoolExecutor
        indir, outdir = Path(args.indir), Path(args.outdir)
        outdir.mkdir(parents=True, exist_ok=True)
        opts = dict(lut=str(args.lut), lut_key=args.lut_key, gain=args.gain, hot_t=args.hot_t, psf=args.psf,
                    bloom=args.bloom, streak=args.streak, vig=args.vig, ca=args.ca, grain=args.grain,
                    sat=args.sat, no_grain=args.no_grain, white_fade=not args.no_white_fade,
                    halo=args.halo, dust=args.dust)
        jobs = []
        for f in range(args.start, args.end + 1):
            src = indir / f"frame_{f:04d}.exr"
            dst = outdir / f"frame_{f:04d}.png"
            if not src.exists():
                continue
            if args.resume and dst.exists() and dst.stat().st_size > 1000:
                continue
            jobs.append((str(src), str(dst), f, opts))
        if not jobs:
            print("POST_LIN rien à faire")
            return
        print(f"POST_LIN {len(jobs)} images ({args.workers} workers)", flush=True)
        if args.workers <= 1:
            for j in jobs:
                _dir_job(j)
        else:
            from multiprocessing import get_context
            with ProcessPoolExecutor(max_workers=args.workers, mp_context=get_context("spawn")) as ex:
                done = 0
                for _ in ex.map(_dir_job, jobs, chunksize=max(1, len(jobs) // (args.workers * 3))):
                    done += 1
                    if done % 25 == 0 or done == len(jobs):
                        print(f"  post {done}/{len(jobs)} ({time.time() - t0:.0f}s)", flush=True)
        print(f"POST_LIN done {len(jobs)} en {time.time() - t0:.1f}s", flush=True)
        return
    if not args.exr or not args.out:
        raise SystemExit("--exr/--out ou --indir/--outdir requis")
    c = load_exr(Path(args.exr))
    lut = AgxLUT(Path(args.lut), args.lut_key)
    x = finish(c, lut, gain=args.gain, hot_t=args.hot_t, psf_w=args.psf, bloom_w=args.bloom,
               streak_w=args.streak, vig_amt=args.vig, ca=args.ca, grain_amt=args.grain, sat=args.sat,
               frame_idx=args.frame, force_no_grain=args.no_grain, white_fade=not args.no_white_fade,
               halo_w=args.halo, dust_w=args.dust)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    img8 = (np.clip(x, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    cv2.imwrite(str(out), img8[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if args.preview:
        cv2.imwrite(args.preview, cv2.resize(img8[..., ::-1], (1280, int(round(1280 * x.shape[0] / x.shape[1]))),
                                             interpolation=cv2.INTER_AREA))
    print(f"POST_LIN {out} {x.shape[1]}x{x.shape[0]} gain={args.gain} en {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
