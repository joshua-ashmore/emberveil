// Travel, rest and waiting: the commands that move the clock.

import { rankIn } from '../careers.ts';
import { living } from '../../engine/world.ts';
import { companionOf } from '../companion.ts';
import { custom, priceAt } from '../standing.ts';
import type { Command } from './shared.ts';
import { plural, travelRoadEvent } from './shared.ts';
import { commands } from '../commands.ts';

export const timeCommands: Command[] = [
  {
    verbs: ['go', 'travel', 'walk'],
    usage: 'go <place>',
    help: 'Travel along a path. Days pass on the road.',
    run(g, args) {
      const q = args.join(' ').replace(/^the /, '');
      const exit = g.here.exits.find((e) => {
        const name = g.w.locations[e.to].name.toLowerCase().replace(/^the /, '');
        return q && (e.to.startsWith(q) || name.startsWith(q));
      });
      if (!exit) {
        g.say(`Go where? Paths lead to: ${g.here.exits.map((e) => g.w.locations[e.to].name).join(', ')}.`);
        return;
      }
      const dest = g.w.locations[exit.to];
      g.say(`You set out for ${dest.name} (${plural(exit.days, 'day')}).`);
      g.travelling = true;
      for (let d = 0; d < exit.days; d++) {
        g.advance(1);
        if (!travelRoadEvent(g)) return; // defeated: woke up elsewhere
      }
      g.travelling = false;
      g.w.player.location = dest.id;
      const ally = companionOf(g);
      if (ally) ally.location = dest.id;
      g.say('');
      commands.find((c) => c.verbs.includes('look'))!.run(g, []);
      if (dest.kind === 'village') g.hearRumours();
      g.reportLocal();
    },
  },
  {
    verbs: ['rest', 'sleep'],
    usage: 'rest',
    help: 'Rest a day to recover.',
    run(g, args) {
      const p = g.w.player;
      const l = g.here;
      const scene = g.mapMode ? g.getScene() : undefined;
      if (scene?.blazes.size) return g.say("Not while something's burning.");
      if (scene?.raid) return g.say('Not with raiders in the streets.');
      const rough = args[0] === 'rough';
      const keeper = rough ? undefined : living(g.w).find((n) => n.role === 'innkeeper' && n.location === l.id);
      const ally = companionOf(g);
      if (ally?.fighter) ally.fighter.hp = ally.fighter.maxHp;
      if (p.home === l.id && !rough) {
        p.hp = p.maxHp;
        g.say('You sleep in your own bed, and wake fully rested.');
      } else if (l.tags.includes('inn') && keeper && (keeper.opinion >= 50 || rankIn(g.w, 'inn', l.id) >= 2 || p.gold >= priceAt(g.w, l.id, 3))) {
        const free = keeper.opinion >= 50 || rankIn(g.w, 'inn', l.id) >= 2;
        const cost = free ? 0 : priceAt(g.w, l.id, 3);
        p.gold -= cost;
        p.hp = p.maxHp;
        custom(g.w, l.id);
        g.say(free ? `"Put your purse away — it's on the house." ${keeper.name} finds you the best room. You wake fully rested.` : `${keeper.name} finds you a bed (${cost}g). You wake fully rested.`);
      } else if (l.kind === 'village') {
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5));
        g.say('You sleep in a hayloft. You feel better.');
      } else {
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
        g.say('You sleep fitfully on the cold ground.');
      }
      g.advance(1);
      g.w.minute = 7 * 60; // you wake at dawn
    },
  },
  {
    verbs: ['wait', 'z'],
    usage: 'wait [days | until morning/noon/evening/night]',
    help: 'Let time pass.',
    run(g, args) {
      if (args[0] === 'until') {
        const hours: Record<string, number> = { dawn: 6, morning: 8, noon: 12, afternoon: 15, evening: 18, dusk: 19, night: 21, midnight: 0 };
        const target = hours[args[1] ?? ''];
        if (target === undefined) return g.say(`Wait until when? (${Object.keys(hours).join(', ')})`);
        let minutes = target * 60 - g.w.minute;
        if (minutes <= 0) minutes += 24 * 60;
        g.say(`You wait until ${args[1]}.`);
        g.tick(minutes);
        return;
      }
      const n = Math.min(30, Math.max(1, parseInt(args[0] ?? '1', 10) || 1));
      g.say(`You wait ${plural(n, 'day')}.`);
      g.advance(n);
    },
  },
];
