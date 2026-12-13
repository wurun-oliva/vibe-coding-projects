// 兴趣 · 3D 章鱼画廊（嵌入式）
// 兼容性：直接相对路径导入，不依赖 Import Map（旧浏览器/微信 WebView 可能不支持）
import * as THREE from './libs/three/three.module.js';
import { OrbitControls } from './libs/three/OrbitControls.js';
import { GLTFLoader } from './libs/three/GLTFLoader.js';

const wrap = document.getElementById('galleryWrap');
const canvas = document.getElementById('galleryCanvas');
const interestBrowser = document.getElementById('interestBrowser');
if (!wrap || !canvas || !interestBrowser) throw new Error('gallery elements missing');
const interestButtons = Array.from(interestBrowser.querySelectorAll('button[aria-controls]'));

// 移动端和微信内置浏览器限制像素比及帧率。
const ua = navigator.userAgent;
const isMobile = /Android|iPhone|iPad|iPod|MicroMessenger/i.test(ua);

// 容器尺寸
function getSize() {
  return { w: wrap.clientWidth, h: wrap.clientHeight };
}
let { w, h } = getSize();

/* 场景 / 相机 / 渲染器 */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020029);
scene.fog = new THREE.FogExp2(0x020029, 0.035);

const camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 100);
camera.position.set(0, 3.5, 9);
camera.lookAt(0, 0, 0);

// 3D 场景就绪前，页面会显示静态插画。
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setSize(w, h);
// 性能优化：限制像素比。桌面 1.5 封顶；移动端/微信 1.2（高 DPR 折叠屏掉帧明显）
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.2 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

window.addEventListener('resize', () => {
  const s = getSize();
  w = s.w; h = s.h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

/* OrbitControls */
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 6;
controls.maxDistance = 14;
controls.minPolarAngle = Math.PI * 0.15;
controls.maxPolarAngle = Math.PI * 0.55;
controls.autoRotate = false;

/* 中心章鱼 · 柔光和冷色轮廓光 */
scene.add(new THREE.HemisphereLight(0xfff1fc, 0xffc4bc, 1.35));
function addLight(color, intensity, x, y, z) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(x, y, z);
  scene.add(light);
}
addLight(0xfff3df, 2.15, -4, 6, 4);
addLight(0xffe6f0, 0.75, 4, 2, 3);
addLight(0x9edbff, 3.1, 4, 4, -3);
addLight(0xffafcb, 1.5, -4, 1, -3);

const octopus = new THREE.Group();
scene.add(octopus);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let mixer = null;
new GLTFLoader().load(
  'octopus-new.glb?v=3',
  ({scene: model, animations}) => {
    // 保留 GLB 内的顶点色、眼睛高光和吸盘材质。只对主角关闭场景雾及色调映射。
    model.traverse((child) => {
      if (!child.isMesh) return;
      child.material.toneMapped = false;
      child.material.fog = false;
    });
    const box = new THREE.Box3().setFromObject(model, true);
    const size = box.getSize(new THREE.Vector3());
    const fit = 5.25 / Math.max(size.x, size.y, size.z);
    model.scale.setScalar(fit);
    box.getCenter(model.position).multiplyScalar(-fit);
    octopus.add(model);
    if (animations.length) {
      mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(animations[0]).play();
    }
    wrap.classList.add('is-3d-ready');
  },
  undefined,
  (err) => {
    console.error('章鱼 GLB 加载失败，已降级为静态展示:', err);
  }
);

/* 椭圆环轨道：6 张图 */
const ring = new THREE.Group();
scene.add(ring);
const ORBIT_A = 4.5;
const ORBIT_B = 4.5;
const IMAGE_W = 1.6;
const IMAGE_H = 1.6;
const imageMeshes = [];
const planeGeo = new THREE.PlaneGeometry(IMAGE_W, IMAGE_H);
const texLoader = new THREE.TextureLoader();
interestButtons.forEach((button, i) => {
  const detail = document.getElementById(button.getAttribute('aria-controls'));
  const illustration = detail.querySelector('img');
  const angle = (i / interestButtons.length) * Math.PI * 2;
  const x = Math.cos(angle) * ORBIT_A;
  const z = Math.sin(angle) * ORBIT_B;
  const texture = texLoader.load(illustration.getAttribute('src'));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(planeGeo, mat);
  mesh.position.set(x, 0, z);
  mesh.lookAt(camera.position);
  mesh.userData = { interestIndex: i, targetScale: 1.0 };
  ring.add(mesh);
  imageMeshes.push(mesh);
});

/* 射线检测 hover / click */
const raycaster = new THREE.Raycaster();
const mouseNDC = new THREE.Vector2(0, 0);
let hoveredMesh = null;
let press = null;
const dragThreshold = 8;

function updateMouseNDC(e) {
  const rect = canvas.getBoundingClientRect();
  mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

canvas.addEventListener('mousemove', updateMouseNDC);
canvas.addEventListener('pointerdown', (e) => {
  press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointermove', (e) => {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > dragThreshold) {
    press = null;
  }
});
canvas.addEventListener('pointercancel', () => { press = null; });
canvas.addEventListener('click', (e) => {
  if (!press) return;
  const distance = Math.hypot(e.clientX - press.x, e.clientY - press.y);
  press = null;
  if (distance > dragThreshold) return;

  updateMouseNDC(e);
  raycaster.setFromCamera(mouseNDC, camera);
  const [hit] = raycaster.intersectObjects(imageMeshes, false);
  if (!hit) return;

  interestButtons[hit.object.userData.interestIndex].click();
  interestBrowser.scrollIntoView({ block: 'nearest' });
});

/* 悬浮投影 */
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 128;
const ctx = shadowCanvas.getContext('2d');
const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
falloff.addColorStop(0, 'rgba(0,0,10,0.92)');
falloff.addColorStop(1, 'rgba(0,0,10,0)');
ctx.fillStyle = falloff;
ctx.fillRect(0, 0, 128, 128);
const shadowMat = new THREE.MeshBasicMaterial({
  map: new THREE.CanvasTexture(shadowCanvas),
  transparent: true, depthWrite: false, toneMapped: false,
});
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), shadowMat);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -2.55;
scene.add(shadow);

/* 动画循环：帧率自适应（桌面 60 FPS / 移动端 40 FPS，低端设备自动降帧），
   通过跳过帧减轻 GPU 负担，避免微信 WebView 掉帧 */
const TARGET_FPS = isMobile ? 40 : 60;
const FRAME_MS = 1000 / TARGET_FPS;
const clock = new THREE.Clock();
let _lastFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = now - _lastFrame;
  if (dt < FRAME_MS) return; // 未到渲染间隔，跳过本帧
  _lastFrame = now;
  const t = clock.getElapsedTime();
  ring.rotation.y = t * 0.15;
  imageMeshes.forEach((mesh) => {
    mesh.lookAt(camera.position);
    const target = mesh.userData.targetScale;
    const current = mesh.scale.x;
    const next = current + (target - current) * 0.1;
    mesh.scale.setScalar(next);
    mesh.renderOrder = target > 1.05 ? 10 : 0;
  });
  raycaster.setFromCamera(mouseNDC, camera);
  const hits = raycaster.intersectObjects(imageMeshes, false);
  const newHovered = hits.length > 0 ? hits[0].object : null;
  if (newHovered !== hoveredMesh) {
    if (hoveredMesh) hoveredMesh.userData.targetScale = 1.0;
    if (newHovered) newHovered.userData.targetScale = 1.35;
    hoveredMesh = newHovered;
    canvas.style.cursor = newHovered ? 'pointer' : 'grab';
  }
  // 保持正面朝向访客，仍可用 OrbitControls 自由拖动查看背面。
  const phase = reducedMotion.matches ? 0 : t;
  const bob = Math.sin(phase * 1.12);
  octopus.rotation.set(-0.095, 0.045 + 0.13 * Math.sin(phase * 0.55), 0.038 * Math.sin(phase * 0.84));
  octopus.position.y = 0.21 + 0.13 * bob;
  if (mixer && !reducedMotion.matches) mixer.update(Math.min(dt / 1000, 0.1));
  shadow.scale.setScalar(1 - 0.055 * bob);
  shadowMat.opacity = 0.74 - 0.1 * bob;
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
