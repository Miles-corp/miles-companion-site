"""Etalonnage des rendus du pilote v3.1 (EXR -> PNG) via le post lineaire v2.

Usage : python v3/grade_pilot.py --exr build/v3/pilot/x.exr --png build/v3/pilot/x.png [--gain 0.88]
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--exr", required=True)
    ap.add_argument("--png", required=True)
    ap.add_argument("--gain", type=float, default=0.88)
    ap.add_argument("--bloom", type=float, default=0.85)
    ap.add_argument("--halo", type=float, default=0.30)
    ap.add_argument("--dust", type=float, default=0.25)
    ap.add_argument("--vig", type=float, default=0.28)
    ap.add_argument("--sat", type=float, default=1.07)
    ap.add_argument("--grain", type=float, default=0.12)
    ap.add_argument("--crop", default="", help="x0,y0,x1,y1 (pixels) pour un crop 100% en plus")
    args = ap.parse_args()
    c = post.load_exr(Path(args.exr))
    lut = post._get_lut(str(post.DEFAULT_LUT), "mhc")
    x = post.finish(c, lut, gain=args.gain, hot_t=1.1, bloom_w=args.bloom, streak_w=0.25, psf_w=0.8,
                    vig_amt=args.vig, ca=0.00035, grain_amt=args.grain, sat=args.sat, frame_idx=303,
                    t=1.0, force_no_grain=False, white_fade=False, halo_w=args.halo, dust_w=args.dust)
    img8 = (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)
    out = Path(args.png)
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img8[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 3])
    print("GRADE_OK", out)
    if args.crop:
        x0, y0, x1, y1 = (int(v) for v in args.crop.split(","))
        cp = out.with_name(out.stem + "_crop.png")
        cv2.imwrite(str(cp), img8[y0:y1, x0:x1, ::-1])
        print("CROP_OK", cp)


if __name__ == "__main__":
    main()
