import * as THREE from 'three';

export interface ArenaTextures {
  floorColor: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  shieldPattern: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  skyGradient: THREE.CanvasTexture;
}

export function createArenaTextures(maxAnisotropy: number): ArenaTextures {
  // 1. Engraved Ritual Dais Floor Albedo (SRGBColorSpace)
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 1024;
  floorCanvas.height = 1024;
  const fctx = floorCanvas.getContext('2d')!;

  const cx = 512;
  const cy = 512;

  // Base warm slate-travertine radial stone gradient
  const baseGrad = fctx.createRadialGradient(cx, cy, 40, cx, cy, 512);
  baseGrad.addColorStop(0, '#363b48');
  baseGrad.addColorStop(0.55, '#2b303c');
  baseGrad.addColorStop(0.88, '#222733');
  baseGrad.addColorStop(1, '#1a1e28');
  fctx.fillStyle = baseGrad;
  fctx.fillRect(0, 0, 1024, 1024);

  // Subtle weathered stone grain
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = 1 + Math.random() * 2.8;
    const bright = Math.random() > 0.5 ? 255 : 10;
    fctx.fillStyle = `rgba(${bright}, ${bright}, ${bright}, ${0.015 + Math.random() * 0.03})`;
    fctx.fillRect(x, y, r, r);
  }

  // Flagstone radial seams
  fctx.strokeStyle = 'rgba(12, 15, 22, 0.55)';
  fctx.lineWidth = 2.5;
  const ringRadii = [95, 195, 315, 425, 488];
  for (const r of ringRadii) {
    fctx.beginPath();
    fctx.arc(cx, cy, r, 0, Math.PI * 2);
    fctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    fctx.beginPath();
    fctx.moveTo(cx + Math.cos(a) * 95, cy + Math.sin(a) * 95);
    fctx.lineTo(cx + Math.cos(a) * 488, cy + Math.sin(a) * 488);
    fctx.stroke();
  }

  // Gilded Brass Astrolabe & Iphcedica Duel Rings
  fctx.strokeStyle = 'rgba(218, 178, 102, 0.52)';
  fctx.lineWidth = 3;
  fctx.beginPath();
  fctx.arc(cx, cy, 468, 0, Math.PI * 2);
  fctx.stroke();
  fctx.beginPath();
  fctx.arc(cx, cy, 452, 0, Math.PI * 2);
  fctx.stroke();

  // Center clash meridian line (X-axis dividing Player & Enemy halves)
  fctx.strokeStyle = 'rgba(218, 178, 102, 0.35)';
  fctx.lineWidth = 2;
  fctx.beginPath();
  fctx.moveTo(44, cy);
  fctx.lineTo(980, cy);
  fctx.stroke();

  // Duelist stance circles (North & South along duel axis)
  for (const offsetY of [-295, 295]) {
    fctx.strokeStyle = 'rgba(218, 178, 102, 0.65)';
    fctx.lineWidth = 2.5;
    fctx.beginPath();
    fctx.arc(cx, cy + offsetY, 68, 0, Math.PI * 2);
    fctx.stroke();

    fctx.strokeStyle = 'rgba(218, 178, 102, 0.28)';
    fctx.lineWidth = 1.5;
    fctx.beginPath();
    fctx.arc(cx, cy + offsetY, 92, 0, Math.PI * 2);
    fctx.stroke();
  }

  // Subtle geometric arcane ticks along outer ring
  fctx.strokeStyle = 'rgba(218, 178, 102, 0.42)';
  fctx.lineWidth = 2;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const inner = i % 6 === 0 ? 432 : 444;
    fctx.beginPath();
    fctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    fctx.lineTo(cx + Math.cos(a) * 468, cy + Math.sin(a) * 468);
    fctx.stroke();
  }

  // Inscribed geometric octagram in center
  fctx.strokeStyle = 'rgba(218, 178, 102, 0.22)';
  fctx.lineWidth = 2;
  for (let shift = 0; shift < 2; shift++) {
    fctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (shift * Math.PI) / 4;
      const px = cx + Math.cos(a) * 195;
      const py = cy + Math.sin(a) * 195;
      if (i === 0) fctx.moveTo(px, py);
      else fctx.lineTo(px, py);
    }
    fctx.stroke();
  }

  const floorColor = new THREE.CanvasTexture(floorCanvas);
  floorColor.colorSpace = THREE.SRGBColorSpace;
  floorColor.anisotropy = maxAnisotropy;

  // 2. Floor Micro-Relief Bump Map (Linear space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const g = 100 + Math.floor(Math.random() * 60);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(x, y, 2, 2);
  }
  bctx.strokeStyle = '#2a2a2a';
  bctx.lineWidth = 2;
  for (const r of ringRadii) {
    bctx.beginPath();
    bctx.arc(256, 256, r * 0.5, 0, Math.PI * 2);
    bctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    bctx.beginPath();
    bctx.moveTo(256 + Math.cos(a) * 47.5, 256 + Math.sin(a) * 47.5);
    bctx.lineTo(256 + Math.cos(a) * 244, 256 + Math.sin(a) * 244);
    bctx.stroke();
  }
  const floorBump = new THREE.CanvasTexture(bumpCanvas);
  floorBump.anisotropy = maxAnisotropy;

  // 3. Tileable Stone Bump Texture for Monoliths & Rocks
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sctx = stoneCanvas.getContext('2d')!;
  sctx.fillStyle = '#808080';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 90 + Math.floor(Math.random() * 80);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 3, 2);
  }
  const stoneBump = new THREE.CanvasTexture(stoneCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(2, 4);

  // 4. Arcane Hex/Rune Pattern for Shields & Barriers
  const shieldCanvas = document.createElement('canvas');
  shieldCanvas.width = 256;
  shieldCanvas.height = 256;
  const shctx = shieldCanvas.getContext('2d')!;
  shctx.clearRect(0, 0, 256, 256);
  const shGrad = shctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  shGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  shGrad.addColorStop(0.7, 'rgba(255,255,255,0.42)');
  shGrad.addColorStop(0.95, 'rgba(255,255,255,0.92)');
  shGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  shctx.fillStyle = shGrad;
  shctx.fillRect(0, 0, 256, 256);

  // Crisp concentric arcane hex lines
  shctx.strokeStyle = 'rgba(255,255,255,0.75)';
  shctx.lineWidth = 2;
  for (const r of [42, 82, 114]) {
    shctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const px = 128 + Math.cos(a) * r;
      const py = 128 + Math.sin(a) * r;
      if (i === 0) shctx.moveTo(px, py);
      else shctx.lineTo(px, py);
    }
    shctx.stroke();
  }
  const shieldPattern = new THREE.CanvasTexture(shieldCanvas);
  shieldPattern.colorSpace = THREE.SRGBColorSpace;
  shieldPattern.anisotropy = maxAnisotropy;

  // 5. Soft Radial Contact Shadow Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const cctx = shadowCanvas.getContext('2d')!;
  const cGrad = cctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  cGrad.addColorStop(0, 'rgba(5, 8, 14, 0.72)');
  cGrad.addColorStop(0.55, 'rgba(5, 8, 14, 0.32)');
  cGrad.addColorStop(1, 'rgba(5, 8, 14, 0)');
  cctx.fillStyle = cGrad;
  cctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // 6. Twilight Dusk Sky Dome Gradient
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 64;
  skyCanvas.height = 512;
  const skctx = skyCanvas.getContext('2d')!;
  const skGrad = skctx.createLinearGradient(0, 0, 0, 512);
  skGrad.addColorStop(0.0, '#090e1c');
  skGrad.addColorStop(0.32, '#131d33');
  skGrad.addColorStop(0.52, '#222b42');
  skGrad.addColorStop(0.64, '#363344');
  skGrad.addColorStop(0.74, '#242331');
  skGrad.addColorStop(1.0, '#121520');
  skctx.fillStyle = skGrad;
  skctx.fillRect(0, 0, 64, 512);
  const skyGradient = new THREE.CanvasTexture(skyCanvas);
  skyGradient.colorSpace = THREE.SRGBColorSpace;

  return {
    floorColor,
    floorBump,
    stoneBump,
    shieldPattern,
    contactShadow,
    skyGradient,
  };
}

export function disposeArenaTextures(textures: ArenaTextures): void {
  textures.floorColor.dispose();
  textures.floorBump.dispose();
  textures.stoneBump.dispose();
  textures.shieldPattern.dispose();
  textures.contactShadow.dispose();
  textures.skyGradient.dispose();
}
