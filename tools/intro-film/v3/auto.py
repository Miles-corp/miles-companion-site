"""Automatiseur du film MILES v3 - « L'idee prend corps » (32 s, 4K 120 fps).

Etapes prevues :
  status                 etat des lieux (look-dev, rendus, assets, disques)
  assets                 verification Blender / ffmpeg / libs / assets CC0 / polices
  lookdev [--shots ...]  stills de look : rendu Cycles + etalonnage + end-card + planche
  compose                relance la composition (end-card, legendes, projection, planche)
  render --shot N [...]  rendu par lots avec reprise (render_film.py via Blender ; plan 10 : render_endcard.py 2D via Python)
  encode --shot N [...]  encodage ffmpeg d'un plan (graded/ ou shots/shotNN/png) -> final/shotNN.mp4
  assemble               concatene les 10 plans encodes + muxe la bande-son 32 s -> mp4 final

Sorties lourdes (animatique, preuves, rendu final) : hors C: par defaut
(D:/MILES-film-v3, surchargeable avec MILES_V3_OUT ou --out-root).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent          # tools/intro-film/v3
ROOT = HERE.parent                              # tools/intro-film
REPO = ROOT.parents[1]                          # miles-companion-site
SPEC_PATH = HERE / "film_spec.json"
LOOKDEV = ROOT / "build" / "v3"
LOOK_PNG = LOOKDEV / "lookdev" / "png"
LOGS = LOOKDEV / "logs"
ASSETS = LOOKDEV / "assets"
BLENDER_DEFAULT = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"


# --------------------------------------------------------------------------
def log(msg: str, logfile: Path | None = None):
    line = f"[{dt.datetime.now().strftime('%H:%M:%S')}] {msg}"
    print(line, flush=True)
    if logfile is not None:
        logfile.parent.mkdir(parents=True, exist_ok=True)
        with open(logfile, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")


def load_spec() -> dict:
    spec = json.loads(SPEC_PATH.read_text(encoding="utf-8"))
    total = sum(int(s["frames"]) for s in spec["shots"])
    assert total == int(spec["total_frames"]) == int(round(spec["fps"] * spec["duration_s"])), (total, spec["total_frames"])
    return spec


def out_root(spec: dict) -> Path:
    p = Path(os.environ.get("MILES_V3_OUT") or spec.get("out_root") or "C:/MILES-film-v3")
    # si le disque cible n'est pas monte (SSD E: debranche), repli sur C:
    anchor = Path(p.anchor) if p.anchor else None
    if anchor is not None and not anchor.exists():
        fb = Path("C:/MILES-film-v3")
        print(f"[auto] disque {p.anchor} absent -> repli sur {fb} (definir MILES_V3_OUT pour forcer)")
        return fb
    return p


def find_exe(name: str, default: str | None = None) -> str | None:
    if default and Path(default).exists():
        return default
    w = shutil.which(name)
    if w:
        return w
    if name == "ffmpeg":
        base = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
        hits = list(base.glob("*FFmpeg*/**/bin/ffmpeg.exe")) if base.exists() else []
        if hits:
            return str(hits[0])
    return None


def blender_exe() -> str | None:
    return find_exe("blender", BLENDER_DEFAULT)


def parse_ids(tokens: str, lo: int = 1, hi: int = 9) -> list[int]:
    out = []
    for tok in tokens.split(","):
        tok = tok.strip()
        if not tok:
            continue
        if "-" in tok:
            a, b = tok.split("-", 1)
            out.extend(range(int(a), int(b) + 1))
        else:
            out.append(int(tok))
    return [i for i in out if lo <= i <= hi]


def run(cmd: list[str], logfile: Path, cwd: Path = ROOT, env: dict | None = None) -> int:
    log("RUN " + " ".join(f'"{c}"' if " " in c else c for c in cmd[:8]) + (" ..." if len(cmd) > 8 else ""), logfile)
    e = os.environ.copy()
    e["PYTHONIOENCODING"] = "utf-8"
    if env:
        e.update(env)
    tail: list[str] = []
    logfile.parent.mkdir(parents=True, exist_ok=True)
    with open(logfile, "a", encoding="utf-8") as fh:
        # flux en direct vers le log (progression visible pendant les lots)
        proc = subprocess.Popen(cmd, cwd=str(cwd), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors="replace", env=e)
        assert proc.stdout is not None
        for raw in proc.stdout:
            line = raw.rstrip("\r\n")
            for part in line.split("\r"):
                if part.strip():
                    fh.write("    " + part + "\n")
            fh.flush()
            tail.append(line)
            tail = tail[-25:]
        rc = proc.wait()
    if rc != 0:
        log(f"ECHEC rc={rc} (voir {logfile})", logfile)
        for line in tail[-8:]:
            log("    " + line, logfile)
    return rc


def free_gb(path: Path) -> float | None:
    try:
        p = path if path.exists() else path.anchor and Path(path.anchor) or Path(".")
        return round(shutil.disk_usage(str(p)).free / (1024 ** 3), 1)
    except Exception:
        return None


# --------------------------------------------------------------------------
def cmd_status(args) -> int:
    spec = load_spec()
    out = out_root(spec)
    print(f"{spec['title']} - {spec['fps']} fps - {spec['duration_s']} s - {spec['total_frames']} images - {spec['resolution'][0]}x{spec['resolution'][1]}")
    print(f"Sorties lourdes : {out}   (C: libre {free_gb(Path('C:/'))} Go | disque cible libre {free_gb(out)} Go)")
    print("")
    print(f"{'#':>2}  {'plan':30s} {'debut':>6} {'fin':>5} {'img':>4}  {'lookdev':>7} {'anim':>5} {'preuve':>6} {'final':>9}  {'png final':>9}")
    ok_look = 0
    total_final = 0
    for s in spec["shots"]:
        sid = int(s["id"])
        look = "OK" if (LOOK_PNG / f"shot{sid:02d}.png").exists() else "-"
        ok_look += look == "OK"
        anim = len(list((out / "animatic" / f"shot{sid:02d}").glob("*.png"))) if (out / "animatic").exists() else 0
        proof = len(list((out / "proofs" / f"shot{sid:02d}").glob("*.png"))) if (out / "proofs").exists() else 0
        fin_dir = out / "shots" / f"shot{sid:02d}" / "png"
        fin = len(list(fin_dir.glob("*.png"))) if fin_dir.exists() else 0
        total_final += fin
        pct = f"{100 * fin / s['frames']:.0f}%" if fin else "-"
        print(f"{sid:>2}  {s['title'][:30]:30s} {s['start_s']:>6.1f} {s['end_s']:>5.1f} {s['frames']:>4}  {look:>7} {anim:>5} {proof:>6} {fin:>4} {pct:>4}  {fin:>9}")
    print("")
    board = LOOKDEV / "lookdev" / "board" / "planche_look_v3.png"
    print(f"Planche look-dev : {'OK' if board.exists() else 'absente'} -> {board}")
    print(f"Look-dev stills  : {ok_look}/{len(spec['shots'])}")
    print(f"Rendu final      : {total_final}/{spec['total_frames']} images ({100 * total_final / spec['total_frames']:.1f}%)")
    return 0


def cmd_assets(args) -> int:
    spec = load_spec()
    logf = LOGS / "assets.log"
    checks: list[tuple[str, bool, str]] = []
    bl = blender_exe()
    checks.append(("Blender 5.3", bool(bl), bl or "introuvable"))
    ff = find_exe("ffmpeg")
    checks.append(("ffmpeg", bool(ff), ff or "introuvable"))
    for mod in ["numpy", "scipy", "cv2", "PIL", "fontTools", "OpenEXR", "skimage"]:
        try:
            __import__(mod)
            checks.append((f"python {mod}", True, "OK"))
        except Exception as exc:
            checks.append((f"python {mod}", False, repr(exc)[:60]))
    try:
        __import__("numba")
        checks.append(("python numba (option)", True, "OK"))
    except Exception:
        checks.append(("python numba (option)", False, "absent - pip install numba"))
    checks.append(("tesseract OCR (option)", bool(find_exe("tesseract")), find_exe("tesseract") or "absent - QA OCR end-card"))
    for label, path in [
        ("agx.npz (LUT AgX)", ROOT / "assets" / "agx.npz"),
        ("miles-text.glb", REPO / "public" / "assets" / "models" / "miles-text.glb"),
        ("miles-box.glb", REPO / "public" / "assets" / "models" / "miles-box.glb"),
        ("STL source Couvercle.stl", Path(r"C:\Users\StanC\Desktop\Milescorp\CLIP\Couvercle.stl")),
        ("HDRI studio_kontrast_01", ASSETS / "hdri" / "studio_kontrast_01_2k.hdr"),
        ("HDRI miles_dark_studio", ASSETS / "hdri" / "miles_dark_studio_2k.hdr"),
        ("HDRI photo_studio_loft_hall", ASSETS / "hdri" / "photo_studio_loft_hall_2k.hdr"),
        ("HDRI kloofendal puresky", ASSETS / "hdri" / "kloofendal_48d_partly_cloudy_puresky_2k.hdr"),
        ("HDRI blue_photo_studio", ASSETS / "hdri" / "blue_photo_studio_2k.hdr"),
        ("plante potted_plant_01", ASSETS / "models" / "potted_plant_01" / "potted_plant_01.gltf"),
        ("plante potted_plant_02", ASSETS / "models" / "potted_plant_02" / "potted_plant_02.gltf"),
        ("plante potted_plant_04", ASSETS / "models" / "potted_plant_04" / "potted_plant_04.gltf"),
        ("mobilier sofa_02", ASSETS / "models" / "sofa_02" / "sofa_02.gltf"),
        ("mobilier coffee_table_round_01", ASSETS / "models" / "coffee_table_round_01" / "coffee_table_round_01.gltf"),
        ("police Fraunces (convertie)", ASSETS / "fonts" / "Fraunces.ttf"),
        ("wordmark miles_word.png", LOOKDEV / "lookdev" / "word" / "miles_word.png"),
    ]:
        checks.append((label, path.exists(), str(path)))
    for label, ok, info in checks:
        log(f"[{'OK' if ok else '--'}] {label:34s} {info}", logf)
    missing = [label for label, ok, _ in checks if not ok]
    log(f"MISSING={len(missing)} " + (", ".join(missing) if missing else "-"), logf)
    out = out_root(spec)
    log(f"Disque C: libre {free_gb(Path('C:/'))} Go | {out} libre {free_gb(out)} Go", logf)
    return 0 if not missing or all("option" in m for m in missing) else 1


def cmd_lookdev(args) -> int:
    spec = load_spec()
    ids = parse_ids(args.shots, 1, 9)
    bl = blender_exe()
    if not bl:
        print("Blender introuvable")
        return 2
    logf = LOGS / "lookdev.log"
    log(f"LOOKDEV shots={ids} res={args.res} samples={args.samples}", logf)
    rc = run([bl, "-b", "-P", str(HERE / "lookdev.py"), "--", "--shots", ",".join(str(i) for i in ids),
              "--res", args.res, "--samples", str(args.samples)], logf)
    if rc != 0:
        return rc
    rc = run([sys.executable, str(HERE / "post_stills.py"), "--shots", ",".join(str(i) for i in ids)], logf)
    if rc != 0:
        return rc
    word = LOOKDEV / "lookdev" / "word" / "miles_word.png"
    if (not word.exists()) or args.word:
        rc = run([bl, "-b", "-P", str(HERE / "render_word.py")], logf)
        if rc != 0:
            return rc
    rc = run([sys.executable, str(HERE / "compose_stills.py")], logf)
    if rc == 0:
        log("LOOKDEV OK -> " + str(LOOKDEV / "lookdev" / "board" / "planche_look_v3.png"), logf)
    return rc


def cmd_compose(args) -> int:
    logf = LOGS / "compose.log"
    return run([sys.executable, str(HERE / "compose_stills.py")], logf)


def cmd_render(args) -> int:
    """Rendu par lots avec reprise.

    Plans 3D : Blender + v3/render_film.py. Plan 10 (end-card 2D) : Python
    systeme + v3/render_endcard.py (PIL/numpy, sans Blender).
    """
    spec = load_spec()
    out = out_root(spec)
    shots = [s for s in spec["shots"] if int(s["id"]) == int(args.shot)]
    if not shots:
        print("plan inconnu", args.shot)
        return 2
    shot = shots[0]
    sid = int(shot["id"])
    is_endcard = sid == 10
    if is_endcard:
        renderer = HERE / "render_endcard.py"
        if not renderer.exists():
            print("render_endcard.py absent : le plan 10 (end-card animee) n'est pas disponible.")
            return 2
        bl = None
    else:
        renderer = HERE / "render_film.py"
        if not renderer.exists():
            print("render_film.py absent : l'animation des plans n'est pas encore implementee.")
            print("Etape suivante : ecrire v3/render_film.py (scenes animees + camera), puis relancer auto.py render.")
            return 2
        bl = blender_exe()
        if not bl:
            print("Blender introuvable")
            return 2
    stage_dir = {"final": out / "shots" / f"shot{sid:02d}" / "png", "proofs": out / "proofs" / f"shot{sid:02d}",
                 "animatic": out / "animatic" / f"shot{sid:02d}"}[args.stage]
    stage_dir.mkdir(parents=True, exist_ok=True)
    a = args.start if args.start is not None else 0
    b = args.end if args.end is not None else int(shot["frames"]) - 1
    logf = LOGS / f"render_shot{sid:02d}.log"
    rx, ry = args.res
    total_done = 0
    pre = sum(1 for i in range(a, b + 1)
              if (stage_dir / f"shot{sid:02d}_{i:04d}.png").exists()
              and (stage_dir / f"shot{sid:02d}_{i:04d}.png").stat().st_size > 1000)
    if is_endcard:
        log(f"RENDER shot={sid} stage={args.stage} frames={a}-{b} res={rx}x{ry} renderer=render_endcard.py "
            f"(2D PIL/numpy, sans Blender) deja={pre}/{b - a + 1} chunk={args.chunk} -> {stage_dir}", logf)
    else:
        log(f"RENDER shot={sid} stage={args.stage} frames={a}-{b} res={rx}x{ry} samples={args.samples} "
            f"deja={pre}/{b - a + 1} chunk={args.chunk} -> {stage_dir}", logf)
    f = a
    while f <= b:
        frame_path = stage_dir / f"shot{sid:02d}_{f:04d}.png"
        # reprise : ignorer les fichiers absents ou tronques (< 1000 octets)
        if not args.force and frame_path.exists() and frame_path.stat().st_size > 1000:
            f += 1
            continue
        end = min(b, f + args.chunk - 1)
        if is_endcard:
            cmd = [sys.executable, str(renderer), "--shot", str(sid), "--start", str(f), "--end", str(end),
                   "--res", f"{rx}x{ry}", "--out", str(stage_dir), "--stage", args.stage]
            if args.force:
                cmd.append("--force")
        else:
            cmd = [bl, "-b", "-P", str(renderer), "--", "--shot", str(sid), "--start", str(f), "--end", str(end),
                   "--res", f"{rx}x{ry}", "--samples", str(args.samples), "--out", str(stage_dir), "--stage", args.stage]
        rc = run(cmd, logf)
        if rc != 0:
            log(f"lot {f}-{end} echoue, arret (reprise possible avec la meme commande)", logf)
            return rc
        total_done += end - f + 1
        f = end + 1
        log(f"lot termine, {total_done} image(s) demandee(s) - reprise a l'image {f}", logf)
    log(f"RENDER OK shot={sid} stage={args.stage} -> {stage_dir}", logf)
    return 0


def cmd_encode(args) -> int:
    spec = load_spec()
    ff = find_exe("ffmpeg")
    if not ff:
        print("ffmpeg introuvable")
        return 2
    out = out_root(spec)
    ids = [int(s["id"]) for s in spec["shots"]] if args.shot == "all" else [int(args.shot)]
    (out / "final").mkdir(parents=True, exist_ok=True)
    rc_all = 0
    for sid in ids:
        src = out / "graded" / f"shot{sid:02d}"
        if not src.exists() or not any(src.glob("*.png")):
            # repli : les rendus finaux PNG AgX de render_film.py / render_endcard.py sont deja etalonnes
            alt = out / "shots" / f"shot{sid:02d}" / "png"
            if alt.exists() and any(alt.glob("*.png")):
                src = alt
            else:
                print(f"shot{sid:02d}: aucune image (ni {out / 'graded' / f'shot{sid:02d}'} ni {alt})")
                rc_all = 1
                continue
        dst = out / "final" / f"shot{sid:02d}.mp4"
        cmd = [ff, "-hide_banner", "-loglevel", "warning", "-y", "-framerate", str(spec["fps"]),
               "-i", str(src / f"shot{sid:02d}_%04d.png"),
               "-c:v", "libx264", "-preset", "slow", "-crf", str(args.crf), "-pix_fmt", "yuv420p",
               "-movflags", "+faststart", str(dst)]
        logf = LOGS / f"encode_shot{sid:02d}.log"
        rc = run(cmd, logf)
        log(f"ENCODE shot{sid:02d} rc={rc} -> {dst}", logf)
        rc_all = rc_all or rc
    return rc_all


def cmd_assemble(args) -> int:
    """Concatene les 10 plans encodes (final/shotNN.mp4) et muxe la bande-son 32 s."""
    spec = load_spec()
    ff = find_exe("ffmpeg")
    if not ff:
        print("ffmpeg introuvable")
        return 2
    out = out_root(spec)
    final_dir = out / "final"
    missing = [int(s["id"]) for s in spec["shots"] if not (final_dir / f"shot{int(s['id']):02d}.mp4").exists()]
    if missing:
        print("Plans manquants (encoder d'abord avec auto.py encode --shot all) :", missing)
        return 1
    audio = Path(args.audio) if args.audio else out / "audio" / "miles_v3_audio_master.wav"
    if not audio.exists():
        print("Bande-son introuvable :", audio)
        return 1
    concat = final_dir / "concat.txt"
    concat.write_text("".join(f"file 'shot{int(s['id']):02d}.mp4'\n" for s in spec["shots"]), encoding="utf-8")
    dst = Path(args.out) if args.out else final_dir / "MILES_v3_1-idee-prend-corps_3840x2160_120fps.mp4"
    logf = LOGS / "assemble.log"
    cmd = [ff, "-hide_banner", "-loglevel", "warning", "-y", "-f", "concat", "-safe", "0",
           "-i", str(concat), "-i", str(audio), "-map", "0:v:0", "-map", "1:a:0",
           "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-ar", "48000",
           "-movflags", "+faststart", "-shortest", str(dst)]
    rc = run(cmd, logf)
    if rc == 0:
        log(f"ASSEMBLE OK -> {dst}", logf)
    return rc


def main() -> int:
    ap = argparse.ArgumentParser(description="Automatiseur du film MILES v3")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="etat des lieux")
    sub.add_parser("assets", help="verification des outils et assets")

    p_look = sub.add_parser("lookdev", help="stills de look + etalonnage + planche")
    p_look.add_argument("--shots", default="1-9", help="ex. 1-9 ou 3,4,9")
    p_look.add_argument("--res", default="1280x720")
    p_look.add_argument("--samples", type=int, default=40)
    p_look.add_argument("--word", action="store_true", help="forcer le rendu du wordmark")

    sub.add_parser("compose", help="recomposer end-card / legendes / projection / planche")

    p_ren = sub.add_parser("render", help="rendu par lots avec reprise (render_film.py ou render_endcard.py pour le plan 10)")
    p_ren.add_argument("--shot", type=int, required=True)
    p_ren.add_argument("--start", type=int, default=None)
    p_ren.add_argument("--end", type=int, default=None)
    p_ren.add_argument("--res", default="3840x2160")
    p_ren.add_argument("--samples", type=int, default=None)
    p_ren.add_argument("--chunk", type=int, default=100)
    p_ren.add_argument("--stage", choices=["final", "proofs", "animatic"], default="final")
    p_ren.add_argument("--force", action="store_true")

    p_enc = sub.add_parser("encode", help="encodage ffmpeg d'un plan")
    p_enc.add_argument("--shot", required=True, help="numero de plan ou 'all'")
    p_enc.add_argument("--crf", type=int, default=15)

    p_asm = sub.add_parser("assemble", help="concatene les 10 plans + muxe la bande-son 32 s")
    p_asm.add_argument("--audio", default=None, help="wav/mp3 de bande-son (defaut : out/audio/miles_v3_audio_master.wav)")
    p_asm.add_argument("--out", default=None, help="mp4 final de sortie")

    args = ap.parse_args()
    if args.cmd == "status":
        return cmd_status(args)
    if args.cmd == "assets":
        return cmd_assets(args)
    if args.cmd == "lookdev":
        return cmd_lookdev(args)
    if args.cmd == "compose":
        return cmd_compose(args)
    if args.cmd == "render":
        if args.samples is None:
            spec = load_spec()
            args.samples = int(spec["samples"].get("final", 32))
        rx, ry = (int(v) for v in args.res.lower().split("x"))
        args.res = (rx, ry)
        return cmd_render(args)
    if args.cmd == "encode":
        return cmd_encode(args)
    if args.cmd == "assemble":
        return cmd_assemble(args)
    return 2


if __name__ == "__main__":
    sys.exit(main())
