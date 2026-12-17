import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
}

export type DecalStyle = 'none' | 'stripe' | 'atom_pro' | 'racing_vip';

export class TextureGenerator {
  public readonly aniso: number;

  constructor(maxAnisotropy = 4) {
    this.aniso = maxAnisotropy;
  }

  private configure(
    tex: THREE.CanvasTexture,
    srgb = true,
    repeatX = 1,
    repeatY = 1
  ): THREE.CanvasTexture {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = this.aniso;
    tex.needsUpdate = true;
    return tex;
  }

  public createFloorTextures(): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    dCtx.fillStyle = '#313842';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#8e8e8e';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 36 + Math.floor(Math.random() * 28);
      dCtx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
      dCtx.fillRect(x, y, 2, 2);

      const bv = 110 + Math.floor(Math.random() * 35);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Wet reflective puddles
    for (let i = 0; i < 10; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const pr = 38 + Math.random() * 80;
      const grad = rCtx.createRadialGradient(px, py, 4, px, py, pr);
      grad.addColorStop(0, 'rgba(18,18,18,0.95)');
      grad.addColorStop(0.65, 'rgba(42,42,42,0.75)');
      grad.addColorStop(1, 'rgba(140,140,140,0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.arc(px, py, pr, 0, Math.PI * 2);
      rCtx.fill();

      dCtx.fillStyle = 'rgba(12, 18, 26, 0.22)';
      dCtx.beginPath();
      dCtx.arc(px, py, pr * 0.85, 0, Math.PI * 2);
      dCtx.fill();
    }

    const step = size / 2;
    dCtx.strokeStyle = '#1b2028';
    dCtx.lineWidth = 6;
    bCtx.strokeStyle = '#202020';
    bCtx.lineWidth = 6;
    rCtx.strokeStyle = '#d8d8d8';
    rCtx.lineWidth = 6;
    for (let g = 0; g <= size; g += step) {
      dCtx.beginPath(); dCtx.moveTo(g, 0); dCtx.lineTo(g, size); dCtx.stroke();
      dCtx.beginPath(); dCtx.moveTo(0, g); dCtx.lineTo(size, g); dCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(g, 0); bCtx.lineTo(g, size); bCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(0, g); bCtx.lineTo(size, g); bCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(g, 0); rCtx.lineTo(g, size); rCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(0, g); rCtx.lineTo(size, g); rCtx.stroke();
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 6, 7),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 6, 7),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 6, 7),
    };
  }

  public createGarageFloorTextures(level: 1 | 2 | 3): PBRTextureSet {
    if (level === 1) return this.createFloorTextures();

    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    if (level === 2) {
      // Epoxy Resin Industrial Floor with clean safety markings
      dCtx.fillStyle = '#334155';
      dCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#484848';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      for (let i = 0; i < 3000; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        dCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
        dCtx.fillRect(x, y, 2, 2);
      }

      dCtx.strokeStyle = '#0ea5e9';
      dCtx.lineWidth = 4;
      dCtx.strokeRect(4, 4, size - 8, size - 8);
    } else {
      // Level 3 VIP Detailing Center: Mirror-polished dark obsidian epoxy
      dCtx.fillStyle = '#121822';
      dCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#161616';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      for (let i = 0; i < 2400; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        dCtx.fillStyle = Math.random() > 0.5 ? 'rgba(245, 158, 11, 0.05)' : 'rgba(56, 189, 248, 0.04)';
        dCtx.fillRect(x, y, 2, 2);
      }

      dCtx.strokeStyle = '#f59e0b';
      dCtx.lineWidth = 3;
      dCtx.strokeRect(6, 6, size - 12, size - 12);
    }

    // Wet puddle gloss patches
    for (let i = 0; i < 6; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const pr = 40 + Math.random() * 65;
      const grad = rCtx.createRadialGradient(px, py, 4, px, py, pr);
      grad.addColorStop(0, 'rgba(10,10,10,0.95)');
      grad.addColorStop(1, 'rgba(60,60,60,0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.arc(px, py, pr, 0, Math.PI * 2);
      rCtx.fill();
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 4, 5),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 4, 5),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 4, 5),
    };
  }

  public createWallTextures(branded = false, level: 1 | 2 | 3 = 1): PBRTextureSet {
    const w = 1024;
    const h = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = w;
    diff.height = rough.height = bump.height = h;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    dCtx.fillStyle = level === 3 ? '#131924' : level === 2 ? '#1e2736' : '#2b3038';
    dCtx.fillRect(0, 0, w, h * 0.58);
    rCtx.fillStyle = level === 3 ? '#555555' : '#b4b4b4';
    rCtx.fillRect(0, 0, w, h * 0.58);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h * 0.58);

    dCtx.fillStyle = level === 3 ? '#0c1119' : '#1b222c';
    dCtx.fillRect(0, h * 0.58, w, h * 0.42);
    rCtx.fillStyle = level === 3 ? '#262626' : '#454545';
    rCtx.fillRect(0, h * 0.58, w, h * 0.42);
    bCtx.fillStyle = '#8a8a8a';
    bCtx.fillRect(0, h * 0.58, w, h * 0.42);

    dCtx.strokeStyle = '#11161d';
    dCtx.lineWidth = 3;
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 3;
    for (let x = 0; x <= w; x += 64) {
      dCtx.beginPath(); dCtx.moveTo(x, h * 0.58); dCtx.lineTo(x, h); dCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(x, h * 0.58); bCtx.lineTo(x, h); bCtx.stroke();
    }
    for (let y = Math.floor(h * 0.58); y <= h; y += 54) {
      dCtx.beginPath(); dCtx.moveTo(0, y); dCtx.lineTo(w, y); dCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(w, y); bCtx.stroke();
    }

    dCtx.fillStyle = level === 3 ? '#f59e0b' : '#0ea5e9';
    dCtx.fillRect(0, h * 0.56, w, 10);
    dCtx.fillStyle = level === 3 ? '#38bdf8' : '#f59e0b';
    dCtx.fillRect(0, h * 0.58, w, 6);

    dCtx.save();
    dCtx.beginPath();
    dCtx.rect(0, h - 28, w, 28);
    dCtx.clip();
    dCtx.fillStyle = '#181c22';
    dCtx.fillRect(0, h - 28, w, 28);
    dCtx.fillStyle = '#d97706';
    for (let x = -40; x < w + 40; x += 48) {
      dCtx.beginPath();
      dCtx.moveTo(x, h);
      dCtx.lineTo(x + 24, h);
      dCtx.lineTo(x + 44, h - 28);
      dCtx.lineTo(x + 20, h - 28);
      dCtx.closePath();
      dCtx.fill();
    }
    dCtx.restore();

    if (branded) {
      dCtx.fillStyle = 'rgba(10, 15, 22, 0.80)';
      dCtx.fillRect(160, 62, 704, 156);
      dCtx.strokeStyle = level === 3 ? '#f59e0b' : '#0ea5e9';
      dCtx.lineWidth = 4;
      dCtx.strokeRect(160, 62, 704, 156);

      dCtx.font = '900 84px system-ui, sans-serif';
      dCtx.textAlign = 'center';
      dCtx.textBaseline = 'middle';
      dCtx.fillStyle = '#f8fafc';
      dCtx.fillText('ATO', 392, 134);
      dCtx.fillStyle = '#f59e0b';
      dCtx.fillText('MARKER', 626, 134);

      dCtx.font = '700 20px system-ui, sans-serif';
      dCtx.fillStyle = level === 3 ? '#fbbf24' : '#38bdf8';
      const subtitle =
        level === 3
          ? 'VIP DETAILING CENTER · MIRROR FINISH'
          : level === 2
            ? 'PRO HIGH-PRESSURE STUDIO · BAY 01'
            : 'CAR WASH GARAGE · BAY 01';
      dCtx.fillText(subtitle, 512, 192);
    }

    const map = new THREE.CanvasTexture(diff);
    const roughnessMap = new THREE.CanvasTexture(rough);
    const bumpMap = new THREE.CanvasTexture(bump);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.aniso;
    roughnessMap.anisotropy = this.aniso;
    bumpMap.anisotropy = this.aniso;
    return { map, roughnessMap, bumpMap };
  }

  public createRibbedDoorTexture(): PBRTextureSet {
    const size = 256;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    for (let y = 0; y < size; y++) {
      const slat = Math.sin((y / size) * Math.PI * 20);
      const shade = Math.floor(68 + slat * 18);
      dCtx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 18})`;
      dCtx.fillRect(0, y, size, 1);

      const bVal = Math.floor(128 + slat * 95);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(0, y, size, 1);

      const rVal = Math.floor(85 - slat * 25);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(0, y, size, 1);
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 1, 2),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 1, 2),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 1, 2),
    };
  }

  public createNeonSignTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 112;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 100);

    ctx.shadowColor = '#0ea5e9';
    ctx.shadowBlur = 14;
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ATO', 165, 58);

    ctx.shadowColor = '#f59e0b';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('MARKER', 330, 58);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createPressureGaugeTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();

    // Red high-pressure arc
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 46, -0.4, 0.7);
    ctx.stroke();

    // Needle
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(96, 36);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('180 BAR', 64, 98);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createMetalRackTextures(): PBRTextureSet {
    const size = 256;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    diff.width = rough.width = size;
    diff.height = rough.height = size;
    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;

    dCtx.fillStyle = '#707b8a';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#606060';
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const v = 95 + Math.floor(Math.random() * 35);
      dCtx.fillStyle = `rgb(${v},${v + 8},${v + 18})`;
      dCtx.fillRect(0, y, size, 1);
      const rv = 70 + Math.floor(Math.random() * 55);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, size, 1);
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 1, 1),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 1, 1),
    };
  }

  public createDirtDetailTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgb(145, 130, 128)';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 2 + Math.random() * 14;
      const rCol = 70 + Math.floor(Math.random() * 150);
      const gCol = 60 + Math.floor(Math.random() * 140);
      const bCol = 150 + Math.floor(Math.random() * 105);
      ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, 0.35)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 160; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const h = 14 + Math.random() * 50;
      ctx.fillStyle = 'rgba(75, 58, 45, 0.25)';
      ctx.fillRect(x, y, 2 + Math.random() * 3, h);
    }

    for (let i = 0; i < 1200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 1.5 + Math.random() * 4.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createParticleSprite(): THREE.CanvasTexture {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(225,245,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createContactShadowTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.88)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.52)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  public createLicensePlateTexture(text: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, 28, 64);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 30px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 142, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createTireTreadTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#242424';
    for (let y = 0; y < size; y += 16) {
      ctx.fillRect(0, y, size, 6);
      for (let x = 0; x < size; x += 24) {
        ctx.fillRect(x, y, 6, 16);
      }
    }
    return this.configure(new THREE.CanvasTexture(c), false, 8, 2);
  }

  public createCarLiveryTexture(paintHex: string, decalStyle: DecalStyle): THREE.CanvasTexture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = paintHex;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    if (decalStyle === 'stripe' || decalStyle === 'atom_pro' || decalStyle === 'racing_vip') {
      ctx.fillStyle = decalStyle === 'racing_vip' ? '#f59e0b' : '#f8fafc';
      ctx.fillRect(114, 10, 10, 236);
      ctx.fillRect(132, 10, 10, 236);
      ctx.fillRect(314, 10, 8, 236);
      ctx.fillRect(326, 10, 8, 236);
      ctx.fillRect(436, 10, 8, 236);
      ctx.fillRect(448, 10, 8, 236);
    }

    if (decalStyle === 'atom_pro' || decalStyle === 'racing_vip') {
      const drawSideLogo = (cx: number, cy: number, flip = false) => {
        ctx.save();
        ctx.translate(cx, cy);
        if (flip) ctx.scale(-1, 1);
        ctx.fillStyle = decalStyle === 'racing_vip' ? '#f59e0b' : '#0ea5e9';
        ctx.beginPath();
        ctx.moveTo(-78, 14);
        ctx.lineTo(74, -22);
        ctx.lineTo(82, -6);
        ctx.lineTo(-70, 30);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 18px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ATOMARKER', 0, -16);
        ctx.restore();
      };
      drawSideLogo(128, 395, false);
      drawSideLogo(384, 395, true);

      ctx.save();
      ctx.translate(128, 195);
      ctx.fillStyle = 'rgba(10, 15, 22, 0.82)';
      ctx.fillRect(-44, -14, 88, 26);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(-44, -14, 88, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ATOMARKER', 0, 0);
      ctx.restore();
    }

    if (decalStyle === 'racing_vip') {
      ctx.fillStyle = '#111827';
      ctx.fillRect(16, 446, 224, 18);
      ctx.fillRect(272, 446, 224, 18);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(16, 442, 224, 4);
      ctx.fillRect(272, 442, 224, 4);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createWallTerminalTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 304);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 38px system-ui, sans-serif';
    ctx.fillText('ATOMARKER OS', 34, 68);
    ctx.fillStyle = '#f59e0b';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('ТЕРМИНАЛ УЛУЧШЕНИЙ И ТЮНИНГА', 34, 110);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(34, 140, 210, 128);
    ctx.fillRect(268, 140, 210, 128);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText('ФОРСУНКИ & ПЕНА', 52, 185);
    ctx.fillText('ЭМАЛЬ & ДИСКИ', 292, 185);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillText('Нажмите [E] или', 52, 224);
    ctx.fillText('кнопку «Терминал»', 52, 248);
    ctx.fillText('Кастомизация', 292, 224);
    ctx.fillText('клиентских авто', 292, 248);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createRoadTextures(): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    dCtx.fillStyle = '#20262e';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#9c9c9c';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Asphalt grain aggregate
    for (let i = 0; i < 9500; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 24 + Math.floor(Math.random() * 28);
      dCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 9})`;
      dCtx.fillRect(x, y, 2, 2);

      const bv = 100 + Math.floor(Math.random() * 55);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks
    dCtx.fillStyle = 'rgba(12, 15, 20, 0.22)';
    dCtx.fillRect(0, size * 0.18, size, size * 0.14);
    dCtx.fillRect(0, size * 0.68, size, size * 0.14);

    // Wet sheen variation
    rCtx.fillStyle = 'rgba(55, 55, 55, 0.45)';
    rCtx.fillRect(0, size * 0.16, size, size * 0.18);
    rCtx.fillRect(0, size * 0.66, size, size * 0.18);

    // Road edge solid white lines
    dCtx.fillStyle = '#cbd5e1';
    dCtx.fillRect(0, 14, size, 10);
    dCtx.fillRect(0, size - 24, size, 10);

    // Dashed yellow/white center divider
    dCtx.fillStyle = '#f59e0b';
    for (let x = 16; x < size; x += 128) {
      dCtx.fillRect(x, size / 2 - 6, 72, 12);
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 12, 1),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 12, 1),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 12, 1),
    };
  }

  public createGrassTextures(): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    diff.width = rough.width = size;
    diff.height = rough.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;

    dCtx.fillStyle = '#243d27';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const g = 50 + Math.floor(Math.random() * 44);
      const r = 24 + Math.floor(Math.random() * 24);
      const b = 22 + Math.floor(Math.random() * 20);
      dCtx.fillStyle = `rgb(${r},${g},${b})`;
      dCtx.fillRect(x, y, 2 + Math.random() * 2, 3 + Math.random() * 3);
    }

    for (let i = 0; i < 45; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const pr = 18 + Math.random() * 42;
      const grad = dCtx.createRadialGradient(px, py, 2, px, py, pr);
      grad.addColorStop(0, 'rgba(20, 40, 22, 0.25)');
      grad.addColorStop(1, 'rgba(20, 40, 22, 0)');
      dCtx.fillStyle = grad;
      dCtx.beginPath();
      dCtx.arc(px, py, pr, 0, Math.PI * 2);
      dCtx.fill();
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 16, 16),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 16, 16),
    };
  }

  public createFacadeTextures(level: 1 | 2 | 3): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    if (level === 1) {
      // Industrial concrete & corrugated metal siding
      dCtx.fillStyle = '#333b46';
      dCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#b0b0b0';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      for (let x = 0; x < size; x += 32) {
        dCtx.fillStyle = 'rgba(0,0,0,0.22)';
        dCtx.fillRect(x, 0, 5, size);
        bCtx.fillStyle = '#404040';
        bCtx.fillRect(x, 0, 5, size);
      }
      for (let i = 0; i < 3500; i++) {
        const v = 38 + Math.floor(Math.random() * 28);
        dCtx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.35)`;
        dCtx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
    } else {
      // Architectural composite Alucobond / brushed cladding panels
      dCtx.fillStyle = level === 3 ? '#141a24' : '#1f2937';
      dCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = level === 3 ? '#3a3a3a' : '#5e5e5e';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      dCtx.strokeStyle = '#090d14';
      dCtx.lineWidth = 4;
      bCtx.strokeStyle = '#242424';
      bCtx.lineWidth = 4;
      for (let x = 0; x <= size; x += 128) {
        dCtx.beginPath(); dCtx.moveTo(x, 0); dCtx.lineTo(x, size); dCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(x, 0); bCtx.lineTo(x, size); bCtx.stroke();
      }
      for (let y = 0; y <= size; y += 128) {
        dCtx.beginPath(); dCtx.moveTo(0, y); dCtx.lineTo(size, y); dCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();
      }
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 3, 2),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 3, 2),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 3, 2),
    };
  }

  public createGateSignTexture(label: string, accentHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#090e17';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.font = '900 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ATOMARKER', 178, 46);
    ctx.fillStyle = accentHex;
    ctx.fillText('AUTO SPA', 376, 46);

    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(label, 256, 92);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createBrickTextures(): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    // Mortar bed
    dCtx.fillStyle = '#9ca3af';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#2e2e2e';
    bCtx.fillRect(0, 0, size, size);

    const rows = 16;
    const cols = 8;
    const bh = size / rows;
    const bw = size / cols;
    const mortar = 4;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * bh;
        const tone = (r * 13 + c * 29) % 7;
        const red = 138 + tone * 7 + Math.floor(Math.random() * 14);
        const green = 54 + tone * 4 + Math.floor(Math.random() * 10);
        const blue = 42 + tone * 3 + Math.floor(Math.random() * 8);

        dCtx.fillStyle = `rgb(${red},${green},${blue})`;
        dCtx.fillRect(bx + mortar, by + mortar, bw - mortar * 2, bh - mortar * 2);

        rCtx.fillStyle = `rgb(${150 + tone * 6},${150 + tone * 6},${150 + tone * 6})`;
        rCtx.fillRect(bx + mortar, by + mortar, bw - mortar * 2, bh - mortar * 2);

        bCtx.fillStyle = `rgb(${185 + tone * 6},${185 + tone * 6},${185 + tone * 6})`;
        bCtx.fillRect(bx + mortar, by + mortar, bw - mortar * 2, bh - mortar * 2);
      }
    }

    // Subtle weathering speckles
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      dCtx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,220,190,0.05)';
      dCtx.fillRect(x, y, 2, 2);
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 3, 2),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 3, 2),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 3, 2),
    };
  }

  public createWoodDeckTextures(): PBRTextureSet {
    const size = 512;
    const diff = document.createElement('canvas');
    const rough = document.createElement('canvas');
    const bump = document.createElement('canvas');
    diff.width = rough.width = bump.width = size;
    diff.height = rough.height = bump.height = size;

    const dCtx = diff.getContext('2d')!;
    const rCtx = rough.getContext('2d')!;
    const bCtx = bump.getContext('2d')!;

    const planks = 8;
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph;
      const baseR = 112 + (p % 3) * 14;
      const baseG = 68 + (p % 3) * 9;
      const baseB = 38 + (p % 3) * 6;
      dCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      dCtx.fillRect(0, y0, size, ph);

      rCtx.fillStyle = `rgb(${120 + (p % 2) * 20},${120 + (p % 2) * 20},${120 + (p % 2) * 20})`;
      rCtx.fillRect(0, y0, size, ph);

      bCtx.fillStyle = '#9a9a9a';
      bCtx.fillRect(0, y0, size, ph);

      // Wood grain lines
      for (let g = 0; g < 18; g++) {
        const gy = y0 + Math.random() * (ph - 4);
        dCtx.fillStyle = 'rgba(42, 22, 10, 0.20)';
        dCtx.fillRect(0, gy, size, 1.5);
        bCtx.fillStyle = 'rgba(65, 65, 65, 0.35)';
        bCtx.fillRect(0, gy, size, 1.5);
      }

      // Plank seam
      dCtx.fillStyle = '#24140a';
      dCtx.fillRect(0, y0, size, 3);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(0, y0, size, 3);
    }

    return {
      map: this.configure(new THREE.CanvasTexture(diff), true, 2, 2),
      roughnessMap: this.configure(new THREE.CanvasTexture(rough), false, 2, 2),
      bumpMap: this.configure(new THREE.CanvasTexture(bump), false, 2, 2),
    };
  }

  public createCafeAwningTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const stripes = 12;
    const sw = c.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#fef3c7';
      ctx.fillRect(i * sw, 0, sw + 1, c.height);
    }
    // Scalloped shadow edge at bottom
    const grad = ctx.createLinearGradient(0, c.height - 32, 0, c.height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, c.height - 32, c.width, 32);
    return this.configure(new THREE.CanvasTexture(c), true, 2, 1);
  }

  public createFoodShopSignTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 224;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#140c08';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, c.width - 40, c.height - 40);

    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 16;
    ctx.font = '900 70px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef3c7';
    ctx.fillText('BURGER & COFFEE', c.width * 0.5, 86);

    ctx.shadowColor = '#ef4444';
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.fillStyle = '#fb923c';
    ctx.fillText('КАФЕ · ХОТ-ДОГИ · НАПИТКИ 24/7', c.width * 0.5, 164);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createMenuBoardTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, c.width - 12, c.height - 12);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText('МЕНЮ КАФЕ ATOMARKER', 28, 42);

    const items = [
      ['ШЕФ-БУРГЕР', '$5', '#f97316'],
      ['ХОТ-ДОГ ГРИЛЬ', '$3', '#facc15'],
      ['КАПУЧИНО XL', '$2', '#38bdf8'],
      ['ПОНЧИК ГЛАЗУРЬ', '$2', '#f472b6'],
    ];
    items.forEach(([name, price, col], idx) => {
      const y = 92 + idx * 40;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(36, y - 6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(name, 56, y);
      ctx.fillStyle = '#34d399';
      ctx.font = '800 24px monospace';
      ctx.fillText(price, 430, y);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createDrinkCoolerTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, c.width, c.height);

    // Header
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(10, 10, c.width - 20, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('COLD DRINKS', 128, 38);

    const colors = ['#ef4444', '#22c55e', '#f59e0b', '#38bdf8', '#a855f7', '#ec4899'];
    for (let shelf = 0; shelf < 5; shelf++) {
      const sy = 76 + shelf * 84;
      ctx.fillStyle = '#334155';
      ctx.fillRect(14, sy + 58, c.width - 28, 7);
      for (let b = 0; b < 6; b++) {
        const bx = 24 + b * 36;
        ctx.fillStyle = colors[(shelf + b) % colors.length];
        ctx.fillRect(bx, sy + 10, 24, 46);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(bx + 4, sy + 14, 5, 38);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }

  public createTaxiCheckerTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const sq = 32;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#111827' : '#facc15';
        ctx.fillRect(x * sq, y * sq, sq, sq);
      }
    }
    return this.configure(new THREE.CanvasTexture(c), true, 4, 1);
  }

  public createTaxiSignTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.fillStyle = '#111827';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI', c.width / 2, c.height / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    return tex;
  }
}
