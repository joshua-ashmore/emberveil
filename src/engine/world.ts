// Small, generic helpers that content (rules, requests, commands) builds on.

import type { Feud, Location, Memory, NPC, WorldState } from './types.ts';

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const living = (w: WorldState) => Object.values(w.npcs).filter((n) => n.alive);
export const npcsAt = (w: WorldState, loc: string) => living(w).filter((n) => n.location === loc);
/** Living NPCs who are home and still part of the community. */
export const residents = (w: WorldState, loc: string) =>
  living(w).filter((n) => n.home === loc && n.location === loc && !is(n, 'bandit'));
export const villages = (w: WorldState) => Object.values(w.locations).filter((l) => l.kind === 'village');
/** The villages of the home valley (not the far highlands, over the pass). */
export const valley = (w: WorldState) => villages(w).filter((l) => !l.tags.includes('highlands'));

export const is = (n: NPC, status: string) => n.status.includes(status);
export const hasTrait = (n: NPC, trait: string) => n.traits.includes(trait);
export const tag = (n: NPC, status: string) => {
  if (!is(n, status)) n.status.push(status);
};
export const untag = (n: NPC, status: string) => {
  n.status = n.status.filter((s) => s !== status);
};

/** Something happened. Everyone there knows it; from them, it spreads by word of mouth. */
export function news(w: WorldState, location: string, text: string): number {
  const id = (w.newsSeq = (w.newsSeq ?? 0) + 1);
  w.news.push({ id, day: w.day, location, text, heard: false });
  if (w.news.length > 400) w.news.splice(0, w.news.length - 400);
  for (const n of Object.values(w.npcs)) if (n.alive && n.location === location) learn(n, id);
  return id;
}

/** Someone hears a piece of news. People remember the most recent forty things. */
export function learn(n: NPC, id: number) {
  const k = (n.knows ??= []);
  if (k.includes(id)) return;
  k.push(id);
  if (k.length > 40) k.splice(0, k.length - 40);
}

/** The news items a person knows, newest first. */
export function knownNews(w: WorldState, n: NPC, maxAge = 20) {
  const k = new Set(n.knows ?? []);
  return w.news.filter((x) => x.id !== undefined && k.has(x.id) && w.day - x.day <= maxAge).reverse();
}

const MAX_MEMORIES = 12;

/** Record a memory about the player and shift opinion. Traits colour how hard it lands. */
export function remember(
  w: WorldState,
  npc: NPC,
  m: { weight: number; text: string; id?: string; source?: string },
): void {
  if (!npc.alive) return;
  const id = m.id ?? `${w.day}:${npc.id}:${m.text}`;
  if (npc.memories.some((x) => x.id === id)) return;
  let weight = m.weight;
  if (weight < 0 && hasTrait(npc, 'proud')) weight *= 1.5;
  if (weight < 0 && hasTrait(npc, 'kind')) weight *= 0.6;
  weight = Math.round(weight);
  npc.opinion = clamp(npc.opinion + weight, -100, 100);
  const mem: Memory = { id, day: w.day, weight, text: m.text };
  if (m.source) mem.source = m.source;
  npc.memories.push(mem);
  if (npc.memories.length > MAX_MEMORIES) {
    // Forget the faintest, oldest memory first.
    npc.memories.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight) || b.day - a.day);
    npc.memories.length = MAX_MEMORIES;
  }
}

/** Write a line into the chronicle of your life — what history will remember you for. */
export function record(w: WorldState, text: string) {
  w.chronicle.push({ day: w.day, text });
}

/** Count something for the simulator's statistics. */
export function bump(w: WorldState, stat: string) {
  w.flags[`stat:${stat}`] = ((w.flags[`stat:${stat}`] as number) ?? 0) + 1;
}

// ---- Relationships between NPCs ----

export const bond = (a: NPC, b: NPC) => a.bonds[b.id] ?? 0;
export function shiftBond(a: NPC, b: NPC, delta: number) {
  a.bonds[b.id] = clamp((a.bonds[b.id] ?? 0) + delta, -100, 100);
}
export const isFamily = (a: NPC, b: NPC) => a.kin.includes(b.id) || b.kin.includes(a.id) || a.spouse === b.id;
export const romanceOf = (w: WorldState, n: NPC) => w.romances.find((r) => r.a === n.id || r.b === n.id);
export const partnerIn = (w: WorldState, r: { a: string; b: string }, id: string) => w.npcs[r.a === id ? r.b : r.a];

export const feudsOf = (w: WorldState, n: NPC) => w.feuds.filter((f) => f.a === n.id || f.b === n.id);
export const feudBetween = (w: WorldState, a: NPC, b: NPC) =>
  w.feuds.find((f) => (f.a === a.id && f.b === b.id) || (f.a === b.id && f.b === a.id));
export const otherSide = (f: Feud, id: string) => (f.a === id ? f.b : f.a);

/** Start (or inflame) a feud. Bonds sour immediately. */
export function startFeud(w: WorldState, a: NPC, b: NPC, cause: string, heat = 20): Feud | undefined {
  if (a === b || !a.alive || !b.alive) return undefined;
  const existing = feudBetween(w, a, b);
  if (existing) {
    existing.heat = clamp(existing.heat + 15);
    return existing;
  }
  const f: Feud = { a: a.id, b: b.id, cause, since: w.day, heat };
  w.feuds.push(f);
  shiftBond(a, b, -25);
  shiftBond(b, a, -25);
  bump(w, 'feuds');
  return f;
}
export function endFeud(w: WorldState, f: Feud) {
  w.feuds = w.feuds.filter((x) => x !== f);
}

/** Kill an NPC and ripple the loss through everyone bonded to them. */
export function kill(w: WorldState, npc: NPC, cause: string, opts: { byPlayer?: boolean } = {}) {
  if (!npc.alive) return;
  npc.alive = false;
  npc.diedOn = w.day;
  npc.causeOfDeath = cause;
  delete npc.request;
  // Buried at home, if home is a village; the town gathers the next morning.
  if (w.locations[npc.home]?.kind === 'village') {
    w.graves.push({ npc: npc.id, loc: npc.home, day: w.day });
    w.flags[`funeral:${npc.home}`] = w.day + 1;
  }
  // Love and hate end with death — but leave marks.
  for (const r of w.romances.filter((r) => r.a === npc.id || r.b === npc.id)) {
    const p = partnerIn(w, r, npc.id);
    if (p?.alive) p.mood = clamp(p.mood - 30);
  }
  w.romances = w.romances.filter((r) => r.a !== npc.id && r.b !== npc.id);
  w.feuds = w.feuds.filter((f) => f.a !== npc.id && f.b !== npc.id);
  const spouse = npc.spouse ? w.npcs[npc.spouse] : undefined;
  if (spouse?.alive) {
    tag(spouse, 'widowed');
    spouse.mood = clamp(spouse.mood - 40);
  }
  for (const other of living(w)) {
    if (other.request?.target === npc.id) delete other.request;
    const bond = other.bonds[npc.id] ?? 0;
    if (bond >= 30) {
      other.mood = clamp(other.mood - bond / 2);
      if (opts.byPlayer) {
        remember(w, other, { weight: -Math.round(bond / 3), text: `you killed ${npc.name}`, id: `killed:${npc.id}` });
      }
    }
  }
}

/** Advance every active request of a kind (e.g. you killed wolves — whoever asked is satisfied). */
export function progressRequests(w: WorldState, kind: string, amount = 1) {
  for (const n of Object.values(w.npcs)) if (n.alive && n.request?.kind === kind) n.request.progress += amount;
}

export function giveRequest(w: WorldState, npc: NPC, kind: string, days: number, target?: string) {
  npc.request = { kind, issued: w.day, deadline: w.day + days, progress: 0, known: false, noticed: false };
  if (target) npc.request.target = target;
}

/** Shortest-path (in days) to the nearest village. */
export function nearestVillage(w: WorldState, from: string): Location {
  const dist: Record<string, number> = { [from]: 0 };
  const queue = [from];
  while (queue.length) {
    queue.sort((a, b) => dist[a] - dist[b]);
    const cur = queue.shift()!;
    for (const e of w.locations[cur].exits) {
      const d = dist[cur] + e.days;
      if (dist[e.to] === undefined || d < dist[e.to]) {
        dist[e.to] = d;
        queue.push(e.to);
      }
    }
  }
  const vs = villages(w).sort((a, b) => (dist[a.id] ?? 1e9) - (dist[b.id] ?? 1e9));
  return vs[0];
}

/** Average opinion of the player among a village's residents. */
export function reputation(w: WorldState, loc: string): number {
  const rs = residents(w, loc);
  if (!rs.length) return 0;
  return Math.round(rs.reduce((s, n) => s + n.opinion, 0) / rs.length);
}
