import { useEffect, useState } from "react";
import type { MutableRefObject, RefObject } from "react";
import type {
  BufferGeometry,
  Group,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import "./curtain-word3d.css";

/**
 * Repères de l'ouverture (en secondes), partagés entre la timeline GSAP
 * (CurtainReveal) et la scène WebGL des lettres (CurtainWord3D).
 *
 * 0 → 1,10  : M et I arrivent de la gauche, L du haut, E et S de la droite.
 * 1,10→1,32 : le mot est formé, respiration et reflet.
 * 1,32→2,24 : le mot fait un tour complet sur son axe horizontal (cercle).
 * 2,24→2,78 : M, I, E, S sortent de l'écran ; L reste et se couche.
 * 2,78→3,40 : la grande barre du L devient horizontale et remplit l'écran.
 * 3,30→4,62 : le site apparaît en miniature puis grandit jusqu'à plein écran.
 */
export const OPENING_TIMES = {
  convergeEnd: 2.35,
  spinStart: 2.75,
  spinEnd: 4.45,
  exitStart: 4.45,
  exitEnd: 5.2,
  barStart: 5.2,
  barFull: 6.15,
  revealAt: 6.1,
  flashInAt: 5.55,
  flashPeakAt: 6.15,
  flashOutAt: 6.15,
  gateFadeAt: 6.18,
  finishAt: 9.65,
} as const;

type LetterName = "M" | "I" | "L" | "E" | "S";
type EnterDir = "left" | "top" | "right";
type ExitDir = "left" | "right";

interface LetterSpec {
  enter: {
    dir: EnterDir;
    delay: number;
    duration: number;
    ease: "outQuart" | "outCubic" | "inOutCubic";
    rx: number;
    ry: number;
    rz: number;
    yDrift: number;
    arc: number;
  };
  exit: {
    dir: ExitDir;
    dy: number;
    dz: number;
    rx: number;
    ry: number;
    rz: number;
  };
}

const LETTER_SPECS: Record<LetterName, LetterSpec> = {
  M: {
    // Départ vif puis pose rapide : la plus rapide des cinq.
    enter: { dir: "left", delay: 0, duration: 1.3, ease: "outQuart", rx: 0.16, ry: 1.12, rz: -0.46, yDrift: 0.06, arc: -0.04 },
    exit: { dir: "left", dy: 0.42, dz: 0.7, rx: -0.5, ry: -1.35, rz: 0.9 },
  },
  I: {
    // Un peu plus lente, avec un flottement au milieu du trajet.
    enter: { dir: "left", delay: 0.22, duration: 1.7, ease: "inOutCubic", rx: -0.18, ry: 0.88, rz: 0.36, yDrift: -0.1, arc: -0.28 },
    exit: { dir: "left", dy: -0.38, dz: 0.4, rx: 0.75, ry: -1.1, rz: -0.7 },
  },
  L: {
    // Descente lente et posée : le L prend son temps avant de flotter.
    enter: { dir: "top", delay: 0.05, duration: 2.05, ease: "inOutCubic", rx: -1.05, ry: 0.18, rz: 0.25, yDrift: 0, arc: 0 },
    exit: { dir: "left", dy: 0, dz: 0, rx: 0, ry: 0, rz: 0 },
  },
  E: {
    enter: { dir: "right", delay: 0.15, duration: 1.45, ease: "outCubic", rx: 0.14, ry: -1.02, rz: -0.36, yDrift: 0.05, arc: 0.08 },
    exit: { dir: "right", dy: 0.4, dz: 0.55, rx: -0.55, ry: 1.25, rz: -0.85 },
  },
  S: {
    // Arrivée plus souple que E, pour désynchroniser la droite.
    enter: { dir: "right", delay: 0.1, duration: 1.75, ease: "inOutCubic", rx: -0.14, ry: -1.15, rz: 0.42, yDrift: -0.06, arc: 0.24 },
    exit: { dir: "right", dy: -0.36, dz: 0.75, rx: 0.65, ry: 1.35, rz: 0.75 },
  },
};

/**
 * Décalage volontaire de chaque lettre : le mot « MILES » n'est jamais posé
 * bien droit sur une ligne fixe. Chaque lettre a sa propre hauteur, son
 * inclinaison et un léger flottement continu (désynchronisé par `phase`).
 */
const LETTER_STYLE: Record<
  LetterName,
  { dx: number; dy: number; dz: number; rx: number; ry: number; rz: number; phase: number; drift: number }
> = {
  M: { dx: -0.03, dy: 0.085, dz: 0.02, rx: 0.1, ry: -0.22, rz: -0.16, phase: 0.2, drift: 0.04 },
  I: { dx: 0.02, dy: -0.08, dz: -0.03, rx: -0.08, ry: 0.26, rz: 0.15, phase: 1.4, drift: 0.05 },
  L: { dx: 0.0, dy: 0.03, dz: 0.01, rx: 0.05, ry: 0.12, rz: -0.09, phase: 2.5, drift: 0.035 },
  E: { dx: -0.02, dy: 0.07, dz: 0.04, rx: -0.1, ry: -0.24, rz: 0.13, phase: 3.3, drift: 0.045 },
  S: { dx: 0.03, dy: -0.09, dz: 0.0, rx: 0.12, ry: 0.2, rz: -0.17, phase: 4.2, drift: 0.055 },
};

interface LetterRuntime {
  name: LetterName;
  mesh: Mesh;
  basePos: { x: number; y: number; z: number };
  half: { x: number; y: number };
  stemLocalX: number;
  stemHalfThickness: number;
  spec: LetterSpec;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutQuart = (x: number) => 1 - Math.pow(1 - x, 4);
const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const enterEase = (kind: "outQuart" | "outCubic" | "inOutCubic", x: number) =>
  kind === "outQuart" ? easeOutQuart(x) : kind === "inOutCubic" ? easeInOutCubic(x) : easeOutCubic(x);

export function CurtainWord3D({
  onError,
  onReady,
  targetCanvasRef,
  timeRef,
}: {
  onError?: () => void;
  onReady?: () => void;
  targetCanvasRef?: RefObject<HTMLCanvasElement | null>;
  timeRef?: MutableRefObject<number>;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = targetCanvasRef?.current;
    if (!canvas) return undefined;
    let alive = true;
    let raf = 0;
    let renderer: WebGLRenderer | null = null;
    let cleanupFns: Array<() => void> = [];
    let readySent = false;
    let modelReady = false;
    let letters: LetterRuntime[] = [];
    let wordGroup: Group | null = null;
    let reflectionGroup: Group | null = null;
    const mirrorMeshes: Mesh[] = [];
    let chrome: MeshPhysicalMaterial | null = null;
    let wordWidth = 1.9;
    let baseDistance = 3.4;
    const view = { halfWidth: 1.1875, halfHeight: 0.742 };
    let camera: PerspectiveCamera | null = null;
    let scene: Scene | null = null;

    const start = async () => {
      let THREE: typeof import("three");
      let GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js").GLTFLoader;
      let DRACOLoader: typeof import("three/examples/jsm/loaders/DRACOLoader.js").DRACOLoader;
      try {
        [THREE, { GLTFLoader }, { DRACOLoader }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/loaders/DRACOLoader.js"),
        ]);
      } catch {
        if (alive) {
          setFailed(true);
          onError?.();
        }
        return;
      }
      if (!alive) return;

      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
      } catch {
        if (alive) {
          setFailed(true);
          onError?.();
        }
        return;
      }
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

      // Environnement studio doux (dégradé + grandes zones lumineuses) :
      // reflets homogènes sur toutes les lettres, sans taches blanches/noires.
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envCanvas = document.createElement("canvas");
      envCanvas.width = 2048;
      envCanvas.height = 1024;
      const envCtx = envCanvas.getContext("2d");
      if (envCtx) {
        const base = envCtx.createLinearGradient(0, 0, 0, 1024);
        base.addColorStop(0, "#ffffff");
        base.addColorStop(0.18, "#c2d7f7");
        base.addColorStop(0.42, "#4f5c7d");
        base.addColorStop(0.66, "#1e2436");
        base.addColorStop(0.86, "#0a0d18");
        base.addColorStop(1, "#020308");
        envCtx.fillStyle = base;
        envCtx.fillRect(0, 0, 2048, 1024);

        // Grandes boîtes à lumière verticales : reflets métalliques nets et
        // brillants (bandes blanches/bleu glacier) sur les arêtes des lettres.
        const softbox = (centerX: number, width: number, alpha: number, color: string) => {
          const gradient = envCtx.createLinearGradient(centerX - width / 2, 0, centerX + width / 2, 0);
          gradient.addColorStop(0, "rgba(255,255,255,0)");
          gradient.addColorStop(0.35, color);
          gradient.addColorStop(0.5, "#ffffff");
          gradient.addColorStop(0.65, color);
          gradient.addColorStop(1, "rgba(255,255,255,0)");
          envCtx.save();
          envCtx.globalAlpha = alpha;
          envCtx.fillStyle = gradient;
          envCtx.fillRect(centerX - width / 2, 0, width, 1024);
          envCtx.restore();
        };
        softbox(505, 120, 1, "rgba(235,245,255,0.98)");
        softbox(1024, 58, 0.95, "rgba(210,238,255,0.95)");
        softbox(1495, 170, 0.95, "rgba(195,225,255,0.95)");
        softbox(250, 150, 0.75, "rgba(30,190,255,0.95)");
        softbox(1810, 130, 0.7, "rgba(150,110,255,0.95)");
        softbox(760, 26, 0.85, "rgba(255,255,255,0.95)");
        softbox(1250, 22, 0.8, "rgba(255,255,255,0.95)");
        // bande lumineuse horizontale (reflet de plafonnier)
        const strip = envCtx.createLinearGradient(0, 230, 0, 330);
        strip.addColorStop(0, "rgba(255,255,255,0)");
        strip.addColorStop(0.5, "rgba(230,244,255,0.55)");
        strip.addColorStop(1, "rgba(255,255,255,0)");
        envCtx.fillStyle = strip;
        envCtx.fillRect(0, 230, 2048, 100);
        // assombrissement de la partie basse pour un contraste métallique net
        const floor = envCtx.createLinearGradient(0, 560, 0, 1024);
        floor.addColorStop(0, "rgba(3,6,16,0)");
        floor.addColorStop(0.55, "rgba(3,6,16,0.72)");
        floor.addColorStop(1, "rgba(1,2,8,0.95)");
        envCtx.fillStyle = floor;
        envCtx.fillRect(0, 560, 2048, 464);

        // Zones colorées douces (cyan à gauche, violet à droite) et sol sombre.
        const glow = (x: number, y: number, r: number, color: string) => {
          const g = envCtx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          envCtx.fillStyle = g;
          envCtx.fillRect(x - r, y - r, r * 2, r * 2);
        };
        glow(180, 430, 420, "rgba(42,200,255,0.55)");
        glow(1880, 440, 460, "rgba(160,110,255,0.6)");
        glow(1024, 860, 520, "rgba(10,22,60,0.7)");
      }
      const envSource = new THREE.CanvasTexture(envCanvas);
      envSource.mapping = THREE.EquirectangularReflectionMapping;
      envSource.colorSpace = THREE.SRGBColorSpace;
      const envTexture = pmrem.fromEquirectangular(envSource).texture;
      envSource.dispose();
      scene.environment = envTexture;
      scene.environmentIntensity = 0.95;

      scene.add(new THREE.HemisphereLight(0xe9f3ff, 0x172a5c, 0.95));
      const key = new THREE.DirectionalLight(0xffffff, 2.8);
      key.position.set(1.4, 3.8, 4.6);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xb9d6ff, 1.25);
      fill.position.set(-3.4, 0.8, 3.2);
      scene.add(fill);
      const rimCyan = new THREE.DirectionalLight(0x4fd6ff, 1.7);
      rimCyan.position.set(3.2, 1.0, -2.2);
      scene.add(rimCyan);
      const rimViolet = new THREE.DirectionalLight(0xa78bfa, 1.45);
      rimViolet.position.set(-3.0, -1.0, -1.8);
      scene.add(rimViolet);

      const baseEmissive = new THREE.Color("#235cff");
      const barEmissive = new THREE.Color("#f2f7ff");
      chrome = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        metalness: 1,
        roughness: 0.09,
        clearcoat: 1,
        clearcoatRoughness: 0.035,
        envMapIntensity: 1.85,
        emissive: baseEmissive.clone(),
        emissiveIntensity: 0.035,
      });

      // Micro-rayures procédurales (métal brossé) : carte de rugosité + bump
      // sans UV externe ; les reflets deviennent plus crédibles et vivants.
      const metalCanvas = document.createElement("canvas");
      metalCanvas.width = 512;
      metalCanvas.height = 512;
      const metalCtx = metalCanvas.getContext("2d");
      if (metalCtx) {
        metalCtx.fillStyle = "#9c9c9c";
        metalCtx.fillRect(0, 0, 512, 512);
        let seed = 20261225;
        const rnd = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        for (let i = 0; i < 2400; i += 1) {
          const x = rnd() * 512;
          const alpha = 0.04 + rnd() * 0.14;
          const light = rnd() > 0.5;
          metalCtx.strokeStyle = light
            ? `rgba(255,255,255,${alpha})`
            : `rgba(0,0,0,${alpha})`;
          metalCtx.lineWidth = 0.5 + rnd() * 1.3;
          metalCtx.beginPath();
          const y = rnd() * 512;
          const len = 40 + rnd() * 360;
          const slant = (rnd() - 0.5) * 14;
          metalCtx.moveTo(x, y);
          metalCtx.lineTo(x + slant, Math.min(560, y + len));
          metalCtx.stroke();
        }
        for (let i = 0; i < 140; i += 1) {
          const x = rnd() * 512;
          const y = rnd() * 512;
          metalCtx.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.12})`;
          metalCtx.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
        }
      }
      const metalTexture = new THREE.CanvasTexture(metalCanvas);
      metalTexture.wrapS = THREE.RepeatWrapping;
      metalTexture.wrapT = THREE.RepeatWrapping;
      metalTexture.repeat.set(2, 2);
      metalTexture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      chrome.roughnessMap = metalTexture;
      chrome.bumpMap = metalTexture;
      chrome.bumpScale = 0.014;
      chrome.roughness = 0.34;
      chrome.needsUpdate = true;

      const resize = () => {
        if (!renderer || !camera) return;
        const rect = canvas.getBoundingClientRect();
        const cssWidth = Math.max(1, rect.width || window.innerWidth || 1280);
        const cssHeight = Math.max(1, rect.height || window.innerHeight || 720);
        const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
        renderer.setPixelRatio(1);
        renderer.setSize(Math.round(cssWidth * dpr), Math.round(cssHeight * dpr), false);
        camera.aspect = cssWidth / cssHeight;
        camera.updateProjectionMatrix();
        const vfov = (camera.fov * Math.PI) / 180;
        const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
        const fitWidth = wordWidth / 0.8;
        const fitHeight = 0.72 / 0.5;
        baseDistance = Math.max(
          fitWidth / (2 * Math.tan(hfov / 2)),
          fitHeight / (2 * Math.tan(vfov / 2)),
        );
        view.halfHeight = Math.tan(vfov / 2) * baseDistance;
        view.halfWidth = view.halfHeight * camera.aspect;
      };

      window.addEventListener("resize", resize);
      cleanupFns.push(() => window.removeEventListener("resize", resize));
      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => resize());
        resizeObserver.observe(canvas);
        cleanupFns.push(() => resizeObserver?.disconnect());
      }

      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();

      const loader = new GLTFLoader();
      // Modèle compressé Draco : 884 Ko au lieu de 8,96 Mo, même géométrie.
      const draco = new DRACOLoader();
      draco.setDecoderPath("/assets/draco/");
      loader.setDRACOLoader(draco);
      cleanupFns.push(() => {
        try {
          draco.dispose();
        } catch {
          /* ignore */
        }
      });
      loader.load(
        "/assets/models/miles-text.glb",
        (gltf) => {
          if (!alive) return;
          const root = gltf.scene;
          const found = new Map<string, Mesh>();
          root.updateMatrixWorld(true);
          root.traverse((object) => {
            const mesh = object as Mesh;
            if (!mesh.isMesh) return;
            const name = (mesh.name || "").toUpperCase() as LetterName;
            if (LETTER_SPECS[name] && !found.has(name)) found.set(name, mesh);
          });

          // Repli de sécurité : si les noms manquent, on prend les enfants dans l'ordre.
          if (found.size < 5) {
            found.clear();
            const ordered = [...root.children]
              .filter((child) => (child as Mesh).isMesh)
              .sort((a, b) => a.position.x - b.position.x) as Mesh[];
            (Object.keys(LETTER_SPECS) as LetterName[]).forEach((name, index) => {
              if (ordered[index]) found.set(name, ordered[index]);
            });
          }
          if (found.size < 5) {
            setFailed(true);
            onError?.();
            return;
          }

          wordGroup = new THREE.Group();
          scene?.add(wordGroup);

          let minX = Infinity;
          let maxX = -Infinity;
          letters = [];
          (Object.keys(LETTER_SPECS) as LetterName[]).forEach((name) => {
            const mesh = found.get(name);
            if (!mesh) return;
            if (!mesh.geometry.getAttribute("normal")) mesh.geometry.computeVertexNormals();
            mesh.geometry.computeBoundingBox();
            const box = mesh.geometry.boundingBox;
            if (!box) return;
            const size = new THREE.Vector3();
            box.getSize(size);
            minX = Math.min(minX, mesh.position.x - size.x / 2);
            maxX = Math.max(maxX, mesh.position.x + size.x / 2);
            geometries.add(mesh.geometry);
            materials.add(chrome!);
            mesh.material = chrome!;

            // La tige du L est sur la gauche de sa boîte ; on mémorise son
            // centre local pour pouvoir la couper/centrer à l'horizontale.
            const half = { x: size.x / 2, y: size.y / 2 };
            letters.push({
              name,
              mesh,
              basePos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
              half,
              stemLocalX: -half.x * 0.436,
              stemHalfThickness: half.x * 0.354,
              spec: LETTER_SPECS[name],
            });
            wordGroup?.add(mesh);
          });
          // Dégradé de couleur maîtrisé sur tout le mot : bleu électrique → cyan
          // → indigo → violet, appliqué en couleurs de sommets (aucune texture
          // plaquée ni reflet tacheté).
          const palette = [
            new THREE.Color("#cfe0ff"),
            new THREE.Color("#c9efff"),
            new THREE.Color("#d8dcff"),
            new THREE.Color("#e6d6ff"),
          ];
          const samplePalette = (value: number, out: InstanceType<typeof THREE.Color>) => {
            const clamped = clamp01(value);
            const scaled = clamped * (palette.length - 1);
            const index = Math.min(palette.length - 2, Math.floor(scaled));
            return out.copy(palette[index]).lerp(palette[index + 1], scaled - index);
          };
          const span = Math.max(0.001, maxX - minX);
          const tint = new THREE.Color();
          for (const letter of letters) {
            const positions = letter.mesh.geometry.getAttribute("position");
            if (!positions) continue;
            const colors = new Float32Array(positions.count * 3);
            for (let i = 0; i < positions.count; i += 1) {
              const x = letter.basePos.x + positions.getX(i);
              samplePalette((x - minX) / span, tint);
              colors[i * 3] = tint.r;
              colors[i * 3 + 1] = tint.g;
              colors[i * 3 + 2] = tint.b;
            }
            letter.mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
          }

          // UV planaires par lettre (pour la carte de métal brossé).
          for (const letter of letters) {
            const positions = letter.mesh.geometry.getAttribute("position");
            if (!positions) continue;
            const bbox = letter.mesh.geometry.boundingBox;
            if (!bbox) continue;
            const size = new THREE.Vector3();
            bbox.getSize(size);
            const sx = Math.max(0.001, size.x);
            const sy = Math.max(0.001, size.y);
            const uvs = new Float32Array(positions.count * 2);
            for (let i = 0; i < positions.count; i += 1) {
              uvs[i * 2] = (positions.getX(i) - bbox.min.x) / sx;
              uvs[i * 2 + 1] = (positions.getY(i) - bbox.min.y) / sy;
            }
            letter.mesh.geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
          }

          // Reflet miroir au sol sous les lettres (visible pendant la pose).
          const mirrorMaterial = chrome!.clone();
          mirrorMaterial.transparent = true;
          mirrorMaterial.opacity = 0.15;
          mirrorMaterial.depthWrite = false;
          mirrorMaterial.envMapIntensity = 1.0;
          materials.add(mirrorMaterial);
          reflectionGroup = new THREE.Group();
          reflectionGroup.position.y = -0.72;
          reflectionGroup.scale.set(1, -1, 1);
          scene?.add(reflectionGroup);
          for (const letter of letters) {
            const mirror = new THREE.Mesh(letter.mesh.geometry, mirrorMaterial);
            mirror.renderOrder = -1;
            reflectionGroup.add(mirror);
            mirrorMeshes.push(mirror);
          }

          wordWidth = Math.max(1.9, maxX - minX);
          resize();

            const restPose = (letter: LetterRuntime, at: number) => {
              const style = LETTER_STYLE[letter.name];
              const wobble = Math.sin(at * 1.35 + style.phase);
              const wobble2 = Math.cos(at * 1.05 + style.phase * 1.6);
              return {
                x: letter.basePos.x + style.dx,
                y: letter.basePos.y + style.dy + style.drift * wobble,
                z: letter.basePos.z + style.dz + style.drift * 0.5 * wobble2,
                rx: style.rx + style.drift * 0.6 * wobble2,
                ry: style.ry + style.drift * 1.1 * wobble,
                rz: style.rz + style.drift * 0.8 * wobble2,
              };
            };

            const apply = (t: number) => {
            if (!wordGroup || !renderer || !camera || !scene || !chrome) return;
            renderer.toneMappingExposure = 1.12;
            wordGroup.rotation.set(0, 0, 0);
            wordGroup.position.set(0, 0, 0);
            wordGroup.scale.setScalar(1);
            chrome.emissive.copy(baseEmissive);
            chrome.emissiveIntensity = 0.035;
            for (const letter of letters) {
              letter.mesh.visible = true;
              // Pose « bancale » : jamais alignée sur une ligne droite fixe.
              const rest = restPose(letter, t);
              letter.mesh.position.set(rest.x, rest.y, rest.z);
              letter.mesh.rotation.set(rest.rx, rest.ry, rest.rz);
              letter.mesh.scale.setScalar(1);
            }

            // 1) Arrivée des lettres depuis les bords de l'écran.
            if (t < OPENING_TIMES.convergeEnd + 0.1) {
              for (const letter of letters) {
                const spec = letter.spec.enter;
                const p = clamp01((t - spec.delay) / spec.duration);
                if (p >= 1) continue;
                const e = enterEase(spec.ease, p);
                const re = enterEase(spec.ease, p);
                const rest = restPose(letter, t);
                const startX =
                  spec.dir === "left"
                    ? -view.halfWidth - letter.half.x - 0.4
                    : spec.dir === "right"
                      ? view.halfWidth + letter.half.x + 0.4
                      : rest.x + 0.06;
                const startY =
                  spec.dir === "top"
                    ? view.halfHeight + letter.half.y + 0.42
                    : rest.y + spec.yDrift;
                const startZ = spec.dir === "top" ? 0.45 : 0.65;
                const arc = Math.sin(p * Math.PI) * spec.arc;
                letter.mesh.position.set(
                  lerp(startX, rest.x, e),
                  lerp(startY, rest.y, e) + arc,
                  lerp(startZ, rest.z, e),
                );
                letter.mesh.rotation.set(
                  lerp(spec.rx, rest.rx, re),
                  lerp(spec.ry, rest.ry, re),
                  lerp(spec.rz, rest.rz, re),
                );
                letter.mesh.scale.setScalar(lerp(1.14, 1, e));
              }
            }

            // 3) Tour complet du mot sur son axe horizontal : le bas monte,
            //    le haut descend, comme une roue en 3D.
            if (t >= OPENING_TIMES.spinStart && t < OPENING_TIMES.spinEnd) {
              const p = clamp01(
                (t - OPENING_TIMES.spinStart) /
                  (OPENING_TIMES.spinEnd - OPENING_TIMES.spinStart),
              );
              const e = easeInOutCubic(p);
              const arc = Math.sin(e * Math.PI);
              wordGroup.rotation.x = -Math.PI * 2 * e;
              wordGroup.rotation.y = -0.15 * arc;
              wordGroup.position.y = 0.03 * arc;
            }

            // 4) Sortie des autres lettres, puis le L reste et se couche.
            if (t >= OPENING_TIMES.exitStart) {
              const pExit = clamp01(
                (t - OPENING_TIMES.exitStart) /
                  (OPENING_TIMES.exitEnd - OPENING_TIMES.exitStart),
              );
              const eExitMove = easeInOutCubic(pExit);
              const eOut = Math.pow(pExit, 2.5);
              const pBar = clamp01(
                (t - OPENING_TIMES.barStart) /
                  (OPENING_TIMES.barFull - OPENING_TIMES.barStart),
              );
              const eBar = Math.pow(pBar, 2.2);

              for (const letter of letters) {
                if (letter.name === "L") continue;
                const spec = letter.spec.exit;
                const rest = restPose(letter, t);
                const targetX =
                  spec.dir === "left"
                    ? -view.halfWidth - letter.half.x - 0.55
                    : view.halfWidth + letter.half.x + 0.55;
                const targetY = rest.y + spec.dy;
                const targetZ = rest.z + spec.dz;
                letter.mesh.position.set(
                  lerp(rest.x, targetX, eOut),
                  lerp(rest.y, targetY, eOut),
                  lerp(rest.z, targetZ, eOut),
                );
                letter.mesh.rotation.set(
                  rest.rx + spec.rx * eOut,
                  rest.ry + spec.ry * eOut,
                  rest.rz + spec.rz * eOut,
                );
                if (pExit >= 1) letter.mesh.visible = false;
              }

              const l = letters.find((letter) => letter.name === "L");
              if (l) {
                const rest = restPose(l, t);
                const rotZ = (-Math.PI / 2) * eExitMove;
                const sExit = lerp(1, 1.7, eExitMove);
                let s = sExit;
                if (t >= OPENING_TIMES.barStart) {
                  const coverX =
                    (view.halfWidth * 2 * 1.06) / Math.max(0.001, l.half.y * 2);
                  const coverY =
                    (view.halfHeight * 2 * 1.08) / Math.max(0.001, l.stemHalfThickness * 2);
                  const sCover = Math.max(coverX, coverY);
                  s = lerp(1.7, sCover, eBar);
                }
                const rvx = l.stemLocalX * Math.cos(rotZ);
                const rvy = l.stemLocalX * Math.sin(rotZ);
                const centerX = -rvx * s;
                const centerY = -rvy * s;
                l.mesh.position.set(
                  lerp(rest.x, centerX, eExitMove),
                  lerp(rest.y, centerY, eExitMove),
                  lerp(rest.z, 0, eExitMove),
                );
                l.mesh.rotation.set(
                  lerp(rest.rx, 0, eExitMove),
                  lerp(rest.ry, 0, eExitMove),
                  lerp(rest.rz, rotZ, eExitMove),
                );
                // Échelle uniforme : aucune déformation ni écrasement du L.
                l.mesh.scale.setScalar(s);
                if (t >= OPENING_TIMES.barStart) {
                  const glow = Math.pow(pBar, 1.5);
                  chrome!.emissive.copy(baseEmissive).lerp(barEmissive, glow);
                  chrome!.emissiveIntensity = 0.035 + 1.1 * glow;
                  renderer.toneMappingExposure = 1.12 + 0.3 * glow;
                }
              }
            }

            // Reflet au sol : uniquement quand le mot est posé (pas pendant le tour).
            if (reflectionGroup) {
              const showMirror = t < OPENING_TIMES.spinStart + 0.15;
              reflectionGroup.visible = showMirror;
              if (showMirror) {
                for (let i = 0; i < mirrorMeshes.length; i += 1) {
                  const source = letters[i];
                  const mirror = mirrorMeshes[i];
                  if (!source || !mirror) continue;
                  mirror.visible = source.mesh.visible;
                  mirror.position.copy(source.mesh.position);
                  mirror.rotation.copy(source.mesh.rotation);
                  mirror.scale.copy(source.mesh.scale);
                }
              }
            }

            camera.position.set(0, 0.06, baseDistance);
            camera.lookAt(0, 0, 0);
            renderer.render(scene, camera);
            modelReady = true;
            if (modelReady && !readySent) {
              readySent = true;
              onReady?.();
            }
          };

          const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
          const frame = () => {
            raf = requestAnimationFrame(frame);
            if (!alive || !renderer) return;
            if (document.hidden) return;
            const t = reduce ? 1.2 : Math.max(0, timeRef?.current ?? 0);
            // Le portail est masqué pendant l'agrandissement du site : on
            // arrête de rendre la scène WebGL pour libérer le GPU et garder
            // les rebonds des bandes parfaitement fluides.
            if (!reduce && t > OPENING_TIMES.gateFadeAt + 0.35) return;
            apply(t);
          };
          frame();
          cleanupFns.push(() => cancelAnimationFrame(raf));
        },
        undefined,
        () => {
          if (alive) {
            setFailed(true);
            onError?.();
          }
        },
      );

      cleanupFns.push(() => {
        cancelAnimationFrame(raf);
        envTexture.dispose();
        if (metalTexture) metalTexture.dispose();
        pmrem.dispose();
        for (const geometry of geometries) geometry.dispose();
        for (const material of materials) material.dispose();
        scene?.traverse((object) => {
          const mesh = object as Mesh;
          if (mesh.isMesh && !geometries.has(mesh.geometry)) mesh.geometry?.dispose();
        });
        renderer?.dispose();
        renderer = null;
      });
    };

    void start();

    return () => {
      alive = false;
      for (const fn of cleanupFns) fn();
      cleanupFns = [];
    };
  }, [onError, onReady, targetCanvasRef, timeRef]);

  if (failed) return null;
  return <div className="mc-word3d-engine" aria-hidden="true" />;
}
