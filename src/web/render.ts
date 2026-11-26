// The map view: a <canvas>. Two looks, same world:
//   glyphs — ink glyphs in fixed cells; the whole map fits the panel
//   tiles  — Kenney's 1-bit tiles (CC0) at crisp pixel sizes; the view scrolls to follow you
// Layered and animated either way:
//   ground  — drawn once per turn: terrain, walls as joined lines (or bricks), hatched shadows, water shimmer
//   life    — people, foes and animals glide between cells
//   air     — chimney smoke, forge sparks, smouldering ruins
//   light   — night darkness with pools of light around you, fires, windows
//   weather — rain, snow, storms (with lightning), fog
//   speech  — what people are saying, above their heads
// Every cell is fixed-size, so a pixel maps back to a cell exactly (for the mouse).

import type { Ambient, Cell, Drawable, Scene, Tone } from '../game/scene.ts';
import { SHEET_COLS, TILE, doorOverlay, facing, groundTile, thingTile } from './tiles.ts';
import type { Facing } from './tiles.ts';

export interface Metrics {
  cw: number; // cell width, CSS px
  ch: number; // cell height, CSS px
  cols: number; // cells shown
  rows: number;
  ox: number; // first map column shown (the camera)
  oy: number;
}
export type Look = 'glyphs' | 'tiles';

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
const TWEEN_MS = 110;
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

type Palette = Record<Tone, string> & { paper: string; night: string };

export class MapView {
  metrics: Metrics = { cw: 10, ch: 18, cols: 1, rows: 1, ox: 0, oy: 0 };
  look: Look = 'glyphs';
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
  private sheet = new Image();
  private tinted = new Map<string, HTMLCanvasElement>();
  private tintKey = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.sheet.src = 'tiles/kenney-1bit.png';
  }

  get tilesReady() {
    return this.sheet.complete && this.sheet.naturalWidth > 0;
  }

  /** Call after every turn: re-read the scene, start any movement tweens, redraw the ground. */
  update(scene: Scene, phase: string, weather: string) {
    if (scene !== this.scene) this.pos.clear();
    this.scene = scene;
    this.phase = scene.kind === 'dungeon' || scene.kind === 'interior' ? 'day' : phase;
    this.weather = weather;
    this.indoors = scene.kind === 'dungeon' || scene.kind === 'interior';
    this.readPalette();
    this.layout(scene);
    const now = performance.now();
    const next = scene.drawables();
    for (const d of next) {
      const p = this.pos.get(d.id);
      if (p && (p.x !== d.x || p.y !== d.y) && Math.abs(p.x - d.x) + Math.abs(p.y - d.y) <= 2 && !this.still) {
        const cur = this.current(p, now);
        this.pos.set(d.id, { x: d.x, y: d.y, fx: cur.x, fy: cur.y, t0: now });
      } else if (!p || p.x !== d.x || p.y !== d.y) this.pos.set(d.id, { x: d.x, y: d.y, fx: d.x, fy: d.y, t0: 0 });
    }
    const ids = new Set(next.map((d) => d.id));
    for (const id of this.pos.keys()) if (!ids.has(id)) this.pos.delete(id);
    this.things = next;
    this.air = scene.ambient();
    this.speech = [...scene.barks.entries()].filter(([, b]) => b.until >= scene.turnNo).map(([id, b]) => ({ id, text: b.text }));
    this.drawGround(Math.floor(now / 900));
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private readPalette() {
    const css = getComputedStyle(document.documentElement);
    const v = (n: string) => css.getPropertyValue(n).trim();
    const tint = { dawn: v('--tint-dawn'), dusk: v('--tint-dusk'), night: v('--tint-night'), day: v('--paper') }[this.phase] || v('--paper');
    this.palette = { ink: v('--ink'), bold: v('--ink'), mid: v('--mid'), faint: v('--faint'), dim: v('--dim'), ember: v('--ember'), paper: tint, night: v('--night') };
    const key = [this.palette.ink, this.palette.mid, this.palette.faint, this.palette.dim, this.palette.ember].join();
    if (key !== this.tintKey && this.tilesReady) {
      this.tintKey = key;
      this.tinted.clear();
    }
  }

  /** The tile sheet recoloured in one ink tone (tiles are white on transparent). */
  private sheetIn(tone: Tone): HTMLCanvasElement {
    const color = this.palette[tone];
    let c = this.tinted.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = this.sheet.naturalWidth;
      c.height = this.sheet.naturalHeight;
      const x = c.getContext('2d')!;
      x.drawImage(this.sheet, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      this.tinted.set(color, c);
    }
    return c;
  }

  /** Cell size and camera. Glyphs: fit the whole map. Tiles: crisp pixels, scrolling with you. */
  private layout(scene: Scene) {
    const host = this.canvas.closest('#view') ?? this.canvas.parentElement!;
    const avail = host.clientWidth - 18; // inside the frame's border and padding
    const W = scene.grid.w;
    const H = scene.grid.h;
    if (this.look === 'tiles' && this.tilesReady) {
      const cell = scene.kind === 'interior' ? (avail >= 760 ? 32 : 24) : avail >= 1000 ? 24 : 16; // rooms up close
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
      const w = Math.round(cols * cw * dpr);
      const h = Math.round(rows * ch * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    this.canvas.style.width = `${cols * cw}px`;
    this.canvas.style.height = `${rows * ch}px`;
  }

  private get tiles() {
    return this.look === 'tiles' && this.tilesReady;
  }
  private sx(x: number) {
    return (x - this.metrics.ox) * this.metrics.cw;
  }
  private sy(y: number) {
    return (y - this.metrics.oy) * this.metrics.ch;
  }

  private get font() {
    return getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace';
  }

  /** Draw one glyph centred in its cell, squeezing wide fallback glyphs so they never spill over. */
  private glyph(ctx: CanvasRenderingContext2D, ch: string, cx: number, cy: number, bold: boolean) {
    const { cw } = this.metrics;
    const fontPx = this.tiles ? this.metrics.ch * 0.8 : cw / 0.6;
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

  private tile(ctx: CanvasRenderingContext2D, index: number, tone: Tone, px: number, py: number, turn?: Facing) {
    const { cw } = this.metrics;
    ctx.imageSmoothingEnabled = false;
    if (turn && (turn.rot || turn.flip)) {
      // Furniture turned to face the right way: backs to the wall, chairs to the table.
      ctx.save();
      ctx.translate(px + cw / 2, py + cw / 2);
      ctx.rotate((turn.rot * Math.PI) / 2);
      if (turn.flip) ctx.scale(-1, 1);
      ctx.drawImage(this.sheetIn(tone), (index % SHEET_COLS) * TILE, Math.floor(index / SHEET_COLS) * TILE, TILE, TILE, -cw / 2, -cw / 2, cw, cw);
      ctx.restore();
      return;
    }
    ctx.drawImage(this.sheetIn(tone), (index % SHEET_COLS) * TILE, Math.floor(index / SHEET_COLS) * TILE, TILE, TILE, px, py, cw, cw);
  }

  private drawGround(tick: number) {
    const scene = this.scene!;
    this.shimmerTick = tick;
    const { cw, ch, cols, rows, ox, oy } = this.metrics;
    const dpr = window.devicePixelRatio || 1;
    const ctx = this.ground.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.palette.paper;
    ctx.fillRect(0, 0, cols * cw, rows * ch);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines: Array<{ x: number; y: number; arms: [boolean, boolean, boolean, boolean]; double: boolean; tone: Tone }> = [];
    for (let y = oy; y < oy + rows; y++) {
      for (let x = ox; x < ox + cols; x++) {
        const c: Cell = scene.ground(x, y);
        const X = this.sx(x);
        const Y = this.sy(y);
        // Hatched shadow falling south-east of buildings: a woodcut touch.
        const raw = scene.grid.get(x, y);
        if (scene.kind === 'town' && (raw === ' ' || raw === ':') && c.tone !== 'dim') {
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
        if (this.tiles) {
          const t = groundTile(scene, x, y, c);
          if (t === null) continue;
          if (t !== undefined) {
            this.tile(ctx, t, c.tone === 'bold' ? 'ink' : c.tone, X, Y, scene.kind === 'interior' ? facing(scene.grid, x, y) : undefined);
            const door = doorOverlay(scene, x, y);
            if (door) this.tile(ctx, door.tile, 'ink', X, Y, door.turn);
            continue;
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
  }

  private current(p: { x: number; y: number; fx: number; fy: number; t0: number }, now: number) {
    const k = p.t0 ? Math.min(1, (now - p.t0) / TWEEN_MS) : 1;
    const e = 1 - (1 - k) * (1 - k);
    return { x: p.fx + (p.x - p.fx) * e, y: p.fy + (p.y - p.fy) * e };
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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.ground, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = (x: number) => this.sx(x) + cw / 2;
    const cy = (y: number) => this.sy(y) + ch / 2;

    // Smouldering ruins.
    for (const [i, e] of this.air.embers.entries()) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 300 + i);
      ctx.fillStyle = this.palette.ember;
      this.glyph(ctx, '∴', cx(e.x), cy(e.y), false);
    }
    ctx.globalAlpha = 1;

    // People, foes, animals — gliding between cells.
    for (const d of this.things) {
      const p = this.pos.get(d.id);
      const at = p ? this.current(p, t) : d;
      const X = cx(at.x);
      const Y = cy(at.y);
      ctx.fillStyle = this.palette.paper; // a little paper behind each figure so it reads over the ground
      ctx.fillRect(X - cw * 0.45, Y - ch * 0.45, cw * 0.9, ch * 0.9);
      const tile = this.tiles ? thingTile(this.scene, d) : undefined;
      if (tile !== undefined) this.tile(ctx, tile, d.tone === 'bold' ? 'ink' : d.tone, X - cw / 2, Y - ch / 2);
      else {
        ctx.fillStyle = this.palette[d.tone];
        this.glyph(ctx, d.ch, X, Y, d.tone === 'bold' || d.tone === 'ember');
      }
    }

    // Smoke and sparks.
    if (!this.still) {
      for (const [i, s] of this.air.smoke.entries()) {
        for (let k = 0; k < 3; k++) {
          const ph = (t / 2600 + k / 3 + rand(i * 7 + s.x)) % 1;
          ctx.globalAlpha = (1 - ph) * 0.45;
          ctx.fillStyle = this.palette.mid;
          ctx.beginPath();
          ctx.arc(cx(s.x) + (Math.sin(ph * 5 + i) * 0.5 + ph * 0.6) * cw, cy(s.y) - (0.2 + ph * 2.6) * ch, cw * (0.14 + ph * 0.22), 0, Math.PI * 2);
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
    const darkness = this.air.darkness ?? (this.indoors ? 0 : ({ night: 0.62, dusk: 0.3, dawn: 0.22, day: 0 }[this.phase as 'day'] ?? 0));
    if (darkness > 0) {
      const dctx = this.dark.getContext('2d')!;
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dctx.globalCompositeOperation = 'source-over';
      dctx.clearRect(0, 0, W, H);
      dctx.globalAlpha = darkness;
      dctx.fillStyle = this.palette.night;
      dctx.fillRect(0, 0, W, H);
      dctx.globalAlpha = 1;
      dctx.globalCompositeOperation = 'destination-out';
      for (const l of this.air.lights) {
        const flicker = this.still ? 1 : 0.94 + 0.06 * Math.sin(t / 140 + l.x);
        const r = l.r * cw * 1.25 * flicker;
        const g = dctx.createRadialGradient(cx(l.x), cy(l.y), 0, cx(l.x), cy(l.y), r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.75)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.fillStyle = g;
        dctx.fillRect(cx(l.x) - r, cy(l.y) - r, r * 2, r * 2);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.dark, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Weather.
    if (!this.indoors) this.drawWeather(ctx, t, W, H);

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
