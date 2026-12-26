"""Composition des stills look-dev v3 : end-card, legendes, projection, planche.

Usage : python v3/compose_stills.py [--only endcard|shot04|shot08|board]
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
REPO = ROOT.parents[1]
BUILD = ROOT / "build" / "v3"
LOOK = BUILD / "lookdev"
PNG = LOOK / "png"
WORD = LOOK / "word" / "miles_word.png"
META8 = LOOK / "meta_shot08.json"
BOARD = LOOK / "board"
FONT_DIR = REPO / "public" / "assets" / "fonts"
FRAUNC = BUILD / "assets" / "fonts" / "Fraunces.ttf"

JOST_SEMI = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7mx9IgVG.ttf"
JOST_REG = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7myjJQVG.ttf"
JOST_MED = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7myRJQVG.ttf"
JOST_LIGHT = FONT_DIR / "92zPtBhPNqw79Ij1E865zBUv7mz9JQVG.ttf"


def font(path: Path, size: int, variation=None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(path), size)
    if variation is not None:
        try:
            f.set_variation_by_axes(variation)
        except Exception:
            pass
    return f


def tracked(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, tracking: float = 0.0, anchor_center: bool = False):
    """Texte avec interlettrage (tracking en px)."""
    widths = [draw.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + tracking * max(0, len(text) - 1)
    x, y = xy
    if anchor_center:
        x -= total / 2.0
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += w + tracking
    return total


def text_w(draw, text, fnt, tracking=0.0):
    return sum(draw.textlength(ch, font=fnt) for ch in text) + tracking * max(0, len(text) - 1)


# --------------------------------------------------------------------------
# End card (plan 10)


def srgb_lum(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(np.float32) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def make_endcard(W=1600, H=900):
    # fond bleu profond : degrade radial + vertical + vignette
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = (xx / W - 0.5) * 2.0
    ny = (yy / H - 0.5) * 2.0
    top = np.array([0.040, 0.105, 0.32], np.float32)   # bleu profond lumineux derriere le mot
    mid = np.array([0.012, 0.035, 0.125], np.float32)
    bot = np.array([0.004, 0.010, 0.042], np.float32)
    t = np.clip((yy / H - 0.08) / 0.85, 0, 1)[..., None]
    bg = (1 - t) * top + t * bot
    rad = np.exp(-(((nx) / 0.85) ** 2 + ((ny + 0.28) / 0.62) ** 2))[..., None]
    bg = bg * (0.55 + 0.45 * rad) + rad * np.array([0.012, 0.030, 0.090], np.float32) * 0.55
    # legeres bandes de lumiere diagonales tres douces
    diag = np.exp(-(((nx * 0.55 - ny * 0.35) + 0.05) / 0.16) ** 2)[..., None] * 0.025
    bg = bg + diag * np.array([0.35, 0.55, 1.0], np.float32)
    # vignette
    rr = np.sqrt(nx * nx + ny * ny)
    bg = bg * (1.0 - 0.34 * np.clip((rr - 0.55) / 0.85, 0, 1)[..., None] ** 1.3)
    # grain fin
    rng = np.random.default_rng(11)
    bg = np.clip(bg + rng.normal(0, 0.004, (H, W, 1)).astype(np.float32), 0, 1)
    base = Image.fromarray((bg * 255.0 + 0.5).astype(np.uint8), "RGB").convert("RGBA")

    # wordmark MILES (RGBA chrome glace)
    word = Image.open(WORD).convert("RGBA")
    bbox = word.getbbox()
    word = word.crop(bbox)
    target_w = int(W * 0.54)
    target_h = int(word.height * target_w / word.width)
    word_s = word.resize((target_w, target_h), Image.LANCZOS)
    wx = (W - target_w) // 2
    wy = int(H * 0.235)

    # halo bleu doux derriere le mot
    alpha = word_s.split()[3]
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    glow.paste((70, 130, 255, 255), (wx, wy), alpha)
    glow = glow.filter(ImageFilter.GaussianBlur(36))
    glow_a = glow.split()[3].point(lambda v: int(v * 0.42))
    glow.putalpha(glow_a)
    base = Image.alpha_composite(base, glow)

    # ombre portee douce sous le mot
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow.paste((0, 2, 12, 255), (wx + 4, wy + 10), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    shadow.putalpha(shadow.split()[3].point(lambda v: int(v * 0.55)))
    base = Image.alpha_composite(base, shadow)

    # mot
    base.alpha_composite(word_s, (wx, wy))

    d = ImageDraw.Draw(base)
    f_eyebrow = font(JOST_SEMI, 21)
    f_tag = font(FRAUNC, 41, variation=[72, 420]) if FRAUNC.exists() else font(JOST_LIGHT, 38)
    f_names = font(JOST_SEMI, 32)
    f_roles = font(JOST_REG, 19)
    f_foot = font(JOST_MED, 18)
    f_url = font(JOST_LIGHT, 16)

    tracked(d, (W / 2, int(H * 0.105)), "MILESCORP  ·  PRÉSENTATION", f_eyebrow, (150, 182, 245), tracking=7.0, anchor_center=True)

    # filet fin
    y_line = wy + target_h + int(H * 0.052)
    d.line([(W / 2 - 230, y_line), (W / 2 + 230, y_line)], fill=(92, 134, 224, 200), width=1)
    d.ellipse([W / 2 - 3, y_line - 3, W / 2 + 3, y_line + 3], fill=(180, 210, 255, 230))

    tag = "Deux idées. Une ambition commune."
    tw = d.textlength(tag, font=f_tag)
    d.text(((W - tw) / 2, y_line + 26), tag, font=f_tag, fill=(234, 240, 255))

    names = "Conçu par Stan & Adam"
    nw = text_w(d, names, f_names, 0.6)
    tracked(d, ((W - nw) / 2, y_line + 104), names, f_names, (182, 214, 255), tracking=0.6)

    roles = "Stan — Intelligence & site web    ·    Adam — Conception & construction"
    rw = d.textlength(roles, font=f_roles)
    d.text(((W - rw) / 2, y_line + 150), roles, font=f_roles, fill=(132, 156, 200))

    tracked(d, (W / 2, int(H * 0.885)), "MILES BOX — EN DÉVELOPPEMENT", f_foot, (150, 176, 224), tracking=4.0, anchor_center=True)
    tracked(d, (W / 2, int(H * 0.885) + 30), "miles-companion.netlify.app", f_url, (104, 128, 176), tracking=1.2, anchor_center=True)

    rgb = base.convert("RGB")
    out = PNG / "shot10.png"
    rgb.save(out)

    # mesure de contraste WCAG (mot vs fond autour du mot)
    arr = np.array(rgb).astype(np.float32)
    mask = np.zeros((H, W), bool)
    a_np = np.array(alpha)
    mask[wy:wy + target_h, wx:wx + target_w] = a_np > 200
    word_px = arr[mask]
    # fond : couronne autour du mot, hors masque
    crown = np.zeros((H, W), bool)
    pad = 40
    crown[max(0, wy - pad):wy + target_h + pad, max(0, wx - pad):wx + target_w + pad] = True
    crown &= ~mask
    bg_px = arr[crown]
    lw = srgb_lum(word_px)
    lb = srgb_lum(bg_px)
    l_word = float(np.median(lw))
    l_bg = float(np.median(lb))
    contrast = (max(l_word, l_bg) + 0.05) / (min(l_word, l_bg) + 0.05)
    metrics = {
        "word_px": int(mask.sum()),
        "word_lum_median": round(l_word, 4),
        "word_lum_p10": round(float(np.percentile(lw, 10)), 4),
        "word_lum_p90": round(float(np.percentile(lw, 90)), 4),
        "bg_lum_median": round(l_bg, 4),
        "contrast_ratio_median": round(contrast, 2),
        "word_px_above_bg_4_5": round(float((lw > 4.5 * (l_bg + 0.05) - 0.05).mean()), 3),
        "criteria_note": "WCAG: 3:1 grand texte, 4.5:1 AA, 7:1 AAA (cible >=7:1 + OCR >=86%)",
    }
    (LOOK / "endcard_metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    print("ENDCARD", out, json.dumps(metrics, ensure_ascii=False))
    return out


# --------------------------------------------------------------------------
# Shot 04 : legendes composants


def _label(d, W, H, num, title, detail, anchor, side, y_frac, x_frac=None):
    f_num = font(JOST_SEMI, max(11, int(W * 0.0125)))
    f_title = font(JOST_SEMI, max(13, int(W * 0.0150)))
    f_det = font(JOST_REG, max(10, int(W * 0.0115)))
    margin = int(W * 0.034)
    anchor_px = (anchor[0] * W, anchor[1] * H)
    if side == "left":
        tx = margin
        anchor_text_end = (tx + int(W * 0.27), y_frac * H)
    else:
        tx = int(W * 0.745) if x_frac is None else int(x_frac * W)
        anchor_text_end = (tx - int(W * 0.012), y_frac * H)
    ty = int(y_frac * H)
    # pastille numero
    r = int(f_num.size * 0.95)
    cx, cy = tx + r, ty + r
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(120, 175, 255, 255), width=max(1, int(W * 0.0012)), fill=(8, 22, 60, 235))
    nt = str(num)
    nw = d.textlength(nt, font=f_num)
    d.text((cx - nw / 2, cy - f_num.size * 0.62), nt, font=f_num, fill=(190, 220, 255))
    tx2 = cx + r + int(W * 0.010)
    d.text((tx2, ty + int(r * 0.15)), title, font=f_title, fill=(236, 242, 255))
    d.text((tx2, ty + int(r * 0.15) + f_title.size + int(W * 0.003)), detail, font=f_det, fill=(150, 174, 214))
    # ligne de rappel fine
    if side == "left":
        start = (tx2 + max(d.textlength(title, font=f_title), d.textlength(detail, font=f_det)) + int(W * 0.012), ty + r)
    else:
        start = (tx - int(W * 0.012), ty + r)
    # coude leger : depart horizontal puis diagonale
    mid = (start[0] + (anchor_px[0] - start[0]) * 0.30, start[1])
    col = (118, 168, 255, 215)
    lw = max(1, int(W * 0.0011))
    d.line([start, mid], fill=col, width=lw)
    d.line([mid, anchor_px], fill=col, width=lw)
    ar = max(3, int(W * 0.0042))
    d.ellipse([anchor_px[0] - ar, anchor_px[1] - ar, anchor_px[0] + ar, anchor_px[1] + ar], fill=(175, 212, 255, 255), outline=(40, 90, 200, 255), width=max(1, lw))


def compose_shot04():
    src = PNG / "shot04.png"
    if not src.exists():
        print("MISS shot04")
        return None
    im = Image.open(src).convert("RGBA")
    W, H = im.size
    # voile sombre tres leger pour la lisibilite des legendes
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    labels = [
        ("01", "BOÎTIER IMPRIMÉ EN 3D", "Coque bleue, conception originale", (0.305, 0.79), "left", 0.555),
        ("02", "MONOGRAMME MILES", "En relief sur le couvercle", (0.497, 0.238), "right", 0.085),
        ("03", "COUVERCLE", "Se soulève pour révéler l'intérieur", (0.322, 0.285), "left", 0.145),
        ("04", "OUVERTURES", "Fentes et passages imprimés", (0.596, 0.262), "right", 0.275),
        ("05", "COQUE", "Reçoit l'électronique", (0.322, 0.728), "left", 0.685),
        ("06", "COMPARTIMENT", "Accueille le PC et l'ESP32", (0.522, 0.742), "right", 0.555),
    ]
    for num, title, detail, anchor, side, yf in labels:
        _label(d, W, H, num, title, detail, anchor, side, yf)
    out = Image.alpha_composite(im, ov).convert("RGB")
    dst = PNG / "shot04_labels.png"
    out.save(dst)
    print("SHOT04_LABELS", dst)
    return dst


# --------------------------------------------------------------------------
# Shot 08 : projection du mot MILES sur le mur


def _homography(dst_pts, src_pts):
    """Coefficients PIL (x_src en fonction de x_dst) a partir de 4 correspondances."""
    A = []
    b = []
    for (x, y), (u, v) in zip(dst_pts, src_pts):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        b.append(v)
    coeffs = np.linalg.solve(np.array(A, np.float64), np.array(b, np.float64))
    return tuple(coeffs.tolist())


def compose_shot08():
    src = PNG / "shot08.png"
    if not src.exists() or not META8.exists():
        print("MISS shot08/meta")
        return None
    im = Image.open(src).convert("RGB")
    W, H = im.size
    meta = json.loads(META8.read_text(encoding="utf-8"))
    quad = [meta["wall_tl"], meta["wall_tr"], meta["wall_br"], meta["wall_bl"]]
    dst = [(p[0] * W, p[1] * H) for p in quad]

    word = Image.open(WORD).convert("RGBA")
    word = word.crop(word.getbbox())
    ww, wh = word.size
    # leger elargissement : le mot projete occupe le quad du mur
    src_pts = [(0, 0), (ww, 0), (ww, wh), (0, wh)]
    # marge : on projette une image plus large que le mot (10% de marge)
    pad_x, pad_y = int(ww * 0.10), int(wh * 0.35)
    canvas = Image.new("RGBA", (ww + 2 * pad_x, wh + 2 * pad_y), (0, 0, 0, 0))
    canvas.alpha_composite(word, (pad_x, pad_y))
    cw, ch = canvas.size
    src_pts = [(0, 0), (cw, 0), (cw, ch), (0, ch)]
    coeffs = _homography(dst, src_pts)
    # transformation perspective de l'alpha (mask)
    alpha = canvas.split()[3]
    proj = alpha.transform((W, H), Image.Transform.PERSPECTIVE, coeffs, resample=Image.Resampling.BICUBIC)
    a = np.array(proj).astype(np.float32) / 255.0
    # lumiere projetee : coeur bleu-blanc + halo
    base = np.array(im).astype(np.float32) / 255.0
    core = np.array(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))).astype(np.float32) / 255.0
    halo = np.array(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32) / 255.0
    halo2 = np.array(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(38))).astype(np.float32) / 255.0
    # lumiere addive (screen-like), teinte bleu glacier
    tint_core = np.array([0.55, 0.74, 1.0], np.float32)
    tint_halo = np.array([0.18, 0.42, 1.0], np.float32)
    add = (core[..., None] * tint_core * 0.82 + halo[..., None] * tint_halo * 0.38 + halo2[..., None] * tint_halo * 0.20)
    # modulation par la luminance du mur (la projection n'eclaire pas les zones noires)
    lum_wall = 0.2126 * base[..., 0] + 0.7152 * base[..., 1] + 0.0722 * base[..., 2]
    mod = np.clip(0.35 + 1.05 * lum_wall, 0.25, 1.0)[..., None]
    out = 1.0 - (1.0 - base) * (1.0 - np.clip(add * mod, 0, 1))
    out8 = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
    dst_path = PNG / "shot08_projection.png"
    Image.fromarray(out8, "RGB").save(dst_path)
    print("SHOT08_PROJECTION", dst_path)
    return dst_path


# --------------------------------------------------------------------------
# Planche storyboard


SHOTS_META = [
    (1, "0,0 – 3,0 s", "Studio — le mot MILES se forme", "Macro chrome bleu sur sol miroir, travelling latéral, poussière dans les faisceaux."),
    (2, "3,0 – 5,5 s", "Le M rejoint le monogramme", "Le M chrome se détache et devient le monogramme en relief sur le couvercle de la boîte."),
    (3, "5,5 – 8,0 s", "Héro boîte fermée", "Boîte sur socle, lumière rasante, orbite lente, monogramme et ouvertures lisibles."),
    (4, "8,0 – 13,0 s", "Vue éclatée — les composants", "Couvercle, coque, compartiment : PC + ESP32, légendes 01 à 06."),
    (5, "13,0 – 15,5 s", "La boîte s'allume", "Couvercle refermé, filet de lumière bleue par la jointure et les ouvertures."),
    (6, "15,5 – 18,5 s", "Nature — parmi les plantes", "Table de pierre, plantes CC0, lumière naturelle et reflet bleu."),
    (7, "18,5 – 21,5 s", "Bureau — l'assistant au travail", "Desk noyer, laptop, tasse, plante ; fenêtre claire, pulse bleue."),
    (8, "21,5 – 24,5 s", "Salon — le soir", "Lampe chaude, canapé, table basse ; le mot MILES se projette sur le mur."),
    (9, "24,5 – 27,5 s", "Retour studio — les lettres", "MILES chrome bleu en vue 3/4 orbitale, ballet de reflets."),
    (10, "27,5 – 32,0 s", "End card — signature", "Fond bleu profond, MILES lisible, « Conçu par Stan & Adam », Milescorp."),
]


def make_board():
    cols, rows = 2, 5
    pw, ph = 960, 540
    cap_h = 116
    margin = 28
    gap = 22
    header_h = 150
    W = margin * 2 + cols * pw + (cols - 1) * gap
    H = header_h + rows * (ph + cap_h) + (rows - 1) * gap + margin
    board = Image.new("RGB", (W, H), (4, 6, 14))
    d = ImageDraw.Draw(board)
    f_h1 = font(JOST_SEMI, 40)
    f_h2 = font(JOST_REG, 19)
    f_num = font(JOST_SEMI, 17)
    f_t = font(JOST_SEMI, 25)
    f_n = font(JOST_REG, 17)
    tracked(d, (margin, 30), "MILES — L'IDÉE PREND CORPS", f_h1, (236, 242, 255), tracking=3.0)
    d.text((margin, 84), "Planche de look v3 — brouillon (look-dev à retravailler pour le photoréalisme)", font=f_h2, fill=(150, 174, 214))
    d.text((margin, 110), "32 s · 16:9 · 4K 120 fps natif · 10 plans · musique inédite, sans voix · zéro humain", font=f_h2, fill=(110, 134, 178))
    sources = {
        4: PNG / "shot04_labels.png",
        8: PNG / "shot08_projection.png",
        10: PNG / "shot10.png",
    }
    for i, (sid, tc, title, note) in enumerate(SHOTS_META):
        c, r = i % cols, i // cols
        x = margin + c * (pw + gap)
        y = header_h + r * (ph + cap_h + gap)
        src = sources.get(sid, PNG / f"shot{sid:02d}.png")
        if src.exists():
            im = Image.open(src).convert("RGB").resize((pw, ph), Image.LANCZOS)
            board.paste(im, (x, y))
        else:
            d.rectangle([x, y, x + pw, y + ph], outline=(60, 80, 130), width=2)
            d.text((x + 20, y + 20), f"shot{sid:02d} manquant", font=f_t, fill=(150, 170, 210))
        # legende
        cw = int(d.textlength(tc, font=f_num))
        d.rounded_rectangle([x, y + ph + 12, x + cw + 24, y + ph + 40], radius=6, fill=(18, 36, 86))
        d.text((x + 12, y + ph + 16), tc, font=f_num, fill=(160, 196, 255))
        d.text((x, y + ph + 46), f"{sid:02d} · {title}", font=f_t, fill=(234, 240, 255))
        d.text((x, y + ph + 80), note, font=f_n, fill=(142, 162, 202))
    BOARD.mkdir(parents=True, exist_ok=True)
    png_out = BOARD / "planche_look_v3.png"
    jpg_out = BOARD / "planche_look_v3.jpg"
    board.save(png_out)
    board.save(jpg_out, quality=90)
    print("BOARD", png_out, board.size, "|", jpg_out)
    return png_out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    only = args.only.strip()
    if only in ("", "endcard"):
        make_endcard()
    if only in ("", "shot04"):
        compose_shot04()
    if only in ("", "shot08"):
        compose_shot08()
    if only in ("", "board"):
        make_board()


if __name__ == "__main__":
    main()
