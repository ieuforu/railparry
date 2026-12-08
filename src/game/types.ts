export interface Vec2 {
  x: number;
  z: number;
}

export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type BossPhase = 1 | 2;

export type BossStateKind =
  | 'idle'
  | 'reposition'
  | 'telegraph_fan'
  | 'attack_fan'
  | 'telegraph_ring'
  | 'attack_ring'
  | 'telegraph_laser'
  | 'attack_laser'
  | 'phase_transition'
  | 'telegraph_spiral'
  | 'attack_spiral'
  | 'telegraph_leap'
  | 'attack_leap_air'
  | 'attack_leap_slam'
  | 'staggered'
  | 'stagger_recover'
  | 'defeated';

export type ProjectileOwner = 'boss' | 'reflected';

export interface Projectile {
  id: number;
  owner: ProjectileOwner;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  parryable: boolean;
  damage: number;
  staggerDamage: number;
  age: number;
  maxAge: number;
  /** Streak count that created this reflected bolt (scales color/size/damage). */
  parryPower: number;
}

export interface ShockwaveRing {
  id: number;
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  speed: number;
  thickness: number;
  damage: number;
  hitPlayer: boolean;
}

export interface SlashEffect {
  id: number;
  x: number;
  z: number;
  angle: number;
  comboStep: 0 | 1 | 2;
  isParryArc: boolean;
  age: number;
  duration: number;
  radius: number;
}

export interface ParryRingEffect {
  id: number;
  x: number;
  z: number;
  age: number;
  duration: number;
  perfect: boolean;
}

export interface SparkBurst {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  kind: 'parry' | 'hit' | 'laser' | 'electric' | 'stagger' | 'train';
  age: number;
  duration: number;
  scale: number;
}

export interface LaserState {
  active: boolean;
  telegraphing: boolean;
  originX: number;
  originZ: number;
  angle: number;
  startAngle: number;
  endAngle: number;
  length: number;
  width: number;
  impactX: number;
  impactZ: number;
  hittingWater: boolean;
}

export interface TrainState {
  active: boolean;
  warning: boolean;
  side: -1 | 1; // -1 = upper-left rail (-Z), +1 = lower-right rail (+Z)
  x: number;
  direction: -1 | 1;
  warningTimer: number;
  slipstreamTimer: number;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number; // radians in XZ plane (atan2(dz, dx))
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  invulnTimer: number;
  hitFlashTimer: number;

  // Dash
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;

  // Katana slash combo
  slashTimer: number;
  slashCooldown: number;
  slashComboStep: 0 | 1 | 2;
  slashComboResetTimer: number;
  slashHitBossThisSwing: boolean;

  // Parry
  parryActiveTimer: number;
  parryRecoveryTimer: number;
  parryHitThisWindow: boolean;
  parryRingTimer: number;
  parrySuccessFlash: number;

  // Input buffers
  parryBufferTimer: number;
  slashBufferTimer: number;
  dashBufferTimer: number;

  // Surface status
  inWater: boolean;
  waterShockTick: number;
}

export interface BossState {
  x: number;
  z: number;
  y: number; // elevated during leap
  vx: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  staggerDecayDelay: number;
  staggerPunishTaken: number;
  phase: BossPhase;
  state: BossStateKind;
  stateTimer: number;
  stateDuration: number;
  attackIndex: number;
  burstStep: number;
  burstTimer: number;
  spiralAngle: number;
  leapStartX: number;
  leapStartZ: number;
  leapTargetX: number;
  leapTargetZ: number;
  hitFlashTimer: number;
  cannonGlow: number;
  visorGlow: number;
  radius: number;
}

export type AudioEventType =
  | 'parry_success'
  | 'parry_whiff'
  | 'slash'
  | 'slash_hit'
  | 'dash'
  | 'player_hit'
  | 'boss_fire'
  | 'boss_bolt_hit'
  | 'laser_charge'
  | 'laser_fire'
  | 'water_live'
  | 'stagger_break'
  | 'phase_two'
  | 'leap_slam'
  | 'train_warning'
  | 'train_pass'
  | 'victory'
  | 'defeat';

export interface AudioEvent {
  type: AudioEventType;
  intensity?: number;
  streak?: number;
}

export interface CommsMessage {
  text: string;
  priority: number;
  ttl: number;
  id: number;
}

export interface InputState {
  moveX: number; // world-space normalized X input
  moveZ: number; // world-space normalized Z input
  aimX: number; // world-space aim target X
  aimZ: number; // world-space aim target Z
  hasAim: boolean;
  parryPressed: boolean;
  slashPressed: boolean;
  dashPressed: boolean;
}

export type RunRank = 'S' | 'A' | 'B' | 'C';

export interface RunStats {
  clearTime: number;
  totalParries: number;
  parryStreak: number;
  maxParryStreak: number;
  damageTaken: number;
  staggersTriggered: number;
  rank: RunRank;
}

export interface SimulationState {
  mode: GameMode;
  time: number;
  combatTime: number;
  tickCount: number;
  hitstopTimer: number;
  hitstopCooldown: number;
  chromaticTimer: number;
  cameraShake: number;
  cameraShakeDirX: number;
  cameraShakeDirZ: number;
  waterLiveTimer: number;
  trainCooldown: number;
  nextEntityId: number;
  player: PlayerState;
  boss: BossState;
  laser: LaserState;
  train: TrainState;
  projectiles: Projectile[];
  shockwaves: ShockwaveRing[];
  slashes: SlashEffect[];
  parryRings: ParryRingEffect[];
  sparks: SparkBurst[];
  comms: CommsMessage;
  audioQueue: AudioEvent[];
  stats: RunStats;
  /** Tracks whether first volley comms hint has played */
  hintedParryVolley: boolean;
  hintedArmorFracture: boolean;
  hintedLowHp: boolean;
}

export const SIM_FIXED_DT = 1 / 60;
export const PARRY_HITSTOP_SEC = 0.055; // 55ms crisp hitstop
export const STAGGER_HITSTOP_SEC = 0.095;
export const PLAYER_HIT_HITSTOP_SEC = 0.075;
