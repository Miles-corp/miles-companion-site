/**
 * Voix locale hors ligne de la box : enregistrement WAV 16 kHz mono dans le
 * navigateur, transcription Vosk et synthèse Piper via le Companion.
 * Repli automatique sur la Web Speech API si la box n'a pas les moteurs.
 */

export interface LocalVoiceStatus {
  available: boolean;
  stt: boolean;
  tts: boolean;
  stt_engine?: string;
  tts_engine?: string;
  max_seconds?: number;
}

export interface WavRecorder {
  stop(): void;
  cancel(): void;
  done: Promise<Uint8Array | null>;
}

const TARGET_RATE = 16000;

/** Rééchantillonne un signal mono flottant vers 16 kHz (interpolation linéaire). */
export function resampleTo16k(samples: Float32Array, inputRate: number): Float32Array {
  if (inputRate === TARGET_RATE || samples.length === 0) return samples;
  const ratio = inputRate / TARGET_RATE;
  const length = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const a = samples[index] ?? 0;
    const b = samples[Math.min(index + 1, samples.length - 1)] ?? a;
    output[i] = a + (b - a) * fraction;
  }
  return output;
}

/** Encode un signal mono 16 kHz en WAV PCM 16 bits. */
export function encodeWav(samples: Float32Array, sampleRate = TARGET_RATE): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary);
}

/** Démarre un enregistrement micro qui se termine à l'arrêt manuel, au silence ou à 15 s. */
export async function startWavRecording(options: {
  maxMs?: number;
  silenceMs?: number;
} = {}): Promise<WavRecorder> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Micro indisponible sur cet appareil.");
  }
  const maxMs = options.maxMs ?? 15000;
  const silenceMs = options.silenceMs ?? 1400;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      sampleRate: TARGET_RATE,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("Enregistrement audio non pris en charge par ce navigateur.");
  }
  const context = new AudioContextCtor({ sampleRate: TARGET_RATE });
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let resolveDone: ((value: Uint8Array | null) => void) | null = null;
  let finished = false;
  let speechStarted = false;
  let silenceSince = 0;
  let timer = 0;

  const cleanup = () => {
    window.clearTimeout(timer);
    try {
      processor.disconnect();
      source.disconnect();
    } catch {
      /* ignore */
    }
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => undefined);
  };

  const finish = (cancelled: boolean) => {
    if (finished) return;
    finished = true;
    cleanup();
    if (cancelled) {
      resolveDone?.(null);
      return;
    }
    const total = chunks.reduce((sum, item) => sum + item.length, 0);
    if (!total) {
      resolveDone?.(null);
      return;
    }
    const merged = new Float32Array(total);
    let offset = 0;
    for (const item of chunks) {
      merged.set(item, offset);
      offset += item.length;
    }
    const mono16k = resampleTo16k(merged, context.sampleRate || TARGET_RATE);
    resolveDone?.(encodeWav(mono16k, TARGET_RATE));
  };

  processor.onaudioprocess = (event) => {
    if (finished) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);
    chunks.push(copy);
    let sum = 0;
    for (let i = 0; i < copy.length; i += 1) sum += copy[i] * copy[i];
    const rms = Math.sqrt(sum / Math.max(1, copy.length));
    const now = performance.now();
    if (rms > 0.018) {
      speechStarted = true;
      silenceSince = 0;
    } else if (speechStarted) {
      if (!silenceSince) silenceSince = now;
      else if (now - silenceSince >= silenceMs) finish(false);
    }
    if (chunks.length * copy.length >= ((context.sampleRate || TARGET_RATE) * maxMs) / 1000) {
      finish(false);
    }
  };
  source.connect(processor);
  processor.connect(context.destination);
  if (context.state === "suspended") {
    await context.resume().catch(() => undefined);
  }
  timer = window.setTimeout(() => finish(false), maxMs + 500);
  const done = new Promise<Uint8Array | null>((resolve) => {
    resolveDone = resolve;
  });
  return {
    stop: () => finish(false),
    cancel: () => finish(true),
    done,
  };
}

let currentAudio: HTMLAudioElement | null = null;

export function stopLocalAudio(): void {
  if (!currentAudio) return;
  try {
    currentAudio.pause();
    currentAudio.currentTime = 0;
  } catch {
    /* ignore */
  }
  currentAudio = null;
}

/** Joue un WAV base64 renvoyé par la synthèse locale. */
export function playWavBase64(base64: string): Promise<void> {
  stopLocalAudio();
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  currentAudio = audio;
  return new Promise((resolve) => {
    const finish = () => {
      if (currentAudio === audio) currentAudio = null;
      URL.revokeObjectURL(url);
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    void audio.play().catch(finish);
  });
}
