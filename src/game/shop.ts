// What a market stall, forge or inn offers right now. Prices and stock come from the simulation:
// food gets dear as stores run low, the forge is shut if the smith is gone, a friendly smith gives a discount.

import { rankIn } from './careers.ts';
import { itemStats, makeItem } from '../content/items.ts';
import { Rng } from '../engine/rng.ts';
import { living } from '../engine/world.ts';
import { foodPriceAt, priceAt, standing } from './standing.ts';
import { lawOf } from './crime.ts';
import { buyFromSmith, gain, oreFlowing, sell, smithStock } from './gear.ts';
import type { ShopKind } from './conversation.ts';
import type { Game } from './game.ts';

export interface ShopItem {
  label: string;
  detail: string;
  price: number;
  command?: string; // a text command…
  act?: (g: Game) => void; // …or something to do directly
  enabled: boolean;
  why?: string; // why it's unavailable
  tile?: number; // icon from the 1-bit pack
  verb?: string; // 'Buy' (default) or 'Sell'
}

export interface Shop {
  kind: ShopKind;
  title: string;
  blurb: string;
  items: ShopItem[];
  sells?: ShopItem[]; // things of yours they'll buy
}

export function openShop(g: Game, kind: ShopKind): Shop | undefined {
  const w = g.w;
  const p = w.player;
  const loc = g.here;
  const here = living(w).filter((n) => n.location === loc.id);
  const hour = Math.floor(w.minute / 60);
  const fine = p.bounty?.[loc.id] ?? 0;
  if (fine > 0) {
    return { kind, title: 'Not for you', blurb: `"I don't serve criminals. Square your ${fine}-gold fine with ${lawOf(g, loc.id)?.name ?? 'the law'} first."`, items: [] };
  }

  if (kind === 'market') {
    if (!loc.tags.includes('market')) return undefined;
    const price = foodPriceAt(w, loc);
    const pot = priceAt(w, loc.id, 12);
    const item = (n: number): ShopItem => {
      const why = loc.food < n + 5 ? 'Not enough to spare' : p.gold < price * n ? 'Not enough gold' : undefined;
      return { label: `Food ×${n}`, detail: `${price}g each`, price: price * n, command: `buy food ${n}`, enabled: !why, why };
    };
    const stores = loc.food > 70 ? 'plentiful' : loc.food > 45 ? 'adequate' : loc.food > 25 ? 'thin' : 'nearly empty';
    const draught: ShopItem = {
      label: 'Healing draught', detail: 'heals 15', price: pot, tile: 578, enabled: p.gold >= pot, why: p.gold >= pot ? undefined : 'Not enough gold',
      act: (g) => {
        g.w.player.gold -= pot;
        gain(g, makeItem(g.w, new Rng(g.w), 1, 'potion'), 'You buy');
      },
    };
    return {
      kind,
      title: `${loc.name} market`,
      blurb: `The stores are ${stores}. Food is ${price}g — prices climb as the stores fall.${standing(w, loc.id).why ? ` (${cap(standing(w, loc.id).why!)}.)` : ''}`,
      items: [item(1), item(5), draught, {
        label: 'Torches ×3', detail: 'four hours\' light each — T to light one', price: 5, enabled: p.gold >= 5, why: p.gold >= 5 ? undefined : 'Not enough gold',
        act: (g) => {
          g.w.player.gold -= 5;
          g.w.player.goods.torch = (g.w.player.goods.torch ?? 0) + 3;
          if (g.mapMode) g.getScene()?.gestureNow('stow');
          g.say(`You buy three torches. (${g.w.player.goods.torch} in your pack.)`);
        },
      }],
    };
  }

  if (kind === 'smithy') {
    const smith = here.find((n) => n.role === 'smith');
    if (!smith || hour < 7 || hour >= 19 || w.flags[`burned:${loc.id}:g`] !== undefined) return undefined;
    const rank = rankIn(w, 'smithy', loc.id);
    const discount = smith.opinion >= 30 || rank >= 1;
    const cut = (rank >= 3 ? 0.5 : discount ? 0.75 : 1) * (w.flags[`fooled:${smith.id}`] === w.day ? 0.85 : 1);
    const items: ShopItem[] = smithStock(w).map((it) => {
      const price = Math.round(it.value * 1.6 * cut * (w.flags.oreDeal === 'highmoor' ? 1.15 : 1));
      const why = p.gold < price ? 'Not enough gold' : undefined;
      return { label: it.name, detail: itemStats(it), price, tile: it.tile, enabled: !why, why, act: (g) => buyFromSmith(g, it.id, price) };
    });
    const sells: ShopItem[] = p.bag
      .filter((it) => it.kind !== 'potion')
      .map((it) => ({ label: it.name, detail: itemStats(it), price: Math.max(1, Math.floor(it.value / 2)), tile: it.tile, enabled: true, verb: 'Sell', act: (g: Game) => sell(g, it.id) }));
    return {
      kind,
      title: `${smith.name}'s forge`,
      blurb: `${discount ? `${smith.name} likes you, and knocks a quarter off.` : `${smith.name} wipes their hands on a leather apron.`} New stock comes in each week.${oreFlowing(w) ? ' "Good Highmoor iron this week — the carts are getting over the pass."' : w.locations.highmoor ? ' "No iron from Highmoor while the brigands hold the pass. Clear the road and I\'ll forge you something worth having."' : ''}`,
      items: items.length ? items : [{ label: 'Nothing on the rack', detail: 'Come back next week', price: 0, enabled: false, why: 'Sold out' }],
      sells,
    };
  }

  if (kind === 'fence') {
    const fence = here.find((n) => n.role === 'fence');
    if (!fence) return undefined;
    const buy = (label: string, detail: string, price: number, tile: number, act: (g: Game) => void): ShopItem => ({
      label, detail, price, tile, enabled: p.gold >= price, why: p.gold >= price ? undefined : 'Not enough gold', act: (g) => ((g.w.player.gold -= price), act(g)),
    });
    return {
      kind,
      title: `${fence.name}'s blanket`,
      blurb: `"No questions. I pay better than any smith, and I sell what smiths won't."`,
      items: [
        buy('Lockpicks ×3', 'for doors and strongboxes', 10, 1013, (g) => (g.w.player.goods.lockpick = (g.w.player.goods.lockpick ?? 0) + 3)),
        buy('Healing draught', 'heals 15', 14, 578, (g) => gain(g, makeItem(g.w, new Rng(g.w), 1, 'potion'), 'You buy')),
        buy('Something shiny', 'a trinket, no questions', 25, 337, (g) => gain(g, makeItem(g.w, new Rng(g.w), 3, 'trinket'), 'You buy')),
      ],
      sells: p.bag.map((it) => ({ label: it.name, detail: itemStats(it), price: Math.max(1, Math.floor(it.value * 0.7)), tile: it.tile, enabled: true, verb: 'Sell', act: (g: Game) => {
        g.w.player.bag = g.w.player.bag.filter((x) => x !== it);
        g.w.player.gold += Math.max(1, Math.floor(it.value * 0.7));
        g.say(`${fence.name} pockets it without a word. (+${Math.max(1, Math.floor(it.value * 0.7))} gold)`);
      } })),
    };
  }

  const keeper = here.find((n) => n.role === 'innkeeper');
  if (!keeper || !loc.tags.includes('inn')) return undefined;
  return {
    kind,
    title: 'The inn',
    blurb: `${keeper.name} has a room upstairs. You'll wake at dawn, fully rested.`,
    items: [keeper.opinion >= 50 || rankIn(w, 'inn', loc.id) >= 2
      ? { label: 'A bed for the night', detail: 'On the house, for you', price: 0, command: 'rest', enabled: true }
      : { label: 'A bed for the night', detail: 'Full rest', price: priceAt(w, loc.id, 3), command: 'rest', enabled: p.gold >= priceAt(w, loc.id, 3), why: p.gold >= priceAt(w, loc.id, 3) ? undefined : 'Not enough gold' }],
  };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
