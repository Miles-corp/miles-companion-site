"""Génère les cartes procédurales d'acier brossé (rugosité normalisée 0..1, hauteur) dans assets/."""
import sys
from pathlib import Path
import numpy as np
import cv2

OUT = Path(__file__).resolve().parent / "assets"
OUT.mkdir(exist_ok=True)
N = 4096
rng = np.random.default_rng(20261226)


def gauss(a, sx, sy):
    return cv2.GaussianBlur(a, (0, 0), sigmaX=sx, sigmaY=sy, borderType=cv2.BORDER_REFLECT)


# Bruit blanc → stries très étirées horizontalement (sens du brossage)
n1 = rng.standard_normal((N, N)).astype(np.float32)
n2 = rng.standard_normal((N, N)).astype(np.float32)
n3 = rng.standard_normal((N, N)).astype(np.float32)
fine = gauss(n1, 120.0, 1.0)
fine /= fine.std()
med = gauss(n2, 45.0, 0.85)
med /= med.std()
coarse = gauss(n3, 650.0, 2.4)
coarse /= coarse.std()
# grandes taches / voile de propreté
smudge = gauss(rng.standard_normal((N, N)).astype(np.float32), 180.0, 180.0)
smudge /= smudge.std()

streak = 0.55 * fine + 0.35 * med + 0.10 * coarse
streak /= streak.std()

# Rugosité : moyenne 0.21, variation fine ±0.035, grandes taches ±0.02
rough = 0.050 + 0.028 * streak + 0.012 * smudge
rough = np.clip(rough, 0.016, 0.135)
rn = np.clip((rough - 0.016) / (0.135 - 0.016), 0.0, 1.0)
cv2.imwrite(str(OUT / "brush_rough.png"), (rn * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])

# Hauteur : micro-rayures très peu profondes
height = 0.7 * fine + 0.3 * med
height = np.clip(0.5 + 0.18 * height, 0.0, 1.0)
cv2.imwrite(str(OUT / "brush_height.png"), (np.clip(height, 0, 1) * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])

# Aperçu rapide pour contrôle visuel
prev = np.clip((rough - 0.08) / 0.34 * 255, 0, 255).astype(np.uint8)
print("TEX OK", OUT, "rough range", float(rough.min()), float(rough.max()))
