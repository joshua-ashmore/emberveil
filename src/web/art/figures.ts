// People, beasts and things, drawn. A person is built in layers — shadow, legs, body, arms, head, hair,
// beard, and whatever their work puts on them (an apron, a helm, a straw hat, a pack) — from their look,
// which they inherit from their parents. You're built the same way, from the look you chose, and what
// you wear and what you've done show on you.

import type { Drawable, Scene } from '../../game/scene.ts';
import { CLOTHES, HAIR_COLOURS, SKINS, defaultPlayerLook, lookOf } from '../../game/looks.ts';
import type { Look } from '../../engine/types.ts';
import { C, Pix, mix, sprite } from './pixels.ts';

export interface Outfit {
  hat?: 'straw' | 'cap' | 'helm' | 'hood' | 'coif' | 'crown';
  hatColour?: string;
  apron?: string;
  robe?: string;
  pack?: boolean;
  tool?: 'sword' | 'spear' | 'staff' | 'pick' | 'hammer' | 'axe' | 'bow';
  mail?: boolean;
  mask?: boolean;
  cape?: string;
}

const ROLE: Record<string, Outfit> = {
  farmer: { hat: 'straw' }, farmhand: { hat: 'straw' }, shepherd: { hat: 'straw', tool: 'staff' },
  smith: { apron: C.soil1, tool: 'hammer' }, innkeeper: { apron: C.white }, baker: { apron: C.white }, miller: { apron: C.cream, hat: 'cap', hatColour: C.cream },
  priest: { robe: C.white }, elder: { robe: C.mauve, tool: 'staff' }, healer: { robe: C.moss1 },
  captain: { hat: 'helm', mail: true, tool: 'sword', cape: C.red }, guard: { hat: 'helm', mail: true, tool: 'spear' },
  peddler: { pack: true, hat: 'cap', hatColour: C.soil2 }, hunter: { hat: 'hood', hatColour: C.moss1, tool: 'bow' }, weaver: { hat: 'coif', hatColour: C.cream },
  fisher: { hat: 'cap', hatColour: C.navy }, miner: { hat: 'cap', hatColour: C.stone1, tool: 'pick' }, woodcutter: { tool: 'axe' },
  carter: { hat: 'cap', hatColour: C.soil3 }, netmaker: { hat: 'coif', hatColour: C.sand }, hermit: { hat: 'hood', hatColour: C.soil2, tool: 'staff', robe: C.soil2 },
  outlaw: { hat: 'hood', hatColour: C.shade, mask: true, tool: 'sword' }, fence: { hat: 'hood', hatColour: C.plum },
};

/** Draw a person: 16×16, facing you, turned a little left or right. */
export function person(look: Look, o: Outfit, left: boolean): HTMLCanvasElement {
  const key = `person:${JSON.stringify(look)}:${JSON.stringify(o)}:${left}`;
  return sprite(key, (p) => {
    const skin = SKINS[look.skin % SKINS.length];
    const hair = HAIR_COLOURS[look.hairColour % HAIR_COLOURS.length];
    const top = CLOTHES[look.top % CLOTHES.length];
    const bottom = CLOTHES[look.bottom % CLOTHES.length];
    const child = look.build === 'child';
    const broad = look.build === 'broad';
    const dy = child ? 3 : 0; // children stand shorter
    const ink = C.ink;
    const shade = (c: string) => mix(c, ink, 0.35);
    p.oval(8, 14.5, 4.5, 1.3, 'rgba(0,0,0,0.28)');
    if (o.cape) p.rect(4, 7 + dy, 8, child ? 4 : 6, shade(o.cape));
    // Legs and boots.
    const legTop = child ? 12 : 11;
    p.rect(6, legTop, 2, 14 - legTop, bottom);
    p.rect(9, legTop, 2, 14 - legTop, bottom);
    p.rect(6, 13, 2, 1, C.wood0), p.rect(9, 13, 2, 1, C.wood0);
    // Body.
    const bx = broad ? 4 : 5;
    const bw = broad ? 8 : 6;
    const bodyTop = 7 + dy;
    const bodyBot = child ? 12 : 11;
    p.rect(bx, bodyTop, bw, bodyBot - bodyTop, top);
    p.rect(bx, bodyBot - 1, bw, 1, shade(top));
    if (o.robe) (p.rect(bx, bodyTop, bw, 13 - bodyTop, o.robe), p.rect(bx, 12, bw, 1, shade(o.robe)));
    if (o.mail) for (let y = bodyTop; y < bodyBot; y++) for (let x = bx; x < bx + bw; x++) if ((x + y) % 2 === 0) p.px(x, y, C.stone3);
    if (o.apron) (p.rect(bx + 1, bodyTop + 1, bw - 2, (o.robe ? 13 : bodyBot + 1) - bodyTop - 1, o.apron), p.rect(bx + 1, bodyTop + 1, bw - 2, 1, shade(o.apron)));
    // Arms and hands.
    p.rect(bx - 1, bodyTop + 1, 1, bodyBot - bodyTop - 1, shade(o.robe ?? top));
    p.rect(bx + bw, bodyTop + 1, 1, bodyBot - bodyTop - 1, shade(o.robe ?? top));
    p.px(bx - 1, bodyBot, skin), p.px(bx + bw, bodyBot, skin);
    // Head.
    const hy = 2 + dy;
    p.rect(5, hy, 6, 5, skin);
    p.rect(5, hy + 4, 6, 1, shade(skin));
    const ex = left ? [6, 8] : [7, 9];
    p.px(ex[0], hy + 2, ink), p.px(ex[1], hy + 2, ink);
    if (look.beard) (p.rect(5, hy + 3, 6, 2, hair), p.px(left ? 7 : 8, hy + 3, shade(skin)));
    // Hair.
    if (o.hat !== 'hood' && o.hat !== 'helm') {
      switch (look.hair) {
        case 'bald':
          p.px(6, hy, mix(skin, C.white, 0.3));
          break;
        case 'long':
          p.rect(5, hy - 1, 6, 2, hair), p.rect(4, hy, 1, 6, hair), p.rect(11, hy, 1, 6, hair);
          break;
        case 'bun':
          p.rect(5, hy - 1, 6, 2, hair), p.rect(7, hy - 3, 2, 2, hair);
          break;
        case 'braid':
          p.rect(5, hy - 1, 6, 2, hair), p.rect(left ? 11 : 4, hy + 1, 1, 6, hair), p.px(left ? 11 : 4, hy + 7, C.red);
          break;
        case 'curly':
          p.rect(4, hy - 1, 8, 2, hair), p.px(4, hy + 1, hair), p.px(11, hy + 1, hair), p.px(5, hy - 2, hair), p.px(8, hy - 2, hair), p.px(10, hy - 2, hair);
          break;
        case 'tied':
          p.rect(5, hy - 1, 6, 2, hair), p.px(left ? 11 : 4, hy + 1, hair), p.px(left ? 12 : 3, hy + 2, hair);
          break;
        case 'shaggy':
          p.rect(5, hy - 1, 6, 2, hair), p.rect(5, hy + 1, left ? 2 : 3, 1, hair), p.rect(4, hy, 1, 3, hair), p.rect(11, hy, 1, 3, hair);
          break;
        default:
          p.rect(5, hy - 1, 6, 2, hair), p.px(4, hy, hair), p.px(11, hy, hair);
      }
    }
    // Hats.
    const hc = o.hatColour ?? C.soil2;
    switch (o.hat) {
      case 'straw':
        p.rect(3, hy - 1, 10, 1, C.wheat), p.rect(5, hy - 3, 6, 2, C.straw), p.rect(5, hy - 2, 6, 1, C.roofThatch2);
        break;
      case 'cap':
        p.rect(5, hy - 2, 6, 2, hc), p.rect(left ? 3 : 9, hy - 1, 4, 1, shade(hc));
        break;
      case 'helm':
        p.rect(4, hy - 2, 8, 3, C.stone2), p.rect(4, hy - 2, 8, 1, C.stone3), p.rect(7, hy - 3, 2, 1, C.stone1), p.rect(4, hy + 1, 1, 2, C.stone2), p.rect(11, hy + 1, 1, 2, C.stone2);
        break;
      case 'hood':
        p.rect(4, hy - 2, 8, 3, hc), p.rect(4, hy, 1, 5, hc), p.rect(11, hy, 1, 5, hc), p.rect(5, hy - 2, 6, 1, shade(hc));
        break;
      case 'coif':
        p.rect(4, hy - 1, 8, 2, hc), p.rect(4, hy + 1, 1, 3, hc), p.rect(11, hy + 1, 1, 3, hc);
        break;
      case 'crown':
        p.rect(5, hy - 2, 6, 2, C.gold), p.px(5, hy - 3, C.gold), p.px(8, hy - 3, C.gold), p.px(10, hy - 3, C.gold), p.px(7, hy - 1, C.red);
        break;
    }
    if (o.mask) p.rect(5, hy + 3, 6, 2, C.shade);
    if (o.pack) (p.rect(left ? 10 : 2, bodyTop, 4, 4, C.soil2), p.rect(left ? 10 : 2, bodyTop, 4, 1, C.soil3));
    // What's in their hand.
    const hx = left ? bx - 2 : bx + bw + 1;
    switch (o.tool) {
      case 'sword':
        p.rect(hx, bodyTop - 2, 1, 7, C.stone4), p.rect(hx - 1, bodyTop + 4, 3, 1, C.gold);
        break;
      case 'spear':
        p.rect(hx, 1, 1, 13, C.wood2), p.px(hx, 0, C.stone4), p.px(hx, 1, C.stone3);
        break;
      case 'staff':
        p.rect(hx, 3 + dy, 1, 11 - dy, C.wood1), p.px(hx, 2 + dy, C.wood2);
        break;
      case 'pick':
        p.rect(hx, bodyTop, 1, 6, C.wood2), p.rect(hx - 2, bodyTop, 5, 1, C.stone2);
        break;
      case 'hammer':
        p.rect(hx, bodyTop + 1, 1, 5, C.wood2), p.rect(hx - 1, bodyTop, 3, 2, C.stone1);
        break;
      case 'axe':
        p.rect(hx, bodyTop, 1, 6, C.wood2), p.rect(hx, bodyTop, 2, 3, C.stone3);
        break;
      case 'bow':
        p.rect(hx, bodyTop - 1, 1, 7, C.wood1), p.px(hx + (left ? 1 : -1), bodyTop - 1, C.wood1), p.px(hx + (left ? 1 : -1), bodyTop + 5, C.wood1);
        break;
    }
  });
}

// ---------------------------------------------------------------- beasts

const beast = (key: string, draw: (p: Pix) => void, w = 16, h = 16) => sprite(`beast:${key}`, draw, w, h);

const wolf = (fur: string, big: boolean) =>
  beast(`wolf:${fur}:${big}`, (p) => {
    const dark = mix(fur, C.ink, 0.4);
    p.oval(8, 14.5, 6, 1.3, 'rgba(0,0,0,0.28)');
    const s = big ? 1 : 0;
    p.rect(3 - s, 7 - s, 9 + s * 2, 5 + s, fur); // body
    p.rect(3 - s, 11, 9 + s * 2, 1, dark);
    p.rect(3 - s, 12, 2, 2, dark), p.rect(10 + s, 12, 2, 2, dark), p.rect(6, 12, 1, 2, dark); // legs
    p.rect(10 + s, 4 - s, 5, 5, fur); // head
    p.px(11 + s, 3 - s, fur), p.px(14 + s, 3 - s, fur); // ears
    p.px(13 + s, 6 - s, C.flame); // eye
    p.rect(14 + s, 7 - s, 2, 1, C.ink); // snout
    p.rect(0, 6, 3, 2, fur); // tail
  });

const skeleton = (crown: boolean) =>
  beast(`skel:${crown}`, (p) => {
    p.oval(8, 14.5, 4.5, 1.3, 'rgba(0,0,0,0.28)');
    if (crown) p.rect(3, 7, 10, 7, C.blood);
    p.rect(5, 2, 6, 5, C.stone4);
    p.px(6, 4, C.ink), p.px(9, 4, C.ink), p.rect(6, 6, 4, 1, C.stone2);
    for (let y = 7; y < 11; y++) p.rect(5, y, 6, 1, y % 2 ? C.stone4 : C.stone2);
    p.rect(7, 7, 2, 5, C.stone3);
    p.rect(6, 11, 1, 3, C.stone4), p.rect(9, 11, 1, 3, C.stone4);
    p.rect(4, 7, 1, 4, C.stone4), p.rect(11, 7, 1, 4, C.stone4);
    if (crown) (p.rect(5, 0, 6, 2, C.gold), p.px(5, -1, C.gold), p.px(7, 1, C.red));
  });

const ghost = (tone: string) =>
  beast(`ghost:${tone}`, (p) => {
    p.ctx.globalAlpha = 0.8;
    p.oval(8, 7, 5, 5, tone);
    p.rect(3, 7, 10, 6, tone);
    for (let x = 3; x < 13; x += 2) p.px(x, 13, tone);
    p.px(6, 6, C.ink), p.px(9, 6, C.ink), p.rect(7, 9, 2, 2, C.ink);
    p.ctx.globalAlpha = 1;
  });

const zombie = () =>
  beast('zombie', (p) => {
    p.oval(8, 14.5, 4.5, 1.3, 'rgba(0,0,0,0.28)');
    p.rect(5, 2, 6, 5, C.olive), p.px(6, 4, C.red), p.px(9, 4, C.ink);
    p.rect(5, 7, 6, 4, C.soil1), p.rect(3, 7, 2, 1, C.olive), p.rect(11, 7, 2, 1, C.olive);
    p.rect(6, 11, 2, 3, C.soil0), p.rect(9, 11, 2, 3, C.soil0);
  });

const hound = (fur: string) => wolf(fur, false);

const spider = () =>
  beast('spider', (p) => {
    p.oval(8, 9, 4, 3, C.shade), p.oval(8, 6, 2.5, 2, C.ink);
    for (const [x0, y0, x1] of [[4, 7, 1], [4, 10, 1], [12, 7, 15], [12, 10, 15]]) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) p.px(x, y0 + Math.abs(x - x0) / 2, C.ink);
    p.px(7, 5, C.red), p.px(9, 5, C.red);
  });

const bat = () =>
  beast('bat', (p) => {
    p.oval(8, 8, 2, 2, C.shade);
    p.rect(2, 6, 4, 2, C.shade), p.rect(10, 6, 4, 2, C.shade), p.px(1, 8, C.shade), p.px(14, 8, C.shade);
    p.px(7, 7, C.red), p.px(9, 7, C.red);
  });

const slime = (tone: string) =>
  beast(`slime:${tone}`, (p) => {
    p.oval(8, 11, 6, 4, tone), p.oval(7, 9, 2, 1.5, mix(tone, C.white, 0.4));
    p.px(6, 11, C.ink), p.px(10, 11, C.ink);
  });

const imp = () =>
  beast('imp', (p) => {
    p.oval(8, 14.5, 3.5, 1, 'rgba(0,0,0,0.28)');
    p.rect(6, 5, 5, 6, C.red), p.rect(5, 3, 7, 4, C.ember), p.px(5, 2, C.ember), p.px(11, 2, C.ember);
    p.px(7, 4, C.glow), p.px(10, 4, C.glow), p.rect(7, 11, 1, 3, C.red), p.rect(9, 11, 1, 3, C.red), p.rect(11, 9, 3, 1, C.ember);
  });

const heart = () =>
  beast('heart', (p) => {
    p.oval(8, 8, 7, 7, C.ember), p.oval(8, 8, 5, 5, C.orange), p.oval(8, 8, 3, 3, C.flame), p.oval(8, 8, 1.5, 1.5, C.glow);
  });

const drakeling = () =>
  beast('drakeling', (p) => {
    p.oval(8, 14.5, 5, 1.2, 'rgba(0,0,0,0.28)');
    p.rect(4, 8, 8, 4, C.red), p.rect(11, 5, 4, 4, C.red), p.px(13, 6, C.flame), p.rect(0, 9, 4, 1, C.red);
    p.rect(5, 6, 3, 2, C.ember), p.rect(5, 12, 1, 2, C.blood), p.rect(10, 12, 1, 2, C.blood);
  });

/** Cinderwing: bigger than a cell — 32×24, drawn reaching up and out. */
const drake = () =>
  beast('drake', (p) => {
    p.oval(16, 22, 12, 2, 'rgba(0,0,0,0.3)');
    p.rows(0, 0, [
      '................................',
      '......rr....................rr..',
      '.....rrrr..................rrrr.',
      '....rrrrrr................rrrrrr',
      '...rrrrrrrr....EEEE......rrrrrrr',
      '..rrrrrrrrrr..EEEEEE....rrrrrrrr',
      '.rrrrrrrrrrrrEEEEEEEE.rrrrrrrrr.',
      'rrrrrrrrrrrrrEEEEEEEErrrrrrrrr..',
      '.....rrrrrrrREEEEEEEERrrrrr.....',
      '..........RRREEEEEEEERRR........',
      '..........RRRREEEEEERRRRHHHH....',
      '..........RRRRREEEERRRRRHGHHH...',
      '...........RRRRRRRRRRRRRHHHHHH..',
      '............RRRRRRRRRRR...HHHHFF',
      '.............RRRRRRRRR.......FF.',
      '.............RR..RR..RR.........',
      '.............RR..RR..RR.........',
      '..TTTTTTTTTRRR..................',
      '.TT.............................',
    ], { r: C.blood, R: C.red, E: C.ember, H: C.red, G: C.glow, F: C.flame, T: C.blood });
  }, 32, 24);

const critter = (kind: string) =>
  beast(`critter:${kind}`, (p) => {
    switch (kind) {
      case 'chicken':
        p.oval(8, 10, 3.5, 3, C.white), p.rect(10, 5, 3, 3, C.white), p.px(13, 6, C.orange), p.px(11, 4, C.red), p.px(11, 6, C.ink), p.rect(7, 13, 1, 2, C.orange), p.rect(9, 13, 1, 2, C.orange);
        break;
      case 'dog':
        return void p.ctx.drawImage(wolf(C.soil3, false), 0, 0);
      case 'cat':
        p.oval(8, 11, 4, 2.5, C.stone1), p.rect(10, 6, 4, 4, C.stone1), p.px(10, 5, C.stone1), p.px(13, 5, C.stone1), p.px(11, 7, C.moss4), p.px(13, 7, C.moss4), p.rect(3, 8, 1, 4, C.stone1);
        break;
      case 'crow':
      case 'bird':
        p.oval(8, 10, 3, 2, kind === 'crow' ? C.ink : C.soil2), p.rect(10, 7, 3, 3, kind === 'crow' ? C.ink : C.soil2), p.px(13, 8, C.gold), p.rect(4, 9, 2, 1, kind === 'crow' ? C.shade : C.soil1);
        break;
      case 'rat':
        p.oval(8, 11, 3.5, 2, C.stone1), p.rect(11, 9, 3, 3, C.stone1), p.px(13, 10, C.ink), p.px(12, 8, C.rose), p.rect(1, 12, 4, 1, C.rose);
        break;
    }
  });

const pickup = (ch: string) =>
  sprite(`pickup:${ch}`, (p) => {
    switch (ch) {
      case '*': // feverwort
        p.rect(7, 7, 1, 7, C.moss1), p.oval(6, 8, 2, 1, C.moss3), p.oval(10, 6, 2, 1, C.moss3), p.px(7, 5, C.white), p.px(8, 4, C.white), p.px(6, 4, C.white);
        break;
      case '¤': // chest or strongbox
        p.rect(3, 6, 10, 7, C.wood1), p.rect(3, 6, 10, 2, C.wood2), p.rect(3, 9, 10, 1, C.stone1), p.rect(7, 8, 2, 3, C.gold);
        break;
      case '♦': // heirloom
        p.oval(8, 9, 3, 3, C.gold), p.oval(8, 9, 1.5, 1.5, C.red), p.rect(7, 3, 1, 4, C.stone3);
        break;
      case '◆': // ember shard
        p.rows(5, 3, ['..E..', '.EFE.', 'EFGFE', '.EFE.', '..E..', '..E..'], { E: C.ember, F: C.flame, G: C.glow });
        break;
      default:
        p.oval(8, 9, 2, 2, C.gold);
    }
  });

/** The picture for anything that stands on the map, and how far it reaches past its cell. */
export function artThing(scene: Scene, d: Drawable, left: boolean): { img: HTMLCanvasElement; w: number; h: number; dx: number; dy: number } | undefined {
  const w = scene.g.w;
  const one = (img: HTMLCanvasElement) => ({ img, w: 16, h: 16, dx: 0, dy: 0 });
  if (d.kind === 'pickup') return one(pickup(d.ch));
  if (d.kind === 'critter') {
    const c = scene.critters[Number(d.id.slice(7))];
    return c ? one(critter(c.kind)) : undefined;
  }
  if (d.kind === 'player') return one(person(w.player.look ?? defaultPlayerLook(), playerOutfit(scene), left));
  if (d.kind === 'npc') {
    const n = w.npcs[d.id];
    if (!n) return undefined;
    return one(person(lookOf(w, n), outfitOf(n.role, n.status.includes('bandit')), left));
  }
  // A foe.
  const a = scene.actors.find((x) => x.id === d.id);
  const n = a?.spec?.npc ? w.npcs[a.spec.npc] : undefined;
  if (n) return one(person(lookOf(w, n), outfitOf(a?.boss ? 'outlaw' : n.role, true), left));
  const name = a?.name ?? '';
  const dungeon = scene.kind === 'dungeon';
  switch (d.ch) {
    case 'w':
      if (dungeon) return one(ghost(C.frost));
      return one(name.includes('Old Grey') ? wolf(C.stone1, true) : wolf(name.includes('mountain') ? C.stone3 : C.stone2, false));
    case 'z':
      return one(zombie());
    case 'h':
      return one(hound(scene.loc === 'crag' ? C.ember : C.stone4));
    case 'g':
      return one(ghost(C.ice));
    case 'K':
      return one(skeleton(true));
    case 'b':
      return one(person({ skin: 2, hair: 'short', hairColour: 1, build: 'broad', top: 10, bottom: 3 }, { hat: 'hood', hatColour: C.shade, mask: true, tool: 'sword' }, left));
    case 'a':
      return one(spider());
    case 'v':
      return one(bat());
    case 'j':
      return one(slime(scene.loc === 'emberdeep' ? C.ember : C.moss3));
    case 'i':
      return one(imp());
    case 'Ω':
      return one(heart());
    case 'e':
      return one(ghost(C.orange));
    case 'd':
      return one(drakeling());
    case 'D':
      return { img: drake(), w: 32, h: 24, dx: -8, dy: -8 };
  }
  return undefined;
}

export function outfitOf(role: string, outlaw: boolean): Outfit {
  const o = { ...(ROLE[role] ?? {}) };
  if (outlaw && role !== 'fence') Object.assign(o, { hat: 'hood', hatColour: C.shade, mask: role === 'outlaw' });
  return o;
}

/** You, as you are: what you're wearing, what you carry, what you've become. */
export function playerOutfit(scene: Scene): Outfit {
  const w = scene.g.w;
  const p = w.player;
  const o: Outfit = {};
  if (p.gear?.weapon || p.items.includes('sword')) o.tool = 'sword';
  if (p.gear?.armor || p.items.includes('mail')) o.mail = true;
  if ((p.outlaw ?? 0) >= 25) Object.assign(o, { hat: 'hood', hatColour: C.shade });
  // Renown: a hero's red cape; whoever sealed the Veil, a gold one.
  if (w.flags.veilSealed) o.cape = C.gold;
  else if (p.titles.length >= 2 || w.flags.drakeSlain) o.cape = C.red;
  if (w.player.goods['drake-scale']) o.pack = true;
  return o;
}
