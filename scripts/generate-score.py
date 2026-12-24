"""
Génère la bande-son originale de la page publique MILES (piste continue,
276 s, 80 BPM, 92 mesures) : piano, cordes, cuivres, chœurs, basses et
percussions rendus via FluidR3_GM.sf2 (tinysoundfont, MIT), complétés par
une batterie/sub/risers synthétisés NumPy/SciPy.

Sortie : WAV maître 44,1 kHz stéréo temporaire, puis MP3 dans
public/assets/audio/miles-score.mp3 et repères miles-score.json.

Prérequis (outils de génération uniquement, pas d'exécution côté site) :
  pip install --no-deps tinysoundfont
  FluidR3_GM.sf2 (MIT, paquet Ubuntu fluid-soundfont-gm) pointé par MILES_SF2
  ou présent dans %TEMP%/opencode/tsf-test/FluidR3_GM.sf2.

Usage : python scripts/generate-score.py [--wav-only]
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
BPM = 80.0
BEAT = 60.0 / BPM
BAR = 4.0 * BEAT
TOTAL_BARS = 92
DURATION = TOTAL_BARS * BAR
N = int(round(DURATION * SR))
RNG = np.random.default_rng(20261222)

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets" / "audio"
OUT_MP3 = OUT_DIR / "miles-score.mp3"
TMP_DIR = Path(tempfile.gettempdir()) / "miles-score"
TMP_WAV = TMP_DIR / "miles-score-master.wav"

# --- localisation des outils de rendu SoundFont -----------------------------

def _find_pkg() -> Path | None:
    candidates = [
        os.environ.get("MILES_TSF_PKG"),
        Path(tempfile.gettempdir()) / "opencode" / "tsf-test" / "pkg",
    ]
    for item in candidates:
        if item and (Path(item) / "tinysoundfont").exists():
            return Path(item)
    return None


def _find_sf2() -> Path | None:
    candidates = [
        os.environ.get("MILES_SF2"),
        Path(tempfile.gettempdir()) / "opencode" / "tsf-test" / "FluidR3_GM.sf2",
        Path.home() / "tsf-probe" / "sf" / "fluid" / "usr" / "share" / "sounds" / "sf2" / "FluidR3_GM.sf2",
    ]
    for item in candidates:
        if item and Path(item).is_file():
            return Path(item)
    return None


PKG = _find_pkg()
if PKG is not None:
    sys.path.insert(0, str(PKG))
try:
    import tinysoundfont  # type: ignore
except Exception as exc:  # pragma: no cover - outil de build optionnel
    tinysoundfont = None
    _TSF_IMPORT_ERROR = exc

SF2 = _find_sf2()


def m2f(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69.0) / 12.0)


# --- partition --------------------------------------------------------------

CHORDS: dict[str, dict] = {
    "Dm(add9)": {"bass": 38, "notes": [50, 57, 62, 65, 69, 76]},
    "Dm": {"bass": 38, "notes": [50, 57, 62, 65, 69]},
    "Dm7": {"bass": 38, "notes": [50, 57, 60, 65, 69]},
    "Dm9": {"bass": 38, "notes": [50, 57, 60, 64, 65, 69]},
    "Dm/C": {"bass": 36, "notes": [50, 57, 62, 65, 69]},
    "Dm/F": {"bass": 41, "notes": [50, 57, 62, 65, 69]},
    "Bbadd9": {"bass": 34, "notes": [46, 53, 58, 62, 65, 72]},
    "Bb": {"bass": 34, "notes": [46, 53, 58, 62, 65]},
    "Bb/D": {"bass": 38, "notes": [46, 53, 58, 62, 65]},
    "Gm7": {"bass": 43, "notes": [43, 50, 55, 58, 62, 65]},
    "Gm": {"bass": 43, "notes": [43, 50, 55, 58, 62]},
    "Cadd9": {"bass": 36, "notes": [48, 55, 60, 62, 64, 67]},
    "C": {"bass": 36, "notes": [48, 55, 60, 64, 67]},
    "Csus4": {"bass": 36, "notes": [48, 55, 60, 65, 67]},
    "C/E": {"bass": 40, "notes": [48, 55, 60, 64, 67]},
    "Asus4": {"bass": 45, "notes": [45, 52, 57, 62, 64]},
    "A7sus4": {"bass": 45, "notes": [45, 52, 57, 62, 64]},
    "A7": {"bass": 45, "notes": [45, 52, 57, 61, 64]},
    "F": {"bass": 41, "notes": [41, 48, 53, 57, 60, 65]},
    "Fadd9": {"bass": 41, "notes": [41, 48, 53, 57, 60, 67]},
    "F/A": {"bass": 45, "notes": [53, 57, 60, 65, 69]},
    "Em7b5": {"bass": 40, "notes": [40, 47, 52, 55, 58, 62]},
    "Ebmaj7": {"bass": 39, "notes": [39, 46, 51, 55, 58, 62]},
    "Cm7": {"bass": 36, "notes": [36, 43, 48, 51, 55, 58]},
    "Fsus4": {"bass": 41, "notes": [41, 48, 53, 58, 60, 65]},
    "G6": {"bass": 43, "notes": [43, 50, 55, 59, 62, 64]},
    "Gadd9": {"bass": 43, "notes": [43, 50, 55, 57, 59, 62]},
    "Aadd9": {"bass": 45, "notes": [45, 52, 57, 59, 61, 64]},
    "D(add9)": {"bass": 38, "notes": [50, 57, 62, 64, 66, 69]},
    "D": {"bass": 38, "notes": [50, 57, 62, 66, 69]},
    "G": {"bass": 43, "notes": [43, 50, 55, 59, 62, 67]},
    "Bm7": {"bass": 47, "notes": [47, 54, 59, 62, 66]},
    "Gadd9": {"bass": 43, "notes": [43, 50, 55, 57, 59, 62]},
}

STEM_PROGRAMS: dict[str, dict[int, tuple[int, int, bool]]] = {
    "piano": {0: (0, 89, False)},  # synthé Warm Pad (doux) — remplace piano/harpe
    "keys": {0: (0, 4, False), 1: (0, 89, False), 2: (0, 52, False)},
    "strings": {
        0: (0, 48, False),  # String Ensemble 1
        1: (0, 49, False),  # String Ensemble 2 / Slow Strings
        2: (0, 42, False),  # Cello
        3: (0, 41, False),  # Viola
        4: (0, 40, False),  # Violin
        5: (0, 44, False),  # Tremolo Strings
        6: (0, 52, False),  # Choir Aahs
    },
    "brass": {
        0: (0, 60, False),  # French Horn
        1: (0, 61, False),  # Brass Section
        2: (0, 57, False),  # Trumpet
        3: (0, 47, False),  # Timpani
    },
    "bass": {0: (0, 33, False), 1: (0, 38, False), 2: (0, 43, False)},
    "pad": {0: (0, 89, False), 1: (0, 95, False)},
    "drums": {9: (128, 0, True)},
}

CHANNEL_VOLUME = {
    "piano": {0: 102},
    "keys": {0: 82, 1: 74, 2: 66},
    "strings": {0: 108, 1: 92, 2: 104, 3: 96, 4: 104, 5: 94, 6: 82},
    "brass": {0: 98, 1: 104, 2: 100, 3: 108},
    "bass": {0: 108, 1: 104, 2: 100},
    "pad": {0: 84, 1: 80},
    "drums": {9: 108},
}
CHANNEL_PAN = {
    "piano": {0: 60},
    "keys": {0: 74, 1: 56, 2: 64},
    "strings": {0: 64, 1: 58, 2: 72, 3: 60, 4: 52, 5: 68, 6: 64},
    "brass": {0: 60, 1: 66, 2: 72, 3: 64},
    "bass": {0: 64, 1: 64, 2: 64},
    "pad": {0: 64, 1: 64},
    "drums": {9: 64},
}


class Stem:
    def __init__(self, name: str) -> None:
        self.name = name
        self.events: list[tuple[float, int, int, int, int]] = []

    def note(self, bar: float, beat: float, dur: float, pitch: int, vel: int = 90, ch: int = 0) -> None:
        start = bar * BAR + beat * BEAT
        end = start + max(0.06, dur * BEAT)
        pitch = int(round(pitch))
        vel = int(max(1, min(127, vel)))
        if start >= DURATION:
            return
        end = min(end, DURATION - 0.01)
        self.events.append((start, 1, ch, pitch, vel))
        self.events.append((end, 0, ch, pitch, 0))

    def cc(self, time_s: float, ch: int, controller: int, value: int) -> None:
        self.events.append((time_s, 2, ch, controller, int(max(0, min(127, value)))))


def render_stem(stem: Stem, gain: float = 0.5) -> np.ndarray:
    if tinysoundfont is None or SF2 is None:
        raise RuntimeError(
            "Rendu SoundFont indisponible : installez tinysoundfont et FluidR3_GM.sf2 "
            f"(import: {globals().get('_TSF_IMPORT_ERROR')}, sf2: {SF2})"
        )
    synth = tinysoundfont.Synth(samplerate=SR, gain=gain)
    sfid = synth.sfload(str(SF2))
    programs = STEM_PROGRAMS[stem.name]
    for ch, (bank, preset, is_drums) in programs.items():
        synth.program_select(ch, sfid, bank, preset, is_drums=is_drums)
    volumes = CHANNEL_VOLUME.get(stem.name, {})
    pans = CHANNEL_PAN.get(stem.name, {})
    events = [(0.0, 2, ch, 7, volumes.get(ch, 100)) for ch in programs]
    events += [(0.0, 2, ch, 10, pans.get(ch, 64)) for ch in programs]
    events += stem.events
    events.sort(key=lambda item: (round(item[0], 6), item[1]))
    chunks: list[np.ndarray] = []
    frame = 0
    for t, kind, ch, a, b in events:
        target = int(round(t * SR))
        if target > frame:
            n = min(target, N) - frame
            if n > 0:
                buf = synth.generate(n)
                if buf:
                    chunks.append(np.frombuffer(buf, dtype=np.float32).reshape(-1, 2).copy())
                frame += n
            if frame >= N:
                break
        if kind == 1:
            synth.noteon(ch, a, b)
        elif kind == 0:
            synth.noteoff(ch, a)
        else:
            synth.control_change(ch, a, b)
    if frame < N:
        buf = synth.generate(N - frame)
        if buf:
            chunks.append(np.frombuffer(buf, dtype=np.float32).reshape(-1, 2).copy())
    audio = np.concatenate(chunks, axis=0) if chunks else np.zeros((N, 2), dtype=np.float32)
    if audio.shape[0] < N:
        pad = np.zeros((N - audio.shape[0], 2), dtype=np.float32)
        audio = np.concatenate([audio, pad], axis=0)
    return audio[:N].astype(np.float32)


def segments(label: str) -> list[tuple[str, float, float]]:
    if label == "Fsus4→F":
        return [("Fsus4", 0.0, 2.0), ("F", 2.0, 2.0)]
    if label == "A7sus4→A7":
        return [("A7sus4", 0.0, 2.0), ("A7", 2.0, 2.0)]
    if label == "Csus4→C":
        return [("Csus4", 0.0, 2.0), ("C", 2.0, 2.0)]
    return [(label, 0.0, 4.0)]


def arp_notes(chord: str) -> list[int]:
    notes = CHORDS[chord]["notes"]
    base = sorted(n for n in notes if n >= 58)
    if not base:
        base = sorted(n + 12 for n in notes)
    extended = base + [n + 12 for n in base]
    return extended[:6]


def piano_arp(piano: Stem, bar: int, chord: str, vel: int = 58, pattern: tuple[int, ...] = (0, 1, 2, 3, 2, 1, 2, 3)) -> None:
    voicing = arp_notes(chord)
    for i, idx in enumerate(pattern):
        beat = i * 0.5
        pitch = voicing[idx % len(voicing)]
        accent = 1.08 if i in (0, 4) else 0.92
        piano.note(bar, beat, 0.48, pitch, int(vel * accent), 0)


def piano_block(piano: Stem, bar: int, chord: str, start_beat: float = 0.0, dur: float = 3.8, vel: int = 60) -> None:
    notes = [n for n in CHORDS[chord]["notes"] if n >= 55][:4]
    for n in notes:
        piano.note(bar, start_beat, dur, n, vel, 0)


def strings_chord(strings: Stem, bar: int, chord: str, start_beat: float = 0.0, dur: float = 3.9,
                  ch: int = 1, vel: int = 58, octave: int = 0, voices: int = 4) -> None:
    notes = [n for n in CHORDS[chord]["notes"] if 50 <= n <= 79]
    if len(notes) < voices:
        notes = notes + [n + 12 for n in notes]
    sel = notes[:voices]
    for n in sel:
        strings.note(bar, start_beat, dur * 0.98, n + octave, vel, ch)


def strings_melody(strings: Stem, bar: int, notes: list[tuple[float, float, int]], ch: int = 4,
                   vel: int = 86, octave: int = 0) -> None:
    for beat, dur, pitch in notes:
        strings.note(bar, beat, dur * 0.96, pitch + octave, vel, ch)


def piano_melody(piano: Stem, bar: int, notes: list[tuple[float, float, int]], vel: int = 84,
                 octave: int = 0) -> None:
    for beat, dur, pitch in notes:
        piano.note(bar, beat, dur * 0.96, pitch + octave, vel, 0)


def keys_melody(keys: Stem, bar: int, notes: list[tuple[float, float, int]], ch: int = 0,
                vel: int = 70, octave: int = 12, beat_offset: float = 0.0) -> None:
    for beat, dur, pitch in notes:
        if beat + beat_offset >= 4.0:
            continue
        keys.note(bar, beat + beat_offset, dur * 0.9, pitch + octave, vel, ch)


def brass_chord(brass: Stem, bar: int, chord: str, start_beat: float = 0.0, dur: float = 3.9,
                ch: int = 0, vel: int = 66, voices: int = 3) -> None:
    notes = [n for n in CHORDS[chord]["notes"] if 45 <= n <= 72]
    if not notes:
        notes = CHORDS[chord]["notes"]
    for n in notes[:voices]:
        brass.note(bar, start_beat, dur * 0.96, n, vel, ch)


def bass_bar(bass: Stem, bar: int, chord: str, pattern: str = "8ths", vel: int = 88,
             ch: int = 0, start_beat: float = 0.0, dur: float = 4.0) -> None:
    root = CHORDS[chord]["bass"]
    if pattern == "long":
        bass.note(bar, start_beat, dur * 0.96, root, vel, ch)
        return
    if pattern == "8ths":
        pitches = [root, root, root + 7, root, root + 12, root, root + 7, root + 7]
        for i, pitch in enumerate(pitches):
            beat = start_beat + i * 0.5
            if beat >= start_beat + dur:
                break
            accent = 1.08 if i in (0, 4) else 0.9
            bass.note(bar, beat, 0.42, pitch, int(vel * accent), ch)
        return
    if pattern == "sync":
        seq = [(0.0, root, 0.7), (0.75, root, 0.5), (1.5, root + 12, 0.45), (2.0, root + 7, 0.7),
               (2.75, root, 0.5), (3.5, root + 12, 0.4)]
        for beat, pitch, d in seq:
            if beat >= dur:
                break
            bass.note(bar, start_beat + beat, d, pitch, vel, ch)
        return
    if pattern == "16ths":
        pitches = [root, root + 12, root, root + 7]
        for i in range(16):
            beat = i * 0.25
            if beat >= dur:
                break
            accent = 1.05 if i % 4 == 0 else 0.82
            bass.note(bar, beat, 0.2, pitches[i % len(pitches)], int(vel * accent), ch)


# --- motifs ---------------------------------------------------------------

M_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 69), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 77)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 69)],
    [(0.0, 0.5, 70), (0.5, 1.5, 74), (2.0, 0.5, 77), (2.5, 1.0, 79), (3.5, 0.5, 77)],
    [(0.0, 1.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 70)],
    [(0.0, 0.5, 67), (0.5, 1.5, 70), (2.0, 0.5, 74), (2.5, 1.5, 76)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 67)],
    [(0.0, 1.0, 69), (1.0, 1.0, 74), (2.0, 2.0, 76)],
    [(0.0, 1.5, 73), (1.5, 0.5, 71), (2.0, 2.0, 69)],
]

IDEES_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 69), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 77)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 67)],
    [(0.0, 0.5, 70), (0.5, 1.5, 74), (2.0, 0.5, 77), (2.5, 1.0, 79), (3.5, 0.5, 77)],
    [(0.0, 1.5, 77), (1.5, 0.5, 76), (2.0, 2.0, 72)],
    [(0.0, 0.5, 67), (0.5, 1.5, 70), (2.0, 0.5, 74), (2.5, 1.5, 76)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 69)],
    [(0.0, 0.5, 67), (0.5, 1.5, 70), (2.0, 0.5, 74), (2.5, 1.5, 76)],
    [(0.0, 1.5, 73), (1.5, 0.5, 71), (2.0, 2.0, 69)],
    [(0.0, 0.5, 69), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 77)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 67)],
    [(0.0, 0.5, 70), (0.5, 1.5, 74), (2.0, 0.5, 77), (2.5, 1.0, 79), (3.5, 0.5, 77)],
    [(0.0, 1.5, 77), (1.5, 0.5, 76), (2.0, 2.0, 72)],
    [(0.0, 0.5, 67), (0.5, 1.5, 70), (2.0, 0.5, 74), (2.5, 1.5, 76)],
    [(0.0, 1.0, 74), (1.0, 0.5, 72), (1.5, 0.5, 70), (2.0, 2.0, 70)],
    [(0.0, 0.5, 72), (0.5, 1.5, 76), (2.0, 0.5, 79), (2.5, 1.5, 76)],
    [(0.0, 1.0, 76), (1.0, 1.0, 74), (2.0, 1.0, 73), (3.0, 1.0, 69)],
]

CREATEURS_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 1.0, 65), (1.0, 1.5, 70), (2.5, 0.5, 72), (3.0, 1.0, 74)],
    [(0.0, 1.0, 72), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 69)],
    [(0.0, 1.0, 70), (1.0, 1.5, 74), (2.5, 0.5, 77), (3.0, 1.0, 74)],
    [(0.0, 1.5, 72), (1.5, 0.5, 69), (2.0, 2.0, 74)],
    [(0.0, 1.0, 67), (1.0, 1.5, 70), (2.5, 0.5, 74), (3.0, 1.0, 75)],
    [(0.0, 1.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 70)],
    [(0.0, 1.0, 72), (1.0, 1.0, 75), (2.0, 1.0, 74), (3.0, 1.0, 72)],
    [(0.0, 1.0, 70), (1.0, 1.5, 69), (2.5, 0.5, 67), (3.0, 1.0, 69)],
    [(0.0, 1.0, 74), (1.0, 1.0, 79), (2.0, 1.0, 77), (3.0, 1.0, 74)],
    [(0.0, 1.5, 75), (1.5, 0.5, 79), (2.0, 1.0, 77), (3.0, 1.0, 75)],
    [(0.0, 1.0, 74), (1.0, 1.0, 77), (2.0, 2.0, 79)],
    [(0.0, 2.0, 76), (2.0, 1.0, 73), (3.0, 1.0, 69)],
]

FILM_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 69), (0.5, 1.5, 72), (2.0, 0.5, 74), (2.5, 1.5, 76)],
    [(0.0, 1.0, 77), (1.0, 0.5, 76), (1.5, 0.5, 74), (2.0, 2.0, 72)],
    [(0.0, 0.5, 74), (0.5, 1.5, 77), (2.0, 0.5, 79), (2.5, 1.5, 81)],
    [(0.0, 1.0, 79), (1.0, 0.5, 77), (1.5, 0.5, 74), (2.0, 2.0, 72)],
    [(0.0, 0.5, 69), (0.5, 1.5, 72), (2.0, 0.5, 74), (2.5, 1.5, 77)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 70)],
    [(0.0, 0.5, 74), (0.5, 1.5, 77), (2.0, 0.5, 79), (2.5, 1.0, 77), (3.5, 0.5, 74)],
    [(0.0, 1.0, 72), (1.0, 1.0, 76), (2.0, 2.0, 74)],
]

MONTEE_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 74), (0.5, 1.5, 77), (2.0, 0.5, 79), (2.5, 1.5, 81)],
    [(0.0, 1.0, 81), (1.0, 1.0, 79), (2.0, 2.0, 76)],
    [(0.0, 0.5, 77), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 77)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 72), (2.0, 2.0, 69)],
    [(0.0, 0.5, 70), (0.5, 1.5, 74), (2.0, 0.5, 77), (2.5, 1.5, 79)],
    [(0.0, 1.0, 81), (1.0, 0.5, 79), (1.5, 0.5, 76), (2.0, 2.0, 72)],
    [(0.0, 1.5, 77), (1.5, 0.5, 79), (2.0, 2.0, 81)],
    [(0.0, 1.0, 81), (1.0, 1.0, 79), (2.0, 2.0, 77)],
]

ECO_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 1.0, 77), (2.0, 0.5, 69), (2.5, 0.5, 72), (3.0, 1.0, 74)],
    [(0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 1.0, 79), (2.0, 0.5, 74), (2.5, 0.5, 71), (3.0, 1.0, 74)],
    [(0.0, 0.5, 77), (0.5, 0.5, 74), (1.0, 1.0, 70), (2.0, 0.5, 72), (2.5, 0.5, 74), (3.0, 1.0, 77)],
    [(0.0, 0.5, 76), (0.5, 0.5, 79), (1.0, 1.0, 76), (2.0, 1.0, 74), (3.0, 1.0, 72)],
    [(0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 1.0, 77), (2.0, 0.5, 69), (2.5, 0.5, 72), (3.0, 1.0, 74)],
    [(0.0, 0.5, 74), (0.5, 0.5, 76), (1.0, 1.0, 79), (2.0, 0.5, 74), (2.5, 0.5, 71), (3.0, 1.0, 74)],
    [(0.0, 0.5, 77), (0.5, 0.5, 74), (1.0, 1.0, 70), (2.0, 0.5, 72), (2.5, 0.5, 74), (3.0, 1.0, 77)],
    [(0.0, 0.5, 76), (0.5, 0.5, 79), (1.0, 1.0, 76), (2.0, 1.0, 74), (3.0, 1.0, 72)],
    [(0.0, 0.5, 74), (0.5, 1.0, 79), (1.5, 0.5, 77), (2.0, 1.0, 74), (3.0, 1.0, 70)],
    [(0.0, 0.5, 77), (0.5, 1.0, 74), (1.5, 0.5, 70), (2.0, 1.0, 74), (3.0, 1.0, 77)],
    [(0.0, 0.5, 76), (0.5, 1.0, 79), (1.5, 0.5, 81), (2.0, 1.0, 79), (3.0, 1.0, 76)],
    [(0.0, 2.0, 76), (2.0, 1.0, 73), (3.0, 1.0, 69)],
]

LIFT_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 74), (0.5, 1.5, 77), (2.0, 0.5, 79), (2.5, 1.5, 81)],
    [(0.0, 1.5, 79), (1.5, 0.5, 77), (2.0, 2.0, 76)],
    [(0.0, 0.5, 69), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 78)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 71), (2.0, 2.0, 69)],
    [(0.0, 1.0, 71), (1.0, 1.0, 74), (2.0, 1.0, 79), (3.0, 1.0, 78)],
    [(0.0, 1.5, 76), (1.5, 0.5, 74), (2.0, 2.0, 73)],
    [(0.0, 2.0, 74), (2.0, 1.0, 78), (3.0, 1.0, 81)],
    [(0.0, 3.0, 81)],
]

OUTRO_MELODY: list[list[tuple[float, float, int]]] = [
    [(0.0, 0.5, 69), (0.5, 1.5, 74), (2.0, 0.5, 76), (2.5, 1.5, 78)],
    [(0.0, 1.0, 76), (1.0, 0.5, 74), (1.5, 0.5, 71), (2.0, 2.0, 69)],
    [(0.0, 0.5, 71), (0.5, 1.5, 74), (2.0, 0.5, 79), (2.5, 1.5, 78)],
    [(0.0, 3.0, 74)],
]

SECTION_CHORDS: dict[str, list[str]] = {
    "intro": ["Dm(add9)", "Dm(add9)", "Bbadd9", "Bbadd9", "Gm7", "Cadd9", "Asus4", "A7"],
    "idees": [
        "Dm", "C", "Bb", "F/A", "Gm", "Dm/F", "Em7b5", "A7",
        "Dm", "C", "Bb", "F/A", "Gm", "Bb", "C", "A7sus4→A7",
    ],
    "createurs": [
        "Bbadd9", "F/A", "Gm7", "Dm/F", "Ebmaj7", "Bb/D", "Cm7", "Fsus4→F",
        "Gm7", "Ebmaj7", "Bbadd9", "A7sus4→A7",
    ],
    "box_intro": ["Dm", "Dm/C", "Bbadd9", "Csus4→C"],
    "box_film_a": ["F", "C/E", "Dm7", "Bbadd9", "F/A", "Gm7", "Bbadd9", "Csus4→C"],
    "box_film_b": ["Bbadd9", "Cadd9", "Dm", "Dm/C", "Bbadd9", "Cadd9", "F", "F"],
    "box_outro": ["Fadd9", "C/E", "Dm7", "Bbadd9"],
    "ecosysteme": [
        "Dm9", "G6", "Bbadd9", "Cadd9", "Dm9", "G6", "Bbadd9", "Cadd9",
        "Gm7", "Bbadd9", "Cadd9", "A7sus4→A7",
    ],
    "ensemble_a": ["Dm", "Dm/C", "Bbadd9", "Bbadd9", "Gm7", "Cadd9", "Asus4", "A7"],
    "ensemble_b": ["Bbadd9", "Cadd9", "D(add9)", "D", "Gadd9", "Aadd9", "D(add9)", "D"],
    "outro": ["D(add9)", "Bm7", "Gadd9", "D(add9)"],
}

# --- synthèse batterie / basse / FX ----------------------------------------

SYNTH_LOW = np.zeros((N, 2), dtype=np.float32)
SYNTH_FX = np.zeros((N, 2), dtype=np.float32)
KICK_HITS: list[tuple[float, float]] = []


def add_buf(bus: np.ndarray, start: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    i0 = int(round(start * SR))
    if i0 >= N:
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    end = min(N, i0 + len(sig))
    if end <= i0:
        return
    sig = sig[: end - i0]
    ang = (max(-1.0, min(1.0, pan)) + 1.0) * np.pi / 4.0
    bus[i0:end, 0] += sig * (np.cos(ang) * gain)
    bus[i0:end, 1] += sig * (np.sin(ang) * gain)


def synth_kick(weight: float = 1.0) -> np.ndarray:
    n = int(0.42 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 48.0 + 108.0 * np.exp(-t * 34.0)
    ph = 2.0 * np.pi * np.cumsum(f, dtype=np.float64) / SR
    sig = np.sin(ph) * np.exp(-t * 11.5)
    hn = int(0.006 * SR)
    sig[:hn] += RNG.standard_normal(hn) * np.exp(-np.arange(hn) / (0.0015 * SR)) * 0.16
    return (np.tanh(sig * 1.25) * 0.42 * weight).astype(np.float32)


def synth_shaker(seed: int) -> np.ndarray:
    r = np.random.default_rng(seed)
    n = int(0.11 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = r.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, [4200.0, 10500.0], "bandpass", fs=SR, output="sos")
    noise = signal.sosfilt(sos, noise).astype(np.float32)
    env = np.exp(-t * 55.0) * (1.0 - np.exp(-t * 650.0))
    return (noise * env).astype(np.float32)


def add_riser(start: float, dur: float, amp: float) -> None:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = RNG.standard_normal(n).astype(np.float32)
    lo = signal.sosfilt(signal.butter(2, [250.0, 2200.0], "bandpass", fs=SR, output="sos"), noise).astype(np.float32)
    hi = signal.sosfilt(signal.butter(2, [2200.0, 9000.0], "bandpass", fs=SR, output="sos"), noise).astype(np.float32)
    mix = lo * (1.0 - t / dur) + hi * (t / dur)
    env = (t / dur) ** 2.2 * np.clip((dur - t) / 0.06, 0.0, 1.0)
    add_buf(SYNTH_FX, start, (mix * env).astype(np.float32), amp, 0.0)


def add_reverse_cymbal(start: float, dur: float, amp: float) -> None:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    noise = RNG.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, 4200.0, "highpass", fs=SR, output="sos")
    noise = signal.sosfilt(sos, noise).astype(np.float32)
    env = (t / dur) ** 2.4 * np.clip((dur - t) / 0.05, 0.0, 1.0)
    add_buf(SYNTH_FX, start, (noise * env).astype(np.float32), amp, 0.0)


def add_impact(start: float, amp: float) -> None:
    n = int(1.5 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = 34.0 + 36.0 * np.exp(-t * 7.0)
    ph = 2.0 * np.pi * np.cumsum(f, dtype=np.float64) / SR
    sig = np.sin(ph) * np.exp(-t * 3.0)
    noise = RNG.standard_normal(n).astype(np.float32)
    noise = signal.sosfilt(signal.butter(2, 180.0, "lowpass", fs=SR, output="sos"), noise).astype(np.float32)
    sig = sig + noise * np.exp(-t * 9.0) * 0.25
    add_buf(SYNTH_FX, start, sig.astype(np.float32), amp, 0.0)


def add_sub(start: float, midi: int, dur: float, amp: float) -> None:
    n = int((dur + 0.18) * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = m2f(midi)
    sig = (np.sin(2.0 * np.pi * f * t) + 0.18 * np.sin(4.0 * np.pi * f * t)).astype(np.float32)
    env = np.ones(n, dtype=np.float32)
    a = min(n, int(0.04 * SR))
    r = min(n, int(0.16 * SR))
    env[:a] *= np.linspace(0, 1, a, dtype=np.float32)
    env[n - r:] *= np.linspace(1, 0, r, dtype=np.float32)
    add_buf(SYNTH_LOW, start, sig * env, amp, 0.0)


def add_808(start: float, midi: int, dur: float, amp: float = 0.2, glide_from: int | None = None) -> None:
    """Basse 808 ronde et saturée : attaque douce, longue queue, glissando optionnel."""
    n = int((dur + 0.28) * SR)
    if n <= 0:
        return
    t = np.arange(n, dtype=np.float32) / SR
    f0 = m2f(midi)
    if glide_from is not None:
        fsrc = m2f(glide_from)
        f = fsrc + (f0 - fsrc) * np.minimum(1.0, t / 0.16)
    else:
        f = f0 * (1.0 + 0.42 * np.exp(-t * 30.0))
    ph = 2.0 * np.pi * np.cumsum(f.astype(np.float64)) / SR
    sig = np.sin(ph) + 0.2 * np.sin(2.0 * ph) + 0.07 * np.sin(3.0 * ph)
    sig = np.tanh(sig * 1.7) / 1.25
    env = np.exp(-t * 0.32).astype(np.float32)
    a = min(n, int(0.014 * SR))
    env[:a] *= np.linspace(0, 1, a, dtype=np.float32)
    r = min(n, int(0.24 * SR))
    env[n - r:] *= np.linspace(1, 0, r, dtype=np.float32)
    add_buf(SYNTH_LOW, start, (sig.astype(np.float32) * env), amp, 0.0)


def add_808_bar(bar: int, chord: str, start_beat: float, dur: float,
                amp: float = 0.2, style: str = "long") -> None:
    root = CHORDS[chord]["bass"]
    start = bar * BAR + start_beat * BEAT
    if style == "bounce" and dur >= 3.0:
        add_808(start, root, 1.45 * BEAT, amp)
        add_808(start + 2.5 * BEAT, root, max(0.5, dur - 2.5) * BEAT * 0.9, amp * 0.88)
    elif style == "sync" and dur >= 3.0:
        add_808(start, root, 0.9 * BEAT, amp)
        add_808(start + 1.5 * BEAT, root + 12, 0.45 * BEAT, amp * 0.72, glide_from=root)
        add_808(start + 2.0 * BEAT, root + 7, 0.9 * BEAT, amp * 0.84, glide_from=root + 12)
        add_808(start + 3.0 * BEAT, root, 0.85 * BEAT, amp * 0.8, glide_from=root + 7)
    else:
        add_808(start, root, dur * BEAT * 0.92, amp)

# --- batterie --------------------------------------------------------------

DRUM_KICK = 36
DRUM_SIDE = 37
DRUM_SNARE = 38
DRUM_CLAP = 39
DRUM_HAT = 42
DRUM_OPEN = 46
DRUM_CRASH = 49
DRUM_TOMS = [41, 43, 45, 47, 48]
DRUM_TAMB = 54


def kick_hit(drums: Stem, bar: int, beat: float, vel: int = 104, weight: float = 1.0) -> None:
    drums.note(bar, beat, 0.25, DRUM_KICK, vel, 9)
    KICK_HITS.append((bar * BAR + beat * BEAT, weight))


def drum_fill(drums: Stem, bar: int, start_beat: float = 2.0, kind: str = "snare", vel: int = 84) -> None:
    if kind == "snare":
        steps = [start_beat + i * 0.25 for i in range(int((4.0 - start_beat) / 0.25))]
        for i, beat in enumerate(steps):
            drums.note(bar, beat, 0.15, DRUM_SNARE, int(vel * (0.65 + 0.5 * i / max(1, len(steps) - 1))), 9)
    elif kind == "toms":
        seq = [45, 45, 47, 47, 48, 48, 43, 41]
        steps = [start_beat + i * 0.25 for i in range(8)]
        for i, beat in enumerate(steps):
            if beat < 4.0:
                drums.note(bar, beat, 0.2, seq[i], int(vel * (0.7 + 0.04 * i)), 9)


def drum_bar(drums: Stem, bar: int, pattern: str, energy: float = 1.0, variant: int = 0) -> None:
    v = lambda base: int(max(20, min(127, base * energy)))
    if pattern == "light":
        for beat in (0.0, 2.0):
            kick_hit(drums, bar, beat, v(92), 0.72)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SIDE, v(68), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.12, DRUM_HAT, v(44 if i % 2 == 0 else 34), 9)
    elif pattern == "light_clap":
        for beat in (0.0, 2.0):
            kick_hit(drums, bar, beat, v(98), 0.78)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SIDE, v(62), 9)
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(54), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.12, DRUM_HAT, v(48 if i % 2 == 0 else 36), 9)
    elif pattern == "createurs":
        for beat in (0.0, 1.5, 2.0):
            kick_hit(drums, bar, beat, v(102), 0.85)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SNARE, v(82), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.12, DRUM_HAT, v(56 if i % 2 == 0 else 42), 9)
        drums.note(bar, 3.5, 0.2, DRUM_OPEN, v(52), 9)
    elif pattern == "box_build":
        for beat in (0.0, 1.0, 2.0, 3.0):
            kick_hit(drums, bar, beat, v(102), 0.9)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(66), 9)
        for i in range(16):
            drums.note(bar, i * 0.25, 0.1, DRUM_HAT, v(58 if i % 4 == 0 else (42 if i % 2 == 0 else 32)), 9)
    elif pattern == "film":
        for beat in (0.0, 1.5, 2.0, 3.5):
            kick_hit(drums, bar, beat, v(108), 0.98)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SNARE, v(92), 9)
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(76), 9)
        for i in range(16):
            accent = 1.15 if i % 4 == 0 else (0.95 if i % 2 == 0 else 0.72)
            drums.note(bar, i * 0.25, 0.1, DRUM_HAT, v(56 * accent), 9)
        for beat in (1.5, 3.5):
            drums.note(bar, beat, 0.2, DRUM_OPEN, v(64), 9)
    elif pattern == "ecosysteme":
        for beat in (0.0, 2.0):
            kick_hit(drums, bar, beat, v(96), 0.78)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(64), 9)
            drums.note(bar, beat, 0.2, DRUM_SIDE, v(56), 9)
        for beat in (0.5, 1.5, 2.5, 3.5):
            drums.note(bar, beat, 0.12, DRUM_HAT, v(50), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.12, DRUM_TAMB, v(40), 9)
    elif pattern == "ecosysteme_full":
        for beat in (0.0, 1.0, 2.0, 3.0):
            kick_hit(drums, bar, beat, v(104), 0.88)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(72), 9)
        for beat in (0.5, 1.5, 2.5, 3.5):
            drums.note(bar, beat, 0.12, DRUM_OPEN, v(54), 9)
        for i in range(16):
            drums.note(bar, i * 0.25, 0.1, DRUM_HAT, v(50 if i % 4 == 0 else (38 if i % 2 == 0 else 30)), 9)
    elif pattern == "anthem":
        for beat in (0.0, 1.5, 2.0, 3.5):
            kick_hit(drums, bar, beat, v(112), 1.05)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SNARE, v(98), 9)
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(82), 9)
        for i in range(16):
            accent = 1.18 if i % 4 == 0 else (0.96 if i % 2 == 0 else 0.7)
            drums.note(bar, i * 0.25, 0.1, DRUM_HAT, v(58 * accent), 9)
        for beat in (1.5, 3.5):
            drums.note(bar, beat, 0.2, DRUM_OPEN, v(68), 9)
    elif pattern == "lift":
        for beat in (0.0, 0.75, 1.5, 2.0, 2.75, 3.5):
            kick_hit(drums, bar, beat, v(114), 1.1)
        for beat in (1.0, 3.0):
            drums.note(bar, beat, 0.2, DRUM_SNARE, v(104), 9)
            drums.note(bar, beat, 0.2, DRUM_CLAP, v(88), 9)
        for i in range(16):
            accent = 1.2 if i % 4 == 0 else (1.0 if i % 2 == 0 else 0.72)
            drums.note(bar, i * 0.25, 0.1, DRUM_HAT, v(60 * accent), 9)
        for beat in (1.5, 3.5):
            drums.note(bar, beat, 0.2, DRUM_OPEN, v(72), 9)
    elif pattern == "trap_soft":
        for beat, weight in ((0.0, 0.82), (1.75, 0.68), (2.5, 0.78)):
            kick_hit(drums, bar, beat, v(102), weight)
        drums.note(bar, 2.0, 0.2, DRUM_SNARE, v(82), 9)
        drums.note(bar, 2.0, 0.2, DRUM_CLAP, v(64), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.1, DRUM_HAT, v(54 if i % 2 == 0 else 40), 9)
        for i in range(4):
            drums.note(bar, 3.5 + i * 0.125, 0.08, DRUM_HAT, v(44 - 5 * i), 9)
    elif pattern == "trap":
        for beat, weight in ((0.0, 0.95), (1.5, 0.78), (2.25, 0.86), (3.0, 0.82)):
            kick_hit(drums, bar, beat, v(106), weight)
        drums.note(bar, 2.0, 0.2, DRUM_SNARE, v(92), 9)
        drums.note(bar, 2.0, 0.2, DRUM_CLAP, v(76), 9)
        drums.note(bar, 3.75, 0.12, DRUM_SNARE, v(52), 9)
        for i in range(16):
            acc = 1.12 if i % 4 == 0 else (0.92 if i % 2 == 0 else 0.7)
            drums.note(bar, i * 0.25, 0.09, DRUM_HAT, v(54 * acc), 9)
        for i in range(4):
            drums.note(bar, 1.5 + i * 0.125, 0.08, DRUM_HAT, v(44), 9)
            drums.note(bar, 3.5 + i * 0.125, 0.08, DRUM_HAT, v(40), 9)
        drums.note(bar, 1.0, 0.2, DRUM_OPEN, v(44), 9)
    elif pattern == "trap_drive":
        for beat, weight in ((0.0, 1.0), (1.0, 0.8), (2.0, 0.92), (2.75, 0.82), (3.25, 0.78)):
            kick_hit(drums, bar, beat, v(108), weight)
        drums.note(bar, 2.0, 0.2, DRUM_SNARE, v(96), 9)
        drums.note(bar, 2.0, 0.2, DRUM_CLAP, v(82), 9)
        drums.note(bar, 3.5, 0.15, DRUM_SNARE, v(58), 9)
        for i in range(16):
            acc = 1.15 if i % 4 == 0 else (0.95 if i % 2 == 0 else 0.72)
            drums.note(bar, i * 0.25, 0.09, DRUM_HAT, v(56 * acc), 9)
        for roll_start in (0.75, 2.5, 3.75):
            for i in range(4):
                drums.note(bar, roll_start + i * 0.125, 0.07, DRUM_HAT, v(44 - 4 * i), 9)
        drums.note(bar, 1.0, 0.2, DRUM_OPEN, v(48), 9)
        drums.note(bar, 3.0, 0.2, DRUM_OPEN, v(46), 9)
    elif pattern == "calm":
        for beat, weight in ((0.0, 0.62), (2.5, 0.55)):
            kick_hit(drums, bar, beat, v(84), weight)
        drums.note(bar, 2.0, 0.2, DRUM_SIDE, v(58), 9)
        drums.note(bar, 2.0, 0.2, DRUM_CLAP, v(44), 9)
        for i in range(8):
            drums.note(bar, i * 0.5, 0.1, DRUM_HAT, v(40 if i % 2 == 0 else 28), 9)
    if variant == 1:
        drum_fill(drums, bar, 2.0, "snare", 82 * energy)
    elif variant == 2:
        drum_fill(drums, bar, 2.0, "toms", 88 * energy)
    elif variant == 3:
        drum_fill(drums, bar, 2.0, "snare", 86 * energy)
        drum_fill(drums, bar, 2.0, "toms", 82 * energy)


def add_shakers(start_bar: int, bars: int, amp: float, step: float = 0.25) -> None:
    for bar in range(start_bar, start_bar + bars):
        count = int(round(4.0 / step))
        for i in range(count):
            t = bar * BAR + i * step * BEAT
            accent = 1.15 if i % 4 == 0 else (0.85 if i % 2 == 0 else 0.62)
            add_buf(SYNTH_FX, t, synth_shaker(1000 + bar * 32 + i), amp * accent * 0.45, -0.28 if i % 2 == 0 else 0.28)


# --- composition -----------------------------------------------------------

def compose() -> dict[str, Stem]:
    stems = {name: Stem(name) for name in STEM_PROGRAMS}
    piano = stems["piano"]
    keys = stems["keys"]
    strings = stems["strings"]
    brass = stems["brass"]
    bass = stems["bass"]
    pad = stems["pad"]
    drums = stems["drums"]

    def melody(stem: Stem, bar: int, notes: list[tuple[float, float, int]], ch: int, vel: int,
               octave: int = 0, beat_offset: float = 0.0) -> None:
        for beat, dur, pitch in notes:
            if beat + beat_offset >= 4.0:
                continue
            stem.note(bar, beat + beat_offset, dur * 0.96, pitch + octave, vel, ch)

    def pad_chord(bar: int, chord: str, start_beat: float, dur: float, vel: int = 58) -> None:
        for n in [n for n in CHORDS[chord]["notes"] if 50 <= n <= 76][:4]:
            pad.note(bar, start_beat, dur * 0.98, n, vel, 0)
            keys.note(bar, start_beat, dur * 0.96, n, max(30, vel - 14), 1)

    def soft_strings(bar: int, chord: str, start_beat: float, dur: float, vel: int = 46, voices: int = 3) -> None:
        strings_chord(strings, bar, chord, start_beat, dur, ch=1, vel=vel, voices=voices)

    # ---------------- 1. Intro (bars 0-7) : ouverture marquante, piano + 808 ----------------
    add_impact(0.0, 0.28)
    add_808(0.0, 38, 1.4 * BAR, 0.18)
    kick_hit(drums, 0, 0.0, 96, 0.85)
    drums.note(0, 0.0, 0.5, DRUM_CRASH, 64, 9)
    # La vraie "claque" arrive à la mesure 1 (3 s), au moment où le rideau s'ouvre.
    add_impact(1 * BAR, 0.44)
    add_808(1 * BAR, 38, 2 * BAR, 0.24)
    kick_hit(drums, 1, 0.0, 112, 1.05)
    drums.note(1, 0.0, 0.5, DRUM_CRASH, 88, 9)
    for i, label in enumerate(SECTION_CHORDS["intro"]):
        bar = i
        for chord, start_beat, dur in segments(label):
            piano_block(piano, bar, chord, start_beat, dur * 0.95, 62 if i < 4 else 68)
            soft_strings(bar, chord, start_beat, dur, vel=42 if i < 4 else 50)
            pad_chord(bar, chord, start_beat, dur, vel=54 if i < 4 else 60)
            if i >= 2:
                add_808_bar(bar, chord, start_beat, dur, 0.19 if i < 4 else 0.21, "long")
        piano_arp(piano, bar, label.split("→")[0], vel=52 if i < 4 else 60,
                  pattern=(0, 2, 1, 3, 2, 1, 2, 3))
        melody(piano, bar, M_MELODY[i], 0, 74 if i < 4 else 82)
        if i >= 2:
            drum_bar(drums, bar, "trap_soft", 0.78 if i < 4 else 0.88)
    add_riser(7 * BAR + 1.5 * BEAT, 2.5 * BEAT, 0.16)
    add_reverse_cymbal(7 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.14)

    # ---------------- 2. Deux idées (bars 8-23) : cloud rap mélancolique ----------------
    add_impact(8 * BAR, 0.22)
    for i, label in enumerate(SECTION_CHORDS["idees"]):
        bar = 8 + i
        full = i >= 4
        for chord, start_beat, dur in segments(label):
            soft_strings(bar, chord, start_beat, dur, vel=48 if not full else 54)
            pad_chord(bar, chord, start_beat, dur, vel=54 if not full else 60)
            add_808_bar(bar, chord, start_beat, dur, 0.2 if not full else 0.22,
                        "long" if not full else "bounce")
            if i >= 12:
                brass_chord(brass, bar, chord, start_beat, dur, ch=0, vel=40, voices=2)
        piano_arp(piano, bar, label.split("→")[0], vel=54 if i < 8 else 60)
        melody(piano, bar, IDEES_MELODY[i], 0, 82 if i < 8 else 88)
        if full:
            melody(strings, bar, IDEES_MELODY[i], 4, 62 if i < 12 else 70)
            drum_bar(drums, bar, "trap_soft", 0.9 if i < 12 else 0.98,
                     variant=1 if i == 15 else 0)
        if i == 15:
            drum_fill(drums, bar, 2.0, "snare", 78)
    add_riser(23 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.16)
    add_impact(24 * BAR, 0.28)

    # ---------------- 3. Deux créateurs (bars 24-35) : groove trap plus affirmé ----------------
    for i, label in enumerate(SECTION_CHORDS["createurs"]):
        bar = 24 + i
        for chord, start_beat, dur in segments(label):
            soft_strings(bar, chord, start_beat, dur, vel=56, voices=4)
            pad_chord(bar, chord, start_beat, dur, vel=62)
            brass_chord(brass, bar, chord, start_beat, dur, ch=0, vel=46, voices=2)
            add_808_bar(bar, chord, start_beat, dur, 0.23, "bounce")
            strings_chord(strings, bar, chord, start_beat, dur, ch=6, vel=44, voices=2)
        piano_arp(piano, bar, label.split("→")[0], vel=58)
        melody(piano, bar, CREATEURS_MELODY[i], 0, 84)
        melody(strings, bar, CREATEURS_MELODY[i], 2, 66)
        drum_bar(drums, bar, "trap", 0.98, variant=2 if i == 11 else 0)
    add_riser(35 * BAR + 1.0 * BEAT, 3.0 * BEAT, 0.18)
    add_reverse_cymbal(35 * BAR + 1.5 * BEAT, 2.5 * BEAT, 0.14)

    # ---------------- 4. La Miles Box - build (bars 36-39) ----------------
    add_sub(36 * BAR, 38, 4 * BAR, 0.1)
    for i, label in enumerate(SECTION_CHORDS["box_intro"]):
        bar = 36 + i
        for chord, start_beat, dur in segments(label):
            pad_chord(bar, chord, start_beat, dur, vel=60 + 4 * i)
            soft_strings(bar, chord, start_beat, dur, vel=48 + 4 * i)
            add_808_bar(bar, chord, start_beat, dur, 0.21 + 0.02 * i, "sync")
            bass_bar(bass, bar, chord, "8ths", 74 if i < 2 else 84, 1, start_beat, dur)
        base = label.split("→")[0]
        root = CHORDS[base]["bass"]
        for j in range(16):
            beat = j * 0.25
            pitch = [root + 24, root + 31, root + 36, root + 31][j % 4]
            keys.note(bar, beat, 0.2, pitch, 44 if i < 2 else 56, 0)
        if i >= 1:
            drum_bar(drums, bar, "trap_soft" if i == 1 else "trap", 0.82 if i == 1 else 0.98)
    melody(piano, 37, M_MELODY[0], 0, 68)
    melody(piano, 38, M_MELODY[1], 0, 74)
    melody(piano, 39, M_MELODY[2], 0, 78)
    drum_fill(drums, 39, 2.0, "snare", 88)
    add_riser(39 * BAR + 1.0 * BEAT, 3.0 * BEAT, 0.24)
    add_reverse_cymbal(39 * BAR + 1.5 * BEAT, 2.5 * BEAT, 0.18)
    add_impact(40 * BAR, 0.34)

    # ---------------- 5a. Box film (bars 40-47) ----------------
    for i, label in enumerate(SECTION_CHORDS["box_film_a"]):
        bar = 40 + i
        for chord, start_beat, dur in segments(label):
            soft_strings(bar, chord, start_beat, dur, vel=58, voices=4)
            strings_chord(strings, bar, chord, start_beat, dur, ch=6, vel=46, voices=2)
            pad_chord(bar, chord, start_beat, dur, vel=64)
            brass_chord(brass, bar, chord, start_beat, dur, ch=0, vel=48, voices=2)
            add_808_bar(bar, chord, start_beat, dur, 0.24, "bounce")
            bass_bar(bass, bar, chord, "8ths", 80, 0, start_beat, dur)
        melody(piano, bar, FILM_MELODY[i], 0, 86)
        melody(strings, bar, FILM_MELODY[i], 4, 74)
        piano_arp(piano, bar, label.split("→")[0], vel=54, pattern=(0, 2, 1, 3, 2, 1, 2, 3))
        drum_bar(drums, bar, "trap", 1.0, variant=2 if i == 7 else 0)
    for bar, vel in ((40, 92), (44, 80)):
        drums.note(bar, 0.0, 0.4, DRUM_CRASH, vel, 9)
    add_riser(47 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.16)

    # ---------------- 5b. Box film montée (bars 48-55) ----------------
    for i, label in enumerate(SECTION_CHORDS["box_film_b"]):
        bar = 48 + i
        energy = 1.0 + 0.08 * (i / 7.0)
        for chord, start_beat, dur in segments(label):
            soft_strings(bar, chord, start_beat, dur, vel=64, voices=4)
            strings_chord(strings, bar, chord, start_beat, dur, ch=0, vel=54, voices=3, octave=12)
            strings_chord(strings, bar, chord, start_beat, dur, ch=6, vel=52, voices=3)
            pad_chord(bar, chord, start_beat, dur, vel=68)
            brass_chord(brass, bar, chord, start_beat, dur, ch=1, vel=54, voices=2)
            add_808_bar(bar, chord, start_beat, dur, 0.25, "bounce")
            bass_bar(bass, bar, chord, "8ths", 84, 0, start_beat, dur)
        melody(piano, bar, MONTEE_MELODY[i], 0, 90)
        melody(strings, bar, MONTEE_MELODY[i], 4, 78)
        melody(strings, bar, MONTEE_MELODY[i], 0, 66, octave=12)
        drum_bar(drums, bar, "trap_drive", energy, variant=2 if i == 7 else (1 if i == 6 else 0))
        if i in (0, 4, 6):
            drums.note(bar, 0.0, 0.4, DRUM_CRASH, 92, 9)
    add_riser(55 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.2)

    # ---------------- 5c. Box outro (bars 56-59) : respiration ----------------
    for i, label in enumerate(SECTION_CHORDS["box_outro"]):
        bar = 56 + i
        for chord, start_beat, dur in segments(label):
            pad_chord(bar, chord, start_beat, dur, vel=62)
            soft_strings(bar, chord, start_beat, dur, vel=50)
            add_808_bar(bar, chord, start_beat, dur, 0.19, "long")
        piano_arp(piano, bar, label, vel=52)
        melody(piano, bar, M_MELODY[i], 0, 70)
        drum_bar(drums, bar, "calm", 0.78)
    add_riser(59 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.14)

    # ---------------- 6. Écosystème (bars 60-71) ----------------
    for i, label in enumerate(SECTION_CHORDS["ecosysteme"]):
        bar = 60 + i
        for chord, start_beat, dur in segments(label):
            soft_strings(bar, chord, start_beat, dur, vel=54, voices=4)
            pad_chord(bar, chord, start_beat, dur, vel=60)
            add_808_bar(bar, chord, start_beat, dur, 0.22, "sync" if i >= 4 else "bounce")
            bass_bar(bass, bar, chord, "sync", 78, 0, start_beat, dur)
        piano_arp(piano, bar, label.split("→")[0], vel=56, pattern=(0, 2, 1, 3, 2, 1, 2, 3))
        melody(piano, bar, ECO_MELODY[i], 0, 82)
        if i >= 4:
            melody(strings, bar, ECO_MELODY[i], 4, 66)
        pattern = "trap_drive" if 4 <= i < 8 else ("trap" if i >= 8 else "trap_soft")
        drum_bar(drums, bar, pattern, 0.95 if i < 8 else 1.02, variant=2 if i == 11 else (1 if i == 7 else 0))
        if i in (0, 4, 8):
            drums.note(bar, 0.0, 0.4, DRUM_CRASH, 78, 9)
    add_riser(71 * BAR + 1.0 * BEAT, 3.0 * BEAT, 0.18)
    add_reverse_cymbal(71 * BAR + 1.5 * BEAT, 2.5 * BEAT, 0.16)
    add_impact(72 * BAR, 0.24)

    # ---------------- 7. Construire ensemble / Nous soutenir (bars 72-87) ----------------
    # Partie plus tranquille, rêveuse et ralentie (référence Sleeping City slowed) :
    # pads chaleureux, piano en arpèges, 808 doux, batterie feutrée.
    for i, label in enumerate(SECTION_CHORDS["ensemble_a"] + SECTION_CHORDS["ensemble_b"]):
        bar = 72 + i
        chords = (SECTION_CHORDS["ensemble_a"] if i < 8 else SECTION_CHORDS["ensemble_b"])[i % 8]
        melody_src = M_MELODY[i] if i < 8 else LIFT_MELODY[i - 8]
        for chord, start_beat, dur in segments(chords):
            pad_chord(bar, chord, start_beat, dur, vel=66)
            soft_strings(bar, chord, start_beat, dur, vel=50, voices=4)
            strings_chord(strings, bar, chord, start_beat, dur, ch=6, vel=44, voices=2)
            add_808_bar(bar, chord, start_beat, dur, 0.18, "long")
        piano_arp(piano, bar, chords.split("→")[0], vel=48, pattern=(0, 2, 1, 3, 2, 1, 2, 3))
        melody(piano, bar, melody_src, 0, 76 if i < 8 else 80)
        if i >= 8:
            melody(strings, bar, melody_src, 4, 58)
        drum_bar(drums, bar, "calm", 0.88 if i < 8 else 0.94)
        if i == 7:
            drum_fill(drums, bar, 3.0, "toms", 54)
    add_riser(79 * BAR + 2.0 * BEAT, 2.0 * BEAT, 0.1)
    add_impact(80 * BAR, 0.16)
    add_impact(88 * BAR, 0.18)

    # ---------------- 8. Outro (bars 88-91) ----------------
    for i, label in enumerate(SECTION_CHORDS["outro"]):
        bar = 88 + i
        for chord, start_beat, dur in segments(label):
            pad_chord(bar, chord, start_beat, dur, vel=58 if i < 3 else 48)
            soft_strings(bar, chord, start_beat, dur, vel=42 if i < 3 else 34)
            add_808_bar(bar, chord, start_beat, dur, 0.16 if i < 3 else 0.12, "long")
        melody(piano, bar, OUTRO_MELODY[i], 0, 66 if i < 3 else 58)
        if i < 3:
            piano_arp(piano, bar, label, vel=42)
        else:
            melody(strings, bar, OUTRO_MELODY[i], 4, 42)
    add_sub(88 * BAR, 38, 2 * BAR, 0.07)

    # nettoyage des notes placeholder pitch 0 (sécurité)
    for stem in stems.values():
        stem.events = [e for e in stem.events if not (e[1] == 1 and e[3] <= 0)]
    return stems


# --- rendu / mixage ---------------------------------------------------------

def filt(arr: np.ndarray, kind: str, freq: float, order: int = 2) -> np.ndarray:
    if kind == "hp":
        sos = signal.butter(order, freq, "highpass", fs=SR, output="sos")
    elif kind == "lp":
        sos = signal.butter(order, freq, "lowpass", fs=SR, output="sos")
    else:
        raise ValueError(kind)
    return signal.sosfilt(sos, arr, axis=0).astype(np.float32)


def make_ir(seconds: float = 2.6, predelay: float = 0.02) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n, dtype=np.float32) / SR
    rng = np.random.default_rng(77)
    noise = rng.standard_normal((2, n)).astype(np.float32)
    sos = signal.butter(2, 5200.0, "low", fs=SR, output="sos")
    noise = signal.sosfilt(sos, noise, axis=1)
    sos_hp = signal.butter(2, 160.0, "high", fs=SR, output="sos")
    noise = signal.sosfilt(sos_hp, noise, axis=1)
    env = np.exp(-t * (5.4 / seconds)) * (0.5 + 0.5 * np.exp(-t * 20.0))
    ir = noise * env
    pd = int(predelay * SR)
    ir[:, :pd] = 0.0
    for delay, gain, side in ((0.029, 0.2, 0), (0.043, 0.16, 1), (0.067, 0.1, 0)):
        idx = int((delay + predelay) * SR)
        if idx < n:
            ir[side, idx] += gain
    ir /= np.sqrt(np.sum(ir.astype(np.float64) ** 2, axis=1, keepdims=True)).astype(np.float32)
    return ir


def make_sidechain(depth: float = 0.3, release: float = 0.12) -> np.ndarray:
    env = np.ones(N, dtype=np.float32)
    w = int(0.36 * SR)
    t = np.arange(w, dtype=np.float32) / SR
    curve = (1.0 - depth * np.exp(-t / release)).astype(np.float32)
    for t0, _weight in KICK_HITS:
        i0 = int(round(t0 * SR))
        i1 = min(N, i0 + w)
        if i1 <= i0:
            continue
        env[i0:i1] = np.minimum(env[i0:i1], curve[: i1 - i0])
    return env


def main() -> None:
    t_start = time.time()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    if tinysoundfont is None or SF2 is None:
        print("ERREUR : tinysoundfont / FluidR3_GM.sf2 introuvables.")
        print("  pip install --no-deps tinysoundfont")
        print("  MILES_SF2=chemin/vers/FluidR3_GM.sf2")
        sys.exit(1)

    print("· composition")
    stems = compose()
    print(f"  événements : {sum(len(s.events) for s in stems.values())}")

    print("· rendu SoundFont")
    rendered: dict[str, np.ndarray] = {}
    for name, stem in stems.items():
        t0 = time.time()
        rendered[name] = render_stem(stem, gain=0.55)
        audio = rendered[name]
        print(
            f"  {name:8s} {time.time() - t0:5.1f}s  peak={float(np.max(np.abs(audio))):.3f} "
            f"rms={20 * np.log10(float(np.sqrt(np.mean(audio ** 2))) + 1e-9):6.1f} dB"
        )

    print("· batterie / sub synthétisés")
    for t0, weight in KICK_HITS:
        add_buf(SYNTH_LOW, t0, synth_kick(weight), 1.0, 0.0)

    # Enveloppes de sidechain
    sc_full = make_sidechain(0.34, 0.12)
    sc_light = make_sidechain(0.16, 0.1)

    MIX = np.zeros((N, 2), dtype=np.float32)
    SEND = np.zeros((N, 2), dtype=np.float32)

    def add_stem(audio: np.ndarray, gain: float, send_gain: float, eq: list[tuple[str, float]] | None = None,
                 env: np.ndarray | None = None, ceiling: float = 1.0) -> None:
        a = audio
        if eq:
            for kind, freq in eq:
                a = filt(a, kind, freq)
        if env is not None:
            a = a * env[:, None]
        a = a * gain
        if ceiling < 5.0:
            a = np.tanh(a / ceiling) * ceiling
        MIX[:] += a
        if send_gain > 0:
            SEND[:] += a * send_gain

    # Étalonnage automatique des pupitres : chaque stem est ramené à une
    # cible RMS cohérente, puis EQ / sidechain / envoi réverb.
    def rms_db(a: np.ndarray) -> float:
        return 20.0 * np.log10(float(np.sqrt(np.mean(a.astype(np.float64) ** 2))) + 1e-9)

    targets = {
        "piano": -21.5,
        "keys": -29.0,
        "strings": -24.5,
        "brass": -29.0,
        "bass": -25.0,
        "pad": -27.0,
        "drums": -19.0,
    }
    gains: dict[str, float] = {}
    for name, target in targets.items():
        current = rms_db(rendered[name])
        gains[name] = float(10.0 ** ((target - current) / 20.0))
        print(f"  gain {name:8s} {20 * np.log10(gains[name]):+5.1f} dB (cible {target} dB)")
    rendered["drums"] = np.tanh(rendered["drums"] * 0.85) / 0.85
    synth_low_gain = 10.0 ** ((-19.0 - rms_db(SYNTH_LOW)) / 20.0)
    synth_fx_gain = 10.0 ** ((-28.0 - rms_db(SYNTH_FX)) / 20.0)

    add_stem(rendered["piano"], gains["piano"], 0.55, [("hp", 90.0)])
    add_stem(rendered["keys"], gains["keys"], 0.65, [("hp", 180.0)])
    add_stem(rendered["strings"], gains["strings"], 0.55, [("hp", 85.0)], env=sc_full)
    add_stem(rendered["brass"], gains["brass"], 0.35, [("hp", 75.0)], env=sc_light)
    add_stem(rendered["bass"], gains["bass"], 0.0, [("hp", 32.0), ("lp", 3200.0)], env=sc_full)
    add_stem(rendered["pad"], gains["pad"], 0.72, [("hp", 110.0), ("lp", 5200.0)], env=sc_full)
    add_stem(rendered["drums"], gains["drums"], 0.2, [("hp", 35.0)], ceiling=0.72)
    add_stem(SYNTH_LOW, synth_low_gain, 0.0, ceiling=0.88)
    add_stem(SYNTH_FX, synth_fx_gain, 0.35, ceiling=0.9)

    print("· réverbération / mastering")
    ir = make_ir()
    wet = np.empty_like(SEND)
    for ch in range(2):
        wet[:, ch] = signal.fftconvolve(SEND[:, ch], ir[ch], mode="full")[:N].astype(np.float32)
    out = MIX + 0.46 * wet
    sos_hp = signal.butter(2, 28.0, "highpass", fs=SR, output="sos")
    out = signal.sosfilt(sos_hp, out, axis=1).astype(np.float32)
    # présence légère
    sos_hi = signal.butter(2, [1800.0, 9000.0], "bandpass", fs=SR, output="sos")
    out = out + 0.28 * signal.sosfilt(sos_hi, out, axis=1).astype(np.float32)
    # fondus début / fin
    fi = int(0.05 * SR)
    out[:fi, :] *= (0.5 - 0.5 * np.cos(np.pi * np.arange(fi) / fi)).astype(np.float32)[:, None]
    fo = int(3.2 * SR)
    out[-fo:, :] *= (0.5 + 0.5 * np.cos(np.pi * np.arange(fo) / fo)).astype(np.float32)[:, None]
    peak = float(np.max(np.abs(out)))
    print(f"  crête avant normalisation : {peak:.3f}")
    out /= max(peak, 1e-6)
    out = np.tanh(out * 1.15) / np.tanh(1.15) * 0.9
    dither = (RNG.random(out.shape, dtype=np.float32) - RNG.random(out.shape, dtype=np.float32)) / 65536.0
    pcm = np.clip(out + dither, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype(np.int16)
    with wave.open(str(TMP_WAV), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm16.tobytes())
    print(f"  WAV : {TMP_WAV} ({TMP_WAV.stat().st_size / 1e6:.1f} Mo)")

    # Analyse dynamique par section (WAV avant loudnorm)
    sections = [
        ("intro", 0, 24), ("idees", 24, 72), ("createurs", 72, 108), ("box_intro", 108, 120),
        ("box_film_a", 120, 144), ("box_film_b", 144, 168), ("box_outro", 168, 180),
        ("ecosysteme", 180, 216), ("ensemble_a", 216, 240), ("ensemble_b", 240, 264), ("outro", 264, 276),
    ]
    mono = pcm16.astype(np.float32).mean(axis=1) / 32768.0
    print("  RMS par section :")
    for name, a, b in sections:
        seg = mono[int(a * SR):int(b * SR)]
        rms = 20 * np.log10(float(np.sqrt(np.mean(seg ** 2))) + 1e-9)
        print(f"    {name:11s} {rms:6.1f} dB")

    if "--wav-only" in sys.argv:
        return

    print("· mesure loudness")
    probe = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(TMP_WAV),
         "-af", "loudnorm=I=-15:TP=-1.5:LRA=9:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    stats = json.loads(probe.stderr[probe.stderr.rfind("{"): probe.stderr.rfind("}") + 1])
    measured_i = stats["input_i"]
    measured_tp = stats["input_tp"]
    measured_lra = stats["input_lra"]
    measured_thresh = stats["input_thresh"]
    target_offset = stats["target_offset"]
    print(f"  I={measured_i} LUFS, TP={measured_tp} dBTP, LRA={measured_lra}")
    af = (
        f"loudnorm=I=-15:TP=-1.5:LRA=9:measured_I={measured_i}:measured_TP={measured_tp}:"
        f"measured_LRA={measured_lra}:measured_thresh={measured_thresh}:offset={target_offset}:linear=true"
    )
    print("· encodage MP3")
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(TMP_WAV),
         "-af", af, "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", "160k",
         "-metadata", "title=MILES — bande-son originale",
         "-metadata", "artist=Milescorp", str(OUT_MP3)],
        check=True,
    )
    print(f"  MP3 : {OUT_MP3} ({OUT_MP3.stat().st_size / 1e6:.2f} Mo)")

    cues = [
        {"id": "intro", "label": "Ouverture", "start": 0},
        {"id": "idees", "label": "Deux idées", "start": 24},
        {"id": "createurs", "label": "Deux créateurs", "start": 72},
        {"id": "box", "label": "La Miles Box", "start": 108},
        {"id": "box-film", "label": "La Miles Box · film", "start": 120},
        {"id": "ecosysteme", "label": "Écosystème", "start": 180},
        {"id": "ensemble", "label": "Construire ensemble", "start": 216},
        {"id": "outro", "label": "Outro", "start": 264},
    ]
    meta = {"duration": DURATION, "bpm": BPM, "bars": TOTAL_BARS, "sections": cues, "file": "/assets/audio/miles-score.mp3"}
    (OUT_DIR / "miles-score.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Terminé en {time.time() - t_start:.1f}s.")


if __name__ == "__main__":
    main()
