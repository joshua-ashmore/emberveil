// Dialogue is assembled from state, not scripted — and spoken in a voice. A person's traits set how they
// talk (the proud are curt, the kind warm, gossips can't help themselves, the brave are blunt, the
// desperate anxious; children ask if you've killed a wolf). What they talk about comes from their life:
// what they remember of you, what they need, their family, what they think of their neighbours, their
// trade, the sky and the weather, and the news they've heard. But they don't pour it all out at once: they
// greet you, and you ask — about the news, how they are, their work, what's on their mind, what folk say of
// you. Each answer is one thing; ask again for the next; once you've heard it all, there's nothing new to ask.

import type { Rng } from '../engine/rng.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { feudsOf, is, knownNews, living, otherSide, partnerIn, romanceOf } from '../engine/world.ts';
import { requests } from './requests.ts';
import { seasonOf } from './rules/calendar.ts';

export type Voice = 'proud' | 'kind' | 'gossip' | 'brave' | 'desperate' | 'plain' | 'child';
export const voiceOf = (n: NPC): Voice =>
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

  // What they need from you: raised straight away only if they came looking for you, or it can't wait.
  // Otherwise it's there to be asked about ("Is something on your mind?").
  const req = npc.request;
  if (req) {
    const def = requests[req.kind];
    const left = req.deadline - w.day;
    if (req.progress < def.goal && (req.approached || req.known || left <= 2)) {
      req.known = true;
      req.noticed = true;
      if (!req.accepted) lines.push(`${def.describe(w, npc, req)} [${def.title}: ${left <= 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`} left]`);
    } else if (req.progress < def.goal) lines.push(`(Something seems to be on ${n}'s mind.)`);
  }

  // A word about what they're in the middle of — the only small talk they offer unasked.
  if (ctx.doing && v !== 'child' && rng.chance(0.35) && !['asleep', 'having breakfast'].includes(ctx.doing)) lines.push(`"Can't stop long — I'm ${ctx.doing}."`);
  else if (w.weather === 'storm' && rng.chance(0.5)) lines.push('"Listen to that wind. Nobody sensible is out today."');
  return lines;
}

/** Something a person could tell you about themselves, with a key that changes only when the news does. */
export interface Topic {
  key: string;
  line: string;
}

/** What they'd tell you if you asked how things are: their people, their heart, their worries. */
export function lifeTopics(w: WorldState, rng: Rng, npc: NPC): Topic[] {
  const n = npc.name;
  const v = voiceOf(npc);
  const topics: Topic[] = [];

  // Grief first: it's what's really on their mind.
  const lost = Object.entries(npc.bonds).map(([id, b]) => ({ o: w.npcs[id], b })).find(({ o, b }) => o && !o.alive && b >= 30 && w.day - (o.diedOn ?? 0) < 25);
  if (lost) topics.push({ key: `grief:${lost.o.id}`, line: `"I keep thinking about ${lost.o.name}. ${lost.o.causeOfDeath ? `They were ${lost.o.causeOfDeath}.` : ''}"` });

  const feud = feudsOf(w, npc).sort((a, b) => b.heat - a.heat)[0];
  if (feud) {
    const o = w.npcs[otherSide(feud, npc.id)];
    const hot = feud.heat >= 55;
    topics.push({ key: `feud:${o.id}:${hot ? 'hot' : 'warm'}`, line: hot ? `"If ${o.name} crosses me again, I swear I'll do something we'll both regret."` : `"Don't talk to me about ${o.name}. Not after ${feud.cause}."` });
  }

  const rom = romanceOf(w, npc);
  if (rom) {
    const p = partnerIn(w, rom, npc.id);
    if (rom.stage === 'betrothed' && npc.request?.kind !== 'wedding') topics.push({ key: `love:${p.id}:betrothed`, line: `"${p.name} and I are to be wed on day ${rom.weddingDay}. I can hardly believe it."` });
    else topics.push({ key: `love:${p.id}`, line: `(When ${p.name}'s name comes up, ${n} goes a little pink.) "We're… walking out. Don't tell anyone."` });
  }

  const home = w.locations[npc.home];
  if (home?.kind === 'village' && home.food < 25) topics.push({ key: 'worry:food', line: '"The stores are near empty. People are going hungry."' });
  else if (home?.kind === 'village' && home.safety < 40) topics.push({ key: 'worry:safety', line: '"Folk bar their doors at night now."' });
  const veil = w.threats.veil ?? 0;
  if (veil >= 20 && !w.flags.veilSealed) topics.push({ key: 'sky:veil', line: v === 'brave' ? '"The sky burns red at night. I\'m not afraid of much, but I don\'t like that."' : '"Did you see the sky last night? Red as a forge. It frightens me."' });

  const spouse = npc.spouse ? w.npcs[npc.spouse] : undefined;
  if (spouse?.alive) topics.push({ key: `family:spouse:${spouse.id}`, line: rng.pick([`"${spouse.name} keeps me sane, most days."`, `"Don't tell ${spouse.name} I said so, but I'd be lost without them."`])! });
  const kids = living(w).filter((k) => k.traits.includes('child') && k.kin.includes(npc.id));
  if (kids.length) topics.push({ key: `family:kid:${kids[0].id}`, line: rng.pick([`"Little ${kids[0].name} asked about you. Wants to be an adventurer, heaven help us."`, `"${kids[0].name}'s growing like a weed. Eats like one too."`])! });
  const parent = npc.kin.map((id) => w.npcs[id]).find((k) => k && !k.traits.includes('child') && k.age > npc.age + 15);
  if (parent) topics.push({ key: `family:parent:${parent.id}:${parent.alive}`, line: parent.alive ? `"${parent.name} taught me everything I know. Don't tell them."` : `"${parent.name} would have known what to do. I miss them."` });

  const others = Object.entries(npc.bonds).map(([id, b]) => ({ o: w.npcs[id], b })).filter(({ o }) => o?.alive && !npc.kin.includes(o.id) && o.id !== npc.spouse);
  const fan = others.filter(({ b }) => b >= 60).sort((a, b) => b.b - a.b)[0];
  const foe = others.filter(({ b }) => b <= -30).sort((a, b) => a.b - b.b)[0];
  if (fan) topics.push({ key: `people:fan:${fan.o.id}`, line: v === 'gossip' ? `"${fan.o.name}? Salt of the earth. Unlike some I could mention."` : `"If you see ${fan.o.name}, tell them I said hello. Best of folk."` });
  if (foe) topics.push({ key: `people:foe:${foe.o.id}`, line: v === 'proud' ? `"${foe.o.name} isn't worth the breath."` : `"Between you and me, I don't trust ${foe.o.name}."` });
  return topics;
}

/** What they'd say about their work, if asked. */
export function workTopic(npc: NPC): Topic | undefined {
  const t = TRADE[npc.role];
  return t ? { key: `work:${npc.role}`, line: t[npc.id.length % t.length] } : undefined;
}

/** Passing on a piece of news, in their own voice. */
export function newsLine(npc: NPC, text: string, more: boolean): string {
  const v = voiceOf(npc);
  const open = { gossip: 'Oh, have you heard?', proud: 'For what it\'s worth:', kind: 'I heard something, though I hope it isn\'t true.', brave: 'Here\'s something you should know.', desperate: 'Have you heard? It\'s all anyone talks about.', plain: 'Have you heard?', child: 'Guess what!' }[v];
  const tail = more ? { gossip: ' But that\'s not all…', plain: '', proud: '', kind: '', brave: '', desperate: '', child: ' And there\'s more!' }[v] : '';
  return `"${open} ${text}${tail}"`;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
