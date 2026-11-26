// Player commands. Each is self-contained; add a new verb by appending to the list.

import { nextStep } from './guide.ts';
import { chronicleText, writeChronicle } from '../content/chronicle.ts';
import { clearBarrow } from '../content/maps/barrow.ts';
import { breakHollow, leaderOf } from '../content/rules/threats.ts';
import {
  bond, clamp, endFeud, feudsOf, hasTrait, is, kill, living, news, npcsAt, otherSide, record, remember, reputation, residents,
  shiftBond, tag, untag, villages,
} from '../engine/world.ts';
import type { NPC } from '../engine/types.ts';
import { fight } from './combat.ts';
import { companionOf } from './companion.ts';
import { commitCrime } from './crime.ts';
import type { Game } from './game.ts';
import { homeCommands } from './home.ts';
import { leadHint, leadKnown, openLeads } from '../content/leads.ts';

export interface Command {
  verbs: string[];
  usage: string;
  help: string;
  run(g: Game, args: string[]): void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const foodWord = (v: number) => (v > 70 ? 'plentiful' : v > 45 ? 'adequate' : v > 25 ? 'thin' : 'nearly empty');
const safetyWord = (v: number) => (v > 65 ? 'peaceful' : v > 45 ? 'watchful' : v > 25 ? 'uneasy' : 'terrified');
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

export { foodPrice } from './standing.ts';
import { custom, foodPriceAt, priceAt, standing } from './standing.ts';

function breakCamp(g: Game) {
  g.say(...breakHollow(g.w));
}

/** On the map you do these things with your feet and your sword. */
function onMap(g: Game, what: string): boolean {
  if (g.mapMode && g.content.wilds[g.here.id]) {
    g.say(what);
    return true;
  }
  return false;
}

function travelRoadEvent(g: Game): boolean {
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

export const commands: Command[] = [
  {
    verbs: ['help', '?'],
    usage: 'help',
    help: 'Show this list.',
    run(g) {
      g.say('Commands:');
      for (const c of commands) g.say(`  ${c.usage.padEnd(24)} ${c.help}`);
      g.say('  save / load / quit        (handled by the front-end)');
    },
  },
  {
    verbs: ['next', 'what', 'hint'],
    usage: 'next',
    help: 'A suggestion for what to do next.',
    run(g) {
      g.say(nextStep(g) ?? 'You know your own way now. (Your journal keeps track of everything.)');
    },
  },
  {
    verbs: ['look', 'l'],
    usage: 'look',
    help: 'Describe where you are.',
    run(g) {
      const l = g.here;
      const w = g.w;
      g.say(`== ${l.name} ==`, l.blurb);
      if (l.kind === 'village') {
        g.say(`Stores: ${foodWord(l.food)}. The people seem ${safetyWord(l.safety)}. (food ${Math.round(l.food)}, safety ${Math.round(l.safety)}, prosperity ${Math.round(l.prosperity)})`);
      }
      if (l.kind === 'camp') {
        const b = w.threats.bandits;
        g.say(b <= 0 ? 'The camp is abandoned. Cold ashes and torn canvas.' : `You count ${b > 60 ? 'dozens of' : b > 30 ? 'a score of' : 'a handful of'} armed men and women. (bandit strength ${Math.round(b)})`);
      }
      if (l.kind === 'dungeon') {
        g.say(w.flags.barrowCleared ? 'The barrow is silent now.' : `It feels ${w.threats.barrow > 60 ? 'hungry' : w.threats.barrow > 30 ? 'restless' : 'watchful'}. You have explored ${plural((w.flags.barrowDepth as number) ?? 0, 'chamber')}.`);
      }
      const people = npcsAt(w, l.id);
      if (people.length) {
        g.say(
          'Here: ' +
            people
              .map((n) => {
                const st = n.status.filter((s) => s !== 'displaced');
                return `${n.name} (${n.role}${st.length ? ', ' + st.join(', ') : ''})${n.request && n.request.progress < g.content.requests[n.request.kind].goal ? ' [!]' : ''}`;
              })
              .join(', '),
        );
      }
      g.say('Paths: ' + l.exits.map((e) => `${w.locations[e.to].name} (${plural(e.days, 'day')})`).join(', '));
      const acts: string[] = [];
      if (l.kind === 'village') acts.push('work');
      if (l.tags.includes('market')) acts.push('buy food');
      if (l.tags.includes('smithy')) acts.push('buy sword/mail');
      if (l.tags.includes('inn')) acts.push('rest at the inn');
      if (l.tags.includes('hunt')) acts.push('hunt');
      if (l.tags.includes('forage')) acts.push('forage');
      if (l.tags.includes('dungeon')) acts.push('delve');
      if (l.tags.includes('camp')) acts.push('attack');
      if (acts.length) g.say('You can: ' + acts.join(', '));
    },
  },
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
    verbs: ['talk', 'speak', 't'],
    usage: 'talk <name>',
    help: 'Talk to someone here.',
    run(g, args) {
      const npc = g.findHere(args.join(' '));
      if (!npc) {
        g.say(npcsAt(g.w, g.w.player.location).length ? 'Talk to whom?' : 'There is no one here.');
        return;
      }
      talkTo(g, npc);
    },
  },
  {
    verbs: ['promise', 'accept'],
    usage: 'promise <name>',
    help: "Give your word to help with someone's request.",
    run(g, args) {
      const npc = g.findHere(args.join(' '));
      if (!npc) return g.say('Promise whom?');
      promise(g, npc);
    },
  },
  {
    verbs: ['eat'],
    usage: 'eat',
    help: 'Eat some of your food (+6 HP).',
    run(g) {
      const p = g.w.player;
      if (p.food < 1) return g.say('You have no food.');
      if (p.hp >= p.maxHp) return g.say("You're not hungry, and not hurt.");
      p.food--;
      const healed = Math.min(6, p.maxHp - p.hp);
      p.hp += healed;
      g.say(`You eat a hunk of bread and cheese. (+${healed} HP)`);
    },
  },
  {
    verbs: ['brew', 'chew'],
    usage: 'brew',
    help: 'Use feverwort on your own wounds (+15 HP).',
    run(g) {
      const p = g.w.player;
      if (p.herbs < 1) return g.say('You have no feverwort.');
      if (p.hp >= p.maxHp) return g.say("You're not hurt. Better to save it for someone who is.");
      p.herbs--;
      const healed = Math.min(15, p.maxHp - p.hp);
      p.hp += healed;
      g.say(`You chew bitter feverwort and pack it into your wounds. The ache dulls. (+${healed} HP)`);
    },
  },
  {
    verbs: ['give'],
    usage: 'give <food|herbs> [n] <name>',
    help: 'Give supplies to someone here.',
    run(g, args) {
      const [item, ...rest] = args;
      let n = 1;
      if (rest[0] && /^\d+$/.test(rest[0])) n = parseInt(rest.shift()!, 10);
      const npc = g.findHere(rest.join(' '));
      const p = g.w.player;
      if (!npc) return g.say('Give to whom?');
      if (item === 'food') {
        if (p.food < n) return g.say(`You only have ${p.food} food.`);
        p.food -= n;
        const home = g.w.locations[npc.home];
        if (home?.kind === 'village') home.food = clamp(home.food + n);
        g.say(`You hand ${n} food to ${npc.name}.`);
        const def = npc.request ? g.content.requests[npc.request.kind] : undefined;
        if (npc.request && def?.accepts === 'food') {
          npc.request.progress += n;
          if (!g.tryComplete(npc)) g.say(`"Bless you. Every bit helps." (${npc.request.progress}/${def.goal})`);
        } else if (home && home.food < 40) {
          remember(g.w, npc, { weight: Math.min(10, n * 2), text: `you shared your food in a lean time` });
          g.say(`${npc.name} looks at you differently.`);
        }
        return;
      }
      if (item === 'herbs') {
        if (p.herbs < 1) return g.say('You have no herbs.');
        if (npc.request?.kind === 'herbs') {
          p.herbs--;
          npc.request.progress = 1;
          g.tryComplete(npc);
          return;
        }
        if (is(npc, 'sick')) {
          p.herbs--;
          const asker = living(g.w).find((o) => o.request?.kind === 'herbs' && o.request.target === npc.id);
          if (asker) {
            asker.request!.progress = 1;
            g.tryComplete(asker);
          } else {
            untag(npc, 'sick');
            remember(g.w, npc, { weight: 25, text: `you brought the herbs that broke ${npc.name}'s fever` });
            g.say(`${npc.name} drinks the bitter brew. The fever breaks by nightfall.`);
          }
          return;
        }
        return g.say(`${npc.name} has no need of herbs.`);
      }
      g.say('You can give food or herbs.');
    },
  },
  {
    verbs: ['buy'],
    usage: 'buy <food [n]|sword|mail>',
    help: 'Buy from the market or smithy.',
    run(g, args) {
      const l = g.here;
      const p = g.w.player;
      const [item, num] = args;
      if (item === 'food') {
        if (!l.tags.includes('market')) return g.say('There is no market here.');
        const n = Math.max(1, parseInt(num ?? '1', 10) || 1);
        const price = foodPriceAt(g.w, l);
        if (l.food < n + 5) return g.say(`"Can't spare it — we've barely enough for ourselves."`);
        if (p.gold < price * n) return g.say(`Food costs ${price}g each here. You can't afford ${n}.`);
        p.gold -= price * n;
        p.food += n;
        l.food -= n;
        custom(g.w, l.id);
        const why = standing(g.w, l.id).why;
        return g.say(`You buy ${n} food for ${price * n}g. (Price here: ${price}g — scarcity drives it up${why ? `; ${why}` : ''}.)`);
      }
      if (item === 'sword' || item === 'mail') {
        if (!l.tags.includes('smithy')) return g.say('There is no smithy here.');
        const smith = living(g.w).find((n) => n.role === 'smith' && n.location === l.id);
        if (!smith) return g.say('The forge is cold. There is no smith to sell to you.');
        if (p.items.includes(item)) return g.say('You already have one.');
        const cost = Math.round((item === 'sword' ? 40 : 35) * (smith.opinion >= 30 ? 0.75 : 1));
        if (p.gold < cost) return g.say(`${smith.name} wants ${cost}g for it.`);
        p.gold -= cost;
        p.items.push(item);
        if (item === 'sword') p.attack += 3;
        else {
          p.maxHp += 15;
          p.hp += 15;
        }
        return g.say(`${smith.name} sells you a fine ${item === 'sword' ? 'sword (+3 attack)' : 'mail shirt (+15 max HP)'} for ${cost}g.`);
      }
      g.say('Buy what? food, sword, or mail.');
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
    verbs: ['spare', 'kill'],
    usage: 'spare | kill',
    help: 'Decide a beaten foe\'s fate.',
    run(g) {
      const w = g.w;
      const pend = w.pending;
      if (pend?.kind === 'yield') {
        const npc = w.npcs[pend.npc!];
        const scene = g.getScene();
        delete w.pending;
        if (g.lastVerb === 'kill') {
          const a = scene?.actors.find((x) => x.id === npc.id);
          if (a && npc.alive) {
            a.hp = 0;
            kill(w, npc, 'killed by the traveller', { byPlayer: true });
            scene!.actors = scene!.actors.filter((x) => x !== a);
            g.say(`You end it. ${npc.name} is still.`);
            if (scene) commitCrime(g, scene, 'murder', npc, []);
          }
          return;
        }
        scene?.pacify(npc.id);
        tag(npc, 'injured');
        remember(w, npc, { weight: -20, text: 'you beat me bloody and let me live', id: `spared:${npc.id}:${w.day}` });
        g.say(`You step back. ${npc.name} scrambles away, bleeding.`);
        return;
      }
      if (!pend || pend.kind !== 'mercy') return g.say('There is no one at your mercy.');
      const verb = g.lastVerb;
      const npc = w.npcs[pend.npc!];
      delete w.pending;
      if (!w.player.goods['shard:hollow']) {
        w.player.goods['shard:hollow'] = 1;
        g.say(`Around ${npc.name}'s neck, on a thong, hangs a shard of something warm. You take it: an ember shard.`);
      }
      record(w, `You beat ${npc.name}, chief of the Hollow, and ${verb === 'kill' ? 'killed them' : 'spared their life'}.`);
      w.player.outlaw = Math.max(0, (w.player.outlaw ?? 0) + (verb === 'kill' ? -10 : 10));
      if (verb === 'kill') {
        kill(w, npc, 'killed by you at the Hollow', { byPlayer: true });
        news(w, 'hollow', `${npc.name}, chief of the Hollow, is dead.`);
        for (const v of villages(w)) for (const r of npcsAt(w, v.id)) remember(w, r, { weight: 8, text: `you ended ${npc.name} and the Hollow's raids`, id: `chief:${npc.id}`, source: 'hale' });
        g.say(`You end it. ${npc.name} will raid no more.`);
      } else {
        const id = `spared:${npc.id}`;
        npc.opinion = 0;
        remember(w, npc, { weight: 40, text: `you spared ${npc.name}'s life at the Hollow`, id });
        for (const [oid, bond] of Object.entries(npc.bonds)) {
          const o = w.npcs[oid];
          if (o?.alive && bond >= 30) remember(w, o, { weight: 12, text: `you spared ${npc.name}'s life at the Hollow`, id, source: npc.id });
        }
        news(w, 'hollow', `${npc.name}, chief of the Hollow, was beaten — and spared.`);
        g.say(`You lower your blade. ${npc.name} stares at you a long moment, then limps away${npc.home !== 'hollow' ? ` toward ${w.locations[npc.home].name}` : ''}.`);
      }
      breakCamp(g);
      g.advance(1);
    },
  },
  {
    verbs: ['mediate', 'reconcile'],
    usage: 'mediate <name>',
    help: "Try to end someone's feud (both must be here).",
    run(g, args) {
      const w = g.w;
      const a = g.findHere(args.join(' '));
      if (!a) return g.say('Mediate for whom?');
      const feuds = feudsOf(w, a);
      const match = feuds.map((f) => ({ f, b: w.npcs[otherSide(f, a.id)] })).find(({ b }) => b.location === a.location);
      if (!match) return g.say(feuds.length ? `${a.name}'s quarrel is with someone who isn't here.` : `${a.name} isn't feuding with anyone.`);
      const { f, b } = match;
      if (f.lastMediated === w.day) return g.say('Tempers are too raw. Try again another day.');
      f.lastMediated = w.day;
      const kind = (hasTrait(a, 'kind') ? 0.15 : 0) + (hasTrait(b, 'kind') ? 0.15 : 0);
      const p = clamp(0.5 + (a.opinion + b.opinion) / 250 + kind - f.heat / 250, 0.1, 0.9);
      g.say(`You sit ${a.name} and ${b.name} down and make them talk about ${f.cause}.`);
      const id = `peace:${f.a}:${f.b}:${f.since}`;
      if (g.rng.chance(p)) {
        endFeud(w, f);
        for (const [x, y] of [[a, b], [b, a]]) x.bonds[y.id] = Math.max(bond(x, y), 15);
        const text = `you made peace between ${a.name} and ${b.name}`;
        remember(w, a, { weight: 12, text, id });
        remember(w, b, { weight: 12, text, id });
        for (const r of residents(w, a.location)) if (r !== a && r !== b) remember(w, r, { weight: 4, text, id, source: a.id });
        news(w, a.location, `${a.name} and ${b.name} have made peace, with a traveller's help.`);
        w.flags['stat:peace'] = ((w.flags['stat:peace'] as number) ?? 0) + 1;
        record(w, `You made peace between ${a.name} and ${b.name}.`);
        w.news[w.news.length - 1].heard = true; // you were there
        g.say(`It takes hours, but at last ${a.name} offers a hand, and ${b.name} takes it.`);
      } else {
        f.heat = clamp(f.heat + 15);
        const text = `you meddled in the quarrel between ${a.name} and ${b.name}`;
        remember(w, a, { weight: -5, text, id: `${id}:fail:${w.day}` });
        remember(w, b, { weight: -5, text, id: `${id}:fail:${w.day}` });
        g.say(`Old wounds open. ${b.name} storms out, and ${a.name} glares at you as if it were your fault.`);
      }
    },
  },
  {
    verbs: ['side'],
    usage: 'side <name>',
    help: "Publicly take someone's side in their feud.",
    run(g, args) {
      const w = g.w;
      const a = g.findHere(args.join(' '));
      if (!a) return g.say('Side with whom?');
      const f = feudsOf(w, a).sort((x, y) => y.heat - x.heat)[0];
      if (!f) return g.say(`${a.name} isn't feuding with anyone.`);
      const o = w.npcs[otherSide(f, a.id)];
      const id = `side:${a.id}:${o.id}`;
      remember(w, a, { weight: 15, text: `you stood with ${a.name} against ${o.name}`, id });
      remember(w, o, { weight: -20, text: `you took ${a.name}'s side against ${o.name}`, id });
      // Friends of either side react — those torn between both follow their stronger bond.
      for (const fr of living(w)) {
        if (fr === a || fr === o || Math.max(bond(fr, a), bond(fr, o)) < 50) continue;
        if (bond(fr, o) > bond(fr, a)) remember(w, fr, { weight: -6, text: `you took ${a.name}'s side against ${o.name}`, id, source: o.id });
        else remember(w, fr, { weight: 5, text: `you stood with ${a.name} against ${o.name}`, id, source: a.id });
      }
      shiftBond(a, o, -10);
      f.heat = clamp(f.heat + 10);
      news(w, a.location, `The traveller has taken ${a.name}'s side in the quarrel with ${o.name}.`);
      w.news[w.news.length - 1].heard = true; // you were there
      g.say(`You make it plain, in front of everyone: you stand with ${a.name}. Word will reach ${o.name} soon enough.`);
    },
  },
  {
    verbs: ['chronicle'],
    usage: 'chronicle',
    help: 'Read the story of your life so far.',
    run(g) {
      g.say(...chronicleText(writeChronicle(g.w)).split('\n'));
    },
  },
  {
    verbs: ['retire'],
    usage: 'retire',
    help: 'End your story here, and read your chronicle.',
    run(g) {
      if (g.w.ended) return g.say('Your story has already ended.');
      g.w.ended = { day: g.w.day, reason: 'retired', text: 'You set down your pack for good.' };
      record(g.w, 'You set down your pack, and your wandering days were done.');
      if (!g.mapMode) g.say(...chronicleText(writeChronicle(g.w)).split('\n'));
    },
  },
  {
    verbs: ['rest', 'sleep'],
    usage: 'rest',
    help: 'Rest a day to recover.',
    run(g) {
      const p = g.w.player;
      const l = g.here;
      const keeper = living(g.w).find((n) => n.role === 'innkeeper' && n.location === l.id);
      const ally = companionOf(g);
      if (ally?.fighter) ally.fighter.hp = ally.fighter.maxHp;
      if (p.home === l.id) {
        p.hp = p.maxHp;
        g.say('You sleep in your own bed, and wake fully rested.');
      } else if (l.tags.includes('inn') && keeper && (keeper.opinion >= 50 || p.gold >= priceAt(g.w, l.id, 3))) {
        const free = keeper.opinion >= 50;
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
  {
    verbs: ['journal', 'j', 'quests'],
    usage: 'journal',
    help: 'Requests you know of, and your reputation.',
    run(g) {
      const w = g.w;
      const reqs = living(w).filter((n) => n.request?.known);
      g.say('— Requests —');
      if (!reqs.length) g.say('  (none — talk to people to learn what they need)');
      for (const n of reqs) {
        const r = n.request!;
        const def = g.content.requests[r.kind];
        const where = w.locations[n.location].name;
        const state = r.progress >= def.goal ? 'DONE — return to them' : `${plural(Math.max(0, r.deadline - w.day), 'day')} left${r.accepted ? ' (you gave your word)' : ''}`;
        g.say(`  ${def.title}: ${n.name} in ${where} — ${state}`);
      }
      const leads = openLeads(w).filter((l) => leadKnown(w, l));
      if (leads.length) g.say('— Rumours worth chasing —', ...leads.map((l) => `  ${leadHint(w, l)} (heard in ${w.locations[l.town].name})`));
      g.say('— Reputation —');
      for (const v of villages(w)) g.say(`  ${v.name}: ${repWord(reputation(w, v.id))}`);
      const life: string[] = [];
      for (const r of w.romances) {
        const [a, b] = [w.npcs[r.a], w.npcs[r.b]];
        life.push(r.stage === 'betrothed' ? `  ${a.name} & ${b.name}: wedding on day ${r.weddingDay}` : `  ${a.name} & ${b.name}: courting`);
      }
      for (const f of w.feuds.filter((f) => f.heat >= 25)) {
        life.push(`  ${w.npcs[f.a].name} vs ${w.npcs[f.b].name}: feuding over ${f.cause}${f.heat >= 55 ? ' (dangerous)' : ''}`);
      }
      if (life.length) g.say('— Village life —', ...life);
    },
  },
  {
    verbs: ['news', 'rumours', 'rumors'],
    usage: 'news',
    help: 'Recent news you have heard.',
    run(g) {
      const heard = g.w.news.filter((n) => n.heard).slice(-10);
      if (!heard.length) return g.say('You have heard nothing of note.');
      for (const n of heard) g.say(`  Day ${n.day}: ${n.text}`);
    },
  },
  {
    verbs: ['status', 'inventory', 'i', 'stats'],
    usage: 'status',
    help: 'Your health and belongings.',
    run(g) {
      const p = g.w.player;
      g.say(`HP ${p.hp}/${p.maxHp} · attack ${p.attack} · ${p.gold} gold · ${p.food} food · ${p.herbs} herbs${p.items.length ? ' · ' + p.items.join(', ') : ''}`);
    },
  },
  ...homeCommands,
];

function repWord(r: number): string {
  if (r >= 40) return `beloved (${r})`;
  if (r >= 15) return `well thought of (${r})`;
  if (r > -15) return `a stranger (${r})`;
  if (r > -40) return `distrusted (${r})`;
  return `despised (${r})`;
}
