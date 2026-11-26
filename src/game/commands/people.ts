// Talking, promising, giving, peacemaking and taking sides; mercy or death for the beaten.

import { BRIBE, approach, triedToday } from '../approach.ts';
import type { Way } from '../approach.ts';
import { knows } from '../skills.ts';
import type { Action } from '../skills.ts';
import { askAbout } from '../conversation.ts';
import { bond, clamp, endFeud, feudsOf, hasTrait, is, kill, living, news, npcsAt, otherSide, record, remember, residents, shiftBond, tag, untag, villages } from '../../engine/world.ts';
import { commitCrime } from '../crime.ts';
import { companionApproves, companionOf, companionSays } from '../companion.ts';
import type { Command } from './shared.ts';
import { talkTo, promise, breakCamp } from './shared.ts';

export const peopleCommands: Command[] = [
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
    verbs: ['persuade', 'charm', 'flatter', 'intimidate', 'deceive', 'bribe'],
    usage: 'charm <name> (or persuade, flatter, intimidate, deceive, bribe)',
    help: 'Speak to someone a particular way. People take each differently; each draws on a skill.',
    run(g, args) {
      const way = g.lastVerb as Way;
      const npc = g.findHere(args.join(' '));
      if (!npc) return g.say(`${way[0].toUpperCase()}${way.slice(1)} whom?`);
      if (!knows(g.w, way as Action)) return g.say(`You don't know how to ${way} well enough to try. Someone could teach you.`);
      if (triedToday(g.w, npc, way)) return g.say(`You've tried that on ${npc.name} today.`);
      if (way === 'bribe' && g.w.player.gold < BRIBE) return g.say('Not enough gold.');
      approach(g, npc, way);
    },
  },
  {
    verbs: ['ask'],
    usage: 'ask <name> <news|life|work|trouble|me>',
    help: 'Ask someone here about the news, how they are, their work, what\'s on their mind, or what folk say of you.',
    run(g, args) {
      const about = args.at(-1) ?? '';
      const npc = g.findHere(args.slice(0, -1).join(' '));
      if (!npc) return g.say('Ask whom? (ask edda news)');
      askAbout(g, npc, about);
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
        companionApproves(g, g.getScene(), `you shared your food with ${npc.name}`);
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
        companionApproves(g, g.getScene(), `you showed ${npc.name} mercy`);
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
        const c = companionOf(g);
        if (c?.traits.includes('kind')) {
          remember(w, c, { weight: -6, text: `you killed ${npc.name} when they'd yielded`, id: `chiefkill:${npc.id}` });
          companionSays(g, g.getScene(), '"They\'d given up. You didn\'t have to."');
        } else if (c) companionSays(g, g.getScene(), '"Good riddance."');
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
];
