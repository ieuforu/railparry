import { describe, expect, it } from 'vitest';
import { computeThumbstickVector } from '../../ui/TouchControls';
import { isPointInWater } from '../arenaLayout';
import { BOSS_CONSTANTS } from '../bossAI';
import { computeRunRank } from '../parryLogic';
import {
  PLAYER_CONSTANTS,
  createInitialSimulation,
  startNewRun,
  stepSimulation,
} from '../simulation';
import type { InputState } from '../types';
import { PARRY_HITSTOP_SEC, SIM_FIXED_DT } from '../types';

function neutralInput(overrides: Partial<InputState> = {}): InputState {
  return {
    moveX: 0,
    moveZ: 0,
    aimX: 6,
    aimZ: 0,
    hasAim: true,
    parryPressed: false,
    slashPressed: false,
    dashPressed: false,
    ...overrides,
  };
}

describe('RailParry core 60Hz simulation', () => {
  it('reflects incoming boss orbs into cyan counter-bolts with 55ms hitstop and boss stagger buildup', () => {
    const sim = createInitialSimulation('playing');
    sim.player.x = -4;
    sim.player.z = 0;
    sim.player.facing = 0;
    sim.player.stamina = 40;
    sim.boss.x = 6;
    sim.boss.z = 0;

    // Place a parryable vermilion orb directly in front of the player
    sim.projectiles.push({
      id: 99,
      owner: 'boss',
      x: -1.8,
      z: 0,
      vx: -11,
      vz: 0,
      radius: 0.34,
      parryable: true,
      damage: 1,
      staggerDamage: 0,
      age: 0,
      maxAge: 4,
      parryPower: 0,
    });

    stepSimulation(sim, neutralInput({ parryPressed: true }), SIM_FIXED_DT);

    expect(sim.stats.totalParries).toBe(1);
    expect(sim.stats.parryStreak).toBe(1);
    expect(sim.hitstopTimer).toBeCloseTo(PARRY_HITSTOP_SEC, 4);
    expect(sim.player.stamina).toBeGreaterThan(40);
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].owner).toBe('reflected');
    expect(sim.projectiles[0].vx).toBeGreaterThan(20);

    // Advance simulation past hitstop until reflected bolt strikes 03 // RAIL WARDEN
    const initialBossHp = sim.boss.hp;
    for (let i = 0; i < 45; i++) {
      stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    }

    expect(sim.boss.hp).toBeLessThan(initialBossHp);
    expect(sim.boss.stagger).toBeGreaterThan(0);
  });

  it('triggers STAGGER BREAK at 100 stagger, clears boss bullets, and doubles katana punish damage', () => {
    const sim = createInitialSimulation('playing');
    sim.player.x = 3.6;
    sim.player.z = 0;
    sim.boss.x = 6.0;
    sim.boss.z = 0;
    sim.boss.stagger = BOSS_CONSTANTS.maxStagger - 5;

    // Seed an active boss bullet to confirm stagger break clears enemy projectiles
    sim.projectiles.push({
      id: 200,
      owner: 'boss',
      x: -2,
      z: 1,
      vx: -10,
      vz: 0,
      radius: 0.34,
      parryable: true,
      damage: 1,
      staggerDamage: 0,
      age: 0,
      maxAge: 4,
      parryPower: 0,
    });

    // Land a reflected bolt to push stagger over 100
    sim.projectiles.push({
      id: 201,
      owner: 'reflected',
      x: 5.0,
      z: 0,
      vx: 34,
      vz: 0,
      radius: 0.42,
      parryable: false,
      damage: 26,
      staggerDamage: 14,
      age: 0,
      maxAge: 2,
      parryPower: 2,
    });

    stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    expect(sim.boss.state).toBe('staggered');
    expect(sim.projectiles.filter((p) => p.owner === 'boss')).toHaveLength(0);
    expect(sim.comms.text).toContain('STAGGER BREAK');

    // Clear hitstop, then deliver a melee katana slash against staggered boss
    sim.hitstopTimer = 0;
    const hpBeforeSlash = sim.boss.hp;
    stepSimulation(sim, neutralInput({ slashPressed: true, aimX: 6, aimZ: 0 }), SIM_FIXED_DT);

    const expectedCritDamage = Math.round(
      PLAYER_CONSTANTS.slashDamage[0] * PLAYER_CONSTANTS.staggerDamageMultiplier,
    );
    expect(hpBeforeSlash - sim.boss.hp).toBe(expectedCritDamage);
  });

  it('grants dash i-frames through boss projectiles while consuming stamina', () => {
    const sim = createInitialSimulation('playing');
    sim.player.x = 0;
    sim.player.z = 0;
    const startStamina = sim.player.stamina;

    // Trigger dash right into an incoming boss orb
    sim.projectiles.push({
      id: 300,
      owner: 'boss',
      x: 0.8,
      z: 0,
      vx: -12,
      vz: 0,
      radius: 0.34,
      parryable: true,
      damage: 1,
      staggerDamage: 0,
      age: 0,
      maxAge: 4,
      parryPower: 0,
    });

    stepSimulation(sim, neutralInput({ moveX: 1, dashPressed: true }), SIM_FIXED_DT);
    for (let i = 0; i < 6; i++) {
      stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    }

    expect(sim.player.hp).toBe(PLAYER_CONSTANTS.maxHp);
    expect(sim.player.stamina).toBeLessThan(startStamina);
  });

  it('electrifies water channels and damages player standing in live water while central deck is safe', () => {
    expect(isPointInWater(0, 0)).toBe(false);
    expect(isPointInWater(0, 6.8)).toBe(true);
    expect(isPointInWater(0, -6.8)).toBe(true);

    const sim = createInitialSimulation('playing');
    sim.waterLiveTimer = 5.0;
    sim.player.x = 0;
    sim.player.z = 0; // Dry deck

    for (let i = 0; i < 20; i++) {
      stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    }
    expect(sim.player.hp).toBe(PLAYER_CONSTANTS.maxHp);

    // Move into live water channel (+Z)
    sim.player.z = 6.8;
    for (let i = 0; i < 15; i++) {
      stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    }
    expect(sim.player.hp).toBe(PLAYER_CONSTANTS.maxHp - 1);
    expect(sim.comms.text).toContain('WATER IS LIVE');
  });

  it('transitions to Phase 2 below 55% HP and triggers the commuter train hazard cycle', () => {
    const sim = createInitialSimulation('playing');
    sim.boss.hp = Math.floor(sim.boss.maxHp * 0.5);
    sim.boss.state = 'idle';
    sim.boss.stateTimer = sim.boss.stateDuration;

    stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    expect(sim.boss.phase).toBe(2);
    expect(sim.boss.state).toBe('phase_transition');

    // Fast-forward cooldown to trigger commuter train warning & pass
    sim.trainCooldown = 0.01;
    stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
    expect(sim.train.warning).toBe(true);
    expect(sim.comms.text).toContain('TRAIN INBOUND');

    // Advance past warning duration so train becomes active
    for (let i = 0; i < 150; i++) {
      stepSimulation(sim, neutralInput(), SIM_FIXED_DT);
      if (sim.train.active) break;
    }
    expect(sim.train.active).toBe(true);
    expect(sim.train.slipstreamTimer).toBeGreaterThan(0);
  });

  it('computes accurate end-of-run ranks and cleanly resets state on rematch', () => {
    expect(computeRunRank(true, 62, 12, 0)).toBe('S');
    expect(computeRunRank(true, 95, 7, 1)).toBe('A');
    expect(computeRunRank(true, 160, 3, 2)).toBe('B');
    expect(computeRunRank(false, 45, 5, 3)).toBe('C');

    const sim = createInitialSimulation('victory');
    sim.stats.totalParries = 18;
    sim.player.hp = 1;
    startNewRun(sim);

    expect(sim.mode).toBe('playing');
    expect(sim.player.hp).toBe(PLAYER_CONSTANTS.maxHp);
    expect(sim.boss.hp).toBe(BOSS_CONSTANTS.maxHp);
    expect(sim.stats.totalParries).toBe(0);
  });

  it('safely handles multi-orb projectile array mutation during Stagger Break and Boss Defeat without crashing', () => {
    // Regression test for crash in updateProjectilesAndHazards when damageBoss shrinks sim.projectiles mid-loop
    const sim = createInitialSimulation('playing');
    sim.boss.x = 6;
    sim.boss.z = 0;
    sim.boss.stagger = BOSS_CONSTANTS.maxStagger - 5;

    // Seed 6 boss orbs + 3 reflected bolts hitting simultaneously (bolt sits at tail index)
    for (let i = 0; i < 6; i++) {
      sim.projectiles.push({
        id: 500 + i,
        owner: 'boss',
        x: -3 + i * 0.5,
        z: 1.5,
        vx: -10,
        vz: 0,
        radius: 0.34,
        parryable: true,
        damage: 1,
        staggerDamage: 0,
        age: 0,
        maxAge: 4,
        parryPower: 0,
      });
    }
    for (let i = 0; i < 3; i++) {
      sim.projectiles.push({
        id: 600 + i,
        owner: 'reflected',
        x: 5.2,
        z: 0,
        vx: 34,
        vz: 0,
        radius: 0.42,
        parryable: false,
        damage: 26,
        staggerDamage: 14,
        age: 0,
        maxAge: 2,
        parryPower: 4,
      });
    }

    expect(() => stepSimulation(sim, neutralInput(), SIM_FIXED_DT)).not.toThrow();
    expect(sim.boss.state).toBe('staggered');
    expect(sim.projectiles.filter((p) => p.owner === 'boss')).toHaveLength(0);

    // Now test Boss Defeat with multiple projectiles in flight simultaneously
    sim.hitstopTimer = 0;
    sim.boss.hp = 20;
    for (let i = 0; i < 5; i++) {
      sim.projectiles.push({
        id: 700 + i,
        owner: 'reflected',
        x: 5.2,
        z: 0,
        vx: 34,
        vz: 0,
        radius: 0.42,
        parryable: false,
        damage: 30,
        staggerDamage: 14,
        age: 0,
        maxAge: 2,
        parryPower: 5,
      });
    }

    expect(() => stepSimulation(sim, neutralInput(), SIM_FIXED_DT)).not.toThrow();
    expect(sim.mode).toBe('victory');
    expect(sim.boss.hp).toBe(0);
    expect(sim.projectiles).toHaveLength(0);
  });

  it('computes deadzone, Y-inversion, and radius clamping cleanly for the mobile virtual thumbstick', () => {
    // Inside deadzone produces zero movement
    const dead = computeThumbstickVector(2, 2);
    expect(dead.x).toBe(0);
    expect(dead.y).toBe(0);

    // Dragging straight UP (negative screen dy) produces +Y = 1 and clamps knob to maxRadius
    const up = computeThumbstickVector(0, -120, 42, 0.12);
    expect(up.x).toBeCloseTo(0, 5);
    expect(up.y).toBeCloseTo(1, 5);
    expect(up.knobY).toBeCloseTo(-42, 5);

    // Dragging diagonally down-right produces normalized clamped vector
    const diag = computeThumbstickVector(80, 80, 42, 0.12);
    expect(diag.x).toBeCloseTo(Math.SQRT1_2, 4);
    expect(diag.y).toBeCloseTo(-Math.SQRT1_2, 4);
    expect(Math.hypot(diag.knobX, diag.knobY)).toBeCloseTo(42, 4);
  });
});
