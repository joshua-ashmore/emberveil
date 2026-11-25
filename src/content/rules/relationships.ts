// Love and hate between NPCs. Bonds drift toward a "natural" level for each pair, set by chemistry,
// traits, family, and who's feuding with whom. Courtships, weddings and feuds grow out of that drift,
// and plug into the rest of the world: famine starts quarrels, outlaws come home to resentment,
// and a feud that boils over can send a killer running to the Hollow.

import type { Rule } from '../../engine/rules.ts';
import type { Rng } from '../../engine/rng.ts';
import type { NPC, Romance, WorldState } from '../../engine/types.ts';
import {
  bond, bump, clamp, endFeud, feudBetween, feudsOf, giveRequest, hasTrait, is, isFamily, kill, living, news,
  npcsAt, otherSide, partnerIn, remember, residents, romanceOf, shiftBond, startFeud, tag, untag,
} from '../../engine/world.ts';

/** Stable 0..1 chemistry for a pair in this world. Some people just click; some never will. */
function chemistry(w: WorldState, a: NPC, b: NPC): number {
  const key = `${w.seed}|${a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Where a's feelings for b naturally settle, given who they both are and what's going on. */
function bondTarget(w: WorldState, a: NPC, b: NPC): number {
  let t = chemistry(w, a, b) * 100 - 20; // -20..80
  if (hasTrait(a, 'proud') && hasTrait(b, 'proud')) t -= 15;
  if (hasTrait(a, 'kind') || hasTrait(b, 'kind')) t += 10;
  if (a.spouse === b.id) t = Math.max(t, 75);
  if (isFamily(a, b)) t = Math.max(t, 65);
  if (feudBetween(w, a, b)) t = Math.min(t, -40);
  // Taking sides: if b is feuding with someone a loves, a cools on b.
  for (const f of feudsOf(w, b)) {
    const enemy = w.npcs[otherSide(f, b.id)];
    if (enemy && enemy !== a && bond(a, enemy) >= 50) t -= 30;
  }
  if (is(a, 'bandit') !== is(b, 'bandit')) t -= 20;
  return clamp(t, -100, 100);
}

/** Free to court: grown, not an outlaw, not already spoken for (widows may remarry after mourning). */
function eligible(w: WorldState, n: NPC): boolean {
  if (!n.alive || hasTrait(n, 'child') || is(n, 'bandit') || romanceOf(w, n)) return false;
  if (!n.spouse) return true;
  const s = w.npcs[n.spouse];
  return !s.alive && w.day - (s.diedOn ?? 0) > 40;
}

function wed(w: WorldState, r: Romance) {
  const a = w.npcs[r.a];
  const b = w.npcs[r.b];
  w.romances = w.romances.filter((x) => x !== r);
  a.spouse = b.id;
  b.spouse = a.id;
  for (const n of [a, b]) {
    untag(n, 'widowed');
    if (n.request?.kind === 'wedding') delete n.request;
  }
  // Set up home together, in a's village unless a has none.
  const home = w.locations[a.home]?.kind === 'village' ? a.home : b.home;
  for (const n of [a, b]) {
    if (hasTrait(n, 'traveller')) continue;
    n.home = home;
    n.location = home;
    untag(n, 'displaced');
  }
  shiftBond(a, b, 20);
  shiftBond(b, a, 20);
  // The families are joined.
  for (const k of a.kin.map((id) => w.npcs[id])) if (k?.alive) shiftBond(k, b, 15);
  for (const k of b.kin.map((id) => w.npcs[id])) if (k?.alive) shiftBond(k, a, 15);

  const place = w.locations[home];
  const guests = residents(w, home);
  for (const g of guests) g.mood = clamp(g.mood + 10);
  if (!r.feast) place.food = clamp(place.food - 4);
  bump(w, 'weddings');
  w.flags[`wedding:${home}`] = w.day; // bunting stays up for a couple of days

  if (w.player.location === home) {
    const id = `wedding:${a.id}:${b.id}`;
    for (const g of guests) {
      const couple = g === a || g === b;
      remember(w, g, {
        weight: couple ? 10 : 4,
        text: `you came to ${a.name} and ${b.name}'s wedding`,
        id,
      });
    }
  }
  news(
    w,
    home,
    r.feast
      ? `${a.name} and ${b.name} were married in ${place.name}, with a feast folk will talk about for years.`
      : `${a.name} and ${b.name} were married in ${place.name}.`,
  );

  // Weddings soften old grudges between guests.
  for (const f of [...w.feuds]) {
    if (f.heat < 40 && guests.some((g) => g.id === f.a) && guests.some((g) => g.id === f.b)) {
      endFeud(w, f);
      news(w, home, `${w.npcs[f.a].name} and ${w.npcs[f.b].name} shared a cup at the wedding and buried their quarrel.`);
    }
  }
}

/** Families object to matches with people they dislike. */
function objector(w: WorldState, a: NPC, b: NPC): { o: NPC; child: NPC; partner: NPC } | undefined {
  for (const [child, partner] of [[a, b], [b, a]] as const) {
    const o = living(w).find((x) => x !== child && x !== partner && isFamily(x, child) && (bond(x, partner) < 0 || feudBetween(w, x, partner)));
    if (o) return { o, child, partner };
  }
  return undefined;
}

function feudTragedy(w: WorldState, rng: Rng, a: NPC, b: NPC) {
  const aggr = (n: NPC) => 1 + (hasTrait(n, 'proud') ? 1 : 0) + (hasTrait(n, 'brave') ? 1 : 0);
  const [killer, victim] = rng.next() * (aggr(a) + aggr(b)) < aggr(a) ? [a, b] : [b, a];
  kill(w, victim, `killed by ${killer.name} in a feud`);
  bump(w, 'feudDeaths');
  for (const o of living(w)) {
    if (o !== killer && bond(o, victim) >= 50) startFeud(w, o, killer, `what was done to ${victim.name}`, 70);
  }
  // The killer runs — and the Hollow takes anyone.
  tag(killer, 'bandit');
  untag(killer, 'displaced');
  killer.location = 'hollow';
  w.threats.bandits = clamp(Math.max(w.threats.bandits, 5) + 6);
  news(w, victim.home, `The feud ended in blood: ${killer.name} killed ${victim.name}, and fled toward the Hollow.`);
}

export const relationshipRules: Rule[] = [
  {
    id: 'bond-drift',
    scope: 'npc',
    fire({ w, npc }) {
      const a = npc!;
      for (const b of npcsAt(w, a.location)) {
        if (b !== a) shiftBond(a, b, (bondTarget(w, a, b) - bond(a, b)) * 0.04);
      }
    },
  },
  {
    id: 'courtship',
    scope: 'npc',
    chance: 0.04,
    when: ({ w, npc }) => eligible(w, npc!) && npc!.mood > 35,
    fire({ w, rng, npc }) {
      const a = npc!;
      const b = rng.pick(
        npcsAt(w, a.location).filter((b) => b !== a && eligible(w, b) && !isFamily(a, b) && Math.abs(a.age - b.age) <= 15 && bond(a, b) >= 45 && bond(b, a) >= 35),
      );
      if (!b) return;
      w.romances.push({ a: a.id, b: b.id, stage: 'courting', since: w.day });
      news(w, a.location, `${a.name} and ${b.name} have been seen walking out together.`);
      // Jealousy: someone else had their eye on b.
      const rival = living(w).find(
        (c) => c !== a && c !== b && c.location === b.location && eligible(w, c) && !isFamily(c, b) && Math.abs(c.age - b.age) <= 15 && bond(c, b) >= 55,
      );
      if (rival && rng.chance(0.6)) {
        startFeud(w, rival, a, `what happened over ${b.name}`);
        news(w, a.location, `${rival.name} is said to be furious about it.`);
      }
    },
  },
  {
    id: 'romance-progress',
    scope: 'world',
    fire({ w, rng }) {
      for (const r of [...w.romances]) {
        const a = w.npcs[r.a];
        const b = w.npcs[r.b];
        if (r.stage === 'betrothed') {
          if (w.day >= r.weddingDay!) wed(w, r);
          continue;
        }
        // Courting: it fizzles, or it becomes a betrothal.
        if (bond(a, b) < 30 || bond(b, a) < 30) {
          w.romances = w.romances.filter((x) => x !== r);
          news(w, a.location, `${a.name} and ${b.name} are no longer walking out.`);
          if (rng.chance(0.3)) startFeud(w, a, b, 'the way things ended between them', 10);
          continue;
        }
        if (w.day - r.since < 12 || bond(a, b) < 55 || bond(b, a) < 55 || !rng.chance(0.08)) continue;
        const obj = objector(w, a, b);
        if (obj && rng.chance(0.5)) {
          w.romances = w.romances.filter((x) => x !== r);
          obj.child.mood = clamp(obj.child.mood - 25);
          startFeud(w, obj.child, obj.o, `being forbidden to marry ${obj.partner.name}`, 30);
          news(w, obj.child.home, `${obj.o.name} forbade ${obj.child.name} from marrying ${obj.partner.name}. The house rings with shouting.`);
          continue;
        }
        if (obj) startFeud(w, obj.o, obj.partner, `the match with ${obj.child.name}`, 15);
        r.stage = 'betrothed';
        r.weddingDay = w.day + 8;
        news(w, a.location, `${a.name} and ${b.name} are to be married on day ${r.weddingDay}!${obj ? ` ${obj.o.name} is not pleased.` : ''}`);
        const asker = !a.request ? a : !b.request ? b : undefined;
        if (asker) giveRequest(w, asker, 'wedding', 7, partnerIn(w, r, asker.id).id);
      }
    },
  },
  {
    // Hunger turns neighbours on each other.
    id: 'famine-quarrel',
    scope: 'location',
    cooldown: 15,
    chance: 0.06,
    when: ({ loc }) => loc!.kind === 'village' && loc!.food < 30,
    fire({ w, rng, loc }) {
      const rs = residents(w, loc!.id).filter((n) => !hasTrait(n, 'child'));
      let worst: [NPC, NPC] | undefined;
      let low = 30;
      for (const x of rs) for (const y of rs) {
        if (x === y || isFamily(x, y) || feudBetween(w, x, y)) continue;
        const m = (bond(x, y) + bond(y, x)) / 2;
        if (m < low) {
          low = m;
          worst = [x, y];
        }
      }
      if (!worst) return;
      const [a, b] = rng.chance(0.5) ? worst : [worst[1], worst[0]];
      startFeud(w, a, b, 'the grain that went missing in the hungry days');
      news(w, loc!.id, `${a.name} accused ${b.name} of hoarding grain. Harsh words were said in the square.`);
    },
  },
  {
    // Outlaws who come home aren't welcomed by everyone.
    id: 'returnee-resentment',
    scope: 'npc',
    when: ({ npc }) => is(npc!, 'returned'),
    fire({ w, rng, npc }) {
      const n = npc!;
      untag(n, 'returned');
      for (const r of residents(w, n.home)) {
        if (r === n || isFamily(r, n)) continue;
        const lostToRaids = Object.keys(r.bonds).some((id) => {
          const d = w.npcs[id];
          return d && !d.alive && d.causeOfDeath?.includes('raid') && r.bonds[id] >= 30;
        });
        if (lostToRaids || (bond(r, n) < 10 && rng.chance(0.3))) {
          startFeud(w, r, n, `the raids — ${n.name} rode with the Hollow`, lostToRaids ? 45 : 20);
        }
      }
      if (feudsOf(w, n).length) news(w, n.home, `Not everyone in ${w.locations[n.home]?.name ?? 'town'} is glad to see ${n.name} back.`);
    },
  },
  {
    id: 'feud-tick',
    scope: 'world',
    fire({ w, rng }) {
      for (const f of [...w.feuds]) {
        const a = w.npcs[f.a];
        const b = w.npcs[f.b];
        if (!a?.alive || !b?.alive) {
          endFeud(w, f);
          continue;
        }
        const together = a.location === b.location;
        const fiery = (hasTrait(a, 'proud') ? 1 : 0) + (hasTrait(b, 'proud') ? 1 : 0);
        const calm = (hasTrait(a, 'kind') ? 1 : 0) + (hasTrait(b, 'kind') ? 1 : 0);
        f.heat = clamp(f.heat + (together ? 0.5 + fiery * 0.4 - calm * 0.4 : -1));
        a.mood = clamp(a.mood - 0.3);
        b.mood = clamp(b.mood - 0.3);
        if (f.heat <= 0) {
          endFeud(w, f);
          news(w, a.home, `${a.name} and ${b.name} seem to have put their quarrel behind them.`);
          continue;
        }
        if (!together) continue;
        if (f.heat >= 85 && rng.chance(0.03)) {
          endFeud(w, f);
          feudTragedy(w, rng, a, b);
        } else if (f.heat >= 55 && rng.chance(0.04)) {
          const loser = rng.chance(0.5) ? a : b;
          tag(loser, 'injured');
          f.heat = clamp(f.heat + 10);
          news(w, a.location, `${a.name} and ${b.name} came to blows. ${loser.name} got the worst of it.`);
        } else if (f.heat >= 30 && rng.chance(0.03)) {
          news(w, a.location, `${a.name} and ${b.name} had a shouting match in the street. People are taking sides.`);
        }
      }
    },
  },
];
