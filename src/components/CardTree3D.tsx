import { Suspense, useEffect, useMemo, useRef } from "react";
import type { MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, RoundedBox, useEnvironment, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { FOUNDERS } from "../content/founders";
import type { SupporterCardData } from "../lib/publicApi";

const MAX_CARDS = 36;
const ACCENTS = ["#7bb8ff", "#b79cff", "#6fe3ff", "#ffd27a", "#ff9bc3"];
const CARD_W = 640;
const CARD_H = 400;
const LEAF_COUNT = 260;
const BG_TREE_COUNT = 44;

const lerp = THREE.MathUtils.lerp;

function damp(current: number, target: number, lambda: number, delta: number): number {
  return THREE.MathUtils.damp(current, target, lambda, delta);
}

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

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
  const BASE_W = 512;
  const BASE_H = 320;
  ctx.scale(CARD_W / BASE_W, CARD_H / BASE_H);

  const bg = ctx.createLinearGradient(0, 0, BASE_W, BASE_H);
  bg.addColorStop(0, "#16305a");
  bg.addColorStop(0.55, "#0b1830");
  bg.addColorStop(1, "#060b16");
  ctx.fillStyle = bg;
  roundRect(ctx, 4, 4, BASE_W - 8, BASE_H - 8, 34);
  ctx.fill();

  const glow = ctx.createRadialGradient(BASE_W * 0.8, 0, 0, BASE_W * 0.8, 0, BASE_W * 0.7);
  glow.addColorStop(0, `${spec.accent}44`);
  glow.addColorStop(1, `${spec.accent}00`);
  ctx.fillStyle = glow;
  roundRect(ctx, 4, 4, BASE_W - 8, BASE_H - 8, 34);
  ctx.fill();

  ctx.save();
  ctx.lineWidth = spec.dashed ? 3 : 4;
  ctx.strokeStyle = spec.accent;
  ctx.globalAlpha = spec.dashed ? 0.7 : 0.9;
  if (spec.dashed) ctx.setLineDash([12, 10]);
  roundRect(ctx, 8, 8, BASE_W - 16, BASE_H - 16, 30);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "rgba(214, 228, 250, 0.78)";
  ctx.font = "600 20px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("MILES · CARTE DE SOUTIEN", 36, 46);

  ctx.textAlign = "right";
  ctx.font = "600 21px ui-monospace, 'Cascadia Mono', Consolas, monospace";
  ctx.fillStyle = spec.accent;
  ctx.fillText(spec.number || "M-— — —", BASE_W - 36, 46);

  ctx.textAlign = "left";
  ctx.fillStyle = "#f5f3ee";
  const titleSize = spec.large ? 78 : 54;
  ctx.font = `700 ${titleSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;
  const title = fitText(ctx, spec.title, BASE_W - 76);
  ctx.fillText(title, 36, spec.large ? 168 : 154);

  ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillStyle = "rgba(201, 214, 236, 0.82)";
  const sub = fitText(ctx, spec.subtitle, BASE_W - 76);
  ctx.fillText(sub, 36, spec.large ? 228 : 208);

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

function makeSoftCircleTexture(inner = "rgba(255,255,255,1)", outer = "rgba(255,255,255,0)"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLeafClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(2, 2);
    ctx.clearRect(0, 0, 256, 256);
    const rnd = seededRandom(777);
    for (let i = 0; i < 46; i += 1) {
      const cx = 128 + (rnd() - 0.5) * 224;
      const cy = 128 + (rnd() - 0.5) * 224;
      const angle = rnd() * Math.PI * 2;
      const len = 8 + rnd() * 9;
      const wid = len * (0.48 + rnd() * 0.22);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(-len, 0, len, 0);
      const tone = 48 + Math.floor(rnd() * 30);
      grad.addColorStop(0, `rgb(${tone - 16}, ${tone + 18}, ${tone - 22})`);
      grad.addColorStop(0.55, `rgb(${tone + 6}, ${tone + 34}, ${tone - 8})`);
      grad.addColorStop(1, `rgb(${tone - 20}, ${tone + 2}, ${tone - 24})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.bezierCurveTo(-len * 0.45, -wid, len * 0.45, -wid, len, 0);
      ctx.bezierCurveTo(len * 0.45, wid, -len * 0.45, wid, -len, 0);
      ctx.fill();
      ctx.strokeStyle = "rgba(170, 195, 130, 0.24)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-len * 0.8, 0);
      ctx.lineTo(len * 0.78, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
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
  dayRef: MutableRefObject<number>;
}

function SceneCard({
  texture,
  position,
  rotation = [0, 0, 0],
  scale = 1,
  phase = 0,
  float = false,
  glass = false,
  dayRef,
}: SceneCardProps) {
  const ref = useRef<THREE.Group>(null);
  const faceMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  useFrame((state, delta) => {
    if (ref.current && float) {
      const t = state.clock.elapsedTime;
      ref.current.position.y = position[1] + Math.sin(t * 0.55 + phase) * 0.06;
      ref.current.rotation.z = rotation[2] + Math.sin(t * 0.35 + phase) * 0.022;
    }
    if (faceMatRef.current) {
      const target = lerp(0.4, 0.07, dayRef.current);
      faceMatRef.current.emissiveIntensity = damp(faceMatRef.current.emissiveIntensity, target, 1.4, delta);
    }
  });
  return (
    <group ref={ref} position={position} rotation={rotation} scale={scale}>
      <RoundedBox args={[1.04, 0.69, 0.055]} radius={0.07} smoothness={4}>
        <meshPhysicalMaterial
          color={glass ? "#3568ad" : "#12284d"}
          metalness={0.14}
          roughness={0.16}
          clearcoat={1}
          clearcoatRoughness={0.08}
          envMapIntensity={1.35}
          transparent
          opacity={glass ? 0.9 : 0.86}
          depthWrite
        />
      </RoundedBox>
      <mesh position={[0, 0, 0.0292]}>
        <planeGeometry args={[1, CARD_H / CARD_W]} />
        <meshPhysicalMaterial
          ref={faceMatRef}
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={0.4}
          roughness={0.24}
          metalness={0.05}
          clearcoat={0.7}
          clearcoatRoughness={0.14}
          envMapIntensity={0.9}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface TreeAnchor {
  pos: [number, number, number];
  base: [number, number, number];
  accent: string;
}

interface OrganicTreeData {
  trunk: THREE.TubeGeometry;
  branches: THREE.TubeGeometry[];
  roots: THREE.TubeGeometry[];
  anchors: TreeAnchor[];
}

/** Arbre organique déterministe : tronc torsadé, racines, 12 branches et 36 rameaux (supports des cartes). */
function buildOrganicTree(): OrganicTreeData {
  const rnd = seededRandom(20261231);
  const branches: THREE.TubeGeometry[] = [];
  const roots: THREE.TubeGeometry[] = [];
  const anchors: TreeAnchor[] = [];

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -2.65, 0),
    new THREE.Vector3(0.16, -2.05, 0.05),
    new THREE.Vector3(-0.12, -1.35, -0.04),
    new THREE.Vector3(0.12, -0.65, 0.06),
    new THREE.Vector3(-0.07, 0.05, 0),
    new THREE.Vector3(0.09, 0.78, -0.05),
    new THREE.Vector3(-0.04, 1.5, 0),
    new THREE.Vector3(0.02, 2.2, 0),
  ]);
  const trunk = new THREE.TubeGeometry(trunkCurve, 96, 0.105, 16, false);

  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2 + 0.3 + rnd() * 0.45;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const length = 1.25 + rnd() * 0.75;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dx * 0.09, -2.42, dz * 0.09),
      new THREE.Vector3(dx * length * 0.35, -2.53, dz * length * 0.35),
      new THREE.Vector3(dx * length * 0.72, -2.69, dz * length * 0.72),
      new THREE.Vector3(dx * length, -2.85, dz * length),
    ]);
    roots.push(new THREE.TubeGeometry(rootCurve, 30, 0.032, 10, false));
  }

  const limbCount = 12;
  for (let i = 0; i < limbCount; i += 1) {
    const t0 = 0.2 + (i / limbCount) * 0.7;
    const origin = trunkCurve.getPoint(t0);
    const az = i * 2.39996 + 0.35 + (rnd() - 0.5) * 0.35;
    const dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
    const length = 1.6 + rnd() * 0.85 + (1 - t0) * 0.35;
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
    branches.push(new THREE.TubeGeometry(limbCurve, 36, 0.048, 10, false));

    for (let j = 0; j < 3; j += 1) {
      const tTwig = 0.56 + j * 0.16;
      const start = limbCurve.getPoint(tTwig);
      const sideAngle = az + (j - 1) * 0.72 + (rnd() - 0.5) * 0.35;
      const sideDir = new THREE.Vector3(Math.sin(sideAngle), 0, Math.cos(sideAngle));
      const twigLen = 0.44 + rnd() * 0.42;
      const end = start
        .clone()
        .addScaledVector(sideDir, twigLen)
        .add(new THREE.Vector3(0, 0.16 + rnd() * 0.24, 0));
      const mid = start
        .clone()
        .lerp(end, 0.5)
        .add(new THREE.Vector3((rnd() - 0.5) * 0.12, 0.08, (rnd() - 0.5) * 0.12));
      const twigCurve = new THREE.CatmullRomCurve3([start, mid, end]);
      branches.push(new THREE.TubeGeometry(twigCurve, 20, 0.022, 8, false));
      anchors.push({
        pos: [end.x, end.y, end.z],
        base: [start.x, start.y, start.z],
        accent: ACCENTS[(i + j) % ACCENTS.length],
      });
    }
  }

  anchors.sort((a, b) => a.pos[1] - b.pos[1]);
  return { trunk, branches, roots, anchors };
}

function OrganicTree({
  tree,
  founders,
  barkMaterial,
}: {
  tree: OrganicTreeData;
  founders: Array<{ x: number; y: number; z: number; accent: string }>;
  barkMaterial: THREE.Material;
}) {
  return (
    <group>
      <mesh geometry={tree.trunk} material={barkMaterial} castShadow />
      <mesh position={[0, -2.58, 0]} material={barkMaterial} castShadow>
        <cylinderGeometry args={[0.105, 0.23, 0.66, 28, 4, true]} />
      </mesh>
      {tree.branches.map((geo, i) => (
        <mesh key={`branch-${i}`} geometry={geo} material={barkMaterial} castShadow />
      ))}
      {tree.roots.map((geo, i) => (
        <mesh key={`root-${i}`} geometry={geo} material={barkMaterial} castShadow />
      ))}
      {founders.map((f, i) => (
        <GlowLine
          key={`root-${i}`}
          from={[0, -2.2, 0]}
          mid={[f.x * 0.5, f.y * 0.6 - 0.35, f.z * 0.5]}
          to={[f.x * 0.88, f.y, f.z * 0.85]}
          accent={f.accent}
          opacity={0.42}
        />
      ))}
    </group>
  );
}

function CanopyLeaves({ anchors, leafMaterial, count }: { anchors: TreeAnchor[]; leafMaterial: THREE.Material; count: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const data = useMemo(() => {
    const rnd = seededRandom(4242);
    const items: Array<{ pos: [number, number, number]; scale: number; rot: [number, number, number]; color: THREE.Color }> = [];
    for (const anchor of anchors) {
      for (let k = 0; k < 4; k += 1) {
        const ox = (rnd() - 0.5) * 1.25;
        const oy = (rnd() - 0.15) * 1.05;
        const oz = (rnd() - 0.5) * 1.25;
        items.push({
          pos: [anchor.pos[0] + ox, anchor.pos[1] + oy, anchor.pos[2] + oz],
          scale: 1.35 + rnd() * 0.75,
          rot: [rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI],
          color: new THREE.Color().setHSL(0.27 + rnd() * 0.06, 0.3 + rnd() * 0.16, 0.18 + rnd() * 0.09),
        });
      }
    }
    for (let i = 0; i < 116; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const radius = 0.5 + rnd() * 2.55;
      items.push({
        pos: [Math.sin(angle) * radius, 1.25 + rnd() * 2.8, Math.cos(angle) * radius * 0.85],
        scale: 1.4 + rnd() * 0.85,
        rot: [rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI],
        color: new THREE.Color().setHSL(0.28 + rnd() * 0.05, 0.28 + rnd() * 0.14, 0.18 + rnd() * 0.08),
      });
    }
    return items.slice(0, count);
  }, [anchors, count]);

  const geometry = useMemo(() => new THREE.PlaneGeometry(0.86, 0.86), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    data.forEach((item, i) => {
      dummy.position.set(...item.pos);
      dummy.rotation.set(...item.rot);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [data]);

  return <instancedMesh ref={meshRef} args={[geometry, leafMaterial, data.length]} frustumCulled={false} />;
}

function BackgroundForest({ barkMaterial, leafMaterial, count, clustersPerTree }: { barkMaterial: THREE.Material; leafMaterial: THREE.Material; count: number; clustersPerTree: number }) {
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.7, 1, 1, 10, 1, true), []);
  const leafGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const items = useMemo(() => {
    const rnd = seededRandom(9090);
    const out: Array<{ x: number; z: number; r: number; h: number; tilt: number }> = [];
    for (let i = 0; i < count; i += 1) {
      // Arbres de fond derrière et sur les côtés uniquement (jamais entre la caméra et l'arbre).
      const angle = 1.55 + (i / count) * 3.2 + (rnd() - 0.5) * 0.22;
      const radius = 6.8 + rnd() * 10.5;
      out.push({
        x: Math.sin(angle) * radius,
        z: Math.cos(angle) * radius,
        r: 0.11 + rnd() * 0.22,
        h: 5.5 + rnd() * 6.5,
        tilt: (rnd() - 0.5) * 0.09,
      });
    }
    return out;
  }, [count]);
  const leafItems = useMemo(() => {
    const rnd = seededRandom(1212);
    const arr: Array<{ pos: [number, number, number]; scale: number; rot: [number, number, number]; color: THREE.Color }> = [];
    for (const it of items) {
      for (let k = 0; k < clustersPerTree; k += 1) {
        const lower = k < 2;
        const a = rnd() * Math.PI * 2;
        const rr = lower ? 0.5 + rnd() * 1.1 : 0.4 + rnd() * 2.5;
        const y = lower ? -2.82 + it.h * (0.3 + k * 0.2) + (rnd() - 0.5) * 0.9 : -2.82 + it.h + (rnd() - 0.45) * 3.2;
        arr.push({
          pos: [it.x + Math.sin(a) * rr, y, it.z + Math.cos(a) * rr],
          scale: lower ? 1.5 + rnd() * 1.1 : 2.6 + rnd() * 2.2,
          rot: [rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI],
          color: new THREE.Color().setHSL(0.27 + rnd() * 0.06, 0.3 + rnd() * 0.14, 0.16 + rnd() * 0.09),
        });
      }
    }
    return arr;
  }, [items, clustersPerTree]);
  useEffect(() => () => {
    trunkGeo.dispose();
    leafGeo.dispose();
  }, [trunkGeo, leafGeo]);
  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (trunksRef.current) {
      items.forEach((it, i) => {
        dummy.position.set(it.x, -2.82 + it.h / 2, it.z);
        dummy.rotation.set(it.tilt, 0, it.tilt * 0.6);
        dummy.scale.set(it.r, it.h, it.r);
        dummy.updateMatrix();
        trunksRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunksRef.current.instanceMatrix.needsUpdate = true;
    }
    if (leavesRef.current) {
      const dummy3 = new THREE.Object3D();
      leafItems.forEach((item, i) => {
        dummy3.position.set(...item.pos);
        dummy3.rotation.set(...item.rot);
        dummy3.scale.setScalar(item.scale);
        dummy3.updateMatrix();
        leavesRef.current!.setMatrixAt(i, dummy3.matrix);
        leavesRef.current!.setColorAt(i, item.color);
      });
      leavesRef.current.instanceMatrix.needsUpdate = true;
      if (leavesRef.current.instanceColor) leavesRef.current.instanceColor.needsUpdate = true;
    }
  }, [items, leafItems]);
  return (
    <group>
      <instancedMesh ref={trunksRef} args={[trunkGeo, barkMaterial, items.length]} frustumCulled={false} />
      <instancedMesh ref={leavesRef} args={[leafGeo, leafMaterial, leafItems.length]} frustumCulled={false} />
    </group>
  );
}

function Undergrowth({ leafMaterial, count }: { leafMaterial: THREE.Material; count: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const data = useMemo(() => {
    const rnd = seededRandom(5151);
    const arr: Array<{ pos: [number, number, number]; scale: number; rot: [number, number, number]; color: THREE.Color }> = [];
    for (let i = 0; i < count; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const radius = 2.6 + rnd() * 5.6;
      const x = Math.sin(angle) * radius;
      const zRaw = Math.cos(angle) * radius;
      // Jamais entre la caméra et l'arbre : le sous-bois reste autour/derrière le tronc.
      const z = Math.min(zRaw, 2.6 - rnd() * 1.4);
      arr.push({
        pos: [x, -2.64 + rnd() * 0.16, z],
        scale: 0.65 + rnd() * 0.85,
        rot: [rnd() * 0.3, rnd() * Math.PI * 2, rnd() * 0.25],
        color: new THREE.Color().setHSL(0.26 + rnd() * 0.07, 0.3 + rnd() * 0.14, 0.18 + rnd() * 0.08),
      });
    }
    return arr;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    data.forEach((item, i) => {
      dummy.position.set(...item.pos);
      dummy.rotation.set(...item.rot);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [data]);
  return <instancedMesh ref={meshRef} args={[geometry, leafMaterial, data.length]} frustumCulled={false} />;
}

function Ground({
  textures,
}: {
  textures: { diff: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture };
}) {
  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(160, 160, 80, 80);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      const falloff = Math.min(1, Math.max(0, (dist - 1.2) / 5));
      const y = Math.sin(x * 0.5) * Math.cos(z * 0.45) * 0.09 * falloff + Math.sin((x + z) * 0.21) * 0.05 * falloff;
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position={[0, -2.84, 0]} receiveShadow>
      <meshStandardMaterial
        map={textures.diff}
        normalMap={textures.normal}
        roughnessMap={textures.rough}
        normalScale={new THREE.Vector2(1.35, 1.35)}
        roughness={0.94}
        metalness={0}
        envMapIntensity={0.38}
      />
    </mesh>
  );
}

function Mist({
  dayRef,
  mistTexture,
}: {
  dayRef: MutableRefObject<number>;
  mistTexture: THREE.Texture;
}) {
  const refs = useRef<Array<THREE.Sprite | null>>([]);
  const items = useMemo(
    () => [
      { pos: [-4.5, -1.6, -2.2], scale: [10, 4.2, 1], phase: 0.2 },
      { pos: [4.8, -1.5, -3.0], scale: [11, 4.5, 1], phase: 1.4 },
      { pos: [0, -2.05, 1.2], scale: [12, 3.4, 1], phase: 2.3 },
      { pos: [-2.8, -0.8, -5.0], scale: [13, 5.5, 1], phase: 3.1 },
      { pos: [3.2, -0.6, -5.5], scale: [14, 5.8, 1], phase: 4.0 },
      { pos: [0, 1.2, -7.0], scale: [16, 6.2, 1], phase: 5.2 },
    ],
    [],
  );
  const night = useMemo(() => new THREE.Color("#5f7396"), []);
  const day = useMemo(() => new THREE.Color("#f1e6d4"), []);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const m = dayRef.current;
    refs.current.forEach((sprite, i) => {
      if (!sprite) return;
      const item = items[i];
      sprite.position.x = item.pos[0] + Math.sin(t * 0.045 + item.phase) * 0.9;
      sprite.position.y = item.pos[1] + Math.sin(t * 0.06 + item.phase) * 0.18;
      const mat = sprite.material as THREE.SpriteMaterial;
      mat.color.lerpColors(night, day, m);
      mat.opacity = lerp(0.11, 0.16, m);
    });
  });
  return (
    <group>
      {items.map((item, i) => (
        <sprite
          key={`mist-${i}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={item.pos as [number, number, number]}
          scale={item.scale as [number, number, number]}
        >
          <spriteMaterial map={mistTexture} transparent opacity={0.12} depthWrite={false} color="#5f7396" />
        </sprite>
      ))}
    </group>
  );
}

function Fireflies({ dayRef, count }: { dayRef: MutableRefObject<number>; count: number }) {
  const ref = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);
  const positions = useMemo(() => {
    const rnd = seededRandom(1313);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const radius = 0.6 + rnd() * 4.6;
      arr[i * 3] = Math.sin(angle) * radius;
      arr[i * 3 + 1] = -2.1 + rnd() * 4.6;
      arr[i * 3 + 2] = Math.cos(angle) * radius * 0.8;
    }
    return arr;
  }, [count]);
  const sprite = useMemo(() => makeSoftCircleTexture("rgba(255,255,255,0.95)", "rgba(255,255,255,0)"), []);
  useEffect(() => () => sprite.dispose(), [sprite]);
  useFrame((state, delta) => {
    if (ref.current) ref.current.rotation.y = state.clock.elapsedTime * 0.018;
    if (materialRef.current) {
      const target = 0.72 * (1 - dayRef.current);
      materialRef.current.opacity = damp(materialRef.current.opacity, target, 1.6, delta);
    }
  });
  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={materialRef}
        size={0.075}
        map={sprite}
        color="#e1f6b5"
        transparent
        opacity={0.72}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}

function SkyDome({ dayRef }: { dayRef: MutableRefObject<number> }) {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color("#061126") },
        uHorizon: { value: new THREE.Color("#182e54") },
        uGlow: { value: new THREE.Color("#b8caff") },
        uGlowDir: { value: new THREE.Vector3(-0.35, 0.32, -0.88).normalize() },
        uStars: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uGlowDir;
        uniform float uStars;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, smoothstep(0.42, 0.95, h));
          float g = max(dot(d, normalize(uGlowDir)), 0.0);
          col += uGlow * (pow(g, 18.0) * 0.55 + pow(g, 90.0) * 0.75);
          if (uStars > 0.01 && d.y > -0.02) {
            vec2 uv = vec2(atan(d.z, d.x) * 18.0, asin(clamp(d.y, -1.0, 1.0)) * 26.0);
            vec2 cell = floor(uv);
            float rnd = hash21(cell);
            float star = step(0.992, rnd) * (0.5 + 0.5 * hash21(cell + 7.3));
            vec2 f = fract(uv) - 0.5;
            float spark = smoothstep(0.16, 0.02, length(f));
            col += vec3(0.82, 0.9, 1.0) * star * spark * uStars * smoothstep(-0.02, 0.12, d.y);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }, []);
  const nightTop = useMemo(() => new THREE.Color("#061126"), []);
  const dayTop = useMemo(() => new THREE.Color("#5e9bd2"), []);
  const nightHorizon = useMemo(() => new THREE.Color("#182e54"), []);
  const dayHorizon = useMemo(() => new THREE.Color("#ffe2bf"), []);
  const nightGlow = useMemo(() => new THREE.Color("#b8caff"), []);
  const dayGlow = useMemo(() => new THREE.Color("#ffd38f"), []);
  const nightDir = useMemo(() => new THREE.Vector3(-0.35, 0.32, -0.88).normalize(), []);
  const dayDir = useMemo(() => new THREE.Vector3(0.42, 0.22, -0.88).normalize(), []);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    const m = dayRef.current;
    const u = material.uniforms;
    (u.uTop.value as THREE.Color).lerpColors(nightTop, dayTop, m);
    (u.uHorizon.value as THREE.Color).lerpColors(nightHorizon, dayHorizon, m);
    (u.uGlow.value as THREE.Color).lerpColors(nightGlow, dayGlow, m);
    (u.uGlowDir.value as THREE.Vector3).lerpVectors(nightDir, dayDir, m).normalize();
    u.uStars.value = 1 - m;
  });
  return (
    <mesh frustumCulled={false}>
      <sphereGeometry args={[58, 32, 20]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}

function CelestialOrb({ dayRef }: { dayRef: MutableRefObject<number> }) {
  const ref = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const nightPos = useMemo(() => new THREE.Vector3(-11, 9.5, -24), []);
  const dayPos = useMemo(() => new THREE.Vector3(12, 6.5, -24), []);
  const nightCol = useMemo(() => new THREE.Color("#e7eeff"), []);
  const dayCol = useMemo(() => new THREE.Color("#fff2d2"), []);
  useFrame(() => {
    const m = dayRef.current;
    if (ref.current) ref.current.position.lerpVectors(nightPos, dayPos, m);
    if (matRef.current) matRef.current.color.lerpColors(nightCol, dayCol, m);
  });
  return (
    <mesh ref={ref} position={[-11, 9.5, -24]}>
      <sphereGeometry args={[0.95, 24, 24]} />
      <meshBasicMaterial ref={matRef} color="#e7eeff" fog={false} toneMapped={false} />
    </mesh>
  );
}

function SceneCardList({
  cards,
  total,
  tree,
  textures,
  dayRef,
}: {
  cards: SupporterCardData[];
  total: number;
  tree: OrganicTreeData;
  textures: { founderTextures: THREE.CanvasTexture[]; emptyTexture: THREE.CanvasTexture | null; cardTextures: THREE.CanvasTexture[] };
  dayRef: MutableRefObject<number>;
}) {
  const display = useMemo(() => cards.slice(-MAX_CARDS), [cards]);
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

  const foundersPositions = useMemo(
    () => [
      { x: -2.0, y: -1.5, z: 1.15, accent: "#7bb8ff" },
      { x: 2.0, y: -1.5, z: 1.15, accent: "#b79cff" },
    ],
    [],
  );
  const canopyRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (canopyRef.current) canopyRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.1) * 0.055;
  });
  const n = display.length;
  return (
    <>
      {FOUNDERS.map((founder, i) => {
        const pos = foundersPositions[i];
        return (
          <SceneCard
            key={founder.id}
            texture={textures.founderTextures[i]}
            position={[pos.x, pos.y, pos.z]}
            rotation={[0, i === 0 ? 0.26 : -0.26, i === 0 ? 0.025 : -0.025]}
            scale={1.28}
            dayRef={dayRef}
          />
        );
      })}
      {total === 0 && textures.emptyTexture ? (
        <SceneCard
          texture={textures.emptyTexture}
          position={[0.25, 0.4, 1.15]}
          rotation={[0, 0, 0]}
          scale={1.12}
          phase={0.4}
          float
          dayRef={dayRef}
        />
      ) : null}
      <group ref={canopyRef}>
        {specs.map(({ spec, index }, i) => {
          let position: [number, number, number];
          let rotation: [number, number, number];
          let scale: number;
          let connectorFrom: [number, number, number] | null = null;
          if (n === 1) {
            position = [0, 0.35, 1.35];
            rotation = [0, 0, 0];
            scale = 1.12;
          } else {
            const anchors = tree.anchors;
            const anchorIndex = Math.min(anchors.length - 1, Math.floor(((i + 0.5) * anchors.length) / n));
            const anchor = anchors[anchorIndex];
            position = anchor.pos;
            const outward = Math.atan2(anchor.pos[0], anchor.pos[2] + 2.8);
            rotation = [Math.sin(i * 1.3) * 0.035, outward * 0.9, Math.sin(i * 0.9) * 0.03];
            scale = n > 24 ? 0.7 : n > 12 ? 0.82 : 0.92;
            connectorFrom = anchor.base;
          }
          const accent = ACCENTS[index % ACCENTS.length];
          return (
            <group key={spec.number}>
              {connectorFrom ? <GlowLine from={connectorFrom} to={position} accent={accent} opacity={0.24} /> : null}
              <SceneCard
                texture={textures.cardTextures[i]}
                position={position}
                rotation={rotation}
                scale={scale}
                phase={i * 0.7}
                float={n <= 18}
                dayRef={dayRef}
              />
            </group>
          );
        })}
      </group>
    </>
  );
}

const CAMERA_KEYS = [
  { p: 0, pos: [0, 0.95, 10.8], look: [-0.45, 0.35, 0] },
  { p: 0.26, pos: [1.5, 0.75, 8.6], look: [0, 0.3, 0] },
  { p: 0.5, pos: [-1.6, 0.5, 7.4], look: [0, 0.35, 0] },
  { p: 0.76, pos: [1.0, 0.85, 9.6], look: [0, 0.2, 0] },
  { p: 1, pos: [0, 1.2, 11.8], look: [0, 0.1, 0] },
] as const;

function CameraRig() {
  const { size, camera } = useThree();
  const pointer = useRef({ x: 0, y: 0 });
  const scroll = useRef({ y: 0, max: 1 });
  const currentPos = useRef(new THREE.Vector3(0, 1.05, 12));
  const currentLook = useRef(new THREE.Vector3(0, 0.15, 0));
  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const tmpLook = useMemo(() => new THREE.Vector3(), []);
  const posA = useMemo(() => new THREE.Vector3(), []);
  const posB = useMemo(() => new THREE.Vector3(), []);
  const lookA = useMemo(() => new THREE.Vector3(), []);
  const lookB = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const readScroll = () => {
      const doc = document.documentElement;
      scroll.current.y = window.scrollY;
      scroll.current.max = Math.max(1, doc.scrollHeight - window.innerHeight);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer.current.x = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointer.current.y = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    readScroll();
    window.addEventListener("scroll", readScroll, { passive: true });
    window.addEventListener("resize", readScroll, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", readScroll);
      window.removeEventListener("resize", readScroll);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  useFrame((_, delta) => {
    const p = Math.min(1, Math.max(0, scroll.current.y / scroll.current.max));
    let k0: (typeof CAMERA_KEYS)[number] = CAMERA_KEYS[0];
    let k1: (typeof CAMERA_KEYS)[number] = CAMERA_KEYS[CAMERA_KEYS.length - 1];
    for (let i = 0; i < CAMERA_KEYS.length - 1; i += 1) {
      if (p >= CAMERA_KEYS[i].p && p <= CAMERA_KEYS[i + 1].p) {
        k0 = CAMERA_KEYS[i];
        k1 = CAMERA_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.p - k0.p);
    const t = smoothstep((p - k0.p) / span);
    const mobile = size.width / Math.max(1, size.height) < 0.85;
    posA.set(k0.pos[0], k0.pos[1], k0.pos[2]);
    posB.set(k1.pos[0], k1.pos[1], k1.pos[2]);
    tmpPos.lerpVectors(posA, posB, t);
    tmpPos.x += pointer.current.x * (mobile ? 0.14 : 0.34);
    tmpPos.y += -pointer.current.y * (mobile ? 0.08 : 0.17);
    if (mobile) tmpPos.z *= 1.22;
    lookA.set(k0.look[0], k0.look[1], k0.look[2]);
    lookB.set(k1.look[0], k1.look[1], k1.look[2]);
    tmpLook.lerpVectors(lookA, lookB, t);
    tmpLook.x += pointer.current.x * (mobile ? 0.05 : 0.12);

    currentPos.current.x = damp(currentPos.current.x, tmpPos.x, 2.1, delta);
    currentPos.current.y = damp(currentPos.current.y, tmpPos.y, 2.1, delta);
    currentPos.current.z = damp(currentPos.current.z, tmpPos.z, 2.1, delta);
    currentLook.current.x = damp(currentLook.current.x, tmpLook.x, 2.1, delta);
    currentLook.current.y = damp(currentLook.current.y, tmpLook.y, 2.1, delta);
    currentLook.current.z = damp(currentLook.current.z, tmpLook.z, 2.1, delta);
    camera.position.copy(currentPos.current);
    camera.lookAt(currentLook.current);
  });
  return null;
}

function DayEnvironment({ envNight }: { envNight: THREE.Texture }) {
  const envDay = useEnvironment({ files: "/forest/env-day.hdr" });
  const { scene } = useThree();
  useEffect(() => {
    scene.environment = envDay;
    return () => {
      scene.environment = envNight;
    };
  }, [scene, envDay, envNight]);
  return null;
}

function SceneContent({ cards, total, day, lowPower }: { cards: SupporterCardData[]; total: number; day: boolean; lowPower: boolean }) {
  const dayRef = useRef(0);
  const tree = useMemo(() => buildOrganicTree(), []);
  const envNight = useEnvironment({ files: "/forest/env-night.hdr" });
  const [barkDiff, barkNormal, barkRough, groundDiff, groundNormal, groundRough] = useTexture([
    "/forest/bark-diff.webp",
    "/forest/bark-normal.webp",
    "/forest/bark-rough.webp",
    "/forest/ground-diff.webp",
    "/forest/ground-normal.webp",
    "/forest/ground-rough.webp",
  ]) as THREE.Texture[];

  const barkMaterial = useMemo(() => {
    barkDiff.colorSpace = THREE.SRGBColorSpace;
    barkNormal.colorSpace = THREE.NoColorSpace;
    barkRough.colorSpace = THREE.NoColorSpace;
    for (const tex of [barkDiff, barkNormal, barkRough]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
    }
    barkDiff.repeat.set(2.2, 5.5);
    barkNormal.repeat.set(2.2, 5.5);
    barkRough.repeat.set(2.2, 5.5);
    barkDiff.needsUpdate = true;
    barkNormal.needsUpdate = true;
    barkRough.needsUpdate = true;
    return new THREE.MeshPhysicalMaterial({
      map: barkDiff,
      normalMap: barkNormal,
      roughnessMap: barkRough,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughness: 0.82,
      metalness: 0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.62,
      color: "#e7ddd0",
    });
  }, [barkDiff, barkNormal, barkRough]);

  const groundTextures = useMemo(() => {
    groundDiff.colorSpace = THREE.SRGBColorSpace;
    groundNormal.colorSpace = THREE.NoColorSpace;
    groundRough.colorSpace = THREE.NoColorSpace;
    for (const tex of [groundDiff, groundNormal, groundRough]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(26, 26);
      tex.anisotropy = 8;
      tex.needsUpdate = true;
    }
    return { diff: groundDiff, normal: groundNormal, rough: groundRough };
  }, [groundDiff, groundNormal, groundRough]);

  const leafTexture = useMemo(() => makeLeafClusterTexture(), []);
  const leafMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: leafTexture,
        transparent: false,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0,
        depthWrite: true,
        envMapIntensity: 0.45,
      }),
    [leafTexture],
  );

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
    const display = cards.slice(-MAX_CARDS);
    const cardTextures = display.map((card, index) => {
      const tex = makeCardTexture({
        title: card.pseudo?.trim() || "Soutien MILES",
        subtitle: "Carte de soutien MILES",
        number: card.number,
        accent: ACCENTS[index % ACCENTS.length],
      });
      created.push(tex);
      return tex;
    });
    return { founderTextures, emptyTexture, cardTextures, created };
  }, [cards, total]);

  const mistTexture = useMemo(() => makeSoftCircleTexture("rgba(255,255,255,0.55)", "rgba(255,255,255,0)"), []);

  // Les textures de cartes changent à chaque mise à jour des cartes : ne disposer qu'elles.
  useEffect(
    () => () => {
      textures.created.forEach((t) => t.dispose());
    },
    [textures],
  );

  // Géométries et matériaux de la forêt : stables, libérés uniquement au démontage.
  useEffect(
    () => () => {
      tree.trunk.dispose();
      tree.branches.forEach((g) => g.dispose());
      tree.roots.forEach((g) => g.dispose());
      mistTexture.dispose();
      barkMaterial.dispose();
      leafTexture.dispose();
      leafMaterial.dispose();
    },
    [tree, mistTexture, barkMaterial, leafTexture, leafMaterial],
  );

  const { scene, gl } = useThree();
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const moonRef = useRef<THREE.DirectionalLight>(null);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const rimRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.PointLight>(null);
  const nightFog = useMemo(() => new THREE.Color("#16294c"), []);
  const dayFog = useMemo(() => new THREE.Color("#ffe2bf"), []);
  const nightAmbient = useMemo(() => new THREE.Color("#a9c0ee"), []);
  const dayAmbient = useMemo(() => new THREE.Color("#fff1dc"), []);
  const nightFill = useMemo(() => new THREE.Color("#86acec"), []);
  const dayFill = useMemo(() => new THREE.Color("#ffd7a6"), []);

  useEffect(() => {
    scene.environment = envNight;
    scene.environmentIntensity = 0.7;
    return () => {
      if (scene.environment === envNight) scene.environment = null;
    };
  }, [scene, envNight]);

  useEffect(() => () => {
    scene.fog = null;
  }, [scene]);

  const foundersPositions = useMemo(
    () => [
      { x: -2.0, y: -1.5, z: 1.15, accent: "#7bb8ff" },
      { x: 2.0, y: -1.5, z: 1.15, accent: "#b79cff" },
    ],
    [],
  );

  useFrame((_, delta) => {
    const target = day ? 1 : 0;
    dayRef.current = damp(dayRef.current, target, 1.25, delta);
    const m = dayRef.current;
    const fog = scene.fog as THREE.FogExp2 | null;
    if (fog) {
      fog.color.lerpColors(nightFog, dayFog, m);
      fog.density = lerp(0.048, 0.055, m);
    }
    scene.environmentIntensity = lerp(0.7, 0.78, m);
    gl.toneMappingExposure = lerp(1.04, 0.9, m);
    if (ambientRef.current) {
      ambientRef.current.intensity = lerp(0.34, 0.36, m);
      ambientRef.current.color.lerpColors(nightAmbient, dayAmbient, m);
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = lerp(0.58, 0.68, m);
    }
    if (moonRef.current) moonRef.current.intensity = lerp(2.7, 0.1, m);
    if (sunRef.current) sunRef.current.intensity = lerp(0.04, 1.55, m);
    if (rimRef.current) rimRef.current.intensity = lerp(1.35, 0.35, m);
    if (fillRef.current) {
      fillRef.current.intensity = lerp(9.5, 2.0, m);
      fillRef.current.color.lerpColors(nightFill, dayFill, m);
    }
  });

  return (
    <>
      <CameraRig />
      <Suspense fallback={null}>{day ? <DayEnvironment envNight={envNight} /> : null}</Suspense>
      <fogExp2 attach="fog" args={["#16294c", 0.048]} />
      <SkyDome dayRef={dayRef} />
      <CelestialOrb dayRef={dayRef} />
      <ambientLight ref={ambientRef} intensity={0.34} color="#a9c0ee" />
      <hemisphereLight ref={hemiRef} args={["#8298c8", "#0b0d12", 0.58]} />
      <directionalLight ref={moonRef} position={[-5, 7, 4]} intensity={2.7} color="#b6c8ff" />
      <directionalLight ref={rimRef} position={[-2.5, 4.5, -6]} intensity={1.35} color="#8fb0ff" />
      <directionalLight ref={sunRef} position={[5.5, 4.8, 5]} intensity={0.04} color="#ffd2a0" />
      <pointLight ref={fillRef} position={[0, 0.8, 2.6]} intensity={9.5} distance={13} color="#86acec" />
      <Ground textures={groundTextures} />
      <BackgroundForest
        barkMaterial={barkMaterial}
        leafMaterial={leafMaterial}
        count={lowPower ? 26 : BG_TREE_COUNT}
        clustersPerTree={lowPower ? 5 : 7}
      />
      <OrganicTree tree={tree} founders={foundersPositions} barkMaterial={barkMaterial} />
      <CanopyLeaves anchors={tree.anchors} leafMaterial={leafMaterial} count={lowPower ? 170 : LEAF_COUNT} />
      <Undergrowth leafMaterial={leafMaterial} count={lowPower ? 34 : 68} />
      <Mist dayRef={dayRef} mistTexture={mistTexture} />
      <Fireflies dayRef={dayRef} count={lowPower ? 70 : 130} />
      <ContactShadows key={day ? "day" : "night"} position={[0, -2.82, 0]} opacity={day ? 0.34 : 0.45} scale={18} blur={2.8} far={4.8} color={day ? "#4a3520" : "#00040c"} frames={1} />
      <SceneCardList cards={cards} total={total} tree={tree} textures={textures} dayRef={dayRef} />
    </>
  );
}

export default function CardTree3D({
  cards,
  total,
  day = false,
  onFallback,
}: {
  cards: SupporterCardData[];
  total: number;
  day?: boolean;
  onFallback?: () => void;
}) {
  const lowPower =
    typeof window !== "undefined" &&
    (window.matchMedia("(max-width: 768px)").matches ||
      (typeof navigator !== "undefined" && (navigator.hardwareConcurrency ?? 8) <= 4));
  return (
    <Canvas
      className="mp-tree-3d-canvas"
      aria-hidden="true"
      dpr={lowPower ? [1, 1.25] : [1, 1.6]}
      gl={{
        alpha: true,
        antialias: !lowPower,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.0,
      }}
      camera={{ position: [0, 1.05, 12], fov: 42, near: 0.1, far: 140 }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener(
          "webglcontextlost",
          (event) => {
            event.preventDefault();
            onFallback?.();
          },
          false,
        );
      }}
    >
      <Suspense fallback={null}>
        <SceneContent cards={cards} total={total} day={day} lowPower={lowPower} />
      </Suspense>
    </Canvas>
  );
}
