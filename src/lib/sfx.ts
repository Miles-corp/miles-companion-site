/**
 * Petits effets sonores de l'ouverture MILES, synthétisés en Web Audio
 * (aucun fichier externe, aucun secret). Respecte le bouton Son : si la
 * musique est coupée, les SFX le sont aussi. Si l'autoplay est bloqué par le
 * navigateur, les SFX sont simplement ignorés sans erreur.
 */

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let enabled = true;

export function setSfxEnabled(value: boolean): void {
  enabled = value;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) {
      void ctx.suspend().catch(() => undefined);
    } else if (enabled) {
      void ctx.resume().catch(() => undefined);
    }
  });
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
  return ctx;
}

function readyContext(): AudioContext | null {
  if (!enabled) return null;
  const context = getContext();
  if (!context || context.state !== "running") return null;
  return context;
}

function getNoise(context: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === context.sampleRate) return noiseBuffer;
  const length = Math.floor(context.sampleRate * 2.5);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function noiseSweep(
  context: AudioContext,
  options: {
    start?: number;
    duration: number;
    from: number;
    to: number;
    peak: number;
    q?: number;
    type?: BiquadFilterType;
    pan?: number;
  },
): void {
  const now = context.currentTime + (options.start ?? 0);
  const source = context.createBufferSource();
  source.buffer = getNoise(context);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = options.type ?? "bandpass";
  filter.Q.value = options.q ?? 0.9;
  filter.frequency.setValueAtTime(Math.max(30, options.from), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, options.to), now + options.duration);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, options.peak), now + options.duration * 0.32);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);
  const panner = context.createStereoPanner();
  panner.pan.setValueAtTime(options.pan ?? 0, now);
  source.connect(filter).connect(gain).connect(panner).connect(context.destination);
  source.start(now);
  source.stop(now + options.duration + 0.05);
}

function tone(
  context: AudioContext,
  options: {
    start?: number;
    duration: number;
    freq: number;
    endFreq?: number;
    gain: number;
    type?: OscillatorType;
    attack?: number;
    pan?: number;
  },
): void {
  const now = context.currentTime + (options.start ?? 0);
  const osc = context.createOscillator();
  osc.type = options.type ?? "sine";
  osc.frequency.setValueAtTime(options.freq, now);
  if (options.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), now + options.duration);
  }
  const gain = context.createGain();
  const attack = options.attack ?? 0.02;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, options.gain), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);
  const panner = context.createStereoPanner();
  panner.pan.setValueAtTime(options.pan ?? 0, now);
  osc.connect(gain).connect(panner).connect(context.destination);
  osc.start(now);
  osc.stop(now + options.duration + 0.05);
}

/** Nappe d'ouverture dès la première image du rideau (avant l'ouverture). */
export function sfxCurtainIntro(): void {
  const context = readyContext();
  if (!context) return;
  try {
    tone(context, { duration: 2.2, freq: 48, endFreq: 36, gain: 0.085, attack: 0.35, type: "sine" });
    noiseSweep(context, { duration: 2.3, from: 80, to: 560, peak: 0.032, q: 0.6, type: "lowpass" });
    tone(context, { start: 0.12, duration: 1.5, freq: 196, gain: 0.018, type: "sine", attack: 0.5 });
    tone(context, { start: 0.24, duration: 1.7, freq: 293.66, gain: 0.012, type: "sine", attack: 0.6 });
  } catch {
    /* ignoré */
  }
}

/** Grand souffle de tissu quand le rideau s'ouvre. */
export function sfxCurtainOpen(): void {
  const context = readyContext();
  if (!context) return;
  try {
    noiseSweep(context, { duration: 2.4, from: 180, to: 1700, peak: 0.075, q: 0.7, pan: -0.15 });
    noiseSweep(context, { start: 0.08, duration: 2.2, from: 120, to: 900, peak: 0.05, q: 0.5, pan: 0.2 });
    tone(context, { duration: 1.6, freq: 62, endFreq: 42, gain: 0.07, attack: 0.12 });
  } catch {
    /* audio indisponible */
  }
}

/** Froissement de fin de rideau (balayage). */
export function sfxCurtainSwish(): void {
  const context = readyContext();
  if (!context) return;
  try {
    noiseSweep(context, { duration: 1.15, from: 900, to: 4200, peak: 0.045, q: 1.4, type: "highpass", pan: 0.1 });
  } catch {
    /* ignoré */
  }
}

/** Impact doux à la révélation / au zoom final. */
export function sfxImpact(): void {
  const context = readyContext();
  if (!context) return;
  try {
    tone(context, { duration: 1.1, freq: 86, endFreq: 38, gain: 0.16, attack: 0.008 });
    noiseSweep(context, { duration: 0.55, from: 900, to: 160, peak: 0.06, q: 0.6, type: "lowpass" });
  } catch {
    /* ignoré */
  }
}

/** Montée de caméra (souffle + nappe montante). */
export function sfxCameraRise(): void {
  const context = readyContext();
  if (!context) return;
  try {
    noiseSweep(context, { duration: 2.2, from: 120, to: 1400, peak: 0.045, q: 0.8 });
    tone(context, { duration: 2.0, freq: 68, endFreq: 136, gain: 0.035, type: "triangle", attack: 0.6 });
  } catch {
    /* ignoré */
  }
}

/** La box se soulève du pupitre : petite nappe cristalline. */
export function sfxBoxLift(): void {
  const context = readyContext();
  if (!context) return;
  try {
    tone(context, { duration: 1.1, freq: 392, gain: 0.028, type: "sine", attack: 0.25 });
    tone(context, { duration: 1.3, freq: 587.33, gain: 0.022, type: "sine", attack: 0.3, start: 0.08 });
    noiseSweep(context, { duration: 1.0, from: 600, to: 2400, peak: 0.02, q: 1.1 });
  } catch {
    /* ignoré */
  }
}

/** Scintillement du logo sur le couvercle. */
export function sfxLogoShimmer(): void {
  const context = readyContext();
  if (!context) return;
  try {
    [1046.5, 1568, 2093].forEach((freq, index) => {
      tone(context, {
        start: index * 0.06,
        duration: 1.1 - index * 0.15,
        freq,
        gain: 0.032 - index * 0.006,
        type: "sine",
        attack: 0.01,
        pan: (index - 1) * 0.25,
      });
    });
  } catch {
    /* ignoré */
  }
}

/** Whoosh du logo qui vient recouvrir l'écran. */
export function sfxLogoZoom(): void {
  const context = readyContext();
  if (!context) return;
  try {
    noiseSweep(context, { duration: 1.15, from: 300, to: 4800, peak: 0.085, q: 0.9 });
    tone(context, { duration: 1.0, freq: 160, endFreq: 920, gain: 0.045, type: "triangle", attack: 0.05 });
  } catch {
    /* ignoré */
  }
}

/** Petite clôture lumineuse quand le site apparaît. */
export function sfxRevealChime(): void {
  const context = readyContext();
  if (!context) return;
  try {
    tone(context, { duration: 1.4, freq: 523.25, gain: 0.028, type: "sine", attack: 0.02 });
    tone(context, { duration: 1.5, freq: 783.99, gain: 0.022, type: "sine", attack: 0.02, start: 0.05 });
  } catch {
    /* ignoré */
  }
}
