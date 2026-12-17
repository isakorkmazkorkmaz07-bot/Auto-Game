import * as THREE from 'three';
import { SoundEngine, SurfaceType, WashTool } from '../audio/SoundEngine';
import { EquipmentState, SkillState } from '../economy/OrderSystem';
import { CarData } from '../entities/CarBuilder';
import { TextureGenerator } from '../graphics/TextureGenerator';

interface JetParticle {
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

interface FoamParticle {
  life: number;
  maxLife: number;
  stuck: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
}

interface MistParticle {
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

export class WashSystem {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sound: SoundEngine;
  private readonly raycaster: THREE.Raycaster;

  public activeTool: WashTool = 'water';
  public isFiring = false;
  public car: CarData | null = null;
  public cleanPercent = 0;
  public waterUnitsUsed = 0;
  public clumpsPopped = 0;
  public clumpBonusCash = 0;
  public waxScore = 0;
  public comboCount = 0;
  public maxCombo = 0;
  public comboTimer = 0;
  public foamBlastCooldown = 0;

  private recoil = 0;
  private bobPhase = 0;
  private foamTickTimer = 0;
  private autoDryTimer = 0;
  private cleanEvalTimer = 0;
  private comboGainTimer = 0;
  private gantryTickTimer = 0;
  private maskDirty = false;
  private foamActiveOnCar = false;
  private latestEvalData: Uint8ClampedArray | null = null;
  private latestEvalSize = 64;

  private readonly centerNDC = new THREE.Vector2(0, 0);
  private readonly fanNDC = new THREE.Vector2();
  private readonly fanOffsets: readonly [number, number, number][] = [
    [0, 0, 1.0],
    [-0.028, 0, 0.78],
    [0.028, 0, 0.78],
    [0, -0.024, 0.78],
    [0, 0.024, 0.78],
  ];
  private readonly nozzleWorld = new THREE.Vector3();
  private readonly hitNormal = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly lookTarget = new THREE.Vector3();
  private readonly forwardVec = new THREE.Vector3();
  private readonly tmpWorldPos = new THREE.Vector3();

  private gunPivot!: THREE.Group;
  private triggerMesh!: THREE.Mesh;
  private nozzleMat!: THREE.MeshStandardMaterial;
  private nozzleTip!: THREE.Object3D;
  private mistMat!: THREE.PointsMaterial;

  private readonly jetCount = 150;
  private jetMesh!: THREE.InstancedMesh;
  private jetParticles: JetParticle[] = [];

  private readonly foamCount = 240;
  private foamMesh!: THREE.InstancedMesh;
  private foamParticles: FoamParticle[] = [];

  private readonly mistCount = 240;
  private mistPosArr!: Float32Array;
  private mistPoints!: THREE.Points;
  private mistData: MistParticle[] = [];

  private readonly onToolChange?: (tool: WashTool) => void;
  private readonly onEventToast?: (msg: string) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    texGen: TextureGenerator,
    soundEngine: SoundEngine,
    onToolChange?: (tool: WashTool) => void,
    onEventToast?: (msg: string) => void
  ) {
    this.scene = scene;
    this.camera = camera;
    this.sound = soundEngine;
    this.onToolChange = onToolChange;
    this.onEventToast = onEventToast;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 6.8;

    this.buildViewmodel();
    this.buildParticles(texGen.createParticleSprite());
  }

  private buildViewmodel(): void {
    this.gunPivot = new THREE.Group();
    this.gunPivot.position.set(0.28, -0.25, -0.42);
    this.camera.add(this.gunPivot);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.2 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.18, metalness: 0.94 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.88 });

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.075), bodyMat);
    grip.position.set(0, -0.07, 0.05);
    grip.rotation.x = 0.24;
    this.gunPivot.add(grip);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.24), bodyMat);
    housing.position.set(0, 0.01, -0.02);
    this.gunPivot.add(housing);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.022, 0.18), accentMat);
    stripe.position.set(0, 0.03, -0.02);
    this.gunPivot.add(stripe);

    this.triggerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.042, 0.024), brassMat);
    this.triggerMesh.position.set(0, -0.032, 0.015);
    this.gunPivot.add(this.triggerMesh);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.48, 14), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.36);
    this.gunPivot.add(barrel);

    this.nozzleMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.22, metalness: 0.9 });
    const nozzleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.06, 14), this.nozzleMat);
    nozzleMesh.rotation.x = Math.PI / 2;
    nozzleMesh.position.set(0, 0.02, -0.61);
    this.gunPivot.add(nozzleMesh);

    this.nozzleTip = new THREE.Object3D();
    this.nozzleTip.position.set(0, 0.02, -0.65);
    this.gunPivot.add(this.nozzleTip);
  }

  private buildParticles(spriteTex: THREE.CanvasTexture): void {
    const jetGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.18, 6);
    jetGeo.rotateX(Math.PI / 2);
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0xdbf4ff,
      transparent: true,
      opacity: 0.72,
    });
    this.jetMesh = new THREE.InstancedMesh(jetGeo, jetMat, this.jetCount);
    this.jetMesh.frustumCulled = false;
    this.jetParticles = Array.from({ length: this.jetCount }, () => ({
      life: 0,
      maxLife: 0.2,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    }));
    this.scene.add(this.jetMesh);

    const foamGeo = new THREE.SphereGeometry(0.042, 8, 8);
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.45,
      metalness: 0.0,
    });
    this.foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, this.foamCount);
    this.foamMesh.frustumCulled = false;
    this.foamParticles = Array.from({ length: this.foamCount }, () => ({
      life: 0,
      maxLife: 1.5,
      stuck: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      scale: 1,
    }));
    this.scene.add(this.foamMesh);

    const mistGeo = new THREE.BufferGeometry();
    this.mistPosArr = new Float32Array(this.mistCount * 3);
    mistGeo.setAttribute('position', new THREE.BufferAttribute(this.mistPosArr, 3));
    this.mistMat = new THREE.PointsMaterial({
      map: spriteTex,
      color: 0xe0f2fe,
      size: 0.22,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.mistPoints.frustumCulled = false;
    this.mistData = Array.from({ length: this.mistCount }, () => ({
      life: 0,
      vel: new THREE.Vector3(),
      pos: new THREE.Vector3(0, -50, 0),
    }));
    this.scene.add(this.mistPoints);
  }

  public setCar(carData: CarData): void {
    this.car = carData;
    this.cleanPercent = 0;
    this.waterUnitsUsed = 0;
    this.clumpsPopped = 0;
    this.clumpBonusCash = 0;
    this.waxScore = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.foamActiveOnCar = false;
    this.latestEvalData = null;
    this.latestEvalSize = carData.evalCanvas.width;
    for (const fp of this.foamParticles) fp.life = 0;
  }

  public setTool(tool: WashTool): void {
    this.activeTool = tool;
    if (tool === 'water') {
      this.nozzleMat.color.setHex(0x0ea5e9);
      this.mistMat.color.setHex(0xe0f2fe);
    } else if (tool === 'foam') {
      this.nozzleMat.color.setHex(0xf8fafc);
      this.mistMat.color.setHex(0xf8fafc);
    } else if (tool === 'turbo') {
      this.nozzleMat.color.setHex(0xf59e0b);
      this.mistMat.color.setHex(0xe0f2fe);
    } else if (tool === 'dryer') {
      this.nozzleMat.color.setHex(0x10b981);
      this.mistMat.color.setHex(0xd1fae5);
    } else if (tool === 'wax') {
      this.nozzleMat.color.setHex(0xfbbf24);
      this.mistMat.color.setHex(0xfde047);
    }
    this.onToolChange?.(tool);
  }

  private addCombo(amount: number): void {
    this.comboCount += amount;
    this.comboTimer = 3.6;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;
    if (this.comboCount === 3 || this.comboCount === 6 || this.comboCount === 10 || this.comboCount % 5 === 0) {
      this.sound.playComboChime(this.comboCount);
    }
  }

  public triggerFoamBlast(): boolean {
    if (!this.car || this.foamBlastCooldown > 0) return false;
    this.foamBlastCooldown = 12.0;
    this.sound.playFoamBlast();

    const regions: [number, number, number][] = [
      [0.25, 0.75, 0.24],
      [0.14, 0.75, 0.18],
      [0.36, 0.75, 0.18],
      [0.25, 0.25, 0.22],
      [0.14, 0.25, 0.16],
      [0.36, 0.25, 0.16],
      [0.75, 0.25, 0.22],
      [0.64, 0.25, 0.16],
      [0.86, 0.25, 0.16],
      [0.63, 0.75, 0.18],
      [0.87, 0.75, 0.18],
    ];
    for (const [u, v, rad] of regions) {
      this.applyExternalSpray('foam', u, v, rad, 0.92);
    }

    const origin = this.car.root.position;
    for (let i = 0; i < 36; i++) {
      const fp = this.foamParticles.find((x) => x.life <= 0);
      if (!fp) break;
      const ang = (i / 36) * Math.PI * 2;
      fp.life = 1.6 + Math.random() * 0.8;
      fp.maxLife = 2.4;
      fp.stuck = false;
      fp.scale = 1.0 + Math.random() * 0.8;
      fp.pos.set(origin.x + Math.cos(ang) * 0.85, 0.85 + Math.random() * 0.9, origin.z + Math.sin(ang) * 1.65);
      fp.vel.set(Math.cos(ang) * (2.6 + Math.random() * 1.8), 2.4 + Math.random() * 2.2, Math.sin(ang) * (2.6 + Math.random() * 1.8));
    }

    this.addCombo(2);
    this.onEventToast?.('Пенный залп 360°! Пена растворяет грязь');
    return true;
  }

  public applyGantryScrub(gantryZ: number, dt: number): void {
    if (!this.car) return;
    if (gantryZ < -2.7 || gantryZ > 2.7) return;

    const nz = THREE.MathUtils.clamp((2.55 - gantryZ) / 5.1, 0.03, 0.97);
    this.gantryTickTimer += dt;
    if (this.gantryTickTimer >= 0.07) {
      this.gantryTickTimer = 0;
      // Top brush sweep
      for (const nx of [0.20, 0.50, 0.80]) {
        this.applyExternalSpray('water', 0.02 + nx * 0.46, 0.52 + nz * 0.46, 0.085, 0.78);
        this.applyExternalSpray('foam', 0.02 + nx * 0.46, 0.52 + nz * 0.46, 0.07, 0.42);
      }
      // Left & Right side brush sweeps
      for (const ny of [0.22, 0.50, 0.78]) {
        this.applyExternalSpray('water', 0.02 + nz * 0.46, 0.02 + ny * 0.46, 0.09, 0.82);
        this.applyExternalSpray('water', 0.52 + nz * 0.46, 0.02 + ny * 0.46, 0.09, 0.82);
      }
      // Front/rear bumpers when gantry reaches ends
      if (gantryZ < -1.8) {
        this.applyExternalSpray('water', 0.63, 0.72, 0.14, 0.75);
      } else if (gantryZ > 1.8) {
        this.applyExternalSpray('water', 0.87, 0.72, 0.14, 0.75);
      }

      // Splash mist around active rollers
      for (const sx of [-1.15, 0, 1.15]) {
        const mp = this.mistData.find((x) => x.life <= 0);
        if (!mp) break;
        mp.life = 0.25;
        mp.pos.set(sx, sx === 0 ? 2.15 : 1.15, gantryZ);
        mp.vel.set((Math.random() - 0.5) * 2.2, 1.2 + Math.random(), (Math.random() - 0.5) * 2.2);
      }
    }

    // Knock off any 3D mud clumps brushed by the gantry
    for (let i = 0; i < this.car.mudClumps.length; i++) {
      const c = this.car.mudClumps[i];
      if (!c.active) continue;
      c.mesh.getWorldPosition(this.tmpWorldPos);
      if (Math.abs(this.tmpWorldPos.z - gantryZ) < 0.42) {
        const knocked = this.car.popMudClump(i, new THREE.Vector3((Math.random() - 0.5) * 2, 1.5, 1.8));
        if (knocked) {
          this.clumpsPopped++;
          this.clumpBonusCash += knocked.reward;
          this.applyExternalSpray('water', knocked.uv.x, knocked.uv.y, 0.16, 0.98);
          this.sound.playClumpPop();
          this.addCombo(1);
          this.onEventToast?.(`Щётка сбила комок! +$${knocked.reward}`);
        }
      }
    }
  }

  private stampCanvas(
    ctx: CanvasRenderingContext2D,
    size: number,
    u: number,
    v: number,
    radiusPx: number,
    mode: WashTool,
    strength: number
  ): void {
    const cx = u * size;
    const cy = (1 - v) * size;
    const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.15, cx, cy, radiusPx);

    if (mode === 'water' || mode === 'turbo') {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'source-over';
      const alpha = THREE.MathUtils.clamp(strength, 0.25, 0.99);
      grad.addColorStop(0, `rgba(0, 0, 255, ${alpha})`);
      grad.addColorStop(0.58, `rgba(0, 0, 245, ${alpha * 0.90})`);
      grad.addColorStop(1, 'rgba(0, 0, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    } else if (mode === 'wax') {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'source-over';
      const alpha = THREE.MathUtils.clamp(strength * 0.62, 0.25, 0.72);
      grad.addColorStop(0, `rgba(0, 0, 255, ${alpha})`);
      grad.addColorStop(0.65, `rgba(0, 0, 255, ${alpha * 0.8})`);
      grad.addColorStop(1, 'rgba(0, 0, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    } else if (mode === 'foam') {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      grad.addColorStop(0, `rgba(0, ${Math.floor(210 * strength)}, 90, 1)`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    } else if (mode === 'dryer') {
      grad.addColorStop(0, 'rgba(0, 0, 40, 0.85)');
      grad.addColorStop(1, 'rgba(0, 0, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public getUvState(u: number, v: number): { dirt: number; foam: number } {
    const data = this.latestEvalData;
    if (!data) return { dirt: 255, foam: 0 };
    const size = this.latestEvalSize;
    const px = Math.max(0, Math.min(size - 1, Math.floor(u * size)));
    const py = Math.max(0, Math.min(size - 1, Math.floor((1 - v) * size)));
    const idx = (py * size + px) * 4;
    return { dirt: data[idx], foam: data[idx + 1] };
  }

  public applyExternalSpray(
    tool: WashTool,
    u: number,
    v: number,
    radiusNorm: number,
    strength: number
  ): void {
    if (!this.car) return;
    const rMask = radiusNorm * this.car.maskCanvas.width;
    const rEval = Math.max(3.0, radiusNorm * this.car.evalCanvas.width);
    this.stampCanvas(this.car.maskCtx, this.car.maskCanvas.width, u, v, rMask, tool, strength);
    this.stampCanvas(this.car.evalCtx, this.car.evalCanvas.width, u, v, rEval, tool, strength);
    if (tool === 'foam') {
      this.foamActiveOnCar = true;
    }
    this.maskDirty = true;
  }

  public spawnExternalSprayVisuals(
    tool: WashTool,
    origin: THREE.Vector3,
    hitPoint: THREE.Vector3 | null,
    hitNormal: THREE.Vector3 | null,
    aimDir: THREE.Vector3
  ): void {
    if (tool === 'water' || tool === 'turbo') {
      const spawnCount = tool === 'turbo' ? 2 : 1;
      for (let s = 0; s < spawnCount; s++) {
        const p = this.jetParticles.find((x) => x.life <= 0);
        if (!p) break;
        p.life = 0.16;
        p.maxLife = 0.16;
        p.pos.copy(origin);
        p.vel.copy(aimDir).multiplyScalar(20 + Math.random() * 4);
        p.vel.x += (Math.random() - 0.5) * 1.1;
        p.vel.y += (Math.random() - 0.5) * 1.1;
        p.vel.z += (Math.random() - 0.5) * 1.1;
      }

      if (hitPoint && hitNormal) {
        for (let m = 0; m < 2; m++) {
          const mp = this.mistData.find((x) => x.life <= 0);
          if (!mp) break;
          mp.life = 0.24 + Math.random() * 0.16;
          mp.pos.copy(hitPoint).addScaledVector(hitNormal, 0.04);
          mp.vel.copy(hitNormal).multiplyScalar(1.4 + Math.random() * 1.8);
          mp.vel.x += (Math.random() - 0.5) * 2.0;
          mp.vel.y += Math.random() * 1.4;
          mp.vel.z += (Math.random() - 0.5) * 2.0;
        }
      }
    } else if (tool === 'foam') {
      const fp = this.foamParticles.find((x) => x.life <= 0);
      if (fp) {
        fp.life = 0.30;
        fp.maxLife = 2.0;
        fp.stuck = false;
        fp.scale = 0.55 + Math.random() * 0.55;
        fp.pos.copy(origin);
        fp.vel.copy(aimDir).multiplyScalar(12 + Math.random() * 3);
        fp.vel.x += (Math.random() - 0.5) * 1.6;
        fp.vel.y += (Math.random() - 0.5) * 1.6;
        fp.vel.z += (Math.random() - 0.5) * 1.6;
      }
      if (hitPoint && hitNormal && Math.random() < 0.6) {
        const stuckFp = this.foamParticles.find((x) => x.life <= 0);
        if (stuckFp) {
          stuckFp.stuck = true;
          stuckFp.life = 2.6;
          stuckFp.maxLife = 2.6;
          stuckFp.scale = 0.8 + Math.random() * 0.7;
          stuckFp.pos.copy(hitPoint).addScaledVector(hitNormal, 0.02);
          stuckFp.vel.set(0, -0.04, 0);
        }
      }
    }
  }

  private spawnParticles(hitPoint: THREE.Vector3 | null, hitNormal: THREE.Vector3 | null): void {
    this.nozzleTip.getWorldPosition(this.nozzleWorld);
    if (hitPoint) {
      this.forwardVec.copy(hitPoint).sub(this.nozzleWorld).normalize();
    } else {
      this.forwardVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    }

    if (this.activeTool === 'water' || this.activeTool === 'turbo') {
      const spawnCount = this.activeTool === 'turbo' ? 4 : 2;
      for (let s = 0; s < spawnCount; s++) {
        const p = this.jetParticles.find((x) => x.life <= 0);
        if (!p) break;
        p.life = 0.18;
        p.maxLife = 0.18;
        p.pos.copy(this.nozzleWorld);
        p.vel.copy(this.forwardVec).multiplyScalar(22 + Math.random() * 5);
        p.vel.x += (Math.random() - 0.5) * 1.4;
        p.vel.y += (Math.random() - 0.5) * 1.4;
        p.vel.z += (Math.random() - 0.5) * 1.4;
      }

      if (hitPoint && hitNormal) {
        for (let m = 0; m < 4; m++) {
          const mp = this.mistData.find((x) => x.life <= 0);
          if (!mp) break;
          mp.life = 0.28 + Math.random() * 0.22;
          mp.pos.copy(hitPoint).addScaledVector(hitNormal, 0.04);
          mp.vel.copy(hitNormal).multiplyScalar(1.6 + Math.random() * 2.2);
          mp.vel.x += (Math.random() - 0.5) * 2.4;
          mp.vel.y += Math.random() * 1.8;
          mp.vel.z += (Math.random() - 0.5) * 2.4;
        }
      }
    } else if (this.activeTool === 'foam') {
      for (let s = 0; s < 3; s++) {
        const fp = this.foamParticles.find((x) => x.life <= 0);
        if (!fp) break;
        fp.life = 0.35;
        fp.maxLife = 2.6;
        fp.stuck = false;
        fp.scale = 0.65 + Math.random() * 0.65;
        fp.pos.copy(this.nozzleWorld);
        fp.vel.copy(this.forwardVec).multiplyScalar(14 + Math.random() * 3);
        fp.vel.x += (Math.random() - 0.5) * 2.2;
        fp.vel.y += (Math.random() - 0.5) * 2.2;
        fp.vel.z += (Math.random() - 0.5) * 2.2;
      }
      if (hitPoint && hitNormal) {
        const stuckFp = this.foamParticles.find((x) => x.life <= 0);
        if (stuckFp) {
          stuckFp.stuck = true;
          stuckFp.life = 3.2;
          stuckFp.maxLife = 3.2;
          stuckFp.scale = 0.9 + Math.random() * 0.8;
          stuckFp.pos.copy(hitPoint).addScaledVector(hitNormal, 0.02);
          stuckFp.pos.x += (Math.random() - 0.5) * 0.14;
          stuckFp.pos.y += (Math.random() - 0.5) * 0.14;
          stuckFp.pos.z += (Math.random() - 0.5) * 0.14;
          stuckFp.vel.set(0, -0.045, 0);
        }
      }
    } else if ((this.activeTool === 'dryer' || this.activeTool === 'wax') && hitPoint && hitNormal) {
      const count = this.activeTool === 'wax' ? 4 : 3;
      for (let m = 0; m < count; m++) {
        const mp = this.mistData.find((x) => x.life <= 0);
        if (!mp) break;
        mp.life = this.activeTool === 'wax' ? 0.34 : 0.22;
        mp.pos.copy(hitPoint).addScaledVector(hitNormal, 0.04);
        mp.vel.copy(hitNormal).multiplyScalar(this.activeTool === 'wax' ? 1.8 : 2.6);
        mp.vel.x += (Math.random() - 0.5) * 3.0;
        mp.vel.y += this.activeTool === 'wax' ? 1.1 + Math.random() : 0;
        mp.vel.z += (Math.random() - 0.5) * 3.0;
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.jetCount; i++) {
      const p = this.jetParticles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.pos.addScaledVector(p.vel, dt);
        p.vel.y -= 5.0 * dt;
        this.dummy.position.copy(p.pos);
        this.lookTarget.copy(p.pos).add(p.vel);
        this.dummy.lookAt(this.lookTarget);
        this.dummy.scale.set(1, 1, 1.4);
      } else {
        this.dummy.position.set(0, -90, 0);
        this.dummy.scale.setScalar(0.001);
      }
      this.dummy.updateMatrix();
      this.jetMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.jetMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.foamCount; i++) {
      const fp = this.foamParticles[i];
      if (fp.life > 0) {
        fp.life -= dt;
        fp.pos.addScaledVector(fp.vel, dt);
        if (!fp.stuck) fp.vel.y -= 6.5 * dt;
        const fade = THREE.MathUtils.clamp(fp.life / 0.5, 0, 1);
        this.dummy.position.copy(fp.pos);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(fp.scale * fade);
      } else {
        this.dummy.position.set(0, -90, 0);
        this.dummy.scale.setScalar(0.001);
      }
      this.dummy.updateMatrix();
      this.foamMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.foamMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.mistCount; i++) {
      const mp = this.mistData[i];
      if (mp.life > 0) {
        mp.life -= dt;
        mp.pos.addScaledVector(mp.vel, dt);
        mp.vel.y -= 2.8 * dt;
        this.mistPosArr[i * 3] = mp.pos.x;
        this.mistPosArr[i * 3 + 1] = mp.pos.y;
        this.mistPosArr[i * 3 + 2] = mp.pos.z;
      } else {
        this.mistPosArr[i * 3] = 0;
        this.mistPosArr[i * 3 + 1] = -90;
        this.mistPosArr[i * 3 + 2] = 0;
      }
    }
    this.mistPoints.geometry.attributes.position.needsUpdate = true;

    if (this.car) {
      for (const clump of this.car.mudClumps) {
        if (!clump.active && clump.flyLife > 0) {
          clump.flyLife -= dt;
          clump.mesh.position.addScaledVector(clump.vel, dt);
          clump.vel.y -= 13.5 * dt;
          clump.mesh.rotation.x += clump.rotVel.x * dt;
          clump.mesh.rotation.y += clump.rotVel.y * dt;
          clump.mesh.scale.multiplyScalar(Math.max(0.84, 1 - dt * 1.4));
          if (clump.flyLife <= 0 || clump.mesh.position.y < 0.04) {
            clump.mesh.visible = false;
            clump.flyLife = 0;
          }
        }
      }
    }
  }

  private processFoamChemistry(dt: number, foamUpgradeLv: number): void {
    if (!this.car || !this.foamActiveOnCar) return;
    this.foamTickTimer += dt;
    if (this.foamTickTimer < 0.14) return;
    this.foamTickTimer = 0;

    const { maskCanvas, maskCtx, evalCanvas, evalCtx, maskTex } = this.car;
    const img = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const d = img.data;
    const dissolveRate = 24 + foamUpgradeLv * 14;
    let hasFoam = false;

    for (let i = 0; i < d.length; i += 4) {
      const g = d[i + 1];
      if (g > 20) {
        hasFoam = true;
        d[i] = Math.max(0, d[i] - dissolveRate);
        d[i + 1] = Math.max(0, g - 10);
      }
    }

    if (hasFoam) {
      maskCtx.putImageData(img, 0, 0);
      maskTex.needsUpdate = true;

      const eImg = evalCtx.getImageData(0, 0, evalCanvas.width, evalCanvas.height);
      const ed = eImg.data;
      for (let i = 0; i < ed.length; i += 4) {
        if (ed[i + 1] > 20) {
          ed[i] = Math.max(0, ed[i] - dissolveRate);
          ed[i + 1] = Math.max(0, ed[i + 1] - 10);
        }
      }
      evalCtx.putImageData(eImg, 0, 0);
    } else {
      this.foamActiveOnCar = false;
    }
  }

  public computeCleanliness(): number {
    if (!this.car) return 0;
    const { evalCanvas, evalCtx, validPixels } = this.car;
    if (validPixels.length === 0) return 100;

    const data = evalCtx.getImageData(0, 0, evalCanvas.width, evalCanvas.height).data;
    this.latestEvalData = data;
    this.latestEvalSize = evalCanvas.width;
    let cleanCount = 0;
    for (let i = 0; i < validPixels.length; i++) {
      const idx = validPixels[i] * 4;
      if (data[idx] < 64 && data[idx + 1] < 72) cleanCount++;
    }
    return (cleanCount / validPixels.length) * 100;
  }

  private processAutoDryer(dt: number, enabled: boolean): void {
    if (!enabled || !this.car || this.cleanPercent < 90.0) return;
    this.autoDryTimer += dt;
    if (this.autoDryTimer < 0.16) return;
    this.autoDryTimer = 0;

    const { maskCanvas, maskCtx, evalCanvas, evalCtx, maskTex } = this.car;
    const img = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const d = img.data;
    let changed = false;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 0) {
        d[i] = Math.max(0, d[i] - 36);
        changed = true;
      }
      if (d[i + 1] > 0) {
        d[i + 1] = Math.max(0, d[i + 1] - 42);
        changed = true;
      }
      if (d[i + 2] < 220 && d[i] < 45) {
        d[i + 2] = 220;
      }
    }
    if (changed) {
      maskCtx.putImageData(img, 0, 0);
      maskTex.needsUpdate = true;

      const eImg = evalCtx.getImageData(0, 0, evalCanvas.width, evalCanvas.height);
      const ed = eImg.data;
      for (let i = 0; i < ed.length; i += 4) {
        if (ed[i] > 0) ed[i] = Math.max(0, ed[i] - 36);
        if (ed[i + 1] > 0) ed[i + 1] = Math.max(0, ed[i + 1] - 42);
      }
      evalCtx.putImageData(eImg, 0, 0);
    }
  }

  public update(
    dt: number,
    nowSec: number,
    isMoving: boolean,
    crouched: boolean,
    equipment: EquipmentState,
    skills: SkillState,
    autoDryer = false
  ): void {
    this.raycaster.far = 8.5 + equipment.tank * 1.6;

    if (this.foamBlastCooldown > 0) {
      this.foamBlastCooldown = Math.max(0, this.foamBlastCooldown - dt);
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboCount = 0;
      }
    }

    if (isMoving) this.bobPhase += dt * (crouched ? 6.5 : 9.5);
    const bobX = isMoving ? Math.cos(this.bobPhase * 0.5) * 0.012 : Math.sin(nowSec * 1.4) * 0.002;
    const bobY = isMoving ? Math.abs(Math.sin(this.bobPhase)) * 0.014 : Math.cos(nowSec * 1.1) * 0.002;

    const targetRecoil = this.isFiring ? (this.activeTool === 'turbo' ? 0.028 : 0.015) : 0;
    this.recoil = THREE.MathUtils.damp(this.recoil, targetRecoil, 18, dt);
    const jitter = this.isFiring ? (Math.random() - 0.5) * 0.004 : 0;

    this.gunPivot.position.set(0.28 + bobX + jitter, -0.25 - bobY + jitter, -0.42 + this.recoil);
    this.gunPivot.rotation.set(this.recoil * 1.5, 0, crouched ? -0.14 : 0);
    this.triggerMesh.rotation.x = this.isFiring ? -0.45 : 0;

    let surfaceHit: SurfaceType = 'air';
    let hitPoint: THREE.Vector3 | null = null;
    let hitNormal: THREE.Vector3 | null = null;

    if (this.isFiring && this.car) {
      const flowRate =
        this.activeTool === 'dryer' || this.activeTool === 'wax'
          ? 0.2
          : this.activeTool === 'turbo'
            ? 1.45
            : 1.0;
      this.waterUnitsUsed += dt * 4.2 * flowRate;

      const masteryBonus = 1 + skills.washMastery * 0.14;
      const nozzleLv = equipment.nozzle;
      const foamLv = equipment.foamGen;
      const tankLv = equipment.tank;
      const dryerLv = equipment.dryer;

      let baseRadiusNorm = (0.082 + (nozzleLv - 1) * 0.022) * masteryBonus;
      let baseStrength = Math.min(
        0.99,
        (0.86 + (nozzleLv - 1) * 0.08 + (tankLv - 1) * 0.06) * (1 + skills.washMastery * 0.05)
      );

      if (this.activeTool === 'turbo') {
        baseRadiusNorm *= 1.32;
        baseStrength = 0.99;
      } else if (this.activeTool === 'foam') {
        baseRadiusNorm = (0.112 + (foamLv - 1) * 0.024) * masteryBonus;
        baseStrength = Math.min(1.0, 0.88 + (foamLv - 1) * 0.08);
        this.foamActiveOnCar = true;
      } else if (this.activeTool === 'dryer') {
        baseRadiusNorm = (0.120 + dryerLv * 0.022) * masteryBonus;
        baseStrength = 0.96;
      } else if (this.activeTool === 'wax') {
        baseRadiusNorm = 0.115 * masteryBonus;
        baseStrength = 0.82;
      }

      // Check 3D Mud Clumps & Wet Leaves under crosshair first
      if (this.car.clumpMeshes.length > 0 && this.activeTool !== 'dryer') {
        this.raycaster.setFromCamera(this.centerNDC, this.camera);
        const clumpHits = this.raycaster.intersectObjects(this.car.clumpMeshes, false);
        if (clumpHits.length > 0) {
          const ch = clumpHits[0];
          const cIdx = ch.object.userData.clumpIndex as number;
          this.forwardVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
          const knocked = this.car.popMudClump(cIdx, this.forwardVec);
          if (knocked) {
            this.clumpsPopped++;
            this.clumpBonusCash += knocked.reward;
            this.applyExternalSpray('water', knocked.uv.x, knocked.uv.y, 0.16, 0.98);
            this.sound.playClumpPop();
            this.addCombo(1);
            this.onEventToast?.(`Комок сбит! +$${knocked.reward}`);
            for (let m = 0; m < 8; m++) {
              const mp = this.mistData.find((x) => x.life <= 0);
              if (!mp) break;
              mp.life = 0.35;
              mp.pos.copy(ch.point);
              mp.vel.set((Math.random() - 0.5) * 4, 1.8 + Math.random() * 2, (Math.random() - 0.5) * 4);
            }
          }
        }
      }

      let hitBodyThisFrame = false;
      for (let rIdx = 0; rIdx < this.fanOffsets.length; rIdx++) {
        const [ox, oy, weight] = this.fanOffsets[rIdx];
        this.fanNDC.set(this.centerNDC.x + ox, this.centerNDC.y + oy);
        this.raycaster.setFromCamera(this.fanNDC, this.camera);
        const hits = this.raycaster.intersectObjects(this.car.washableMeshes, false);

        if (hits.length > 0) {
          hitBodyThisFrame = true;
          const h = hits[0];
          if (rIdx === 0 || !hitPoint) {
            hitPoint = h.point;
            if (h.face) {
              hitNormal = this.hitNormal.copy(h.face.normal).transformDirection(h.object.matrixWorld);
            }
            surfaceHit = (h.object.userData.surfaceType as SurfaceType) || 'metal';
          }

          if (h.uv) {
            const radiusNorm = baseRadiusNorm * weight;
            const strength = baseStrength * (rIdx === 0 ? 1 : 0.85);
            const rMask = radiusNorm * this.car.maskCanvas.width;
            const rEval = Math.max(3.0, radiusNorm * this.car.evalCanvas.width);

            this.stampCanvas(this.car.maskCtx, this.car.maskCanvas.width, h.uv.x, h.uv.y, rMask, this.activeTool, strength);
            this.stampCanvas(this.car.evalCtx, this.car.evalCanvas.width, h.uv.x, h.uv.y, rEval, this.activeTool, strength);

            if (this.activeTool === 'dryer') {
              this.stampCanvas(this.car.maskCtx, this.car.maskCanvas.width, h.uv.x, h.uv.y, rMask * 0.8, 'water', 0.82);
              this.stampCanvas(this.car.evalCtx, this.car.evalCanvas.width, h.uv.x, h.uv.y, rEval * 0.8, 'water', 0.82);
            }

            this.maskDirty = true;
          }
        }
      }

      if (hitBodyThisFrame) {
        if (this.activeTool === 'wax') {
          this.waxScore += dt * 10;
        }
        this.comboGainTimer += dt;
        if (this.comboGainTimer >= 0.72) {
          this.comboGainTimer = 0;
          this.addCombo(1);
        }
      }

      this.spawnParticles(hitPoint, hitNormal);
    }

    if (this.maskDirty && this.car) {
      this.car.maskTex.needsUpdate = true;
      this.maskDirty = false;
    }

    this.processFoamChemistry(dt, equipment.foamGen);
    this.processAutoDryer(dt, autoDryer);
    this.updateParticles(dt);

    this.cleanEvalTimer += dt;
    if (this.cleanEvalTimer >= 0.14) {
      this.cleanEvalTimer = 0;
      this.cleanPercent = this.computeCleanliness();
    }

    this.sound.updateSpray(this.isFiring ? this.activeTool : null, surfaceHit, nowSec);
  }
}
