import * as THREE from 'three';
import { TextureGenerator } from '../graphics/TextureGenerator';

interface TrafficCar {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  laneZ: number;
  dir: 1 | -1; // +1 moves +X, -1 moves -X
  speed: number;
  baseSpeed: number;
  x: number;
}

export class ExteriorWorld {
  private readonly root = new THREE.Group();
  private readonly traffic: TrafficCar[] = [];
  private readonly wheelSpinAxis = new THREE.Vector3(0, 0, 1);

  constructor(scene: THREE.Scene, texGen: TextureGenerator) {
    scene.add(this.root);
    this.buildTerrainAndRoads(texGen);
    this.buildStreetLamps();
    this.buildFoodShop(texGen);
    this.buildTreesAndFoliage();
    this.buildTraffic(texGen);
  }

  private buildTerrainAndRoads(texGen: TextureGenerator): void {
    // 1. Grass Terrain extending to horizon fog
    const grassTex = texGen.createGrassTextures();
    const grassGeo = new THREE.PlaneGeometry(160, 160);
    grassGeo.rotateX(-Math.PI / 2);
    const grass = new THREE.Mesh(
      grassGeo,
      new THREE.MeshStandardMaterial({
        map: grassTex.map,
        roughnessMap: grassTex.roughnessMap,
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    grass.position.y = -0.05;
    grass.receiveShadow = true;
    this.root.add(grass);

    // 2. Concrete Wash Apron & Property Lot around building
    const apronGeo = new THREE.BoxGeometry(19.5, 0.04, 29.2);
    const apron = new THREE.Mesh(
      apronGeo,
      new THREE.MeshStandardMaterial({ color: 0x202731, roughness: 0.72, metalness: 0.08 })
    );
    apron.position.set(0, -0.025, 0);
    apron.receiveShadow = true;
    this.root.add(apron);

    // Driveway Painted Guide Lines (Entry & Exit)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (const zSign of [-1, 1]) {
      for (const lx of [-2.45, 2.45]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 5.2), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(lx, 0.004, zSign * 11.9);
        this.root.add(line);
      }
    }

    // 3. Front & Rear Two-Lane Asphalt Roads
    const roadTex = texGen.createRoadTextures();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.map,
      roughnessMap: roadTex.roughnessMap,
      bumpMap: roadTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.78,
      metalness: 0.06,
    });

    const curbMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });

    for (const roadZ of [-18.2, 18.2]) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(150, 7.4), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.002, roadZ);
      road.receiveShadow = true;
      this.root.add(road);

      // Far sidewalk across the road
      const farSideZ = roadZ > 0 ? roadZ + 4.4 : roadZ - 4.4;
      const farSidewalk = new THREE.Mesh(new THREE.BoxGeometry(150, 0.14, 1.5), sidewalkMat);
      farSidewalk.position.set(0, 0.02, farSideZ);
      farSidewalk.receiveShadow = true;
      this.root.add(farSidewalk);

      // Near sidewalks left & right of driveway cutout (gap x in [-4.0, +4.0])
      const nearSideZ = roadZ > 0 ? roadZ - 4.35 : roadZ + 4.35;
      for (const sx of [-39.5, 39.5]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(71, 0.14, 1.3), sidewalkMat);
        sw.position.set(sx, 0.02, nearSideZ);
        sw.receiveShadow = true;
        this.root.add(sw);
      }

      // White dashed crosswalk / yield line at driveway throat
      const yieldStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 0.28),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
      );
      yieldStrip.rotation.x = -Math.PI / 2;
      yieldStrip.position.set(0, 0.008, roadZ > 0 ? 14.35 : -14.35);
      this.root.add(yieldStrip);
    }

    // Subtle exterior lot perimeter low fence/curbing along sides
    for (const sx of [-9.75, 9.75]) {
      const sideCurb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 28.6), curbMat);
      sideCurb.position.set(sx, 0.06, 0);
      this.root.add(sideCurb);
    }
  }

  private buildStreetLamps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.28 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 2.8,
    });

    const lampPositions: [number, number, number][] = [
      [-14, 13.9, 0],
      [-5.2, 13.9, 0],
      [5.2, 13.9, 0],
      [14, 13.9, 0],
      [-24, 22.3, Math.PI],
      [-8, 22.3, Math.PI],
      [8, 22.3, Math.PI],
      [24, 22.3, Math.PI],
      [-14, -13.9, Math.PI],
      [14, -13.9, Math.PI],
      [-10, -22.3, 0],
      [10, -22.3, 0],
    ];

    for (const [lx, lz, rotY] of lampPositions) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0, lz);
      lamp.rotation.y = rotY;

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 10), poleMat);
      base.position.y = 0.2;
      lamp.add(base);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 5.4, 10), poleMat);
      post.position.y = 2.7;
      post.castShadow = true;
      lamp.add(post);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.3), poleMat);
      arm.position.set(0, 5.35, 0.55);
      lamp.add(arm);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.58), poleMat);
      head.position.set(0, 5.36, 1.15);
      lamp.add(head);

      const diffuser = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.48), bulbMat);
      diffuser.rotation.x = Math.PI / 2;
      diffuser.position.set(0, 5.30, 1.15);
      lamp.add(diffuser);

      this.root.add(lamp);
    }

    // Exterior Street Lights illuminating road & trees visibly through open gates
    const frontRoadLight = new THREE.PointLight(0xfde68a, 34, 42, 1.3);
    frontRoadLight.position.set(0, 6.2, 16.5);
    this.root.add(frontRoadLight);

    const rearRoadLight = new THREE.PointLight(0xbae6fd, 28, 38, 1.3);
    rearRoadLight.position.set(0, 6.2, -16.5);
    this.root.add(rearRoadLight);

    // Subtle exterior daylight/twilight fill so trees and exterior road stay rich
    const extFill = new THREE.DirectionalLight(0xcbd5e1, 0.65);
    extFill.position.set(-18, 22, 26);
    this.root.add(extFill);
  }

  private buildFoodShop(texGen: TextureGenerator): void {
    const brickTex = texGen.createBrickTextures();
    const woodTex = texGen.createWoodDeckTextures();
    const awningTex = texGen.createCafeAwningTexture();
    const signTex = texGen.createFoodShopSignTexture();
    const menuTex = texGen.createMenuBoardTexture();
    const coolerTex = texGen.createDrinkCoolerTexture();

    const brickMat = new THREE.MeshStandardMaterial({
      map: brickTex.map,
      roughnessMap: brickTex.roughnessMap,
      bumpMap: brickTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.85,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      roughnessMap: woodTex.roughnessMap,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.72,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.7, roughness: 0.35 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.65, side: THREE.DoubleSide });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    // 1. Main Roadside Diner & Food Shop directly across the front road (clearly framed through open garage gate!)
    const diner = new THREE.Group();
    diner.position.set(-1.5, 0, 26.8);
    diner.rotation.y = Math.PI; // Local +Z faces -Z (toward our car wash entrance!)

    // Timber patio deck & paved forecourt
    const deck = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.18, 8.6), woodMat);
    deck.position.set(0, 0.09, 0.6);
    deck.receiveShadow = true;
    diner.add(deck);

    // Brick back & side shell + timber lower wainscoting
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.1, 0.36), brickMat);
    backWall.position.set(0, 2.23, -2.5);
    backWall.castShadow = true;
    diner.add(backWall);

    for (const sx of [-4.62, 4.62]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.1, 5.2), brickMat);
      sideWall.position.set(sx, 2.23, -0.08);
      sideWall.castShadow = true;
      diner.add(sideWall);
    }

    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.34, 5.9), darkMetalMat);
    roofSlab.position.set(0, 4.42, -0.08);
    roofSlab.castShadow = true;
    diner.add(roofSlab);

    const roofTrim = new THREE.Mesh(
      new THREE.BoxGeometry(10.32, 0.12, 6.02),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    roofTrim.position.set(0, 4.30, -0.08);
    diner.add(roofTrim);

    // Front storefront knee-wall, glass panes, door & interior counter/cooler/menu
    const kneeWall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.15, 0.28), woodMat);
    kneeWall.position.set(-1.3, 0.75, 2.38);
    diner.add(kneeWall);

    const storefrontGlass = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.55, 0.06), glassMat);
    storefrontGlass.position.set(-1.3, 2.60, 2.40);
    diner.add(storefrontGlass);

    for (const mx of [-4.48, -2.35, -0.25, 1.92, 4.48]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.8, 0.24), darkMetalMat);
      mullion.position.set(mx, 2.08, 2.40);
      diner.add(mullion);
    }

    // Glowing Glass Door on Right
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, 0.22), darkMetalMat);
    doorFrame.position.set(3.2, 2.0, 2.38);
    diner.add(doorFrame);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.2, 0.08), glassMat);
    doorGlass.position.set(3.2, 1.95, 2.40);
    diner.add(doorGlass);

    // Interior Cafe Details (visible through the front glass!)
    const floorTile = new THREE.Mesh(
      new THREE.PlaneGeometry(8.9, 4.7),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 })
    );
    floorTile.rotation.x = -Math.PI / 2;
    floorTile.position.set(0, 0.19, -0.05);
    diner.add(floorTile);

    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.08, 0.85), woodMat);
    counter.position.set(-1.1, 0.72, -0.35);
    diner.add(counter);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(5.75, 0.08, 0.96), creamMat);
    counterTop.position.set(-1.1, 1.30, -0.35);
    diner.add(counterTop);

    // Espresso Machine + Glowing Pastry Case on counter
    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.56, 0.46), darkMetalMat);
    espresso.position.set(-2.6, 1.62, -0.35);
    diner.add(espresso);
    const pastryCase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.52, 0.54), glassMat);
    pastryCase.position.set(-0.2, 1.60, -0.35);
    diner.add(pastryCase);
    for (const dx of [-0.55, -0.2, 0.15]) {
      const donut = new THREE.Mesh(
        new THREE.TorusGeometry(0.09, 0.04, 8, 14),
        new THREE.MeshStandardMaterial({ color: dx < 0 ? 0xf472b6 : 0xf59e0b, roughness: 0.4 })
      );
      donut.rotation.x = Math.PI / 2;
      donut.position.set(dx, 1.44, -0.35);
      diner.add(donut);
    }

    // Backlit Menu Board & Cold Drinks Cooler inside diner
    const menuBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.6),
      new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: 0xffffff, emissiveIntensity: 0.65 })
    );
    menuBoard.position.set(-1.0, 2.95, -2.28);
    diner.add(menuBoard);

    const coolerBox = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.45, 0.85), darkMetalMat);
    coolerBox.position.set(3.2, 1.42, -1.85);
    diner.add(coolerBox);
    const coolerFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 2.24),
      new THREE.MeshStandardMaterial({ map: coolerTex, emissiveMap: coolerTex, emissive: 0xffffff, emissiveIntensity: 0.72 })
    );
    coolerFace.position.set(3.2, 1.42, -1.41);
    diner.add(coolerFace);

    // Striped Cafe Awning along storefront
    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.12, 1.95), awningMat);
    awning.position.set(0, 3.68, 3.25);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    diner.add(awning);

    // Glowing Neon Marquee Sign on roof
    const neonSign = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 1.65, 0.26),
      [
        darkMetalMat,
        darkMetalMat,
        darkMetalMat,
        darkMetalMat,
        new THREE.MeshBasicMaterial({ map: signTex }),
        new THREE.MeshBasicMaterial({ map: signTex }),
      ]
    );
    neonSign.position.set(0, 5.42, 2.25);
    diner.add(neonSign);

    // Giant 3D Rooftop Cheeseburger + Coffee Cup Landmark!
    const burgerGrp = new THREE.Group();
    burgerGrp.position.set(-3.2, 4.65, 0.8);
    const bunMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
    const pattyMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
    const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });

    const bBot = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.82, 0.28, 22), bunMat);
    bBot.position.y = 0.14;
    burgerGrp.add(bBot);
    const bPatty = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.24, 22), pattyMat);
    bPatty.position.y = 0.40;
    burgerGrp.add(bPatty);
    const bCheese = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.48), cheeseMat);
    bCheese.position.y = 0.56;
    bCheese.rotation.y = 0.4;
    burgerGrp.add(bCheese);
    const bLettuce = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.12, 8, 20), lettuceMat);
    bLettuce.rotation.x = Math.PI / 2;
    bLettuce.position.y = 0.66;
    burgerGrp.add(bLettuce);
    const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.88, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), bunMat);
    bTop.scale.y = 0.68;
    bTop.position.y = 0.70;
    burgerGrp.add(bTop);
    diner.add(burgerGrp);

    const cupGrp = new THREE.Group();
    cupGrp.position.set(3.1, 4.60, 0.8);
    const cupBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.44, 1.45, 22),
      new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.4 })
    );
    cupBody.position.y = 0.72;
    cupGrp.add(cupBody);
    const cupSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.50, 0.55, 22),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 })
    );
    cupSleeve.position.y = 0.72;
    cupGrp.add(cupSleeve);
    const cupLid = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.18, 22), creamMat);
    cupLid.position.y = 1.52;
    cupGrp.add(cupLid);
    diner.add(cupGrp);

    // Outdoor Cafe Patio Umbrella Tables
    for (const tx of [-3.4, 0.2]) {
      const tableGrp = new THREE.Group();
      tableGrp.position.set(tx, 0.18, 3.85);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 10), darkMetalMat);
      pole.position.y = 1.18;
      tableGrp.add(pole);
      const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 18), woodMat);
      tabletop.position.y = 0.78;
      tableGrp.add(tabletop);
      const umbrella = new THREE.Mesh(
        new THREE.ConeGeometry(1.18, 0.48, 8),
        new THREE.MeshStandardMaterial({ color: tx < 0 ? 0xdc2626 : 0xf59e0b, roughness: 0.65, side: THREE.DoubleSide })
      );
      umbrella.position.y = 2.35;
      tableGrp.add(umbrella);
      for (const sx of [-0.72, 0.72]) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.48, 12), darkMetalMat);
        stool.position.set(sx, 0.24, 0);
        tableGrp.add(stool);
      }
      diner.add(tableGrp);
    }

    // Warm diner interior + porch PointLights
    const dinerWarmLight = new THREE.PointLight(0xfbbf24, 28, 22, 1.3);
    dinerWarmLight.position.set(0, 3.2, 1.4);
    diner.add(dinerWarmLight);

    const dinerSignLight = new THREE.PointLight(0xfb923c, 18, 18, 1.4);
    dinerSignLight.position.set(0, 4.4, 4.2);
    diner.add(dinerSignLight);

    this.root.add(diner);

    // 2. Drive-Up Coffee & Hotdog Stand right next to the car wash front entrance apron!
    const kiosk = new THREE.Group();
    kiosk.position.set(6.5, 0, 11.8);
    kiosk.rotation.y = -0.58;

    const kBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 1.4), woodMat);
    kBody.position.y = 0.58;
    kBody.castShadow = true;
    kiosk.add(kBody);

    const kCounter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.55), creamMat);
    kCounter.position.y = 1.18;
    kiosk.add(kCounter);

    for (const px of [-1.22, 1.22]) {
      for (const pz of [-0.62, 0.62]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 0.08), darkMetalMat);
        post.position.set(px, 1.88, pz);
        kiosk.add(post);
      }
    }

    const kAwning = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 1.95), awningMat);
    kAwning.position.set(0, 2.62, 0.10);
    kAwning.rotation.x = 0.14;
    kAwning.castShadow = true;
    kiosk.add(kAwning);

    const kMenu = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.72),
      new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: 0xffffff, emissiveIntensity: 0.55 })
    );
    kMenu.position.set(0, 2.25, -0.54);
    kiosk.add(kMenu);

    // Coffee machine & cups on kiosk counter
    const kMach = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.42), darkMetalMat);
    kMach.position.set(-0.68, 1.42, -0.15);
    kiosk.add(kMach);
    for (const cx of [0.25, 0.45, 0.65]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.14, 10), creamMat);
      cup.position.set(cx, 1.28, 0.25);
      kiosk.add(cup);
    }

    const kLight = new THREE.PointLight(0xfde68a, 10, 10, 1.5);
    kLight.position.set(0, 2.35, 0.4);
    kiosk.add(kLight);

    this.root.add(kiosk);
  }

  private buildTreesAndFoliage(): void {
    // Generate non-overlapping coordinates for deciduous trees, pines, and shrubs
    const deciduousCoords: [number, number, number][] = [];
    const pineCoords: [number, number, number][] = [];
    const bushCoords: [number, number, number][] = [];

    // Across front road (keep x in [-9, 6] clear for the Burger & Coffee Diner!)
    for (let x = -42; x <= 42; x += 6.2) {
      if (x > -9.2 && x < 6.4) {
        // Only decorative side bushes flanking the diner
        if (x < -7.5 || x > 4.8) bushCoords.push([x, 23.2, 0.85]);
        continue;
      }
      const z = 24.5 + (Math.abs(x * 7) % 5);
      const scale = 0.88 + ((Math.abs(x * 13) % 10) / 10) * 0.34;
      if (Math.abs(x) % 2 < 1) deciduousCoords.push([x, z, scale]);
      else pineCoords.push([x, z + 1.8, scale * 1.08]);

      bushCoords.push([x + 2.6, 23.2, 0.8 + ((Math.abs(x) % 4) * 0.1)]);
    }

    // Second background row across front road
    for (let x = -46; x <= 46; x += 7.5) {
      const z = 32.5 + (Math.abs(x * 3) % 7);
      pineCoords.push([x + 2.2, z, 1.05 + ((Math.abs(x) % 5) * 0.08)]);
    }

    // Across rear road (visible when looking out exit gate)
    for (let x = -40; x <= 40; x += 6.6) {
      const z = -24.5 - (Math.abs(x * 5) % 5);
      const scale = 0.9 + ((Math.abs(x * 11) % 10) / 10) * 0.3;
      if (Math.abs(x) % 2 < 1) deciduousCoords.push([x, z, scale]);
      else pineCoords.push([x, z - 2.0, scale * 1.05]);
      bushCoords.push([x - 2.5, -23.1, 0.85]);
    }

    // Side tree groves framing the car wash building
    for (const side of [-1, 1]) {
      for (let z = -11.5; z <= 11.5; z += 5.6) {
        const x1 = side * (12.2 + (Math.abs(z * 3) % 3));
        const x2 = side * (19.5 + (Math.abs(z * 7) % 5));
        deciduousCoords.push([x1, z, 0.92 + (Math.abs(z) % 3) * 0.1]);
        pineCoords.push([x2, z + 1.6, 1.05]);
        bushCoords.push([side * 10.6, z + 2.4, 0.9]);
      }
    }

    // 1. Deciduous Trees (Trunk + 3 overlapping foliage clusters via InstancedMesh)
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92 });
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.5, 8);
    trunkGeo.translate(0, 1.25, 0);

    const leafGeo = new THREE.IcosahedronGeometry(1.35, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true });

    const decTrunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, deciduousCoords.length);
    const decCrownInst = new THREE.InstancedMesh(leafGeo, leafMat, deciduousCoords.length * 3);
    decTrunkInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let cIdx = 0;

    deciduousCoords.forEach(([tx, tz, sc], i) => {
      dummy.position.set(tx, -0.04, tz);
      dummy.rotation.set(0, tx * 0.7, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      decTrunkInst.setMatrixAt(i, dummy.matrix);

      const offsets: [number, number, number, number][] = [
        [0, 3.1 * sc, 0, 1.12 * sc],
        [-0.65 * sc, 2.65 * sc, 0.45 * sc, 0.82 * sc],
        [0.62 * sc, 2.7 * sc, -0.4 * sc, 0.84 * sc],
      ];
      for (const [ox, oy, oz, rScale] of offsets) {
        dummy.position.set(tx + ox, oy, tz + oz);
        dummy.rotation.set(ox, oy, oz);
        dummy.scale.set(rScale, rScale * 0.88, rScale);
        dummy.updateMatrix();
        decCrownInst.setMatrixAt(cIdx, dummy.matrix);
        const shade = 0.24 + ((i + cIdx) % 5) * 0.035;
        color.setRGB(shade * 0.55, shade + 0.14, shade * 0.45);
        decCrownInst.setColorAt(cIdx, color);
        cIdx++;
      }
    });
    decTrunkInst.computeBoundingSphere();
    decCrownInst.computeBoundingSphere();
    if (decCrownInst.instanceColor) decCrownInst.instanceColor.needsUpdate = true;
    this.root.add(decTrunkInst, decCrownInst);

    // 2. Pine / Conifer Trees (Trunk + 3 stacked cones)
    const pineTrunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 2.2, 7);
    pineTrunkGeo.translate(0, 1.1, 0);
    const pineConeGeo = new THREE.ConeGeometry(1.35, 2.2, 8);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });

    const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, barkMat, pineCoords.length);
    const pineConeInst = new THREE.InstancedMesh(pineConeGeo, pineMat, pineCoords.length * 3);
    pineTrunkInst.castShadow = true;

    let pIdx = 0;
    pineCoords.forEach(([px, pz, sc], i) => {
      dummy.position.set(px, -0.04, pz);
      dummy.rotation.set(0, pz * 0.5, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(i, dummy.matrix);

      const tiers: [number, number][] = [
        [2.3 * sc, 1.12 * sc],
        [3.45 * sc, 0.88 * sc],
        [4.45 * sc, 0.62 * sc],
      ];
      for (const [ty, tScale] of tiers) {
        dummy.position.set(px, ty, pz);
        dummy.rotation.set(0, (i + pIdx) * 0.8, 0);
        dummy.scale.setScalar(tScale);
        dummy.updateMatrix();
        pineConeInst.setMatrixAt(pIdx, dummy.matrix);
        const g = 0.26 + ((i + pIdx) % 4) * 0.03;
        color.setRGB(g * 0.42, g + 0.08, g * 0.48);
        pineConeInst.setColorAt(pIdx, color);
        pIdx++;
      }
    });
    pineTrunkInst.computeBoundingSphere();
    pineConeInst.computeBoundingSphere();
    if (pineConeInst.instanceColor) pineConeInst.instanceColor.needsUpdate = true;
    this.root.add(pineTrunkInst, pineConeInst);

    // 3. Roadside Bushes & Shrubs
    const bushGeo = new THREE.DodecahedronGeometry(0.65, 1);
    const bushInst = new THREE.InstancedMesh(bushGeo, leafMat, bushCoords.length);
    bushCoords.forEach(([bx, bz, sc], i) => {
      dummy.position.set(bx, 0.35 * sc, bz);
      dummy.rotation.set(0, bx, 0);
      dummy.scale.set(sc * 1.25, sc * 0.78, sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
      color.setRGB(0.14 + (i % 3) * 0.03, 0.34 + (i % 4) * 0.035, 0.13);
      bushInst.setColorAt(i, color);
    });
    bushInst.computeBoundingSphere();
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    this.root.add(bushInst);
  }

  private buildTraffic(texGen: TextureGenerator): void {
    const paintColors = [
      0xdc2626, 0x2563eb, 0xe2e8f0, 0x059669, 0xd97706, 0xfacc15,
      0x7c3aed, 0x0ea5e9, 0xec4899, 0x14b8a6, 0xea580c, 0x475569,
    ];
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.35, roughness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.18 });
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef9c3, emissiveIntensity: 2.2 });
    const tlMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.0 });
    const taxiSignMat = new THREE.MeshStandardMaterial({
      map: texGen.createTaxiSignTexture(),
      emissive: 0xfef08a,
      emissiveIntensity: 0.7,
    });

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16);
    wheelGeo.rotateX(Math.PI / 2);

    const extrudeSilhouette = (pts: [number, number][], width: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: width - 0.12,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 2,
      });
      g.translate(0, 0, -(width - 0.12) * 0.5);
      return g;
    };

    const createTrafficCar = (colorHex: number, kind: 'sedan' | 'coupe' | 'pickup' | 'van', isTaxi: boolean) => {
      const grp = new THREE.Group();
      const paintMat = new THREE.MeshPhysicalMaterial({
        color: isTaxi ? 0xfacc15 : colorHex,
        metalness: 0.65,
        roughness: 0.22,
        clearcoat: 0.9,
      });

      const bodyPts: [number, number][] =
        kind === 'van'
          ? [[-2.15, 0.28], [2.15, 0.28], [2.18, 0.88], [1.72, 1.56], [1.25, 1.88], [-2.10, 1.88], [-2.15, 1.0]]
          : kind === 'pickup'
            ? [[-2.20, 0.34], [2.20, 0.34], [2.22, 0.98], [1.25, 1.04], [0.75, 1.58], [-0.45, 1.58], [-0.55, 1.02], [-2.18, 1.02]]
            : kind === 'coupe'
              ? [[-2.05, 0.24], [2.08, 0.24], [2.10, 0.62], [1.15, 0.78], [0.42, 1.24], [-0.65, 1.24], [-1.75, 0.84], [-2.05, 0.68]]
              : [[-2.08, 0.26], [2.08, 0.26], [2.10, 0.68], [1.18, 0.84], [0.48, 1.36], [-0.72, 1.36], [-1.52, 0.90], [-2.08, 0.74]];

      const bodyMesh = new THREE.Mesh(extrudeSilhouette(bodyPts, 1.72), paintMat);
      bodyMesh.castShadow = true;
      grp.add(bodyMesh);

      // Sleek recessed dark glass band around greenhouse
      const glassBand = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'van' ? 1.25 : kind === 'pickup' ? 1.25 : 1.75, 0.42, 1.58),
        glassMat
      );
      glassBand.position.set(kind === 'van' ? 0.95 : kind === 'pickup' ? 0.15 : -0.15, kind === 'van' ? 1.48 : kind === 'pickup' ? 1.30 : 1.08, 0);
      grp.add(glassBand);

      if (kind === 'coupe') {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 1.56), trimMat);
        wing.position.set(-1.90, 0.96, 0);
        grp.add(wing);
      }
      if (isTaxi) {
        const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.56), taxiSignMat);
        beacon.position.set(-0.10, 1.45, 0);
        grp.add(beacon);
      }

      // Bumpers, Headlights (+X local) & Taillights (-X local)
      const fX = kind === 'pickup' ? 2.22 : kind === 'van' ? 2.18 : 2.10;
      const rX = kind === 'pickup' ? -2.20 : kind === 'van' ? -2.15 : -2.08;
      for (const lz of [-0.56, 0.56]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.30), hlMat);
        hl.position.set(fX, 0.58, lz);
        grp.add(hl);

        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.32), tlMat);
        tl.position.set(rX, 0.68, lz);
        grp.add(tl);
      }

      const wheels: THREE.Mesh[] = [];
      for (const [wx, wz] of [
        [-1.28, -0.84],
        [-1.28, 0.84],
        [1.28, -0.84],
        [1.28, 0.84],
      ]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, 0.32, wz);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.23, 12), rimMat);
        cap.rotation.x = Math.PI / 2;
        w.add(cap);
        grp.add(w);
        wheels.push(w);
      }

      return { group: grp, wheels };
    };

    const lanes: { z: number; dir: 1 | -1; count: number; speed: number }[] = [
      { z: 16.3, dir: 1, count: 3, speed: 9.2 },
      { z: 20.0, dir: -1, count: 3, speed: 10.6 },
      { z: -16.3, dir: 1, count: 2, speed: 9.6 },
      { z: -20.0, dir: -1, count: 3, speed: 10.2 },
    ];

    const kinds: ('sedan' | 'coupe' | 'pickup' | 'van')[] = ['sedan', 'coupe', 'pickup', 'van'];
    let cIndex = 0;
    for (const lane of lanes) {
      for (let k = 0; k < lane.count; k++) {
        const kind = kinds[cIndex % kinds.length];
        const isTaxi = kind === 'sedan' && cIndex % 5 === 1;
        const built = createTrafficCar(paintColors[cIndex % paintColors.length], kind, isTaxi);
        const startX = -54 + k * (112 / lane.count) + (cIndex % 3) * 4;
        built.group.position.set(startX, 0, lane.z);
        built.group.rotation.y = lane.dir === 1 ? 0 : Math.PI;
        this.root.add(built.group);

        this.traffic.push({
          group: built.group,
          wheels: built.wheels,
          laneZ: lane.z,
          dir: lane.dir,
          speed: lane.speed,
          baseSpeed: lane.speed,
          x: startX,
        });
        cIndex++;
      }
    }
  }

  public update(dt: number, clientCarPos: THREE.Vector3 | null, clientState: string): void {
    for (const car of this.traffic) {
      let targetSpeed = car.baseSpeed;

      // Politely yield on the front entry lane when a client vehicle is driving/turning into the bay
      if (
        clientCarPos &&
        (clientState === 'entering' || clientState === 'exiting') &&
        Math.abs(car.laneZ - clientCarPos.z) < 2.6
      ) {
        const distAhead = (clientCarPos.x - car.x) * car.dir;
        if (distAhead > -2 && distAhead < 12) {
          targetSpeed = 0;
        }
      }

      car.speed = THREE.MathUtils.damp(car.speed, targetSpeed, 4.5, dt);
      const dx = car.dir * car.speed * dt;
      car.x += dx;

      if (car.dir === 1 && car.x > 64) car.x = -64;
      if (car.dir === -1 && car.x < -64) car.x = 64;

      car.group.position.x = car.x;

      const wheelRot = (Math.abs(dx) / 0.32);
      for (const w of car.wheels) {
        w.rotateOnAxis(this.wheelSpinAxis, -wheelRot);
      }
    }
  }
}
