import * as THREE from 'three';
import { getFloorHeight } from '../game/arenaLayout';
import type { SimulationState } from '../game/types';
import { addInkOutline, createCelMaterial } from './CelMaterials';

export interface BossRig {
  group: THREE.Group;
  update: (sim: SimulationState) => void;
}

/**
 * Builds the towering 90s anime biomechanical Boss "03 // RAIL WARDEN"
 * with articulated mecha armor, dorsal stabilizer pods, right-arm pulse cannon
 * with concentric glowing vermilion targeting rings, and left-arm sweeping amber laser!
 */
export function createBossRig(scene: THREE.Scene): BossRig {
  const group = new THREE.Group();
  group.name = 'rail_warden_boss';

  const armorMat = createCelMaterial({
    baseColor: '#6b7988',
    shadowColor: '#2a3340',
    highlightColor: '#90a2b4',
    rimColor: '#b0d4ee',
    rimStrength: 0.45,
  });

  const armorDarkMat = createCelMaterial({
    baseColor: '#3f4a57',
    shadowColor: '#192029',
    highlightColor: '#5b6a7c',
    rimColor: '#90b6d0',
    rimStrength: 0.32,
  });

  const jointMat = createCelMaterial({
    baseColor: '#202731',
    shadowColor: '#0e1218',
    highlightColor: '#35404f',
    rimStrength: 0.2,
  });

  const accentMat = createCelMaterial({
    baseColor: '#b67d30',
    shadowColor: '#5c3c14',
    highlightColor: '#e2a84a',
    rimStrength: 0.3,
  });

  const visorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 0.45, 0.25),
  });

  const cannonCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.72, 0.22),
  });

  const laserEmitterCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 1.85, 0.45),
  });

  const celMaterials = [armorMat, armorDarkMat, jointMat, accentMat];

  // Root articulated body (faces +X locally when rotation.y = 0)
  const rigRoot = new THREE.Group();
  group.add(rigRoot);

  // Pelvis / Hip chassis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 1.38), armorDarkMat);
  pelvis.position.y = 1.95;
  addInkOutline(pelvis, 0.042);
  rigRoot.add(pelvis);

  // Articulated heavy mecha legs
  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(0, 1.82, side * 0.68);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.05, 0.56), armorMat);
    thigh.position.set(0.08, -0.48, 0);
    thigh.rotation.z = -0.14;
    addInkOutline(thigh, 0.038);
    hipPivot.add(thigh);

    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.62), armorDarkMat);
    knee.position.set(0.24, -0.96, 0);
    addInkOutline(knee, 0.032);
    hipPivot.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.08, 0.64), armorMat);
    shin.position.set(-0.04, -1.42, 0);
    shin.rotation.z = 0.1;
    addInkOutline(shin, 0.04);
    hipPivot.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 0.76), armorDarkMat);
    foot.position.set(0.2, -1.78, 0);
    addInkOutline(foot, 0.036);
    hipPivot.add(foot);

    rigRoot.add(hipPivot);
    return hipPivot;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Upper torso assembly (pivots during stagger kneel & laser sweep!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 2.25;
  rigRoot.add(torsoPivot);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.52, 0.55, 8), jointMat);
  waist.position.y = 0.22;
  addInkOutline(waist, 0.035);
  torsoPivot.add(waist);

  // Broad angular mecha chest
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.48, 2.02), armorMat);
  chest.position.set(0.08, 1.15, 0);
  addInkOutline(chest, 0.048);
  torsoPivot.add(chest);

  // Chest angular intake vents + industrial amber trim
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 1.48), armorDarkMat);
  chestPlate.position.set(0.72, 1.2, 0);
  addInkOutline(chestPlate, 0.03);
  torsoPivot.add(chestPlate);

  const chestBadge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.54), accentMat);
  chestBadge.position.set(0.86, 1.38, 0);
  torsoPivot.add(chestBadge);

  // Dorsal twin stabilizer pods sticking up behind shoulders (iconic silhouette from preview!)
  for (const side of [-1, 1] as const) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.85, 0.42), armorMat);
    pod.position.set(-0.74, 2.1, side * 0.78);
    pod.rotation.z = 0.32;
    pod.rotation.x = side * -0.14;
    addInkOutline(pod, 0.04);
    torsoPivot.add(pod);

    const thruster = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.45, 0.32), jointMat);
    thruster.position.set(-0.92, 1.28, side * 0.72);
    torsoPivot.add(thruster);
  }

  // Sculpted Mecha Head + glowing crimson visor slit
  const headGroup = new THREE.Group();
  headGroup.position.set(0.18, 2.2, 0);
  torsoPivot.add(headGroup);

  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.74), armorMat);
  addInkOutline(helm, 0.036);
  headGroup.add(helm);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.66), visorMat);
  visor.position.set(0.34, 0.04, 0);
  visor.layers.set(1);
  headGroup.add(visor);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.12), armorDarkMat);
  crest.position.set(-0.04, 0.42, 0);
  crest.rotation.z = 0.25;
  addInkOutline(crest, 0.025);
  headGroup.add(crest);

  // RIGHT ARM (+Z side): Heavy Rotary/Pulse Cannon + Concentric Glowing Vermilion Rings!
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.12, 1.52, 1.32);
  torsoPivot.add(rightArmPivot);

  const rPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.84, 0.88), armorMat);
  rPauldron.position.set(0, 0.12, 0.12);
  addInkOutline(rPauldron, 0.042);
  rightArmPivot.add(rPauldron);

  const rCannon = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 0.64), armorDarkMat);
  rCannon.position.set(0.72, -0.35, 0.15);
  addInkOutline(rCannon, 0.038);
  rightArmPivot.add(rCannon);

  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.1, 8), jointMat);
  rBarrel.rotation.z = -Math.PI / 2;
  rBarrel.position.set(1.68, -0.35, 0.15);
  addInkOutline(rBarrel, 0.028);
  rightArmPivot.add(rBarrel);

  const rMuzzleCore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), cannonCoreMat);
  rMuzzleCore.position.set(2.15, -0.35, 0.15);
  rMuzzleCore.layers.set(1);
  rightArmPivot.add(rMuzzleCore);

  // Concentric glowing vermilion targeting rings emitted in front of right-arm cannon!
  const cannonRingsGroup = new THREE.Group();
  cannonRingsGroup.position.set(2.35, -0.35, 0.15);
  cannonRingsGroup.rotation.y = Math.PI / 2;
  rightArmPivot.add(cannonRingsGroup);

  const cannonRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.55, 0.22),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const ringRadii = [0.55, 0.98, 1.48];
  const cannonRings: THREE.Mesh[] = [];
  for (let i = 0; i < ringRadii.length; i++) {
    const r = ringRadii[i];
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 32), cannonRingMat);
    ring.position.z = i * 0.42;
    ring.layers.set(1);
    cannonRingsGroup.add(ring);
    cannonRings.push(ring);
  }

  // LEFT ARM (-Z side): Heavy Rail Laser Gauntlet
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.12, 1.52, -1.32);
  torsoPivot.add(leftArmPivot);

  const lPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.84, 0.88), armorMat);
  lPauldron.position.set(0, 0.12, -0.12);
  addInkOutline(lPauldron, 0.042);
  leftArmPivot.add(lPauldron);

  const lGauntlet = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 0.68), armorMat);
  lGauntlet.position.set(0.65, -0.38, -0.14);
  addInkOutline(lGauntlet, 0.038);
  leftArmPivot.add(lGauntlet);

  const lLaserCore = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.42), laserEmitterCoreMat);
  lLaserCore.position.set(1.42, -0.38, -0.14);
  lLaserCore.layers.set(1);
  leftArmPivot.add(lLaserCore);

  // Boss shadow beneath feet
  const bossShadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 24),
    new THREE.MeshBasicMaterial({
      color: '#080c12',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  bossShadow.rotation.x = -Math.PI / 2;
  bossShadow.position.y = 0.03;
  bossShadow.layers.set(1);
  scene.add(bossShadow);

  // SWEEPING AMBER LASER BEAM (world-space meshes on Layer 1 for crisp Bloom!)
  const laserGroup = new THREE.Group();
  laserGroup.visible = false;
  scene.add(laserGroup);

  const laserCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.9, 2.55, 1.6),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.15, 0.2),
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Unit-length cylinder along +Z, rotated & scaled dynamically from emitter to ground impact point!
  const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  unitCylGeo.rotateX(Math.PI / 2);
  unitCylGeo.translate(0, 0, 0.5);

  const laserCoreBeam = new THREE.Mesh(unitCylGeo, laserCoreMat);
  laserCoreBeam.layers.set(1);
  laserGroup.add(laserCoreBeam);

  const laserOuterBeam = new THREE.Mesh(unitCylGeo, laserOuterMat);
  laserOuterBeam.layers.set(1);
  laserGroup.add(laserOuterBeam);

  // Impact starburst sphere where amber laser strikes concrete or water
  const laserImpactFlare = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 10, 10),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 1.9, 0.6),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  laserImpactFlare.layers.set(1);
  laserGroup.add(laserImpactFlare);

  // Leap Target Reticle (Phase 2 Shockwave Leap telegraph)
  const leapReticleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 0.45, 0.25),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leapReticle = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.05, 32), leapReticleMat);
  leapReticle.rotation.x = -Math.PI / 2;
  leapReticle.layers.set(1);
  leapReticle.visible = false;
  scene.add(leapReticle);

  const originVec = new THREE.Vector3();
  const targetVec = new THREE.Vector3();

  const update = (sim: SimulationState) => {
    const b = sim.boss;
    const floorY = getFloorHeight(b.x, b.z);
    group.position.set(b.x, floorY + b.y, b.z);
    rigRoot.rotation.y = -b.facing;

    // Ground shadow tracks X/Z and shrinks softly while leaping
    const shadowScale = Math.max(0.45, 1 - b.y * 0.06);
    bossShadow.position.set(b.x, floorY + 0.04, b.z);
    bossShadow.scale.set(shadowScale, shadowScale, 1);

    // Expressive mechanical animation per state
    const breathe = Math.sin(sim.time * 2.8) * 0.06;
    const stride =
      Math.hypot(b.vx, b.vz) > 0.4 ? Math.sin(sim.time * 7.5) * 0.35 : 0;

    leftLeg.rotation.z = stride;
    rightLeg.rotation.z = -stride;
    torsoPivot.position.y = 2.25 + breathe;
    torsoPivot.rotation.z = 0;
    torsoPivot.rotation.x = 0;
    rightArmPivot.rotation.z = 0;
    leftArmPivot.rotation.z = 0;

    if (b.state === 'staggered') {
      // Dramatic hunched kneel with drooping arms & sparking core!
      torsoPivot.position.y = 1.55;
      torsoPivot.rotation.z = -0.42;
      leftLeg.rotation.z = 0.45;
      rightLeg.rotation.z = -0.35;
      rightArmPivot.rotation.z = -0.55;
      leftArmPivot.rotation.z = -0.55;
    } else if (b.state === 'defeated') {
      torsoPivot.position.y = 1.15;
      torsoPivot.rotation.z = -0.78;
      rightArmPivot.rotation.z = -0.9;
      leftArmPivot.rotation.z = -0.8;
    } else if (b.state === 'telegraph_leap') {
      const crouch = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      torsoPivot.position.y = 2.25 - crouch * 0.65;
      torsoPivot.rotation.z = -crouch * 0.28;
    } else if (b.state === 'attack_laser' || b.state === 'telegraph_laser') {
      leftArmPivot.rotation.z = -0.25;
      torsoPivot.rotation.x = 0.08;
    } else if (b.state === 'attack_fan' || b.state === 'attack_spiral') {
      // Crisp recoil kick on right cannon arm
      const recoil = Math.sin(sim.time * 26) * 0.12;
      rightArmPivot.rotation.z = 0.14 + recoil;
    }

    // Hit flash & overdrive tint
    const flash = b.hitFlashTimer > 0 ? 0.95 : 0;
    for (const mat of celMaterials) {
      mat.uniforms.uFlash.value = flash;
    }

    // Visor & Phase 2 glowing intensity
    const phaseBoost = b.phase === 2 ? 1.45 : 1.0;
    visorMat.color.setRGB(2.1 * b.visorGlow * phaseBoost, 0.36 * b.visorGlow, 0.2 * b.visorGlow);

    // Right-arm concentric glowing vermilion targeting rings
    if (b.cannonGlow > 0.04) {
      cannonRingsGroup.visible = true;
      cannonRingMat.opacity = Math.min(0.95, b.cannonGlow * 0.95);
      for (let i = 0; i < cannonRings.length; i++) {
        const pulse = 0.88 + 0.18 * Math.sin(sim.time * 16 - i * 1.4);
        const s = pulse * (0.65 + 0.45 * b.cannonGlow);
        cannonRings[i].scale.set(s, s, 1);
      }
    } else {
      cannonRingsGroup.visible = false;
    }

    // Sweeping Amber Laser Beam (telegraph thin line -> full blazing beam)
    if (sim.laser.telegraphing || sim.laser.active) {
      laserGroup.visible = true;
      group.updateMatrixWorld(true);
      lLaserCore.getWorldPosition(originVec);
      const impactY = getFloorHeight(sim.laser.impactX, sim.laser.impactZ) + 0.08;
      targetVec.set(sim.laser.impactX, impactY, sim.laser.impactZ);
      const dist = originVec.distanceTo(targetVec);

      laserCoreBeam.position.copy(originVec);
      laserCoreBeam.lookAt(targetVec);
      laserOuterBeam.position.copy(originVec);
      laserOuterBeam.lookAt(targetVec);

      if (sim.laser.telegraphing) {
        const flicker = 0.55 + 0.45 * Math.sin(sim.time * 32);
        laserCoreBeam.scale.set(0.05, 0.05, dist);
        laserOuterBeam.scale.set(0.14, 0.14, dist);
        laserCoreMat.opacity = 0.7 * flicker;
        laserOuterMat.opacity = 0.28 * flicker;
        laserImpactFlare.visible = false;
      } else {
        const pulse = 0.92 + 0.14 * Math.sin(sim.time * 40);
        laserCoreBeam.scale.set(0.18 * pulse, 0.18 * pulse, dist);
        laserOuterBeam.scale.set(0.46 * pulse, 0.46 * pulse, dist);
        laserCoreMat.opacity = 0.98;
        laserOuterMat.opacity = 0.62;
        laserImpactFlare.visible = true;
        laserImpactFlare.position.copy(targetVec);
        const flareScale = sim.laser.hittingWater ? 1.55 * pulse : 0.95 * pulse;
        laserImpactFlare.scale.setScalar(flareScale);
      }
    } else {
      laserGroup.visible = false;
    }

    // Leap Telegraph Target Reticle
    if (b.state === 'telegraph_leap' || b.state === 'attack_leap_air') {
      leapReticle.visible = true;
      const ly = getFloorHeight(b.leapTargetX, b.leapTargetZ) + 0.08;
      leapReticle.position.set(b.leapTargetX, ly, b.leapTargetZ);
      const pulse = 0.85 + 0.25 * Math.sin(sim.time * 22);
      leapReticle.scale.set(pulse, pulse, 1);
      leapReticleMat.opacity = 0.85;
    } else {
      leapReticle.visible = false;
    }
  };

  return { group, update };
}
