import * as THREE from 'three';
import { Module, ink, metal, outline, plate, printMap } from './coreKit';
import { leather } from './finish';

const pi = Math.PI;
type Paint = (ctx: CanvasRenderingContext2D) => void;

function printed(w: number, h: number, draw: Paint, density = 24, metallic = 0.12) {
  return new THREE.MeshStandardMaterial({
    map: printMap(w, h, density, draw),
    metalness: metallic,
    roughness: 0.49,
  });
}

// Masked traces, pairs of exposed vias and silkscreen outlines on both faces.
// Resist, ink and the metal component leads occupy separate depth layers.
function pcb(p: Module, w: number, h: number, name: string, dark = false) {
  p.box(p.m.substrate, 0, 0, 0, w, h, 1.2, 0.22);
  const width = w - 0.42,
    height = h - 0.42;
  for (const side of [-1, 1]) {
    const mask = printed(
      width,
      height,
      (c) => {
        c.fillStyle = dark ? '#133630' : '#07524f';
        c.fillRect(0, 0, width, height);
        c.translate(width / 2, height / 2);
        c.strokeStyle = '#8abcb1';
        c.lineWidth = 0.09;
        c.strokeRect(-width / 2 + 0.58, -height / 2 + 0.58, width - 1.16, height - 1.16);
        // Route narrow buses in groups, with 45 degree bends to the pad rows.
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            c.save();
            c.scale(i, j);
            for (let k = 0; k < 21; k++) {
              const u = k * 0.445 + 0.45 + Math.floor(k / 5) * 0.34;
              const y = height / 2 - 2.1 - u * 0.86;
              const x = width / 2 - 1.1 - u * 0.69;
              const change = 1 + (i * j === side ? 3 : 1.45) + (k % 5) * 0.14;
              c.beginPath();
              c.moveTo(u * 0.34, 0.46);
              c.lineTo(u * 0.34, y - change);
              c.lineTo(u * 0.34 + change, y);
              c.lineTo(x, y);
              c.strokeStyle = k % 5 ? '#338476' : '#b59c54';
              c.lineWidth = k % 5 ? 0.105 : 0.135;
              c.stroke();
              c.fillStyle = '#d1ab5c';
              c.beginPath();
              c.arc(x, y, 0.165, 0, 2 * pi);
              c.fill();
              c.fillStyle = '#0f242a';
              c.beginPath();
              c.arc(x, y, 0.084, 0, 2 * pi);
              c.fill();
            }
            c.restore();
          }
        c.strokeStyle = '#c2d5c8';
        c.lineWidth = 0.08;
        for (let y = 3; y < height - 4; y += 5) {
          const x = -width / 2 + 1.1;
          const t = y - height / 2;
          c.strokeRect(x, t, 2.3, 3.8);
          ink(c, 'R' + Math.round(26 + y * 2), x + 2.7, t + 0.79, 0.65);
          for (let n = 0; n < 4; n++) {
            c.fillStyle = '#ddc483';
            c.fillRect(width / 2 - 1.65, t + n * 0.97, 0.68, 0.4);
          }
        }
        ink(c, name + (side > 0 ? ' A1' : ' B2'), -width / 2 + 4, 1.9 - height / 2, 0.92, '#eef2da', 600);
        ink(c, '94V-0   F35', width / 2 - 4, height / 2 - 1.18, 0.83, '#e4e8cf', 500, 'right');
      },
      18,
      0.28
    );
    p.face(0, 0, side * 0.605, side < 0 ? pi : 0, () => p.plane(mask, 0, 0, 0, width, height));
  }
}

// Components use a face-local origin on the solder mask, +Z out.
function chip(p: Module, x: number, y: number, w: number, h: number, label = '') {
  const m = p.m;
  p.box(m.black, x, y, 0.53, w, h, 0.88, 0.13);
  p.disc(m.dark, x - w / 2 + 0.66, y + h / 2 - 0.66, 0.974, 0.28, 0.02, 12);
  for (const side of [-1, 1]) {
    const n = Math.floor((h - 1) / 0.64);
    for (let j = 0; j < n; j++) {
      const v = y + (j - (n - 1) / 2) * 0.64;
      p.box(m.alloy, x + side * (w / 2 + 0.27), v, 0.08, 0.8, 0.3, 0.16);
      p.box(m.chrome, x + side * (w / 2 + 0.065), v, 0.28, 0.22, 0.27, 0.43);
    }
  }
  if (label) {
    const mark = printed(
      w - 1,
      h * 0.51,
      (c) => {
        c.fillStyle = '#24262a';
        c.fillRect(0, 0, w, h);
        ink(c, label, (w - 1) / 2, h * 0.26, Math.min(w / 6, h / 4), '#c3c5c2', 600, 'center');
        ink(c, 'F35  08K', (w - 1) / 2, h * 0.44, Math.min(w / 10, h / 8), '#9c9e9e', 500, 'center');
      },
      44
    );
    p.plane(mark, x, y, 0.984, w - 1, h * 0.51);
  }
}

function passives(p: Module, x: number, y: number, columns: number, rows: number) {
  const m = p.m;
  for (let i = 0; i < columns; i++)
    for (let j = 0; j < rows; j++) {
      const u = x + i * 2.6,
        v = y - j * 1.26;
      p.box(m.chrome, u, v, 0.195, 1.89, 0.78, 0.39);
      p.box((i + j) % 3 ? m.ceramic : m.rubber, u, v, 0.26, 1.18, 0.81, 0.5);
    }
}

function socket(p: Module, x: number, y: number, n: number) {
  const m = p.m;
  p.box(m.ceramic, x, y, 0.45, n * 0.67 + 1.7, 2.8, 0.9, 0.12);
  p.box(m.black, x, y + 0.26, 0.94, n * 0.67 + 0.55, 1.66, 0.38, 0.09);
  for (let k = 0; k < n; k++) p.box(m.gold, x + (k - (n - 1) / 2) * 0.67, y - 0.44, 0.99, 0.31, 1.9, 0.3);
}

function processor() {
  const p = new Module(6, -4, -12.5);
  const m = p.m;
  pcb(p, 44, 40, 'FORMA   ·   ISP-35');
  for (const side of [-1, 1])
    p.face(0, 0, side * 0.61, side < 0 ? pi : 0, () => {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          p.disc(m.gold, i * 19.25, j * 17.2, 0.06, 1.86, 0.12);
          p.disc(m.dark, i * 19.25, j * 17.2, 0.88, 1.46, 1.68, 6);
          p.bolt(i * 19.25, j * 17.2, 1.6865, 1.12, 0.73 * j + i);
        }
      if (side > 0) {
        p.box(m.dark, -3.2, 0.2, 0.25, 16, 16, 0.5, 0.28);
        p.box(m.black, -3.2, 0.2, 0.95, 15, 15, 1.12, 0.35);
        const mark = printed(
          13.8,
          13.8,
          (c) => {
            c.fillStyle = '#212326';
            c.fillRect(0, 0, 13.8, 13.8);
            ink(c, 'FORMA', 6.9, 5.7, 2.43, '#d0d1cd', 700, 'center');
            ink(c, 'I S P    /    F 7', 6.9, 7.5, 1.11, '#c0c1bc', 500, 'center');
            ink(c, 'GA24   81-302', 6.9, 11, 0.85, '#aeb1af', 500, 'center');
            c.fillStyle = '#d0d1cd';
            c.fillRect(0.42, 0.42, 0.66, 0.66);
          },
          40
        );
        p.plane(mark, -3.2, 0.2, 1.514, 13.8, 13.8);
        chip(p, 11.9, 5, 8.8, 9.5, 'DDR4');
        chip(p, 11.9, -6.4, 8.8, 9.5);
        socket(p, -1.4, -15.4, 32);
        socket(p, 7.7, 14.4, 19);
        passives(p, -18.7, 11.5, 3, 6);
        passives(p, -10.2, 12.8, 5, 3);
        passives(p, -9.5, -9.5, 6, 2);
        chip(p, -16.4, -4.2, 5.7, 8.7);
        passives(p, -18.6, -10.3, 3, 3);
        passives(p, 18.9, 9.4, 1, 14);
      } else {
        p.box(m.dark, 2, 2, 0.34, 20, 17, 0.65, 0.44);
        p.box(m.alloy, 2, 2, 0.86, 19, 16, 0.53, 0.33);
        for (let k = 0; k < 12; k++) p.box(m.chrome, -5.7 + 1.4 * k, 2, 1.36, 0.6, 10, 0.63, 0.095);
        for (const i of [-1, 1])
          for (const j of [-1, 1]) p.bolt(2 + i * 7.9, 2 + j * 6.5, 1.13, 0.73, 0.59 * i + j);
        socket(p, -8.5, 14, 19);
        socket(p, 5.9, -15.4, 25);
        passives(p, 3.5, 14.5, 5, 2);
        passives(p, -4, -8.7, 9, 3);
        passives(p, 14.8, 10, 2, 12);
        chip(p, -14.2, 3, 8, 11.4, 'DMA');
        chip(p, -13.7, -8.6, 5.5, 6.4);
      }
    });
  return p.build();
}

function sensor() {
  const p = new Module(6, -4, -7.5);
  const m = p.m;
  pcb(p, 38, 26, 'CMOS  24M', true);
  p.box(m.dark, 0, 0, 1, 37.65, 25.6, 0.76, 0.34);
  p.box(m.black, 0, 0, 1.48, 36.7, 24.67, 0.91, 0.32);
  p.rim(m.gold, 1.94, 34.48, 23.62, 0.26, 31.8, 21.4, 0.3, 0.04);
  p.rim(m.void, 2.19, 31.8, 21.4, 0.62, 30.2, 19.82, 0.18);
  for (const i of [-1, 1]) {
    for (let k = -32; k <= 32; k++) p.box(m.gold, k * 0.46, i * 10.7, 2.17, 0.19, 1.08, 0.23);
    for (let k = -19; k <= 19; k++) p.box(m.gold, i * 16, k * 0.5, 2.17, 1.05, 0.2, 0.23);
    for (const j of [-1, 1]) {
      p.bolt(i * 17.58, j * 10.97, 1.94, 0.73, 0.65 * i + j);
      p.disc(m.gold, i * 17.65, j * 8.98, 1.96, 0.42, 0.06);
    }
  }
  const die = new THREE.MeshPhysicalMaterial({
    metalness: 0.49,
    roughness: 0.18,
    clearcoat: 0.78,
    clearcoatRoughness: 0.11,
    iridescence: 0.78,
    iridescenceIOR: 1.65,
    iridescenceThicknessMinimum: 250,
    iridescenceThicknessMaximum: 430,
    map: printMap(30.3, 19.92, 30, (c) => {
      const light = c.createLinearGradient(3, 20, 25, -2);
      light.addColorStop(0, '#1a254f');
      light.addColorStop(0.28, '#3c4689');
      light.addColorStop(0.44, '#1c6687');
      light.addColorStop(0.63, '#299594');
      light.addColorStop(0.82, '#174a6e');
      light.addColorStop(1, '#433874');
      c.fillStyle = light;
      c.fillRect(0, 0, 31, 20);
      c.fillStyle = '#0b101831';
      for (let k = 0; k < 310; k++) {
        c.fillRect(0.1 * k, 0, 0.025, 20);
        c.fillRect(0, 0.1 * k, 31, 0.025);
      }
    }),
  });
  p.plane(die, 0, 0, 2.46, 30.3, 19.92);
  p.face(0, 0, -0.61, pi, () => {
    for (const i of [-1, 1]) {
      p.box(m.dark, 0, 9 * i, 0.37, 30, 3.37, 0.74, 0.16);
      p.box(m.void, 0, 9 * i, 1.15, 28, 2.86, 1.34, 0.2);
      for (let j = -19; j <= 19; j++) p.box(m.gold, j * 0.675, 9 * i, 1.84, 0.34, 2.14, 0.1);
      for (const j of [-1, 1]) {
        p.disc(m.gold, i * 17, j * 10.8, 0.035, 1.02, 0.07);
        p.bolt(i * 17, j * 10.8, 0.07, 0.82);
      }
      chip(p, 9 * i, 0, 6.8, 9.4, i > 0 ? 'AFE' : '');
      passives(p, i * 15.9, 5.9, 1, 10);
    }
    passives(p, -2.55, 4.1, 3, 8);
  });
  return p.build();
}

function filter() {
  const p = new Module(6, -4, 7);
  const m = p.m;
  // Deep baffled surround, with independent gaskets and retaining lips.
  p.rim(m.black, 0, 38, 26, 7.5, 33.6, 21.65, 1.6, 0.18);
  p.rim(m.void, 0, 33.7, 21.75, 1.85, 32.35, 20.36, 0.66);
  for (const side of [-1, 1])
    p.face(0, 0, 0, side < 0 ? pi : 0, () => {
      for (let k = 0; k < 4; k++)
        p.rim(m.rubber, 1.11 + k * 0.79, 33.75, 21.8, 0.35, 32.8, 20.8, 0.55, 0.055);
      p.rim(m.dark, 4, 37.5, 25.5, 0.5, 33.42, 21.6, 1.2, 0.11);
      p.rim(m.black, 4.51, 37.15, 25.15, 0.58, 33.9, 22.05, 1.45, 0.18);
      p.rim(m.copper, 0.92, 32.9, 20.86, 0.11, 32.19, 20.22, 0.25, 0.025);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) p.bolt(i * 17.77, j * 11.69, 4.7965, 0.68, 0.5 * i + j);
    });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x488f99,
    metalness: 0.19,
    roughness: 0.12,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    clearcoat: 1,
    clearcoatRoughness: 0.09,
    iridescence: 0.81,
    iridescenceIOR: 1.44,
    iridescenceThicknessMinimum: 160,
    iridescenceThicknessMaximum: 360,
  });
  p.box(glass, 0, 0, 0, 32.54, 20.52, 1.58, 0.25);
  return p.build();
}

function shutter() {
  const p = new Module(6, -4, -1.5);
  const m = p.m;
  const satin = metal(0x363a41, 0.41, 0.46);
  const graphite = metal(0x292c32, 0.54, 0.44);
  p.rim(m.black, 0, 44, 38, 4.6, 34, 22.5, 1.65, 0.19);
  // Adjacent leaves overlap in both height and depth, so the exposure slot
  // stays light-tight when seen on edge with the filter taken out.
  for (let k = 0; k < 6; k++) {
    const z = (k - 2.5) * 0.195;
    const y = (k - 2.5) * 3.8;
    p.box(k % 2 ? satin : graphite, 0, y, z, 34.7, 4.4, 0.17, 0.065);
    p.box(m.void, 0, y - 2.12, z + 0.09, 34.6, 0.11, 0.025);
    for (const i of [-1, 1]) {
      p.disc(m.dark, 15.59 * i, y, z + 0.11, 0.43, 0.09, 14);
      p.disc(m.black, 15.59 * i, y, z + 0.18, 0.19, 0.06, 12);
    }
  }
  for (const side of [-1, 1])
    p.face(0, 0, 0, side < 0 ? pi : 0, () => {
      p.rim(m.dark, 2.42, 43, 37, 0.29, 33.6, 21.9, 1.27, 0.08);
      p.rim(m.rubber, 2.87, 36.7, 24.65, 0.67, 32.9, 21.11, 0.61, 0.1);
      p.rim(m.void, 3.34, 35.1, 23.2, 0.32, 33.07, 21.23, 0.54, 0.065);
      for (const i of [-1, 1]) {
        // Stamped linkages and two eccentric cams per shutter curtain.
        const y = i * 15.17;
        p.box(m.black, 3.2 * i, y, 2.79, 20, 4.04, 0.48, 0.21);
        p.box(m.alloy, i * 3.7, y, 3.05, 18.7, 1.35, 0.22, 0.09, i * 0.121);
        for (const j of [-1, 1]) {
          const x = i * 3.7 + j * 8.83;
          const v = y + i * j * 1.055;
          p.disc(m.dark, x, v, 3.14, 1.21, 0.25, 18);
          p.disc(m.gold, x, v, 3.28, 0.65, 0.16, 16);
          p.disc(m.void, x, v, 3.38, 0.28, 0.07, 12);
          p.bolt(i * 19.75, j * 16.74, 2.56, 1.1, i * 0.27 + j);
        }
        p.box(m.black, i * 19.6, 0, 2.86, 2.65, 27.5, 0.61, 0.2);
        p.box(m.dark, i * 19.6, 0, 3.21, 0.85, 18.5, 0.09);
        const x = -i * 13.37;
        p.disc(m.black, x, y, 2.71, 2.76, 0.27, 32);
        p.disc(m.copper, x, y, 2.95, 2.22, 0.3, 32);
        for (let k = 0; k < 17; k++) {
          const a = (2 * pi * k) / 17;
          p.box(m.copper, x + 2.33 * Math.cos(a), y + 2.33 * Math.sin(a), 2.95, 0.51, 0.42, 0.3, 0, a);
        }
        p.disc(m.dark, x, y, 3.16, 1.64, 0.21);
        p.bolt(x, y, 3.24, 0.91, i * 0.77);
      }
    });
  return p.build();
}

function frame() {
  const p = new Module(6, -5, -1.5);
  const m = p.m;
  const magnesium = metal(0x777c80, 0.43, 0.77);
  // The bore is offset 1 mm vertically to line up with the optical axis.
  // These exact limiting walls clear x [-17,29], y [-25,17] throughout Z.
  function casting(w: number, h: number, clearance: number) {
    const s = outline(w, h, 2.35);
    s.holes.push(outline(46 + clearance, 42 + clearance, 0, 0, 1));
    for (const i of [-1, 1]) {
      for (const y of [-24, 24.7]) {
        const hole = new THREE.Path();
        hole.absarc(i * 26, y, 1.48, 0, 2 * pi);
        s.holes.push(hole);
      }
      for (const j of [-1, 1]) {
        s.holes.push(outline(2.74, 11.5, 1.17, i * 26.35, j * 10.4 + 1));
      }
      s.holes.push(outline(12.3, 3.25, 1.13, i * 14.68, -24.3));
      s.holes.push(outline(11.51, 2.47, 0.84, i * 12.4, 25.1));
    }
    return s;
  }
  p.add(magnesium, plate(casting(59.46, 57.46, 0.54), 23.8, 0.27), 0, 0, 0);
  for (const side of [-1, 1])
    p.face(0, 0, 0, side < 0 ? pi : 0, () => {
      p.add(m.dark, plate(casting(58.62, 56.67, 0.81), 1.14, 0.135), 0, 0, 12.47);
      for (const i of [-1, 1]) {
        p.box(m.alloy, i * 23.94, 1, 13.27, 0.88, 42, 0.46, 0.15);
        p.box(m.dark, 0, 1 + i * 21.9, 13.27, 46, 0.94, 0.46, 0.15);
        p.disc(m.black, i * 26.6, 1, 13.1, 1.58, 0.16);
        p.bolt(i * 26.6, 1, 13.18, 1.21, 0.4 * i);
        for (const y of [-24, 24.7]) {
          p.disc(m.alloy, i * 26, y, 13.1, 2.18, 0.18, 32, 1.9);
          p.bolt(i * 26, y, 13.187, 1.61, y * 0.21 + i);
        }
      }
      p.box(m.rubber, 0, -24.8, 13.2, 12.5, 3.68, 0.32, 0.14);
      for (let i = -4; i <= 4; ++i) p.box(m.gold, i * 1.23, -24.8, 13.37, 0.72, 2.6, 0.23);
      p.box(m.black, 0, 25.34, 13.18, 9.86, 2.47, 0.33, 0.08);
      p.box(m.orange, 0, 25.34, 13.39, 2.45, 0.83, 0.1);
    });
  return p.build();
}

function battery() {
  const p = new Module(-43.5, -5, -1.5);
  const m = p.m;
  const polymer = metal(0x26282a, 0.65, 0.055);
  p.box(m.rubber, -0.4, 0, 0, 37.8, 57.6, 2.78, 0.91);
  for (const side of [-1, 1]) {
    p.box(polymer, -0.4, 0, side * 6.89, 38.2, 58, 11.62, 1.35);
    p.face(0, 0, 12.69 * side, side < 0 ? pi : 0, () => {
      for (const i of [-1, 1]) {
        p.box(m.black, 16.9 * i - 0.4 * side, 0, 0.31, 1.23, 47, 1, 0.36);
        p.box(m.rubber, -0.4 * side, 26.13 * i, 0.18, 24, 1.49, 0.65, 0.32);
      }
      p.box(m.void, 0, 0, 0.046, 30.5, 47.3, 0.15, 0.07);
      const foil = printed(
        30,
        47,
        (c) => {
          const accent = '#ff6729',
            pale = '#e3e4df',
            gray = '#a5aaad';
          c.fillStyle = '#1b1d1f';
          c.fillRect(0, 0, 30, 47);
          c.fillStyle = accent;
          c.fillRect(0, 0, 30, 1.5);
          c.fillRect(2, 20.3, 26, 0.2);
          c.beginPath();
          c.moveTo(25, 3.8);
          c.lineTo(28, 6);
          c.lineTo(25, 8.2);
          c.fill();
          ink(c, 'FORMA', 2, 7.5, 4.1, pale, 700);
          ink(c, 'BATTERY PACK', 2.1, 10.2, 1.65, gray, 600);
          ink(c, 'BP–35', 2, 16.5, 4.35, accent, 700);
          ink(c, 'Li-ion', 27.9, 16.5, 2.65, pale, 600, 'right');
          ink(c, '7.2 V     1800 mAh     13 Wh', 2.1, 19, 1.59, pale, 500);
          ink(c, 'RECHARGEABLE', 2, 24.2, 1.86, pale, 700);
          ink(c, 'Lithium-ion battery pack', 2, 26.8, 1.6, gray);
          ink(c, 'For use with FORMA 35', 2, 29, 1.6, gray);
          ink(c, 'F 3 5    /    6 9 7 3   0 5 2 8', 2, 44.1, 1.54, pale);
          c.fillStyle = '#d1d4d4';
          c.fillRect(2, 34, 26, 7.5);
          c.fillStyle = '#151717';
          for (let x = 3, n = 0; x < 26.7; ++n) {
            const w = 0.15 + ((n * 11) % 5) * 0.098;
            c.fillRect(x, 34.68, w, 6.17);
            x += w + 0.17 + (n % 3) * 0.065;
          }
        },
        25
      );
      p.plane(foil, 0, 0, 0.135, 30, 47);
      p.box(m.orange, 0, 26.13, 0.48, 9.3, 1.44, 0.56, 0.18);
    });
  }
  p.face(18.68, 0, 0, pi / 2, () => {
    p.box(m.rubber, 0, 15, 0.32, 20.8, 13.8, 0.68, 0.26);
    for (let j = -2; j <= 2; j++) {
      p.box(m.void, j * 3.91, 15, 0.65, 3.22, 11.63, 0.22);
      p.box(m.gold, j * 3.91, 15, 0.74, 2.1, 8.4, 0.16, 0.075);
    }
    for (const i of [-1, 1]) p.box(m.rubber, 7.4 * i, -9, 0.36, 3, 26, 0.75, 0.29);
  });
  return p.build();
}

function door() {
  const p = new Module(-66.5, -5, -1.5, undefined, -pi / 2);
  const m = p.m;
  const skin = outline(26.56, 57.56, 0.34);
  skin.holes.push(outline(10.84, 17.84, 2.85, 0, -13));
  p.add(leather(), plate(skin, 5.21, 0.22), 0, 0, 0.895);
  p.box(m.black, 0, 0, -1.86, 26, 56.9, 0.79, 0.39);
  p.box(m.void, 0, -13, 0, 11.3, 18.8, 5.78, 0.91);
  p.box(m.dark, 0, -10.6, 2.94, 8.94, 9.91, 0.89, 0.44);
  for (let i = -2; i <= 2; ++i) p.box(m.black, 0, -10.6 + i * 1.39, 3.41, 6.76, 0.59, 0.18, 0.07);
  for (const i of [-1, 1]) {
    p.box(m.alloy, i * 0.92, -18.34, 2.95, 2.54, 0.59, 0.21, 0.08, 0.8 * i);
  }
  p.face(0, 0, -2.25, pi, () => {
    p.box(m.dark, 0, 0, 0.18, 22.8, 53.3, 0.4, 0.16);
    p.box(m.rubber, 0, -11.3, 0.61, 18.5, 21.6, 1.16, 0.35);
    for (const i of [-1, 1]) {
      p.box(m.alloy, i * 4.63, 12.12, 0.74, 4.16, 18.26, 0.79, 0.25);
      p.box(m.chrome, i * 4.63, 8.12, 1.12, 3.94, 9.37, 0.26, 0.11);
      for (const j of [-1, 1]) p.bolt(i * 9.13, j * 24.6, 0.38, 1.06, i * 0.67 + j);
    }
  });
  return p.build();
}

function ports() {
  const p = new Module(67, -5, -1.5, undefined, pi / 2);
  const m = p.m;
  // The leather and metal escutcheon have independent cutouts. Contacts
  // are mounted on tongues inside each well, behind the shell surface.
  const skin = outline(26.56, 57.56, 0.34);
  skin.holes.push(outline(17.63, 47.83, 4.17));
  p.add(leather(), plate(skin, 4.87, 0.22), 0, 0, 0.565);
  p.box(m.void, 0, 0, -1.81, 24.77, 54.54, 0.78, 0.33);
  const panel = outline(17.19, 47.39, 3.95);
  const usb = outline(9.92, 4.57, 2.18, 0, 0);
  const audio = new THREE.Path();
  audio.absarc(0, 13.53, 3.49, 0, 2 * pi);
  const hdmi = new THREE.Shape();
  hdmi.moveTo(-5.36, -10.8);
  hdmi.lineTo(5.36, -10.8);
  hdmi.lineTo(5.36, -14.15);
  hdmi.lineTo(3.91, -15.58);
  hdmi.lineTo(-3.91, -15.58);
  hdmi.lineTo(-5.36, -14.15);
  hdmi.closePath();
  panel.holes.push(usb, hdmi, audio);
  p.add(m.black, plate(panel, 4.27, 0.17), 0, 0, 0.639);
  const usbShell = outline(9.18, 3.9, 1.89);
  usbShell.holes.push(outline(8.54, 3.26, 1.57));
  p.add(m.alloy, plate(usbShell, 3.96, 0.04), 0, 0, 0.49);
  const jack = new THREE.Shape();
  jack.absarc(0, 0, 3.01, 0, 2 * pi);
  const bore = new THREE.Path();
  bore.absarc(0, 0, 1.86, 0, 2 * pi);
  jack.holes.push(bore);
  p.add(m.dark, plate(jack, 4.19, 0.13), 0, 13.53, 0.67);
  p.add(m.chrome, new THREE.RingGeometry(1.9, 2.19, 36), 0, 13.53, 2.773);
  p.box(m.gold, 0.16, 13.53, -1.39, 0.75, 3.6, 0.18);
  p.box(m.dark, 0, -11.29, 0.55, 9.88, 0.3, 3.96);
  p.box(m.dark, 0, -15.09, 0.55, 7.87, 0.3, 3.96);
  for (const i of [-1, 1]) {
    p.box(m.dark, i * 4.87, -12.55, 0.55, 0.25, 2.74, 3.96);
    p.box(m.dark, i * 4.38, -14.45, 0.55, 0.26, 1.62, 3.96, 0, -i * 0.72);
    p.bolt(0, i * 21.1, 2.777, 0.94, i * 0.73);
    p.box(m.black, 0, i * 7.1, -2.53, 17, 8.97, 0.94, 0.31);
    for (let j = -5; j <= 5; j++) p.box(m.gold, j * 1.29, i * 7.1, -2.97, 0.75, 5.24, 0.06);
  }
  for (const [y, width, name] of [
    [0, 6.5, 'USB-C'],
    [-13.05, 7.5, 'HDMI'],
    [13.53, 0, 'MIC'],
  ] as const) {
    const id = printed(
      8.3,
      2.24,
      (c) => {
        c.fillStyle = '#232529';
        c.fillRect(0, 0, 8.3, 2.24);
        ink(c, name, 4.15, 1.79, 1.83, '#d4d6d6', 600, 'center');
      },
      48
    );
    p.plane(id, 0, y - (width ? 4.55 : 5.37), 2.783, 8.3, 2.24);
    if (!width) continue;
    p.box(m.black, 0, y, 0.28, width, 0.77, 3.55, 0.09);
    for (let k = -5; k <= 5; ++k) p.box(m.gold, (width * k) / 12, y, 1.64, 0.245, 0.83, 0.98);
  }
  return p.build();
}

function ribbon(p: Module) {
  // The flex folds over the soldered components. Lay out UVs along the bend
  // so the copper runs remain parallel as they enter either connector.
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.3, -22, 1),
    new THREE.Vector3(-6.3, -20.5, 1.6),
    new THREE.Vector3(-6.3, -18, 6.7),
    new THREE.Vector3(-6.3, -13.4, 8.4),
    new THREE.Vector3(-6.3, -3.4, 8.4),
    new THREE.Vector3(-6.3, 0.25, 6.7),
    new THREE.Vector3(-6.3, 1.9, 1.6),
    new THREE.Vector3(-6.3, 3.4, 1),
  ]);
  const foil = printed(
    7,
    34,
    (c) => {
      c.fillStyle = '#aa4214';
      c.fillRect(0, 0, 7, 34);
      c.fillStyle = '#e89538';
      for (let i = 0; i < 10; i++) c.fillRect(0.35 + i * 0.667, 0, 0.3, 34);
      c.fillStyle = '#f6c573';
      c.fillRect(0, 14, 7, 5);
      ink(c, 'FPC  08', 3.5, 16.99, 1.29, '#642b13', 600, 'center');
    },
    24,
    0.48
  );
  foil.side = THREE.DoubleSide;
  const flex = new THREE.PlaneGeometry(7, 1, 1, 32);
  const v = flex.getAttribute('position');
  for (let k = 0; k <= 32; k++) {
    const q = path.getPointAt(1 - k / 32);
    v.setXYZ(2 * k, q.x - 3.5, q.y, q.z);
    v.setXYZ(2 * k + 1, q.x + 3.5, q.y, q.z);
  }
  flex.computeVertexNormals();
  p.add(foil, flex, 0, 0, 0);
  socket(p, -6.3, -22, 11);
  socket(p, -6.3, 3.4, 11);
}

function board() {
  const p = new Module(50, -5, -1.5);
  const m = p.m;
  pcb(p, 28, 58, 'PWR-35  /  DC');
  for (const side of [-1, 1])
    p.face(0, 0, 0.61 * side, side < 0 ? pi : 0, () => {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          p.disc(m.gold, i * 11.24, j * 26.1, 0.1, 1.9, 0.2);
          p.disc(m.dark, i * 11.24, j * 26.1, 1.43, 1.47, 2.63, 6);
          p.bolt(i * 11.24, j * 26.1, 2.73, 1.2, 0.5 * i + j);
        }
      if (side > 0) {
        for (const i of [-1, 1]) {
          const x = i * 5.92,
            y = 16.51;
          p.box(m.rubber, x, y, 0.65, 10.53, 10.6, 1.25, 0.46);
          p.disc(m.chrome, x, y, 6.64, 4.71, 11.88, 40);
          p.disc(m.black, x, y, 6.1, 4.86, 9.83, 40);
          p.disc(m.dark, x, y, 11.96, 4.85, 0.42, 40);
          p.disc(m.alloy, x, y, 12.58, 4.66, 0.62, 40, 4.32);
          for (let k = 0; k < 3; k++) {
            const a = (k * 2 * pi) / 3;
            p.box(m.dark, x + Math.cos(a) * 1.92, y + Math.sin(a) * 1.92, 12.864, 3.84, 0.23, 0.051, 0, a);
          }
          passives(p, x - 2.55, 8.7, 3, 2);
        }
        p.disc(m.dark, 5.63, -0.87, 0.56, 5.73, 1.12, 36);
        p.add(m.rubber, new THREE.TorusGeometry(3.42, 1.55, 12, 36), 5.63, -0.87, 2.41);
        for (let k = 0; k < 18; ++k) {
          const a = (2 * pi * k) / 18;
          const coil = new THREE.TorusGeometry(1.81, 0.29, 6, 16).rotateX(pi / 2).rotateZ(a);
          p.add(m.copper, coil, 5.63 + 3.42 * Math.cos(a), -0.87 + 3.42 * Math.sin(a), 2.41);
        }
        passives(p, -10.21, -0.28, 4, 4);
        passives(p, -10.21, -15.63, 4, 2);
        chip(p, -6.3, -9.77, 7, 7.2);
        chip(p, 5.37, -13.57, 7, 8.7, 'PWM');
        passives(p, 2, -20.62, 4, 4);
        ribbon(p);
      } else {
        // Pair of shield cans on the underside, with the bus connector between.
        for (const i of [-1, 1]) {
          p.box(m.dark, -0.33, i * 15.4, 0.91, 20.7, 14.6, 1.79, 0.41);
          p.box(m.alloy, -0.33, i * 15.4, 5.38, 19.5, 13.53, 9.47, 0.51);
          p.box(m.chrome, -0.33, i * 15.4, 10.2, 19.83, 13.85, 0.98, 0.27);
          for (let j = -3; j <= 3; ++j) p.box(m.dark, j * 1.9, i * 15.4, 10.68, 0.78, 7, 0.14, 0.05);
          for (const j of [-1, 1]) p.bolt(j * 7.6 - 0.33, i * 15.4, 10.69, 0.87, i + j * 0.17);
          passives(p, -7.3, i * 25.1 + 0.63, 6, 2);
        }
        p.box(m.black, 0, 0, 5.89, 20, 8.57, 11.7, 0.52);
        p.box(m.void, 0, 0, 11.93, 18, 7.3, 1.92, 0.3);
        for (let k = -9; k <= 9; k++) p.box(m.gold, k * 0.86, 0, 12.8, 0.4, 5.61, 0.18);
      }
    });
  return p.build();
}

export function makeCore(): Record<string, THREE.Group> {
  return {
    frame: frame(),
    processor: processor(),
    sensor: sensor(),
    shutter: shutter(),
    filter: filter(),
    battery: battery(),
    door: door(),
    board: board(),
    ports: ports(),
  };
}
