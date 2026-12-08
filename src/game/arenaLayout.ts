export interface PillarObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: 'bollard' | 'pillar';
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  deckHalfZ: number;
  waterOuterZ: number;
  railZ: number;
}

export const ARENA_BOUNDS: ArenaBounds = {
  minX: -14.8,
  maxX: 14.8,
  minZ: -8.6,
  maxZ: 8.6,
  deckHalfZ: 4.85,
  waterOuterZ: 9.2,
  railZ: 12.1,
};

/**
 * Four weathered concrete cover blocks/bollards matching the aqueduct silhouette
 * without obstructing central sightlines or trapping the player.
 */
export const ARENA_PILLARS: readonly PillarObstacle[] = [
  { id: 'nw-bollard', x: -9.8, z: -4.2, radius: 0.95, height: 2.3, kind: 'bollard' },
  { id: 'sw-bollard', x: -8.6, z: 4.35, radius: 0.95, height: 1.9, kind: 'bollard' },
  { id: 'se-bollard', x: 6.4, z: 6.5, radius: 1.15, height: 2.6, kind: 'bollard' },
  { id: 'ne-bollard', x: 11.4, z: -4.1, radius: 0.95, height: 2.2, kind: 'bollard' },
];

/**
 * Returns true if the XZ coordinate lies inside one of the shallow side water channels
 * or the broken concrete fracture inlet on the lower-right (+Z) deck edge.
 */
export function isPointInWater(x: number, z: number): boolean {
  const absZ = Math.abs(z);
  if (absZ > ARENA_BOUNDS.deckHalfZ && absZ <= ARENA_BOUNDS.waterOuterZ) {
    return true;
  }
  // Broken concrete notch where the +Z water channel laps inward near boss position
  if (z > 3.55 && z <= ARENA_BOUNDS.deckHalfZ + 0.1 && x > 1.2 && x < 7.4) {
    const dx = (x - 4.3) / 3.1;
    const dz = (z - 4.85) / 1.35;
    if (dx * dx + dz * dz < 1.0) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the visual deck/water elevation at a given XZ point.
 */
export function getFloorHeight(x: number, z: number): number {
  return isPointInWater(x, z) ? -0.22 : 0.0;
}

/**
 * Clamps a circular actor inside walkable arena limits and resolves collision
 * against all cover pillars.
 */
export function resolveArenaCollision(
  x: number,
  z: number,
  actorRadius: number,
): { x: number; z: number } {
  let nx = Math.max(ARENA_BOUNDS.minX + actorRadius, Math.min(ARENA_BOUNDS.maxX - actorRadius, x));
  let nz = Math.max(ARENA_BOUNDS.minZ + actorRadius, Math.min(ARENA_BOUNDS.maxZ - actorRadius, z));

  for (const pillar of ARENA_PILLARS) {
    const dx = nx - pillar.x;
    const dz = nz - pillar.z;
    const minDist = actorRadius + pillar.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = (minDist - dist) / dist;
        nx += dx * push;
        nz += dz * push;
      } else {
        nx += minDist;
      }
    }
  }

  // Re-clamp outer bounds after pillar resolution
  nx = Math.max(ARENA_BOUNDS.minX + actorRadius, Math.min(ARENA_BOUNDS.maxX - actorRadius, nx));
  nz = Math.max(ARENA_BOUNDS.minZ + actorRadius, Math.min(ARENA_BOUNDS.maxZ - actorRadius, nz));
  return { x: nx, z: nz };
}

/**
 * Checks whether a projectile circle intersects any solid cover pillar.
 */
export function hitsArenaPillar(x: number, z: number, radius: number): boolean {
  for (const pillar of ARENA_PILLARS) {
    const dx = x - pillar.x;
    const dz = z - pillar.z;
    const sumR = radius + pillar.radius;
    if (dx * dx + dz * dz <= sumR * sumR) {
      return true;
    }
  }
  return false;
}

/**
 * Computes shortest distance from point (px, pz) to line segment (ax, az)-(bx, bz),
 * along with closest point parameter t in [0, 1].
 */
export function pointToSegmentDistance(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number; closestX: number; closestZ: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  }
  const closestX = ax + abx * t;
  const closestZ = az + abz * t;
  const dx = px - closestX;
  const dz = pz - closestZ;
  return { dist: Math.sqrt(dx * dx + dz * dz), t, closestX, closestZ };
}

/**
 * Checks if a point is inside the train's active electric slipstream zone
 * along the outer water channel adjacent to the active track.
 */
export function isPointInTrainSlipstream(x: number, z: number, side: -1 | 1): boolean {
  if (x < ARENA_BOUNDS.minX || x > ARENA_BOUNDS.maxX) return false;
  if (side === -1) {
    return z <= -5.5;
  }
  return z >= 5.5;
}
