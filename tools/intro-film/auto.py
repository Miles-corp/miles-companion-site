#!/usr/bin/env python3
"""auto.py — l'automatiseur du film d'ouverture MILES v2.

Chaîne : rendu Blender Cycles GPU en EXR linéaire (par lots, reprise) →
post-traitement linéaire (post.py : halo, poussière, glare PSF, LUT AgX,
étalonnage, grain, blanc final) → encodage web (MP4 H.264, WebM VP9, 720p,
poster WebP) → QA ffprobe + luminosité.

Commandes :
  python auto.py preview                 # 24 images clés 720p + heros 1440p + animatique 640p
  python auto.py preview --skip-animatic
  python auto.py final                   # rendu final 1440p60 + post + encode + QA
  python auto.py final --skip-render     # post + encode + QA sur EXR déjà rendus
  python auto.py encode
  python auto.py status

Sorties finales (dépôt site) :
  public/assets/video/miles-intro-v2-1440p.mp4
  public/assets/video/miles-intro-v2-1440p.webm
  public/assets/video/miles-intro-v2-720p.mp4
  public/assets/img/miles-intro-v2-poster.webp

Journal : build/pipeline.log (les sorties détaillées sont dans build/logs/).
Prérequis Python (hors Blender) : numpy, opencv-python, Pillow, OpenEXR.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1] if ROOT.parent.name == "tools" else ROOT
GLB = REPO / "public" / "assets" / "models" / "miles-text.glb"
BUILD = ROOT / "build"
V2 = BUILD / "v2"
LOG_FILE = BUILD / "pipeline.log"
LOGS_DIR = BUILD / "logs"

FRAMES = 372
FPS = 60
DURATION = 6.2
W_FINAL, H_FINAL = 2560, 1440
W_ANIM, H_ANIM = 640, 360
PREFIX = "miles-intro-v2"

PREVIEW_FRAMES = [12, 40, 70, 100, 140, 150, 170, 186, 200, 215, 230, 245,
                  260, 280, 292, 297, 299, 304, 312, 322, 332, 342, 352, 365]
PY = sys.executable


def which_blender() -> str:
    cand = shutil.which("blender")
    if cand:
        return cand
    for p in [
        r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe",
    ]:
        if Path(p).exists():
            return p
    raise SystemExit("Blender introuvable (blender.exe absent du PATH)")


def which_tool(name: str) -> str:
    p = shutil.which(name)
    if p:
        return p
    winget_root = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    if winget_root.exists():
        hits = list(winget_root.glob(f"*FFmpeg*/**/bin/{name}.exe"))
        if hits:
            return str(hits[0])
    raise SystemExit(f"{name} introuvable")


BLENDER = which_blender()
FFMPEG = which_tool("ffmpeg")
FFPROBE = which_tool("ffprobe")


def log(msg: str) -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    with LOG_FILE.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def count_frames(folder: Path, ext: str = ".exr") -> int:
    if not folder.exists():
        return 0
    return sum(1 for p in folder.glob(f"frame_*{ext}") if p.stat().st_size > 1000)


def run_stream(cmd: list[str], log_name: str, progress=None, poll: float = 15.0) -> int:
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    out_log = LOGS_DIR / log_name
    log(f"$ {' '.join(str(c) for c in cmd)}")
    t0 = time.time()
    with out_log.open("w", encoding="utf-8", errors="replace") as fh:
        proc = subprocess.Popen(cmd, cwd=str(ROOT), stdout=fh, stderr=subprocess.STDOUT)
        last = 0.0
        while proc.poll() is None:
            time.sleep(0.5)
            if progress is not None and time.time() - last >= poll:
                last = time.time()
                try:
                    log(f"  ... {progress()} ({time.time() - t0:.0f}s)")
                except Exception:
                    pass
        rc = proc.returncode
    dt = time.time() - t0
    tail = ""
    try:
        lines = out_log.read_text(encoding="utf-8", errors="replace").splitlines()
        tail = " | ".join(lines[-3:])
    except Exception:
        pass
    if rc != 0:
        log(f"ECHEC rc={rc} en {dt:.1f}s — voir {out_log} — {tail}")
    else:
        log(f"OK en {dt:.1f}s — {log_name}")
    return rc


def render_frames(raw_dir: Path, res: str, samples: int, adaptive: float, start: int = 0, end: int = FRAMES - 1,
                  frames: list[int] | None = None, log_prefix: str = "render", chunk: int = 62) -> int:
    raw_dir.mkdir(parents=True, exist_ok=True)
    common = [
        BLENDER, "-b", "-P", str(ROOT / "miles_intro_film.py"), "--",
        "--outdir", str(raw_dir), "--res", res, "--samples", str(samples),
        "--adaptive", str(adaptive), "--resume",
    ]
    if frames is not None:
        rc = run_stream(common + ["--frames", ",".join(str(f) for f in frames)], f"{log_prefix}_keys.log",
                        progress=lambda: f"{count_frames(raw_dir, '.exr')}/{len(frames)} images")
        return rc
    todo = list(range(start, end + 1))
    for attempt in range(3):
        pending = [f for f in todo if not (raw_dir / f"frame_{f:04d}.exr").exists()
                   or (raw_dir / f"frame_{f:04d}.exr").stat().st_size < 1000]
        if not pending:
            break
        log(f"{log_prefix}: {len(pending)} images à rendre ({len(todo) - len(pending)}/{len(todo)} déjà faites)")
        i = 0
        while i < len(pending):
            batch = pending[i:i + chunk]
            runs: list[tuple[int, int]] = []
            s = e = batch[0]
            for f in batch[1:]:
                if f == e + 1:
                    e = f
                else:
                    runs.append((s, e))
                    s = e = f
            runs.append((s, e))
            for (a, b) in runs:
                rc = run_stream(common + ["--start", str(a), "--end", str(b)],
                                f"{log_prefix}_{a:04d}_{b:04d}.log",
                                progress=lambda: f"{count_frames(raw_dir, '.exr')}/{len(todo)} images")
                if rc != 0:
                    log(f"Lot {a}-{b} en erreur (rc={rc}) — reprise après tentative")
                    break
            i += len(batch)
    missing = [f for f in todo if not (raw_dir / f"frame_{f:04d}.exr").exists()]
    if missing:
        log(f"ATTENTION : {len(missing)} images manquantes : {missing[:10]}...")
        return 1
    return 0


def post_frames(raw_dir: Path, graded_dir: Path, workers: int = 4, start: int = 0, end: int = FRAMES - 1,
                log_name: str = "post.log", gain: float = 0.90, sat: float = 1.12) -> int:
    graded_dir.mkdir(parents=True, exist_ok=True)
    cmd = [PY, str(ROOT / "post.py"), "--indir", str(raw_dir), "--outdir", str(graded_dir),
           "--start", str(start), "--end", str(end), "--workers", str(workers), "--resume",
           "--gain", str(gain), "--sat", str(sat)]
    return run_stream(cmd, log_name,
                      progress=lambda: f"{count_frames(graded_dir, '.png')}/{count_frames(raw_dir, '.exr')} post-traitées")


def run_ffmpeg(args: list[str], log_name: str) -> int:
    cmd = [FFMPEG, "-hide_banner", "-loglevel", "warning", "-y"] + args
    return run_stream(cmd, log_name)


def encode_all(graded_dir: Path, out_dir: Path, prefix: str = PREFIX, res: tuple[int, int] = (W_FINAL, H_FINAL),
               webm: bool = True, poster_path: Path | None = None, log_prefix: str = "encode") -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    pattern = str(graded_dir / "frame_%04d.png")
    w, h = res
    results: dict[str, str] = {}

    mp4 = out_dir / f"{prefix}-{h}p.mp4"
    args = [
        "-framerate", str(FPS), "-start_number", "0", "-i", pattern,
        "-vf", "scale=in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-crf", "17",
        "-profile:v", "high", "-level", "5.1", "-movflags", "+faststart",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-an",
        str(mp4),
    ]
    rc = run_ffmpeg(args, f"{log_prefix}_mp4_{h}.log")
    results[str(mp4)] = "ok" if rc == 0 else f"rc={rc}"

    if webm and h >= 1440:
        webm_path = out_dir / f"{prefix}-{h}p.webm"
        args = [
            "-framerate", str(FPS), "-start_number", "0", "-i", pattern,
            "-vf", f"scale={w}:{h}:flags=lanczos,format=yuv420p",
            "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "24",
            "-row-mt", "1", "-tile-columns", "2", "-threads", "8",
            "-deadline", "good", "-cpu-used", "1", "-an",
            str(webm_path),
        ]
        rc = run_ffmpeg(args, f"{log_prefix}_webm_{h}.log")
        results[str(webm_path)] = "ok" if rc == 0 else f"rc={rc}"

    if h >= 1440:
        mp4_720 = out_dir / f"{prefix}-720p.mp4"
        args = [
            "-framerate", str(FPS), "-start_number", "0", "-i", pattern,
            "-vf", "scale=1280:720:flags=lanczos,scale=in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-c:v", "libx264", "-preset", "slow", "-crf", "20",
            "-profile:v", "high", "-level", "4.0", "-movflags", "+faststart",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-an",
            str(mp4_720),
        ]
        rc = run_ffmpeg(args, f"{log_prefix}_mp4_720.log")
        results[str(mp4_720)] = "ok" if rc == 0 else f"rc={rc}"

    if poster_path is not None:
        first = graded_dir / "frame_0000.png"
        if first.exists():
            import cv2
            img = cv2.imread(str(first), cv2.IMREAD_COLOR)
            img = cv2.resize(img, (1600, 900), interpolation=cv2.INTER_AREA)
            poster_path.parent.mkdir(parents=True, exist_ok=True)
            cv2.imwrite(str(poster_path), img, [cv2.IMWRITE_WEBP_QUALITY, 84])
            results[str(poster_path)] = "ok"
            log(f"POSTER -> {poster_path}")
    return results


def probe(path: Path) -> dict:
    cmd = [FFPROBE, "-v", "error", "-select_streams", "v:0",
           "-show_entries", "stream=codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,duration,pix_fmt,profile,level:format=duration,size,bit_rate",
           "-of", "json", str(path)]
    out = subprocess.run(cmd, capture_output=True, text=True)
    try:
        return json.loads(out.stdout)
    except Exception:
        return {"error": out.stderr[-300:]}


def qa_report(files: list[Path], raw_dir: Path, graded_dir: Path, out_json: Path) -> dict:
    import cv2
    report: dict = {"date": time.strftime("%Y-%m-%d %H:%M:%S"), "files": {}, "frames": {}}
    for f in files:
        if not f.exists():
            report["files"][f.name] = {"exists": False}
            continue
        info = probe(f)
        st = (info.get("streams") or [{}])[0]
        fmt = info.get("format") or {}
        report["files"][f.name] = {
            "exists": True,
            "size_bytes": f.stat().st_size,
            "size_mb": round(f.stat().st_size / 1048576, 2),
            "codec": st.get("codec_name"),
            "width": st.get("width"),
            "height": st.get("height"),
            "fps": st.get("r_frame_rate"),
            "frames": st.get("nb_frames"),
            "pix_fmt": st.get("pix_fmt"),
            "duration": float(fmt.get("duration") or st.get("duration") or 0),
        }
    graded = sorted(graded_dir.glob("frame_*.png"))
    lum_samples = []
    for p in graded[::6]:
        im = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)
        if im is not None:
            lum_samples.append(round(float(im.mean()) / 255.0, 4))
    report["frames"] = {
        "raw_exr_count": count_frames(raw_dir, ".exr"),
        "graded_png_count": len(graded),
        "expected": FRAMES,
        "mean_luma_samples": lum_samples[:12],
        "dark_samples": sum(1 for v in lum_samples if v < 0.005),
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    return report


def make_contact_sheet(graded_dir: Path, frames: list[int], out_path: Path, cols: int = 4, cell_w: int = 640) -> None:
    from PIL import Image, ImageDraw
    imgs = []
    for f in frames:
        p = graded_dir / f"frame_{f:04d}.png"
        if p.exists():
            imgs.append((f, Image.open(p).convert("RGB")))
    if not imgs:
        log("contact sheet : aucune image")
        return
    cell_h = int(round(cell_w * imgs[0][1].height / imgs[0][1].width))
    rows = (len(imgs) + cols - 1) // cols
    sheet = Image.new("RGB", (cell_w * cols, cell_h * rows), (2, 3, 8))
    draw = ImageDraw.Draw(sheet)
    for i, (f, im) in enumerate(imgs):
        im = im.resize((cell_w, cell_h), Image.LANCZOS)
        x, y = (i % cols) * cell_w, (i // cols) * cell_h
        sheet.paste(im, (x, y))
        draw.rectangle([x + 6, y + 6, x + 128, y + 24], fill=(2, 3, 8))
        draw.text((x + 10, y + 9), f"f{f}  t={f / FPS:.2f}s", fill=(235, 240, 255))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    log(f"CONTACT SHEET -> {out_path} ({len(imgs)} images)")


def cmd_preview(args) -> int:
    prev = V2 / "preview"
    raw = prev / "keys_exr"
    graded = prev / "keys_png"
    log("=== PREVIEW : 24 images clés 1280x720 28 spp (EXR -> post) ===")
    rc = render_frames(raw, "1280x720", 28, 0.0, frames=PREVIEW_FRAMES, log_prefix="preview_keys", chunk=24)
    if rc != 0:
        return rc
    rc = post_frames(raw, graded, workers=args.workers, log_name="preview_post.log")
    if rc != 0:
        return rc
    make_contact_sheet(graded, PREVIEW_FRAMES, prev / "contact_sheet.png", cols=4, cell_w=640)
    for f, name in [(150, "pose"), (215, "spin"), (290, "exit"), (299, "ignition"), (310, "barre")]:
        src = graded / f"frame_{f:04d}.png"
        if src.exists():
            shutil.copyfile(src, prev / f"key_{name}_f{f:04d}.png")

    if not args.skip_hero:
        log("=== PREVIEW : héros 1440p (images 150 et 310, 64 spp) ===")
        hero_raw = prev / "hero_exr"
        hero_raw.mkdir(parents=True, exist_ok=True)
        cmd = [BLENDER, "-b", "-P", str(ROOT / "miles_intro_film.py"), "--",
               "--outdir", str(hero_raw), "--res", f"{W_FINAL}x{H_FINAL}", "--samples", "64",
               "--frames", "150,310", "--resume"]
        rc = run_stream(cmd, "preview_hero.log")
        if rc == 0:
            rc = post_frames(hero_raw, prev / "hero_png", workers=1, start=150, end=310, log_name="preview_hero_post.log")
            import cv2
            for f, name in [(150, "hero_pose"), (310, "hero_barre")]:
                src = prev / "hero_png" / f"frame_{f:04d}.png"
                if src.exists():
                    dst = prev / f"{name}_1440.png"
                    shutil.copyfile(src, dst)
                    im = cv2.imread(str(dst), cv2.IMREAD_COLOR)
                    cv2.imwrite(str(prev / f"{name}_720.png"), cv2.resize(im, (1280, 720), interpolation=cv2.INTER_AREA))
                    log(f"HERO -> {dst}")

    if not args.skip_animatic:
        log("=== PREVIEW : animatique 640x360 60 fps (372 images, 12 spp EXR -> post) ===")
        anim = V2 / "animatic"
        anim_raw = anim / "exr"
        anim_graded = anim / "png"
        rc = render_frames(anim_raw, f"{W_ANIM}x{H_ANIM}", 12, 0.0, start=0, end=FRAMES - 1,
                           log_prefix="animatic", chunk=124)
        if rc == 0:
            rc = post_frames(anim_raw, anim_graded, workers=args.workers, log_name="animatic_post.log")
        if rc == 0:
            anim_mp4 = prev / "animatic_640.mp4"
            args_ff = [
                "-framerate", str(FPS), "-start_number", "0", "-i", str(anim_graded / "frame_%04d.png"),
                "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                "-movflags", "+faststart", "-an", str(anim_mp4),
            ]
            rc = run_ffmpeg(args_ff, "animatic_encode.log")
            if rc == 0:
                log(f"ANIMATIQUE -> {anim_mp4}")
    log("=== PREVIEW TERMINÉE ===")
    return 0


def cmd_final(args) -> int:
    final = V2 / "final"
    final.mkdir(parents=True, exist_ok=True)
    raw = V2 / "frames_exr"
    graded = V2 / "graded"
    out_dir = Path(args.out) if args.out else (REPO / "public" / "assets" / "video")
    poster = REPO / "public" / "assets" / "img" / f"{PREFIX}-poster.webp"

    if not args.skip_render:
        log(f"=== FINAL v2 : rendu {W_FINAL}x{H_FINAL} 60 fps, {args.samples} spp EXR, {FRAMES} images ===")
        rc = render_frames(raw, f"{W_FINAL}x{H_FINAL}", args.samples, args.adaptive,
                           start=0, end=FRAMES - 1, log_prefix="final", chunk=args.chunk)
        if rc != 0:
            log("Rendu final incomplet — arrêt avant post/encode")
            return rc
    else:
        log("=== FINAL v2 : rendu ignoré (--skip-render) ===")

    rc = post_frames(raw, graded, workers=args.workers, log_name="final_post.log")
    if rc != 0:
        return rc
    n_graded = count_frames(graded, ".png")
    if n_graded < FRAMES:
        log(f"Images post-traitées incomplètes : {n_graded}/{FRAMES}")
        return 1

    log("=== FINAL v2 : encodage web ===")
    results = encode_all(graded, out_dir, prefix=PREFIX, res=(W_FINAL, H_FINAL),
                         webm=not args.no_webm, poster_path=poster, log_prefix="final")
    log(f"ENCODAGE : {json.dumps(results, ensure_ascii=False)}")

    files = [out_dir / f"{PREFIX}-1440p.mp4", out_dir / f"{PREFIX}-1440p.webm",
             out_dir / f"{PREFIX}-720p.mp4", poster]
    report = qa_report(files, raw, graded, final / "qa.json")
    log(f"QA -> {final / 'qa.json'}")
    log(json.dumps(report, indent=2, ensure_ascii=False))
    ok = True
    mp4 = report["files"].get(f"{PREFIX}-1440p.mp4", {})
    if not (mp4.get("width") == W_FINAL and mp4.get("height") == H_FINAL and mp4.get("fps") == "60/1"):
        ok = False
        log("QA FAIL : dimensions ou cadence du MP4 1440p inattendues")
    if not (5.9 <= float(mp4.get("duration") or 0) <= 6.5):
        ok = False
        log("QA FAIL : durée MP4 1440p inattendue")
    log("=== FINAL v2 TERMINÉ : " + ("OK ===" if ok else "AVEC RÉSERVES ==="))
    return 0 if ok else 1


def cmd_status(args) -> int:
    rows = [
        ("v2/preview/keys_exr", V2 / "preview" / "keys_exr", ".exr"),
        ("v2/preview/keys_png", V2 / "preview" / "keys_png", ".png"),
        ("v2/animatic/exr", V2 / "animatic" / "exr", ".exr"),
        ("v2/animatic/png", V2 / "animatic" / "png", ".png"),
        ("v2/frames_exr (final)", V2 / "frames_exr", ".exr"),
        ("v2/graded (final)", V2 / "graded", ".png"),
    ]
    for name, folder, ext in rows:
        log(f"STATUS {name}: {count_frames(folder, ext) if folder.exists() else 0} images")
    out_dir = REPO / "public" / "assets" / "video"
    for f in [f"{PREFIX}-1440p.mp4", f"{PREFIX}-1440p.webm", f"{PREFIX}-720p.mp4"]:
        p = out_dir / f
        log(f"STATUS public {f}: {'OK %.2f Mo' % (p.stat().st_size / 1048576) if p.exists() else 'absent'}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Automatiseur du film d'ouverture MILES v2")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_prev = sub.add_parser("preview")
    p_prev.add_argument("--skip-hero", action="store_true")
    p_prev.add_argument("--skip-animatic", action="store_true")
    p_prev.add_argument("--workers", type=int, default=4)

    p_fin = sub.add_parser("final")
    p_fin.add_argument("--skip-render", action="store_true")
    p_fin.add_argument("--samples", type=int, default=32)
    p_fin.add_argument("--adaptive", type=float, default=0.0)
    p_fin.add_argument("--chunk", type=int, default=62)
    p_fin.add_argument("--workers", type=int, default=4)
    p_fin.add_argument("--no-webm", action="store_true")
    p_fin.add_argument("--out", default="")

    p_enc = sub.add_parser("encode")
    p_enc.add_argument("--in", dest="indir", default=str(V2 / "graded"))
    p_enc.add_argument("--out", dest="outdir", default=str(REPO / "public" / "assets" / "video"))
    p_enc.add_argument("--no-webm", action="store_true")

    sub.add_parser("status")

    args = ap.parse_args()
    log(f"### auto.py v2 {args.cmd} — Python {sys.version.split()[0]} / Blender {BLENDER}")
    if args.cmd == "preview":
        return cmd_preview(args)
    if args.cmd == "final":
        return cmd_final(args)
    if args.cmd == "encode":
        graded = Path(args.indir)
        n = count_frames(graded, ".png")
        if n < FRAMES:
            log(f"Encode refusé : {n}/{FRAMES} images post-traitées dans {graded}")
            return 1
        res = encode_all(graded, Path(args.outdir), prefix=PREFIX, res=(W_FINAL, H_FINAL),
                         webm=not args.no_webm,
                         poster_path=REPO / "public" / "assets" / "img" / f"{PREFIX}-poster.webp",
                         log_prefix="encode")
        log(json.dumps(res, ensure_ascii=False))
        return 0
    if args.cmd == "status":
        return cmd_status(args)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
