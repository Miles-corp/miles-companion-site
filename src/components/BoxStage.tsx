import { useEffect, useRef, useState } from "react";
import type { MotionValue } from "framer-motion";
import type { BufferGeometry, Material, Mesh } from "three";

const MODEL_URL = "/assets/models/miles-box.glb";

/**
 * Repères de défilement du film (0 = début, 1 = fin). Chaque plan occupe un
 * quart du défilement : 0 (accueil), 0,25 (plan 1), 0,5 (plan 2), 0,75
 * (plan 3), 1 (plan 4). La pose est tenue pendant le plan, puis change dans
 * l'intervalle qui mène au plan suivant.
 */
const STOPS = [0, 0.1, 0.2, 0.3, 0.45, 0.55, 0.7, 0.8, 0.95, 1];
const AZIMUTH = [0.52, 0.52, 0.12, 0.12, -0.36, -0.36, 0.95, 0.95, 0.46, 0.46];
const ELEVATION = [0.34, 0.34, 0.22, 0.22, 0.42, 0.42, 0.22, 0.22, 0.28, 0.28];
const DISTANCE = [1.04, 1.04, 1.02, 1.02, 0.88, 0.88, 1.14, 1.14, 1.0, 1.0];
const SPIN = [0.1, 0.1, -0.05, -0.05, -0.3, -0.3, 0.48, 0.48, 0.04, 0.04];
/** Décalage horizontal du boîtier (mètres) : positif = boîtier à droite. */
const SHIFT_X = [0, 0, 0.095, 0.095, -0.105, -0.105, 0.1, 0.1, 0, 0];
/** Décalage vertical (mètres) : positif = boîtier plus bas dans l'écran. */
const SHIFT_Y_DESKTOP = [0.094, 0.094, 0, 0, 0, 0, 0, 0, 0.07, 0.07];
const SHIFT_Y_MOBILE = [0.095, 0.095, -0.085, -0.085, -0.115, -0.115, -0.085, -0.085, -0.085, -0.085];
/** Faisceau lumineux : azimut, élévation, puissance, contre-jour. */
const LIGHT_AZ = [-0.9, -0.9, 0.15, 0.15, 1.2, 1.2, -0.7, -0.7, 0.8, 0.8];
const LIGHT_EL = [0.85, 0.85, 0.7, 0.7, 0.38, 0.38, 0.8, 0.8, 0.42, 0.42];
const LIGHT_POWER = [1.7, 1.7, 1.55, 1.55, 1.85, 1.85, 1.4, 1.4, 1.85, 1.85];
const RIM_POWER = [0.45, 0.45, 0.5, 0.5, 0.9, 0.9, 0.5, 0.5, 1.0, 1.0];
const WARMTH = [0.35, 0.35, 0.3, 0.3, 0.12, 0.12, 0.35, 0.35, 0.4, 0.4];
const COOLNESS = [0, 0, 0, 0, 0.45, 0.45, 0, 0, 0, 0];
/** Largeur projetée maximale du boîtier (vue de trois quarts) / côté du boîtier. */
const DIAGONAL = 1.36;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Interpolation douce entre les repères des plans. */
function sample(values: number[], progress: number): number {
  const p = clamp01(progress);
  if (p <= STOPS[0]) return values[0];
  for (let index = 1; index < STOPS.length; index += 1) {
    if (p <= STOPS[index]) {
      const span = STOPS[index] - STOPS[index - 1];
      const t = span > 0 ? (p - STOPS[index - 1]) / span : 0;
      const eased = t * t * (3 - 2 * t);
      return values[index - 1] + (values[index] - values[index - 1]) * eased;
    }
  }
  return values[values.length - 1];
}

function makeContactShadow(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    gradient.addColorStop(0, "rgba(22, 28, 48, 0.26)");
    gradient.addColorStop(0.5, "rgba(22, 28, 48, 0.09)");
    gradient.addColorStop(1, "rgba(22, 28, 48, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  }
  return canvas;
}

interface BoxStageProps {
  /** Progression lissée du défilement du film (0 à 1). */
  progress: MotionValue<number>;
}

/**
 * Scène 3D du boîtier Miles Box : canvas transparent posé dans la scène collée
 * du film. Le défilement pilote la caméra, la rotation du boîtier et le
 * faisceau lumineux. Une image studio reste affichée tant que le modèle
 * charge, ou si WebGL échoue.
 */
export function BoxStage({ progress }: BoxStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;
    const stageNode: HTMLDivElement = stage;

    let disposed = false;
    let cleanup: (() => void) | null = null;

    async function boot() {
      try {
        const THREE = await import("three");
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
        if (disposed) return;

        const renderer = new THREE.WebGLRenderer({
          canvas: canvas as HTMLCanvasElement,
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTexture;
        scene.environmentIntensity = 0.5;

        const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 12);

        scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e4e0, 0.42));

        const key = new THREE.DirectionalLight(0xffffff, 1.7);
        key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024);
        key.shadow.camera.left = -0.34;
        key.shadow.camera.right = 0.34;
        key.shadow.camera.top = 0.34;
        key.shadow.camera.bottom = -0.34;
        key.shadow.camera.near = 0.2;
        key.shadow.camera.far = 4;
        key.shadow.bias = -0.0003;
        key.shadow.normalBias = 0.004;
        key.shadow.radius = 5;
        scene.add(key);
        scene.add(key.target);

        const fill = new THREE.DirectionalLight(0xdde7ff, 0.3);
        fill.position.set(-0.9, 0.6, 0.8);
        scene.add(fill);

        const rim = new THREE.DirectionalLight(0xeef4ff, 0.45);
        scene.add(rim);
        scene.add(rim.target);

        // Ombre portée réelle + ombre de contact douce sous le boîtier.
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(1.6, 1.6),
          new THREE.ShadowMaterial({ opacity: 0.15 }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);

        const blobTexture = new THREE.CanvasTexture(makeContactShadow());
        blobTexture.colorSpace = THREE.SRGBColorSpace;
        const blob = new THREE.Mesh(
          new THREE.PlaneGeometry(0.46, 0.46),
          new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }),
        );
        blob.rotation.x = -Math.PI / 2;
        blob.position.y = 0.0006;
        scene.add(blob);

        const pivot = new THREE.Group();
        scene.add(pivot);

        // Finition satinée du GLB retouché : bleu MilesBlue, rugosité 0,42,
        // très léger vernis, reflets studio discrets.
        const material = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#0a1fd0"),
          roughness: 0.42,
          metalness: 0,
          clearcoat: 0.06,
          clearcoatRoughness: 0.4,
          ior: 1.46,
          specularIntensity: 0.9,
          envMapIntensity: 0.85,
        });

        const gltfGeometries = new Set<BufferGeometry>();
        const gltfMaterials = new Set<Material>();

        let width = 0;
        let height = 0;
        let boxSpan = 0.207;
        let boxHeight = 0.069;
        let boxCenterY = 0.0345;
        let loaded = false;
        let visible = true;
        let raf = 0;
        const started = performance.now();

        function resize() {
          width = stageNode.clientWidth;
          height = stageNode.clientHeight;
          if (!width || !height) return;
          const mobile = width < 900;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }

        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(stageNode);

        const intersectionObserver = new IntersectionObserver(
          (entries) => {
            visible = entries.some((entry) => entry.isIntersecting);
          },
          { threshold: 0.01 },
        );
        intersectionObserver.observe(stageNode);

        function frame(now: number) {
          raf = requestAnimationFrame(frame);
          if (!visible || !loaded || !width || !height) return;

          const mobile = width < 900;
          const p = clamp01(progress.get());
          const t = (now - started) / 1000;

          const azimuth = sample(AZIMUTH, p) + Math.sin(t * 0.22) * 0.035;
          const elevation = sample(ELEVATION, p);
          const zoom = sample(DISTANCE, p);
          const spin = sample(SPIN, p) + Math.sin(t * 0.3 + 0.6) * 0.03;
          const shiftX = mobile ? 0 : sample(SHIFT_X, p);
          const shiftY = mobile ? sample(SHIFT_Y_MOBILE, p) : sample(SHIFT_Y_DESKTOP, p);

          const aspect = width / height;
          const fraction = mobile ? 0.7 : 0.38;
          const baseDistance =
            (boxSpan * DIAGONAL) / (2 * Math.tan((camera.fov * Math.PI) / 360) * aspect * fraction);
          const distance = baseDistance * zoom;
          const targetX = -shiftX;
          const targetY = boxCenterY + shiftY;

          camera.position.set(
            targetX + Math.sin(azimuth) * Math.cos(elevation) * distance,
            targetY + Math.sin(elevation) * distance,
            Math.cos(azimuth) * Math.cos(elevation) * distance,
          );
          camera.lookAt(targetX, targetY, 0);
          pivot.rotation.y = spin;

          const lightAz = sample(LIGHT_AZ, p);
          const lightEl = sample(LIGHT_EL, p);
          const warmth = sample(WARMTH, p);
          const coolness = sample(COOLNESS, p);
          key.color.setRGB(1 - 0.1 * coolness, 1 - 0.05 * warmth - 0.04 * coolness, 1 - 0.12 * warmth);
          key.intensity = sample(LIGHT_POWER, p);
          key.position.set(
            Math.sin(lightAz) * Math.cos(lightEl) * 1.6,
            Math.sin(lightEl) * 1.6 + 0.03,
            Math.cos(lightAz) * Math.cos(lightEl) * 1.6,
          );
          key.target.position.set(0, 0.03, 0);

          rim.intensity = sample(RIM_POWER, p);
          rim.position.set(-Math.sin(azimuth) * 1.2, 0.75, -Math.cos(azimuth) * 1.2);
          rim.target.position.set(0, 0.04, 0);

          renderer.render(scene, camera);
        }

        const loader = new GLTFLoader();
        loader.load(
          MODEL_URL,
          (gltf) => {
            if (disposed) return;
            const model = gltf.scene;
            model.traverse((child) => {
              if ((child as { isMesh?: boolean }).isMesh) {
                const mesh = child as Mesh;
                if (mesh.geometry) gltfGeometries.add(mesh.geometry);
                const original = mesh.material;
                if (Array.isArray(original)) {
                  for (const item of original) gltfMaterials.add(item);
                } else if (original) {
                  gltfMaterials.add(original);
                }
                mesh.material = material;
                mesh.castShadow = true;
                mesh.receiveShadow = false;
              }
            });
            const bounds = new THREE.Box3().setFromObject(model);
            const center = bounds.getCenter(new THREE.Vector3());
            const size = bounds.getSize(new THREE.Vector3());
            model.position.set(-center.x, -bounds.min.y, -center.z);
            pivot.add(model);

            boxSpan = Math.max(size.x, size.z);
            boxHeight = size.y;
            boxCenterY = boxHeight * 0.5;
            blob.scale.setScalar(boxSpan / 0.207);
            loaded = true;
            setReady(true);
          },
          undefined,
          () => {
            if (!disposed) setFailed(true);
          },
        );

        resize();
        raf = requestAnimationFrame(frame);

        cleanup = () => {
          cancelAnimationFrame(raf);
          resizeObserver.disconnect();
          intersectionObserver.disconnect();
          for (const geometry of gltfGeometries) geometry.dispose();
          for (const item of gltfMaterials) item.dispose();
          material.dispose();
          blobTexture.dispose();
          blob.geometry.dispose();
          (blob.material as Material).dispose();
          ground.geometry.dispose();
          (ground.material as Material).dispose();
          envTexture.dispose();
          pmrem.dispose();
          renderer.dispose();
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    }

    void boot();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [progress]);

  return (
    <div
      ref={stageRef}
      className={`mp-stage-media${ready ? " is-ready" : ""}${failed ? " is-failed" : ""}`}
    >
      <img
        className="mp-stage-poster"
        src="/assets/img/box-hero-light-960.webp"
        srcSet="/assets/img/box-hero-light-480.webp 480w, /assets/img/box-hero-light-960.webp 960w, /assets/img/box-hero-light-1600.webp 1600w"
        sizes="100vw"
        alt=""
        width={960}
        height={640}
        draggable={false}
      />
      {!failed ? (
        <canvas ref={canvasRef} className="mp-stage-canvas" aria-hidden="true" />
      ) : null}
    </div>
  );
}
