"""HDRI studio « MILES » v6 — bleu nuit, acier argenté, accents cyan/violet.

Coordonnées équirectangulaires : u ∈ [0,1] longitude, v ∈ [0,1] (0 zénith,
0.5 horizon, 1 nadir). Dans Blender (mapping par défaut, rot 0) :
- faces avant des lettres (normale -Y, caméra côté -Y) → u ≈ 0.58–0.80, v ≈ 0.34–0.58
- sol → u ≈ 0.05–0.40 (masqué par le cyclorama sombre)
- le tour complet 360° explore tout l'environnement → rims répartis.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
REFS = HERE / "assets" / "source"
OUT = HERE / "assets"
OUT.mkdir(exist_ok=True)

W, H = 2048, 1024
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
u = (xx + 0.5) / W
v = (yy + 0.5) / H


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def softbox(cu, cv, wu, wv, edge_u=0.012, edge_v=0.025, power_u=1.0, power_v=1.0):
    du = np.abs(((u - cu + 0.5) % 1.0) - 0.5)
    dv = np.abs(v - cv)
    mu = 1.0 - smoothstep(wu * 0.5 - edge_u, wu * 0.5, du)
    mv = 1.0 - smoothstep(wv * 0.5 - edge_v, wv * 0.5, dv)
    if power_u != 1.0:
        mu = mu ** power_u
    if power_v != 1.0:
        mv = mv ** power_v
    return mu * mv


def grad_u(center, sigma, floor=0.22):
    """Gradient longitudinal doux (0..1) centré sur une direction : donne
    des dégradés clair→sombre sur les faces planes (chaque lettre balaie ~0,02 u)."""
    du = ((u - center + 0.5) % 1.0) - 0.5
    return floor + (1.0 - floor) * np.exp(-(du / sigma) ** 2)


def add(bg, mask, color, strength):
    for c in range(3):
        bg[..., c] += mask * color[c] * strength


rng = np.random.default_rng(7)
noise = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), 12.0)
noise /= noise.std() + 1e-6

# ------------------------------------------------------------------ base bleu nuit
vz = np.clip(v, 0, 1)
zen = np.array([0.004, 0.008, 0.026], np.float32)
hor = np.array([0.016, 0.040, 0.120], np.float32)
nad = np.array([0.003, 0.006, 0.018], np.float32)
w_z = (1.0 - smoothstep(0.0, 0.5, vz))[..., None]
w_n = smoothstep(0.5, 1.0, vz)[..., None]
w_h = 1.0 - w_z - w_n
hdri = w_z * zen + w_h * hor + w_n * nad
hdri += np.exp(-((v - 0.5) / 0.15) ** 2)[..., None] * np.array([0.008, 0.022, 0.065], np.float32)

# ------------------------------------------------------------------ sources réelles (détails)
src_path = REFS / "studio_small_09_2k.hdr"
if src_path.exists():
    base = cv2.imread(str(src_path), cv2.IMREAD_UNCHANGED)
    if base is not None:
        b = base[..., ::-1].astype(np.float32).copy()
        if b.shape[:2] != (H, W):
            b = cv2.resize(b, (W, H), interpolation=cv2.INTER_AREA)
        lum = b.max(-1)
        m = smoothstep(1.2, 5.0, lum)
        comp = b * (8.0 / (8.0 + b))
        tint = np.ones_like(comp) * np.array([0.86, 0.93, 1.0], np.float32)
        right = smoothstep(0.82, 0.90, u)
        tint = tint * (1 - right[..., None]) + np.array([0.42, 0.36, 1.0], np.float32) * right[..., None]
        left = 1.0 - smoothstep(0.06, 0.18, u)
        tint = tint * (1 - left[..., None]) + np.array([0.16, 0.52, 1.0], np.float32) * left[..., None]
        hdri += comp * m[..., None] * tint * 0.55
        dark_detail = np.clip(b, 0, 0.75) * (1 - m[..., None]) * 0.012
        hdri += dark_detail * np.array([0.45, 0.62, 1.0], np.float32)

# ------------------------------------------------------------------ boîtes MILES v7 (art-dirigées)
# Coordonnées de réflexion des faces à la pose (t=2,5 s, caméra du film) :
#   M : u≈0.820 v≈0.529 | I : u≈0.739 v≈0.487 | L : u≈0.738 v≈0.526
#   E : u≈0.768 v≈0.479 | S : u≈0.692 v≈0.532
# (u = (-atan2(rd.y, rd.x)/2π + 0.5) mod 1 ; v = 0.5 - asin(rd.z)/π)

vprof2 = 0.55 + 0.45 * np.exp(-((v - 0.450) / 0.190) ** 2)

# Fond bleu profond dans tout le cône des faces (évite les noirs morts)
add(hdri, softbox(0.730, 0.480, 0.360, 0.380, edge_u=0.10, edge_v=0.10), (0.045, 0.14, 0.62), 0.11)

def vgrad(v_peak, sigma, floor=0.12):
    """Dégradé vertical raide : le haut de la boîte est brillant, le bas sombre.
    Comme chaque lettre balaie ~0,036 de v sur sa hauteur, sa face montre un
    vrai dégradé métallique haut clair → bas sombre."""
    return floor + (1.0 - floor) * np.exp(-((v - v_peak) / sigma) ** 2)


def panel(cu, cv, wu, wv, v_peak, sigma, color, strength, floor=0.12,
          eu=0.012, ev=0.028, gu=None):
    m = softbox(cu, cv, wu, wv, edge_u=eu, edge_v=ev) * vgrad(v_peak, sigma, floor)
    if gu is not None:
        m = m * grad_u(*gu)
    add(hdri, m, color, strength)


# M (u 0.795–0.860) : boîte argentée blanc froid, dégradé vertical + longitudinal
panel(0.827, 0.530, 0.088, 0.150, 0.512, 0.028, (0.92, 0.96, 1.0), 3.8, floor=0.07,
      eu=0.020, ev=0.035, gu=(0.808, 0.032, 0.25))

# S (u 0.665–0.705) : violet-argent, dégradé vertical
panel(0.685, 0.534, 0.054, 0.150, 0.514, 0.026, (0.55, 0.36, 1.0), 3.0, floor=0.08,
      eu=0.014, ev=0.032, gu=(0.668, 0.026, 0.25))

# Liseré cyan entre S et L (u ≈ 0.710–0.724)
add(hdri, softbox(0.714, 0.510, 0.015, 0.170, edge_u=0.005, edge_v=0.045), (0.08, 0.55, 1.0), 4.6)

# I / L (u 0.722–0.758) : acier bleu à fort dégradé vertical (I plus clair que L)
panel(0.740, 0.505, 0.042, 0.165, 0.470, 0.027, (0.38, 0.52, 1.0), 1.9, floor=0.07,
      eu=0.011, ev=0.034, gu=(0.730, 0.018, 0.35))
# éclats horizontaux fins (révèlent le brossage anisotrope)
add(hdri, softbox(0.742, 0.5125, 0.070, 0.009, edge_u=0.010, edge_v=0.0032, power_v=1.2), (0.90, 0.97, 1.0), 7.2)
add(hdri, softbox(0.740, 0.4835, 0.050, 0.0075, edge_u=0.008, edge_v=0.0028, power_v=1.2), (0.55, 0.85, 1.0), 5.8)

# E (u 0.752–0.796) : bleu électrique à dégradé vertical + cœur blanc-cyan
panel(0.773, 0.480, 0.050, 0.150, 0.461, 0.024, (0.06, 0.38, 1.0), 3.6, floor=0.08,
      eu=0.012, ev=0.030, gu=(0.788, 0.020, 0.25))
add(hdri, softbox(0.766, 0.478, 0.007, 0.085, edge_u=0.003, edge_v=0.022), (0.82, 0.94, 1.0), 6.0)

# Remplissages faibles + zone droite sombre (u 0.86–0.98) teintée par les vraies sources
add(hdri, softbox(0.560, 0.48, 0.090, 0.30, edge_u=0.035, edge_v=0.08), (0.10, 0.22, 0.90), 0.30)
add(hdri, softbox(0.930, 0.48, 0.080, 0.30, edge_u=0.035, edge_v=0.08), (0.22, 0.12, 0.75), 0.22)

# Sol / rebond de studio (v 0.62–0.95) : utile pendant le tour complet (faces vers le bas)
add(hdri, softbox(0.760, 0.760, 0.360, 0.300, edge_u=0.10, edge_v=0.10), (0.05, 0.14, 0.42), 0.45)
add(hdri, softbox(0.740, 0.700, 0.220, 0.070, edge_u=0.06, edge_v=0.03), (0.20, 0.32, 0.62), 0.7)

# Grande boîte zénithale (biseaux hauts, plafond de reflets)
m = softbox(0.612, 0.262, 0.280, 0.085, edge_u=0.055, edge_v=0.030, power_u=1.15, power_v=1.2)
add(hdri, m, (0.84, 0.92, 1.0), 5.0)
add(hdri, softbox(0.612, 0.170, 0.20, 0.011, edge_u=0.03, edge_v=0.006), (0.86, 0.94, 1.0), 7.0)
# Boîte zénithale secondaire au-dessus des faces M (u 0.82)
add(hdri, softbox(0.825, 0.300, 0.120, 0.055, edge_u=0.035, edge_v=0.022), (0.86, 0.93, 1.0), 5.0)

# Rims arrière (tour complet, biseaux, ambiance)
add(hdri, softbox(0.128, 0.430, 0.090, 0.150, edge_u=0.028, edge_v=0.040) * vprof2, (0.05, 0.55, 1.0), 8.0)
add(hdri, softbox(0.252, 0.440, 0.060, 0.130, edge_u=0.020, edge_v=0.035) * vprof2, (0.45, 0.18, 1.0), 6.0)
add(hdri, softbox(0.056, 0.400, 0.030, 0.110, edge_u=0.010, edge_v=0.030) * vprof2, (0.86, 0.94, 1.0), 6.0)
add(hdri, softbox(0.195, 0.420, 0.230, 0.280, edge_u=0.06, edge_v=0.07), (0.02, 0.12, 1.0), 0.70)
add(hdri, softbox(0.305, 0.415, 0.100, 0.190, edge_u=0.035, edge_v=0.05), (0.10, 0.25, 1.0), 2.2)
add(hdri, softbox(0.205, 0.275, 0.160, 0.060, edge_u=0.04, edge_v=0.022), (0.38, 0.30, 1.0), 3.0)

# Fines bandes verticales (glints sur arêtes / biseaux)
for (cu, cv, wu, wv, col, st) in [
    (0.585, 0.47, 0.0045, 0.32, (0.94, 0.97, 1.0), 15.0),
    (0.652, 0.47, 0.0045, 0.32, (0.35, 0.80, 1.0), 12.0),
    (0.803, 0.48, 0.0045, 0.30, (0.30, 0.55, 1.0), 12.0),
    (0.862, 0.50, 0.0045, 0.28, (0.70, 0.82, 1.0), 12.0),
]:
    add(hdri, softbox(cu, cv, wu, wv, edge_u=0.0015, edge_v=0.012), col, st)

# Glints verticaux fins DANS la plage de réflexion de chaque lettre
for (cu, cv, wu, wv, col, st) in [
    (0.816, 0.520, 0.0038, 0.130, (0.94, 0.97, 1.0), 14.0),   # M
    (0.700, 0.528, 0.0038, 0.120, (0.55, 0.82, 1.0), 11.0),   # S
    (0.761, 0.480, 0.0032, 0.100, (0.86, 0.95, 1.0), 10.0),   # E
    (0.748, 0.500, 0.0032, 0.130, (0.72, 0.80, 1.0), 9.0),    # I / L
    (0.791, 0.520, 0.0030, 0.120, (0.60, 0.75, 1.0), 8.0),    # lisière S/E
]:
    add(hdri, softbox(cu, cv, wu, wv, edge_u=0.0012, edge_v=0.012, power_v=1.2), col, st)

# ------------------------------------------------------------------ couverture tour complet (v11)
# Pendant le tour sur l'axe X, les faces balaient tout le ciel et le nadir :
# on ajoute de grandes boîtes douces en haut, en bas et sur les côtés.
add(hdri, softbox(0.760, 0.500, 0.460, 0.980, edge_u=0.15, edge_v=0.24), (0.40, 0.54, 0.86), 0.24)
add(hdri, softbox(0.755, 0.232, 0.320, 0.105, edge_u=0.055, edge_v=0.035, power_u=1.15, power_v=1.2), (0.74, 0.85, 1.0), 3.0)
add(hdri, softbox(0.760, 0.762, 0.320, 0.170, edge_u=0.065, edge_v=0.055, power_u=1.15, power_v=1.2), (0.52, 0.68, 1.0), 1.75)
add(hdri, softbox(0.520, 0.500, 0.075, 0.580, edge_u=0.030, edge_v=0.12), (0.35, 0.32, 1.0), 1.7)
add(hdri, softbox(0.905, 0.500, 0.075, 0.580, edge_u=0.030, edge_v=0.12), (0.12, 0.45, 1.0), 1.7)
add(hdri, softbox(0.650, 0.150, 0.180, 0.060, edge_u=0.04, edge_v=0.022), (0.80, 0.90, 1.0), 4.0)

hdri = np.clip(hdri, 0.0, 200.0).astype(np.float32)
out_hdr = OUT / "miles_studio_2k.hdr"
cv2.imwrite(str(out_hdr), hdri[..., ::-1])
tm = np.clip(hdri / (1.0 + hdri), 0, 1) ** (1 / 2.2)
prev = cv2.resize((tm * 255).astype(np.uint8), (1024, 512), interpolation=cv2.INTER_AREA)
cv2.imwrite(str(OUT / "miles_studio_preview.jpg"), prev[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90])
print("HDRI v14 OK", out_hdr, "max", float(hdri.max()), "mean", float(hdri.mean()))
