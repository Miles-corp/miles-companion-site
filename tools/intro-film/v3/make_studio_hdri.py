"""HDRI studio sombre MILES v3 derive de studio_kontrast_01 (Poly Haven, CC0).

- Murs blancs ecrases (lumiere ambiante basse bleutee) ; softboxes d'origine conservées.
- Boites a lumiere art-dirigees (grande key froide, strip zenithal, rim bleu, panneau
  violet, fill bleu, rebond de sol) pour un rendu tres contraste : noirs profonds,
  reflets nets, bleu MilesBlue.
Sortie : build/v3/assets/hdri/miles_dark_studio_2k.hdr
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
HDRI = ROOT / "build" / "v3" / "assets" / "hdri"
SRC = HDRI / "studio_kontrast_01_2k.hdr"
OUT = HDRI / "miles_dark_studio_2k.hdr"


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def main():
    img = cv2.imread(str(SRC), cv2.IMREAD_UNCHANGED)
    rgb = img[..., ::-1].astype(np.float32)
    H, W = rgb.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx + 0.5) / W
    v = (yy + 0.5) / H

    lum = rgb.max(-1)
    mask = smoothstep(1.6, 4.5, lum)[..., None]
    amb = rgb * 0.030 * np.array([0.50, 0.68, 1.15], np.float32)
    bright = rgb * np.array([0.93, 0.96, 1.0], np.float32)
    out = amb * (1.0 - mask) + bright * mask

    # halo d'horizon bleu nuit + fond bleu tres sombre
    band = np.exp(-((v - 0.50) / 0.11) ** 2)
    out += (band[..., None] * np.array([0.010, 0.024, 0.085], np.float32)).astype(np.float32)
    out += np.array([0.0020, 0.0034, 0.0105], np.float32)

    def softbox(cu, cv, wu, wv, eu=0.02, ev=0.04, power=1.0):
        du = np.abs(((u - cu + 0.5) % 1.0) - 0.5)
        dv = np.abs(v - cv)
        mu = 1.0 - smoothstep(wu * 0.5 - eu, wu * 0.5, du)
        mv = 1.0 - smoothstep(wv * 0.5 - ev, wv * 0.5, dv)
        m = mu * mv
        return m ** power if power != 1.0 else m

    def panel(cu, cv, wu, wv, color, strength, eu=0.02, ev=0.04, power=1.0, vgrad=None):
        m = softbox(cu, cv, wu, wv, eu, ev, power)
        if vgrad is not None:
            peak, sigma, floor = vgrad
            m = m * (floor + (1.0 - floor) * np.exp(-((v - peak) / sigma) ** 2))
        for c in range(3):
            out[..., c] += m * color[c] * strength

    # grande key froide (haut-gauche des faces avant)
    panel(0.662, 0.372, 0.118, 0.150, (0.92, 0.96, 1.0), 7.0, eu=0.040, ev=0.040, power=0.85,
          vgrad=(0.345, 0.060, 0.25))
    # strip zenithal (biseaux hauts, monogramme)
    panel(0.635, 0.148, 0.320, 0.034, (0.88, 0.94, 1.0), 9.0, eu=0.080, ev=0.014)
    # rim bleu vertical (droite)
    panel(0.888, 0.430, 0.032, 0.250, (0.10, 0.42, 1.0), 12.0, eu=0.012, ev=0.050)
    # panneau violet (gauche)
    panel(0.482, 0.425, 0.058, 0.175, (0.42, 0.28, 1.0), 4.6, eu=0.028, ev=0.045)
    # fill bleu des faces avant
    panel(0.748, 0.462, 0.128, 0.160, (0.20, 0.38, 0.95), 1.05, eu=0.060, ev=0.050)
    # rebond de sol bleu
    panel(0.720, 0.800, 0.520, 0.260, (0.08, 0.18, 0.55), 0.38, eu=0.150, ev=0.080)
    # glints fins (cyan + blanc)
    panel(0.586, 0.420, 0.008, 0.280, (0.45, 0.85, 1.0), 16.0, eu=0.003, ev=0.030)
    panel(0.822, 0.440, 0.010, 0.220, (0.95, 0.97, 1.0), 11.0, eu=0.004, ev=0.028)
    panel(0.700, 0.500, 0.006, 0.110, (0.90, 0.97, 1.0), 12.0, eu=0.002, ev=0.020)

    # ---- Boites art-dirigees pour le mot MILES (zone de reflexion des faces) ----
    # Reprises de make_miles_hdri.py (v2) et boostees pour compenser l'ambiance ecrasee.
    def vgrad(v_peak, sigma, floor=0.12):
        return floor + (1.0 - floor) * np.exp(-((v - v_peak) / sigma) ** 2)

    def mpanel(cu, cv, wu, wv, v_peak, sigma, color, strength, floor=0.12, eu=0.012, ev=0.028, gu=None):
        m = softbox(cu, cv, wu, wv, eu, ev) * vgrad(v_peak, sigma, floor)
        if gu is not None:
            gc, gs, gf = gu
            du = ((u - gc + 0.5) % 1.0) - 0.5
            m = m * (gf + (1.0 - gf) * np.exp(-(du / gs) ** 2))
        for c in range(3):
            out[..., c] += m * color[c] * strength

    # M : boite argentee blanc froid, degrade vertical + longitudinal
    mpanel(0.827, 0.530, 0.088, 0.150, 0.512, 0.028, (0.92, 0.96, 1.0), 4.4, floor=0.07, eu=0.020, ev=0.035, gu=(0.808, 0.032, 0.25))
    # S : violet-argent
    mpanel(0.685, 0.534, 0.054, 0.150, 0.514, 0.026, (0.55, 0.36, 1.0), 3.5, floor=0.08, eu=0.014, ev=0.032, gu=(0.668, 0.026, 0.25))
    # liseré cyan entre S et L
    panel(0.714, 0.510, 0.015, 0.170, (0.08, 0.55, 1.0), 5.5, eu=0.005, ev=0.045)
    # I / L : acier bleu a fort degrade vertical
    mpanel(0.740, 0.505, 0.042, 0.165, 0.470, 0.027, (0.38, 0.52, 1.0), 2.2, floor=0.07, eu=0.011, ev=0.034, gu=(0.730, 0.018, 0.35))
    panel(0.742, 0.5125, 0.070, 0.009, (0.90, 0.97, 1.0), 9.5, eu=0.010, ev=0.0032, power=1.2)
    panel(0.740, 0.4835, 0.050, 0.0075, (0.55, 0.85, 1.0), 7.5, eu=0.008, ev=0.0028, power=1.2)
    # E : bleu electrique + coeur blanc-cyan
    mpanel(0.773, 0.480, 0.050, 0.150, 0.461, 0.024, (0.06, 0.38, 1.0), 4.4, floor=0.08, eu=0.012, ev=0.030, gu=(0.788, 0.020, 0.25))
    panel(0.766, 0.478, 0.007, 0.085, (0.82, 0.94, 1.0), 8.0, eu=0.003, ev=0.022)
    # glints verticaux fins dans la plage de reflexion de chaque lettre
    for (cu, cv, wu, wv, col, st) in [
        (0.816, 0.520, 0.0038, 0.130, (0.94, 0.97, 1.0), 22.0),
        (0.700, 0.528, 0.0038, 0.120, (0.55, 0.82, 1.0), 17.0),
        (0.761, 0.480, 0.0032, 0.100, (0.86, 0.95, 1.0), 16.0),
        (0.748, 0.500, 0.0032, 0.130, (0.72, 0.80, 1.0), 14.0),
        (0.791, 0.520, 0.0030, 0.120, (0.60, 0.75, 1.0), 12.0),
    ]:
        panel(cu, cv, wu, wv, col, st, eu=0.0012, ev=0.012, power=1.2)
    # bandes verticales plus larges (glints sur aretes / biseaux)
    for (cu, cv, wu, wv, col, st) in [
        (0.585, 0.47, 0.0045, 0.32, (0.94, 0.97, 1.0), 20.0),
        (0.652, 0.47, 0.0045, 0.32, (0.35, 0.80, 1.0), 16.0),
        (0.803, 0.48, 0.0045, 0.30, (0.30, 0.55, 1.0), 16.0),
        (0.862, 0.50, 0.0045, 0.28, (0.70, 0.82, 1.0), 16.0),
    ]:
        panel(cu, cv, wu, wv, col, st, eu=0.0015, ev=0.012)

    out = np.clip(out, 0.0, 400.0).astype(np.float32)
    cv2.imwrite(str(OUT), out[..., ::-1])
    tm = np.clip(out / (1.0 + out * 0.25), 0, 1) ** (1 / 2.2)
    prev = cv2.resize((tm * 255).astype(np.uint8), (1024, 512), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(HDRI / "miles_dark_studio_preview.jpg"), prev[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    print("HDRI dark studio v2 OK", OUT, "max", float(out.max()), "mean", float(out.mean()))


if __name__ == "__main__":
    main()
