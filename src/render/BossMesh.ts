import * as THREE from 'three';
import { getFloorHeight } from '../game/arenaLayout';
import type { SimulationState } from '../game/types';
import { addInkOutline, createCelMaterial, createMechaArmorTexture } from './CelMaterials';

export interface BossRig {
  group: THREE.Group;
  update: (sim: SimulationState) => void;
}

/**
 * Builds the towering 90s anime biomechanical Boss "03 // RAIL WARDEN"
 * with sculpted angular mecha armor, hand-inked panel seams, twin dorsal
 * thruster fins, right-arm pulse cannon with concentric vermilion targeting rings,
 * and left-arm focused sweeping amber laser!
 */
export function createBossRig(scene: THREE.Scene): BossRig {
  const group = new THREE.Group();
  group.name = 'rail_warden_boss';

  const armorTex = createMechaArmorTexture();

  const armorMat = createCelMaterial({
    baseColor: '#768696',
    shadowColor: '#364352',
    highlightColor: '#9eb2c4',
    rimColor: '#b8dcf4',
    rimStrength: 0.48,
    map: armorTex,
  });

  const armorDarkMat = createCelMaterial({
    baseColor: '#485564',
    shadowColor: '#212a36',
    highlightColor: '#68798c',
    rimColor: '#96bdd8',
    rimStrength: 0.35,
  });

  const jointMat = createCelMaterial({
    baseColor: '#28313d',
    shadowColor: '#131820',
    highlightColor: '#3e4b5c',
    rimStrength: 0.22,
  });

  const accentMat = createCelMaterial({
    baseColor: '#c48632',
    shadowColor: '#6b4518',
    highlightColor: '#ebb152',
    rimStrength: 0.32,
  });

  const visorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.75, 0.38, 0.2),
  });

  const cannonCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.75, 0.58, 0.2),
  });

  const laserEmitterCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.8, 1.35, 0.38),
  });

  const celMaterials = [armorMat, armorDarkMat, jointMat, accentMat];

  // Root articulated body (faces +X locally when rotation.y = 0)
  const rigRoot = new THREE.Group();
  group.add(rigRoot);

  // Pelvis / Armored Hip Skirt Chassis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 1.24), armorDarkMat);
  pelvis.position.y = 1.98;
  addInkOutline(pelvis, 0.04);
  rigRoot.add(pelvis);

  // Angled mecha hip armor skirts (front + side plates for crisp Gundam/Patlabor silhouette)
  const frontCrotch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.68, 0.48), armorMat);
  frontCrotch.position.set(0.46, 1.86, 0);
  frontCrotch.rotation.z = -0.18;
  addInkOutline(frontCrotch, 0.032);
  rigRoot.add(frontCrotch);

  for (const side of [-1, 1] as const) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.62, 0.22), armorMat);
    skirt.position.set(0.06, 1.78, side * 0.78);
    skirt.rotation.x = side * 0.24;
    addInkOutline(skirt, 0.03);
    rigRoot.add(skirt);
  }

  // Articulated heavy mecha legs with angular thigh armor, knee guards & split feet
  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(0, 1.82, side * 0.64);

    const hipJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.44, 8), jointMat);
    hipJoint.rotation.x = Math.PI / 2;
    hipPivot.add(hipJoint);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.96, 0.52), armorMat);
    thigh.position.set(0.1, -0.44, 0);
    thigh.rotation.z = -0.18;
    addInkOutline(thigh, 0.036);
    hipPivot.add(thigh);

    const kneeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.46), armorDarkMat);
    kneeGuard.position.set(0.32, -0.9, 0);
    kneeGuard.rotation.z = -0.28;
    addInkOutline(kneeGuard, 0.032);
    hipPivot.add(kneeGuard);

    // Tapered angular shin greave
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 1.04, 6), armorMat);
    shin.position.set(-0.04, -1.36, 0);
    shin.rotation.y = Math.PI / 6;
    shin.rotation.z = 0.12;
    addInkOutline(shin, 0.038);
    hipPivot.add(shin);

    // Armored calf thruster vent
    const calf = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.36), armorDarkMat);
    calf.position.set(-0.34, -1.28, 0);
    calf.rotation.z = 0.22;
    hipPivot.add(calf);

    // Mechanical foot + armored toe wedge
    const footBase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.64), armorDarkMat);
    footBase.position.set(0.12, -1.78, 0);
    addInkOutline(footBase, 0.032);
    hipPivot.add(footBase);

    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.2, 0.54), armorMat);
    toe.position.set(0.56, -1.8, 0);
    toe.rotation.z = -0.14;
    addInkOutline(toe, 0.028);
    hipPivot.add(toe);

    rigRoot.add(hipPivot);
    return hipPivot;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Upper torso assembly (pivots during stagger kneel & laser sweep!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 2.24;
  rigRoot.add(torsoPivot);

  // Segmented mechanical abdomen
  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.46, 0.58, 8), jointMat);
  abdomen.position.y = 0.26;
  addInkOutline(abdomen, 0.032);
  torsoPivot.add(abdomen);

  const abPlate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.38, 0.86), armorDarkMat);
  abPlate.position.set(0.28, 0.3, 0);
  addInkOutline(abPlate, 0.028);
  torsoPivot.add(abPlate);

  // Sculpted angular mecha chest hull + sloped pectoral plates
  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.32, 1.88), armorMat);
  chestCore.position.set(0.06, 1.12, 0);
  addInkOutline(chestCore, 0.044);
  torsoPivot.add(chestCore);

  // Sloped upper collar & dual angled chest armor blocks
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.32, 1.32), armorDarkMat);
  collar.position.set(0.04, 1.86, 0);
  addInkOutline(collar, 0.032);
  torsoPivot.add(collar);

  for (const side of [-1, 1] as const) {
    const pec = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 0.72), armorMat);
    pec.position.set(0.62, 1.24, side * 0.52);
    pec.rotation.z = -0.16;
    pec.rotation.y = side * -0.14;
    addInkOutline(pec, 0.03);
    torsoPivot.add(pec);

    const chestVent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.44), accentMat);
    chestVent.position.set(0.84, 1.16, side * 0.52);
    torsoPivot.add(chestVent);
  }

  // Central sternum reactor block
  const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 0.42), armorDarkMat);
  sternum.position.set(0.68, 1.18, 0);
  sternum.rotation.z = -0.1;
  addInkOutline(sternum, 0.028);
  torsoPivot.add(sternum);

  // Dorsal backpack + twin tapered angled stabilizer pods (signature reference silhouette!)
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.15, 1.38), armorDarkMat);
  backpack.position.set(-0.74, 1.22, 0);
  addInkOutline(backpack, 0.038);
  torsoPivot.add(backpack);

  for (const side of [-1, 1] as const) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.92, 0.34), armorMat);
    pod.position.set(-0.88, 2.18, side * 0.72);
    pod.rotation.z = 0.36;
    pod.rotation.x = side * -0.16;
    addInkOutline(pod, 0.036);
    torsoPivot.add(pod);

    const podFin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 0.16), armorDarkMat);
    podFin.position.set(-1.12, 3.05, side * 0.84);
    podFin.rotation.z = 0.48;
    torsoPivot.add(podFin);
  }

  // Sculpted Mecha Head + glowing crimson horizontal visor slit + twin sensor crests
  const headGroup = new THREE.Group();
  headGroup.position.set(0.16, 2.26, 0);
  torsoPivot.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.26, 8), jointMat);
  neck.position.y = -0.26;
  headGroup.add(neck);

  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.68), armorMat);
  addInkOutline(helm, 0.034);
  headGroup.add(helm);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.72), armorDarkMat);
  brow.position.set(0.28, 0.18, 0);
  brow.rotation.z = -0.2;
  headGroup.add(brow);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.6), visorMat);
  visor.position.set(0.32, 0.02, 0);
  visor.layers.set(1);
  headGroup.add(visor);

  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.48), armorDarkMat);
  chin.position.set(0.24, -0.18, 0);
  headGroup.add(chin);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.12), armorDarkMat);
  crest.position.set(-0.04, 0.4, 0);
  crest.rotation.z = 0.22;
  addInkOutline(crest, 0.024);
  headGroup.add(crest);

  // RIGHT ARM (+Z side): Sloped Angular Shoulder Pauldron + Heavy Rotary Pulse Cannon!
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.08, 1.54, 1.32);
  torsoPivot.add(rightArmPivot);

  const rPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.76, 0.86), armorMat);
  rPauldron.position.set(0, 0.16, 0.14);
  rPauldron.rotation.x = 0.22;
  addInkOutline(rPauldron, 0.04);
  rightArmPivot.add(rPauldron);

  const rPauldronCap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.68), accentMat);
  rPauldronCap.position.set(0, 0.54, 0.08);
  rPauldronCap.rotation.x = 0.22;
  rightArmPivot.add(rPauldronCap);

  const rUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 8), jointMat);
  rUpperArm.position.set(0.08, -0.22, 0.15);
  rightArmPivot.add(rUpperArm);

  const rCannon = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.58, 0.6), armorDarkMat);
  rCannon.position.set(0.76, -0.38, 0.15);
  addInkOutline(rCannon, 0.036);
  rightArmPivot.add(rCannon);

  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.06, 8), jointMat);
  rBarrel.rotation.z = -Math.PI / 2;
  rBarrel.position.set(1.7, -0.38, 0.15);
  addInkOutline(rBarrel, 0.026);
  rightArmPivot.add(rBarrel);

  const rMuzzleCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), cannonCoreMat);
  rMuzzleCore.position.set(2.15, -0.38, 0.15);
  rMuzzleCore.layers.set(1);
  rightArmPivot.add(rMuzzleCore);

  // Concentric glowing vermilion targeting rings emitted in front of right-arm cannon
  const cannonRingsGroup = new THREE.Group();
  cannonRingsGroup.position.set(2.32, -0.38, 0.15);
  cannonRingsGroup.rotation.y = Math.PI / 2;
  rightArmPivot.add(cannonRingsGroup);

  const cannonRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 0.42, 0.18),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const ringRadii = [0.52, 0.94, 1.42];
  const cannonRings: THREE.Mesh[] = [];
  for (let i = 0; i < ringRadii.length; i++) {
    const r = ringRadii[i];
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.055, r, 32), cannonRingMat);
    ring.position.z = i * 0.4;
    ring.layers.set(1);
    cannonRingsGroup.add(ring);
    cannonRings.push(ring);
  }

  // LEFT ARM (-Z side): Sloped Shoulder Pauldron + Heavy Rail Laser Gauntlet
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.08, 1.54, -1.32);
  torsoPivot.add(leftArmPivot);

  const lPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.76, 0.86), armorMat);
  lPauldron.position.set(0, 0.16, -0.14);
  lPauldron.rotation.x = -0.22;
  addInkOutline(lPauldron, 0.04);
  leftArmPivot.add(lPauldron);

  const lUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 8), jointMat);
  lUpperArm.position.set(0.08, -0.22, -0.15);
  leftArmPivot.add(lUpperArm);

  const lGauntlet = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.62, 0.62), armorMat);
  lGauntlet.position.set(0.68, -0.4, -0.15);
  addInkOutline(lGauntlet, 0.036);
  leftArmPivot.add(lGauntlet);

  const lLaserCore = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.34), laserEmitterCoreMat);
  lLaserCore.position.set(1.42, -0.4, -0.15);
  lLaserCore.layers.set(1);
  leftArmPivot.add(lLaserCore);

  // Boss ground shadow
  const bossShadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.85, 24),
    new THREE.MeshBasicMaterial({
      color: '#090e14',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  bossShadow.rotation.x = -Math.PI / 2;
  bossShadow.position.y = 0.03;
  bossShadow.layers.set(1);
  scene.add(bossShadow);

  // FOCUSED SWEEPING AMBER LASER BEAM (razor-sharp core + tight translucent amber aura)
  const laserGroup = new THREE.Group();
  laserGroup.visible = false;
  scene.add(laserGroup);

  const laserCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.68, 1.48, 0.95),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const laserOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.52, 0.78, 0.18),
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  unitCylGeo.rotateX(Math.PI / 2);
  unitCylGeo.translate(0, 0, 0.5);

  const laserCoreBeam = new THREE.Mesh(unitCylGeo, laserCoreMat);
  laserCoreBeam.layers.set(1);
  laserGroup.add(laserCoreBeam);

  const laserOuterBeam = new THREE.Mesh(unitCylGeo, laserOuterMat);
  laserOuterBeam.layers.set(1);
  laserGroup.add(laserOuterBeam);

  // Compact focused impact starburst where laser strikes deck or water
  const laserImpactFlare = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.7, 1.25, 0.42),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  laserImpactFlare.layers.set(1);
  laserGroup.add(laserImpactFlare);

  // Leap Target Reticle (Phase 2 Shockwave Leap telegraph)
  const leapReticleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 0.36, 0.2),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leapReticle = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.98, 32), leapReticleMat);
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

    const shadowScale = Math.max(0.45, 1 - b.y * 0.06);
    bossShadow.position.set(b.x, floorY + 0.04, b.z);
    bossShadow.scale.set(shadowScale, shadowScale, 1);

    const breathe = Math.sin(sim.time * 2.8) * 0.05;
    const stride =
      Math.hypot(b.vx, b.vz) > 0.4 ? Math.sin(sim.time * 7.5) * 0.35 : 0;

    leftLeg.rotation.z = stride;
    rightLeg.rotation.z = -stride;
    torsoPivot.position.y = 2.24 + breathe;
    torsoPivot.rotation.z = 0;
    torsoPivot.rotation.x = 0;
    rightArmPivot.rotation.z = 0;
    leftArmPivot.rotation.z = 0;

    if (b.state === 'staggered') {
      torsoPivot.position.y = 1.54;
      torsoPivot.rotation.z = -0.42;
      leftLeg.rotation.z = 0.45;
      rightLeg.rotation.z = -0.35;
      rightArmPivot.rotation.z = -0.55;
      leftArmPivot.rotation.z = -0.55;
    } else if (b.state === 'defeated') {
      torsoPivot.position.y = 1.14;
      torsoPivot.rotation.z = -0.78;
      rightArmPivot.rotation.z = -0.9;
      leftArmPivot.rotation.z = -0.8;
    } else if (b.state === 'telegraph_leap') {
      const crouch = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      torsoPivot.position.y = 2.24 - crouch * 0.65;
      torsoPivot.rotation.z = -crouch * 0.28;
    } else if (b.state === 'attack_laser' || b.state === 'telegraph_laser') {
      leftArmPivot.rotation.z = -0.25;
      torsoPivot.rotation.x = 0.08;
    } else if (b.state === 'attack_fan' || b.state === 'attack_spiral') {
      const recoil = Math.sin(sim.time * 26) * 0.12;
      rightArmPivot.rotation.z = 0.14 + recoil;
    }

    const flash = b.hitFlashTimer > 0 ? 0.62 : 0;
    for (const mat of celMaterials) {
      mat.uniforms.uFlash.value = flash;
    }

    const phaseBoost = b.phase === 2 ? 1.25 : 1.0;
    visorMat.color.setRGB(1.65 * b.visorGlow * phaseBoost, 0.32 * b.visorGlow, 0.18 * b.visorGlow);

    if (b.cannonGlow > 0.04) {
      cannonRingsGroup.visible = true;
      cannonRingMat.opacity = Math.min(0.88, b.cannonGlow * 0.88);
      for (let i = 0; i < cannonRings.length; i++) {
        const pulse = 0.9 + 0.14 * Math.sin(sim.time * 16 - i * 1.4);
        const s = pulse * (0.65 + 0.42 * b.cannonGlow);
        cannonRings[i].scale.set(s, s, 1);
      }
    } else {
      cannonRingsGroup.visible = false;
    }

    // Sweeping Amber Laser Beam (thin telegraph sightline -> crisp focused amber beam)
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
        const flicker = 0.55 + 0.45 * Math.sin(sim.time * 30);
        laserCoreBeam.scale.set(0.028, 0.028, dist);
        laserOuterBeam.scale.set(0.07, 0.07, dist);
        laserCoreMat.opacity = 0.68 * flicker;
        laserOuterMat.opacity = 0.26 * flicker;
        laserImpactFlare.visible = false;
      } else {
        const pulse = 0.94 + 0.1 * Math.sin(sim.time * 38);
        laserCoreBeam.scale.set(0.068 * pulse, 0.068 * pulse, dist);
        laserOuterBeam.scale.set(0.17 * pulse, 0.17 * pulse, dist);
        laserCoreMat.opacity = 0.96;
        laserOuterMat.opacity = 0.48;
        laserImpactFlare.visible = true;
        laserImpactFlare.position.copy(targetVec);
        const flareScale = sim.laser.hittingWater ? 1.15 * pulse : 0.8 * pulse;
        laserImpactFlare.scale.setScalar(flareScale);
      }
    } else {
      laserGroup.visible = false;
    }

    if (b.state === 'telegraph_leap' || b.state === 'attack_leap_air') {
      leapReticle.visible = true;
      const ly = getFloorHeight(b.leapTargetX, b.leapTargetZ) + 0.08;
      leapReticle.position.set(b.leapTargetX, ly, b.leapTargetZ);
      const pulse = 0.88 + 0.2 * Math.sin(sim.time * 22);
      leapReticle.scale.set(pulse, pulse, 1);
      leapReticleMat.opacity = 0.8;
    } else {
      leapReticle.visible = false;
    }
  };

  return { group, update };
}
