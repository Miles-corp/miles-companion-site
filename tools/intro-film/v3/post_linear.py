"""Etalonnage lineaire v3 : EXR simple ou MultiLayer -> PNG via post.finish (v2).

Remplace/etend grade_pilot.py pour les plans animes v3 :
  - entrees EXR simple (RGB/RGBA) OU EXR MultiLayer Blender 5.x (multi-parts : la part
    « ViewLayer.Combined » est lue comme beaute ; les passes Mist / Noisy Image /
    Denoising Albedo, Normal... sont ignorees par post.finish et restent dans l'EXR) ;
  - parametres d'etalonnage surchargables (memes valeurs par defaut que grade_pilot.py) ;
  - temps t = frame / fps (film v3) ou temps local de plan avec --shot-frames
    (t = (frame % shot_frames) / fps, sans pulse 4,98 s ni white_fade) ;
  - --frame sert aussi de graine au grain (frame_idx) et au motif de poussiere.

Usage :
  # equivalent exact de grade_pilot.py (t=1.0, frame_idx=303, memes defaults)
  python v3/post_linear.py --exr build/v3/pilot/pilot_box_v5.exr --png build/v3/pilot/test.png \
      --frame 303 --shot-frames 300 --t 1.0

  # film v3 : plan 3 (300 images a 120 i/s), image globale 660 -> t locale = (660 % 300)/120
  python v3/post_linear.py --exr C:/MILES-film-v3/flicker_ml/shot03_0000.exr \
      --png C:/MILES-film-v3/flicker_ml/png/shot03_0000.png --frame 0 --fps 120 --shot-frames 300
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import post  # noqa: E402


# ------------------------------------------------------------------ lecture EXR
def _clean(arr: np.ndarray) -> np.ndarray:
    a = np.asarray(arr, dtype=np.float32)
    a = np.nan_to_num(a, nan=0.0, posinf=200.0, neginf=0.0)
    return np.clip(a, 0.0, 200.0).astype(np.float32)


def _part_name(part) -> str:
    try:
        nm = part.name
        return str(nm() if callable(nm) else nm)
    except Exception:
        return ""


def _extract_rgb(part):
    """(etiquette, array HxWx3) pour une part EXR, ou (None, None)."""
    ch = part.channels
    # 1) canaux groupes 3/4 composantes (OpenEXR >= 3.4 : 'RGB', 'ViewLayer.Combined'...)
    for key, chan in ch.items():
        px = getattr(chan, "pixels", None)
        if px is None:
            continue
        a = np.asarray(px)
        if a.ndim == 3 and a.shape[-1] >= 3:
            return key, a[..., :3]
    # 2) canaux separes : R/G/B (EXR simple) ou <prefixe>.R/.G/.B (multi-parts)
    if all(k in ch for k in ("R", "G", "B")):
        arr = np.stack([np.asarray(ch[k].pixels) for k in ("R", "G", "B")], axis=-1)
        return "R,G,B", arr
    prefixes: list[str] = []
    for k in ch.keys():
        for comp in (".R", ".G", ".B"):
            if k.endswith(comp) and k[:-2] not in prefixes:
                prefixes.append(k[:-2])
    for pref in prefixes:
        names = [f"{pref}.{c}" for c in ("R", "G", "B")]
        if all(n in ch for n in names):
            arr = np.stack([np.asarray(ch[n].pixels) for n in names], axis=-1)
            return f"{pref}.RGB", arr
    return None, None


def load_exr_beauty(path: Path) -> tuple[np.ndarray, str]:
    """Charge la couche beaute d'un EXR simple ou MultiLayer -> (H, W, 3) float32 lineaire."""
    nparts = 0
    try:
        import OpenEXR
        ranked = []
        with OpenEXR.File(str(path)) as f:
            parts = list(f.parts)
            nparts = len(parts)
            # tout extraire pendant que le fichier est ouvert (les canaux sont liberes a la fermeture)
            for pi, part in enumerate(parts):
                pname = _part_name(part)
                label, arr = _extract_rgb(part)
                if arr is None:
                    continue
                pn = pname.lower()
                lb = str(label).lower()
                if pn == "combined" or pn.endswith(".combined") or lb == "combined" or lb.endswith(".combined"):
                    rank = 0  # beaute Blender MultiLayer (ex. ViewLayer.Combined)
                elif "beauty" in pn or "beauty" in lb or "composite" in pn:
                    rank = 1
                elif lb in ("rgb", "rgba", "r,g,b") or lb.endswith(".rgb") or lb.endswith(".rgba"):
                    rank = 2  # EXR simple RGB/RGBA
                elif "combined" in pn or "combined" in lb:
                    rank = 1
                else:
                    rank = 3
                rgb = np.array(arr[..., :3], dtype=np.float32, copy=True)
                ranked.append((rank, pi, pname, str(label), rgb))
    except Exception as exc:  # repli : lecture RGB historique de post.py
        return _clean(post.load_exr(path)), f"repli post.load_exr ({exc})"

    if not ranked:
        return _clean(post.load_exr(path)), "repli post.load_exr (aucune couche RGB exploitable)"

    ranked.sort(key=lambda r: (r[0], r[1]))
    rank, pi, pname, label, arr = ranked[0]
    kind = "MultiLayer" if nparts > 1 else "simple"
    desc = f"EXR {kind} {nparts} part(s), part[{pi}] '{pname or '-'}' canal '{label}' -> RGB"
    return _clean(arr), desc


# ------------------------------------------------------------------ CLI
def main() -> int:
    ap = argparse.ArgumentParser(description="Etalonnage lineaire v3 (EXR simple/MultiLayer -> PNG)")
    ap.add_argument("--exr", required=True)
    ap.add_argument("--png", required=True)
    ap.add_argument("--frame", type=int, default=0, help="index global de l'image (grain + poussiere)")
    ap.add_argument("--fps", type=float, default=120.0, help="cadence (def 120)")
    ap.add_argument("--shot-frames", type=int, default=0,
                    help="duree du plan en images : t=(frame %% shot_frames)/fps, sans pulse 4,98 s ni white_fade")
    ap.add_argument("--t", type=float, default=None, help="temps explicite en secondes (prioritaire sur frame/fps)")
    # memes valeurs par defaut que grade_pilot.py
    ap.add_argument("--gain", type=float, default=0.88)
    ap.add_argument("--bloom", type=float, default=0.85)
    ap.add_argument("--halo", type=float, default=0.30)
    ap.add_argument("--dust", type=float, default=0.25)
    ap.add_argument("--vig", type=float, default=0.28)
    ap.add_argument("--sat", type=float, default=1.07)
    ap.add_argument("--grain", type=float, default=0.12)
    # extras reproduisant grade_pilot.py / post.finish
    ap.add_argument("--hot-t", type=float, default=1.1)
    ap.add_argument("--streak", type=float, default=0.25)
    ap.add_argument("--psf", type=float, default=0.8)
    ap.add_argument("--ca", type=float, default=0.00035)
    ap.add_argument("--lut-key", default="mhc")
    ap.add_argument("--pulse", type=float, default=0.75, help="pulse de bloom v2 (ignore avec --shot-frames)")
    ap.add_argument("--no-white-fade", action="store_true", help="desactive le blanc final v2")
    ap.add_argument("--no-grain", action="store_true")
    ap.add_argument("--crop", default="", help="x0,y0,x1,y1 (pixels) pour un crop 100%% en plus")
    args = ap.parse_args()

    t0 = time.time()
    src = Path(args.exr)
    if not src.exists():
        print(f"POST_LINEAR_ERR EXR introuvable : {src}")
        return 2

    shot_frames = args.shot_frames if args.shot_frames and args.shot_frames > 0 else 0
    if args.t is not None:
        t = float(args.t)
    else:
        f_local = (args.frame % shot_frames) if shot_frames else args.frame
        t = f_local / float(args.fps)
    if shot_frames:
        # film v3 : pas de pulse d'embrasement 4,98 s ni de white_fade (effets de l'ouverture v2)
        pulse = 0.0
        white_fade = False
    else:
        pulse = float(args.pulse)
        white_fade = not args.no_white_fade

    c, desc = load_exr_beauty(src)
    lut = post._get_lut(str(post.DEFAULT_LUT), args.lut_key)
    x = post.finish(
        c, lut, gain=args.gain, hot_t=args.hot_t, bloom_w=args.bloom, streak_w=args.streak,
        psf_w=args.psf, vig_amt=args.vig, ca=args.ca, grain_amt=args.grain, sat=args.sat,
        frame_idx=args.frame, t=t, force_no_grain=(args.no_grain or args.grain <= 0),
        pulse=pulse, white_fade=white_fade, halo_w=args.halo, dust_w=args.dust,
    )
    img8 = (np.clip(x, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    out = Path(args.png)
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img8[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 3])
    h, w = img8.shape[:2]
    print(f"POST_LINEAR_OK {out} {w}x{h} frame={args.frame} t={t:.3f}s size={out.stat().st_size}o "
          f"en {time.time() - t0:.2f}s | {desc}")
    if args.crop:
        x0, y0, x1, y1 = (int(v) for v in args.crop.split(","))
        cp = out.with_name(out.stem + "_crop.png")
        cv2.imwrite(str(cp), img8[y0:y1, x0:x1, ::-1])
        print("CROP_OK", cp)
    return 0


if __name__ == "__main__":
    sys.exit(main())
