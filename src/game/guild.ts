// The guild: the fence in the Hollow runs more than a market in stolen goods. Show you've light fingers
// and they'll take you on — and hand you work. Cutpurses lift purses in a town; burglars crack a
// particular strongbox; shadows listen in on someone, or put them to sleep, unseen; and the Knife of the
// Hollow takes contracts no one else will. Do the job unseen and you're paid, and in time promoted; be
// seen, or miss the day, and the fence thinks less of you.

import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, living, record, remember, villages } from '../engine/world.ts';
import { townFor } from '../content/maps/index.ts';
import type { Game } from './game.ts';
import { skillLevel } from './skills.ts';

export type ContractKind = 'purses' | 'burgle' | 'spy' | 'silence' | 'knife';
export interface Contract {
  kind: ContractKind;
  loc: string;
  target?: string; // a person
  house?: string; // a building marker
  need: number;
  done: number;
  due: number;
  reward: number;
  failed?: boolean;
}

export const RANKS = ['cutpurse', 'burglar', 'shadow', 'Knife of the Hollow'];
const NEEDS = [0, 2, 5, 9]; // contracts done to reach each rank

export const guildOf = (w: WorldState) => w.player.guild;
export const fenceOf = (w: WorldState) => living(w).find((n) => n.role === 'fence');

/** The jobs on offer at each rank. */
const BY_RANK: ContractKind[][] = [['purses'], ['purses', 'burgle'], ['burgle', 'spy', 'silence'], ['spy', 'silence', 'knife']];

function townsWithFolk(w: WorldState) {
  return villages(w).filter((v) => v.id !== 'hollow' && living(w).some((n) => n.home === v.id));
}

function makeContract(g: Game): Contract {
  const w = g.w;
  const gd = w.player.guild!;
  const kinds = BY_RANK[Math.min(gd.rank, 3)];
  const kind = kinds[(w.day + gd.done) % kinds.length];
  const towns = townsWithFolk(w);
  const loc = towns[(w.day * 7 + gd.done * 3) % towns.length].id;
  const folk = living(w).filter((n) => n.home === loc && !n.traits.includes('child') && !n.status.includes('companion') && w.player.companion !== n.id);
  const target = folk.sort((a, b) => (a.id < b.id ? -1 : 1))[(w.day + gd.done) % Math.max(1, folk.length)];
  const day = w.day;
  switch (kind) {
    case 'purses': return { kind, loc, need: 3, done: 0, due: day + 5, reward: 20 };
    case 'burgle': {
      const t = townFor(w, loc);
      const homes = Object.entries(t?.kinds ?? {}).filter(([pt, k]) => k === 'cottage' || k === 'farmhouse' || k === 'hall').map(([pt]) => pt).filter((pt) => pt !== w.flags[`house:${loc}`]);
      return { kind, loc, house: homes[(day + gd.done) % Math.max(1, homes.length)], need: 1, done: 0, due: day + 6, reward: 35 };
    }
    case 'spy': return { kind, loc, target: target?.id, need: 8, done: 0, due: day + 5, reward: 30 };
    case 'silence': return { kind, loc, target: target?.id, need: 1, done: 0, due: day + 5, reward: 40 };
    case 'knife': return { kind, loc, target: target?.id, need: 1, done: 0, due: day + 7, reward: 90 };
  }
}

/** In words, for the fence and the journal. */
export function describeContract(w: WorldState, c: Contract): string {
  const town = w.locations[c.loc]?.name ?? c.loc;
  const who = c.target ? w.npcs[c.target]?.name : undefined;
  const house = c.house ? townFor(w, c.loc)?.buildings[c.house] : undefined;
  const left = c.due - w.day;
  const when = `${left <= 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`}`;
  switch (c.kind) {
    case 'purses': return `Lift ${c.need} purses in ${town} (${c.done}/${c.need}), ${when}.`;
    case 'burgle': return `Crack the strongbox in ${house ?? 'a house'} in ${town}, ${when}.`;
    case 'spy': return `Listen in on ${who} in ${town} — close, and unnoticed (${c.done}/${c.need}), ${when}.`;
    case 'silence': return `Put ${who} in ${town} to sleep for an hour, and let no one see, ${when}.`;
    case 'knife': return `${who} of ${town}. Someone wants them dead. Unseen. ${when}.`;
  }
}

const FENCE_SAYS: Record<ContractKind, string> = {
  purses: '"Start small. Three purses. Don\'t get caught — I don\'t know you if you do."',
  burgle: '"There\'s a strongbox I want opened. Night\'s best. Locks won\'t pick themselves."',
  spy: '"Somebody\'s paying to know what someone else says. Get close. Don\'t be seen."',
  silence: '"Somebody needs to be out of the way for an hour. Nobody hurt. Nobody sees."',
  knife: '"This one\'s not for the squeamish. One name. No witnesses. Paid well."',
};

/** What you can say to the fence about the work. */
export function guildChoices(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  if (n.role !== 'fence') return [];
  const w = g.w;
  const gd = w.player.guild;
  if (!gd) {
    const ready = (w.player.outlaw ?? 0) >= 3 || skillLevel(w, 'sleight') >= 2;
    return [{ key: 'guild:join', label: `"I hear you take on people with light fingers."${ready ? '' : ' (Show them first: lift a purse or two)'}`, enabled: ready && n.opinion >= -20 }];
  }
  const out: Array<{ key: string; label: string; enabled: boolean }> = [];
  const c = gd.contract;
  if (!c) out.push({ key: 'guild:contract', label: '"Got work for me?"', enabled: true });
  else if (c.done >= c.need && !c.failed) out.push({ key: 'guild:report', label: `"It's done." [${c.reward} gold]`, enabled: true });
  else out.push({ key: 'guild:remind', label: `"About the job…" [${describeContract(w, c)}]`, enabled: true });
  out.push({ key: 'guild:quit', label: '"I\'m out. No more jobs."', enabled: true });
  return out;
}

export function doGuild(g: Game, n: NPC, key: string) {
  const w = g.w;
  const p = w.player;
  if (key === 'guild:join') {
    p.guild = { rank: 0, done: 0, joined: w.day };
    p.goods.lockpick = (p.goods.lockpick ?? 0) + 2;
    record(w, `You fell in with the fence in the Hollow, as a ${RANKS[0]}.`);
    return g.say(`${n.name} looks you over, then grins and slides two lockpicks across. "Cutpurse. For now. Ask me for work."`);
  }
  const gd = p.guild!;
  if (key === 'guild:quit') {
    delete p.guild;
    record(w, 'You walked away from the fence and their work.');
    remember(w, n, { weight: -8, text: 'you walked out on the work', id: `quit:${w.day}` });
    return g.say(`${n.name} shrugs. "Your loss. Keep your mouth shut, and we never met."`);
  }
  if (key === 'guild:contract') {
    gd.contract = makeContract(g);
    return g.say(FENCE_SAYS[gd.contract.kind], `(${describeContract(w, gd.contract)})`);
  }
  if (key === 'guild:remind') return g.say(`"${describeContract(w, gd.contract!)} Get on with it."`);
  if (key === 'guild:report') {
    const c = gd.contract!;
    p.gold += c.reward;
    p.outlaw = (p.outlaw ?? 0) + 1;
    gd.done++;
    delete gd.contract;
    remember(w, n, { weight: 4, text: 'you do clean work', id: `job:${w.day}` });
    g.say(`${n.name} counts out ${c.reward} gold without a word, then: "Clean. I like clean."`);
    const next = NEEDS[gd.rank + 1];
    if (next !== undefined && gd.done >= next) {
      gd.rank++;
      p.goods.lockpick = (p.goods.lockpick ?? 0) + 2;
      record(w, `The fence made you a ${RANKS[gd.rank]}.`);
      g.say(`✦ "You're a ${RANKS[gd.rank]} now. Harder jobs, better money." (Two more lockpicks.)`);
    }
  }
}

/** Something you did that might count toward the job. `seen` = someone witnessed it. */
export function guildProgress(g: Game, what: 'purse' | 'box' | 'listen' | 'knockout' | 'kill', at: { loc: string; house?: string; target?: string }, seen: boolean) {
  const c = g.w.player.guild?.contract;
  if (!c || c.failed || c.done >= c.need || at.loc !== c.loc) return;
  const fits =
    (c.kind === 'purses' && what === 'purse') ||
    (c.kind === 'burgle' && what === 'box' && at.house === c.house) ||
    (c.kind === 'spy' && what === 'listen' && at.target === c.target) ||
    (c.kind === 'silence' && what === 'knockout' && at.target === c.target) ||
    (c.kind === 'knife' && what === 'kill' && at.target === c.target);
  if (!fits) return;
  if (seen && c.kind !== 'spy') {
    c.failed = true;
    g.aside('✦ You were seen. The fence won\'t pay for sloppy work — the job\'s blown.');
    return;
  }
  c.done++;
  if (c.done >= c.need) g.aside(`✦ The job's done${c.kind === 'spy' ? ' — you\'ve heard enough' : ''}. Back to the fence in the Hollow for your money.`);
}

/** Each morning: a job past its day is a job failed. */
export function guildDay(w: WorldState): string | undefined {
  const gd = w.player.guild;
  const c = gd?.contract;
  if (!gd || !c) return undefined;
  if (c.failed || (w.day > c.due && c.done < c.need)) {
    delete gd.contract;
    const f = fenceOf(w);
    if (f) f.opinion = clamp(f.opinion - 5, -100, 100);
    return c.failed ? 'The fence has heard you were seen. That job\'s off — and they won\'t forget it.' : 'You missed the day on the fence\'s job. They\'ll have noticed.';
  }
  return undefined;
}
