// The developer panel (press ` — the backquote key). Jump to any part of the game in seconds: pick a
// seed, skip time, set the threats, give yourself gear, teleport, start a raid tonight, reveal the map.
// It changes the world directly; it isn't part of play.

import { makeItem } from '../content/items.ts';
import { SHARDS } from '../content/rules/veil.ts';
import { Rng } from '../engine/rng.ts';
import { kill, living } from '../engine/world.ts';
import { h } from './dom.ts';
import { closeModal, openModal } from './modal.ts';
import type { Ctx } from './panels.ts';

export function showDev(ctx: Ctx) {
  const g = ctx.game();
  const w = g.w;
  const p = w.player;
  const did = (what: string, fn: () => void) => () => {
    fn();
    ctx.log([`[dev] ${what}`], 'cmd');
    ctx.after();
    showDev(ctx);
  };
  const btn = (label: string, fn: () => void) => h('button', { class: 'act', 'data-choice': true, onclick: fn }, label);
  const row = (title: string, ...kids: HTMLElement[]) => h('div', { class: 'dev-row' }, h('span', { class: 'dev-label', text: title }), h('span', { class: 'dev-btns' }, ...kids));
  const num = (label: string, value: number, set: (v: number) => void) => {
    const input = h('input', { type: 'number', value: String(Math.round(value)), class: 'dev-num', 'aria-label': label }) as HTMLInputElement;
    return h('label', { class: 'dev-field' }, `${label} `, input, btn('Set', did(`${label} = ${input.value}`, () => set(Number(input.value)))));
  };
  const seedIn = h('input', { type: 'number', value: String(w.seed), class: 'dev-num', 'aria-label': 'Seed' }) as HTMLInputElement;

  openModal(
    [
      h('h2', { text: 'Developer panel' }),
      h('p', { class: 'p-sub', text: `Seed ${w.seed} · day ${w.day} ${g.clock} · ${g.here.name} · veil ${Math.round(w.threats.veil ?? 0)} · bandits ${Math.round(w.threats.bandits)} · barrow ${Math.round(w.threats.barrow)}` }),
      row('World', h('label', { class: 'dev-field' }, 'Seed ', seedIn), btn('New world', () => (closeModal(), ctx.command(`new ${seedIn.value}`)))),
      row('Time', btn('+1 hour', did('+1 hour', () => g.tick(60))), btn('+6 hours', did('+6 hours', () => g.tick(360))), btn('+1 day', did('+1 day', () => g.advance(1))), btn('+7 days', did('+7 days', () => g.advance(7))), btn('+28 days', did('+28 days', () => g.advance(28)))),
      row('Threats', num('veil', w.threats.veil ?? 0, (v) => (w.threats.veil = v)), num('bandits', w.threats.bandits, (v) => (w.threats.bandits = v)), num('barrow', w.threats.barrow, (v) => (w.threats.barrow = v))),
      row(
        'You',
        btn('Full health', did('healed', () => (p.hp = p.maxHp))),
        btn(w.flags.devGod ? 'God mode: on' : 'God mode: off', did('god mode toggled', () => {
          w.flags.devGod = !w.flags.devGod;
          if (w.flags.devGod) (p.maxHp += 900, p.hp += 900, p.attack += 30);
          else (p.maxHp -= 900, p.hp = Math.min(p.hp, p.maxHp), p.attack -= 30);
        })),
        btn('+100 gold', did('+100 gold', () => (p.gold += 100))),
        btn('Gear (tier 3)', did('gear', () => p.bag.push(makeItem(w, new Rng(w), 3, 'weapon'), makeItem(w, new Rng(w), 3, 'armor')))),
        btn('Gear (tier 5)', did('gear', () => p.bag.push(makeItem(w, new Rng(w), 5, 'weapon'), makeItem(w, new Rng(w), 5, 'armor')))),
        btn('+3 potions', did('potions', () => p.bag.push(...[1, 2, 3].map(() => makeItem(w, new Rng(w), 3, 'potion'))))),
        btn('+5 lockpicks', did('lockpicks', () => (p.goods.lockpick = (p.goods.lockpick ?? 0) + 5))),
        btn('All shards', did('shards', () => SHARDS.forEach((s) => (p.goods[s] = 1)))),
      ),
      row(
        'Go to',
        ...Object.values(w.locations).map((l) =>
          btn(l.name.replace(/^the /, ''), did(`teleported to ${l.name}`, () => {
            p.location = l.id;
            delete p.pos;
          })),
        ),
      ),
      row(
        'Events',
        btn('Raid here tonight', did('raid queued', () => {
          w.flags[`raid:${p.location}`] = 4;
          w.flags[`raidKind:${p.location}`] = 'bandits';
          w.minute = 23 * 60;
        })),
        btn('Wights here tonight', did('wights queued', () => {
          w.flags[`raid:${p.location}`] = 3;
          w.flags[`raidKind:${p.location}`] = 'wights';
          w.minute = 23 * 60;
        })),
        btn('A death here', did('someone died', () => {
          const v = living(w).find((n) => n.location === p.location && !n.status.includes('companion'));
          if (v) kill(w, v, 'struck down by the developer');
        })),
        btn('Reveal map', did('map revealed', () => {
          const s = g.getScene();
          if (s) s.seen.fill(1);
        })),
      ),
      h('div', { class: 'p-actions' }, h('button', { class: 'act', onclick: closeModal }, 'Close')),
    ],
    { label: 'Developer panel', onKey: (e) => e.key === '`' && (closeModal(), true) },
  );
}
