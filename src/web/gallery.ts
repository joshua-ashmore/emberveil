// The sprite gallery: every picture the game draws, laid out on one page so they can be looked over
// side by side — every facing and stride, every trade's clothes, every tile and piece of furniture.
// Open /gallery.html while `npm run web` is running.

import { figureSprites } from './art/figures.ts';
import { groundSprites } from './art/ground.ts';
import { propSprites } from './art/props.ts';
import { ITEM_TILES, itemArt } from './art/items.ts';

const root = document.getElementById('gallery')!;
const zoomEl = document.getElementById('zoom') as HTMLSelectElement;
const filterEl = document.getElementById('filter') as HTMLInputElement;
const bgEl = document.getElementById('bg') as HTMLSelectElement;

const all = [...figureSprites(), ...groundSprites(), ...propSprites(), ...ITEM_TILES.map((t) => ({ group: 'Items', name: String(t), img: itemArt(t) }))];

function draw() {
  const k = Number(zoomEl.value);
  const q = filterEl.value.trim().toLowerCase();
  document.body.dataset.bg = bgEl.value;
  root.replaceChildren();
  const groups = new Map<string, typeof all>();
  for (const s of all) {
    if (q && !`${s.group} ${s.name}`.toLowerCase().includes(q)) continue;
    groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
  }
  for (const [group, items] of groups) {
    const sec = document.createElement('section');
    const h = document.createElement('h2');
    h.textContent = `${group} (${items.length})`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const s of items) {
      const fig = document.createElement('figure');
      const c = document.createElement('canvas');
      c.width = s.img.width * k;
      c.height = s.img.height * k;
      const x = c.getContext('2d')!;
      x.imageSmoothingEnabled = false;
      x.drawImage(s.img, 0, 0, c.width, c.height);
      const cap = document.createElement('figcaption');
      cap.textContent = s.name;
      fig.append(c, cap);
      grid.append(fig);
    }
    sec.append(h, grid);
    root.append(sec);
  }
}

for (const el of [zoomEl, filterEl, bgEl]) el.addEventListener('input', draw);
draw();
