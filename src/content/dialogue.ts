// Dialogue is assembled from state, not scripted — and spoken in a voice. A person's traits set how they
// talk (the proud are curt, the kind warm, gossips can't help themselves, the brave are blunt, the
// desperate anxious; children ask if you've killed a wolf). What they talk about comes from their life:
// what they remember of you, what they need, their family, what they think of their neighbours, their
// trade, the sky and the weather, what they're in the middle of, and the news they've heard. They avoid
// raising the same topic twice running.

import type { Rng } from '../engine/rng.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { feudsOf, is, knownNews, living, otherSide, partnerIn, romanceOf } from '../engine/world.ts';
import { requests } from './requests.ts';
import { seasonOf } from './rules/calendar.ts';

type Voice = 'proud' | 'kind' | 'gossip' | 'brave' | 'desperate' | 'plain' | 'child';
const voiceOf = (n: NPC): Voice =>
  n.traits.includes('child') ? 'child' : ((['proud', 'kind', 'gossip', 'brave', 'desperate'] as const).find((t) => n.traits.includes(t)) ?? 'plain');

const GREET: Record<Voice, [string[], string[], string[]]> = {
  // [warm, neutral, cold]
  proud: [['"Ah. You. Good."', '"You\'ll do. What is it?"'], ['"What is it?"', '"Speak, then."'], ['"You\'ve a nerve."', '"I\'m busy."']],
  kind: [['"Oh, it\'s you! Come here, let me look at you."', '"There you are. I was hoping you\'d come by."'], ['"Hello, love. What can I do for you?"', '"You look tired. Sit a moment."'], ['"…I\'ll be civil. What is it?"', '"I\'m trying to think well of you. It isn\'t easy."']],
  gossip: [['"There you are! You\'ll never guess—"', '"Oh good, someone worth talking to."'], ['"Ooh, a new face. Sit, sit."', '"Well, well. What brings you here?"'], ['"Hmph. I\'ve heard about you."', '"Everyone\'s talking about you, and not kindly."']],
  brave: [['"Good to see you standing."', '"Glad you\'re here."'], ['"Speak plainly."', '"What do you need?"'], ['"Say your piece and go."', '"I\'ve nothing for you."']],
  desperate: [['"Thank the stars — a friendly face."', '"You came back. People don\'t, usually."'], ['"Have you— no, never mind. What do you need?"', '"Is something wrong? Something\'s always wrong."'], ['"Leave me be."', '"Please. Just go."']],
  plain: [['"Good to see you."', '"Well met, friend."'], ['"Yes?"', '"Traveller."'], ['"What do you want?"', '"Make it quick."']],
  child: [['"It\'s you! It\'s really you!"', '"Did you bring me anything?"'], ['"Are you an adventurer? Have you killed a wolf?"', '"Mam says not to talk to strangers. You\'re not a stranger, are you?"'], ['"Go away."', '"I\'m telling on you."']],
};

const TRADE: Record<string, string[]> = {
  farmer: ['"The soil here\'s good, if you\'re patient with it."', '"Rain\'s what we need. Rain, and fewer wolves."'],
  farmhand: ['"I\'ll have my own field one day. You\'ll see."'],
  smith: ['"Good steel needs patience — and charcoal, which gets dearer every week."', '"Bring me iron and I\'ll make you something worth carrying."'],
  innkeeper: ['"Everyone passes through an inn sooner or later. I hear everything."', '"The ale\'s honest, even if the customers aren\'t."'],
  captain: ['"One captain, a handful of lads, and a valley full of trouble."', '"Keep your blade clean and your eyes open."'],
  priest: ['"The old prayers are older than the chapel. Older than the valley, some say."', '"I light a candle for the dead every night. There are more candles than there were."'],
  healer: ['"Most of healing is boiling water and patience. The rest is feverwort."', '"If you find feverwort, bring it. I\'m never not short."'],
  elder: ['"I\'ve seen this valley through four bad winters. I\'d like to see one more good summer."'],
  urchin: ['"I know every way in and out of this town. For a price."'],
  peddler: ['"Needles, buttons, ribbon, news. The news is free; the rest isn\'t."'],
  fisher: ['"The lake gives, if you\'re patient. Eels mostly. Eels and cold feet."'],
  hunter: ['"The wolves are thinner this year. So are the deer. Something\'s wrong in the wood."'],
  weaver: ['"Every thread in this valley\'s passed through my hands one way or another."'],
};

/** Topics raised recently, per person — so they don't say the same thing every time. */
const recent = new Map<string, string[]>();

export function dialogue(w: WorldState, rng: Rng, npc: NPC, ctx: { doing?: string } = {}): string[] {
  const n = npc.name;
  const v = voiceOf(npc);
  const lines: string[] = [];

  if (is(npc, 'bandit')) {
    if (is(npc, 'leader')) {
      lines.push(
        npc.opinion < -20
          ? `${n} laughs without humour. "Look who's come to the Hollow. Remember me? You weren't there when it mattered."`
          : `${n} watches you over the fire. "Strange company for a hero. Say your piece and go."`,
      );
    } else lines.push(npc.opinion < -20 ? `${n} spits at your feet.` : `${n} won't meet your eye. "Didn't choose this. Hunger chose it."`);
    return lines;
  }

  const tier = npc.opinion >= 20 ? 0 : npc.opinion > -20 ? 1 : 2;
  lines.push(`${n}: ${rng.pick(GREET[v][tier])}`);
  if (npc.opinion <= -50) {
    const worst = [...npc.memories].sort((a, b) => a.weight - b.weight)[0];
    if (worst) lines.push(`"Not after ${worst.text}."`);
    return lines;
  }
  if (is(npc, 'sick')) lines.push(`(${n} is pale and shaking with fever.)`);
  if (is(npc, 'injured')) lines.push(`(${n} moves stiffly, bandaged.)`);
  if (is(npc, 'displaced')) lines.push(`"Never thought I'd be begging bread so far from ${w.locations[npc.home].name}."`);

  // What they need from you always comes up.
  const req = npc.request;
  if (req) {
    const def = requests[req.kind];
    req.known = true;
    req.noticed = true;
    if (req.progress < def.goal) {
      const left = req.deadline - w.day;
      lines.push(`${def.describe(w, npc, req)} [${def.title}: ${left <= 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`} left]`);
    }
  }

  // Everything else is a topic they might raise; they raise two, avoiding what they said last time.
  const topics: Array<[string, string]> = [];
  const said = recent.get(npc.id) ?? [];

  const mem = [...npc.memories].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
  if (mem && Math.abs(mem.weight) >= 5) {
    const src = mem.source && w.npcs[mem.source] ? w.npcs[mem.source].name : undefined;
    const t = mem.text;
    const line = src
      ? v === 'gossip' ? `"${src} told me — and I've told everyone — ${t}."` : `"${src} tells me ${t}."`
      : mem.weight > 0
        ? { proud: `"I don't forget a debt. ${cap(t)}."`, kind: `"I still think about how ${t}."`, gossip: `"Everyone's heard how ${t}. I made sure of it."`, brave: `"${cap(t)}. That took nerve."`, desperate: `"${cap(t)}. I don't know what we'd have done."`, plain: `"I won't forget that ${t}."`, child: `"Mam says ${t}! Is it true?"` }[v]
        : { proud: `"I don't forget a slight, either. ${cap(t)}."`, kind: `"I've tried to forgive it — ${t}. I'm still trying."`, gossip: `"Oh, people remember how ${t}."`, brave: `"${cap(t)}. I won't pretend otherwise."`, desperate: `"${cap(t)}. Why would you do that?"`, plain: `"Don't think I've forgotten that ${t}."`, child: `"You're the one who… Mam says ${t}."` }[v];
    topics.push(['memory', line]);
  }

  const rom = romanceOf(w, npc);
  if (rom) {
    const p = partnerIn(w, rom, npc.id);
    if (rom.stage === 'betrothed' && npc.request?.kind !== 'wedding') topics.push(['love', `"${p.name} and I are to be wed on day ${rom.weddingDay}. I can hardly believe it."`]);
    else topics.push(['love', `(When ${p.name}'s name comes up, ${n} goes a little pink.)`]);
  }

  // Family.
  const spouse = npc.spouse ? w.npcs[npc.spouse] : undefined;
  const kids = living(w).filter((k) => k.traits.includes('child') && k.kin.includes(npc.id));
  if (spouse?.alive) topics.push(['family', rng.pick([`"${spouse.name} keeps me sane, most days."`, `"Don't tell ${spouse.name} I said so, but I'd be lost without them."`])!]);
  if (kids.length) topics.push(['family', rng.pick([`"Little ${kids[0].name} asked about you. Wants to be an adventurer, heaven help us."`, `"${kids[0].name}'s growing like a weed. Eats like one too."`])!]);
  const parent = npc.kin.map((id) => w.npcs[id]).find((k) => k && !k.traits.includes('child') && k.age > npc.age + 15);
  if (parent) topics.push(['family', parent.alive ? `"${parent.name} taught me everything I know. Don't tell them."` : `"${parent.name} would have known what to do. I miss them."`]);

  // What they think of a neighbour.
  const others = Object.entries(npc.bonds).map(([id, b]) => ({ o: w.npcs[id], b })).filter(({ o }) => o?.alive && !npc.kin.includes(o.id) && o.id !== npc.spouse);
  const fan = others.filter(({ b }) => b >= 60).sort((a, b) => b.b - a.b)[0];
  const foe = others.filter(({ b }) => b <= -30).sort((a, b) => a.b - b.b)[0];
  if (fan) topics.push(['people', v === 'gossip' ? `"${fan.o.name}? Salt of the earth. Unlike some I could mention."` : `"If you see ${fan.o.name}, tell them I said hello. Best of folk."`]);
  if (foe) topics.push(['people', v === 'proud' ? `"${foe.o.name} isn't worth the breath."` : `"Between you and me, I don't trust ${foe.o.name}."`]);
  const feud = feudsOf(w, npc).sort((a, b) => b.heat - a.heat)[0];
  if (feud) {
    const o = w.npcs[otherSide(feud, npc.id)];
    topics.push(['feud', feud.heat >= 55 ? `"If ${o.name} crosses me again, I swear I'll do something we'll both regret."` : `"Don't talk to me about ${o.name}. Not after ${feud.cause}."`]);
  }

  // Grief.
  const lost = Object.entries(npc.bonds).map(([id, b]) => ({ o: w.npcs[id], b })).find(({ o, b }) => o && !o.alive && b >= 30 && w.day - (o.diedOn ?? 0) < 25);
  if (lost) topics.push(['grief', `"I keep thinking about ${lost.o.name}. ${lost.o.causeOfDeath ? `They were ${lost.o.causeOfDeath}.` : ''}"`]);

  // Worries, the sky, the season.
  const home = w.locations[npc.home];
  if (home?.kind === 'village' && home.food < 25) topics.push(['worry', '"The stores are near empty. People are going hungry."']);
  else if (home?.kind === 'village' && home.safety < 40) topics.push(['worry', '"Folk bar their doors at night now."']);
  const veil = w.threats.veil ?? 0;
  if (veil >= 20 && !w.flags.veilSealed) topics.push(['sky', v === 'brave' ? '"The sky burns red at night. I\'m not afraid of much, but I don\'t like that."' : '"Did you see the sky last night? Red as a forge. It frightens me."']);
  const season = seasonOf(w.day);
  if (rng.chance(0.3) || w.weather === 'storm') topics.push(['weather', { storm: '"Listen to that wind. Nobody sensible is out today."', rain: '"Wet again. The ditches are full."', snow: '"Cold enough to crack stones."', fog: '"Can\'t see my own hand in this fog."', clear: season === 'winter' ? '"Clear and cold. I\'ll take it."' : season === 'autumn' ? '"Harvest weather. Every hand\'s in the fields."' : '"Fine day for it, whatever it is."' }[w.weather as 'clear'] ?? '"Weather\'s turning."']);

  // Trade talk, and what they're doing right now.
  if (TRADE[npc.role]) topics.push(['trade', rng.pick(TRADE[npc.role])!]);
  if (ctx.doing && v !== 'child' && rng.chance(0.5) && !['asleep', 'having breakfast'].includes(ctx.doing)) topics.push(['doing', `"Can't stop long — I'm ${ctx.doing}."`]);

  // News they've heard.
  const rumour = rng.pick(knownNews(w, npc, 10).filter((x) => x.location !== npc.location));
  if (rumour) topics.push(['news', v === 'gossip' ? `"Oh — and have you heard? ${rumour.text}"` : `"Have you heard? ${rumour.text}"`]);

  const fresh = topics.filter(([k]) => !said.includes(k));
  const pool = fresh.length >= 2 ? fresh : topics;
  const picked: Array<[string, string]> = [];
  for (const prefer of ['memory', 'grief', 'feud', 'love']) {
    const t = pool.find(([k]) => k === prefer);
    if (t && picked.length < 1 && rng.chance(0.7)) picked.push(t);
  }
  while (picked.length < (v === 'gossip' ? 3 : 2) && pool.length > picked.length) {
    const t = rng.pick(pool.filter((x) => !picked.includes(x)))!;
    picked.push(t);
  }
  lines.push(...picked.map(([, l]) => l));
  recent.set(npc.id, picked.map(([k]) => k));
  return lines;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
