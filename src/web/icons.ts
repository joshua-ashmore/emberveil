// Small item icons from the 1-bit pack, recoloured in the page's ink so they work in light and dark.

const sheet = new Image();
sheet.src = 'tiles/kenney-1bit.png';
const waiting: Array<() => void> = [];
sheet.onload = () => waiting.splice(0).forEach((f) => f());

export function icon(tile: number, size = 24): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  c.width = size * dpr;
  c.height = size * dpr;
  c.style.width = `${size}px`;
  c.style.height = `${size}px`;
  c.className = 'icon';
  c.setAttribute('aria-hidden', 'true');
  const draw = () => {
    const x = c.getContext('2d')!;
    x.imageSmoothingEnabled = false;
    x.drawImage(sheet, (tile % 49) * 16, Math.floor(tile / 49) * 16, 16, 16, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    x.fillRect(0, 0, c.width, c.height);
  };
  if (sheet.complete && sheet.naturalWidth) draw();
  else waiting.push(draw);
  return c;
}
