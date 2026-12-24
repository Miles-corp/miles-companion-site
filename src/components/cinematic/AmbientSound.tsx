import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

interface PadNodes {
  master: GainNode;
  oscillators: OscillatorNode[];
  lfo: OscillatorNode;
}

/**
 * Ambiance sonore optionnelle, coupée par défaut (comme le bouton son
 * d'aether1). Nappe sombre synthétisée localement en Web Audio : aucun
 * fichier audio, aucune ressource distante. Le bouton reste le point d'entrée
 * unique pour la future voix de MILES.
 */
export function AmbientSound() {
  const [on, setOn] = useState(false);
  const contextRef = useRef<AudioContext | null>(null);
  const padRef = useRef<PadNodes | null>(null);
  const timerRef = useRef<number | null>(null);

  const ensurePad = useCallback((): { context: AudioContext; pad: PadNodes } | null => {
    if (contextRef.current && padRef.current) {
      return { context: contextRef.current, pad: padRef.current };
    }
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    const context = new AudioCtor();
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 460;
    filter.Q.value = 0.8;
    filter.connect(master);

    const voices: Array<{ freq: number; type: OscillatorType; gain: number; detune: number }> = [
      { freq: 55, type: "sine", gain: 0.5, detune: -4 },
      { freq: 82.41, type: "sine", gain: 0.3, detune: 5 },
      { freq: 110.2, type: "triangle", gain: 0.14, detune: -7 },
      { freq: 164.8, type: "sine", gain: 0.08, detune: 6 },
    ];
    const oscillators: OscillatorNode[] = [];
    for (const voice of voices) {
      const osc = context.createOscillator();
      osc.type = voice.type;
      osc.frequency.value = voice.freq;
      osc.detune.value = voice.detune;
      const gain = context.createGain();
      gain.gain.value = voice.gain;
      osc.connect(gain).connect(filter);
      osc.start();
      oscillators.push(osc);
    }

    // Souffle très discret (bruit filtré) pour éviter une nappe trop « sinus ».
    const length = Math.floor(context.sampleRate * 2);
    const noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const noiseFilter = context.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 720;
    noiseFilter.Q.value = 0.6;
    const noiseGain = context.createGain();
    noiseGain.gain.value = 0.05;
    noise.connect(noiseFilter).connect(noiseGain).connect(master);
    noise.start();

    // LFO lent sur la coupure du filtre : la nappe respire.
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    contextRef.current = context;
    padRef.current = { master, oscillators, lfo };
    return { context, pad: { master, oscillators, lfo } };
  }, []);

  const toggle = useCallback(() => {
    setOn((previous) => {
      const next = !previous;
      const built = ensurePad();
      if (!built) return previous;
      const { context, pad } = built;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (context.state === "suspended") void context.resume();
      const now = context.currentTime;
      if (next) {
        pad.master.gain.cancelScheduledValues(now);
        pad.master.gain.setTargetAtTime(0.085, now, 0.7);
        // Petit repère sonore doux à l'activation.
        const blip = context.createOscillator();
        const blipGain = context.createGain();
        blip.type = "sine";
        blip.frequency.value = 660;
        blipGain.gain.setValueAtTime(0.0001, now);
        blipGain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
        blipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        blip.connect(blipGain).connect(context.destination);
        blip.start(now);
        blip.stop(now + 0.55);
      } else {
        pad.master.gain.cancelScheduledValues(now);
        pad.master.gain.setTargetAtTime(0, now, 0.28);
        timerRef.current = window.setTimeout(() => {
          if (contextRef.current) void contextRef.current.suspend();
        }, 1200);
      }
      return next;
    });
  }, [ensurePad]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      const pad = padRef.current;
      const context = contextRef.current;
      pad?.oscillators.forEach((osc) => {
        try {
          osc.stop();
        } catch {
          /* déjà arrêté */
        }
      });
      try {
        pad?.lfo.stop();
      } catch {
        /* déjà arrêté */
      }
      if (context && context.state !== "closed") void context.close();
      contextRef.current = null;
      padRef.current = null;
    },
    [],
  );

  return (
    <button
      type="button"
      className="mp-sound-toggle"
      aria-pressed={on}
      aria-label={on ? "Couper l'ambiance sonore" : "Activer l'ambiance sonore"}
      title={on ? "Couper l'ambiance sonore" : "Activer l'ambiance sonore"}
      onClick={toggle}
    >
      {on ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
      <span className="mp-sound-label">Son</span>
      <span className="mp-sound-dot" aria-hidden="true" data-on={on ? "true" : "false"} />
    </button>
  );
}
