// The Whisperwood: a forest generated once per world. Each new day brings a fresh pack of wolves
// (a bigger one while someone's asked you to deal with them) and new feverwort to gather.

import { generateForest } from '../../engine/map.ts';
import type { Point, WildDef } from '../../engine/map.ts';
import { living, progressRequests } from '../../engine/world.ts';

/** Open ground under the eaves of the trees — where feverwort grows. */
function shadyCells(layout: ReturnType<WildDef['layout']>): Point[] {
  const { grid } = layout;
  const out: Point[] = [];
  for (let y = 1; y < grid.h - 1; y++) {
    for (let x = 1; x < grid.w - 1; x++) {
      if (grid.get(x, y) !== ' ') continue;
      const trees = [grid.get(x + 1, y), grid.get(x - 1, y), grid.get(x, y + 1), grid.get(x, y - 1)].filter((c) => c === 'T').length;
      if (trees >= 2) out.push({ x, y });
    }
  }
  return out;
}

export const whisperwood: WildDef = {
  id: 'whisperwood',
  sight: { day: 10, night: 5 },
  layout: (seed) =>
    generateForest(seed, 64, 22, [
      { x: 14, y: 21, to: 'ashford' },
      { x: 49, y: 21, to: 'millbrook' },
      { x: 63, y: 6, to: 'hollow' },
      { x: 0, y: 8, to: 'thornwick' },
      { x: 30, y: 0, to: 'stones' },
    ]),
  populationKey: (w) => `day${w.day}:${Object.keys(w.flags).filter((k) => k.startsWith('heirloom:')).join()}`,
  populate(w, rng, layout) {
    const wanted = living(w).some((n) => n.request?.kind === 'wolves' && n.request.progress < 1);
    const wolves = rng.int(1, 3) + (wanted ? 2 : 0);
    const shade = shadyCells(layout);
    const heirlooms = Object.keys(w.flags)
      .filter((k) => k.startsWith('heirloom:') && !w.player.goods[k])
      .map((k) => ({ ...shade[Math.abs(Array.from(k).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % shade.length], kind: 'heirloom' as const, id: k, owner: k.slice(9) }));
    return {
      monsters: Array.from({ length: wolves }, () => ({ name: 'a grey wolf', glyph: 'w', hp: 7, attack: 3, gold: rng.int(1, 3), flees: 0.4 })),
      pickups: [...Array.from({ length: rng.int(3, 6) }, () => rng.pick(shade)!).filter(Boolean), ...heirlooms],
    };
  },
  onKill(w) {
    w.player.goods.pelt = (w.player.goods.pelt ?? 0) + 1;
    w.flags['stat:wolves'] = ((w.flags['stat:wolves'] as number) ?? 0) + 1;
    const before = living(w).filter((n) => n.request?.kind === 'wolves' && n.request.progress < 1);
    progressRequests(w, 'wolves', 0.5); // thin the pack: two wolves satisfies whoever asked
    return ['You take its pelt.', ...before.filter((n) => n.request!.progress >= 1).map((n) => `That should thin the pack. ${n.name} will want to hear of this.`)];
  },
  onPickup(w) {
    w.player.herbs += w.flags.herbcraft ? 2 : 1;
    return w.flags.herbcraft ? 'You gather pale feverwort, the way the hermit showed you — root and all. (+2 herbs)' : 'You gather a sprig of pale feverwort. (+1 herbs)';
  },
};
