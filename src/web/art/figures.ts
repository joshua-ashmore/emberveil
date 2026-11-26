// People, beasts and things, drawn. A person is built in layers — shadow, legs, body, arms, head, hair,
// beard, and whatever their work puts on them (an apron, a helm, a straw hat, a pack) — from their look,
// which they inherit from their parents. You're built the same way, from the look you chose, and what
// you wear and what you've done show on you.

import type { Drawable, Scene } from '../../game/scene.ts';
import { bodyAt } from '../../game/scene/hunting.ts';
import { CLOTHES, HAIR_COLOURS, HAIR_STYLES, SKINS, defaultPlayerLook, lookOf } from '../../game/looks.ts';
import type { Look, NPC } from '../../engine/types.ts';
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

/** Which way someone is facing: toward you, away, or to a side. */
export type Face = 'down' | 'up' | 'left' | 'right';

/**
 * Draw a person: 16×16, facing `face`, at `step` of a walk (0 standing, 1 and 2 the two strides).
 * Left is the right-facing picture mirrored.
 */
export function person(look: Look, o: Outfit, face: Face = 'down', step = 0): HTMLCanvasElement {
  const key = `person:${JSON.stringify(look)}:${JSON.stringify(o)}`;
  if (face === 'left') {
    return sprite(`${key}:left:${step}`, (p) => {
      p.ctx.translate(16, 0);
      p.ctx.scale(-1, 1);
      p.ctx.drawImage(person(look, o, 'right', step), 0, 0);
    });
  }
  return sprite(`${key}:${face}:${step}`, (p) => (face === 'right' ? side(p, look, o, step) : frontOrBack(p, look, o, face === 'up', step)));
}

interface Body {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  child: boolean;
  broad: boolean;
  dy: number;
  hy: number;
  bodyTop: number;
  bodyBot: number;
  legTop: number;
}
const shade = (c: string) => mix(c, C.ink, 0.35);

function bodyOf(look: Look): Body {
  const child = look.build === 'child';
  const dy = child ? 3 : 0; // children stand shorter
  return {
    skin: SKINS[look.skin % SKINS.length],
    hair: HAIR_COLOURS[look.hairColour % HAIR_COLOURS.length],
    top: CLOTHES[look.top % CLOTHES.length],
    bottom: CLOTHES[look.bottom % CLOTHES.length],
    child,
    broad: look.build === 'broad',
    dy,
    hy: 2 + dy,
    bodyTop: 7 + dy,
    bodyBot: child ? 12 : 11,
    legTop: child ? 12 : 11,
  };
}

/** What's in their hand, held at column hx; `out` is the way the hand points (+1 right, −1 left). */
function tool(p: Pix, o: Outfit, hx: number, b: Body, out: number) {
  const { bodyTop, dy } = b;
  switch (o.tool) {
    case 'sword':
      p.rect(hx, bodyTop - 2, 1, 7, C.stone4), p.px(hx, bodyTop - 2, C.white), p.rect(hx - 1, bodyTop + 4, 3, 1, C.gold);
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
      p.rect(hx, bodyTop, 1, 6, C.wood2), p.rect(out > 0 ? hx : hx - 1, bodyTop, 2, 3, C.stone3);
      break;
    case 'bow':
      p.rect(hx, bodyTop - 1, 1, 7, C.wood1), p.px(hx - out, bodyTop - 1, C.wood1), p.px(hx - out, bodyTop + 5, C.wood1);
      break;
  }
}

/** Toward you, or (back) walking away. */
function frontOrBack(p: Pix, look: Look, o: Outfit, back: boolean, step: number) {
  const b = bodyOf(look);
  const { skin, hair, top, bottom, child, broad, dy, hy, bodyTop, bodyBot, legTop } = b;
  const ink = C.ink;
  p.oval(8, 14.5, 4.5, 1.3, 'rgba(0,0,0,0.28)');
  const bx = broad ? 4 : 5;
  const bw = broad ? 8 : 6;
  // From behind, the weapon is carried on the other side, half behind them.
  if (back) tool(p, o, bx - 2, b, -1);
  if (o.cape && !back) p.rect(4, bodyTop, 8, child ? 4 : 6, shade(o.cape));
  // Legs and boots; a stride lifts one leg.
  const lift = (leg: 0 | 1) => (step === 1 && leg === 0) || (step === 2 && leg === 1);
  for (const [leg, x] of [[0, 6], [1, 9]] as const) {
    const up = lift(leg) ? 1 : 0;
    p.rect(x, legTop, 2, 14 - legTop - up, bottom);
    p.rect(x, 13 - up, 2, 1, C.wood0);
  }
  // Body.
  p.rect(bx, bodyTop, bw, bodyBot - bodyTop, top);
  p.rect(bx, bodyBot - 1, bw, 1, shade(top));
  if (o.robe) (p.rect(bx, bodyTop, bw, 13 - bodyTop, o.robe), p.rect(bx, 12, bw, 1, shade(o.robe)));
  if (o.mail) for (let y = bodyTop; y < bodyBot; y++) for (let x = bx; x < bx + bw; x++) if ((x + y) % 2 === 0) p.px(x, y, C.stone3);
  if (o.apron && !back) (p.rect(bx + 1, bodyTop + 1, bw - 2, (o.robe ? 13 : bodyBot + 1) - bodyTop - 1, o.apron), p.rect(bx + 1, bodyTop + 1, bw - 2, 1, shade(o.apron)));
  if (o.apron && back) p.rect(bx, bodyTop + 3, bw, 1, o.apron); // just the ties
  // Arms swing against the legs.
  const sleeve = shade(o.robe ?? top);
  for (const [side, x] of [[0, bx - 1], [1, bx + bw]] as const) {
    const swing = lift(side === 0 ? 1 : 0) ? 1 : 0;
    p.rect(x, bodyTop + 1, 1, bodyBot - bodyTop - 1 - swing, sleeve);
    p.px(x, bodyBot - swing, skin);
  }
  if (back && o.cape) (p.rect(bx, bodyTop, bw, 13 - bodyTop - (child ? 1 : 0), o.cape), p.rect(bx, bodyTop, bw, 1, shade(o.cape)), p.rect(bx + bw / 2 - 1, bodyTop + 1, 1, 13 - bodyTop - 2, shade(o.cape)));
  if (back && o.pack) (p.rect(bx + 1, bodyTop, bw - 2, 4, C.soil2), p.rect(bx + 1, bodyTop, bw - 2, 1, C.soil3), p.rect(bx + 2, bodyTop + 2, bw - 4, 1, C.soil1));
  // Head.
  p.rect(5, hy, 6, 5, skin);
  p.rect(5, hy + 4, 6, 1, shade(skin));
  if (!back) {
    p.px(6, hy + 2, ink), p.px(9, hy + 2, ink);
    if (look.beard) (p.rect(5, hy + 3, 6, 2, hair), p.rect(7, hy + 3, 2, 1, shade(skin)));
  }
  // Hair.
  if (o.hat !== 'hood' && o.hat !== 'helm') {
    if (back) {
      if (look.hair === 'bald') p.px(7, hy, mix(skin, C.white, 0.3));
      else {
        const curlyish = look.hair === 'curly' || look.hair === 'shaggy';
        p.rect(curlyish ? 4 : 5, hy - 1, curlyish ? 8 : 6, 5, hair);
        p.rect(6, hy + 1, 1, 2, shade(hair));
        if (look.hair === 'long') p.rect(5, hy + 4, 6, 3, hair), p.rect(5, hy + 6, 6, 1, shade(hair));
        if (look.hair === 'braid') p.rect(7, hy + 4, 2, 5, hair), p.px(7, hy + 9, C.red), p.px(8, hy + 9, C.red);
        if (look.hair === 'bun') p.rect(7, hy - 3, 2, 2, hair);
        if (look.hair === 'tied') p.rect(7, hy + 4, 2, 2, hair);
      }
    } else {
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
          p.rect(5, hy - 1, 6, 2, hair), p.rect(4, hy + 1, 1, 6, hair), p.px(4, hy + 7, C.red);
          break;
        case 'curly':
          p.rect(4, hy - 1, 8, 2, hair), p.px(4, hy + 1, hair), p.px(11, hy + 1, hair), p.px(5, hy - 2, hair), p.px(8, hy - 2, hair), p.px(10, hy - 2, hair);
          break;
        case 'tied':
          p.rect(5, hy - 1, 6, 2, hair), p.px(4, hy + 1, hair), p.px(3, hy + 2, hair);
          break;
        case 'shaggy':
          p.rect(5, hy - 1, 6, 2, hair), p.rect(5, hy + 1, 3, 1, hair), p.rect(4, hy, 1, 3, hair), p.rect(11, hy, 1, 3, hair);
          break;
        default:
          p.rect(5, hy - 1, 6, 2, hair), p.px(4, hy, hair), p.px(11, hy, hair);
      }
    }
  }
  // Hats.
  const hc = o.hatColour ?? C.soil2;
  switch (o.hat) {
    case 'straw':
      p.rect(3, hy - 1, 10, 1, C.wheat), p.rect(5, hy - 3, 6, 2, C.straw), p.rect(5, hy - 2, 6, 1, C.roofThatch2);
      break;
    case 'cap':
      p.rect(5, hy - 2, 6, 2, hc);
      if (!back) p.rect(5, hy, 6, 1, shade(hc));
      break;
    case 'helm':
      p.rect(4, hy - 2, 8, 3, C.stone2), p.rect(4, hy - 2, 8, 1, C.stone3), p.rect(7, hy - 3, 2, 1, C.stone1), p.rect(4, hy + 1, 1, 2, C.stone2), p.rect(11, hy + 1, 1, 2, C.stone2);
      if (back) p.rect(5, hy + 1, 6, 3, C.stone1);
      break;
    case 'hood':
      p.rect(4, hy - 2, 8, 3, hc), p.rect(4, hy, 1, 5, hc), p.rect(11, hy, 1, 5, hc), p.rect(5, hy - 2, 6, 1, shade(hc));
      if (back) p.rect(5, hy + 1, 6, 4, hc), p.rect(7, hy + 1, 2, 4, shade(hc));
      break;
    case 'coif':
      p.rect(4, hy - 1, 8, 2, hc), p.rect(4, hy + 1, 1, 3, hc), p.rect(11, hy + 1, 1, 3, hc);
      if (back) p.rect(5, hy + 1, 6, 3, hc);
      break;
    case 'crown':
      p.rect(5, hy - 2, 6, 2, C.gold), p.px(5, hy - 3, C.gold), p.px(8, hy - 3, C.gold), p.px(10, hy - 3, C.gold), p.px(7, hy - 1, C.red);
      break;
  }
  if (o.mask && !back) p.rect(5, hy + 3, 6, 2, C.shade);
  if (o.pack && !back) (p.rect(2, bodyTop, 2, 4, C.soil2), p.rect(bx + 1, bodyTop, 1, 3, C.soil1), p.rect(bx + bw - 2, bodyTop, 1, 3, C.soil1));
  if (!back) tool(p, o, bx + bw + 1, b, 1);
}

/** Side on, walking right. */
function side(p: Pix, look: Look, o: Outfit, step: number) {
  const b = bodyOf(look);
  const { skin, hair, top, bottom, child, broad, hy, bodyTop, bodyBot, legTop } = b;
  p.oval(8, 14.5, 4, 1.3, 'rgba(0,0,0,0.28)');
  const bx = 6;
  const bw = broad ? 6 : 5;
  // A cape streams out behind.
  if (o.cape) (p.rect(4, bodyTop, 2, 13 - bodyTop - (child ? 1 : 0), shade(o.cape)), step === 1 && p.px(3, 12, shade(o.cape)));
  // Legs: together standing, apart mid-stride.
  if (step === 1) {
    p.rect(6, legTop, 2, 14 - legTop, shade(bottom)), p.rect(5, 13, 2, 1, C.wood0);
    p.rect(9, legTop, 2, 14 - legTop, bottom), p.rect(10, 13, 2, 1, C.wood0);
  } else if (step === 2) {
    p.rect(7, legTop, 2, 14 - legTop, shade(bottom)), p.rect(7, 13, 3, 1, C.wood0);
    p.rect(8, legTop, 2, 13 - legTop, bottom), p.rect(9, 12, 2, 1, C.wood0);
  } else {
    p.rect(7, legTop, 3, 14 - legTop, bottom), p.px(7, legTop, shade(bottom)), p.rect(7, 13, 4, 1, C.wood0);
  }
  if (o.pack) (p.rect(bx - 3, bodyTop, 3, 4, C.soil2), p.rect(bx - 3, bodyTop, 3, 1, C.soil3));
  // Body.
  p.rect(bx, bodyTop, bw, bodyBot - bodyTop, top);
  p.rect(bx, bodyBot - 1, bw, 1, shade(top));
  if (o.robe) (p.rect(bx, bodyTop, bw, 13 - bodyTop, o.robe), p.rect(bx, 12, bw, 1, shade(o.robe)));
  if (o.mail) for (let y = bodyTop; y < bodyBot; y++) for (let x = bx; x < bx + bw; x++) if ((x + y) % 2 === 0) p.px(x, y, C.stone3);
  if (o.apron) p.rect(bx + bw - 1, bodyTop + 1, 2, (o.robe ? 13 : bodyBot + 1) - bodyTop - 1, o.apron);
  // The near arm, swinging.
  const sleeve = shade(o.robe ?? top);
  const ax = bx + 1 + (step === 1 ? 1 : step === 2 ? -1 : 0);
  p.rect(ax, bodyTop + 1, 2, bodyBot - bodyTop - 1, sleeve);
  p.px(ax + (step === 1 ? 1 : 0), bodyBot, skin);
  // Head, looking ahead.
  p.rect(6, hy, 5, 5, skin);
  p.rect(6, hy + 4, 5, 1, shade(skin));
  p.px(11, hy + 2, skin); // nose
  p.px(9, hy + 2, C.ink);
  if (look.beard) (p.rect(8, hy + 3, 3, 2, hair), p.px(11, hy + 3, hair));
  if (o.hat !== 'hood' && o.hat !== 'helm') {
    switch (look.hair) {
      case 'bald':
        p.px(7, hy, mix(skin, C.white, 0.3));
        break;
      case 'long':
        p.rect(6, hy - 1, 5, 2, hair), p.rect(5, hy, 3, 6, hair);
        break;
      case 'bun':
        p.rect(6, hy - 1, 5, 2, hair), p.rect(6, hy, 2, 3, hair), p.rect(4, hy - 1, 2, 2, hair);
        break;
      case 'braid':
        p.rect(6, hy - 1, 5, 2, hair), p.rect(6, hy, 2, 3, hair), p.rect(5, hy + 2, 1, 6, hair), p.px(5, hy + 8, C.red);
        break;
      case 'curly':
        p.rect(5, hy - 2, 6, 3, hair), p.rect(5, hy, 3, 4, hair), p.px(10, hy - 2, mix(hair, C.ink, 0.2));
        break;
      case 'tied':
        p.rect(6, hy - 1, 5, 2, hair), p.rect(6, hy, 2, 3, hair), p.px(5, hy + 1, hair), p.px(4, hy + 2, hair);
        break;
      case 'shaggy':
        p.rect(5, hy - 1, 6, 2, hair), p.rect(5, hy, 3, 4, hair), p.px(10, hy + 1, hair);
        break;
      default:
        p.rect(6, hy - 1, 5, 2, hair), p.rect(6, hy, 2, 3, hair);
    }
  }
  const hc = o.hatColour ?? C.soil2;
  switch (o.hat) {
    case 'straw':
      p.rect(4, hy - 1, 9, 1, C.wheat), p.rect(6, hy - 3, 5, 2, C.straw), p.rect(6, hy - 2, 5, 1, C.roofThatch2);
      break;
    case 'cap':
      p.rect(6, hy - 2, 5, 2, hc), p.rect(10, hy - 1, 3, 1, shade(hc));
      break;
    case 'helm':
      p.rect(5, hy - 2, 6, 3, C.stone2), p.rect(5, hy - 2, 6, 1, C.stone3), p.rect(5, hy + 1, 2, 3, C.stone1), p.px(10, hy + 1, C.stone2);
      break;
    case 'hood':
      p.rect(5, hy - 2, 6, 3, hc), p.rect(5, hy, 3, 5, hc), p.rect(5, hy - 2, 6, 1, shade(hc));
      break;
    case 'coif':
      p.rect(5, hy - 1, 6, 2, hc), p.rect(5, hy + 1, 2, 3, hc);
      break;
    case 'crown':
      p.rect(6, hy - 2, 5, 2, C.gold), p.px(6, hy - 3, C.gold), p.px(8, hy - 3, C.gold), p.px(10, hy - 3, C.gold);
      break;
  }
  if (o.mask) p.rect(8, hy + 3, 4, 2, C.shade);
  tool(p, o, bx + bw, b, 1);
}

// ---------------------------------------------------------------- beasts

const beast = (key: string, draw: (p: Pix) => void, w = 16, h = 16) => sprite(`beast:${key}`, draw, w, h);

const wolf = (fur: string, big: boolean, step = 0) =>
  beast(`wolf:${fur}:${big}:${step}`, (p) => {
    const dark = mix(fur, C.ink, 0.4);
    p.oval(8, 14.5, 6, 1.3, 'rgba(0,0,0,0.28)');
    const s = big ? 1 : 0;
    p.rect(3 - s, 7 - s, 9 + s * 2, 5 + s, fur); // body
    p.rect(3 - s, 11, 9 + s * 2, 1, dark);
    const k = step === 1 ? 1 : step === 2 ? -1 : 0; // a lope: legs reach and gather
    p.rect(3 - s - k, 12, 2, 2, dark), p.rect(10 + s + k, 12, 2, 2, dark), p.rect(6 + k, 12, 1, 2, dark), p.rect(8 - k, 12, 1, 2, dark); // legs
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

const hound = (fur: string, step = 0) => wolf(fur, false, step);

/** A beast where it fell: on its side, then skinned raw, then picked down to bones. */
const corpse = (fur: string, skinned: boolean, butchered: boolean) =>
  beast(`corpse:${fur}:${skinned}:${butchered}`, (p) => {
    p.oval(8, 12, 7, 2.5, 'rgba(94,31,36,0.55)'); // blood soaked into the ground
    if (butchered) {
      p.rect(3, 10, 10, 1, C.stone4);
      for (const x of [4, 6, 8, 10]) p.rect(x, 8, 1, 3, C.stone4);
      p.oval(13, 9.5, 1.8, 1.5, C.stone4), p.px(13, 9, C.ink);
      return;
    }
    const hide = skinned ? '#a8484a' : fur;
    const dark = mix(hide, C.ink, 0.4);
    p.rect(2, 8, 10, 4, hide); // body, lying on its side
    p.rect(2, 11, 10, 1, dark);
    p.rect(11, 7, 4, 4, hide); // head
    p.px(14, 9, C.ink); // a closed eye
    p.rect(3, 12, 1, 2, dark), p.rect(5, 12, 1, 2, dark), p.rect(8, 12, 1, 2, dark), p.rect(10, 12, 1, 2, dark); // legs, out stiff
    p.rect(0, 9, 2, 1, hide); // tail
    if (skinned) (p.rect(3, 9, 7, 1, '#e8a6b3'), p.px(5, 10, C.white));
  });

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

/** How someone stands this moment: which way they face, and where they are in a stride. */
export interface Pose {
  face: Face;
  left: boolean; // the last way they went sideways: beasts only turn left or right
  step: number;
}
const STILL: Pose = { face: 'down', left: false, step: 0 };

const flipped = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** A picture turned to face the other way. */
export function mirror(img: HTMLCanvasElement): HTMLCanvasElement {
  let m = flipped.get(img);
  if (!m) {
    m = document.createElement('canvas');
    m.width = img.width;
    m.height = img.height;
    const c = m.getContext('2d')!;
    c.translate(img.width, 0);
    c.scale(-1, 1);
    c.drawImage(img, 0, 0);
    flipped.set(img, m);
  }
  return m;
}

/** The picture for anything that stands on the map, and how far it reaches past its cell. */
export function artThing(scene: Scene, d: Drawable, pose: Pose = STILL): { img: HTMLCanvasElement; w: number; h: number; dx: number; dy: number } | undefined {
  const w = scene.g.w;
  const { face, left, step } = pose;
  const one = (img: HTMLCanvasElement) => ({ img, w: 16, h: 16, dx: 0, dy: 0 });
  const beastly = (img: HTMLCanvasElement) => one(left ? mirror(img) : img);
  const who = (look: Look, o: Outfit) => one(person(look, o, face, step));
  if (d.kind === 'pickup') return one(pickup(d.ch));
  if (d.kind === 'body') {
    const b = bodyAt(scene, d.x, d.y);
    return b ? one(corpse(b.name.includes('Old Grey') ? C.stone1 : b.name.includes('mountain') ? C.stone3 : C.stone2, !!b.skinned, !!b.butchered)) : undefined;
  }
  if (d.kind === 'critter') {
    const c = scene.critters[Number(d.id.slice(7))];
    return c ? (c.kind === 'dog' ? beastly(wolf(C.soil3, false, step)) : beastly(critter(c.kind))) : undefined;
  }
  if (d.kind === 'player') return who(w.player.look ?? defaultPlayerLook(), playerOutfit(scene));
  if (d.kind === 'npc') {
    const n = w.npcs[d.id];
    if (!n) return undefined;
    return who(lookOf(w, n), outfitOf(n.role, n.status.includes('bandit')));
  }
  // A foe.
  const a = scene.actors.find((x) => x.id === d.id);
  const n = a?.spec?.npc ? w.npcs[a.spec.npc] : undefined;
  if (n) return who(lookOf(w, n), outfitOf(a?.boss ? 'outlaw' : n.role, true));
  const name = a?.name ?? '';
  const dungeon = scene.kind === 'dungeon';
  switch (d.ch) {
    case 'w':
      if (dungeon) return one(ghost(C.frost));
      return beastly(name.includes('Old Grey') ? wolf(C.stone1, true, step) : wolf(name.includes('mountain') ? C.stone3 : C.stone2, false, step));
    case 'z':
      return beastly(zombie());
    case 'h':
      return beastly(hound(scene.loc === 'crag' ? C.ember : C.stone4, step));
    case 'g':
      return one(ghost(C.ice));
    case 'K':
      return one(skeleton(true));
    case 'b':
      return who(BRIGAND, { hat: 'hood', hatColour: C.shade, mask: true, tool: 'sword' });
    case 'a':
      return one(spider());
    case 'v':
      return one(bat());
    case 'j':
      return one(slime(scene.loc === 'emberdeep' ? C.ember : C.moss3));
    case 'i':
      return beastly(imp());
    case 'Ω':
      return one(heart());
    case 'e':
      return one(ghost(C.orange));
    case 'd':
      return beastly(drakeling());
    case 'D': {
      const img = drake();
      return { img: left ? mirror(img) : img, w: 32, h: 24, dx: -8, dy: -8 };
    }
  }
  return undefined;
}

const BRIGAND: Look = { skin: 2, hair: 'short', hairColour: 1, build: 'broad', top: 10, bottom: 3 };

export function outfitOf(role: string, outlaw: boolean): Outfit {
  const o = { ...(ROLE[role] ?? {}) };
  if (outlaw && role !== 'fence') Object.assign(o, { hat: 'hood', hatColour: C.shade, mask: role === 'outlaw' });
  return o;
}

/** You, as you are: what you're wearing, what you carry, what you've become. */
/** What a trade has you wearing, by rank. */
export function tradeOutfit(trade: string, rank: number): Outfit {
  switch (trade) {
    case 'smithy': return { apron: C.soil1, ...(rank >= 1 ? { tool: 'hammer' as const } : {}) };
    case 'inn': return { apron: C.white };
    case 'watch': return { tool: 'spear', ...(rank >= 1 ? { hat: 'helm' as const } : {}), ...(rank >= 2 ? { mail: true, cape: C.navy } : {}) };
    case 'farm': return { hat: 'straw' };
    case 'mill': return { apron: C.cream, hat: 'cap', hatColour: C.cream };
    case 'bakery': return { apron: C.white, ...(rank >= 1 ? { hat: 'cap' as const, hatColour: C.white } : {}) };
    case 'healer': return rank >= 2 ? { robe: C.moss1 } : { apron: C.moss2 };
    case 'weaving': return { hat: 'coif', hatColour: C.cream };
    case 'fishing': return { hat: 'cap', hatColour: C.navy };
    case 'mine': return { hat: 'cap', hatColour: C.stone1, ...(rank >= 1 ? { tool: 'pick' as const } : {}) };
    case 'carting': return { hat: 'cap', hatColour: C.soil3 };
    case 'woods': return { tool: 'axe' };
    case 'flock': return { hat: 'straw', tool: 'staff' };
    case 'chapel': return rank >= 1 ? { robe: C.white } : {};
    case 'hall': return rank >= 2 ? { robe: C.mauve } : {};
  }
  return {};
}

export function playerOutfit(scene: Scene): Outfit {
  const w = scene.g.w;
  const p = w.player;
  const o: Outfit = {};
  // Your trade's clothes: an apron at the forge, a helm in the watch, flour on your cap at the mill.
  const c = p.career;
  if (c) Object.assign(o, tradeOutfit(c.trade, c.rank));
  if (p.gear?.weapon || p.items.includes('sword')) o.tool = 'sword';
  if (p.gear?.armor || p.items.includes('mail')) o.mail = true;
  if ((p.outlaw ?? 0) >= 25) Object.assign(o, { hat: 'hood', hatColour: C.shade });
  // Renown: a hero's red cape; whoever sealed the Veil, a gold one.
  if (w.flags.veilSealed) o.cape = C.gold;
  else if (p.titles.length >= 2 || w.flags.drakeSlain) o.cape = C.red;
  if (w.player.goods['drake-scale']) o.pack = true;
  return o;
}

// ---------------------------------------------------------------- the gallery

/** Everyone and everything that moves, for the sprite gallery. */
export function figureSprites(): Array<{ group: string; name: string; img: HTMLCanvasElement }> {
  const out: Array<{ group: string; name: string; img: HTMLCanvasElement }> = [];
  const add = (group: string, name: string, img: HTMLCanvasElement) => out.push({ group, name, img });
  const faces: Face[] = ['down', 'up', 'left', 'right'];
  const you = defaultPlayerLook();
  for (const f of faces) for (const st of [0, 1, 2]) add('Walking', `${f} ${st}`, person(you, {}, f, st));
  for (const [role, o] of Object.entries(ROLE)) for (const f of faces) add('Trades', `${role} ${f}`, person({ ...you, top: role.length, bottom: role.length + 3, hairColour: role.length % 9 }, o, f));
  for (const hair of HAIR_STYLES) for (const f of faces) add('Hair', `${hair} ${f}`, person({ ...you, hair, hairColour: 3 }, {}, f));
  for (const build of ['slim', 'broad', 'child'] as const) for (const f of faces) add('Builds', `${build} ${f}`, person({ ...you, build }, {}, f));
  for (let k = 0; k < SKINS.length; k++) add('Skin', `${k}`, person({ ...you, skin: k, beard: k % 2 === 0 }, {}, 'down'));
  const renown: Array<[string, Outfit]> = [['sword', { tool: 'sword' }], ['mail', { tool: 'sword', mail: true }], ['outlaw', { hat: 'hood', hatColour: C.shade, tool: 'sword' }], ['hero', { tool: 'sword', mail: true, cape: C.red }], ['veil-sealer', { tool: 'sword', mail: true, cape: C.gold, pack: true }]];
  for (const [name, o] of renown) for (const f of faces) add('You, as you become', `${name} ${f}`, person(you, o, f));
  for (const st of [0, 1, 2]) add('Beasts', `wolf ${st}`, wolf(C.stone2, false, st));
  add('Beasts', 'Old Grey', wolf(C.stone1, true));
  add('Beasts', 'hellhound', hound(C.ember));
  add('Beasts', 'skeleton king', skeleton(true));
  add('Beasts', 'ghost', ghost(C.ice));
  add('Beasts', 'zombie', zombie());
  add('Beasts', 'spider', spider());
  add('Beasts', 'bat', bat());
  add('Beasts', 'slime', slime(C.moss3));
  add('Beasts', 'ember slime', slime(C.ember));
  add('Beasts', 'imp', imp());
  add('Beasts', 'heart', heart());
  add('Beasts', 'drakeling', drakeling());
  add('Beasts', 'Cinderwing', drake());
  for (const k of ['chicken', 'cat', 'crow', 'bird', 'rat']) add('Critters', k, critter(k));
  add('Critters', 'dog', wolf(C.soil3, false));
  for (const [ch, name] of [['*', 'feverwort'], ['¤', 'chest'], ['♦', 'heirloom'], ['◆', 'ember shard']]) add('Pickups', name, pickup(ch));
  return out;
}

/**
 * A portrait for the conversation window: the same person you see walking about, face on, cropped to head
 * and shoulders, against a backdrop that warms or cools with how they feel about you.
 */
export function portraitOf(w: Scene['g']['w'], n: NPC, opinion = n.opinion): HTMLCanvasElement {
  const body = person(lookOf(w, n), outfitOf(n.role, n.status.includes('bandit')), 'down', 0);
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 10;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.fillStyle = opinion >= 30 ? '#5c3b25' : opinion <= -20 ? '#25335e' : '#34333d';
  x.fillRect(0, 0, 12, 10);
  x.fillStyle = 'rgba(255,255,255,0.07)';
  x.fillRect(0, 0, 12, 4);
  // Head and shoulders: the top of the figure, centred.
  x.drawImage(body, 2, 0, 12, 10, 0, 1, 12, 10);
  return c;
}
