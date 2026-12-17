import * as THREE from 'three';
import { SurfaceType, WeatherState } from '../audio/SoundEngine';
import { DecalStyle, TextureGenerator } from '../graphics/TextureGenerator';

export type CarTypeId = 'coupe' | 'suv' | 'van' | 'vip' | 'pickup' | 'muscle' | 'police' | 'retro' | 'taxi';
export type RimStyle = 'standard' | 'sport_5' | 'turbo_mesh' | 'forged_gold';

export interface WheelAssembly {
  wheelGroup: THREE.Group;
  tireMesh: THREE.Mesh;
  rimBarrel: THREE.Mesh;
  spokeGroup: THREE.Group;
  cap: THREE.Mesh;
}

export interface MudClumpItem {
  mesh: THREE.Mesh;
  active: boolean;
  uv: THREE.Vector2;
  reward: number;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  flyLife: number;
}

export interface CarData {
  root: THREE.Group;
  typeId: CarTypeId;
  carName: string;
  baseReward: number;
  dimensions: { halfW: number; halfL: number };
  washableMeshes: THREE.Mesh[];
  clumpMeshes: THREE.Mesh[];
  mudClumps: MudClumpItem[];
  wheelMeshes: WheelAssembly[];
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  evalCanvas: HTMLCanvasElement;
  evalCtx: CanvasRenderingContext2D;
  maskTex: THREE.CanvasTexture;
  validPixels: number[];
  paintMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  isHeavyMud: boolean;
  setEagleEye: (active: boolean) => void;
  popMudClump: (clumpIndex: number, worldKnockDir: THREE.Vector3) => MudClumpItem | null;
  flashLights: (boost: number) => void;
  applyCustomization: (newPaint: string, newDecal: DecalStyle, newRim: RimStyle) => void;
  dispose: () => void;
}

interface ArchSpec {
  z: number;
  y: number;
  r: number;
}

interface ContourOptions {
  halfW: number;
  zFront: number;
  zRear: number;
  frontStart?: number;
  rearStart?: number;
  noseTaper?: number;
  tailTaper?: number;
  beltY?: number;
  tumblehome?: number;
  rockerY?: number;
  crownThresholdY?: number;
  crownHeight?: number;
}

export class CarBuilder {
  private readonly texGen: TextureGenerator;
  private readonly dirtDetailTex: THREE.CanvasTexture;
  private readonly tireTreadTex: THREE.CanvasTexture;
  public readonly maskSize = 512;
  public readonly evalSize = 64;

  constructor(texGen: TextureGenerator) {
    this.texGen = texGen;
    this.dirtDetailTex = texGen.createDirtDetailTexture();
    this.tireTreadTex = texGen.createTireTreadTexture();
  }

  private createWashShaderMaterial(
    baseParams: THREE.MeshPhysicalMaterialParameters,
    washMaskTex: THREE.CanvasTexture,
    eagleUniform: { value: number }
  ): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial(baseParams);
    mat.customProgramCacheKey = () => 'atomarker-wash-pbr-v4';
    mat.defines = { ...(mat.defines || {}), USE_UV: '' };

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWashMask = { value: washMaskTex };
      shader.uniforms.uDirtDetail = { value: this.dirtDetailTex };
      shader.uniforms.uEagleEye = eagleUniform;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWashUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWashUv = uv;');

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uWashMask;
          uniform sampler2D uDirtDetail;
          uniform float uEagleEye;
          varying vec2 vWashUv;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec4 _wMask = texture2D(uWashMask, vWashUv);
          vec4 _wDet = texture2D(uDirtDetail, vWashUv * 4.5);
          float _wDirt = smoothstep(0.06, 0.86, _wMask.r * (0.76 + 0.36 * _wDet.r));
          float _wFoam = smoothstep(0.05, 0.65, _wMask.g);
          float _wWet = clamp(_wMask.b, 0.0, 1.0);

          vec3 _mudCol = mix(vec3(0.19, 0.14, 0.09), vec3(0.41, 0.33, 0.24), _wDet.r);
          _mudCol *= (0.72 + 0.38 * _wDet.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, _mudCol, _wDirt * 0.94);

          vec3 _foamCol = vec3(0.95, 0.98, 1.0) * (0.86 + 0.14 * _wDet.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, _foamCol, _wFoam * 0.90);

          if (uEagleEye > 0.5 && _wMask.r > 0.20) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.78, 0.05), 0.94);
          }
          if (diffuseColor.a < 0.99) {
            diffuseColor.a = clamp(diffuseColor.a + _wDirt * 0.74 + _wFoam * 0.78, 0.0, 0.98);
          }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uEagleEye > 0.5 && _wMask.r > 0.20) {
            totalEmissiveRadiance += vec3(1.15, 0.72, 0.05) * smoothstep(0.18, 0.40, _wMask.r);
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.95, _wDirt);
          float _wetGloss = clamp(1.0 - _wDirt, 0.0, 1.0) * _wWet;
          roughnessFactor = mix(roughnessFactor, 0.05, _wetGloss * (1.0 - _wFoam));
          roughnessFactor = mix(roughnessFactor, 0.34, _wFoam);`
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat = material.clearcoat * (1.0 - _wDirt * 0.96) * (1.0 - _wFoam * 0.72);
            material.clearcoatRoughness = mix(mix(0.16, 0.03, _wWet), 0.88, _wDirt);
          #endif`
        );
    };

    return mat;
  }

  private assignCarAtlasUVs(washableMeshes: THREE.Mesh[], rootGroup: THREE.Group): number[] {
    rootGroup.updateMatrixWorld(true);
    const box = new THREE.Box3();
    washableMeshes.forEach((m) => {
      const tempGeo = m.geometry.clone();
      tempGeo.applyMatrix4(m.matrixWorld);
      tempGeo.computeBoundingBox();
      if (tempGeo.boundingBox) box.union(tempGeo.boundingBox);
      tempGeo.dispose();
    });

    const min = box.min;
    const max = box.max;
    const size = new THREE.Vector3();
    box.getSize(size);
    size.x = Math.max(size.x, 0.01);
    size.y = Math.max(size.y, 0.01);
    size.z = Math.max(size.z, 0.01);

    const evalCov = document.createElement('canvas');
    evalCov.width = evalCov.height = this.evalSize;
    const covCtx = evalCov.getContext('2d')!;
    covCtx.fillStyle = '#000000';
    covCtx.fillRect(0, 0, this.evalSize, this.evalSize);
    covCtx.fillStyle = '#ffffff';
    covCtx.strokeStyle = '#ffffff';
    covCtx.lineWidth = 1.4;

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const cb = new THREE.Vector3();
    const ab = new THREE.Vector3();

    for (const mesh of washableMeshes) {
      let geo = mesh.geometry;
      if (geo.index) {
        geo = geo.toNonIndexed();
        mesh.geometry = geo;
      }
      const pos = geo.attributes.position;
      const count = pos.count;
      const uvArr = new Float32Array(count * 2);
      const mat = mesh.matrixWorld;

      for (let i = 0; i < count; i += 3) {
        vA.fromBufferAttribute(pos, i).applyMatrix4(mat);
        vB.fromBufferAttribute(pos, i + 1).applyMatrix4(mat);
        vC.fromBufferAttribute(pos, i + 2).applyMatrix4(mat);

        cb.subVectors(vC, vB);
        ab.subVectors(vA, vB);
        cb.cross(ab).normalize();

        const ax = Math.abs(cb.x);
        const ay = Math.abs(cb.y);
        const az = Math.abs(cb.z);

        let region: 'top' | 'bottom' | 'left' | 'right' | 'front' | 'rear' = 'top';
        if (ay >= ax && ay >= az) {
          region = cb.y >= 0.02 ? 'top' : 'bottom';
        } else if (ax >= az) {
          region = cb.x < 0 ? 'left' : 'right';
        } else {
          region = cb.z >= 0 ? 'front' : 'rear';
        }

        const avgY = (vA.y + vB.y + vC.y) / 3;
        const avgX = (vA.x + vB.x + vC.x) / 3;
        const avgZ = (vA.z + vB.z + vC.z) / 3;

        const isInwardTireFace =
          mesh.userData.surfaceType === 'tire' &&
          ((Math.abs(avgX) > 0.2 && cb.x * avgX < -0.1) || (avgZ < -2.0 && cb.z > 0.1));
        const isInwardTrimFace =
          mesh.userData.surfaceType !== 'glass' && Math.abs(avgX) > 0.35 && cb.x * avgX < -0.35;
        const isWheelWellOrUnderside =
          mesh.userData.surfaceType === 'metal' && cb.y < -0.15;
        const isInteriorCabinWall =
          mesh.userData.surfaceType !== 'glass' &&
          mesh.userData.surfaceType !== 'tire' &&
          avgZ > min.z + 0.32 &&
          avgZ < max.z - 0.32 &&
          Math.abs(avgX) < 0.88 &&
          avgY < max.y - 0.14 &&
          Math.abs(cb.y) < 0.48 &&
          ((Math.abs(cb.z) > 0.48 && cb.z * avgZ < 0.0) ||
            (Math.abs(cb.y) < 0.35 && avgY > 1.16 && avgZ > 0.52 && avgZ < 0.82 && cb.z > 0.55));

        const excludeFromWash =
          region === 'bottom' ||
          avgY <= 0.18 ||
          isInwardTireFace ||
          isInwardTrimFace ||
          isWheelWellOrUnderside ||
          isInteriorCabinWall;

        const verts = [vA, vB, vC];
        const triUVs: [number, number][] = [];
        for (let k = 0; k < 3; k++) {
          const v = verts[k];
          const nx = THREE.MathUtils.clamp((v.x - min.x) / size.x, 0, 1);
          const ny = THREE.MathUtils.clamp((v.y - min.y) / size.y, 0, 1);
          const nz = THREE.MathUtils.clamp((v.z - min.z) / size.z, 0, 1);

          let u = 0.985;
          let vv = 0.015;
          if (!excludeFromWash) {
            if (region === 'top') {
              u = 0.02 + nx * 0.46;
              vv = 0.52 + nz * 0.46;
            } else if (region === 'left') {
              u = 0.02 + nz * 0.46;
              vv = 0.02 + ny * 0.46;
            } else if (region === 'right') {
              u = 0.52 + nz * 0.46;
              vv = 0.02 + ny * 0.46;
            } else if (region === 'front') {
              u = 0.52 + nx * 0.22;
              vv = 0.52 + ny * 0.46;
            } else if (region === 'rear') {
              u = 0.76 + nx * 0.22;
              vv = 0.52 + ny * 0.46;
            }
          }

          const idx = (i + k) * 2;
          uvArr[idx] = u;
          uvArr[idx + 1] = vv;
          triUVs.push([u * this.evalSize, (1 - vv) * this.evalSize]);
        }

        if (!excludeFromWash) {
          covCtx.beginPath();
          covCtx.moveTo(triUVs[0][0], triUVs[0][1]);
          covCtx.lineTo(triUVs[1][0], triUVs[1][1]);
          covCtx.lineTo(triUVs[2][0], triUVs[2][1]);
          covCtx.closePath();
          covCtx.fill();
          covCtx.stroke();
        }
      }

      geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      geo.attributes.uv.needsUpdate = true;
      geo.computeVertexNormals();
    }

    const covData = covCtx.getImageData(0, 0, this.evalSize, this.evalSize).data;
    const validPixels: number[] = [];
    for (let i = 0; i < this.evalSize * this.evalSize; i++) {
      if (covData[i * 4] > 128) validPixels.push(i);
    }
    return validPixels;
  }

  private createWheel(
    radius: number,
    width: number,
    rimStyle: RimStyle,
    tireMat: THREE.Material,
    rimMat: THREE.Material,
    brakeMat: THREE.Material,
    caliperMat: THREE.Material,
    isLeft: boolean
  ): WheelAssembly {
    const wheelGroup = new THREE.Group();

    const rIn = radius * 0.64;
    const rOut = radius;
    const hw = width * 0.5;
    // Rounded sporty tire profile
    const tirePts = [
      new THREE.Vector2(rIn, -hw * 0.84),
      new THREE.Vector2(rIn + (rOut - rIn) * 0.45, -hw * 1.03),
      new THREE.Vector2(rOut * 0.96, -hw * 0.94),
      new THREE.Vector2(rOut, -hw * 0.72),
      new THREE.Vector2(rOut, hw * 0.72),
      new THREE.Vector2(rOut * 0.96, hw * 0.94),
      new THREE.Vector2(rIn + (rOut - rIn) * 0.45, hw * 1.03),
      new THREE.Vector2(rIn, hw * 0.84),
    ];
    const tireGeo = new THREE.LatheGeometry(tirePts, 32);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    tireMesh.userData.surfaceType = 'tire' satisfies SurfaceType;
    wheelGroup.add(tireMesh);

    // Open-ended hollow rim barrel (NO solid cylinder end-caps blocking the spokes/brakes!)
    const rimBarrelGeo = new THREE.CylinderGeometry(rIn * 1.01, rIn * 1.01, width * 0.80, 28, 1, true);
    rimBarrelGeo.rotateZ(Math.PI / 2);
    const rimBarrel = new THREE.Mesh(rimBarrelGeo, rimMat);
    wheelGroup.add(rimBarrel);

    // Outer polished lip ring
    const lipDir = isLeft ? -1 : 1;
    const lipGeo = new THREE.TorusGeometry(rIn * 0.98, 0.022, 10, 28);
    lipGeo.rotateY(Math.PI / 2);
    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = lipDir * (hw * 0.78);
    wheelGroup.add(lip);

    // Recessed inner dark drum + ventilated brake rotor + red caliper
    const innerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(rIn * 0.88, rIn * 0.88, width * 0.34, 24).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75, metalness: 0.3 })
    );
    innerDrum.position.x = -lipDir * (hw * 0.28);
    wheelGroup.add(innerDrum);

    const rotorGeo = new THREE.CylinderGeometry(rIn * 0.74, rIn * 0.74, 0.028, 24);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, brakeMat);
    rotor.position.x = lipDir * (hw * 0.12);
    wheelGroup.add(rotor);

    const caliperGeo = new THREE.BoxGeometry(0.055, rIn * 0.34, rIn * 0.24);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(lipDir * (hw * 0.16), rIn * 0.36, -rIn * 0.24);
    wheelGroup.add(caliper);

    const spokeGroup = new THREE.Group();
    const xOffset = lipDir * (hw * 0.64);
    const spokeCount = rimStyle === 'turbo_mesh' ? 10 : rimStyle === 'forged_gold' ? 7 : 5;
    const spokeThickness = rimStyle === 'standard' ? 0.048 : 0.026;

    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      const spokeGeo = new THREE.BoxGeometry(0.028, rIn * 0.90, spokeThickness);
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.set(xOffset, Math.cos(ang) * (rIn * 0.48), Math.sin(ang) * (rIn * 0.48));
      spoke.rotation.x = ang;
      spokeGroup.add(spoke);
    }

    const capGeo = new THREE.CylinderGeometry(rIn * 0.22, rIn * 0.25, 0.045, 16);
    capGeo.rotateZ(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, rimMat);
    cap.position.set(xOffset, 0, 0);
    spokeGroup.add(cap);

    wheelGroup.add(spokeGroup);
    return { wheelGroup, tireMesh, rimBarrel, spokeGroup, cap };
  }

  private buildProfileExtrude(
    opts: {
      zRear: number;
      zFront: number;
      yBottom: number;
      arches: ArchSpec[];
      upperSpline: [number, number][];
    },
    width: number,
    bevelSize = 0.055,
    contour?: ContourOptions
  ): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(opts.zRear, opts.yBottom);

    const sortedArches = [...opts.arches].sort((a, b) => a.z - b.z);
    for (const a of sortedArches) {
      shape.lineTo(a.z - a.r, opts.yBottom);
      shape.absarc(a.z, a.y, a.r, Math.PI, 0, true);
      shape.lineTo(a.z + a.r, opts.yBottom);
    }

    shape.lineTo(opts.zFront, opts.yBottom);

    const splinePts = opts.upperSpline.map(([z, y]) => new THREE.Vector2(z, y));
    shape.lineTo(splinePts[0].x, splinePts[0].y);
    if (splinePts.length > 1) {
      shape.splineThru(splinePts.slice(1));
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      steps: 2,
      curveSegments: 20,
      depth: width - bevelSize * 2,
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize: bevelSize * 0.85,
      bevelSegments: 4,
    });
    geo.translate(0, 0, -(width - bevelSize * 2) * 0.5);
    geo.rotateY(-Math.PI / 2);

    if (contour) {
      this.applyAutomotiveContouring(geo, contour);
    } else {
      geo.computeVertexNormals();
    }
    return geo;
  }

  private applyAutomotiveContouring(geo: THREE.BufferGeometry, c: ContourOptions): void {
    const pos = geo.attributes.position;
    const frontStart = c.frontStart ?? c.zFront - 0.55;
    const rearStart = c.rearStart ?? c.zRear + 0.55;
    const noseTaper = c.noseTaper ?? 0.16;
    const tailTaper = c.tailTaper ?? 0.11;
    const beltY = c.beltY ?? 0.88;
    const tumblehome = c.tumblehome ?? 0.14;
    const rockerY = c.rockerY ?? 0.34;
    const crownThresh = c.crownThresholdY ?? 99;
    const crownHeight = c.crownHeight ?? 0.04;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const z = pos.getZ(i);

      // Plan-view rounded nose & tail taper
      if (z > frontStart && c.zFront > frontStart) {
        const t = THREE.MathUtils.clamp((z - frontStart) / (c.zFront - frontStart), 0, 1);
        x *= 1 - noseTaper * t * t;
      } else if (z < rearStart && c.zRear < rearStart) {
        const t = THREE.MathUtils.clamp((rearStart - z) / (rearStart - c.zRear), 0, 1);
        x *= 1 - tailTaper * t * t;
      }

      // Rocker sill tuck + upper body tumblehome
      if (y < rockerY) {
        const t = THREE.MathUtils.clamp((rockerY - y) / 0.18, 0, 1);
        x *= 1 - 0.065 * t;
      } else if (y > beltY) {
        const t = THREE.MathUtils.clamp((y - beltY) / 0.65, 0, 1);
        x *= 1 - tumblehome * t;
      }

      // Gentle cambered roof/hood dome
      if (y > crownThresh) {
        const nx = THREE.MathUtils.clamp(Math.abs(x) / c.halfW, 0, 1);
        y += crownHeight * (1 - nx * nx);
      }

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  private createCurvedGlass(width: number, height: number, bowDepth = 0.07): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(width, height, 10, 4);
    const pos = geo.attributes.position;
    const hw = Math.max(width * 0.5, 0.01);
    const hh = Math.max(height * 0.5, 0.01);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / hw;
      const ny = y / hh;
      const bow = bowDepth * (1 - nx * nx) * (1 - 0.25 * ny * ny);
      pos.setZ(i, bow);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private createWindowPane(profilePoints: [number, number][], outwardRight = false): THREE.BufferGeometry {
    const pts = outwardRight ? [...profilePoints].reverse() : profilePoints;
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 12);
    geo.rotateY(-Math.PI / 2);
    return geo;
  }

  private addCurvedPillar(
    p1: [number, number, number],
    pMid: [number, number, number],
    p2: [number, number, number],
    radius: number,
    mat: THREE.Material,
    addWashable: (m: THREE.Mesh, s?: SurfaceType) => THREE.Mesh
  ): void {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(...p1),
      new THREE.Vector3(...pMid),
      new THREE.Vector3(...p2),
    ]);
    const geo = new THREE.TubeGeometry(curve, 10, radius, 8, false);
    addWashable(new THREE.Mesh(geo, mat), 'metal');
  }

  private addWheelWellLiner(
    root: THREE.Group,
    wx: number,
    wy: number,
    wz: number,
    archRadius: number,
    width: number,
    isLeft: boolean
  ): void {
    const linerMat = new THREE.MeshStandardMaterial({
      color: 0x090d14,
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const archGeo = new THREE.CylinderGeometry(archRadius, archRadius, width, 18, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    const drum = new THREE.Mesh(archGeo, linerMat);
    drum.position.set(wx + (isLeft ? 0.08 : -0.08), wy, wz);
    root.add(drum);

    const backPlate = new THREE.Mesh(new THREE.CircleGeometry(archRadius, 18), linerMat);
    backPlate.rotation.y = isLeft ? -Math.PI / 2 : Math.PI / 2;
    backPlate.position.set(wx + (isLeft ? 0.22 : -0.22), wy, wz);
    root.add(backPlate);
  }

  private buildInteriorAndDriver(opts: {
    floorY: number;
    cockpitW: number;
    seatX: number;
    frontZ: number;
    rearBulkhZ: number;
    dashZ: number;
    hasRearBench: boolean;
    rearZ?: number;
    hasBulkhead?: boolean;
    bulkheadZ?: number;
    seatColor: number;
    accentColor: number;
    driverShirtColor: number;
    driverCapColor: number;
  }): THREE.Group {
    const g = new THREE.Group();
    const y0 = opts.floorY;

    const carpetMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.92, metalness: 0.04 });
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x222b3a, roughness: 0.65, metalness: 0.14 });
    const seatMat = new THREE.MeshStandardMaterial({ color: opts.seatColor, roughness: 0.56, metalness: 0.08 });
    const accentMat = new THREE.MeshStandardMaterial({ color: opts.accentColor, roughness: 0.45, metalness: 0.18 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.35 });
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const shirtMat = new THREE.MeshStandardMaterial({ color: opts.driverShirtColor, roughness: 0.78, metalness: 0.05 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x271c16, roughness: 0.85 });
    const capMat = new THREE.MeshStandardMaterial({ color: opts.driverCapColor, roughness: 0.65 });

    // Full cockpit floor tub & inner door cards (so interior walls look upholstered)
    const tubLen = Math.max(1.2, opts.dashZ - opts.rearBulkhZ + 0.18);
    const tubCenterZ = (opts.dashZ + opts.rearBulkhZ) * 0.5;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(opts.cockpitW, 0.05, tubLen), carpetMat);
    floor.position.set(0, y0, tubCenterZ);
    g.add(floor);

    for (const side of [-1, 1]) {
      const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, tubLen * 0.94), dashMat);
      doorCard.position.set(side * (opts.cockpitW * 0.5 - 0.025), y0 + 0.26, tubCenterZ);
      g.add(doorCard);
      const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.48), seatMat);
      armrest.position.set(side * (opts.cockpitW * 0.5 - 0.05), y0 + 0.30, opts.frontZ + 0.06);
      g.add(armrest);
    }

    // Center console tunnel + gear shifter
    const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, Math.max(0.85, opts.dashZ - opts.frontZ + 0.35)), dashMat);
    consoleMesh.position.set(0, y0 + 0.12, (opts.frontZ + opts.dashZ) * 0.5 - 0.05);
    g.add(consoleMesh);

    const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.15, 8), wheelMat);
    shifter.position.set(0, y0 + 0.27, opts.frontZ + 0.26);
    shifter.rotation.x = 0.18;
    g.add(shifter);
    const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), accentMat);
    shiftKnob.position.set(0, y0 + 0.34, opts.frontZ + 0.28);
    g.add(shiftKnob);

    // Sculpted Dashboard + Instrument Cluster + Central Screen
    const dash = new THREE.Mesh(new THREE.BoxGeometry(opts.cockpitW * 0.96, 0.25, 0.34), dashMat);
    dash.position.set(0, y0 + 0.34, opts.dashZ);
    g.add(dash);

    const dashCowling = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.24), dashMat);
    dashCowling.position.set(opts.seatX, y0 + 0.48, opts.dashZ - 0.03);
    g.add(dashCowling);

    const clusterScreen = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.10, 0.025), screenMat);
    clusterScreen.position.set(opts.seatX, y0 + 0.46, opts.dashZ - 0.145);
    g.add(clusterScreen);

    const navScreen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.025), screenMat);
    navScreen.position.set(0, y0 + 0.46, opts.dashZ - 0.14);
    g.add(navScreen);

    // Steering Column & 3-Spoke Steering Wheel (in front of driver at x = +opts.seatX)
    const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.30, 10), wheelMat);
    steerCol.rotation.x = Math.PI / 2 - 0.38;
    steerCol.position.set(opts.seatX, y0 + 0.42, opts.dashZ - 0.17);
    g.add(steerCol);

    const steerGroup = new THREE.Group();
    steerGroup.position.set(opts.seatX, y0 + 0.48, opts.dashZ - 0.29);
    steerGroup.rotation.x = -0.38;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 10, 24), wheelMat);
    steerGroup.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), accentMat);
    hub.rotation.x = Math.PI / 2;
    steerGroup.add(hub);

    for (const ang of [0, 2.2, -2.2]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.135, 0.018), accentMat);
      sp.position.set(Math.sin(ang) * 0.068, -Math.cos(ang) * 0.068, 0);
      sp.rotation.z = ang;
      steerGroup.add(sp);
    }
    g.add(steerGroup);

    // Contoured Front Bucket Seats
    for (const sx of [-opts.seatX, opts.seatX]) {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.45), seatMat);
      cushion.position.set(sx, y0 + 0.09, opts.frontZ);
      g.add(cushion);

      for (const bs of [-0.18, 0.18]) {
        const thighBolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.42), accentMat);
        thighBolster.position.set(sx + bs, y0 + 0.12, opts.frontZ);
        g.add(thighBolster);
      }

      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.46, 0.11), seatMat);
      backrest.position.set(sx, y0 + 0.34, opts.frontZ - 0.18);
      backrest.rotation.x = -0.18;
      g.add(backrest);

      const shoulderTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.118), accentMat);
      shoulderTrim.position.set(sx, y0 + 0.35, opts.frontZ - 0.18);
      shoulderTrim.rotation.x = -0.18;
      g.add(shoulderTrim);

      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.09), accentMat);
      headrest.position.set(sx, y0 + 0.61, opts.frontZ - 0.24);
      headrest.rotation.x = -0.1;
      g.add(headrest);
    }

    // Rear Bench Seat
    if (opts.hasRearBench && opts.rearZ !== undefined) {
      const rCushion = new THREE.Mesh(new THREE.BoxGeometry(opts.cockpitW * 0.88, 0.11, 0.42), seatMat);
      rCushion.position.set(0, y0 + 0.09, opts.rearZ);
      g.add(rCushion);

      const rBack = new THREE.Mesh(new THREE.BoxGeometry(opts.cockpitW * 0.86, 0.42, 0.10), seatMat);
      rBack.position.set(0, y0 + 0.32, opts.rearZ - 0.18);
      rBack.rotation.x = -0.15;
      g.add(rBack);

      for (const rx of [-opts.seatX * 0.92, opts.seatX * 0.92]) {
        const rHead = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.08), accentMat);
        rHead.position.set(rx, y0 + 0.56, opts.rearZ - 0.22);
        g.add(rHead);
      }
    }

    // Cargo Bulkhead Divider (for Van)
    if (opts.hasBulkhead && opts.bulkheadZ !== undefined) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(opts.cockpitW * 0.95, 1.02, 0.06), dashMat);
      wall.position.set(0, y0 + 0.52, opts.bulkheadZ);
      g.add(wall);
    }

    // Full 3D Seated Driver (sitting comfortably inside the hollow cockpit)
    const dx = opts.seatX;
    const thighs = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.34), pantsMat);
    thighs.position.set(dx, y0 + 0.18, opts.frontZ + 0.08);
    g.add(thighs);

    for (const lx of [-0.08, 0.08]) {
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.10), pantsMat);
      shin.position.set(dx + lx, y0 + 0.12, opts.frontZ + 0.26);
      shin.rotation.x = -0.35;
      g.add(shin);
    }

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.18), shirtMat);
    torso.position.set(dx, y0 + 0.39, opts.frontZ - 0.07);
    torso.rotation.x = -0.15;
    g.add(torso);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.09, 10), skinMat);
    neck.position.set(dx, y0 + 0.58, opts.frontZ - 0.08);
    g.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), skinMat);
    head.position.set(dx, y0 + 0.67, opts.frontZ - 0.06);
    g.add(head);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairBack.position.set(dx, y0 + 0.675, opts.frontZ - 0.075);
    hairBack.rotation.x = -0.25;
    g.add(hairBack);

    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.114, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
    capDome.position.set(dx, y0 + 0.68, opts.frontZ - 0.06);
    g.add(capDome);

    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.11), capMat);
    capBrim.position.set(dx, y0 + 0.71, opts.frontZ + 0.06);
    g.add(capBrim);

    // Arms reaching smoothly from shoulders to grip the steering wheel
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(dx + side * 0.17, y0 + 0.51, opts.frontZ - 0.04);
      const grip = new THREE.Vector3(dx + side * 0.135, y0 + 0.49, opts.dashZ - 0.29);
      const mid = new THREE.Vector3().addVectors(shoulder, grip).multiplyScalar(0.5);
      mid.y -= 0.05;
      const armCurve = new THREE.CatmullRomCurve3([shoulder, mid, grip]);
      const armMesh = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 6, 0.042, 8, false), shirtMat);
      g.add(armMesh);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skinMat);
      hand.position.copy(grip);
      g.add(hand);
    }

    return g;
  }

  public buildVehicle(
    typeId: CarTypeId,
    paintHex: string,
    decalStyle: DecalStyle,
    rimStyle: RimStyle,
    weatherState: WeatherState,
    heavyClayMud = false
  ): CarData {
    const root = new THREE.Group();
    const eagleUniform = { value: 0 };

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = maskCanvas.height = this.maskSize;
    const maskCtx = maskCanvas.getContext('2d')!;

    const evalCanvas = document.createElement('canvas');
    evalCanvas.width = evalCanvas.height = this.evalSize;
    const evalCtx = evalCanvas.getContext('2d')!;

    const maskTex = new THREE.CanvasTexture(maskCanvas);
    maskTex.anisotropy = this.texGen.aniso;
    maskTex.minFilter = THREE.LinearFilter;
    maskTex.magFilter = THREE.LinearFilter;

    const liveryTex = this.texGen.createCarLiveryTexture(paintHex, decalStyle);

    const paintMat = this.createWashShaderMaterial(
      {
        color: 0xffffff,
        map: liveryTex,
        metalness: 0.72,
        roughness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.4,
      },
      maskTex,
      eagleUniform
    );

    const glassBaseTex = new THREE.DataTexture(new Uint8Array([175, 215, 240, 255]), 1, 1);
    glassBaseTex.needsUpdate = true;
    const glassMat = this.createWashShaderMaterial(
      {
        color: 0xffffff,
        map: glassBaseTex,
        metalness: 0.14,
        roughness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 1.7,
      },
      maskTex,
      eagleUniform
    );

    const trimBaseTex = new THREE.DataTexture(new Uint8Array([28, 32, 38, 255]), 1, 1);
    trimBaseTex.needsUpdate = true;
    const trimMat = this.createWashShaderMaterial(
      {
        color: 0xffffff,
        map: trimBaseTex,
        metalness: 0.35,
        roughness: 0.48,
        clearcoat: 0.45,
      },
      maskTex,
      eagleUniform
    );

    const tireMat = this.createWashShaderMaterial(
      {
        color: 0xffffff,
        map: trimBaseTex,
        bumpMap: this.tireTreadTex,
        bumpScale: 0.03,
        metalness: 0.05,
        roughness: 0.78,
        clearcoat: 0.15,
      },
      maskTex,
      eagleUniform
    );

    const rimColor =
      rimStyle === 'forged_gold' ? '#d4a644' : rimStyle === 'turbo_mesh' ? '#cbd5e1' : '#a8b6c8';
    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(rimColor),
      metalness: 0.92,
      roughness: rimStyle === 'forged_gold' ? 0.16 : 0.20,
      side: THREE.DoubleSide,
      envMapIntensity: 1.45,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.10,
      envMapIntensity: 1.5,
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.5,
      roughness: 0.1,
    });
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.2,
      roughness: 0.15,
    });
    const brakeMat = new THREE.MeshStandardMaterial({ color: 0x738294, metalness: 0.85, roughness: 0.32 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.35, roughness: 0.28 });
    let sirenRedMatRef: THREE.MeshStandardMaterial | null = null;
    let sirenBlueMatRef: THREE.MeshStandardMaterial | null = null;

    const washableMeshes: THREE.Mesh[] = [];
    const wheelMeshes: WheelAssembly[] = [];
    let carName = 'APEX GT (Спорт-купе)';
    let baseReward = 150;
    let plateCode = 'GT-777';
    let dimensions = { halfW: 1.04, halfL: 2.32 };

    const addWashable = (mesh: THREE.Mesh, surfaceType: SurfaceType = 'metal'): THREE.Mesh => {
      mesh.castShadow = surfaceType !== 'glass';
      mesh.receiveShadow = true;
      if (surfaceType === 'glass') mesh.renderOrder = 3;
      mesh.userData.surfaceType = surfaceType;
      root.add(mesh);
      washableMeshes.push(mesh);
      return mesh;
    };

    let wheelPositions: [number, number, number, boolean][] = [];
    let wheelRadius = 0.36;
    let wheelWidth = 0.26;
    let archRadius = 0.43;

    if (typeId === 'coupe') {
      carName = 'APEX GT (Спорт-купе)';
      baseReward = 150;
      plateCode = 'GT-777';
      dimensions = { halfW: 1.04, halfL: 2.32 };
      wheelRadius = 0.35;
      wheelWidth = 0.26;
      archRadius = 0.42;

      // 1. Sculpted Front Hood & Fenders (z = +0.58 .. +2.26)
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.58,
          zFront: 2.26,
          yBottom: 0.23,
          arches: [{ z: 1.38, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.26, 0.32],
            [2.24, 0.56],
            [2.02, 0.72],
            [1.38, 0.84],
            [0.58, 0.88],
          ],
        },
        1.88,
        0.055,
        {
          halfW: 0.94,
          zFront: 2.26,
          zRear: 0.58,
          frontStart: 1.65,
          rearStart: 0.58,
          noseTaper: 0.17,
          tailTaper: 0,
          beltY: 0.68,
          tumblehome: 0.08,
          crownThresholdY: 0.68,
          crownHeight: 0.04,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Sculpted Rear Haunches & Trunk Deck (z = -2.24 .. -0.94)
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.24,
          zFront: -0.94,
          yBottom: 0.24,
          arches: [{ z: -1.36, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-0.94, 0.90],
            [-1.45, 0.90],
            [-2.14, 0.86],
            [-2.24, 0.58],
            [-2.22, 0.32],
          ],
        },
        1.88,
        0.055,
        {
          halfW: 0.94,
          zFront: -0.94,
          zRear: -2.24,
          frontStart: -0.94,
          rearStart: -1.75,
          noseTaper: 0,
          tailTaper: 0.14,
          beltY: 0.72,
          tumblehome: 0.08,
          crownThresholdY: 0.78,
          crownHeight: 0.035,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Left & Right Hollow-Cockpit Door Flanks (leaving center cabin 100% open!)
      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -1.00,
            zFront: 0.64,
            yBottom: 0.24,
            arches: [],
            upperSpline: [
              [0.64, 0.86],
              [-0.15, 0.87],
              [-1.00, 0.88],
            ],
          },
          0.32,
          0.045,
          { halfW: 0.16, zFront: 0.64, zRear: -1.00, noseTaper: 0, tailTaper: 0, beltY: 0.68, tumblehome: 0.12 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, paintMat);
        doorMesh.position.x = side * 0.78;
        addWashable(doorMesh, 'metal');

        // Curved Pillars framing open greenhouse
        this.addCurvedPillar([side * 0.76, 0.85, 0.74], [side * 0.71, 1.12, 0.50], [side * 0.67, 1.29, 0.28], 0.036, paintMat, addWashable);
        this.addCurvedPillar([side * 0.76, 0.87, -1.16], [side * 0.71, 1.12, -0.88], [side * 0.67, 1.29, -0.60], 0.042, paintMat, addWashable);

        // Flush side glass pane
        const sideWinGeo = this.createWindowPane(
          [
            [-1.12, 0.87], [0.72, 0.86], [0.28, 1.27], [-0.58, 1.27],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.71, 0, 0);
        addWashable(sideWin, 'glass');

        // Sculpted aerodynamic side mirror
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 8), trimMat);
        stalk.rotation.z = -side * 1.1;
        stalk.position.set(side * 0.90, 0.90, 0.48);
        root.add(stalk);
        const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), paintMat);
        mirrorCap.scale.set(1.25, 0.72, 0.95);
        mirrorCap.position.set(side * 0.99, 0.93, 0.46);
        addWashable(mirrorCap, 'metal');

        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 1.75), trimMat);
        skirt.position.set(side * 0.92, 0.23, -0.18);
        addWashable(skirt, 'metal');
      }

      // 4. Curved Roof Panel
      const roofGeo = this.buildProfileExtrude(
        {
          zRear: -0.64,
          zFront: 0.30,
          yBottom: 1.26,
          arches: [],
          upperSpline: [
            [0.30, 1.28],
            [-0.15, 1.33],
            [-0.64, 1.29],
          ],
        },
        1.42,
        0.035,
        { halfW: 0.71, zFront: 0.30, zRear: -0.64, noseTaper: 0.08, tailTaper: 0.06, crownThresholdY: 1.25, crownHeight: 0.045 }
      );
      addWashable(new THREE.Mesh(roofGeo, paintMat), 'metal');

      // 5. Panoramic Curved Front & Rear Glass
      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.36, 0.68, 0.06), glassMat);
      frontGlass.position.set(0, 1.08, 0.54);
      frontGlass.rotation.x = -0.82;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.34, 0.72, 0.06), glassMat);
      rearGlass.position.set(0, 1.10, -0.88);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.88;
      addWashable(rearGlass, 'glass');

      // 6. Full Hollow Interior Cockpit + Seated Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.32,
          cockpitW: 1.26,
          seatX: 0.33,
          frontZ: -0.22,
          rearBulkhZ: -0.92,
          dashZ: 0.46,
          hasRearBench: true,
          rearZ: -0.74,
          seatColor: 0x2d3748,
          accentColor: 0x64748b,
          driverShirtColor: 0x0284c7,
          driverCapColor: 0x0f172a,
        })
      );

      // 7. Curved Aero Splitter, Diffuser, Wing & Wraparound Lights
      const splitter = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.02, 0.06, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9), trimMat);
      splitter.scale.set(1.0, 1.0, 0.36);
      splitter.position.set(0, 0.21, 2.02);
      addWashable(splitter, 'metal');

      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.14, 0.18), trimMat);
      diffuser.position.set(0, 0.27, -2.18);
      addWashable(diffuser, 'metal');

      const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.045, 0.24), trimMat);
      wingBlade.position.set(0, 1.06, -2.02);
      wingBlade.rotation.x = 0.12;
      addWashable(wingBlade, 'metal');
      for (const sx of [-0.48, 0.48]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.20, 0.14), trimMat);
        pylon.position.set(sx, 0.95, -1.98);
        addWashable(pylon, 'metal');
      }

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 0.08), trimMat);
      grille.position.set(0, 0.41, 2.22);
      root.add(grille);

      for (const sx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.10), headlightMat);
        hl.position.set(sx, 0.58, 2.12);
        hl.rotation.y = sx > 0 ? 0.18 : -0.18;
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.09, 0.08), taillightMat);
        tl.position.set(sx, 0.72, -2.20);
        tl.rotation.y = sx > 0 ? -0.14 : 0.14;
        root.add(tl);
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 12), chromeMat);
        exh.rotation.x = Math.PI / 2;
        exh.position.set(sx * 0.72, 0.25, -2.23);
        root.add(exh);
      }

      wheelPositions = [
        [-0.88, wheelRadius, 1.38, true],
        [0.88, wheelRadius, 1.38, false],
        [-0.88, wheelRadius, -1.36, true],
        [0.88, wheelRadius, -1.36, false],
      ];
    } else if (typeId === 'suv') {
      carName = 'TITAN 4x4 (Внедорожник)';
      baseReward = 195;
      plateCode = '4X4-90';
      dimensions = { halfW: 1.12, halfL: 2.45 };
      wheelRadius = 0.44;
      wheelWidth = 0.30;
      archRadius = 0.52;

      // 1. Sculpted SUV Hood & Front Fenders
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.72,
          zFront: 2.30,
          yBottom: 0.36,
          arches: [{ z: 1.42, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.30, 0.44],
            [2.28, 0.88],
            [2.16, 1.08],
            [1.42, 1.13],
            [0.72, 1.14],
          ],
        },
        1.98,
        0.06,
        {
          halfW: 0.99,
          zFront: 2.30,
          zRear: 0.72,
          frontStart: 1.80,
          rearStart: 0.72,
          noseTaper: 0.12,
          tailTaper: 0,
          beltY: 0.95,
          tumblehome: 0.06,
          crownThresholdY: 1.0,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Sculpted Rear Quarter & Tailgate Base (behind rear bench)
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.28,
          zFront: -1.48,
          yBottom: 0.36,
          arches: [{ z: -1.42, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-1.48, 1.14],
            [-1.88, 1.15],
            [-2.24, 1.14],
            [-2.28, 0.78],
            [-2.26, 0.44],
          ],
        },
        1.98,
        0.06,
        {
          halfW: 0.99,
          zFront: -1.48,
          zRear: -2.28,
          frontStart: -1.48,
          rearStart: -1.88,
          noseTaper: 0,
          tailTaper: 0.09,
          beltY: 0.95,
          tumblehome: 0.05,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Left & Right Hollow-Cockpit Side Walls + Pillars + Panoramic Side Windows
      for (const side of [-1, 1]) {
        const sideGeo = this.buildProfileExtrude(
          {
            zRear: -1.52,
            zFront: 0.78,
            yBottom: 0.36,
            arches: [],
            upperSpline: [
              [0.78, 1.13],
              [-0.35, 1.14],
              [-1.52, 1.14],
            ],
          },
          0.34,
          0.05,
          { halfW: 0.17, zFront: 0.78, zRear: -1.52, noseTaper: 0, tailTaper: 0, beltY: 0.92, tumblehome: 0.08 }
        );
        const sideMesh = new THREE.Mesh(sideGeo, paintMat);
        sideMesh.position.x = side * 0.82;
        addWashable(sideMesh, 'metal');

        this.addCurvedPillar([side * 0.86, 1.12, 0.96], [side * 0.83, 1.44, 0.75], [side * 0.79, 1.74, 0.52], 0.045, paintMat, addWashable);
        this.addCurvedPillar([side * 0.86, 1.12, -0.42], [side * 0.83, 1.44, -0.42], [side * 0.79, 1.74, -0.42], 0.045, trimMat, addWashable);
        this.addCurvedPillar([side * 0.86, 1.14, -2.10], [side * 0.83, 1.45, -2.02], [side * 0.79, 1.74, -1.94], 0.055, paintMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-2.02, 1.14], [0.92, 1.13], [0.52, 1.72], [-1.92, 1.72],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.82, 0, 0);
        addWashable(sideWin, 'glass');

        const step = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.07, 1.78), trimMat);
        step.position.set(side * 1.02, 0.34, 0);
        addWashable(step, 'metal');

        const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.13), trimMat);
        mirrorCap.position.set(side * 1.03, 1.24, 0.62);
        addWashable(mirrorCap, 'metal');

        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 2.24), trimMat);
        rail.position.set(side * 0.64, 1.82, -0.72);
        addWashable(rail, 'metal');
      }

      // 4. Curved SUV Roof
      const suvRoofGeo = this.buildProfileExtrude(
        {
          zRear: -1.96,
          zFront: 0.56,
          yBottom: 1.71,
          arches: [],
          upperSpline: [
            [0.56, 1.74],
            [-0.70, 1.78],
            [-1.96, 1.75],
          ],
        },
        1.68,
        0.045,
        { halfW: 0.84, zFront: 0.56, zRear: -1.96, noseTaper: 0.06, tailTaper: 0.05, crownThresholdY: 1.70, crownHeight: 0.045 }
      );
      addWashable(new THREE.Mesh(suvRoofGeo, paintMat), 'metal');

      // 5. Curved Front & Rear Glass
      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.56, 0.74, 0.06), glassMat);
      frontGlass.position.set(0, 1.43, 0.74);
      frontGlass.rotation.x = -0.62;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.54, 0.60, 0.05), glassMat);
      rearGlass.position.set(0, 1.45, -2.02);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.25;
      addWashable(rearGlass, 'glass');

      // 6. Hollow SUV Cockpit + Driver + Rear Bench
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.56,
          cockpitW: 1.38,
          seatX: 0.38,
          frontZ: 0.00,
          rearBulkhZ: -1.55,
          dashZ: 0.68,
          hasRearBench: true,
          rearZ: -1.02,
          seatColor: 0x3b485e,
          accentColor: 0x64748b,
          driverShirtColor: 0xd97706,
          driverCapColor: 0x1e293b,
        })
      );

      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 0.24), trimMat);
      fBumper.position.set(0, 0.48, 2.28);
      addWashable(fBumper, 'metal');
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 0.22), trimMat);
      rBumper.position.set(0, 0.48, -2.28);
      addWashable(rBumper, 'metal');

      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.10), headlightMat);
      ledBar.position.set(0, 1.84, 0.42);
      root.add(ledBar);

      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 24), tireMat);
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, 0.94, -2.32);
      addWashable(spare, 'tire');

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.30, 0.08), trimMat);
      grille.position.set(0, 0.86, 2.28);
      root.add(grille);

      for (const sx of [-0.74, 0.74]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
        hl.position.set(sx, 0.86, 2.26);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.08), taillightMat);
        tl.position.set(sx, 0.90, -2.29);
        root.add(tl);
      }

      wheelPositions = [
        [-0.94, wheelRadius, 1.42, true],
        [0.94, wheelRadius, 1.42, false],
        [-0.94, wheelRadius, -1.42, true],
        [0.94, wheelRadius, -1.42, false],
      ];
    } else if (typeId === 'van') {
      carName = 'CARGO PRO (Фургон)';
      baseReward = 230;
      plateCode = 'PRO-24';
      dimensions = { halfW: 1.10, halfL: 2.68 };
      wheelRadius = 0.38;
      wheelWidth = 0.26;
      archRadius = 0.46;

      // 1. Sleek Aerodynamic Van Nose & Front Wheel Arches (z = +1.84 .. +2.54)
      const frontNoseGeo = this.buildProfileExtrude(
        {
          zRear: 1.84,
          zFront: 2.54,
          yBottom: 0.33,
          arches: [],
          upperSpline: [
            [2.54, 0.46],
            [2.52, 0.86],
            [2.34, 1.18],
            [1.84, 1.20],
          ],
        },
        1.96,
        0.055,
        {
          halfW: 0.98,
          zFront: 2.54,
          zRear: 1.84,
          frontStart: 2.05,
          rearStart: 1.84,
          noseTaper: 0.14,
          tailTaper: 0,
          beltY: 0.90,
          tumblehome: 0.06,
        }
      );
      addWashable(new THREE.Mesh(frontNoseGeo, paintMat), 'metal');

      // 2. Rear Cargo Body with Curved Roof & Wheel Arch Cutout (z = -2.52 .. +0.68)
      const cargoGeo = this.buildProfileExtrude(
        {
          zRear: -2.52,
          zFront: 0.68,
          yBottom: 0.33,
          arches: [{ z: -1.58, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [0.68, 2.10],
            [-0.90, 2.13],
            [-2.40, 2.11],
            [-2.52, 1.90],
            [-2.52, 0.50],
          ],
        },
        1.98,
        0.06,
        {
          halfW: 0.99,
          zFront: 0.68,
          zRear: -2.52,
          frontStart: 0.68,
          rearStart: -2.18,
          noseTaper: 0,
          tailTaper: 0.05,
          beltY: 1.30,
          tumblehome: 0.05,
          crownThresholdY: 2.04,
          crownHeight: 0.05,
        }
      );
      addWashable(new THREE.Mesh(cargoGeo, paintMat), 'metal');

      // 3. Left & Right Hollow-Cab Doors (z = +0.62 .. +1.90) with Front Wheel Arches!
      for (const side of [-1, 1]) {
        const cabDoorGeo = this.buildProfileExtrude(
          {
            zRear: 0.62,
            zFront: 1.90,
            yBottom: 0.33,
            arches: [{ z: 1.56, y: wheelRadius, r: archRadius }],
            upperSpline: [
              [1.90, 1.18],
              [1.26, 1.19],
              [0.62, 1.19],
            ],
          },
          0.32,
          0.045,
          { halfW: 0.16, zFront: 1.90, zRear: 0.62, noseTaper: 0, tailTaper: 0, beltY: 0.95, tumblehome: 0.06 }
        );
        const cabDoorMesh = new THREE.Mesh(cabDoorGeo, paintMat);
        cabDoorMesh.position.x = side * 0.82;
        addWashable(cabDoorMesh, 'metal');

        // Curved A-pillars framing the large front windshield
        this.addCurvedPillar([side * 0.90, 1.17, 2.32], [side * 0.88, 1.66, 2.00], [side * 0.84, 2.08, 1.65], 0.05, paintMat, addWashable);

        // Flush trapezoidal side cab window
        const cabWinGeo = this.createWindowPane(
          [
            [0.68, 1.19], [2.26, 1.18], [1.66, 2.02], [0.68, 2.04],
          ],
          side > 0
        );
        const cabWin = new THREE.Mesh(cabWinGeo, glassMat);
        cabWin.position.set(side * 0.88, 0, 0);
        addWashable(cabWin, 'glass');

        const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.20, 4.66), trimMat);
        trimStrip.position.set(side * 0.98, 0.56, -0.04);
        addWashable(trimStrip, 'metal');

        const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.12), trimMat);
        mirrorCap.position.set(side * 1.09, 1.34, 1.64);
        addWashable(mirrorCap, 'metal');
      }

      // 4. Curved Van Cab Roof Cap + Curved Front Windshield
      const cabRoofGeo = this.buildProfileExtrude(
        {
          zRear: 0.64,
          zFront: 1.68,
          yBottom: 2.02,
          arches: [],
          upperSpline: [
            [1.68, 2.06],
            [1.16, 2.11],
            [0.64, 2.10],
          ],
        },
        1.86,
        0.045,
        { halfW: 0.93, zFront: 1.68, zRear: 0.64, noseTaper: 0.08, tailTaper: 0, crownThresholdY: 2.02, crownHeight: 0.05 }
      );
      addWashable(new THREE.Mesh(cabRoofGeo, paintMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.68, 1.08, 0.07), glassMat);
      frontGlass.position.set(0, 1.62, 1.98);
      frontGlass.rotation.x = -0.64;
      addWashable(frontGlass, 'glass');

      // 5. Full Hollow Van Cab Interior + Captain Seats + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.66,
          cockpitW: 1.38,
          seatX: 0.40,
          frontZ: 1.24,
          rearBulkhZ: 0.70,
          dashZ: 1.92,
          hasRearBench: false,
          hasBulkhead: true,
          bulkheadZ: 0.72,
          seatColor: 0x334155,
          accentColor: 0x64748b,
          driverShirtColor: 0x059669,
          driverCapColor: 0xf59e0b,
        })
      );

      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 0.20), trimMat);
      fBumper.position.set(0, 0.44, 2.48);
      addWashable(fBumper, 'metal');
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.28, 0.20), trimMat);
      rBumper.position.set(0, 0.42, -2.50);
      addWashable(rBumper, 'metal');

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.30, 0.08), trimMat);
      grille.position.set(0, 0.84, 2.48);
      root.add(grille);

      for (const sx of [-0.74, 0.74]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.08), headlightMat);
        hl.position.set(sx, 0.86, 2.45);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.08), taillightMat);
        tl.position.set(sx, 0.96, -2.51);
        root.add(tl);
      }

      wheelPositions = [
        [-0.92, wheelRadius, 1.56, true],
        [0.92, wheelRadius, 1.56, false],
        [-0.92, wheelRadius, -1.58, true],
        [0.92, wheelRadius, -1.58, false],
      ];
    } else if (typeId === 'pickup') {
      carName = 'RANGER 4x4 (Пикап)';
      baseReward = 215;
      plateCode = '4X4-TX';
      dimensions = { halfW: 1.12, halfL: 2.50 };
      wheelRadius = 0.43;
      wheelWidth = 0.30;
      archRadius = 0.51;

      // 1. Rugged Hood & Front Fenders (z = 0.72 .. 2.40)
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.72,
          zFront: 2.40,
          yBottom: 0.36,
          arches: [{ z: 1.48, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.40, 0.46],
            [2.38, 0.90],
            [2.24, 1.10],
            [1.48, 1.14],
            [0.72, 1.15],
          ],
        },
        1.98,
        0.06,
        {
          halfW: 0.99,
          zFront: 2.40,
          zRear: 0.72,
          frontStart: 1.85,
          rearStart: 0.72,
          noseTaper: 0.12,
          tailTaper: 0,
          beltY: 0.95,
          tumblehome: 0.06,
          crownThresholdY: 1.02,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Open Rear Pickup Cargo Bed (Left/Right Bed Walls + Tailgate + Ribbed Floor)
      for (const side of [-1, 1]) {
        const bedWallGeo = this.buildProfileExtrude(
          {
            zRear: -2.42,
            zFront: -0.60,
            yBottom: 0.36,
            arches: [{ z: -1.46, y: wheelRadius, r: archRadius }],
            upperSpline: [
              [-0.60, 1.14],
              [-1.46, 1.15],
              [-2.42, 1.13],
            ],
          },
          0.30,
          0.045,
          { halfW: 0.15, zFront: -0.60, zRear: -2.42, noseTaper: 0, tailTaper: 0.05, beltY: 0.96, tumblehome: 0.05 }
        );
        const bedWall = new THREE.Mesh(bedWallGeo, paintMat);
        bedWall.position.x = side * 0.84;
        addWashable(bedWall, 'metal');

        const cabDoorGeo = this.buildProfileExtrude(
          {
            zRear: -0.64,
            zFront: 0.78,
            yBottom: 0.36,
            arches: [],
            upperSpline: [
              [0.78, 1.14],
              [0.06, 1.15],
              [-0.64, 1.14],
            ],
          },
          0.34,
          0.045,
          { halfW: 0.17, zFront: 0.78, zRear: -0.64, noseTaper: 0, tailTaper: 0, beltY: 0.94, tumblehome: 0.07 }
        );
        const cabDoor = new THREE.Mesh(cabDoorGeo, paintMat);
        cabDoor.position.x = side * 0.82;
        addWashable(cabDoor, 'metal');

        this.addCurvedPillar([side * 0.86, 1.13, 0.92], [side * 0.83, 1.44, 0.72], [side * 0.79, 1.72, 0.50], 0.045, paintMat, addWashable);
        this.addCurvedPillar([side * 0.86, 1.13, -0.58], [side * 0.83, 1.44, -0.58], [side * 0.79, 1.72, -0.58], 0.052, paintMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-0.56, 1.14], [0.88, 1.13], [0.50, 1.70], [-0.56, 1.70],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.81, 0, 0);
        addWashable(sideWin, 'glass');

        const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 1.42), trimMat);
        step.position.set(side * 1.01, 0.34, 0.08);
        addWashable(step, 'metal');

        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.12), trimMat);
        mirror.position.set(side * 1.03, 1.24, 0.62);
        addWashable(mirror, 'metal');
      }

      const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.72, 0.16), paintMat);
      tailgate.position.set(0, 0.78, -2.35);
      addWashable(tailgate, 'metal');

      const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.74), trimMat);
      bedFloor.position.set(0, 0.64, -1.48);
      addWashable(bedFloor, 'metal');

      // 3. Pickup Cab Roof + Front & Rear Cab Glass
      const cabRoofGeo = this.buildProfileExtrude(
        {
          zRear: -0.60,
          zFront: 0.54,
          yBottom: 1.69,
          arches: [],
          upperSpline: [
            [0.54, 1.72],
            [-0.03, 1.77],
            [-0.60, 1.73],
          ],
        },
        1.66,
        0.045,
        { halfW: 0.83, zFront: 0.54, zRear: -0.60, noseTaper: 0.06, tailTaper: 0.04, crownThresholdY: 1.69, crownHeight: 0.04 }
      );
      addWashable(new THREE.Mesh(cabRoofGeo, paintMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.54, 0.72, 0.06), glassMat);
      frontGlass.position.set(0, 1.43, 0.73);
      frontGlass.rotation.x = -0.60;
      addWashable(frontGlass, 'glass');

      const cabBackGlass = new THREE.Mesh(this.createCurvedGlass(1.48, 0.52, 0.04), glassMat);
      cabBackGlass.position.set(0, 1.44, -0.59);
      cabBackGlass.rotation.y = Math.PI;
      addWashable(cabBackGlass, 'glass');

      // 4. Pickup Hollow Cab + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.54,
          cockpitW: 1.36,
          seatX: 0.37,
          frontZ: 0.06,
          rearBulkhZ: -0.58,
          dashZ: 0.68,
          hasRearBench: false,
          hasBulkhead: true,
          bulkheadZ: -0.58,
          seatColor: 0x3b485e,
          accentColor: 0x94a3b8,
          driverShirtColor: 0xb91c1c,
          driverCapColor: 0x1e293b,
        })
      );

      // 5. Chrome Rollbar + Off-Road Lightbar + Bullbar Bumper
      const rollPillarGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.72, 12);
      for (const sx of [-0.68, 0.68]) {
        const rp = new THREE.Mesh(rollPillarGeo, chromeMat);
        rp.position.set(sx, 1.48, -0.78);
        root.add(rp);
        const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.76, 10), chromeMat);
        brace.rotation.x = 0.75;
        brace.position.set(sx, 1.42, -1.04);
        root.add(brace);
      }
      const rollTop = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.42, 12), chromeMat);
      rollTop.rotation.z = Math.PI / 2;
      rollTop.position.set(0, 1.84, -0.78);
      root.add(rollTop);
      for (const lx of [-0.42, -0.14, 0.14, 0.42]) {
        const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.08, 12), headlightMat);
        spot.rotation.x = Math.PI / 2;
        spot.position.set(lx, 1.94, -0.74);
        root.add(spot);
      }

      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.28, 0.24), trimMat);
      fBumper.position.set(0, 0.48, 2.38);
      addWashable(fBumper, 'metal');
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.36, 0.08), chromeMat);
      bullbar.position.set(0, 0.74, 2.48);
      root.add(bullbar);
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 0.20), trimMat);
      rBumper.position.set(0, 0.44, -2.44);
      addWashable(rBumper, 'metal');

      for (const sx of [-0.74, 0.74]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
        hl.position.set(sx, 0.88, 2.36);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.32, 0.08), taillightMat);
        tl.position.set(sx, 0.86, -2.42);
        root.add(tl);
      }

      wheelPositions = [
        [-0.94, wheelRadius, 1.48, true],
        [0.94, wheelRadius, 1.48, false],
        [-0.94, wheelRadius, -1.46, true],
        [0.94, wheelRadius, -1.46, false],
      ];
    } else if (typeId === 'muscle') {
      carName = 'STRIKER V8 (Маслкар)';
      baseReward = 185;
      plateCode = 'V8-MUS';
      dimensions = { halfW: 1.08, halfL: 2.38 };
      wheelRadius = 0.36;
      wheelWidth = 0.28;
      archRadius = 0.43;

      // 1. Long Muscular V8 Hood + Flared Arches (z = 0.46 .. 2.34)
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.46,
          zFront: 2.34,
          yBottom: 0.24,
          arches: [{ z: 1.44, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.34, 0.36],
            [2.32, 0.70],
            [2.10, 0.84],
            [1.44, 0.88],
            [0.46, 0.90],
          ],
        },
        1.94,
        0.055,
        {
          halfW: 0.97,
          zFront: 2.34,
          zRear: 0.46,
          frontStart: 1.75,
          rearStart: 0.46,
          noseTaper: 0.10,
          tailTaper: 0,
          beltY: 0.72,
          tumblehome: 0.07,
          crownThresholdY: 0.75,
          crownHeight: 0.035,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Muscular Rear Haunches & Fastback Tail (z = -2.28 .. -0.92)
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.28,
          zFront: -0.92,
          yBottom: 0.24,
          arches: [{ z: -1.38, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-0.92, 0.92],
            [-1.45, 0.94],
            [-2.20, 0.88],
            [-2.28, 0.56],
            [-2.26, 0.32],
          ],
        },
        1.96,
        0.055,
        {
          halfW: 0.98,
          zFront: -0.92,
          zRear: -2.28,
          frontStart: -0.92,
          rearStart: -1.80,
          noseTaper: 0,
          tailTaper: 0.11,
          beltY: 0.74,
          tumblehome: 0.08,
          crownThresholdY: 0.80,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Doors, Pillars, Side Glass & Mirrors
      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -0.98,
            zFront: 0.52,
            yBottom: 0.24,
            arches: [],
            upperSpline: [
              [0.52, 0.89],
              [-0.22, 0.90],
              [-0.98, 0.92],
            ],
          },
          0.32,
          0.045,
          { halfW: 0.16, zFront: 0.52, zRear: -0.98, noseTaper: 0, tailTaper: 0, beltY: 0.72, tumblehome: 0.10 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, paintMat);
        doorMesh.position.x = side * 0.81;
        addWashable(doorMesh, 'metal');

        this.addCurvedPillar([side * 0.80, 0.88, 0.66], [side * 0.75, 1.14, 0.42], [side * 0.70, 1.32, 0.20], 0.038, paintMat, addWashable);
        this.addCurvedPillar([side * 0.80, 0.90, -1.16], [side * 0.75, 1.14, -0.88], [side * 0.70, 1.32, -0.62], 0.048, paintMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-1.12, 0.90], [0.64, 0.88], [0.22, 1.30], [-0.62, 1.30],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.75, 0, 0);
        addWashable(sideWin, 'glass');

        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.11), paintMat);
        mirror.position.set(side * 0.98, 0.95, 0.42);
        addWashable(mirror, 'metal');
      }

      // 4. Muscle Roof + Curved Glass + Fastback Rear Louvers
      const roofGeo = this.buildProfileExtrude(
        {
          zRear: -0.66,
          zFront: 0.24,
          yBottom: 1.29,
          arches: [],
          upperSpline: [
            [0.24, 1.31],
            [-0.21, 1.36],
            [-0.66, 1.32],
          ],
        },
        1.48,
        0.035,
        { halfW: 0.74, zFront: 0.24, zRear: -0.66, noseTaper: 0.06, tailTaper: 0.05, crownThresholdY: 1.29, crownHeight: 0.04 }
      );
      addWashable(new THREE.Mesh(roofGeo, paintMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.42, 0.68, 0.05), glassMat);
      frontGlass.position.set(0, 1.11, 0.45);
      frontGlass.rotation.x = -0.80;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.38, 0.74, 0.05), glassMat);
      rearGlass.position.set(0, 1.13, -0.90);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.94;
      addWashable(rearGlass, 'glass');

      for (let l = 0; l < 4; l++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.025, 0.11), trimMat);
        louver.position.set(0, 1.27 - l * 0.085, -0.74 - l * 0.14);
        louver.rotation.x = -0.18;
        addWashable(louver, 'metal');
      }

      // 5. Chrome Supercharger Blower Scoop popping out of the hood!
      const blowerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.44), chromeMat);
      blowerBlock.position.set(0, 0.94, 1.36);
      root.add(blowerBlock);
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.34), chromeMat);
      scoop.position.set(0, 1.04, 1.38);
      root.add(scoop);
      for (const bx of [-0.09, 0, 0.09]) {
        const butterfly = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.4, roughness: 0.3 })
        );
        butterfly.rotation.x = Math.PI / 2;
        butterfly.position.set(bx, 1.04, 1.55);
        root.add(butterfly);
      }

      // 6. Muscle Interior + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.33,
          cockpitW: 1.32,
          seatX: 0.35,
          frontZ: -0.24,
          rearBulkhZ: -0.94,
          dashZ: 0.40,
          hasRearBench: true,
          rearZ: -0.72,
          seatColor: 0x27272a,
          accentColor: 0xdc2626,
          driverShirtColor: 0x18181b,
          driverCapColor: 0xb91c1c,
        })
      );

      // Ducktail Spoiler, Quad Round Headlights & Chrome Exhausts
      const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.11, 0.16), trimMat);
      ducktail.position.set(0, 0.96, -2.20);
      ducktail.rotation.x = 0.35;
      addWashable(ducktail, 'metal');

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.22, 0.08), trimMat);
      grille.position.set(0, 0.62, 2.31);
      root.add(grille);

      for (const hx of [-0.74, -0.54, 0.54, 0.74]) {
        const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 16), headlightMat);
        hl.rotation.x = Math.PI / 2;
        hl.position.set(hx, 0.63, 2.32);
        root.add(hl);
      }
      for (const sx of [-0.62, 0.62]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), taillightMat);
        tl.position.set(sx, 0.68, -2.26);
        root.add(tl);
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 12), chromeMat);
        exh.rotation.x = Math.PI / 2;
        exh.position.set(sx * 0.75, 0.28, -2.28);
        root.add(exh);
      }

      wheelPositions = [
        [-0.90, wheelRadius, 1.44, true],
        [0.90, wheelRadius, 1.44, false],
        [-0.91, wheelRadius, -1.38, true],
        [0.91, wheelRadius, -1.38, false],
      ];
    } else if (typeId === 'police') {
      carName = 'INTERCEPTOR (Полиция)';
      baseReward = 250;
      plateCode = '911-PD';
      dimensions = { halfW: 1.06, halfL: 2.36 };
      wheelRadius = 0.36;
      wheelWidth = 0.26;
      archRadius = 0.43;

      const policeBlackTex = this.texGen.createCarLiveryTexture('#111827', 'none');
      const policeWhiteTex = this.texGen.createCarLiveryTexture('#f1f5f9', 'none');
      const policeBlackMat = this.createWashShaderMaterial(
        {
          color: 0xffffff,
          map: policeBlackTex,
          metalness: 0.68,
          roughness: 0.20,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.4,
        },
        maskTex,
        eagleUniform
      );
      const policeWhiteMat = this.createWashShaderMaterial(
        {
          color: 0xffffff,
          map: policeWhiteTex,
          metalness: 0.45,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.35,
        },
        maskTex,
        eagleUniform
      );

      // 1. Gloss Black Cruiser Hood & Trunk
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.60,
          zFront: 2.30,
          yBottom: 0.24,
          arches: [{ z: 1.42, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.30, 0.36],
            [2.28, 0.66],
            [2.08, 0.84],
            [1.42, 0.90],
            [0.60, 0.93],
          ],
        },
        1.92,
        0.055,
        {
          halfW: 0.96,
          zFront: 2.30,
          zRear: 0.60,
          frontStart: 1.72,
          rearStart: 0.60,
          noseTaper: 0.14,
          tailTaper: 0,
          beltY: 0.74,
          tumblehome: 0.08,
          crownThresholdY: 0.76,
          crownHeight: 0.035,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, policeBlackMat), 'metal');

      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.28,
          zFront: -1.04,
          yBottom: 0.24,
          arches: [{ z: -1.38, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-1.04, 0.94],
            [-1.50, 0.94],
            [-2.20, 0.88],
            [-2.28, 0.56],
            [-2.26, 0.32],
          ],
        },
        1.92,
        0.055,
        {
          halfW: 0.96,
          zFront: -1.04,
          zRear: -2.28,
          frontStart: -1.04,
          rearStart: -1.78,
          noseTaper: 0,
          tailTaper: 0.12,
          beltY: 0.74,
          tumblehome: 0.08,
          crownThresholdY: 0.80,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, policeBlackMat), 'metal');

      // 2. White Patrol Doors + Roof + Pillars + Side Glass
      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -1.10,
            zFront: 0.66,
            yBottom: 0.24,
            arches: [],
            upperSpline: [
              [0.66, 0.92],
              [-0.20, 0.93],
              [-1.10, 0.94],
            ],
          },
          0.32,
          0.045,
          { halfW: 0.16, zFront: 0.66, zRear: -1.10, noseTaper: 0, tailTaper: 0, beltY: 0.72, tumblehome: 0.10 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, policeWhiteMat);
        doorMesh.position.x = side * 0.80;
        addWashable(doorMesh, 'metal');

        this.addCurvedPillar([side * 0.80, 0.90, 0.78], [side * 0.75, 1.18, 0.54], [side * 0.70, 1.38, 0.30], 0.038, policeBlackMat, addWashable);
        this.addCurvedPillar([side * 0.80, 0.92, -0.24], [side * 0.75, 1.18, -0.24], [side * 0.70, 1.38, -0.24], 0.038, trimMat, addWashable);
        this.addCurvedPillar([side * 0.80, 0.92, -1.24], [side * 0.75, 1.18, -0.96], [side * 0.70, 1.38, -0.70], 0.044, policeBlackMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-1.20, 0.92], [0.74, 0.91], [0.30, 1.36], [-0.70, 1.36],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.75, 0, 0);
        addWashable(sideWin, 'glass');

        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.11), trimMat);
        mirror.position.set(side * 0.98, 0.98, 0.54);
        addWashable(mirror, 'metal');
      }

      const roofGeo = this.buildProfileExtrude(
        {
          zRear: -0.74,
          zFront: 0.34,
          yBottom: 1.35,
          arches: [],
          upperSpline: [
            [0.34, 1.37],
            [-0.20, 1.42],
            [-0.74, 1.38],
          ],
        },
        1.48,
        0.035,
        { halfW: 0.74, zFront: 0.34, zRear: -0.74, noseTaper: 0.06, tailTaper: 0.05, crownThresholdY: 1.35, crownHeight: 0.04 }
      );
      addWashable(new THREE.Mesh(roofGeo, policeWhiteMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.42, 0.68, 0.055), glassMat);
      frontGlass.position.set(0, 1.17, 0.56);
      frontGlass.rotation.x = -0.76;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.40, 0.68, 0.05), glassMat);
      rearGlass.position.set(0, 1.18, -0.96);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.78;
      addWashable(rearGlass, 'glass');

      // 3. Police Interior + Officer Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.33,
          cockpitW: 1.32,
          seatX: 0.35,
          frontZ: -0.18,
          rearBulkhZ: -1.02,
          dashZ: 0.50,
          hasRearBench: true,
          rearZ: -0.76,
          seatColor: 0x1e293b,
          accentColor: 0x3b82f6,
          driverShirtColor: 0x1e3a8a,
          driverCapColor: 0x0f172a,
        })
      );

      // 4. Roof Lightbar (Red & Blue Emergency Flashers) + Front Push-Bar
      const lightbarBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.24), trimMat);
      lightbarBase.position.set(0, 1.45, -0.18);
      root.add(lightbarBase);

      const sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 2.0,
        roughness: 0.12,
      });
      const sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 2.0,
        roughness: 0.12,
      });
      sirenRedMatRef = sirenRedMat;
      sirenBlueMatRef = sirenBlueMat;
      const sirenLeft = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.22), sirenRedMat);
      sirenLeft.position.set(-0.34, 1.50, -0.18);
      sirenLeft.userData.policeSiren = 'red';
      root.add(sirenLeft);

      const sirenRight = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.22), sirenBlueMat);
      sirenRight.position.set(0.34, 1.50, -0.18);
      sirenRight.userData.policeSiren = 'blue';
      root.add(sirenRight);

      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 0.10), trimMat);
      pushBar.position.set(0, 0.56, 2.34);
      root.add(pushBar);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.20, 0.08), trimMat);
      grille.position.set(0, 0.60, 2.26);
      root.add(grille);

      for (const sx of [-0.68, 0.68]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headlightMat);
        hl.position.set(sx, 0.64, 2.22);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.08), taillightMat);
        tl.position.set(sx, 0.72, -2.24);
        root.add(tl);
      }

      wheelPositions = [
        [-0.90, wheelRadius, 1.42, true],
        [0.90, wheelRadius, 1.42, false],
        [-0.90, wheelRadius, -1.38, true],
        [0.90, wheelRadius, -1.38, false],
      ];
    } else if (typeId === 'retro') {
      carName = 'CLASSIC BUG (Ретро-жук)';
      baseReward = 175;
      plateCode = 'OLD-68';
      dimensions = { halfW: 1.02, halfL: 2.12 };
      wheelRadius = 0.35;
      wheelWidth = 0.23;
      archRadius = 0.42;

      // 1. Sloping Rounded Front Bonnet & Nose (z = 0.50 .. 2.06)
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.50,
          zFront: 2.06,
          yBottom: 0.24,
          arches: [{ z: 1.24, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.06, 0.38],
            [2.00, 0.62],
            [1.68, 0.84],
            [1.15, 0.96],
            [0.50, 1.00],
          ],
        },
        1.78,
        0.07,
        {
          halfW: 0.89,
          zFront: 2.06,
          zRear: 0.50,
          frontStart: 1.35,
          rearStart: 0.50,
          noseTaper: 0.22,
          tailTaper: 0,
          beltY: 0.76,
          tumblehome: 0.12,
          crownThresholdY: 0.76,
          crownHeight: 0.06,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Curved Beetle Tail & Engine Deck (z = -2.04 .. -0.82)
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.04,
          zFront: -0.82,
          yBottom: 0.24,
          arches: [{ z: -1.24, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-0.82, 1.02],
            [-1.30, 0.96],
            [-1.78, 0.78],
            [-2.02, 0.54],
            [-2.00, 0.32],
          ],
        },
        1.78,
        0.07,
        {
          halfW: 0.89,
          zFront: -0.82,
          zRear: -2.04,
          frontStart: -0.82,
          rearStart: -1.45,
          noseTaper: 0,
          tailTaper: 0.20,
          beltY: 0.76,
          tumblehome: 0.12,
          crownThresholdY: 0.76,
          crownHeight: 0.055,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Doors, Rounded Dome Pillars & Vintage Windows
      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -0.88,
            zFront: 0.56,
            yBottom: 0.24,
            arches: [],
            upperSpline: [
              [0.56, 0.98],
              [-0.16, 1.00],
              [-0.88, 1.00],
            ],
          },
          0.32,
          0.055,
          { halfW: 0.16, zFront: 0.56, zRear: -0.88, noseTaper: 0, tailTaper: 0, beltY: 0.76, tumblehome: 0.12 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, paintMat);
        doorMesh.position.x = side * 0.74;
        addWashable(doorMesh, 'metal');

        // Sculpted classic protruding rounded fender pods
        for (const fz of [1.24, -1.24]) {
          const fenderPod = new THREE.Mesh(
            new THREE.CylinderGeometry(archRadius + 0.03, archRadius + 0.03, 0.24, 18, 1, false, 0, Math.PI),
            paintMat
          );
          fenderPod.rotation.z = Math.PI / 2;
          fenderPod.rotation.y = Math.PI / 2;
          fenderPod.position.set(side * 0.86, wheelRadius + 0.04, fz);
          addWashable(fenderPod, 'metal');
        }

        this.addCurvedPillar([side * 0.74, 0.98, 0.60], [side * 0.70, 1.24, 0.44], [side * 0.65, 1.44, 0.22], 0.038, paintMat, addWashable);
        this.addCurvedPillar([side * 0.74, 1.00, -0.96], [side * 0.70, 1.24, -0.78], [side * 0.65, 1.44, -0.56], 0.044, paintMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-0.90, 0.99], [0.56, 0.98], [0.22, 1.42], [-0.56, 1.42],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.69, 0, 0);
        addWashable(sideWin, 'glass');

        const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), chromeMat);
        mirror.position.set(side * 0.92, 1.04, 0.46);
        addWashable(mirror, 'metal');
      }

      // 4. High Arched Beetle Dome Roof + Front & Rear Glass
      const roofGeo = this.buildProfileExtrude(
        {
          zRear: -0.62,
          zFront: 0.26,
          yBottom: 1.41,
          arches: [],
          upperSpline: [
            [0.26, 1.43],
            [-0.18, 1.50],
            [-0.62, 1.43],
          ],
        },
        1.36,
        0.045,
        { halfW: 0.68, zFront: 0.26, zRear: -0.62, noseTaper: 0.10, tailTaper: 0.10, crownThresholdY: 1.41, crownHeight: 0.06 }
      );
      addWashable(new THREE.Mesh(roofGeo, paintMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.26, 0.56, 0.05), glassMat);
      frontGlass.position.set(0, 1.22, 0.44);
      frontGlass.rotation.x = -0.66;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.24, 0.56, 0.05), glassMat);
      rearGlass.position.set(0, 1.24, -0.78);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.74;
      addWashable(rearGlass, 'glass');

      // 5. Cozy Vintage Cream Interior + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.34,
          cockpitW: 1.22,
          seatX: 0.32,
          frontZ: -0.18,
          rearBulkhZ: -0.84,
          dashZ: 0.42,
          hasRearBench: true,
          rearZ: -0.62,
          seatColor: 0x926239,
          accentColor: 0xfde68a,
          driverShirtColor: 0x0f766e,
          driverCapColor: 0x78350f,
        })
      );

      // 6. Chrome Bumpers, Bug-Eye Headlights & Twin Exhausts
      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.11, 0.14), chromeMat);
      fBumper.position.set(0, 0.36, 2.06);
      root.add(fBumper);
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.11, 0.14), chromeMat);
      rBumper.position.set(0, 0.36, -2.04);
      root.add(rBumper);

      for (const sx of [-0.66, 0.66]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.12, 16), chromeMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(sx, 0.64, 1.72);
        root.add(ring);
        const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 16), headlightMat);
        hl.rotation.x = Math.PI / 2;
        hl.position.set(sx, 0.64, 1.78);
        root.add(hl);

        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.20, 0.08), taillightMat);
        tl.position.set(sx, 0.60, -1.92);
        root.add(tl);

        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 10), chromeMat);
        exh.rotation.x = Math.PI / 2;
        exh.position.set(sx * 0.42, 0.28, -2.04);
        root.add(exh);
      }

      wheelPositions = [
        [-0.84, wheelRadius, 1.24, true],
        [0.84, wheelRadius, 1.24, false],
        [-0.84, wheelRadius, -1.24, true],
        [0.84, wheelRadius, -1.24, false],
      ];
    } else if (typeId === 'taxi') {
      carName = 'CITY CAB (Такси)';
      baseReward = 170;
      plateCode = 'CAB-42';
      dimensions = { halfW: 1.05, halfL: 2.34 };
      wheelRadius = 0.35;
      wheelWidth = 0.25;
      archRadius = 0.42;

      // 1. Sculpted Sedan Hood & Front Fenders
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.60,
          zFront: 2.28,
          yBottom: 0.24,
          arches: [{ z: 1.40, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.28, 0.35],
            [2.26, 0.64],
            [2.04, 0.82],
            [1.40, 0.88],
            [0.60, 0.91],
          ],
        },
        1.90,
        0.055,
        {
          halfW: 0.95,
          zFront: 2.28,
          zRear: 0.60,
          frontStart: 1.68,
          rearStart: 0.60,
          noseTaper: 0.14,
          tailTaper: 0,
          beltY: 0.72,
          tumblehome: 0.08,
          crownThresholdY: 0.74,
          crownHeight: 0.035,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Sculpted Rear Trunk Deck
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.26,
          zFront: -1.04,
          yBottom: 0.24,
          arches: [{ z: -1.36, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-1.04, 0.92],
            [-1.50, 0.92],
            [-2.18, 0.86],
            [-2.26, 0.56],
            [-2.24, 0.32],
          ],
        },
        1.90,
        0.055,
        {
          halfW: 0.95,
          zFront: -1.04,
          zRear: -2.26,
          frontStart: -1.04,
          rearStart: -1.78,
          noseTaper: 0,
          tailTaper: 0.12,
          beltY: 0.74,
          tumblehome: 0.08,
          crownThresholdY: 0.80,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Doors, Checkerboard Side Trim, Pillars & Side Glass
      const checkerTex = this.texGen.createTaxiCheckerTexture();
      const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.32, metalness: 0.15 });

      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -1.10,
            zFront: 0.66,
            yBottom: 0.24,
            arches: [],
            upperSpline: [
              [0.66, 0.90],
              [-0.22, 0.91],
              [-1.10, 0.92],
            ],
          },
          0.32,
          0.045,
          { halfW: 0.16, zFront: 0.66, zRear: -1.10, noseTaper: 0, tailTaper: 0, beltY: 0.72, tumblehome: 0.10 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, paintMat);
        doorMesh.position.x = side * 0.79;
        addWashable(doorMesh, 'metal');

        const checkerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 1.72), checkerMat);
        checkerStrip.position.set(side * 0.96, 0.66, -0.22);
        root.add(checkerStrip);

        this.addCurvedPillar([side * 0.79, 0.89, 0.78], [side * 0.74, 1.17, 0.54], [side * 0.69, 1.37, 0.30], 0.036, paintMat, addWashable);
        this.addCurvedPillar([side * 0.79, 0.90, -0.24], [side * 0.74, 1.17, -0.24], [side * 0.69, 1.37, -0.24], 0.036, trimMat, addWashable);
        this.addCurvedPillar([side * 0.79, 0.91, -1.22], [side * 0.74, 1.17, -0.96], [side * 0.69, 1.37, -0.70], 0.042, paintMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-1.18, 0.91], [0.74, 0.90], [0.30, 1.35], [-0.68, 1.35],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.74, 0, 0);
        addWashable(sideWin, 'glass');

        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.11), paintMat);
        mirror.position.set(side * 0.97, 0.97, 0.54);
        addWashable(mirror, 'metal');
      }

      const roofGeo = this.buildProfileExtrude(
        {
          zRear: -0.74,
          zFront: 0.34,
          yBottom: 1.34,
          arches: [],
          upperSpline: [
            [0.34, 1.36],
            [-0.20, 1.41],
            [-0.74, 1.37],
          ],
        },
        1.46,
        0.035,
        { halfW: 0.73, zFront: 0.34, zRear: -0.74, noseTaper: 0.06, tailTaper: 0.05, crownThresholdY: 1.34, crownHeight: 0.04 }
      );
      addWashable(new THREE.Mesh(roofGeo, paintMat), 'metal');

      const frontGlass = new THREE.Mesh(this.createCurvedGlass(1.40, 0.68, 0.055), glassMat);
      frontGlass.position.set(0, 1.16, 0.56);
      frontGlass.rotation.x = -0.76;
      addWashable(frontGlass, 'glass');

      const rearGlass = new THREE.Mesh(this.createCurvedGlass(1.38, 0.68, 0.05), glassMat);
      rearGlass.position.set(0, 1.17, -0.96);
      rearGlass.rotation.order = 'YXZ';
      rearGlass.rotation.y = Math.PI;
      rearGlass.rotation.x = -0.78;
      addWashable(rearGlass, 'glass');

      // 4. Hollow Taxi Interior + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.33,
          cockpitW: 1.30,
          seatX: 0.35,
          frontZ: -0.18,
          rearBulkhZ: -1.02,
          dashZ: 0.50,
          hasRearBench: true,
          rearZ: -0.76,
          seatColor: 0x374151,
          accentColor: 0xfacc15,
          driverShirtColor: 0x1e293b,
          driverCapColor: 0xca8a04,
        })
      );

      // 5. Glowing TAXI Roof Sign + Grille & Lights
      const taxiSignTex = this.texGen.createTaxiSignTexture();
      const taxiSignMat = new THREE.MeshStandardMaterial({
        map: taxiSignTex,
        emissiveMap: taxiSignTex,
        emissive: 0xfef08a,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      });
      const taxiBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.24), taxiSignMat);
      taxiBeacon.position.set(0, 1.54, -0.10);
      root.add(taxiBeacon);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.19, 0.08), chromeMat);
      grille.position.set(0, 0.58, 2.24);
      root.add(grille);

      for (const sx of [-0.66, 0.66]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), headlightMat);
        hl.position.set(sx, 0.62, 2.20);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.08), taillightMat);
        tl.position.set(sx, 0.70, -2.22);
        root.add(tl);
      }

      wheelPositions = [
        [-0.89, wheelRadius, 1.40, true],
        [0.89, wheelRadius, 1.40, false],
        [-0.89, wheelRadius, -1.36, true],
        [0.89, wheelRadius, -1.36, false],
      ];
    } else {
      carName = 'VALKYRIE V12 (VIP Гиперкар)';
      baseReward = 340;
      plateCode = 'VIP-001';
      dimensions = { halfW: 1.12, halfL: 2.42 };
      wheelRadius = 0.37;
      wheelWidth = 0.30;
      archRadius = 0.44;

      // 1. Low-slung Hypercar Front Aero Nose
      const frontGeo = this.buildProfileExtrude(
        {
          zRear: 0.48,
          zFront: 2.40,
          yBottom: 0.19,
          arches: [{ z: 1.44, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [2.40, 0.28],
            [2.32, 0.48],
            [1.92, 0.68],
            [1.42, 0.79],
            [0.48, 0.82],
          ],
        },
        2.02,
        0.055,
        {
          halfW: 1.01,
          zFront: 2.40,
          zRear: 0.48,
          frontStart: 1.75,
          rearStart: 0.48,
          noseTaper: 0.20,
          tailTaper: 0,
          beltY: 0.60,
          tumblehome: 0.14,
          crownThresholdY: 0.65,
          crownHeight: 0.04,
        }
      );
      addWashable(new THREE.Mesh(frontGeo, paintMat), 'metal');

      // 2. Muscular Rear Haunches (z = -2.36 .. -1.04)
      const rearGeo = this.buildProfileExtrude(
        {
          zRear: -2.36,
          zFront: -1.04,
          yBottom: 0.20,
          arches: [{ z: -1.42, y: wheelRadius, r: archRadius }],
          upperSpline: [
            [-1.04, 0.88],
            [-1.56, 0.90],
            [-2.24, 0.84],
            [-2.36, 0.52],
            [-2.32, 0.28],
          ],
        },
        2.04,
        0.055,
        {
          halfW: 1.02,
          zFront: -1.04,
          zRear: -2.36,
          frontStart: -1.04,
          rearStart: -1.88,
          noseTaper: 0,
          tailTaper: 0.14,
          beltY: 0.70,
          tumblehome: 0.12,
          crownThresholdY: 0.78,
          crownHeight: 0.03,
        }
      );
      addWashable(new THREE.Mesh(rearGeo, paintMat), 'metal');

      // 3. Sculpted Side Aero Pods & Open Cockpit Sides
      for (const side of [-1, 1]) {
        const doorGeo = this.buildProfileExtrude(
          {
            zRear: -1.08,
            zFront: 0.54,
            yBottom: 0.20,
            arches: [],
            upperSpline: [
              [0.54, 0.81],
              [-0.25, 0.83],
              [-1.08, 0.87],
            ],
          },
          0.34,
          0.045,
          { halfW: 0.17, zFront: 0.54, zRear: -1.08, noseTaper: 0, tailTaper: 0, beltY: 0.62, tumblehome: 0.15 }
        );
        const doorMesh = new THREE.Mesh(doorGeo, paintMat);
        doorMesh.position.x = side * 0.84;
        addWashable(doorMesh, 'metal');

        this.addCurvedPillar([side * 0.74, 0.78, 0.72], [side * 0.69, 1.04, 0.44], [side * 0.64, 1.23, 0.18], 0.034, trimMat, addWashable);
        this.addCurvedPillar([side * 0.74, 0.82, -1.14], [side * 0.69, 1.05, -0.88], [side * 0.64, 1.23, -0.64], 0.038, trimMat, addWashable);

        const sideWinGeo = this.createWindowPane(
          [
            [-1.12, 0.83], [0.70, 0.80], [0.18, 1.21], [-0.64, 1.21],
          ],
          side > 0
        );
        const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
        sideWin.position.set(side * 0.68, 0, 0);
        addWashable(sideWin, 'glass');

        const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), paintMat);
        mirrorCap.scale.set(1.3, 0.65, 0.9);
        mirrorCap.position.set(side * 1.04, 0.88, 0.56);
        addWashable(mirrorCap, 'metal');
      }

      // 4. Curved Teardrop Roof Halo + Curved Windshield & Rear Engine Glass
      const vipRoofGeo = this.buildProfileExtrude(
        {
          zRear: -0.66,
          zFront: 0.20,
          yBottom: 1.20,
          arches: [],
          upperSpline: [
            [0.20, 1.22],
            [-0.22, 1.26],
            [-0.66, 1.22],
          ],
        },
        1.32,
        0.03,
        { halfW: 0.66, zFront: 0.20, zRear: -0.66, noseTaper: 0.08, tailTaper: 0.08, crownThresholdY: 1.20, crownHeight: 0.04 }
      );
      addWashable(new THREE.Mesh(vipRoofGeo, trimMat), 'metal');

      const vipFrontGlass = new THREE.Mesh(this.createCurvedGlass(1.30, 0.72, 0.065), glassMat);
      vipFrontGlass.position.set(0, 1.02, 0.48);
      vipFrontGlass.rotation.x = -0.88;
      addWashable(vipFrontGlass, 'glass');

      const vipRearGlass = new THREE.Mesh(this.createCurvedGlass(1.28, 0.72, 0.055), glassMat);
      vipRearGlass.position.set(0, 1.03, -0.90);
      vipRearGlass.rotation.order = 'YXZ';
      vipRearGlass.rotation.y = Math.PI;
      vipRearGlass.rotation.x = -0.86;
      addWashable(vipRearGlass, 'glass');

      // 5. Hollow Racing Cockpit + Driver
      root.add(
        this.buildInteriorAndDriver({
          floorY: 0.27,
          cockpitW: 1.28,
          seatX: 0.33,
          frontZ: -0.26,
          rearBulkhZ: -0.96,
          dashZ: 0.42,
          hasRearBench: false,
          seatColor: 0x7c2d12,
          accentColor: 0xd97706,
          driverShirtColor: 0x18181b,
          driverCapColor: 0xf59e0b,
        })
      );

      // Visible V12 golden/carbon engine cover detail under rear deck
      const v12Block = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.22, 0.65),
        new THREE.MeshStandardMaterial({ color: 0xd4a644, metalness: 0.85, roughness: 0.24 })
      );
      v12Block.position.set(0, 0.80, -1.45);
      root.add(v12Block);

      const splitter = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.06, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9), trimMat);
      splitter.scale.set(1.0, 1.0, 0.36);
      splitter.position.set(0, 0.17, 2.15);
      addWashable(splitter, 'metal');

      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.045, 0.30), trimMat);
      wing.position.set(0, 1.12, -2.14);
      wing.rotation.x = 0.14;
      addWashable(wing, 'metal');
      for (const sx of [-0.52, 0.52]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.20), trimMat);
        p.position.set(sx, 0.96, -2.08);
        addWashable(p, 'metal');
      }

      for (const sx of [-0.72, 0.72]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.075, 0.10), headlightMat);
        hl.position.set(sx, 0.50, 2.26);
        hl.rotation.y = sx > 0 ? 0.2 : -0.2;
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.075, 0.08), taillightMat);
        tl.position.set(sx, 0.68, -2.33);
        root.add(tl);
      }

      for (let ex = -0.18; ex <= 0.18; ex += 0.12) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12), chromeMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(ex, 0.36, -2.36);
        root.add(tip);
      }

      wheelPositions = [
        [-0.94, wheelRadius, 1.44, true],
        [0.94, wheelRadius, 1.44, false],
        [-0.94, wheelRadius, -1.42, true],
        [0.94, wheelRadius, -1.42, false],
      ];
    }

    const plateTex = this.texGen.createLicensePlateTexture(plateCode);
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.1 });
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.02), plateMat);
    fPlate.position.set(0, typeId === 'suv' || typeId === 'pickup' ? 0.50 : 0.36, dimensions.halfL - 0.03);
    root.add(fPlate);

    const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.02), plateMat);
    rPlate.position.set(0, typeId === 'suv' || typeId === 'pickup' ? 0.50 : 0.48, -dimensions.halfL + 0.03);
    root.add(rPlate);

    // Add Wheel Assemblies + Dark Inner Wheel Well Liners
    for (const [wx, wy, wz, isLeft] of wheelPositions) {
      this.addWheelWellLiner(root, wx, wy, wz, archRadius - 0.01, wheelWidth * 1.15, isLeft);
      const w = this.createWheel(wheelRadius, wheelWidth, rimStyle, tireMat, rimMat, brakeMat, caliperMat, isLeft);
      w.wheelGroup.position.set(wx, wy, wz);
      root.add(w.wheelGroup);
      washableMeshes.push(w.tireMesh);
      wheelMeshes.push(w);
    }

    const validPixels = this.assignCarAtlasUVs(washableMeshes, root);

    const fillMudMask = (ctx: CanvasRenderingContext2D, size: number, isWeatherHeavy: boolean) => {
      const baseMud = isWeatherHeavy ? 255 : 228;
      ctx.fillStyle = `rgb(${baseMud}, 0, 0)`;
      ctx.fillRect(0, 0, size, size);

      const count = isWeatherHeavy ? 420 : 220;
      for (let i = 0; i < count; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = (size / 512) * (6 + Math.random() * 24);
        const val = isWeatherHeavy ? 255 : 210 + Math.floor(Math.random() * 45);
        ctx.fillStyle = `rgb(${val}, 0, 0)`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Reserve bottom-right corner (u >= 0.94, v <= 0.06) permanently mud-free for interior/hidden faces
      const cleanCorner = Math.ceil(size * 0.06);
      ctx.fillStyle = 'rgb(0, 0, 200)';
      ctx.fillRect(size - cleanCorner, size - cleanCorner, cleanCorner, cleanCorner);
    };

    const isHeavyMud = heavyClayMud || weatherState === 'rain' || weatherState === 'storm';
    fillMudMask(maskCtx, this.maskSize, isHeavyMud);
    fillMudMask(evalCtx, this.evalSize, isHeavyMud);
    maskTex.needsUpdate = true;

    // 3D Physical Mud Clumps & Wet Leaves stuck to exterior panels (blast off for bonus cash!)
    const clumpMeshes: THREE.Mesh[] = [];
    const mudClumps: MudClumpItem[] = [];
    const bodyBox = new THREE.Box3();
    root.updateMatrixWorld(true);
    washableMeshes.forEach((m) => bodyBox.expandByObject(m));
    const bMin = bodyBox.min;
    const bSize = new THREE.Vector3();
    bodyBox.getSize(bSize);

    const mudClumpMat = new THREE.MeshStandardMaterial({
      color: isHeavyMud ? 0x452714 : 0x5c3a21,
      roughness: 0.92,
      metalness: 0.04,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x657d26,
      roughness: 0.78,
      metalness: 0.05,
    });

    const clumpSpots: {
      pos: [number, number, number];
      scale: [number, number, number];
      rot: [number, number, number];
      region: 'top' | 'left' | 'right' | 'front' | 'rear';
      isLeaf?: boolean;
      reward: number;
    }[] =
      typeId === 'suv' || typeId === 'pickup'
        ? [
            { pos: [0.32, 1.15, 1.55], scale: [0.18, 0.055, 0.16], rot: [0.05, 0.4, 0], region: 'top', reward: 14 },
            { pos: [-0.36, 1.15, 1.25], scale: [0.16, 0.03, 0.10], rot: [0, 0.9, 0], region: 'top', isLeaf: true, reward: 12 },
            { pos: [-0.99, 0.68, 0.35], scale: [0.06, 0.15, 0.20], rot: [0.2, 0, 0], region: 'left', reward: 14 },
            { pos: [-0.99, 0.74, -0.75], scale: [0.055, 0.13, 0.18], rot: [-0.3, 0, 0], region: 'left', reward: 14 },
            { pos: [0.99, 0.70, 0.18], scale: [0.06, 0.15, 0.19], rot: [0.15, 0, 0], region: 'right', reward: 14 },
            { pos: [0.99, 0.76, -0.92], scale: [0.05, 0.12, 0.16], rot: [-0.2, 0, 0], region: 'right', isLeaf: true, reward: 12 },
            { pos: [0.18, typeId === 'pickup' ? 1.77 : 1.79, -0.15], scale: [0.20, 0.05, 0.18], rot: [0, 0.5, 0], region: 'top', reward: 16 },
            { pos: [-0.45, 0.52, 2.34], scale: [0.18, 0.12, 0.07], rot: [0, 0, 0.2], region: 'front', reward: 15 },
            { pos: [0.42, 0.54, -2.32], scale: [0.18, 0.12, 0.07], rot: [0, 0, -0.2], region: 'rear', reward: 15 },
          ]
        : typeId === 'van'
          ? [
              { pos: [0.22, 1.15, 2.18], scale: [0.18, 0.06, 0.15], rot: [0.3, 0.2, 0], region: 'front', reward: 14 },
              { pos: [-0.38, 1.56, 2.02], scale: [0.15, 0.03, 0.11], rot: [-0.6, 0.5, 0], region: 'top', isLeaf: true, reward: 12 },
              { pos: [-0.99, 1.25, -0.35], scale: [0.06, 0.18, 0.22], rot: [0.1, 0, 0], region: 'left', reward: 15 },
              { pos: [-0.99, 0.85, -1.85], scale: [0.06, 0.16, 0.20], rot: [-0.2, 0, 0], region: 'left', reward: 15 },
              { pos: [0.99, 1.32, -0.65], scale: [0.06, 0.18, 0.22], rot: [0.2, 0, 0], region: 'right', reward: 15 },
              { pos: [0.99, 0.88, 1.12], scale: [0.055, 0.14, 0.17], rot: [0, 0, 0], region: 'right', isLeaf: true, reward: 12 },
              { pos: [-0.25, 2.15, -0.95], scale: [0.22, 0.055, 0.20], rot: [0, 0.4, 0], region: 'top', reward: 18 },
              { pos: [0.35, 0.48, 2.52], scale: [0.17, 0.11, 0.07], rot: [0, 0, 0.1], region: 'front', reward: 14 },
              { pos: [-0.38, 0.52, -2.53], scale: [0.18, 0.12, 0.07], rot: [0, 0, -0.15], region: 'rear', reward: 14 },
            ]
          : typeId === 'retro'
            ? [
                { pos: [0.22, 0.94, 1.15], scale: [0.16, 0.048, 0.14], rot: [0.15, 0.3, 0], region: 'top', reward: 14 },
                { pos: [-0.28, 0.96, 0.95], scale: [0.14, 0.028, 0.10], rot: [0.1, 0.7, 0], region: 'top', isLeaf: true, reward: 12 },
                { pos: [-0.88, 0.55, 0.05], scale: [0.05, 0.12, 0.16], rot: [0.1, 0, 0], region: 'left', reward: 14 },
                { pos: [-0.88, 0.60, -0.65], scale: [0.05, 0.12, 0.16], rot: [-0.2, 0, 0], region: 'left', reward: 14 },
                { pos: [0.88, 0.55, -0.10], scale: [0.05, 0.12, 0.16], rot: [0.15, 0, 0], region: 'right', reward: 14 },
                { pos: [0.88, 0.58, 0.48], scale: [0.045, 0.11, 0.14], rot: [-0.1, 0, 0], region: 'right', isLeaf: true, reward: 12 },
                { pos: [0.08, 1.50, -0.18], scale: [0.18, 0.05, 0.16], rot: [0, 0.5, 0], region: 'top', reward: 16 },
                { pos: [-0.32, 0.50, 1.98], scale: [0.15, 0.10, 0.06], rot: [0, 0, 0.1], region: 'front', reward: 14 },
                { pos: [0.30, 0.50, -1.96], scale: [0.15, 0.10, 0.06], rot: [0, 0, -0.1], region: 'rear', reward: 14 },
              ]
            : [
                { pos: [0.25, 0.88, 1.48], scale: [0.17, 0.05, 0.15], rot: [0.1, 0.4, 0], region: 'top', reward: 14 },
                { pos: [-0.32, 0.88, 1.12], scale: [0.14, 0.028, 0.10], rot: [0.05, 0.8, 0], region: 'top', isLeaf: true, reward: 12 },
                { pos: [-0.94, 0.55, 0.10], scale: [0.055, 0.13, 0.19], rot: [0.15, 0, 0], region: 'left', reward: 14 },
                { pos: [-0.94, 0.62, -1.05], scale: [0.05, 0.12, 0.17], rot: [-0.2, 0, 0], region: 'left', reward: 14 },
                { pos: [0.94, 0.56, -0.18], scale: [0.055, 0.13, 0.19], rot: [0.2, 0, 0], region: 'right', reward: 14 },
                { pos: [0.94, 0.60, 0.96], scale: [0.05, 0.11, 0.15], rot: [-0.1, 0, 0], region: 'right', isLeaf: true, reward: 12 },
                { pos: [0.08, typeId === 'police' ? 1.42 : 1.35, -0.45], scale: [0.18, 0.05, 0.16], rot: [0, 0.6, 0], region: 'top', reward: 16 },
                { pos: [-0.40, 0.42, 2.22], scale: [0.16, 0.10, 0.065], rot: [0, 0, 0.15], region: 'front', reward: 14 },
                { pos: [0.36, 0.46, -2.23], scale: [0.16, 0.10, 0.065], rot: [0, 0, -0.15], region: 'rear', reward: 14 },
              ];

    clumpSpots.forEach((spot, idx) => {
      const geo = spot.isLeaf ? new THREE.CircleGeometry(1, 6) : new THREE.DodecahedronGeometry(1, 0);
      if (spot.isLeaf) geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, spot.isLeaf ? leafMat : mudClumpMat);
      mesh.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);
      mesh.scale.set(spot.scale[0], spot.scale[1], spot.scale[2]);
      mesh.rotation.set(spot.rot[0], spot.rot[1], spot.rot[2]);
      mesh.castShadow = true;
      mesh.userData.clumpIndex = idx;
      root.add(mesh);
      clumpMeshes.push(mesh);

      const nx = THREE.MathUtils.clamp((spot.pos[0] - bMin.x) / Math.max(bSize.x, 0.01), 0, 1);
      const ny = THREE.MathUtils.clamp((spot.pos[1] - bMin.y) / Math.max(bSize.y, 0.01), 0, 1);
      const nz = THREE.MathUtils.clamp((spot.pos[2] - bMin.z) / Math.max(bSize.z, 0.01), 0, 1);
      let u = 0.25;
      let v = 0.75;
      if (spot.region === 'top') {
        u = 0.02 + nx * 0.46;
        v = 0.52 + nz * 0.46;
      } else if (spot.region === 'left') {
        u = 0.02 + nz * 0.46;
        v = 0.02 + ny * 0.46;
      } else if (spot.region === 'right') {
        u = 0.52 + nz * 0.46;
        v = 0.02 + ny * 0.46;
      } else if (spot.region === 'front') {
        u = 0.52 + nx * 0.22;
        v = 0.52 + ny * 0.46;
      } else if (spot.region === 'rear') {
        u = 0.76 + nx * 0.22;
        v = 0.52 + ny * 0.46;
      }

      mudClumps.push({
        mesh,
        active: true,
        uv: new THREE.Vector2(u, v),
        reward: spot.reward,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        flyLife: 0,
      });
    });

    const shadowGeo = new THREE.PlaneGeometry(dimensions.halfW * 2.7, dimensions.halfL * 2.45);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.texGen.createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.015;
    root.add(contactShadow);

    const invQuat = new THREE.Quaternion();

    return {
      root,
      typeId,
      carName,
      baseReward,
      dimensions,
      washableMeshes,
      clumpMeshes,
      mudClumps,
      wheelMeshes,
      maskCanvas,
      maskCtx,
      evalCanvas,
      evalCtx,
      maskTex,
      validPixels,
      paintMat,
      rimMat,
      isHeavyMud,
      setEagleEye: (active: boolean) => {
        eagleUniform.value = active ? 1 : 0;
      },
      popMudClump: (clumpIndex: number, worldKnockDir: THREE.Vector3) => {
        const item = mudClumps[clumpIndex];
        if (!item || !item.active) return null;
        item.active = false;
        item.flyLife = 0.9;
        invQuat.copy(root.quaternion).invert();
        item.vel.copy(worldKnockDir).normalize().multiplyScalar(4.8).applyQuaternion(invQuat);
        item.vel.y += 3.2;
        item.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
        return item;
      },
      flashLights: (boost: number) => {
        headlightMat.emissiveIntensity = 1.5 + boost * 4.5;
        taillightMat.emissiveIntensity = 1.2 + boost * 3.8;
        if (sirenRedMatRef && sirenBlueMatRef) {
          sirenRedMatRef.emissiveIntensity = boost > 0.5 ? 5.5 : 0.8;
          sirenBlueMatRef.emissiveIntensity = boost > 0.5 ? 0.8 : 5.5;
        }
      },
      applyCustomization: (newPaint, newDecal, newRim) => {
        const newTex = this.texGen.createCarLiveryTexture(newPaint, newDecal);
        if (paintMat.map) paintMat.map.dispose();
        paintMat.map = newTex;
        paintMat.needsUpdate = true;

        const rCol = newRim === 'forged_gold' ? '#d4a644' : newRim === 'turbo_mesh' ? '#cbd5e1' : '#a8b6c8';
        rimMat.color.set(rCol);
        rimMat.roughness = newRim === 'forged_gold' ? 0.16 : 0.20;

        for (const w of wheelMeshes) {
          const oldSpokes = w.spokeGroup;
          const isLeft = w.wheelGroup.position.x < 0;
          const lipDir = isLeft ? -1 : 1;
          const rIn = wheelRadius * 0.64;
          const xOff = lipDir * (wheelWidth * 0.5 * 0.64);
          while (oldSpokes.children.length > 0) {
            const ch = oldSpokes.children[0] as THREE.Mesh;
            ch.geometry.dispose();
            oldSpokes.remove(ch);
          }
          const sCount = newRim === 'turbo_mesh' ? 10 : newRim === 'forged_gold' ? 7 : 5;
          const sThick = newRim === 'standard' ? 0.048 : 0.026;
          for (let s = 0; s < sCount; s++) {
            const ang = (s / sCount) * Math.PI * 2;
            const sp = new THREE.Mesh(new THREE.BoxGeometry(0.028, rIn * 0.90, sThick), rimMat);
            sp.position.set(xOff, Math.cos(ang) * (rIn * 0.48), Math.sin(ang) * (rIn * 0.48));
            sp.rotation.x = ang;
            oldSpokes.add(sp);
          }
          const capGeo = new THREE.CylinderGeometry(rIn * 0.22, rIn * 0.25, 0.045, 16);
          capGeo.rotateZ(Math.PI / 2);
          const cap = new THREE.Mesh(capGeo, rimMat);
          cap.position.set(xOff, 0, 0);
          oldSpokes.add(cap);
        }
      },
      dispose: () => {
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
            else mesh.material?.dispose();
          }
        });
        maskTex.dispose();
      },
    };
  }
}
