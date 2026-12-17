import * as THREE from 'three';
import { WashTool } from '../audio/SoundEngine';
import { HelperId, HelperProgress, HelpersState } from '../economy/OrderSystem';
import { CarData } from './CarBuilder';
import { WashSystem } from '../gameplay/WashSystem';

interface HelperVisualConfig {
  id: HelperId;
  suitColor: number;
  accentColor: number;
  capColor: number;
  skinColor: number;
  idlePos: [number, number, number];
  defaultTool: WashTool;
  longWand: boolean;
}

const HELPER_CONFIGS: Record<HelperId, HelperVisualConfig> = {
  ivan: {
    id: 'ivan',
    suitColor: 0x1d4ed8,
    accentColor: 0x38bdf8,
    capColor: 0xf59e0b,
    skinColor: 0xe6b89c,
    idlePos: [-4.25, 0, -2.6],
    defaultTool: 'water',
    longWand: false,
  },
  elena: {
    id: 'elena',
    suitColor: 0x0f766e,
    accentColor: 0x2dd4bf,
    capColor: 0xf8fafc,
    skinColor: 0xf0c9b1,
    idlePos: [3.95, 0, 0.2],
    defaultTool: 'foam',
    longWand: true,
  },
  maks: {
    id: 'maks',
    suitColor: 0x18181b,
    accentColor: 0xf59e0b,
    capColor: 0xf59e0b,
    skinColor: 0xdead8f,
    idlePos: [-4.25, 0, 2.7],
    defaultTool: 'turbo',
    longWand: true,
  },
};

interface HelperActor {
  id: HelperId;
  cfg: HelperVisualConfig;
  progress: HelperProgress;
  root: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  nozzleTip: THREE.Object3D;
  nozzleGlowMat: THREE.MeshStandardMaterial;
  powerRingMesh: THREE.Mesh;
  speedStripeMesh: THREE.Mesh;

  pos: THREE.Vector3;
  yaw: number;
  walkPhase: number;
  standGoal: THREE.Vector3;
  targetPoint: THREE.Vector3;
  hasTarget: boolean;
  spraying: boolean;
  activeTool: WashTool;
  retargetTimer: number;
  sprayTimer: number;
  sweepPhase: number;
}

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _candidateTarget = new THREE.Vector3();
const _candidateStand = new THREE.Vector3();
const _steerGoal = new THREE.Vector3();
const _toGoal = new THREE.Vector3();
const _nozzleWorld = new THREE.Vector3();
const _aimPoint = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();

export class HelperSystem {
  private readonly scene: THREE.Scene;
  private readonly washSystem: WashSystem;
  private readonly raycaster = new THREE.Raycaster();
  private readonly actors = new Map<HelperId, HelperActor>();
  private readonly rootGroup = new THREE.Group();
  private shadowTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, washSystem: WashSystem, initialHelpers: HelpersState) {
    this.scene = scene;
    this.washSystem = washSystem;
    this.shadowTex = this.createContactShadowTexture();
    this.scene.add(this.rootGroup);
    this.syncFromSave(initialHelpers);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.52)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public syncFromSave(helpers: HelpersState): void {
    (['ivan', 'elena', 'maks'] as HelperId[]).forEach((id) => {
      const prog = helpers[id];
      const existing = this.actors.get(id);

      if (!prog.hired) {
        if (existing) {
          this.disposeActor(existing);
          this.actors.delete(id);
        }
        return;
      }

      if (!existing) {
        const actor = this.buildActor(id, { ...prog });
        this.actors.set(id, actor);
        this.rootGroup.add(actor.root);
      } else {
        existing.progress = { ...prog };
        existing.powerRingMesh.visible = prog.power >= 2;
        existing.powerRingMesh.scale.setScalar(0.9 + prog.power * 0.12);
        existing.speedStripeMesh.visible = prog.speed >= 2;
        existing.nozzleGlowMat.emissiveIntensity = 0.25 + prog.power * 0.22;
      }
    });
  }

  private buildActor(id: HelperId, progress: HelperProgress): HelperActor {
    const cfg = HELPER_CONFIGS[id];
    const root = new THREE.Group();
    root.position.set(cfg.idlePos[0], cfg.idlePos[1], cfg.idlePos[2]);

    const suitMat = new THREE.MeshStandardMaterial({
      color: cfg.suitColor,
      roughness: 0.78,
      metalness: 0.08,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: cfg.accentColor,
      roughness: 0.42,
      metalness: 0.25,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.55,
      metalness: 0.15,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: cfg.skinColor,
      roughness: 0.68,
      metalness: 0.02,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: cfg.capColor,
      roughness: 0.62,
      metalness: 0.1,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.2,
      metalness: 0.92,
    });
    const nozzleGlowMat = new THREE.MeshStandardMaterial({
      color: cfg.accentColor,
      emissive: cfg.accentColor,
      emissiveIntensity: 0.25 + progress.power * 0.22,
      roughness: 0.22,
      metalness: 0.85,
    });

    // Grounded contact shadow disc
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.016;
    root.add(shadowDisc);

    // Articulated Legs (grounded at y = 0)
    const makeLeg = (xOff: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 0.76, 0);

      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.62, 0.16), suitMat);
      thigh.position.y = -0.31;
      thigh.castShadow = true;
      pivot.add(thigh);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.24), bootMat);
      boot.position.set(0, -0.68, 0.035);
      boot.castShadow = true;
      pivot.add(boot);

      root.add(pivot);
      return pivot;
    };
    const leftLegPivot = makeLeg(-0.11);
    const rightLegPivot = makeLeg(0.11);

    // Torso & Vest
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.25), suitMat);
    torso.position.set(0, 1.08, 0);
    torso.castShadow = true;
    root.add(torso);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.27), bootMat);
    belt.position.set(0, 0.82, 0);
    root.add(belt);

    const speedStripeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.27), accentMat);
    speedStripeMesh.position.set(0, 1.19, 0);
    speedStripeMesh.visible = progress.speed >= 2;
    root.add(speedStripeMesh);

    // Pressure Tank / Backpack
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12), accentMat);
    pack.position.set(0, 1.1, -0.18);
    pack.castShadow = true;
    root.add(pack);

    const packCap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.07, 12), steelMat);
    packCap.position.set(0, 1.33, -0.18);
    root.add(packCap);

    // Head + Peaked Cap + Visor
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.51, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), skinMat);
    head.castShadow = true;
    headGroup.add(head);

    const capDome = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.26), capMat);
    capDome.position.set(0, 0.12, 0);
    headGroup.add(capDome);

    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.14), capMat);
    capBrim.position.set(0, 0.08, 0.17);
    headGroup.add(capBrim);

    if (id === 'maks') {
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 0.065, 0.05),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.15, metalness: 0.8 })
      );
      visor.position.set(0, 0.02, 0.115);
      headGroup.add(visor);
    }
    root.add(headGroup);

    // Left Arm (stabilizer)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.27, 1.31, 0);
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.11), suitMat);
    leftSleeve.position.y = -0.21;
    leftSleeve.castShadow = true;
    leftArmPivot.add(leftSleeve);
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), bootMat);
    leftHand.position.y = -0.45;
    leftArmPivot.add(leftHand);
    root.add(leftArmPivot);

    // Right Arm + Spray Lance
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.27, 1.31, 0);
    const rightSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.11), suitMat);
    rightSleeve.position.y = -0.20;
    rightSleeve.castShadow = true;
    rightArmPivot.add(rightSleeve);

    const lanceGroup = new THREE.Group();
    lanceGroup.position.set(0, -0.38, 0.08);
    lanceGroup.rotation.x = -Math.PI / 2;

    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.22), bootMat);
    gunBody.position.set(0, 0, -0.05);
    lanceGroup.add(gunBody);

    const barrelLen = cfg.longWand ? 0.62 : 0.46;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, barrelLen, 10), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.15 - barrelLen * 0.5);
    lanceGroup.add(barrel);

    const powerRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 16), nozzleGlowMat);
    powerRingMesh.position.set(0, 0.01, -0.15 - barrelLen);
    powerRingMesh.visible = progress.power >= 2;
    lanceGroup.add(powerRingMesh);

    const nozzleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.015, 0.07, 10), nozzleGlowMat);
    nozzleMesh.rotation.x = Math.PI / 2;
    nozzleMesh.position.set(0, 0.01, -0.18 - barrelLen);
    lanceGroup.add(nozzleMesh);

    const nozzleTip = new THREE.Object3D();
    nozzleTip.position.set(0, 0.01, -0.22 - barrelLen);
    lanceGroup.add(nozzleTip);

    rightArmPivot.add(lanceGroup);
    root.add(rightArmPivot);

    return {
      id,
      cfg,
      progress,
      root,
      leftLegPivot,
      rightLegPivot,
      leftArmPivot,
      rightArmPivot,
      headGroup,
      nozzleTip,
      nozzleGlowMat,
      powerRingMesh,
      speedStripeMesh,
      pos: root.position,
      yaw: id === 'elena' ? -Math.PI / 2 : Math.PI / 2,
      walkPhase: Math.random() * Math.PI * 2,
      standGoal: new THREE.Vector3(cfg.idlePos[0], 0, cfg.idlePos[2]),
      targetPoint: new THREE.Vector3(0, 1, 0),
      hasTarget: false,
      spraying: false,
      activeTool: cfg.defaultTool,
      retargetTimer: 0.2,
      sprayTimer: 0,
      sweepPhase: Math.random() * Math.PI * 2,
    };
  }

  private pickDirtyTarget(actor: HelperActor, car: CarData): boolean {
    const hw = car.dimensions.halfW;
    const hl = car.dimensions.halfL;
    const spreadX = hw + 1.12;
    const spreadZ = hl + 1.12;

    let bestScore = -1;
    let found = false;

    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const sx = THREE.MathUtils.clamp(Math.cos(angle) * (spreadX + Math.random() * 0.35), -4.8, 4.3);
      const sz = THREE.MathUtils.clamp(Math.sin(angle) * (spreadZ + Math.random() * 0.35), -7.1, 7.1);

      // Keep outside car AABB
      let standX = sx;
      let standZ = sz;
      if (Math.abs(standX) < hw + 0.85 && Math.abs(standZ) < hl + 0.85) {
        if (Math.abs(standX) / hw > Math.abs(standZ) / hl) {
          standX = (standX >= 0 ? 1 : -1) * (hw + 0.95);
        } else {
          standZ = (standZ >= 0 ? 1 : -1) * (hl + 0.95);
        }
      }

      // Ray starts at helper's actual shoulder/nozzle height (higher if roof-biased)
      const aimHigh = i % 3 === 0 || actor.id === 'elena';
      const rayStartY = aimHigh ? 1.72 : 1.15;
      _rayOrigin.set(standX, rayStartY, standZ);

      const tx = (Math.random() - 0.5) * hw * 1.1;
      const ty = aimHigh ? 1.25 + Math.random() * 0.95 : 0.35 + Math.random() * 0.95;
      const tz = (Math.random() - 0.5) * hl * 1.3;
      _rayDir.set(tx - standX, ty - rayStartY, tz - standZ).normalize();

      this.raycaster.set(_rayOrigin, _rayDir);
      this.raycaster.far = 4.5 + actor.progress.power * 0.85;
      const hits = this.raycaster.intersectObjects(car.washableMeshes, false);
      if (hits.length === 0 || !hits[0].uv) continue;

      const h = hits[0];
      const uvState = this.washSystem.getUvState(h.uv!.x, h.uv!.y);
      if (uvState.dirt < 64 && uvState.foam < 72) continue;

      // Prefer spots away from other helpers and with heavy dirt
      let minOtherDist = 4.0;
      this.actors.forEach((other) => {
        if (other.id !== actor.id && other.hasTarget) {
          const d = Math.hypot(other.standGoal.x - standX, other.standGoal.z - standZ);
          if (d < minOtherDist) minOtherDist = d;
        }
      });

      const distFromSelf = Math.hypot(actor.pos.x - standX, actor.pos.z - standZ);
      const score = uvState.dirt * 1.2 + Math.min(minOtherDist, 2.5) * 45 - distFromSelf * 9;

      if (score > bestScore) {
        bestScore = score;
        found = true;
        _candidateStand.set(standX, 0, standZ);
        _candidateTarget.copy(h.point);

        if (actor.id === 'elena') {
          actor.activeTool = uvState.dirt >= 120 && uvState.foam < 45 ? 'foam' : 'water';
        } else {
          actor.activeTool = actor.cfg.defaultTool;
        }
      }
    }

    if (found) {
      actor.standGoal.copy(_candidateStand);
      actor.targetPoint.copy(_candidateTarget);
      actor.hasTarget = true;
      return true;
    }

    return false;
  }

  private computeSafeSteerGoal(from: THREE.Vector3, goal: THREE.Vector3, car: CarData | null): THREE.Vector3 {
    _steerGoal.copy(goal);
    if (!car) return _steerGoal;

    const hw = car.dimensions.halfW + 0.62;
    const hl = car.dimensions.halfL + 0.62;

    // Sample midpoint along straight path; if inside car footprint, route around nearest corner
    const midX = (from.x + goal.x) * 0.5;
    const midZ = (from.z + goal.z) * 0.5;
    const crossesCar =
      (Math.abs(midX) < hw && Math.abs(midZ) < hl) ||
      (Math.sign(from.x) !== Math.sign(goal.x) && Math.abs(from.z) < hl && Math.abs(goal.z) < hl);

    if (crossesCar) {
      const cornerX = (from.x >= 0 ? 1 : -1) * (hw + 0.42);
      const cornerZ = (from.z + goal.z >= 0 ? 1 : -1) * (hl + 0.42);
      _steerGoal.set(
        THREE.MathUtils.clamp(cornerX, -4.8, 4.3),
        0,
        THREE.MathUtils.clamp(cornerZ, -7.1, 7.1)
      );
    }

    return _steerGoal;
  }

  public update(
    dt: number,
    nowSec: number,
    carState: 'entering' | 'washing' | 'exiting',
    car: CarData | null
  ): void {
    if (this.actors.size === 0) return;

    this.actors.forEach((actor) => {
      const isWashing = carState === 'washing' && car !== null;

      if (!isWashing || !car) {
        actor.hasTarget = false;
        actor.spraying = false;
        actor.standGoal.set(actor.cfg.idlePos[0], 0, actor.cfg.idlePos[2]);
      } else {
        actor.retargetTimer -= dt;
        if (!actor.hasTarget || actor.retargetTimer <= 0) {
          const picked = this.pickDirtyTarget(actor, car);
          actor.retargetTimer = picked ? 2.4 - (actor.progress.speed - 1) * 0.35 : 0.45;
          if (!picked) {
            actor.hasTarget = false;
            actor.spraying = false;
          }
        }
      }

      const steer = this.computeSafeSteerGoal(actor.pos, actor.standGoal, carState !== 'exiting' ? car : null);
      _toGoal.subVectors(steer, actor.pos);
      _toGoal.y = 0;
      const distToSteer = _toGoal.length();
      const distToFinal = Math.hypot(actor.standGoal.x - actor.pos.x, actor.standGoal.z - actor.pos.z);

      const walkSpeed = 1.85 + (actor.progress.speed - 1) * 0.65;
      let isWalking = false;

      if (distToFinal > 0.28 && distToSteer > 0.08) {
        isWalking = true;
        actor.spraying = false;
        _toGoal.normalize();
        const step = Math.min(distToSteer, walkSpeed * dt);
        actor.pos.addScaledVector(_toGoal, step);

        // Soft separation from other helpers
        this.actors.forEach((other) => {
          if (other.id === actor.id) return;
          const dx = actor.pos.x - other.pos.x;
          const dz = actor.pos.z - other.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.001 && d < 0.9) {
            actor.pos.x += (dx / d) * (0.9 - d) * 1.5 * dt;
            actor.pos.z += (dz / d) * (0.9 - d) * 1.5 * dt;
          }
        });

        actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -4.85, 4.35);
        actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, -7.2, 7.2);

        const moveYaw = Math.atan2(_toGoal.x, _toGoal.z);
        actor.yaw = this.dampAngle(actor.yaw, moveYaw, 10, dt);
      } else if (isWashing && actor.hasTarget) {
        const faceYaw = Math.atan2(actor.targetPoint.x - actor.pos.x, actor.targetPoint.z - actor.pos.z);
        actor.yaw = this.dampAngle(actor.yaw, faceYaw, 12, dt);
        actor.spraying = true;
      } else {
        const idleYaw = actor.pos.x < 0 ? Math.PI / 2 : -Math.PI / 2;
        actor.yaw = this.dampAngle(actor.yaw, idleYaw, 6, dt);
        actor.spraying = false;
      }

      actor.root.rotation.y = actor.yaw;

      // Procedural leg & arm kinematics
      if (isWalking) {
        actor.walkPhase += dt * (walkSpeed * 3.8);
        const swing = Math.sin(actor.walkPhase) * 0.58;
        actor.leftLegPivot.rotation.x = swing;
        actor.rightLegPivot.rotation.x = -swing;
        actor.leftArmPivot.rotation.x = -swing * 0.5;
        actor.rightArmPivot.rotation.x = THREE.MathUtils.damp(actor.rightArmPivot.rotation.x, 0.25 + swing * 0.25, 10, dt);
        actor.headGroup.position.y = 1.51 + Math.abs(Math.sin(actor.walkPhase)) * 0.025;
      } else {
        actor.leftLegPivot.rotation.x = THREE.MathUtils.damp(actor.leftLegPivot.rotation.x, 0, 12, dt);
        actor.rightLegPivot.rotation.x = THREE.MathUtils.damp(actor.rightLegPivot.rotation.x, 0, 12, dt);
        actor.leftArmPivot.rotation.x = THREE.MathUtils.damp(actor.leftArmPivot.rotation.x, -0.15, 10, dt);
        actor.headGroup.position.y = 1.51 + Math.sin(nowSec * 2.1 + actor.walkPhase) * 0.008;

        if (actor.spraying && actor.hasTarget) {
          actor.sweepPhase += dt * (2.6 + actor.progress.speed * 0.65);
          const sweepX = Math.sin(actor.sweepPhase) * 0.26;
          const sweepY = Math.cos(actor.sweepPhase * 1.5) * 0.16;
          _aimPoint.set(
            actor.targetPoint.x + sweepX,
            Math.max(0.18, actor.targetPoint.y + sweepY),
            actor.targetPoint.z + Math.cos(actor.sweepPhase) * 0.22
          );

          // Pitch right arm toward target height
          const dy = _aimPoint.y - (actor.pos.y + 1.31);
          const horiz = Math.max(0.5, Math.hypot(_aimPoint.x - actor.pos.x, _aimPoint.z - actor.pos.z));
          const aimPitch = Math.atan2(dy, horiz);
          // rightArm starts hanging down (-Y), rotating X negatively raises it forward (+Z)
          const targetArmRot = -Math.PI / 2 - THREE.MathUtils.clamp(aimPitch, -0.65, 0.95);
          actor.rightArmPivot.rotation.x = THREE.MathUtils.damp(actor.rightArmPivot.rotation.x, targetArmRot, 14, dt);
          actor.rightArmPivot.rotation.y = Math.sin(actor.sweepPhase) * 0.14;

          actor.sprayTimer += dt;
          if (actor.sprayTimer >= 0.095) {
            actor.sprayTimer = 0;
            actor.nozzleTip.getWorldPosition(_nozzleWorld);
            _rayDir.copy(_aimPoint).sub(_nozzleWorld).normalize();

            this.raycaster.set(_nozzleWorld, _rayDir);
            this.raycaster.far = 4.6 + actor.progress.power * 0.95;
            const hits = car ? this.raycaster.intersectObjects(car.washableMeshes, false) : [];

            let hitPt: THREE.Vector3 | null = null;
            let hitNrm: THREE.Vector3 | null = null;
            if (hits.length > 0) {
              const h = hits[0];
              hitPt = h.point;
              if (h.face) {
                hitNrm = _hitNormal.copy(h.face.normal).transformDirection(h.object.matrixWorld);
              }
              if (h.uv) {
                const powerLv = actor.progress.power;
                let radiusNorm = 0.052 + (powerLv - 1) * 0.016;
                let strength = Math.min(0.95, 0.48 + (powerLv - 1) * 0.15);

                if (actor.activeTool === 'foam') {
                  radiusNorm = 0.074 + (powerLv - 1) * 0.018;
                  strength = Math.min(0.95, 0.58 + (powerLv - 1) * 0.12);
                } else if (actor.activeTool === 'turbo') {
                  radiusNorm = 0.068 + (powerLv - 1) * 0.018;
                  strength = Math.min(0.98, 0.64 + (powerLv - 1) * 0.14);
                }

                this.washSystem.applyExternalSpray(actor.activeTool, h.uv.x, h.uv.y, radiusNorm, strength);

                // If target spot is now completely clean, look for next dirty spot quickly
                const st = this.washSystem.getUvState(h.uv.x, h.uv.y);
                if (st.dirt < 50 && st.foam < 50) {
                  actor.retargetTimer = Math.min(actor.retargetTimer, 0.35);
                }
              }
            }

            this.washSystem.spawnExternalSprayVisuals(actor.activeTool, _nozzleWorld, hitPt, hitNrm, _rayDir);
          }
        } else {
          actor.rightArmPivot.rotation.x = THREE.MathUtils.damp(actor.rightArmPivot.rotation.x, -0.22, 10, dt);
          actor.rightArmPivot.rotation.y = THREE.MathUtils.damp(actor.rightArmPivot.rotation.y, 0, 10, dt);
        }
      }
    });
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private disposeActor(actor: HelperActor): void {
    this.rootGroup.remove(actor.root);
    actor.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      }
    });
  }

  public dispose(): void {
    this.actors.forEach((actor) => this.disposeActor(actor));
    this.actors.clear();
    this.shadowTex.dispose();
    this.scene.remove(this.rootGroup);
  }
}
