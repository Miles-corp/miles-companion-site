"""Génère quatre pistes originales libres de droits pour le site MILES.

Synthèse 100 % NumPy/SciPy (aucun sample, aucun SoundFont, aucune licence
tierce). Aube, Sillage et Éclat partagent le même tempo (90 BPM) et la même
grille d'accords (La m - Fa - Do - Sol) pour des transitions calées sur les
mêmes accords ; Nuit douce est réservée à /soutenir.

Usage : python scripts/generate-original-tracks.py
"""
from __future__ import annotations

import subprocess
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "audio"
RNG = np.random.default_rng(20261222)

NOTES = {
    "C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6,
    "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11,
}


def mtof(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69.0) / 12.0)


def midi(name: str) -> int:
    # ex. "A3", "C#4"
    octave = int(name[-1])
    pitch = name[:-1]
    return 12 * (octave + 1) + NOTES[pitch]


def adsr(n: int, attack: float, decay: float, sustain: float, release: float) -> np.ndarray:
    a = max(1, int(attack * SR))
    d = max(1, int(decay * SR))
    r = max(1, int(release * SR))
    env = np.full(n, sustain, dtype=np.float32)
    if a < n:
        env[:a] = np.linspace(0.0, 1.0, a, dtype=np.float32)
    if a + d < n:
        env[a:a + d] = np.linspace(1.0, sustain, d, dtype=np.float32)
    if r < n:
        env[-r:] *= np.linspace(1.0, 0.0, r, dtype=np.float32)
    return env


def lowpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, min(cutoff, SR * 0.45), "lowpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def highpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, max(20.0, cutoff), "highpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def add(buf: np.ndarray, start: float, audio: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    i0 = max(0, int(round(start * SR)))
    if i0 >= len(buf):
        return
    n = min(len(audio), len(buf) - i0)
    if n <= 0:
        return
    left = np.sqrt((1.0 - pan) * 0.5)
    right = np.sqrt((1.0 + pan) * 0.5)
    buf[i0:i0 + n, 0] += audio[:n] * gain * left
    buf[i0:i0 + n, 1] += audio[:n] * gain * right


def pad_note(freq: float, duration: float, brightness: float = 1.0) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env = adsr(n, min(0.7, duration * 0.25), 0.5, 0.82, min(1.2, duration * 0.35))
    sig = np.zeros(n, dtype=np.float32)
    for detune, level in ((0.996, 0.45), (1.0, 0.65), (1.004, 0.45)):
        f = freq * detune
        sig += level * np.sin(2 * np.pi * f * t)
        sig += 0.16 * brightness * np.sin(2 * np.pi * 2 * f * t + 0.4)
        sig += 0.07 * brightness * np.sin(2 * np.pi * 3 * f * t + 1.1)
    sig *= env
    return lowpass(sig, 900.0 + 1700.0 * brightness)


def piano_note(freq: float, duration: float, bright: float = 1.0) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env = np.exp(-t * (2.4 + 1.6 / max(duration, 0.4))) * (1.0 - np.exp(-t * 80.0))
    sig = np.zeros(n, dtype=np.float32)
    for k, level in ((1, 1.0), (2, 0.34 * bright), (3, 0.16 * bright), (4, 0.08 * bright), (5, 0.04 * bright)):
        sig += level * np.sin(2 * np.pi * freq * k * t + k * 0.3)
    sig *= env
    # légère désynchronisation stéréo plus loin via pan
    return sig.astype(np.float32)


def pluck_note(freq: float, duration: float) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env = np.exp(-t * 5.5) * (1.0 - np.exp(-t * 120.0))
    sig = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * 2 * freq * t) + 0.12 * np.sin(2 * np.pi * 3 * freq * t)
    return (sig * env).astype(np.float32)


def bass_note(freq: float, duration: float) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env = adsr(n, 0.015, 0.18, 0.78, 0.12)
    sig = np.sin(2 * np.pi * freq * t) + 0.28 * np.sin(2 * np.pi * 2 * freq * t) + 0.10 * np.sin(2 * np.pi * 3 * freq * t)
    return lowpass((sig * env).astype(np.float32), 420.0)


def kick(strength: float = 1.0) -> np.ndarray:
    n = int(0.36 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    freq = 46.0 + 88.0 * np.exp(-t * 28.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 10.5) * (1.0 - np.exp(-t * 400.0))
    return (np.sin(phase) * env * strength).astype(np.float32)


def snare(strength: float = 1.0) -> np.ndarray:
    n = int(0.24 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = RNG.standard_normal(n).astype(np.float32)
    noise = highpass(noise, 1400.0)
    env = np.exp(-t * 20.0)
    tone = np.sin(2 * np.pi * 185.0 * t) * np.exp(-t * 28.0) * 0.35
    return ((noise * 0.65 + tone) * env * strength).astype(np.float32)


def hat(strength: float = 1.0, open_hat: bool = False) -> np.ndarray:
    dur = 0.22 if open_hat else 0.075
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = highpass(RNG.standard_normal(n).astype(np.float32), 7000.0)
    env = np.exp(-t * (18.0 if open_hat else 70.0))
    return (noise * env * 0.35 * strength).astype(np.float32)


def shaker(strength: float = 1.0) -> np.ndarray:
    n = int(0.11 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = highpass(RNG.standard_normal(n).astype(np.float32), 4200.0)
    env = np.sin(np.pi * np.clip(t / 0.11, 0, 1)) ** 2
    return (noise * env * 0.22 * strength).astype(np.float32)


def reverb(x: np.ndarray, mix: float = 0.22, decay: float = 2.2) -> np.ndarray:
    n = int(decay * SR)
    t = np.arange(n, dtype=np.float32) / SR
    ir = RNG.standard_normal((n, 2)).astype(np.float32)
    ir *= np.exp(-t * (5.5 / decay))[:, None]
    ir = lowpass(ir, 4200.0)
    ir /= np.sqrt(np.sum(ir ** 2, axis=0, keepdims=True)) + 1e-9
    wet = np.zeros_like(x)
    for ch in range(2):
        wet[:, ch] = signal.fftconvolve(x[:, ch], ir[:, ch], mode="full")[: len(x)]
    return x + wet * mix


def normalize(x: np.ndarray, peak: float = 0.88) -> np.ndarray:
    x = x - x.mean(axis=0, keepdims=True)
    p = float(np.max(np.abs(x))) or 1.0
    x = x / p * peak
    return np.tanh(x * 1.1) / np.tanh(1.1) * 0.92


def render_track(
    name: str,
    title: str,
    bpm: float,
    progression: list[list[str]],
    duration: float,
    mood: str,
) -> None:
    beat = 60.0 / bpm
    bar = beat * 4
    n = int(duration * SR)
    buf = np.zeros((n, 2), dtype=np.float32)
    pad_bus = np.zeros((n, 2), dtype=np.float32)
    keys_bus = np.zeros((n, 2), dtype=np.float32)
    bass_bus = np.zeros((n, 2), dtype=np.float32)
    drum_bus = np.zeros((n, 2), dtype=np.float32)
    lead_bus = np.zeros((n, 2), dtype=np.float32)

    bars_total = int(duration / bar) + 1
    scale = {
        "aube": ["A3", "C4", "D4", "E4", "G4", "A4", "C5", "E5"],
        "sillage": ["C4", "D4", "E4", "G4", "A4", "C5", "D5", "E5"],
        "eclat": ["F4", "G4", "A4", "C5", "D5", "F5", "G5", "A5"],
        "nuit": ["D4", "F4", "G4", "A4", "C5", "D5", "F5", "A5"],
    }[mood]

    for bar_i in range(bars_total):
        t_bar = bar_i * bar
        if t_bar >= duration:
            break
        chord = progression[bar_i % len(progression)]
        root = midi(chord[0])
        chord_midis = [midi(x) for x in chord]

        # Nappe : accord tenu, léger chevauchement
        if mood == "nuit":
            for i, m in enumerate(chord_midis):
                add(pad_bus, t_bar, pad_note(mtof(m), bar * 1.08, 0.65), 0.18, -0.25 + 0.25 * i)
        else:
            for i, m in enumerate(chord_midis):
                add(pad_bus, t_bar, pad_note(mtof(m), bar * 1.02, 0.9), 0.14, -0.3 + 0.3 * i)

        # Basse
        if mood != "nuit":
            add(bass_bus, t_bar, bass_note(mtof(root - 24), beat * 1.7), 0.42)
            add(bass_bus, t_bar + beat * 2, bass_note(mtof(root - 24), beat * 1.2), 0.34)
            if mood == "eclat":
                add(bass_bus, t_bar + beat * 3.5, bass_note(mtof(root - 24), beat * 0.45), 0.24)
        else:
            add(bass_bus, t_bar, bass_note(mtof(root - 24), bar * 0.9), 0.28)

        # Piano / arpèges
        pattern = [0, 2, 1, 2, 0, 2, 1, 2] if mood != "nuit" else [0, None, 2, None, 1, None, 2, None]
        step = beat * 0.5
        for step_i, chord_idx in enumerate(pattern):
            if chord_idx is None:
                continue
            m = chord_midis[chord_idx % len(chord_midis)] + (12 if (step_i % 4 == 2 and mood != "nuit") else 0)
            t0 = t_bar + step_i * step
            if mood == "nuit":
                if step_i in (0, 4):
                    add(keys_bus, t0, piano_note(mtof(m), beat * 2.2, 0.75), 0.34, -0.15)
                continue
            vel = 0.24 if step_i % 2 == 0 else 0.17
            add(keys_bus, t0, piano_note(mtof(m), beat * 1.35, 0.95), vel, -0.18 if step_i % 2 else 0.18)

        # Motif lead discret (une note par temps fort, parfois)
        if mood in ("sillage", "eclat", "aube") and bar_i % 2 == 0:
            note = midi(scale[(bar_i // 2) % len(scale)])
            add(lead_bus, t_bar, pluck_note(mtof(note), beat * 2.0), 0.11, 0.25)
            add(lead_bus, t_bar + beat * 2.5, pluck_note(mtof(note + 7), beat * 1.4), 0.07, -0.25)

        # Batterie
        if mood == "nuit":
            if bar_i % 2 == 0:
                add(drum_bus, t_bar, kick(0.55), 0.25)
            continue
        if mood == "aube":
            add(drum_bus, t_bar, kick(0.9), 0.42)
            add(drum_bus, t_bar + beat * 2.5, kick(0.65), 0.3)
            add(drum_bus, t_bar + beat, snare(0.7), 0.25)
            add(drum_bus, t_bar + beat * 3, snare(0.7), 0.25)
            for h in range(8):
                add(drum_bus, t_bar + h * step, hat(0.6 if h % 2 else 0.4), 0.22, 0.2 if h % 2 else -0.2)
        elif mood == "sillage":
            add(drum_bus, t_bar, kick(1.0), 0.46)
            add(drum_bus, t_bar + beat * 1.75, kick(0.7), 0.32)
            add(drum_bus, t_bar + beat * 2.5, kick(0.8), 0.36)
            add(drum_bus, t_bar + beat, snare(0.85), 0.3)
            add(drum_bus, t_bar + beat * 3, snare(0.85), 0.3)
            for h in range(8):
                add(drum_bus, t_bar + h * step, hat(0.65 if h % 2 else 0.42), 0.22, 0.18 if h % 2 else -0.18)
            for h in range(4):
                add(drum_bus, t_bar + h * beat + step, shaker(0.7), 0.18, 0.3)
        elif mood == "eclat":
            for k in range(4):
                add(drum_bus, t_bar + k * beat, kick(1.0 if k % 2 == 0 else 0.8), 0.46)
            add(drum_bus, t_bar + beat, snare(0.95), 0.32)
            add(drum_bus, t_bar + beat * 3, snare(0.95), 0.32)
            for h in range(16):
                add(drum_bus, t_bar + h * beat * 0.25, hat(0.55 if h % 4 else 0.38, open_hat=(h % 8 == 6)), 0.2, 0.25 if h % 2 else -0.25)
            for h in range(8):
                add(drum_bus, t_bar + h * step, shaker(0.8), 0.16, 0.3)

    # Traitement : filtres, reverb, niveau
    pad_bus = lowpass(pad_bus, 2400.0)
    keys_bus = lowpass(keys_bus, 5200.0)
    lead_bus = lowpass(lead_bus, 3600.0)
    drum_bus = highpass(drum_bus, 32.0)
    mix = pad_bus * 1.0 + keys_bus * 1.0 + bass_bus * 1.0 + drum_bus * 0.9 + lead_bus * 0.9
    mix = reverb(mix, mix=0.26 if mood == "nuit" else 0.18, decay=2.6 if mood == "nuit" else 1.8)
    mix = highpass(mix, 24.0)
    # fondus
    fi = int(1.5 * SR)
    fo = int(3.0 * SR)
    mix[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    mix[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
    mix = normalize(mix)

    wav_path = OUT_DIR / f".{name}.wav"
    pcm = (np.clip(mix, -1, 1) * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    mp3_path = OUT_DIR / f"{name}.mp3"
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(wav_path),
            "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", "160k",
            "-metadata", f"title={title}",
            "-metadata", "artist=Milescorp",
            "-metadata", "album=MILES — pistes originales",
            str(mp3_path),
        ],
        check=True,
    )
    wav_path.unlink(missing_ok=True)
    print(f"{name}: {duration:.0f}s, {mp3_path.stat().st_size / 1e6:.2f} Mo")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    common = [["A3", "C4", "E4"], ["F3", "A3", "C4"], ["C4", "E4", "G4"], ["G3", "B3", "D4"]]
    tracks = [
        ("aube-original", "Aube", 90.0, common, 96.0, "aube"),
        ("sillage-original", "Sillage", 90.0, common, 96.0, "sillage"),
        ("eclat-original", "Éclat", 90.0, common, 96.0, "eclat"),
        ("brume-original", "Brume", 90.0, common, 96.0, "nuit"),
        ("courant-original", "Courant", 90.0, common, 96.0, "sillage"),
        ("lueur-original", "Lueur", 90.0, common, 96.0, "eclat"),
        ("echo-original", "Écho", 90.0, common, 96.0, "aube"),
        (
            "nuit-douce-original", "Nuit douce", 72.0,
            [["D4", "F4", "A4"], ["A#3", "D4", "F4"], ["F3", "A3", "C4"], ["C4", "E4", "G4"]],
            88.0, "nuit",
        ),
    ]
    for name, title, bpm, prog, dur, mood in tracks:
        render_track(name, title, bpm, prog, dur, mood)


if __name__ == "__main__":
    main()
