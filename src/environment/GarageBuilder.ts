import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { TextureGenerator } from '../graphics/TextureGenerator';

export type GarageLevel = 1 | 2 | 3;

export class GarageBuilder {
  private readonly scene: THREE.Scene;
  private readonly texGen: TextureGenerator;
  private readonly isSoftwareGl: boolean;

  private rootGroup: THREE.Group;
  private levelGroup: THREE.Group;
  public doorFront!: THREE.Group;
  public doorBack!: THREE.Group;
  public terminalScreen!: THREE.Mesh;
  public readonly terminalWorldPos = new THREE.Vector3(-5.78, 1.52, 3.5);

  private boomArm!: THREE.Group;
  private gantryGroup!: THREE.Group;
  private gantryLeftBrush!: THREE.Mesh;
  private gantryRightBrush!: THREE.Mesh;
  private gantryTopBrush!: THREE.Mesh;
  private gantryBeaconMat!: THREE.MeshBasicMaterial;
  public gantryActive = false;
  public gantryZ = -4.2;
  public gantryCooldown = 0;
  private gantryPhase = 0;
  private hvacFans: THREE.Mesh[] = [];
  private entryRedMat!: THREE.MeshStandardMaterial;
  private entryGreenMat!: THREE.MeshStandardMaterial;
  private exitRedMat!: THREE.MeshStandardMaterial;
  private exitGreenMat!: THREE.MeshStandardMaterial;
  private currentLevel: GarageLevel = 1;

  constructor(scene: THREE.Scene, texGen: TextureGenerator, isSoftwareGl: boolean) {
    this.scene = scene;
    this.texGen = texGen;
    this.isSoftwareGl = isSoftwareGl;

    this.rootGroup = new THREE.Group();
    this.levelGroup = new THREE.Group();
    this.rootGroup.add(this.levelGroup);
    this.scene.add(this.rootGroup);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
    }

    this.buildStaticStructure();
    this.buildLevel(1);
  }

  private buildStaticStructure(): void {
    // Recessed floor drainage grate with brushed steel bars
    const drainMat = new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.88, roughness: 0.32 });
    const drainTrench = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 0.025, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x070a0e, roughness: 0.92 })
    );
    drainTrench.position.set(0, 0.004, 0);
    this.rootGroup.add(drainTrench);

    const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.14, 0.018, 0.055), drainMat, 30);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 30; i++) {
      dummy.position.set(0, 0.015, -2.9 + i * 0.2);
      dummy.updateMatrix();
      barInst.setMatrixAt(i, dummy.matrix);
    }
    barInst.computeBoundingSphere();
    this.rootGroup.add(barInst);

    // Wheel guide curbs on wash bay floor
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.2 });
    for (const cx of [-1.42, 1.42]) {
      const guide = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.05, 6.4), curbMat);
      guide.position.set(cx, 0.025, 0);
      guide.receiveShadow = true;
      this.rootGroup.add(guide);
    }

    // Steel floor rails & Animated 3D Portal Brush Gantry Arch
    const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.28 });
    for (const rx of [-1.68, 1.68]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 8.8), railMat);
      rail.position.set(rx, 0.022, -0.3);
      this.rootGroup.add(rail);
    }

    this.gantryGroup = new THREE.Group();
    this.gantryGroup.position.set(0, 0, this.gantryZ);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.30 });
    const accentTrimMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.35 });
    for (const sx of [-1.66, 1.66]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 0.44), frameMat);
      leg.position.set(sx, 1.38, 0);
      leg.castShadow = true;
      this.gantryGroup.add(leg);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.08), accentTrimMat);
      stripe.position.set(sx, 1.38, 0.20);
      this.gantryGroup.add(stripe);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.32, 0.56), frameMat);
    header.position.set(0, 2.74, 0);
    header.castShadow = true;
    this.gantryGroup.add(header);

    this.gantryBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const beaconStrip = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 0.58), this.gantryBeaconMat);
    beaconStrip.position.set(0, 2.74, 0);
    this.gantryGroup.add(beaconStrip);

    const brushMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.78,
      metalness: 0.08,
    });
    const brushCoreMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 });
    const sideBrushGeo = new THREE.CylinderGeometry(0.25, 0.25, 1.56, 14);
    this.gantryLeftBrush = new THREE.Mesh(sideBrushGeo, brushMat);
    this.gantryLeftBrush.position.set(-1.26, 1.15, 0);
    this.gantryGroup.add(this.gantryLeftBrush);

    this.gantryRightBrush = new THREE.Mesh(sideBrushGeo, brushMat);
    this.gantryRightBrush.position.set(1.26, 1.15, 0);
    this.gantryGroup.add(this.gantryRightBrush);

    const topBrushGeo = new THREE.CylinderGeometry(0.23, 0.23, 1.92, 14);
    topBrushGeo.rotateZ(Math.PI / 2);
    this.gantryTopBrush = new THREE.Mesh(topBrushGeo, brushMat);
    this.gantryTopBrush.position.set(0, 2.34, 0);
    this.gantryGroup.add(this.gantryTopBrush);

    const topAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 10).rotateZ(Math.PI / 2), brushCoreMat);
    topAxle.position.set(0, 2.34, 0);
    this.gantryGroup.add(topAxle);

    this.rootGroup.add(this.gantryGroup);

    // Structural Steel Pillars & Gate Portals
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1b2330, roughness: 0.55, metalness: 0.38 });
    const pillarGeo = new THREE.BoxGeometry(3.4, 5.7, 0.54);
    for (const z of [-8.85, 8.85]) {
      for (const x of [-4.4, 4.4]) {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.set(x, 2.85, z);
        p.castShadow = true;
        p.receiveShadow = true;
        this.rootGroup.add(p);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.65, 0.54), pillarMat);
      lintel.position.set(0, 4.88, z);
      lintel.castShadow = true;
      this.rootGroup.add(lintel);

      // Gate steel jamb frames
      const jambMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 });
      for (const jx of [-2.74, 2.74]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.15, 0.62), jambMat);
        jamb.position.set(jx, 2.08, z);
        this.rootGroup.add(jamb);
      }
    }

    // Ribbed metallic roller shutter doors
    const doorTex = this.texGen.createRibbedDoorTexture();
    const doorMat = new THREE.MeshStandardMaterial({
      map: doorTex.map,
      bumpMap: doorTex.bumpMap,
      bumpScale: 0.055,
      roughnessMap: doorTex.roughnessMap,
      metalness: 0.8,
      roughness: 0.32,
    });

    const buildShutter = (z: number) => {
      const grp = new THREE.Group();
      grp.position.set(0, 6.1, z);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4.1, 0.14), doorMat);
      grp.add(panel);
      const seal = new THREE.Mesh(
        new THREE.BoxGeometry(5.4, 0.11, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 })
      );
      seal.position.y = -2.02;
      grp.add(seal);
      this.rootGroup.add(grp);
      return grp;
    };

    this.doorFront = buildShutter(8.85);
    this.doorBack = buildShutter(-8.85);

    // Interior glowing ATOMARKER signs above gates
    const signTex = this.texGen.createNeonSignTexture();
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const signMeshBack = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), signMat);
    signMeshBack.position.set(0, 4.78, -8.56);
    this.rootGroup.add(signMeshBack);

    const signMeshFront = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), signMat);
    signMeshFront.position.set(0, 4.78, 8.56);
    signMeshFront.rotation.y = Math.PI;
    this.rootGroup.add(signMeshFront);

    // Exterior Steel Canopies (Козырьки) & Illuminated Signboards over Entry (+Z) and Exit (-Z)
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.78, roughness: 0.28 });
    const buildExteriorPortal = (zSign: number, label: string, accentHex: string) => {
      const zBase = zSign * 9.15;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.26, 2.1), canopyMat);
      canopy.position.set(0, 4.45, zBase + zSign * 0.95);
      canopy.castShadow = true;
      this.rootGroup.add(canopy);

      // Glowing canopy trim strip
      const trimMat = new THREE.MeshBasicMaterial({ color: accentHex });
      const trim = new THREE.Mesh(new THREE.BoxGeometry(7.24, 0.06, 0.08), trimMat);
      trim.position.set(0, 4.35, zBase + zSign * 1.98);
      this.rootGroup.add(trim);

      // Exterior signboard
      const extSignTex = this.texGen.createGateSignTexture(label, accentHex);
      const extSign = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 1.05, 0.16),
        [
          canopyMat,
          canopyMat,
          canopyMat,
          canopyMat,
          new THREE.MeshBasicMaterial({ map: extSignTex }),
          new THREE.MeshBasicMaterial({ map: extSignTex }),
        ]
      );
      extSign.position.set(0, 5.15, zBase + zSign * 1.15);
      if (zSign < 0) extSign.rotation.y = Math.PI;
      this.rootGroup.add(extSign);

      // Under-canopy recessed LED panel
      const underLed = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 0.45),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      underLed.rotation.x = Math.PI / 2;
      underLed.position.set(0, 4.30, zBase + zSign * 0.95);
      this.rootGroup.add(underLed);

      // Striped Safety Bollards flanking the gate outside
      const bollardBodyMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.3 });
      const bollardBandMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });
      for (const bx of [-3.15, 3.15]) {
        const bGroup = new THREE.Group();
        bGroup.position.set(bx, 0, zBase + zSign * 0.75);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 14), bollardBodyMat);
        post.position.y = 0.475;
        post.castShadow = true;
        bGroup.add(post);
        for (const by of [0.3, 0.62]) {
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.12, 14), bollardBandMat);
          band.position.y = by;
          bGroup.add(band);
        }
        this.rootGroup.add(bGroup);
      }
    };

    buildExteriorPortal(1, 'ВЪЕЗД · АВТОМОЙКА И ДЕТЕЙЛИНГ', '#0ea5e9');
    buildExteriorPortal(-1, 'ВЫЕЗД · БЛАГОДАРИМ ЗА ВИЗИТ', '#10b981');

    // Gate Traffic Lights (Entry & Exit)
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.4 });
    this.entryRedMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
    this.entryGreenMat = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 2.2 });
    this.exitRedMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 2.2 });
    this.exitGreenMat = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 0 });

    const buildTrafficSignal = (
      x: number,
      z: number,
      rotY: number,
      redMat: THREE.MeshStandardMaterial,
      greenMat: THREE.MeshStandardMaterial
    ) => {
      const grp = new THREE.Group();
      grp.position.set(x, 3.25, z);
      grp.rotation.y = rotY;
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.64, 0.22), housingMat));
      const redLens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 16), redMat);
      redLens.rotation.x = Math.PI / 2;
      redLens.position.set(0, 0.14, 0.11);
      grp.add(redLens);
      const greenLens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 16), greenMat);
      greenLens.rotation.x = Math.PI / 2;
      greenLens.position.set(0, -0.14, 0.11);
      grp.add(greenLens);
      this.rootGroup.add(grp);
    };

    buildTrafficSignal(3.15, 9.25, 0, this.entryRedMat, this.entryGreenMat);
    buildTrafficSignal(-3.15, -8.55, 0, this.exitRedMat, this.exitGreenMat);

    // Rooftop HVAC Ventilation Units & Spinning Fans
    const hvacMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.42 });
    const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.3 });
    for (const hz of [-4.2, 4.2]) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.72, 1.4), hvacMat);
      hvac.position.set(3.2, 6.06, hz);
      this.rootGroup.add(hvac);

      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 18), housingMat);
      shroud.position.set(3.2, 6.45, hz);
      this.rootGroup.add(shroud);

      const fan = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.12), fanBladeMat);
      fan.position.set(3.2, 6.48, hz);
      this.hvacFans.push(fan);
      this.rootGroup.add(fan);
    }

    // Ceiling Steel Roof Trusses & Galvanized HVAC Air Duct inside bay
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x161d27, metalness: 0.75, roughness: 0.38 });
    for (let z = -6.8; z <= 6.8; z += 3.4) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.24, 0.22), beamMat);
      beam.position.set(0, 5.42, z);
      this.rootGroup.add(beam);
    }

    const ductMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.32 });
    const hvacDuct = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 16.4), ductMat);
    hvacDuct.position.set(4.85, 5.05, 0);
    this.rootGroup.add(hvacDuct);

    // High-Pressure Supply Pipe running from wall cabinet up to boom pivot
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.7, roughness: 0.25 });
    const wallPipeV = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 4.1, 10), pipeMat);
    wallPipeV.position.set(-5.82, 3.25, 0.8);
    this.rootGroup.add(wallPipeV);
    const ceilPipeH = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 3.7, 10), pipeMat);
    ceilPipeH.rotation.z = Math.PI / 2;
    ceilPipeH.position.set(-4.0, 5.28, 0.8);
    this.rootGroup.add(ceilPipeH);

    // Swivel Overhead Pressure Boom Arm + Hanging Curved Hose
    this.boomArm = new THREE.Group();
    this.boomArm.position.set(-2.2, 5.25, 0.8);
    const pivotCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.4, 16),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 })
    );
    this.boomArm.add(pivotCyl);

    const armBeam = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.09, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 })
    );
    armBeam.position.set(1.25, -0.1, 0);
    this.boomArm.add(armBeam);

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.45, -0.12, 0),
      new THREE.Vector3(2.65, -1.25, 0.25),
      new THREE.Vector3(2.35, -2.55, 0.55),
      new THREE.Vector3(2.05, -3.55, 0.75),
    ]);
    const hoseGeo = new THREE.TubeGeometry(hoseCurve, 20, 0.025, 8, false);
    const hoseMesh = new THREE.Mesh(
      hoseGeo,
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.1 })
    );
    this.boomArm.add(hoseMesh);
    this.rootGroup.add(this.boomArm);

    // Rubber Wall Bumpers (Left & Right walls)
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.88, metalness: 0.05 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 });
    for (const sx of [-5.92, 5.92]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 14.5), rubberMat);
      bumper.position.set(sx, 0.72, 0);
      this.rootGroup.add(bumper);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 14.5), stripeMat);
      trim.position.set(sx, 0.84, 0);
      this.rootGroup.add(trim);
    }

    // High-Pressure Pump Station Cabinet on Left Wall
    const pumpCab = new THREE.Group();
    pumpCab.position.set(-5.78, 1.45, 0.8);
    pumpCab.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 1.15, 0.85),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 })
      )
    );
    const statusLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.08, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    statusLed.position.set(0.14, 0.34, 0.2);
    pumpCab.add(statusLed);
    this.rootGroup.add(pumpCab);

    // Air / Pressure Compressor with Analog Pressure Gauge (Right-Back)
    const compGroup = new THREE.Group();
    compGroup.position.set(5.25, 0, -5.0);
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 1.18, 20),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.55, roughness: 0.32 })
    );
    tank.rotation.x = Math.PI / 2;
    tank.position.y = 0.42;
    tank.castShadow = true;
    compGroup.add(tank);

    const motorBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.36, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.35 })
    );
    motorBlock.position.set(0, 0.88, 0.1);
    compGroup.add(motorBlock);

    const gaugeTex = this.texGen.createPressureGaugeTexture();
    const gaugeBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.06, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
    );
    gaugeBody.rotation.z = Math.PI / 2;
    gaugeBody.position.set(-0.22, 1.05, 0.24);
    compGroup.add(gaugeBody);

    const gaugeFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.105, 18),
      new THREE.MeshBasicMaterial({ map: gaugeTex })
    );
    gaugeFace.rotation.y = -Math.PI / 2;
    gaugeFace.position.set(-0.255, 1.05, 0.24);
    compGroup.add(gaugeFace);
    this.rootGroup.add(compGroup);

    // Wash Bucket with Sponges (Left-Back)
    const bucketGrp = new THREE.Group();
    bucketGrp.position.set(-4.8, 0, -3.6);
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.17, 0.36, 18),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 })
    );
    bucket.position.y = 0.18;
    bucket.castShadow = true;
    bucketGrp.add(bucket);

    const sponge1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 0.10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.9 })
    );
    sponge1.position.set(0.04, 0.36, 0.02);
    sponge1.rotation.y = 0.5;
    bucketGrp.add(sponge1);
    this.rootGroup.add(bucketGrp);

    // Red Fire Extinguisher mounted on Left Wall
    const extGrp = new THREE.Group();
    extGrp.position.set(-5.78, 1.15, -5.6);
    const extCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10, 0.10, 0.58, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.45 })
    );
    extGrp.add(extCyl);
    const extHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.7, roughness: 0.3 })
    );
    extHead.position.y = 0.34;
    extGrp.add(extHead);
    this.rootGroup.add(extGrp);

    // Convex Exit Safety Mirror
    const mirrorHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.06, 18),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 })
    );
    mirrorHousing.rotation.z = Math.PI / 2;
    mirrorHousing.rotation.y = 0.5;
    mirrorHousing.position.set(5.55, 3.3, -7.8);
    this.rootGroup.add(mirrorHousing);

    const mirrorFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 1.0, roughness: 0.04 })
    );
    mirrorFace.position.set(5.51, 3.3, -7.78);
    mirrorFace.rotation.y = -Math.PI / 2 + 0.5;
    this.rootGroup.add(mirrorFace);

    // Interactive Wall-Mounted Terminal / Cash Register (Left-Front Wall)
    const termGroup = new THREE.Group();
    termGroup.position.copy(this.terminalWorldPos);
    termGroup.rotation.y = Math.PI / 2;
    termGroup.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.78, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.3 })
      )
    );
    this.terminalScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.66),
      new THREE.MeshBasicMaterial({ map: this.texGen.createWallTerminalTexture() })
    );
    this.terminalScreen.position.z = 0.045;
    termGroup.add(this.terminalScreen);
    this.rootGroup.add(termGroup);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  public buildLevel(level: GarageLevel): void {
    this.currentLevel = level;
    this.clearGroup(this.levelGroup);

    // 1. Interior Floor
    const floorTex = this.texGen.createGarageFloorTextures(level);
    const floorGeo = new THREE.PlaneGeometry(12.2, 18.2);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      roughnessMap: floorTex.roughnessMap,
      bumpMap: floorTex.bumpMap,
      bumpScale: level === 1 ? 0.035 : level === 2 ? 0.015 : 0.005,
      roughness: level === 1 ? 0.92 : level === 2 ? 0.42 : 0.14,
      metalness: level === 3 ? 0.25 : 0.1,
      envMapIntensity: level === 3 ? 1.55 : level === 2 ? 1.15 : 0.75,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.levelGroup.add(floor);

    // 2. Interior Walls & Exterior Cladding Shell
    const wallBranded = this.texGen.createWallTextures(true, level);
    const wallPlain = this.texGen.createWallTextures(false, level);
    const facadeTex = this.texGen.createFacadeTextures(level);

    const leftWall = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 5.6),
      new THREE.MeshStandardMaterial({
        map: wallBranded.map,
        roughnessMap: wallBranded.roughnessMap,
        bumpMap: wallBranded.bumpMap,
        bumpScale: 0.02,
        roughness: level === 3 ? 0.35 : 0.75,
      })
    );
    leftWall.position.set(-6.0, 2.8, 0);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.receiveShadow = true;
    this.levelGroup.add(leftWall);

    const rightWall = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 5.6),
      new THREE.MeshStandardMaterial({
        map: wallPlain.map,
        roughnessMap: wallPlain.roughnessMap,
        bumpMap: wallPlain.bumpMap,
        bumpScale: 0.02,
        roughness: level === 3 ? 0.35 : 0.75,
      })
    );
    rightWall.position.set(6.0, 2.8, 0);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.receiveShadow = true;
    this.levelGroup.add(rightWall);

    // Exterior Building Cladding Walls, Roof & Parapet
    const facadeMat = new THREE.MeshStandardMaterial({
      map: facadeTex.map,
      roughnessMap: facadeTex.roughnessMap,
      bumpMap: facadeTex.bumpMap,
      bumpScale: 0.03,
      roughness: level === 3 ? 0.32 : 0.65,
      metalness: level === 1 ? 0.25 : 0.55,
    });

    const extLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.9, 18.2), facadeMat);
    extLeft.position.set(-6.18, 2.95, 0);
    extLeft.castShadow = true;
    this.levelGroup.add(extLeft);

    const extRight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.9, 18.2), facadeMat);
    extRight.position.set(6.18, 2.95, 0);
    extRight.castShadow = true;
    this.levelGroup.add(extRight);

    // Exterior Portal Facade Cladding Panels (Front +Z and Back -Z)
    for (const zSign of [-1, 1]) {
      for (const sx of [-4.42, 4.42]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(3.46, 5.9, 0.14), facadeMat);
        panel.position.set(sx, 2.95, zSign * 9.14);
        this.levelGroup.add(panel);
      }
      const headerPanel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.72, 0.14), facadeMat);
      headerPanel.position.set(0, 5.04, zSign * 9.14);
      this.levelGroup.add(headerPanel);
    }

    // Architectural Side Windows on Exterior Walls (with warm interior glow)
    const winGlassMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
      roughness: 0.1,
      metalness: 0.2,
    });
    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.3 });
    for (const wx of [-6.32, 6.32]) {
      for (const wz of [-4.2, 0, 4.2]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 2.4), winFrameMat);
        frame.position.set(wx, 3.0, wz);
        this.levelGroup.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.12, 2.22), winGlassMat);
        glass.position.set(wx, 3.0, wz);
        this.levelGroup.add(glass);
      }
    }

    // Roof Slab + Parapet Coping
    const roofTop = new THREE.Mesh(
      new THREE.BoxGeometry(12.7, 0.26, 18.5),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.88 })
    );
    roofTop.position.set(0, 5.75, 0);
    roofTop.castShadow = true;
    this.levelGroup.add(roofTop);

    const copingMat = new THREE.MeshStandardMaterial({
      color: level === 3 ? 0xf59e0b : 0x0ea5e9,
      metalness: 0.65,
      roughness: 0.28,
    });
    const copingFront = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.14, 0.2), copingMat);
    copingFront.position.set(0, 5.92, 9.2);
    this.levelGroup.add(copingFront);
    const copingBack = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.14, 0.2), copingMat);
    copingBack.position.set(0, 5.92, -9.2);
    this.levelGroup.add(copingBack);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(12.2, 18),
      new THREE.MeshStandardMaterial({
        color: level === 3 ? 0x0b1018 : level === 2 ? 0x151c27 : 0x1f242c,
        roughness: 0.88,
      })
    );
    ceiling.position.set(0, 5.6, 0);
    ceiling.rotation.x = Math.PI / 2;
    this.levelGroup.add(ceiling);

    // 3. Lighting Rig & Ceiling Fixtures per Level
    const hemi = new THREE.HemisphereLight(
      level === 1 ? 0xcbd5e1 : 0xe0f2fe,
      level === 1 ? 0x292524 : 0x334155,
      level === 1 ? 0.58 : level === 2 ? 0.78 : 0.94
    );
    this.levelGroup.add(hemi);

    const spot1 = new THREE.SpotLight(
      level === 1 ? 0xfde68a : 0xfff7ed,
      level === 1 ? 40 : level === 2 ? 60 : 74,
      28,
      Math.PI / 3.0,
      0.45,
      1.45
    );
    spot1.position.set(3.2, 5.35, 3.8);
    spot1.castShadow = !this.isSoftwareGl;
    spot1.shadow.mapSize.set(1024, 1024);
    spot1.shadow.bias = -0.0004;
    spot1.shadow.normalBias = 0.02;
    this.levelGroup.add(spot1);

    const spot2 = new THREE.SpotLight(
      level === 1 ? 0xbae6fd : 0xe0f2fe,
      level === 1 ? 34 : level === 2 ? 52 : 66,
      28,
      Math.PI / 3.0,
      0.45,
      1.45
    );
    spot2.position.set(-3.2, 5.35, -3.6);
    spot2.castShadow = !this.isSoftwareGl;
    spot2.shadow.mapSize.set(1024, 1024);
    spot2.shadow.bias = -0.0004;
    spot2.shadow.normalBias = 0.02;
    this.levelGroup.add(spot2);

    if (level < 3) {
      const ledCol = level === 1 ? 0xfef3c7 : 0xf0f9ff;
      const ledMat = new THREE.MeshBasicMaterial({ color: ledCol });
      const cageMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.4 });
      for (const lx of [-2.1, 2.1]) {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.09, 7.6), cageMat);
        housing.position.set(lx, 5.26, 0);
        this.levelGroup.add(housing);
        const tube = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 7.4), ledMat);
        tube.position.set(lx, 5.2, 0);
        this.levelGroup.add(tube);

        if (!this.isSoftwareGl && level === 2) {
          const rect = new THREE.RectAreaLight(0xf0f9ff, 4.6, 1.1, 7.4);
          rect.position.set(lx, 5.15, 0);
          rect.lookAt(lx, 0, 0);
          this.levelGroup.add(rect);
        }
      }
    } else {
      // Level 3 VIP: Signature Detailing Center Hexagonal Ceiling Lights
      const hexMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const hexBarGeo = new THREE.BoxGeometry(0.06, 0.05, 0.92);
      const hexCoords: [number, number][] = [];
      for (let row = -2; row <= 2; row++) {
        for (let col = -1; col <= 1; col++) {
          const hx = col * 1.56 + (Math.abs(row) % 2 === 1 ? 0.78 : 0);
          const hz = row * 1.36;
          hexCoords.push([hx, hz]);
        }
      }
      const hexInst = new THREE.InstancedMesh(hexBarGeo, hexMat, hexCoords.length * 6);
      const dummy = new THREE.Object3D();
      let idx = 0;
      const radius = 0.76;
      for (const [hx, hz] of hexCoords) {
        for (let side = 0; side < 6; side++) {
          const ang = (side / 6) * Math.PI * 2;
          dummy.position.set(hx + Math.cos(ang) * radius, 5.22, hz + Math.sin(ang) * radius);
          dummy.rotation.set(0, -ang, 0);
          dummy.updateMatrix();
          hexInst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      hexInst.computeBoundingSphere();
      this.levelGroup.add(hexInst);

      if (!this.isSoftwareGl) {
        for (const lx of [-2.0, 2.0]) {
          const rect = new THREE.RectAreaLight(0xffffff, 6.2, 2.2, 8.2);
          rect.position.set(lx, 5.15, 0);
          rect.lookAt(lx, 0, 0);
          this.levelGroup.add(rect);
        }
      }
    }

    // Level 2 & 3 Neon Accent Strips on Side Walls
    if (level >= 2) {
      const neonColor = level === 3 ? 0xf59e0b : 0x0ea5e9;
      const neonMat = new THREE.MeshBasicMaterial({ color: neonColor });
      for (const sx of [-5.93, 5.93]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 15.2), neonMat);
        strip.position.set(sx, 3.65, 0);
        this.levelGroup.add(strip);
      }
      if (!this.isSoftwareGl) {
        const wallLight = new THREE.RectAreaLight(neonColor, level === 3 ? 2.8 : 2.2, 8.0, 0.4);
        wallLight.position.set(-5.7, 3.6, 0);
        wallLight.lookAt(0, 1.2, 0);
        this.levelGroup.add(wallLight);
      }
    }

    // 4. Shelving Racks + Chemical Jerrycans & Barrels
    const rackTex = this.texGen.createMetalRackTextures();
    const rackMat = new THREE.MeshStandardMaterial({
      map: rackTex.map,
      roughnessMap: rackTex.roughnessMap,
      metalness: level === 1 ? 0.4 : 0.88,
      roughness: level === 1 ? 0.72 : 0.25,
    });

    const rackGroup = new THREE.Group();
    rackGroup.position.set(5.35, 0, -1.5);
    const shelfYs = level === 1 ? [0.4, 1.15] : [0.35, 1.05, 1.75];
    for (const sy of shelfYs) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 2.6), rackMat);
      shelf.position.y = sy;
      shelf.castShadow = true;
      rackGroup.add(shelf);
    }
    for (const px of [-0.34, 0.34]) {
      for (const pz of [-1.25, 1.25]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.05), rackMat);
        leg.position.set(px, 1.05, pz);
        rackGroup.add(leg);
      }
    }

    const canCols =
      level === 3
        ? [0xf59e0b, 0x0ea5e9, 0x10b981, 0xf43f5e, 0xf8fafc, 0x38bdf8]
        : [0x0ea5e9, 0xd97706, 0x10b981, 0xe11d48];
    canCols.forEach((col, i) => {
      const can = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.32, 0.16),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.32 })
      );
      can.position.set(0, shelfYs[1] + 0.18, -0.95 + i * 0.36);
      rackGroup.add(can);
    });
    this.levelGroup.add(rackGroup);

    const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.94, 20);
    const drumBlue = new THREE.Mesh(
      drumGeo,
      new THREE.MeshStandardMaterial({
        color: level === 3 ? 0x0f172a : 0x0284c7,
        roughness: level === 3 ? 0.2 : 0.38,
        metalness: 0.5,
      })
    );
    drumBlue.position.set(5.3, 0.47, 2.3);
    drumBlue.castShadow = true;
    this.levelGroup.add(drumBlue);

    const drumAmber = new THREE.Mesh(
      drumGeo,
      new THREE.MeshStandardMaterial({ color: level === 3 ? 0xf59e0b : 0xd97706, roughness: 0.3, metalness: 0.45 })
    );
    drumAmber.position.set(5.3, 0.47, 3.15);
    drumAmber.castShadow = true;
    this.levelGroup.add(drumAmber);
  }

  public triggerGantry(): boolean {
    if (this.gantryActive || this.gantryCooldown > 0) return false;
    this.gantryActive = true;
    this.gantryPhase = 0;
    this.gantryCooldown = 22;
    return true;
  }

  public update(dt: number, carPosZ: number, carState: 'entering' | 'washing' | 'exiting'): void {
    const entryOpen = carState === 'entering';
    const exitOpen = carState === 'exiting';

    const frontTarget = entryOpen ? 6.25 : 4.35;
    const backTarget = exitOpen ? 6.35 : 4.35;
    this.doorFront.position.y = THREE.MathUtils.damp(this.doorFront.position.y, frontTarget, 5, dt);
    this.doorBack.position.y = THREE.MathUtils.damp(this.doorBack.position.y, backTarget, 5, dt);

    // Gate Traffic Lights
    this.entryGreenMat.emissiveIntensity = entryOpen ? 2.4 : 0.0;
    this.entryRedMat.emissiveIntensity = entryOpen ? 0.0 : 2.2;
    this.exitGreenMat.emissiveIntensity = exitOpen ? 2.4 : 0.0;
    this.exitRedMat.emissiveIntensity = exitOpen ? 0.0 : 2.2;

    // Rooftop HVAC Fan rotation
    for (const fan of this.hvacFans) {
      fan.rotation.y += dt * 4.2;
    }

    // Overhead swivel boom arm
    const targetRot = Math.sin(carPosZ * 0.25) * 0.25 + (this.currentLevel === 3 ? 0.15 : 0);
    this.boomArm.rotation.y = THREE.MathUtils.damp(this.boomArm.rotation.y, targetRot, 2.5, dt);

    // Portal Brush Gantry sweep & cooldown
    if (this.gantryCooldown > 0) {
      this.gantryCooldown = Math.max(0, this.gantryCooldown - dt);
    }

    if (this.gantryActive && carState === 'washing') {
      this.gantryPhase = Math.min(1, this.gantryPhase + dt / 5.4);
      const tri = this.gantryPhase <= 0.5 ? this.gantryPhase * 2 : (1 - this.gantryPhase) * 2;
      const eased = tri * tri * (3 - 2 * tri);
      this.gantryZ = THREE.MathUtils.lerp(-4.2, 3.4, eased);
      this.gantryGroup.position.z = this.gantryZ;

      this.gantryLeftBrush.rotation.y += dt * 18;
      this.gantryRightBrush.rotation.y -= dt * 18;
      this.gantryTopBrush.rotation.x += dt * 18;
      this.gantryBeaconMat.color.setHex(0xf59e0b);

      if (this.gantryPhase >= 1) {
        this.gantryActive = false;
        this.gantryZ = -4.2;
        this.gantryGroup.position.z = -4.2;
      }
    } else {
      if (this.gantryActive && carState !== 'washing') {
        this.gantryActive = false;
      }
      this.gantryZ = THREE.MathUtils.damp(this.gantryZ, -4.2, 6, dt);
      this.gantryGroup.position.z = this.gantryZ;
      this.gantryBeaconMat.color.setHex(this.gantryCooldown > 0 ? 0x64748b : 0x38bdf8);
    }
  }
}
