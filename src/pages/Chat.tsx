import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import {
  getSpeechRecognition,
  recognitionErrorMessage,
  speakText,
  speechSynthesisSupported,
  stopSpeaking,
  warmSpeechVoices,
} from "../lib/voice";
import type { SpeechRecognitionLike } from "../lib/voice";
import {
  bytesToBase64,
  playWavBase64,
  startWavRecording,
  stopLocalAudio,
} from "../lib/voiceLocal";
import type { LocalVoiceStatus, WavRecorder } from "../lib/voiceLocal";

interface Message {
  id: number;
  role: "user" | "miles";
  text: string;
  error?: boolean;
}

function MessageBubble({
  message,
  retryText,
  busy,
  onRetry,
}: {
  message: Message;
  retryText: string | null;
  busy: boolean;
  onRetry: (text: string) => void;
}) {
  const reduce = useReducedMotion() ?? false;
  const mine = message.role === "user";
  const failed = Boolean(message.error);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={`flex w-full ${mine ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`flex max-w-[88%] flex-col gap-1.5 sm:max-w-[78%] ${
          mine ? "items-end" : "items-start"
        }`}
      >
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
          {mine ? <User size={12} aria-hidden="true" /> : <Sparkles size={12} aria-hidden="true" />}
          {mine ? "Vous" : "MILES"}
          {failed ? (
            <span className="text-rose-600 dark:text-rose-300">· erreur</span>
          ) : null}
        </span>

        <div
          className={`px-4 py-3 text-sm leading-relaxed shadow-soft ${
            mine
              ? "rounded-2xl rounded-br-md bg-brand-600 text-white"
              : failed
                ? "rounded-2xl rounded-bl-md border border-rose-300/60 bg-rose-50 text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200"
                : "rounded-2xl rounded-bl-md border border-slate-900/10 bg-slate-50/90 text-ink dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
          }`}
        >
          <p className="whitespace-pre-wrap break-words">{message.text}</p>
          {failed && retryText ? (
            <motion.button
              type="button"
              onClick={() => onRetry(retryText)}
              disabled={busy}
              whileHover={reduce ? undefined : { y: -1 }}
              whileTap={reduce ? undefined : { scale: 0.98 }}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-rose-400/40 bg-white/70 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white/5 dark:text-rose-200 dark:hover:bg-white/10"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Réessayer
            </motion.button>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
}

export function ChatPage() {
  const { me } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [localVoice, setLocalVoice] = useState<LocalVoiceStatus | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [handsFree, setHandsFree] = useState(() => {
    try {
      return window.localStorage.getItem("miles_voice_handsfree") === "1";
    } catch {
      return false;
    }
  });
  const [ttsEnabled, setTtsEnabled] = useState(() => {
    try {
      return window.localStorage.getItem("miles_voice_tts") !== "0";
    } catch {
      return true;
    }
  });
  const nextId = useRef(1);
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<WavRecorder | null>(null);
  const finalTranscriptRef = useRef("");
  const handsFreeRef = useRef(handsFree);
  const busyRef = useRef(false);
  const manualStopRef = useRef(false);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    document.title = "Conversation — Miles Companion";
  }, []);

  useEffect(() => {
    setVoiceSupported(Boolean(getSpeechRecognition()));
    warmSpeechVoices();
    let active = true;
    api
      .voiceStatus()
      .then((status) => {
        if (active) setLocalVoice(status);
      })
      .catch(() => {
        if (active) setLocalVoice(null);
      });
    return () => {
      active = false;
      manualStopRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
      recorderRef.current?.cancel();
      recorderRef.current = null;
      stopSpeaking();
      stopLocalAudio();
    };
  }, []);

  useEffect(() => {
    setVoiceSupported(Boolean(localVoice?.stt || getSpeechRecognition()));
  }, [localVoice]);

  useEffect(() => {
    // Le défilement doux est un mouvement : il cède la priorité au réglage système.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottom.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [messages]);

  function speakReplyText(reply: string) {
    if (localVoice?.tts) {
      stopSpeaking();
      void api
        .voiceSynthesize(reply)
        .then((res) => {
          if (res.ok && res.audio_base64) return playWavBase64(res.audio_base64);
          speakText(reply);
          return undefined;
        })
        .catch(() => {
          speakText(reply);
        });
      return;
    }
    speakText(reply);
  }

  async function askMiles(value: string, speakReply = false) {
    setBusy(true);
    try {
      const result = await api.message(value);
      const reply = result.response || result.error || "Réponse vide.";
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "miles",
          text: reply,
          error: Boolean(result.error),
        },
      ]);
      if (speakReply && !result.error && ttsEnabled) speakReplyText(reply);
    } catch (exc) {
      setMessages((current) => [
        ...current,
        { id: nextId.current++, role: "miles", text: errorMessage(exc), error: true },
      ]);
    } finally {
      setBusy(false);
      busyRef.current = false;
      if (handsFreeRef.current && !manualStopRef.current) {
        window.setTimeout(() => {
          if (
            handsFreeRef.current &&
            !manualStopRef.current &&
            !busyRef.current &&
            !recognitionRef.current &&
            !recorderRef.current
          ) {
            startListening(true);
          }
        }, 500);
      }
    }
  }

  async function submitValue(value: string, speakReply = false) {
    const clean = value.trim();
    if (!clean || busy) return;
    const id = nextId.current++;
    setMessages((current) => [...current, { id, role: "user", text: clean }]);
    setText("");
    await askMiles(clean, speakReply);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    await submitValue(text, false);
  }

  async function startLocalListening() {
    if (busyRef.current) return;
    stopSpeaking();
    stopLocalAudio();
    setVoiceNotice(null);
    try {
      const recorder = await startWavRecording({ maxMs: 15000, silenceMs: 1400 });
      recorderRef.current = recorder;
      setListening(true);
      const wav = await recorder.done;
      if (recorderRef.current === recorder) recorderRef.current = null;
      setListening(false);
      if (!wav || wav.length < 200) {
        if (handsFreeRef.current && !manualStopRef.current && !busyRef.current) {
          window.setTimeout(() => startListening(true), 400);
        } else if (!manualStopRef.current) {
          setVoiceNotice("Aucune parole détectée. Réessayez en parlant plus près du micro.");
        }
        return;
      }
      const res = await api.voiceTranscribe(bytesToBase64(wav));
      const transcript = (res.text || "").trim();
      if (!transcript) {
        setVoiceNotice("Aucune parole reconnue. Réessayez.");
        if (handsFreeRef.current && !manualStopRef.current && !busyRef.current) {
          window.setTimeout(() => startListening(true), 400);
        }
        return;
      }
      finalTranscriptRef.current = "";
      void submitValue(transcript, true);
    } catch (exc) {
      recorderRef.current = null;
      setListening(false);
      if (!manualStopRef.current) {
        setVoiceNotice(errorMessage(exc));
      }
      if (handsFreeRef.current && !manualStopRef.current && !busyRef.current) {
        window.setTimeout(() => startListening(true), 800);
      }
    }
  }

  function startListening(continuousMode = false) {
    if (localVoice?.stt) {
      void startLocalListening();
      return;
    }
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setVoiceNotice("Reconnaissance vocale indisponible dans ce navigateur : le chat texte reste utilisable.");
      return;
    }
    if (busyRef.current) return;
    try {
      recognitionRef.current?.abort();
    } catch {
      /* ignore */
    }
    stopSpeaking();
    setVoiceNotice(null);
    finalTranscriptRef.current = "";
    const recognition = new Recognition();
    recognition.lang = "fr-FR";
    recognition.continuous = continuousMode;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      if (speechSynthesisSupported() && window.speechSynthesis.speaking) {
        stopSpeaking();
      }
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || "";
        if (result.isFinal) final += transcript;
        else interim += transcript;
      }
      if (final) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${final}`.trim();
        setText(finalTranscriptRef.current);
        if (continuousMode) {
          try {
            recognition.stop();
          } catch {
            /* ignore */
          }
        }
      } else if (interim) {
        setText(`${finalTranscriptRef.current} ${interim}`.trim());
      }
    };
    recognition.onerror = (event) => {
      if (event.error !== "aborted") {
        setVoiceNotice(recognitionErrorMessage(event.error));
      }
      setListening(false);
      recognitionRef.current = null;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        handsFreeRef.current = false;
        setHandsFree(false);
      }
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      const transcript = finalTranscriptRef.current.trim();
      if (transcript) {
        finalTranscriptRef.current = "";
        void submitValue(transcript, true);
      } else if (handsFreeRef.current && !manualStopRef.current && !busyRef.current) {
        window.setTimeout(() => {
          if (
            handsFreeRef.current &&
            !manualStopRef.current &&
            !busyRef.current &&
            !recognitionRef.current &&
            !recorderRef.current
          ) {
            startListening(true);
          }
        }, 500);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceNotice("Impossible de démarrer l'écoute vocale.");
    }
  }

  function toggleListening() {
    if (listening) {
      manualStopRef.current = true;
      handsFreeRef.current = false;
      setHandsFree(false);
      if (recorderRef.current) {
        recorderRef.current.stop();
        return;
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      return;
    }
    manualStopRef.current = false;
    startListening(handsFree);
  }

  function toggleHandsFree() {
    const next = !handsFree;
    setHandsFree(next);
    handsFreeRef.current = next;
    try {
      window.localStorage.setItem("miles_voice_handsfree", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) {
      manualStopRef.current = false;
      if (busyRef.current) {
        setVoiceNotice("Mains libres activées : écoute dès que MILES a fini de répondre.");
      } else {
        startListening(true);
      }
    } else {
      manualStopRef.current = true;
      recorderRef.current?.cancel();
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      stopSpeaking();
      stopLocalAudio();
    }
  }

  function toggleTts() {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    try {
      window.localStorage.setItem("miles_voice_tts", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (!next) {
      stopSpeaking();
      stopLocalAudio();
    }
    if (next && !speechSynthesisSupported() && !localVoice?.tts) {
      setVoiceNotice("La lecture vocale n'est pas disponible dans ce navigateur.");
    }
  }

  function retry(value: string) {
    if (!value || busy) return;
    void askMiles(value);
  }

  function focusComposer() {
    inputRef.current?.focus();
  }

  function precedingUserText(index: number): string | null {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") return messages[i].text;
    }
    return null;
  }

  return (
    <>
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="mb-8 flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600 dark:text-brand-300">
            Conversation
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
            Parler à MILES
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft dark:text-slate-400">
            Le contexte est conservé côté serveur par MILES. Le site relaie le message ;
            aucune clé de fournisseur n'est exposée.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-2 rounded-pill px-3.5 py-1.5 text-xs font-medium ${
            me?.miles_configured
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              me?.miles_configured ? "bg-emerald-500" : "bg-amber-500"
            }`}
            aria-hidden="true"
          />
          {me?.miles_configured ? "MILES configuré" : "MILES non configuré"}
        </span>
      </motion.header>

      {me ? (
        me.miles_configured ? (
          <p
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-500/20 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200"
          >
            <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>
              MILES est connecté : votre message part vers la box, qui garde le contexte de la
              conversation.
            </span>
          </p>
        ) : (
          <p
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>
              MILES n'est pas encore connecté : aucun message ne peut recevoir de réponse tant
              qu'aucun accès IA n'est autorisé sur la box.
            </span>
          </p>
        )
      ) : null}

      <motion.section
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: reduce ? 0 : 0.06, ease: [0.16, 1, 0.3, 1] }}
        aria-labelledby="chat-title"
        className="surface flex flex-col overflow-hidden"
      >
        <div className="flex items-center gap-3 border-b border-slate-900/10 px-4 py-3 sm:px-6 dark:border-white/10">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-200"
            aria-hidden="true"
          >
            <MessageSquare size={17} />
          </span>
          <div className="min-w-0">
            <h2 id="chat-title" className="text-sm font-semibold">
              Fil de conversation
            </h2>
            <p className="text-[11px] text-ink-faint">contexte conservé sur la box</p>
          </div>
          <span className="ml-auto shrink-0 rounded-pill bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-ink-soft dark:bg-white/5 dark:text-slate-300">
            {messages.length} message{messages.length > 1 ? "s" : ""}
          </span>
        </div>

        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-busy={busy}
          className="flex max-h-[58vh] min-h-[320px] flex-1 flex-col gap-5 overflow-y-auto px-4 py-6 sm:px-6"
        >
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-8 text-center">
              <span
                className="grid h-14 w-14 place-items-center rounded-card bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-200"
                aria-hidden="true"
              >
                <Sparkles size={24} />
              </span>
              <h3 className="text-base font-semibold">La conversation commence ici</h3>
              <p className="max-w-sm text-sm text-ink-faint">
                Écrivez un message. Si MILES n'est pas configuré, la réponse sera une erreur
                explicite — jamais une réponse fabriquée.
              </p>
              <button
                type="button"
                onClick={focusComposer}
                className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-pill border border-brand-600/20 bg-brand-50 px-4 py-2.5 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-100 dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-100 dark:hover:bg-brand-600/25"
              >
                <MessageSquare size={15} aria-hidden="true" />
                Écrire le premier message
              </button>
            </div>
          ) : (
            messages.map((message, index) => (
              <MessageBubble
                key={message.id}
                message={message}
                retryText={precedingUserText(index)}
                busy={busy}
                onRetry={retry}
              />
            ))
          )}

          {busy ? (
            <p role="status" className="flex items-center gap-2 text-sm text-ink-faint">
              <Loader2
                size={15}
                aria-hidden="true"
                className={reduce ? "" : "animate-spin"}
              />
              MILES réfléchit
              <span className="flex items-center gap-1" aria-hidden="true">
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    className={`h-1 w-1 rounded-full bg-current ${reduce ? "" : "animate-bounce"}`}
                    style={reduce ? undefined : { animationDelay: `${dot * 140}ms` }}
                  />
                ))}
              </span>
            </p>
          ) : null}
          <div ref={bottom} />
        </div>

        <form
          onSubmit={send}
          className="border-t border-slate-900/10 px-4 pt-4 sm:px-6 dark:border-white/10"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="chat-input"
                className="mb-1.5 block text-xs font-medium text-ink-soft dark:text-slate-300"
              >
                Votre message
              </label>
              <input
                ref={inputRef}
                id="chat-input"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Écrivez à MILES…"
                disabled={busy}
                autoComplete="off"
                aria-describedby="chat-hint"
                className="min-h-11 w-full rounded-2xl border border-slate-900/10 bg-white/80 px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleListening}
                disabled={busy || !voiceSupported}
                aria-pressed={listening}
                aria-label={listening ? "Arrêter l'écoute vocale" : "Parler à MILES"}
                title={
                  voiceSupported
                    ? "Assistant vocal : parler à MILES avec le micro de cet appareil"
                    : "Reconnaissance vocale non disponible dans ce navigateur"
                }
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill border px-3.5 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  listening
                    ? "border-brand-500 bg-brand-600 text-white shadow-soft"
                    : "border-slate-900/10 bg-white/70 text-ink hover:border-brand-500/40 hover:bg-brand-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                }`}
              >
                {listening ? (
                  <MicOff size={16} aria-hidden="true" />
                ) : (
                  <Mic size={16} aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{listening ? "Arrêter" : "Parler"}</span>
              </button>
              <button
                type="button"
                onClick={toggleHandsFree}
                disabled={!voiceSupported}
                aria-pressed={handsFree}
                aria-label={
                  handsFree
                    ? "Désactiver la conversation mains libres"
                    : "Activer la conversation mains libres"
                }
                title={
                  handsFree
                    ? "Mains libres activées : MILES écoute après chaque réponse"
                    : "Mains libres : parler, MILES répond, puis réécoute automatiquement"
                }
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill border px-3.5 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  handsFree
                    ? "border-brand-500/40 bg-brand-50 text-brand-700 dark:border-brand-400/30 dark:bg-brand-600/20 dark:text-brand-100"
                    : "border-slate-900/10 bg-white/70 text-ink-soft hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
                }`}
              >
                <Radio size={16} aria-hidden="true" />
                <span className="hidden sm:inline">Mains libres</span>
              </button>
              <button
                type="button"
                onClick={toggleTts}
                aria-pressed={ttsEnabled}
                aria-label={
                  ttsEnabled
                    ? "Désactiver la lecture vocale des réponses"
                    : "Activer la lecture vocale des réponses"
                }
                title={ttsEnabled ? "Lecture vocale activée" : "Lecture vocale désactivée"}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border px-3 py-3 transition-colors ${
                  ttsEnabled
                    ? "border-brand-500/30 bg-brand-50 text-brand-700 dark:border-brand-400/30 dark:bg-brand-600/20 dark:text-brand-100"
                    : "border-slate-900/10 bg-white/70 text-ink-soft hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
                }`}
              >
                {ttsEnabled ? (
                  <Volume2 size={16} aria-hidden="true" />
                ) : (
                  <VolumeX size={16} aria-hidden="true" />
                )}
              </button>
              <motion.button
                type="submit"
                disabled={busy || !text.trim()}
                whileHover={reduce || busy || !text.trim() ? undefined : { y: -1 }}
                whileTap={reduce || busy || !text.trim() ? undefined : { scale: 0.98 }}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-pill bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-brand-600"
              >
                {busy ? (
                  <Loader2
                    size={16}
                    aria-hidden="true"
                    className={reduce ? "" : "animate-spin"}
                  />
                ) : (
                  <Send size={16} aria-hidden="true" />
                )}
                Envoyer
              </motion.button>
            </div>
          </div>
          {listening || voiceNotice || !voiceSupported ? (
            <p
              role={voiceNotice ? "alert" : "status"}
              className={`mt-3 rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                voiceNotice
                  ? "border border-amber-500/30 bg-amber-50 text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
                  : "border border-brand-500/20 bg-brand-50/80 text-brand-800 dark:border-brand-400/20 dark:bg-brand-600/10 dark:text-brand-100"
              }`}
            >
              {listening
                ? handsFree
                  ? localVoice?.stt
                    ? "Écoute mains libres hors ligne… parlez, MILES répond puis réécoute."
                    : "Écoute mains libres… parlez, MILES répond puis réécoute. Parlez pendant la réponse pour l’interrompre."
                  : localVoice?.stt
                    ? "Écoute hors ligne… parlez puis marquez une pause (15 s max)."
                    : "Écoute en cours… parlez maintenant, puis marquez une pause."
                : voiceNotice ||
                  "Reconnaissance vocale indisponible : le chat texte reste utilisable."}
            </p>
          ) : null}
          <p
            id="chat-hint"
            className="mt-3 border-t border-dashed border-slate-900/10 py-3 text-xs leading-relaxed text-ink-faint dark:border-white/10"
          >
            Entrée envoie le message ; MILES répond avec le contexte conservé sur la box.
            Parler utilise le micro de cet appareil et lit la réponse à voix haute ; Mains
            libres réécoute automatiquement après chaque réponse.
          </p>
        </form>
      </motion.section>

      <motion.details
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: reduce ? 0 : 0.12 }}
        className="group mt-4 rounded-card border border-slate-900/10 bg-white/70 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03]"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <Info size={15} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />
          Comment fonctionne cette conversation
          <ChevronRight
            size={15}
            aria-hidden="true"
            className="ml-auto text-ink-faint transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
        </summary>
        <div className="px-5 pt-1 pb-5">
          <ul className="space-y-2 text-sm leading-relaxed text-ink-soft dark:text-slate-400">
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
              Le site relaie votre message à la box ; MILES conserve le contexte côté serveur.
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
              La valeur d'un accès IA n'est jamais exposée au navigateur.
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
              Assistant vocal : la voix locale hors ligne (Vosk/Piper) est utilisée quand
              elle est installée sur la box ; sinon le micro et la lecture utilisent les API
              du navigateur. Aucune clé n'est exposée.
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
              Sans accès autorisé, la réponse est une erreur explicite — jamais une réponse
              inventée par le site.
            </li>
          </ul>
        </div>
      </motion.details>
    </>
  );
}
