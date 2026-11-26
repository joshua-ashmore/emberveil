// The scene tour: every town, wild place and building interior drawn in full, at the season and hour you
// pick — the whole look of the game on one page. For checking pictures without walking everywhere.
// Open /tour.html while `npm run web` is running.

import { content } from '../content/index.ts';
import { dayOfSeason, dawnHour, duskHour, isBonfireDay, seasonOf } from '../content/rules/calendar.ts';
import type { Season } from '../content/rules/calendar.ts';
import { Game } from '../game/game.ts';
import type { Scene } from '../game/scene.ts';
import { artCell } from './art/ground.ts';
import { artThing } from './art/figures.ts';
import { ART } from './art/pixels.ts';

const $ = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const root = document.getElementById('tour')!;
const TOWNS = ['ashford', 'millbrook', 'thornwick', 'highmoor'];
const WILDS = ['whisperwood', 'hollow', 'stones', 'pass', 'barrow', 'emberdeep', 'crag'];

/** A day in that season (the tenth, or bonfire night in autumn if asked). */
function dayFor(s: Season, festive: boolean): number {
  for (let d = 1; d < 200; d++) if (seasonOf(d) === s && dayOfSeason(d) === (festive && s === 'autumn' ? 14 : festive ? 1 : 10)) return d;
  return 1;
}

function minuteFor(time: string, day: number): number {
  if (time === 'morning') return Math.round((dawnHour(day) + 2) * 60);
  if (time === 'noon') return 12 * 60;
  if (time === 'dusk') return Math.round((duskHour(day) + 0.6) * 60);
  return 23 * 60;
}

/** Draw a whole scene: ground, things, people, then the dark and its lights. */
function draw(scene: Scene, dark: number): HTMLCanvasElement {
  const g = scene.grid;
  const c = document.createElement('canvas');
  c.width = g.w * ART;
  c.height = g.h * ART;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  scene.seen.fill(1);
  scene.visible.fill(1);
  ctx.fillStyle = '#0b0920';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const layers = artCell(scene, x, y, scene.terrain(x, y), 0);
      for (const l of layers ?? []) ctx.drawImage(l.img, x * ART, y * ART + (l.dy ?? 0));
    }
  }
  for (const d of scene.drawables()) {
    const a = artThing(scene, d);
    if (a) ctx.drawImage(a.img, d.x * ART + a.dx, d.y * ART + a.dy, a.w, a.h);
  }
  const air = scene.ambient();
  for (const f of air.flames ?? []) {
    for (let k = 0; k < 4; k++) {
      const h = Math.round(4 + (f.heat / 100) * 10);
      for (let j = 0; j < h; j++) {
        ctx.fillStyle = j < h * 0.3 ? '#e2673c' : j < h * 0.65 ? '#f08a4b' : j < h * 0.9 ? '#f7c25c' : '#fff1b8';
        ctx.fillRect(f.x * ART + 2 + k * 3, f.y * ART + 14 - j, j < h * 0.4 ? 2 : 1, 1);
      }
    }
  }
  const depth = air.darkness ?? dark;
  if (depth > 0) {
    const shade = document.createElement('canvas');
    shade.width = c.width;
    shade.height = c.height;
    const s = shade.getContext('2d')!;
    s.fillStyle = `rgba(11, 9, 32, ${Math.min(0.85, depth * 1.25)})`;
    s.fillRect(0, 0, c.width, c.height);
    s.globalCompositeOperation = 'destination-out';
    for (const l of air.lights) {
      const r = l.r * ART * 1.25;
      const cx = l.x * ART + 8;
      const cy = l.y * ART + 8 - (l.kind === 'lamp' ? 12 : 0);
      const grad = s.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.75)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      s.fillStyle = grad;
      s.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.drawImage(shade, 0, 0);
    ctx.globalCompositeOperation = 'screen';
    for (const l of air.lights) {
      if (!l.kind) continue;
      const r = l.r * ART;
      const cx = l.x * ART + 8;
      const cy = l.y * ART + 8;
      const grad = ctx.createRadialGradient(cx, cy - (l.kind === 'lamp' ? 12 : 0), 0, cx, cy, r);
      grad.addColorStop(0, `rgba(255, ${l.kind === 'fire' ? 140 : 176}, 80, ${0.4 * Math.min(1, depth / 0.55)})`);
      grad.addColorStop(1, 'rgba(255, 140, 60, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  return c;
}

function figure(title: string, canvas: HTMLCanvasElement, zoom: number) {
  canvas.style.width = `${canvas.width * zoom}px`;
  canvas.style.height = `${canvas.height * zoom}px`;
  const fig = document.createElement('figure');
  const scroll = document.createElement('div');
  scroll.className = 'scroll';
  scroll.append(canvas);
  const cap = document.createElement('figcaption');
  cap.textContent = title;
  fig.append(cap, scroll);
  return fig;
}

/** A fresh world at the chosen moment, standing in `loc`. */
function worldAt(seed: number, day: number, minute: number, loc: string): Game {
  const g = Game.newGame(content, seed);
  g.mapMode = true;
  g.w.day = day;
  g.w.minute = minute;
  g.w.weather = seasonOf(day) === 'winter' ? 'snow' : 'clear';
  g.w.player.location = loc;
  delete g.w.player.pos;
  return g;
}

function darkness(day: number, minute: number): number {
  const h = minute / 60;
  if (h >= duskHour(day) + 2.5 || h < dawnHour(day) - 0.5) return 0.62;
  if (h >= duskHour(day)) return 0.3;
  return 0;
}

async function render() {
  root.replaceChildren();
  const season = $('season').value as Season;
  const festive = $('festive').checked;
  const day = dayFor(season, festive);
  const minute = minuteFor($('time').value, day);
  const zoom = Number($('zoom').value);
  const seed = Number($('seed').value) || 41;
  const show = $('show').value;
  const status = $('status');
  status.textContent = `day ${day}, ${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}${isBonfireDay(day) ? ' · bonfire night' : ''}`;
  const sections: Array<[string, string[]]> = [];
  if (show === 'towns' || show === 'all') sections.push(['Towns', TOWNS]);
  if (show === 'wilds' || show === 'all') sections.push(['Wild places and below', WILDS]);
  for (const [title, places] of sections) {
    const h = document.createElement('h2');
    h.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'grid';
    root.append(h, grid);
    for (const loc of places) {
      const g = worldAt(seed, day, minute, loc);
      if (!g.w.locations[loc]) continue;
      if (festive && TOWNS.includes(loc) && !isBonfireDay(day)) g.w.flags[`feast:${loc}`] = day;
      const scene = g.getScene();
      if (!scene) continue;
      grid.append(figure(g.w.locations[loc].name, draw(scene, scene.kind === 'dungeon' ? 0 : darkness(day, minute)), zoom));
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (show === 'inside' || show === 'all') {
    for (const town of TOWNS) {
      const h = document.createElement('h2');
      h.textContent = `Inside ${town[0].toUpperCase()}${town.slice(1)}`;
      const grid = document.createElement('div');
      grid.className = 'grid';
      root.append(h, grid);
      const g = worldAt(seed, day, minute, town);
      const scene = g.getScene();
      if (!scene?.town) continue;
      for (const pt of Object.keys(scene.buildings)) {
        if (!scene.doors[pt] || scene.burned(pt)) continue;
        g.enterBuilding(pt);
        const inside = g.getScene();
        if (inside && inside !== scene) grid.append(figure(scene.town.buildings[pt], draw(inside, 0), zoom + 1));
        g.leaveBuilding();
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }
}

for (const id of ['season', 'time', 'show', 'zoom', 'seed', 'festive']) $(id).addEventListener('change', () => void render());
void render();
