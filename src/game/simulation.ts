import {
  ARENA_BOUNDS,
  hitsArenaPillar,
  isPointInTrainSlipstream,
  isPointInWater,
  pointToSegmentDistance,
  resolveArenaCollision,
} from './arenaLayout';
import {
  BOSS_CONSTANTS,
  transitionBossState,
  triggerBossStagger,
  updateBossAI,
  updateCommuterTrain,
} from './bossAI';
import {
  PARRY_CONSTANTS,
  computeRunRank,
  createReflectedBolt,
  isProjectileInParryZone,
  normalizeAngle,
} from './parryLogic';
import type {
  AudioEventType,
  InputState,
  SimulationState,
  SparkBurst,
} from './types';
import {
  PARRY_HITSTOP_SEC,
  PLAYER_HIT_HITSTOP_SEC,
  SIM_FIXED_DT,
} from './types';

export const PLAYER_CONSTANTS = {
  maxHp: 3,
  maxStamina: 100,
  staminaRegenRate: 34,
  staminaRegenDelay: 0.25,
  moveSpeed: 9.4,
  radius: 0.56,
  dashCost: 26,
  dashSpeed: 24.5,
  dashDuration: 0.19,
  dashInvulnDuration: 0.22,
  dashCooldown: 0.16,
  dashBuffer: 0.14,
  slashDuration: 0.2,
  slashCooldown: 0.22,
  slashBuffer: 0.15,
  slashComboReset: 0.65,
  slashRange: 3.45,
  slashHalfAngle: (74 * Math.PI) / 180,
  slashDamage: [24, 30, 44] as readonly [number, number, number],
  slashStagger: [4, 5, 8] as readonly [number, number, number],
  staggerDamageMultiplier: 2.2,
  postHitInvuln: 1.05,
} as const;

export function createInitialSimulation(mode: SimulationState['mode'] = 'title'): SimulationState {
  return {
    mode,
    time: 0,
    combatTime: 0,
    tickCount: 0,
    hitstopTimer: 0,
    hitstopCooldown: 0,
    chromaticTimer: 0,
    cameraShake: 0,
    cameraShakeDirX: 0,
    cameraShakeDirZ: 0,
    waterLiveTimer: 0,
    trainCooldown: 10,
    nextEntityId: 1,
    player: {
      x: -5.8,
      z: 0.4,
      vx: 0,
      vz: 0,
      facing: -0.05,
      hp: PLAYER_CONSTANTS.maxHp,
      maxHp: PLAYER_CONSTANTS.maxHp,
      stamina: PLAYER_CONSTANTS.maxStamina,
      maxStamina: PLAYER_CONSTANTS.maxStamina,
      staminaRegenDelay: 0,
      invulnTimer: 0,
      hitFlashTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirZ: 0,
      slashTimer: 0,
      slashCooldown: 0,
      slashComboStep: 0,
      slashComboResetTimer: 0,
      slashHitBossThisSwing: false,
      parryActiveTimer: 0,
      parryRecoveryTimer: 0,
      parryHitThisWindow: false,
      parryRingTimer: 0,
      parrySuccessFlash: 0,
      parryBufferTimer: 0,
      slashBufferTimer: 0,
      dashBufferTimer: 0,
      inWater: false,
      waterShockTick: 0,
    },
    boss: {
      x: 6.4,
      z: -0.4,
      y: 0,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      hp: BOSS_CONSTANTS.maxHp,
      maxHp: BOSS_CONSTANTS.maxHp,
      stagger: 0,
      maxStagger: BOSS_CONSTANTS.maxStagger,
      staggerDecayDelay: 0,
      staggerPunishTaken: 0,
      phase: 1,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0.72,
      attackIndex: 0,
      burstStep: 0,
      burstTimer: 0,
      spiralAngle: 0,
      leapStartX: 6.4,
      leapStartZ: -0.4,
      leapTargetX: 0,
      leapTargetZ: 0,
      hitFlashTimer: 0,
      cannonGlow: 0,
      visorGlow: 1,
      radius: BOSS_CONSTANTS.radius,
    },
    laser: {
      active: false,
      telegraphing: false,
      originX: 6.4,
      originZ: -0.4,
      angle: Math.PI,
      startAngle: Math.PI,
      endAngle: Math.PI,
      length: 22,
      width: 0.68,
      impactX: 0,
      impactZ: 0,
      hittingWater: false,
    },
    train: {
      active: false,
      warning: false,
      side: 1,
      x: -50,
      direction: 1,
      warningTimer: 0,
      slipstreamTimer: 0,
    },
    projectiles: [],
    shockwaves: [],
    slashes: [],
    parryRings: [],
    sparks: [],
    comms: {
      text: 'OP: SECTOR 03 STANDBY',
      priority: 10,
      ttl: 999,
      id: 1,
    },
    audioQueue: [],
    stats: {
      clearTime: 0,
      totalParries: 0,
      parryStreak: 0,
      maxParryStreak: 0,
      damageTaken: 0,
      staggersTriggered: 0,
      rank: 'B',
    },
    hintedParryVolley: false,
    hintedArmorFracture: false,
    hintedLowHp: false,
  };
}

export function startNewRun(sim: SimulationState): void {
  const fresh = createInitialSimulation('playing');
  Object.assign(sim, fresh);
  pushComms(sim, 'OP: ENGAGE RAIL WARDEN', 50, 3.4);
}

function allocId(sim: SimulationState): number {
  const id = sim.nextEntityId;
  sim.nextEntityId += 1;
  return id;
}

function pushAudio(
  sim: SimulationState,
  type: AudioEventType,
  intensity = 1,
  streak = 0,
): void {
  sim.audioQueue.push({ type, intensity, streak });
}

export function pushComms(
  sim: SimulationState,
  text: string,
  priority: number,
  ttl = 3.8,
): void {
  if (sim.comms.ttl <= 0 || priority >= sim.comms.priority) {
    sim.comms = {
      text,
      priority,
      ttl,
      id: sim.comms.id + 1,
    };
  }
}

function addCameraShake(
  sim: SimulationState,
  amount: number,
  dirX = 0,
  dirZ = 0,
): void {
  sim.cameraShake = Math.min(1.35, Math.max(sim.cameraShake, amount));
  const len = Math.hypot(dirX, dirZ);
  if (len > 0.001) {
    sim.cameraShakeDirX = dirX / len;
    sim.cameraShakeDirZ = dirZ / len;
  } else {
    sim.cameraShakeDirX = 0;
    sim.cameraShakeDirZ = 0;
  }
}

function triggerHitstop(sim: SimulationState, duration: number, bypassCooldown = false): void {
  if (bypassCooldown || sim.hitstopCooldown <= 0) {
    sim.hitstopTimer = Math.max(sim.hitstopTimer, duration);
    sim.hitstopCooldown = duration + 0.065;
  }
}

function spawnSparks(
  sim: SimulationState,
  x: number,
  y: number,
  z: number,
  count: number,
  kind: SparkBurst['kind'],
  speed = 9,
): void {
  const cap = 180;
  for (let i = 0; i < count; i++) {
    if (sim.sparks.length >= cap) {
      sim.sparks.shift();
    }
    const angle = (i / Math.max(1, count)) * Math.PI * 2 + (sim.tickCount * 0.73 + i * 1.17);
    const spd = speed * (0.55 + ((i * 37 + sim.tickCount * 13) % 100) / 110);
    sim.sparks.push({
      id: allocId(sim),
      x,
      y,
      z,
      vx: Math.cos(angle) * spd,
      vy: 1.8 + ((i * 23) % 10) * 0.45,
      vz: Math.sin(angle) * spd,
      kind,
      age: 0,
      duration: kind === 'parry' ? 0.34 : 0.28,
      scale: kind === 'parry' || kind === 'stagger' ? 1.15 : 0.85,
    });
  }
}

function damageBoss(
  sim: SimulationState,
  rawDamage: number,
  staggerGain: number,
  hitX: number,
  hitZ: number,
  fromMelee: boolean,
): void {
  const b = sim.boss;
  if (b.state === 'defeated') return;

  const isStaggered = b.state === 'staggered';
  const mult = isStaggered ? PLAYER_CONSTANTS.staggerDamageMultiplier : 1.0;
  const dmg = Math.round(rawDamage * mult);

  b.hp = Math.max(0, b.hp - dmg);
  b.hitFlashTimer = 0.1;

  if (isStaggered) {
    b.staggerPunishTaken += dmg;
  } else if (staggerGain > 0 && b.state !== 'stagger_recover') {
    b.stagger = Math.min(b.maxStagger, b.stagger + staggerGain);
    b.staggerDecayDelay = BOSS_CONSTANTS.staggerDecayDelay;

    if (b.stagger >= b.maxStagger * 0.7 && !sim.hintedArmorFracture) {
      sim.hintedArmorFracture = true;
      pushComms(sim, 'OP: ARMOR FRACTURING', 65, 3.0);
    }

    if (b.stagger >= b.maxStagger && b.hp > 0) {
      triggerBossStagger(sim, makeBossCallbacks(sim));
    }
  }

  spawnSparks(sim, hitX, 1.5, hitZ, fromMelee ? 10 : 8, fromMelee ? 'hit' : 'parry', 10);

  if (b.hp <= 0) {
    b.hp = 0;
    transitionBossState(sim, 'defeated', 999);
    sim.projectiles = [];
    sim.shockwaves = [];
    sim.laser.active = false;
    sim.laser.telegraphing = false;
    sim.waterLiveTimer = 0;
    sim.mode = 'victory';
    sim.stats.clearTime = sim.combatTime;
    sim.stats.rank = computeRunRank(
      true,
      sim.stats.clearTime,
      sim.stats.totalParries,
      sim.stats.damageTaken,
    );
    triggerHitstop(sim, 0.14, true);
    addCameraShake(sim, 1.0);
    spawnSparks(sim, b.x, 2.2, b.z, 36, 'stagger', 14);
    pushAudio(sim, 'victory', 1);
    pushComms(sim, 'OP: TARGET NEUTRALIZED', 100, 999);
  }
}

export function damagePlayer(
  sim: SimulationState,
  sourceX: number,
  sourceZ: number,
  reason: 'projectile' | 'laser' | 'water' | 'shockwave' | 'train',
): boolean {
  const p = sim.player;
  if (sim.mode !== 'playing') return false;
  if (p.invulnTimer > 0) return false;

  p.hp = Math.max(0, p.hp - 1);
  p.invulnTimer = PLAYER_CONSTANTS.postHitInvuln;
  p.hitFlashTimer = 0.24;
  sim.stats.damageTaken += 1;
  sim.stats.parryStreak = 0;

  // Knockback impulse away from hazard
  const dx = p.x - sourceX;
  const dz = p.z - sourceZ;
  const len = Math.hypot(dx, dz) || 1;
  const resolved = resolveArenaCollision(p.x + (dx / len) * 0.75, p.z + (dz / len) * 0.75, PLAYER_CONSTANTS.radius);
  p.x = resolved.x;
  p.z = resolved.z;

  triggerHitstop(sim, PLAYER_HIT_HITSTOP_SEC, true);
  addCameraShake(sim, 0.7, dx / len, dz / len);
  sim.chromaticTimer = Math.max(sim.chromaticTimer, 0.2);
  spawnSparks(sim, p.x, 1.0, p.z, 14, reason === 'water' ? 'electric' : 'hit', 9);
  pushAudio(sim, 'player_hit', 1);

  if (reason === 'water') {
    pushComms(sim, 'OP: WATER IS LIVE', 88, 3.2);
  } else if (p.hp === 1 && !sim.hintedLowHp) {
    sim.hintedLowHp = true;
    pushComms(sim, 'OP: CRITICAL — HOLD', 88, 3.8);
  }

  if (p.hp <= 0) {
    sim.mode = 'defeat';
    sim.stats.clearTime = sim.combatTime;
    sim.stats.rank = computeRunRank(
      false,
      sim.stats.clearTime,
      sim.stats.totalParries,
      sim.stats.damageTaken,
    );
    pushAudio(sim, 'defeat', 1);
    pushComms(sim, 'OP: SIGNAL LOST', 100, 999);
  }
  return true;
}

function makeBossCallbacks(sim: SimulationState) {
  return {
    allocId: () => allocId(sim),
    pushAudio: (type: AudioEventType, intensity?: number, streak?: number) =>
      pushAudio(sim, type, intensity, streak),
    pushComms: (text: string, priority: number, ttl?: number) =>
      pushComms(sim, text, priority, ttl),
    spawnSparks: (
      x: number,
      y: number,
      z: number,
      count: number,
      kind: SparkBurst['kind'],
      speed?: number,
    ) => spawnSparks(sim, x, y, z, count, kind, speed),
    addCameraShake: (amount: number, dirX?: number, dirZ?: number) =>
      addCameraShake(sim, amount, dirX, dirZ),
    triggerHitstop: (duration: number, bypassCooldown?: boolean) =>
      triggerHitstop(sim, duration, bypassCooldown),
  };
}

function executeParryDeflection(sim: SimulationState): number {
  const p = sim.player;
  const b = sim.boss;
  let reflectedCount = 0;

  for (let i = sim.projectiles.length - 1; i >= 0; i--) {
    const proj = sim.projectiles[i];
    if (!isProjectileInParryZone(p, proj)) continue;

    // Slice & replace boss orb with supercharged electric cyan counter-bolt!
    sim.stats.totalParries += 1;
    sim.stats.parryStreak += 1;
    if (sim.stats.parryStreak > sim.stats.maxParryStreak) {
      sim.stats.maxParryStreak = sim.stats.parryStreak;
    }

    const bolt = createReflectedBolt(
      allocId(sim),
      proj.x,
      proj.z,
      b,
      sim.stats.parryStreak,
    );
    sim.projectiles[i] = bolt;
    spawnSparks(sim, proj.x, 1.05, proj.z, 7, 'parry', 11);
    reflectedCount += 1;
  }

  if (reflectedCount > 0) {
    const firstConnection = !p.parryHitThisWindow;
    p.parryHitThisWindow = true;
    p.parryRecoveryTimer = 0; // Instant chain-parry reset on success!
    p.parrySuccessFlash = 0.28;
    p.invulnTimer = Math.max(p.invulnTimer, 0.2); // Brief grace frames during deflection
    p.stamina = Math.min(
      p.maxStamina,
      p.stamina + PARRY_CONSTANTS.staminaReward * Math.min(2, reflectedCount),
    );

    if (firstConnection) {
      // Spawn dramatic white-gold crescent ink-slash arc + perfect golden ring pulse
      sim.slashes.push({
        id: allocId(sim),
        x: p.x,
        z: p.z,
        angle: p.facing,
        comboStep: 2,
        isParryArc: true,
        age: 0,
        duration: 0.28,
        radius: PARRY_CONSTANTS.arcRadius,
      });
      sim.parryRings.push({
        id: allocId(sim),
        x: p.x,
        z: p.z,
        age: 0,
        duration: 0.42,
        perfect: true,
      });
    }

    triggerHitstop(sim, PARRY_HITSTOP_SEC);
    sim.chromaticTimer = Math.max(sim.chromaticTimer, 0.11);
    const dirX = b.x - p.x;
    const dirZ = b.z - p.z;
    addCameraShake(sim, Math.min(0.62, 0.34 + reflectedCount * 0.06), dirX, dirZ);
    pushAudio(sim, 'parry_success', Math.min(1.4, 0.9 + reflectedCount * 0.1), sim.stats.parryStreak);

    if (
      sim.stats.parryStreak === 4 ||
      sim.stats.parryStreak === 8 ||
      sim.stats.parryStreak === 12
    ) {
      pushComms(sim, `OP: PARRY SYNC x${sim.stats.parryStreak}`, 68, 2.8);
    }
  }

  return reflectedCount;
}

function updatePlayer(sim: SimulationState, input: InputState, dt: number): void {
  const p = sim.player;
  const b = sim.boss;

  // Timers
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.slashCooldown = Math.max(0, p.slashCooldown - dt);
  p.parryRecoveryTimer = Math.max(0, p.parryRecoveryTimer - dt);
  p.parryRingTimer = Math.max(0, p.parryRingTimer - dt);
  p.parrySuccessFlash = Math.max(0, p.parrySuccessFlash - dt);
  p.slashComboResetTimer = Math.max(0, p.slashComboResetTimer - dt);
  if (p.slashComboResetTimer <= 0 && p.slashTimer <= 0) {
    p.slashComboStep = 0;
  }

  // Input buffering
  if (input.parryPressed) p.parryBufferTimer = PARRY_CONSTANTS.inputBuffer;
  else p.parryBufferTimer = Math.max(0, p.parryBufferTimer - dt);

  if (input.slashPressed) p.slashBufferTimer = PLAYER_CONSTANTS.slashBuffer;
  else p.slashBufferTimer = Math.max(0, p.slashBufferTimer - dt);

  if (input.dashPressed) p.dashBufferTimer = PLAYER_CONSTANTS.dashBuffer;
  else p.dashBufferTimer = Math.max(0, p.dashBufferTimer - dt);

  // Stamina regen
  if (p.staminaRegenDelay > 0) {
    p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);
  } else {
    p.stamina = Math.min(p.maxStamina, p.stamina + PLAYER_CONSTANTS.staminaRegenRate * dt);
  }

  // Aim facing
  if (input.hasAim) {
    const adx = input.aimX - p.x;
    const adz = input.aimZ - p.z;
    if (adx * adx + adz * adz > 0.01) {
      p.facing = Math.atan2(adz, adx);
    }
  } else if (Math.hypot(input.moveX, input.moveZ) > 0.1) {
    p.facing = Math.atan2(input.moveZ, input.moveX);
  }

  // 1. Trigger Parry (highest responsiveness priority, can cancel slash recovery!)
  if (
    p.parryBufferTimer > 0 &&
    p.parryActiveTimer <= 0 &&
    p.parryRecoveryTimer <= 0 &&
    p.dashTimer <= 0
  ) {
    p.parryBufferTimer = 0;
    p.parryActiveTimer = PARRY_CONSTANTS.activeDuration;
    p.parryHitThisWindow = false;
    p.parryRingTimer = 0.34;
    p.slashTimer = 0;

    sim.parryRings.push({
      id: allocId(sim),
      x: p.x,
      z: p.z,
      age: 0,
      duration: 0.36,
      perfect: false,
    });
    sim.slashes.push({
      id: allocId(sim),
      x: p.x,
      z: p.z,
      angle: p.facing,
      comboStep: 1,
      isParryArc: true,
      age: 0,
      duration: 0.22,
      radius: 3.3,
    });

    const reflected = executeParryDeflection(sim);
    if (reflected === 0) {
      pushAudio(sim, 'parry_whiff', 0.85);
    }
  }

  // 2. Trigger Dash
  if (
    p.dashBufferTimer > 0 &&
    p.dashTimer <= 0 &&
    p.dashCooldown <= 0 &&
    p.stamina >= PLAYER_CONSTANTS.dashCost
  ) {
    p.dashBufferTimer = 0;
    p.stamina -= PLAYER_CONSTANTS.dashCost;
    p.staminaRegenDelay = PLAYER_CONSTANTS.staminaRegenDelay;
    p.dashTimer = PLAYER_CONSTANTS.dashDuration;
    p.dashCooldown = PLAYER_CONSTANTS.dashDuration + PLAYER_CONSTANTS.dashCooldown;
    p.invulnTimer = Math.max(p.invulnTimer, PLAYER_CONSTANTS.dashInvulnDuration);
    p.parryActiveTimer = 0;
    p.slashTimer = 0;

    const moveLen = Math.hypot(input.moveX, input.moveZ);
    if (moveLen > 0.1) {
      p.dashDirX = input.moveX / moveLen;
      p.dashDirZ = input.moveZ / moveLen;
    } else {
      p.dashDirX = Math.cos(p.facing);
      p.dashDirZ = Math.sin(p.facing);
    }
    pushAudio(sim, 'dash', 1);
  }

  // 3. Trigger Katana Slash Combo
  if (
    p.slashBufferTimer > 0 &&
    p.slashTimer <= 0 &&
    p.slashCooldown <= 0 &&
    p.dashTimer <= 0 &&
    p.parryActiveTimer <= 0
  ) {
    p.slashBufferTimer = 0;
    const step = p.slashComboStep;
    p.slashTimer = PLAYER_CONSTANTS.slashDuration;
    p.slashCooldown = step === 2 ? 0.34 : PLAYER_CONSTANTS.slashCooldown;
    p.slashComboResetTimer = PLAYER_CONSTANTS.slashComboReset;
    p.slashHitBossThisSwing = false;

    // Slight forward combat lunge
    const lunge = step === 2 ? 0.95 : 0.55;
    const lunged = resolveArenaCollision(
      p.x + Math.cos(p.facing) * lunge,
      p.z + Math.sin(p.facing) * lunge,
      PLAYER_CONSTANTS.radius,
    );
    p.x = lunged.x;
    p.z = lunged.z;

    sim.slashes.push({
      id: allocId(sim),
      x: p.x,
      z: p.z,
      angle: p.facing,
      comboStep: step,
      isParryArc: false,
      age: 0,
      duration: step === 2 ? 0.24 : 0.18,
      radius: step === 2 ? PLAYER_CONSTANTS.slashRange + 0.45 : PLAYER_CONSTANTS.slashRange,
    });

    p.slashComboStep = ((step + 1) % 3) as 0 | 1 | 2;
    pushAudio(sim, 'slash', step === 2 ? 1.2 : 0.95);
  }

  // Active Parry window continues scanning for incoming orbs!
  // Timer decay & whiff recovery run after projectile stepping so final-tick hits still parry.
  if (p.parryActiveTimer > 0) {
    executeParryDeflection(sim);
  }

  // Active Katana Slash melee hitbox check against Boss
  if (p.slashTimer > 0) {
    p.slashTimer = Math.max(0, p.slashTimer - dt);
    if (!p.slashHitBossThisSwing && b.y < 1.8 && b.state !== 'defeated') {
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const dist = Math.hypot(dx, dz);
      const comboIdx = (p.slashComboStep + 2) % 3; // step that just fired
      const reach =
        (comboIdx === 2 ? PLAYER_CONSTANTS.slashRange + 0.45 : PLAYER_CONSTANTS.slashRange) +
        b.radius;
      if (dist <= reach) {
        const angleToBoss = Math.atan2(dz, dx);
        const angleDiff = Math.abs(normalizeAngle(angleToBoss - p.facing));
        if (angleDiff <= PLAYER_CONSTANTS.slashHalfAngle || dist <= b.radius + 1.1) {
          p.slashHitBossThisSwing = true;
          p.stamina = Math.min(p.maxStamina, p.stamina + 9);
          const dmg = PLAYER_CONSTANTS.slashDamage[comboIdx];
          const stag = PLAYER_CONSTANTS.slashStagger[comboIdx];
          const hitX = p.x + (dx / (dist || 1)) * Math.min(dist, reach * 0.6);
          const hitZ = p.z + (dz / (dist || 1)) * Math.min(dist, reach * 0.6);
          damageBoss(sim, dmg, stag, hitX, hitZ, true);
          pushAudio(sim, 'slash_hit', b.state === 'staggered' ? 1.35 : 1.0);
          triggerHitstop(sim, b.state === 'staggered' ? 0.048 : 0.032);
          addCameraShake(sim, b.state === 'staggered' ? 0.34 : 0.18, dx, dz);
        }
      }
    }
  }

  // Locomotion
  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.vx = p.dashDirX * PLAYER_CONSTANTS.dashSpeed;
    p.vz = p.dashDirZ * PLAYER_CONSTANTS.dashSpeed;
  } else {
    const moveLen = Math.hypot(input.moveX, input.moveZ);
    const speedScale =
      p.parryActiveTimer > 0 ? 0.45 : p.slashTimer > 0 ? 0.55 : 1.0;
    if (moveLen > 0.05) {
      const nx = input.moveX / Math.max(1, moveLen);
      const nz = input.moveZ / Math.max(1, moveLen);
      p.vx = nx * PLAYER_CONSTANTS.moveSpeed * speedScale;
      p.vz = nz * PLAYER_CONSTANTS.moveSpeed * speedScale;
    } else {
      p.vx *= 0.68;
      p.vz *= 0.68;
      if (Math.hypot(p.vx, p.vz) < 0.05) {
        p.vx = 0;
        p.vz = 0;
      }
    }
  }

  let nextX = p.x + p.vx * dt;
  let nextZ = p.z + p.vz * dt;

  // Soft body separation against boss when boss is grounded
  if (b.y < 1.5 && b.state !== 'defeated') {
    const dx = nextX - b.x;
    const dz = nextZ - b.z;
    const minDist = PLAYER_CONSTANTS.radius + b.radius * 0.85;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist && dist > 0.0001) {
      const push = minDist - dist;
      nextX += (dx / dist) * push;
      nextZ += (dz / dist) * push;
    }
  }

  const resolved = resolveArenaCollision(nextX, nextZ, PLAYER_CONSTANTS.radius);
  p.x = resolved.x;
  p.z = resolved.z;

  // Check recessed water channel & live electrification
  p.inWater = isPointInWater(p.x, p.z);
  if (p.inWater && sim.waterLiveTimer > 0) {
    p.waterShockTick += dt;
    if (p.waterShockTick >= 0.16) {
      p.waterShockTick = 0;
      damagePlayer(sim, p.x, p.z + (p.z >= 0 ? 2 : -2), 'water');
    }
  } else {
    p.waterShockTick = 0;
  }

  // Check Phase-2 commuter train electric slipstream along the active rail edge
  if (sim.train.slipstreamTimer > 0 && isPointInTrainSlipstream(p.x, p.z, sim.train.side)) {
    damagePlayer(sim, p.x, sim.train.side * ARENA_BOUNDS.railZ, 'train');
  }
}

function updateProjectilesAndHazards(sim: SimulationState, dt: number): void {
  const p = sim.player;
  const b = sim.boss;

  // Projectiles: iterate defensively and track stepped IDs because damageBoss() can clear/shrink
  // sim.projectiles on Stagger Break or Boss Defeat mid-loop without double-stepping survivors!
  const steppedProjectileIds = new Set<number>();
  for (let i = sim.projectiles.length - 1; i >= 0; i--) {
    if (sim.mode !== 'playing') break;
    if (i >= sim.projectiles.length) {
      i = sim.projectiles.length - 1;
      if (i < 0) break;
    }
    const proj = sim.projectiles[i];
    if (!proj || steppedProjectileIds.has(proj.id)) continue;
    steppedProjectileIds.add(proj.id);

    proj.age += dt;
    proj.x += proj.vx * dt;
    proj.z += proj.vz * dt;

    // Slight gentle homing correction on reflected cyan bolts so they feel ultra-reliable
    if (proj.owner === 'reflected' && b.state !== 'defeated') {
      const dx = b.x - proj.x;
      const dz = b.z - proj.z;
      const dist = Math.hypot(dx, dz) || 1;
      const desiredVx = (dx / dist) * PARRY_CONSTANTS.reflectedSpeed;
      const desiredVz = (dz / dist) * PARRY_CONSTANTS.reflectedSpeed;
      proj.vx += (desiredVx - proj.vx) * Math.min(1, dt * 11);
      proj.vz += (desiredVz - proj.vz) * Math.min(1, dt * 11);
    }

    // Out of bounds / expiry / cover pillar collision
    const outOfBounds =
      proj.age >= proj.maxAge ||
      Math.abs(proj.x) > 22 ||
      Math.abs(proj.z) > 15;
    if (outOfBounds) {
      sim.projectiles.splice(i, 1);
      continue;
    }

    if (proj.owner === 'boss' && hitsArenaPillar(proj.x, proj.z, proj.radius)) {
      spawnSparks(sim, proj.x, 0.9, proj.z, 3, 'laser', 5);
      sim.projectiles.splice(i, 1);
      continue;
    }

    // Boss projectile vs Player
    if (proj.owner === 'boss') {
      const dist = Math.hypot(proj.x - p.x, proj.z - p.z);
      if (dist <= proj.radius + PLAYER_CONSTANTS.radius * 0.85) {
        if (p.parryActiveTimer > 0 && proj.parryable) {
          executeParryDeflection(sim);
          continue;
        }
        if (p.invulnTimer <= 0) {
          sim.projectiles.splice(i, 1);
          damagePlayer(sim, proj.x, proj.z, 'projectile');
          if (sim.mode !== 'playing') break;
          continue;
        }
      }
    } else {
      // Reflected cyan bolt vs Boss
      if (b.state !== 'defeated' && b.y < 3.5) {
        const dist = Math.hypot(proj.x - b.x, proj.z - b.z);
        if (dist <= proj.radius + b.radius) {
          // Remove bolt BEFORE damageBoss so Stagger Break / Boss Defeat array mutations stay safe
          sim.projectiles.splice(i, 1);
          damageBoss(sim, proj.damage, proj.staggerDamage, proj.x, proj.z, false);
          pushAudio(sim, 'boss_bolt_hit', 1.0 + proj.parryPower * 0.04);
          addCameraShake(sim, 0.22, proj.vx, proj.vz);
          if (sim.mode !== 'playing') break;
          i = Math.min(i, sim.projectiles.length);
          continue;
        }
      }
    }
  }

  if (p.parryActiveTimer > 0) {
    if (sim.mode === 'playing') {
      executeParryDeflection(sim);
    }
    p.parryActiveTimer = Math.max(0, p.parryActiveTimer - dt);
    if (p.parryActiveTimer <= 0 && !p.parryHitThisWindow) {
      p.parryRecoveryTimer = PARRY_CONSTANTS.whiffRecovery;
    }
  }

  if (sim.mode !== 'playing') return;

  // Sweeping amber laser vs Player
  if (sim.laser.active) {
    const seg = pointToSegmentDistance(
      p.x,
      p.z,
      sim.laser.originX,
      sim.laser.originZ,
      sim.laser.impactX,
      sim.laser.impactZ,
    );
    if (seg.dist <= sim.laser.width * 0.55 + PLAYER_CONSTANTS.radius * 0.8) {
      damagePlayer(sim, seg.closestX, seg.closestZ, 'laser');
      if (sim.mode !== 'playing') return;
    }
  }

  // Expanding shockwave rings vs Player
  for (let i = sim.shockwaves.length - 1; i >= 0; i--) {
    if (sim.mode !== 'playing') break;
    const sw = sim.shockwaves[i];
    if (!sw) continue;
    sw.radius += sw.speed * dt;
    if (!sw.hitPlayer) {
      const dist = Math.hypot(p.x - sw.x, p.z - sw.z);
      if (Math.abs(dist - sw.radius) <= sw.thickness * 0.55 + PLAYER_CONSTANTS.radius * 0.7) {
        if (p.invulnTimer <= 0) {
          sw.hitPlayer = true;
          damagePlayer(sim, sw.x, sw.z, 'shockwave');
          if (sim.mode !== 'playing') break;
        }
      }
    }
    if (sw.radius >= sw.maxRadius) {
      sim.shockwaves.splice(i, 1);
    }
  }
}

function updateTransientEffects(sim: SimulationState, dt: number): void {
  for (let i = sim.slashes.length - 1; i >= 0; i--) {
    const s = sim.slashes[i];
    s.age += dt;
    if (s.age >= s.duration) sim.slashes.splice(i, 1);
  }

  for (let i = sim.parryRings.length - 1; i >= 0; i--) {
    const r = sim.parryRings[i];
    r.age += dt;
    if (r.age >= r.duration) sim.parryRings.splice(i, 1);
  }

  for (let i = sim.sparks.length - 1; i >= 0; i--) {
    const sp = sim.sparks[i];
    sp.age += dt;
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.z += sp.vz * dt;
    sp.vy -= 18 * dt;
    if (sp.y < 0.05) {
      sp.y = 0.05;
      sp.vy *= -0.35;
      sp.vx *= 0.72;
      sp.vz *= 0.72;
    }
    if (sp.age >= sp.duration) sim.sparks.splice(i, 1);
  }
}

/**
 * Advances the deterministic simulation by one fixed step (default 1/60s).
 */
export function stepSimulation(
  sim: SimulationState,
  input: InputState,
  dt: number = SIM_FIXED_DT,
): void {
  sim.time += dt;
  sim.tickCount += 1;

  // Decay screen FX smoothly even during hitstop / non-playing states
  sim.chromaticTimer = Math.max(0, sim.chromaticTimer - dt);
  sim.cameraShake = Math.max(0, sim.cameraShake - dt * 2.8);
  sim.hitstopCooldown = Math.max(0, sim.hitstopCooldown - dt);

  if (sim.comms.ttl > 0 && sim.comms.ttl < 900) {
    sim.comms.ttl = Math.max(0, sim.comms.ttl - dt);
    if (sim.comms.ttl <= 0) {
      sim.comms.priority = 0;
    }
  }

  // Title / Paused / Victory / Defeat keep ambient visual effects alive
  if (sim.mode === 'paused') {
    return;
  }

  if (sim.mode === 'title') {
    // Live atmospheric rain showcase: boss faces protagonist with subtle visor glow
    sim.boss.visorGlow = 0.75 + 0.25 * Math.sin(sim.time * 3.5);
    sim.boss.facing = Math.atan2(sim.player.z - sim.boss.z, sim.player.x - sim.boss.x);
    sim.player.facing = Math.atan2(sim.boss.z - sim.player.z, sim.boss.x - sim.player.x);
    updateTransientEffects(sim, dt);
    return;
  }

  if (sim.mode === 'victory' || sim.mode === 'defeat') {
    updateTransientEffects(sim, dt);
    return;
  }

  // Hitstop freezes combat movement & timers while keeping camera shake / chromatic pulse crisp!
  if (sim.hitstopTimer > 0) {
    if (input.parryPressed) sim.player.parryBufferTimer = PARRY_CONSTANTS.inputBuffer;
    if (input.slashPressed) sim.player.slashBufferTimer = PLAYER_CONSTANTS.slashBuffer;
    if (input.dashPressed) sim.player.dashBufferTimer = PLAYER_CONSTANTS.dashBuffer;
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    return;
  }

  sim.combatTime += dt;
  sim.stats.clearTime = sim.combatTime;

  if (sim.waterLiveTimer > 0) {
    sim.waterLiveTimer = Math.max(0, sim.waterLiveTimer - dt);
  }

  const cb = makeBossCallbacks(sim);
  updatePlayer(sim, input, dt);
  if (sim.mode !== 'playing') {
    updateTransientEffects(sim, dt);
    return;
  }

  updateBossAI(sim, dt, cb);
  updateCommuterTrain(sim, dt, cb);
  updateProjectilesAndHazards(sim, dt);
  updateTransientEffects(sim, dt);
}
