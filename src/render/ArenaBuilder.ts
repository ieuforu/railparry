import * as THREE from 'three';
import { ARENA_BOUNDS, ARENA_PILLARS } from '../game/arenaLayout';
import type { SimulationState } from '../game/types';
import {
  addInkOutline,
  createCelMaterial,
  createConcreteDeckTexture,
  createHazardStripeTexture,
  createPillarCrackTexture,
} from './CelMaterials';

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaterLive;
  uniform vec2 uLaserImpact;
  uniform float uLaserActive;
  uniform vec2 uPlayerPos;
  uniform float uPlayerInWater;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Organic, sparse raindrop ripple rings (jittered positions, ~22% active per cell -> no polka-dot grid!)
  float rainRipples(vec2 wp, float t) {
    vec2 scaled = wp * 0.38;
    vec2 cell = floor(scaled);
    vec2 local = fract(scaled);
    float s1 = hash(cell);
    if (s1 < 0.74) return 0.0;
    float s2 = hash(cell + vec2(17.3, 41.7));
    float s3 = hash(cell + vec2(91.1, 13.9));
    vec2 center = vec2(0.24 + s2 * 0.52, 0.24 + s3 * 0.52);
    float phase = fract(t * (0.48 + s2 * 0.36) + s1 * 6.28);
    float dist = length(local - center);
    float ring = abs(dist - phase * 0.26);
    float fade = (1.0 - phase) * smoothstep(0.0, 0.12, phase);
    return smoothstep(0.016, 0.004, ring) * fade;
  }

  void main() {
    vec2 wp = vWorldPos.xz;
    float absZ = abs(wp.y);

    // Base cel-shaded deep rainy water channel tones (kept well under bloom threshold 1.08)
    vec3 deepWater = vec3(0.12, 0.22, 0.30);
    vec3 midWater = vec3(0.19, 0.33, 0.44);
    vec3 skyReflect = vec3(0.42, 0.63, 0.76);
    vec3 edgeHighlight = vec3(0.62, 0.80, 0.89);

    // Distance to concrete shoreline edges (deck curb at |z|=4.85 and outer curb at |z|=9.2)
    float edgeDist = min(abs(absZ - 4.85), abs(absZ - 9.2));
    float flowWave = noise(vec2(wp.x * 0.42 + uTime * 0.16, wp.y * 0.65 - uTime * 0.11));
    float reflectBand = noise(vec2(wp.x * 0.20 - uTime * 0.07, wp.y * 0.82));

    // Stepped 90s anime reflection puddles (hard cel boundaries)
    vec3 col = deepWater;
    float midMask = step(0.38, flowWave * 0.62 + (1.0 - clamp(edgeDist * 0.45, 0.0, 1.0)) * 0.52);
    col = mix(col, midWater, midMask);

    float skyMask = step(0.64, reflectBand * 0.68 + (1.0 - clamp(edgeDist * 0.55, 0.0, 1.0)) * 0.46);
    col = mix(col, skyReflect, skyMask * 0.78);

    // Crisp shoreline meniscus highlight
    float foam = smoothstep(0.28, 0.05, edgeDist + (flowWave - 0.5) * 0.18);
    col = mix(col, edgeHighlight, foam * 0.45);

    // Subtle organic raindrop ripples
    float ripples = rainRipples(wp, uTime) + rainRipples(wp + vec2(4.9, 2.7), uTime * 0.82 + 2.1);
    col += vec3(0.38, 0.60, 0.72) * clamp(ripples, 0.0, 1.0) * 0.28;

    // Player footstep ripple when wading in water
    if (uPlayerInWater > 0.5) {
      float pd = length(wp - uPlayerPos);
      float pRing = smoothstep(0.09, 0.015, abs(pd - fract(uTime * 1.4) * 1.2));
      col += vec3(0.55, 0.78, 0.88) * pRing * 0.42;
    }

    // LIVE ELECTRIFICATION ARCS (OP: WATER IS LIVE!):
    // Keep water surface dark slate-teal with thin, jagged amber & cyan lightning arcs!
    if (uWaterLive > 0.01) {
      float live = clamp(uWaterLive, 0.0, 1.0);
      // Localized storm patches so arcs snake sporadically instead of washing out the whole channel
      float patchMask = smoothstep(0.36, 0.68, noise(vec2(wp.x * 0.28 + uTime * 0.9, wp.y * 0.45)));
      float warp = noise(vec2(wp.x * 1.4, wp.y * 1.4 - uTime * 3.5)) * 0.32;
      float arcN1 = abs(noise(vec2(wp.x * 1.05 + warp + uTime * 4.2, wp.y * 1.55 - uTime * 2.8)) - 0.5);
      float arcN2 = abs(noise(vec2(wp.x * 1.9 - warp - uTime * 6.0, wp.y * 2.1 + uTime * 3.4)) - 0.5);

      float goldBolt = smoothstep(0.022, 0.004, arcN1) * patchMask;
      float cyanBolt = smoothstep(0.018, 0.003, arcN2) * (0.45 + 0.55 * patchMask);

      // Subtle cool electric tint stays strictly below bloom threshold (<= 0.65)
      col = mix(col, col + vec3(0.05, 0.14, 0.22), live * 0.65);
      // Razor-thin glowing electric veins (gold & cyan arcs)
      col += vec3(1.22, 0.92, 0.28) * goldBolt * live;
      col += vec3(0.45, 1.15, 1.32) * cyanBolt * live * 0.9;
    }

    // Tight localized amber laser impact starburst & ripple on water surface
    if (uLaserActive > 0.5) {
      float ld = length(wp - uLaserImpact);
      float impactGlow = exp(-ld * 1.35);
      col += vec3(1.35, 0.92, 0.28) * impactGlow * 0.85;
      float ring = smoothstep(0.09, 0.015, abs(ld - fract(uTime * 3.0) * 2.1));
      col += vec3(1.25, 1.02, 0.45) * ring * 0.65;
    }

    gl_FragColor = vec4(col, 0.96);
  }
`;

export interface ArenaBuildResult {
  group: THREE.Group;
  update: (sim: SimulationState) => void;
}

export function buildArena(): ArenaBuildResult {
  const group = new THREE.Group();
  group.name = 'arena';

  const concreteTex = createConcreteDeckTexture();
  const hazardTex = createHazardStripeTexture();
  const pillarTex = createPillarCrackTexture();

  const deckMat = createCelMaterial({
    baseColor: '#5c6d7f',
    shadowColor: '#364354',
    highlightColor: '#76899c',
    rimColor: '#98c0da',
    rimStrength: 0.18,
    map: concreteTex,
  });

  const darkConcreteMat = createCelMaterial({
    baseColor: '#435162',
    shadowColor: '#25303d',
    highlightColor: '#5a6b7e',
    rimStrength: 0.14,
  });

  const pillarMat = createCelMaterial({
    baseColor: '#667788',
    shadowColor: '#3a4858',
    highlightColor: '#8497aa',
    rimColor: '#a6cae0',
    rimStrength: 0.28,
    map: pillarTex,
  });

  const hazardMat = createCelMaterial({
    baseColor: '#d4d4d4',
    shadowColor: '#767c86',
    highlightColor: '#efefef',
    rimStrength: 0.1,
    map: hazardTex,
  });

  const railSteelMat = createCelMaterial({
    baseColor: '#768596',
    shadowColor: '#303b48',
    highlightColor: '#b0c5d8',
    rimColor: '#c8e2f4',
    rimStrength: 0.45,
  });

  const sleeperMat = createCelMaterial({
    baseColor: '#39414d',
    shadowColor: '#20262f',
    highlightColor: '#505a68',
    rimStrength: 0.1,
  });

  const ballastMat = createCelMaterial({
    baseColor: '#2b3441',
    shadowColor: '#1a212b',
    highlightColor: '#3b4656',
    rimStrength: 0.06,
  });

  // 1. Sub-floor concrete basin under the whole aqueduct
  const basinGeo = new THREE.BoxGeometry(76, 1.0, 44);
  const basin = new THREE.Mesh(basinGeo, ballastMat);
  basin.position.set(0, -1.05, 0);
  group.add(basin);

  // 2. Central Cracked Concrete Platform running continuously down the aqueduct corridor
  const deckShape = new THREE.Shape();
  // Shape coordinates are in (x, y) mapped to world (x, -z) when rotated -PI/2 around X
  // So shapeY = -worldZ!
  const halfLen = 30.0;
  const deckZ = ARENA_BOUNDS.deckHalfZ;
  deckShape.moveTo(-halfLen, deckZ);
  deckShape.lineTo(halfLen, deckZ);
  deckShape.lineTo(halfLen, -deckZ);
  // Broken fractured notch along +Z (shapeY = -deckZ) between x=7.5 and x=1.1
  deckShape.lineTo(7.5, -deckZ);
  deckShape.lineTo(6.4, -3.95);
  deckShape.lineTo(4.7, -3.55);
  deckShape.lineTo(3.1, -3.9);
  deckShape.lineTo(2.0, -4.45);
  deckShape.lineTo(1.1, -deckZ);
  deckShape.lineTo(-halfLen, -deckZ);
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.07,
    bevelSegments: 1,
  });
  deckGeo.rotateX(-Math.PI / 2);
  // Re-map top UVs cleanly in world units so concrete slabs don't stretch
  const posAttr = deckGeo.attributes.position;
  const uvAttr = deckGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    uvAttr.setXY(i, (px + halfLen) / 14, (pz + deckZ) / (deckZ * 2));
  }
  uvAttr.needsUpdate = true;

  const centralDeck = new THREE.Mesh(deckGeo, deckMat);
  // 0.52 extrude depth + 0.06 top bevel = 0.58 so top concrete face sits flush at y = 0.0
  centralDeck.position.y = -0.58;
  group.add(centralDeck);

  // Broken concrete chunks sitting half-submerged in the +Z fracture puddle (matching preview!)
  const debrisChunks = [
    { x: 4.5, z: 4.65, sx: 1.5, sy: 0.22, sz: 0.9, ry: 0.24 },
    { x: 2.7, z: 4.85, sx: 0.95, sy: 0.18, sz: 0.72, ry: -0.4 },
    { x: -1.8, z: -5.3, sx: 1.2, sy: 0.16, sz: 0.65, ry: 0.18 },
  ];
  for (const ch of debrisChunks) {
    const chunk = new THREE.Mesh(new THREE.BoxGeometry(ch.sx, ch.sy, ch.sz), darkConcreteMat);
    chunk.position.set(ch.x, -0.22, ch.z);
    chunk.rotation.y = ch.ry;
    addInkOutline(chunk, 0.025);
    group.add(chunk);
  }

  // 3. Recessed Reflective Water Channels (custom cel water shader with ripples + electrification!)
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uWaterLive: { value: 0 },
      uLaserImpact: { value: new THREE.Vector2(4.5, 5.8) },
      uLaserActive: { value: 0 },
      uPlayerPos: { value: new THREE.Vector2(0, 0) },
      uPlayerInWater: { value: 0 },
    },
  });
  // Single recessed water plane spanning smoothly down the entire aqueduct corridor
  const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(66, 18.8), waterMat);
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.y = -0.22;
  waterPlane.layers.set(1); // Keep water out of Sobel solid normal pass so cracks/ripples stay razor clean
  group.add(waterPlane);

  // 4. Outer Concrete Hazard Curbs bordering both railway tracks (clean 45-deg hazard stripes)
  const curbGeo = new THREE.BoxGeometry(64, 0.62, 1.08);
  for (const side of [-1, 1] as const) {
    const curb = new THREE.Mesh(curbGeo, hazardMat);
    curb.position.set(0, -0.18, side * 9.55);
    group.add(curb);

    // Outer railway retaining wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(68, 2.2, 1.8), darkConcreteMat);
    wall.position.set(0, 0.35, side * 15.2);
    group.add(wall);
  }

  // Subtle low concrete end-stops strictly on the central deck (keeping water channels unobstructed!)
  for (const endX of [-15.8, 15.8]) {
    const deckStop = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 9.6), darkConcreteMat);
    deckStop.position.set(endX, 0.08, 0);
    addInkOutline(deckStop, 0.024);
    group.add(deckStop);
  }

  // 5. Dual Recessed Parallel Railway Tracks (z = -12.1 and z = +12.1)
  const sleeperGeo = new THREE.BoxGeometry(0.42, 0.16, 2.85);
  const sleeperCountPerTrack = 56;
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCountPerTrack * 2);
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (const side of [-1, 1] as const) {
    const railCenterZ = side * ARENA_BOUNDS.railZ;
    for (let i = 0; i < sleeperCountPerTrack; i++) {
      const sx = -27.5 + i * 1.0;
      dummy.position.set(sx, -0.44, railCenterZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepers.setMatrixAt(sIdx++, dummy.matrix);
    }

    // Parallel steel rails
    for (const railOffset of [-0.92, 0.92]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(58, 0.22, 0.18), railSteelMat);
      rail.position.set(0, -0.26, railCenterZ + railOffset);
      group.add(rail);
    }
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);

  // 6. Towering Brutalist Viaduct Columns along the upper-left (-Z) backdrop (matching preview!)
  const viaductGeo = new THREE.BoxGeometry(2.3, 14.5, 2.3);
  for (let x = -19; x <= 19; x += 9.5) {
    const col = new THREE.Mesh(viaductGeo, pillarMat);
    col.position.set(x, 6.2, -14.8);
    addInkOutline(col, 0.04);
    group.add(col);

    // Column plinth base
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.1, 2.9), darkConcreteMat);
    plinth.position.set(x, -0.2, -14.8);
    group.add(plinth);
  }
  // Overhead concrete girder spanning viaduct columns
  const girder = new THREE.Mesh(new THREE.BoxGeometry(58, 1.6, 2.6), darkConcreteMat);
  girder.position.set(0, 12.2, -14.8);
  group.add(girder);

  // 7. Tactical Cover Bollards matching ARENA_PILLARS
  for (const p of ARENA_PILLARS) {
    const w = p.radius * 1.68;
    const blockGeo = new THREE.BoxGeometry(w, p.height, w);
    const block = new THREE.Mesh(blockGeo, pillarMat);
    block.position.set(p.x, p.height * 0.5 - 0.16, p.z);
    block.rotation.y = p.id === 'se-bollard' ? 0.12 : 0.04;
    addInkOutline(block, 0.036);
    group.add(block);

    // Chipped concrete cap trim
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.88, 0.18, w * 0.88),
      darkConcreteMat,
    );
    cap.position.set(p.x, p.height - 0.08, p.z);
    cap.rotation.y = block.rotation.y;
    group.add(cap);
  }

  // 8. Phase-2 Commuter Train + Trackside Warning Beacons + Electric Slipstream Strips
  const trainGroup = new THREE.Group();
  trainGroup.visible = false;
  const trainBodyMat = createCelMaterial({
    baseColor: '#768494',
    shadowColor: '#2d3744',
    highlightColor: '#a6b8ca',
    rimColor: '#d0e8f8',
    rimStrength: 0.42,
  });
  const trainStripeMat = createCelMaterial({
    baseColor: '#cf3e34',
    shadowColor: '#6d1a16',
    highlightColor: '#f05f50',
    rimStrength: 0.25,
  });
  const trainWindowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 1.38, 1.08),
  });
  const trainHeadlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.75, 0.8),
  });

  // 3 linked anime commuter railcars
  for (let c = -1; c <= 1; c++) {
    const car = new THREE.Group();
    car.position.x = c * 11.4;

    const hull = new THREE.Mesh(new THREE.BoxGeometry(10.8, 3.0, 2.75), trainBodyMat);
    hull.position.y = 1.65;
    addInkOutline(hull, 0.04);
    car.add(hull);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.86, 0.42, 2.82), trainStripeMat);
    stripe.position.y = 1.15;
    car.add(stripe);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.35, 2.3), darkConcreteMat);
    roof.position.y = 3.25;
    car.add(roof);

    // Glowing warm-white commuter cabin windows on both sides
    for (let w = -3.6; w <= 3.6; w += 1.8) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.85, 2.84), trainWindowMat);
      win.position.set(w, 2.08, 0);
      win.layers.set(1);
      car.add(win);
    }

    trainGroup.add(car);
  }

  // Headlights at both ends (bright amber beams)
  const frontLight = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, 1.8), trainHeadlightMat);
  frontLight.position.set(16.9, 1.1, 0);
  frontLight.layers.set(1);
  trainGroup.add(frontLight);
  const rearLight = frontLight.clone();
  rearLight.position.set(-16.9, 1.1, 0);
  trainGroup.add(rearLight);
  group.add(trainGroup);

  // Trackside amber warning strips & slipstream energy ribbons (controlled non-whiteout HDR)
  const warningMatNeg = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.35, 0.78, 0.22),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const warningMatPos = warningMatNeg.clone();

  const warningStripNeg = new THREE.Mesh(new THREE.PlaneGeometry(34, 3.4), warningMatNeg);
  warningStripNeg.rotation.x = -Math.PI / 2;
  warningStripNeg.position.set(0, 0.02, -7.4);
  warningStripNeg.layers.set(1);
  group.add(warningStripNeg);

  const warningStripPos = new THREE.Mesh(new THREE.PlaneGeometry(34, 3.4), warningMatPos);
  warningStripPos.rotation.x = -Math.PI / 2;
  warningStripPos.position.set(0, 0.02, 7.4);
  warningStripPos.layers.set(1);
  group.add(warningStripPos);

  const update = (sim: SimulationState) => {
    waterMat.uniforms.uTime.value = sim.time;
    const liveNorm = Math.min(1, sim.waterLiveTimer / 0.8);
    waterMat.uniforms.uWaterLive.value = liveNorm;
    waterMat.uniforms.uLaserActive.value = sim.laser.active && sim.laser.hittingWater ? 1.0 : 0.0;
    waterMat.uniforms.uLaserImpact.value.set(sim.laser.impactX, sim.laser.impactZ);
    waterMat.uniforms.uPlayerPos.value.set(sim.player.x, sim.player.z);
    waterMat.uniforms.uPlayerInWater.value = sim.player.inWater ? 1.0 : 0.0;

    // Update commuter train & track hazard warning glow
    if (sim.train.active) {
      trainGroup.visible = true;
      trainGroup.position.set(sim.train.x, -0.1, sim.train.side * ARENA_BOUNDS.railZ);
    } else {
      trainGroup.visible = false;
    }

    const blink = 0.45 + 0.55 * Math.sin(sim.time * 10);
    const activeWarnAlpha = sim.train.warning
      ? 0.28 * blink
      : sim.train.slipstreamTimer > 0
        ? 0.48
        : 0;
    warningMatNeg.opacity = sim.train.side === -1 ? activeWarnAlpha : 0;
    warningMatPos.opacity = sim.train.side === 1 ? activeWarnAlpha : 0;
  };

  return { group, update };
}
