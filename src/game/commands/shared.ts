// Shared by the command modules: the Command shape, and helpers several of them use.

import { breakHollow, leaderOf } from '../../content/rules/threats.ts';
import { clamp, is, remember } from '../../engine/world.ts';
import type { NPC } from '../../engine/types.ts';
import { fight } from '../combat.ts';
import type { Game } from '../game.ts';

export interface Command {
  verbs: string[];
  usage: string;
  help: string;
  run(g: Game, args: string[]): void;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const foodWord = (v: number) => (v > 70 ? 'plentiful' : v > 45 ? 'adequate' : v > 25 ? 'thin' : 'nearly empty');
export const safetyWord = (v: number) => (v > 65 ? 'peaceful' : v > 45 ? 'watchful' : v > 25 ? 'uneasy' : 'terrified');

/** Greet someone: hand in finished tasks, hear what they have to say, maybe receive a gift. */
export function talkTo(g: Game, npc: NPC) {
  const met = g.w.player.met;
  if (!met.includes(npc.id)) met.push(npc.id);
  const goods = g.w.player.goods;
  if (goods[`parcel:${npc.id}`]) {
    delete goods[`parcel:${npc.id}`];
    const sender = Object.values(g.w.npcs).find((o) => o.alive && o.request?.kind === 'deliver' && o.request.target === npc.id);
    if (sender) sender.request!.progress = 1;
    remember(g.w, npc, { weight: 5, text: `you brought ${npc.name} a parcel${sender ? ` from ${sender.name}` : ''}`, id: `gotparcel:${npc.id}:${g.w.day}` });
    g.say(`You hand ${npc.name} the parcel${sender ? ` from ${sender.name}` : ''}. "For me? From ${sender?.name ?? 'whom'}? Well!"${sender ? ` (Tell ${sender.name} it arrived.)` : ''}`);
  }
  if (g.tryComplete(npc)) return;
  const scene = g.mapMode ? g.getScene() : undefined;
  const doing = scene?.peopled && npc.location === scene.loc ? scene.activity(npc).label : undefined;
  g.say(...g.content.dialogue(g.w, g.rng, npc, { doing }));
  // Gratitude: people who like you sometimes share what they have.
  const key = `gift:${npc.id}`;
  if (npc.opinion >= 40 && !is(npc, 'bandit') && g.w.day - ((g.w.flags[key] as number) ?? -99) > 25) {
    g.w.flags[key] = g.w.day;
    if (npc.role === 'healer' || npc.role === 'priest') {
      g.w.player.herbs += 2;
      g.say(`${npc.name} presses a bundle of feverwort on you. "Take it. You'll find a use." (+2 herbs)`);
    } else if (npc.role === 'farmer' || npc.role === 'elder') {
      g.w.player.food += 4;
      g.say(`${npc.name} insists you take a sack of bread and cheese for the road. (+4 food)`);
    } else {
      const gold = 8 + g.rng.int(0, 7);
      g.w.player.gold += gold;
      g.say(`${npc.name} slips you a few coins. "For the road." (+${gold} gold)`);
    }
  }
}

/** Give your word to help with someone's request. */
export function promise(g: Game, npc: NPC) {
  const req = npc.request;
  if (!req || req.accepted) return g.say(`${npc.name} hasn't asked anything of you.`);
  req.accepted = true;
  req.known = true;
  if (req.kind === 'deliver' && req.target) g.w.player.goods[`parcel:${req.target}`] = 1;
  remember(g.w, npc, { weight: 3, text: `you gave ${npc.name} your word`, id: `promised:${npc.id}:${req.issued}` });
  g.say(`You give ${npc.name} your word.`, `"I'll hold you to that."`);
}



export function breakCamp(g: Game) {
  g.say(...breakHollow(g.w));
}

/** On the map you do these things with your feet and your sword. */
export function onMap(g: Game, what: string): boolean {
  if (g.mapMode && g.content.wilds[g.here.id]) {
    g.say(what);
    return true;
  }
  return false;
}

export function travelRoadEvent(g: Game): boolean {
  const w = g.w;
  const b = w.threats.bandits;
  const leader = leaderOf(w);
  const grudge = leader?.alive && leader.opinion < -20 ? 0.08 : 0;
  if (!g.rng.chance(b / 250 + grudge)) return true;
  if ((w.player.outlaw ?? 0) >= 25) {
    g.say('', 'Figures step out of the trees — then recognise you, nod, and melt back into the green.');
    return true;
  }
  g.say('', 'Figures step out from the trees ahead. Bandits.');
  if (leader?.alive && g.rng.chance(0.5)) {
    const worst = [...leader.memories].sort((a, b2) => a.weight - b2.weight)[0];
    g.say(
      worst && worst.weight < 0
        ? `${leader.name} is with them. "Remember me? I remember that ${worst.text}."`
        : `${leader.name} leans on a spear at the back. "Take whatever they're carrying."`,
    );
  }
  const won = fight(g, { name: 'a band of highwaymen', hp: 8 + b / 4, attack: 3 + b / 15 });
  if (won) {
    const loot = g.rng.int(2, 8);
    w.player.gold += loot;
    w.threats.bandits = clamp(w.threats.bandits - 2);
    g.say(`They scatter. You pick ${loot} gold from the fallen.`);
  }
  return won;
}




export function repWord(r: number): string {
  if (r >= 40) return `beloved (${r})`;
  if (r >= 15) return `well thought of (${r})`;
  if (r > -15) return `a stranger (${r})`;
  if (r > -40) return `distrusted (${r})`;
  return `despised (${r})`;
}
