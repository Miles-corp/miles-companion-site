import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { FOUNDERS } from "../content/founders";
import type { SupporterCardData } from "../lib/publicApi";

const MAX_CARDS = 36;
const ACCENTS = ["#7bb8ff", "#b79cff", "#6fe3ff", "#ffd27a", "#ff9bc3"];
const CARD_W = 512;
const CARD_H = 320;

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

  // fond
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, "#12203d");
  bg.addColorStop(0.55, "#0b1428");
  bg.addColorStop(1, "#070b16");
  ctx.fillStyle = bg;
  roundRect(ctx, 4, 4, CARD_W - 8, CARD_H - 8, 34);
  ctx.fill();

  // halo coloré
  const glow = ctx.createRadialGradient(CARD_W * 0.8, 0, 0, CARD_W * 0.8, 0, CARD_W * 0.7);
  glow.addColorStop(0, `${spec.accent}44`);
  glow.addColorStop(1, `${spec.accent}00`);
  ctx.fillStyle = glow;
  roundRect(ctx, 4, 4, CARD_W - 8, CARD_H - 8, 34);
  ctx.fill();

  // bordure
  ctx.save();
  ctx.lineWidth = spec.dashed ? 3 : 4;
  ctx.strokeStyle = spec.accent;
  ctx.globalAlpha = spec.dashed ? 0.7 : 0.9;
  if (spec.dashed) ctx.setLineDash([12, 10]);
  roundRect(ctx, 8, 8, CARD_W - 16, CARD_H - 16, 30);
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
  ctx.fillText(spec.number || "M-— — —", CARD_W - 36, 46);

  // titre (pseudo ou prénom)
  ctx.textAlign = "left";
  ctx.fillStyle = "#f5f3ee";
  const titleSize = spec.large ? 78 : 54;
  ctx.font = `700 ${titleSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;
  const title = fitText(ctx, spec.title, CARD_W - 76);
  ctx.fillText(title, 36, spec.large ? 168 : 154);

  // sous-titre
  ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "rgba(201, 214, 236, 0.82)";
  const sub = fitText(ctx, spec.subtitle, CARD_W - 76);
  ctx.fillText(sub, 36, spec.large ? 228 : 208);

  // pied décoratif
  ctx.fillStyle = spec.accent;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(36, CARD_H - 48, 76, 4);
  ctx.globalAlpha = 1;
  ctx.font = "600 17px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "rgba(201, 214, 236, 0.55)";
  ctx.fillText(spec.large ? "CARTE FONDATRICE" : "VOTRE VOIX DANS LE PROJET", 128, CARD_H - 44);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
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
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!float || !ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.position.y = position[1] + Math.sin(t * 0.55 + phase) * 0.07;
    ref.current.rotation.z = rotation[2] + Math.sin(t * 0.35 + phase) * 0.025;
  });
  return (
    <mesh ref={ref} position={position} rotation={rotation} scale={scale}>
      <planeGeometry args={[1, CARD_H / CARD_W]} />
      <meshBasicMaterial map={texture} transparent side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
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

function Particles() {
  const positions = useMemo(() => {
    const arr = new Float32Array(260 * 3);
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 260; i += 1) {
      const r = 2.6 + rand() * 5.2;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = (rand() - 0.5) * 7;
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 1.5;
    }
    return arr;
  }, []);
  const ref = useRef<THREE.Points>(null);
  useFrame((state) => {
    if (ref.current) ref.current.rotation.y = state.clock.elapsedTime * 0.012;
  });
  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.036}
        color="#9cc4ff"
        transparent
        opacity={0.55}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}

function Trunk({ founders }: { founders: Array<{ x: number; y: number; z: number; accent: string }> }) {
  const trunkPoints = useMemo(
    () => [
      [0, -2.45, 0],
      [0.08, -1.7, 0],
      [-0.06, -0.7, 0],
      [0.06, 0.5, 0],
      [0, 1.7, 0],
      [0, 2.65, 0],
    ] as [number, number, number][],
    [],
  );
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setFromPoints(trunkPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    return g;
  }, [trunkPoints]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <line>
        <primitive object={geometry} attach="geometry" />
        <lineBasicMaterial color="#8ab4ff" transparent opacity={0.8} />
      </line>
      <mesh position={[0, -2.1, 0]}>
        <sphereGeometry args={[0.14, 20, 20]} />
        <meshBasicMaterial color="#a9c9ff" transparent opacity={0.9} />
      </mesh>
      {[0.1, 0.85, 1.6].map((y, i) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.62 + i * 0.16, 0.008, 8, 64]} />
          <meshBasicMaterial color={i % 2 ? "#b79cff" : "#7bb8ff"} transparent opacity={0.35} />
        </mesh>
      ))}
      {founders.map((f, i) => (
        <GlowLine
          key={`root-${i}`}
          from={[0, -2.1, 0]}
          mid={[f.x * 0.5, f.y * 0.6 - 0.35, f.z * 0.5]}
          to={[f.x * 0.88, f.y, f.z * 0.85]}
          accent={f.accent}
          opacity={0.55}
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
      <ambientLight intensity={0.8} />
      <Particles />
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
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0.65, 9.4], fov: 42, near: 0.1, far: 100 }}
    >
      <SceneContent cards={cards} total={total} />
    </Canvas>
  );
}
