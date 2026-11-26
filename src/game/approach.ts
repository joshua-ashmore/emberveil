// Ways of talking. The same question can be asked many ways, and people take them differently: the proud
// lap up flattery and bristle at threats; the kind warm to warmth and are hurt by menace; the brave
// respect a straight argument and see through praise; the desperate fold to a threat and take any coin;
// gossips love to be charmed; children believe anything and want sweets. Each way draws on a skill, and
// you get better with practice. Once a day per person per way — try the same trick twice and it's stale.
//
// What it gets you: warmth (and with it work, a companion, a better price), a secret they'd sat on, or a
// grudge that travels round the village faster than you do.

import { voiceOf } from '../content/dialogue.ts';
import type { Voice } from '../content/dialogue.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, knownNews, remember } from '../engine/world.ts';
import type { Game } from './game.ts';
import { check, knows, practise, ACTIONS } from './skills.ts';
import type { Action, Skill } from './skills.ts';

export type Way = 'persuade' | 'intimidate' | 'charm' | 'flatter' | 'deceive' | 'bribe';
export const WAYS: Way[] = ['persuade', 'charm', 'flatter', 'intimidate', 'deceive', 'bribe'];

/** How each kind of person takes each way: −1 hates it … +1 loves it. */
const TASTE: Record<Voice, Record<Way, number>> = {
  proud: { persuade: 0, intimidate: -1, charm: -0.2, flatter: 1, deceive: 0, bribe: -1 },
  kind: { persuade: 0.5, intimidate: -0.6, charm: 1, flatter: 0, deceive: -0.3, bribe: -0.3 },
  gossip: { persuade: 0, intimidate: -0.3, charm: 0.8, flatter: 0.5, deceive: 0, bribe: 0.3 },
  brave: { persuade: 0.8, intimidate: -1, charm: 0, flatter: -0.8, deceive: -0.5, bribe: -0.5 },
  desperate: { persuade: 0.2, intimidate: 0.4, charm: 0.5, flatter: 0, deceive: 0.4, bribe: 1 },
  plain: { persuade: 0.4, intimidate: -0.2, charm: 0.3, flatter: -0.2, deceive: 0, bribe: 0 },
  child: { persuade: 0, intimidate: 0.6, charm: 0.8, flatter: 0.5, deceive: 0.5, bribe: 0.8 },
};

const SKILL: Record<Way, Skill> = { persuade: 'persuasion', intimidate: 'intimidation', charm: 'charm', flatter: 'charm', deceive: 'deception', bribe: 'charm' };
export const BRIBE = 5;

const LINE: Record<Way, string> = {
  persuade: '"Hear me out — it\'s in your interest too."',
  charm: '"You\'ve the best smile in the valley, you know that?"',
  flatter: '"They say there\'s no one in the valley does it better than you."',
  intimidate: '"Let\'s not make this difficult. Tell me what you know."',
  deceive: '"The captain sent me. Quietly. You can talk to me."',
  bribe: `(You let ${BRIBE} gold show between your fingers.)`,
};

const LABEL: Record<Way, string> = {
  persuade: 'Reason with them',
  charm: 'Be warm with them',
  flatter: 'Flatter them',
  intimidate: 'Lean on them',
  deceive: 'Lie to them',
  bribe: `Offer a little coin (${BRIBE} gold)`,
};

const key = (n: NPC, way: Way) => `${n.id}:${way}`;
export const triedToday = (w: WorldState, n: NPC, way: Way) => w.player.approached?.[key(n, way)] === w.day;

/** Trust, counting a good word you've put in today: for "will they work with you / travel with you". */
export function trustOf(w: WorldState, n: NPC): number {
  return n.opinion + (w.flags[`persuaded:${n.id}`] === w.day ? 15 : 0);
}

/** The ways you can speak to someone right now. */
export function wayChoices(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  const w = g.w;
  return WAYS.filter((way) => knows(w, way as Action)).map((way) => {
    const tried = triedToday(w, n, way);
    const broke = way === 'bribe' && w.player.gold < BRIBE;
    return { key: `way:${way}`, label: `${LABEL[way]} — ${ACTIONS[way as Action].name.toLowerCase()} [${ACTIONS[way as Action].skill === 'charm' ? 'charm' : SKILL[way]}]${tried ? ' (tried today)' : broke ? ' (not enough gold)' : ''}`, enabled: !tried && !broke };
  });
}

/** Speak to them this way. What happens depends on who they are, how they feel, and how good you are. */
export function approach(g: Game, n: NPC, way: Way) {
  const w = g.w;
  const p = w.player;
  (p.approached ??= {})[key(n, way)] = w.day;
  // Old entries go.
  for (const [k, d] of Object.entries(p.approached)) if (d !== w.day) delete p.approached[k];
  const v = voiceOf(n);
  const taste = TASTE[v][way];
  const ok = check(g, SKILL[way], 0.4 + taste * 0.25, n.opinion / 250);
  practise(g, SKILL[way], ok ? 2 : 1);
  g.say(LINE[way]);
  const warm = (by: number, text: string, id: string) => remember(w, n, { weight: by, text, id: `${id}:${w.day}` });

  switch (way) {
    case 'persuade':
      if (ok) {
        w.flags[`persuaded:${n.id}`] = w.day;
        warm(3, 'you talked sense to me', 'persuaded');
        return g.say(`${n.name} considers it, and nods slowly. "All right. You make a fair point." (They'll trust you more today.)`);
      }
      warm(-1, 'you tried to talk me round', 'unpersuaded');
      return g.say(`${n.name} folds their arms. "I don't think so."`);
    case 'charm':
      if (ok) {
        n.mood = clamp(n.mood + 5);
        warm(4, 'you were kind to me', 'charmed');
        return g.say(v === 'proud' ? `${n.name} allows themselves a small smile.` : `${n.name} laughs despite themselves. "Go on with you."`);
      }
      return g.say(`${n.name} looks at you oddly. "…Right."`);
    case 'flatter':
      if (ok && taste >= 0) {
        warm(taste > 0.5 ? 6 : 3, 'you praised my work', 'flattered');
        return g.say(v === 'proud' ? `${n.name} straightens. "Well. Someone has eyes in their head."` : `${n.name} colours. "Oh, stop it."`);
      }
      warm(-4, 'you tried to butter me up', 'flattery');
      return g.say(v === 'brave' ? `"Save it. Say what you want."` : `${n.name} narrows their eyes. "What are you after?"`);
    case 'intimidate': {
      if (ok && taste > -1) {
        warm(-6, 'you threatened me', 'threatened');
        // They give up what they know — the news they'd have taken a while to share, and their trouble.
        const told = knownNews(w, n).filter((x) => !x.heard).slice(0, 2);
        for (const x of told) x.heard = true;
        if (n.request) (n.request.known = true), (n.request.noticed = true);
        return g.say(
          v === 'child' ? `${n.name}'s lip wobbles. It all comes out in a rush:` : `${n.name} swallows. "All right, all right."`,
          ...told.map((x) => `"${x.text}"`),
          ...(told.length ? [] : ['"There\'s nothing! I swear there\'s nothing."']),
        );
      }
      warm(-10, 'you tried to threaten me', 'menaced');
      return g.say(v === 'brave' || v === 'proud' ? `${n.name} steps in close. "Try that again. Go on."` : `${n.name} backs away. "I'm calling the watch."`);
    }
    case 'deceive':
      if (ok) {
        w.flags[`fooled:${n.id}`] = w.day;
        const told = knownNews(w, n).filter((x) => !x.heard).slice(0, 1);
        for (const x of told) x.heard = true;
        return g.say(`${n.name} glances about and lowers their voice.`, ...(told.length ? told.map((x) => `"Between us: ${x.text}"`) : ['"I\'d tell you if I knew anything. Truly."']), '(They believe you. A shopkeeper fooled like this gives you a better price today.)');
      }
      warm(-12, 'you lied to my face', 'lied');
      return g.say(`${n.name} stares at you. "The captain did no such thing. Do you take me for a fool?"`);
    case 'bribe':
      if (taste <= -1) {
        warm(-6, 'you tried to buy me', 'bribed');
        return g.say(`${n.name} pushes your hand away. "Keep your money. I'm not for sale."`);
      }
      p.gold -= BRIBE;
      warm(ok ? 6 : 2, 'you were generous with me', 'paid');
      {
        const told = ok ? knownNews(w, n).filter((x) => !x.heard).slice(0, 1) : [];
        for (const x of told) x.heard = true;
        return g.say(`The coins vanish. ${ok ? `${n.name} leans in.` : `${n.name} pockets them and shrugs.`}`, ...told.map((x) => `"You didn't hear it from me: ${x.text}"`));
      }
  }
}
