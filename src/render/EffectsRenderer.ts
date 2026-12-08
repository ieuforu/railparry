import * as THREE from 'three';
import { getFloorHeight } from '../game/arenaLayout';
import type { SimulationState } from '../game/types';

const MAX_BOSS_BULLETS = 220;
const MAX_REFLECTED_BOLTS = 80;
const MAX_SPARKS = 200;
const RAIN_COUNT = 320;
const MAX_SHOCKWAVES = 4;

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
  length: number;
}

export interface EffectsSystem {
  update: (sim: SimulationState, dt: number) => void;
}

/**
 * High-performance InstancedMesh VFX layer (Layer 1 for crisp selective bloom):
 * - Vermilion-orange boss energy orbs with blazing white cores & teardrop tails
 * - Supercharged electric cyan-white reflected counter-bolts
 * - Colored hit/parry/electric sparks
 * - Diagonal 90s anime rain streaks
 * - Ground shockwave telegraph/impact rings
 */
export function createEffectsSystem(scene: THREE.Scene): EffectsSystem {
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const colorTmp = new THREE.Color();

  // 1. Boss Vermilion Bullets: crisp cream-white core + glowing vermilion halo + tapered teardrop tail
  const orbCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 1.48, 1.12),
  });
  const orbHaloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 0.28, 0.12),
    transparent: true,
    opacity: 0.54,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const orbTailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.48, 0.36, 0.14),
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const bossOrbCore = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.19, 8, 8),
    orbCoreMat,
    MAX_BOSS_BULLETS,
  );
  const bossOrbHalo = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.36, 8, 8),
    orbHaloMat,
    MAX_BOSS_BULLETS,
  );
  const tailGeo = new THREE.ConeGeometry(0.2, 1.32, 7, 1, true);
  // Orient cone so tip points along -Y (behind velocity when aligned with +Y)
  tailGeo.rotateX(Math.PI);
  tailGeo.translate(0, -0.66, 0);
  const bossOrbTail = new THREE.InstancedMesh(tailGeo, orbTailMat, MAX_BOSS_BULLETS);

  for (const m of [bossOrbCore, bossOrbHalo, bossOrbTail]) {
    m.count = 0;
    m.frustumCulled = false;
    m.layers.set(1);
    scene.add(m);
  }

  // 2. Reflected Electric Cyan-White Counter-Bolts (sleek razor-sharp anime energy lances)
  const boltCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 1.72, 1.88),
  });
  const boltAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.22, 1.18, 1.62),
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const boltCoreGeo = new THREE.CylinderGeometry(0.045, 0.075, 2.2, 6);
  const boltAuraGeo = new THREE.CylinderGeometry(0.095, 0.16, 2.65, 6);
  const reflectedCore = new THREE.InstancedMesh(boltCoreGeo, boltCoreMat, MAX_REFLECTED_BOLTS);
  const reflectedAura = new THREE.InstancedMesh(boltAuraGeo, boltAuraMat, MAX_REFLECTED_BOLTS);

  for (const m of [reflectedCore, reflectedAura]) {
    m.count = 0;
    m.frustumCulled = false;
    m.layers.set(1);
    scene.add(m);
  }

  // 3. Impact / Parry / Electric Sparks (crisp thin shards, balanced HDR)
  const sparkGeo = new THREE.BoxGeometry(0.045, 0.34, 0.045);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparksMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  // Pre-initialize instanceColor attribute before first draw so USE_INSTANCING_COLOR compiles cleanly
  sparksMesh.setColorAt(0, colorTmp.setRGB(1, 1, 1));
  sparksMesh.count = 0;
  sparksMesh.frustumCulled = false;
  sparksMesh.layers.set(1);
  scene.add(sparksMesh);

  // 4. Diagonal 90s Anime Rain Streaks
  const rainGeo = new THREE.BoxGeometry(0.028, 1.55, 0.028);
  const rainMat = new THREE.MeshBasicMaterial({
    color: '#a8cbe0',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainMesh.frustumCulled = false;
  rainMesh.layers.set(1);
  scene.add(rainMesh);

  const rainDrops: RainDrop[] = [];
  let seed = 88421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainDrops.push({
      x: (rand() - 0.5) * 44,
      y: rand() * 20,
      z: (rand() - 0.5) * 32,
      speed: 22 + rand() * 9,
      length: 0.8 + rand() * 0.65,
    });
  }

  // Diagonal rain slant vector (down and slightly left-forward)
  const rainDir = new THREE.Vector3(-0.22, -1.0, 0.14).normalize();
  const rainQuat = new THREE.Quaternion().setFromUnitVectors(upVec, rainDir);

  // 5. Expanding Shockwave Ground Rings
  const shockwavePool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  for (let i = 0; i < MAX_SHOCKWAVES; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.55, 0.38, 0.2),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 48), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.layers.set(1);
    scene.add(mesh);
    shockwavePool.push({ mesh, mat });
  }

  const update = (sim: SimulationState, dt: number) => {
    // 1 & 2. Projectiles (Boss Vermilion Orbs + Reflected Cyan Counter-Bolts)
    let bossCount = 0;
    let boltCount = 0;

    for (const p of sim.projectiles) {
      const fy = getFloorHeight(p.x, p.z) + 1.05;
      const spd = Math.hypot(p.vx, p.vz) || 1;
      dirVec.set(p.vx / spd, 0, p.vz / spd);

      if (p.owner === 'boss') {
        if (bossCount >= MAX_BOSS_BULLETS) continue;
        const pulse = 0.94 + 0.12 * Math.sin(sim.time * 18 + p.id);

        dummy.position.set(p.x, fy, p.z);
        dummy.quaternion.identity();
        dummy.scale.setScalar(pulse * (p.radius / 0.34));
        dummy.updateMatrix();
        bossOrbCore.setMatrixAt(bossCount, dummy.matrix);

        dummy.scale.setScalar(pulse * 1.12 * (p.radius / 0.34));
        dummy.updateMatrix();
        bossOrbHalo.setMatrixAt(bossCount, dummy.matrix);

        // Teardrop motion tail oriented opposite velocity
        dummy.position.set(p.x, fy, p.z);
        dummy.quaternion.setFromUnitVectors(upVec, dirVec);
        dummy.scale.set(1, 0.85 + Math.min(0.6, p.age * 1.2), 1);
        dummy.updateMatrix();
        bossOrbTail.setMatrixAt(bossCount, dummy.matrix);

        bossCount += 1;
      } else {
        if (boltCount >= MAX_REFLECTED_BOLTS) continue;
        const powerScale = 1 + Math.min(0.28, p.parryPower * 0.03);

        dummy.position.set(p.x, fy, p.z);
        dummy.quaternion.setFromUnitVectors(upVec, dirVec);
        dummy.scale.set(powerScale, 1.05 * powerScale, powerScale);
        dummy.updateMatrix();
        reflectedCore.setMatrixAt(boltCount, dummy.matrix);

        dummy.scale.set(powerScale * 1.1, 1.15 * powerScale, powerScale * 1.1);
        dummy.updateMatrix();
        reflectedAura.setMatrixAt(boltCount, dummy.matrix);

        boltCount += 1;
      }
    }

    bossOrbCore.count = bossCount;
    bossOrbHalo.count = bossCount;
    bossOrbTail.count = bossCount;
    bossOrbCore.instanceMatrix.needsUpdate = true;
    bossOrbHalo.instanceMatrix.needsUpdate = true;
    bossOrbTail.instanceMatrix.needsUpdate = true;

    reflectedCore.count = boltCount;
    reflectedAura.count = boltCount;
    reflectedCore.instanceMatrix.needsUpdate = true;
    reflectedAura.instanceMatrix.needsUpdate = true;

    // 3. Sparks
    let sparkCount = 0;
    for (const sp of sim.sparks) {
      if (sparkCount >= MAX_SPARKS) break;
      const life = 1 - sp.age / sp.duration;
      if (life <= 0) continue;

      const vLen = Math.hypot(sp.vx, sp.vy, sp.vz) || 1;
      dirVec.set(sp.vx / vLen, sp.vy / vLen, sp.vz / vLen);
      dummy.position.set(sp.x, sp.y, sp.z);
      dummy.quaternion.setFromUnitVectors(upVec, dirVec);
      dummy.scale.set(sp.scale * life, sp.scale * (0.65 + life * 1.2), sp.scale * life);
      dummy.updateMatrix();
      sparksMesh.setMatrixAt(sparkCount, dummy.matrix);

      switch (sp.kind) {
        case 'parry':
          colorTmp.setRGB(0.85, 1.45, 1.65);
          break;
        case 'electric':
          colorTmp.setRGB(1.55, 1.22, 0.38);
          break;
        case 'stagger':
          colorTmp.setRGB(1.65, 1.32, 0.45);
          break;
        case 'laser':
          colorTmp.setRGB(1.55, 0.85, 0.22);
          break;
        case 'train':
          colorTmp.setRGB(1.5, 0.92, 0.35);
          break;
        default:
          colorTmp.setRGB(1.45, 1.32, 0.95);
          break;
      }
      sparksMesh.setColorAt(sparkCount, colorTmp);
      sparkCount += 1;
    }
    sparksMesh.count = sparkCount;
    sparksMesh.instanceMatrix.needsUpdate = true;
    if (sparksMesh.instanceColor) sparksMesh.instanceColor.needsUpdate = true;

    // 4. Rain streaks (keep flowing smoothly in real time)
    const rainDt = Math.min(0.05, Math.max(0.001, dt));
    for (let i = 0; i < RAIN_COUNT; i++) {
      const r = rainDrops[i];
      r.x += rainDir.x * r.speed * rainDt;
      r.y += rainDir.y * r.speed * rainDt;
      r.z += rainDir.z * r.speed * rainDt;
      if (r.y < -0.5) {
        r.y = 18 + (i % 5);
        r.x = ((i * 19.3 + sim.time * 3.1) % 44) - 22;
        r.z = ((i * 13.7 + sim.time * 2.3) % 32) - 16;
      }
      dummy.position.set(r.x, r.y, r.z);
      dummy.quaternion.copy(rainQuat);
      dummy.scale.set(1, r.length, 1);
      dummy.updateMatrix();
      rainMesh.setMatrixAt(i, dummy.matrix);
    }
    rainMesh.instanceMatrix.needsUpdate = true;

    // 5. Shockwaves
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const slot = shockwavePool[i];
      const sw = sim.shockwaves[i];
      if (sw) {
        slot.mesh.visible = true;
        const fy = getFloorHeight(sw.x, sw.z) + 0.08;
        slot.mesh.position.set(sw.x, fy, sw.z);
        slot.mesh.scale.set(sw.radius, sw.radius, 1);
        const fade = 1 - sw.radius / sw.maxRadius;
        slot.mat.opacity = Math.min(0.92, fade * 1.4);
      } else {
        slot.mesh.visible = false;
      }
    }
  };

  return { update };
}
