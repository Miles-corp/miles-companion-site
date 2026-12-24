/**
 * Assistant vocal côté navigateur : reconnaissance vocale (Web Speech API)
 * et synthèse vocale (speechSynthesis). Aucune ressource distante n'est
 * chargée ; si le navigateur ne fournit pas ces API, l'interface le dit et
 * le chat texte reste utilisable.
 */

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly 0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorLike {
  readonly error?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as SpeechWindow;
  return candidate.SpeechRecognition || candidate.webkitSpeechRecognition || null;
}

export function recognitionErrorMessage(code?: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Micro refusé. Autorisez le microphone dans le navigateur puis réessayez.";
    case "no-speech":
      return "Aucune parole détectée. Réessayez en parlant plus près du micro.";
    case "audio-capture":
      return "Aucun microphone détecté sur cet appareil.";
    case "network":
      return "Reconnaissance vocale indisponible : le service du navigateur n'a pas répondu.";
    case "aborted":
      return "Écoute interrompue.";
    default:
      return "Reconnaissance vocale impossible pour le moment.";
  }
}

export function speechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

let cachedVoices: SpeechSynthesisVoice[] = [];

function frenchVoice(): SpeechSynthesisVoice | null {
  if (!speechSynthesisSupported()) return null;
  if (!cachedVoices.length) cachedVoices = window.speechSynthesis.getVoices();
  const french = cachedVoices.filter((voice) => voice.lang.toLowerCase().startsWith("fr"));
  if (!french.length) return null;
  return french.find((voice) => voice.lang.toLowerCase() === "fr-fr") || french[0];
}

export function stopSpeaking(): void {
  if (!speechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

export function speakText(text: string): boolean {
  if (!speechSynthesisSupported()) return false;
  const clean = text.trim();
  if (!clean) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "fr-FR";
    utterance.rate = 1;
    utterance.pitch = 1;
    const voice = frenchVoice();
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function warmSpeechVoices(): void {
  if (!speechSynthesisSupported()) return;
  try {
    cachedVoices = window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener("voiceschanged", () => {
      cachedVoices = window.speechSynthesis.getVoices();
    });
  } catch {
    /* ignore */
  }
}
