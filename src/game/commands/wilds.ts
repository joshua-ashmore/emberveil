// Hunting, foraging, delving and raiding — the text versions of what you do on the map.

import { payToll } from '../../content/dilemmas.ts';
import { clearBarrow } from '../../content/maps/barrow.ts';
import { leaderOf } from '../../content/rules/threats.ts';
import { clamp, is, kill, living, news } from '../../engine/world.ts';
import { fight } from '../combat.ts';
import type { Command } from './shared.ts';
import { plural, breakCamp, onMap } from './shared.ts';

export const wildsCommands: Command[] = [
  {
    verbs: ['burn', 'torch', 'ignite'],
    usage: 'burn',
    help: 'Strike a flint and set fire to whatever is beside you (in a town, on the map).',
    run(g) {
      const scene = g.mapMode ? g.getScene() : undefined;
      if (!scene) return g.say('Burn what? (Walk up beside it on the map first.)');
      scene.burn();
    },
  },
  {
    verbs: ['hunt'],
    usage: 'hunt',
    help: 'Hunt wolves in the wilds (1 day).',
    run(g) {
      if (!g.here.tags.includes('hunt')) return g.say('There is nothing to hunt here.');
      if (onMap(g, 'The wolves (w) are out among the trees. Find them, and walk into them to fight.')) return;
      g.say('You track the pack through the trees...');
      if (fight(g, { name: 'a pack of wolves', hp: 14, attack: 4 })) {
        const pelts = g.rng.int(3, 6);
        g.w.player.gold += pelts;
        g.say(`The wolves are scattered. You take pelts worth ${pelts} gold.`);
        const askers = living(g.w).filter((n) => n.request?.kind === 'wolves');
        g.progress('wolves');
        for (const a of askers) g.say(`${a.name} will want to hear of this.`);
        g.advance(1);
      }
    },
  },
  {
    verbs: ['forage'],
    usage: 'forage',
    help: 'Search for feverwort (1 day).',
    run(g) {
      if (!g.here.tags.includes('forage')) return g.say('Nothing useful grows here.');
      if (onMap(g, 'Look for pale feverwort (*) growing near the trees, and walk over it to gather it.')) return;
      const found = g.rng.int(1, 2) + (g.w.flags.herbcraft ? 1 : 0);
      g.w.player.herbs += found;
      g.say(`You spend the day searching the hollows and find ${plural(found, 'sprig')} of feverwort.`);
      if (g.rng.chance(0.15)) {
        g.say('A wolf, gaunt and hungry, comes at you out of the brush!');
        if (!fight(g, { name: 'a lone wolf', hp: 7, attack: 3 })) return;
      }
      g.advance(1);
    },
  },
  {
    verbs: ['delve'],
    usage: 'delve',
    help: 'Go deeper into the barrow (1 day).',
    run(g) {
      const w = g.w;
      if (!g.here.tags.includes('dungeon')) return g.say('There is nowhere to delve here.');
      if (w.flags.barrowCleared) return g.say('The barrow is empty and silent. Whatever slept here sleeps for good.');
      if (g.mapMode) return g.say('Find the stairs (>) and go down yourself.');
      const depth = ((w.flags.barrowDepth as number) ?? 0) + 1;
      if (depth >= 5) {
        g.say('In the deepest chamber, a crowned figure rises from a stone throne.');
        if (fight(g, { name: 'the Barrow-King', hp: 53, attack: 9 })) {
          g.say(...clearBarrow(w));
          g.advance(1);
        }
        return;
      }
      const foes = ['a shambling corpse', 'a skeletal hound', 'a barrow-wight', "a grave-robber's ghost"];
      g.say(`You descend to chamber ${depth}...`);
      if (fight(g, { name: foes[depth - 1], hp: 8 + depth * 4, attack: 2 + depth })) {
        const gold = g.rng.int(3, 8) * depth;
        w.flags.barrowDepth = depth;
        w.player.gold += gold;
        w.threats.barrow = clamp(w.threats.barrow - 8);
        g.say(`You find ${gold} gold among the bones.${depth === 4 ? ' Below, something vast is waking.' : ''}`);
        g.advance(1);
      }
    },
  },
  {
    verbs: ['attack', 'raid'],
    usage: 'attack',
    help: 'Attack the bandit camp (1 day).',
    run(g) {
      const w = g.w;
      if (!g.here.tags.includes('camp')) return g.say('There is nothing to attack here.');
      if (onMap(g, 'Walk into the bandits to fight them. The chief is in the great tent at the far end.')) return;
      const b = w.threats.bandits;
      if (b <= 0) return g.say('The camp is empty.');
      const leader = leaderOf(w);
      if (leader?.alive && b <= 25) {
        g.say(`${leader.name} comes out to meet you, blade drawn.`);
        if (fight(g, { name: leader.name, hp: 30, attack: 7 })) {
          w.pending = { kind: 'mercy', npc: leader.id, prompt: `${leader.name} lies beaten at your feet. Will you SPARE or KILL them?` };
          g.say(w.pending.prompt);
        }
        return;
      }
      g.say('You storm the Hollow.');
      if (!fight(g, { name: 'the Hollow\'s fighters', hp: 10 + b / 3, attack: 3 + b / 12 })) return;
      const dmg = g.rng.int(6, 11);
      w.threats.bandits = clamp(b - dmg);
      const loot = g.rng.int(5, 15);
      w.player.gold += loot;
      g.progress('bandits');
      g.say(`You cut through them and loot ${loot} gold. The Hollow is weakened. (strength ${Math.round(b)} → ${Math.round(w.threats.bandits)})`);
      // Former villagers fight here too. Victory has a price.
      const kin = living(w).filter((n) => is(n, 'bandit') && !is(n, 'leader'));
      if (kin.length && g.rng.chance(0.35)) {
        const fallen = g.rng.pick(kin)!;
        kill(w, fallen, 'cut down at the Hollow', { byPlayer: true });
        news(w, fallen.home, `${fallen.name}, who ran off to the Hollow, was killed when it was attacked.`);
        g.say(`Among the dead you recognise ${fallen.name}, who once lived in ${w.locations[fallen.home]?.name ?? 'the hills'}.`);
      }
      if (w.threats.bandits <= 5 && !leaderOf(w)?.alive) breakCamp(g);
      g.advance(1);
    },
  },
  {
    verbs: ['parley', 'bribe'],
    usage: 'parley',
    help: 'On the Greyfell Pass: pay the brigands to let the road be.',
    run(g) {
      const w = g.w;
      if (w.player.location !== 'pass') return g.say('There is no one here to bargain with.');
      if ((w.threats.pass ?? 0) < 15) return g.say('The road is quiet. There is no one to pay.');
      const lines = payToll(w);
      g.say(...lines);
      const scene = g.getScene();
      if (scene && w.flags.tollPaid === w.day) scene.actors = scene.actors.filter((a) => !(a.kind === 'monster' && a.glyph === 'b'));
    },
  },
];
