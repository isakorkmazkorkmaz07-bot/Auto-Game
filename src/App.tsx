import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundEngine, WashTool, WeatherState } from './audio/SoundEngine';
import { JoystickState, TouchController } from './controls/TouchController';
import {
  DEFAULT_HELPERS,
  EquipmentState,
  HelperId,
  HelpersState,
  HelperUpgradeStat,
  OrderConfig,
  OrderSystem,
  PaycheckReceipt,
  SkillState,
} from './economy/OrderSystem';
import { CarBuilder, CarData, CarTypeId, RimStyle } from './entities/CarBuilder';
import { HelperSystem } from './entities/HelperSystem';
import { ExteriorWorld } from './environment/ExteriorWorld';
import { GarageBuilder, GarageLevel } from './environment/GarageBuilder';
import { WashSystem } from './gameplay/WashSystem';
import { WeatherSystem } from './gameplay/WeatherSystem';
import { DecalStyle, TextureGenerator } from './graphics/TextureGenerator';
import { ReceiptModal } from './ui/ReceiptModal';
import { ShopModal } from './ui/ShopModal';

interface GameSaveState {
  cash: number;
  carsWashed: number;
  garageLevel: GarageLevel;
  autoDryer: boolean;
  proMode: boolean;
  equipment: EquipmentState;
  skills: SkillState;
  helpers: HelpersState;
  ownedPaints: string[];
  activePaint: string;
  ownedDecals: DecalStyle[];
  activeDecal: DecalStyle;
  ownedRims: RimStyle[];
  activeRim: RimStyle;
}

const STORAGE_KEY = 'atomarker_carwash_ts_v2';

const CLIENT_PAINT_PALETTE = [
  '#c81e28', // Crimson Red
  '#1d4ed8', // Sapphire Blue
  '#059669', // Emerald Green
  '#ea580c', // Racing Orange
  '#7c3aed', // Royal Violet
  '#0284c7', // Electric Cyan
  '#e2e8f0', // Pearl White
  '#18181b', // Obsidian Black
  '#be123c', // Ruby Rose
  '#d97706', // Amber Gold
  '#0d9488', // Deep Teal
  '#475569', // Gunmetal Silver
];

const CLIENT_PAINT_PALETTE = [
  '#c81e28', // Crimson Red
  '#1d4ed8', // Sapphire Blue
  '#059669', // Emerald Green
  '#ea580c', // Racing Orange
  '#7c3aed', // Royal Violet
  '#0284c7', // Electric Cyan
  '#e2e8f0', // Pearl White
  '#18181b', // Obsidian Black
  '#be123c', // Ruby Rose
  '#d97706', // Amber Gold
  '#0d9488', // Deep Teal
  '#475569', // Gunmetal Silver
];

const DEFAULT_SAVE: GameSaveState = {
  cash: 150,
  carsWashed: 0,
  garageLevel: 1,
  autoDryer: false,
  proMode: false,
  equipment: {
    nozzle: 1,
    foamGen: 1,
    tank: 1,
    dryer: 0,
  },
  skills: {
    moveSpeed: 0,
    washMastery: 0,
    charisma: 0,
    eagleEye: 0,
  },
  helpers: DEFAULT_HELPERS,
  ownedPaints: ['#c81e28', '#1d4ed8', '#e2e8f0'],
  activePaint: '#c81e28',
  ownedDecals: ['none'],
  activeDecal: 'none',
  ownedRims: ['standard'],
  activeRim: 'standard',
};

function loadSaveState(): GameSaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw) as Partial<GameSaveState>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      garageLevel: (parsed.garageLevel === 2 || parsed.garageLevel === 3 ? parsed.garageLevel : 1) as GarageLevel,
      equipment: { ...DEFAULT_SAVE.equipment, ...(parsed.equipment || {}) },
      skills: { ...DEFAULT_SAVE.skills, ...(parsed.skills || {}) },
      helpers: {
        ivan: { ...DEFAULT_HELPERS.ivan, ...(parsed.helpers?.ivan || {}) },
        elena: { ...DEFAULT_HELPERS.elena, ...(parsed.helpers?.elena || {}) },
        maks: { ...DEFAULT_HELPERS.maks, ...(parsed.helpers?.maks || {}) },
      },
    };
  } catch {
    return DEFAULT_SAVE;
  }
}

function detectSoftwareGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const leftZoneRef = useRef<HTMLDivElement | null>(null);
  const rightZoneRef = useRef<HTMLDivElement | null>(null);

  const [saveState, setSaveState] = useState<GameSaveState>(loadSaveState);
  const saveRef = useRef<GameSaveState>(saveState);

  const [cleanPercent, setCleanPercent] = useState(0);
  const [carLabel, setCarLabel] = useState('Загрузка бокса...');
  const [currentOrder, setCurrentOrder] = useState<OrderConfig>({
    orderType: 'standard',
    orderTitle: 'Стандартная мойка',
    orderBadge: 'СТАНДАРТ',
    targetCleanliness: 95.0,
    timeLimitSec: null,
    rewardMultiplier: 1.0,
    heavyClayMud: false,
  });
  const [expressRemaining, setExpressRemaining] = useState<number | null>(null);
  const [weatherState, setWeatherState] = useState<WeatherState>('clear');
  const [activeTool, setActiveTool] = useState<WashTool>('water');
  const [isSpraying, setIsSpraying] = useState(false);
  const [isCrouched, setIsCrouched] = useState(false);
  const [isElevated, setIsElevated] = useState(false);
  const [muted, setMuted] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PaycheckReceipt | null>(null);
  const [nearTerminal, setNearTerminal] = useState(false);
  const [eagleEyeSeconds, setEagleEyeSeconds] = useState(0);
  const [comboCount, setComboCount] = useState(0);
  const [clumpsRemaining, setClumpsRemaining] = useState(0);
  const [clumpsTotal, setClumpsTotal] = useState(0);
  const [foamBlastCd, setFoamBlastCd] = useState(0);
  const [gantryCd, setGantryCd] = useState(0);
  const [gantryRunning, setGantryRunning] = useState(false);
  const [eventToast, setEventToast] = useState<string | null>(null);
  const [joystick, setJoystick] = useState<JoystickState>({
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
  });

  const runtimeRef = useRef<{
    sound: SoundEngine;
    controller: TouchController;
    washSystem: WashSystem;
    helperSystem: HelperSystem;
    garageBuilder: GarageBuilder;
    currentCar: CarData | null;
    toggleShop: (force?: boolean) => void;
    triggerEagleEye: () => void;
    triggerFoamBlast: () => void;
    triggerGantry: () => void;
    proceedNextClient: () => void;
  } | null>(null);

  const updateSave = useCallback((updater: (prev: GameSaveState) => GameSaveState) => {
    setSaveState((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    const leftZone = leftZoneRef.current;
    const rightZone = rightZoneRef.current;
    if (!mount || !leftZone || !rightZone) return;

    const isSoftwareGl = detectSoftwareGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block w-full h-full';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x213248);
    scene.fog = new THREE.FogExp2(0x213248, 0.010);

    const camera = new THREE.PerspectiveCamera(120, window.innerWidth / window.innerHeight, 0.08, 120);
    const playerPos = new THREE.Vector3(-2.8, 1.65, -1.8);
    camera.position.copy(playerPos);
    scene.add(camera);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const sound = new SoundEngine();
    const texGen = new TextureGenerator(renderer.capabilities.getMaxAnisotropy());
    const exteriorWorld = new ExteriorWorld(scene, texGen);
    const garageBuilder = new GarageBuilder(scene, texGen, isSoftwareGl);
    garageBuilder.buildLevel(saveRef.current.garageLevel);

    let toastTimeoutId = 0;
    const showEventToast = (msg: string) => {
      setEventToast(msg);
      window.clearTimeout(toastTimeoutId);
      toastTimeoutId = window.setTimeout(() => setEventToast(null), 2400);
    };

    const carBuilder = new CarBuilder(texGen);
    const washSystem = new WashSystem(
      scene,
      camera,
      texGen,
      sound,
      (tool) => setActiveTool(tool),
      (msg) => showEventToast(msg)
    );
    const helperSystem = new HelperSystem(scene, washSystem, saveRef.current.helpers);
    const weather = new WeatherSystem(scene, sound, (st) => setWeatherState(st));

    // Smooth road-to-bay entry curve and bay-to-road exit curve
    const entryCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19, 0, 16.3),
      new THREE.Vector3(-10.5, 0, 16.3),
      new THREE.Vector3(-4.8, 0, 15.5),
      new THREE.Vector3(-1.1, 0, 12.4),
      new THREE.Vector3(0, 0, 8.2),
      new THREE.Vector3(0, 0, 0),
    ]);
    const entryLength = entryCurve.getLength();

    const exitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -8.5),
      new THREE.Vector3(0.8, 0, -13.2),
      new THREE.Vector3(5.5, 0, -16.0),
      new THREE.Vector3(18, 0, -16.3),
      new THREE.Vector3(32, 0, -16.3),
    ]);
    const exitLength = exitCurve.getLength();

    const tmpPt = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    const prevCarPos = new THREE.Vector3();

    let currentCar: CarData | null = null;
    let activeOrder: OrderConfig = OrderSystem.generateOrder('coupe', 'clear', 0, 1);
    let carOrderIndex = 0;
    let carState: 'entering' | 'washing' | 'exiting' = 'entering';
    let pathProgress = 0;
    let carTimer = 0;
    let strideDist = 0;
    let eagleEyeTimer = 0;
    let halfHonked = false;
    let flashTimer = 0;

    let isShopOpen = false;
    let isReceiptOpen = false;

    const syncControllerEnabled = () => {
      const blocked = isShopOpen || isReceiptOpen;
      controller.enabled = !blocked;
      if (blocked) {
        washSystem.isFiring = false;
        setIsSpraying(false);
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
      }
    };

    const toggleShop = (force?: boolean) => {
      if (isReceiptOpen) return;
      isShopOpen = typeof force === 'boolean' ? force : !isShopOpen;
      setShopOpen(isShopOpen);
      syncControllerEnabled();
    };

    const triggerEagleEye = () => {
      if (!currentCar || carState !== 'washing') return;
      eagleEyeTimer = 6.0;
      currentCar.setEagleEye(true);
      setEagleEyeSeconds(6);
    };

    const triggerFoamBlast = () => {
      if (!currentCar || carState !== 'washing') return;
      washSystem.triggerFoamBlast();
    };

    const triggerGantry = () => {
      if (!currentCar || carState !== 'washing') return;
      if (garageBuilder.triggerGantry()) {
        sound.playGantryStart();
        showEventToast('Портал-арка запущена! Автоматическая мойка щётками');
      }
    };

    const controller = new TouchController({
      canvas: renderer.domElement,
      camera,
      soundEngine: sound,
      washSystem,
      leftZone,
      rightZone,
      onToggleTerminal: () => toggleShop(),
      onTriggerScanner: () => triggerEagleEye(),
      onTriggerFoamBlast: () => triggerFoamBlast(),
      onTriggerGantry: () => triggerGantry(),
      onCrouchChange: (c) => setIsCrouched(c),
      onElevateChange: (e) => setIsElevated(e),
      onJoystickVisual: (st) => setJoystick(st),
      onSprayState: (s) => setIsSpraying(s),
    });
    controller.dryerUnlocked = saveRef.current.equipment.dryer > 0;

    let lastClientPaint = '';

    const spawnNextCar = () => {
      if (currentCar) {
        scene.remove(currentCar.root);
        currentCar.dispose();
        currentCar = null;
      }

      const s = saveRef.current;
      const pool: CarTypeId[] = [
        'pickup',
        'muscle',
        'taxi',
        'police',
        'retro',
        'coupe',
        'suv',
        'van',
        'vip',
      ];
      const typeId = pool[carOrderIndex % pool.length];
      carOrderIndex++;

      // Pick a fresh realistic arrival paint color so different colored cars always arrive
      let clientPaint = s.activePaint;
      if (typeId === 'taxi') {
        clientPaint = '#facc15';
      } else if (typeId === 'police') {
        clientPaint = '#111827';
      } else {
        const candidates = CLIENT_PAINT_PALETTE.filter((c) => c !== lastClientPaint);
        clientPaint = candidates[Math.floor(Math.random() * candidates.length)] || CLIENT_PAINT_PALETTE[0];
      }
      lastClientPaint = clientPaint;

      const rimOptions: RimStyle[] = ['standard', 'sport_5', 'turbo_mesh', 'forged_gold'];
      const clientRim: RimStyle =
        typeId === 'vip'
          ? 'forged_gold'
          : typeId === 'muscle' || typeId === 'coupe'
            ? rimOptions[1 + Math.floor(Math.random() * 2)]
            : rimOptions[Math.floor(Math.random() * 3)];

      const clientDecal: DecalStyle =
        typeId === 'muscle' && Math.random() < 0.65
          ? 'stripe'
          : typeId === 'vip' && Math.random() < 0.5
            ? 'racing_vip'
            : s.activeDecal;

      activeOrder = OrderSystem.generateOrder(typeId, weather.state, s.skills.charisma, s.garageLevel);
      const car = carBuilder.buildVehicle(
        typeId,
        clientPaint,
        clientDecal,
        clientRim,
        weather.state,
        activeOrder.heavyClayMud
      );
      pathProgress = 0;
      entryCurve.getPointAt(0, tmpPt);
      entryCurve.getTangentAt(0, tmpTan);
      car.root.position.copy(tmpPt);
      car.root.rotation.y = Math.atan2(tmpTan.x, tmpTan.z);
      scene.add(car.root);
      currentCar = car;
      if (runtimeRef.current) runtimeRef.current.currentCar = car;
      washSystem.setCar(car);

      eagleEyeTimer = 0;
      halfHonked = false;
      flashTimer = typeId === 'police' ? 3.2 : 0;
      setEagleEyeSeconds(0);
      setClumpsTotal(car.mudClumps.length);
      setClumpsRemaining(car.mudClumps.length);
      carState = 'entering';
      carTimer = 0;

      setCurrentOrder(activeOrder);
      setExpressRemaining(activeOrder.timeLimitSec);
      setCarLabel(car.carName);
    };

    const completeCurrentOrder = () => {
      if (carState !== 'washing' || !currentCar) return;
      carState = 'exiting';
      pathProgress = 0;
      eagleEyeTimer = 0;
      flashTimer = 0.8;
      currentCar.flashLights(1.2);
      currentCar.setEagleEye(false);
      setEagleEyeSeconds(0);
      sound.playCarHonk(true);
      sound.playCashChime();

      const s = saveRef.current;
      const customTipBoost =
        (s.activePaint !== '#c81e28' ? 0.05 : 0) +
        (s.activeDecal !== 'none' ? 0.1 : 0) +
        (s.activeRim !== 'standard' ? 0.15 : 0);

      const receipt = OrderSystem.calculateReceipt({
        carName: currentCar.carName,
        baseCarReward: currentCar.baseReward,
        order: activeOrder,
        cleanPercent: washSystem.cleanPercent,
        elapsedSec: carTimer,
        garageLevel: s.garageLevel,
        foamGenLv: s.equipment.foamGen,
        charismaLv: s.skills.charisma,
        customTipBoost,
        waterUnitsUsed: washSystem.waterUnitsUsed,
        clumpsPopped: washSystem.clumpsPopped,
        clumpBonusCash: washSystem.clumpBonusCash,
        waxScore: washSystem.waxScore,
        maxCombo: washSystem.maxCombo,
        proMode: s.proMode,
      });

      updateSave((prev) => ({
        ...prev,
        cash: prev.cash + receipt.totalNet,
        carsWashed: prev.carsWashed + 1,
      }));

      isReceiptOpen = true;
      setActiveReceipt(receipt);
      syncControllerEnabled();
    };

    const proceedNextClient = () => {
      if (!isReceiptOpen) return;
      isReceiptOpen = false;
      setActiveReceipt(null);
      syncControllerEnabled();
      spawnNextCar();
    };

    runtimeRef.current = {
      sound,
      controller,
      washSystem,
      helperSystem,
      garageBuilder,
      currentCar,
      toggleShop,
      triggerEagleEye,
      triggerFoamBlast,
      triggerGantry,
      proceedNextClient,
    };

    spawnNextCar();
    if (!isSoftwareGl) renderer.compile(scene, camera);

    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let hudSyncTimer = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const nowSec = clock.elapsedTime;
      const s = saveRef.current;

      // Player movement & collisions
      const { forward, strafe } = controller.getMoveInput();
      const isMoving = Math.abs(forward) > 0.05 || Math.abs(strafe) > 0.05;
      if (isMoving) {
        const moveMult = 1 + s.skills.moveSpeed * 0.1;
        const speed = (controller.crouched ? 2.4 : 3.85) * moveMult;
        const sinY = Math.sin(controller.yaw);
        const cosY = Math.cos(controller.yaw);
        const dx = (-sinY * forward + cosY * strafe) * speed * dt;
        const dz = (-cosY * forward - sinY * strafe) * speed * dt;

        const canWalk = (nx: number, nz: number): boolean => {
          if (nz < -7.7 || nz > 12.8) return false;
          if (nz <= 7.7) {
            if (nx < -5.15 || nx > 4.65) return false;
          } else if (nz <= 9.65) {
            // Front bay doorway threshold
            if (Math.abs(nx) > 2.35) return false;
          } else {
            // Exterior front apron near the coffee/food kiosk
            if (nx < -7.2 || nx > 5.0) return false;
          }
          if (currentCar && carState !== 'exiting') {
            const cz = currentCar.root.position.z;
            const hw = currentCar.dimensions.halfW + 0.55;
            const hl = currentCar.dimensions.halfL + 0.55;
            if (Math.abs(nx) < hw && Math.abs(nz - cz) < hl) return false;
          }
          return true;
        };

        if (canWalk(playerPos.x + dx, playerPos.z)) playerPos.x += dx;
        if (canWalk(playerPos.x, playerPos.z + dz)) playerPos.z += dz;

        strideDist += Math.hypot(dx, dz);
        if (strideDist >= (controller.crouched ? 0.85 : 1.15)) {
          strideDist = 0;
          sound.playFootstep(controller.crouched);
        }
      }

      const targetY = controller.elevated ? 3.15 : controller.crouched ? 0.86 : 1.65;
      playerPos.y = THREE.MathUtils.damp(playerPos.y, targetY, 12, dt);
      camera.position.copy(playerPos);
      controller.applyCameraRotation();

      // Weather, Exterior Traffic, Garage doors/boom & Car flow
      weather.update(dt);
      const carZ = currentCar ? currentCar.root.position.z : 0;
      garageBuilder.update(dt, carZ, carState);
      exteriorWorld.update(dt, currentCar ? currentCar.root.position : null, carState);

      if (currentCar) {
        const root = currentCar.root;
        if (carState === 'entering') {
          prevCarPos.copy(root.position);
          const speedMps = pathProgress > 0.72 ? THREE.MathUtils.lerp(7.2, 2.8, (pathProgress - 0.72) / 0.28) : 7.6;
          pathProgress = Math.min(1, pathProgress + (speedMps * dt) / entryLength);

          entryCurve.getPointAt(pathProgress, tmpPt);
          entryCurve.getTangentAt(pathProgress, tmpTan);
          root.position.copy(tmpPt);
          root.rotation.y = Math.atan2(tmpTan.x, tmpTan.z);

          const stepDist = root.position.distanceTo(prevCarPos);
          for (const w of currentCar.wheelMeshes) w.wheelGroup.rotation.x += stepDist / 0.36;

          if (pathProgress >= 1) {
            root.position.set(0, 0, 0);
            root.rotation.y = Math.PI;
            carState = 'washing';
          }
        } else if (carState === 'washing') {
          carTimer += dt;
          if (garageBuilder.gantryActive) {
            washSystem.applyGantryScrub(garageBuilder.gantryZ, dt);
          }
          if (!halfHonked && washSystem.cleanPercent >= 50) {
            halfHonked = true;
            flashTimer = 0.65;
            sound.playCarHonk(false);
            showEventToast('Половина кузова сияет! Водитель одобрительно бибикнул!');
          }
          if (washSystem.cleanPercent >= activeOrder.targetCleanliness) {
            completeCurrentOrder();
          }
        } else if (carState === 'exiting') {
          prevCarPos.copy(root.position);
          const speedMps = THREE.MathUtils.lerp(4.2, 8.8, Math.min(1, pathProgress * 2.5));
          pathProgress = Math.min(1, pathProgress + (speedMps * dt) / exitLength);

          exitCurve.getPointAt(pathProgress, tmpPt);
          exitCurve.getTangentAt(pathProgress, tmpTan);
          root.position.copy(tmpPt);
          root.rotation.y = Math.atan2(tmpTan.x, tmpTan.z);

          const stepDist = root.position.distanceTo(prevCarPos);
          for (const w of currentCar.wheelMeshes) w.wheelGroup.rotation.x += stepDist / 0.36;

          if (pathProgress >= 1 && !isReceiptOpen) {
            spawnNextCar();
          }
        }

        if (flashTimer > 0) {
          flashTimer -= dt;
          currentCar.flashLights(flashTimer > 0 ? (Math.sin(flashTimer * 28) > 0 ? 1 : 0) : 0);
        }
      }

      // Eagle Eye timer & automatic highlight at 90%+ when skill unlocked
      if (eagleEyeTimer > 0) {
        eagleEyeTimer -= dt;
        if (eagleEyeTimer <= 0) {
          eagleEyeTimer = 0;
          setEagleEyeSeconds(0);
        }
      }
      const autoHighlight = s.skills.eagleEye > 0 && carState === 'washing' && washSystem.cleanPercent >= 90;
      currentCar?.setEagleEye(eagleEyeTimer > 0 || autoHighlight);

      helperSystem.update(dt, nowSec, carState, currentCar);
      washSystem.update(dt, nowSec, isMoving, controller.crouched, s.equipment, s.skills, s.autoDryer);

      hudSyncTimer += dt;
      if (hudSyncTimer >= 0.12) {
        hudSyncTimer = 0;
        const pct = carState === 'exiting' ? 100 : washSystem.cleanPercent;
        setCleanPercent(pct);
        setNearTerminal(playerPos.distanceTo(garageBuilder.terminalWorldPos) < 2.8);
        setComboCount(washSystem.comboCount);
        setFoamBlastCd(Math.ceil(washSystem.foamBlastCooldown));
        setGantryCd(Math.ceil(garageBuilder.gantryCooldown));
        setGantryRunning(garageBuilder.gantryActive);
        if (currentCar) {
          let activeClumps = 0;
          for (const c of currentCar.mudClumps) if (c.active) activeClumps++;
          setClumpsRemaining(activeClumps);
        }
        if (eagleEyeTimer > 0) setEagleEyeSeconds(Math.ceil(eagleEyeTimer));
        if (activeOrder.timeLimitSec !== null && carState === 'washing') {
          setExpressRemaining(Math.max(0, Math.ceil(activeOrder.timeLimitSec - carTimer)));
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.clearTimeout(toastTimeoutId);
      window.removeEventListener('resize', onResize);
      controller.dispose();
      sound.dispose();
      helperSystem.dispose();
      currentCar?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [updateSave]);

  const handleBuyEquipment = (key: keyof EquipmentState, price: number) => {
    if (saveState.cash < price) return;
    runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextEq = { ...prev.equipment, [key]: prev.equipment[key] + 1 };
      if (runtimeRef.current) {
        runtimeRef.current.controller.dryerUnlocked = nextEq.dryer > 0;
      }
      return { ...prev, cash: prev.cash - price, equipment: nextEq };
    });
  };

  const handleBuySkill = (key: keyof SkillState, price: number) => {
    if (saveState.cash < price) return;
    runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - price,
      skills: { ...prev.skills, [key]: prev.skills[key] + 1 },
    }));
  };

  const handleHireHelper = (id: HelperId, price: number) => {
    if (saveState.cash < price || saveState.helpers[id].hired) return;
    runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextHelpers: HelpersState = {
        ...prev.helpers,
        [id]: { ...prev.helpers[id], hired: true },
      };
      runtimeRef.current?.helperSystem.syncFromSave(nextHelpers);
      return {
        ...prev,
        cash: prev.cash - price,
        helpers: nextHelpers,
      };
    });
  };

  const handleUpgradeHelper = (id: HelperId, stat: HelperUpgradeStat, price: number) => {
    const cur = saveState.helpers[id];
    if (!cur.hired || cur[stat] >= 4 || saveState.cash < price) return;
    runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextHelpers: HelpersState = {
        ...prev.helpers,
        [id]: {
          ...prev.helpers[id],
          [stat]: prev.helpers[id][stat] + 1,
        },
      };
      runtimeRef.current?.helperSystem.syncFromSave(nextHelpers);
      return {
        ...prev,
        cash: prev.cash - price,
        helpers: nextHelpers,
      };
    });
  };

  const handleUpgradeGarage = (nextLevel: GarageLevel, price: number) => {
    if (saveState.cash < price || saveState.garageLevel >= nextLevel) return;
    runtimeRef.current?.sound.playCashChime();
    runtimeRef.current?.garageBuilder.buildLevel(nextLevel);
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - price,
      garageLevel: nextLevel,
    }));
  };

  const handleBuyAutoDryer = (price: number) => {
    if (saveState.autoDryer || saveState.cash < price) return;
    runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => ({ ...prev, cash: prev.cash - price, autoDryer: true }));
  };

  const handleToggleProMode = () => {
    updateSave((prev) => ({ ...prev, proMode: !prev.proMode }));
  };

  const handleSelectPaint = (id: string, price: number) => {
    const owned = saveState.ownedPaints.includes(id);
    if (!owned && saveState.cash < price) return;
    if (!owned) runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextPaints = owned ? prev.ownedPaints : [...prev.ownedPaints, id];
      runtimeRef.current?.currentCar?.applyCustomization(id, prev.activeDecal, prev.activeRim);
      return {
        ...prev,
        cash: owned ? prev.cash : prev.cash - price,
        ownedPaints: nextPaints,
        activePaint: id,
      };
    });
  };

  const handleSelectDecal = (id: DecalStyle, price: number) => {
    const owned = saveState.ownedDecals.includes(id);
    if (!owned && saveState.cash < price) return;
    if (!owned) runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextDecals = owned ? prev.ownedDecals : [...prev.ownedDecals, id];
      runtimeRef.current?.currentCar?.applyCustomization(prev.activePaint, id, prev.activeRim);
      return {
        ...prev,
        cash: owned ? prev.cash : prev.cash - price,
        ownedDecals: nextDecals,
        activeDecal: id,
      };
    });
  };

  const handleSelectRim = (id: RimStyle, price: number) => {
    const owned = saveState.ownedRims.includes(id);
    if (!owned && saveState.cash < price) return;
    if (!owned) runtimeRef.current?.sound.playCashChime();
    updateSave((prev) => {
      const nextRims = owned ? prev.ownedRims : [...prev.ownedRims, id];
      runtimeRef.current?.currentCar?.applyCustomization(prev.activePaint, prev.activeDecal, id);
      return {
        ...prev,
        cash: owned ? prev.cash : prev.cash - price,
        ownedRims: nextRims,
        activeRim: id,
      };
    });
  };

  const weatherText =
    weatherState === 'storm' ? 'Гроза' : weatherState === 'rain' ? 'Дождь' : 'Ясно';

  const orderBadgeClass =
    currentOrder.orderType === 'vip'
      ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
      : currentOrder.orderType === 'offroad'
        ? 'bg-orange-500/20 border-orange-400/50 text-orange-300'
        : currentOrder.orderType === 'express'
          ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
          : 'bg-sky-500/15 border-sky-400/35 text-sky-300';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0a0f16] select-none">
      {/* Isolated WebGL Canvas Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-[1]" />

      {/* Touch Zones */}
      <div ref={leftZoneRef} className="fixed left-0 top-16 bottom-0 w-[46%] z-[5] touch-none" />
      <div ref={rightZoneRef} className="fixed right-0 top-16 bottom-0 w-[54%] z-[5] touch-none" />

      {/* Floating Virtual Joystick */}
      {joystick.active && (
        <div
          className="fixed w-[120px] h-[120px] -ml-[60px] -mt-[60px] rounded-full border-2 border-white/30 bg-slate-900/45 pointer-events-none z-[11]"
          style={{ left: joystick.originX, top: joystick.originY }}
        >
          <div
            className="absolute left-1/2 top-1/2 w-12 h-12 -ml-6 -mt-6 rounded-full bg-white/85 shadow-lg"
            style={{ transform: `translate(${joystick.knobX}px, ${joystick.knobY}px)` }}
          />
        </div>
      )}

      {/* Center Crosshair */}
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 pointer-events-none z-[9] opacity-80">
        <div
          className={`w-full h-full rounded-full border-2 transition-transform duration-100 ${
            isSpraying ? 'scale-125 border-sky-400' : 'border-white/85'
          }`}
        />
        <div className="absolute top-1/2 left-1/2 w-1 h-1 -ml-0.5 -mt-0.5 bg-white rounded-full" />
      </div>

      {nearTerminal && !shopOpen && !activeReceipt && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 bg-[#0d121a]/90 border border-amber-500 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-amber-400 z-15 pointer-events-none">
          Нажмите [E] или «Магазин / Планшет»
        </div>
      )}

      {/* HUD Root (Strict pointer-events-none on decorative layers) */}
      <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-2.5 pointer-events-none">
          <div className="flex flex-col gap-1 bg-[#0d121a]/90 border border-white/15 rounded-xl px-3 py-2 pointer-events-none">
            <div className="flex items-center gap-2.5">
              <div className="font-extrabold text-sm md:text-base tracking-wider text-white whitespace-nowrap">
                ATO<span className="text-amber-400">MARKER</span>
              </div>
              <span className="text-[11px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded">
                Бокс Ур.{saveState.garageLevel}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap font-medium">
              Погода:{' '}
              <strong
                className={
                  weatherState === 'storm'
                    ? 'text-sky-400'
                    : weatherState === 'rain'
                      ? 'text-sky-300'
                      : 'text-slate-100'
                }
              >
                {weatherText}
              </strong>
              {' · '}Вымыто: <strong className="text-slate-200">{saveState.carsWashed}</strong>
              {' · '}Бригада:{' '}
              <strong className="text-sky-300">
                {Object.values(saveState.helpers).filter((h) => h.hired).length}/3
              </strong>
            </div>
          </div>

          {/* Cleanliness & Order Progress Bar */}
          <div className="flex-1 max-w-[460px] flex flex-col items-center gap-1.5 pointer-events-none">
            <div className="w-full bg-[#0d121a]/90 border border-white/15 rounded-xl px-3.5 py-2">
              <div className="flex items-center justify-between gap-2 mb-1 text-xs md:text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-slate-100 truncate">{carLabel}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${orderBadgeClass}`}>
                    {currentOrder.orderBadge}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums whitespace-nowrap">
                  {expressRemaining !== null && (
                    <span
                      className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                        expressRemaining <= 12 ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 text-amber-300'
                      }`}
                    >
                      {expressRemaining}с
                    </span>
                  )}
                  <span className="font-bold text-sky-400">
                    {cleanPercent.toFixed(1)}% / {currentOrder.targetCleanliness.toFixed(1).replace(/\.0$/, '')}%
                  </span>
                </div>
              </div>
              <div className="w-full h-2 bg-white/10 rounded overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 rounded transition-[width] duration-100"
                  style={{ width: `${Math.min(100, (cleanPercent / currentOrder.targetCleanliness) * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="bg-[#0d121a]/90 border border-white/15 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-orange-300">
                {clumpsRemaining > 0
                  ? `Комки грязи: ${clumpsRemaining}/${clumpsTotal} (сбивай за бонус!)`
                  : 'Все комки сбиты!'}
              </div>
              {comboCount >= 2 && (
                <div className="bg-fuchsia-950/95 border border-fuchsia-400/50 rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-fuchsia-200 font-mono">
                  КОМБО x{comboCount}
                </div>
              )}
              {eventToast && (
                <div className="bg-emerald-950/95 border border-emerald-400/60 rounded-lg px-3 py-1 text-[11px] font-bold text-emerald-200">
                  {eventToast}
                </div>
              )}
            </div>
          </div>

          {/* Economy & Top Actions */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <div className="bg-[#0d121a]/90 border border-white/15 rounded-xl px-3.5 py-2 font-mono tabular-nums font-bold text-sm md:text-base text-amber-400 pointer-events-none whitespace-nowrap">
              ${saveState.cash}
            </div>
            <button
              type="button"
              onClick={() => runtimeRef.current?.toggleShop(true)}
              className="bg-sky-600 hover:bg-sky-500 border border-sky-400 text-white rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold min-h-[42px] cursor-pointer whitespace-nowrap transition-colors"
            >
              Магазин / Планшет
            </button>
            <button
              type="button"
              onClick={() => {
                const sound = runtimeRef.current?.sound;
                if (!sound) return;
                sound.unlock();
                const next = !sound.muted;
                sound.setMuted(next);
                setMuted(next);
              }}
              className="bg-[#0d121a]/90 hover:bg-slate-800 border border-white/15 text-slate-100 rounded-xl px-3 py-2 text-xs md:text-sm font-semibold min-h-[42px] cursor-pointer whitespace-nowrap transition-colors"
            >
              {muted ? 'Звук: Выкл' : 'Звук: Вкл'}
            </button>
          </div>
        </div>

        {/* Bottom Controls */}
        <div className="flex items-end justify-between gap-3 pointer-events-none">
          <div className="hidden xl:block bg-[#0d121a]/90 border border-white/15 rounded-xl px-3 py-2 text-xs text-slate-400 leading-relaxed max-w-[360px] pointer-events-none">
            <strong className="text-slate-100">ПК:</strong> WASD — шаг, C — присед, Space — подставка (крыша),
            1–5 — режим (5: Воск), F — пенный залп, R — арка-щётки, Q — найти грязь, E — планшет.
            <br />
            <strong className="text-slate-100">Планшет:</strong> Левая зона — джойстик, Правая — обзор + кнопки.
          </div>

          <div className="ml-auto flex flex-wrap items-end justify-end gap-2 pointer-events-auto z-12">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                runtimeRef.current?.sound.unlock();
                runtimeRef.current?.triggerFoamBlast();
              }}
              className={`min-w-[88px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                foamBlastCd > 0
                  ? 'border-white/10 bg-[#0d121a]/75 text-slate-400'
                  : 'border-cyan-400/60 bg-cyan-950/85 text-cyan-200'
              }`}
            >
              <span>{foamBlastCd > 0 ? `Залп: ${foamBlastCd}с` : 'Залп 360°'}</span>
              <span className="text-[11px] font-medium text-slate-400">Пена [F]</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                runtimeRef.current?.sound.unlock();
                runtimeRef.current?.triggerGantry();
              }}
              className={`min-w-[88px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                gantryRunning
                  ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                  : gantryCd > 0
                    ? 'border-white/10 bg-[#0d121a]/75 text-slate-400'
                    : 'border-indigo-400/60 bg-indigo-950/85 text-indigo-200'
              }`}
            >
              <span>{gantryRunning ? 'Арка моет' : gantryCd > 0 ? `Арка: ${gantryCd}с` : 'Арка-щётки'}</span>
              <span className="text-[11px] font-medium text-slate-400">Авто [R]</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                runtimeRef.current?.sound.unlock();
                runtimeRef.current?.triggerEagleEye();
              }}
              className={`min-w-[88px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                eagleEyeSeconds > 0
                  ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                  : 'border-amber-500/45 bg-[#0d121a]/90 text-amber-300'
              }`}
            >
              <span>{eagleEyeSeconds > 0 ? `Скан: ${eagleEyeSeconds}с` : 'Найти грязь'}</span>
              <span className="text-[11px] font-medium text-slate-400">Пятна [Q]</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                runtimeRef.current?.sound.unlock();
                runtimeRef.current?.controller.toggleElevate();
              }}
              className={`min-w-[82px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                isElevated
                  ? 'border-sky-400 bg-sky-500/25 text-white'
                  : 'border-white/20 bg-[#0d121a]/90 text-slate-100'
              }`}
            >
              <span>Наверх</span>
              <span className="text-[11px] font-medium text-slate-400">Крыша [Space]</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                runtimeRef.current?.sound.unlock();
                runtimeRef.current?.controller.toggleCrouch();
              }}
              className={`min-w-[82px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                isCrouched
                  ? 'border-amber-400 bg-amber-500/25 text-white'
                  : 'border-white/20 bg-[#0d121a]/90 text-slate-100'
              }`}
            >
              <span>Присесть</span>
              <span className="text-[11px] font-medium text-slate-400">Пороги / Диски</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'water' as const, label: 'Вода', sub: '[1] Струя', ring: 'border-sky-400 bg-sky-500/30' },
                  { id: 'foam' as const, label: 'Пена', sub: '[2] Химия', ring: 'border-white bg-white/25' },
                  { id: 'turbo' as const, label: 'Турбо', sub: '[3] Напор', ring: 'border-amber-400 bg-amber-500/30' },
                  { id: 'wax' as const, label: 'Воск', sub: '[5] Блеск', ring: 'border-yellow-400 bg-yellow-500/30' },
                ] as const
              ).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    runtimeRef.current?.controller.startHoldTool(tool.id);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    runtimeRef.current?.controller.stopHoldTool(tool.id);
                  }}
                  onPointerLeave={() => runtimeRef.current?.controller.stopHoldTool(tool.id)}
                  onPointerCancel={() => runtimeRef.current?.controller.stopHoldTool(tool.id)}
                  className={`min-w-[88px] min-h-[58px] px-3 py-2 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none transition-transform active:scale-95 ${
                    activeTool === tool.id
                      ? `${tool.ring} text-white`
                      : 'border-white/20 bg-[#0d121a]/90 text-slate-100'
                  }`}
                >
                  <span>{tool.label}</span>
                  <span className="text-[11px] font-medium text-slate-400">{tool.sub}</span>
                </button>
              ))}

              {saveState.equipment.dryer > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    runtimeRef.current?.controller.startHoldTool('dryer');
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    runtimeRef.current?.controller.stopHoldTool('dryer');
                  }}
                  onPointerLeave={() => runtimeRef.current?.controller.stopHoldTool('dryer')}
                  onPointerCancel={() => runtimeRef.current?.controller.stopHoldTool('dryer')}
                  className={`col-span-2 min-h-[48px] px-3 py-1.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer touch-none transition-transform active:scale-95 ${
                    activeTool === 'dryer'
                      ? 'border-emerald-400 bg-emerald-500/30 text-white'
                      : 'border-white/20 bg-[#0d121a]/90 text-slate-100'
                  }`}
                >
                  <span>Сушилка [4]</span>
                  <span className="text-[11px] font-medium text-slate-400">Обдув</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tablet / Shop Modal */}
      {shopOpen && (
        <ShopModal
          cash={saveState.cash}
          garageLevel={saveState.garageLevel}
          autoDryer={saveState.autoDryer}
          proMode={saveState.proMode}
          equipment={saveState.equipment}
          skills={saveState.skills}
          helpers={saveState.helpers}
          ownedPaints={saveState.ownedPaints}
          activePaint={saveState.activePaint}
          ownedDecals={saveState.ownedDecals}
          activeDecal={saveState.activeDecal}
          ownedRims={saveState.ownedRims}
          activeRim={saveState.activeRim}
          onClose={() => runtimeRef.current?.toggleShop(false)}
          onBuyEquipment={handleBuyEquipment}
          onBuySkill={handleBuySkill}
          onHireHelper={handleHireHelper}
          onUpgradeHelper={handleUpgradeHelper}
          onUpgradeGarage={handleUpgradeGarage}
          onBuyAutoDryer={handleBuyAutoDryer}
          onToggleProMode={handleToggleProMode}
          onSelectPaint={handleSelectPaint}
          onSelectDecal={handleSelectDecal}
          onSelectRim={handleSelectRim}
        />
      )}

      {/* Paycheck Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          onNextClient={() => runtimeRef.current?.proceedNextClient()}
        />
      )}
    </div>
  );
}
