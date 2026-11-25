// Request kinds: what NPCs can ask of the player, and what happens either way.

import type { RequestDef } from '../engine/rules.ts';
import type { WorldState } from '../engine/types.ts';
import { clamp, is, kill, living, news, remember, residents, romanceOf, tag, untag } from '../engine/world.ts';

const pay = (w: WorldState, amount: number) => {
  w.player.gold += amount;
  return `(You receive ${amount} gold.)`;
};

export const requests: Record<string, RequestDef> = {
  wolves: {
    title: 'Wolves at the flock',
    goal: 1,
    describe: () => `"Wolves have been at my flock every night. Thin the pack in the Whisperwood or I'll have nothing left."`,
    onComplete({ w, npc }) {
      remember(w, npc, { weight: 20, text: `you drove off the wolves that were taking ${npc.name}'s flock`, id: `wolves:${npc.id}:${w.day}` });
      npc.mood = clamp(npc.mood + 20);
      news(w, npc.home, `The wolves troubling ${npc.name}'s flock have been driven off.`);
      return [`${npc.name} grips your hand. "Not a howl last night. Here — it's not much, but it's honest."`, pay(w, 10)];
    },
    onExpire({ w, npc }) {
      const home = w.locations[npc.home];
      home.production -= 2;
      w.flags[`flockLost:${home.id}`] = w.day;
      w.flags[`flocksLost:${home.id}`] = Number(w.flags[`flocksLost:${home.id}`] ?? 0) + 1;
      npc.mood = clamp(npc.mood - 30);
      const text = `you left ${npc.name}'s flock to the wolves`;
      remember(w, npc, { weight: -15, text, id: `wolvesFail:${npc.id}:${w.day}` });
      news(w, home.id, `Wolves slaughtered ${npc.name}'s flock. ${home.name} will eat thinner this year.`);
    },
  },

  herbs: {
    title: 'Fever',
    goal: 1,
    describe: (w, npc, req) => {
      const t = w.npcs[req.target!];
      return t.id === npc.id
        ? `"This fever's getting worse. If you find feverwort in the Whisperwood... please."`
        : `"${t.name} is burning with fever. I need feverwort from the Whisperwood — I've none left."`;
    },
    onComplete({ w, npc }, req) {
      const t = w.npcs[req.target!];
      untag(t, 'sick');
      remember(w, t, { weight: 25, text: `you brought the herbs that broke ${t.name}'s fever`, id: `cured:${t.id}:${w.day}` });
      if (t.id !== npc.id) remember(w, npc, { weight: 12, text: `you brought feverwort when ${t.name} lay sick`, id: `cured:${t.id}:${w.day}` });
      news(w, t.home, `${t.name}'s fever has broken.`);
      w.flags['stat:cured'] = ((w.flags['stat:cured'] as number) ?? 0) + 1;
      return [`${npc.name} brews the feverwort at once. By evening, ${t.name}'s fever has broken.`];
    },
    onExpire({ w, npc }, req) {
      const t = w.npcs[req.target!];
      if (t?.alive && is(t, 'sick')) {
        remember(w, npc, { weight: -8, text: `you never brought herbs while ${t.name} lay sick`, id: `herbsFail:${t.id}:${w.day}` });
      }
    },
  },

  food: {
    title: 'Empty stores',
    goal: 5,
    accepts: 'food',
    describe: (w, npc, req) =>
      `"Our stores are nearly bare. Anything you can spare would feed the children." (${req.progress}/5 food brought)`,
    onComplete({ w, npc }) {
      const place = w.locations[npc.home].name;
      const text = `you brought food to ${place} in the hungry days`;
      const id = `fed:${npc.home}:${w.day}`;
      remember(w, npc, { weight: 20, text, id });
      for (const r of residents(w, npc.home)) if (r !== npc) remember(w, r, { weight: 8, text, id, source: npc.id });
      news(w, npc.home, `A traveller brought food to ${place} when the stores ran low.`);
      w.player.herbs += 1;
      return [`${npc.name} bows their head. "We won't forget this." They press a sprig of dried feverwort into your hand. (+1 herbs)`];
    },
    onExpire({ w, npc }) {
      if (w.locations[npc.home].food < 30) {
        remember(w, npc, { weight: -10, text: `you left ${w.locations[npc.home].name} to go hungry`, id: `hunger:${npc.home}:${w.day}` });
      }
    },
  },

  bandits: {
    title: 'The Hollow',
    goal: 1,
    describe: () =>
      `"The Hollow's grown bold. My men can hold the walls, but someone has to take the fight to them. Bloody their noses."`,
    onComplete({ w, npc }) {
      remember(w, npc, { weight: 25, text: `you took the fight to the Hollow when ${npc.name} asked`, id: `bandits:${w.day}` });
      return [`${npc.name} nods slowly. "That'll make them think twice. The town owes you."`, pay(w, 25)];
    },
    onExpire({ w, rng, npc }) {
      // Hale goes himself.
      const b = w.threats.bandits;
      if (b > 40 && rng.chance(0.5)) {
        kill(w, npc, 'fell leading a sortie against the Hollow');
        news(w, npc.home, `${npc.name} led the guard against the Hollow and did not come back.`);
        for (const r of residents(w, npc.home)) {
          remember(w, r, { weight: -6, text: `you weren't there when ${npc.name} rode against the Hollow`, id: `sortie:${w.day}`, source: 'marta' });
        }
      } else {
        w.threats.bandits = clamp(b - 10);
        tag(npc, 'injured');
        remember(w, npc, { weight: -15, text: `you left ${npc.name} to fight the Hollow alone`, id: `sortie:${w.day}` });
        news(w, npc.home, `${npc.name} led a bloody sortie against the Hollow, and came back wounded.`);
      }
    },
  },

  barrow: {
    title: 'The Old Barrow',
    goal: 1,
    describe: () =>
      `"Something stirs in the Old Barrow. The dead don't rest easy there anymore. Go down, and put it to sleep."`,
    onComplete({ w, npc }) {
      remember(w, npc, { weight: 25, text: `you went down into the Old Barrow and quieted the dead`, id: 'barrowCleared' });
      for (const n of living(w)) if (n !== npc && n.home === npc.home) remember(w, n, { weight: 6, text: `you quieted the Old Barrow`, id: 'barrowCleared', source: npc.id });
      return [`${npc.name} makes a sign over you. "The bells will ring for this."`, pay(w, 20)];
    },
    onExpire({ w, npc }) {
      w.threats.barrow = clamp(w.threats.barrow + 5);
      remember(w, npc, { weight: -10, text: `you ignored the Old Barrow when ${npc.name} begged you`, id: `barrowFail:${w.day}` });
      news(w, npc.home, `Graves in the Millbrook churchyard were found open this morning.`);
    },
  },

  deliver: {
    title: 'A parcel',
    goal: 1,
    describe: (w, npc, req) => {
      const t = w.npcs[req.target!];
      return `"Would you carry this to ${t.name} in ${w.locations[t.home]?.name ?? 'the next village'}? By hand, mind — I don't trust the carters." [promise, and they'll give you the parcel]`;
    },
    onComplete({ w, npc }, req) {
      const t = w.npcs[req.target!];
      remember(w, npc, { weight: 14, text: `you carried ${npc.name}'s parcel to ${t.name}`, id: `parcel:${npc.id}:${req.issued}` });
      w.player.gold += 8;
      return [`${npc.name} beams. "${t.name} got it? Bless you." (+8 gold)`];
    },
    onExpire({ w }, req) {
      delete w.player.goods[`parcel:${req.target}`];
    },
  },

  heirloom: {
    title: 'A lost heirloom',
    goal: 1,
    describe: () => `"I lost my mother's ring in the Whisperwood, gathering kindling. It's all I had of her. If you're passing through… keep an eye out."`,
    onComplete({ w, npc }) {
      delete w.player.goods[`heirloom:${npc.id}`];
      delete w.flags[`heirloom:${npc.id}`];
      remember(w, npc, { weight: 22, text: `you found ${npc.name}'s mother's ring in the Whisperwood`, id: `heirloom:${npc.id}:${w.day}` });
      return [`${npc.name} turns the ring over and over, and for a while can't speak.`];
    },
    onExpire({ w, npc }) {
      delete w.flags[`heirloom:${npc.id}`];
    },
  },

  pelts: {
    title: 'Wolf pelts',
    goal: 3,
    describe: (w, npc, req) => `"Winter's coming, and the little ones need warm things. Bring me wolf pelts — three should do." (${req.progress}/3)`,
    onComplete({ w, npc }) {
      remember(w, npc, { weight: 12, text: `you brought ${npc.name} wolf pelts against the winter`, id: `pelts:${npc.id}:${w.day}` });
      w.player.gold += 15;
      return [`${npc.name} runs a hand through the fur. "These'll keep us warm." (+15 gold)`];
    },
    onExpire() {},
  },

  wedding: {
    title: 'A wedding feast',
    goal: 4,
    accepts: 'food',
    describe: (w, npc, req) => {
      const r = romanceOf(w, npc);
      return `"${w.npcs[req.target!].name} and I are to be married${r?.weddingDay ? ` on day ${r.weddingDay}` : ''}! But the table's looking bare. Could you bring something for the feast?" (${req.progress}/4 food)`;
    },
    onComplete({ w, npc }, req) {
      const p = w.npcs[req.target!];
      const r = romanceOf(w, npc);
      if (r) r.feast = true;
      const text = `you filled the table for ${npc.name} and ${p.name}'s wedding feast`;
      remember(w, npc, { weight: 15, text, id: `feast:${npc.id}` });
      remember(w, p, { weight: 15, text, id: `feast:${npc.id}` });
      return [`${npc.name} laughs and throws their arms around you. "Now it's a proper feast! You'll come, won't you?${r?.weddingDay ? ` Day ${r.weddingDay}!` : ''}"`];
    },
    onExpire() {
      // No penalty — just a thinner feast.
    },
  },
};
