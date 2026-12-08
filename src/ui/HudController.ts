import type { GameMode, SimulationState } from '../game/types';

export interface HudActions {
  onStart: () => void;
  onResume: () => void;
  onRematch: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => boolean;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export class HudController {
  private readonly hudEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly pauseDialog: HTMLDialogElement;
  private readonly resultDialog: HTMLDialogElement;

  private readonly bossHpFill: HTMLElement;
  private readonly bossHpTrail: HTMLElement;
  private readonly bossHpTrack: HTMLElement;
  private readonly bossPhaseTag: HTMLElement;
  private readonly staggerFill: HTMLElement;
  private readonly staggerTrack: HTMLElement;
  private readonly staggerLabel: HTMLElement;

  private readonly diamondEls: HTMLElement[];
  private readonly staminaFill: HTMLElement;
  private readonly staminaTrack: HTMLElement;
  private readonly parryCounter: HTMLElement;
  private readonly parryVal: HTMLElement;

  private readonly crtComms: HTMLElement;
  private readonly crtCaption: HTMLElement;

  private readonly hudMuteBtn: HTMLButtonElement;
  private readonly titleMuteBtn: HTMLButtonElement;
  private readonly pauseMuteBtn: HTMLButtonElement;

  private readonly resultEyebrow: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultRank: HTMLElement;
  private readonly statTime: HTMLElement;
  private readonly statParries: HTMLElement;
  private readonly statStreak: HTMLElement;
  private readonly statStaggers: HTMLElement;
  private readonly statHits: HTMLElement;
  private readonly statBossHp: HTMLElement;

  private lastMode: GameMode = 'title';
  private lastCommsId = -1;
  private alertFlashTimer = 0;
  private programmaticPauseClose = false;
  private programmaticResultClose = false;

  constructor(actions: HudActions) {
    this.hudEl = document.getElementById('hud')!;
    this.titleEl = document.getElementById('title-overlay')!;
    this.pauseDialog = document.getElementById('pause-dialog') as HTMLDialogElement;
    this.resultDialog = document.getElementById('result-dialog') as HTMLDialogElement;

    this.bossHpFill = document.getElementById('boss-hp-fill')!;
    this.bossHpTrail = document.getElementById('boss-hp-trail')!;
    this.bossHpTrack = document.getElementById('boss-hp-track')!;
    this.bossPhaseTag = document.getElementById('boss-phase-tag')!;
    this.staggerFill = document.getElementById('stagger-fill')!;
    this.staggerTrack = document.getElementById('stagger-track')!;
    this.staggerLabel = document.getElementById('stagger-label')!;

    this.diamondEls = Array.from(document.querySelectorAll('#hp-diamonds .hp-diamond'));
    this.staminaFill = document.getElementById('stamina-fill')!;
    this.staminaTrack = document.getElementById('stamina-track')!;
    this.parryCounter = document.getElementById('parry-counter')!;
    this.parryVal = document.getElementById('parry-val')!;

    this.crtComms = document.querySelector('.crt-comms')!;
    this.crtCaption = document.getElementById('crt-caption')!;

    this.hudMuteBtn = document.getElementById('hud-mute-btn') as HTMLButtonElement;
    this.titleMuteBtn = document.getElementById('title-mute-btn') as HTMLButtonElement;
    this.pauseMuteBtn = document.getElementById('pause-mute-btn') as HTMLButtonElement;

    this.resultEyebrow = document.getElementById('result-eyebrow')!;
    this.resultTitle = document.getElementById('result-title')!;
    this.resultRank = document.getElementById('result-rank')!;
    this.statTime = document.getElementById('stat-time')!;
    this.statParries = document.getElementById('stat-parries')!;
    this.statStreak = document.getElementById('stat-streak')!;
    this.statStaggers = document.getElementById('stat-staggers')!;
    this.statHits = document.getElementById('stat-hits')!;
    this.statBossHp = document.getElementById('stat-boss-hp')!;

    // Title buttons
    document.getElementById('start-btn')!.addEventListener('click', () => actions.onStart());

    const handleMuteClick = () => {
      const muted = actions.onToggleMute();
      this.syncMuteLabels(muted);
    };
    this.hudMuteBtn.addEventListener('click', handleMuteClick);
    this.titleMuteBtn.addEventListener('click', handleMuteClick);

    // Native <dialog> close handling (always read & clear returnValue!)
    this.pauseDialog.addEventListener('close', () => {
      const choice = this.pauseDialog.returnValue;
      this.pauseDialog.returnValue = '';
      if (this.programmaticPauseClose) {
        this.programmaticPauseClose = false;
        return;
      }
      if (choice === 'rematch') {
        actions.onRematch();
      } else if (choice === 'title') {
        actions.onReturnTitle();
      } else if (choice === 'mute') {
        const muted = actions.onToggleMute();
        this.syncMuteLabels(muted);
        // Re-open pause dialog cleanly after toggling audio inside pause menu
        this.pauseDialog.showModal();
      } else {
        // 'resume' or Esc dismissal ('')
        actions.onResume();
      }
    });

    this.resultDialog.addEventListener('close', () => {
      const choice = this.resultDialog.returnValue;
      this.resultDialog.returnValue = '';
      if (this.programmaticResultClose) {
        this.programmaticResultClose = false;
        return;
      }
      if (choice === 'rematch') {
        actions.onRematch();
      } else {
        // 'title' or Esc dismissal ('') cleanly returns to Title instead of stranding end state
        actions.onReturnTitle();
      }
    });
  }

  public syncMuteLabels(muted: boolean): void {
    this.hudMuteBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
    this.titleMuteBtn.innerHTML = muted ? 'AUDIO: OFF <kbd>M</kbd>' : 'AUDIO: ON <kbd>M</kbd>';
    this.pauseMuteBtn.textContent = muted ? 'AUDIO: OFF' : 'AUDIO: ON';
  }

  public update(sim: SimulationState, dt: number): void {
    // Handle mode transitions cleanly (Title / HUD / Pause Dialog / Result Dialog)
    if (sim.mode !== this.lastMode) {
      this.handleModeTransition(sim);
      this.lastMode = sim.mode;
    }

    if (sim.mode === 'title') return;

    // Top-center Boss HP & Stagger bars
    const hpRatio = Math.max(0, Math.min(1, sim.boss.hp / sim.boss.maxHp));
    this.bossHpFill.style.transform = `scaleX(${hpRatio})`;
    this.bossHpTrail.style.transform = `scaleX(${hpRatio})`;
    this.bossHpTrack.setAttribute('aria-valuenow', String(Math.round(sim.boss.hp)));
    this.bossPhaseTag.hidden = sim.boss.phase < 2;

    const staggerRatio = Math.max(0, Math.min(1, sim.boss.stagger / sim.boss.maxStagger));
    this.staggerFill.style.transform = `scaleX(${staggerRatio})`;
    this.staggerTrack.setAttribute('aria-valuenow', String(Math.round(sim.boss.stagger)));
    const isStaggered = sim.boss.state === 'staggered';
    this.staggerTrack.classList.toggle('is-staggered', isStaggered);
    this.staggerLabel.textContent = isStaggered ? 'STAGGERED!' : 'STAGGER';

    // Bottom-left 3 Diamond HP pips
    for (let i = 0; i < this.diamondEls.length; i++) {
      this.diamondEls[i].classList.toggle('is-filled', i < sim.player.hp);
    }

    // Bottom-left Stamina bar + PARRY xN counter
    const staminaRatio = Math.max(0, Math.min(1, sim.player.stamina / sim.player.maxStamina));
    this.staminaFill.style.transform = `scaleX(${staminaRatio})`;
    this.staminaTrack.setAttribute('aria-valuenow', String(Math.round(sim.player.stamina)));
    this.parryVal.textContent = `x${sim.stats.parryStreak}`;
    this.parryCounter.classList.toggle('is-hot', sim.stats.parryStreak >= 3);

    // Bottom-right Monochrome Green CRT Radio Comms
    if (sim.comms.id !== this.lastCommsId) {
      this.lastCommsId = sim.comms.id;
      this.crtCaption.textContent = sim.comms.text;
      this.alertFlashTimer = 0.65;
    }
    if (this.alertFlashTimer > 0) {
      this.alertFlashTimer = Math.max(0, this.alertFlashTimer - dt);
    }
    this.crtComms.classList.toggle('is-alert', this.alertFlashTimer > 0 || sim.waterLiveTimer > 0);
  }

  private handleModeTransition(sim: SimulationState): void {
    this.titleEl.hidden = sim.mode !== 'title';
    this.hudEl.hidden = sim.mode === 'title';

    if (sim.mode === 'paused') {
      if (!this.pauseDialog.open) {
        this.pauseDialog.showModal();
      }
    } else if (this.pauseDialog.open) {
      this.programmaticPauseClose = true;
      this.pauseDialog.close();
    }

    if (sim.mode === 'victory' || sim.mode === 'defeat') {
      const victory = sim.mode === 'victory';
      this.resultEyebrow.textContent = victory
        ? 'OPERATION COMPLETE // SECTOR 03'
        : 'SIGNAL TERMINATED // SECTOR 03';
      this.resultTitle.textContent = victory ? 'TARGET NEUTRALIZED' : 'OPERATIVE DOWN';
      this.resultRank.textContent = sim.stats.rank;
      this.resultRank.classList.toggle('is-defeat', !victory);

      this.statTime.textContent = formatTime(sim.stats.clearTime);
      this.statParries.textContent = String(sim.stats.totalParries);
      this.statStreak.textContent = `x${sim.stats.maxParryStreak}`;
      this.statStaggers.textContent = String(sim.stats.staggersTriggered);
      this.statHits.textContent = String(sim.stats.damageTaken);
      this.statBossHp.textContent = `${Math.ceil((sim.boss.hp / sim.boss.maxHp) * 100)}%`;

      if (!this.resultDialog.open) {
        this.resultDialog.showModal();
      }
    } else if (this.resultDialog.open) {
      this.programmaticResultClose = true;
      this.resultDialog.close();
    }
  }
}
