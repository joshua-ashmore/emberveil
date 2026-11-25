import type { Rule } from '../../engine/rules.ts';
import { clamp, giveRequest, hasTrait, is, knownNews, learn, npcsAt, news, remember, startFeud, tag, untag, villages } from '../../engine/world.ts';

const ANCHORED_ROLES = ['elder', 'captain', 'healer', 'priest', 'peddler'];

export const socialRules: Rule[] = [
  {
    // Kindness comes back: someone who thinks the world of you presses something into your hands.
    id: 'gift',
    scope: 'npc',
    cooldown: 12,
    chance: 0.2,
    when: ({ w, npc }) => {
      const n = npc!;
      return n.opinion >= 55 && n.location === w.player.location && w.locations[n.location]?.kind === 'village' && !is(n, 'bandit') && !hasTrait(n, 'child') && !(w.player.bounty?.[n.location] ?? 0);
    },
    fire({ w, rng, npc }) {
      const n = npc!;
      const p = w.player;
      const gifts: Array<[string, () => void]> = [
        [`${n.name} pressed a loaf and a wedge of cheese into your hands. "For the road."`, () => (p.food += 2)],
        [`${n.name} slipped you a few coins. "You've done more for us than you know."`, () => (p.gold += rng.int(3, 8))],
      ];
      if (n.role === 'healer') gifts.push([`${n.name} gave you a bundle of dried feverwort. "Just in case."`, () => (p.herbs += 1)]);
      if (n.role === 'smith') gifts.push([`${n.name} sharpened your blade for nothing, and wouldn't hear a word about it.`, () => (p.gold += 4)]);
      if (n.role === 'innkeeper') gifts.push([`${n.name} sent over a hot supper, on the house.`, () => (p.hp = Math.min(p.maxHp, p.hp + 10))]);
      const [text, give] = rng.pick(gifts)!;
      give();
      news(w, n.location, text);
    },
  },
  {
    // Word of mouth: each day, people tell someone nearby (a friend, by preference) a thing or two they've heard.
    id: 'rumours',
    scope: 'npc',
    chance: ({ npc }) => (hasTrait(npc!, 'gossip') || hasTrait(npc!, 'traveller') ? 0.9 : 0.45),
    fire({ w, rng, npc }) {
      const a = npc!;
      const others = npcsAt(w, a.location).filter((o) => o !== a && is(o, 'bandit') === is(a, 'bandit'));
      if (!others.length) return;
      const b = others.sort((x, y) => (a.bonds[y.id] ?? 0) - (a.bonds[x.id] ?? 0) + rng.int(-20, 20))[0];
      const fresh = knownNews(w, a).filter((x) => !(b.knows ?? []).includes(x.id!));
      for (const item of fresh.slice(0, hasTrait(a, 'gossip') ? 3 : 1)) learn(b, item.id!);
    },
  },
  {
    // Reputation travels. NPCs who share a location swap stories about the player.
    id: 'gossip',
    scope: 'npc',
    chance: ({ npc }) => (hasTrait(npc!, 'gossip') ? 0.6 : 0.25),
    fire({ w, rng, npc }) {
      const speaker = npc!;
      const listener = rng.pick(npcsAt(w, speaker.location).filter((n) => n !== speaker));
      if (!listener) return;
      const story = rng.pick(
        speaker.memories.filter((m) => Math.abs(m.weight) >= 8 && !listener.memories.some((x) => x.id === m.id)),
      );
      if (!story) return;
      const trust = (listener.bonds[speaker.id] ?? 20) / 100;
      remember(w, listener, {
        weight: Math.round(story.weight * (0.3 + trust * 0.4)),
        text: story.text,
        id: story.id,
        source: story.source ?? speaker.id,
      });
    },
  },
  {
    id: 'famine-request',
    scope: 'npc',
    cooldown: 12,
    when: ({ w, npc }) => npc!.role === 'elder' && !npc!.request && w.locations[npc!.home].food < 25,
    fire({ w, npc }) {
      giveRequest(w, npc!, 'food', 6);
    },
  },
  {
    // Hunger drives people out. Who they become depends on how they feel about the world — and you.
    id: 'famine-leave',
    scope: 'npc',
    chance: ({ npc }) => (hasTrait(npc!, 'desperate') ? 0.08 : 0.02),
    when: ({ w, npc }) => {
      const n = npc!;
      return (
        !ANCHORED_ROLES.includes(n.role) && !hasTrait(n, 'child') && n.location === n.home && !is(n, 'bandit') && w.locations[n.home]?.food < 15
      );
    },
    fire({ w, rng, npc }) {
      const n = npc!;
      const home = w.locations[n.home];
      const bitter = n.opinion < -10 || hasTrait(n, 'desperate');
      const sp = n.spouse ? w.npcs[n.spouse] : undefined;
      const spouse = sp?.alive && sp.location === n.home && !ANCHORED_ROLES.includes(sp.role) ? sp : undefined;
      for (const [id, bond] of Object.entries(n.bonds)) {
        const o = w.npcs[id];
        if (o?.alive && bond >= 30) o.mood = clamp(o.mood - 15);
      }
      if (bitter && rng.chance(0.7)) {
        tag(n, 'bandit');
        n.location = 'hollow';
        w.threats.bandits = clamp(Math.max(w.threats.bandits, 5) + 6);
        news(w, home.id, `Hunger drove ${n.name} out of ${home.name}. Folk say they've taken up with the Hollow.`);
        if (spouse) {
          if (hasTrait(spouse, 'desperate') || (spouse.bonds[n.id] ?? 0) >= 70) {
            tag(spouse, 'bandit');
            spouse.location = 'hollow';
            news(w, home.id, `${spouse.name} went with them.`);
          } else {
            spouse.mood = clamp(spouse.mood - 30);
            startFeud(w, spouse, n, 'being left behind for the Hollow', 40);
            news(w, home.id, `${spouse.name} refused to follow, and has not forgiven being left.`);
          }
        }
      } else {
        const elsewhere = villages(w).find((v) => v.id !== home.id && v.food > home.food);
        if (!elsewhere) return;
        tag(n, 'displaced');
        n.location = elsewhere.id;
        if (spouse) {
          tag(spouse, 'displaced');
          spouse.location = elsewhere.id;
        }
        news(w, home.id, `${n.name}${spouse ? ` and ${spouse.name} have` : ' has'} left hungry ${home.name} to look for bread in ${elsewhere.name}.`);
      }
    },
  },
  {
    id: 'return-home',
    scope: 'npc',
    chance: 0.1,
    when: ({ w, npc }) => is(npc!, 'displaced') && w.locations[npc!.home].food > 45,
    fire({ w, npc }) {
      const n = npc!;
      untag(n, 'displaced');
      n.location = n.home;
      news(w, n.home, `${n.name} has come home to ${w.locations[n.home].name}.`);
    },
  },
  {
    id: 'bandit-defect',
    scope: 'npc',
    // Someone who believes in you, or a camp gone quiet, brings them home quickly; a full larder at
    // home tempts them back more slowly.
    chance: ({ w, npc }) => (npc!.opinion >= 25 || w.threats.bandits < 15 ? 0.04 : 0.012),
    when: ({ w, npc }) => {
      const n = npc!;
      if (!is(n, 'bandit') || is(n, 'leader') || n.home === 'hollow' || n.role === 'fence') return false;
      const home = w.locations[n.home];
      return n.opinion >= 25 || w.threats.bandits < 15 || (home?.kind === 'village' && home.food > 50 && home.safety > 35);
    },
    fire({ w, npc }) {
      const n = npc!;
      untag(n, 'bandit');
      tag(n, 'returned');
      n.location = n.home;
      w.threats.bandits = clamp(w.threats.bandits - 4);
      news(w, n.home, `${n.name} slipped away from the Hollow and came back to ${w.locations[n.home].name}, shamefaced.`);
    },
  },
  {
    id: 'errands',
    scope: 'npc',
    cooldown: 30,
    chance: 0.015,
    when: ({ w, npc }) => {
      const n = npc!;
      return !n.request && !hasTrait(n, 'child') && !is(n, 'bandit') && n.location === n.home && w.locations[n.home]?.kind === 'village';
    },
    fire({ w, rng, npc }) {
      const n = npc!;
      const far = Object.values(w.npcs).filter((o) => o.alive && !is(o, 'bandit') && o.home !== n.home && w.locations[o.home]?.kind === 'village');
      const options: string[] = [];
      if (far.length) options.push('deliver', 'deliver');
      if (['ashford', 'thornwick'].includes(n.home)) options.push('heirloom');
      if (['hunter', 'farmer', 'innkeeper', 'weaver', 'elder'].includes(n.role)) options.push('pelts');
      const kind = rng.pick(options);
      if (!kind) return;
      if (kind === 'deliver') {
        const friend = far.sort((a, b) => (n.bonds[b.id] ?? 0) - (n.bonds[a.id] ?? 0))[0];
        giveRequest(w, n, 'deliver', 10, (n.bonds[friend.id] ?? 0) > 10 ? friend.id : rng.pick(far)!.id);
      } else if (kind === 'heirloom') {
        giveRequest(w, n, 'heirloom', 12);
        w.flags[`heirloom:${n.id}`] = true;
      } else giveRequest(w, n, 'pelts', 14);
    },
  },
  {
    id: 'wolves',
    scope: 'npc',
    cooldown: 35,
    chance: 0.04,
    when: ({ npc }) => npc!.role === 'farmer' && !npc!.request && npc!.location === npc!.home,
    fire({ w, npc }) {
      giveRequest(w, npc!, 'wolves', 6);
    },
  },
];
