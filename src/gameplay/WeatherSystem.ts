import * as THREE from 'three';
import { SoundEngine, WeatherState } from '../audio/SoundEngine';

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
}

export class WeatherSystem {
  private readonly scene: THREE.Scene;
  private readonly sound: SoundEngine;
  public state: WeatherState = 'clear';
  private timer = 38;
  private lightningCooldown = 4;
  private lightningFlash = 0;

  private readonly rainCount = 420;
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainDrops: RainDrop[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly stormLight: THREE.DirectionalLight;
  private readonly onWeatherChange?: (state: WeatherState) => void;

  constructor(scene: THREE.Scene, soundEngine: SoundEngine, onWeatherChange?: (state: WeatherState) => void) {
    this.scene = scene;
    this.sound = soundEngine;
    this.onWeatherChange = onWeatherChange;

    const rainGeo = new THREE.BoxGeometry(0.018, 0.72, 0.018);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xa5d8ff,
      transparent: true,
      opacity: 0.48,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;

    for (let i = 0; i < this.rainCount; i++) {
      const frontSide = i % 2 === 0;
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 32,
        y: Math.random() * 10,
        z: frontSide ? 9.0 + Math.random() * 18 : -9.0 - Math.random() * 18,
        speed: 14 + Math.random() * 6,
      });
    }
    scene.add(this.rainMesh);

    this.stormLight = new THREE.DirectionalLight(0xcbe8ff, 0);
    this.stormLight.position.set(6, 12, 16);
    scene.add(this.stormLight);
  }

  public setWeather(newState: WeatherState): void {
    this.state = newState;
    this.sound.setWeatherLevel(newState);
    this.rainMesh.visible = newState !== 'clear';
    this.onWeatherChange?.(newState);

    if (newState === 'storm') {
      (this.scene.background as THREE.Color).setHex(0x0b121c);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x0b121c);
        this.scene.fog.density = 0.022;
      }
    } else if (newState === 'rain') {
      (this.scene.background as THREE.Color).setHex(0x131d2b);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x131d2b);
        this.scene.fog.density = 0.017;
      }
    } else {
      (this.scene.background as THREE.Color).setHex(0x213248);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x213248);
        this.scene.fog.density = 0.010;
      }
    }
  }

  public update(dt: number): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      const r = Math.random();
      if (this.state === 'clear') {
        this.setWeather(r < 0.55 ? 'rain' : 'storm');
        this.timer = 36 + Math.random() * 20;
      } else if (this.state === 'rain') {
        this.setWeather(r < 0.45 ? 'storm' : 'clear');
        this.timer = 32 + Math.random() * 20;
      } else {
        this.setWeather(r < 0.5 ? 'rain' : 'clear');
        this.timer = 28 + Math.random() * 16;
      }
    }

    if (this.state !== 'clear') {
      const windX = this.state === 'storm' ? -2.8 : -0.8;
      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.y -= d.speed * dt;
        d.x += windX * dt;
        if (d.y < 0) {
          d.y = 8.5 + Math.random() * 2;
          d.x = (Math.random() - 0.5) * 20;
        }
        this.dummy.position.set(d.x, d.y, d.z);
        this.dummy.rotation.z = this.state === 'storm' ? -0.18 : -0.05;
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.state === 'storm') {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningFlash = 4.5;
        this.lightningCooldown = 6 + Math.random() * 9;
        this.sound.playThunder();
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 11);
      this.stormLight.intensity = this.lightningFlash;
    } else {
      this.stormLight.intensity = 0;
    }
  }
}
