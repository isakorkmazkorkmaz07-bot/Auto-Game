import * as THREE from 'three';
import { SoundEngine, WashTool } from '../audio/SoundEngine';
import { WashSystem } from '../gameplay/WashSystem';

export interface JoystickState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

export class TouchController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sound: SoundEngine;
  private readonly wash: WashSystem;
  private readonly onToggleTerminal: () => void;
  private readonly onTriggerScanner?: () => void;
  private readonly onTriggerFoamBlast?: () => void;
  private readonly onTriggerGantry?: () => void;
  private readonly onCrouchChange?: (crouched: boolean) => void;
  private readonly onElevateChange?: (elevated: boolean) => void;
  private readonly onJoystickVisual?: (state: JoystickState) => void;
  private readonly onSprayState?: (spraying: boolean) => void;

  public yaw = -2.52;
  public pitch = -0.10;
  public crouched = false;
  public elevated = false;
  public enabled = true;
  public dryerUnlocked = false;

  private keys: Record<string, boolean> = {};
  private joyVec = { x: 0, y: 0 };
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private lookTouchId: number | null = null;
  private lookLast = { x: 0, y: 0 };

  private mouseDragging = false;
  private lastMouse = { x: 0, y: 0 };
  public heldButtonTool: WashTool | null = null;

  private leftZone: HTMLElement | null = null;
  private rightZone: HTMLElement | null = null;
  private cleanupFns: (() => void)[] = [];

  constructor(options: {
    canvas: HTMLCanvasElement;
    camera: THREE.PerspectiveCamera;
    soundEngine: SoundEngine;
    washSystem: WashSystem;
    leftZone: HTMLElement;
    rightZone: HTMLElement;
    onToggleTerminal: () => void;
    onTriggerScanner?: () => void;
    onTriggerFoamBlast?: () => void;
    onTriggerGantry?: () => void;
    onCrouchChange?: (crouched: boolean) => void;
    onElevateChange?: (elevated: boolean) => void;
    onJoystickVisual?: (state: JoystickState) => void;
    onSprayState?: (spraying: boolean) => void;
  }) {
    this.canvas = options.canvas;
    this.camera = options.camera;
    this.sound = options.soundEngine;
    this.wash = options.washSystem;
    this.leftZone = options.leftZone;
    this.rightZone = options.rightZone;
    this.onToggleTerminal = options.onToggleTerminal;
    this.onTriggerScanner = options.onTriggerScanner;
    this.onTriggerFoamBlast = options.onTriggerFoamBlast;
    this.onTriggerGantry = options.onTriggerGantry;
    this.onCrouchChange = options.onCrouchChange;
    this.onElevateChange = options.onElevateChange;
    this.onJoystickVisual = options.onJoystickVisual;
    this.onSprayState = options.onSprayState;

    this.bindEvents();
  }

  private bindEvents(): void {
    const left = this.leftZone;
    const right = this.rightZone;
    if (!left || !right) return;

    const onLeftTouchStart = (e: TouchEvent) => {
      this.sound.unlock();
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (this.joyTouchId === null) {
          this.joyTouchId = t.identifier;
          this.joyOrigin = { x: t.clientX, y: t.clientY };
          this.onJoystickVisual?.({
            active: true,
            originX: t.clientX,
            originY: t.clientY,
            knobX: 0,
            knobY: 0,
          });
          e.preventDefault();
        }
      }
    };

    const onLeftTouchMove = (e: TouchEvent) => {
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          const dx = t.clientX - this.joyOrigin.x;
          const dy = t.clientY - this.joyOrigin.y;
          const maxR = 46;
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(dist, maxR);
          const ang = Math.atan2(dy, dx);
          const kx = Math.cos(ang) * clamped;
          const ky = Math.sin(ang) * clamped;
          this.joyVec.x = kx / maxR;
          this.joyVec.y = ky / maxR;
          this.onJoystickVisual?.({
            active: true,
            originX: this.joyOrigin.x,
            originY: this.joyOrigin.y,
            knobX: kx,
            knobY: ky,
          });
          e.preventDefault();
        }
      }
    };

    const onLeftTouchEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.joyVec.x = 0;
          this.joyVec.y = 0;
          this.onJoystickVisual?.({ active: false, originX: 0, originY: 0, knobX: 0, knobY: 0 });
        }
      }
    };

    const onRightTouchStart = (e: TouchEvent) => {
      this.sound.unlock();
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (this.lookTouchId === null) {
          this.lookTouchId = t.identifier;
          this.lookLast = { x: t.clientX, y: t.clientY };
          e.preventDefault();
        }
      }
    };

    const onRightTouchMove = (e: TouchEvent) => {
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouchId) {
          const dx = t.clientX - this.lookLast.x;
          const dy = t.clientY - this.lookLast.y;
          this.lookLast = { x: t.clientX, y: t.clientY };
          this.yaw -= dx * 0.0046;
          this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, -1.25, 1.25);
          e.preventDefault();
        }
      }
    };

    const onRightTouchEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.lookTouchId) this.lookTouchId = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.toggleCrouch();
      if (e.code === 'Space' && this.enabled) {
        e.preventDefault();
        this.toggleElevate();
      }
      if (e.code === 'Digit1') this.wash.setTool('water');
      if (e.code === 'Digit2') this.wash.setTool('foam');
      if (e.code === 'Digit3') this.wash.setTool('turbo');
      if (e.code === 'Digit4' && this.dryerUnlocked) this.wash.setTool('dryer');
      if (e.code === 'Digit5') this.wash.setTool('wax');
      if (e.code === 'KeyQ') this.onTriggerScanner?.();
      if (e.code === 'KeyF') this.onTriggerFoamBlast?.();
      if (e.code === 'KeyR') this.onTriggerGantry?.();
      if (e.code === 'KeyE' || e.code === 'Tab') {
        e.preventDefault();
        this.onToggleTerminal();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.canvas) {
        this.yaw -= e.movementX * 0.0024;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0024, -1.25, 1.25);
      } else if (this.mouseDragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.yaw -= dx * 0.0038;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0038, -1.25, 1.25);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!this.enabled) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button') || target?.closest('[data-modal]')) return;
      this.sound.unlock();
      if (e.pointerType === 'touch') return;

      if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        try {
          this.canvas.requestPointerLock();
        } catch {
          // Ignore pointer lock rejection in sandboxed iframes
        }
      }

      if (e.button === 0) {
        this.mouseDragging = true;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.wash.isFiring = true;
        this.onSprayState?.(true);
      } else if (e.button === 2) {
        this.wash.setTool('foam');
        this.wash.isFiring = true;
        this.onSprayState?.(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e instanceof PointerEvent && e.pointerType === 'touch') return;
      this.mouseDragging = false;
      if (!this.heldButtonTool) {
        this.wash.isFiring = false;
        this.onSprayState?.(false);
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    left.addEventListener('touchstart', onLeftTouchStart, { passive: false });
    left.addEventListener('touchmove', onLeftTouchMove, { passive: false });
    left.addEventListener('touchend', onLeftTouchEnd);
    left.addEventListener('touchcancel', onLeftTouchEnd);

    right.addEventListener('touchstart', onRightTouchStart, { passive: false });
    right.addEventListener('touchmove', onRightTouchMove, { passive: false });
    right.addEventListener('touchend', onRightTouchEnd);
    right.addEventListener('touchcancel', onRightTouchEnd);

    left.addEventListener('pointerdown', onPointerDown);
    right.addEventListener('pointerdown', onPointerDown);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);

    this.cleanupFns.push(() => {
      left.removeEventListener('touchstart', onLeftTouchStart);
      left.removeEventListener('touchmove', onLeftTouchMove);
      left.removeEventListener('touchend', onLeftTouchEnd);
      left.removeEventListener('touchcancel', onLeftTouchEnd);
      right.removeEventListener('touchstart', onRightTouchStart);
      right.removeEventListener('touchmove', onRightTouchMove);
      right.removeEventListener('touchend', onRightTouchEnd);
      right.removeEventListener('touchcancel', onRightTouchEnd);
      left.removeEventListener('pointerdown', onPointerDown);
      right.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
    });
  }

  public startHoldTool(tool: WashTool): void {
    this.sound.unlock();
    this.heldButtonTool = tool;
    this.wash.setTool(tool);
    this.wash.isFiring = true;
    this.onSprayState?.(true);
  }

  public stopHoldTool(tool: WashTool): void {
    if (this.heldButtonTool === tool) {
      this.heldButtonTool = null;
      this.wash.isFiring = false;
      this.onSprayState?.(false);
    }
  }

  public toggleCrouch(): void {
    this.crouched = !this.crouched;
    if (this.crouched && this.elevated) {
      this.elevated = false;
      this.onElevateChange?.(false);
    }
    this.onCrouchChange?.(this.crouched);
  }

  public toggleElevate(): void {
    this.elevated = !this.elevated;
    if (this.elevated && this.crouched) {
      this.crouched = false;
      this.onCrouchChange?.(false);
    }
    this.onElevateChange?.(this.elevated);
  }

  public getMoveInput(): { forward: number; strafe: number } {
    if (!this.enabled) return { forward: 0, strafe: 0 };
    let f = -this.joyVec.y;
    let s = this.joyVec.x;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) f += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) f -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) s += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) s -= 1;
    const mag = Math.hypot(f, s);
    if (mag > 1) {
      f /= mag;
      s /= mag;
    }
    return { forward: f, strafe: s };
  }

  public applyCameraRotation(): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  public dispose(): void {
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
  }
}
