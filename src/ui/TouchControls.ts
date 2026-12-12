export interface ThumbstickVector {
  /** Screen-space X in [-1, 1] (+1 = right) */
  x: number;
  /** Screen-space Y in [-1, 1] (+1 = up, matching WASD W key) */
  y: number;
  /** Visual knob offset in CSS pixels */
  knobX: number;
  knobY: number;
  active: boolean;
}

export interface TouchActionCallbacks {
  onParry: () => void;
  onSlash: () => void;
  onDash: () => void;
  onPause: () => void;
  onToggleMute: () => boolean;
  onUnlockAudio: () => void;
}

export const THUMBSTICK_MAX_RADIUS = 42;
export const THUMBSTICK_DEADZONE = 0.12;

/**
 * Pure math mapping raw pointer offset (dx, dy in screen CSS pixels, +dy = down)
 * to a normalized clamped 360-degree movement vector (+y = up) + visual puck offset.
 */
export function computeThumbstickVector(
  dx: number,
  dy: number,
  maxRadius: number = THUMBSTICK_MAX_RADIUS,
  deadzone: number = THUMBSTICK_DEADZONE,
): ThumbstickVector {
  const dist = Math.hypot(dx, dy);
  if (dist < 0.0001) {
    return { x: 0, y: 0, knobX: 0, knobY: 0, active: true };
  }

  const clampedDist = Math.min(dist, maxRadius);
  const nx = dx / dist;
  const ny = dy / dist;
  const knobX = nx * clampedDist;
  const knobY = ny * clampedDist;

  const rawMag = clampedDist / maxRadius;
  if (rawMag <= deadzone) {
    return { x: 0, y: 0, knobX, knobY, active: true };
  }

  const scaledMag = (rawMag - deadzone) / (1 - deadzone);
  return {
    x: nx * scaledMag,
    // Invert screen Y so dragging thumb UP produces +Y (matches W key)
    y: -ny * scaledMag,
    knobX,
    knobY,
    active: true,
  };
}

/**
 * Coarse-pointer / touch-only multi-touch control overlay for RailParry.
 * Remains completely hidden on desktop mouse/keyboard viewports.
 */
export class TouchControls {
  private readonly touchRoot: HTMLElement;
  private readonly topActionsEl: HTMLElement;
  private readonly stickZone: HTMLElement;
  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;
  private readonly parryBtn: HTMLButtonElement;
  private readonly slashBtn: HTMLButtonElement;
  private readonly dashBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly rotateHintEl: HTMLElement;
  private readonly rotateDismissBtn: HTMLButtonElement;

  private touchEnabled = false;
  private rotateDismissed = false;
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private moveX = 0;
  private moveY = 0;

  private readonly activeButtonPointers = new Map<number, HTMLButtonElement>();

  constructor(private readonly callbacks: TouchActionCallbacks) {
    this.touchRoot = document.getElementById('touch-controls')!;
    this.topActionsEl = document.getElementById('touch-top-actions')!;
    this.stickZone = document.getElementById('touch-stick-zone')!;
    this.stickBase = document.getElementById('touch-stick-base')!;
    this.stickKnob = document.getElementById('touch-stick-knob')!;
    this.parryBtn = document.getElementById('touch-parry-btn') as HTMLButtonElement;
    this.slashBtn = document.getElementById('touch-slash-btn') as HTMLButtonElement;
    this.dashBtn = document.getElementById('touch-dash-btn') as HTMLButtonElement;
    this.pauseBtn = document.getElementById('touch-pause-btn') as HTMLButtonElement;
    this.muteBtn = document.getElementById('touch-mute-btn') as HTMLButtonElement;
    this.rotateHintEl = document.getElementById('rotate-hint')!;
    this.rotateDismissBtn = document.getElementById('rotate-dismiss-btn') as HTMLButtonElement;

    this.initTouchDetection();
    this.initGlobalTouchGuards();
    this.bindThumbstick();
    this.bindActionButtons();
    this.bindUtilityButtons();
  }

  public isTouchActive(): boolean {
    return this.touchEnabled;
  }

  public getMoveVector(): { x: number; y: number } {
    return { x: this.moveX, y: this.moveY };
  }

  public syncMuteLabel(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'OFF' : 'SFX';
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  public setPlayingVisible(playing: boolean): void {
    const show = this.touchEnabled && playing;
    this.touchRoot.hidden = !show;
    this.topActionsEl.hidden = !show;
    this.rotateHintEl.hidden = !show || this.rotateDismissed;
    if (!show) {
      this.resetAllTouches();
    }
  }

  public resetAllTouches(): void {
    this.stickPointerId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.stickBase.classList.remove('is-active');
    this.stickBase.style.transform = '';
    this.stickKnob.style.transform = 'translate3d(0px, 0px, 0px)';

    for (const btn of this.activeButtonPointers.values()) {
      btn.classList.remove('is-pressed');
    }
    this.activeButtonPointers.clear();
  }

  private enableTouchMode(): void {
    if (this.touchEnabled) return;
    this.touchEnabled = true;
    document.documentElement.classList.add('is-touch');
  }

  private initTouchDetection(): void {
    const coarseQuery = window.matchMedia('(pointer: coarse)');
    if (coarseQuery.matches) {
      this.enableTouchMode();
    }
    coarseQuery.addEventListener('change', (e) => {
      if (e.matches) {
        this.enableTouchMode();
      }
    });

    // Activate cleanly upon any real touch pointer interaction even on hybrid devices
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          this.callbacks.onUnlockAudio();
          this.enableTouchMode();
        }
      },
      { passive: true },
    );

    window.addEventListener(
      'touchstart',
      () => {
        this.callbacks.onUnlockAudio();
        this.enableTouchMode();
      },
      { passive: true },
    );
  }

  /**
   * Prevents iOS Safari / mobile browsers from triggering native text selection,
   * Copy/Look Up callout popups, context menus, drag ghosts, pinch-zoom gestures,
   * or rubber-band scrolling while holding/dragging game controls.
   */
  private initGlobalTouchGuards(): void {
    const prevent = (e: Event) => {
      e.preventDefault();
    };

    document.addEventListener('selectstart', prevent);
    document.addEventListener('contextmenu', prevent);
    document.addEventListener('dragstart', prevent);
    document.addEventListener('gesturestart', prevent, { passive: false });
    document.addEventListener('gesturechange', prevent, { passive: false });
    document.addEventListener('gestureend', prevent, { passive: false });
    document.addEventListener(
      'touchmove',
      (e) => {
        const el =
          e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
        const container = el?.closest('.title-panel, .dialog-frame');
        if (container && container.scrollHeight > container.clientHeight) {
          return;
        }
        e.preventDefault();
      },
      { passive: false },
    );

    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        sel.removeAllRanges();
      }
    });

    // Non-passive touchstart ONLY on hold-driven game surfaces (canvas + stick + combat pads).
    // Menu/utility buttons intentionally keep default touchstart so synthesized click works reliably on iOS Safari.
    const holdSurfaces: Array<HTMLElement | null> = [
      document.getElementById('game-canvas'),
      this.stickZone,
      this.parryBtn,
      this.slashBtn,
      this.dashBtn,
    ];
    for (const el of holdSurfaces) {
      el?.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this.callbacks.onUnlockAudio();
          this.enableTouchMode();
        },
        { passive: false },
      );
    }
  }

  private bindThumbstick(): void {
    const updateStickFromEvent = (e: PointerEvent) => {
      const vec = computeThumbstickVector(
        e.clientX - this.stickOriginX,
        e.clientY - this.stickOriginY,
      );
      this.moveX = vec.x;
      this.moveY = vec.y;
      this.stickKnob.style.transform = `translate3d(${vec.knobX.toFixed(1)}px, ${vec.knobY.toFixed(1)}px, 0px)`;
    };

    const releaseStick = (pointerId: number) => {
      if (this.stickPointerId !== pointerId) return;
      this.stickPointerId = null;
      this.moveX = 0;
      this.moveY = 0;
      this.stickBase.classList.remove('is-active');
      this.stickBase.style.transform = '';
      this.stickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
    };

    this.stickZone.addEventListener('pointerdown', (e) => {
      if (this.stickPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUnlockAudio();
      this.enableTouchMode();

      this.stickPointerId = e.pointerId;
      try {
        this.stickZone.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events without active OS pointer may not support capture
      }

      // Float thumbstick base subtly toward touch point inside zone while staying clamped
      const zoneRect = this.stickZone.getBoundingClientRect();
      const defaultCx = zoneRect.left + zoneRect.width * 0.5;
      const defaultCy = zoneRect.top + zoneRect.height * 0.5;
      const maxShift = 22;
      const shiftX = Math.max(-maxShift, Math.min(maxShift, e.clientX - defaultCx));
      const shiftY = Math.max(-maxShift, Math.min(maxShift, e.clientY - defaultCy));

      this.stickOriginX = defaultCx + shiftX;
      this.stickOriginY = defaultCy + shiftY;
      this.stickBase.style.transform = `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0px)`;
      this.stickBase.classList.add('is-active');
      updateStickFromEvent(e);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });

    this.stickZone.addEventListener('pointerup', (e) => {
      releaseStick(e.pointerId);
    });
    this.stickZone.addEventListener('pointercancel', (e) => {
      releaseStick(e.pointerId);
    });
    this.stickZone.addEventListener('lostpointercapture', (e) => {
      releaseStick(e.pointerId);
    });
  }

  private bindActionButtons(): void {
    const bindPad = (btn: HTMLButtonElement, onFire: () => void) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onUnlockAudio();
        this.enableTouchMode();
        this.activeButtonPointers.set(e.pointerId, btn);
        btn.classList.add('is-pressed');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Safe fallback for synthetic events
        }
        onFire();
      });

      const release = (e: PointerEvent) => {
        if (this.activeButtonPointers.get(e.pointerId) === btn) {
          this.activeButtonPointers.delete(e.pointerId);
          btn.classList.remove('is-pressed');
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    };

    bindPad(this.parryBtn, () => this.callbacks.onParry());
    bindPad(this.slashBtn, () => this.callbacks.onSlash());
    bindPad(this.dashBtn, () => this.callbacks.onDash());
  }

  private bindUtilityButtons(): void {
    this.pauseBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onUnlockAudio();
    });
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPause();
    });

    this.muteBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onUnlockAudio();
    });
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const muted = this.callbacks.onToggleMute();
      this.syncMuteLabel(muted);
    });

    this.rotateDismissBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.rotateDismissed = true;
      this.rotateHintEl.hidden = true;
    });
  }
}
