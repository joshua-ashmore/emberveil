import type { Rule } from '../../engine/rules.ts';
import type { Rng } from '../../engine/rng.ts';
import type { Location, NPC, WorldState } from '../../engine/types.ts';
import { clamp, giveRequest, is, kill, living, news, progressRequests, record, residents, tag, untag, valley } from '../../engine/world.ts';
import { townFor } from '../maps/index.ts';
import { makeNpc } from '../names.ts';

export const leaderOf = (w: WorldState): NPC | undefined =>
  typeof w.flags.leader === 'string' ? w.npcs[w.flags.leader as string] : undefined;

/** The Hollow falls: outlaws scatter home, the chief's gone, anyone who asked you to fight is satisfied. */
export function breakHollow(w: WorldState): string[] {
  w.threats.bandits = 0;
  w.flags.campBroken = w.day;
  delete w.flags.leader;
  for (const n of living(w).filter((x) => is(x, 'bandit'))) {
    untag(n, 'bandit');
    untag(n, 'leader');
    n.location = w.locations[n.home] ? n.home : 'millbrook';
    if (w.locations[n.home]) tag(n, 'returned');
  }
  progressRequests(w, 'bandits');
  w.flags['deed:hollow'] = true;
  record(w, 'You broke the Hollow, and its people scattered to the winds.');
  news(w, 'hollow', 'The Hollow is broken. Its people have scattered to the winds.');
  return ['The last of the bandits flee into the trees. The Hollow is broken.'];
}

/**
 * What a raid does to a village. `share` is how much of the raid succeeded (1 = all of it; less if
 * someone fought the raiders off). Returns the news line.
 */
export function applyRaid(w: WorldState, rng: Rng, l: Location, share: number, defended: boolean): string {
  const leader = leaderOf(w);
  const who = leader?.alive ? `${leader.name}'s bandits` : 'Bandits';
  l.safety = clamp(l.safety - 8 * share);
  if (share <= 0) {
    w.threats.bandits = clamp(w.threats.bandits - 6);
    return `${who} came for ${l.name} in the night — and were driven off empty-handed.`;
  }
  const before = l.food;
  l.food = clamp(l.food - (w.flags.watch ? rng.int(8, 20) : rng.int(10, 25)) * share);
  l.prosperity = clamp(l.prosperity - 5 * share);
  // The Hollow grows on what it takes: a bare village feeds no one.
  w.flags.raids = Number(w.flags.raids ?? 0) + 1;
  if (w.threats.bandits < 85) w.threats.bandits = clamp(w.threats.bandits + (w.flags.watch ? 1.5 : 3) * share * Math.min(1, (before - l.food) / 10));
  let extra = '';
  const victims = residents(w, l.id).filter((n) => n.role !== 'peddler' && !n.traits.includes('child'));
  if (victims.length && rng.chance(0.3 * share)) {
    const v = rng.pick(victims)!;
    if (rng.chance(0.4)) {
      kill(w, v, `killed in a raid on ${l.name}`);
      extra = ` ${v.name} was killed trying to stop them.`;
    } else {
      tag(v, 'injured');
      extra = ` ${v.name} was badly hurt.`;
    }
  }
  // Sometimes they put a building to the torch. It stays a ruin until the town can rebuild.
  const standing = Object.entries(townFor(w, l.id)?.buildings ?? {}).filter(([pt]) => w.flags[`burned:${l.id}:${pt}`] === undefined);
  if (standing.length && rng.chance(0.35 * share)) {
    const [pt, name] = rng.pick(standing)!;
    w.flags[`burned:${l.id}:${pt}`] = w.day;
    w.flags[`burnedBy:${l.id}:${pt}`] = leader?.alive ? `${leader.name}'s bandits` : 'bandits';
    extra += ` They set ${name} ablaze.`;
    for (const r of residents(w, l.id)) if ((w.homes[r.id] ?? townFor(w, l.id)!.homes[r.id]) === pt) r.mood = clamp(r.mood - 20);
  }
  for (const r of residents(w, l.id)) r.mood = clamp(r.mood - 10 * share);
  return defended
    ? `${who} raided ${l.name} in the night. Some got away with grain before they were driven off.${extra}`
    : `${who} raided ${l.name} in the night, carrying off grain.${extra}`;
}

export const threatRules: Rule[] = [
  {
    id: 'safety-drift',
    scope: 'location',
    when: ({ loc }) => loc!.kind === 'village',
    fire({ w, loc }) {
      const l = loc!;
      let target = 80 - w.threats.bandits * 0.6;
      target -= l.id === 'millbrook' ? w.threats.barrow * 0.3 : w.threats.barrow * 0.1;
      if (l.id === 'millbrook' && !living(w).some((n) => n.role === 'captain')) target -= 15;
      if (w.player.location === l.id) target += 5;
      if (w.flags.watch) target += 10; // the watch on the roads
      l.safety = clamp(l.safety + (target - l.safety) * 0.15);
    },
  },
  {
    id: 'bandit-growth',
    scope: 'world',
    when: ({ w }) => w.threats.bandits > 0,
    fire({ w }) {
      // The Hollow grows while there's plenty to steal; when the valley is bare, men drift away.
      const avgFood = valley(w).reduce((s, v) => s + v.food, 0) / valley(w).length;
      // Growth slows as the camp swells: there are only so many who'll take to the woods.
      const drift = avgFood > 30 ? (0.3 + (leaderOf(w)?.alive ? 0.25 : 0)) * (w.flags.watch ? 1 - w.threats.bandits / 90 : 1) : -0.4;
      w.threats.bandits = clamp(w.threats.bandits + drift);
    },
  },
  {
    id: 'bandit-raid',
    scope: 'location',
    cooldown: 5,
    // Fog and storms give raiders cover.
    // A village with nothing left in its stores isn't worth the ride.
    // Once the valley keeps a watch, raids come less often.
    chance: ({ w, loc }) => clamp(((w.threats.bandits - loc!.safety * (w.flags.watch ? 0.7 : 0.6)) / (w.flags.watch ? 150 : 100)) * (w.weather === 'fog' || w.weather === 'storm' ? 1.5 : 1) * (loc!.food < 15 ? 0.3 : 1), 0, 0.5),
    when: ({ w, loc }) => loc!.kind === 'village' && !loc!.tags.includes('highlands') && w.threats.bandits > 20,
    fire({ w, rng, loc }) {
      const l = loc!;
      // If you're in this town and walking its streets, the raid happens around you instead.
      if (w.flags.liveRaids && w.player.location === l.id) {
        w.flags[`raid:${l.id}`] = clamp(Math.round(w.threats.bandits / 12), 2, 6);
        return;
      }
      news(w, l.id, applyRaid(w, rng, l, 1, false));
    },
  },
  {
    // A camp that has bled the valley dry turns on itself.
    id: 'hollow-overreach',
    scope: 'world',
    cooldown: 20,
    chance: 0.04,
    when: ({ w }) => w.threats.bandits > 50 && valley(w).reduce((s, v) => s + v.food, 0) / valley(w).length < 30,
    fire({ w, rng }) {
      w.threats.bandits = clamp(w.threats.bandits - 25);
      const chief = leaderOf(w);
      if (chief?.alive && rng.chance(0.5)) {
        kill(w, chief, 'knifed by their own men over scraps');
        delete w.flags.leader;
        news(w, 'hollow', `There was nothing left to steal. The Hollow turned on itself, and ${chief.name} is dead.`);
      } else news(w, 'hollow', 'There was nothing left to steal. The Hollow fought over scraps, and many have slipped away.');
    },
  },
  {
    // After enough raids, the villages stop waiting to be robbed: they keep a watch, and send word.
    id: 'valley-watch',
    scope: 'world',
    when: ({ w }) => !w.flags.watch && Number(w.flags.raids ?? 0) >= 12,
    fire({ w }) {
      w.flags.watch = w.day;
      for (const v of valley(w)) news(w, v.id, `After so many raids, the villages of the valley have agreed to keep a watch on the roads, and to ride to each other's aid.`);
      record(w, 'The villages of the valley banded together to keep a watch against the Hollow.');
    },
  },
  {
    // Pushed too far, the valley pushes back: the captain (or the elders) call out every able hand.
    id: 'valley-musters',
    scope: 'world',
    cooldown: 25,
    chance: 0.07,
    when: ({ w }) => w.threats.bandits > (w.flags.watch ? 45 : 60),
    fire({ w, rng }) {
      const captain = living(w).find((n) => n.role === 'captain');
      const leader = captain ?? living(w).find((n) => n.role === 'elder' && w.locations[n.home]?.kind === 'village');
      if (!leader) return;
      w.threats.bandits = clamp(w.threats.bandits - rng.int(15, 25));
      if (rng.chance(0.3)) tag(leader, 'injured');
      news(w, leader.home, `${leader.name} called out every able hand in the valley and drove the outlaws deep into the woods.`);
    },
  },
  {
    // With no one to lay the dead, Millbrook does what it can: stones across the barrow mouth.
    id: 'barrow-sealed-up',
    scope: 'world',
    cooldown: 40,
    chance: 0.05,
    when: ({ w }) => w.threats.barrow >= 80 && !w.flags.barrowCleared && residents(w, 'millbrook').length >= 2,
    fire({ w }) {
      w.threats.barrow = clamp(w.threats.barrow - 20);
      news(w, 'millbrook', 'The men of Millbrook hauled stones across the mouth of the Old Barrow. The nights are quieter, for now.');
    },
  },
  {
    // The priest keeps vigil at the barrow mouth; for a while, the dead sleep.
    id: 'barrow-vigil',
    scope: 'world',
    cooldown: 25,
    chance: 0.05,
    when: ({ w }) => w.threats.barrow > 60 && living(w).some((n) => n.role === 'priest' && n.location === 'millbrook'),
    fire({ w }) {
      const priest = living(w).find((n) => n.role === 'priest' && n.location === 'millbrook')!;
      w.threats.barrow = clamp(w.threats.barrow - 18);
      news(w, 'millbrook', `${priest.name} kept a three-night vigil at the Old Barrow. For now, the dead lie still.`);
    },
  },
  {
    id: 'rebuild',
    scope: 'location',
    when: ({ loc }) => loc!.kind === 'village' && loc!.prosperity > 20,
    fire({ w, loc }) {
      for (const [pt, name] of Object.entries(townFor(w, loc!.id)?.buildings ?? {})) {
        const burned = w.flags[`burned:${loc!.id}:${pt}`];
        if (typeof burned === 'number' && w.day - burned >= 25) {
          delete w.flags[`burned:${loc!.id}:${pt}`];
          loc!.prosperity = clamp(loc!.prosperity - 5);
          news(w, loc!.id, `The folk of ${loc!.name} have rebuilt ${name}.`);
        }
      }
    },
  },
  {
    // When the Hollow gets strong enough, someone takes charge. Preferably someone with a grudge.
    id: 'bandit-leader',
    scope: 'world',
    when: ({ w }) => w.threats.bandits >= 40 && !leaderOf(w)?.alive,
    fire({ w, rng }) {
      const outlaws = living(w).filter((n) => is(n, 'bandit') && n.role !== 'fence').sort((a, b) => a.opinion - b.opinion);
      let chief = outlaws[0];
      if (!chief) {
        // A stranger with a reputation, named so they never share a name with anyone living.
        chief = makeNpc(w, rng, { role: 'outlaw', home: 'hollow', age: rng.int(28, 45), traits: ['proud', 'brave'] });
        chief.name = `Red ${chief.name}`;
        chief.status = ['bandit'];
        chief.opinion = -10;
      }
      tag(chief, 'leader');
      w.flags.leader = chief.id;
      const origin = chief.home !== 'hollow' ? `, once of ${w.locations[chief.home].name}` : '';
      news(w, 'hollow', `The Hollow has a new chief: ${chief.name}${origin}. The raids will get worse.`);
    },
  },
  {
    id: 'captain-asks',
    scope: 'npc',
    cooldown: 15,
    when: ({ w, npc }) => npc!.role === 'captain' && !npc!.request && w.threats.bandits >= 30,
    fire({ w, npc }) {
      giveRequest(w, npc!, 'bandits', 10);
    },
  },
  {
    id: 'barrow-stirs',
    scope: 'world',
    when: ({ w }) => !w.flags.barrowCleared,
    fire({ w }) {
      // The dead stir slowly, and more slowly the more restless they already are — it takes
      // events (violence, neglect of the priest's warnings) to push the Barrow to its worst.
      w.threats.barrow = clamp(w.threats.barrow + 0.35 * (1 - w.threats.barrow / 110));
    },
  },
  {
    id: 'priest-asks',
    scope: 'npc',
    cooldown: 25,
    when: ({ w, npc }) => npc!.role === 'priest' && !npc!.request && !w.flags.barrowCleared && w.threats.barrow >= 25,
    fire({ w, npc }) {
      giveRequest(w, npc!, 'barrow', 10);
    },
  },
  {
    id: 'barrow-horror',
    scope: 'world',
    cooldown: 8,
    chance: 0.06,
    when: ({ w }) => w.threats.barrow >= 75,
    fire({ w, rng }) {
      const mb = w.locations.millbrook;
      const rs = residents(w, 'millbrook');
      if (rs.length && rng.chance(0.4)) {
        const v = rng.pick(rs)!;
        kill(w, v, 'found cold and grey, eyes open');
        news(w, 'millbrook', `${v.name} was found dead at dawn, cold and grey, eyes open. Millbrook bars its doors.`);
      } else {
        news(w, 'millbrook', `Something walked the streets of Millbrook last night. Nobody will say what they saw.`);
      }
      mb.safety = clamp(mb.safety - 10);
    },
  },
];
