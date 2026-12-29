#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tests rapides de la bande-son MILES v3 (v3/audio.py).

Exécution :
    python v3\\test_audio.py
    set MILES_AUDIO_OUT=D:\\autre\\dossier   (optionnel, sinon E:\\MILES-film-v3\\audio)

Les tests « master rendu » sont ignorés (skip) si le WAV maître n'a pas encore
été généré. Les tests unitaires (loudness BS.1770, limiteur, WAV 24 bits,
cohérence de la timeline) tournent toujours.
"""

from __future__ import annotations

import json
import math
import os
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import audio  # noqa: E402

OUT_DIR = Path(os.environ.get("MILES_AUDIO_OUT", str(audio.DEFAULT_OUT)))
WAV_PATH = OUT_DIR / audio.MASTER_WAV
REPORT_PATH = OUT_DIR / audio.REPORT_JSON


def rms_db(x: np.ndarray) -> float:
    return audio.lin_to_db(math.sqrt(float(np.mean(x ** 2))))


class TestLoudnessAndLimiter(unittest.TestCase):
    def test_bs1770_sine_calibration(self):
        """997 Hz, amplitude 0,1 (−20 dBFS crête) : −20,0 LUFS en stéréo, −23,01 en mono."""
        sr = audio.SR
        t = np.arange(sr * 4, dtype=np.float64) / sr
        s = 0.1 * np.sin(2.0 * np.pi * 997.0 * t)
        stereo = np.stack([s, s], axis=1)
        mono = np.stack([s, np.zeros_like(s)], axis=1)
        self.assertAlmostEqual(audio.integrated_lufs(stereo), -20.0, delta=0.15)
        self.assertAlmostEqual(audio.integrated_lufs(mono), -23.01, delta=0.15)

    def test_limiter_never_overshoots(self):
        rng = np.random.default_rng(7)
        x = 0.3 * rng.standard_normal((audio.SR * 2, 2))
        x[audio.SR // 2, 0] = 2.5
        x[audio.SR, 1] = -3.1
        ceiling = audio.db_to_lin(-1.15)
        y, gr = audio.soft_limiter(x, ceiling)
        self.assertLessEqual(float(np.max(np.abs(y))), ceiling + 1e-9)
        self.assertGreater(gr, 0.0)

    def test_wav24_roundtrip(self):
        rng = np.random.default_rng(11)
        x = 0.8 * rng.uniform(-1.0, 1.0, size=(4800, 2))
        x[0, 0] = 0.0
        x[-1, :] = 0.0
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "t.wav"
            audio.write_wav_24(p, x)
            y, sr, sw, ch, nf = audio.read_wav(p)
        self.assertEqual((sr, sw, ch, nf), (audio.SR, 3, 2, 4800))
        self.assertLess(float(np.max(np.abs(y - x))), 2.0 / 8388608.0)

    def test_high_shelf_neutral_and_boost(self):
        x = np.ones((4800, 2)) * 0.1
        y0 = audio.high_shelf(x, 0.0, 4500.0)
        self.assertTrue(np.allclose(x, y0))
        y1 = audio.high_shelf(x, 2.5, 4500.0)  # gain DC ≈ 0 dB conservé après transitoire
        self.assertAlmostEqual(float(y1[-1, 0]), 0.1, delta=0.005)


class TestTimelineAndCues(unittest.TestCase):
    def test_shots_and_cues_cover_32s(self):
        shots = audio.load_shots()
        self.assertEqual(len(shots), 10)
        self.assertEqual(shots[0]["start_s"], 0.0)
        self.assertEqual(shots[-1]["end_s"], 32.0)
        for a, b in zip(shots, shots[1:]):
            self.assertAlmostEqual(a["end_s"], b["start_s"], places=6)
        cues = audio.CUES
        self.assertEqual(len(cues), 9)
        self.assertEqual(cues[0]["t0"], 0.0)
        self.assertEqual(cues[-1]["t1"], 32.0)
        for a, b in zip(cues, cues[1:]):
            self.assertAlmostEqual(a["t1"], b["t0"], places=6)
        self.assertEqual(audio.N_SAMPLES, 1_536_000)
        self.assertEqual(len(audio.FELT), len(set((t, m) for t, m, *_ in audio.FELT)))
        # Le thème MILES compte 5 notes
        self.assertEqual(len(audio.LETTERS), 5)

    def test_small_render_is_finite(self):
        """Vérifie que chaque brique de synthèse produit un signal fini et borné."""
        rng = np.random.default_rng(1)
        self.assertTrue(np.all(np.isfinite(audio.felt_wave(69, 1.5, 0.55, rng))))
        self.assertTrue(np.all(np.isfinite(audio.bell_wave(84, 1.2, 3.47, 1.0, rng))))
        self.assertTrue(np.all(np.isfinite(audio.pluck_wave(72, 0.4, 0.5, rng))))
        self.assertTrue(np.all(np.isfinite(audio.tick_wave(rng))))
        pad = audio.make_pad_wave(audio.SR, [50, 57, 65], 1500.0, 1.6, 5.0, 0.8, rng)
        self.assertTrue(np.all(np.isfinite(pad)))
        self.assertAlmostEqual(math.sqrt(float(np.mean(pad ** 2))), 1.0, delta=0.05)


@unittest.skipUnless(WAV_PATH.exists(), f"master absent ({WAV_PATH}) — lancer v3/audio.py d'abord")
class TestRenderedMaster(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.x, cls.sr, cls.sw, cls.ch, cls.nf = audio.read_wav(WAV_PATH)
        cls.report = json.loads(REPORT_PATH.read_text(encoding="utf-8")) if REPORT_PATH.exists() else {}

    def test_format_and_duration(self):
        self.assertEqual(self.sr, 48_000)
        self.assertEqual(self.sw, 3)       # 24 bits
        self.assertEqual(self.ch, 2)       # stéréo
        self.assertEqual(self.nf, 1_536_000)
        self.assertEqual(self.x.shape, (1_536_000, 2))
        self.assertAlmostEqual(self.nf / self.sr, 32.0, places=9)

    def test_finite_peak_and_loudness(self):
        self.assertTrue(np.all(np.isfinite(self.x)))
        peak = float(np.max(np.abs(self.x)))
        self.assertLessEqual(audio.lin_to_db(peak), audio.PEAK_CEILING_DBFS + 1e-6)
        lufs = audio.integrated_lufs(self.x)
        self.assertGreaterEqual(lufs, audio.TARGET_LUFS - 0.5)
        self.assertLessEqual(lufs, audio.TARGET_LUFS + 0.5)

    def test_no_silent_gap_and_clean_edges(self):
        sr = self.sr
        p2 = np.mean(self.x ** 2, axis=1)
        w = int(0.5 * sr)
        hop = int(0.1 * sr)
        cs = np.concatenate([[0.0], np.cumsum(p2)])
        starts = np.arange(0, len(self.x) - w + 1, hop)
        db = 10.0 * np.log10(np.maximum((cs[starts + w] - cs[starts]) / w, 1e-30))
        times = (starts + w / 2.0) / sr
        body = times <= 31.0
        self.assertGreater(float(np.min(db[body])), -50.0)
        self.assertEqual(int(np.sum(db < -50.0)), 0)
        # Démarrage et fin propres
        self.assertLessEqual(abs(float(self.x[0, 0])), 1e-6)
        self.assertLessEqual(float(np.max(np.abs(self.x[-1]))), 1e-6)
        self.assertLess(rms_db(self.x[-int(0.25 * sr):]), -40.0)
        # Fondu de sortie : la fin est strictement plus basse que le corps
        self.assertLess(rms_db(self.x[-sr:]), rms_db(self.x[int(28.5 * sr):int(29.5 * sr)]))

    def test_report_consistency(self):
        self.assertTrue(self.report, "rapport JSON absent ou illisible")
        self.assertTrue(self.report["checks"]["ok"])
        m = self.report["measurements"]
        peak = float(np.max(np.abs(self.x)))
        self.assertAlmostEqual(m["peak_dbfs"], audio.lin_to_db(peak), delta=0.02)
        self.assertAlmostEqual(m["integrated_lufs_bs1770"], audio.integrated_lufs(self.x), delta=0.05)
        self.assertEqual(m["frames"], 1_536_000)
        self.assertTrue(m["finite"])
        self.assertEqual(len(m["per_shot"]), 10)
        ff = m.get("ffmpeg_ebur128") or {}
        if "integrated_lufs" in ff:
            self.assertAlmostEqual(ff["integrated_lufs"], audio.TARGET_LUFS, delta=0.6)
            self.assertLessEqual(ff["true_peak_dbfs"], audio.PEAK_CEILING_DBFS + 0.05)

    def test_files_present(self):
        for name in (audio.MASTER_WAV, audio.REPORT_JSON, audio.CUE_SHEET_MD):
            p = OUT_DIR / name
            self.assertTrue(p.exists() and p.stat().st_size > 0, f"{name} manquant")
        cue = (OUT_DIR / audio.CUE_SHEET_MD).read_text(encoding="utf-8")
        for needle in ("0.0–5.5", "13.0–15.5", "27.5–32.0", "A–C–F–E–D", "-16.0 LUFS", "32,000 s"):
            self.assertIn(needle, cue)
        enc = self.report.get("encodings", {})
        for name in (audio.MASTER_MP3, audio.MASTER_M4A):
            if isinstance(enc.get(name), dict) and enc[name].get("ok"):
                p = OUT_DIR / name
                self.assertTrue(p.exists() and p.stat().st_size > 50_000, f"{name} vide")


if __name__ == "__main__":
    unittest.main(verbosity=2)
