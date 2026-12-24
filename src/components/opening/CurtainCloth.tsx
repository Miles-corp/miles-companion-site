import { useEffect, useRef } from "react";
import type { MutableRefObject, RefObject } from "react";

/**
 * Rideau de scène en WebGL (shader plein écran) : deux pans de velours bleu nuit
 * avec plis profonds, trame tissée, valance théâtrale en haut, galon sur la
 * tranche et ouverture où le tissu se rassemble sur les côtés.
 * Piloté par `progressRef.current.value` (0 fermé → 1 ouvert).
 */
export function CurtainCloth({
  progressRef,
  wordCanvasRef,
  onError,
}: {
  progressRef: MutableRefObject<{ value: number }>;
  /** Canvas 2D contenant le mot MILES 3D rendu par CurtainWord3D. */
  wordCanvasRef?: RefObject<HTMLCanvasElement | null>;
  onError?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let alive = true;
    let raf = 0;
    let renderer: import("three").WebGLRenderer | null = null;
    let cleanup: Array<() => void> = [];

    const boot = async () => {
      let THREE: typeof import("three");
      try {
        THREE = await import("three");
      } catch {
        if (alive) onError?.();
        return;
      }
      if (!alive) return;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: false,
          alpha: true,
          powerPreference: "high-performance",
        });
      } catch {
        if (alive) onError?.();
        return;
      }
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      const initialWordW = Math.max(2, Math.min(window.innerWidth || 1280, 1024));
      const initialWordH = Math.max(
        2,
        Math.round(((window.innerHeight || 800) * initialWordW) / (window.innerWidth || 1280)),
      );
      const wordCanvas = document.createElement("canvas");
      wordCanvas.width = initialWordW;
      wordCanvas.height = initialWordH;
      const wordData = new Uint8Array(initialWordW * initialWordH * 4);
      const wordTexture = new THREE.DataTexture(wordData, initialWordW, initialWordH, THREE.RGBAFormat);
      wordTexture.minFilter = THREE.LinearFilter;
      wordTexture.magFilter = THREE.LinearFilter;
      wordTexture.generateMipmaps = false;
      wordTexture.needsUpdate = true;
      const clothFallback = new THREE.DataTexture(new Uint8Array([2, 5, 12, 255]), 1, 1, THREE.RGBAFormat);
      clothFallback.needsUpdate = true;
      let clothTexture: import("three").Texture | null = null;
      const uniforms = {
        uTime: { value: 0 },
        uOpen: { value: 0 },
        uAspect: { value: 1 },
        uWord: { value: wordTexture as import("three").Texture },
        uCloth: { value: clothFallback as import("three").Texture },
        uClothReady: { value: 0 },
      };
      new THREE.TextureLoader().load("/assets/img/curtain-velvet.webp", (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.repeat.set(2, 1);
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        clothTexture = texture;
        uniforms.uCloth.value = texture;
        uniforms.uClothReady.value = 1;
      });
      let wordFrame = 0;
      const syncWordTexture = () => {
        wordFrame += 1;
        // Le mot tourne lentement : une mise à jour sur deux suffit (30 i/s).
        if (wordFrame % 2 !== 0) return;
        const source = wordCanvasRef?.current;
        if (!source || source.width < 2 || source.height < 2) return;
        const ctx = wordCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.clearRect(0, 0, initialWordW, initialWordH);
        ctx.drawImage(source, 0, 0, initialWordW, initialWordH);
        const pixels = ctx.getImageData(0, 0, initialWordW, initialWordH);
        wordTexture.image.data = new Uint8Array(pixels.data.buffer);
        wordTexture.needsUpdate = true;
      };

      const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform float uTime;
          uniform float uOpen;
          uniform float uAspect;
          uniform sampler2D uWord;
          uniform sampler2D uCloth;
          uniform float uClothReady;
          varying vec2 vUv;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          void main() {
            vec2 uv = vUv;
            float t = uTime;
            float open = clamp(uOpen, 0.0, 1.0);
            float eased = open * open * (3.0 - 2.0 * open);

            float x = (uv.x - 0.5) * 2.0;
            float y = uv.y;
            float side = x < 0.0 ? -1.0 : 1.0;
            float ax = abs(x);

            // Ouverture : les bords internes s'écartent du centre avec une
            // légère courbe de drapé (comme un rideau tiré sur ses anneaux).
            float gap = eased * 1.16;
            float edgeWave = sin(y * 3.14159 + 0.35) * (0.012 + 0.065 * eased)
                           + sin(y * 6.28318 + 0.8 + side * 0.4) * 0.015 * eased;
            float edge = gap + edgeWave;
            float inPanel = step(edge, ax);

            // Valance de scène en haut : elle se lève au début de l'ouverture.
            float valanceH = mix(0.105, 0.0, smoothstep(0.0, 0.42, open));
            float scallop = 0.016 * sin(x * 9.0 + 0.6) + 0.008 * sin(x * 21.0 - 0.3);
            float valEdge = 1.0 - valanceH + scallop * step(0.001, valanceH);
            float isValance = step(valEdge, y) * step(0.001, valanceH);

            // Ourlet bas sensible : ondulations aléatoires et petits rebonds
            // amortis au début de l'ouverture (le rideau « flotte » et se pose).
            float hemWave = 0.5 + 0.5 * sin(x * 11.0 + t * 2.4 + sin(t * 1.3) * 1.1);
            float hemRipple = 0.5 + 0.5 * sin(x * 27.0 - t * 3.6 + side * 0.7);
            float hemBounce = max(0.0, sin(t * 7.2 + x * 5.0)) * exp(-max(t - 0.25, 0.0) * 0.55);
            float hemY = 0.012 + (0.014 * hemWave + 0.006 * hemRipple + 0.034 * hemBounce) * (1.0 - 0.45 * eased);
            if (inPanel > 0.5 && y < hemY) discard;

            if (inPanel < 0.5 && isValance < 0.5) discard;

            vec3 col = vec3(0.0);

            if (inPanel > 0.5) {
              float panelWidth = max(1.0 - edge, 0.001);
              float s = clamp((ax - edge) / panelWidth, 0.0, 1.0);

              // Plis de velours larges et profonds (moins nombreux que des
              // rayures), avec micro-plis et ondulation du drapé.
              float folds = mix(7.0, 14.0, eased);
              float sway = sin(y * 3.7 + t * 0.62 + side * 0.8) * 0.16
                         + sin(y * 8.4 - t * 0.42) * 0.055
                         + sin(y * 15.0 + t * 0.3) * 0.022
                         + sin(y * 24.0 - t * 1.1 + x * 4.0) * 0.02 * (1.0 - y);
              float clothWarp = noise(vec2(s * 3.4, y * 2.2)) * 0.9
                              + noise(vec2(s * 8.0, y * 5.0)) * 0.25;
              float phase = s * folds * 6.2831853 + sway + clothWarp;
              float pleat = 0.5 + 0.5 * sin(phase);
              float slope = cos(phase);
              float crease = pow(pleat, 1.65);
              float trough = pow(1.0 - pleat, 2.1);
              float secondary = 0.5 + 0.5 * sin(phase * 2.0 + 1.7 + sin(y * 3.0) * 0.45);
              float micro = 0.5 + 0.5 * sin(phase * 3.0 + noise(vec2(s * 9.0, y * 6.0)) * 2.2);
              float billow = 0.5 + 0.5 * sin(s * 2.4 + y * 1.5 + t * 0.15);

              // Éclairage velours : creux très sombres, crêtes bleu acier,
              // reflet satiné sur le versant des plis.
              float breathe = sin(t * 0.7 + side * 0.4) * 0.5 + 0.5;
              float light = 0.03 + 0.36 * crease + 0.10 * secondary + 0.045 * micro + 0.035 * billow + 0.014 * breathe;
              light *= mix(0.52, 1.0, smoothstep(0.0, 0.72, crease));
              light *= 1.0 - 0.35 * trough;
              float vert = smoothstep(0.0, 1.0, y);
              light *= 0.58 + 0.54 * vert;
              // Assombrissement progressif vers le bord extérieur du pan.
              light *= mix(0.72, 1.0, smoothstep(1.0, 0.72, s));
              float sheen = pow(max(0.0, slope), 12.0) * smoothstep(0.25, 0.95, crease);

              // Lumière de scène venant de la fente / de derrière le rideau.
              float innerEdge = smoothstep(0.085, 0.0, s);
              light += innerEdge * (0.06 + 0.30 * crease) * (0.35 + 0.65 * eased);

              // Trame textile fine + grain de fibre.
              vec2 weaveUv = uv * vec2(1500.0, 900.0);
              float weave = 0.5 + 0.5 * sin(weaveUv.x * 0.9 + sin(weaveUv.y * 0.11) * 0.8)
                          * sin(weaveUv.y * 0.95);
              float fiber = noise(uv * vec2(380.0, 240.0));
              light += (weave - 0.5) * 0.035 + (fiber - 0.5) * 0.045;

              // Ourlet sombre en bas avec un fin reflet, qui suit l'ondulation.
              float hem = 1.0 - smoothstep(hemY, hemY + 0.034, y);
              float hemGlow = 1.0 - smoothstep(hemY, hemY + 0.007, y);
              light *= mix(1.0, 0.55, hem);
              light += hemGlow * 0.08;

              vec3 deep = vec3(0.008, 0.014, 0.030);
              vec3 mid  = vec3(0.060, 0.100, 0.185);
              vec3 hi   = vec3(0.34, 0.50, 0.82);
              col = mix(deep, mid, clamp(light * 1.62, 0.0, 1.0));
              col = mix(col, hi, clamp(pow(crease, 4.0) * (0.16 + 0.22 * eased) + innerEdge * 0.10, 0.0, 0.5));
              col += vec3(0.42, 0.58, 0.92) * sheen * 0.28 * (0.45 + 0.55 * vert);

              // Texture photo de velours (Wikimedia Commons, CC BY 4.0) :
              // matière, plis irréguliers et reflets réels, animés par le shader.
              vec2 clothUv = vec2(side < 0.0 ? (1.0 - s) * 0.5 : 0.5 + s * 0.5, y);
              clothUv.x += sin(phase * 0.22 + y * 3.2 + t * 0.25) * 0.0045;
              clothUv.y += sin(phase * 0.18 + x * 3.0 - t * 0.2) * 0.0035;
              vec4 clothSample = texture2D(uCloth, clamp(clothUv, 0.0, 1.0));
              float photoShade = 0.82 + 0.42 * crease + 0.16 * sheen;
              photoShade *= 1.0 - 0.28 * trough;
              photoShade *= mix(0.68, 1.0, smoothstep(1.0, 0.72, s));
              photoShade *= 0.84 + 0.16 * vert;
              vec3 photoCol = clothSample.rgb * photoShade;
              photoCol += vec3(0.40, 0.56, 0.92) * sheen * 0.26;
              float sweep = 0.5 + 0.5 * sin(y * 2.4 - t * 0.9 + s * 4.0 + side * 0.7);
              photoCol += vec3(0.22, 0.36, 0.66) * pow(crease, 5.0) * sweep * 0.16;
              col = mix(col, photoCol, uClothReady * 0.8);

              // Galon tissé sur la tranche interne du rideau.
              float trim = smoothstep(0.028, 0.012, s) * (1.0 - smoothstep(0.004, 0.0, s));
              float braid = 0.55 + 0.45 * sin(y * 220.0 + s * 40.0);
              col = mix(col, vec3(0.42, 0.58, 0.92) * (0.55 + 0.45 * braid), trim * 0.55 * (0.5 + 0.5 * eased));
              col += vec3(0.30, 0.52, 0.95) * innerEdge * 0.18 * (0.25 + 0.75 * eased);

              // Reflet spéculaire léger sur les crêtes.
              col += vec3(0.55, 0.68, 0.95) * pow(crease, 9.0) * 0.12 * (0.4 + 0.6 * vert);

              // Mot MILES intégré au tissu : il épouse les plis et l'éclairage
              // du velours, se comprime et part avec les pans à l'ouverture.
              float wordFade = 1.0 - smoothstep(0.68, 0.96, eased);
              vec2 wordUv = vec2(side < 0.0 ? (1.0 - s) * 0.5 : 0.5 + s * 0.5, 1.0 - y);
              wordUv.x += sin(phase * 0.45 + 1.3) * 0.0055;
              wordUv.y += sin(phase * 0.26 + y * 6.0) * 0.0035;
              vec2 wordClamped = clamp(wordUv, 0.0, 1.0);
              vec4 wordSample = texture2D(uWord, wordClamped);
              float wordAlpha = smoothstep(0.03, 0.72, wordSample.a) * wordFade;
              if (wordAlpha > 0.001) {
                float wordShadow = texture2D(uWord, clamp(wordUv + vec2(0.002, -0.0045), 0.0, 1.0)).a * wordFade;
                col *= 1.0 - wordShadow * 0.5 * (1.0 - wordAlpha);
                float clothShade = 0.24 + 0.58 * crease + 0.09 * secondary + 0.05 * vert;
                clothShade *= 1.0 - 0.32 * trough;
                vec3 wordCol = wordSample.rgb * clothShade;
                wordCol = mix(wordCol, vec3(0.55, 0.68, 0.9), 0.18);
                wordCol += vec3(0.45, 0.62, 0.95) * pow(crease, 8.0) * 0.2;
                col = mix(col, wordCol, wordAlpha * 0.88);
              }

              // Ombre portée de la valance sur le haut du rideau.
              if (isValance < 0.5 && valanceH > 0.001) {
                col *= mix(0.52, 1.0, smoothstep(0.0, 0.075, valEdge - y));
              }
            }

            if (isValance > 0.5) {
              // Valance : plis verticaux réguliers sur toute la largeur.
              float vPhase = x * 7.0 * 6.2831853 + sin(x * 3.0 + t * 0.35) * 0.35 + noise(vec2(x * 4.0, t * 0.2)) * 0.8;
              float vPleat = 0.5 + 0.5 * sin(vPhase);
              float vCrease = pow(vPleat, 1.9);
              float vLight = 0.045 + 0.34 * vCrease + 0.075 * (0.5 + 0.5 * sin(vPhase * 2.0 + 1.2));
              vLight *= 0.85 + 0.25 * smoothstep(valEdge, 1.0, y);
              float vWeave = 0.5 + 0.5 * sin(uv.x * 1500.0 * 0.9) * sin(uv.y * 900.0 * 0.95);
              vLight += (vWeave - 0.5) * 0.03;

              vec3 vDeep = vec3(0.008, 0.014, 0.028);
              vec3 vMid  = vec3(0.06, 0.095, 0.17);
              vec3 vHi   = vec3(0.34, 0.50, 0.82);
              vec3 vCol = mix(vDeep, vMid, clamp(vLight * 1.5, 0.0, 1.0));
              vCol = mix(vCol, vHi, clamp(pow(vCrease, 4.0) * 0.35, 0.0, 0.45));

              // Galon bleu clair au bord inférieur de la valance.
              float braidBand = smoothstep(0.018, 0.004, y - valEdge) * smoothstep(0.0, 0.004, y - valEdge);
              float braidPattern = 0.6 + 0.4 * sin(x * 140.0);
              vCol = mix(vCol, vec3(0.48, 0.64, 0.98) * braidPattern, braidBand * 0.8);

              vec4 vCloth = texture2D(uCloth, clamp(vec2(uv.x, y), 0.0, 1.0));
              vCol = mix(vCol, vCloth.rgb * (0.58 + 0.55 * vCrease), uClothReady * 0.7);
              col = mix(col, vCol, isValance);
            }

            // Fente centrale subtile quand le rideau est fermé.
            float seam = smoothstep(0.012, 0.0, ax) * (1.0 - eased) * inPanel;
            col += vec3(0.10, 0.16, 0.30) * seam * 0.25;

            // Vignette douce + grain filmique.
            float vig = 1.0 - 0.35 * pow(abs(x) * 0.5 + abs(y - 0.5) * 0.25, 2.0);
            col *= vig;
            col += (hash(uv * vec2(1920.0, 1080.0) + floor(t * 24.0)) - 0.5) * 0.012;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });

      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      scene.add(mesh);

      const resize = () => {
        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;
        renderer?.setSize(width, height, false);
        uniforms.uAspect.value = width / height;
      };
      resize();
      window.addEventListener("resize", resize);
      cleanup.push(() => window.removeEventListener("resize", resize));

      const clock = new THREE.Clock();
      const tick = () => {
        raf = requestAnimationFrame(tick);
        if (!alive || !renderer) return;
        if (document.hidden) return;
        uniforms.uTime.value = clock.getElapsedTime();
        uniforms.uOpen.value = progressRef.current.value;
        syncWordTexture();
        renderer.render(scene, camera);
      };
      tick();

      cleanup.push(() => {
        cancelAnimationFrame(raf);
        mesh.geometry.dispose();
        material.dispose();
        wordTexture.dispose();
        clothFallback.dispose();
        clothTexture?.dispose();
        renderer?.dispose();
      });
    };

    void boot();

    return () => {
      alive = false;
      for (const fn of cleanup) fn();
      cleanup = [];
    };
  }, [progressRef, wordCanvasRef, onError]);

  return <canvas ref={canvasRef} className="mc-cloth-canvas" aria-hidden="true" />;
}
