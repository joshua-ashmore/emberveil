// Looking about, help, the journal, news, your status, the chronicle and retiring.

import { careerOf, titleOf, tradeOf } from '../careers.ts';
import { threadLine } from '../bonds.ts';
import { nextStep } from '../guide.ts';
import { chronicleText, writeChronicle } from '../../content/chronicle.ts';
import { living, npcsAt, record, reputation, villages } from '../../engine/world.ts';
import { leadHint, leadKnown, openLeads } from '../../content/leads.ts';
import type { Command } from './shared.ts';
import { plural, foodWord, safetyWord, repWord } from './shared.ts';
import { commands } from '../commands.ts';

export const infoCommands: Command[] = [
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
      if (l.id === 'pass' && (g.w.threats.pass ?? 0) >= 15) acts.push('parley');
      if (acts.length) g.say('You can: ' + acts.join(', '));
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
      const close = Object.keys(w.flags).filter((k) => k.startsWith('thread:')).map((k) => threadLine(w, k.slice(7))).filter(Boolean) as string[];
      if (close.length) g.say('— Those close to you —', ...close.map((l) => `  ${l}`));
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
      const c = careerOf(g.w);
      if (c) g.say(`Work: ${titleOf(c)} at ${tradeOf(c).name} in ${g.w.locations[c.loc].name}, for ${g.w.npcs[c.employer]?.name} — ${c.shifts} shift${c.shifts === 1 ? '' : 's'}, last on day ${c.lastShift}.`);
    },
  },
  {
    verbs: ['use', 'e'],
    usage: 'use [number]',
    help: 'Use what\'s beside you on the map: lists what you can do with it, then "use 2" does the second.',
    run(g, args) {
      const scene = g.mapMode ? g.getScene() : undefined;
      const u = scene?.useTarget();
      if (!scene || !u) return g.say('There\'s nothing beside you to use.');
      const n = parseInt(args[0] ?? '', 10);
      const o = u.options[n - 1] ?? u.options.find((x) => x.key === args[0]);
      if (!o) return g.say(`${u.name.replace(/^./, (c) => c.toUpperCase())}:`, ...u.options.map((x, i) => `  ${i + 1}. ${x.label}${x.why ? ` — ${x.why}` : ''}`), '(Type "use 1", "use 2"…)');
      if (o.why) return g.say(`Not now: ${o.why}.`);
      o.run();
    },
  },
];
