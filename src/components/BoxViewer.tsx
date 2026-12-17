import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { Move3d, RotateCcw } from "lucide-react";

const MODEL_URL = "/assets/models/miles-box.glb";
const FALLBACK = "/assets/img/box-hero-light-960.webp";

/** Rotation au repos : 4° par seconde, comme un plateau de présentation. */
const IDLE_SPEED = (4 * Math.PI) / 180;
/** Un glissement horizontal de 1 px fait tourner le boîtier de 0,49°. */
const DRAG_SPEED = 0.0085;
/** Délai avant que le boîtier reprenne sa rotation douce après un geste. */
const RESUME_DELAY = 2400;
const INITIAL_ROTATION = -0.18;
/** Largeur de référence du boîtier (m), pour dimensionner l'ombre de contact. */
const REFERENCE_SPAN = 0.207;

interface ViewerApi {
  reset: () => void;
  nudge: (direction: number) => void;
}

/**
 * Boîtier Miles Box en vraie 3D, directement dans la page.
 * Glisser pour tourner (souris ou doigt), flèches du clavier, bouton Recentrer.
 * Rotation lente au repos, désactivée si l'utilisateur préfère réduire les mouvements.
 * L'image fixe reste affichée tant que le modèle charge, ou si WebGL échoue.
 */
export function BoxViewer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<ViewerApi | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const stageEl = stageRef.current;
    const canvas = canvasRef.current;
    if (!stageEl || !canvas) return undefined;
    const stageNode: HTMLDivElement = stageEl;

    let disposed = false;
    let cleanup: (() => void) | null = null;

    async function boot() {
      const stage: HTMLDivElement = stageNode;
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
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTexture;
        scene.environmentIntensity = 0.8;

        const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 10);

        scene.add(new THREE.HemisphereLight(0xffffff, 0xd9deee, 0.45));
        const key = new THREE.DirectionalLight(0xffffff, 1.7);
        key.position.set(0.35, 0.7, 0.5);
        key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024);
        key.shadow.camera.left = -0.3;
        key.shadow.camera.right = 0.3;
        key.shadow.camera.top = 0.3;
        key.shadow.camera.bottom = -0.3;
        key.shadow.camera.near = 0.1;
        key.shadow.camera.far = 2;
        key.shadow.bias = -0.0004;
        key.shadow.radius = 5;
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xdfe6ff, 0.45);
        fill.position.set(-0.5, 0.35, 0.25);
        scene.add(fill);

        // Ombre de contact douce sous le boîtier (dégradé radial) + ombre portée réelle.
        const shadowCanvas = document.createElement("canvas");
        shadowCanvas.width = 256;
        shadowCanvas.height = 256;
        const ctx = shadowCanvas.getContext("2d");
        if (ctx) {
          const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
          grad.addColorStop(0, "rgba(20, 28, 60, 0.22)");
          grad.addColorStop(0.5, "rgba(20, 28, 60, 0.08)");
          grad.addColorStop(1, "rgba(20, 28, 60, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 256, 256);
        }
        const blobTexture = new THREE.CanvasTexture(shadowCanvas);
        blobTexture.colorSpace = THREE.SRGBColorSpace;
        const blob = new THREE.Mesh(
          new THREE.PlaneGeometry(0.46, 0.46),
          new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }),
        );
        blob.rotation.x = -Math.PI / 2;
        blob.position.y = 0.0005;
        scene.add(blob);

        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(1.4, 1.4),
          new THREE.ShadowMaterial({ opacity: 0.16 }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);

        const pivot = new THREE.Group();
        scene.add(pivot);
        const gltfGeometries = new Set<import("three").BufferGeometry>();
        const gltfMaterials = new Set<import("three").Material>();

        const material = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#1029d6"),
          roughness: 0.34,
          metalness: 0,
          clearcoat: 0.28,
          clearcoatRoughness: 0.32,
        });

        const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        let reduceMotion = reduceQuery.matches;
        const onReduceChange = () => {
          reduceMotion = reduceQuery.matches;
        };
        reduceQuery.addEventListener("change", onReduceChange);

        let rot = INITIAL_ROTATION;
        let vel = 0;
        let dragging = false;
        let pointerId: number | null = null;
        let lastX = 0;
        let lastT = 0;
        let lastInteraction = performance.now();
        let visible = true;
        let raf = 0;
        let prev = performance.now();
        let loaded = false;

        function resize() {
          const width = stage!.clientWidth;
          const height = stage!.clientHeight;
          if (!width || !height) return;
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }

        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(stage);

        const intersectionObserver = new IntersectionObserver(
          (entries) => {
            visible = entries.some((entry) => entry.isIntersecting);
          },
          { threshold: 0.05 },
        );
        intersectionObserver.observe(stage);

        function frame(now: number) {
          raf = requestAnimationFrame(frame);
          const dt = Math.min((now - prev) / 1000, 0.05);
          prev = now;
          if (!visible || !loaded) return;
          if (!dragging) {
            if (Math.abs(vel) > 0.015) {
              rot += vel * dt;
              vel *= Math.exp(-3.6 * dt);
            } else {
              vel = 0;
              if (!reduceMotion && now - lastInteraction > RESUME_DELAY) {
                rot += IDLE_SPEED * dt;
              }
            }
          }
          pivot.rotation.y = rot;
          renderer.render(scene, camera);
        }

        function onPointerDown(event: PointerEvent) {
          if (event.button !== 0 && event.pointerType === "mouse") return;
          dragging = true;
          pointerId = event.pointerId;
          lastX = event.clientX;
          lastT = performance.now();
          lastInteraction = lastT;
          vel = 0;
          stage!.classList.add("is-dragging");
          try {
            stage!.setPointerCapture(event.pointerId);
          } catch {
            /* capture facultative */
          }
        }

        function onPointerMove(event: PointerEvent) {
          if (!dragging || event.pointerId !== pointerId) return;
          const now = performance.now();
          const dx = event.clientX - lastX;
          const dt = Math.max(now - lastT, 1) / 1000;
          const delta = dx * DRAG_SPEED;
          rot += delta;
          const instant = Math.max(-7, Math.min(7, delta / dt));
          vel = vel * 0.65 + instant * 0.35;
          lastX = event.clientX;
          lastT = now;
          lastInteraction = now;
        }

        function endDrag(event: PointerEvent) {
          if (!dragging || (pointerId !== null && event.pointerId !== pointerId)) return;
          dragging = false;
          pointerId = null;
          lastInteraction = performance.now();
          stage!.classList.remove("is-dragging");
          try {
            stage!.releasePointerCapture(event.pointerId);
          } catch {
            /* déjà relâché */
          }
        }

        stage.addEventListener("pointerdown", onPointerDown);
        stage.addEventListener("pointermove", onPointerMove);
        stage.addEventListener("pointerup", endDrag);
        stage.addEventListener("pointercancel", endDrag);
        stage.addEventListener("lostpointercapture", endDrag);

        apiRef.current = {
          reset() {
            rot = INITIAL_ROTATION;
            vel = 0;
            lastInteraction = performance.now();
          },
          nudge(direction: number) {
            vel = direction * 2.4;
            lastInteraction = performance.now();
          },
        };

        const loader = new GLTFLoader();
        loader.load(
          MODEL_URL,
          (gltf) => {
            if (disposed) return;
            const model = gltf.scene;
            model.traverse((child) => {
              if ((child as { isMesh?: boolean }).isMesh) {
                const mesh = child as import("three").Mesh;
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

            const radius = Math.max(size.x, size.z);
            const target = new THREE.Vector3(0, size.y * 0.46, 0);
            const distance = (radius * 1.5) / (2 * Math.tan((camera.fov * Math.PI) / 360));
            const azimuth = 0.56;
            const elevation = 0.36;
            camera.position.set(
              target.x + Math.sin(azimuth) * Math.cos(elevation) * distance,
              target.y + Math.sin(elevation) * distance,
              target.z + Math.cos(azimuth) * Math.cos(elevation) * distance,
            );
            camera.lookAt(target);
            camera.updateProjectionMatrix();

            blob.scale.setScalar(radius / REFERENCE_SPAN);
            loaded = true;
            resize();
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
          reduceQuery.removeEventListener("change", onReduceChange);
          stage.removeEventListener("pointerdown", onPointerDown);
          stage.removeEventListener("pointermove", onPointerMove);
          stage.removeEventListener("pointerup", endDrag);
          stage.removeEventListener("pointercancel", endDrag);
          stage.removeEventListener("lostpointercapture", endDrag);
          apiRef.current = null;
          for (const geometry of gltfGeometries) geometry.dispose();
          for (const item of gltfMaterials) item.dispose();
          material.dispose();
          blobTexture.dispose();
          blob.geometry.dispose();
          (blob.material as import("three").Material).dispose();
          ground.geometry.dispose();
          (ground.material as import("three").Material).dispose();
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
  }, []);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      apiRef.current?.nudge(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      apiRef.current?.nudge(1);
    } else if (event.key === "Home") {
      event.preventDefault();
      apiRef.current?.reset();
    }
  }

  return (
    <div className="mp-viewer">
      <div
        ref={stageRef}
        className="mp-viewer-stage"
        tabIndex={0}
        role="group"
        aria-roledescription="visionneuse 3D"
        aria-label="Boîtier Miles Box en 3D. Faites glisser pour le faire tourner, ou utilisez les flèches gauche et droite du clavier."
        onKeyDown={onKeyDown}
      >
        <img
          className={`mp-viewer-fallback${ready ? " is-hidden" : ""}`}
          src={FALLBACK}
          alt=""
          width={960}
          height={640}
          draggable={false}
        />
        <canvas
          ref={canvasRef}
          className={`mp-viewer-canvas${ready ? " is-ready" : ""}`}
          aria-hidden="true"
        />
      </div>
      {!failed ? (
        <div className="mp-viewer-ui">
          <span className="mp-viewer-chip">
            <Move3d size={14} aria-hidden="true" />
            Glissez pour tourner
          </span>
          <button
            type="button"
            className="mp-viewer-reset"
            onClick={() => apiRef.current?.reset()}
            aria-label="Recentrer le boîtier"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Recentrer</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
