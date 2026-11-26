// The palette and a tiny pixel painter. Every picture in the game is drawn here, in code, 16×16 pixels
// at a time, cached by name, and scaled up crisply by the renderer. No image files.

export const ART = 16;

/** Our palette: earthy, warm, about forty colours. Named, so the drawing code reads like a description. */
export const C = {
  ink: '#1b1420', shade: '#2b2235', night: '#141026',
  moss0: '#1f3b28', moss1: '#2f5e35', moss2: '#447f3c', moss3: '#6ea251', moss4: '#a9cf6a',
  olive: '#7d8638', straw: '#c9a04f', wheat: '#e4c46a', gold: '#f2d16b',
  soil0: '#3e2a1e', soil1: '#5c3b25', soil2: '#7f5436', soil3: '#a5774a', soil4: '#cfa56f', sand: '#e6cf9c',
  stone0: '#34333d', stone1: '#55566a', stone2: '#7d8090', stone3: '#a9acb6', stone4: '#d4d6da',
  snow: '#eef3f4', frost: '#c9dbe2',
  water0: '#1d3557', water1: '#2a5585', water2: '#3f7fb3', water3: '#7ab8db', ice: '#bfe0ea',
  wood0: '#4a2e1c', wood1: '#6b4329', wood2: '#8e5e3a', wood3: '#b5824f',
  blood: '#5e1f24', red: '#9c2f2f', brick: '#b84b3a', ember: '#e2673c', orange: '#f08a4b', flame: '#f7c25c', glow: '#fff1b8',
  plum: '#4a2b55', mauve: '#7a4a7d', rose: '#c77d9a', pink: '#e8a6b3',
  sky: '#8fb9d9', teal: '#2f7a78', navy: '#25335e', cream: '#f2e6c8', white: '#fbf8ef',
  roofThatch: '#b8913f', roofThatch2: '#8f6a2c', roofSlate: '#4d5a6b', roofSlate2: '#3a4452', roofTile: '#a2473a', roofTile2: '#7a3229',
  plaster: '#e3d5b8', plaster2: '#c4b38f', timber: '#4a2e1c',
} as const;

export type Colour = string;

/** A 16×16 drawing surface with a few verbs. */
export class Pix {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }
  px(x: number, y: number, c: Colour) {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(x, y, 1, 1);
  }
  rect(x: number, y: number, w: number, h: number, c: Colour) {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(x, y, w, h);
  }
  /** Pixel rows, one character per pixel; the key maps characters to colours ('.' or ' ' is clear). */
  rows(x0: number, y0: number, rows: string[], key: Record<string, Colour>) {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = key[row[x]];
        if (c) this.px(x0 + x, y0 + y, c);
      }
    });
  }
  /** A filled ellipse, pixel by pixel. */
  oval(cx: number, cy: number, rx: number, ry: number, c: Colour) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.px(x, y, c);
      }
    }
  }
}

const cache = new Map<string, HTMLCanvasElement>();

/** A cached picture: drawn once per key, at w×h art pixels (16×16 unless said otherwise). */
export function sprite(key: string, draw: (p: Pix) => void, w = ART, h = ART): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(new Pix(c));
    cache.set(key, c);
  }
  return c;
}

/** Cheap deterministic noise for a cell. */
export const noise = (x: number, y: number, k = 0) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Mix two hex colours. */
export function mix(a: Colour, b: Colour, t: number): Colour {
  const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  const v = [0, 1, 2].map((i) => Math.round(p(a, i) * (1 - t) + p(b, i) * t));
  return `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}
