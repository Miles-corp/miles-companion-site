/**
 * Rend un poster transparent du boîtier MILES depuis le vrai GLB.
 * Sortie : public/assets/img/box-hero-transparent.png (alpha), converti ensuite
 * en WebP par scripts/optimize-box-poster.py.
 *
 * Usage : node scripts/render-box-poster.mjs
 */
import { createServer } from "node:http";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const OUT = join(ROOT, "public/assets/img/box-hero-transparent.png");
const MIME = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".html": "text/html; charset=utf-8",
};

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || "/", "http://x").pathname);
    if (pathname === "/") {
      response.writeHead(200, { "Content-Type": MIME[".html"] });
      response.end(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
</head><body><canvas id="c" width="1200" height="800"></canvas>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const canvas = document.getElementById("c");
const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
gl.setPixelRatio(1);
gl.setSize(1200, 800, false);
gl.setClearColor(0x000000, 0);
gl.outputColorSpace = THREE.SRGBColorSpace;
gl.toneMapping = THREE.NeutralToneMapping;
gl.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(gl);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(30, 1200 / 800, 0.05, 12);
scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e4e0, 0.42));
const key = new THREE.DirectionalLight(0xffffff, 1.7);
key.position.set(-0.78, 1.16, 0.82);
key.target.position.set(0, 0.035, 0);
scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xdde7ff, 0.3);
fill.position.set(-0.9, 0.6, 0.8);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xeef4ff, 0.5);
rim.position.set(-0.7, 0.75, -0.85);
rim.target.position.set(0, 0.035, 0);
scene.add(rim, rim.target);

const pivot = new THREE.Group();
scene.add(pivot);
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

new GLTFLoader().load("/assets/models/miles-box.glb", (gltf) => {
  const model = gltf.scene;
  model.traverse((child) => { if (child.isMesh) child.material = material; });
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);
  pivot.add(model);

  const boxSpan = Math.max(size.x, size.z, 0.1);
  const boxHeight = size.y;
  const boxCenterY = boxHeight * 0.5;
  const azimuth = 0.52;
  const elevation = 0.34;
  const distance = (boxSpan * 1.36) / (2 * Math.tan((camera.fov * Math.PI) / 360) * (1200 / 800) * 0.68);
  const targetY = boxCenterY * 0.9;
  camera.position.set(
    Math.sin(azimuth) * Math.cos(elevation) * distance,
    targetY + Math.sin(elevation) * distance,
    Math.cos(azimuth) * Math.cos(elevation) * distance,
  );
  camera.lookAt(0, targetY, 0);
  gl.render(scene, camera);
  window.__capture = () => canvas.toDataURL("image/png");
  window.__ready = true;
}, undefined, (error) => { window.__error = String(error); });
</script></body></html>`);
      return;
    }
    const relative = normalize(pathname)
      .replace(/^[/\\]+/, "")
      .replace(/^(\.\.[/\\])+/, "")
      .replace(/\\/g, "/");
    const file = relative.startsWith("assets/")
      ? join(ROOT, "public", relative)
      : join(ROOT, relative);
    const info = await stat(file);
    if (!info.isFile()) throw new Error("not a file");
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end("not found");
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
page.on("pageerror", (error) => console.error("PAGEERROR", error.message));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.__ready === true || Boolean(window.__error), null, { timeout: 30000 });
const error = await page.evaluate(() => window.__error || null);
if (error) throw new Error(error);
const dataUrl = await page.evaluate(() => window.__capture());
const buffer = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
await mkdir(join(ROOT, "public/assets/img"), { recursive: true });
await writeFile(OUT, buffer);
await browser.close();
server.close();
console.log("poster transparent écrit :", OUT, buffer.length, "octets");
