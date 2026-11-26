// The map view: a <canvas>. Two looks, same world:
//   glyphs — ink glyphs in fixed cells; the whole map fits the panel
//   art    — our own colour pixel art (src/web/art/), drawn in code, crisp at whole-pixel sizes; the view
//            scrolls to follow you, and tall things (trees, figures) stand up over the row behind
// Layered and animated either way:
//   ground  — drawn once per turn: terrain, walls as joined lines (or bricks), hatched shadows, water shimmer
//   life    — people, foes and animals glide between cells
//   air     — chimney smoke, forge sparks, smouldering ruins
//   light   — night darkness with pools of light around you, fires, windows
//   weather — rain, snow, storms (with lightning), fog
//   speech  — what people are saying, above their heads
// Every cell is fixed-size, so a pixel maps back to a cell exactly (for the mouse).

import type { Ambient, Cell, Drawable, Scene, Tone } from '../game/scene.ts';
import { artCell } from './art/ground.ts';
import { artThing, type Face } from './art/figures.ts';
import { litWindows } from './art/ground.ts';
import { seasonOf as seasonOfDay } from '../content/rules/calendar.ts';
import { ART } from './art/pixels.ts';

export interface Metrics {
  cw: number; // cell width, CSS px
  ch: number; // cell height, CSS px
  cols: number; // cells shown
  rows: number;
  ox: number; // first map column shown (the camera)
  oy: number;
}
export type Look = 'glyphs' | 'art';
export type Zoom = 'auto' | 'close' | 'far';

// Which arms a box-drawing glyph has: N, E, S, W.
const ARMS: Record<string, [boolean, boolean, boolean, boolean]> = {
  '═': [false, true, false, true], '║': [true, false, true, false],
  '╔': [false, true, true, false], '╗': [false, false, true, true],
  '╚': [true, true, false, false], '╝': [true, false, false, true],
  '╠': [true, true, true, false], '╣': [true, false, true, true],
  '╦': [false, true, true, true], '╩': [true, true, false, true],
  '╬': [true, true, true, true],
  '─': [false, true, false, true], '│': [true, false, true, false],
};
const DOUBLE = new Set(['═', '║', '╔', '╗', '╚', '╝', '╠', '╣', '╦', '╩', '╬']);
const TWEEN_MS = 130;
const STRIDE_MS = 220; // how long a step shows a stride
const LUNGE_MS = 200;
const FLASH_MS = 150;
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

type Palette = Record<Tone, string> & { paper: string; night: string };

export class MapView {
  metrics: Metrics = { cw: 10, ch: 18, cols: 1, rows: 1, ox: 0, oy: 0 };
  look: Look = 'glyphs';
  zoom: Zoom = 'auto'; // pictures: how close the camera sits
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private ground = document.createElement('canvas');
  private dark = document.createElement('canvas');
  private scene?: Scene;
  private things: Drawable[] = [];
  private air: Ambient = { smoke: [], sparks: [], embers: [], lights: [] };
  private speech: Array<{ id: string; text: string }> = [];
  private phase = 'day';
  private weather = 'clear';
  private indoors = false;
  private pos = new Map<string, { x: number; y: number; fx: number; fy: number; t0: number }>();
  private shimmerTick = -1;
  private raf = 0;
  private palette!: Palette;
  private still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private widths = new Map<string, number>();
  private poses = new Map<string, { face: Face; left: boolean; steps: number; t: number }>();
  private lunges = new Map<string, { dx: number; dy: number; t0: number }>();
  private flashes = new Map<string, number>();
  private whites = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
  private cam = { x: 0, y: 0, fx: 0, fy: 0, t0: 0 }; // the camera glides after you
  private vx = 0; // the view's origin in cells — fractional while the camera glides
  private vy = 0;
  private windows: Array<{ x: number; y: number }> = [];
  /** What E would use: a little key over it. */
  private useAt?: { x: number; y: number; many: boolean };
  private fog = document.createElement('canvas'); // how much each cell is out of view, one pixel a cell, drawn soft
  private heard: Array<{ x: number; y: number; kind: string; strength: number; id: string }> = [];
  private gesture?: { kind: string; t0: number };
  private gestureTurn = -1;
  private dim = 0; // the darkness as shown, easing toward what it should be
  private dimAt = 0;
  private waters: Array<{ x: number; y: number }> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  /** Call after every turn: re-read the scene, start any movement tweens, redraw the ground. */
  update(scene: Scene, phase: string, weather: string) {
    const fresh = scene !== this.scene;
    if (fresh) (this.pos.clear(), this.poses.clear());
    this.scene = scene;
    this.phase = scene.kind === 'dungeon' || scene.kind === 'interior' ? 'day' : phase;
    this.weather = weather;
    this.indoors = scene.kind === 'dungeon' || scene.kind === 'interior';
    this.readPalette();
    const now = performance.now();
    const before = { ...this.metrics };
    this.layout(scene);
    // The camera glides from where it was, unless you've jumped somewhere new.
    const { ox, oy } = this.metrics;
    const was = this.current(this.cam, now);
    const near = !fresh && Math.abs(ox - before.ox) <= 2 && Math.abs(oy - before.oy) <= 2;
    this.cam = near && !this.still && (ox !== this.cam.x || oy !== this.cam.y) ? { x: ox, y: oy, fx: was.x, fy: was.y, t0: now } : near && this.cam.t0 ? this.cam : { x: ox, y: oy, fx: ox, fy: oy, t0: 0 };
    const next = scene.drawables();
    for (const d of next) {
      const p = this.pos.get(d.id);
      if (p && (p.x !== d.x || p.y !== d.y)) this.turn(d.id, d.x - p.x, d.y - p.y, now, true);
      if (p && (p.x !== d.x || p.y !== d.y) && Math.abs(p.x - d.x) + Math.abs(p.y - d.y) <= 2 && !this.still) {
        const cur = this.current(p, now);
        this.pos.set(d.id, { x: d.x, y: d.y, fx: cur.x, fy: cur.y, t0: now });
      } else if (!p || p.x !== d.x || p.y !== d.y) this.pos.set(d.id, { x: d.x, y: d.y, fx: d.x, fy: d.y, t0: 0 });
    }
    const ids = new Set(next.map((d) => d.id));
    for (const id of this.pos.keys()) if (!ids.has(id)) this.pos.delete(id);
    this.things = next;
    // Blows: the striker lunges toward whoever they hit, and the one hit flashes.
    for (const e of scene.effects) {
      const hit = next.find((d) => d.x === e.x && d.y === e.y && (d.kind === 'player' || d.kind === 'npc' || d.kind === 'monster'));
      if (hit) this.flashes.set(hit.id, now);
      const by = e.by ? next.find((d) => d.id === e.by) : undefined;
      if (by && !this.still) {
        const dx = Math.sign(e.x - by.x);
        const dy = Math.sign(e.y - by.y);
        this.lunges.set(by.id, { dx, dy, t0: now });
        this.turn(by.id, dx, dy, now, false);
      }
    }
    this.air = scene.ambient();
    const u = scene.useTarget();
    this.useAt = u ? { x: u.x, y: u.y, many: u.options.length > 1 } : undefined;
    this.windows = this.art && scene.kind === 'town' ? litWindows(scene) : [];
    this.heard = scene.heard;
    if (scene.gesture && scene.gesture.turn !== this.gestureTurn) {
      this.gestureTurn = scene.gesture.turn;
      if (now - (this.gesture?.t0 ?? -1e9) > 50) this.gesture = { kind: scene.gesture.kind, t0: now };
    }
    this.buildFog(scene);
    this.speech = [...scene.barks.entries()].filter(([, b]) => b.until >= scene.turnNo).map(([id, b]) => ({ id, text: b.text }));
    this.drawGround(Math.floor(now / 900));
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** Someone moved (or struck) by dx, dy: face that way; a move is also a stride. */
  private turn(id: string, dx: number, dy: number, now: number, stride: boolean) {
    const pose = this.poses.get(id) ?? { face: 'down' as Face, left: false, steps: 0, t: 0 };
    if (dx !== 0 && Math.abs(dx) >= Math.abs(dy)) (pose.face = dx < 0 ? 'left' : 'right'), (pose.left = dx < 0);
    else if (dy !== 0) pose.face = dy < 0 ? 'up' : 'down';
    if (stride) (pose.steps++, (pose.t = now));
    this.poses.set(id, pose);
  }

  private poseOf(id: string, t: number) {
    const p = this.poses.get(id);
    if (!p) return undefined;
    return { face: p.face, left: p.left, step: !this.still && t - p.t < STRIDE_MS ? (p.steps % 2 ? 1 : 2) : 0 };
  }

  /** A picture's silhouette in white, for the flash of a blow. */
  private white(img: HTMLCanvasElement) {
    let c = this.whites.get(img);
    if (!c) {
      c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = '#fff8e8';
      x.fillRect(0, 0, c.width, c.height);
      this.whites.set(img, c);
    }
    return c;
  }

  private readPalette() {
    const css = getComputedStyle(document.documentElement);
    const v = (n: string) => css.getPropertyValue(n).trim();
    const tint = { dawn: v('--tint-dawn'), dusk: v('--tint-dusk'), night: v('--tint-night'), day: v('--paper') }[this.phase] || v('--paper');
    this.palette = { ink: v('--ink'), bold: v('--ink'), mid: v('--mid'), faint: v('--faint'), dim: v('--dim'), ember: v('--ember'), paper: tint, night: v('--night') };
  }

  /** Cell size and camera. Glyphs: fit the map if readable, else scroll. Art: whole-pixel sizes, scrolling with you. */
  private layout(scene: Scene) {
    const host = this.canvas.closest('#view') ?? this.canvas.parentElement!;
    const avail = host.clientWidth - 18; // inside the frame's border and padding
    const W = scene.grid.w;
    const H = scene.grid.h;
    if (this.look === 'art') {
      // Whole multiples of the 16-pixel art, so every pixel stays square. Rooms up close.
      const inside = scene.kind === 'interior';
      const auto = inside ? (avail >= 760 ? ART * 3 : ART * 2) : avail >= 640 ? ART * 2 : ART * 1.5;
      const cell = this.zoom === 'close' ? (inside ? ART * 4 : ART * 3) : this.zoom === 'far' ? (inside ? ART * 2 : ART * 1.5) : auto;
      const maxH = Math.max(12 * cell, window.innerHeight - 330);
      const cols = Math.min(W, Math.floor(avail / cell));
      const rows = Math.min(H, Math.floor(maxH / cell));
      const ox = Math.max(0, Math.min(W - cols, scene.px - Math.floor(cols / 2)));
      const oy = Math.max(0, Math.min(H - rows, scene.py - Math.floor(rows / 2)));
      this.metrics = { cw: cell, ch: cell, cols, rows, ox, oy };
    } else {
      // Fit the map if the glyphs stay readable; bigger maps scroll with you instead.
      const cw = Math.max(9, Math.min(scene.kind === 'interior' ? 20 : 13.5, avail / W));
      const ch = Math.round((cw / 0.6) * 1.12 * 100) / 100;
      const cols = Math.min(W, Math.floor(avail / cw));
      const rows = Math.min(H, Math.max(12, Math.floor((window.innerHeight - 300) / ch)));
      const ox = Math.max(0, Math.min(W - cols, scene.px - Math.floor(cols / 2)));
      const oy = Math.max(0, Math.min(H - rows, scene.py - Math.floor(rows / 2)));
      this.metrics = { cw, ch, cols, rows, ox, oy };
    }
    const { cw, ch, cols, rows } = this.metrics;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [this.canvas, this.ground, this.dark]) {
      const m = c === this.ground ? 2 : 0; // the ground has a cell's margin all round, for the camera to glide over
      const w = Math.round((cols + m) * cw * dpr);
      const h = Math.round((rows + m) * ch * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    this.canvas.style.width = `${cols * cw}px`;
    this.canvas.style.height = `${rows * ch}px`;
  }

  private get art() {
    return this.look === 'art';
  }
  private sx(x: number) {
    return (x - this.vx) * this.metrics.cw;
  }
  private sy(y: number) {
    return (y - this.vy) * this.metrics.ch;
  }

  private get font() {
    return getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace';
  }

  /** Draw one glyph centred in its cell, squeezing wide fallback glyphs so they never spill over. */
  private glyph(ctx: CanvasRenderingContext2D, ch: string, cx: number, cy: number, bold: boolean) {
    const { cw } = this.metrics;
    const fontPx = this.art ? this.metrics.ch * 0.8 : cw / 0.6;
    ctx.font = `${bold ? 700 : 400} ${fontPx}px ${this.font}`;
    const key = `${bold}${ch}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      w = ctx.measureText(ch).width / fontPx;
      this.widths.set(key, w);
    }
    if (w * fontPx > cw * 1.02) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(cw / (w * fontPx), 1);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    } else ctx.fillText(ch, cx, cy);
  }

  private drawGround(tick: number) {
    const scene = this.scene!;
    this.shimmerTick = tick;
    const { cw, ch, cols, rows, ox, oy } = this.metrics;
    const dpr = window.devicePixelRatio || 1;
    const ctx = this.ground.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.art ? '#141026' : this.palette.paper;
    ctx.fillRect(0, 0, (cols + 2) * cw, (rows + 2) * ch);
    const [vx, vy] = [this.vx, this.vy];
    this.vx = ox - 1; // drawn a cell wider all round than the view
    this.vy = oy - 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.waters = [];
    const lines: Array<{ x: number; y: number; arms: [boolean, boolean, boolean, boolean]; double: boolean; tone: Tone }> = [];
    for (let y = oy - 1; y <= oy + rows; y++) {
      for (let x = ox - 1; x <= ox + cols; x++) {
        if (!scene.grid.inside(x, y)) continue;
        const c: Cell = scene.ground(x, y);
        const X = this.sx(x);
        const Y = this.sy(y);
        // Hatched shadow falling south-east of buildings: a woodcut touch.
        const raw = scene.grid.get(x, y);
        if (this.art) {
          // Unknown ground is drawn too, under fully opaque fog — so the edge of what you know fades, not steps.
          if (raw === '~' && scene.kind !== 'dungeon' && scene.kind !== 'interior') this.waters.push({ x, y });
          const layers = artCell(scene, x, y, c, tick);
          if (layers) {
            ctx.imageSmoothingEnabled = false;
            const k = cw / ART;
            for (const l of layers) ctx.drawImage(l.img, X, Y + (l.dy ?? 0) * k, l.img.width * k, l.img.height * k);
            continue; // what's out of view is dimmed softly, by the fog (see buildFog)
          }
        }
        if (!this.art && scene.kind === 'town' && (raw === ' ' || raw === ':') && c.tone !== 'dim') {
          if (scene.grid.get(x, y - 1) === '#' || scene.grid.get(x - 1, y) === '#') {
            ctx.strokeStyle = this.palette.faint;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            for (let k = 0; k < 3; k++) {
              const hx = X + (k + 0.5) * (cw / 3);
              ctx.moveTo(hx - cw * 0.25, Y + ch - 2);
              ctx.lineTo(hx + cw * 0.25, Y + 2);
            }
            ctx.stroke();
          }
        }
        if (c.ch === ' ') continue;
        const arms = ARMS[c.ch];
        if (arms) {
          lines.push({ x, y, arms, double: DOUBLE.has(c.ch), tone: c.tone });
          continue;
        }
        let g = c.ch;
        if ((g === '≈' || g === '~') && !this.still) g = (x + y + tick) % 3 === 0 ? '~' : '≈';
        ctx.fillStyle = this.palette[c.tone];
        this.glyph(ctx, g, X + cw / 2, Y + ch / 2, c.tone === 'bold');
      }
    }
    // Walls: a thick stroke, then a thin paper stroke down the middle — junctions join perfectly.
    const gap = Math.max(1, cw * 0.16);
    const arm = (x: number, y: number, a: [boolean, boolean, boolean, boolean], back: number) => {
      const X = this.sx(x);
      const Y = this.sy(y);
      const cx = X + cw / 2;
      const cy = Y + ch / 2;
      ctx.beginPath();
      if (a[0]) (ctx.moveTo(cx, cy + back), ctx.lineTo(cx, Y));
      if (a[2]) (ctx.moveTo(cx, cy - back), ctx.lineTo(cx, Y + ch));
      if (a[1]) (ctx.moveTo(cx - back, cy), ctx.lineTo(X + cw, cy));
      if (a[3]) (ctx.moveTo(cx + back, cy), ctx.lineTo(X, cy));
      ctx.stroke();
    };
    ctx.lineCap = 'butt';
    for (const l of lines) {
      ctx.strokeStyle = this.palette[l.tone];
      ctx.lineWidth = l.double ? gap * 3 : Math.max(1, cw * 0.1);
      arm(l.x, l.y, l.arms, l.double ? gap * 1.5 : 0);
    }
    ctx.strokeStyle = this.palette.paper;
    ctx.lineWidth = gap;
    for (const l of lines) if (l.double) arm(l.x, l.y, l.arms, gap * 0.5);
    this.vx = vx;
    this.vy = vy;
  }

  private current(p: { x: number; y: number; fx: number; fy: number; t0: number }, now: number) {
    const k = p.t0 ? Math.min(1, (now - p.t0) / TWEEN_MS) : 1;
    const e = 1 - (1 - k) * (1 - k);
    return { x: p.fx + (p.x - p.fx) * e, y: p.fy + (p.y - p.fy) * e };
  }

  /** The fog of what you can't see: opaque where you've never looked, dim where you aren't looking now. */
  private buildFog(scene: Scene) {
    const { ox, oy, cols, rows } = this.metrics;
    const W = cols + 2;
    const H = rows + 2;
    if (this.fog.width !== W || this.fog.height !== H) (this.fog.width = W), (this.fog.height = H);
    const f = this.fog.getContext('2d')!;
    const img = f.createImageData(W, H);
    const g = scene.grid;
    const day = !this.indoors && this.phase === 'day';
    const most = scene.kind === 'dungeon' ? 0.86 : scene.kind === 'interior' ? 0.62 : day ? 0.42 : 0.6;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const gx = ox - 1 + x;
        const gy = oy - 1 + y;
        const o = (y * W + x) * 4;
        const inside = g.inside(gx, gy);
        const i = inside ? g.idx(gx, gy) : -1;
        const a = !inside || !scene.seen[i] ? 1 : (1 - Math.min(1, scene.view[i] / 0.8)) * most;
        img.data[o] = 11;
        img.data[o + 1] = 9;
        img.data[o + 2] = 32;
        img.data[o + 3] = Math.round(a * 255);
      }
    }
    f.putImageData(img, 0, 0);
  }

  /** A light carried by someone moves with them as they glide between cells. */
  private followed(l: { x: number; y: number; kind?: string }, t: number): { x: number; y: number } {
    if (l.kind !== 'torch') return l;
    for (const [id, p] of this.pos) if (p.x === l.x && p.y === l.y && (id === '@' || this.things.some((d) => d.id === id && d.holding === 'torch'))) return this.current(p, t);
    return l;
  }

  /** Which hand a held thing is in: the side away from the way you're facing, a little forward. */
  private handOf(id: string): [number, number] {
    const face = this.poses.get(id)?.face ?? 'down';
    return face === 'left' ? [-0.32, 0.05] : face === 'right' ? [0.32, 0.05] : face === 'up' ? [-0.3, -0.05] : [0.3, 0.05];
  }

  /** A torch in hand: a stick, and a flame that never quite holds still. */
  private drawTorch(ctx: CanvasRenderingContext2D, id: string, X: number, Y: number, k: number, t: number) {
    const [hx, hy] = this.handOf(id);
    const { cw, ch } = this.metrics;
    const bx = Math.round(X + hx * cw);
    const by = Math.round(Y + hy * ch);
    ctx.fillStyle = '#4a2e1c';
    ctx.fillRect(bx - k, by - 6 * k, 2 * k, 7 * k);
    const flick = this.still ? 0 : Math.sin(t / 60 + bx) * 0.5 + Math.sin(t / 23) * 0.5;
    const h = Math.round(4 + flick);
    for (let j = 0; j < h; j++) {
      const u = j / h;
      ctx.fillStyle = u < 0.35 ? '#e2673c' : u < 0.7 ? '#f7c25c' : '#fff1b8';
      const w = u < 0.5 ? 3 : u < 0.8 ? 2 : 1;
      const sway = this.still ? 0 : Math.round(Math.sin(t / 90 + j) * u);
      ctx.fillRect(bx + (sway - Math.floor(w / 2)) * k, by - (7 + j) * k, w * k, k);
    }
  }

  /** While you sneak: ? over the suspicious, ! over those who've seen you. */
  private drawAware(ctx: CanvasRenderingContext2D, aware: string, X: number, Y: number, k: number, t: number) {
    const { ch } = this.metrics;
    const bob = this.still ? 0 : Math.round(Math.sin(t / 220) * k);
    const x = Math.round(X);
    const y = Math.round(Y - ch * 0.62 + bob);
    const c = aware === 'noticed' ? '#e2673c' : '#f7c25c';
    ctx.fillStyle = 'rgba(20,14,30,0.8)';
    ctx.fillRect(x - 2 * k, y - 5 * k, 5 * k, 8 * k);
    ctx.fillStyle = c;
    if (aware === 'noticed') (ctx.fillRect(x - k, y - 4 * k, 2 * k, 4 * k), ctx.fillRect(x - k, y + k, 2 * k, k));
    else (ctx.fillRect(x - k, y - 4 * k, 3 * k, k), ctx.fillRect(x + k, y - 3 * k, k, k), ctx.fillRect(x, y - 2 * k, k, 2 * k), ctx.fillRect(x, y + k, k, k));
  }

  /** What a foe means to do next, over its head: a blade to strike, chevrons closing in, stars when reeling. */
  private drawIntent(ctx: CanvasRenderingContext2D, intent: string, X: number, Y: number, k: number, t: number) {
    const { ch } = this.metrics;
    const bob = this.still ? 0 : Math.round(Math.sin(t / 200) * k);
    const x = Math.round(X);
    const y = Math.round(Y - ch * 0.62 + bob);
    const px = (dx: number, dy: number, c: string, w = 1, h = 1) => ((ctx.fillStyle = c), ctx.fillRect(x + dx * k, y + dy * k, w * k, h * k));
    if (intent === 'strike') {
      px(-1, -4, '#1b1420', 3, 8);
      px(0, -4, '#e2673c', 1, 5); // a red blade
      px(-1, 1, '#f2d16b', 3, 1); // the guard
      px(0, 2, '#6b4329', 1, 2);
    } else if (intent === 'close') {
      for (const [dy, c] of [[-3, '#f2e6c8'], [0, '#c4b38f']] as const) (px(-2, dy, c), px(-1, dy + 1, c), px(0, dy + 2, c), px(1, dy + 1, c), px(2, dy, c));
    } else if (intent === 'stunned') {
      const a = t / 300;
      for (let i = 0; i < 3; i++) px(Math.round(Math.cos(a + i * 2.1) * 3), Math.round(Math.sin(a + i * 2.1) * 1.5) - 1, '#f7c25c');
    } else if (intent === 'flee') {
      px(-2, -1, '#f2e6c8', 4, 1);
      px(2, -2, '#f2e6c8');
      px(2, 0, '#f2e6c8');
    }
  }

  /** Hands at work: a bite of bread, something tucked into your pack, a flint struck. */
  private drawGesture(ctx: CanvasRenderingContext2D, X: number, Y: number, k: number, t: number) {
    const g = this.gesture!;
    const p = (t - g.t0) / 900;
    if (p >= 1 || this.still) return void (this.gesture = undefined);
    const { cw, ch } = this.metrics;
    const cx = X;
    if (g.kind === 'eat') {
      // Hand to mouth, and a few crumbs.
      const lift = Math.sin(Math.min(1, p * 1.6) * Math.PI / 2);
      const fx = Math.round(cx + (0.28 - 0.22 * lift) * cw);
      const fy = Math.round(Y + (0.1 - 0.42 * lift) * ch);
      if (p < 0.75) {
        ctx.fillStyle = '#b5824f';
        ctx.fillRect(fx - 2 * k, fy - k, 4 * k, 3 * k);
        ctx.fillStyle = '#e4c46a';
        ctx.fillRect(fx - 2 * k, fy - k, 4 * k, k);
      }
      if (p > 0.45) {
        ctx.fillStyle = '#e4c46a';
        for (let i = 0; i < 3; i++) ctx.fillRect(Math.round(cx + (i - 1) * 2 * k), Math.round(Y - 0.2 * ch + (p - 0.45) * 0.8 * ch + i * k), k, k);
      }
    } else if (g.kind === 'stow') {
      // The pack, open for a moment, and something dropping into it.
      const px = Math.round(cx - 0.05 * cw);
      const py = Math.round(Y - 0.95 * ch - Math.sin(p * Math.PI) * 2 * k);
      ctx.globalAlpha = Math.min(1, (1 - p) * 2.5);
      ctx.fillStyle = '#6b4329';
      ctx.fillRect(px - 3 * k, py, 6 * k, 5 * k);
      ctx.fillStyle = '#8e5e3a';
      ctx.fillRect(px - 3 * k, py, 6 * k, 2 * k);
      ctx.fillStyle = '#f2d16b';
      ctx.fillRect(px - k, py - Math.round((1 - Math.min(1, p * 2)) * 4) * k - 2 * k, 2 * k, 2 * k);
      ctx.globalAlpha = 1;
    } else if (g.kind === 'light') {
      ctx.fillStyle = '#f7c25c';
      for (let i = 0; i < 4; i++) ctx.fillRect(Math.round(cx + (0.3 + Math.random() * 0.2) * cw), Math.round(Y - (0.3 + Math.random() * 0.4) * ch), k, k);
    }
  }

  /** What you hear but can't see: a ripple where the sound comes from, and a sign of what it is. */
  private drawHearing(ctx: CanvasRenderingContext2D, t: number, cx: (x: number) => number, cy: (y: number) => number) {
    if (!this.art || !this.heard.length) return;
    const { cw } = this.metrics;
    const k = cw / ART;
    for (const [i, h] of this.heard.entries()) {
      const x = cx(h.x);
      const y = cy(h.y);
      const colour = h.kind === 'beast' || h.kind === 'fight' ? '226, 103, 60' : '242, 230, 200';
      for (let ring = 0; ring < 2; ring++) {
        const ph = this.still ? 0.5 : ((t / 1500 + i * 0.37 + ring * 0.5) % 1);
        ctx.strokeStyle = `rgba(${colour}, ${(1 - ph) * 0.55 * h.strength})`;
        ctx.lineWidth = Math.max(1, k);
        ctx.beginPath();
        ctx.arc(x, y, cw * (0.25 + ph * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${colour}, ${0.5 + 0.5 * h.strength})`;
      const px = (dx: number, dy: number, w = 1, hh = 1) => ctx.fillRect(Math.round(x + dx * k), Math.round(y + dy * k), w * k, hh * k);
      if (h.kind === 'beast') (px(-2, 0, 4, 3), px(-3, -2), px(-1, -3), px(1, -3), px(2, -2)); // a paw print
      else if (h.kind === 'steps') (px(-3, -2, 2, 3), px(1, 0, 2, 3)); // two footprints
      else if (h.kind === 'voices') (px(-3, 0), px(-1, 0), px(1, 0)); // …
      else if (h.kind === 'fight') (px(-2, -2), px(-1, -1), px(0, 0), px(1, 1), px(1, -2), px(0, -1), px(-1, 0), px(-2, 1)); // ×
      else px(0, -3, 1, 4), px(0, 2); // !
    }
  }

  /** How bright a flame burns this instant: lamps waver, fires leap, each in its own time. */
  private flicker(l: { x: number; y: number; kind?: string }, t: number): number {
    if (this.still) return 1;
    const k = l.x * 1.7 + l.y * 2.3;
    if (l.kind === 'fire' || l.kind === 'torch') return 0.9 + 0.06 * Math.sin(t / 90 + k) + 0.04 * Math.sin(t / 37 + k * 3);
    if (l.kind === 'lamp' || l.kind === 'lantern') return 0.95 + 0.03 * Math.sin(t / 210 + k) + 0.02 * Math.sin(t / 71 + k * 2);
    return 0.94 + 0.06 * Math.sin(t / 140 + l.x);
  }

  /** Where the flame itself sits, in pixels: a street lamp's is up on its post, a lantern's on its hook. */
  private flameAt(l: { kind?: string }, x: number, y: number, cw: number, ch: number): [number, number] {
    if (l.kind === 'lamp') return [x, y - ch * 0.75];
    if (l.kind === 'lantern') return [x + cw * 0.16, y - ch * 0.25];
    if (l.kind === 'torch') return [x + cw * 0.3, y - ch * 0.45];
    return [x, y];
  }

  /**
   * Warm light over the darkness: an amber pool on the ground round each lamp, lantern and fire, a bright
   * halo round the flame, wet cobbles shining under the lamps in the rain, and moths about the lamps.
   */
  private drawGlows(ctx: CanvasRenderingContext2D, t: number, darkness: number, cx: (x: number) => number, cy: (y: number) => number, cw: number, ch: number) {
    if (!this.art) return;
    const strength = Math.min(1, darkness / 0.55);
    const wet = this.weather === 'rain' || this.weather === 'storm';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const l of this.air.lights) {
      if (!l.kind) continue;
      const f = this.flicker(l, t);
      const at = this.followed(l, t);
      const x = cx(at.x);
      const y = cy(at.y);
      const [fx, fy] = this.flameAt(l, x, y, cw, ch);
      const fire = l.kind === 'fire';
      // The pool on the ground.
      const r = l.r * cw * 1.05 * f;
      const pool = ctx.createRadialGradient(fx, (fy + y) / 2, 0, x, y, r);
      pool.addColorStop(0, `rgba(255, ${fire ? 140 : 176}, ${fire ? 60 : 92}, ${0.42 * strength * f})`);
      pool.addColorStop(0.5, `rgba(255, ${fire ? 110 : 150}, 70, ${0.18 * strength * f})`);
      pool.addColorStop(1, 'rgba(255, 140, 60, 0)');
      ctx.fillStyle = pool;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      // The halo round the flame.
      if (!fire) {
        const h = cw * (l.kind === 'lamp' ? 0.85 : 0.6) * f;
        const halo = ctx.createRadialGradient(fx, fy, 0, fx, fy, h);
        halo.addColorStop(0, `rgba(255, 236, 170, ${0.85 * strength})`);
        halo.addColorStop(0.35, `rgba(255, 196, 110, ${0.35 * strength})`);
        halo.addColorStop(1, 'rgba(255, 170, 80, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(fx - h, fy - h, h * 2, h * 2);
      }
      // In the rain, a long smear of light on the wet ground below the lamp.
      if (wet && l.kind === 'lamp') {
        ctx.fillStyle = `rgba(255, 190, 110, ${0.32 * strength * f})`;
        for (let k = 0; k < 4; k++) {
          const w = cw * (0.5 - k * 0.1);
          ctx.fillRect(x - w / 2 + Math.sin(t / 160 + k) * 1.5, y + ch * 0.35 + k * ch * 0.18, w, Math.max(1, ch * 0.08));
        }
      }
    }
    ctx.restore();
    // Moths, round the street lamps on dry nights.
    if (this.still || wet || this.weather === 'snow' || seasonOfDay(this.scene?.g.w.day ?? 0) === 'winter') return;
    ctx.fillStyle = `rgba(255, 244, 214, ${0.8 * strength})`;
    for (const l of this.air.lights) {
      if (l.kind !== 'lamp') continue;
      const [fx, fy] = this.flameAt(l, cx(l.x), cy(l.y), cw, ch);
      for (let i = 0; i < 3; i++) {
        const a = t / (260 + i * 70) + i * 2.1 + l.x;
        const rr = cw * (0.32 + 0.12 * Math.sin(t / 400 + i));
        ctx.fillRect(Math.round(fx + Math.cos(a) * rr), Math.round(fy + Math.sin(a * 1.3) * rr * 0.7), 1.5, 1.5);
      }
    }
  }

  private frame(t: number) {
    this.raf = 0;
    if (!this.scene) return;
    const { cw, ch, cols, rows } = this.metrics;
    const W = cols * cw;
    const H = rows * ch;
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    if (Math.floor(t / 900) !== this.shimmerTick && !this.still) this.drawGround(Math.floor(t / 900));
    const cam = this.current(this.cam, t);
    this.vx = cam.x;
    this.vy = cam.y;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.ground, Math.round((this.metrics.ox - 1 - cam.x) * cw * dpr), Math.round((this.metrics.oy - 1 - cam.y) * ch * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = (x: number) => this.sx(x) + cw / 2;
    const cy = (y: number) => this.sy(y) + ch / 2;

    // Rings on the water: now and then a fish, or every few cells in the rain.
    if (this.art && this.waters.length && !this.still && !(this.weather === 'snow' && this.scene.kind === 'town')) {
      const k = cw / ART;
      const rainy = this.weather === 'rain' || this.weather === 'storm';
      const n = Math.min(this.waters.length, rainy ? 40 : 4);
      ctx.fillStyle = '#cfe6f2';
      for (let i = 0; i < n; i++) {
        const period = rainy ? 900 : 3400;
        const cyc = Math.floor((t + i * 977) / period);
        const ph = ((t + i * 977) % period) / period;
        const wc = this.waters[Math.floor(rand(cyc * 31 + i) * this.waters.length)];
        const r = 1 + ph * (rainy ? 4 : 6);
        ctx.globalAlpha = (1 - ph) * 0.7;
        const X = this.sx(wc.x) + 8 * k;
        const Y = this.sy(wc.y) + 8 * k;
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          ctx.fillRect(Math.round(X + Math.cos(ang) * r * k), Math.round(Y + Math.sin(ang) * r * k * 0.6), k, k);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Smouldering ruins.
    for (const [i, e] of this.air.embers.entries()) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 300 + i);
      ctx.fillStyle = this.palette.ember;
      this.glyph(ctx, '∴', cx(e.x), cy(e.y), false);
    }
    ctx.globalAlpha = 1;

    // What you can't see right now, dimmed softly: one pixel a cell, smoothed as it's drawn larger.
    if (this.art) {
      const { ox, oy } = this.metrics;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.fog, this.sx(ox - 1), this.sy(oy - 1), (this.metrics.cols + 2) * cw, (this.metrics.rows + 2) * ch);
      ctx.imageSmoothingEnabled = false;
    }

    // People, foes, animals — gliding between cells.
    for (const d of this.things) {
      const p = this.pos.get(d.id);
      const at = p ? this.current(p, t) : d;
      let X = cx(at.x);
      let Y = cy(at.y);
      const lunge = this.lunges.get(d.id);
      if (lunge) {
        const k = (t - lunge.t0) / LUNGE_MS;
        if (k >= 1) this.lunges.delete(d.id);
        else (X += Math.sin(Math.PI * k) * lunge.dx * cw * 0.35), (Y += Math.sin(Math.PI * k) * lunge.dy * ch * 0.35);
      }
      const art = this.art ? artThing(this.scene, d, this.poseOf(d.id, t)) : undefined;
      if (art) {
        const k = cw / ART;
        ctx.imageSmoothingEnabled = false;
        if (d.tone === 'dim') ctx.globalAlpha = 0.5;
        const px = Math.round(X - cw / 2 + art.dx * k);
        const py = Math.round(Y - ch / 2 + art.dy * k);
        if (d.crouched) {
          // Crouched: lower, a little squashed, a little darker.
          ctx.globalAlpha = 0.85;
          ctx.drawImage(art.img, px, py + 3 * k, art.w * k, (art.h - 3) * k);
          ctx.globalAlpha = 1;
        } else ctx.drawImage(art.img, px, py, art.w * k, art.h * k);
        if (d.holding === 'torch') this.drawTorch(ctx, d.id, X, Y, k, t);
        if (d.intent) this.drawIntent(ctx, d.intent, X, Y, k, t);
        if (d.aware) this.drawAware(ctx, d.aware, X, Y, k, t);
        if (d.kind === 'player' && this.gesture) this.drawGesture(ctx, X, Y, k, t);
        if (d.bucket) {
          // A pail of water, swinging at their side.
          const bx = Math.round(X + cw * 0.22);
          const by = Math.round(Y + ch * 0.05 + (this.still ? 0 : Math.sin(t / 120) * k));
          ctx.fillStyle = '#4a2e1c';
          ctx.fillRect(bx, by, 4 * k, 4 * k);
          ctx.fillStyle = '#8e5e3a';
          ctx.fillRect(bx + k, by + k, 2 * k, 3 * k);
          ctx.fillStyle = '#7ab8db';
          ctx.fillRect(bx + k, by, 2 * k, k);
        }
        const flash = this.flashes.get(d.id);
        if (flash !== undefined) {
          const f = (t - flash) / FLASH_MS;
          if (f >= 1) this.flashes.delete(d.id);
          else (ctx.globalAlpha = 0.9 * (1 - f)), ctx.drawImage(this.white(art.img), px, py, art.w * k, art.h * k);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.fillStyle = this.palette.paper; // a little paper behind each figure so it reads over the ground
      ctx.fillRect(X - cw * 0.45, Y - ch * 0.45, cw * 0.9, ch * 0.9);
      ctx.fillStyle = this.palette[d.tone];
      this.glyph(ctx, d.ch, X, Y, d.tone === 'bold' || d.tone === 'ember');
    }

    // Fire: tongues of flame leaping from whatever's burning.
    for (const [i, f] of (this.air.flames ?? []).entries()) {
      const a = this.art ? cw / ART : cw / 16;
      const tongues = 3 + Math.floor(f.heat / 25);
      for (let k = 0; k < tongues; k++) {
        const seed = rand(i * 13 + k * 7 + f.x);
        const flick = this.still ? 0.8 : 0.65 + 0.35 * Math.abs(Math.sin(t / (70 + seed * 60) + seed * 9));
        const h = Math.max(3, Math.round(((0.25 + (f.heat / 100) * 0.85) * ch * flick) / a));
        const x0 = Math.round((this.sx(f.x) + (0.12 + seed * 0.7) * cw) / a) * a;
        const y0 = Math.round((this.sy(f.y) + ch * 0.92) / a) * a;
        for (let j = 0; j < h; j++) {
          const u = j / h;
          const w = u < 0.4 ? 3 : u < 0.75 ? 2 : 1;
          ctx.fillStyle = u < 0.3 ? '#e2673c' : u < 0.65 ? '#f08a4b' : u < 0.9 ? '#f7c25c' : '#fff1b8';
          const sway = this.still ? 0 : Math.round(Math.sin(t / 110 + seed * 7 + j * 0.5) * u * 1.5);
          ctx.fillRect(x0 + (sway - Math.floor(w / 2)) * a, y0 - j * a, w * a, a);
        }
      }
    }

    // Smoke and sparks.
    if (!this.still) {
      for (const [i, s] of this.air.smoke.entries()) {
        for (let k = 0; k < (this.art ? 5 : 3); k++) {
          const ph = (t / 2600 + k / (this.art ? 5 : 3) + rand(i * 7 + s.x)) % 1;
          const X = cx(s.x) + (Math.sin(ph * 5 + i) * 0.5 + ph * 0.6) * cw;
          const Y = cy(s.y) - (0.2 + ph * 2.6) * ch;
          if (this.art) {
            // Pixel puffs, pale and thinning as they rise; blown sideways in a storm.
            const a = cw / ART;
            const size = Math.max(2, Math.round(2 + ph * 4)) * a;
            const drift = this.weather === 'storm' ? ph * 1.6 * cw : 0;
            ctx.globalAlpha = (1 - ph) * 0.55;
            ctx.fillStyle = ph < 0.3 ? '#a9acb6' : '#d4d6da';
            ctx.fillRect(Math.round((X + drift - size / 2) / a) * a, Math.round((Y - size / 2) / a) * a, size, size);
            continue;
          }
          ctx.globalAlpha = (1 - ph) * 0.45;
          ctx.fillStyle = this.palette.mid;
          ctx.beginPath();
          ctx.arc(X, Y, cw * (0.14 + ph * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = this.palette.ember;
      for (const s of this.air.sparks) {
        for (let k = 0; k < 3; k++) {
          ctx.globalAlpha = Math.random();
          ctx.fillRect(this.sx(s.x) + (0.2 + Math.random() * 0.6) * cw, this.sy(s.y) - Math.random() * 1.2 * ch, 1.6, 1.6);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Night: darkness with pools of light.
    // The light changes gently: dusk deepens over a few seconds rather than snapping.
    const want = this.air.darkness ?? (this.indoors ? 0 : ({ night: 0.62, dusk: 0.3, dawn: 0.22, day: 0 }[this.phase as 'day'] ?? 0));
    const step = this.still ? 1 : Math.min(1, (t - (this.dimAt || t)) / 1800);
    this.dim = this.dimAt ? this.dim + (want - this.dim) * step : want;
    if (Math.abs(this.dim - want) < 0.003) this.dim = want;
    this.dimAt = t;
    const darkness = this.dim;
    if (darkness > 0) {
      const dctx = this.dark.getContext('2d')!;
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dctx.globalCompositeOperation = 'source-over';
      dctx.clearRect(0, 0, W, H);
      dctx.globalAlpha = this.art ? Math.min(0.85, darkness * 1.25) : darkness;
      dctx.fillStyle = this.art ? '#0b0920' : this.palette.night; // pictures go properly dark at night
      dctx.fillRect(0, 0, W, H);
      dctx.globalAlpha = 1;
      dctx.globalCompositeOperation = 'destination-out';
      for (const l of this.air.lights) {
        const flicker = this.flicker(l, t);
        const r = l.r * cw * 1.25 * flicker;
        const at = this.followed(l, t);
        const [lx, ly] = this.flameAt(l, cx(at.x), cy(at.y), cw, ch);
        const g = dctx.createRadialGradient(lx, ly, 0, cx(at.x), cy(at.y), r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.75)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.fillStyle = g;
        dctx.fillRect(cx(at.x) - r, cy(at.y) - r, r * 2, r * 2);
      }
      // Lamplit windows: a small warm square of light each.
      for (const p of this.windows) {
        const r = cw * 0.9;
        const g = dctx.createRadialGradient(cx(p.x), cy(p.y), 0, cx(p.x), cy(p.y), r);
        g.addColorStop(0, 'rgba(0,0,0,0.95)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.fillStyle = g;
        dctx.fillRect(cx(p.x) - r, cy(p.y) - r, r * 2, r * 2);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.dark, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawGlows(ctx, t, darkness, cx, cy, cw, ch);
    }
    this.drawHearing(ctx, t, cx, cy);

    // Weather.
    if (!this.indoors) this.drawWeather(ctx, t, W, H);

    // The key to press, bobbing over what it would use.
    if (this.useAt && !this.things.some((d) => d.intent && d.x === this.useAt!.x && d.y === this.useAt!.y)) {
      const bob = this.still ? 0 : Math.round(Math.sin(t / 260) * 1.5);
      const size = Math.max(11, Math.round(cw * 0.5));
      const X = Math.round(cx(this.useAt.x) - size / 2);
      const Y = Math.round(this.sy(this.useAt.y) - size * 0.95 + bob);
      ctx.fillStyle = 'rgba(20, 14, 30, 0.85)';
      ctx.fillRect(X - 1, Y - 1, size + 2, size + 3);
      ctx.fillStyle = '#f2e6c8';
      ctx.fillRect(X, Y, size, size);
      ctx.fillStyle = '#c4b38f';
      ctx.fillRect(X, Y + size - 2, size, 2);
      ctx.fillStyle = '#1b1420';
      ctx.font = `bold ${Math.round(size * 0.72)}px 'JetBrains Mono', ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('E', X + size / 2, Y + size / 2 - 1);
    }

    // Speech above heads.
    ctx.font = `italic 13px 'IM Fell English', Georgia, serif`;
    for (const s of this.speech) {
      const p = this.pos.get(s.id);
      if (!p) continue;
      const at = this.current(p, t);
      const tw = ctx.measureText(s.text).width + 10;
      let x = cx(at.x) - tw / 2;
      x = Math.max(2, Math.min(W - tw - 2, x));
      const y = Math.max(2, this.sy(at.y) - ch * 0.45 - 12);
      ctx.fillStyle = this.palette.paper;
      ctx.strokeStyle = this.palette.ink;
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, tw, 18);
      ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, 17);
      ctx.fillStyle = this.palette.ink;
      ctx.textAlign = 'left';
      ctx.fillText(s.text, x + 5, y + 9.5);
      ctx.textAlign = 'center';
    }

    if (!this.still) this.raf = requestAnimationFrame((tt) => this.frame(tt)); // a living map keeps moving
  }

  /** Rain and snow in the pictures: square pixels, and splashes where the rain lands. */
  private pixelWeather(ctx: CanvasRenderingContext2D, t: number, W: number, H: number) {
    const k = this.metrics.cw / ART;
    const w = this.weather;
    if (w === 'snow') {
      ctx.fillStyle = '#fbf8ef';
      for (let i = 0; i < 110; i++) {
        const big = rand(i + 3) < 0.3;
        const y = (rand(i + 900) * H + t * (big ? 0.05 : 0.03)) % H;
        const x = (rand(i) * W + Math.sin(t / 900 + i) * 14 + W) % W;
        ctx.globalAlpha = big ? 0.95 : 0.7;
        const s = (big ? 2 : 1) * k;
        ctx.fillRect(Math.round(x / k) * k, Math.round(y / k) * k, s, s);
      }
      ctx.globalAlpha = 1;
      return;
    }
    const storm = w === 'storm';
    const n = storm ? 170 : 85;
    const speed = storm ? 1.0 : 0.65;
    ctx.fillStyle = this.scene?.g.w && seasonOfDay(this.scene.g.w.day) === 'winter' ? '#6f93bb' : '#a9c8e8'; // darker over snow
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < n; i++) {
      const y = (rand(i + 500) * H + t * speed) % H;
      const x = (((rand(i) * (W + 100) - t * speed * (storm ? 0.45 : 0.2)) % (W + 100)) + W + 100) % (W + 100);
      const X = Math.round(x / k) * k;
      const Y = Math.round(y / k) * k;
      for (let j = 0; j < 4; j++) ctx.fillRect(X - Math.round((j * (storm ? 1 : 0.5)) ) * k, Y + j * k * 1.5, k, k * 1.5);
    }
    // Splashes: a little crown of drops on the ground.
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#d8e8f4';
    for (let i = 0; i < (storm ? 50 : 25); i++) {
      const cyc = Math.floor((t + i * 131) / 260);
      const ph = ((t + i * 131) % 260) / 260;
      const X = Math.round((rand(cyc * 7 + i) * W) / k) * k;
      const Y = Math.round((rand(cyc * 13 + i + 77) * H) / k) * k;
      const r = Math.round(1 + ph * 2) * k;
      ctx.fillRect(X - r, Y - k, k, k), ctx.fillRect(X + r, Y - k, k, k), ctx.fillRect(X, Y - r - k, k, k);
    }
    ctx.globalAlpha = 1;
    if (storm && Math.floor(t / 1000) % 11 === 0 && t % 1000 < 90) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#eef3f4';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  private drawWeather(ctx: CanvasRenderingContext2D, t: number, W: number, H: number) {
    const w = this.weather;
    if (w === 'fog') {
      for (let k = 0; k < 4; k++) {
        const y = ((t / 60 + k * 97) % (H + 120)) - 60;
        const g = ctx.createLinearGradient(0, y - 50, 0, y + 50);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, this.palette.paper);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = g;
        ctx.fillRect(0, y - 50, W, 100);
      }
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = this.palette.paper;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      return;
    }
    if (this.still) return;
    if (this.art && (w === 'rain' || w === 'storm' || w === 'snow')) return this.pixelWeather(ctx, t, W, H);
    if (w === 'rain' || w === 'storm') {
      const n = w === 'storm' ? 150 : 70;
      const speed = w === 'storm' ? 0.9 : 0.55;
      ctx.strokeStyle = this.palette.mid;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = (rand(i) * (W + 100) - t * speed * 0.3) % (W + 100);
        const y = (rand(i + 500) * H + t * speed) % H;
        const xx = x < 0 ? x + W + 100 : x;
        ctx.moveTo(xx, y);
        ctx.lineTo(xx - 4, y + 11);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (w === 'storm' && Math.floor(t / 1000) % 11 === 0 && t % 1000 < 90) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = this.palette.paper;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    if (w === 'snow') {
      ctx.fillStyle = this.palette.mid;
      for (let i = 0; i < 70; i++) {
        const y = (rand(i + 900) * H + t * 0.04) % H;
        const x = (rand(i) * W + Math.sin(t / 900 + i) * 12 + W) % W;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(x, y, 1.4 + rand(i + 3) * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}
