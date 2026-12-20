import { describe, expect, it } from "vitest";
import { encodeWav, resampleTo16k } from "./voiceLocal";

describe("voiceLocal", () => {
  it("rééchantillonne un signal 48 kHz vers 16 kHz", () => {
    const input = new Float32Array(4800);
    const output = resampleTo16k(input, 48000);
    expect(output.length).toBe(1600);
  });

  it("conserve un signal déjà à 16 kHz", () => {
    const input = new Float32Array([0.1, -0.2, 0.3]);
    expect(resampleTo16k(input, 16000)).toBe(input);
  });

  it("encode un WAV PCM 16 bits mono 16 kHz valide", () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5]), 16000);
    const view = new DataView(wav.buffer);
    const text = (offset: number, length: number) =>
      String.fromCharCode(...wav.subarray(offset, offset + length));
    expect(wav.length).toBe(44 + 6);
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 4)).toBe("WAVE");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(40, true)).toBe(6);
  });
});
