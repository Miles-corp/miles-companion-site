/**
 * Génère deux boucles vidéo d'ambiance « soie / lumières liquides » sombres,
 * bleu électrique et violet, sans aucune ressource distante.
 *
 * Le shader est périodique en temps (toutes les composantes temporelles sont
 * des cos/sin de l'angle de boucle) : la boucle de 8 s est sans couture.
 *
 * Sorties : public/assets/video/silk-blue.mp4 et silk-violet.mp4
 * Usage : node scripts/render-silk-loops.mjs
 */
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, "public/assets/video");
const DURATION = 8; // secondes
const WIDTH = 1280;
const HEIGHT = 720;

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uPhase;
uniform float uSeed;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = rot * p * 2.02 + 11.7;
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes.xy) / uRes.y;
  float a = uPhase;

  vec2 w1 = vec2(cos(a), sin(a)) * 0.55;
  vec2 w2 = vec2(cos(a + 2.1), sin(a + 2.1)) * 0.55;
  vec2 q = vec2(fbm(p * 1.5 + w1 + uSeed), fbm(p * 1.5 + w2 + 3.7 + uSeed));
  vec2 r = vec2(
    fbm(p * 1.8 + 2.6 * q + vec2(cos(2.0 * a), sin(2.0 * a)) * 0.25 + 1.3),
    fbm(p * 1.8 + 2.6 * q + vec2(cos(2.0 * a + 1.9), sin(2.0 * a + 1.9)) * 0.25 + 4.2)
  );
  float f = fbm(p * 1.35 + 2.2 * r + uSeed);

  float bands = 0.5 + 0.5 * sin(f * 9.0 + r.x * 5.0 + p.x * 2.2 + p.y * 1.4);
  float fold = pow(bands, 3.2);
  float sheen = pow(smoothstep(0.35, 0.95, f), 2.4);
  float veil = smoothstep(0.15, 0.9, fbm(p * 0.9 + q * 1.5 + uSeed * 0.7));

  float mask = smoothstep(-1.25, 0.85, p.x * 0.9 + p.y * 0.35 + (veil - 0.5) * 1.15);

  vec3 col = vec3(0.005, 0.008, 0.018);
  col += uColA * fold * sheen * 1.65 * mask;
  col += uColB * pow(bands, 6.0) * sheen * 1.75 * mask;
  col += uColC * smoothstep(0.62, 0.98, f) * 0.95 * mask;
  float filament = pow(smoothstep(0.7, 0.98, bands), 2.0);
  col += uColB * filament * 1.35 * mask;

  float core = exp(-dot(p - vec2(0.38, 0.04), p - vec2(0.38, 0.04)) * 1.4);
  col += uColA * core * 0.42;

  float vig = smoothstep(1.55, 0.2, length(p * vec2(0.85, 1.05)));
  col *= 0.62 + 0.38 * vig;

  col += (hash(gl_FragCoord.xy + a * 3.0) - 0.5) * 0.012;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const VARIANTS = [
  {
    name: "silk-blue",
    seed: 1.7,
    colA: [0.07, 0.3, 0.9],
    colB: [0.34, 0.64, 1.0],
    colC: [0.48, 0.32, 0.96],
  },
  {
    name: "silk-violet",
    seed: 5.3,
    colA: [0.3, 0.2, 0.9],
    colB: [0.2, 0.66, 1.0],
    colC: [0.22, 0.42, 1.0],
  },
];

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}canvas{display:block;width:${WIDTH}px;height:${HEIGHT}px}</style></head><body><canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas></body></html>`;

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} a échoué (${code}) : ${stderr.slice(-600)}`));
    });
  });
}

await mkdir(OUT_DIR, { recursive: true });
const work = await mkdtemp(join(tmpdir(), "miles-silk-"));
const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});

try {
  for (const variant of VARIANTS) {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    page.on("pageerror", (error) => console.error("PAGEERROR", variant.name, error.message));
    await page.setContent(PAGE);
    const result = await page.evaluate(
      async ({ fragment, duration, seed, colA, colB, colC }) => {
        const canvas = document.getElementById("c");
        const gl = canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true });
        if (!gl) return { error: "WebGL indisponible" };
        const compile = (type, source) => {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader");
          return shader;
        };
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}"));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "link");
        gl.useProgram(program);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(program, "p");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.viewport(0, 0, canvas.width, canvas.height);
        const uRes = gl.getUniformLocation(program, "uRes");
        const uPhase = gl.getUniformLocation(program, "uPhase");
        const uSeed = gl.getUniformLocation(program, "uSeed");
        const uColA = gl.getUniformLocation(program, "uColA");
        const uColB = gl.getUniformLocation(program, "uColB");
        const uColC = gl.getUniformLocation(program, "uColC");
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uSeed, seed);
        gl.uniform3fv(uColA, colA);
        gl.uniform3fv(uColB, colB);
        gl.uniform3fv(uColC, colC);

        const draw = (phase) => {
          gl.uniform1f(uPhase, phase);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        draw(0);

        const stream = canvas.captureStream(30);
        const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm;codecs=vp8";
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 7_000_000 });
        const chunks = [];
        recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
        const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
        recorder.start(100);
        const started = performance.now();
        let raf = 0;
        const loop = (now) => {
          const elapsed = (now - started) / 1000;
          const phase = ((elapsed % duration) / duration) * Math.PI * 2;
          draw(phase);
          if (elapsed < duration + 1.4) raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        await new Promise((resolve) => setTimeout(resolve, duration * 1000 + 1500));
        cancelAnimationFrame(raf);
        recorder.stop();
        await stopped;
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: mime });
        const blobBuffer = await blob.arrayBuffer();
        let binary = "";
        const bytes = new Uint8Array(blobBuffer);
        const step = 0x8000;
        for (let i = 0; i < bytes.length; i += step) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return { base64: btoa(binary), mime };
      },
      { fragment: FRAGMENT, duration: DURATION, seed: variant.seed, colA: variant.colA, colB: variant.colB, colC: variant.colC },
    );
    if (result.error) throw new Error(`${variant.name}: ${result.error}`);
    const webm = join(work, `${variant.name}.webm`);
    await writeFile(webm, Buffer.from(result.base64, "base64"));
    const mp4 = join(OUT_DIR, `${variant.name}.mp4`);
    await run("ffmpeg", [
      "-y", "-i", webm,
      "-vf", "fps=24",
      "-frames:v", String(DURATION * 24),
      "-c:v", "libx264", "-preset", "slow", "-crf", "27",
      "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
      "-an", mp4,
    ]);
    const size = (await readFile(mp4)).length;
    console.log(`${variant.name}.mp4 : ${(size / 1024).toFixed(0)} Kio`);
    await page.close();
  }
} finally {
  await browser.close();
  await rm(work, { recursive: true, force: true });
}
