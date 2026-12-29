#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MILES v3 — « L'idée prend corps » : bande-son originale 100 % procédurale.

Synthèse d'une musique inédite + sound design de 32,000 s (48 kHz, stéréo,
WAV 24 bits), calée sur les 10 plans de `film_spec.json` :
  - aucune voix, aucun échantillon externe, aucun humain ;
  - uniquement numpy + scipy (synthèse additive / FM, bruit filtré, réverbe à
    convolution par réponse impulsionnelle synthétique) ;
  - structure : ouverture (0–5,5) → boîte & composants (5,5–13) → allumage
    (13–15,5) → nature / bureau / salon (15,5–24,5) → retour studio (24,5–27,5)
    → end-card (27,5–32,0) ;
  - mastering : bus doux, HP 25 Hz, fondu de sortie, normalisation vers
    −16 LUFS (BS.1770-4) avec limiteur look-ahead plafonné à −1 dBFS.

Exemple :
    python v3\\audio.py --out E:\\MILES-film-v3\\audio
    python v3\\audio.py --out E:\\MILES-film-v3\\audio --verify-only

Dépendances : Python 3.10+, numpy, scipy ; ffmpeg/ffprobe optionnels pour
MP3/AAC et la mesure croisée ebur128. Aucun réseau, aucun paquet payant.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import time
import wave
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from scipy import ndimage, signal

try:  # console Windows : accents tolérés
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # pragma: no cover
    pass

# ─────────────────────────────────────────────────────────────────────────────
# Constantes
# ─────────────────────────────────────────────────────────────────────────────
SR = 48_000
DURATION_S = 32.0
N_SAMPLES = int(round(SR * DURATION_S))  # 1 536 000 échantillons = 3 840 images à 120 i/s
TARGET_LUFS = -16.0
PEAK_CEILING_DBFS = -1.0       # exigence : pic ≤ −1 dBFS
MASTER_CEILING_DBFS = -1.15    # marge interne (limiteur)
FADE_OUT_START_S = 30.0
SEED = 20261228
SCRIPT_VERSION = "1.0"

MASTER_WAV = "miles_v3_audio_master.wav"
MASTER_MP3 = "miles_v3_audio_master.mp3"
MASTER_M4A = "miles_v3_audio_master.m4a"
REPORT_JSON = "miles_v3_audio_report.json"
CUE_SHEET_MD = "CUE_SHEET.md"
DEFAULT_OUT = Path("E:/MILES-film-v3/audio")

FALLBACK_SHOTS = [
    {"id": 1, "slug": "studio_letters_forming", "title": "Studio — le mot MILES se forme", "start_s": 0.0, "end_s": 3.0},
    {"id": 2, "slug": "letter_m_to_monogram", "title": "Le M rejoint le monogramme", "start_s": 3.0, "end_s": 5.5},
    {"id": 3, "slug": "box_hero", "title": "Héro — boîte fermée", "start_s": 5.5, "end_s": 8.0},
    {"id": 4, "slug": "exploded_components", "title": "Vue éclatée — les composants", "start_s": 8.0, "end_s": 13.0},
    {"id": 5, "slug": "box_ignite", "title": "La boîte s'allume", "start_s": 13.0, "end_s": 15.5},
    {"id": 6, "slug": "nature_plants", "title": "Nature — parmi les plantes", "start_s": 15.5, "end_s": 18.5},
    {"id": 7, "slug": "office_desk", "title": "Bureau — l'assistant au travail", "start_s": 18.5, "end_s": 21.5},
    {"id": 8, "slug": "living_room", "title": "Salon — le soir", "start_s": 21.5, "end_s": 24.5},
    {"id": 9, "slug": "studio_letters_orbit", "title": "Retour studio — les lettres", "start_s": 24.5, "end_s": 27.5},
    {"id": 10, "slug": "endcard", "title": "End card — signature", "start_s": 27.5, "end_s": 32.0},
]


# ─────────────────────────────────────────────────────────────────────────────
# Utilitaires généraux
# ─────────────────────────────────────────────────────────────────────────────
def midi_to_hz(m: float) -> float:
    return 440.0 * 2.0 ** ((m - 69.0) / 12.0)


def db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_to_db(x: float) -> float:
    return 20.0 * math.log10(max(float(x), 1e-15))


def pan_gains(pan: float) -> tuple[float, float]:
    """Loi de panoramique à puissance constante, pan ∈ [−1, 1]."""
    pan = float(np.clip(pan, -1.0, 1.0))
    ang = (pan + 1.0) * (math.pi / 4.0)
    return math.cos(ang), math.sin(ang)


def ar_env(n: int, attack_n: float, release_n: float) -> np.ndarray:
    """Enveloppe en cloche (cosinus surélevé) : montée puis retombée, 1 au centre.

    Les deux rampes se multiplient si la durée est plus courte que leur somme.
    """
    e = np.ones(n, dtype=np.float64)
    a = int(min(max(attack_n, 0), n))
    r = int(min(max(release_n, 0), n))
    if a > 1:
        e[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a, dtype=np.float64) / a)
    if r > 1:
        e[n - r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1, dtype=np.float64) / r)
    return e


def add_at(buf: np.ndarray, sig: np.ndarray, t0: float, amp: float = 1.0, pan: float = 0.0) -> None:
    """Ajoute `sig` (mono ou stéréo) dans `buf` (N, 2) à l'instant t0 (secondes)."""
    if sig.ndim == 1:
        gl, gr = pan_gains(pan)
        st = np.empty((sig.shape[0], 2), dtype=np.float64)
        st[:, 0] = sig * gl
        st[:, 1] = sig * gr
    else:
        st = sig
    i0 = int(round(t0 * SR))
    n = st.shape[0]
    s0 = 0
    if i0 < 0:
        s0 = -i0
        i0 = 0
    i1 = min(N_SAMPLES, i0 + (n - s0))
    if i1 <= i0:
        return
    buf[i0:i1] += amp * st[s0:s0 + (i1 - i0)]


def load_shots() -> list[dict]:
    spec = Path(__file__).resolve().with_name("film_spec.json")
    if spec.exists():
        try:
            data = json.loads(spec.read_text(encoding="utf-8"))
            shots = []
            for s in data["shots"]:
                shots.append({
                    "id": int(s["id"]),
                    "slug": str(s["slug"]),
                    "title": str(s["title"]).replace(" - ", " — "),
                    "start_s": float(s["start_s"]),
                    "end_s": float(s["end_s"]),
                })
            if shots:
                return shots
        except Exception as exc:  # pragma: no cover
            print(f"[audio] film_spec.json illisible ({exc}) — timeline de secours utilisée")
    return [dict(s) for s in FALLBACK_SHOTS]


# ─────────────────────────────────────────────────────────────────────────────
# Synthèse : briques élémentaires
# ─────────────────────────────────────────────────────────────────────────────
class Seeds:
    """Générateur de graines déterministes (rendu reproductible à l'identique)."""

    def __init__(self, base: int = SEED):
        self.base = base
        self.i = 0

    def next(self) -> int:
        self.i += 1
        return self.base + self.i * 7919


def make_pad_wave(n: int, notes: Sequence[int], cutoff: float, tilt: float,
                  detune: float, width: float, rng: np.random.Generator) -> np.ndarray:
    """Nappe additive : 3 voix désaccordées par note, harmoniques 1/k^tilt, filtre doux.

    Le signal renvoyé est stéréo (n, 2), normalisé à RMS = 1 (partie centrale).
    """
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros((n, 2), dtype=np.float64)
    for idx, m in enumerate(notes):
        f0 = midi_to_hz(m)
        kmax = max(1, min(11, int(5200.0 / f0)))
        note_gain = 1.0 / (1.0 + max(0, m - 72) * 0.025)
        for j, cents in enumerate((-detune, 0.22 * detune, detune)):
            f = f0 * 2.0 ** (cents / 1200.0)
            r1 = rng.uniform(0.06, 0.18)
            r2 = rng.uniform(0.19, 0.34)
            drift = (0.0016 * np.sin(2.0 * np.pi * r1 * t + rng.uniform(0, 2 * np.pi))
                     + 0.0005 * np.sin(2.0 * np.pi * r2 * t + rng.uniform(0, 2 * np.pi)))
            phase = 2.0 * np.pi * f * t * (1.0 + drift)
            ks = np.arange(1, kmax + 1, dtype=np.float64)
            amps = (1.0 / ks ** tilt) * (1.0 + 0.16 * np.sin(ks * 1.73 + rng.uniform(0, 2 * np.pi)))
            amps = amps / math.sqrt(float(np.sum(amps ** 2)))  # RMS voix ≈ 0,707
            voice = np.zeros(n, dtype=np.float64)
            for k, a in zip(ks, amps):
                voice += a * np.sin(k * phase + rng.uniform(0, 2 * np.pi))
            voice *= note_gain
            shift = ((idx % 3) - 1) * 0.10
            base_pans = (-width, 0.15 * width, width)
            pan = float(np.clip(base_pans[j] + shift, -1.0, 1.0))
            gl, gr = pan_gains(pan)
            out[:, 0] += gl * voice
            out[:, 1] += gr * voice
    sos_lp = signal.butter(2, cutoff, btype="low", fs=SR, output="sos")
    out = signal.sosfilt(sos_lp, out, axis=0)
    sos_hp = signal.butter(2, 65.0, btype="high", fs=SR, output="sos")
    out = signal.sosfilt(sos_hp, out, axis=0)
    mid = out[n // 4: n - n // 4]
    rms = math.sqrt(float(np.mean(mid ** 2))) if mid.size else 0.0
    return out / max(rms, 1e-12)


def felt_wave(midi: int, decay: float, bright: float, rng: np.random.Generator) -> np.ndarray:
    """Piano feutré synthétique : partiels inharmoniques + double corde + talon doux."""
    f = midi_to_hz(midi)
    dur = min(6.5, decay * 2.4)
    n = int(dur * SR)
    tt = np.arange(n, dtype=np.float64) / SR
    sig = np.zeros(n, dtype=np.float64)
    for k in range(1, 9):
        fk = f * k * math.sqrt(1.0 + 0.00042 * k * k)
        if fk > 9500.0:
            break
        ak = (bright ** (k - 1)) / (k ** 1.6)
        tau = decay / (0.55 + 0.42 * (k ** 1.15))
        env_k = np.exp(-tt / tau)
        sig += ak * env_k * (
            0.65 * np.sin(2.0 * np.pi * fk * tt + rng.uniform(0, 2 * np.pi))
            + 0.35 * np.sin(2.0 * np.pi * fk * 1.0009 * tt + rng.uniform(0, 2 * np.pi))
        )
    # talon feutré (bruit très bref, filtré)
    th_n = int(0.022 * SR)
    if th_n < n:
        th = rng.standard_normal(th_n) * np.exp(-np.arange(th_n) / (0.0045 * SR))
        th = signal.sosfilt(signal.butter(2, 850.0, btype="low", fs=SR, output="sos"), th)
        sig[:th_n] += 0.045 * th * float(np.max(np.abs(sig)))
    env = 1.0 - np.exp(-tt / 0.006)
    r = int(0.28 * SR)
    if r < n:
        env[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    sig *= env
    return sig / (float(np.max(np.abs(sig))) + 1e-12)


def pluck_wave(midi: int, dur: float, bright: float, rng: np.random.Generator) -> np.ndarray:
    """Corde pincée feutrée : harmoniques à décroissance rapide, attaque douce."""
    f = midi_to_hz(midi)
    n = int(dur * SR)
    tt = np.arange(n, dtype=np.float64) / SR
    sig = np.zeros(n, dtype=np.float64)
    for k in range(1, 8):
        fk = f * k
        if fk > 7000.0:
            break
        ak = (bright ** (k - 1)) / (k ** 1.35)
        tau = dur / (1.3 + 0.7 * (k - 1))
        sig += ak * np.sin(2.0 * np.pi * fk * tt + rng.uniform(0, 2 * np.pi)) * np.exp(-tt / tau)
    env = 1.0 - np.exp(-tt / 0.003)
    r = min(n, int(0.02 * SR))
    env[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    sig *= env
    return sig / (float(np.max(np.abs(sig))) + 1e-12)


def bell_wave(midi: int, decay: float, ratio: float, index: float,
              rng: np.random.Generator) -> np.ndarray:
    """Cloche de verre FM : indice modulé décroissant, partiel inharmonique."""
    f = midi_to_hz(midi)
    dur = min(7.0, decay * 2.6)
    n = int(dur * SR)
    tt = np.arange(n, dtype=np.float64) / SR
    idx_t = index * np.exp(-tt / (decay * 0.18))
    phase = 2.0 * np.pi * f * tt + idx_t * np.sin(2.0 * np.pi * f * ratio * tt + rng.uniform(0, 2 * np.pi))
    sig = np.sin(phase) * np.exp(-tt / decay)
    sig += 0.20 * np.sin(2.0 * np.pi * f * 1.002 * tt + rng.uniform(0, 2 * np.pi)) * np.exp(-tt / (decay * 1.15))
    env = 1.0 - np.exp(-tt / 0.004)
    r = min(n, int(0.32 * SR))
    env[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    sig *= env
    return sig / (float(np.max(np.abs(sig))) + 1e-12)


def thump_wave(f_start: float, f_end: float, sweep_tau: float, decay: float,
               dur: float, attack: float = 0.004) -> np.ndarray:
    """Impulsion basse à hauteur glissante (cœur du morceau / impact)."""
    n = int(dur * SR)
    tt = np.arange(n, dtype=np.float64) / SR
    f = f_end + (f_start - f_end) * np.exp(-tt / sweep_tau)
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    env = np.exp(-tt / decay) * (1.0 - np.exp(-tt / attack))
    r = min(n, int(0.035 * SR))
    env[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    sig = np.sin(phase) * env
    return sig / (float(np.max(np.abs(sig))) + 1e-12)


def tick_wave(rng: np.random.Generator) -> np.ndarray:
    """Petit tic organique (repère de composant) : bruit filtré + ping bref."""
    dur = 0.05
    n = int(dur * SR)
    tt = np.arange(n, dtype=np.float64) / SR
    nz = rng.standard_normal(n) * np.exp(-tt / 0.006)
    nz = signal.sosfilt(signal.butter(2, [1800.0, 5200.0], btype="bandpass", fs=SR, output="sos"), nz)
    nz /= float(np.max(np.abs(nz))) + 1e-12
    ping = np.sin(2.0 * np.pi * 2100.0 * tt) * np.exp(-tt / 0.012)
    sig = nz + 0.35 * ping
    sig *= 1.0 - np.exp(-tt / 0.001)
    r = int(0.012 * SR)
    sig[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
    return sig / (float(np.max(np.abs(sig))) + 1e-12)


# ─────────────────────────────────────────────────────────────────────────────
# Réverbe : réponse impulsionnelle de salle chaleureuse (synthétique, stéréo)
# ─────────────────────────────────────────────────────────────────────────────
def make_hall_ir(t60: float = 2.9, predelay: float = 0.028, damp_hz: float = 3900.0,
                 seed: int = 4242) -> np.ndarray:
    """IR stéréo déterministe : bruit gaussien à décroissance exponentielle + premières réflexions."""
    rng = np.random.default_rng(seed)
    tau = t60 / 6.9078
    pd = int(predelay * SR)
    body_len = int(t60 * 1.05 * SR)
    t = np.arange(body_len, dtype=np.float64) / SR
    ir = np.zeros((pd + body_len, 2), dtype=np.float64)
    sos_lp = signal.butter(2, damp_hz, btype="low", fs=SR, output="sos")
    sos_hp = signal.butter(2, 140.0, btype="high", fs=SR, output="sos")
    for ch in range(2):
        nz = rng.standard_normal(body_len)
        nz = signal.sosfilt(sos_hp, signal.sosfilt(sos_lp, nz))
        body = nz * np.exp(-t / tau) * (1.0 - np.exp(-t / 0.014))
        body /= math.sqrt(float(np.sum(body ** 2)))
        ir[pd:, ch] += body
    # premières réflexions (alternées L/R, légèrement décalées)
    for i, (dt, g) in enumerate([(0.009, 0.34), (0.017, 0.29), (0.027, 0.25),
                                 (0.041, 0.21), (0.058, 0.18), (0.079, 0.15)]):
        idx = pd + int(dt * SR)
        ch = i % 2
        ir[idx, ch] += g
        ir[min(idx + 13, len(ir) - 1), 1 - ch] += 0.6 * g
    for ch in range(2):
        ir[:, ch] /= math.sqrt(float(np.sum(ir[:, ch] ** 2)))
    r = int(0.10 * SR)
    ir[-r:] *= np.linspace(1.0, 0.0, r)[:, None]
    return ir


def convolve_reverb(send: np.ndarray, ir: np.ndarray) -> np.ndarray:
    wet = np.zeros_like(send)
    for ch in range(2):
        full = signal.fftconvolve(send[:, ch], ir[:, ch], mode="full")
        wet[:, ch] = full[:N_SAMPLES]
    return wet


# ─────────────────────────────────────────────────────────────────────────────
# Partition : voices et conduite des 9 séquences (10 plans)
# ─────────────────────────────────────────────────────────────────────────────
# Voicings (MIDI) — tonalité de ré mineur / fa majeur, couleurs add9 & maj9
CHORDS: dict[str, list[int]] = {
    "Dm9":       [50, 57, 65, 69, 76],              # D3 A3 F4 A4 E5
    "Bb9a":      [46, 53, 57, 62, 65, 72],          # Bb2 F3 A3 D4 F4 C5
    "Fmaj9":     [41, 48, 53, 57, 64, 67, 72],      # F2 C3 F3 A3 E4 G4 C5
    "Bb9b":      [46, 53, 62, 65, 69, 72],          # Bb2 F3 D4 F4 A4 C5
    "Cadd9":     [48, 55, 60, 64, 67, 74],          # C3 G3 C4 E4 G4 D5
    "Fmaj9_air": [48, 57, 64, 67, 72, 76],          # C3 A3 E4 G4 C5 E5 (aérien)
    "Bbmaj7":    [46, 53, 58, 62, 65, 69, 72],      # Bb2 F3 Bb3 D4 F4 A4 C5
    "Fmaj9_end": [41, 48, 53, 57, 60, 64, 67, 72],  # F2 C3 F3 A3 C4 E4 G4 C5
}

# (t0, t1, accord, niveau RMS, coupure Hz, attaque s, retombée s, pente harmoniques)
PADS: list[tuple[float, float, str, float, float, float, float, float]] = [
    (0.0, 3.0, "Dm9", 0.060, 800.0, 1.9, 1.9, 1.75),
    (3.0, 5.5, "Bb9a", 0.068, 1150.0, 1.3, 1.6, 1.65),
    (5.5, 8.0, "Fmaj9", 0.075, 1500.0, 1.0, 1.4, 1.60),
    (8.0, 10.5, "Bb9b", 0.070, 1500.0, 0.9, 1.2, 1.60),
    (10.5, 13.0, "Cadd9", 0.082, 1900.0, 0.8, 1.0, 1.55),
    (13.0, 15.5, "Fmaj9", 0.095, 2900.0, 0.45, 1.3, 1.45),
    (15.5, 18.5, "Fmaj9_air", 0.072, 1250.0, 1.0, 1.6, 1.90),
    (18.5, 21.5, "Bb9b", 0.074, 1500.0, 0.9, 1.4, 1.70),
    (21.5, 24.5, "Cadd9", 0.078, 1550.0, 1.0, 1.5, 1.65),
    (24.5, 26.0, "Bbmaj7", 0.072, 1700.0, 0.7, 1.0, 1.60),
    (26.0, 27.5, "Cadd9", 0.085, 2500.0, 0.55, 0.7, 1.50),
    (27.5, 31.3, "Fmaj9_end", 0.092, 2700.0, 0.35, 2.2, 1.50),
]

# (t0, t1, note MIDI sub, amplitude crête, attaque, retombée)
SUBS: list[tuple[float, float, int, float, float, float]] = [
    (0.0, 3.0, 38, 0.100, 0.90, 0.45),   # D2
    (3.0, 5.5, 34, 0.105, 0.10, 0.30),   # Bb1
    (5.5, 8.0, 41, 0.130, 0.08, 0.30),   # F2
    (8.0, 10.5, 34, 0.120, 0.08, 0.28),  # Bb1
    (10.5, 13.0, 36, 0.140, 0.08, 0.25), # C2
    (13.0, 15.5, 41, 0.170, 0.06, 0.28), # F2
    (15.5, 18.5, 41, 0.085, 0.20, 0.45), # F2
    (18.5, 21.5, 34, 0.110, 0.10, 0.30), # Bb1
    (21.5, 24.5, 36, 0.105, 0.12, 0.35), # C2
    (24.5, 26.0, 34, 0.110, 0.08, 0.25), # Bb1
    (26.0, 27.5, 36, 0.135, 0.08, 0.22), # C2
    (27.5, 32.0, 41, 0.140, 0.12, 2.00), # F2 (retombée longue sur l'end-card)
]

# Pulsation douce (battement de cœur) : (temps, amplitude)
KICKS: list[tuple[float, float]] = [
    (5.5, 0.125), (6.5, 0.100), (7.5, 0.105),
    (8.0, 0.105), (8.5, 0.060), (9.0, 0.100), (9.5, 0.060), (10.0, 0.100), (10.5, 0.068),
    (11.0, 0.105), (11.5, 0.068), (12.0, 0.110), (12.5, 0.080),
    (13.0, 0.130), (13.5, 0.065), (14.0, 0.090), (14.5, 0.065), (15.0, 0.090),
    (18.5, 0.085), (19.5, 0.072), (20.5, 0.078),
    (21.5, 0.075), (22.5, 0.068), (23.5, 0.068),
    (24.5, 0.100), (25.0, 0.065), (25.5, 0.085), (26.0, 0.105), (26.5, 0.075), (27.0, 0.110),
    (27.5, 0.090), (28.5, 0.050), (29.5, 0.030),
]

# Implosions douces (allumage 13,0 / arrivée end-card 27,5) : (temps, amplitude)
BOOMS: list[tuple[float, float]] = [(13.0, 0.200), (27.5, 0.140)]

# 5 lettres de MILES : montée cristalline D5–F5–A5–C6–E6 (piano feutré)
LETTERS: list[tuple[float, int, float, float]] = [
    (0.55, 74, 0.095, -0.20), (0.95, 77, 0.095, 0.16), (1.35, 81, 0.100, -0.10),
    (1.75, 84, 0.092, 0.20), (2.15, 88, 0.085, 0.00),
]

# Repères de la vue éclatée : (temps, note MIDI, pan)
REVEALS: list[tuple[float, int, float]] = [
    (8.0, 65, -0.35), (8.8, 70, 0.32), (9.6, 74, -0.20), (10.4, 77, 0.25),
    (11.2, 79, -0.12), (12.0, 81, 0.16), (12.5, 84, 0.00),
]

# Piano feutré : (temps, MIDI, amp, decay, pan, bright)
FELT: list[tuple[float, int, float, float, float, float]] = [
    # ── Nature 15,5–18,5 : thème « MILES » (A–C–F–E–D) + main gauche
    (15.65, 53, 0.100, 2.8, 0.12, 0.50), (16.65, 60, 0.085, 2.6, -0.10, 0.52),
    (17.20, 57, 0.080, 2.6, 0.08, 0.52),
    (15.65, 69, 0.170, 2.3, -0.12, 0.58), (16.15, 72, 0.160, 2.2, 0.10, 0.58),
    (16.65, 77, 0.195, 2.5, -0.06, 0.60), (17.20, 76, 0.160, 2.3, 0.12, 0.58),
    (17.65, 74, 0.180, 2.6, -0.08, 0.58),
    # ── Bureau 18,5–21,5 : thème repris, plus posé
    (18.65, 46, 0.100, 2.8, 0.12, 0.50), (19.65, 53, 0.090, 2.6, -0.08, 0.50),
    (20.65, 50, 0.085, 2.5, 0.08, 0.52),
    (18.65, 69, 0.170, 2.2, -0.10, 0.58), (19.15, 72, 0.160, 2.2, 0.10, 0.58),
    (19.65, 77, 0.180, 2.4, -0.05, 0.60), (20.25, 76, 0.150, 2.2, 0.12, 0.58),
    (20.65, 74, 0.170, 2.4, -0.06, 0.58), (21.10, 72, 0.120, 2.2, 0.08, 0.56),
    (19.15, 65, 0.085, 2.2, 0.20, 0.52), (20.25, 60, 0.080, 2.2, 0.22, 0.52),
    # ── Salon 21,5–24,5 : phrase réponse qui monte (E–G–A–G–E–D)
    (21.65, 48, 0.100, 3.0, 0.10, 0.50), (22.65, 55, 0.085, 2.8, -0.08, 0.50),
    (23.65, 52, 0.080, 2.8, 0.08, 0.50), (24.15, 55, 0.070, 2.4, -0.10, 0.50),
    (21.65, 76, 0.170, 2.4, -0.08, 0.58), (22.15, 79, 0.165, 2.4, 0.10, 0.58),
    (22.65, 81, 0.180, 2.5, -0.04, 0.60), (23.15, 79, 0.155, 2.3, 0.12, 0.58),
    (23.65, 76, 0.170, 2.4, -0.08, 0.58), (24.10, 74, 0.155, 2.4, 0.08, 0.58),
    (22.15, 72, 0.085, 2.3, 0.22, 0.52), (23.15, 72, 0.080, 2.3, -0.20, 0.52),
    # ── Retour studio 24,5–27,5 : montée contenue
    (24.65, 46, 0.095, 2.8, 0.10, 0.50), (25.65, 53, 0.085, 2.6, -0.08, 0.50),
    (26.15, 48, 0.095, 2.6, 0.08, 0.50), (27.15, 55, 0.080, 2.4, -0.08, 0.50),
    (24.65, 74, 0.140, 2.4, -0.08, 0.58), (25.15, 77, 0.150, 2.4, 0.08, 0.58),
    (25.65, 81, 0.150, 2.4, -0.06, 0.60), (26.15, 79, 0.155, 2.4, 0.08, 0.58),
    (26.70, 81, 0.160, 2.4, -0.06, 0.60), (27.15, 76, 0.155, 2.4, 0.06, 0.58),
    # ── End-card 27,5–32 : énoncé complet et résolution du thème
    (27.62, 53, 0.110, 3.2, 0.08, 0.50), (28.62, 60, 0.085, 3.0, -0.06, 0.50),
    (29.62, 57, 0.085, 3.0, 0.08, 0.50),
    (27.62, 69, 0.190, 2.9, -0.08, 0.58), (28.12, 72, 0.175, 2.8, 0.08, 0.58),
    (28.62, 77, 0.200, 2.9, -0.04, 0.60), (29.22, 76, 0.170, 2.7, 0.10, 0.58),
    (29.72, 74, 0.200, 3.0, -0.06, 0.58),
    (28.62, 65, 0.095, 2.8, 0.18, 0.52), (29.72, 62, 0.090, 2.8, 0.18, 0.52),
    (30.55, 72, 0.130, 2.8, 0.04, 0.56), (30.55, 65, 0.105, 2.8, -0.08, 0.54),
]

# Cloches de verre : (temps, MIDI, amp, decay, pan, ratio)
BELLS: list[tuple[float, int, float, float, float, float]] = [
    # Ouverture — scintillement croissant
    (0.78, 86, 0.030, 1.5, -0.35, 3.47), (1.15, 81, 0.028, 1.7, 0.32, 3.47),
    (1.55, 88, 0.032, 1.5, -0.18, 3.47), (1.98, 86, 0.030, 1.5, 0.25, 3.47),
    (2.35, 89, 0.034, 1.4, -0.30, 3.47), (2.70, 81, 0.038, 1.7, 0.22, 3.47),
    (3.00, 81, 0.058, 2.3, -0.12, 3.00), (3.04, 86, 0.044, 2.1, 0.16, 3.00),
    (3.45, 91, 0.034, 1.4, -0.26, 3.47), (3.85, 86, 0.032, 1.5, 0.28, 3.47),
    (4.25, 81, 0.036, 1.7, -0.20, 3.47), (4.65, 89, 0.038, 1.5, 0.24, 3.47),
    (5.00, 84, 0.042, 1.7, -0.15, 3.47),
    # Héros boîte fermée
    (5.50, 84, 0.062, 2.4, 0.10, 3.00), (5.56, 81, 0.050, 2.4, -0.22, 3.00),
    (5.63, 76, 0.040, 2.6, 0.20, 3.00),
    (6.40, 91, 0.032, 1.4, -0.30, 3.47), (7.20, 88, 0.035, 1.5, 0.28, 3.47),
    (7.90, 84, 0.040, 1.7, -0.12, 3.47),
    # Vue éclatée — montée des composants
    (8.75, 86, 0.028, 1.5, 0.30, 3.47), (9.60, 89, 0.029, 1.4, -0.32, 3.47),
    (10.40, 93, 0.032, 1.3, 0.24, 3.47), (11.20, 91, 0.032, 1.4, -0.26, 3.47),
    (12.00, 93, 0.036, 1.4, 0.22, 3.47), (12.50, 96, 0.040, 1.2, -0.18, 3.47),
    (12.75, 91, 0.036, 1.5, 0.25, 3.47),
    # Allumage 13,0 — éclat de verre (F–A–C–E–G–A)
    (13.000, 77, 0.080, 3.1, -0.15, 2.00), (13.050, 81, 0.072, 2.9, 0.18, 2.00),
    (13.100, 84, 0.068, 2.7, -0.22, 2.40), (13.150, 88, 0.058, 2.5, 0.24, 2.80),
    (13.200, 91, 0.052, 2.3, -0.26, 3.00), (13.260, 93, 0.040, 2.1, 0.28, 3.00),
    (13.90, 88, 0.030, 1.8, 0.28, 3.47), (14.50, 91, 0.028, 1.8, -0.28, 3.47),
    (15.10, 84, 0.032, 1.9, 0.16, 3.47),
    # Nature
    (15.90, 79, 0.036, 2.2, -0.22, 2.60), (16.90, 84, 0.034, 2.0, 0.24, 2.80),
    (17.90, 81, 0.034, 2.2, -0.14, 2.80),
    # Bureau
    (19.00, 89, 0.026, 1.6, 0.28, 3.47), (20.00, 86, 0.026, 1.6, -0.28, 3.47),
    (21.00, 84, 0.028, 1.8, 0.18, 3.47),
    # Salon
    (22.90, 88, 0.026, 1.8, -0.24, 3.20), (23.90, 84, 0.026, 1.8, 0.22, 3.20),
    # Retour studio — spirale des lettres
    (24.55, 86, 0.042, 1.8, 0.20, 3.47), (25.00, 81, 0.038, 1.8, -0.24, 3.47),
    (25.50, 77, 0.042, 2.0, 0.14, 3.20), (25.90, 86, 0.040, 1.7, -0.20, 3.47),
    (26.40, 84, 0.042, 1.8, 0.22, 3.47), (26.80, 88, 0.040, 1.7, -0.24, 3.47),
    (27.10, 91, 0.044, 1.7, 0.18, 3.47), (27.35, 93, 0.040, 1.6, -0.16, 3.47),
    # End-card — bloom puis scintillement qui s'éteint
    (27.50, 77, 0.066, 3.4, -0.12, 2.00), (27.55, 81, 0.060, 3.2, 0.14, 2.00),
    (27.60, 84, 0.056, 3.0, -0.18, 2.20), (27.66, 88, 0.048, 2.8, 0.20, 2.80),
    (27.72, 91, 0.040, 2.6, -0.22, 3.00),
    (28.30, 79, 0.036, 2.5, 0.20, 2.80), (28.95, 81, 0.034, 2.5, -0.18, 2.80),
    (29.60, 88, 0.032, 2.3, 0.22, 3.00), (30.25, 89, 0.034, 2.3, -0.18, 3.00),
    (30.80, 84, 0.028, 2.2, 0.14, 2.80), (31.20, 81, 0.022, 2.0, -0.12, 2.80),
]

# Souffles / transitions : (t_start, t_peak, t_end, niveau, f_lo, f_hi, pan0, pan1)
WHOOSHES: list[tuple[float, float, float, float, float, float, float, float]] = [
    (4.95, 5.52, 5.95, 0.040, 400.0, 3200.0, -0.25, 0.25),
    (7.70, 8.03, 8.55, 0.035, 450.0, 3600.0, 0.20, -0.20),
    (12.25, 13.00, 13.55, 0.075, 350.0, 5200.0, -0.35, 0.35),
    (12.60, 13.00, 13.30, 0.030, 2200.0, 8000.0, 0.25, -0.25),
    (15.15, 15.60, 16.25, 0.040, 500.0, 3000.0, 0.30, -0.30),
    (18.20, 18.55, 19.05, 0.028, 500.0, 3200.0, -0.25, 0.20),
    (24.20, 24.55, 25.05, 0.032, 450.0, 3400.0, 0.25, -0.25),
    (26.30, 27.45, 28.00, 0.065, 400.0, 4800.0, -0.30, 0.30),
    (26.80, 27.50, 27.95, 0.030, 2200.0, 8000.0, 0.25, -0.25),
]

# Scintillements hauts (bruit filtré) : (temps, niveau, décroissance)
SHIMMERS: list[tuple[float, float, float]] = [
    (5.5, 0.010, 0.50), (13.0, 0.034, 0.95), (24.5, 0.010, 0.50), (27.5, 0.024, 1.20),
]

# Halos de verre tenus : (t_begin, t_end, notes, niveau, attaque, retombée)
HALOS: list[tuple[float, float, list[int], float, float, float]] = [
    (13.0, 15.9, [77, 81, 84, 88, 91], 0.036, 0.50, 1.10),
    (15.5, 18.9, [72, 76, 79, 84], 0.020, 1.20, 1.40),
    (27.5, 32.0, [77, 81, 84, 88, 91], 0.038, 0.45, 2.20),
]


class Score:
    """Bus de stems + méthodes d'ajout instrumentales."""

    def __init__(self) -> None:
        self.stems: dict[str, np.ndarray] = {
            name: np.zeros((N_SAMPLES, 2), dtype=np.float64)
            for name in ("pad", "bass", "keys", "bells", "pulse", "fx")
        }
        self.seeds = Seeds()

    # ── instruments ────────────────────────────────────────────────────────
    def pad(self, t0: float, t1: float, chord: str, level: float, cutoff: float,
            attack: float, release: float, tilt: float) -> None:
        b = max(0.0, t0 - 0.30 * attack)
        e = min(DURATION_S, t1 + 0.70 * release)
        n = int(round((e - b) * SR))
        if n < 32:
            return
        rng = np.random.default_rng(self.seeds.next())
        wave_ = make_pad_wave(n, CHORDS[chord], cutoff, tilt, detune=5.2, width=0.80, rng=rng)
        env = ar_env(n, attack * SR, release * SR)
        add_at(self.stems["pad"], wave_ * env[:, None], b, amp=level)

    def sub(self, t0: float, t1: float, midi: int, amp: float, attack: float,
            release: float, end_at: float | None = None) -> None:
        """Sub doux (sinusoïde + 2e/3e harmoniques, légère saturation).

        Sans `end_at`, le buffer s'étend jusqu'à t1 + release (la retombée commence
        à t1 et chevauche légèrement l'accord suivant). Avec `end_at`, le buffer
        s'arrête à cette date et la retombée occupe ses `release` dernières secondes.
        """
        t_end = end_at if end_at is not None else min(DURATION_S, t1 + release)
        if t_end <= t0:
            return
        n = int(round((t_end - t0) * SR))
        if n < 32:
            return
        tt = np.arange(n, dtype=np.float64) / SR
        f = midi_to_hz(midi)
        sig = np.sin(2.0 * np.pi * f * tt)
        sig += 0.20 * np.sin(2.0 * np.pi * 2.0 * f * tt + 0.3)
        sig += 0.06 * np.sin(2.0 * np.pi * 3.0 * f * tt + 1.1)
        sig = np.tanh(0.85 * sig) / 0.85
        sig /= float(np.max(np.abs(sig))) + 1e-12
        env = ar_env(n, attack * SR, release * SR)
        add_at(self.stems["bass"], sig * env, t0, amp=amp)

    def felt(self, t: float, midi: int, amp: float, decay: float, pan: float, bright: float) -> None:
        rng = np.random.default_rng(self.seeds.next())
        sig = felt_wave(midi, decay, bright, rng)
        add_at(self.stems["keys"], sig, t, amp=amp, pan=pan)

    def pluck(self, t: float, midi: int, amp: float, pan: float = 0.0,
              dur: float = 0.55, bright: float = 0.52) -> None:
        rng = np.random.default_rng(self.seeds.next())
        sig = pluck_wave(midi, dur, bright, rng)
        add_at(self.stems["pulse"], sig, t, amp=amp, pan=pan)

    def arp(self, start: float, stop: float, step: float, notes: Sequence[int],
            amp_start: float, amp_end: float, bright: float = 0.52, dur: float = 0.55,
            accent_every: int = 4, accent_boost: float = 1.22,
            pans: Sequence[float] = (-0.32, 0.28, -0.12, 0.36)) -> None:
        times: list[float] = []
        i = 0
        while start + i * step < stop - 1e-9:
            times.append(start + i * step)
            i += 1
        n = len(times)
        for idx, tt in enumerate(times):
            frac = idx / max(1, n - 1) if n > 1 else 0.0
            amp = amp_start + (amp_end - amp_start) * frac
            if accent_every and idx % accent_every == 0:
                amp *= accent_boost
            self.pluck(tt, notes[idx % len(notes)], amp, pan=pans[idx % len(pans)],
                       dur=dur, bright=bright)

    def bell(self, t: float, midi: int, amp: float, decay: float, pan: float, ratio: float) -> None:
        rng = np.random.default_rng(self.seeds.next())
        if ratio <= 2.2:
            index = 1.30
        elif midi >= 90:
            index = 0.85
        elif midi >= 84:
            index = 1.05
        else:
            index = 1.35
        sig = bell_wave(midi, decay, ratio, index, rng)
        add_at(self.stems["bells"], sig, t, amp=amp, pan=pan)

    def kick(self, t: float, amp: float) -> None:
        sig = thump_wave(88.0, 52.0, 0.030, 0.11, 0.40, attack=0.004)
        add_at(self.stems["pulse"], sig, t, amp=amp, pan=0.0)

    def boom(self, t: float, amp: float) -> None:
        sig = thump_wave(84.0, 41.0, 0.060, 0.38, 1.30, attack=0.008)
        add_at(self.stems["fx"], sig, t, amp=amp, pan=0.0)

    def tick(self, t: float, amp: float, pan: float) -> None:
        rng = np.random.default_rng(self.seeds.next())
        add_at(self.stems["fx"], tick_wave(rng), t, amp=amp, pan=pan)

    def halo(self, t_begin: float, t_end: float, notes: Sequence[int], level: float,
             attack: float, release: float) -> None:
        n = int(round((t_end - t_begin) * SR))
        if n < 32:
            return
        tt = np.arange(n, dtype=np.float64) / SR
        rng = np.random.default_rng(self.seeds.next())
        out = np.zeros((n, 2), dtype=np.float64)
        for i, m in enumerate(notes):
            f = midi_to_hz(m)
            ph = rng.uniform(0, 2 * np.pi)
            trem = 1.0 + 0.16 * np.sin(2.0 * np.pi * rng.uniform(0.23, 0.41) * tt + rng.uniform(0, 2 * np.pi))
            sig = 0.62 * np.sin(2.0 * np.pi * f * 2.0 ** (-3.0 / 1200.0) * tt + ph)
            sig += 0.62 * np.sin(2.0 * np.pi * f * 2.0 ** (3.0 / 1200.0) * tt + rng.uniform(0, 2 * np.pi))
            gl, gr = pan_gains((-0.55 if i % 2 == 0 else 0.55) * (0.55 + 0.12 * (i % 3)))
            out[:, 0] += gl * sig * trem
            out[:, 1] += gr * sig * trem
        out = signal.sosfilt(signal.butter(2, 6000.0, btype="low", fs=SR, output="sos"), out, axis=0)
        mid = out[n // 4: n - n // 4]
        rms = math.sqrt(float(np.mean(mid ** 2))) if mid.size else 0.0
        out /= max(rms, 1e-12)
        env = ar_env(n, attack * SR, release * SR)
        add_at(self.stems["keys"], out * env[:, None], t_begin, amp=level)

    def whoosh(self, t_start: float, t_peak: float, t_end: float, level: float,
               f_lo: float, f_hi: float, pan0: float, pan1: float) -> None:
        n = int(round((t_end - t_start) * SR))
        if n < 32:
            return
        rng = np.random.default_rng(self.seeds.next())
        noise = rng.standard_normal((n, 2))
        sos = signal.butter(2, [f_lo, f_hi], btype="bandpass", fs=SR, output="sos")
        noise = signal.sosfilt(sos, noise, axis=0)
        noise /= math.sqrt(float(np.mean(noise ** 2))) + 1e-12
        rise_n = int(round((t_peak - t_start) * SR))
        rise_n = min(max(rise_n, 1), n - 1)
        fall_n = n - rise_n
        env = np.empty(n, dtype=np.float64)
        u = np.linspace(0.0, 1.0, rise_n, endpoint=False)
        env[:rise_n] = (0.5 - 0.5 * np.cos(np.pi * u)) ** 1.55
        v = np.linspace(0.0, 1.0, fall_n)
        env[rise_n:] = (0.5 + 0.5 * np.cos(np.pi * v)) ** 1.25
        pan_curve = np.linspace(pan0, pan1, n)
        ang = (pan_curve + 1.0) * (np.pi / 4.0)
        noise[:, 0] *= np.cos(ang)
        noise[:, 1] *= np.sin(ang)
        add_at(self.stems["fx"], noise * env[:, None], t_start, amp=level * 1.35)

    def shimmer(self, t: float, level: float, decay: float) -> None:
        rng = np.random.default_rng(self.seeds.next())
        dur = min(4.5, decay * 4.5)
        n = int(dur * SR)
        tt = np.arange(n, dtype=np.float64) / SR
        noise = rng.standard_normal((n, 2))
        sos = signal.butter(2, [3500.0, 11000.0], btype="bandpass", fs=SR, output="sos")
        noise = signal.sosfilt(sos, noise, axis=0)
        noise /= math.sqrt(float(np.mean(noise ** 2))) + 1e-12
        env = np.exp(-tt / decay) * (1.0 - np.exp(-tt / 0.012))
        r = int(0.05 * SR)
        env[-r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, r + 1) / r)
        add_at(self.stems["fx"], noise * env[:, None], t, amp=level)

    def air_bed(self, level: float) -> None:
        tt = np.arange(N_SAMPLES, dtype=np.float64) / SR
        rng = np.random.default_rng(SEED + 9001)
        noise = rng.standard_normal((N_SAMPLES, 2))
        sos = signal.butter(2, [180.0, 3200.0], btype="bandpass", fs=SR, output="sos")
        noise = signal.sosfilt(sos, noise, axis=0)
        noise /= math.sqrt(float(np.mean(noise ** 2))) + 1e-12
        lfo = 1.0 + 0.22 * np.sin(2.0 * np.pi * 0.11 * tt + 0.4) + 0.10 * np.sin(2.0 * np.pi * 0.237 * tt + 1.3)
        env = np.interp(
            tt,
            [0.0, 2.5, 5.5, 8.0, 13.0, 15.5, 18.5, 24.5, 27.5, 30.0, 32.0],
            [0.0, 0.75, 0.85, 0.95, 1.05, 1.35, 1.00, 0.90, 1.00, 0.95, 0.0],
        )
        add_at(self.stems["fx"], noise * (lfo * env)[:, None], 0.0, amp=level)

    def breeze(self, level: float) -> None:
        t0, t1 = 15.0, 19.0
        n = int(round((t1 - t0) * SR))
        tt = np.arange(n, dtype=np.float64) / SR
        rng = np.random.default_rng(SEED + 9002)
        noise = rng.standard_normal((n, 2))
        sos = signal.butter(2, [420.0, 2100.0], btype="bandpass", fs=SR, output="sos")
        noise = signal.sosfilt(sos, noise, axis=0)
        noise /= math.sqrt(float(np.mean(noise ** 2))) + 1e-12
        gust = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.27 * tt - 0.8)
        env = (0.35 + 0.65 * gust ** 1.4) * ar_env(n, 0.9 * SR, 1.6 * SR)
        add_at(self.stems["fx"], noise * env[:, None], t0, amp=level)


def compose(sc: Score) -> None:
    """Écrit toute la partition dans les stems de `sc` (déterministe)."""
    # ── Nappes & sub ───────────────────────────────────────────────────────
    for t0, t1, chord, level, cutoff, attack, release, tilt in PADS:
        sc.pad(t0, t1, chord, level, cutoff, attack, release, tilt)
    for t0, t1, midi, amp, attack, release in SUBS:
        if abs(t1 - DURATION_S) < 1e-9:
            sc.sub(t0, t1, midi, amp, attack, release, end_at=DURATION_S)
        else:
            sc.sub(t0, t1, midi, amp, attack, release)
    sc.sub(27.5, 32.0, 29, 0.055, 0.30, 2.20, end_at=DURATION_S)  # F1, poids cinéma

    # ── Pulsation douce (battement de cœur) & impacts ─────────────────────
    for t, amp in KICKS:
        sc.kick(t, amp)
    for t, amp in BOOMS:
        sc.boom(t, amp)

    # ── Ouverture : les 5 lettres de MILES ─────────────────────────────────
    for t, midi, amp, pan in LETTERS:
        sc.felt(t, midi, amp, 1.8, pan, 0.50)

    # ── Vue éclatée : repères de composants (notes + tics) ─────────────────
    for t, midi, pan in REVEALS:
        sc.felt(t, midi, 0.140, 2.0, pan * 0.5, 0.56)
        sc.tick(t, 0.032, pan)

    # ── Motifs pincés (arpèges feutrés) ────────────────────────────────────
    # Héros 5,5–8,0 : entrée discrète de la pulsation
    sc.arp(5.75, 8.0, 0.50, [64, 69, 72, 67, 72, 69], 0.060, 0.065,
           bright=0.48, dur=0.60, accent_every=2, accent_boost=1.10)
    # Vue éclatée 8,0–10,5 : croches douces
    sc.arp(8.0, 10.5, 0.50, [62, 65, 69, 72, 65, 69, 72, 74], 0.062, 0.070,
           bright=0.50, dur=0.55, accent_every=2, accent_boost=1.16)
    # Vue éclatée 10,5–13,0 : doubles croches qui montent vers l'allumage
    sc.arp(10.5, 13.0, 0.25, [72, 76, 67, 74, 76, 72, 79, 74, 76, 79], 0.058, 0.092,
           bright=0.55, dur=0.45, accent_every=4, accent_boost=1.20,
           pans=(-0.35, 0.30, -0.15, 0.38))
    # Allumage 13,0–15,5 : arpège clair et espacé
    sc.arp(13.25, 15.3, 0.50, [69, 72, 76, 79, 76, 72], 0.060, 0.055,
           bright=0.55, dur=0.60, accent_every=4, accent_boost=1.15)
    # Bureau 18,5–21,5 : ostinato discret « au travail »
    sc.arp(18.5, 21.4, 0.50, [62, 65, 69, 65, 72, 69, 62, 65], 0.055, 0.060,
           bright=0.50, dur=0.50, accent_every=2, accent_boost=1.15,
           pans=(-0.25, 0.22, -0.10, 0.28))
    # Salon 21,5–24,5 : trois notes égrenées
    for t, midi, amp, pan in [(22.0, 67, 0.042, -0.22), (23.0, 72, 0.045, 0.20), (24.0, 76, 0.042, -0.14)]:
        sc.pluck(t, midi, amp, pan=pan, dur=0.70, bright=0.48)
    # Retour studio 24,5–26,0
    sc.arp(24.5, 25.9, 0.50, [62, 65, 69, 72, 69, 74], 0.068, 0.072,
           bright=0.52, dur=0.55, accent_every=2, accent_boost=1.15)
    # Retour studio 26,0–27,5 : montée contenue
    sc.arp(26.0, 27.45, 0.25, [67, 72, 74, 76, 79, 76, 72], 0.065, 0.095,
           bright=0.55, dur=0.45, accent_every=4, accent_boost=1.20,
           pans=(-0.34, 0.28, -0.14, 0.36))

    # ── Piano feutré (thème) ───────────────────────────────────────────────
    for t, midi, amp, decay, pan, bright in FELT:
        sc.felt(t, midi, amp, decay, pan, bright)

    # ── Cloches de verre ───────────────────────────────────────────────────
    for t, midi, amp, decay, pan, ratio in BELLS:
        sc.bell(t, midi, amp, decay, pan, ratio)

    # ── Halos tenus, souffles, scintillements, nappe d'air ─────────────────
    for t_begin, t_end, notes, level, attack, release in HALOS:
        sc.halo(t_begin, t_end, notes, level, attack, release)
    for ts, tp, te, level, f_lo, f_hi, pan0, pan1 in WHOOSHES:
        sc.whoosh(ts, tp, te, level, f_lo, f_hi, pan0, pan1)
    for t, level, decay in SHIMMERS:
        sc.shimmer(t, level, decay)
    sc.air_bed(0.013)
    sc.breeze(0.022)


# ─────────────────────────────────────────────────────────────────────────────
# Mixage & mastering
# ─────────────────────────────────────────────────────────────────────────────
# Équilibre des stems (mesuré : piano feutré ramené, pulsation et cloches remontées)
STEM_GAINS = {"pad": 1.05, "bass": 1.05, "keys": 0.80, "bells": 1.25, "pulse": 1.65, "fx": 1.25}
REVERB_SENDS = {"pad": 0.55, "bass": 0.0, "keys": 0.55, "bells": 0.75, "pulse": 0.25, "fx": 0.25}
WET_GAIN = 0.36                 # retour de réverbe ≈ −8 dB sous le bus sec
MASTER_AIR_SHELF_DB = 2.5       # léger shelf aigu (éclat « bleu/cyan »), 4,5 kHz
MASTER_AIR_SHELF_HZ = 4500.0


def high_shelf(x: np.ndarray, gain_db: float, fc: float, s: float = 0.7) -> np.ndarray:
    """Égaliseur shelf aigu (RBJ cookbook), appliqué aux deux canaux."""
    if abs(gain_db) < 1e-9:
        return x
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * fc / SR
    cw, sw = math.cos(w0), math.sin(w0)
    alpha = sw / 2.0 * math.sqrt((A + 1.0 / A) * (1.0 / s - 1.0) + 2.0)
    sqA = math.sqrt(A)
    b0 = A * ((A + 1) + (A - 1) * cw + 2 * sqA * alpha)
    b1 = -2 * A * ((A - 1) + (A + 1) * cw)
    b2 = A * ((A + 1) + (A - 1) * cw - 2 * sqA * alpha)
    a0 = (A + 1) - (A - 1) * cw + 2 * sqA * alpha
    a1 = 2 * ((A - 1) - (A + 1) * cw)
    a2 = (A + 1) - (A - 1) * cw - 2 * sqA * alpha
    return signal.lfilter([b0 / a0, b1 / a0, b2 / a0], [1.0, a1 / a0, a2 / a0], x, axis=0)


def k_weight(x: np.ndarray) -> np.ndarray:
    """Filtrage K-weighting BS.1770-4 (48 kHz) — appliqué aux canaux."""
    y = signal.lfilter(
        [1.53512485958697, -2.69169618940638, 1.19839281085285],
        [1.0, -1.69065929318241, 0.73248077421585],
        x, axis=0,
    )
    y = signal.lfilter(
        [1.0, -2.0, 1.0],
        [1.0, -1.99004745483398, 0.99007225036621],
        y, axis=0,
    )
    return y


def momentary_loudness(x: np.ndarray, block_s: float = 0.4, hop_s: float = 0.1) -> tuple[np.ndarray, np.ndarray]:
    """Loudness par blocs (LUFS) : 400 ms, chevauchement 75 % — renvoie (LUFS, instants)."""
    y = k_weight(x)
    block = int(round(block_s * SR))
    hop = int(round(hop_s * SR))
    if len(y) < block:
        return np.array([], dtype=np.float64), np.array([], dtype=np.float64)
    p2 = np.sum(y ** 2, axis=1)
    cs = np.concatenate([[0.0], np.cumsum(p2)])
    nblocks = 1 + (len(y) - block) // hop
    starts = np.arange(nblocks) * hop
    ms = (cs[starts + block] - cs[starts]) / block  # Σ_c G_c × moyenne(y_c²)
    with np.errstate(divide="ignore"):
        loud = -0.691 + 10.0 * np.log10(np.maximum(ms, 1e-20))
    return loud, (starts + block / 2.0) / SR


def integrated_lufs(x: np.ndarray) -> float:
    """Loudness intégrée BS.1770-4 : seuils absolu (−70 LUFS) puis relatif (−10 LU)."""
    loud, _ = momentary_loudness(x)
    if loud.size == 0:
        return float("-inf")
    sel = loud > -70.0
    if not np.any(sel):
        return float("-inf")
    e1 = np.mean(10.0 ** ((loud[sel] + 0.691) / 10.0))
    rel = -0.691 + 10.0 * math.log10(max(float(e1), 1e-20))
    sel2 = sel & (loud > rel - 10.0)
    if not np.any(sel2):
        return float("-inf")
    e2 = np.mean(10.0 ** ((loud[sel2] + 0.691) / 10.0))
    return float(-0.691 + 10.0 * math.log10(max(float(e2), 1e-20)))


def soft_limiter(x: np.ndarray, ceiling_lin: float, lookahead_s: float = 0.005) -> tuple[np.ndarray, float]:
    """Limiteur stéréo à prélecture (min glissant + lissage de Hann), sans dépassement.

    Renvoie (signal limité, réduction de gain maximale en dB).
    """
    la = int(round(lookahead_s * SR))
    if la % 2:
        la += 1
    peak = np.max(np.abs(x), axis=1)
    g_raw = np.minimum(1.0, ceiling_lin / np.maximum(peak, 1e-12))
    if float(np.min(g_raw)) >= 1.0:
        return x.copy(), 0.0
    m = ndimage.minimum_filter1d(g_raw, size=2 * la + 1, mode="nearest")
    win = np.hanning(2 * la + 3)[1:-1]
    win = win / float(np.sum(win))
    g = signal.fftconvolve(m, win, mode="same")
    g = np.minimum(g, 1.0)
    y = x * g[:, None]
    pk = float(np.max(np.abs(y)))
    if pk > ceiling_lin:
        y *= ceiling_lin / pk
    gr_db = -lin_to_db(float(np.min(g))) if float(np.min(g)) > 0 else 120.0
    return y, gr_db


@dataclass
class MasterResult:
    audio: np.ndarray
    mix_premaster: np.ndarray
    stem_rms_db: dict[str, float]
    wet_rms_db: float
    gain_db: float
    limiter_gr_db: float
    lufs_before: float
    lufs_after: float
    peak_dbfs: float
    rms_dbfs: float
    fade_out_start_s: float = FADE_OUT_START_S


def mix_and_master(sc: Score, verbose: bool = True) -> MasterResult:
    stems = {k: STEM_GAINS[k] * v for k, v in sc.stems.items()}
    stem_rms_db = {
        k: lin_to_db(math.sqrt(float(np.mean(v ** 2)))) for k, v in stems.items()
    }
    send = np.zeros((N_SAMPLES, 2), dtype=np.float64)
    for name, g in REVERB_SENDS.items():
        if g:
            send += g * stems[name]
    ir = make_hall_ir()
    wet = convolve_reverb(send, ir)
    wet_rms_db = lin_to_db(math.sqrt(float(np.mean((WET_GAIN * wet) ** 2))))
    dry = sum(stems.values())
    mix = dry + WET_GAIN * wet

    # Nettoyage : subsonique / continu, puis léger shelf aigu
    sos_hp = signal.butter(2, 25.0, btype="high", fs=SR, output="sos")
    mix = signal.sosfilt(sos_hp, mix, axis=0)
    mix = high_shelf(mix, MASTER_AIR_SHELF_DB, MASTER_AIR_SHELF_HZ)

    # Micro-fondu d'entrée + fondu de sortie en cosinus surélevé (30,0 → 32,0 s)
    env = np.ones(N_SAMPLES, dtype=np.float64)
    fi = int(0.02 * SR)
    env[:fi] = 0.5 - 0.5 * np.cos(np.pi * np.arange(fi) / fi)
    fo_n = int(round((DURATION_S - FADE_OUT_START_S) * SR))
    u = np.linspace(0.0, 1.0, fo_n)
    env[-fo_n:] *= 0.5 + 0.5 * np.cos(np.pi * u)
    mix *= env[:, None]
    premaster = mix.copy()

    # Normalisation vers −16 LUFS avec limiteur plafonné (quelques itérations)
    ceiling_lin = db_to_lin(MASTER_CEILING_DBFS)
    lufs0 = integrated_lufs(mix)
    gain = db_to_lin(TARGET_LUFS - lufs0)
    gr_db = 0.0
    y = mix
    for _ in range(8):
        y, gr_db = soft_limiter(mix * gain, ceiling_lin)
        l = integrated_lufs(y)
        delta_db = TARGET_LUFS - l
        if abs(delta_db) < 0.02:
            break
        gain *= db_to_lin(delta_db)
    y, gr_db = soft_limiter(mix * gain, ceiling_lin)
    # Sécurité de fin : dernier échantillon exactement nul, aucun clic
    y[:1] = 0.0
    tail = min(32, N_SAMPLES)
    y[-tail:] *= np.linspace(1.0, 0.0, tail)[:, None] ** 2
    y = np.asarray(y, dtype=np.float64)
    lufs_after = integrated_lufs(y)
    peak = float(np.max(np.abs(y)))
    rms = math.sqrt(float(np.mean(y ** 2)))
    if verbose:
        print(f"[master] LUFS avant normalisation : {lufs0:.2f} → après : {lufs_after:.2f} LUFS "
              f"(gain {lin_to_db(gain):+.2f} dB, limiteur {gr_db:.2f} dB)")
    return MasterResult(
        audio=y, mix_premaster=premaster, stem_rms_db=stem_rms_db, wet_rms_db=wet_rms_db,
        gain_db=lin_to_db(gain), limiter_gr_db=gr_db, lufs_before=lufs0, lufs_after=lufs_after,
        peak_dbfs=lin_to_db(peak), rms_dbfs=lin_to_db(rms),
    )


# ─────────────────────────────────────────────────────────────────────────────
# E/S WAV 24 bits (stdlib wave + numpy) & mesures
# ─────────────────────────────────────────────────────────────────────────────
def write_wav_24(path: Path, x: np.ndarray) -> None:
    """Écrit un WAV PCM 24 bits entrelacé (stéréo)."""
    if x.ndim != 2 or x.shape[1] != 2:
        raise ValueError("signal stéréo (n, 2) attendu")
    ints = np.clip(np.round(x * 8388608.0), -8388608, 8388607).astype(np.int32)
    u = ints.astype("<i4").view(np.uint8).reshape(-1, 4)[:, :3]  # 3 octets de poids faible (little-endian)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(3)
        w.setframerate(SR)
        w.setnframes(x.shape[0])
        w.writeframes(u.tobytes())


def read_wav(path: Path) -> tuple[np.ndarray, int, int, int, int]:
    """Lit un WAV PCM 16/24 bits → (float (n, ch), sr, sampwidth, channels, frames)."""
    with wave.open(str(path), "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        nf = w.getnframes()
        raw = w.readframes(nf)
    if sw == 3:
        a = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        b = np.zeros((a.shape[0], 4), dtype=np.uint8)
        b[:, :3] = a
        b[:, 3] = np.where((a[:, 2] & 0x80) != 0, 0xFF, 0x00)
        ints = b.view("<i4").reshape(-1).astype(np.int32)
        x = ints.astype(np.float64) / 8388608.0
    elif sw == 2:
        x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    else:
        raise ValueError(f"profondeur {sw * 8} bits non gérée")
    return x.reshape(-1, ch), sr, sw, ch, nf


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ffmpeg_ebur128(wav_path: Path) -> dict | None:
    """Mesure croisée indépendante via ffmpeg (filtre ebur128=peak=true)."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    try:
        proc = subprocess.run(
            [ffmpeg, "-hide_banner", "-nostats", "-i", str(wav_path),
             "-filter_complex", "ebur128=peak=true", "-f", "null", "-"],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
        )
    except Exception as exc:  # pragma: no cover
        return {"error": str(exc)}
    err = proc.stderr or ""
    idx = err.rfind("Summary:")
    tail = err[idx:] if idx >= 0 else err[-1500:]
    out: dict[str, float] = {}
    m = re.search(r"I:\s*(-?[\d.]+)\s*LUFS", tail)
    if m:
        out["integrated_lufs"] = float(m.group(1))
    m = re.search(r"LRA:\s*(-?[\d.]+)\s*LU", tail)
    if m:
        out["lra_lu"] = float(m.group(1))
    m = re.search(r"Peak:\s*(-?[\d.]+)\s*dBFS", tail)
    if m:
        out["true_peak_dbfs"] = float(m.group(1))
    out["returncode"] = proc.returncode
    return out if len(out) > 1 else {"error": "sortie ebur128 illisible", "tail": tail[-400:]}


def ffprobe_info(path: Path) -> dict | None:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe or not path.exists():
        return None
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries",
             "format=duration,bit_rate,format_name:stream=codec_name,sample_rate,channels",
             "-of", "json", str(path)],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
        )
        data = json.loads(proc.stdout or "{}")
        fmt = data.get("format", {})
        streams = data.get("streams", [{}])
        st = streams[0] if streams else {}
        return {
            "format": fmt.get("format_name"),
            "duration_s": float(fmt["duration"]) if "duration" in fmt else None,
            "bit_rate_kbps": round(float(fmt["bit_rate"]) / 1000.0, 1) if "bit_rate" in fmt else None,
            "codec": st.get("codec_name"),
            "sample_rate": int(st["sample_rate"]) if "sample_rate" in st else None,
            "channels": int(st["channels"]) if "channels" in st else None,
        }
    except Exception as exc:  # pragma: no cover
        return {"error": str(exc)}


def analyze_audio(x: np.ndarray, sr: int, shots: Sequence[dict], report_lufs: bool = True) -> dict:
    """Mesures complètes sur un signal stéréo (n, 2) : pic, RMS, LUFS, silence, plans."""
    finite = bool(np.all(np.isfinite(x)))
    channels = int(x.shape[1]) if x.ndim == 2 else 1
    frames = int(x.shape[0])
    peak = float(np.max(np.abs(x))) if frames else 0.0
    rms = math.sqrt(float(np.mean(x ** 2))) if frames else 0.0
    # crête RMS
    block = int(0.4 * sr)
    hop = int(0.1 * sr)
    p2 = np.mean(x ** 2, axis=1)
    w = int(0.5 * sr)
    if frames >= w:
        cs = np.concatenate([[0.0], np.cumsum(p2)])
        starts = np.arange(0, frames - w + 1, hop)
        win_rms = np.sqrt(np.maximum((cs[starts + w] - cs[starts]) / w, 1e-30))
        win_db = 20.0 * np.log10(win_rms)
        win_t = (starts + w / 2.0) / sr
    else:
        win_db = np.array([], dtype=np.float64)
        win_t = np.array([], dtype=np.float64)
    # silence « gênant » : fenêtres 0,5 s hors fondu final (< 31,0 s) sous −50 dBFS
    body = win_t <= 31.0
    body_db = win_db[body] if win_db.size else np.array([-120.0])
    silent_mask = win_db < -50.0
    # plus longue plage consécutive sous −50 dBFS (pas de 0,1 s)
    longest = 0
    cur = 0
    for flag in silent_mask:
        if flag:
            cur += 1
            longest = max(longest, cur)
        else:
            cur = 0
    info: dict = {
        "frames": frames,
        "channels": channels,
        "duration_s": frames / float(sr),
        "finite": finite,
        "peak_dbfs": lin_to_db(peak),
        "rms_dbfs": lin_to_db(rms),
        "crest_db": lin_to_db(peak) - lin_to_db(rms),
        "min_halfsec_rms_dbfs_upto_31s": float(np.min(body_db)),
        "min_halfsec_rms_at_s": float(win_t[body][int(np.argmin(body_db))]) if win_db.size else None,
        "silent_windows_below_-50dBFS": int(np.sum(silent_mask)),
        "longest_below_-50dBFS_s": round(longest * 0.1, 1),
        "first_sample_abs": float(abs(x[0, 0])),
        "last_sample_abs": float(np.max(np.abs(x[-1]))),
        "last_250ms_rms_dbfs": lin_to_db(math.sqrt(float(np.mean(x[-int(0.25 * sr):] ** 2)))),
        "dc_offset": [float(np.mean(x[:, c])) for c in range(channels)],
    }
    if report_lufs:
        info["integrated_lufs_bs1770"] = integrated_lufs(x)
        loud, lt = momentary_loudness(x)
        if loud.size:
            info["max_momentary_lufs"] = float(np.max(loud))
            info["min_momentary_lufs"] = float(np.min(loud))
            info["loudness_range_lu"] = float(np.percentile(loud[loud > -70], 95) - np.percentile(loud[loud > -70], 10)) if np.any(loud > -70) else None
        # corrélation L/R (compatibilité mono)
        l, r = x[:, 0], x[:, 1]
        denom = math.sqrt(float(np.sum(l ** 2)) * float(np.sum(r ** 2)))
        info["lr_correlation"] = float(np.sum(l * r) / denom) if denom > 0 else 0.0
        # largeur approx (ratio énergie side / mid)
        mid = 0.5 * (l + r)
        side = 0.5 * (l - r)
        em, es = float(np.mean(mid ** 2)), float(np.mean(side ** 2))
        info["side_mid_db"] = 10.0 * math.log10(max(es, 1e-20) / max(em, 1e-20))
    per_shot = []
    for s in shots:
        i0 = int(round(s["start_s"] * sr))
        i1 = int(round(s["end_s"] * sr))
        seg = x[i0:i1]
        if seg.size == 0:
            continue
        rms_s = math.sqrt(float(np.mean(seg ** 2)))
        peak_s = float(np.max(np.abs(seg)))
        entry = {
            "id": s["id"],
            "title": s["title"],
            "start_s": s["start_s"],
            "end_s": s["end_s"],
            "rms_dbfs": lin_to_db(rms_s),
            "peak_dbfs": lin_to_db(peak_s),
        }
        if report_lufs:
            entry["integrated_lufs_bs1770"] = integrated_lufs(seg)
        per_shot.append(entry)
    info["per_shot"] = per_shot
    return info


# ─────────────────────────────────────────────────────────────────────────────
# Chemin de fer / cue sheet
# ─────────────────────────────────────────────────────────────────────────────
CUES = [
    {
        "n": 1, "label": "Ouverture — naissance des lettres", "t0": 0.0, "t1": 5.5, "plans": "1–2",
        "intention": "Sortir du silence : les lettres s'écrivent, le M rejoint le monogramme. Émerveillement contenu, sans voix.",
        "elements": "Nappe grave douce Dm(add9) → Si♭maj9 (filtre 800→1150 Hz) + sub D2→B♭1 ; cinq notes de piano feutré montantes D5–F5–A5–C6–E6 (les 5 lettres de MILES) à 0,55–2,15 s ; cloches de verre FM espacées puis denses ; souffle d'air ; choc clair A5/D6 à 3,00 s (le M rejoint le monogramme) ; riser doux 4,95→5,52 s.",
        "harmony": "Ré m(add9) → Si♭maj9",
    },
    {
        "n": 2, "label": "Héros — boîte fermée", "t0": 5.5, "t1": 8.0, "plans": "3",
        "intention": "La boîte existe : entrée de la pulsation, présence rassurante et élégante, pas de beat agressif.",
        "elements": "Accord Fmaj9, sub F2 ; battement de cœur doux (basses glissantes 88→52 Hz) à 5,5 / 6,5 / 7,5 s ; arpège feutré A–E–C–G très discret (croches 0,5 s) ; bloom de cloches C6/A5/E5 à 5,50 s ; halo de verre.",
        "harmony": "Fa maj9 (relatif majeur)",
    },
    {
        "n": 3, "label": "Vue éclatée — les composants", "t0": 8.0, "t1": 13.0, "plans": "4",
        "intention": "Chaque composant se révèle, l'énergie s'accumule sans jamais durcir : montée vers l'allumage.",
        "elements": "Si♭maj9 (8,0–10,5) → C(add9) (10,5–13,0), filtre 1500→1900 Hz, sub B♭1→C2 ; pulsation douce (0,5 s, contretemps adoucis) ; 7 repères de composants (8,0 / 8,8 / 9,6 / 10,4 / 11,2 / 12,0 / 12,5 s) : note de piano feutré montante F4–B♭4–D5–F5–G5–A5–C6 + tic organique ; arpèges feutrés en croches puis doubles croches (10,5–13,0) ; cloches montantes ; riser 12,25→13,00 s (+ couche aiguë 12,6→13,0 s).",
        "harmony": "Si♭maj9 → Do(add9)",
    },
    {
        "n": 4, "label": "La boîte s'allume", "t0": 13.0, "t1": 15.5, "plans": "5",
        "intention": "Éclat de lumière à 13,0 s : soulagement lumineux, résolution vers Fa majeur, chaleur et clarté.",
        "elements": "IMPACT 13,00 s : boom sub doux (84→41 Hz), scintillement de bruit filtré 3,5–11 kHz, cascade de 6 cloches F5–A5–C6–E6–G6–A6, halo de verre tenu F/A/C/E/G ; nappe Fmaj9 éclaircie (filtre 2900 Hz, sub F2) ; pulsation espacée ; arpèges clairs ; cloches 13,9 / 14,5 / 15,1 s ; fondu vers la nature.",
        "harmony": "Fa maj9 (résolution lumineuse)",
    },
    {
        "n": 5, "label": "Nature — parmi les plantes", "t0": 15.5, "t1": 18.5, "plans": "6",
        "intention": "Respiration : la pulsation s'arrête, l'air circule, le thème MILES est énoncé pour la première fois.",
        "elements": "Nappe aérienne Fmaj9 (voicing sans fondamentale basse, filtre 1250 Hz, pente douce) + sub F2 discret ; vent/feuillage (bruit passe-bande 420–2100 Hz, rafales lentes 15,0–19,0 s) ; piano feutré : thème A4–C5–F5–E5–D5 (15,65–17,65 s) et main gauche F3–C4–A3 ; halo de verre ; cloches 15,9 / 16,9 / 17,9 s.",
        "harmony": "Fa maj9 (voicing aérien)",
    },
    {
        "n": 6, "label": "Bureau — l'assistant au travail", "t0": 18.5, "t1": 21.5, "plans": "7",
        "intention": "Reprise douce et active, bien posée : le travail avance, chaleureux et régulier.",
        "elements": "Nappe B♭maj9 (sub B♭1) ; ostinato feutré D–F–A–F–C–A (croches 0,5 s, accents discrets) ; battement de cœur léger sur les temps (18,5 / 19,5 / 20,5 s) ; thème au piano feutré (A4–C5–F5–E5–D5, 18,65–20,65 s) + notes internes ; cloches 19,0 / 20,0 / 21,0 s.",
        "harmony": "Si♭maj9",
    },
    {
        "n": 7, "label": "Salon — le soir", "t0": 21.5, "t1": 24.5, "plans": "8",
        "intention": "Chaleur du soir, intimité : phrase réponse qui s'élève puis redescend, respiration avant le retour au studio.",
        "elements": "Nappe C(add9) (sub C2) ; piano feutré : phrase E5–G5–A5–G5–E5–D5 (21,65–24,10 s) + main gauche C3–G3–E3–G3 + notes internes C5 ; trois notes pincées espacées (22,0 / 23,0 / 24,0 s) ; battement de cœur très doux ; cloches 22,9 / 23,9 s ; fondu 24,2→24,55 s.",
        "harmony": "Do(add9)",
    },
    {
        "n": 8, "label": "Retour studio — les lettres", "t0": 24.5, "t1": 27.5, "plans": "9",
        "intention": "Montée contenue : les lettres orbitent, l'énergie remonte vers la signature sans crier.",
        "elements": "Si♭maj7 (24,5–26,0) → C(add9) (26,0–27,5), filtre 1700→2500 Hz, sub B♭1→C2 ; pulsation qui se raffermit (croches 0,5 s, accents 24,5 / 26,0 / 27,0 s) ; arpèges 0,5 s puis 0,25 s (26,0–27,25 s, vélocité croissante) ; piano feutré D5–F5–A5–G5–A5–E5 ; cloches en spirale 24,55→27,35 s ; riser 26,3→27,45 s ; boom d'arrivée à 27,50 s.",
        "harmony": "Si♭maj7 → Do(add9)",
    },
    {
        "n": 9, "label": "End card — signature", "t0": 27.5, "t1": 32.0, "plans": "10",
        "intention": "Apaisement et mémorisation : le thème MILES est énoncé en entier sur Fa maj9, puis s'éteint proprement (fondu 30,0→32,0 s, aucun clic).",
        "elements": "Arrivée 27,50 s : boom sub doux, bloom de cloches F5–A5–C6–E6–G6, shimmer, halo de verre F/A/C/E/G ; nappe Fmaj9_end (8 notes, filtre 2700 Hz) + sub F2/F1 ; thème complet au piano feutré A4–C5–F5–E5–D5 (27,62–29,72 s) avec main gauche F3–C4–A3 et octave inférieure ; dernière note d'équilibre C5/F4 à 30,55 s ; cloches espacées 28,3→31,2 s ; fondu de sortie en cosinus surélevé 30,0→32,0 s.",
        "harmony": "Fa maj9 (résolution finale, add9)",
    },
]

HIT_POINTS = [
    (0.55, "1re lettre : D5 (piano feutré) + air"),
    (2.15, "5e lettre : E6 — le mot MILES est formé"),
    (3.00, "Choc clair D/A : le M rejoint le monogramme"),
    (5.50, "Entrée de la pulsation + bloom de cloches (boîte héro)"),
    (8.00, "Vue éclatée : 1er composant + arpège"),
    ("8.80 / 9.60 / 10.40 / 11.20 / 12.00 / 12.50", "Révélations des composants 2 à 7 (note + tic)"),
    (12.25, "Début du riser vers l'allumage"),
    (13.00, "ALLUMAGE : boom + cascade de cloches + shimmer + halo"),
    (15.50, "Nature : arrêt de la pulsation, vent, thème MILES (piano feutré)"),
    (18.50, "Bureau : ostinato feutré + battement léger"),
    (21.50, "Salon : phrase réponse du piano feutré"),
    (24.50, "Retour studio : reprise de la pulsation"),
    (26.30, "Riser de la montée contenue"),
    (27.50, "End card : arrivée Fmaj9, bloom, thème complet"),
    (30.55, "Dernière note d'équilibre C5/F4"),
    ("30.00 → 32.00", "Fondu de sortie en cosinus surélevé, silence exact à 32,000 s"),
]


def render_cue_sheet(shots: Sequence[dict], analysis: dict, report: dict | None = None,
                     out_dir: Path | str | None = None) -> str:
    L: list[str] = []
    L.append("# Film MILES v3 — « L'idée prend corps »")
    L.append("## Bande-son originale : cue sheet (32,000 s, 48 kHz, stéréo)")
    L.append("")
    L.append("- **Master** : `miles_v3_audio_master.wav` — PCM 24 bits, 48 000 Hz, stéréo, 32,000 s (1 536 000 échantillons = 3 840 images à 120 i/s).")
    L.append("- **Dérivés** : `miles_v3_audio_master.mp3` (MP3 CBR 320 kb/s), `miles_v3_audio_master.m4a` (AAC-LC 320 kb/s).")
    L.append("- **Origine** : 100 % synthèse procédurale originale (numpy/scipy) — aucune voix, aucun échantillon externe, aucun humain à l'écran, pas de boucle. Conforme aux décisions du README v3 (« Musique inédite + sound design original, pas de voix off »).")
    L.append("- **Ton** : cinématographique bleu/cyan/violet, élégant, chaleureux, discret, non infantilisant ; tonalité de **ré mineur / fa majeur** (couleurs add9 / maj9), 60 BPM ressentis (grille 0,5 s alignée sur les coupes), thème « MILES » de 5 notes **A–C–F–E–D**.")
    L.append("- **Régénération** : `python v3\\audio.py --out E:\\MILES-film-v3\\audio` (depuis `tools\\intro-film`).")
    L.append("")
    L.append("### 1. Structure par séquence")
    L.append("")
    L.append("| # | Temps (s) | Plans | Séquence | Intention | Éléments musicaux & sound design | Harmonie |")
    L.append("|---|---|---|---|---|---|---|")
    for c in CUES:
        L.append(
            f"| {c['n']} | {c['t0']:.1f}–{c['t1']:.1f} | {c['plans']} | {c['label']} | {c['intention']} | {c['elements']} | {c['harmony']} |"
        )
    L.append("")
    L.append("### 2. Repères sonores (hit points) et raccords aux coupes")
    L.append("")
    L.append("| Temps (s) | Événement |")
    L.append("|---|---|")
    for t, ev in HIT_POINTS:
        ts = f"{t:.2f}" if isinstance(t, float) else str(t)
        L.append(f"| {ts} | {ev} |")
    L.append("")
    L.append("Toutes les coupes (3,0 / 5,5 / 8,0 / 13,0 / 15,5 / 18,5 / 21,5 / 24,5 / 27,5 / 32,0 s) tombent sur la grille de 0,5 s ; les transitions sont assurées par des nappes qui se chevauchent (attaque/retombée 0,7–2,2 s), des souffles en fondu croisé et la réverbe commune : aucun clic de coupe, aucun silence.")
    L.append("")
    L.append("### 3. Chaîne de mixage et mastering")
    L.append("")
    L.append("- Instruments : nappes additives (3 voix désaccordées/note, filtre passe-bas 2e ordre, 12 accords), sub sinusoïdal adouci, piano feutré additif (partiels inharmoniques + talon filtré), cordes pincées feutrées, cloches de verre FM, halo de verre, bruit filtré (air, vent, risers, shimmer), tics organiques, battements de cœur sub glissants.")
    L.append("- Réverbération : convolution FFT avec réponse impulsionnelle synthétique stéréo (T60 ≈ 2,9 s, pré-délai 28 ms, amortissement 3,9 kHz, premières réflexions), envois : nappes 0,55 · piano 0,55 · cloches 0,75 · pulsation/FX 0,25 · sub 0.")
    L.append("- Équilibre des stems (gain avant mixage) : " + " · ".join(f"{k} ×{v:.2f}" for k, v in STEM_GAINS.items()) + f" ; retour de réverbe ×{WET_GAIN:.2f} (≈ −8 dB sous le bus sec).")
    L.append(f"- Bus maître : coupe-bas 25 Hz (2e ordre), shelf aigu +{MASTER_AIR_SHELF_DB:.1f} dB à {MASTER_AIR_SHELF_HZ / 1000:.1f} kHz, fondu d'entrée 20 ms, fondu de sortie en cosinus surélevé de {FADE_OUT_START_S:.1f} s à 32,0 s, normalisation vers **{TARGET_LUFS:.1f} LUFS** (BS.1770-4) avec limiteur stéréo à prélecture (5 ms) plafonné à {MASTER_CEILING_DBFS:.2f} dBFS, quantification PCM 24 bits.")
    L.append("- Aucun traitement dynamique « loudness war » : pas de compression multibande, pas de saturation dure, pas d'élargisseur ; la dynamique narrative est conservée.")
    L.append("")
    L.append("### 4. Mesures du master (re-mesurées sur le WAV écrit)")
    L.append("")
    L.append("| Mesure | Valeur |")
    L.append("|---|---|")
    L.append(f"| Durée | {analysis['duration_s']:.6f} s ({analysis['frames']} échantillons, {analysis['channels']} canaux) |")
    L.append(f"| Format | WAV PCM 24 bits, 48 000 Hz, stéréo |")
    L.append(f"| Échantillons non finis (NaN/Inf) | {0 if analysis['finite'] else 'OUI — ÉCHEC'} |")
    L.append(f"| Pic d'échantillon | {analysis['peak_dbfs']:.2f} dBFS (plafond exigé ≤ {PEAK_CEILING_DBFS:.1f} dBFS) |")
    L.append(f"| RMS global | {analysis['rms_dbfs']:.2f} dBFS (facteur de crête {analysis['crest_db']:.1f} dB) |")
    L.append(f"| Loudness intégrée (BS.1770-4, mesure maison) | {analysis['integrated_lufs_bs1770']:.2f} LUFS (cible ≈ {TARGET_LUFS:.1f}) |")
    if "ffmpeg_ebur128" in analysis and analysis["ffmpeg_ebur128"] and "integrated_lufs" in analysis["ffmpeg_ebur128"]:
        e = analysis["ffmpeg_ebur128"]
        tp = e.get("true_peak_dbfs")
        L.append(f"| Contrôle croisé ffmpeg ebur128 | I = {e.get('integrated_lufs')} LUFS, LRA = {e.get('lra_lu')} LU, true peak = {tp} dBFS |")
    L.append(f"| Fenêtre 0,5 s la plus basse (hors fondu final, ≤ 31 s) | {analysis['min_halfsec_rms_dbfs_upto_31s']:.2f} dBFS à {analysis['min_halfsec_rms_at_s']:.1f} s |")
    L.append(f"| Fenêtres 0,5 s < −50 dBFS (sur tout le film) | {analysis['silent_windows_below_-50dBFS']} (plus longue plage consécutive : {analysis['longest_below_-50dBFS_s']:.1f} s) |")
    L.append(f"| Fin de fichier | dernier échantillon = {analysis['last_sample_abs']:.2e} ; RMS des 250 derniers ms = {analysis['last_250ms_rms_dbfs']:.2f} dBFS ; démarrage = {analysis['first_sample_abs']:.2e} |")
    L.append(f"| Corrélation L/R · énergie side/mid | {analysis['lr_correlation']:.2f} · {analysis['side_mid_db']:+.1f} dB (largeur maîtrisée, compatible mono) |")
    if report and "stems_rms_dbfs" in report:
        st = report["stems_rms_dbfs"]
        L.append("| RMS des stems équilibrés avant mastering (dBFS) | " + " · ".join(f"{k} {v:.1f}" for k, v in st.items()) + f" · retour de réverbe {report.get('wet_rms_dbfs', float('nan')):.1f} |")
        L.append(f"| Gain de normalisation · réduction max du limiteur | {report.get('gain_db', 0.0):+.2f} dB · {report.get('limiter_gr_db', 0.0):.2f} dB |")
    L.append("")
    L.append("#### Niveau par plan")
    L.append("")
    L.append("| Plan | Titre | Temps (s) | RMS (dBFS) | Pic (dBFS) | Loudness (LUFS) |")
    L.append("|---|---|---|---|---|---|")
    for p in analysis["per_shot"]:
        L.append(
            f"| {p['id']} | {p['title']} | {p['start_s']:.1f}–{p['end_s']:.1f} | {p['rms_dbfs']:.1f} | {p['peak_dbfs']:.1f} | {p.get('integrated_lufs_bs1770', float('nan')):.1f} |"
        )
    L.append("")
    L.append("### 5. Limites et notes")
    L.append("")
    L.append("- Synthèse **100 % procédurale** : pas d'instruments réels échantillonnés ; le piano feutré, les cordes/nappes et les cloches sont des modèles additifs/FM, avec un rendu « synthétique organique » assumé, pas une maquette acoustique.")
    L.append("- Mastering **non certifié** : la loudness est calculée selon BS.1770-4 maison et recoupée avec `ffmpeg ebur128` ; ce n'est pas un rapport de studio certifié (pas de mesure true-peak sur matériel dédié, pas de contrôle sur enceintes).")
    L.append("- Écoute subjective non réalisée par un ingénieur du son : les choix de niveaux reposent sur les mesures (LUFS/RMS/pic par plan et par stem) et doivent être validés à l'écoute casque/enceintes avant mastering définitif.")
    L.append("- MP3/AAC : légère latence/remplissage d'encodeur (le MP3 peut annoncer ~32,0–32,1 s selon le lecteur) ; **le WAV maître est la référence exacte 32,000 s**. Utiliser le WAV pour le muxage final du film.")
    L.append("- Aucun échantillon externe, aucune banque de sons, aucune ressource réseau ; aucun lien avec les morceaux existants du site (`public/assets/audio/`) dont seuls la tonalité et l'esprit (Lueur : la m/Fa/Do/Sol ; Nuit douce : rém/Si♭/Fa/Do) ont été pris en compte.")
    L.append("")
    dest = str(out_dir) if out_dir is not None else "E:\\MILES-film-v3\\audio"
    L.append(f"### 6. Fichiers livrés dans `{dest}`")
    L.append("")
    L.append("- `miles_v3_audio_master.wav` — master 24 bits / 48 kHz / stéréo / 32,000 s")
    L.append("- `miles_v3_audio_master.mp3` — MP3 CBR 320 kb/s (si ffmpeg disponible)")
    L.append("- `miles_v3_audio_master.m4a` — AAC-LC 320 kb/s (si ffmpeg disponible)")
    L.append("- `CUE_SHEET.md` — ce document")
    L.append("- `miles_v3_audio_report.json` — mesures, empreintes SHA-256, niveaux par plan et par stem")
    L.append("")
    L.append("Script source : `tools/intro-film/v3/audio.py` · test : `tools/intro-film/v3/test_audio.py`.")
    L.append("")
    return "\n".join(L)


# ─────────────────────────────────────────────────────────────────────────────
# Encodage & rapport
# ─────────────────────────────────────────────────────────────────────────────
def encode_derivatives(wav_path: Path, out_dir: Path) -> dict:
    ffmpeg = shutil.which("ffmpeg")
    result: dict = {"ffmpeg": ffmpeg or "absent"}
    if not ffmpeg:
        result["status"] = "ffmpeg absent — WAV seul"
        return result
    # Vérifier les encodeurs
    try:
        enc = subprocess.run([ffmpeg, "-hide_banner", "-encoders"], capture_output=True, text=True,
                             encoding="utf-8", errors="replace", timeout=30)
        enc_txt = enc.stdout or ""
    except Exception as exc:  # pragma: no cover
        result["status"] = f"ffmpeg inutilisable : {exc}"
        return result
    jobs = []
    if "libmp3lame" in enc_txt:
        jobs.append((MASTER_MP3, [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(wav_path),
            "-vn", "-map_metadata", "-1", "-codec:a", "libmp3lame", "-b:a", "320k",
            "-ar", str(SR), "-ac", "2", str(out_dir / MASTER_MP3),
        ]))
    else:
        result["mp3"] = "encodeur libmp3lame absent"
    if " aac " in enc_txt:
        jobs.append((MASTER_M4A, [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(wav_path),
            "-vn", "-map_metadata", "-1", "-codec:a", "aac", "-b:a", "320k",
            "-ar", str(SR), "-ac", "2", "-movflags", "+faststart", "-f", "ipod",
            str(out_dir / MASTER_M4A),
        ]))
    else:
        result["m4a"] = "encodeur aac absent"
    for name, cmd in jobs:
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                                  errors="replace", timeout=180)
            result[name] = {"ok": proc.returncode == 0 and (out_dir / name).exists(),
                            "returncode": proc.returncode, "stderr": (proc.stderr or "").strip()[:300]}
        except Exception as exc:  # pragma: no cover
            result[name] = {"ok": False, "error": str(exc)}
    return result


def attach_encodings(report: dict, out_dir: Path) -> None:
    files: dict = report.setdefault("files", {})
    for name in (MASTER_MP3, MASTER_M4A):
        p = out_dir / name
        if p.exists() and p.stat().st_size > 0:
            files[name] = {
                "bytes": p.stat().st_size,
                "sha256": sha256_file(p),
                "ffprobe": ffprobe_info(p),
            }


# ─────────────────────────────────────────────────────────────────────────────
# Vérification (auto-tests sur le WAV écrit)
# ─────────────────────────────────────────────────────────────────────────────
def verify_wav(wav_path: Path, shots: Sequence[dict],
               target_lufs: float = TARGET_LUFS,
               lufs_tolerance: float = 0.6,
               peak_ceiling: float = PEAK_CEILING_DBFS) -> tuple[bool, list[str], dict]:
    """Relit le WAV et contrôle durée, format, NaN, pic, LUFS, silences, fin propre.

    Renvoie (ok, échecs, analyse).
    """
    failures: list[str] = []
    try:
        x, sr, sw, ch, nf = read_wav(wav_path)
    except Exception as exc:
        return False, [f"lecture WAV impossible : {exc}"], {}
    if sr != SR:
        failures.append(f"fréquence {sr} Hz ≠ {SR}")
    if sw != 3:
        failures.append(f"profondeur {sw * 8} bits ≠ 24")
    if ch != 2:
        failures.append(f"canaux {ch} ≠ 2")
    if nf != N_SAMPLES:
        failures.append(f"échantillons {nf} ≠ {N_SAMPLES} (durée {nf / sr:.6f} s)")
    a = analyze_audio(x, sr, shots)
    if not a["finite"]:
        failures.append("échantillons NaN/Inf détectés")
    if a["peak_dbfs"] > peak_ceiling + 1e-6:
        failures.append(f"pic {a['peak_dbfs']:.3f} dBFS > {peak_ceiling:.2f} dBFS")
    if abs(a["integrated_lufs_bs1770"] - target_lufs) > lufs_tolerance:
        failures.append(f"LUFS {a['integrated_lufs_bs1770']:.2f} hors cible {target_lufs:.1f} ± {lufs_tolerance}")
    if a["min_halfsec_rms_dbfs_upto_31s"] < -50.0:
        failures.append(f"fenêtre 0,5 s quasi silencieuse : {a['min_halfsec_rms_dbfs_upto_31s']:.2f} dBFS")
    if a["last_sample_abs"] > 1e-6:
        failures.append(f"dernier échantillon non nul ({a['last_sample_abs']:.2e})")
    if a["first_sample_abs"] > 1e-6:
        failures.append(f"premier échantillon non nul ({a['first_sample_abs']:.2e})")
    if a["longest_below_-50dBFS_s"] > 1.2:
        failures.append(f"silence de {a['longest_below_-50dBFS_s']:.1f} s (> 1,2 s)")
    a["duration_ok"] = nf == N_SAMPLES and sr == SR
    return len(failures) == 0, failures, a


# ─────────────────────────────────────────────────────────────────────────────
# Programme principal
# ─────────────────────────────────────────────────────────────────────────────
def generate(out_dir: Path, encode: bool = True, keep_only_wav: bool = False,
             verbose: bool = True) -> int:
    t_start = time.time()
    out_dir.mkdir(parents=True, exist_ok=True)
    shots = load_shots()

    if verbose:
        print(f"[audio] MILES v3 — synthèse de la bande-son (graine {SEED}, {SR} Hz, {DURATION_S:.3f} s)")
    sc = Score()
    compose(sc)
    if verbose:
        print(f"[audio] stems synthétisés en {time.time() - t_start:.1f} s")
    mres = mix_and_master(sc, verbose=verbose)

    wav_path = out_dir / MASTER_WAV
    write_wav_24(wav_path, mres.audio)

    ok, failures, analysis = verify_wav(wav_path, shots)
    analysis["ffmpeg_ebur128"] = ffmpeg_ebur128(wav_path)

    encoding = {"status": "désactivé (--no-encode)"} if not encode else encode_derivatives(wav_path, out_dir)

    report: dict = {
        "title": "MILES v3 — L'idée prend corps : bande-son originale",
        "script": "tools/intro-film/v3/audio.py",
        "script_version": SCRIPT_VERSION,
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "100 % procédurale (numpy/scipy) — aucun échantillon externe, aucune voix, aucun humain",
        "seed": SEED,
        "sample_rate": SR,
        "channels": 2,
        "bit_depth": 24,
        "frames": N_SAMPLES,
        "duration_s": DURATION_S,
        "target_lufs": TARGET_LUFS,
        "peak_ceiling_dbfs": PEAK_CEILING_DBFS,
        "master_ceiling_dbfs": MASTER_CEILING_DBFS,
        "fade_out_start_s": FADE_OUT_START_S,
        "tempo_feel_bpm": 60,
        "key": "ré mineur / fa majeur (add9, maj9)",
        "theme_motif_midi": {"name": "MILES", "notes": ["A4", "C5", "F5", "E5", "D5"], "midi": [69, 72, 77, 76, 74]},
        "mastering": {
            "lufs_before_normalisation": round(mres.lufs_before, 3),
            "gain_db": round(mres.gain_db, 3),
            "limiter_gr_db": round(mres.limiter_gr_db, 3),
            "lufs_after": round(mres.lufs_after, 3),
            "stem_gains": STEM_GAINS,
            "wet_gain": WET_GAIN,
            "reverb_sends": REVERB_SENDS,
            "air_shelf_db": MASTER_AIR_SHELF_DB,
            "air_shelf_hz": MASTER_AIR_SHELF_HZ,
        },
        "stems_rms_dbfs": {k: round(v, 2) for k, v in mres.stem_rms_db.items()},
        "wet_rms_dbfs": round(mres.wet_rms_db, 2),
        "checks": {"ok": bool(ok), "failures": failures},
        "measurements": analysis,
        "shots": shots,
        "cues": CUES,
        "hit_points": [{"t": t if isinstance(t, float) else str(t), "event": ev} for t, ev in HIT_POINTS],
        "regenerate_command": "python v3\\audio.py --out E:\\MILES-film-v3\\audio",
        "encodings": encoding,
        "files": {
            MASTER_WAV: {"bytes": wav_path.stat().st_size, "sha256": sha256_file(wav_path)},
        },
        "limitations": [
            "Synthèse procédurale (pas d'instruments réels échantillonnés) : rendu organique synthétique assumé.",
            "Mastering non certifié : LUFS BS.1770-4 maison + recoupement ffmpeg ebur128 ; pas de validation en studio ni d'écoute ingénieur.",
            "Les dérivés MP3/AAC peuvent décaler très légèrement la durée affichée (remplissage d'encodeur) ; le WAV maître fait exactement 32,000 s.",
        ],
    }
    attach_encodings(report, out_dir)

    # Rapport JSON, puis cue sheet (qui cite quelques chiffres du rapport)
    report_path = out_dir / REPORT_JSON
    report_for_cues = dict(report)
    report_for_cues["stems_rms_dbfs"] = report["stems_rms_dbfs"]
    report_for_cues["gain_db"] = report["mastering"]["gain_db"]
    report_for_cues["limiter_gr_db"] = report["mastering"]["limiter_gr_db"]
    cue_text = render_cue_sheet(shots, analysis, report_for_cues, out_dir)
    (out_dir / CUE_SHEET_MD).write_text(cue_text, encoding="utf-8")
    # Ajouter les empreintes du cue sheet / rapport au JSON
    report["files"][CUE_SHEET_MD] = {
        "bytes": (out_dir / CUE_SHEET_MD).stat().st_size,
        "sha256": sha256_file(out_dir / CUE_SHEET_MD),
    }
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    elapsed = time.time() - t_start
    if verbose:
        print(f"[audio] WAV maître : {wav_path} ({wav_path.stat().st_size / 1e6:.1f} Mo)")
        print(f"[audio] Durée : {analysis['duration_s']:.6f} s — {analysis['frames']} éch. — {analysis['channels']} canaux")
        print(f"[audio] Pic : {analysis['peak_dbfs']:.2f} dBFS · RMS : {analysis['rms_dbfs']:.2f} dBFS "
              f"· LUFS (maison) : {analysis['integrated_lufs_bs1770']:.2f}")
        ff = analysis.get("ffmpeg_ebur128")
        if ff and "integrated_lufs" in ff:
            print(f"[audio] ffmpeg ebur128 : I={ff.get('integrated_lufs')} LUFS, LRA={ff.get('lra_lu')} LU, "
                  f"true peak={ff.get('true_peak_dbfs')} dBFS")
        print(f"[audio] Fenêtre 0,5 s la plus basse (≤31 s) : {analysis['min_halfsec_rms_dbfs_upto_31s']:.2f} dBFS à "
              f"{analysis['min_halfsec_rms_at_s']:.1f} s · silence max < −50 dBFS : {analysis['longest_below_-50dBFS_s']:.1f} s")
        print(f"[audio] Vérification : {'OK' if ok else 'ÉCHEC — ' + '; '.join(failures)}")
        if encode:
            for nm in (MASTER_MP3, MASTER_M4A):
                p = out_dir / nm
                if p.exists():
                    print(f"[audio] {nm} : {p.stat().st_size / 1e6:.1f} Mo")
        print(f"[audio] Sorties dans {out_dir} — terminé en {elapsed:.1f} s")
    return 0 if ok else 2


def verify_only(out_dir: Path) -> int:
    wav_path = out_dir / MASTER_WAV
    if not wav_path.exists():
        print(f"[audio] {wav_path} introuvable — lancez d'abord la génération.")
        return 1
    shots = load_shots()
    ok, failures, a = verify_wav(wav_path, shots)
    ff = ffmpeg_ebur128(wav_path)
    print(f"[verify] WAV : {wav_path}")
    print(f"[verify] {a['frames']} échantillons · {a['duration_s']:.6f} s · pic {a['peak_dbfs']:.2f} dBFS "
          f"· RMS {a['rms_dbfs']:.2f} dBFS · LUFS {a['integrated_lufs_bs1770']:.2f}")
    if ff and "integrated_lufs" in ff:
        print(f"[verify] ffmpeg ebur128 : I={ff.get('integrated_lufs')} LUFS, true peak={ff.get('true_peak_dbfs')} dBFS")
    print(f"[verify] {'OK' if ok else 'ÉCHEC : ' + '; '.join(failures)}")
    # Vérifie aussi que le rapport JSON correspond
    rp = out_dir / REPORT_JSON
    if rp.exists():
        try:
            rep = json.loads(rp.read_text(encoding="utf-8"))
            sha = sha256_file(wav_path)
            same = rep.get("files", {}).get(MASTER_WAV, {}).get("sha256") == sha
            print(f"[verify] Rapport JSON : {'cohérent (SHA-256 identique)' if same else 'SHA-256 différent ou absent'}")
            if not same:
                ok = False
        except Exception as exc:
            print(f"[verify] Rapport JSON illisible : {exc}")
            ok = False
    return 0 if ok else 2


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="MILES v3 — synthèse de la bande-son originale 32,0 s (48 kHz, stéréo, WAV 24 bits).",
    )
    parser.add_argument("--out", default=str(DEFAULT_OUT), help=f"dossier de sortie (défaut : {DEFAULT_OUT})")
    parser.add_argument("--no-encode", action="store_true", help="ne pas produire MP3/AAC (WAV seulement)")
    parser.add_argument("--verify-only", action="store_true", help="relire et vérifier le WAV déjà généré, sans re-synthétiser")
    parser.add_argument("--quiet", action="store_true", help="sortie console minimale")
    args = parser.parse_args(argv)
    out_dir = Path(args.out)
    if args.verify_only:
        return verify_only(out_dir)
    return generate(out_dir, encode=not args.no_encode, verbose=not args.quiet)


if __name__ == "__main__":
    raise SystemExit(main())
