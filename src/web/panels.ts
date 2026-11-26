// The panels that open over the map: conversations, shops, the journal, your bag, the world map,
// help, and the "while time passed" summary. Each reads the world fresh every time it draws.

import { threadLine } from '../game/bonds.ts';
import type { NewsItem, NPC } from '../engine/types.ts';
import { feudsOf, otherSide, partnerIn, reputation, romanceOf, villages } from '../engine/world.ts';
import { choose, feelingWord, startConversation } from '../game/conversation.ts';
import type { Conversation, ShopKind } from '../game/conversation.ts';
import type { Game } from '../game/game.ts';
import { drink, equip, unequip } from '../game/gear.ts';
import { openShop } from '../game/shop.ts';
import { burnTarget } from '../game/scene/fire.ts';
import { itemStats } from '../content/items.ts';
import { chronicleText, writeChronicle } from '../content/chronicle.ts';
import { SHARDS, veilWords } from '../content/rules/veil.ts';
import { icon } from './icons.ts';
import { portraitOf } from './art/figures.ts';
import { RANKS, describeContract } from '../game/guild.ts';
import { ACTIONS, SKILLS, TEACHERS, knows, levelOf, nextAt, progressOf } from '../game/skills.ts';
import type { Action, Skill } from '../game/skills.ts';
import type { ShopItem } from '../game/shop.ts';
import { bar, h, s } from './dom.ts';
import { closeModal, openModal } from './modal.ts';

export interface Ctx {
  game(): Game;
  log(lines: string[], kind?: string): void;
  /** Redraw, save, and show anything that's now due (a daily summary, a hint). */
  after(): void;
  command(text: string): void;
}

const initial = (n: NPC) => n.name.split(' ').pop()![0].toUpperCase();
const lineClass = (l: string) => (l.startsWith('✦') ? 'note' : l.startsWith('"') ? 'speech' : l.startsWith('(') ? 'aside' : '');
const lines = (ls: string[]) => h('div', { class: 'p-lines' }, ...ls.filter((l) => l.trim()).map((l) => h('p', { class: lineClass(l), text: l.replace(/^\s+‣ /, '') })));
const closeButton = (label = 'Close') => h('button', { class: 'act', onclick: closeModal }, label);
/** Number keys pick the n-th enabled button marked data-choice. */
const numberKeys = (e: KeyboardEvent) => {
  const n = parseInt(e.key, 10);
  if (!n) return false;
  const btn = document.querySelectorAll<HTMLButtonElement>('#panel [data-choice]')[n - 1];
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
};

// ---------- Conversation ----------

/** Their face: a portrait in the pictures look, their letter in the ink look. */
function face(ctx: Ctx, n: NPC): HTMLElement {
  if (document.documentElement.dataset.look === 'glyphs') return h('span', { class: 'p-glyph', text: initial(n) });
  const c = portraitOf(ctx.game().w, n);
  c.className = 'p-portrait';
  c.setAttribute('aria-hidden', 'true');
  return c as unknown as HTMLElement;
}

export function showConversation(ctx: Ctx, id: string) {
  let conv: Conversation = startConversation(ctx.game(), id);
  ctx.log(conv.lines, 'talk');
  ctx.after();

  const pick = (key: string) => {
    conv = choose(ctx.game(), id, key);
    ctx.log(conv.lines, 'talk');
    if (conv.attack) {
      const who = conv.attack;
      closeModal();
      ctx.after();
      return confirmAttack(ctx, who);
    }
    if (conv.shop) {
      const kind = conv.shop;
      closeModal();
      ctx.after();
      return showShop(ctx, kind);
    }
    if (conv.ended) {
      closeModal();
      return ctx.after();
    }
    ctx.after();
    render();
  };

  const render = () => {
    const n = conv.npc;
    const st = n.status.filter((x) => !['displaced', 'returned'].includes(x));
    openModal(
      [
        h('header', { class: 'p-head' }, face(ctx, n), h('div', {}, h('h2', { text: n.name }), h('p', { class: 'p-sub', text: [n.role, ...st, conv.feeling].join(' · ') }))),
        lines(conv.lines),
        h(
          'ol',
          { class: 'p-choices' },
          ...conv.choices.map((c, i) =>
            h('li', {}, h('button', { class: 'choice', 'data-choice': true, disabled: !c.enabled, onclick: () => pick(c.key) }, h('span', { class: 'k', text: String(i + 1) }), c.label)),
          ),
        ),
      ],
      { label: `Talking to ${n.name}`, onKey: numberKeys },
    );
  };
  render();
}

// ---------- Shops ----------

export function showShop(ctx: Ctx, kind: ShopKind, said: string[] = []) {
  const g = ctx.game();
  const shop = openShop(g, kind);
  if (!shop) {
    ctx.log(['There is no one here to trade with right now.']);
    return;
  }
  const trade = (it: ShopItem) => {
    const game = ctx.game();
    const out = game.perform(() => (it.act ? it.act(game) : game.exec(it.command!)));
    ctx.log(out);
    if (it.command === 'rest') {
      closeModal();
      return ctx.after();
    }
    ctx.after();
    showShop(ctx, kind, out);
  };
  const row = (it: ShopItem) =>
    h(
      'li',
      {},
      it.tile !== undefined ? icon(it.tile) : h('span', { class: 'icon' }),
      h('span', { class: 's-label', text: it.label }),
      h('span', { class: 's-detail', text: it.detail }),
      h('span', { class: 's-price', text: it.price ? `${it.price}g` : '' }),
      h('button', { class: 'act', 'data-choice': true, disabled: !it.enabled, onclick: () => trade(it) }, it.enabled ? it.verb ?? 'Buy' : it.why ?? '—'),
    );
  const p = g.w.player;
  openModal(
    [
      h('h2', { text: shop.title }),
      h('p', { class: 'p-sub', text: shop.blurb }),
      h('ul', { class: 'shop' }, ...shop.items.map(row)),
      ...(shop.sells?.length ? [h('h3', { text: 'They’ll buy' }), h('ul', { class: 'shop' }, ...shop.sells.map(row))] : []),
      h('p', { class: 'p-purse', text: `You have ${p.gold} gold · ${p.food} food · ${p.herbs} feverwort` }),
      lines(said),
      h('div', { class: 'p-actions' }, closeButton('Done')),
    ],
    { label: shop.title, onKey: numberKeys },
  );
}

// ---------- Journal ----------

type Tab = 'tasks' | 'people' | 'chronicle';

export function showJournal(ctx: Ctx, tab: Tab = 'tasks') {
  const g = ctx.game();
  const w = g.w;
  const tabs: Array<[Tab, string]> = [['tasks', 'Tasks'], ['people', 'People'], ['chronicle', 'Chronicle']];
  const body = h('div', { class: 'j-body' });

  if (tab === 'tasks') {
    const known = Object.values(w.npcs).filter((n) => n.alive && n.request?.known);
    // Work: your trade's big job, and the fence's.
    const work: string[] = [];
    const c = w.player.career;
    if (c?.quest) work.push(`For ${w.npcs[c.employer]?.name ?? 'your master'}: ${c.quest.title} — due day ${c.quest.due}.`);
    const job = w.player.guild?.contract;
    if (job) work.push(`For the fence (${RANKS[w.player.guild!.rank]}): ${describeContract(w, job)}${job.done >= job.need && !job.failed ? ' Done — collect from the fence.' : ''}`);
    if (work.length) body.append(h('h3', { text: 'Work' }), h('ul', { class: 'j-list' }, ...work.map((t) => h('li', { text: t }))));
    body.append(
      h('h3', { text: 'Asked of you' }),
      known.length
        ? h(
            'ul',
            { class: 'j-list' },
            ...known.map((n) => {
              const r = n.request!;
              const def = g.content.requests[r.kind];
              const done = r.progress >= def.goal;
              const left = Math.max(0, r.deadline - w.day);
              return h(
                'li',
                { class: done ? 'done' : '' },
                h('b', { text: def.title }),
                ` — ${n.name}, ${w.locations[n.location].name}. `,
                h('span', { class: 'j-meta', text: done ? 'Done: go back and tell them.' : `${left} day${left === 1 ? '' : 's'} left${r.accepted ? ' · you gave your word' : ''}` }),
              );
            }),
          )
        : h('p', { class: 'j-empty', text: 'Nothing yet. People with something to ask are marked "wants a word".' }),
      ...(() => {
        const lines = Object.keys(w.flags).filter((k) => k.startsWith('thread:')).map((k) => threadLine(w, k.slice(7))).filter((x): x is string => !!x);
        return lines.length ? [h('h3', { text: 'Those close to you' }), h('ul', { class: 'j-list' }, ...lines.map((l) => h('li', { text: l })))] : [];
      })(),
      h('h3', { text: 'Reputation' }),
      h(
        'ul',
        { class: 'j-list' },
        ...villages(w).map((v) => h('li', {}, h('b', { text: v.name }), ` — folk are ${feelingWord(reputation(w, v.id))}${w.player.bounty?.[v.id] ? ` · fine owed: ${w.player.bounty[v.id]} gold` : ''}`)),
        h('li', {}, h('b', { text: 'The outlaws' }), ` — ${(() => { const s = w.player.outlaw ?? 0; return s >= 40 ? 'you are one of them' : s >= 25 ? 'they trust you' : s >= 10 ? 'they know your name' : 'you are a stranger to them'; })()}`),
      ),
    );
    if (w.flags.veilKnown || (w.threats.veil ?? 0) >= 20) {
      const where: Record<string, string> = { 'shard:barrow': 'with the Barrow-King, in the Old Barrow', 'shard:hollow': 'with the chief of the Hollow', 'shard:deep': 'at the bottom of the Ember Deep, above Thornwick' };
      body.append(
        h('h3', { text: 'The Emberveil' }),
        h('p', { text: `The sky: ${veilWords(w)}.${w.flags.veilKnown ? '' : ' (Ask a priest, elder or healer what it means.)'}` }),
        ...(w.flags.veilKnown && !w.flags.veilSealed
          ? [h('ul', { class: 'j-list' }, ...SHARDS.map((k) => h('li', { class: w.player.goods[k] ? 'done' : '', text: `${w.player.goods[k] ? '✓' : '—'} An ember shard ${where[k]}` })), h('li', { text: 'Bring all three to a priest to seal the Veil.' }))]
          : []),
      );
    }
    const kindled = Object.values(w.npcs).filter((n) => n.alive && n.status.includes('kindled') && w.flags[`known:${n.id}`]);
    if (kindled.length) {
      body.append(h('h3', { text: 'The Kindled' }), h('p', { text: `Known to be of the Kindled: ${kindled.map((n) => n.name).join(', ')}. Tell the captain, an elder or a priest — or confront them yourself.` }));
    }
    const life = [
      ...w.romances.map((r) => `${w.npcs[r.a].name} & ${w.npcs[r.b].name}: ${r.stage === 'betrothed' ? `to wed on day ${r.weddingDay}` : 'courting'}`),
      ...w.feuds.filter((f) => f.heat >= 25).map((f) => `${w.npcs[f.a].name} vs ${w.npcs[f.b].name}: ${f.cause}${f.heat >= 55 ? ' — dangerous' : ''}`),
    ];
    if (life.length) body.append(h('h3', { text: 'Village life' }), h('ul', { class: 'j-list' }, ...life.map((l) => h('li', { text: l }))));
  }

  if (tab === 'people') {
    const met = w.player.met.map((id) => w.npcs[id]).sort((a, b) => Number(b.alive) - Number(a.alive) || b.opinion - a.opinion);
    if (!met.length) body.append(h('p', { class: 'j-empty', text: "You haven't spoken with anyone yet." }));
    for (const n of met) {
      const rel: string[] = [];
      if (n.spouse) rel.push(w.npcs[n.spouse].alive ? `married to ${w.npcs[n.spouse].name}` : `widowed — ${w.npcs[n.spouse].name}`);
      const r = romanceOf(w, n);
      if (r) rel.push(`${r.stage === 'betrothed' ? 'betrothed to' : 'courting'} ${partnerIn(w, r, n.id).name}`);
      for (const f of feudsOf(w, n)) rel.push(`feuding with ${w.npcs[otherSide(f, n.id)].name}`);
      const mem = [...n.memories].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
      body.append(
        h(
          'article',
          { class: `person${n.alive ? '' : ' dead'}` },
          h('span', { class: 'p-glyph small', text: initial(n) }),
          h(
            'div',
            {},
            h('p', {}, h('b', { text: n.name }), ` — ${n.role}, ${n.alive ? w.locations[n.location].name : `dead (${n.causeOfDeath})`}`),
            n.alive ? h('p', { class: 'j-meta', text: [feelingWord(n.opinion), ...n.status.filter((x) => !['returned'].includes(x)), ...rel].join(' · ') }) : null,
            mem ? h('p', { class: 'j-mem', text: `Remembers that ${mem.text}${mem.source ? ` (heard from ${w.npcs[mem.source]?.name})` : ''}.` }) : null,
          ),
        ),
      );
    }
  }

  if (tab === 'chronicle') {
    body.append(
      h(
        'p',
        {},
        h('button', { class: 'act', onclick: () => showChronicle(ctx) }, 'Read the story of your life so far'),
        ' ',
        h('button', { class: 'act', onclick: () => exportChronicle(ctx) }, 'Save it as a text file'),
      ),
    );
    const heard = w.news.filter((n) => n.heard).slice(-80).reverse();
    if (!heard.length) body.append(h('p', { class: 'j-empty', text: 'Nothing has happened that you know of.' }));
    let day = -1;
    let ul: HTMLUListElement | undefined;
    for (const n of heard) {
      if (n.day !== day) {
        day = n.day;
        ul = h('ul', { class: 'j-list' });
        body.append(h('h3', { text: `Day ${day}` }), ul);
      }
      ul!.append(h('li', { text: `${n.text}` }, h('span', { class: 'j-meta', text: `  — ${w.locations[n.location]?.name ?? ''}` })));
    }
  }

  openModal(
    [
      h('div', { class: 'tabs', role: 'tablist' }, ...tabs.map(([id, label], i) => h('button', { class: `tab${id === tab ? ' on' : ''}`, role: 'tab', 'aria-selected': id === tab ? 'true' : 'false', onclick: () => showJournal(ctx, id) }, h('span', { class: 'k', text: String(i + 1) }), label))),
      body,
      h('div', { class: 'p-actions' }, closeButton()),
    ],
    {
      label: 'Journal',
      onKey: (e) => {
        const t = tabs[parseInt(e.key, 10) - 1];
        if (t) showJournal(ctx, t[0]);
        if (e.key === 'j') closeModal();
        return !!t || e.key === 'j';
      },
    },
  );
}

// ---------- Bag ----------

const GOODS: Record<string, [string, number]> = {
  pelt: ['Wolf pelt', 1013],
  parcel: ['Parcel', 292],
  heirloom: ['Heirloom', 386],
  'shard:barrow': ['Ember shard (the Barrow)', 524],
  'shard:hollow': ['Ember shard (the Hollow)', 524],
  'shard:deep': ['Ember shard (the Ember Deep)', 524],
};

export function showBag(ctx: Ctx, said: string[] = []) {
  const g = ctx.game();
  const w = g.w;
  const p = w.player;
  const run = (fn: () => void) => {
    const out = ctx.game().perform(fn);
    ctx.log(out);
    ctx.after();
    showBag(ctx, out);
  };
  const li = (tile: number | undefined, label: string, detail: string, ...actions: HTMLElement[]) =>
    h('li', {}, tile !== undefined ? icon(tile) : h('span', { class: 'icon' }), h('span', { class: 's-label', text: label }), h('span', { class: 's-detail', text: detail }), h('span', { class: 's-price' }), h('span', { class: 's-acts' }, ...actions));
  const btn = (label: string, fn: () => void, disabled = false) => h('button', { class: 'act', 'data-choice': true, disabled, onclick: () => run(fn) }, label);
  const slots = (['weapon', 'armor', 'trinket'] as const).map((slot) => {
    const it = p.gear[slot];
    return it ? li(it.tile, it.name, itemStats(it), btn('Take off', () => unequip(g, slot))) : li(undefined, `— no ${slot === 'armor' ? 'armour' : slot}`, '');
  });
  const goods = Object.entries(p.goods)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => {
      const [base, owner] = k.startsWith('shard:') ? [k, undefined] : k.split(':');
      const [label, tile] = GOODS[base] ?? [base, 292];
      const whose = owner && w.npcs[owner] ? (base === 'parcel' ? ` for ${w.npcs[owner].name}` : ` of ${w.npcs[owner].name}'s`) : '';
      return li(tile, `${label}${n > 1 ? ` ×${n}` : ''}${whose}`, base === 'parcel' ? 'Deliver it by hand' : base.startsWith('shard') ? 'Warm to the touch, and humming' : '');
    });
  openModal(
    [
      h('h2', { text: 'Your pack' }),
      h('p', { class: 'p-sub bars', text: `Health ${bar(p.hp, p.maxHp, 12)} ${p.hp}/${p.maxHp} · attack ${p.attack} · ${p.gold} gold${p.titles.length ? ` · known as ${p.titles.join(', ')}` : ''}` }),
      h('h3', { text: 'Wearing' }),
      h('ul', { class: 'shop' }, ...slots, ...p.items.map((it) => li(it === 'sword' ? 326 : 83, it === 'sword' ? 'Sword' : 'Mail shirt', it === 'sword' ? '+3 attack' : '+15 health'))),
      h('h3', { text: 'Carrying' }),
      h(
        'ul',
        { class: 'shop' },
        li(964, `Food ×${p.food}`, 'Eat: +6 HP, or give to the hungry', btn('Eat', () => g.exec('eat'), !p.food || p.hp >= p.maxHp)),
        li(311, `Feverwort ×${p.herbs}`, 'Use on wounds: +15 HP — or save it for the sick', btn('Use', () => g.exec('brew'), !p.herbs || p.hp >= p.maxHp)),
        ...p.bag.map((it) => (it.kind === 'potion' ? li(it.tile, it.name, itemStats(it), btn('Drink', () => drink(g, it.id), p.hp >= p.maxHp)) : li(it.tile, it.name, itemStats(it), btn('Wear', () => equip(g, it.id))))),
        ...goods,
      ),
      lines(said),
      h('div', { class: 'p-actions' }, closeButton()),
    ],
    { label: 'Your pack', onKey: (e) => numberKeys(e) || (e.key === 'i' && (closeModal(), true)) },
  );
}

// ---------- World map ----------

export function showWorldMap(ctx: Ctx) {
  const g = ctx.game();
  const w = g.w;
  const here = w.locations[w.player.location];
  const svg = s('svg', { viewBox: '-14 -2 128 104', class: 'world', role: 'img', 'aria-label': 'Map of the region' });
  const pos = (id: string) => w.locations[id].pos ?? { x: 50, y: 50 };
  const drawn = new Set<string>();
  for (const l of Object.values(w.locations)) {
    for (const e of l.exits) {
      const key = [l.id, e.to].sort().join('|');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const a = pos(l.id);
      const b = pos(e.to);
      svg.append(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'road' }));
      svg.append(s('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 1.2, class: 'days' }, `${e.days}d`));
    }
  }
  const status = (id: string) => {
    const l = w.locations[id];
    if (l.kind === 'village') return `stores ${l.food > 70 ? 'plentiful' : l.food > 45 ? 'adequate' : l.food > 25 ? 'thin' : 'nearly empty'} · ${l.safety > 65 ? 'peaceful' : l.safety > 45 ? 'watchful' : l.safety > 25 ? 'uneasy' : 'terrified'}`;
    if (l.kind === 'camp') return w.threats.bandits > 0 ? `bandit strength ${Math.round(w.threats.bandits)}` : 'abandoned';
    if (l.id === 'crag') return w.flags.drakeSlain ? 'the drake is dead' : (w.threats.drake ?? 0) > 60 ? 'the drake hunts often' : "the drake's lair";
    if (l.id === 'pass') return (w.threats.pass ?? 0) >= 60 ? 'brigands hold the road' : (w.threats.pass ?? 0) >= 30 ? 'brigands about' : 'the road is open';
    if (l.id === 'emberdeep') return w.flags.deepCleared ? 'cold now' : 'the rock is warm';
    if (l.kind === 'dungeon') return w.flags.barrowCleared ? 'quiet now' : w.threats.barrow > 60 ? 'the dead are hungry' : 'restless';
    if (l.id === 'stones') return 'standing stones';
    return 'wolves, feverwort';
  };
  for (const l of Object.values(w.locations)) {
    const p = pos(l.id);
    const road = here.exits.find((e) => e.to === l.id);
    const node = s('g', { class: `place${l.id === here.id ? ' here' : ''}${road ? ' go' : ''}`, tabindex: road ? 0 : -1 });
    node.append(s('circle', { cx: p.x, cy: p.y, r: l.id === here.id ? 2.4 : 1.6 }));
    node.append(s('text', { x: p.x, y: p.y + 5.5, class: 'name' }, l.name.replace(/^the /, 'The ')));
    node.append(s('text', { x: p.x, y: p.y + 9, class: 'sub' }, l.id === here.id ? 'you are here' : status(l.id)));
    if (road) {
      const go = () => {
        closeModal();
        ctx.command(`go ${l.id}`);
      };
      node.addEventListener('click', go); // Enter/Space reach here via the panel's keyboard handling
      node.append(s('title', {}, `Travel to ${l.name} — ${road.days} day${road.days === 1 ? '' : 's'}`));
    }
    svg.append(node);
  }
  openModal(
    [h('h2', { text: 'The region' }), h('p', { class: 'p-sub', text: 'Click a neighbouring place to set out. Days pass on the road, and the world goes on without you.' }), svg, h('div', { class: 'p-actions' }, closeButton())],
    { label: 'World map', onKey: (e) => e.key === 'm' && (closeModal(), true) },
  );
}

// ---------- Help ----------

export function showHelp() {
  const sections: Array<[string, Array<[string, string]>]> = [
    ['Moving', [
      ['Arrows / WASD', 'Walk (a minute a step)'],
      ['Click the map', 'Walk there — click a person to go and talk'],
      ['G', 'Go to a place in town'],
      ['Space', 'Wait a while'],
      ['M', 'World map — travel'],
    ]],
    ['Doing', [
      ['Walk into…', 'enemies to fight them, doors to go in, your companion to swap places'],
      ['E', 'Use who or what is beside you — a person, a lamp, the well, a stall, the forge, a chest — and choose what to do (the key icon shows what)'],
      ['C', 'Crouch and sneak: slower, quieter, harder to see (stand with C again)'],
      ['T', 'Light a torch, or put it out (it lights your way; the market sells them)'],
      ['F', 'Strike a flint: set fire to what’s beside you (asks first)'],
      ['Enter', 'Actions: talk, trade, pick a pocket, or worse'],
      ['/', 'Type a command (try “help” there)'],
      ['V', 'Show or hide who and what is in sight'],
      ['K', 'Your skills, and the things you know how to do'],
      ['P', 'Pause the clock (time otherwise runs on its own; it always stops for a fight)'],
      ['N', 'Write a note for the maker — it keeps this moment and the whole game with it'],
      ['Y / N', 'Answer a prompt'],
    ]],
    ['Panels', [
      ['J', 'Journal — tasks, people, chronicle'],
      ['I', 'Your pack — eat, use feverwort'],
      ['O', 'Settings — sound, music, zoom, text size'],
      ['1–9', 'Pick a choice in a panel'],
      ['Esc', 'Close a panel'],
    ]],
    ['On a phone', [
      ['Swipe the map', 'Walk — a long swipe takes a few steps'],
      ['Tap the map', 'Walk there'],
      ['Hold an arrow', 'Keep walking (the pad: Settings → Touch pad)'],
    ]],
  ];
  openModal(
    [
      h('h2', { text: 'How to play' }),
      h('div', { class: 'help-grid' }, ...sections.map(([title, keys]) => h('section', {}, h('h3', { text: title }), h('dl', { class: 'keys' }, ...keys.flatMap(([k, d]) => [h('dt', { text: k }), h('dd', { text: d })]))))),
      h('p', { class: 'p-sub', text: 'Lost? The “Next” line on the right always suggests something worth doing.' }),
      h('p', { class: 'p-sub', text: 'The world goes on whether you act or not. People remember what you did — and what you didn’t.' }),
      h('p', { class: 'p-sub', text: 'All the pictures and sounds are made by the game itself, in code. See every picture at gallery.html.' }),
      h('div', { class: 'p-actions' }, closeButton()),
    ],
    { label: 'How to play', onKey: (e) => e.key === '?' && (closeModal(), true) },
  );
}

// ---------- While time passed ----------

export function showDigest(items: NewsItem[], game: Game, letters: string[] = [], brief: string[] = []) {
  const byDay = new Map<number, NewsItem[]>();
  for (const n of items) byDay.set(n.day, [...(byDay.get(n.day) ?? []), n]);
  openModal(
    [
      h('h2', { text: items.length || letters.length ? 'While time passed…' : `Morning, day ${game.w.day}` }),
      ...(brief.length ? [h('ul', { class: 'j-list brief' }, ...brief.map((l) => h('li', { text: l })))] : []),
      ...(letters.length ? [h('h3', { text: 'Letters' }), h('ul', { class: 'j-list letters' }, ...letters.map((l) => h('li', { text: l })))] : []),
      ...[...byDay.entries()].flatMap(([day, ns]) => [h('h3', { text: `Day ${day}` }), h('ul', { class: 'j-list' }, ...ns.map((n) => h('li', { text: n.text }, h('span', { class: 'j-meta', text: `  — ${game.w.locations[n.location]?.name ?? ''}` }))))]),
      h('div', { class: 'p-actions' }, h('button', { class: 'act', onclick: closeModal }, 'Continue')),
    ],
    { label: 'While time passed' },
  );
}

// ---------- Actions (Enter on the map) ----------

/** Everything you can do right now, as a list you can walk with the arrow keys. */
export function showActions(ctx: Ctx, typeCommand: () => void, extra: Array<[string, () => void]> = []) {
  const g = ctx.game();
  const w = g.w;
  const scene = g.getScene();
  const items: Array<[string, () => void]> = [];
  const then = (fn: () => void) => () => {
    closeModal();
    fn();
  };
  if (w.pending?.kind === 'mercy') {
    items.push(['Spare them', then(() => ctx.command('spare'))], ['Kill them', then(() => ctx.command('kill'))]);
  }
  for (const a of scene?.inSight() ?? []) {
    if (a.kind === 'npc') items.push([`Talk to ${a.name}`, then(() => showConversation(ctx, a.id))]);
  }
  if (w.player.location === 'pass' && (w.threats.pass ?? 0) >= 15) items.push(['Parley with the brigands (pay them to let the road be)', then(() => ctx.command('parley'))]);
  if (scene) {
    // Whoever is right next to you.
    for (const a of scene.actors.filter((x) => x.kind === 'npc' && !x.ally && Math.abs(x.x - scene.px) + Math.abs(x.y - scene.py) === 1)) {
      const n = w.npcs[a.id];
      if (n.traits.includes('child')) continue;
      items.push([`Pick ${n.name}'s pocket`, then(() => {
        ctx.log(g.perform(() => scene.pickpocket(a.id)));
        ctx.after();
      })]);
      items.push([`Attack ${n.name}…`, then(() => confirmAttack(ctx, a.id))]);
    }
    const fuel = burnTarget(scene);
    if (fuel) items.push([`Set fire to ${fuel.name}…`, then(() => confirmBurn(ctx))]);
    items.push(['Use what’s next to me', then(() => {
      ctx.log(g.perform(() => scene.interact()));
      ctx.after();
    })]);
    items.push(['Wait a while', then(() => {
      ctx.log(g.perform(() => scene.wait()));
      ctx.after();
    })]);
    const h = Math.floor(w.minute / 60);
    const until = h < 17 ? 'evening' : h < 21 ? 'night' : 'morning';
    items.push([`Wait until ${until}`, then(() => ctx.command(`wait until ${until}`))]);
  }
  items.push(
    ['Rest until dawn', then(() => ctx.command('rest'))],
    ['Journal — tasks, people, chronicle', then(() => showJournal(ctx))],
    ['Pack — eat, use feverwort', then(() => showBag(ctx))],
    ['World map — travel', then(() => showWorldMap(ctx))],
    ['Type a command…', then(typeCommand)],
    ['How to play', then(showHelp)],
    ...(w.ended ? [] : [['End my story here…', then(() => confirmRetire(ctx))] as [string, () => void]]),
    ...extra.map(([label, fn]): [string, () => void] => [label, then(fn)]),
    ['Close', closeModal],
  );
  openModal(
    [
      h('h2', { text: 'What now?' }),
      h('p', { class: 'p-sub', text: `${g.here.name.replace(/^the /, 'The ')} · day ${w.day}, ${g.clock}` }),
      h('ol', { class: 'p-choices' }, ...items.map(([label, fn], i) => h('li', {}, h('button', { class: 'choice', 'data-choice': true, onclick: fn }, h('span', { class: 'k', text: i < 9 ? String(i + 1) : '' }), label)))),
    ],
    { label: 'Actions', onKey: numberKeys },
  );
}

// ---------- The chronicle, and endings ----------

/** Download the chronicle so far as plain text, to keep or share. */
export function exportChronicle(ctx: Ctx) {
  const g = ctx.game();
  const text = chronicleText(writeChronicle(g.w));
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `emberveil-chronicle-day-${g.w.day}.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function confirmRetire(ctx: Ctx) {
  openModal(
    [
      h('h2', { text: 'End your story?' }),
      h('p', { class: 'p-sub', text: 'You will set down your pack for good, and your chronicle will be written. The world will remember what you did.' }),
      h('div', { class: 'p-actions' }, h('button', { class: 'act', 'data-choice': true, onclick: () => (closeModal(), ctx.command('retire')) }, 'Yes — write my chronicle'), closeButton('Not yet')),
    ],
    { label: 'End your story?' },
  );
}

/** Your story, written from what happened. Shown when the story ends, or from the journal any time. */
export function showChronicle(ctx: Ctx) {
  const g = ctx.game();
  const w = g.w;
  const c = writeChronicle(w);
  const ending = !!w.ended && !w.flags.endingShown;
  const download = () => {
    const blob = new Blob([chronicleText(c)], { type: 'text/plain' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'emberveil-chronicle.txt' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const keepPlaying = () => {
    w.flags.endingShown = true;
    closeModal();
    ctx.after();
  };
  openModal(
    [
      h('h2', { class: 'chron-title', text: c.title }),
      ...(w.ended ? [h('p', { class: 'p-sub', text: w.ended.text })] : []),
      h(
        'div',
        { class: 'chronicle' },
        ...c.sections.flatMap((s) => [...(s.heading ? [h('h3', { text: s.heading })] : []), ...s.lines.map((l) => h('p', { text: l }))]),
      ),
      h(
        'div',
        { class: 'p-actions' },
        h('button', { class: 'act', 'data-choice': true, onclick: download }, 'Save as a text file'),
        ...(ending && w.ended!.reason !== 'burned' ? [h('button', { class: 'act', 'data-choice': true, onclick: keepPlaying }, 'Keep playing')] : []),
        ...(ending ? [h('button', { class: 'act', 'data-choice': true, onclick: () => (closeModal(), ctx.command('new')) }, 'Begin a new world')] : [closeButton()]),
      ),
    ],
    { label: c.title, onClose: ending ? () => (w.flags.endingShown = true) : undefined },
  );
}

/** Violence is a choice you make deliberately. */
/** Your skills (and how close the next level is), what you know how to do, and who could teach you more. */
export function showSkills(ctx: Ctx) {
  const w = ctx.game().w;
  const rows = (Object.keys(SKILLS) as Skill[]).map((s) => {
    const xp = w.player.skills?.[s] ?? 0;
    const lvl = levelOf(xp);
    const next = nextAt(xp);
    return h('div', { class: 'skill-row' },
      h('b', { text: `${SKILLS[s].name} ${lvl}` }),
      h('span', { class: 'p-sub', text: SKILLS[s].about }),
      h('span', { class: 'skill-bar', title: next ? `${xp}/${next}` : 'mastered' }, h('span', { style: `width:${Math.round(progressOf(xp) * 100)}%` })),
    );
  });
  const known = (Object.keys(ACTIONS) as Action[]).map((a) => {
    const k = knows(w, a);
    const t = TEACHERS.find((x) => x.actions.includes(a));
    return h('li', { class: k ? '' : 'dim', text: `${ACTIONS[a].name}${k ? '' : ` — learn from ${t ? t.roles.join(' or ') : 'someone'} (${t?.price ?? '?'} gold)`}: ${ACTIONS[a].about}` });
  });
  openModal(
    [
      h('h2', { text: 'Skills' }),
      h('p', { class: 'p-sub', text: 'Skills grow as you use them. Actions are what you know how to do; ask the right people to teach you more.' }),
      ...rows,
      h('h3', { text: 'What you can do' }),
      h('ul', { class: 'action-list' }, ...known),
      h('div', { class: 'p-actions' }, closeButton('Close')),
    ],
    { label: 'Skills' },
  );
}

/** What you can do with the thing beside you: a numbered list, the serious ones asking first. */
export function showUse(ctx: Ctx, at: { x: number; y: number }) {
  const g = ctx.game();
  const scene = g.getScene();
  const u = scene?.usableAt(at.x, at.y);
  if (!scene || !u) return;
  const go = (run: () => void) => {
    closeModal();
    ctx.log(g.perform(run));
    ctx.after();
  };
  const ask = (text: string, label: string, run: () => void) =>
    openModal(
      [
        h('h2', { text: label.replace(/…$/, '?') }),
        h('p', { class: 'p-sub', text }),
        h('div', { class: 'p-actions' }, h('button', { class: 'act', 'data-choice': true, onclick: () => go(run) }, 'Yes, do it'), closeButton('No')),
      ],
      { label },
    );
  const title = u.name.replace(/^./, (c) => c.toUpperCase());
  const HEAD: Record<string, string> = { talk: '', hands: 'With your hands', crime: 'Against the law' };
  openModal(
    [
      h('h2', { text: title }),
      h('ol', { class: 'p-choices' }, ...u.options.flatMap((o, i) => [
        ...(o.group && o.group !== u.options[i - 1]?.group && HEAD[o.group] ? [h('li', { class: 'p-group', text: HEAD[o.group] })] : []),
        h('li', {}, h('button', {
          class: 'choice',
          'data-choice': true,
          disabled: !!o.why,
          onclick: () => (o.confirm ? (closeModal(), ask(o.confirm, o.label, o.run)) : go(o.run)),
        }, h('span', { class: 'k', text: String(i + 1) }), o.why ? `${o.label} — ${o.why}` : o.label)),
      ]), h('li', {}, h('button', { class: 'choice', 'data-choice': true, onclick: closeModal }, h('span', { class: 'k', text: String(u.options.length + 1) }), 'Never mind'))),
    ],
    { label: title, onKey: numberKeys },
  );
}

/** Strike a flint — once you're sure. */
export function confirmBurn(ctx: Ctx) {
  const g = ctx.game();
  const scene = g.getScene();
  const fuel = scene && burnTarget(scene);
  if (!scene || !fuel) {
    ctx.log(['There\'s nothing beside you that would burn. (Stand next to a haystack, a woodpile, a field or a wall.)']);
    return;
  }
  openModal(
    [
      h('h2', { text: `Set fire to ${fuel.name}?` }),
      h('p', { class: 'p-sub', text: `Fire spreads to whatever's beside it. ${fuel.pt ? 'Left to burn, a house burns to a shell. ' : ''}If anyone sees you, it's arson — the worst crime short of murder.` }),
      h(
        'div',
        { class: 'p-actions' },
        h('button', { class: 'act', 'data-choice': true, onclick: () => {
          closeModal();
          ctx.log(g.perform(() => scene.burn()));
          ctx.after();
        } }, 'Strike the flint'),
        closeButton('No'),
      ),
    ],
    { label: `Set fire to ${fuel.name}?` },
  );
}

export function confirmAttack(ctx: Ctx, id: string) {
  const g = ctx.game();
  const n = g.w.npcs[id];
  openModal(
    [
      h('h2', { text: `Attack ${n.name}?` }),
      h('p', { class: 'p-sub', text: `${n.name} will fight back. Anyone who sees will remember it, and the law will come for you. If you kill them, it's murder.` }),
      h(
        'div',
        { class: 'p-actions' },
        h('button', { class: 'act', 'data-choice': true, onclick: () => {
          closeModal();
          const scene = g.getScene();
          if (!scene) return;
          // Step up to them first if they're not beside you.
          ctx.log(g.perform(() => scene.attackPerson(id)));
          ctx.after();
        } }, `Attack ${n.name}`),
        closeButton('No'),
      ),
    ],
    { label: `Attack ${n.name}?` },
  );
}
