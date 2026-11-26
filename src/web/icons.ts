// Small item icons, from our own pixel art (art/items.ts), scaled up crisply.

import { itemArt } from './art/items.ts';

export function icon(tile: number, size = 24): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  c.width = size * dpr;
  c.height = size * dpr;
  c.style.width = `${size}px`;
  c.style.height = `${size}px`;
  c.className = 'icon';
  c.setAttribute('aria-hidden', 'true');
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.drawImage(itemArt(tile), 0, 0, c.width, c.height);
  return c;
}
