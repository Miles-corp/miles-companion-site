import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { BufferGeometry, Material, Mesh, Object3D, Vector3, WebGLRenderer } from "three";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  QUALITY_PROFILES,
  QualityMonitor,
  estimateQuality,
  parseQualityOverride,
  readQualityEnvironment,
  readWebglSupport,
} from "../lib/quality";
import type { QualityLevel, QualityMode, QualityProfile } from "../lib/quality";
import { MOTION } from "../lib/motionTokens";
import { filmPose } from "../lib/film";
import type { BoxAnchorMap } from "../lib/boxAnchors";

const MODEL_URL = "/assets/models/miles-box.glb";
const POSTER = {
  src: "/assets/img/box-hero-transparent-960.webp",
  srcSet:
    "/assets/img/box-hero-transparent-960.webp 960w, /assets/img/box-hero-transparent-1600.webp 1600w",
};

/** Pose studio de départ : trois quarts face, vue légèrement plongeante. */
const KEY_VIEW = { azimuth: 0.52, elevation: 0.34 };
const YAW_PER_PX = 0.0085;
const PITCH_PER_PX = 0.0035;
const PITCH_MIN = -0.28;
const PITCH_MAX = 0.42;
const KEY_YAW_STEP = 0.22;
const KEY_PITCH_STEP = 0.08;
const IDLE_DELAY_MS = 1400;
/** Rotation autonome lente : 0,04 rad/s ≈ 2,3°/s. */
const IDLE_SPEED = 0.18;
const PARALLAX_AZ = 0.05;
const PARALLAX_EL = 0.025;

type StaticReason =
  | "loading"
  | "deferred"
  | "reduced-motion"
  | "no-webgl"
  | "forced-static"
  | "glb-error"
  | "boot-error"
  | "context-lost"
  | "slow";

interface InteractionState {
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  drift: number;
  /** Rotation liée au défilement de la page (accompagne la sortie du héros). */
  scrollTurn: number;
  lastInteraction: number;
  dragging: boolean;
  pointerId: number;
  lastX: number;
  lastY: number;
  pause: boolean;
  parallaxAz: number;
  parallaxEl: number;
  targetParallaxAz: number;
  targetParallaxEl: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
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

/**
 * Décide du mode d'affichage au démarrage : mouvement réduit ou absence de
 * WebGL → statique ; `?quality=` force un niveau (diagnostic) ; sinon
 * estimation locale prudente.
 */
function resolveInitialMode(): { mode: QualityMode; reason: StaticReason | "forced" | "estimate"; forced: boolean } {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return { mode: "static", reason: "reduced-motion", forced: false };
  }
  const override = parseQualityOverride(window.location.search);
  if (override === "static") return { mode: "static", reason: "forced-static", forced: true };
  if (override !== null) return { mode: override, reason: "forced", forced: true };

  const support = readWebglSupport();
  if (!support.webgl) return { mode: "static", reason: "no-webgl", forced: false };
  const estimate = estimateQuality(readQualityEnvironment(false, support));
  return {
    mode: estimate.mode,
    reason: estimate.mode === "static" ? "no-webgl" : "estimate",
    forced: false,
  };
}

interface BoxStageProps {
  /** Pendant l'ouverture (portail affiché) : aucun WebGL n'est créé. */
  deferred?: boolean;
  reduceMotion?: boolean;
  /**
   * `hero` : boîtier manipulable dans le héros (glisser, clavier, rotation
   * autonome). `film` : boîtier piloté au défilement (caméra, couvercle,
   * vue éclatée), sans interaction directe.
   */
  variant?: "hero" | "film";
  /** Progression 0..1 du film piloté au défilement (variante film). */
  progressRef?: MutableRefObject<number>;
  /** Ancrages projetés des légendes (coordonnées normalisées dans la scène). */
  anchorsRef?: MutableRefObject<BoxAnchorMap>;
  /** Rotation continue du boîtier (présentation type pub / aperçu détaché). */
  autoRotate?: boolean;
}

/**
 * Scène 3D du boîtier Miles Box, posée directement dans la page d'accueil.
 *
 * - Modèle GLB réel, éclairage studio neutre, sans halo ni dégradé ;
 * - glisser (horizontal au doigt) ou flèches du clavier pour orienter,
 *   bouton « Recentrer la vue », rotation autonome lente (pausable) ;
 * - qualité adaptative 3 niveaux + repli statique (rendu studio étiqueté) ;
 * - aucun WebGL avant le clic sur LANCER, si mouvement réduit, ou si WebGL,
 *   le GLB ou le contexte échoue.
 */
export function BoxStage({
  deferred = false,
  reduceMotion = false,
  variant = "hero",
  progressRef,
  anchorsRef,
  autoRotate = false,
}: BoxStageProps) {
  const isFilm = variant === "film";
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const interactionRef = useRef<InteractionState>({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    drift: 0,
    scrollTurn: 0,
    lastInteraction: 0,
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
    pause: false,
    parallaxAz: 0,
    parallaxEl: 0,
    targetParallaxAz: 0,
    targetParallaxEl: 0,
  });

  const [mode, setMode] = useState<QualityMode>("static");
  const [reason, setReason] = useState<StaticReason>(deferred ? "deferred" : reduceMotion ? "reduced-motion" : "loading");
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState("");

  // Synchronise l'état de pause avec la boucle de rendu.
  useEffect(() => {
    const state = interactionRef.current;
    state.pause = paused;
    state.lastInteraction = performance.now();
  }, [paused]);

  useEffect(() => {
    const root = rootRef.current;
    const stageEl = stageRef.current;
    const canvasEl = canvasRef.current;
    if (!root || !stageEl || !canvasEl) return undefined;
    const stage: HTMLDivElement = stageEl;
    const canvasNode: HTMLCanvasElement = canvasEl;

    const state = interactionRef.current;
    state.yaw = 0;
    state.pitch = 0;
    state.targetYaw = 0;
    state.targetPitch = 0;
    state.drift = 0;
    state.scrollTurn = 0;
    state.dragging = false;
    state.pointerId = -1;
    state.pause = false;
    state.parallaxAz = 0;
    state.parallaxEl = 0;
    state.targetParallaxAz = 0;
    state.targetParallaxEl = 0;
    root.dataset.yaw = "0.00";

    setReady(false);
    setMessage("");
    setPaused(false);

    if (deferred) {
      setMode("static");
      setReason("deferred");
      return undefined;
    }
    if (reduceMotion) {
      setMode("static");
      setReason("reduced-motion");
      return undefined;
    }

    const resolved = resolveInitialMode();
    const forced = resolved.forced;
    if (resolved.mode === "static") {
      setMode("static");
      setReason(resolved.reason as StaticReason);
      return undefined;
    }
    setMode(resolved.mode);
    setReason("loading");

    let cancelled = false;
    let destroy: (() => void) | null = null;
    const clearAnchorsRef = () => {
      if (anchorsRef) anchorsRef.current = {};
    };

    /** Bascule définitive en repli statique et libère les ressources WebGL. */
    const fallback = (nextReason: StaticReason, note: string) => {
      destroy?.();
      destroy = null;
      clearAnchorsRef();
      if (cancelled) return;
      setReady(false);
      setPaused(false);
      setMode("static");
      setReason(nextReason);
      setMessage(note);
    };

    async function boot() {
      const requested = resolved.mode as QualityLevel;
      let THREE: typeof import("three");
      let GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js").GLTFLoader;
      try {
        [THREE, { GLTFLoader }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
        ]);
      } catch {
        if (!cancelled) {
          setMode("static");
          setReason("boot-error");
          setMessage("Affichage statique : la vue 3D n'a pas pu être chargée.");
        }
        return;
      }
      if (cancelled) return;

      let profile: QualityProfile = QUALITY_PROFILES[requested];
      const monitor = new QualityMonitor(requested);
      let gl: WebGLRenderer;
      try {
        gl = new THREE.WebGLRenderer({
          canvas: canvasNode,
          antialias: profile.antialias,
          alpha: true,
          powerPreference: "high-performance",
        });
      } catch {
        if (!cancelled) {
          setMode("static");
          setReason("boot-error");
          setMessage("Affichage statique : la vue 3D n'est pas disponible sur cet appareil.");
        }
        return;
      }

      gl.setClearColor(0x000000, 0);
      gl.outputColorSpace = THREE.SRGBColorSpace;
      gl.toneMapping = THREE.NeutralToneMapping;
      gl.toneMappingExposure = 1.0;
      gl.shadowMap.enabled = profile.shadows;
      gl.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(gl);
      // Environnement studio procédural (softboxes émissives, aucun asset/CDN) :
      // des reflets allongés sur le bleu satiné, signature d'une présentation « pub ».
      const envScene = new THREE.Scene();
      const addEnvPanel = (
        w: number,
        h: number,
        pos: [number, number, number],
        color: number,
        intensity: number,
      ) => {
        const panel = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(intensity),
            side: THREE.DoubleSide,
          }),
        );
        panel.position.set(pos[0], pos[1], pos[2]);
        panel.lookAt(0, 0.035, 0);
        envScene.add(panel);
      };
      addEnvPanel(2.6, 1.8, [-2.4, 2.2, 2.2], 0xfff6ea, 3.4); // softbox clé
      addEnvPanel(0.9, 2.8, [2.8, 1.1, 1.2], 0xbcd4ff, 1.4); // fill froid
      addEnvPanel(3.2, 0.45, [0.2, 2.4, -2.8], 0xd6e4ff, 4.5); // rim strip
      addEnvPanel(0.4, 2.4, [1.2, 3.0, 0.0], 0xffffff, 2.2); // strip haut
      const envTexture = pmrem.fromScene(envScene, 0.035).texture;
      envScene.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as Material).dispose();
        }
      });
      scene.environment = envTexture;
      scene.environmentIntensity = 0.78;
      gl.toneMappingExposure = 1.0;

      const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 12);
      scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e4e0, 0.36));

      // Éclairage studio : softbox clé chaude, débouché froid, contre-jour marqué.
      const key = new THREE.DirectionalLight(0xfff4e8, 1.95);
      key.castShadow = profile.shadows;
      key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      key.shadow.camera.left = -0.34;
      key.shadow.camera.right = 0.34;
      key.shadow.camera.top = 0.34;
      key.shadow.camera.bottom = -0.34;
      key.shadow.camera.near = 0.2;
      key.shadow.camera.far = 4;
      key.shadow.bias = -0.0003;
      key.shadow.normalBias = 0.004;
      key.shadow.radius = 5;
      key.position.set(-0.78, 1.16, 0.82);
      key.target.position.set(0, 0.035, 0);
      scene.add(key);
      scene.add(key.target);

      const fill = new THREE.DirectionalLight(0xdbe7ff, 0.45);
      fill.position.set(-0.9, 0.6, 0.8);
      scene.add(fill);

      const rim = new THREE.DirectionalLight(0xeaf2ff, 1.2);
      rim.position.set(-0.7, 0.75, -0.85);
      rim.target.position.set(0, 0.035, 0);
      scene.add(rim);
      scene.add(rim.target);

      const groundGeometry = new THREE.PlaneGeometry(1.6, 1.6);
      const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.1 });
      const ground = new THREE.Mesh(groundGeometry, groundMaterial);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      ground.visible = profile.shadows;
      scene.add(ground);

      const blobTexture = new THREE.CanvasTexture(makeContactShadow());
      blobTexture.colorSpace = THREE.SRGBColorSpace;
      const blobGeometry = new THREE.PlaneGeometry(0.46, 0.46);
      const blobMaterial = new THREE.MeshBasicMaterial({
        map: blobTexture,
        transparent: true,
        depthWrite: false,
      });
      const blob = new THREE.Mesh(blobGeometry, blobMaterial);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.0006;
      scene.add(blob);

      // Ombre d'ambiance large et douce, en complément du contact serré.
      const blobWideGeometry = new THREE.PlaneGeometry(0.74, 0.74);
      const blobWideMaterial = new THREE.MeshBasicMaterial({
        map: blobTexture,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const blobWide = new THREE.Mesh(blobWideGeometry, blobWideMaterial);
      blobWide.rotation.x = -Math.PI / 2;
      blobWide.position.set(0.012, 0.0004, -0.01);
      scene.add(blobWide);

      const pivot = new THREE.Group();
      scene.add(pivot);

      // Finition satinée : bleu MilesBlue, rugosité 0,42, très léger vernis.
      const material = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#0a35e0"),
        roughness: 0.43,
        metalness: 0,
        clearcoat: 0.1,
        clearcoatRoughness: 0.38,
        ior: 1.46,
        specularIntensity: 0.9,
        envMapIntensity: 0.88,
      });
      // Métal brossé pour un éventuel mesh de monogramme/logo séparé.
      const metalMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#cfd8e8"),
        roughness: 0.3,
        metalness: 1,
        envMapIntensity: 1.1,
      });

      const gltfGeometries = new Set<BufferGeometry>();
      const gltfMaterials = new Set<Material>();
      const meshes: Mesh[] = [];

      let width = 0;
      let height = 0;
      let boxSpan = 0.207;
      let boxHeight = 0.069;
      let heroFitRadius = 0.13;
      let boxCenterY = 0.0345;
      let loaded = false;
      let alive = true;
      let inViewport = true;
      let raf = 0;
      let lastFrame = performance.now();
      let lid: Object3D | null = null;
      let lidBasePos = { x: 0, y: 0, z: 0 };
      let lidBaseRot = { x: 0, y: 0, z: 0 };
      let filmSmooth = 0;
      let autoSpin = 0;
      let autoCam = 0;
      const anchorDefs: Array<{ id: string; space: "lid" | "pivot"; point: Vector3 }> = [];
      const anchorVec = new THREE.Vector3();
      const fitBox = new THREE.Box3();
      const fitSphere = new THREE.Sphere();
      const fitCenter = new THREE.Vector3();
      let fitRadius = 0;
      let fitReady = false;

      function updateAnchors() {
        const target = anchorsRef?.current;
        if (!target || anchorDefs.length === 0) return;
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
        for (const def of anchorDefs) {
          anchorVec.copy(def.point);
          if (def.space === "lid" && lid) lid.localToWorld(anchorVec);
          else pivot.localToWorld(anchorVec);
          anchorVec.project(camera);
          const visible =
            anchorVec.z > -1 &&
            anchorVec.z < 1 &&
            Math.abs(anchorVec.x) < 1.25 &&
            Math.abs(anchorVec.y) < 1.25;
          target[def.id] = {
            x: anchorVec.x * 0.5 + 0.5,
            y: -anchorVec.y * 0.5 + 0.5,
            visible,
          };
        }
      }

      function resize() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        if (!width || !height) return;
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.dprCap));
        gl.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        monitor.pause();
      }

      /** Applique un profil de qualité à chaud, sans recharger la scène. */
      function applyProfile(next: QualityProfile) {
        profile = next;
        gl.shadowMap.enabled = next.shadows;
        key.castShadow = next.shadows;
        if (next.shadows) {
          if (key.shadow.map && key.shadow.mapSize.x !== next.shadowMapSize) {
            key.shadow.map.dispose();
            key.shadow.map = null;
          }
          key.shadow.mapSize.set(next.shadowMapSize, next.shadowMapSize);
        }
        ground.visible = next.shadows;
        for (const mesh of meshes) mesh.castShadow = next.shadows;
        material.needsUpdate = true;
        metalMaterial.needsUpdate = true;
        if (!next.pointerParallax) {
          state.targetParallaxAz = 0;
          state.targetParallaxEl = 0;
        }
        resize();
      }

      function frame(now: number) {
        raf = requestAnimationFrame(frame);
        const dtRaw = now - lastFrame;
        lastFrame = now;
        if (!alive || !loaded || width <= 0 || height <= 0) return;
        if (document.hidden || !inViewport) {
          monitor.pause();
          return;
        }
        const dt = clamp(dtRaw, 0, 250) / 1000;
        const aspect = width / height;
        const vfovHero = (camera.fov * Math.PI) / 180;
        const hfovHero = 2 * Math.atan(Math.tan(vfovHero / 2) * aspect);
        // Marge de 12 % autour de la sphère englobante : même à forte rotation
        // ou inclinaison, aucune partie de la box ne sort du canvas.
        const heroDistance =
          (heroFitRadius * 1.04) / Math.sin(Math.min(vfovHero, hfovHero) / 2);
        const targetY = boxCenterY;

        if (isFilm) {
          // ---- Variante film : le défilement pilote caméra et couvercle ----
          const target = clamp(progressRef?.current ?? 0, 0, 1);
          filmSmooth += (target - filmSmooth) * (1 - Math.exp(-7 * dt));
          const pose = filmPose(filmSmooth);
          if (autoRotate) {
            autoSpin += dt * 0.18;
            autoCam += dt;
          }
          if (lid) {
            lid.position.set(
              lidBasePos.x + pose.lidOffsetX * boxSpan,
              lidBasePos.y + pose.lidLift * boxHeight,
              lidBasePos.z,
            );
            lid.rotation.set(
              lidBaseRot.x + pose.lidTilt * 0.6,
              lidBaseRot.y,
              lidBaseRot.z + pose.lidTilt,
            );
          }
          // Mouvement de caméra « pub » : orbite et plongée lentes qui
          // accompagnent la rotation du boîtier, sans jamais le quitter.
          const azimuth = pose.azimuth + (autoRotate ? Math.sin(autoCam * 0.42) * 0.32 : 0);
          const elevation = clamp(
            pose.elevation + (autoRotate ? Math.sin(autoCam * 0.31 + 0.9) * 0.1 : 0),
            0.05,
            0.95,
          );
          const zoomPulse = autoRotate ? 1 + Math.sin(autoCam * 0.37 + 0.4) * 0.025 : 1;
          pivot.rotation.y = pose.yaw + autoSpin;
          pivot.updateMatrixWorld(true);
          // Cadrage automatique sur la boîte englobante de l'union coque +
          // couvercle à la pose courante : le boîtier reste toujours entier
          // dans le cadre, même couvercle levé ou vue éclatée.
          fitBox.setFromObject(pivot, true);
          fitBox.getBoundingSphere(fitSphere);
          if (!fitReady) {
            fitCenter.copy(fitSphere.center);
            fitRadius = fitSphere.radius;
            fitReady = true;
          } else {
            const fitFollow = 1 - Math.exp(-9 * dt);
            fitCenter.lerp(fitSphere.center, fitFollow);
            fitRadius += (fitSphere.radius - fitRadius) * fitFollow;
          }
          const vfov = (camera.fov * Math.PI) / 180;
          const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
          const fitDistance =
            (fitRadius * 1.06) / Math.sin(Math.min(vfov, hfov) / 2) * pose.distance * zoomPulse;
          camera.position.set(
            fitCenter.x + Math.sin(azimuth) * Math.cos(elevation) * fitDistance,
            fitCenter.y + Math.sin(elevation) * fitDistance,
            fitCenter.z + Math.cos(azimuth) * Math.cos(elevation) * fitDistance,
          );
          camera.lookAt(fitCenter);
          camera.updateMatrixWorld(true);
          rim.position.set(
            fitCenter.x - Math.sin(azimuth) * 1.2,
            fitCenter.y + 0.75,
            fitCenter.z - Math.cos(azimuth) * 1.2,
          );
          rim.target.position.copy(fitCenter);
          rim.intensity = 0.55 + pose.rim * 0.95;
          blobMaterial.opacity = clamp(1 - pose.lidLift * 0.14, 0.35, 1) * 0.8;
          blobWideMaterial.opacity = clamp(0.55 - pose.lidLift * 0.12, 0.2, 0.55);
          gl.render(scene, camera);
          updateAnchors();
        } else {
          // Rotation autonome lente après 2 s sans interaction, si le niveau la permet.
          if (profile.idleRotation && !state.pause && !state.dragging) {
            if (autoRotate) state.drift += 0.18 * dt;
            else if (now - state.lastInteraction > IDLE_DELAY_MS) state.drift += IDLE_SPEED * dt;
          }

          // Le boîtier tourne franchement quand la page défile : la rotation
          // suit la traversée de la scène dans la fenêtre (± 0,8 rad), avec
          // inertie. Elle s'ajoute à la rotation autonome et au glisser.
          if (!state.pause) {
            const rect = stage.getBoundingClientRect();
            const viewportH = window.innerHeight || 1;
            const centerY = rect.top + rect.height / 2;
            const progress = clamp((viewportH / 2 - centerY) / (viewportH * 1.1), -1, 1);
            const targetTurn = progress * MOTION.scroll.boxYawRange;
            state.scrollTurn +=
              (targetTurn - state.scrollTurn) * (1 - Math.exp(-MOTION.scroll.boxYawLerp * dt));
          }

          const follow = 1 - Math.exp(-12 * dt);
          state.yaw += (state.targetYaw - state.yaw) * follow;
          state.pitch += (state.targetPitch - state.pitch) * follow;
          const parallaxFollow = 1 - Math.exp(-6 * dt);
          state.parallaxAz += (state.targetParallaxAz - state.parallaxAz) * parallaxFollow;
          state.parallaxEl += (state.targetParallaxEl - state.parallaxEl) * parallaxFollow;

          const distance = heroDistance;
          const azimuth = KEY_VIEW.azimuth + state.parallaxAz;
          const elevation = clamp(
            KEY_VIEW.elevation + state.pitch + state.parallaxEl,
            0.05,
            0.95,
          );

          camera.position.set(
            Math.sin(azimuth) * Math.cos(elevation) * distance,
            targetY + Math.sin(elevation) * distance,
            Math.cos(azimuth) * Math.cos(elevation) * distance,
          );
          camera.lookAt(0, targetY, 0);
          pivot.rotation.y = state.yaw + state.drift + state.scrollTurn;
          rim.position.set(-Math.sin(azimuth) * 1.2, 0.75, -Math.cos(azimuth) * 1.2);
          rim.target.position.set(0, boxCenterY, 0);
          blobMaterial.opacity = 0.8;

          gl.render(scene, camera);
          updateAnchors();
        }

        if (forced) return;
        if (state.pause) {
          monitor.pause();
          return;
        }
        const change = monitor.noteFrame(dtRaw);
        if (change === "static") {
          fallback("slow", "Qualité insuffisante : la vue 3D passe en rendu studio fixe.");
          return;
        }
        if (change !== null) {
          applyProfile(QUALITY_PROFILES[change]);
          setMode(change);
          setMessage(
            `Qualité d'affichage réduite : niveau ${change} (${QUALITY_PROFILES[change].label}).`,
          );
        }
      }

      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(stage);

      const intersectionObserver = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((entry) => entry.isIntersecting);
          lastFrame = performance.now();
          monitor.pause();
        },
        { threshold: 0.01 },
      );
      intersectionObserver.observe(stage);

      const onVisibility = () => {
        lastFrame = performance.now();
        monitor.pause();
      };
      document.addEventListener("visibilitychange", onVisibility);

      const onContextLost = (event: Event) => {
        event.preventDefault();
        fallback(
          "context-lost",
          "L'affichage 3D a été interrompu : le boîtier reste visible en rendu studio fixe.",
        );
      };
      canvasNode.addEventListener("webglcontextlost", onContextLost);

      const loader = new GLTFLoader();
      loader.load(
        MODEL_URL,
        (gltf) => {
          if (cancelled || !alive) return;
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
              const meshName = (mesh.name || "").toLowerCase();
              mesh.material =
                meshName.includes("logo") || meshName.includes("monogram")
                  ? metalMaterial
                  : material;
              mesh.castShadow = profile.shadows;
              mesh.receiveShadow = true;
              meshes.push(mesh);
            }
          });
          const bounds = new THREE.Box3().setFromObject(model);
          const center = bounds.getCenter(new THREE.Vector3());
          const size = bounds.getSize(new THREE.Vector3());
          model.position.set(-center.x, -bounds.min.y, -center.z);
          pivot.add(model);
          const lidNode = model.getObjectByName("Couvercle");
          if (lidNode) {
            lid = lidNode;
            lidBasePos = { x: lidNode.position.x, y: lidNode.position.y, z: lidNode.position.z };
            lidBaseRot = { x: lidNode.rotation.x, y: lidNode.rotation.y, z: lidNode.rotation.z };
          }

          boxSpan = Math.max(size.x, size.z, 0.1);
          boxHeight = size.y;
          // Rayon de la sphère englobante : le cadrage héros reste valable
          // pour toutes les rotations / inclinaisons, sans jamais couper la box.
          heroFitRadius = 0.5 * Math.hypot(size.x, size.y, size.z);
          boxCenterY = boxHeight * 0.5;
          blob.scale.setScalar(boxSpan / 0.207);
          blobWide.scale.setScalar(boxSpan / 0.207);

          // Ancrages des légendes : points du couvercle (repère local du
          // couvercle, il suit donc son ouverture) et points de la coque.
          pivot.updateMatrixWorld(true);
          model.updateMatrixWorld(true);
          if (lid) {
            const lidBox = new THREE.Box3().setFromObject(lid);
            const lidCenter = lidBox.getCenter(new THREE.Vector3());
            const lidSize = lidBox.getSize(new THREE.Vector3());
            const toLidLocal = (point: Vector3) => lid!.worldToLocal(point.clone());
            anchorDefs.push(
              {
                id: "monogram",
                space: "lid",
                point: toLidLocal(new THREE.Vector3(lidCenter.x, lidBox.max.y + lidSize.y * 0.01, lidCenter.z)),
              },
              {
                id: "lid",
                space: "lid",
                point: toLidLocal(
                  new THREE.Vector3(
                    lidCenter.x + lidSize.x * 0.34,
                    lidCenter.y + lidSize.y * 0.2,
                    lidCenter.z + lidSize.z * 0.34,
                  ),
                ),
              },
              {
                id: "openings",
                space: "lid",
                point: toLidLocal(
                  new THREE.Vector3(
                    lidCenter.x - lidSize.x * 0.26,
                    lidBox.max.y + lidSize.y * 0.01,
                    lidCenter.z + lidSize.z * 0.1,
                  ),
                ),
              },
            );
          }
          anchorDefs.push(
            {
              id: "body",
              space: "pivot",
              point: new THREE.Vector3(-boxSpan * 0.5, boxHeight * 0.46, boxSpan * 0.14),
            },
            {
              id: "shell",
              space: "pivot",
              point: new THREE.Vector3(0, boxHeight * 0.42, boxSpan * 0.5),
            },
            {
              id: "interior",
              space: "pivot",
              point: new THREE.Vector3(0, boxHeight * 0.5, 0),
            },
          );

          loaded = true;
          state.lastInteraction = performance.now();
          lastFrame = performance.now();
          monitor.pause();
          setReady(true);
        },
        undefined,
        () => {
          if (!cancelled) {
            fallback(
              "glb-error",
              "Affichage statique : le modèle 3D n'a pas pu être chargé.",
            );
          }
        },
      );

      destroy = () => {
        alive = false;
        cancelAnimationFrame(raf);
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        canvasNode.removeEventListener("webglcontextlost", onContextLost);
        for (const geometry of gltfGeometries) geometry.dispose();
        for (const item of gltfMaterials) item.dispose();
        material.dispose();
        metalMaterial.dispose();
        blobTexture.dispose();
        blobGeometry.dispose();
        blobMaterial.dispose();
        blobWideGeometry.dispose();
        blobWideMaterial.dispose();
        groundGeometry.dispose();
        groundMaterial.dispose();
        envTexture.dispose();
        pmrem.dispose();
        gl.dispose();
        clearAnchorsRef();
      };

      resize();
      raf = requestAnimationFrame(frame);
    }

    void boot();

    return () => {
      cancelled = true;
      destroy?.();
      destroy = null;
    };
  }, [deferred, reduceMotion, variant, anchorsRef, autoRotate]);

  const updateYawAttr = useCallback(() => {
    if (rootRef.current) {
      rootRef.current.dataset.yaw = interactionRef.current.targetYaw.toFixed(2);
    }
  }, []);

  const resetView = useCallback(() => {
    const state = interactionRef.current;
    state.targetYaw = 0;
    state.targetPitch = 0;
    state.drift = 0;
    state.scrollTurn = 0;
    state.targetParallaxAz = 0;
    state.targetParallaxEl = 0;
    state.lastInteraction = performance.now();
    updateYawAttr();
    setMessage("Vue recentrée sur le boîtier.");
  }, [updateYawAttr]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!ready || event.button !== 0) return;
    const state = interactionRef.current;
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastInteraction = performance.now();
    // Au doigt, le navigateur garde la capture implicite et le défilement vertical.
    if (event.pointerType !== "touch") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* capture indisponible : le glisser reste suivi tant que le pointeur est sur la vue */
      }
    }
  }, [ready]);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const state = interactionRef.current;
    const view = viewRef.current;
    if (view && !state.dragging && event.pointerType !== "touch") {
      const rect = view.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
        const ny = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
        state.targetParallaxAz = nx * PARALLAX_AZ;
        state.targetParallaxEl = -ny * PARALLAX_EL;
      }
    }
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    // Au doigt, seul l'horizontal fait tourner le boîtier ; le vertical défile.
    state.targetYaw += dx * YAW_PER_PX;
    if (event.pointerType !== "touch") {
      state.targetPitch = clamp(state.targetPitch + dy * PITCH_PER_PX, PITCH_MIN, PITCH_MAX);
    }
    state.lastInteraction = performance.now();
    updateYawAttr();
  }, [updateYawAttr]);

  const endDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const state = interactionRef.current;
    if (event.pointerId !== state.pointerId) return;
    state.dragging = false;
    state.pointerId = -1;
    state.lastInteraction = performance.now();
  }, []);

  const onPointerLeave = useCallback(() => {
    const state = interactionRef.current;
    if (!state.dragging) {
      state.targetParallaxAz = 0;
      state.targetParallaxEl = 0;
    }
  }, []);

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!ready) return;
      const state = interactionRef.current;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      switch (event.key) {
        case "ArrowLeft":
          state.targetYaw -= KEY_YAW_STEP;
          break;
        case "ArrowRight":
          state.targetYaw += KEY_YAW_STEP;
          break;
        case "ArrowUp":
          state.targetPitch = clamp(state.targetPitch + KEY_PITCH_STEP, PITCH_MIN, PITCH_MAX);
          break;
        case "ArrowDown":
          state.targetPitch = clamp(state.targetPitch - KEY_PITCH_STEP, PITCH_MIN, PITCH_MAX);
          break;
        case "Home":
        case "0":
          resetView();
          event.preventDefault();
          return;
        default:
          return;
      }
      event.preventDefault();
      state.lastInteraction = performance.now();
      updateYawAttr();
    },
    [ready, resetView, updateYawAttr],
  );

  const isStatic = mode === "static";
  const visible3d = !isStatic && ready;
  const interactive = visible3d && !isFilm;

  const staticHint = isFilm
    ? "Vue 3D du boîtier Miles Box en image fixe. Les trois vues — boîtier fermé, couvercle, coque ouverte — sont décrites ci-dessous."
    : reason === "reduced-motion"
      ? "Rendu studio du boîtier Miles Box. La vue 3D est désactivée car les animations sont réduites."
      : reason === "loading" || reason === "deferred"
        ? "Rendu studio du boîtier Miles Box."
        : reason === "glb-error"
          ? "Rendu studio du boîtier Miles Box. Le modèle 3D n'a pas pu être chargé : la vue interactive est remplacée par ce rendu studio fixe."
          : reason === "context-lost"
            ? "Rendu studio du boîtier Miles Box. La vue 3D a été interrompue : ce rendu studio fixe la remplace."
            : reason === "slow"
              ? "Rendu studio du boîtier Miles Box. La vue 3D est remplacée par ce rendu studio fixe pour préserver la fluidité."
              : reason === "forced-static"
                ? "Rendu studio du boîtier Miles Box. La vue 3D est désactivée (mode statique demandé)."
                : "Rendu studio du boîtier Miles Box. La vue 3D n'est pas disponible sur cet appareil.";
  const hint = isFilm
    ? isStatic
      ? staticHint
      : "Vue 3D du boîtier Miles Box : le défilement pilote la caméra et l'ouverture du couvercle."
    : isStatic
      ? staticHint
      : !ready
        ? "Chargement de la vue 3D… Rendu studio du boîtier Miles Box."
        : "Faites glisser pour faire tourner le boîtier. Au clavier : flèches pour orienter, touche Origine pour recentrer.";

  return (
    <div
      ref={rootRef}
      className={`mp-box${isFilm ? " mp-box--film" : ""}`}
      data-variant={variant}
      data-quality={isStatic ? "static" : String(mode)}
      data-static-reason={isStatic ? reason : undefined}
      data-ready={visible3d ? "true" : "false"}
      data-paused={paused ? "true" : "false"}
      data-yaw="0.00"
    >
      <div className="mp-box-stage" ref={stageRef}>
        <span className="mp-box-halo" aria-hidden="true" />
        <img
          className="mp-box-poster"
          src={POSTER.src}
          srcSet={POSTER.srcSet}
          sizes={isFilm ? "(max-width: 760px) 96vw, 1100px" : "(max-width: 760px) 92vw, 1120px"}
          alt="Boîtier Miles Box bleu, détouré sur fond transparent, vu de trois quarts."
          width={960}
          height={640}
          draggable={false}
          aria-hidden={visible3d ? true : undefined}
        />
        <div
          ref={viewRef}
          className={`mp-box-view${visible3d ? " is-ready" : ""}`}
          role="group"
          tabIndex={interactive ? 0 : -1}
          aria-label="Boîtier Miles Box en 3D"
          aria-describedby="mp-box-aide"
          onPointerDown={interactive ? onPointerDown : undefined}
          onPointerMove={interactive ? onPointerMove : undefined}
          onPointerUp={interactive ? endDrag : undefined}
          onPointerCancel={interactive ? endDrag : undefined}
          onPointerLeave={interactive ? onPointerLeave : undefined}
          onKeyDown={interactive ? onKeyDown : undefined}
        >
          <canvas ref={canvasRef} className="mp-box-canvas" aria-hidden="true" />
        </div>
      </div>
      {isFilm ? (
        <p id="mp-box-aide" className="mv-sr">
          {hint}
        </p>
      ) : (
        <div className="mp-box-meta">
          <p id="mp-box-aide" className="mp-box-hint">
            {hint}
          </p>
          {interactive ? (
            <div className="mp-box-buttons">
              <button type="button" className="mp-chip" onClick={resetView}>
                <RotateCcw size={14} aria-hidden="true" />
                Recentrer la vue
              </button>
              <button
                type="button"
                className="mp-chip"
                aria-pressed={paused}
                onClick={() => setPaused((value) => !value)}
              >
                {paused ? (
                  <Play size={14} aria-hidden="true" />
                ) : (
                  <Pause size={14} aria-hidden="true" />
                )}
                {paused ? "Reprendre la rotation" : "Mettre en pause"}
              </button>
            </div>
          ) : null}
        </div>
      )}
      <div className="mv-sr" role="status" aria-live="polite">
        {message}
      </div>
    </div>
  );
}
