import * as THREE from 'three';
import type { SimulationState } from '../game/types';
import { buildArena } from './ArenaBuilder';
import { createBossRig } from './BossMesh';
import { SHARED_CEL_LIGHTING } from './CelMaterials';
import { createEffectsSystem } from './EffectsRenderer';
import { createPostPipeline } from './PostProcessing';
import { createProtagonistRig } from './ProtagonistMesh';

export interface SceneRendererHandle {
  render: (sim: SimulationState, dt: number) => void;
  resize: () => void;
  screenToWorldAim: (clientX: number, clientY: number) => { x: number; z: number } | null;
  screenMoveToWorld: (screenX: number, screenY: number) => { x: number; z: number };
  dispose: () => void;
}

/**
 * Orchestrates the Three.js cel-shaded 90s anime scene, high-angle diagonal
 * isometric camera framing, dynamic combat glow, and post-processing pipeline.
 */
export function createSceneRenderer(canvas: HTMLCanvasElement): SceneRendererHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // Handled cleanly by HalfFloat composer + crisp ink outlines
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  // Lifted rainy midnight-slate atmosphere so background viaduct pillars & rail ties remain crisp
  scene.background = new THREE.Color('#1c2633');
  scene.fog = new THREE.Fog('#1c2633', 42, 86);

  // Hero-angle narrow-FOV isometric-style camera framing bottom-left protagonist & upper-right boss
  const computeFov = (aspect: number) =>
    aspect < 1 ? Math.min(56, 34 / Math.pow(Math.max(0.38, aspect), 0.52)) : 34;

  const initialAspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
  const camera = new THREE.PerspectiveCamera(computeFov(initialAspect), initialAspect, 0.5, 120);
  const camOffset = new THREE.Vector3(-14.8, 19.2, 20.6);
  const camTarget = new THREE.Vector3(0.4, 1.0, 0.0);
  camera.position.copy(camTarget).add(camOffset);
  camera.lookAt(camTarget);

  // Camera ground-plane basis vectors for intuitive screen-aligned WASD movement
  const camForwardGround = new THREE.Vector3();
  const camRightGround = new THREE.Vector3();
  const computeCameraBasis = () => {
    camera.getWorldDirection(camForwardGround);
    camForwardGround.y = 0;
    camForwardGround.normalize();
    camRightGround.crossVectors(camForwardGround, THREE.Object3D.DEFAULT_UP).normalize();
  };
  computeCameraBasis();

  // Build world & rigs
  const arena = buildArena();
  scene.add(arena.group);

  const protagonist = createProtagonistRig(scene);
  scene.add(protagonist.group);

  const bossRig = createBossRig(scene);
  scene.add(bossRig.group);

  const effects = createEffectsSystem(scene);
  const post = createPostPipeline(renderer, scene, camera);

  // Raycaster for crisp mouse aiming onto the y = 0.6 combat plane
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
  const aimHit = new THREE.Vector3();

  const screenToWorldAim = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.ray.intersectPlane(aimPlane, aimHit);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  };

  const screenMoveToWorld = (screenX: number, screenY: number) => {
    // screenY > 0 means "up" (W key) -> move along camForwardGround
    const wx = camRightGround.x * screenX + camForwardGround.x * screenY;
    const wz = camRightGround.z * screenX + camForwardGround.z * screenY;
    return { x: wx, z: wz };
  };

  const resize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = computeFov(aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    post.resize(w, h, pr);
  };

  const render = (sim: SimulationState, dt: number) => {
    // Update dynamic combat point-light uniform on all cel materials (subtle so cel bands stay crisp)
    if (sim.player.parrySuccessFlash > 0) {
      SHARED_CEL_LIGHTING.uDynamicLightPos.value.set(sim.player.x, 1.4, sim.player.z);
      SHARED_CEL_LIGHTING.uDynamicLightColor.value.set('#5fd8ee');
      SHARED_CEL_LIGHTING.uDynamicLightIntensity.value =
        Math.min(1, sim.player.parrySuccessFlash * 4.0) * 0.42;
    } else if (sim.laser.active) {
      SHARED_CEL_LIGHTING.uDynamicLightPos.value.set(sim.laser.impactX, 1.1, sim.laser.impactZ);
      SHARED_CEL_LIGHTING.uDynamicLightColor.value.set('#f5a638');
      SHARED_CEL_LIGHTING.uDynamicLightIntensity.value = 0.45;
    } else if (sim.waterLiveTimer > 0) {
      SHARED_CEL_LIGHTING.uDynamicLightPos.value.set(sim.boss.x * 0.4, 0.8, 5.2);
      SHARED_CEL_LIGHTING.uDynamicLightColor.value.set('#3ca8d8');
      SHARED_CEL_LIGHTING.uDynamicLightIntensity.value =
        0.18 + 0.08 * Math.sin(sim.time * 12);
    } else {
      SHARED_CEL_LIGHTING.uDynamicLightIntensity.value *= 0.86;
    }

    // Update all 3D entities & VFX
    arena.update(sim);
    protagonist.update(sim, dt);
    bossRig.update(sim);
    effects.update(sim, dt);

    // Smooth camera tracking keeping both protagonist & 03 // RAIL WARDEN cleanly framed
    const focusX =
      sim.mode === 'title'
        ? 0.2 + Math.sin(sim.time * 0.35) * 0.6
        : sim.player.x * 0.56 + sim.boss.x * 0.44;
    const focusZ =
      sim.mode === 'title'
        ? 0.0 + Math.cos(sim.time * 0.28) * 0.35
        : sim.player.z * 0.56 + sim.boss.z * 0.44;

    const clampedX = Math.max(-7.5, Math.min(7.5, focusX));
    const clampedZ = Math.max(-4.0, Math.min(4.0, focusZ));

    const lerpRate = Math.min(1, dt * 6.5);
    camTarget.x += (clampedX - camTarget.x) * lerpRate;
    camTarget.z += (clampedZ - camTarget.z) * lerpRate;

    // Slight dynamic zoom-out when player & boss are far apart so action stays readable
    const separation = Math.hypot(sim.boss.x - sim.player.x, sim.boss.z - sim.player.z);
    const zoomScale = 0.96 + Math.min(0.24, Math.max(0, (separation - 10) * 0.022));

    // Directional camera shake on parry, stagger break, laser, or hit
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (sim.cameraShake > 0.01) {
      const mag = sim.cameraShake * 0.52;
      const jitter = Math.sin(sim.time * 95) * 0.6 + Math.cos(sim.time * 137) * 0.4;
      shakeX = (sim.cameraShakeDirX * 0.6 + Math.sin(sim.time * 112) * 0.5) * mag;
      shakeY = jitter * mag * 0.45;
      shakeZ = (sim.cameraShakeDirZ * 0.6 + Math.cos(sim.time * 123) * 0.5) * mag;
    }

    camera.position.set(
      camTarget.x + camOffset.x * zoomScale + shakeX,
      camTarget.y + camOffset.y * zoomScale + shakeY,
      camTarget.z + camOffset.z * zoomScale + shakeZ,
    );
    camera.lookAt(camTarget.x + shakeX * 0.3, camTarget.y, camTarget.z + shakeZ * 0.3);

    const chromaticStrength = Math.min(1, sim.chromaticTimer / 0.11);
    post.render(sim.time, chromaticStrength);
  };

  const dispose = () => {
    post.dispose();
    renderer.dispose();
  };

  return {
    render,
    resize,
    screenToWorldAim,
    screenMoveToWorld,
    dispose,
  };
}
