"""MILES v3 - plan 10 : end-card animee (2D procedural PIL/numpy, sans Blender).

Genere les 540 images (4,5 s a 120 i/s, 27,5-32,0 s) du plan 10 en reprenant la
direction artistique de compose_stills.make_endcard : fond bleu profond radial +
vignette + grain fin, wordmark MILES chrome glace centre avec halo bleu, filet
fin et textes de signature (« MILESCORP · PRESENTATION », tagline « Deux idees.
Une ambition commune. », « Concu par Stan & Adam », roles, « MILES BOX - EN
DEVELOPPEMENT », URL).

Animation sobre sur 4,5 s :
  - respiration lente du halo et de la lumiere de fond (sinusoide douce, amortie
    pour laisser les ~0,85 dernieres secondes stables) ;
  - glissement vertical + scale tres subtils du wordmark (10 px et 0,8 % a
    1600x900, mis a l'echelle avec la resolution), amortis vers 2,9 s ;
  - un unique reflet glissant traverse le chrome (0,85 -> 2,55 s), sans boucle ;
  - apparition en fondu decalee des lignes de texte (0,10 -> 2,40 s), avec une
    tres legere montee ;
  - grain anime tres leger (seed deterministe par image, sigma 0,004 comme la
    still de reference, applique au fond uniquement pour garder les textes nets) ;
  - fin stable : plus aucun mouvement (hors grain) apres 3,65 s.

Tout est deterministe : meme frame + meme resolution -> meme image (octets).
Les couches de base (fond, halo, ombre, wordmark, masques de texte) sont
precalculees une fois par processus ; chaque image ne recalcule que le fond
anime, le wordmark transforme/reflete et les fondus de texte.

Appele par v3/auto.py render (lots avec reprise) ou directement :

  python v3/render_endcard.py --shot 10 --start 0 --end 539 --res 3840x2160 \
      --out E:/02-Projets/MILES-film-v3/shots/shot10/png --stage final
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent          # tools/intro-film/v3
ROOT = HERE.parent                              # tools/intro-film
REPO = ROOT.parents[1]                          # miles-companion-site
BUILD = ROOT / "build" / "v3"
LOOK = BUILD / "lookdev"
WORD = LOOK / "word" / "miles_word.png"
FONT_DIR = REPO / "public" / "assets" / "fonts"
FRAUNC = BUILD / "assets" / "fonts" / "Fraunces.ttf"

JOST_SEMI = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7mx9IgVG.ttf"
JOST_REG = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7myjJQVG.ttf"
JOST_MED = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7myRJQVG.ttf"
JOST_LIGHT = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7mz9JQVG.ttf"

SHOT = 10
TOTAL_FRAMES = 540
FPS = 120
DURATION_S = TOTAL_FRAMES / FPS          # 4,5 s
SEED = 11                                 # meme graine que make_endcard (frame 0)

# Bornes temporelles de l'animation (secondes, relatives au debut du plan 10)
WORD_SETTLE_T = 2.9
SHIM_T0, SHIM_T1 = 0.85, 2.55
BREATH_PERIOD = 3.6
BREATH_SETTLE_START, BREATH_SETTLE_END = 3.05, 3.65   # ~0,85 s stables a la fin


def default_out() -> Path:
    """Sortie finale par defaut : <out_root film_spec>/shots/shot10/png."""
    try:
        spec = json.loads((HERE / "film_spec.json").read_text(encoding="utf-8"))
        root = spec.get("out_root")
        if root:
            return Path(root) / "shots" / "shot10" / "png"
    except Exception:
        pass
    return Path(r"E:\02-Projets\MILES-film-v3\shots\shot10\png")


def font(path: Path, size: int, variation=None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(path), size)
    if variation is not None:
        try:
            f.set_variation_by_axes(variation)
        except Exception:
            pass
    return f


def clamp01(x: float) -> float:
    return 0.0 if x <= 0.0 else 1.0 if x >= 1.0 else float(x)


def smoothstep(x: float) -> float:
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    y = 1.0 - x
    return 1.0 - y * y * y


# --------------------------------------------------------------------------
# Horloge de l'animation (t en secondes depuis le debut du plan 10)

def breath(t: float) -> float:
    """Respiration lente (1 cycle ~3,6 s), amortie vers 0 avant la fin stable."""
    env = 1.0 - smoothstep((t - BREATH_SETTLE_START) / (BREATH_SETTLE_END - BREATH_SETTLE_START))
    if env <= 0.0:
        return 0.0
    return math.sin(2.0 * math.pi * t / BREATH_PERIOD) * env


def light_level(t: float) -> float:
    """Gain de la lumiere de fond (1.0 = still de reference)."""
    return 1.0 + 0.10 * breath(t)


def halo_level(t: float) -> float:
    """Gain d'alpha du halo bleu (1.0 = still de reference, alpha 0.42)."""
    return 1.0 + 0.20 * breath(t)


def shimmer_state(t: float) -> tuple[float, float] | None:
    """Reflet unique traversant le chrome : (enveloppe, centre normalise) ou None."""
    p = (t - SHIM_T0) / (SHIM_T1 - SHIM_T0)
    if p <= 0.0 or p >= 1.0:
        return None
    env = math.sin(math.pi * p) ** 1.6
    if env <= 1e-4:
        return None
    cx = -0.18 + 1.36 * p
    return env, cx


# --------------------------------------------------------------------------
class EndCardRenderer:
    """Precalcule les couches de base une fois, puis compose chaque image."""

    def __init__(self, W: int, H: int, word_path: Path = WORD):
        if not word_path.exists():
            raise FileNotFoundError(f"wordmark introuvable : {word_path}")
        self.W, self.H = int(W), int(H)
        W, H = self.W, self.H
        # echelle typographique / effets relative a la still de reference 1600x900
        self.s = min(W / 1600.0, H / 900.0)
        s = self.s

        self._build_background()
        self._build_word(word_path)
        self._build_texts()
        self._shim_tint = np.array([0.86, 0.93, 1.0], np.float32)

    # -- fond bleu profond -------------------------------------------------
    def _build_background(self):
        W, H = self.W, self.H
        yy = np.arange(H, dtype=np.float32)[:, None]
        xx = np.arange(W, dtype=np.float32)[None, :]
        nx = (xx / W - 0.5) * 2.0
        ny = (yy / H - 0.5) * 2.0
        top = np.array([0.040, 0.105, 0.32], np.float32)
        bot = np.array([0.004, 0.010, 0.042], np.float32)
        t = np.clip((yy / H - 0.08) / 0.85, 0, 1)[..., None]        # (H,1,1)
        grad = (1.0 - t) * top + t * bot                            # (H,1,3)
        rad = np.exp(-(((nx) / 0.85) ** 2 + ((ny + 0.28) / 0.62) ** 2))   # (H,W)
        diag = np.exp(-(((nx * 0.55 - ny * 0.35) + 0.05) / 0.16) ** 2)     # (H,W)
        rr = np.sqrt(nx * nx + ny * ny)
        vig = 1.0 - 0.34 * np.clip((rr - 0.55) / 0.85, 0, 1) ** 1.3       # (H,W)
        glow_col = np.array([0.012, 0.030, 0.090], np.float32) * 0.55
        diag_col = np.array([0.35, 0.55, 1.0], np.float32) * 0.025

        # bg(k) = static + k * light ; k = 1 redonne exactement make_endcard
        static = grad * 0.55 * vig[..., None]
        static *= 255.0
        self.static255 = static.astype(np.float32, copy=False)

        light = grad * (0.45 * rad)[..., None]
        light += rad[..., None] * glow_col
        light += diag[..., None] * diag_col
        light *= vig[..., None]
        light *= 255.0
        self.light255 = light.astype(np.float32, copy=False)

        del rad, diag, rr, vig, static, light

    # -- wordmark, halo, ombre --------------------------------------------
    def _build_word(self, word_path: Path):
        W, H = self.W, self.H
        s = self.s
        word = Image.open(word_path).convert("RGBA")
        word = word.crop(word.getbbox())
        target_w = int(W * 0.54)
        target_h = int(word.height * target_w / word.width)
        word_s = word.resize((target_w, target_h), Image.LANCZOS)
        wx = (W - target_w) // 2
        wy = int(H * 0.235)
        self.target_w, self.target_h = target_w, target_h
        self.wx, self.wy = wx, wy
        self.word_base = word_s
        alpha = word_s.getchannel("A")
        self.word_alpha_base = alpha
        # marge basse du canevas de transformation sous-pixel (glissement maxi)
        self.word_pad_bottom = int(math.ceil(10.0 * s + 0.008 * target_h / 2.0)) + 3
        self.word_canvas = (target_w, target_h + self.word_pad_bottom)

        # halo bleu doux derriere le mot. On reproduit exactement la construction
        # de make_endcard : un RGBA (70,130,255, alpha du mot) est floute (rayon
        # 36 px a 1600), puis son alpha est multiplie par 0,42. Le RGB floute
        # reste donc proportionnel a alpha (aspect du halo de reference).
        blur_h = 36.0 * s
        pad_h = int(math.ceil(3.0 * blur_h)) + 4
        halo = Image.new("RGBA", (target_w + 2 * pad_h, target_h + 2 * pad_h), (0, 0, 0, 0))
        halo.paste((70, 130, 255, 255), (pad_h, pad_h), alpha)
        halo = halo.filter(ImageFilter.GaussianBlur(blur_h))
        self.halo_rgb = halo.convert("RGB")
        self.halo_alpha = halo.split()[3]
        self.halo_pad = pad_h

        # ombre portee douce (offset +4/+10 px a 1600, blur 16, alpha 0.55)
        blur_s = 16.0 * s
        pad_s = int(math.ceil(3.0 * blur_s)) + 4
        sh = Image.new("L", (target_w + 2 * pad_s, target_h + 2 * pad_s), 0)
        sh.paste(alpha, (pad_s, pad_s))
        sh = sh.filter(ImageFilter.GaussianBlur(blur_s))
        self.shadow_mask = sh.point([int(v * 0.55) for v in range(256)])
        self.shadow_pad = pad_s
        self.shadow_ox = int(round(4.0 * s))
        self.shadow_oy = int(round(10.0 * s))

        # coordonnees normalisees pour le reflet (reutilisees, tronquees par frame)
        self._shim_x = np.linspace(0.0, 1.0, target_w, dtype=np.float32)
        self._shim_y = np.linspace(-0.5, 0.5, target_h, dtype=np.float32)[:, None]

    def word_motion(self, t: float) -> tuple[float, float]:
        """Retourne (ws, dy) : echelle et glissement vertical (px) du wordmark."""
        p = ease_out_cubic(t / WORD_SETTLE_T)
        dy = (1.0 - p) * 10.0 * self.s
        ws = 1.0 - (1.0 - p) * 0.008
        return ws, dy

    def _shimmer_word(self, wt: Image.Image, t: float) -> Image.Image:
        st = shimmer_state(t)
        if st is None:
            return wt
        env, cx = st
        tw, th = wt.size
        xs = self._shim_x[:tw]
        ys = self._shim_y[:th]
        u = (xs[None, :] - cx) + 0.08 * ys
        band = 0.72 * np.exp(-((u / 0.060) ** 2)) + 0.28 * np.exp(-((u / 0.020) ** 2))
        add = env * (0.02 + band * 0.14)
        na = np.array(wt)
        rgb = na[..., :3].astype(np.float32)
        rgb += (add * 255.0)[..., None] * self._shim_tint
        na[..., :3] = np.clip(rgb + 0.5, 0.0, 255.0).astype(np.uint8)
        return Image.fromarray(na, "RGBA")

    # -- masques de texte --------------------------------------------------
    def _text_mask(self, text: str, fnt, tracking: float, y: float, tracked_mode: bool):
        """Rend un texte blanc sur calque L ; retourne (mask, (x, y)).

        La position est calculee en conservant la partie fractionnaire de
        l'origine (comme le dessin direct de make_endcard) pour que le texte
        retombe au pixel pres sur la still de reference une fois les fondus
        termines. Le calque conserve sa marge transparente (montee sous-pixel).
        """
        W = self.W
        s = self.s
        probe = ImageDraw.Draw(Image.new("L", (8, 8)))
        if tracked_mode:
            widths = [probe.textlength(ch, font=fnt) for ch in text]
            total = sum(widths) + tracking * max(0, len(text) - 1)
        else:
            widths = []
            total = probe.textlength(text, font=fnt)
        start_x = W / 2.0 - total / 2.0
        ix0, x_phase = math.floor(start_x), start_x - math.floor(start_x)
        iy0, y_phase = math.floor(y), y - math.floor(y)
        pad = max(4, int(round(12 * s)))
        cw = int(math.ceil(total)) + 2 * pad + 8
        ch = int(math.ceil(fnt.size * 2.2)) + 2 * pad
        tile = Image.new("L", (cw, ch), 0)
        d = ImageDraw.Draw(tile)
        local_y = pad + y_phase
        if tracked_mode:
            x = float(pad) + x_phase
            for ch_, w in zip(text, widths):
                d.text((x, local_y), ch_, font=fnt, fill=255)
                x += w + tracking
        else:
            d.text((float(pad) + x_phase, local_y), text, font=fnt, fill=255)
        bbox = tile.getbbox()
        if bbox is None:
            raise RuntimeError(f"masque de texte vide : {text!r}")
        # on garde la marge pad autour du texte : elle sert au decalage
        # sous-pixel pendant le fondu (montee) et retombe au pixel pres une
        # fois le texte etabli (la marge est transparente).
        pos = (ix0 - pad, iy0 - pad)
        return tile, pos

    def _build_texts(self):
        W, H = self.W, self.H
        s = self.s
        f_eyebrow = font(JOST_SEMI, max(1, int(round(21 * s))))
        if FRAUNC.exists():
            f_tag = font(FRAUNC, max(1, int(round(41 * s))), variation=[72, 420])
        else:
            f_tag = font(JOST_LIGHT, max(1, int(round(38 * s))))
        f_names = font(JOST_SEMI, max(1, int(32 * s)))
        f_roles = font(JOST_REG, max(1, int(19 * s)))
        f_foot = font(JOST_MED, max(1, int(18 * s)))
        f_url = font(JOST_LIGHT, max(1, int(16 * s)))

        y_line = self.wy + self.target_h + int(H * 0.052)
        self.y_line = y_line
        specs = [
            # nom, texte, police, couleur, y, tracking, mode tracked, t0, t1, montee
            ("eyebrow", "MILESCORP  ·  PRÉSENTATION", f_eyebrow, (150, 182, 245),
             int(H * 0.105), 7.0 * s, True, 0.10, 0.75, 6.0 * s),
            ("tagline", "Deux idées. Une ambition commune.", f_tag, (234, 240, 255),
             y_line + 26.0 * s, 0.0, False, 0.50, 1.30, 10.0 * s),
            ("names", "Conçu par Stan & Adam", f_names, (182, 214, 255),
             y_line + 104.0 * s, 0.6 * s, True, 0.85, 1.65, 8.0 * s),
            ("roles", "Stan — Intelligence & site web    ·    Adam — Conception & construction",
             f_roles, (132, 156, 200), y_line + 150.0 * s, 0.0, False, 1.05, 1.85, 8.0 * s),
            ("footer", "MILES BOX — EN DÉVELOPPEMENT", f_foot, (150, 176, 224),
             int(H * 0.885), 4.0 * s, True, 1.45, 2.25, 8.0 * s),
            ("url", "miles-companion.netlify.app", f_url, (104, 128, 176),
             int(H * 0.885) + 30.0 * s, 1.2 * s, True, 1.60, 2.40, 6.0 * s),
        ]
        self.texts = []
        for name, text, fnt, color, y, tracking, tracked_mode, t0, t1, rise in specs:
            mask, pos = self._text_mask(text, fnt, tracking, y, tracked_mode)
            self.texts.append(dict(name=name, mask=mask, pos=pos, color=color,
                                   t0=t0, t1=t1, rise=rise))

    # -- composition d'une image ------------------------------------------
    def render(self, frame_idx: int, profile: dict | None = None) -> Image.Image:
        t = frame_idx / FPS
        W, H = self.W, self.H
        s = self.s
        t_start = time.perf_counter() if profile is not None else 0.0

        # 1. fond anime + grain (seed deterministe par frame)
        rng = np.random.default_rng(SEED + frame_idx)
        arr = self.light255 * np.float32(light_level(t))
        arr += self.static255
        noise = rng.standard_normal((H, W, 1), dtype=np.float32)
        noise *= np.float32(0.004 * 255.0)
        arr += noise
        arr += np.float32(0.5)
        np.clip(arr, 0.0, 255.0, out=arr)
        frame = Image.fromarray(arr.astype(np.uint8), "RGB")
        del arr, noise
        if profile is not None:
            t_bg = time.perf_counter()

        # 2. halo bleu qui respire (suit legerement le glissement du mot)
        settled = t >= WORD_SETTLE_T
        if settled:
            ws, dy = 1.0, 0.0
        else:
            ws, dy = self.word_motion(t)
        hf = halo_level(t)
        lut = [min(255, int(v * 0.42 * hf)) for v in range(256)]
        frame.paste(self.halo_rgb, (self.wx - self.halo_pad, self.wy - self.halo_pad + int(round(dy))),
                    self.halo_alpha.point(lut))

        # 3. ombre portee + wordmark (scale/glissement sous-pixel amortis)
        frame.paste((0, 2, 12),
                    (self.wx + self.shadow_ox - self.shadow_pad,
                     self.wy + int(round(dy)) + self.shadow_oy - self.shadow_pad),
                    self.shadow_mask)
        if settled:
            # etat final : mot non retransforme, identique a la still de reference
            frame.paste(self.word_base, (self.wx, self.wy), self.word_alpha_base)
        else:
            wt = self._shimmer_word(self.word_base, t)
            inv = 1.0 / ws
            coeffs = (inv, 0.0, self.target_w / 2.0 * (1.0 - inv),
                      0.0, inv, self.target_h / 2.0 - (dy + self.target_h / 2.0) * inv)
            canvas = wt.transform(self.word_canvas, Image.Transform.AFFINE, coeffs,
                                  resample=Image.Resampling.BICUBIC)
            frame.paste(canvas, (self.wx, self.wy), canvas.getchannel("A"))
        if profile is not None:
            t_word = time.perf_counter()

        # 4. filet fin + point central (pousses depuis le centre). Dans la still
        # de reference (dessinee sur un calque RGBA puis converti en RGB), les
        # couleurs ressortent opaques : (92,134,224) et (180,210,255).
        p_line = clamp01((t - 0.20) / (1.00 - 0.20))
        if p_line > 0.0:
            a_line = int(255 * smoothstep(p_line))
            half = 230.0 * s * ease_out_cubic(p_line)
            d = ImageDraw.Draw(frame, "RGBA")
            lw = max(1, int(round(1.0 * s)))
            d.line([(W / 2.0 - half, self.y_line), (W / 2.0 + half, self.y_line)],
                   fill=(92, 134, 224, a_line), width=lw)
            p_dot = clamp01((t - 0.45) / (0.95 - 0.45))
            if p_dot > 0.0:
                r = 3.0 * s
                a_dot = int(255 * smoothstep(p_dot))
                d.ellipse([W / 2.0 - r, self.y_line - r, W / 2.0 + r, self.y_line + r],
                          fill=(180, 210, 255, a_dot))

        # 5. lignes de texte en fondu decale (+ legere montee)
        for it in self.texts:
            p = (t - it["t0"]) / (it["t1"] - it["t0"])
            if p <= 0.0:
                continue
            mask = it["mask"]
            x, y = it["pos"]
            if p >= 1.0:
                frame.paste(it["color"], (x, y), mask)
            else:
                k = smoothstep(p)
                if k <= 0.0:
                    continue
                m = mask
                off = it["rise"] * (1.0 - ease_out_cubic(p))
                if off > 0.05:
                    # montee sous-pixel douce (pas de saut d'un pixel)
                    m = m.transform(m.size, Image.Transform.AFFINE,
                                    (1.0, 0.0, 0.0, 0.0, 1.0, -off),
                                    resample=Image.Resampling.BICUBIC)
                if k < 1.0:
                    lut_t = [int(v * k + 0.5) for v in range(256)]
                    m = m.point(lut_t)
                frame.paste(it["color"], (x, y), m)
        if profile is not None:
            t_over = time.perf_counter()
            profile["bg"] = t_bg - t_start
            profile["word"] = t_word - t_bg
            profile["overlays"] = t_over - t_word
            profile["total_compose"] = t_over - t_start
        return frame


# --------------------------------------------------------------------------
def parse_res(res: str) -> tuple[int, int]:
    rx, ry = (int(v) for v in res.lower().split("x"))
    if rx < 16 or ry < 16:
        raise ValueError(res)
    return rx, ry


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="MILES v3 - plan 10 : end-card animee (2D PIL/numpy)")
    ap.add_argument("--shot", type=int, default=SHOT)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=TOTAL_FRAMES - 1)
    ap.add_argument("--res", default="3840x2160")
    ap.add_argument("--out", default=str(default_out()))
    ap.add_argument("--stage", default="final", choices=["final", "proofs", "animatic"])
    ap.add_argument("--force", action="store_true", help="retraiter les images deja presentes")
    ap.add_argument("--compress-level", type=int, default=3, help="compression PNG (0-9 ; 3 = compromis vitesse/taille)")
    ap.add_argument("--profile", action="store_true", help="afficher les temps detailles par image")
    args = ap.parse_args(argv)
    if args.shot != SHOT:
        print(f"RENDER_SHOT_NON_IMPLEMENTE shot={args.shot} (render_endcard.py : plan 10 seulement)")
        return 2
    rx, ry = parse_res(args.res)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    try:
        renderer = EndCardRenderer(rx, ry)
    except Exception as exc:
        print(f"ENDCARD_INIT_ECHEC res={rx}x{ry} : {exc!r}", flush=True)
        return 2
    init_s = time.time() - t0
    print(f"ENDCARD shot={SHOT} stage={args.stage} res={rx}x{ry} frames={args.start}-{args.end} "
          f"out={out} init={init_s:.2f}s", flush=True)

    done = 0
    skipped = 0
    last_t = time.time()
    for f in range(args.start, args.end + 1):
        if not (0 <= f < TOTAL_FRAMES):
            continue
        dst = out / f"shot{SHOT:02d}_{f:04d}.png"
        if not args.force and dst.exists() and dst.stat().st_size > 1000:
            skipped += 1
            continue
        prof = {} if args.profile else None
        frame = renderer.render(f, profile=prof)
        tmp = dst.with_name(dst.name + ".part")
        frame.save(tmp, format="PNG", compress_level=int(args.compress_level))
        tmp.replace(dst)
        done += 1
        now = time.time()
        if args.profile and prof:
            print(f"PROFILE frame={f} bg={prof['bg']:.3f}s word={prof['word']:.3f}s "
                  f"overlays={prof['overlays']:.3f}s compose={prof['total_compose']:.3f}s "
                  f"save={now - last_t - prof['total_compose']:.3f}s", flush=True)
        last_t = now
        print(f"RENDER_PROGRESS shot={SHOT} frame={f} done={done} t={now - t0:.1f}s", flush=True)
    print(f"RENDER_OK shot={SHOT} frames={args.start}-{args.end} rendered={done} skipped={skipped} "
          f"total={time.time() - t0:.1f}s -> {out}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
