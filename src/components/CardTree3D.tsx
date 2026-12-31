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

  // fond
  const bg = ctx.createLinearGradient(0, 0, BASE_W, BASE_H);
  bg.addColorStop(0, "#12203d");
  bg.addColorStop(0.55, "#0b1428");
  bg.addColorStop(1, "#070b16");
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
}

function SceneCard({ texture, position, rotation = [0, 0, 0], scale = 1, phase = 0, float = false }: SceneCardProps) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!float || !ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.position.y = position[1] + Math.sin(t * 0.55 + phase) * 0.07;
    ref.current.rotation.z = rotation[2] + Math.sin(t * 0.35 + phase) * 0.025;
  });
  return (
    <group ref={ref} position={position} rotation={rotation} scale={scale}>
      {/* Corps physique de la carte : composite sombre, vernis, reflets d'environnement */}
      <RoundedBox args={[1.04, 0.69, 0.045]} radius={0.07} smoothness={4}>
        <meshPhysicalMaterial
          color="#0b1428"
          metalness={0.72}
          roughness={0.28}
          clearcoat={1}
          clearcoatRoughness={0.18}
          envMapIntensity={1.25}
        />
      </RoundedBox>
      {/* Face imprimée, légèrement lumineuse pour rester lisible */}
      <mesh position={[0, 0, 0.0238]}>
        <planeGeometry args={[1, CARD_H / CARD_W]} />
        <meshPhysicalMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={0.32}
          roughness={0.36}
          metalness={0.2}
          clearcoat={0.55}
          clearcoatRoughness={0.22}
          envMapIntensity={0.9}
          side={THREE.DoubleSide}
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

const BRANCH_CURVES: ReadonlyArray<{ p0: [number, number, number]; p1: [number, number, number]; p2: [number, number, number] }> = [
  { p0: [0, 0.35, 0], p1: [1.2, 0.9, 0.2], p2: [2.7, 1.7, 0.3] },
  { p0: [0, 0.7, 0], p1: [-1.3, 1.1, 0.1], p2: [-2.6, 1.9, 0.25] },
  { p0: [0, 1.15, 0], p1: [0.9, 1.9, -0.15], p2: [1.9, 2.8, -0.2] },
  { p0: [0, 1.45, 0], p1: [-0.9, 2.1, -0.1], p2: [-1.8, 2.9, -0.15] },
  { p0: [0, 0.1, 0], p1: [0.6, 0.4, -0.4], p2: [1.5, 0.65, -0.7] },
];

function Trunk({ founders }: { founders: Array<{ x: number; y: number; z: number; accent: string }> }) {
  const geometries = useMemo(() => {
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -2.55, 0),
      new THREE.Vector3(0.1, -1.7, 0),
      new THREE.Vector3(-0.07, -0.7, 0),
      new THREE.Vector3(0.06, 0.5, 0),
      new THREE.Vector3(0, 1.7, 0),
      new THREE.Vector3(0, 2.75, 0),
    ]);
    const trunk = new THREE.TubeGeometry(trunkCurve, 64, 0.052, 10, false);
    const branches = BRANCH_CURVES.map((b) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...b.p0),
        new THREE.Vector3(...b.p1),
        new THREE.Vector3(...b.p2),
      );
      return new THREE.TubeGeometry(curve, 32, 0.024, 8, false);
    });
    return { trunk, branches };
  }, []);
  useEffect(
    () => () => {
      geometries.trunk.dispose();
      geometries.branches.forEach((g) => g.dispose());
    },
    [geometries],
  );

  return (
    <group>
      <mesh geometry={geometries.trunk}>
        <meshPhysicalMaterial
          color="#16305a"
          metalness={0.72}
          roughness={0.24}
          clearcoat={1}
          clearcoatRoughness={0.16}
          emissive="#1b4c9c"
          emissiveIntensity={0.55}
          envMapIntensity={1.25}
        />
      </mesh>
      {geometries.branches.map((geo, i) => (
        <mesh key={`branch-${i}`} geometry={geo}>
          <meshPhysicalMaterial
            color="#12294e"
            metalness={0.72}
            roughness={0.26}
            clearcoat={1}
            clearcoatRoughness={0.18}
            emissive={ACCENTS[i % ACCENTS.length]}
            emissiveIntensity={0.42}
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
  const canopyRef = useRef<THREE.Group>(null);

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
      <Trunk founders={foundersPositions} />

      {/* Cartes fondatrices : racines de l'arbre */}
      {FOUNDERS.map((founder, i) => {
        const pos = foundersPositions[i];
        return (
          <SceneCard
            key={founder.id}
            texture={textures.founderTextures[i]}
            position={[pos.x, pos.y, pos.z]}
            rotation={[0, i === 0 ? 0.26 : -0.26, i === 0 ? 0.025 : -0.025]}
            scale={1.38}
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
          if (n === 1) {
            position = [0, 0.35, 1.35];
            rotation = [0, 0, 0];
            scale = 1.15;
          } else {
            const t = i / Math.max(1, n - 1);
            const angle = i * 2.39996 + 0.55;
            const radius = n <= 6 ? 2.05 : 2.25 + (i % 3) * 0.32;
            const x = Math.sin(angle) * radius;
            const y = -0.85 + t * 4.05;
            const z = Math.cos(angle) * radius * 0.5 + 0.15;
            position = [x, y, z];
            rotation = [Math.sin(angle) * 0.05, x * 0.22, Math.sin(angle) * 0.045];
            scale = n > 24 ? 0.62 : n > 12 ? 0.72 : 0.86;
          }
          const accent = ACCENTS[index % ACCENTS.length];
          return (
            <group key={spec.number}>
              <GlowLine
                from={[0, position[1] * 0.55 - 0.4, 0]}
                mid={[position[0] * 0.55, position[1] * 0.78, position[2] * 0.55]}
                to={position}
                accent={accent}
                opacity={0.24}
              />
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
