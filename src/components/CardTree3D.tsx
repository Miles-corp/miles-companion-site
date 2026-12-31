import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, RoundedBox, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { FOUNDERS } from "../content/founders";
import type { SupporterCardData } from "../lib/publicApi";

const MAX_CARDS = 36;
const ACCENTS = ["#7bb8ff", "#b79cff", "#6fe3ff", "#ffd27a", "#ff9bc3"];
const CARD_W = 640;
const CARD_H = 400;

interface CardSpec {
  title: string;
  subtitle: string;
  number: string;
  accent: string;
  dashed?: boolean;
  large?: boolean;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

function makeCardTexture(spec: CardSpec): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  // Dessin en coordonnées 512×320 puis mise à l'échelle pour une texture plus nette.
  const BASE_W = 512;
  const BASE_H = 320;
  ctx.scale(CARD_W / BASE_W, CARD_H / BASE_H);

  // fond translucide (effet verre/acrylique : la lumière et l'arrière-plan traversent)
  const bg = ctx.createLinearGradient(0, 0, BASE_W, BASE_H);
  bg.addColorStop(0, "rgba(20, 40, 78, 0.72)");
  bg.addColorStop(0.55, "rgba(9, 18, 38, 0.68)");
  bg.addColorStop(1, "rgba(5, 9, 20, 0.78)");
  ctx.fillStyle = bg;
  roundRect(ctx, 4, 4, BASE_W - 8, BASE_H - 8, 34);
  ctx.fill();

  // halo coloré
  const glow = ctx.createRadialGradient(BASE_W * 0.8, 0, 0, BASE_W * 0.8, 0, BASE_W * 0.7);
  glow.addColorStop(0, `${spec.accent}44`);
  glow.addColorStop(1, `${spec.accent}00`);
  ctx.fillStyle = glow;
  roundRect(ctx, 4, 4, BASE_W - 8, BASE_H - 8, 34);
  ctx.fill();

  // bordure
  ctx.save();
  ctx.lineWidth = spec.dashed ? 3 : 4;
  ctx.strokeStyle = spec.accent;
  ctx.globalAlpha = spec.dashed ? 0.7 : 0.9;
  if (spec.dashed) ctx.setLineDash([12, 10]);
  roundRect(ctx, 8, 8, BASE_W - 16, BASE_H - 16, 30);
  ctx.stroke();
  ctx.restore();

  // en-tête
  ctx.fillStyle = "rgba(214, 228, 250, 0.78)";
  ctx.font = "600 20px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("MILES · CARTE DE SOUTIEN", 36, 46);

  // numéro
  ctx.textAlign = "right";
  ctx.font = "600 21px ui-monospace, 'Cascadia Mono', Consolas, monospace";
  ctx.fillStyle = spec.accent;
  ctx.fillText(spec.number || "M-— — —", BASE_W - 36, 46);

  // titre (pseudo ou prénom)
  ctx.textAlign = "left";
  ctx.fillStyle = "#f5f3ee";
  const titleSize = spec.large ? 78 : 54;
  ctx.font = `700 ${titleSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;
  const title = fitText(ctx, spec.title, BASE_W - 76);
  ctx.fillText(title, 36, spec.large ? 168 : 154);

  // sous-titre
  ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "rgba(201, 214, 236, 0.82)";
  const sub = fitText(ctx, spec.subtitle, BASE_W - 76);
  ctx.fillText(sub, 36, spec.large ? 228 : 208);

  // pied décoratif
  ctx.fillStyle = spec.accent;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(36, BASE_H - 48, 76, 4);
  ctx.globalAlpha = 1;
  ctx.font = "600 17px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "rgba(201, 214, 236, 0.55)";
  ctx.fillText(spec.large ? "CARTE FONDATRICE" : "VOTRE VOIX DANS LE PROJET", 128, BASE_H - 44);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function GlowLine({
  from,
  to,
  mid,
  accent,
  opacity = 0.24,
}: {
  from: [number, number, number];
  to: [number, number, number];
  mid?: [number, number, number];
  accent: string;
  opacity?: number;
}) {
  const geometry = useMemo(() => {
    const pts = [new THREE.Vector3(...from)];
    if (mid) pts.push(new THREE.Vector3(...mid));
    pts.push(new THREE.Vector3(...to));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [from, to, mid]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <line>
      <primitive object={geometry} attach="geometry" />
      <lineBasicMaterial color={accent} transparent opacity={opacity} />
    </line>
  );
}

interface SceneCardProps {
  texture: THREE.CanvasTexture;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  phase?: number;
  float?: boolean;
  glass?: boolean;
}

function SceneCard({ texture, position, rotation = [0, 0, 0], scale = 1, phase = 0, float = false, glass = false }: SceneCardProps) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!float || !ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.position.y = position[1] + Math.sin(t * 0.55 + phase) * 0.07;
    ref.current.rotation.z = rotation[2] + Math.sin(t * 0.35 + phase) * 0.025;
  });
  return (
    <group ref={ref} position={position} rotation={rotation} scale={scale}>
      {/* Corps acrylique/verre : épaisseur réelle, vernis, reflets d'environnement */}
      <RoundedBox args={[1.04, 0.69, 0.055]} radius={0.07} smoothness={4}>
        <meshPhysicalMaterial
          color={glass ? "#6fa8f5" : "#1d3f73"}
          metalness={0.08}
          roughness={0.07}
          clearcoat={1}
          clearcoatRoughness={0.05}
          envMapIntensity={1.65}
          transparent
          opacity={glass ? 0.44 : 0.30}
          transmission={glass ? 0.45 : 0}
          thickness={glass ? 0.4 : 0}
          ior={1.46}
          depthWrite={false}
        />
      </RoundedBox>
      {/* Face imprimée translucide, légèrement lumineuse pour rester lisible */}
      <mesh position={[0, 0, 0.0292]}>
        <planeGeometry args={[1, CARD_H / CARD_W]} />
        <meshPhysicalMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={0.3}
          roughness={0.22}
          metalness={0.08}
          clearcoat={0.75}
          clearcoatRoughness={0.12}
          envMapIntensity={1.05}
          side={THREE.DoubleSide}
          transparent
          opacity={0.97}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function CameraRig() {
  const { size, camera } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const z = aspect < 0.8 ? 12.6 : aspect < 1.15 ? 11 : aspect < 1.5 ? 10 : 9.4;
    camera.position.set(0, 0.65, z);
    camera.lookAt(0, 0.25, 0);
    camera.updateProjectionMatrix();
  }, [size, camera]);
  return null;
}

interface TreeBranch {
  geo: THREE.TubeGeometry;
  color: string;
  emissive: string;
  intensity: number;
  roughness: number;
}

interface TreeAnchor {
  pos: [number, number, number];
  base: [number, number, number];
  accent: string;
}

interface OrganicTreeData {
  branches: TreeBranch[];
  anchors: TreeAnchor[];
}

function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Arbre organique déterministe : tronc torsadé, racines, 12 branches et 36 rameaux (supports des cartes). */
function buildOrganicTree(): OrganicTreeData {
  const rnd = seededRandom(20261231);
  const branches: TreeBranch[] = [];
  const anchors: TreeAnchor[] = [];

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -2.6, 0),
    new THREE.Vector3(0.14, -2.05, 0.04),
    new THREE.Vector3(-0.1, -1.35, -0.03),
    new THREE.Vector3(0.1, -0.65, 0.05),
    new THREE.Vector3(-0.06, 0.05, 0),
    new THREE.Vector3(0.08, 0.78, -0.04),
    new THREE.Vector3(-0.03, 1.5, 0),
    new THREE.Vector3(0.02, 2.2, 0),
  ]);
  branches.push({
    geo: new THREE.TubeGeometry(trunkCurve, 80, 0.072, 12, false),
    color: "#16305a",
    emissive: "#1b4c9c",
    intensity: 0.5,
    roughness: 0.24,
  });

  // Racines organiques qui ancrent l'arbre
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2 + rnd() * 0.5;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const length = 1.5 + rnd() * 0.8;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dx * 0.08, -2.28, dz * 0.08),
      new THREE.Vector3(dx * length * 0.4, -2.48, dz * length * 0.4),
      new THREE.Vector3(dx * length * 0.78, -2.63, dz * length * 0.78),
      new THREE.Vector3(dx * length, -2.78, dz * length),
    ]);
    branches.push({
      geo: new THREE.TubeGeometry(rootCurve, 28, 0.028, 8, false),
      color: "#112546",
      emissive: ACCENTS[i % ACCENTS.length],
      intensity: 0.22,
      roughness: 0.32,
    });
  }

  const limbCount = 12;
  for (let i = 0; i < limbCount; i += 1) {
    const t0 = 0.2 + (i / limbCount) * 0.7;
    const origin = trunkCurve.getPoint(t0);
    const az = i * 2.39996 + 0.35 + (rnd() - 0.5) * 0.35;
    const dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
    const length = 1.55 + rnd() * 0.8 + (1 - t0) * 0.35;
    const lift = 0.55 + rnd() * 0.45 + t0 * 0.45;
    const p1 = origin
      .clone()
      .addScaledVector(dir, length * 0.32)
      .add(new THREE.Vector3(0, 0.18 + rnd() * 0.16, 0));
    const p2 = origin
      .clone()
      .addScaledVector(dir, length * 0.68)
      .add(new THREE.Vector3(0, lift * 0.58, 0));
    const p3 = origin
      .clone()
      .addScaledVector(dir, length)
      .add(new THREE.Vector3(0, lift, 0));
    const limbCurve = new THREE.CatmullRomCurve3([origin, p1, p2, p3]);
    const limbAccent = ACCENTS[i % ACCENTS.length];
    branches.push({
      geo: new THREE.TubeGeometry(limbCurve, 32, 0.036, 8, false),
      color: "#14305c",
      emissive: limbAccent,
      intensity: 0.24,
      roughness: 0.28,
    });

    // Trois rameaux par branche : chacun porte une carte (36 emplacements).
    for (let j = 0; j < 3; j += 1) {
      const tTwig = 0.56 + j * 0.16;
      const start = limbCurve.getPoint(tTwig);
      const sideAngle = az + (j - 1) * 0.72 + (rnd() - 0.5) * 0.35;
      const sideDir = new THREE.Vector3(Math.sin(sideAngle), 0, Math.cos(sideAngle));
      const twigLen = 0.42 + rnd() * 0.4;
      const end = start
        .clone()
        .addScaledVector(sideDir, twigLen)
        .add(new THREE.Vector3(0, 0.16 + rnd() * 0.24, 0));
      const mid = start
        .clone()
        .lerp(end, 0.5)
        .add(new THREE.Vector3((rnd() - 0.5) * 0.12, 0.08, (rnd() - 0.5) * 0.12));
      const twigCurve = new THREE.CatmullRomCurve3([start, mid, end]);
      const twigAccent = ACCENTS[(i + j) % ACCENTS.length];
      branches.push({
        geo: new THREE.TubeGeometry(twigCurve, 18, 0.016, 6, false),
        color: "#12294e",
        emissive: twigAccent,
        intensity: 0.32,
        roughness: 0.26,
      });
      anchors.push({
        pos: [end.x, end.y, end.z],
        base: [start.x, start.y, start.z],
        accent: twigAccent,
      });
    }
  }

  // Trie par hauteur pour que la progression des cartes suive la canopée.
  anchors.sort((a, b) => a.pos[1] - b.pos[1]);
  return { branches, anchors };
}

function OrganicTree({
  tree,
  founders,
}: {
  tree: OrganicTreeData;
  founders: Array<{ x: number; y: number; z: number; accent: string }>;
}) {
  return (
    <group>
      {tree.branches.map((b, i) => (
        <mesh key={`branch-${i}`} geometry={b.geo}>
          <meshPhysicalMaterial
            color={b.color}
            metalness={0.68}
            roughness={b.roughness}
            clearcoat={1}
            clearcoatRoughness={0.18}
            emissive={b.emissive}
            emissiveIntensity={b.intensity}
            envMapIntensity={1.2}
          />
        </mesh>
      ))}
      <mesh position={[0, -2.3, 0]}>
        <sphereGeometry args={[0.16, 32, 32]} />
        <meshPhysicalMaterial color="#0c1b36" metalness={0.5} roughness={0.2} clearcoat={1} emissive="#7bb8ff" emissiveIntensity={1.4} />
      </mesh>
      {[0.1, 0.85, 1.6].map((y, i) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.62 + i * 0.16, 0.006, 8, 64]} />
          <meshBasicMaterial color={i % 2 ? "#b79cff" : "#7bb8ff"} transparent opacity={0.32} />
        </mesh>
      ))}
      {founders.map((f, i) => (
        <GlowLine
          key={`root-${i}`}
          from={[0, -2.2, 0]}
          mid={[f.x * 0.5, f.y * 0.6 - 0.35, f.z * 0.5]}
          to={[f.x * 0.88, f.y, f.z * 0.85]}
          accent={f.accent}
          opacity={0.6}
        />
      ))}
    </group>
  );
}

function SceneContent({ cards, total }: { cards: SupporterCardData[]; total: number }) {
  const display = useMemo(() => cards.slice(-MAX_CARDS), [cards]);
  const tree = useMemo(() => buildOrganicTree(), []);
  const canopyRef = useRef<THREE.Group>(null);
  useEffect(
    () => () => {
      tree.branches.forEach((b) => b.geo.dispose());
    },
    [tree],
  );

  const specs = useMemo<Array<{ spec: CardSpec; card?: SupporterCardData; index: number }>>(() => {
    const list: Array<{ spec: CardSpec; card?: SupporterCardData; index: number }> = [];
    display.forEach((card, index) => {
      list.push({
        card,
        index,
        spec: {
          title: card.pseudo?.trim() || "Soutien MILES",
          subtitle: "Carte de soutien MILES",
          number: card.number,
          accent: ACCENTS[index % ACCENTS.length],
        },
      });
    });
    return list;
  }, [display]);

  const textures = useMemo(() => {
    const created: THREE.CanvasTexture[] = [];
    const founderTextures = FOUNDERS.map((founder, i) => {
      const tex = makeCardTexture({
        title: founder.name,
        subtitle: founder.role,
        number: founder.cardNumber,
        accent: i === 0 ? "#7bb8ff" : "#b79cff",
        large: true,
      });
      created.push(tex);
      return tex;
    });
    const emptyTexture =
      total === 0
        ? makeCardTexture({
            title: "Votre carte",
            subtitle: "La première carte de l'arbre",
            number: "M-— — —",
            accent: "#9cc4ff",
            dashed: true,
            large: true,
          })
        : null;
    if (emptyTexture) created.push(emptyTexture);
    const cardTextures = specs.map(({ spec }) => {
      const tex = makeCardTexture(spec);
      created.push(tex);
      return tex;
    });
    return { founderTextures, emptyTexture, cardTextures, created };
  }, [specs, total]);

  useEffect(
    () => () => {
      textures.created.forEach((tex) => tex.dispose());
    },
    [textures],
  );

  const foundersPositions = useMemo(
    () => [
      { x: -2.55, y: -1.62, z: 1.05, accent: "#7bb8ff" },
      { x: 2.55, y: -1.62, z: 1.05, accent: "#b79cff" },
    ],
    [],
  );

  useFrame((state) => {
    if (canopyRef.current) {
      canopyRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.12) * 0.07;
    }
  });

  const n = display.length;

  return (
    <>
      <CameraRig />
      <ambientLight intensity={0.28} />
      <directionalLight position={[4, 6, 6]} intensity={1.7} color="#e8f1ff" />
      <pointLight position={[-5, 1.5, 4]} intensity={28} distance={16} color="#7bb8ff" />
      <pointLight position={[5, 2.5, -1]} intensity={32} distance={16} color="#b79cff" />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3.2} color="#dbe8ff" position={[0, 5, 6]} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={2.1} color="#7bb8ff" position={[-6, 1, 2]} scale={[3, 6, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={2.4} color="#b79cff" position={[6, 2, -2]} scale={[4, 5, 1]} rotation={[0, -Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={0.8} color="#ffd9a0" position={[0, -4, 3]} scale={[6, 2, 1]} />
      </Environment>
      <Sparkles count={80} scale={[10, 7, 8]} size={2.2} speed={0.2} opacity={0.5} color="#c3dcff" noise={0.5} />
      <ContactShadows position={[0, -2.95, 0]} opacity={0.45} scale={14} blur={2.6} far={4.5} color="#000714" frames={1} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.7, 0]}>
        <ringGeometry args={[1.55, 1.57, 96]} />
        <meshBasicMaterial color="#7bb8ff" transparent opacity={0.22} />
      </mesh>
      <OrganicTree tree={tree} founders={foundersPositions} />

      {/* Cartes fondatrices : racines de l'arbre (verre/acrylique) */}
      {FOUNDERS.map((founder, i) => {
        const pos = foundersPositions[i];
        return (
          <SceneCard
            key={founder.id}
            texture={textures.founderTextures[i]}
            position={[pos.x, pos.y, pos.z]}
            rotation={[0, i === 0 ? 0.26 : -0.26, i === 0 ? 0.025 : -0.025]}
            scale={1.38}
            glass
          />
        );
      })}

      {/* Aucune carte : emplacement honnête au centre */}
      {total === 0 && textures.emptyTexture ? (
        <SceneCard
          texture={textures.emptyTexture}
          position={[0, 0.35, 1.25]}
          rotation={[0, 0, 0]}
          scale={1.28}
          phase={0.4}
          float
        />
      ) : null}

      {/* Cartes de soutien réelles */}
      <group ref={canopyRef}>
        {specs.map(({ spec, index }, i) => {
          let position: [number, number, number];
          let rotation: [number, number, number];
          let scale: number;
          let connectorFrom: [number, number, number] | null = null;
          if (n === 1) {
            position = [0, 0.35, 1.35];
            rotation = [0, 0, 0];
            scale = 1.15;
          } else {
            const anchors = tree.anchors;
            const anchorIndex = Math.min(
              anchors.length - 1,
              Math.floor(((i + 0.5) * anchors.length) / n),
            );
            const anchor = anchors[anchorIndex];
            position = anchor.pos;
            const outward = Math.atan2(anchor.pos[0], anchor.pos[2] + 2.8);
            rotation = [Math.sin(i * 1.3) * 0.035, outward * 0.9, Math.sin(i * 0.9) * 0.03];
            scale = n > 24 ? 0.62 : n > 12 ? 0.72 : 0.84;
            connectorFrom = anchor.base;
          }
          const accent = ACCENTS[index % ACCENTS.length];
          return (
            <group key={spec.number}>
              {connectorFrom ? (
                <GlowLine from={connectorFrom} to={position} accent={accent} opacity={0.28} />
              ) : null}
              <SceneCard
                texture={textures.cardTextures[i]}
                position={position}
                rotation={rotation}
                scale={scale}
                phase={i * 0.7}
                float={n <= 18}
              />
            </group>
          );
        })}
      </group>

      <OrbitControls
        makeDefault
        target={[0, 0.1, 0]}
        enablePan={false}
        enableZoom={false}
        autoRotate
        autoRotateSpeed={0.55}
        enableDamping
        dampingFactor={0.06}
        minPolarAngle={Math.PI * 0.32}
        maxPolarAngle={Math.PI * 0.62}
      />
    </>
  );
}

export default function CardTree3D({
  cards,
  total,
}: {
  cards: SupporterCardData[];
  total: number;
}) {
  return (
    <Canvas
      className="mp-tree-3d-canvas"
      dpr={[1, 1.75]}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      camera={{ position: [0, 0.65, 9.4], fov: 42, near: 0.1, far: 100 }}
    >
      <SceneContent cards={cards} total={total} />
    </Canvas>
  );
}
