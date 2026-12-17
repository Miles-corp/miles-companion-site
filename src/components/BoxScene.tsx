import { useEffect, useRef, useState } from "react";

/**
 * Scène WebGL de la page publique : la Miles Box comme un objet lumineux.
 *
 * Three.js est chargé à la demande (chunk séparé) pour ne pas retarder le
 * premier affichage. La scène s'arrête quand elle sort de l'écran ou que
 * l'onglet est masqué, et respecte « mouvement réduit » (image fixe).
 * Aucune ressource externe n'est chargée : tout est dessiné dans le navigateur.
 */
export function BoxScene() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;
    const host: HTMLDivElement = wrap;
    const surface: HTMLCanvasElement = canvas;

    let disposed = false;
    let cleanup: (() => void) | undefined;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    async function boot() {
      const THREE = await import("three");
      const { RoundedBoxGeometry } = await import(
        "three/examples/jsm/geometries/RoundedBoxGeometry.js"
      );
      if (disposed) return;
      if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined);
      if (disposed) return;

      const renderer = new THREE.WebGLRenderer({
        canvas: surface,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 60);
      camera.position.set(0, 1.15, 7.6);
      camera.lookAt(0, -0.1, 0);

      /* ---------- lumières ---------- */
      scene.add(new THREE.AmbientLight(0x27306a, 1.1));
      scene.add(new THREE.HemisphereLight(0x8fa6ff, 0x05070d, 0.85));
      const key = new THREE.DirectionalLight(0x9fb4ff, 2.6);
      key.position.set(-4, 5.5, 4);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xd8ff57, 1.15);
      rim.position.set(4.5, 1.8, -4);
      scene.add(rim);
      const warm = new THREE.PointLight(0xfff0d0, 70, 22, 2);
      warm.position.set(3.4, 2.4, 3.6);
      scene.add(warm);

      /* ---------- le groupe qui tourne ---------- */
      const rig = new THREE.Group();
      rig.rotation.set(0.34, 0.62, 0);
      scene.add(rig);

      const W = 2.24;
      const H = 1.28;
      const D = 2.24;

      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x1a2bff,
        metalness: 0.3,
        roughness: 0.3,
        clearcoat: 0.85,
        clearcoatRoughness: 0.22,
        emissive: 0x0a14a8,
        emissiveIntensity: 0.32,
      });
      const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 5, 0.14), bodyMat);
      rig.add(body);

      /* ---------- texture du capot (monogramme MILES) ---------- */
      const capCanvas = document.createElement("canvas");
      capCanvas.width = 512;
      capCanvas.height = 512;
      const ctx = capCanvas.getContext("2d");
      if (ctx) {
        const base = ctx.createLinearGradient(0, 0, 512, 512);
        base.addColorStop(0, "#3047ff");
        base.addColorStop(0.55, "#1b2cf0");
        base.addColorStop(1, "#101a9e");
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, 512, 512);
        // fines lignes d'impression 3D
        ctx.strokeStyle = "rgba(255,255,255,0.045)";
        ctx.lineWidth = 1;
        for (let y = 4; y < 512; y += 6) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
        }
        ctx.strokeStyle = "rgba(190, 208, 255, 0.85)";
        ctx.lineWidth = 16;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(256, 256, 118, 0.55, Math.PI * 2 - 0.1);
        ctx.stroke();
        ctx.fillStyle = "rgba(214, 225, 255, 0.96)";
        ctx.font = '800 176px "Jost", "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("M", 256, 268);
        ctx.beginPath();
        ctx.arc(332, 166, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(8, 10, 32, 0.72)";
        const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
          ctx.beginPath();
          ctx.moveTo(x + r, y);
          ctx.arcTo(x + w, y, x + w, y + h, r);
          ctx.arcTo(x + w, y + h, x, y + h, r);
          ctx.arcTo(x, y + h, x, y, r);
          ctx.arcTo(x, y, x + w, y, r);
          ctx.closePath();
          ctx.fill();
        };
        roundRect(56, 188, 44, 140, 22);
        roundRect(412, 188, 44, 140, 22);
        ctx.beginPath();
        ctx.arc(256, 92, 22, 0, Math.PI * 2);
        ctx.fill();
        roundRect(198, 404, 116, 36, 8);
      }
      const capTexture = new THREE.CanvasTexture(capCanvas);
      capTexture.colorSpace = THREE.SRGBColorSpace;
      capTexture.anisotropy = 4;
      const capMat = new THREE.MeshStandardMaterial({
        map: capTexture,
        roughness: 0.42,
        metalness: 0.2,
        emissive: 0x0c18a0,
        emissiveIntensity: 0.22,
      });
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, D * 0.9), capMat);
      cap.rotation.x = -Math.PI / 2;
      cap.position.y = H / 2 + 0.008;
      rig.add(cap);

      /* ---------- ouverture avant ---------- */
      const openingMat = new THREE.MeshBasicMaterial({ color: 0x04060f });
      const opening = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.74, H * 0.34), openingMat);
      opening.position.set(0, -0.1, D / 2 + 0.012);
      rig.add(opening);
      const edgeMat = new THREE.MeshBasicMaterial({
        color: 0x9db2ff,
        transparent: true,
        opacity: 0.5,
      });
      const edgeTop = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.76, 0.02), edgeMat);
      edgeTop.position.set(0, -0.1 + H * 0.17 + 0.012, D / 2 + 0.013);
      rig.add(edgeTop);

      /* ---------- halos et anneaux ---------- */
      const haloCanvas = document.createElement("canvas");
      haloCanvas.width = 256;
      haloCanvas.height = 256;
      const hctx = haloCanvas.getContext("2d");
      if (hctx) {
        const grad = hctx.createRadialGradient(128, 128, 6, 128, 128, 128);
        grad.addColorStop(0, "rgba(86, 112, 255, 0.6)");
        grad.addColorStop(0.4, "rgba(46, 66, 220, 0.22)");
        grad.addColorStop(1, "rgba(8, 10, 30, 0)");
        hctx.fillStyle = grad;
        hctx.fillRect(0, 0, 256, 256);
      }
      const haloTex = new THREE.CanvasTexture(haloCanvas);
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(7.6, 7.6),
        new THREE.MeshBasicMaterial({
          map: haloTex,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -1.3;
      scene.add(halo);

      const rings = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x86a0ff,
        transparent: true,
        opacity: 0.42,
      });
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.011, 8, 160), ringMat);
      ring1.rotation.x = Math.PI / 2;
      rings.add(ring1);
      const ring2 = new THREE.Mesh(
        new THREE.TorusGeometry(2.86, 0.008, 8, 160),
        new THREE.MeshBasicMaterial({
          color: 0xd8ff57,
          transparent: true,
          opacity: 0.2,
        }),
      );
      ring2.rotation.set(Math.PI / 2 + 0.22, 0.18, 0);
      rings.add(ring2);
      rings.position.y = -0.18;
      scene.add(rings);

      /* ---------- poussière lumineuse ---------- */
      const makeDust = (count: number, color: number, size: number, opacity: number, seed: number) => {
        const positions = new Float32Array(count * 3);
        let s = seed;
        const rand = () => {
          s = (s * 16807) % 2147483647;
          return s / 2147483647;
        };
        for (let i = 0; i < count; i += 1) {
          const angle = rand() * Math.PI * 2;
          const radius = 1.9 + rand() * 3.1;
          positions[i * 3] = Math.cos(angle) * radius;
          positions[i * 3 + 1] = -1.2 + rand() * 3.4;
          positions[i * 3 + 2] = Math.sin(angle) * radius * 0.7 - 0.4;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
          color,
          size,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        });
        return new THREE.Points(geo, mat);
      };
      const dust = makeDust(280, 0x93abff, 0.034, 0.75, 7919);
      const sparks = makeDust(54, 0xd8ff57, 0.05, 0.9, 104729);
      scene.add(dust);
      scene.add(sparks);

      /* ---------- rendu ---------- */
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      const onPointer = (event: PointerEvent) => {
        const rect = host.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointer.tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
        pointer.ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      };

      let raf = 0;
      let onScreen = true;
      let started = 0;

      const draw = (now: number) => {
        if (!started) started = now;
        const t = (now - started) / 1000;
        pointer.x += (pointer.tx - pointer.x) * 0.045;
        pointer.y += (pointer.ty - pointer.y) * 0.045;
        rig.rotation.y = 0.62 + t * 0.17 + pointer.x * 0.4;
        rig.rotation.x = 0.34 + pointer.y * 0.16 + Math.sin(t * 0.7) * 0.02;
        rig.position.y = Math.sin(t * 0.8) * 0.055;
        rings.rotation.y = t * 0.12;
        dust.rotation.y = t * 0.025;
        sparks.rotation.y = -t * 0.04;
        camera.position.x = pointer.x * 0.28;
        camera.position.y = 1.15 - pointer.y * 0.18;
        camera.lookAt(0, -0.1, 0);
        renderer.render(scene, camera);
      };

      const loop = (now: number) => {
        raf = 0;
        if (disposed || reduce || !onScreen || document.hidden) return;
        draw(now);
        raf = requestAnimationFrame(loop);
      };
      const start = () => {
        if (raf || disposed || reduce || !onScreen || document.hidden) return;
        raf = requestAnimationFrame(loop);
      };
      const stop = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      };

      const resize = () => {
        const width = host.clientWidth;
        const height = host.clientHeight;
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        if (reduce) {
          camera.position.x = 0.25;
          camera.position.y = 1.05;
          camera.lookAt(0, -0.1, 0);
          rig.rotation.set(0.36, 0.78, 0);
          renderer.render(scene, camera);
        }
      };

      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      resize();

      const intersection = new IntersectionObserver(
        (entries) => {
          onScreen = entries.some((entry) => entry.isIntersecting);
          if (onScreen) start();
          else stop();
        },
        { threshold: 0.02 },
      );
      intersection.observe(host);

      const onVisibility = () => {
        if (document.hidden) stop();
        else start();
      };
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pointermove", onPointer, { passive: true });

      if (!reduce) start();
      else draw(performance.now());
      setReady(true);

      cleanup = () => {
        stop();
        resizeObserver.disconnect();
        intersection.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pointermove", onPointer);
        scene.traverse((object) => {
          const mesh = object as { geometry?: { dispose?: () => void }; material?: unknown };
          mesh.geometry?.dispose?.();
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) {
            (material as { dispose?: () => void } | undefined)?.dispose?.();
          }
        });
        capTexture.dispose();
        haloTex.dispose();
        renderer.dispose();
      };
    }

    void boot().catch(() => {
      // WebGL indisponible ou blocage réseau : le décor CSS reste en place.
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  return (
    <div ref={wrapRef} className="mp-scene" aria-hidden="true">
      <canvas ref={canvasRef} className={`mp-scene-canvas${ready ? " is-ready" : ""}`} />
    </div>
  );
}
