// Companions with their own stories. Everyone who travels with you carries something: a grudge, a
// brother gone to the Hollow, a grave they've never stood at, a fear, a place they've always wanted to
// see. Once they trust you, they tell you. See it through with them and they're bound to you — and
// someone bound to you might, in time, say yes to more.

import { leaderOf } from '../content/rules/threats.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, news, record, remember } from '../engine/world.ts';
import { companionOf, companionSays } from './companion.ts';
import type { Game } from './game.ts';

export type ThreadKind = 'grudge' | 'outlaw-kin' | 'grave' | 'barrow' | 'highlands' | 'mend' | 'sweetheart' | 'drake' | 'stones';

export interface Thread {
  kind: ThreadKind;
  target?: string; // the chief, the kin, the dead
  stage: 'hidden' | 'told' | 'done';
  since: number;
}

const key = (id: string) => `thread:${id}`;

export function threadOf(w: WorldState, id: string): Thread | undefined {
  const raw = w.flags[key(id)];
  return typeof raw === 'string' ? (JSON.parse(raw) as Thread) : undefined;
}
function save(w: WorldState, id: string, t: Thread) {
  w.flags[key(id)] = JSON.stringify(t);
}

/** Pick what this person carries, from their own life. */
export function assignThread(w: WorldState, n: NPC) {
  if (threadOf(w, n.id)) return;
  const kin = [...n.kin, ...(n.spouse ? [n.spouse] : [])].map((id) => w.npcs[id]).filter(Boolean);
  const outlaw = kin.find((k) => k.alive && k.status.includes('bandit'));
  const dead = kin.find((k) => !k.alive && w.graves.some((g) => g.npc === k.id));
  const chief = leaderOf(w);
  const others = Object.entries(n.bonds)
    .map(([id, b]) => ({ o: w.npcs[id], b }))
    .filter(({ o }) => o?.alive && !n.kin.includes(o.id) && o.id !== n.spouse && !o.status.includes('bandit'));
  // Someone they fell out with long ago; someone they've never dared tell.
  const foe = others.filter(({ b }) => b <= -45).sort((a, b) => a.b - b.b)[0]?.o;
  const free = (x: NPC) => !x.traits.includes('child') && x.age >= 18 && !(x.spouse && w.npcs[x.spouse]?.alive);
  const beloved = free(n) ? others.filter(({ o, b }) => b >= 60 && free(o)).sort((a, b) => b.b - a.b)[0]?.o : undefined;
  let t: Thread;
  if (outlaw) t = { kind: 'outlaw-kin', target: outlaw.id, stage: 'hidden', since: w.day };
  else if (chief?.alive && !n.kin.includes(chief.id) && n.traits.includes('brave')) t = { kind: 'grudge', target: chief.id, stage: 'hidden', since: w.day };
  else if (dead) t = { kind: 'grave', target: dead.id, stage: 'hidden', since: w.day };
  else if (foe) t = { kind: 'mend', target: foe.id, stage: 'hidden', since: w.day };
  else if (beloved) t = { kind: 'sweetheart', target: beloved.id, stage: 'hidden', since: w.day };
  else if (!w.flags.drakeSlain && w.locations.crag && n.traits.includes('brave')) t = { kind: 'drake', stage: 'hidden', since: w.day };
  else if (!w.flags.barrowCleared && !n.traits.includes('brave')) t = { kind: 'barrow', stage: 'hidden', since: w.day };
  else if (w.locations.stones && n.traits.includes('kind')) t = { kind: 'stones', stage: 'hidden', since: w.day };
  else t = { kind: 'highlands', stage: 'hidden', since: w.day };
  save(w, n.id, t);
}

function tell(w: WorldState, n: NPC, t: Thread): string {
  const who = t.target ? w.npcs[t.target]?.name ?? 'them' : '';
  switch (t.kind) {
    case 'outlaw-kin':
      return `"${who} — my ${n.kin.includes(t.target!) ? 'blood' : 'own'} — ran off to the Hollow. Everyone says they're lost. I don't believe it. If we're ever there… help me bring ${who} home?"`;
    case 'grudge':
      return `"The one who runs the Hollow. ${who}. Their people burned out my cousin's farm and laughed doing it. One day I want to look ${who} in the eye. With you beside me."`;
    case 'grave': {
      const g = w.graves.find((x) => x.npc === t.target);
      return `"I never went to ${who}'s burying. Couldn't face it. They're in ${w.locations[g?.loc ?? '']?.name ?? 'the churchyard'}. Would you… go with me, some time?"`;
    }
    case 'barrow':
      return `"I'll tell you a thing. When I was small I went into the Old Barrow on a dare. I heard it breathing. I've been afraid of the dark ever since. If you ever go down there — I want to be with you. I want to stop being afraid."`;
    case 'highlands':
      return `"My father used to talk about the Greyfells. Highmoor, the crags, the drake. He always meant to go and never did. I'd like to see it. For him."`;
    case 'mend':
      return `"${who} and I haven't spoken in years. It started over nothing — a fence, a word. Now it's just… there. I want to put it right. Will you come with me when I go to ${who}?"`;
    case 'sweetheart':
      return `"There's ${who}. I've thought about them every day for — oh, years. I've never said a word. If I go and tell them… will you be there? I'll lose my nerve otherwise."`;
    case 'drake':
      return `"Cinderwing burned my uncle's flock when I was a child. I watched it from the ditch. I want to see that thing fall. I want to be there."`;
    case 'stones':
      return `"My mother used to leave a little bread at the old stones, every year. She's gone now and no one does it. I'd like to — once. Would you walk there with me?"`;
  }
}

const DONE: Record<ThreadKind, string> = {
  'outlaw-kin': '"You brought them home. I don\'t know how to thank you. I\'ll follow you anywhere."',
  grudge: '"It\'s done. I thought I\'d feel… more. But I\'m glad it was you beside me."',
  grave: '"Thank you for coming. I said what I needed to. I feel lighter."',
  barrow: '"We went down there. We came back up. I\'m not afraid of the dark any more. Not with you."',
  highlands: '"So this is Highmoor. He was right — the sky\'s bigger up here. Thank you."',
  mend: '"We talked. We actually talked. Years, wasted over a fence. Thank you for standing there."',
  sweetheart: '"They said yes. They said they\'d been waiting for me to say it. I can\'t stop smiling."',
  drake: '"It\'s dead. It\'s really dead. My uncle would\'ve wept. I might, a bit."',
  stones: '"There. Bread for the stones, like she did. I feel her here. Thank you for walking with me."',
};

/** Has it been seen through? Checked as days pass and places change. */
function resolved(g: Game, n: NPC, t: Thread): boolean {
  const w = g.w;
  const here = w.player.location;
  switch (t.kind) {
    case 'outlaw-kin': {
      const k = w.npcs[t.target!];
      return !!k && k.alive && !k.status.includes('bandit');
    }
    case 'grudge': {
      const chief = w.npcs[t.target!];
      return !!chief && (!chief.alive || leaderOf(w)?.id !== chief.id) && here === 'hollow';
    }
    case 'grave':
      return w.graves.some((x) => x.npc === t.target && x.loc === here);
    case 'barrow':
      return !!w.flags.barrowCleared && (here === 'barrow' || here === 'millbrook');
    case 'highlands':
      return here === 'highmoor';
    case 'mend':
    case 'sweetheart': {
      const o = w.npcs[t.target!];
      return !!o?.alive && o.location === here; // you're both in the same town as them
    }
    case 'drake':
      return !!w.flags.drakeSlain && (here === 'crag' || here === 'highmoor');
    case 'stones':
      return here === 'stones';
  }
}

/**
 * Called as time passes: your companion opens up once they trust you, and their story ends when it's
 * seen through with them there.
 */
export function tendThreads(g: Game) {
  const w = g.w;
  const c = companionOf(g);
  if (!c) return;
  const t = threadOf(w, c.id);
  if (!t) return assignThread(w, c);
  if (t.stage === 'hidden' && c.opinion >= 40 && w.day - t.since >= 2) {
    t.stage = 'told';
    save(w, c.id, t);
    g.say('', `${c.name} is quiet a long while, then: "There's something I've never told you."`, `${c.name}: ${tell(w, c, t)}`);
    return;
  }
  if (t.stage === 'told' && resolved(g, c, t)) {
    t.stage = 'done';
    save(w, c.id, t);
    c.opinion = clamp(c.opinion + 20, -100, 100);
    remember(w, c, { weight: 20, text: threadMemory(w, t), id: `thread:${c.id}` });
    seenThrough(w, c, t);
    record(w, `${c.name} will never forget that ${threadMemory(w, t)}.`);
    companionSays(g, g.getScene(), DONE[t.kind]);
  }
}

/** What changes in the world when a story ends. */
function seenThrough(w: WorldState, n: NPC, t: Thread) {
  const o = t.target ? w.npcs[t.target] : undefined;
  if (t.kind === 'mend' && o) {
    n.bonds[o.id] = 30;
    o.bonds[n.id] = 30;
    news(w, n.home, `${n.name} and ${o.name} have made up after years of not speaking. No one can remember what it was about.`);
  }
  if (t.kind === 'sweetheart' && o) {
    n.bonds[o.id] = 95;
    o.bonds[n.id] = 90;
    w.flags[`sweethearts:${n.id}`] = o.id;
    news(w, o.home, `${n.name} finally told ${o.name} how they felt. They're walking out together now, and everyone says it's about time.`);
  }
}

function threadMemory(w: WorldState, t: Thread): string {
  const who = t.target ? w.npcs[t.target]?.name ?? 'them' : '';
  return {
    'outlaw-kin': `you helped me bring ${who} home from the Hollow`,
    grudge: `you stood with me against ${who}`,
    grave: `you came with me to ${who}'s grave`,
    barrow: 'you took me down into the Barrow and out again',
    highlands: 'you took me to see the Greyfells',
    mend: `you stood by me when I made peace with ${who}`,
    sweetheart: `you were there when I told ${who} how I felt`,
    drake: 'I saw Cinderwing fall, with you',
    stones: 'you walked with me to leave bread at the stones',
  }[t.kind];
}

/** For the journal: what your companion has told you, and whether it's done. */
export function threadLine(w: WorldState, id: string): string | undefined {
  const t = threadOf(w, id);
  const n = w.npcs[id];
  if (!t || t.stage === 'hidden' || !n) return undefined;
  const who = t.target ? w.npcs[t.target]?.name ?? 'them' : '';
  const what = {
    'outlaw-kin': `help ${n.name} bring ${who} home from the Hollow`,
    grudge: `stand with ${n.name} against ${who}, chief of the Hollow`,
    grave: `go with ${n.name} to ${who}'s grave`,
    barrow: `take ${n.name} down into the Old Barrow, and out again`,
    highlands: `take ${n.name} to see Highmoor`,
    mend: `go with ${n.name} to make peace with ${who}`,
    sweetheart: `be with ${n.name} when they tell ${who} how they feel`,
    drake: `bring ${n.name} to see Cinderwing fall`,
    stones: `walk ${n.name} to the old stones`,
  }[t.kind];
  return t.stage === 'done' ? `${n.name}: you did it — ${what.replace(/^\w+ /, '')}.` : `${n.name}'s wish: ${what}.`;
}

export const bonded = (w: WorldState, id: string) => threadOf(w, id)?.stage === 'done';

/** Could you ask them to marry you? */
export function canPropose(g: Game, n: NPC): boolean {
  const w = g.w;
  if (w.player.spouse || !bonded(w, n.id) || w.flags[`sweethearts:${n.id}`] || n.opinion < 70 || n.traits.includes('child') || n.age < 18) return false;
  const sp = n.spouse ? w.npcs[n.spouse] : undefined;
  return !sp?.alive;
}

export function marry(g: Game, n: NPC) {
  const w = g.w;
  w.player.spouse = n.id;
  remember(w, n, { weight: 30, text: 'you asked me to marry you, and I said yes', id: 'married' });
  const home = w.player.home ?? n.home;
  if (w.player.home && w.flags[`house:${home}`] === 'n') {
    n.home = home;
    w.homes[n.id] = 'n';
    w.flags[`housemate:${home}`] = n.id;
  }
  w.flags[`wedding:${n.home}`] = w.day;
  record(w, `You married ${n.name}, in ${w.locations[n.home]?.name ?? 'the valley'}.`);
  news(w, n.home, `The traveller and ${n.name} were married today! The whole town turned out, and the ale ran till dawn.`);
}
