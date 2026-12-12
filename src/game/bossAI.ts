import { ARENA_BOUNDS, hitsArenaPillar, isPointInWater, resolveArenaCollision } from './arenaLayout';
import { normalizeAngle } from './parryLogic';
import type { BossStateKind, SimulationState } from './types';
import { STAGGER_HITSTOP_SEC } from './types';

export const BOSS_CONSTANTS = {
  maxHp: 1200,
  phase2ThresholdRatio: 0.55,
  maxStagger: 100,
  staggerDuration: 4.8,
  staggerPunishCap: 310,
  staggerDecayRate: 4.2,
  staggerDecayDelay: 3.4,
  radius: 1.55,
  waterElectrifyDuration: 6.2,
  trainInterval: 13.5,
  trainWarningDuration: 2.2,
  trainSpeed: 74,
  trainSlipstreamDuration: 1.55,
} as const;

const PHASE1_CYCLE: readonly BossStateKind[] = [
  'telegraph_fan',
  'telegraph_laser',
  'telegraph_ring',
  'telegraph_fan',
  'telegraph_laser',
  'telegraph_ring',
];

const PHASE2_CYCLE: readonly BossStateKind[] = [
  'telegraph_spiral',
  'telegraph_leap',
  'telegraph_laser',
  'telegraph_fan',
  'telegraph_leap',
  'telegraph_spiral',
];

export interface BossCallbacks {
  allocId: () => number;
  pushAudio: (type: SimulationState['audioQueue'][number]['type'], intensity?: number, streak?: number) => void;
  pushComms: (text: string, priority: number, ttl?: number) => void;
  spawnSparks: (
    x: number,
    y: number,
    z: number,
    count: number,
    kind: SimulationState['sparks'][number]['kind'],
    speed?: number,
  ) => void;
  addCameraShake: (amount: number, dirX?: number, dirZ?: number) => void;
  triggerHitstop: (duration: number, bypassCooldown?: boolean) => void;
}

export function transitionBossState(
  sim: SimulationState,
  next: BossStateKind,
  duration: number,
): void {
  const b = sim.boss;
  b.state = next;
  b.stateTimer = 0;
  b.stateDuration = duration;
  b.burstStep = 0;
  b.burstTimer = 0;
  if (next !== 'attack_laser' && next !== 'telegraph_laser') {
    sim.laser.active = false;
    sim.laser.telegraphing = false;
  }
}

export function triggerBossStagger(sim: SimulationState, cb: BossCallbacks): void {
  const b = sim.boss;
  b.stagger = b.maxStagger;
  b.staggerPunishTaken = 0;
  b.y = 0;
  b.vx = 0;
  b.vz = 0;
  sim.stats.staggersTriggered += 1;

  // Clear enemy projectiles into harmless gold-cyan dissipating sparks
  const remaining = [];
  for (const p of sim.projectiles) {
    if (p.owner === 'boss') {
      cb.spawnSparks(p.x, 0.9, p.z, 3, 'stagger', 6);
    } else {
      remaining.push(p);
    }
  }
  sim.projectiles = remaining;
  sim.laser.active = false;
  sim.laser.telegraphing = false;
  sim.waterLiveTimer = Math.min(sim.waterLiveTimer, 0.35);

  transitionBossState(sim, 'staggered', BOSS_CONSTANTS.staggerDuration);
  cb.triggerHitstop(STAGGER_HITSTOP_SEC, true);
  cb.addCameraShake(0.85, b.x - sim.player.x, b.z - sim.player.z);
  sim.chromaticTimer = Math.max(sim.chromaticTimer, 0.22);
  cb.spawnSparks(b.x, 2.2, b.z, 26, 'stagger', 11);
  cb.pushAudio('stagger_break', 1);
  cb.pushComms('OP: STAGGER BREAK', 90, 4.2);
}

function getCannonOrigin(sim: SimulationState): { x: number; z: number } {
  const b = sim.boss;
  // Right-arm cannon offset relative to facing
  const rightAngle = b.facing + Math.PI * 0.42;
  return {
    x: b.x + Math.cos(b.facing) * 1.45 + Math.cos(rightAngle) * 1.15,
    z: b.z + Math.sin(b.facing) * 1.45 + Math.sin(rightAngle) * 1.15,
  };
}

function getLaserOrigin(sim: SimulationState): { x: number; z: number } {
  const b = sim.boss;
  // Left-arm laser emitter offset
  const leftAngle = b.facing - Math.PI * 0.42;
  return {
    x: b.x + Math.cos(b.facing) * 1.2 + Math.cos(leftAngle) * 1.2,
    z: b.z + Math.sin(b.facing) * 1.2 + Math.sin(leftAngle) * 1.2,
  };
}

function spawnBossOrb(
  sim: SimulationState,
  cb: BossCallbacks,
  x: number,
  z: number,
  angle: number,
  speed: number,
  radius = 0.34,
): void {
  sim.projectiles.push({
    id: cb.allocId(),
    owner: 'boss',
    x,
    z,
    vx: Math.cos(angle) * speed,
    vz: Math.sin(angle) * speed,
    radius,
    parryable: true,
    damage: 1,
    staggerDamage: 0,
    age: 0,
    maxAge: 4.5,
    parryPower: 0,
  });
}

function pickNextAttack(sim: SimulationState, cb: BossCallbacks): void {
  const b = sim.boss;
  // Check Phase 2 transition between attacks
  if (b.phase === 1 && b.hp <= b.maxHp * BOSS_CONSTANTS.phase2ThresholdRatio) {
    b.phase = 2;
    b.attackIndex = 0;
    sim.trainCooldown = 5.5;
    transitionBossState(sim, 'phase_transition', 1.25);
    cb.pushAudio('phase_two', 1);
    cb.addCameraShake(0.9);
    cb.spawnSparks(b.x, 2.5, b.z, 30, 'electric', 13);
    cb.pushComms('OP: PHASE 02 OVERDRIVE', 80, 2.8);
    return;
  }

  const cycle = b.phase === 2 ? PHASE2_CYCLE : PHASE1_CYCLE;
  const next = cycle[b.attackIndex % cycle.length];
  b.attackIndex += 1;

  switch (next) {
    case 'telegraph_fan':
      transitionBossState(sim, 'telegraph_fan', b.phase === 2 ? 0.45 : 0.56);
      if (!sim.hintedParryVolley) {
        sim.hintedParryVolley = true;
        cb.pushComms('OP: PARRY THE VOLLEY', 60, 4.0);
      }
      break;
    case 'telegraph_ring':
      transitionBossState(sim, 'telegraph_ring', b.phase === 2 ? 0.5 : 0.62);
      break;
    case 'telegraph_laser': {
      transitionBossState(sim, 'telegraph_laser', b.phase === 2 ? 0.72 : 0.85);
      const origin = getLaserOrigin(sim);
      const toPlayer = Math.atan2(sim.player.z - origin.z, sim.player.x - origin.x);
      // Sweep cleanly across player AND dip into the nearby water channel
      const sweepDir = sim.player.z >= 0 ? 1 : -1;
      sim.laser.telegraphing = true;
      sim.laser.active = false;
      sim.laser.originX = origin.x;
      sim.laser.originZ = origin.z;
      sim.laser.startAngle = toPlayer - sweepDir * 0.78;
      sim.laser.endAngle = toPlayer + sweepDir * 0.92;
      sim.laser.angle = sim.laser.startAngle;
      sim.laser.length = 22;
      sim.laser.width = 0.68;
      sim.laser.hittingWater = false;
      cb.pushAudio('laser_charge', 1);
      cb.pushComms('OP: AMBER BEAM — EVADE', 72, 3.2);
      break;
    }
    case 'telegraph_spiral':
      transitionBossState(sim, 'telegraph_spiral', 0.48);
      b.spiralAngle = Math.atan2(sim.player.z - b.z, sim.player.x - b.x);
      break;
    case 'telegraph_leap':
      transitionBossState(sim, 'telegraph_leap', 0.64);
      b.leapStartX = b.x;
      b.leapStartZ = b.z;
      b.leapTargetX = Math.max(-10.5, Math.min(10.5, sim.player.x));
      b.leapTargetZ = Math.max(-4.2, Math.min(4.2, sim.player.z));
      cb.pushComms('OP: IMPACT — DASH OUT', 70, 2.8);
      break;
    default:
      transitionBossState(sim, 'idle', 0.7);
  }
}

function traceLaserBeam(
  originX: number,
  originZ: number,
  angle: number,
  maxLength: number,
): { impactDist: number; hitWater: boolean } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let hitWater = false;
  let impactDist = maxLength;

  for (let d = 0.4; d <= maxLength + 1e-6; d += 0.2) {
    const dist = Math.min(d, maxLength);
    const sx = originX + cos * dist;
    const sz = originZ + sin * dist;
    if (hitsArenaPillar(sx, sz, 0.1)) {
      impactDist = dist;
      break;
    }
    if (isPointInWater(sx, sz)) {
      hitWater = true;
    }
    if (Math.abs(sx) > 15.8 || Math.abs(sz) > ARENA_BOUNDS.waterOuterZ) {
      impactDist = dist;
      break;
    }
  }

  return { impactDist, hitWater };
}

export function updateBossAI(sim: SimulationState, dt: number, cb: BossCallbacks): void {
  const b = sim.boss;
  const p = sim.player;

  b.stateTimer += dt;
  b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
  b.cannonGlow = Math.max(0, b.cannonGlow - dt * 2.2);
  b.visorGlow = 0.7 + 0.3 * Math.sin(sim.time * 4.5);

  if (b.state === 'defeated') {
    b.y = Math.max(0, b.y - dt * 12);
    return;
  }

  // Stagger decay when idle from stagger hits
  if (b.state !== 'staggered' && b.state !== 'stagger_recover') {
    if (b.staggerDecayDelay > 0) {
      b.staggerDecayDelay = Math.max(0, b.staggerDecayDelay - dt);
    } else if (b.stagger > 0) {
      b.stagger = Math.max(0, b.stagger - BOSS_CONSTANTS.staggerDecayRate * dt);
    }
  }

  // Smoothly face player (or pre-align to laser startAngle during telegraph_laser)
  // unless sweeping laser, staggered, or mid-leap
  const targetFacing =
    b.state === 'telegraph_laser'
      ? normalizeAngle(sim.laser.startAngle)
      : Math.atan2(p.z - b.z, p.x - b.x);
  if (
    b.state !== 'attack_laser' &&
    b.state !== 'staggered' &&
    b.state !== 'attack_leap_air' &&
    b.state !== 'attack_leap_slam'
  ) {
    const turnRate = b.state === 'telegraph_laser' ? 4.8 : 6.0;
    const diff = normalizeAngle(targetFacing - b.facing);
    b.facing = normalizeAngle(b.facing + Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt));
  }

  switch (b.state) {
    case 'idle': {
      // Subtle menacing hover/sway
      if (b.stateTimer >= b.stateDuration) {
        pickNextAttack(sim, cb);
      }
      break;
    }

    case 'reposition': {
      // Strafe/glide along the upper-right or opposite deck quadrant to keep sightlines crisp
      const desiredX = p.x < 0 ? 6.8 : -6.8;
      const desiredZ = Math.max(-3.0, Math.min(3.0, -p.z * 0.45));
      const dx = desiredX - b.x;
      const dz = desiredZ - b.z;
      const dist = Math.hypot(dx, dz);
      const speed = b.phase === 2 ? 7.2 : 5.4;
      if (dist > 0.6) {
        b.vx = (dx / dist) * speed;
        b.vz = (dz / dist) * speed;
        const resolved = resolveArenaCollision(b.x + b.vx * dt, b.z + b.vz * dt, b.radius);
        b.x = resolved.x;
        b.z = resolved.z;
      } else {
        b.vx = 0;
        b.vz = 0;
      }
      if (b.stateTimer >= b.stateDuration) {
        b.vx = 0;
        b.vz = 0;
        pickNextAttack(sim, cb);
      }
      break;
    }

    case 'phase_transition': {
      b.cannonGlow = 1.0;
      b.visorGlow = 1.4;
      if (b.stateTimer >= b.stateDuration) {
        // Release shockwave ring on overdrive finish
        sim.shockwaves.push({
          id: cb.allocId(),
          x: b.x,
          z: b.z,
          radius: 1.5,
          maxRadius: 13.5,
          speed: 14.5,
          thickness: 0.75,
          damage: 1,
          hitPlayer: false,
        });
        cb.pushAudio('leap_slam', 0.9);
        cb.addCameraShake(0.65);
        pickNextAttack(sim, cb);
      }
      break;
    }

    case 'telegraph_fan': {
      b.cannonGlow = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'attack_fan', b.phase === 2 ? 1.55 : 1.35);
      }
      break;
    }

    case 'attack_fan': {
      b.cannonGlow = 1.0;
      b.burstTimer -= dt;
      const totalWaves = b.phase === 2 ? 3 : 2;
      if (b.burstTimer <= 0 && b.burstStep < totalWaves) {
        const origin = getCannonOrigin(sim);
        const baseAngle = Math.atan2(p.z - origin.z, p.x - origin.x);
        const count = b.phase === 2 ? 11 : 9;
        const spread = b.phase === 2 ? 1.38 : 1.24;
        const speed = b.phase === 2 ? 12.6 : 11.2;
        const waveOffset = (b.burstStep % 2 === 1 ? 0.5 / count : 0) * spread;
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1) - 0.5;
          const angle = baseAngle + t * spread + waveOffset;
          spawnBossOrb(sim, cb, origin.x, origin.z, angle, speed);
        }
        cb.pushAudio('boss_fire', 1);
        cb.addCameraShake(0.16, -Math.cos(baseAngle), -Math.sin(baseAngle));
        b.burstStep += 1;
        b.burstTimer = b.phase === 2 ? 0.44 : 0.54;
      }
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'reposition', b.phase === 2 ? 0.75 : 1.05);
      }
      break;
    }

    case 'telegraph_ring': {
      b.cannonGlow = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'attack_ring', 1.2);
      }
      break;
    }

    case 'attack_ring': {
      b.cannonGlow = 0.9;
      b.burstTimer -= dt;
      if (b.burstTimer <= 0 && b.burstStep < 2) {
        const count = b.phase === 2 ? 18 : 14;
        const offset = b.burstStep * (Math.PI / count);
        const speed = b.burstStep === 0 ? 9.6 : 11.4;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + offset;
          spawnBossOrb(
            sim,
            cb,
            b.x + Math.cos(angle) * 1.35,
            b.z + Math.sin(angle) * 1.35,
            angle,
            speed,
          );
        }
        cb.pushAudio('boss_fire', 1.1);
        cb.addCameraShake(0.2);
        b.burstStep += 1;
        b.burstTimer = 0.46;
      }
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'reposition', b.phase === 2 ? 0.75 : 1.1);
      }
      break;
    }

    case 'telegraph_laser': {
      const origin = getLaserOrigin(sim);
      sim.laser.originX = origin.x;
      sim.laser.originZ = origin.z;
      sim.laser.telegraphing = true;
      sim.laser.active = false;
      const trace = traceLaserBeam(origin.x, origin.z, sim.laser.angle, sim.laser.length);
      sim.laser.impactX = origin.x + Math.cos(sim.laser.angle) * trace.impactDist;
      sim.laser.impactZ = origin.z + Math.sin(sim.laser.angle) * trace.impactDist;
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'attack_laser', b.phase === 2 ? 1.55 : 1.75);
        sim.laser.telegraphing = false;
        sim.laser.active = true;
        cb.pushAudio('laser_fire', 1);
        cb.addCameraShake(0.32);
      }
      break;
    }

    case 'attack_laser': {
      const origin = getLaserOrigin(sim);
      sim.laser.originX = origin.x;
      sim.laser.originZ = origin.z;
      sim.laser.active = true;
      sim.laser.telegraphing = false;

      const t = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      // Smooth ease-in-out sweep
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      sim.laser.angle =
        sim.laser.startAngle + (sim.laser.endAngle - sim.laser.startAngle) * eased;
      b.facing = normalizeAngle(sim.laser.angle);

      // Trace laser point along floor: solid bollards block the beam, and crossing the shallow
      // +Z deck puddle electrifies water without truncating impactDist!
      const { impactDist, hitWater } = traceLaserBeam(
        origin.x,
        origin.z,
        sim.laser.angle,
        sim.laser.length,
      );
      sim.laser.impactX = origin.x + Math.cos(sim.laser.angle) * impactDist;
      sim.laser.impactZ = origin.z + Math.sin(sim.laser.angle) * impactDist;
      sim.laser.hittingWater = hitWater;

      if (hitWater) {
        const wasLive = sim.waterLiveTimer > 0.2;
        sim.waterLiveTimer = Math.max(sim.waterLiveTimer, BOSS_CONSTANTS.waterElectrifyDuration);
        if (!wasLive) {
          cb.pushAudio('water_live', 1);
          cb.pushComms('OP: WATER IS LIVE', 88, 4.8);
        }
      }

      if (sim.tickCount % 3 === 0) {
        const impactInWater = isPointInWater(sim.laser.impactX, sim.laser.impactZ);
        cb.spawnSparks(
          sim.laser.impactX,
          impactInWater ? -0.1 : 0.15,
          sim.laser.impactZ,
          impactInWater ? 3 : 2,
          impactInWater ? 'electric' : 'laser',
          8,
        );
      }

      if (b.stateTimer >= b.stateDuration) {
        sim.laser.active = false;
        transitionBossState(sim, 'reposition', b.phase === 2 ? 0.75 : 1.0);
      }
      break;
    }

    case 'telegraph_spiral': {
      b.cannonGlow = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'attack_spiral', 2.2);
      }
      break;
    }

    case 'attack_spiral': {
      b.cannonGlow = 1.0;
      b.burstTimer -= dt;
      if (b.burstTimer <= 0) {
        const arms = 3;
        for (let i = 0; i < arms; i++) {
          const angle = b.spiralAngle + (i / arms) * Math.PI * 2;
          spawnBossOrb(
            sim,
            cb,
            b.x + Math.cos(angle) * 1.4,
            b.z + Math.sin(angle) * 1.4,
            angle,
            12.2,
          );
        }
        b.spiralAngle += 0.34;
        b.burstTimer = 0.16;
        if (b.burstStep % 2 === 0) {
          cb.pushAudio('boss_fire', 0.7);
        }
        b.burstStep += 1;
      }
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'reposition', 0.85);
      }
      break;
    }

    case 'telegraph_leap': {
      // Track player slightly for first half of telegraph, then lock target
      if (b.stateTimer < b.stateDuration * 0.55) {
        b.leapTargetX = Math.max(-10.5, Math.min(10.5, p.x));
        b.leapTargetZ = Math.max(-4.1, Math.min(4.1, p.z));
      }
      if (b.stateTimer >= b.stateDuration) {
        b.leapStartX = b.x;
        b.leapStartZ = b.z;
        transitionBossState(sim, 'attack_leap_air', 0.58);
      }
      break;
    }

    case 'attack_leap_air': {
      const t = Math.min(1, b.stateTimer / Math.max(0.01, b.stateDuration));
      b.x = b.leapStartX + (b.leapTargetX - b.leapStartX) * t;
      b.z = b.leapStartZ + (b.leapTargetZ - b.leapStartZ) * t;
      b.y = Math.sin(t * Math.PI) * 8.5;
      if (b.stateTimer >= b.stateDuration) {
        const landed = resolveArenaCollision(b.leapTargetX, b.leapTargetZ, b.radius);
        b.x = landed.x;
        b.z = landed.z;
        b.y = 0;

        // Expanding dashable shockwave ring + parryable orb ring
        sim.shockwaves.push({
          id: cb.allocId(),
          x: b.x,
          z: b.z,
          radius: 1.4,
          maxRadius: 11.5,
          speed: 13.8,
          thickness: 0.8,
          damage: 1,
          hitPlayer: false,
        });
        const orbCount = 10;
        for (let i = 0; i < orbCount; i++) {
          const angle = (i / orbCount) * Math.PI * 2 + 0.15;
          spawnBossOrb(sim, cb, b.x + Math.cos(angle) * 1.4, b.z + Math.sin(angle) * 1.4, angle, 10.6);
        }
        cb.pushAudio('leap_slam', 1);
        cb.addCameraShake(0.85, 0, 1);
        cb.spawnSparks(b.x, 0.3, b.z, 22, 'laser', 12);
        transitionBossState(sim, 'attack_leap_slam', 0.58);
      }
      break;
    }

    case 'attack_leap_slam': {
      b.y = 0;
      if (b.stateTimer >= b.stateDuration) {
        transitionBossState(sim, 'reposition', 0.85);
      }
      break;
    }

    case 'staggered': {
      b.y = 0;
      b.cannonGlow = 0;
      b.visorGlow = 0.15;
      if (sim.tickCount % 7 === 0) {
        cb.spawnSparks(b.x + (Math.random() - 0.5) * 1.6, 1.8, b.z + (Math.random() - 0.5) * 1.6, 2, 'stagger', 5);
      }
      if (
        b.stateTimer >= b.stateDuration ||
        b.staggerPunishTaken >= BOSS_CONSTANTS.staggerPunishCap
      ) {
        transitionBossState(sim, 'stagger_recover', 0.75);
        cb.pushComms('OP: BOSS RECOVERING', 75, 2.5);
      }
      break;
    }

    case 'stagger_recover': {
      b.stagger = Math.max(0, b.maxStagger * (1 - b.stateTimer / Math.max(0.01, b.stateDuration)));
      if (b.stateTimer >= b.stateDuration) {
        b.stagger = 0;
        sim.shockwaves.push({
          id: cb.allocId(),
          x: b.x,
          z: b.z,
          radius: 1.5,
          maxRadius: 7.2,
          speed: 12.0,
          thickness: 0.7,
          damage: 1,
          hitPlayer: false,
        });
        cb.pushAudio('leap_slam', 0.65);
        cb.addCameraShake(0.4);
        pickNextAttack(sim, cb);
      }
      break;
    }
  }
}

export function updateCommuterTrain(sim: SimulationState, dt: number, cb: BossCallbacks): void {
  const train = sim.train;

  if (train.slipstreamTimer > 0) {
    train.slipstreamTimer = Math.max(0, train.slipstreamTimer - dt);
  }

  if (sim.boss.phase < 2 || sim.boss.state === 'defeated') {
    train.active = false;
    train.warning = false;
    return;
  }

  if (train.warning) {
    train.warningTimer -= dt;
    if (train.warningTimer <= 0) {
      train.warning = false;
      train.active = true;
      train.x = train.direction === 1 ? -46 : 46;
      train.slipstreamTimer = BOSS_CONSTANTS.trainSlipstreamDuration;
      cb.pushAudio('train_pass', 1);
      cb.addCameraShake(0.55, 0, train.side);
    }
    return;
  }

  if (train.active) {
    train.x += train.direction * BOSS_CONSTANTS.trainSpeed * dt;
    if (sim.tickCount % 2 === 0) {
      const sparkX = Math.max(-14, Math.min(14, train.x));
      cb.spawnSparks(sparkX, 0.35, train.side * 9.8, 2, 'train', 9);
    }
    if ((train.direction === 1 && train.x > 52) || (train.direction === -1 && train.x < -52)) {
      train.active = false;
      sim.trainCooldown = BOSS_CONSTANTS.trainInterval;
    }
    return;
  }

  // Wait for next train pass
  sim.trainCooldown -= dt;
  if (sim.trainCooldown <= 0) {
    train.side = train.side === 1 ? -1 : 1;
    train.direction = train.side === -1 ? 1 : -1;
    train.warning = true;
    train.warningTimer = BOSS_CONSTANTS.trainWarningDuration;
    cb.pushAudio('train_warning', 1);
    cb.pushComms('OP: TRAIN INBOUND', 92, 3.6);
  }
}
