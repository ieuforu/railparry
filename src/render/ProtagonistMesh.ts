import * as THREE from 'three';
import { getFloorHeight } from '../game/arenaLayout';
import type { SimulationState } from '../game/types';
import { addInkOutline, createCelMaterial } from './CelMaterials';

interface ScarfNode {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
}

const PARRY_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Crisp golden geometric magic/tech parry ring matching the 90s anime reference artwork!
const PARRY_RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uPerfect;
  varying vec2 vUv;

  float sdPolygon(vec2 p, float r, float n) {
    float a = atan(p.y, p.x);
    float sector = 6.2831853 / n;
    float halfSec = sector * 0.5;
    float d = cos(floor(0.5 + a / sector) * sector - a) * length(p);
    return abs(d - r);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float expand = 0.65 + 0.35 * smoothstep(0.0, 0.35, uProgress);
    vec2 sp = p / expand;
    float sr = length(sp);

    // Outer & inner concentric razor-thin golden circles (matching 90s anime reference)
    float outerRing = smoothstep(0.018, 0.005, abs(sr - 0.94));
    float midRing = smoothstep(0.014, 0.004, abs(sr - 0.80));
    float innerRing = smoothstep(0.012, 0.003, abs(sr - 0.64));

    // Inscribed twin rotated geometric squares / octagram lattice
    float ang = 0.3927 + uProgress * 0.45;
    mat2 rot1 = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    mat2 rot2 = mat2(cos(-ang + 0.7854), -sin(-ang + 0.7854), sin(-ang + 0.7854), cos(-ang + 0.7854));
    float oct1 = smoothstep(0.013, 0.004, sdPolygon(rot1 * sp, 0.66, 4.0));
    float oct2 = smoothstep(0.013, 0.004, sdPolygon(rot2 * sp, 0.66, 4.0));
    float hex = smoothstep(0.010, 0.003, sdPolygon(sp, 0.74, 8.0));

    float line = clamp(outerRing + midRing * 0.8 + innerRing * 0.6 + (oct1 + oct2) * 0.68 + hex * 0.42, 0.0, 1.0);
    float fade = (1.0 - smoothstep(0.45, 1.0, uProgress)) * smoothstep(0.0, 0.06, uProgress);

    vec3 goldCol = mix(vec3(1.18, 0.98, 0.52), vec3(1.48, 1.30, 0.74), uPerfect);
    float alpha = line * fade * (0.72 + 0.22 * uPerfect);
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(goldCol, alpha);
  }
`;

const SLASH_ARC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Dramatic white-gold anime crescent ink-slash arc
const SLASH_ARC_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uIsParry;
  uniform float uDirection;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.22) discard;

    // Angle centered around +X (forward aim)
    float a = atan(p.y, p.x) * uDirection;
    // Sweep front edge across arc from -2.1 rad to +2.1 rad
    float head = mix(-1.85, 2.15, smoothstep(0.0, 0.55, uProgress));
    float tail = mix(-2.25, 1.75, smoothstep(0.18, 1.0, uProgress));

    if (a > head || a < tail) discard;
    float arcNorm = clamp((a - tail) / max(0.001, head - tail), 0.0, 1.0);

    // Tapered crescent silhouette: razor-sharp 90s OVA ink arc that never obscures protagonist
    float innerEdge = mix(0.88, 0.58, pow(arcNorm, 0.72));
    float outerEdge = mix(0.91, 0.98, pow(arcNorm, 0.45));
    float radialMask = smoothstep(innerEdge - 0.03, innerEdge + 0.04, r) *
                       smoothstep(outerEdge + 0.02, outerEdge - 0.03, r);

    // Crisp bright inner core vs warm amber/gold outer edge
    float core = smoothstep(0.35, 0.92, arcNorm) *
                 smoothstep(innerEdge + 0.04, mix(innerEdge, outerEdge, 0.55), r);

    vec3 outerCol = uIsParry > 0.5 ? vec3(1.26, 0.94, 0.38) : vec3(0.85, 1.12, 1.38);
    vec3 coreCol = uIsParry > 0.5 ? vec3(1.58, 1.50, 1.24) : vec3(1.42, 1.52, 1.65);
    vec3 col = mix(outerCol, coreCol, core);

    float fade = 1.0 - smoothstep(0.5, 1.0, uProgress);
    float alpha = radialMask * fade * smoothstep(0.0, 0.14, arcNorm) * 0.9;
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

export interface ProtagonistRig {
  group: THREE.Group;
  update: (sim: SimulationState, dt: number) => void;
}

export function createProtagonistRig(scene: THREE.Scene): ProtagonistRig {
  const group = new THREE.Group();
  group.name = 'protagonist';

  const coatMat = createCelMaterial({
    baseColor: '#25324a',
    shadowColor: '#111826',
    highlightColor: '#3c5072',
    rimColor: '#98cbe8',
    rimStrength: 0.48,
  });

  const pantsMat = createCelMaterial({
    baseColor: '#1b2333',
    shadowColor: '#0e131d',
    highlightColor: '#2c3950',
    rimStrength: 0.25,
  });

  const hairMat = createCelMaterial({
    baseColor: '#151c28',
    shadowColor: '#0a0d14',
    highlightColor: '#2c3b54',
    rimColor: '#8ab8d8',
    rimStrength: 0.45,
  });

  const skinMat = createCelMaterial({
    baseColor: '#d9c2b2',
    shadowColor: '#92786a',
    highlightColor: '#f2dfd0',
    rimStrength: 0.2,
  });

  const scarfMat = createCelMaterial({
    baseColor: '#d62e3e',
    shadowColor: '#7a1622',
    highlightColor: '#f25260',
    rimColor: '#ff9ca6',
    rimStrength: 0.45,
    side: THREE.DoubleSide,
  });

  const bladeMat = createCelMaterial({
    baseColor: '#dde8f2',
    shadowColor: '#697c90',
    highlightColor: '#ffffff',
    rimColor: '#ffffff',
    rimStrength: 0.7,
    emissiveColor: '#b8dcff',
    emissiveIntensity: 0.35,
  });

  const characterMaterials = [coatMat, pantsMat, hairMat, skinMat, scarfMat];

  // Articulated body root
  const body = new THREE.Group();
  group.add(body);

  // Legs
  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.56, 4, 8), pantsMat);
  leftLeg.position.set(-0.08, 0.42, -0.15);
  addInkOutline(leftLeg, 0.025);
  body.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.56, 4, 8), pantsMat);
  rightLeg.position.set(0.08, 0.42, 0.15);
  addInkOutline(rightLeg, 0.025);
  body.add(rightLeg);

  // Torso (tapered anime trench coat chest)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.66, 8), coatMat);
  torso.position.y = 1.05;
  addInkOutline(torso, 0.028);
  body.add(torso);

  // Flared coat-tails (swept dynamically behind)
  const coatTailBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.66, 0.42), coatMat);
  coatTailBack.position.set(-0.22, 0.68, 0);
  coatTailBack.rotation.z = 0.26;
  addInkOutline(coatTailBack, 0.024);
  body.add(coatTailBack);

  const coatCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.18, 8), scarfMat);
  coatCollar.position.y = 1.42;
  addInkOutline(coatCollar, 0.024);
  body.add(coatCollar);

  // Head + spiky 90s anime hair
  const headGroup = new THREE.Group();
  headGroup.position.set(0.04, 1.62, 0);
  body.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), skinMat);
  addInkOutline(head, 0.024);
  headGroup.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), hairMat);
  hairCap.position.set(-0.03, 0.05, 0);
  addInkOutline(hairCap, 0.022);
  headGroup.add(hairCap);

  // Stylized spiky hair locks
  const spikeOffsets = [
    [-0.14, 0.15, 0, 0.7],
    [-0.18, 0.06, 0.09, 1.0],
    [-0.18, 0.06, -0.09, 1.0],
    [-0.04, 0.22, 0.06, 0.3],
  ] as const;
  for (const [sx, sy, sz, rz] of spikeOffsets) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), hairMat);
    spike.position.set(sx, sy, sz);
    spike.rotation.z = rz;
    headGroup.add(spike);
  }

  // Sword arm + Katana pivot (points along +X when facing = 0)
  const swordArmPivot = new THREE.Group();
  swordArmPivot.position.set(0.08, 1.24, 0.22);
  body.add(swordArmPivot);

  const armMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 4, 6), coatMat);
  armMesh.rotation.z = -Math.PI * 0.48;
  armMesh.position.set(0.24, -0.06, 0);
  addInkOutline(armMesh, 0.022);
  swordArmPivot.add(armMesh);

  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(0.46, -0.06, 0);
  swordArmPivot.add(katanaGroup);

  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 6), hairMat);
  hilt.rotation.z = -Math.PI / 2;
  hilt.position.x = -0.1;
  katanaGroup.add(hilt);

  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 8), scarfMat);
  guard.rotation.z = -Math.PI / 2;
  guard.position.x = 0.08;
  katanaGroup.add(guard);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.055, 0.02), bladeMat);
  blade.position.set(0.84, 0.02, 0);
  blade.rotation.z = 0.06;
  addInkOutline(blade, 0.014);
  katanaGroup.add(blade);

  // Off-hand arm
  const offArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 4, 6), coatMat);
  offArm.position.set(-0.08, 1.12, -0.28);
  offArm.rotation.z = 0.42;
  addInkOutline(offArm, 0.022);
  body.add(offArm);

  // Dynamic Verlet/Spring Flowing Crimson Scarf Ribbon (in world space!)
  const SCARF_NODES = 10;
  const SCARF_SEG_LEN = 0.24;
  const scarfNodes: ScarfNode[] = [];
  for (let i = 0; i < SCARF_NODES; i++) {
    scarfNodes.push({
      x: -5.8 - i * SCARF_SEG_LEN,
      y: 1.4,
      z: 0.4,
      px: -5.8 - i * SCARF_SEG_LEN,
      py: 1.4,
      pz: 0.4,
    });
  }

  const scarfGeo = new THREE.BufferGeometry();
  const scarfPositions = new Float32Array(SCARF_NODES * 2 * 3);
  const scarfNormals = new Float32Array(SCARF_NODES * 2 * 3);
  const scarfUvs = new Float32Array(SCARF_NODES * 2 * 2);
  const scarfIndices: number[] = [];
  for (let i = 0; i < SCARF_NODES - 1; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    scarfIndices.push(a, b, c, b, d, c);
  }
  for (let i = 0; i < SCARF_NODES; i++) {
    const t = i / (SCARF_NODES - 1);
    scarfUvs[i * 4] = t;
    scarfUvs[i * 4 + 1] = 0;
    scarfUvs[i * 4 + 2] = t;
    scarfUvs[i * 4 + 3] = 1;
  }
  scarfGeo.setAttribute('position', new THREE.BufferAttribute(scarfPositions, 3));
  scarfGeo.setAttribute('normal', new THREE.BufferAttribute(scarfNormals, 3));
  scarfGeo.setAttribute('uv', new THREE.BufferAttribute(scarfUvs, 2));
  scarfGeo.setIndex(scarfIndices);

  const scarfMesh = new THREE.Mesh(scarfGeo, scarfMat);
  scarfMesh.frustumCulled = false;
  scene.add(scarfMesh);

  // Subtle ground shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 20),
    new THREE.MeshBasicMaterial({
      color: '#090e14',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  shadowDisc.layers.set(1);
  group.add(shadowDisc);

  // Pooled Golden Geometric Parry Rings (NormalBlending prevents additive whiteout!)
  const parryRingPool: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: PARRY_RING_VERT,
      fragmentShader: PARRY_RING_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uProgress: { value: 1 },
        uPerfect: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 6.3), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.layers.set(1);
    scene.add(mesh);
    parryRingPool.push({ mesh, mat });
  }

  // Pooled White-Gold Crescent Ink-Slash Arcs (NormalBlending keeps crescent sharp & clean)
  const slashPool: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SLASH_ARC_VERT,
      fragmentShader: SLASH_ARC_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uProgress: { value: 1 },
        uIsParry: { value: 0 },
        uDirection: { value: 1 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.6), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.layers.set(1);
    scene.add(mesh);
    slashPool.push({ mesh, mat });
  }

  // Subtle aim direction floor reticle
  const aimChevronGeo = new THREE.RingGeometry(0.18, 0.25, 4);
  const aimReticle = new THREE.Mesh(
    aimChevronGeo,
    new THREE.MeshBasicMaterial({
      color: '#a8dcf0',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  aimReticle.rotation.x = -Math.PI / 2;
  aimReticle.layers.set(1);
  scene.add(aimReticle);

  const update = (sim: SimulationState, dt: number) => {
    const p = sim.player;
    const floorY = getFloorHeight(p.x, p.z);
    group.position.set(p.x, floorY, p.z);
    // Rotate body to face aim angle (model faces +X when rotation.y = 0, so rotation.y = -facing)
    body.rotation.y = -p.facing;

    const speed = Math.hypot(p.vx, p.vz);
    const runCycle = sim.time * 13.5;

    // Dynamic posture: combat lunge, dash lean, parry stance, run stride
    if (p.dashTimer > 0) {
      body.position.y = 0.06;
      body.rotation.z = -0.35;
      coatTailBack.rotation.z = 0.72;
    } else if (p.parryActiveTimer > 0) {
      body.position.y = -0.06;
      body.rotation.z = -0.14;
      coatTailBack.rotation.z = 0.42;
      swordArmPivot.rotation.y = 0.55;
      swordArmPivot.rotation.z = 0.32;
    } else if (p.slashTimer > 0) {
      const swingT = 1 - p.slashTimer / 0.2;
      const dir = p.slashComboStep === 2 ? -1 : 1;
      body.position.y = -0.05;
      body.rotation.z = -0.18;
      swordArmPivot.rotation.y = dir * (-1.35 + swingT * 2.85);
      swordArmPivot.rotation.z = -0.1;
    } else {
      body.position.y = speed > 0.6 ? Math.abs(Math.sin(runCycle)) * 0.08 : Math.sin(sim.time * 3.2) * 0.025;
      body.rotation.z = speed > 0.6 ? -0.16 : -0.06;
      coatTailBack.rotation.z = 0.24 + Math.min(0.45, speed * 0.045) + Math.sin(sim.time * 6) * 0.04;
      swordArmPivot.rotation.y = -0.35 + Math.sin(sim.time * 3.2) * 0.04;
      swordArmPivot.rotation.z = 0.08;
    }

    // Leg stride
    const stride = speed > 0.6 ? Math.sin(runCycle) * 0.55 : 0;
    leftLeg.rotation.z = stride;
    rightLeg.rotation.z = -stride;

    // Keep dark-navy coat & crimson scarf crisp even during parry freeze-frame
    const flash = p.hitFlashTimer > 0 ? 0.72 : p.parrySuccessFlash > 0 ? 0.16 : 0.0;
    for (const mat of characterMaterials) {
      mat.uniforms.uFlash.value = flash;
    }
    bladeMat.uniforms.uEmissiveIntensity.value =
      p.parryActiveTimer > 0 || p.parrySuccessFlash > 0 ? 1.15 : 0.25;

    // Update Verlet/spring crimson scarf in world space
    const anchorX = p.x - Math.cos(p.facing) * 0.14;
    const anchorY = floorY + 1.44 + body.position.y;
    const anchorZ = p.z - Math.sin(p.facing) * 0.14;

    const root = scarfNodes[0];
    // Reset scarf if player teleported (e.g. instant rematch!)
    if (Math.hypot(root.x - anchorX, root.z - anchorZ) > 3.5) {
      for (let i = 0; i < SCARF_NODES; i++) {
        const n = scarfNodes[i];
        n.x = anchorX - Math.cos(p.facing) * i * SCARF_SEG_LEN;
        n.y = anchorY;
        n.z = anchorZ - Math.sin(p.facing) * i * SCARF_SEG_LEN;
        n.px = n.x;
        n.py = n.y;
        n.pz = n.z;
      }
    }

    root.x = anchorX;
    root.y = anchorY;
    root.z = anchorZ;

    const stepDt = Math.min(0.033, Math.max(0.004, dt));
    // Diagonal rainy breeze blowing down-left (-X, +Z) + back-draft opposite facing
    const windX = -3.8 - Math.cos(p.facing) * 2.4 + Math.sin(sim.time * 5.3) * 1.4;
    const windZ = 1.6 - Math.sin(p.facing) * 2.4 + Math.cos(sim.time * 4.7) * 1.3;

    for (let i = 1; i < SCARF_NODES; i++) {
      const n = scarfNodes[i];
      const vx = (n.x - n.px) * 0.86;
      const vy = (n.y - n.py) * 0.86;
      const vz = (n.z - n.pz) * 0.86;
      n.px = n.x;
      n.py = n.y;
      n.pz = n.z;

      const wave = Math.sin(sim.time * 10.5 - i * 0.72) * 0.9;
      n.x += vx + windX * stepDt * stepDt * 8.0;
      n.y += vy + (-1.2 + wave * 1.8) * stepDt * stepDt * 4.5;
      n.z += vz + (windZ + wave * 1.2) * stepDt * stepDt * 8.0;
    }

    // Distance constraints (3 crisp iterations)
    for (let iter = 0; iter < 3; iter++) {
      scarfNodes[0].x = anchorX;
      scarfNodes[0].y = anchorY;
      scarfNodes[0].z = anchorZ;
      for (let i = 1; i < SCARF_NODES; i++) {
        const a = scarfNodes[i - 1];
        const b = scarfNodes[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (dist - SCARF_SEG_LEN) / dist;
        b.x -= dx * diff;
        b.y = Math.max(floorY + 0.32, b.y - dy * diff);
        b.z -= dz * diff;
      }
    }

    // Rebuild dynamic tapered ribbon vertices
    for (let i = 0; i < SCARF_NODES; i++) {
      const n = scarfNodes[i];
      const t = i / (SCARF_NODES - 1);
      const halfWidth = 0.14 * (1 - t * 0.45) + Math.sin(t * Math.PI) * 0.05;
      const idx = i * 6;
      scarfPositions[idx] = n.x;
      scarfPositions[idx + 1] = n.y + halfWidth;
      scarfPositions[idx + 2] = n.z;
      scarfPositions[idx + 3] = n.x;
      scarfPositions[idx + 4] = n.y - halfWidth;
      scarfPositions[idx + 5] = n.z;

      scarfNormals[idx] = 0;
      scarfNormals[idx + 1] = 0.85;
      scarfNormals[idx + 2] = 0.52;
      scarfNormals[idx + 3] = 0;
      scarfNormals[idx + 4] = 0.85;
      scarfNormals[idx + 5] = 0.52;
    }
    scarfGeo.attributes.position.needsUpdate = true;
    scarfGeo.attributes.normal.needsUpdate = true;

    // Update Golden Geometric Parry Rings
    for (let i = 0; i < parryRingPool.length; i++) {
      const slot = parryRingPool[i];
      const fx = sim.parryRings[i];
      if (fx) {
        slot.mesh.visible = true;
        const fy = getFloorHeight(fx.x, fx.z);
        slot.mesh.position.set(fx.x, fy + 0.08, fx.z);
        slot.mat.uniforms.uProgress.value = Math.min(1, fx.age / fx.duration);
        slot.mat.uniforms.uPerfect.value = fx.perfect ? 1.0 : 0.0;
      } else {
        slot.mesh.visible = false;
      }
    }

    // Update White-Gold Crescent Ink-Slash Arcs
    for (let i = 0; i < slashPool.length; i++) {
      const slot = slashPool[i];
      const fx = sim.slashes[i];
      if (fx) {
        slot.mesh.visible = true;
        const fy = getFloorHeight(fx.x, fx.z);
        slot.mesh.position.set(fx.x, fy + 1.05, fx.z);
        slot.mesh.rotation.set(-Math.PI / 2, 0, -fx.angle);
        const s = fx.radius / 3.85;
        slot.mesh.scale.set(s, s, 1);
        slot.mat.uniforms.uProgress.value = Math.min(1, fx.age / fx.duration);
        slot.mat.uniforms.uIsParry.value = fx.isParryArc ? 1.0 : 0.0;
        slot.mat.uniforms.uDirection.value = fx.comboStep === 1 ? -1.0 : 1.0;
      } else {
        slot.mesh.visible = false;
      }
    }

    // Aim chevron gently indicates facing vector
    aimReticle.visible = sim.mode === 'playing';
    aimReticle.position.set(
      p.x + Math.cos(p.facing) * 2.15,
      floorY + 0.06,
      p.z + Math.sin(p.facing) * 2.15,
    );
    aimReticle.rotation.z = -p.facing + Math.PI * 0.25;
  };

  return { group, update };
}
