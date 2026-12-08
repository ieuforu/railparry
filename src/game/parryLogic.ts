import type { BossState, PlayerState, Projectile, RunRank } from './types';

export const PARRY_CONSTANTS = {
  activeDuration: 0.24, // generous, ultra-crisp 240ms parry window
  whiffRecovery: 0.34,
  inputBuffer: 0.14,
  innerRadius: 2.35, // 360-degree inner defensive ring
  arcRadius: 4.15, // forward katana crescent reach
  arcHalfAngle: (112 * Math.PI) / 180,
  staminaReward: 22,
  reflectedSpeed: 34.0,
  reflectedRadius: 0.42,
  reflectedBaseDamage: 26,
  reflectedBaseStagger: 14,
  maxStreakDamageBonus: 0.4,
} as const;

/**
 * Normalizes an angle delta into [-PI, PI].
 */
export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Determines whether a boss projectile falls within the protagonist's active
 * golden parry ring or forward crescent ink-slash arc.
 */
export function isProjectileInParryZone(player: PlayerState, proj: Projectile): boolean {
  if (proj.owner !== 'boss' || !proj.parryable) return false;

  const dx = proj.x - player.x;
  const dz = proj.z - player.z;
  const dist = Math.hypot(dx, dz);

  // Inner 360-degree geometric ring protects against close surround bullets
  if (dist <= PARRY_CONSTANTS.innerRadius + proj.radius) {
    return true;
  }

  // Extended forward katana crescent arc
  if (dist <= PARRY_CONSTANTS.arcRadius + proj.radius) {
    const angleToProj = Math.atan2(dz, dx);
    const diff = Math.abs(normalizeAngle(angleToProj - player.facing));
    return diff <= PARRY_CONSTANTS.arcHalfAngle;
  }

  return false;
}

/**
 * Creates a supercharged electric cyan-white reflected counter-bolt aimed
 * straight back at 03 // RAIL WARDEN.
 */
export function createReflectedBolt(
  id: number,
  originX: number,
  originZ: number,
  boss: BossState,
  streak: number,
): Projectile {
  const dx = boss.x - originX;
  const dz = boss.z - originZ;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;

  const streakMult = 1 + Math.min(PARRY_CONSTANTS.maxStreakDamageBonus, (streak - 1) * 0.05);
  const damage = Math.round(PARRY_CONSTANTS.reflectedBaseDamage * streakMult);
  const staggerDamage = Math.round(
    PARRY_CONSTANTS.reflectedBaseStagger * (1 + Math.min(0.3, (streak - 1) * 0.03)),
  );

  return {
    id,
    owner: 'reflected',
    x: originX,
    z: originZ,
    vx: nx * PARRY_CONSTANTS.reflectedSpeed,
    vz: nz * PARRY_CONSTANTS.reflectedSpeed,
    radius: PARRY_CONSTANTS.reflectedRadius,
    parryable: false,
    damage,
    staggerDamage,
    age: 0,
    maxAge: 2.2,
    parryPower: Math.min(12, streak),
  };
}

/**
 * Computes end-of-fight rank based on victory status, parries landed,
 * damage taken, and clear time.
 */
export function computeRunRank(
  victory: boolean,
  clearTime: number,
  totalParries: number,
  damageTaken: number,
): RunRank {
  if (!victory) return 'C';
  if (damageTaken === 0 && totalParries >= 6) return 'S';
  if (damageTaken <= 1 && (totalParries >= 10 || clearTime <= 80)) return 'S';
  if (clearTime <= 125 && totalParries >= 5 && damageTaken <= 2) return 'A';
  return 'B';
}
