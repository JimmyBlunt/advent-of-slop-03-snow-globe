import * as THREE from 'three';
import { rng } from './util';

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('No 2D canvas');
  return [c, g];
}

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface Facade {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
}

export interface FacadeOpts {
  cols: number;
  floors: number;
  wall: string;
  beam: string;
  seed: number;
  lit?: number;
  shutter?: string | null;
  door?: boolean;
  style?: 'fachwerk' | 'plaster' | 'stone';
}

const CELL_W = 96;
const CELL_H = 120;

function warmPane(g: Ctx, x: number, y: number, w: number, h: number, k: number): void {
  const grad = g.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, `rgba(255, ${200 + 40 * k}, ${110 + 60 * k}, 1)`);
  grad.addColorStop(1, `rgba(255, ${140 + 30 * k}, 50, 1)`);
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
}

/** Front of a Franconian house: plaster, timber framing, windows lit or dark, snow on the sills. */
export function facade(o: FacadeOpts): Facade {
  const W = o.cols * CELL_W;
  const H = o.floors * CELL_H;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  const r = rng(o.seed);
  const style = o.style ?? 'fachwerk';

  g.fillStyle = o.wall;
  g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);

  // Faint texture of the wall.
  for (let i = 0; i < W * H * 0.004; i++) {
    g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`;
    g.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 3);
  }
  if (style === 'stone') {
    g.strokeStyle = 'rgba(60,40,20,0.22)';
    g.lineWidth = 2;
    for (let y = 0; y < H; y += 18) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
      const off = (y / 18) % 2 === 0 ? 0 : 20;
      for (let x = off; x < W; x += 40) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 18);
        g.stroke();
      }
    }
  }

  const bt = 9;
  const doorCol = Math.floor(o.cols / 2);
  for (let f = 0; f < o.floors; f++) {
    const y0 = f * CELL_H;
    const ground = f === o.floors - 1;
    for (let i = 0; i < o.cols; i++) {
      const x0 = i * CELL_W;
      const wx = x0 + CELL_W * 0.27;
      const wy = y0 + CELL_H * 0.2;
      const ww = CELL_W * 0.46;
      const wh = CELL_H * 0.46;

      if (ground && o.door && i === doorCol) {
        // Arched door with a lit fanlight.
        const dx = x0 + CELL_W * 0.22;
        const dw = CELL_W * 0.56;
        const dy = y0 + CELL_H * 0.25;
        g.fillStyle = '#5a3320';
        g.beginPath();
        g.moveTo(dx, y0 + CELL_H);
        g.lineTo(dx, dy + dw / 2);
        g.arc(dx + dw / 2, dy + dw / 2, dw / 2, Math.PI, 0);
        g.lineTo(dx + dw, y0 + CELL_H);
        g.fill();
        g.strokeStyle = '#2b170c';
        g.lineWidth = 4;
        g.stroke();
        warmPane(g, dx + 8, dy + 8, dw - 16, dw / 2 - 8, 1);
        warmPane(ge, dx + 8, dy + 8, dw - 16, dw / 2 - 8, 1);
        continue;
      }

      const lit = r() < (o.lit ?? 0.6);
      const k = r();
      if (lit) {
        warmPane(g, wx, wy, ww, wh, k);
        ge.globalAlpha = 0.55 + 0.45 * k;
        warmPane(ge, wx, wy, ww, wh, k);
        ge.globalAlpha = 1;
      } else {
        g.fillStyle = '#1d2a47';
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(160,190,255,0.35)';
        g.beginPath();
        g.moveTo(wx + 4, wy + 4);
        g.lineTo(wx + ww * 0.5, wy + 4);
        g.lineTo(wx + 4, wy + wh * 0.5);
        g.fill();
      }
      // Window cross.
      g.fillStyle = style === 'fachwerk' ? o.beam : '#f4efe6';
      g.fillRect(wx + ww / 2 - 2.5, wy, 5, wh);
      g.fillRect(wx, wy + wh * 0.42 - 2.5, ww, 5);
      g.strokeStyle = style === 'fachwerk' ? o.beam : '#f4efe6';
      g.lineWidth = 5;
      g.strokeRect(wx, wy, ww, wh);
      // Shutters.
      if (o.shutter) {
        g.fillStyle = o.shutter;
        g.fillRect(wx - ww * 0.36, wy, ww * 0.3, wh);
        g.fillRect(wx + ww + ww * 0.06, wy, ww * 0.3, wh);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let s = 1; s < 5; s++) {
          g.fillRect(wx - ww * 0.36, wy + (wh * s) / 5, ww * 0.3, 2);
          g.fillRect(wx + ww + ww * 0.06, wy + (wh * s) / 5, ww * 0.3, 2);
        }
      }
      // Snow on the sill.
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(wx + ww / 2, wy + wh + 4, ww * 0.62, 6, 0, Math.PI, 0, false);
      g.fill();
      g.fillRect(wx - ww * 0.12, wy + wh + 3, ww * 1.24, 5);

      if (style === 'fachwerk') {
        g.fillStyle = o.beam;
        // Sill and lintel beams.
        g.fillRect(x0, wy + wh + 8, CELL_W, bt);
        g.fillRect(x0, wy - bt - 2, CELL_W, bt);
        // Posts beside the window.
        g.fillRect(wx - ww * 0.42 - bt, y0, bt, CELL_H);
        // Andreas cross under the window.
        g.strokeStyle = o.beam;
        g.lineWidth = bt;
        const by0 = wy + wh + 8 + bt;
        const by1 = y0 + CELL_H;
        if (by1 - by0 > 12) {
          g.beginPath();
          g.moveTo(x0, by0);
          g.lineTo(x0 + CELL_W, by1);
          g.moveTo(x0 + CELL_W, by0);
          g.lineTo(x0, by1);
          g.stroke();
        }
        // A brace in the outer cells.
        if (i === 0 || i === o.cols - 1) {
          g.beginPath();
          const xo = i === 0 ? x0 + bt : x0 + CELL_W - bt;
          g.moveTo(xo, y0 + CELL_H);
          g.lineTo(i === 0 ? x0 + CELL_W * 0.25 : x0 + CELL_W * 0.75, wy - bt);
          g.stroke();
        }
      }
    }
    if (style === 'fachwerk') {
      g.fillStyle = o.beam;
      g.fillRect(0, y0, W, bt + 3);
      g.fillRect(0, y0 + CELL_H - bt, W, bt);
    } else {
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(0, y0 + CELL_H - 5, W, 5);
    }
  }
  if (style === 'fachwerk') {
    g.fillStyle = o.beam;
    g.fillRect(0, 0, bt + 2, H);
    g.fillRect(W - bt - 2, 0, bt + 2, H);
  }
  return { map: texture(c), emissive: texture(ce) };
}

function star(g: Ctx, cx: number, cy: number, rad: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? rad : rad * 0.45;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

const motifs: Array<(g: Ctx, cx: number, cy: number, s: number) => void> = [
  (g, cx, cy, s) => {
    g.fillStyle = '#b8232f';
    star(g, cx, cy, s);
  },
  (g, cx, cy, s) => {
    g.fillStyle = '#1f6b3a';
    g.beginPath();
    g.moveTo(cx, cy - s);
    g.lineTo(cx + s * 0.8, cy + s * 0.7);
    g.lineTo(cx - s * 0.8, cy + s * 0.7);
    g.fill();
    g.fillStyle = '#5a3320';
    g.fillRect(cx - s * 0.12, cy + s * 0.7, s * 0.24, s * 0.3);
  },
  (g, cx, cy, s) => {
    g.fillStyle = '#c0182c';
    g.beginPath();
    g.moveTo(cx, cy + s * 0.8);
    g.bezierCurveTo(cx - s * 1.2, cy - s * 0.1, cx - s * 0.5, cy - s * 1.0, cx, cy - s * 0.35);
    g.bezierCurveTo(cx + s * 0.5, cy - s * 1.0, cx + s * 1.2, cy - s * 0.1, cx, cy + s * 0.8);
    g.fill();
  },
  (g, cx, cy, s) => {
    g.fillStyle = '#2b4a9b';
    g.fillRect(cx - s * 0.7, cy - s * 0.4, s * 1.4, s * 1.1);
    g.fillStyle = '#e2ab2f';
    g.fillRect(cx - s * 0.12, cy - s * 0.4, s * 0.24, s * 1.1);
    g.fillRect(cx - s * 0.7, cy + s * 0.05, s * 1.4, s * 0.2);
  },
  (g, cx, cy, s) => {
    g.strokeStyle = '#2b4a9b';
    g.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      g.beginPath();
      g.moveTo(cx - Math.cos(a) * s, cy - Math.sin(a) * s);
      g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
      g.stroke();
    }
  },
  (g, cx, cy, s) => {
    g.fillStyle = '#b8232f';
    g.fillRect(cx - s * 0.2, cy - s * 0.3, s * 0.4, s * 1.1);
    g.fillStyle = '#ff9d1c';
    g.beginPath();
    g.ellipse(cx, cy - s * 0.55, s * 0.16, s * 0.3, 0, 0, Math.PI * 2);
    g.fill();
  },
];

/**
 * The Forchheim town hall turns its 24 windows into an Advent calendar every December.
 * Windows up to today are open and lit; the rest are closed doors with a number.
 */
export function adventFacade(today: number): Facade {
  const cols = 8;
  const floors = 3;
  const W = cols * CELL_W;
  const H = floors * CELL_H;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  const beam = '#5b2a1a';
  g.fillStyle = '#efe2c8';
  g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);

  const order = [17, 4, 22, 9, 13, 1, 20, 6, 11, 24, 3, 15, 8, 19, 2, 12, 23, 7, 16, 10, 5, 21, 14, 18];
  const bt = 9;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < cols; i++) {
      const n = order[f * cols + i] ?? 1;
      const x0 = i * CELL_W;
      const y0 = f * CELL_H;
      const wx = x0 + CELL_W * 0.2;
      const wy = y0 + CELL_H * 0.16;
      const ww = CELL_W * 0.6;
      const wh = CELL_H * 0.55;
      if (n <= today) {
        warmPane(g, wx, wy, ww, wh, 0.8);
        warmPane(ge, wx, wy, ww, wh, 0.8);
        const m = motifs[n % motifs.length];
        if (m) {
          m(g, wx + ww / 2, wy + wh * 0.55, ww * 0.3);
          ge.globalAlpha = 0.35;
          m(ge, wx + ww / 2, wy + wh * 0.55, ww * 0.3);
          ge.globalAlpha = 1;
        }
        // The two halves of the opened door.
        g.fillStyle = n % 2 === 0 ? '#1f6b4a' : '#b8232f';
        g.fillRect(wx - ww * 0.22, wy, ww * 0.18, wh);
        g.fillRect(wx + ww + ww * 0.04, wy, ww * 0.18, wh);
      } else {
        g.fillStyle = n % 2 === 0 ? '#1f6b4a' : '#b8232f';
        g.fillRect(wx, wy, ww, wh);
        g.strokeStyle = '#e2ab2f';
        g.lineWidth = 3;
        g.strokeRect(wx + 5, wy + 5, ww - 10, wh - 10);
        g.fillStyle = '#ffd56a';
        g.font = 'bold 30px Georgia, serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n), wx + ww / 2, wy + wh / 2 + 2);
        ge.fillStyle = '#5a3a00';
        ge.font = 'bold 30px Georgia, serif';
        ge.textAlign = 'center';
        ge.textBaseline = 'middle';
        ge.fillText(String(n), wx + ww / 2, wy + wh / 2 + 2);
      }
      g.strokeStyle = beam;
      g.lineWidth = 6;
      g.strokeRect(wx, wy, ww, wh);
      g.fillStyle = '#fff';
      g.fillRect(wx - 6, wy + wh + 3, ww + 12, 6);
      g.fillStyle = beam;
      g.fillRect(x0, wy + wh + 10, CELL_W, bt);
      g.fillRect(x0, y0, bt, CELL_H);
      g.strokeStyle = beam;
      g.lineWidth = bt - 2;
      g.beginPath();
      g.moveTo(x0, wy + wh + 10 + bt);
      g.lineTo(x0 + CELL_W * 0.5, y0 + CELL_H);
      g.lineTo(x0 + CELL_W, wy + wh + 10 + bt);
      g.stroke();
    }
    g.fillStyle = beam;
    g.fillRect(0, f * CELL_H, W, bt + 3);
  }
  g.fillRect(W - bt, 0, bt, H);
  g.fillRect(0, H - bt, W, bt);
  return { map: texture(c), emissive: texture(ce) };
}

/** Sandstone wall with tall arched windows of coloured glass, for the church. */
export function churchFacade(cols: number, seed: number): Facade {
  const W = cols * 80;
  const H = 300;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  const r = rng(seed);
  g.fillStyle = '#d8bf94';
  g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(90,60,30,0.2)';
  g.lineWidth = 2;
  for (let y = 0; y < H; y += 16) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  for (let i = 0; i < cols; i++) {
    const cx = i * 80 + 40;
    const w = 30;
    const top = 60;
    const bottom = 240;
    const path = (gg: Ctx): void => {
      gg.beginPath();
      gg.moveTo(cx - w / 2, bottom);
      gg.lineTo(cx - w / 2, top + w / 2);
      gg.arc(cx, top + w / 2, w / 2, Math.PI, 0);
      gg.lineTo(cx + w / 2, bottom);
      gg.closePath();
    };
    const grad = g.createLinearGradient(0, top, 0, bottom);
    const hue = r();
    grad.addColorStop(0, '#ffe08a');
    grad.addColorStop(0.5, hue > 0.5 ? '#ff7a4a' : '#ffb347');
    grad.addColorStop(1, '#c2457a');
    for (const gg of [g, ge]) {
      path(gg);
      gg.fillStyle = grad;
      gg.fill();
    }
    path(g);
    g.strokeStyle = '#7a5a3a';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#7a5a3a';
    g.fillRect(cx - 1.5, top, 3, bottom - top);
    g.fillRect(cx - w / 2, (top + bottom) / 2, w, 3);
  }
  // Base course.
  g.fillStyle = '#b49a72';
  g.fillRect(0, H - 30, W, 30);
  return { map: texture(c), emissive: texture(ce) };
}

/** Clock face for the towers. */
export function clockTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#d8bf94';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b2a4a';
  g.beginPath();
  g.arc(64, 64, 48, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#e2ab2f';
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#e2ab2f';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    g.fillRect(64 + Math.cos(a) * 38 - 3, 64 + Math.sin(a) * 38 - 3, 6, 6);
  }
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(64, 64);
  g.lineTo(64, 34);
  g.moveTo(64, 64);
  g.lineTo(86, 72);
  g.stroke();
  return texture(c);
}

/** Face on a sphere: centred at u = 0.25, which three.js puts at +z (front). */
export function faceTexture(hair: string, skin: string, seed: number): THREE.CanvasTexture {
  const [c, g] = canvas(256, 128);
  const r = rng(seed);
  g.fillStyle = skin;
  g.fillRect(0, 0, 256, 128);
  // Hair at the back and the top.
  g.fillStyle = hair;
  g.fillRect(0, 0, 256, 42);
  g.fillRect(128, 0, 128, 92);
  g.beginPath();
  g.ellipse(64, 42, 40, 10, 0, 0, Math.PI);
  g.fill();
  const cx = 64;
  // Cheeks.
  g.fillStyle = 'rgba(240,90,100,0.55)';
  g.beginPath();
  g.ellipse(cx - 22, 76, 8, 6, 0, 0, Math.PI * 2);
  g.ellipse(cx + 22, 76, 8, 6, 0, 0, Math.PI * 2);
  g.fill();
  // Eyes.
  g.fillStyle = '#1a1210';
  g.beginPath();
  g.ellipse(cx - 13, 62, 5, 6.5, 0, 0, Math.PI * 2);
  g.ellipse(cx + 13, 62, 5, 6.5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(cx - 11.5, 59.5, 1.8, 0, Math.PI * 2);
  g.arc(cx + 14.5, 59.5, 1.8, 0, Math.PI * 2);
  g.fill();
  // Smile, open mouth or o-mouth.
  g.strokeStyle = '#7a2420';
  g.lineWidth = 3;
  g.lineCap = 'round';
  const kind = r();
  if (kind < 0.6) {
    g.beginPath();
    g.arc(cx, 74, 9, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  } else {
    g.fillStyle = '#7a2420';
    g.beginPath();
    g.arc(cx, 78, 6, 0, Math.PI);
    g.fill();
  }
  // Nose.
  g.fillStyle = 'rgba(200,110,90,0.6)';
  g.beginPath();
  g.ellipse(cx, 70, 3, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  return texture(c);
}

/** Brass plate on the wooden base. Text is centred, at the front of the cylinder. */
export function plaqueTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 128);
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#3a1f12');
  grad.addColorStop(0.5, '#5a321c');
  grad.addColorStop(1, '#2a150b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2048, 128);
  // Wood grain.
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.02})`;
    g.lineWidth = 1 + (i % 3);
    g.beginPath();
    const y = (i * 37) % 128;
    g.moveTo(0, y);
    g.bezierCurveTo(600, y + 8, 1400, y - 8, 2048, y);
    g.stroke();
  }
  const pg = g.createLinearGradient(0, 30, 0, 98);
  pg.addColorStop(0, '#fff1b0');
  pg.addColorStop(0.45, '#d9a537');
  pg.addColorStop(1, '#8a5a10');
  g.fillStyle = pg;
  const pw = 440;
  g.beginPath();
  g.roundRect(1024 - pw / 2, 26, pw, 76, 14);
  g.fill();
  g.strokeStyle = '#6a4208';
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = '#4a2a06';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 34px Georgia, serif';
  g.fillText('FORCHHEIM', 1024, 52);
  g.font = 'italic 20px Georgia, serif';
  g.fillText('Oberfranken · Advent 2026', 1024, 82);
  return texture(c);
}

/** Red and white stripes for the market stall roofs. */
export function stripeTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 === 0 ? '#c42a2a' : '#fbf3e6';
    g.fillRect(i * 8, 0, 8, 64);
  }
  return texture(c);
}

/** Soft round glow, for sprites. */
export function glowTexture(inner = 'rgba(255,240,200,1)', outer = 'rgba(255,200,120,0)'): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.55)'));
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return texture(c);
}
