"""Post-traitement des stills look-dev v3 (EXR lineaire -> PNG etalonne AgX).

Usage : python v3/post_stills.py --shots 1,3 [--gain 0.95]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import post  # noqa: E402

BUILD = ROOT / "build" / "v3"
EXR = BUILD / "lookdev" / "exr"
PNG = BUILD / "lookdev" / "png"

# parametres d'etalonnage par plan (surchargables au CLI)
SHOT_PARAMS = {
    1: dict(gain=0.95, bloom_w=1.4, halo_w=0.55, dust_w=0.7, vig_amt=0.26, sat=1.14),
    2: dict(gain=0.90, bloom_w=1.1, halo_w=0.35, dust_w=0.5, vig_amt=0.24, sat=1.10),
    3: dict(gain=0.90, bloom_w=0.9, halo_w=0.30, dust_w=0.35, vig_amt=0.24, sat=1.10),
    4: dict(gain=0.90, bloom_w=0.9, halo_w=0.30, dust_w=0.30, vig_amt=0.22, sat=1.10),
    5: dict(gain=0.90, bloom_w=1.5, halo_w=0.45, dust_w=0.40, vig_amt=0.25, sat=1.10),
    6: dict(gain=0.88, bloom_w=0.8, halo_w=0.25, dust_w=0.25, vig_amt=0.22, sat=1.10),
    7: dict(gain=0.88, bloom_w=0.8, halo_w=0.25, dust_w=0.0, vig_amt=0.22, sat=1.08),
    8: dict(gain=0.92, bloom_w=1.1, halo_w=0.35, dust_w=0.0, vig_amt=0.30, sat=1.10),
    9: dict(gain=0.95, bloom_w=1.5, halo_w=0.55, dust_w=0.75, vig_amt=0.28, sat=1.15),
}


def grade_shot(sid: int, src: Path, dst: Path, params: dict, lut_key: str = "mhc"):
    c = post.load_exr(src)
    lut = post._get_lut(str(post.DEFAULT_LUT), lut_key)
    p = dict(grain_amt=0.22, ca=0.00045, hot_t=1.1, streak_w=0.35, psf_w=1.0, frame_idx=150 + sid)
    p.update(SHOT_PARAMS.get(sid, {}))
    p.update(params)
    x = post.finish(
        c, lut, gain=p["gain"], hot_t=p["hot_t"], bloom_w=p["bloom_w"], streak_w=p["streak_w"],
        psf_w=p["psf_w"], vig_amt=p["vig_amt"], ca=p["ca"], grain_amt=p["grain_amt"], sat=p["sat"],
        frame_idx=p["frame_idx"], t=1.0, force_no_grain=p["grain_amt"] <= 0, white_fade=False,
        halo_w=p["halo_w"], dust_w=p["dust_w"],
    )
    img8 = (np.clip(x, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    dst.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(dst), img8[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 3])
    return dst


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="1-9")
    ap.add_argument("--prefix", default="shot")
    ap.add_argument("--gain", type=float, default=None)
    ap.add_argument("--lut-key", default="mhc")
    args = ap.parse_args()
    ids = []
    for tok in args.shots.split(","):
        tok = tok.strip()
        if "-" in tok:
            a, b = tok.split("-")
            ids.extend(range(int(a), int(b) + 1))
        elif tok:
            ids.append(int(tok))
    over = {}
    if args.gain is not None:
        over["gain"] = args.gain
    PNG.mkdir(parents=True, exist_ok=True)
    for sid in ids:
        src = EXR / f"{args.prefix}{sid:02d}.exr"
        if not src.exists():
            print("MISS", src)
            continue
        dst = PNG / f"{args.prefix}{sid:02d}.png"
        grade_shot(sid, src, dst, over, args.lut_key)
        print("POST_OK", dst)


if __name__ == "__main__":
    main()
