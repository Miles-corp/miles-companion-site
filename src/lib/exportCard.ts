/**
 * Export PNG de la carte de soutien (Canvas 2D, 1600 × 900, sans dépendance).
 * Reprend les mêmes textes, couleurs et variante déterministe que le composant
 * SupporterCard. Aucune donnée d'e-mail n'est lue ni dessinée.
 */
import type { SupporterCardData } from "./publicApi";
import {
  buildSupporterCardView,
  cardVariant,
  CARD_BLUE,
  CARD_VIOLET,
  type CardVariant,
} from "./supporterCard";

export const CARD_EXPORT_WIDTH = 1600;
export const CARD_EXPORT_HEIGHT = 900;

type Ctx = CanvasRenderingContext2D;

function roundRectPath(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function rgba(rgb: readonly [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

function setFont(
  ctx: Ctx,
  weight: number,
  size: number,
  family: "mono" | "serif" | "sans",
): void {
  const stack =
    family === "mono"
      ? 'Consolas, "Courier New", monospace'
      : family === "serif"
        ? 'Georgia, "Times New Roman", serif'
        : '"Segoe UI", Arial, sans-serif';
  ctx.font = `${weight} ${Math.round(size)}px ${stack}`;
}

function fitFontSize(
  ctx: Ctx,
  text: string,
  weight: number,
  family: "mono" | "serif" | "sans",
  maxSize: number,
  minSize: number,
  maxWidth: number,
): number {
  let size = maxSize;
  while (size > minSize) {
    setFont(ctx, weight, size, family);
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function cardGradient(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  angleDeg: number,
): CanvasGradient {
  const rad = (angleDeg * Math.PI) / 180;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const half = Math.max(width, height) / 2;
  const dx = Math.cos(rad) * half;
  const dy = Math.sin(rad) * half;
  return ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
}

function drawMilesMonogram(ctx: Ctx, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 64;
  ctx.scale(scale, scale);
  const markGradient = ctx.createLinearGradient(8, 8, 56, 56);
  markGradient.addColorStop(0, "#8ec5ff");
  markGradient.addColorStop(0.55, "#f4f2ec");
  markGradient.addColorStop(1, "#c4b5fd");

  ctx.strokeStyle = markGradient;
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(32, 32, 25, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const path = new Path2D("M18 42V23l9 11 5-7 5 7 9-11v19");
  ctx.stroke(path);
  ctx.restore();
}

function drawCardBackground(ctx: Ctx, variant: CardVariant): void {
  const W = CARD_EXPORT_WIDTH;
  const H = CARD_EXPORT_HEIGHT;

  const bg = cardGradient(ctx, 0, 0, W, H, variant.angle + 27);
  bg.addColorStop(0, "#050914");
  bg.addColorStop(0.5, "#090f20");
  bg.addColorStop(1, "#04070f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Halo extérieur discret (bleu en haut à droite, violet en bas à gauche).
  const outerBlue = ctx.createRadialGradient(W * 0.82, H * 0.08, 20, W * 0.82, H * 0.08, W * 0.5);
  outerBlue.addColorStop(0, rgba([56, 130, 246], 0.22));
  outerBlue.addColorStop(1, rgba([56, 130, 246], 0));
  ctx.fillStyle = outerBlue;
  ctx.fillRect(0, 0, W, H);
  const outerViolet = ctx.createRadialGradient(W * 0.1, H * 0.94, 20, W * 0.1, H * 0.94, W * 0.45);
  outerViolet.addColorStop(0, rgba([167, 139, 250], 0.18));
  outerViolet.addColorStop(1, rgba([167, 139, 250], 0));
  ctx.fillStyle = outerViolet;
  ctx.fillRect(0, 0, W, H);
}

function drawCard(ctx: Ctx, card: Pick<SupporterCardData, "number" | "pseudo" | "confirmedAt">): void {
  const view = buildSupporterCardView(card);
  const variant = cardVariant(view.number);

  drawCardBackground(ctx, variant);

  const x = 100;
  const y = 80;
  const w = 1400;
  const h = 740;
  const radius = 48;

  /* Fond de la carte (verre sombre, dégradé orienté par la variante). */
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  const glass = cardGradient(ctx, x, y, w, h, variant.angle);
  glass.addColorStop(0, "rgba(255,255,255,0.075)");
  glass.addColorStop(0.55, "rgba(255,255,255,0.035)");
  glass.addColorStop(1, "rgba(255,255,255,0.02)");
  ctx.fillStyle = glass;
  ctx.fillRect(x, y, w, h);

  const blueShare = variant.blueMix / 100;
  const haloX = x + w * (variant.haloX / 100);
  const haloY = y + h * (variant.haloY / 100);
  const blueHalo = ctx.createRadialGradient(haloX, haloY, 20, haloX, haloY, 980);
  blueHalo.addColorStop(0, rgba([90, 167, 255], 0.2 + 0.14 * blueShare));
  blueHalo.addColorStop(0.55, rgba([90, 167, 255], 0));
  ctx.fillStyle = blueHalo;
  ctx.fillRect(x, y, w, h);

  const violetHalo = ctx.createRadialGradient(x + w, y + h, 20, x + w, y + h, 920);
  violetHalo.addColorStop(0, rgba([167, 139, 250], 0.16 + 0.14 * (1 - blueShare)));
  violetHalo.addColorStop(0.62, rgba([167, 139, 250], 0));
  ctx.fillStyle = violetHalo;
  ctx.fillRect(x, y, w, h);

  // Trame technique 44 px (~28 px à l'échelle de la carte écran).
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(160, 190, 255, 0.08)";
  for (let gx = x + 20; gx < x + w; gx += 44) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + 20; gy < y + h; gy += 44) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }
  ctx.restore();

  /* Bordure lumineuse bleu → violet. */
  roundRectPath(ctx, x, y, w, h, radius);
  const border = cardGradient(ctx, x, y, w, h, variant.angle);
  border.addColorStop(0, "rgba(90, 167, 255, 0.62)");
  border.addColorStop(0.5, "rgba(150, 180, 255, 0.42)");
  border.addColorStop(1, "rgba(167, 139, 250, 0.58)");
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Reflet supérieur très fin.
  ctx.save();
  roundRectPath(ctx, x + 2, y + 2, w - 4, h - 4, radius - 2);
  const sheen = ctx.createLinearGradient(x, y, x + w * 0.6, y + 120);
  sheen.addColorStop(0, "rgba(255,255,255,0.22)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.strokeStyle = sheen;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  /* En-tête : numéro + pastille. */
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  setFont(ctx, 600, 22, "mono");
  ctx.fillStyle = "#95a5bf";
  const serialText = (view.serialLabel || "CARTE DE SOUTIEN").toUpperCase();
  ctx.fillText(serialText, 170, 172);

  setFont(ctx, 600, 21, "mono");
  const chipText = view.chip.toUpperCase();
  const chipWidth = ctx.measureText(chipText).width + 74;
  const chipX = x + w - 70 - chipWidth;
  const chipY = 138;
  roundRectPath(ctx, chipX, chipY, chipWidth, 48, 24);
  ctx.fillStyle = rgba(variant.accentRgb, 0.14);
  ctx.fill();
  ctx.strokeStyle = rgba(variant.accentRgb, 0.48);
  ctx.lineWidth = 2;
  ctx.stroke();
  const chipGradient = ctx.createLinearGradient(chipX + 20, chipY + 24, chipX + 38, chipY + 24);
  chipGradient.addColorStop(0, CARD_BLUE);
  chipGradient.addColorStop(1, CARD_VIOLET);
  ctx.fillStyle = chipGradient;
  ctx.beginPath();
  ctx.arc(chipX + 29, chipY + 24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d4e0ff";
  ctx.fillText(chipText, chipX + 46, chipY + 31);

  /* Monogramme MILES. */
  const monoX = 170;
  const monoY = 250;
  const monoSize = 200;
  roundRectPath(ctx, monoX, monoY, monoSize, monoSize, 50);
  const monoBg = ctx.createRadialGradient(
    monoX + monoSize * 0.3,
    monoY + monoSize * 0.25,
    10,
    monoX + monoSize * 0.5,
    monoY + monoSize * 0.55,
    monoSize * 0.85,
  );
  monoBg.addColorStop(0, rgba([90, 167, 255], 0.34));
  monoBg.addColorStop(0.45, rgba([167, 139, 250], 0.2));
  monoBg.addColorStop(1, "rgba(8, 12, 22, 0.72)");
  ctx.fillStyle = monoBg;
  ctx.fill();
  ctx.strokeStyle = rgba(variant.accentRgb, 0.55);
  ctx.lineWidth = 3;
  ctx.stroke();
  drawMilesMonogram(ctx, monoX + 22, monoY + 22, monoSize - 44);

  /* Textes principaux. */
  const textX = 420;
  const maxTextWidth = x + w - 70 - textX;
  ctx.textAlign = "left";
  setFont(ctx, 600, 20, "mono");
  ctx.fillStyle = "#9bb8e8";
  ctx.fillText(view.kicker.toUpperCase(), textX, 288);

  const titleSize = fitFontSize(ctx, view.title, 600, "serif", 78, 40, maxTextWidth);
  setFont(ctx, 600, titleSize, "serif");
  const titleGradient = ctx.createLinearGradient(textX, 0, textX + maxTextWidth, 0);
  titleGradient.addColorStop(0, "#ffffff");
  titleGradient.addColorStop(0.4, CARD_BLUE);
  titleGradient.addColorStop(0.78, CARD_VIOLET);
  titleGradient.addColorStop(1, "#ffffff");
  ctx.fillStyle = titleGradient;
  ctx.fillText(view.title, textX, 388);

  setFont(ctx, 400, 27, "sans");
  ctx.fillStyle = "#c2ccdd";
  const lines = wrapText(ctx, view.description, maxTextWidth);
  lines.slice(0, 4).forEach((line, index) => {
    ctx.fillText(line, textX, 452 + index * 42);
  });

  /* Pied de carte : filet, signature, tags, date. */
  const ruleY = 700;
  const rule = ctx.createLinearGradient(170, 0, 1530, 0);
  rule.addColorStop(0, rgba(variant.accentRgb, 0.5));
  rule.addColorStop(0.55, rgba([167, 139, 250], 0.24));
  rule.addColorStop(1, "rgba(167, 139, 250, 0)");
  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(170, ruleY);
  ctx.lineTo(1530, ruleY);
  ctx.stroke();

  setFont(ctx, 600, 20, "mono");
  ctx.fillStyle = "#8a9ab5";
  ctx.fillText(view.signature.toUpperCase(), 170, 766);
  const signWidth = ctx.measureText(view.signature.toUpperCase()).width;

  // Tags en pastilles.
  setFont(ctx, 600, 17, "mono");
  let tagX = 170 + signWidth + 34;
  const tagY = 742;
  for (const tag of view.tags) {
    const label = tag.toUpperCase();
    const pillWidth = ctx.measureText(label).width + 34;
    if (tagX + pillWidth > 1220) break;
    roundRectPath(ctx, tagX, tagY, pillWidth, 34, 17);
    ctx.fillStyle = "rgba(10, 16, 32, 0.4)";
    ctx.fill();
    ctx.strokeStyle = "rgba(160, 185, 240, 0.26)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#aebbd4";
    ctx.fillText(label, tagX + 17, tagY + 23);
    tagX += pillWidth + 10;
  }

  // Date alignée à droite.
  setFont(ctx, 600, 21, "mono");
  ctx.fillStyle = "#99a9c4";
  ctx.textAlign = "right";
  ctx.fillText(view.dateLabel.toUpperCase(), 1530, 766);
  ctx.textAlign = "left";
}

/** Dessine la carte sur un canvas 1600 × 900 et le renvoie (sans le télécharger). */
export function renderSupporterCardCanvas(
  card: Pick<SupporterCardData, "number" | "pseudo" | "confirmedAt">,
  options: { width?: number; height?: number } = {},
): HTMLCanvasElement {
  if (typeof document === "undefined") {
    throw new Error("L'export de la carte nécessite un navigateur.");
  }
  const width = options.width ?? CARD_EXPORT_WIDTH;
  const height = options.height ?? CARD_EXPORT_HEIGHT;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Le dessin Canvas 2D n'est pas disponible dans ce navigateur.");
  }
  ctx.save();
  if (width !== CARD_EXPORT_WIDTH || height !== CARD_EXPORT_HEIGHT) {
    ctx.scale(width / CARD_EXPORT_WIDTH, height / CARD_EXPORT_HEIGHT);
  }
  drawCard(ctx, card);
  ctx.restore();
  return canvas;
}

async function waitForFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.ready) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1400)),
    ]);
  } catch {
    /* polices indisponibles : les polices de repli du canvas prennent le relais */
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch {
      resolve(null);
    }
  });
}

/**
 * Génère le PNG 1600 × 900 et déclenche son téléchargement.
 * Renvoie le nom de fichier utilisé (miles-carte-<numéro>.png).
 */
export async function downloadSupporterCardPng(
  card: Pick<SupporterCardData, "number" | "pseudo" | "confirmedAt">,
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("L'export de la carte nécessite un navigateur.");
  }
  await waitForFonts();
  const canvas = renderSupporterCardCanvas(card);
  const blob = await canvasToBlob(canvas);
  if (!blob) {
    throw new Error("L'export PNG n'est pas disponible dans ce navigateur.");
  }
  const view = buildSupporterCardView(card);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = view.filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return view.filename;
}
