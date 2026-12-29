import type { ControlInput } from '../types';

export interface ActionCallbacks {
  onCycleCamera?: () => void;
  onToggleGarage?: () => void;
  onToggleMap?: () => void;
  onTogglePhotoMode?: () => void;
  onCycleWeather?: () => void;
  onCycleRadio?: () => void;
  onToggleTelemetry?: () => void;
  onToggleMute?: () => void;
  onInteractEvent?: () => void;
  onResetCar?: () => void;
  onPauseOrBack?: () => void;
  onToggleLanguage?: () => void;
}

interface DualRumbleActuator {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    }
  ) => Promise<unknown> | void;
}

type ExtendedGamepad = Gamepad & {
  vibrationActuator?: DualRumbleActuator;
};

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Backspace',
]);

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Silky analog-smoothed keyboard + full Web Gamepad API input manager
 * with dual-motor haptic rumble and non-repeating UI action hotkeys.
 */
export class InputManager {
  private callbacks: ActionCallbacks;
  private gameplayEnabled = true;

  private keysDown = new Set<string>();
  private keyThrottle = 0;
  private keyBrake = 0;
  private keySteer = 0;
  private keyHandbrake = 0;

  private pendingShiftUpPoll = false;
  private pendingShiftDownPoll = false;
  private pendingShiftUpConsume = false;
  private pendingShiftDownConsume = false;

  private prevGamepadButtons: boolean[] = new Array(18).fill(false);
  private gamepadConnected = false;
  private lastRumbleEndMs = 0;
  private lastRumbleStrength = 0;

  private readonly output: ControlInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    nitro: false,
    shiftUp: false,
    shiftDown: false,
    rewind: false,
    lookBack: false,
  };

  constructor(callbacks: ActionCallbacks = {}) {
    this.callbacks = { ...callbacks };
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
  }

  public setGameplayEnabled(enabled: boolean): void {
    this.gameplayEnabled = enabled;
    if (!enabled) {
      this.keyThrottle = 0;
      this.keyBrake = 0;
      this.keySteer = 0;
      this.keyHandbrake = 0;
      this.pendingShiftUpPoll = false;
      this.pendingShiftDownPoll = false;
      this.pendingShiftUpConsume = false;
      this.pendingShiftDownConsume = false;
    }
  }

  public setCallbacks(callbacks: ActionCallbacks): void {
    this.callbacks = { ...callbacks };
  }

  public isGamepadConnected(): boolean {
    return this.gamepadConnected;
  }

  public consumeShiftUp(): boolean {
    if (!this.pendingShiftUpConsume) return false;
    this.pendingShiftUpConsume = false;
    return true;
  }

  public consumeShiftDown(): boolean {
    if (!this.pendingShiftDownConsume) return false;
    this.pendingShiftDownConsume = false;
    return true;
  }

  public triggerRumble(lowFreq: number, highFreq: number, durationMs: number): void {
    const gp = this.getActiveGamepad();
    if (!gp || !gp.vibrationActuator?.playEffect) return;

    const strong = clamp(lowFreq, 0, 1);
    const weak = clamp(highFreq, 0, 1);
    const strength = Math.max(strong, weak);
    if (strength <= 0.01) return;

    const now = performance.now();
    // Avoid interrupting a stronger active rumble with a tiny micro-vibration
    if (now < this.lastRumbleEndMs - 20 && strength < this.lastRumbleStrength * 0.85) {
      return;
    }

    const dur = clamp(Math.round(durationMs), 24, 1500);
    this.lastRumbleEndMs = now + dur;
    this.lastRumbleStrength = strength;

    try {
      const res = gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: dur,
        weakMagnitude: weak,
        strongMagnitude: strong,
      });
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => {});
      }
    } catch {
      // Ignore unsupported browser rumble implementations
    }
  }

  public poll(dt: number): ControlInput {
    const safeDt = clamp(dt, 0.001, 0.05);
    const gp = this.getActiveGamepad();
    this.gamepadConnected = gp !== null;

    if (gp) {
      this.pollGamepadHotkeys(gp);
    }

    if (!this.gameplayEnabled) {
      this.output.throttle = 0;
      this.output.brake = 0;
      this.output.steer = 0;
      this.output.handbrake = 0;
      this.output.nitro = false;
      this.output.shiftUp = false;
      this.output.shiftDown = false;
      this.output.rewind = false;
      this.output.lookBack = false;
      return this.output;
    }

    // 1. Analog-smoothed keyboard inputs
    const throttleKey =
      this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0;
    const brakeKey =
      this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0;
    const leftKey =
      this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft');
    const rightKey =
      this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight');
    const handbrakeKey = this.keysDown.has('Space') ? 1 : 0;

    this.keyThrottle = this.moveToward(
      this.keyThrottle,
      throttleKey,
      (throttleKey > this.keyThrottle ? 9.5 : 14.0) * safeDt
    );
    this.keyBrake = this.moveToward(
      this.keyBrake,
      brakeKey,
      (brakeKey > this.keyBrake ? 10.5 : 15.0) * safeDt
    );
    this.keyHandbrake = this.moveToward(
      this.keyHandbrake,
      handbrakeKey,
      (handbrakeKey > this.keyHandbrake ? 14.0 : 16.0) * safeDt
    );

    // Progressive keyboard steering: crisp initial turn-in, ultra-fast counter-steer swap,
    // and rapid self-centering when released so keyboard feels analog-smooth!
    const targetKeySteer = (rightKey ? 1 : 0) - (leftKey ? 1 : 0);
    if (targetKeySteer === 0) {
      this.keySteer = this.moveToward(this.keySteer, 0, 9.8 * safeDt);
    } else {
      const isCounterSteering =
        this.keySteer !== 0 && Math.sign(this.keySteer) !== targetKeySteer;
      const steerRate = isCounterSteering ? 14.5 : 6.2;
      this.keySteer = this.moveToward(
        this.keySteer,
        targetKeySteer,
        steerRate * safeDt
      );
    }

    // Shape keyboard steer with subtle precision curve while preserving exact -1..+1 extremes
    const keySteerMag = Math.abs(this.keySteer);
    const shapedKeySteer =
      Math.sign(this.keySteer) * (keySteerMag * 0.65 + keySteerMag * keySteerMag * 0.35);

    // 2. Gamepad analog + digital driving inputs
    let gpThrottle = 0;
    let gpBrake = 0;
    let gpSteer = 0;
    let gpHandbrake = 0;
    let gpNitro = false;
    let gpRewind = false;
    let gpLookBack = false;

    if (gp) {
      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      gpThrottle = rt > 0.03 ? rt : 0;
      gpBrake = lt > 0.03 ? lt : 0;

      const rawAxis = gp.axes[0] ?? 0;
      const deadzone = 0.11;
      if (Math.abs(rawAxis) > deadzone) {
        const norm = (Math.abs(rawAxis) - deadzone) / (1 - deadzone);
        gpSteer = Math.sign(rawAxis) * Math.pow(clamp(norm, 0, 1), 1.32);
      }

      gpHandbrake = gp.buttons[0]?.pressed ? 1 : 0; // A
      gpNitro = Boolean(gp.buttons[1]?.pressed || gp.buttons[2]?.pressed); // B or X
      gpRewind = Boolean(gp.buttons[3]?.pressed); // Y
      gpLookBack = Boolean(gp.buttons[11]?.pressed); // R3
    }

    // 3. Fuse keyboard & gamepad cleanly
    this.output.throttle = clamp(Math.max(this.keyThrottle, gpThrottle), 0, 1);
    this.output.brake = clamp(Math.max(this.keyBrake, gpBrake), 0, 1);
    this.output.steer = clamp(
      Math.abs(gpSteer) > Math.abs(shapedKeySteer) ? gpSteer : shapedKeySteer,
      -1,
      1
    );
    this.output.handbrake = clamp(Math.max(this.keyHandbrake, gpHandbrake), 0, 1);
    this.output.nitro =
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight') ||
      gpNitro;
    this.output.rewind = this.keysDown.has('KeyR') || gpRewind;
    this.output.lookBack = this.keysDown.has('KeyB') || gpLookBack;

    this.output.shiftUp = this.pendingShiftUpPoll;
    this.output.shiftDown = this.pendingShiftDownPoll;
    this.pendingShiftUpPoll = false;
    this.pendingShiftDownPoll = false;

    return this.output;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener(
      'gamepaddisconnected',
      this.handleGamepadDisconnected
    );
    this.keysDown.clear();
  }

  private moveToward(current: number, target: number, maxDelta: number): number {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  private getActiveGamepad(): ExtendedGamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (pad && pad.connected) return pad as ExtendedGamepad;
    }
    return null;
  }

  private queueShiftUp(): void {
    this.pendingShiftUpPoll = true;
    this.pendingShiftUpConsume = true;
  }

  private queueShiftDown(): void {
    this.pendingShiftDownPoll = true;
    this.pendingShiftDownConsume = true;
  }

  private pollGamepadHotkeys(gp: ExtendedGamepad): void {
    const pressed = (idx: number): boolean => Boolean(gp.buttons[idx]?.pressed);
    const rising = (idx: number): boolean => {
      const cur = pressed(idx);
      const prev = this.prevGamepadButtons[idx] ?? false;
      this.prevGamepadButtons[idx] = cur;
      return cur && !prev;
    };

    if (this.gameplayEnabled) {
      if (rising(5)) this.queueShiftUp(); // RB
      if (rising(4)) this.queueShiftDown(); // LB
    } else {
      // Keep prev button state synced even when gameplay disabled
      rising(5);
      rising(4);
    }

    if (rising(8)) this.callbacks.onToggleMap?.(); // View / Select
    if (rising(9)) this.callbacks.onPauseOrBack?.(); // Menu / Start
    if (rising(12)) this.callbacks.onCycleCamera?.(); // D-Pad Up
    if (rising(13)) this.callbacks.onInteractEvent?.(); // D-Pad Down
    if (rising(14)) this.callbacks.onCycleWeather?.(); // D-Pad Left
    if (rising(15)) this.callbacks.onCycleRadio?.(); // D-Pad Right
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (isEditableElement(e.target)) return;

    const code = e.code;

    // Prevent browser scroll / back-navigation for driving controls
    if (this.gameplayEnabled && PREVENT_DEFAULT_CODES.has(code)) {
      e.preventDefault();
    } else if (code === 'Backspace') {
      e.preventDefault();
    }

    this.keysDown.add(code);

    if (e.repeat) return;

    // Ignore chorded browser shortcuts like Cmd+R, Ctrl+P, Alt+...
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    switch (code) {
      case 'KeyE':
        if (this.gameplayEnabled) this.queueShiftUp();
        break;
      case 'KeyQ':
        if (this.gameplayEnabled) this.queueShiftDown();
        break;
      case 'KeyC':
        this.callbacks.onCycleCamera?.();
        break;
      case 'KeyG':
        this.callbacks.onToggleGarage?.();
        break;
      case 'KeyM':
        this.callbacks.onToggleMap?.();
        break;
      case 'KeyP':
        this.callbacks.onTogglePhotoMode?.();
        break;
      case 'KeyT':
        this.callbacks.onCycleWeather?.();
        break;
      case 'KeyN':
        this.callbacks.onCycleRadio?.();
        break;
      case 'KeyU':
        this.callbacks.onToggleTelemetry?.();
        break;
      case 'KeyX':
        this.callbacks.onToggleMute?.();
        break;
      case 'KeyF':
        this.callbacks.onInteractEvent?.();
        break;
      case 'Enter': {
        // Avoid double-triggering if user explicitly focused a UI button
        const isButton =
          e.target instanceof HTMLElement && e.target.tagName === 'BUTTON';
        if (!isButton) {
          this.callbacks.onInteractEvent?.();
        }
        break;
      }
      case 'Backspace':
        this.callbacks.onResetCar?.();
        break;
      case 'Escape':
        this.callbacks.onPauseOrBack?.();
        break;
      case 'KeyL':
        this.callbacks.onToggleLanguage?.();
        break;
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keysDown.clear();
  };

  private readonly handleGamepadConnected = (): void => {
    this.gamepadConnected = true;
  };

  private readonly handleGamepadDisconnected = (): void => {
    this.gamepadConnected = this.getActiveGamepad() !== null;
  };
}
