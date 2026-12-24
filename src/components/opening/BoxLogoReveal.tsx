import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { LightRays } from "../fx/LightRays";
import {
  sfxBoxLift,
  sfxCameraRise,
  sfxImpact,
  sfxLogoShimmer,
  sfxLogoZoom,
  sfxRevealChime,
} from "../../lib/sfx";
import "./box-logo-reveal.css";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

interface OpeningState {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
  boxLift: number;
  boxRotY: number;
  boxRotX: number;
  boxTilt: number;
  lecternY: number;
}

interface RenderRig {
  render: () => void;
  projectLid: () => { x: number; y: number; size: number };
  state: OpeningState;
  canvas: HTMLCanvasElement;
}

/**
 * Séquence cinématique après le rideau, en vraie 3D :
 * - pupitre en marbre (`desk-lectern.glb`) et Miles Box (`miles-box.glb`) ;
 * - la caméra découvre le pupitre, passe au-dessus de la box et s'arrête ;
 * - la box se soulève, le logo du couvercle s'illumine et se détache ;
 * - le logo grandit et vient recouvrir l'écran pour révéler le site.
 */
export function BoxLogoReveal({
  start,
  onFinished,
  onSkip,
}: {
  start: boolean;
  onFinished: () => void;
  onSkip: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const raysRef = useRef<HTMLDivElement>(null);
  const lidMarkRef = useRef<HTMLDivElement>(null);
  const emergeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<RenderRig | null>(null);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    tlRef.current = null;
    onFinished();
  }, [onFinished]);

  const skip = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    tlRef.current?.kill();
    tlRef.current = null;
    onSkip();
  }, [onSkip]);

  // ---- Scène Three.js : pupitre en marbre + Miles Box ----
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return undefined;
    let alive = true;
    let raf = 0;
    let renderer: import("three").WebGLRenderer | null = null;
    const disposables: Array<() => void> = [];

    const boot = async () => {
      let THREE: typeof import("three");
      let GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js").GLTFLoader;
      try {
        [THREE, { GLTFLoader }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
        ]);
      } catch {
        if (alive) setFailed(true);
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
        if (alive) setFailed(true);
        return;
      }
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const addPanel = (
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
        panel.lookAt(0, 0.3, 0);
        envScene.add(panel);
      };
      addPanel(3.4, 2.2, [-2.6, 2.6, 2.0], 0xfff6ea, 3.6);
      addPanel(1.1, 3.0, [3.0, 1.4, 1.2], 0xbcd4ff, 1.6);
      addPanel(3.6, 0.6, [0.2, 2.8, -2.8], 0xd6e4ff, 4.6);
      addPanel(0.5, 2.6, [1.2, 3.4, 0.0], 0xffffff, 2.4);
      const envTexture = pmrem.fromScene(envScene, 0.04).texture;
      envScene.traverse((object) => {
        const mesh = object as import("three").Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as import("three").Material).dispose();
        }
      });
      scene.environment = envTexture;
      scene.environmentIntensity = 1.0;

      scene.add(new THREE.HemisphereLight(0xdfeaff, 0x0a1224, 0.5));
      const key = new THREE.DirectionalLight(0xfff4e8, 2.5);
      key.position.set(0.9, 2.4, 1.5);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -0.55;
      key.shadow.camera.right = 0.55;
      key.shadow.camera.top = 0.75;
      key.shadow.camera.bottom = -0.35;
      key.shadow.camera.near = 0.1;
      key.shadow.camera.far = 6;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.003;
      key.shadow.radius = 4;
      key.target.position.set(0, 0.42, 0);
      scene.add(key, key.target);

      const rimBlue = new THREE.DirectionalLight(0x4b9bff, 2.4);
      rimBlue.position.set(-1.5, 1.1, -1.5);
      rimBlue.target.position.set(0, 0.42, 0);
      scene.add(rimBlue, rimBlue.target);

      const rimCyan = new THREE.DirectionalLight(0x5cecff, 1.3);
      rimCyan.position.set(1.5, 0.7, -1.2);
      rimCyan.target.position.set(0, 0.42, 0);
      scene.add(rimCyan, rimCyan.target);

      const fill = new THREE.DirectionalLight(0xa9c8ff, 0.65);
      fill.position.set(-1.2, 0.8, 1.2);
      scene.add(fill);

      const skySpot = new THREE.SpotLight(0xffffff, 12, 5, 0.55, 0.7, 1.4);
      skySpot.position.set(0.05, 2.4, 0.45);
      skySpot.target.position.set(0, 0.45, 0);
      scene.add(skySpot, skySpot.target);

      // Sol invisible qui ne reçoit que l'ombre portée du pupitre.
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 5),
        new THREE.ShadowMaterial({ opacity: 0.34 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.002;
      floor.receiveShadow = true;
      scene.add(floor);

      const lecternGroup = new THREE.Group();
      const boxGroup = new THREE.Group();
      scene.add(lecternGroup, boxGroup);

      const boxMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#0a35e0"),
        roughness: 0.42,
        metalness: 0,
        clearcoat: 0.12,
        clearcoatRoughness: 0.36,
        ior: 1.46,
        specularIntensity: 0.92,
        envMapIntensity: 0.95,
      });
      const metalMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#cfd8e8"),
        roughness: 0.3,
        metalness: 1,
        envMapIntensity: 1.1,
      });

      const state: OpeningState = {
        camX: 0.62,
        camY: 0.66,
        camZ: 1.48,
        lookX: 0,
        lookY: 0.38,
        lookZ: 0,
        fov: 30,
        boxLift: 0,
        boxRotY: -0.28,
        boxRotX: 0.01,
        boxTilt: 0,
        lecternY: 0,
      };
      let boxBaseY = 0.483;
      let logoWorldSize = 0.12;
      let width = 0;
      let height = 0;
      const lidWorld = new THREE.Vector3();
      const lidCenter = new THREE.Vector3();
      const cameraRight = new THREE.Vector3();

      const resize = () => {
        width = canvas.clientWidth || window.innerWidth;
        height = canvas.clientHeight || window.innerHeight;
        if (!width || !height) return;
        renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer?.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      resize();
      window.addEventListener("resize", resize);
      disposables.push(() => window.removeEventListener("resize", resize));

      const render = () => {
        if (!renderer || !alive) return;
        if (document.hidden) return;
        camera.fov = state.fov;
        camera.updateProjectionMatrix();
        camera.position.set(state.camX, state.camY, state.camZ);
        camera.lookAt(state.lookX, state.lookY, state.lookZ);
        camera.updateMatrixWorld(true);
        lecternGroup.position.y = state.lecternY;
        boxGroup.position.y = boxBaseY + state.lecternY + state.boxLift;
        boxGroup.rotation.set(state.boxRotX, state.boxRotY, state.boxTilt);
        scene.updateMatrixWorld(true);
        // Centre du logo sur le couvercle, projeté en pixels écran, et sa
        // taille projetée pour que le logo DOM coïncide exactement avec lui.
        lidCenter.set(0, 0.07, 0);
        boxGroup.localToWorld(lidCenter);
        lidWorld.copy(lidCenter).project(camera);
        const px = (lidWorld.x * 0.5 + 0.5) * width;
        const py = (-lidWorld.y * 0.5 + 0.5) * height;
        cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
        const halfWorld = lidCenter.clone().addScaledVector(cameraRight, logoWorldSize * 0.5);
        const halfProj = halfWorld.project(camera);
        const halfPx = (halfProj.x * 0.5 + 0.5) * width;
        const sizePx = Math.abs(halfPx - px) * 2;
        stage.style.setProperty("--lid-x", `${px.toFixed(1)}px`);
        stage.style.setProperty("--lid-y", `${py.toFixed(1)}px`);
        stage.style.setProperty("--lid-size", `${Math.max(24, sizePx).toFixed(1)}px`);
        renderer.render(scene, camera);
      };

      const projectLid = () => {
        const rawX = parseFloat(stage.style.getPropertyValue("--lid-x"));
        const rawY = parseFloat(stage.style.getPropertyValue("--lid-y"));
        const rawSize = parseFloat(stage.style.getPropertyValue("--lid-size"));
        return {
          x: Number.isFinite(rawX) ? rawX : width / 2,
          y: Number.isFinite(rawY) ? rawY : height * 0.45,
          size: Number.isFinite(rawSize) ? rawSize : 96,
        };
      };

      rigRef.current = { render, projectLid, state, canvas };

      const loader = new GLTFLoader();
      const loadModel = (url: string) =>
        new Promise<import("three").Group>((resolve, reject) => {
          loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
        });

      try {
        const [lectern, box] = await Promise.all([
          loadModel("/assets/models/desk-lectern.glb"),
          loadModel("/assets/models/miles-box.glb"),
        ]);
        if (!alive) return;

        // Pupitre en marbre : normalisé pour que la box repose sur le plateau.
        const lecternBounds = new THREE.Box3().setFromObject(lectern);
        const lecternSize = lecternBounds.getSize(new THREE.Vector3());
        const lecternCenter = lecternBounds.getCenter(new THREE.Vector3());
        // Modèle normalisé en interne (~0,15 unité de large) : on l'agrandit
        // pour que le plateau mesure ~0,46 unité et porte confortablement la box.
        const lecternScale = 0.46 / Math.max(lecternSize.x, 0.001);
        lectern.scale.setScalar(lecternScale);
        lectern.position.set(
          -lecternCenter.x * lecternScale,
          -lecternBounds.min.y * lecternScale,
          -lecternCenter.z * lecternScale,
        );
        lectern.traverse((child: import("three").Object3D) => {
          const mesh = child as import("three").Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const material = mesh.material as import("three").MeshStandardMaterial;
          if (material) {
            material.envMapIntensity = 0.9;
            material.needsUpdate = true;
          }
        });
        lecternGroup.add(lectern);
        boxBaseY = lecternSize.y * lecternScale - 0.002;

        // Miles Box : centrée, posée à plat sur le plateau du pupitre.
        const boxBounds = new THREE.Box3().setFromObject(box);
        const boxSize = boxBounds.getSize(new THREE.Vector3());
        logoWorldSize = Math.min(boxSize.x, boxSize.z) * 0.46;
        const boxCenter = boxBounds.getCenter(new THREE.Vector3());
        box.position.set(-boxCenter.x, -boxBounds.min.y, -boxCenter.z);
        box.traverse((child: import("three").Object3D) => {
          const mesh = child as import("three").Mesh;
          if (!mesh.isMesh) return;
          const name = (mesh.name || "").toLowerCase();
          mesh.material =
            name.includes("logo") || name.includes("monogram") ? metalMaterial : boxMaterial;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        });
        boxGroup.add(box);
        boxGroup.position.y = boxBaseY;

        setSceneReady(true);
      } catch {
        if (alive) setFailed(true);
      }

      const tick = () => {
        raf = requestAnimationFrame(tick);
        render();
      };
      tick();

      disposables.push(() => {
        cancelAnimationFrame(raf);
        envTexture.dispose();
        pmrem.dispose();
        scene.traverse((object) => {
          const mesh = object as import("three").Mesh;
          if (mesh.isMesh) {
            mesh.geometry?.dispose();
            const material = mesh.material;
            if (Array.isArray(material)) material.forEach((m) => m.dispose());
            else material?.dispose();
          }
        });
        boxMaterial.dispose();
        metalMaterial.dispose();
        renderer?.dispose();
        rigRef.current = null;
      });
    };

    void boot();

    return () => {
      alive = false;
      for (const fn of disposables) fn();
      disposables.length = 0;
    };
  }, []);

  // Repli si la 3D n'est pas disponible : image studio + logo puis fondu.
  useEffect(() => {
    if (!failed || !start || startedRef.current) return undefined;
    startedRef.current = true;
    const timer = window.setTimeout(finish, 1800);
    return () => window.clearTimeout(timer);
  }, [failed, start, finish]);

  // ---- Timeline de la séquence (caméra, lévitation, logo, zoom) ----
  useEffect(() => {
    if (!start || !sceneReady || failed || startedRef.current) return undefined;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const rig = rigRef.current;
    const lidMark = lidMarkRef.current;
    const emerge = emergeRef.current;
    const flash = flashRef.current;
    const rays = raysRef.current;
    if (!stage || !canvas || !rig || !lidMark || !emerge || !flash || !rays) return undefined;
    startedRef.current = true;

    if (prefersReducedMotion()) {
      Object.assign(rig.state, {
        camX: 0.08,
        camY: 0.98,
        camZ: 0.68,
        lookY: 0.58,
        fov: 32,
        boxLift: 0.07,
        boxRotY: 0.05,
        boxRotX: -0.02,
        lecternY: 0,
      });
      rig.render();
      gsap.set(emerge, { opacity: 1, scale: 1, x: 0, y: 0 });
      const timer = window.setTimeout(finish, 1100);
      return () => window.clearTimeout(timer);
    }

    gsap.ticker.lagSmoothing(2000, 100);

    const state = rig.state;
    Object.assign(state, {
      camX: 0.62,
      camY: 0.66,
      camZ: 1.48,
      lookX: 0,
      lookY: 0.38,
      lookZ: 0,
      fov: 30,
      boxLift: 0,
      boxRotY: -0.28,
      boxRotX: 0.01,
      boxTilt: 0,
      lecternY: 0,
    });
    rig.render();

    gsap.set(stage, { opacity: 1 });
    gsap.set(canvas, { opacity: 0 });
    gsap.set(rays, { opacity: 0 });
    gsap.set(lidMark, { opacity: 0, scale: 0.2 });
    gsap.set(emerge, {
      opacity: 0,
      scale: 0.08,
      x: 0,
      y: 0,
      rotate: 0,
      rotationX: 0,
      transformPerspective: 900,
    });
    gsap.set(flash, { opacity: 0 });

    // Le logo DOM est dimensionné en grand (200vmin) puis réduit par transform :
    // en partant de la taille projetée du couvercle et en revenant à l'échelle
    // plein écran, il reste net au lieu d'être agrandi depuis une petite image.
    let lidScale = 0.06;
    let restScale = 0.14;
    const prepareEmerge = () => {
      const rect = stage.getBoundingClientRect();
      const lid = rig.projectLid();
      const baseSize = emerge.offsetWidth || 1;
      const restSize =
        window.innerWidth < 760
          ? Math.min(window.innerWidth * 0.42, 240)
          : Math.min(window.innerWidth * 0.24, 220);
      lidScale = Math.max(0.02, lid.size / baseSize);
      restScale = Math.max(0.04, restSize / baseSize);
      gsap.set(emerge, {
        x: lid.x - rect.left - rect.width / 2,
        y: lid.y - rect.top - rect.height / 2,
        scale: lidScale,
        rotate: -10,
        rotationX: 24,
        transformPerspective: 900,
        opacity: 0,
      });
      gsap.set(emerge, { scale: lidScale * 1.06 });
    };

    const tl = gsap.timeline({ onComplete: finish });
    tlRef.current = tl;
    if (new URLSearchParams(window.location.search).has("debugOpening")) {
      (window as unknown as { __mcLogoTl?: gsap.core.Timeline }).__mcLogoTl = tl;
      tl.pause(0);
    }

    // 1. Plan fixe sur le pupitre : la box repose dessus, la caméra ne bouge pas.
    tl.to(canvas, { opacity: 1, duration: 0.6, ease: "power2.out" }, 0)
      .to(rays, { opacity: 0.8, duration: 1.4, ease: "power2.out" }, 0.1)
      .to({}, { duration: 0.95 }, 0);

    // 2. La box se soulève du pupitre (caméra toujours fixe).
    tl.call(sfxBoxLift, undefined, 0.95)
      .to(
        state,
        {
          boxLift: 0.085,
          boxRotY: -0.04,
          boxRotX: -0.02,
          boxTilt: 0.012,
          duration: 1.5,
          ease: "power2.inOut",
        },
        0.95,
      )
      .to({}, { duration: 0.2 }, 2.45);

    // 3. Une fois levée, la caméra passe au-dessus de la box puis s'arrête.
    tl.call(sfxCameraRise, undefined, 2.5)
      .to(
        state,
        {
          camX: 0,
          camY: 1.02,
          camZ: 0.64,
          lookY: 0.6,
          fov: 32,
          duration: 1.45,
          ease: "power3.inOut",
        },
        2.5,
      )
      .to(
        state,
        { boxLift: 0.07, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: 1 },
        3.0,
      );

    // 4. Le logo du couvercle prend l'apparence de notre logo, pulse et se
    // détache : le logo DOM démarre exactement à la position et à la taille
    // projetées du logo du couvercle, puis s'élève vers le centre.
    tl.call(sfxLogoShimmer, undefined, 3.95)
      .to(lidMark, { opacity: 1, scale: 1.0, duration: 0.55, ease: "back.out(2)" }, 3.9)
      .to(lidMark, { scale: 1.06, duration: 0.24, ease: "power2.inOut" }, 4.38)
      .call(prepareEmerge, undefined, 4.56)
      .to(lidMark, { opacity: 0, duration: 0.12, ease: "power1.in" }, 4.56)
      .to(emerge, { opacity: 1, duration: 0.01 }, 4.56)
      .to(
        emerge,
        {
          scale: () => lidScale * 1.12,
          duration: 0.26,
          ease: "power2.out",
        },
        4.56,
      )
      .to(
        emerge,
        {
          x: 0,
          y: 0,
          rotate: 0,
          rotationX: 0,
          scale: () => restScale,
          duration: 1.04,
          ease: "power3.inOut",
        },
        4.72,
      )
      .to(canvas, { opacity: 0.4, duration: 0.9, ease: "power2.inOut" }, 5.05)
      .to(rays, { opacity: 0.35, duration: 0.9, ease: "power2.inOut" }, 5.05)
      .to(emerge, { scale: () => restScale * 1.07, duration: 0.26, ease: "power2.out" }, 5.58);

    // 5. Le logo grandit depuis sa grande taille de rendu et vient recouvrir
    // tout l'écran, sans pixellisation.
    tl.call(sfxLogoZoom, undefined, 5.88)
      .to(emerge, { scale: 1.08, duration: 1.24, ease: "power3.in" }, 5.88)
      .to(flash, { opacity: 0.95, duration: 0.72, ease: "power2.in" }, 6.32)
      .call(sfxImpact, undefined, 6.72)
      .to([canvas, rays], { opacity: 0, duration: 0.55, ease: "power2.in" }, 6.35)
      .call(sfxRevealChime, undefined, 6.9)
      .to(stage, { opacity: 0, duration: 0.42, ease: "power2.inOut" }, 6.95);

    return () => {
      tl.kill();
      if (tlRef.current === tl) tlRef.current = null;
      startedRef.current = false;
    };
  }, [start, sceneReady, failed, finish]);

  return (
    <div ref={stageRef} className="mc-logo-stage" aria-hidden="true">
      <div className="mc-logo-atmo">
        <div className="mc-logo-sky" />
        <div className="mc-logo-rays" ref={raysRef}>
          <LightRays tone="blue" />
        </div>
        <div className="mc-logo-vignette" />
      </div>

      {failed ? (
        <div className="mc-logo-fallback">
          <img src="/assets/img/box-hero-transparent.png" alt="" draggable={false} />
        </div>
      ) : (
        <canvas ref={canvasRef} className="mc-logo-canvas" />
      )}

      <div className="mc-logo-lid-mark" ref={lidMarkRef}>
        <img src="/assets/miles-logo.png" alt="" draggable={false} />
      </div>
      <div className="mc-logo-emerge" ref={emergeRef}>
        <img src="/assets/miles-logo.png" alt="" draggable={false} />
      </div>
      <div className="mc-logo-flash" ref={flashRef} />

      <button type="button" className="mc-skip mc-skip--stage" onClick={skip}>
        Passer l'ouverture
      </button>
    </div>
  );
}
