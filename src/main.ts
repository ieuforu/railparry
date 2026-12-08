import { SoundEngine } from './audio/SoundEngine';
import { createInitialSimulation, startNewRun, stepSimulation } from './game/simulation';
import type { InputState } from './game/types';
import { SIM_FIXED_DT } from './game/types';
import { createSceneRenderer } from './render/SceneRenderer';
import { HudController } from './ui/HudController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const viewportRoot = document.getElementById('viewport-root') as HTMLElement;

const sim = createInitialSimulation('title');
const renderer = createSceneRenderer(canvas);
const audio = new SoundEngine();

// Input state tracking
const heldKeys = new Set<string>();
let pointerClientX = window.innerWidth * 0.62;
let pointerClientY = window.innerHeight * 0.45;
let pointerMoved = false;

let queuedParry = false;
let queuedSlash = false;
let queuedDash = false;

const hud = new HudController({
  onStart: () => {
    audio.unlock();
    startNewRun(sim);
    clearTransientInputs();
  },
  onResume: () => {
    if (sim.mode === 'paused') {
      sim.mode = 'playing';
      clearTransientInputs();
    }
  },
  onRematch: () => {
    audio.unlock();
    startNewRun(sim);
    clearTransientInputs();
  },
  onReturnTitle: () => {
    Object.assign(sim, createInitialSimulation('title'));
    clearTransientInputs();
  },
  onToggleMute: () => {
    audio.unlock();
    return audio.toggleMute();
  },
});

function clearTransientInputs(): void {
  queuedParry = false;
  queuedSlash = false;
  queuedDash = false;
  heldKeys.clear();
}

// Keyboard controls: WASD/Arrows, Space/J Parry, Shift Dash, R Rematch, Esc Pause, M Mute, Enter Start
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  audio.unlock();

  const code = e.code;

  if (code === 'KeyM') {
    const muted = audio.toggleMute();
    hud.syncMuteLabels(muted);
    return;
  }

  if (sim.mode === 'title') {
    if (code === 'Enter' || code === 'Space') {
      e.preventDefault();
      startNewRun(sim);
      clearTransientInputs();
    }
    return;
  }

  if (code === 'KeyR' && (sim.mode === 'playing' || sim.mode === 'paused' || sim.mode === 'victory' || sim.mode === 'defeat')) {
    e.preventDefault();
    startNewRun(sim);
    clearTransientInputs();
    return;
  }

  if (code === 'Escape' && sim.mode === 'playing') {
    e.preventDefault();
    sim.mode = 'paused';
    clearTransientInputs();
    return;
  }

  if (sim.mode !== 'playing') return;

  heldKeys.add(code);

  if (code === 'Space' || code === 'KeyJ') {
    e.preventDefault();
    queuedParry = true;
  } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
    e.preventDefault();
    queuedDash = true;
  }
});

window.addEventListener('keyup', (e) => {
  heldKeys.delete(e.code);
});

window.addEventListener('blur', () => {
  heldKeys.clear();
});

// Mouse aim + Left-Click Katana Slash + Right-Click Parry
canvas.addEventListener('pointermove', (e) => {
  pointerClientX = e.clientX;
  pointerClientY = e.clientY;
  pointerMoved = true;
});

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  pointerClientX = e.clientX;
  pointerClientY = e.clientY;
  pointerMoved = true;

  if (sim.mode !== 'playing') return;

  if (e.button === 0) {
    queuedSlash = true;
  } else if (e.button === 2) {
    e.preventDefault();
    queuedParry = true;
  }
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

window.addEventListener('resize', () => {
  renderer.resize();
});

// Efficient background processing: pause rAF loop when page is hidden or off-screen
let rafId: number | null = null;
let lastFrameMs = performance.now();
let accumulator = 0;
let isVisible = !document.hidden;

function buildInputSnapshot(): InputState {
  let sx = 0;
  let sy = 0;
  if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) sx += 1;
  if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) sx -= 1;
  if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) sy += 1;
  if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) sy -= 1;

  const worldMove = renderer.screenMoveToWorld(sx, sy);
  const aim = pointerMoved ? renderer.screenToWorldAim(pointerClientX, pointerClientY) : null;

  const snapshot: InputState = {
    moveX: worldMove.x,
    moveZ: worldMove.z,
    aimX: aim ? aim.x : sim.boss.x,
    aimZ: aim ? aim.z : sim.boss.z,
    hasAim: pointerMoved && aim !== null,
    parryPressed: queuedParry,
    slashPressed: queuedSlash,
    dashPressed: queuedDash,
  };

  queuedParry = false;
  queuedSlash = false;
  queuedDash = false;
  return snapshot;
}

function frame(nowMs: number): void {
  if (!isVisible) {
    rafId = null;
    return;
  }

  const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  accumulator += rawDt;

  // Fixed 60Hz simulation ticks (capped at 4 steps per frame to avoid spiral of death)
  let steps = 0;
  while (accumulator >= SIM_FIXED_DT && steps < 4) {
    const input = buildInputSnapshot();
    stepSimulation(sim, input, SIM_FIXED_DT);
    accumulator -= SIM_FIXED_DT;
    steps += 1;
  }

  audio.processEvents(sim.audioQueue);
  renderer.render(sim, rawDt);
  hud.update(sim, rawDt);

  rafId = requestAnimationFrame(frame);
}

function startLoop(): void {
  if (rafId === null && isVisible) {
    lastFrameMs = performance.now();
    accumulator = 0;
    rafId = requestAnimationFrame(frame);
  }
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  isVisible = !document.hidden;
  if (isVisible) {
    startLoop();
  } else {
    stopLoop();
    if (sim.mode === 'playing') {
      sim.mode = 'paused';
      hud.update(sim, 0);
    }
  }
});

viewportRoot.addEventListener('contentvisibilityautostatechange', (event) => {
  const skipped = (event as Event & { skipped?: boolean }).skipped;
  if (skipped) {
    isVisible = false;
    stopLoop();
  } else if (!document.hidden) {
    isVisible = true;
    startLoop();
  }
});

// Expose clean read-only state hook for QA verification tools
(window as unknown as { __RAILPARRY__?: unknown }).__RAILPARRY__ = {
  getState: () => ({
    mode: sim.mode,
    phase: sim.boss.phase,
    bossHp: sim.boss.hp,
    bossMaxHp: sim.boss.maxHp,
    bossStagger: sim.boss.stagger,
    bossState: sim.boss.state,
    playerHp: sim.player.hp,
    playerStamina: sim.player.stamina,
    parryStreak: sim.stats.parryStreak,
    totalParries: sim.stats.totalParries,
    waterLiveTimer: sim.waterLiveTimer,
    comms: sim.comms.text,
  }),
};

// Initial render + kick off loop
hud.update(sim, 0);
startLoop();
