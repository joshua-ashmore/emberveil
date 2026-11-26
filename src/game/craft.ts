// Pelts and leather: a hunter buys raw pelts or tans them for you; the smith, weaver and peddler buy leather.

import type { NPC } from '../engine/types.ts';
import { remember } from '../engine/world.ts';
import type { Game } from './game.ts';

const TAN = 2;
const PELT = 3;
const LEATHER = 8;

export function craftChoices(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  const p = g.w.player;
  const pelts = p.goods.pelt ?? 0;
  const leather = p.goods.leather ?? 0;
  const out: Array<{ key: string; label: string; enabled: boolean }> = [];
  if (n.role === 'hunter') {
    if (pelts) out.push({ key: 'craft:tan', label: `"Would you tan my pelts?" [${pelts} → leather, ${TAN * pelts} gold]`, enabled: p.gold >= TAN * pelts });
    if (pelts) out.push({ key: 'craft:sell-pelts', label: `[Sell your pelts] (${pelts} × ${PELT} gold)`, enabled: true });
  }
  if (['smith', 'weaver', 'peddler'].includes(n.role) && leather) out.push({ key: 'craft:sell-leather', label: `[Sell your leather] (${leather} × ${LEATHER} gold)`, enabled: true });
  return out;
}

export function doCraft(g: Game, n: NPC, key: string) {
  const p = g.w.player;
  const pelts = p.goods.pelt ?? 0;
  if (key === 'craft:tan') {
    p.gold -= TAN * pelts;
    p.goods.pelt = 0;
    p.goods.leather = (p.goods.leather ?? 0) + pelts;
    g.tick(60);
    remember(g.w, n, { weight: 1, text: 'you brought me good pelts', id: `tan:${g.w.day}` });
    return g.say(`${n.name} scrapes and soaks and stretches. An hour later: ${pelts} piece${pelts === 1 ? '' : 's'} of soft, good leather.`);
  }
  if (key === 'craft:sell-pelts') {
    p.gold += PELT * pelts;
    p.goods.pelt = 0;
    return g.say(`${n.name} turns the pelts over, nods, and pays ${PELT * pelts} gold.`);
  }
  if (key === 'craft:sell-leather') {
    const l = p.goods.leather ?? 0;
    p.gold += LEATHER * l;
    p.goods.leather = 0;
    return g.say(`${n.name} feels the leather between finger and thumb. "Good work." ${LEATHER * l} gold.`);
  }
}
