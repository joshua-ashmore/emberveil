// Browser front-end. Like cli.ts, it only does I/O: keys, clicks and the pointer in; a map, panels and a log out.
// Everything else — the world, the rules, the maps — is the same code the terminal version runs.

import { nextStep } from '../game/guide.ts';
import { whyNot } from '../game/companion.ts';
import { content } from '../content/index.ts';
import { Game } from '../game/game.ts';
import { doMove, movesOn } from '../game/scene/moves.ts';
import { ACTIONS } from '../game/skills.ts';
import { drink } from '../game/gear.ts';
import { careerOf, shiftHere, titleOf, tradeOf } from '../game/careers.ts';
import { dawnHour, duskHour } from '../content/rules/calendar.ts';
import type { Scene } from '../game/scene.ts';
import { bar, h } from './dom.ts';
import { closeModal, modalKey, modalOpen, openModal } from './modal.ts';
import { confirmBurn, showSkills, showUse, showActions, showBag, showChronicle, showConversation, showDigest, showHelp, showJournal, showShop, showWorldMap } from './panels.ts';
import type { Ctx } from './panels.ts';
import { showDev } from './dev.ts';
import { showCreation } from './create.ts';
import { beginOpening } from '../game/opening.ts';
import { MapView } from './render.ts';
import type { Metrics } from './render.ts';
import { Sound } from './sound.ts';
import { seasonOf } from '../content/rules/calendar.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const mapEl = $<HTMLCanvasElement>('map');
const view = new MapView(mapEl);
let metrics: Metrics = view.metrics;
const sound = new Sound();
function toggleNearby() {
  store.set('emberveil:nearby', store.get('emberveil:nearby') === '1' ? '0' : '1');
  refresh();
}

function toggleLook() {
  view.look = view.look === 'art' ? 'glyphs' : 'art';
  store.set('emberveil:look', view.look);
  document.documentElement.dataset.look = view.look;
  refresh();
}
const soundWanted = () => store.get('emberveil:sound') === '1';
function toggleSound() {
  sound.setEnabled(!sound.enabled);
  store.set('emberveil:sound', sound.enabled ? '1' : '0');
  refresh();
}
// Browsers only let sound start from a gesture: switch it back on at the first key or click.
const wake = () => {
  if (soundWanted() && !sound.enabled) sound.setEnabled(true);
  window.removeEventListener('keydown', wake, true);
  window.removeEventListener('pointerdown', wake, true);
};
window.addEventListener('keydown', wake, true);
window.addEventListener('pointerdown', wake, true);
const viewEl = $('view');
const fxEl = $('fx');
const tipEl = $('tip');
const logEl = $('log');
const input = $<HTMLInputElement>('input');
const SAVE = 'emberveil:save:';

// ---------- Browser storage (may be unavailable — never let that break the game) ----------

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing to remove */
    }
  },
};
view.look = store.get('emberveil:look') === 'glyphs' ? 'glyphs' : 'art'; // pictures unless you chose ink
view.zoom = (['close', 'far'] as const).find((z) => z === store.get('emberveil:zoom')) ?? 'auto';
sound.setMusic(store.get('emberveil:music') !== '0');

// ---------- Settings: sound, music, the look, zoom, text size, the touch pad ----------

type TextSize = 'small' | 'normal' | 'large' | 'larger';
type PadMode = 'auto' | 'on' | 'off';
function applyPrefs() {
  const root = document.documentElement;
  root.dataset.text = store.get('emberveil:text') ?? 'normal';
  root.dataset.look = view.look;
  const pad = (store.get('emberveil:pad') ?? 'auto') as PadMode;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  root.classList.toggle('pad-shown', pad === 'on' || (pad === 'auto' && coarse));
}
applyPrefs();

function showSettings() {
  const row = <T extends string>(label: string, help: string, options: Array<[T, string]>, current: T, pick: (v: T) => void) =>
    h(
      'div',
      { class: 'setting' },
      h('div', { class: 'setting-label' }, h('strong', { text: label }), h('span', { class: 'p-sub', text: help })),
      h(
        'div',
        { class: 'setting-options', role: 'radiogroup', 'aria-label': label },
        ...options.map(([v, text]) =>
          h('button', { class: `act${v === current ? ' on' : ''}`, role: 'radio', 'aria-checked': String(v === current), onclick: () => (pick(v), refresh(), showSettings()) }, text),
        ),
      ),
    );
  openModal(
    [
      h('h2', { text: 'Settings' }),
      row('Sound', 'Wind, rain, fire, footsteps, birds and bells', [['on', 'On'], ['off', 'Off']], sound.enabled ? 'on' : 'off', (v) => v === 'on' !== sound.enabled && toggleSound()),
      row('Music', 'A tune for each place, made up as it plays', [['on', 'On'], ['off', 'Off']], sound.musicEnabled ? 'on' : 'off', (v) => (sound.setMusic(v === 'on'), store.set('emberveil:music', v === 'on' ? '1' : '0'))),
      row('Look', 'Pictures, or ink glyphs on paper', [['art', 'Pictures'], ['glyphs', 'Ink']], view.look, (v) => v !== view.look && toggleLook()),
      row('Zoom', 'How close the pictures sit', [['far', 'Far'], ['auto', 'Auto'], ['close', 'Close']], view.zoom, (v) => ((view.zoom = v), store.set('emberveil:zoom', v))),
      row('Text size', 'The log, side panel and windows', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']], (store.get('emberveil:text') ?? 'normal') as TextSize, (v) => (store.set('emberveil:text', v), applyPrefs())),
      row('Clock', 'Time passes on its own, or only when you act. It always stops for a fight.', [['fast', 'Fast'], ['real', 'Steady'], ['slow', 'Slow'], ['off', 'Off']], (store.get('emberveil:clock') ?? 'real') as ClockSpeed, (v) => (store.set('emberveil:clock', v), startClock())),
      row('Touch pad', 'Arrow buttons under the map', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], (store.get('emberveil:pad') ?? 'auto') as PadMode, (v) => (store.set('emberveil:pad', v), applyPrefs())),
      h('div', { class: 'p-actions' }, h('button', { class: 'act', onclick: closeModal }, 'Done')),
    ],
    { label: 'Settings' },
  );
}
const save = (slot = 'auto') => {
  const ok = store.set(SAVE + slot, game.toJSON());
  if (ok && slot !== 'auto') store.set(`${SAVE}${slot}:meta`, JSON.stringify({ day: game.w.day, place: game.here.name, clock: game.clock, at: Date.now(), hero: game.w.player.name }));
  return ok;
};
function load(slot = 'auto'): Game | undefined {
  const json = store.get(SAVE + slot);
  if (!json) return undefined;
  try {
    return Game.fromJSON(json, content);
  } catch {
    return undefined;
  }
}

// ---------- Log ----------

function log(lines: string[], kind?: string) {
  for (const old of logEl.querySelectorAll('p:not(.old)')) old.classList.add('old');
  for (const line of lines) {
    if (!line.trim()) continue;
    const cls = kind === 'cmd' ? 'cmd' : line.startsWith('✦') ? 'note' : /^\s+‣/.test(line) ? 'event' : /^"/.test(line) ? 'speech' : '';
    logEl.append(h('p', { class: cls, text: line.replace(/^\s+‣ /, '').replace(/^\s+· /, '· ') }));
  }
  while (logEl.children.length > 300) logEl.firstElementChild!.remove();
  logEl.scrollTop = logEl.scrollHeight;
}

// ---------- Hints: shown once each, ever ----------

const HINTS: Record<string, string> = {
  walk: 'Walk with the arrow keys or WASD — or click where you want to go. Stand beside people or things and press E (a key icon shows what E will use).',
  talk: 'Someone here "wants a word". Stand beside them and press E — or click their name on the right.',
  night: 'Night has fallen. You can only see what’s close by.',
  fight: 'Walk into enemies to fight. Watch their health bars on the right. Wounded beasts may run.',
  raid: 'Raiders! Walk into them to fight. Stop them before they reach the stores and houses.',
  hurt: 'You’re hurt. Press I to eat or use feverwort — or rest (an inn is best).',
  digest: 'Time passed, and the world moved on. Your journal (J) keeps track of people and events.',
  doors: 'Houses have doors (∩). Walk through one — or click the building — to go inside.',
  inside: 'Indoors, folk sleep, eat and work. Hover anything to see what it is; leave by the door you came in.',
  actions: 'Standing beside someone? Press Enter for more: talk, trade, pick their pocket, or worse.',
  chatter: 'Two people are talking. Stand close and you may overhear something worth knowing.',
  wanted: 'You’ve been seen. Shops here won’t serve you until you settle with the law.',
  friend: 'Someone here thinks well of you. Talk to them — they might travel with you.',
  locked: 'Locked. Lockpicks open doors and strongboxes — if no one catches you at it.',
  next: 'Stuck? The “Next” line on the right suggests what to do. (Type “next” any time.)',
  travel: 'Press M for the world map — click a neighbouring place to travel there.',
};
const hintQueue: string[] = [];
let toastBusy = false;
function hint(id: keyof typeof HINTS) {
  if (store.get(`emberveil:hint:${id}`) || hintQueue.includes(HINTS[id])) return;
  store.set(`emberveil:hint:${id}`, '1');
  hintQueue.push(HINTS[id]);
  nextHint();
}
function nextHint() {
  if (toastBusy || !hintQueue.length) return;
  toastBusy = true;
  const t = $('toast');
  t.textContent = hintQueue.shift()!;
  t.classList.add('show');
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => {
      toastBusy = false;
      nextHint();
    }, 400);
  }, 6500);
}

// ---------- Game state and the action loop ----------

/** A brand-new world, with the first hour to guide you in. */
const fresh = (seed?: number) => {
  const g = seed === undefined ? Game.newGame(content) : Game.newGame(content, seed);
  beginOpening(g);
  return g;
};
let game: Game = load() ?? fresh();
game.mapMode = true;

// For poking at the game from the browser console (and for automated playtests).
(globalThis as Record<string, unknown>).emberveil = { game: () => game, after: () => after(), view: () => view };

const ctx: Ctx = {
  game: () => game,
  log,
  after,
  command,
};

/** Run a game action, show its output, then redraw and open anything it asked for. */
function act(fn: () => void) {
  tipEl.hidden = true; // whatever you were pointing at has probably moved
  log(game.perform(fn));
  after();
}

function after() {
  if (game.asides.length) log(game.asides.splice(0));
  refresh();
  save();
  const scene = game.getScene();
  if (scene?.opening && !modalOpen()) {
    const o = scene.opening;
    scene.opening = undefined;
    if ('talk' in o) showConversation(ctx, o.talk);
    else if ('use' in o) showUse(ctx, o.use);
    else showShop(ctx, o.shop);
    return;
  }
  if (game.w.ended && !game.w.flags.endingShown && !modalOpen()) return showChronicle(ctx);
  if ((game.digest.length || game.letters.length || game.brief.length) && !modalOpen()) {
    const brief = game.brief;
    game.brief = [];
    const items = game.digest;
    const letters = game.letters;
    game.digest = [];
    game.letters = [];
    showDigest(items, game, letters, brief);
    hint('digest');
    return;
  }
  if (!modalOpen()) checkHints(scene);
}

/** Three save slots, each with a name you give it and where and when it was made; plus saving the game to a
 * file and loading one back (to keep a copy, move it to another browser, or send it to someone). */
function showSaves() {
  const slots = ['slot1', 'slot2', 'slot3'];
  type Meta = { day: number; place: string; clock: string; at: number; name?: string; hero?: string };
  const meta = (slot: string) => {
    try {
      return JSON.parse(store.get(`${SAVE}${slot}:meta`) ?? 'null') as Meta | null;
    } catch {
      return null;
    }
  };
  const rows = slots.map((slot, i) => {
    const m = meta(slot);
    const has = !!store.get(SAVE + slot);
    const title = m?.name || `Slot ${i + 1}`;
    const desc = m ? `${m.hero ? `${m.hero} · ` : ''}Day ${m.day}, ${m.clock} · ${m.place} · saved ${new Date(m.at).toLocaleString()}` : has ? 'A saved game' : 'Empty';
    return h(
      'div',
      { class: 'save-row' },
      h('span', { class: 'save-name', text: title }),
      h('span', { class: 'save-desc', text: desc }),
      h('button', {
        class: 'act',
        onclick: () => {
          const name = window.prompt('Name this save (optional):', m?.name ?? '') ?? undefined;
          const ok = save(slot);
          if (ok && name !== undefined) store.set(`${SAVE}${slot}:meta`, JSON.stringify({ ...meta(slot)!, name: name.trim() || undefined }));
          log([ok ? `Saved to ${name?.trim() || `slot ${i + 1}`}.` : 'Could not save — browser storage is unavailable.']);
          showSaves();
        },
      }, 'Save here'),
      h('button', {
        class: 'act',
        disabled: !has,
        onclick: () => {
          const g = load(slot);
          if (!g) return log(['That save could not be read.']);
          game = g;
          game.mapMode = true;
          save();
          closeModal();
          log([`Loaded ${title}. Day ${game.w.day}, ${game.here.name}.`]);
          refresh();
        },
      }, 'Load'),
      h('button', {
        class: 'act',
        disabled: !has,
        onclick: () => {
          if (!window.confirm(`Delete ${title}? This can't be undone.`)) return;
          store.remove(SAVE + slot);
          store.remove(`${SAVE}${slot}:meta`);
          showSaves();
        },
      }, 'Delete'),
    );
  });
  const file = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' }) as HTMLInputElement;
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const g = Game.fromJSON(await f.text(), content);
      game = g;
      game.mapMode = true;
      save();
      closeModal();
      log([`Loaded ${f.name}. Day ${game.w.day}, ${game.here.name}.`]);
      refresh();
    } catch {
      log([`${f.name} isn't an Emberveil save, or it's damaged.`]);
    }
  });
  openModal(
    [
      h('h2', { text: 'Saves' }),
      h('p', { class: 'p-sub', text: 'The game also saves itself after every move.' }),
      ...rows,
      h(
        'div',
        { class: 'p-actions' },
        h('button', {
          class: 'act',
          onclick: () => {
            const blob = new Blob([game.toJSON()], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `emberveil-day-${game.w.day}-${game.here.name.replace(/\W+/g, '-').toLowerCase()}.json`;
            document.body.append(a);
            a.click();
            a.remove();
            log(['Saved this game to a file.']);
          },
        }, 'Save to a file'),
        h('button', { class: 'act', onclick: () => file.click() }, 'Load from a file…'),
        h('button', { class: 'act', disabled: !readNotes().length, onclick: () => (closeModal(), showNote()) }, `Notes (${readNotes().length})…`),
        file,
        h('button', { class: 'act', onclick: closeModal }, 'Close'),
      ),
    ],
    { label: 'Saves' },
  );
}

// ---------- Playtest notes ----------

const NOTES = 'emberveil:notes';
interface Note { at: number; text: string; day: number; clock: string; place: string; pos?: { x: number; y: number; inside?: string }; save?: string }
const readNotes = (): Note[] => {
  try {
    return JSON.parse(store.get(NOTES) ?? '[]') as Note[];
  } catch {
    return [];
  }
};

/**
 * N: jot down what you think, right now. The note keeps the moment with it — the day, the hour, where you
 * stand, and the whole game as it is — so whoever reads it can load that exact world and see for themselves.
 */
function showNote() {
  const box = h('textarea', { rows: 5, placeholder: 'What did you notice? (Something odd, dull, confusing, lovely…)', style: 'width:100%;font:inherit;padding:8px;box-sizing:border-box' }) as HTMLTextAreaElement;
  const notes = readNotes();
  const keep = () => {
    const text = box.value.trim();
    if (!text) return closeModal();
    const scene = game.getScene();
    const note: Note = {
      at: Date.now(), text, day: game.w.day, clock: game.clock, place: game.here.name,
      pos: scene ? { x: scene.px, y: scene.py, inside: game.w.player.inside } : undefined,
      save: game.toJSON(),
    };
    const all = [...readNotes(), note].slice(-30);
    // Saves are big: if storage is full, keep the words and drop the oldest saves.
    let ok = store.set(NOTES, JSON.stringify(all));
    for (let i = 0; !ok && i < all.length - 1; i++) {
      delete all[i].save;
      ok = store.set(NOTES, JSON.stringify(all));
    }
    if (!ok) (delete note.save, (ok = store.set(NOTES, JSON.stringify(all))));
    closeModal();
    log([ok ? `Noted (${all.length} so far). Thank you — Saves → "Download notes" sends them all.` : 'Could not keep the note — browser storage is unavailable.']);
  };
  const download = () => {
    const blob = new Blob([JSON.stringify(readNotes(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `emberveil-notes-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
  };
  openModal(
    [
      h('h2', { text: 'A note for the maker' }),
      h('p', { class: 'p-sub', text: `Day ${game.w.day}, ${game.clock} · ${game.here.name}. The note keeps this exact moment (and the whole game) with it.` }),
      box,
      h(
        'div',
        { class: 'p-actions' },
        h('button', { class: 'act', 'data-choice': true, onclick: keep }, 'Keep this note'),
        h('button', { class: 'act', disabled: !notes.length, onclick: download }, `Download notes (${notes.length})`),
        h('button', {
          class: 'act',
          disabled: !notes.length,
          onclick: () => {
            if (!window.confirm(`Delete all ${notes.length} notes?`)) return;
            store.remove(NOTES);
            closeModal();
            log(['Notes cleared.']);
          },
        }, 'Clear notes'),
        h('button', { class: 'act', onclick: closeModal }, 'Close'),
      ),
    ],
    { label: 'A note for the maker' },
  );
  setTimeout(() => box.focus(), 0);
}

function checkHints(scene?: Scene) {
  const p = game.w.player;
  const w = game.w;
  if (scene?.raiding) return hint('raid');
  if (p.hp < p.maxHp / 2) return hint('hurt');
  if (!scene) return;
  if ((p.bounty?.[p.location] ?? 0) > 0) hint('wanted');
  if (scene.prompt?.pick) return hint('locked');
  if (scene.kind === 'interior') return hint('inside');
  if (scene.kind === 'town') hint('doors');
  const seen = scene.inSight();
  const beside = seen.find((a) => a.kind === 'npc' && !a.ally && Math.abs(a.x - scene.px) + Math.abs(a.y - scene.py) === 1);
  if (beside && w.day >= 2) hint('actions');
  if (seen.some((a) => scene.chatter.has(a.id))) hint('chatter');
  if (seen.some((a) => a.kind === 'npc' && !a.ally && !whyNot(game, w.npcs[a.id]))) hint('friend');
  if (w.minute > 10 * 60) hint('next');
  if (seen.some((a) => a.kind === 'monster')) return hint('fight');
  if (seen.some((a) => a.kind === 'npc' && game.w.npcs[a.id].request && !game.w.npcs[a.id].request!.accepted)) return hint('talk');
  if (scene.night) return hint('night');
  if (game.w.day >= 3) hint('travel');
}

function command(text: string) {
  const [verb, arg] = text.trim().toLowerCase().split(/\s+/);
  if (!verb) return;
  log([`› ${text}`], 'cmd');
  if (verb === 'save') return log([save(arg ?? 'slot1') ? `Saved to "${arg ?? 'slot1'}".` : 'Could not save — browser storage is unavailable.']);
  if (verb === 'load') {
    const g = load(arg ?? 'slot1');
    if (!g) return log(['No such save.']);
    game = g;
    game.mapMode = true;
    log([`Loaded. Day ${game.w.day}, ${game.here.name}.`]);
    return refresh();
  }
  if (verb === 'new') {
    game = fresh(arg && /^\d+$/.test(arg) ? Number(arg) : undefined);
    game.mapMode = true;
    log(game.intro());
    after();
    return showCreation(game, () => after());
  }
  if (verb === 'journal' || verb === 'j') return showJournal(ctx);
  if (verb === 'map') return showWorldMap(ctx);
  if (verb === 'help' && !arg) return showHelp();
  if (verb === 'talk' && arg) {
    const npc = game.findHere(arg);
    if (npc) return showConversation(ctx, npc.id);
  }
  act(() => game.exec(text));
}

// ---------- Drawing ----------

function timeWords(minute: number) {
  const hr = Math.floor(minute / 60);
  if (hr < 5) return 'Deep night';
  if (hr < 8) return 'Dawn';
  if (hr < 12) return 'Morning';
  if (hr < 14) return 'Midday';
  if (hr < 18) return 'Afternoon';
  if (hr < 21) return 'Evening';
  return 'Night';
}
function phase(minute: number, day = game.w.day) {
  const hr = minute / 60;
  const dusk = duskHour(day);
  const dawn = dawnHour(day);
  return hr < dawn - 0.5 || hr >= dusk + 2.5 ? 'night' : hr < dawn + 1 ? 'dawn' : hr >= dusk ? 'dusk' : 'day';
}

function button(label: string, title: string, onClick: () => void) {
  return h('button', { class: 'act', type: 'button', title, onclick: onClick }, label);
}

function refresh() {
  const w = game.w;
  const p = w.player;
  const scene = game.getScene();
  $('status').replaceChildren(
    `Day `,
    h('b', { text: String(w.day) }),
    ` ${game.clock} · `,
    h('span', { class: p.hp < p.maxHp / 3 ? 'low' : '', text: `${bar(p.hp, p.maxHp)} ${p.hp}/${p.maxHp}` }),
    ` · `,
    h('b', { text: String(p.gold) }),
    ` gold · ${p.food} food · ${p.herbs} feverwort`,
  );
  $('place').textContent = game.here.name.replace(/^the /, 'The ');
  const sky = scene?.kind === 'dungeon' ? `level ${scene.level}` : `${seasonOf(w.day)}${w.weather !== 'clear' ? `, ${w.weather}` : ''}`;
  // Your trade, and whether a shift is due.
  const job = careerOf(w);
  const shift = job && shiftHere(game, undefined);
  const work = job ? [h('div', { class: 'work', text: `${titleOf(job)} · ${tradeOf(job).name}, ${w.locations[job.loc].name}${shift && !shift.why ? ' · a shift is due' : job.lastShift === w.day ? ' · worked today' : w.day - job.lastShift >= 3 ? ` · not in for ${w.day - job.lastShift} days` : ''}` })] : [];
  $('when').replaceChildren(`${timeWords(w.minute)} · ${sky}`, ...(w.player.sneaking ? [h('b', { text: ' · sneaking' })] : []), ...(paused ? [h('b', { text: ' · paused' })] : []), ...(scene?.raiding ? [h('b', { class: 'alarm', text: ' · raiders in the streets!' })] : []), ...work);
  viewEl.dataset.phase = scene?.kind === 'dungeon' ? 'day' : phase(w.minute);

  // A gentle nudge: what you might do next.
  const step = nextStep(game);
  const nextEl = $('next');
  nextEl.hidden = !step;
  nextEl.replaceChildren(h('span', { class: 'label', text: 'Next · ' }), step ?? '');

  // Who's in sight — click someone to talk, click a foe to go and fight it.
  const sight = $('sight');
  sight.replaceChildren();
  for (const a of scene?.inSight() ?? []) {
    if (a.kind === 'npc') {
      const n = w.npcs[a.id];
      const doing = scene?.peopled && !a.ally ? scene.activity(n).label : '';
      const extra = [n.role, ...n.status.filter((s) => !['displaced', 'returned'].includes(s)), doing].filter(Boolean).join(', ');
      const open = n.request && n.request.progress < game.content.requests[n.request.kind].goal;
      const wants = open && !n.request!.accepted;
      const promised = open && n.request!.accepted;
      const done = n.request && !open;
      sight.append(
        h(
          'li',
          {},
          h('button', { class: 'who', title: `Talk to ${n.name}`, onclick: () => showConversation(ctx, n.id) }, h('span', { class: 'glyph', text: a.glyph }), h('span', { class: 'nm', text: n.name })),
          a.ally && n.fighter ? h('span', { class: 'hp', text: ` ${bar(n.fighter.hp, n.fighter.maxHp, 6)} with you` }) : null,
          h('span', { class: 'role', text: ` — ${extra}` }),
          wants ? h('span', { class: 'flag', text: ' wants a word' }) : done ? h('span', { class: 'flag', text: ' — tell them it’s done' }) : promised ? h('span', { class: 'role', text: ' (you gave your word)' }) : null,
        ),
      );
    } else {
      sight.append(
        h(
          'li',
          {},
          h('button', { class: 'who', title: `Go and fight ${a.name}`, onclick: () => startWalk(a.x, a.y) }, h('span', { class: 'glyph foe', text: a.glyph }), h('span', { class: 'nm', text: a.name })),
          h('span', { class: 'hp', text: ` ${bar(a.hp, a.maxHp, 6)}${a.fled ? ' fleeing' : a.awake ? '' : ' (unaware)'}` }),
        ),
      );
    }
  }
  if (!sight.children.length) sight.append(h('li', { class: 'role', text: scene?.kind === 'dungeon' ? 'Only darkness.' : 'No one.' }));

  // Who's in sight lives behind a button, like the journal and the pack.
  const seen = (scene?.inSight() ?? []).length;
  const wanting = (scene?.inSight() ?? []).some((a) => a.kind === 'npc' && w.npcs[a.id]?.request && !w.npcs[a.id].request!.accepted);
  $('nearby').hidden = store.get('emberveil:nearby') !== '1';
  const buttons = $('buttons');
  buttons.replaceChildren(
    ...(w.pending?.kind === 'mercy'
      ? [button('Spare', 'Spare their life', () => command('spare')), button('Kill', 'End it', () => command('kill'))]
      : []),
    button(`Nearby${wanting ? ' !' : ''} (${seen})`, 'Who and what is in sight (V)', toggleNearby),
    button('Journal', 'Tasks, people and the chronicle (J)', () => showJournal(ctx)),
    button('Pack', 'Eat, use feverwort (I)', () => showBag(ctx)),
    button('Skills', 'What you\'re good at, and what you can do (K)', () => showSkills(ctx)),
    button('Map', 'The region — travel (M)', () => showWorldMap(ctx)),
    ...(scene && (scene.kind === 'town' || scene.kind === 'interior') ? [button('Go to', 'Walk to a place in town (G)', showGoTo)] : []),
    button('Rest', 'Sleep until dawn', () => command('rest')),
    button('Saves', 'Save or load one of three slots', showSaves),
    button('Settings', 'Sound, music, look, zoom, text size (O)', showSettings),
    button('?', 'How to play and the keys (?)', showHelp),
  );

  if (scene) {
    $('card').hidden = true;
    mapEl.hidden = false;
    view.update(scene, phase(w.minute), w.weather);
    metrics = view.metrics;
    showEffects(scene);
    for (const s of scene.sounds) sound.play(s);
    scene.sounds = [];
    const air = scene.ambient();
    const inside = scene.kind === 'interior';
    const awake = inside ? scene.actors.filter((a) => a.kind === 'npc' && !/asleep|bed|resting/.test(scene.activity(w.npcs[a.id]).label)) : [];
    const hour = Math.floor(w.minute / 60);
    const fighting = scene.hostiles.some((m) => m.awake && !m.fled && Math.abs(m.x - scene.px) + Math.abs(m.y - scene.py) <= 8);
    const inn = inside && scene.plan?.kind === 'inn' && awake.length >= 2;
    const late = hour >= 23 || hour < 5;
    sound.mood({
      season: seasonOf(w.day),
      daytime: hour >= 6 && hour < 20,
      music: fighting ? 'fight' : scene.kind === 'dungeon' ? 'dungeon' : inn ? 'inn' : inside || late ? 'none' : scene.kind === 'wild' ? 'wild' : 'town',
      outdoors: scene.kind !== 'dungeon',
      underground: scene.kind === 'dungeon',
      indoors: inside,
      weather: w.weather,
      crowd: awake.length >= 2 ? awake.length : 0,
      anvil: inside && scene.plan?.kind === 'forge' && awake.some((a) => w.npcs[a.id].role === 'smith'),
      fireNear:
        [...air.sparks, ...air.embers, ...(air.flames ?? [])].some((f) => Math.abs(f.x - scene.px) + Math.abs(f.y - scene.py) <= 8) ||
        (inside && !!scene.plan?.lights.some((l) => (l.kind === 'hearth' || l.kind === 'forge') && Math.abs(l.x - scene.px) + Math.abs(l.y - scene.py) <= 7)),
    });
  } else {
    mapEl.hidden = true;
    const card = $('card');
    card.hidden = false;
    card.replaceChildren(h('h2', { text: game.here.name }), h('p', { text: game.here.blurb }));
  }
  drawCombat(scene);
}

// ---------- A fight: who's in it, what each foe means to do, and what you can do (1–9) ----------

interface CombatAction { label: string; why?: string; run: () => void }

/** The foe you'd act on: the one you're facing, or the nearest beside you. */
function combatTarget(scene: Scene) {
  const f = scene.facing;
  const beside = scene.hostiles.filter((m) => Math.abs(m.x - scene.px) + Math.abs(m.y - scene.py) === 1);
  return (f && beside.find((m) => m.x === scene.px + f[0] && m.y === scene.py + f[1])) ?? beside[0];
}

function combatActions(scene: Scene): CombatAction[] {
  const p = game.w.player;
  const t = combatTarget(scene);
  const out: CombatAction[] = [];
  out.push({ label: t ? `Strike ${t.name}` : 'Strike', why: t ? undefined : 'step up to a foe', run: () => t && scene.move(t.x - scene.px, t.y - scene.py) });
  if (t) for (const mv of movesOn(scene, t)) if (mv !== 'knockout') out.push({ label: ACTIONS[mv].name, run: () => doMove(scene, t, mv) });
  out.push({ label: 'Dodge', run: () => scene.dodge() });
  const potion = p.bag.find((it) => it.kind === 'potion');
  if (potion) out.push({ label: 'Drink a draught', run: () => (drink(game, potion.id), scene.endTurn(1)) });
  out.push({ label: `Eat (${p.food})`, why: !p.food ? 'no food' : p.hp >= p.maxHp ? 'not hurt' : undefined, run: () => (game.exec('eat'), scene.endTurn(1)) });
  out.push({ label: 'Hold still', run: () => scene.wait() });
  return out;
}

function drawCombat(scene: Scene | undefined) {
  const bar = $('combat');
  if (!scene?.inCombat || game.w.pending) return void (bar.hidden = true);
  bar.hidden = false;
  const p = game.w.player;
  const foes = scene.hostiles.filter((m) => m.awake && !m.fled && Math.hypot(m.x - scene.px, m.y - scene.py) <= 9).sort((a, b) => Math.hypot(a.x - scene.px, a.y - scene.py) - Math.hypot(b.x - scene.px, b.y - scene.py));
  const INTENT: Record<string, string> = { strike: 'will strike', close: 'closing in', flee: 'running', stunned: 'reeling' };
  const chip = (name: string, hp: number, max: number, note: string, you = false) =>
    h('span', { class: `chip${you ? ' you' : ''}` }, h('b', { text: name }), h('span', { class: 'hp' }, h('span', { style: `width:${Math.max(0, Math.round((hp / max) * 100))}%` })), h('i', { text: note }));
  const order = h('div', { class: 'order' }, chip('You', p.hp, p.maxHp, scene.dodging ? 'dodging' : 'your turn', true), ...foes.map((m) => chip(m.name.replace(/^an? /, ''), m.hp, m.maxHp, INTENT[scene.intentOf(m) ?? ''] ?? (scene.sees(m.x, m.y) ? '' : 'heard'))));
  const acts = combatActions(scene);
  const buttons = h('div', { class: 'acts' }, ...acts.map((a, i) => h('button', { class: 'act', disabled: !!a.why, title: a.why ?? '', onclick: () => act(a.run) }, h('span', { class: 'k', text: String(i + 1) }), a.why ? `${a.label} (${a.why})` : a.label)));
  bar.replaceChildren(order, buttons);
}

// ---------- Effects: floating damage numbers and a flash when you're hit ----------

function showEffects(scene: Scene) {
  if (!scene.effects.length) return;
  const { cw: w, ch } = metrics;
  const box = mapEl.getBoundingClientRect();
  const origin = viewEl.getBoundingClientRect();
  for (const e of scene.effects) {
    const el = h('span', { class: `fx fx-${e.kind}`, text: e.text });
    el.style.left = `${box.left - origin.left + (e.x - metrics.ox) * w}px`;
    el.style.top = `${box.top - origin.top + (e.y - metrics.oy) * ch - ch * 0.4}px`;
    fxEl.append(el);
    setTimeout(() => el.remove(), 900);
  }
  if (scene.effects.some((e) => e.kind === 'hurt')) {
    mapEl.classList.remove('hurt');
    void mapEl.offsetWidth; // restart the animation
    mapEl.classList.add('hurt');
  }
  scene.effects = [];
}

// ---------- Mouse: hover to inspect, click to walk ----------

function cellAt(e: MouseEvent) {
  const r = mapEl.getBoundingClientRect();
  return { x: Math.floor((e.clientX - r.left) / metrics.cw) + metrics.ox, y: Math.floor((e.clientY - r.top) / metrics.ch) + metrics.oy };
}

mapEl.addEventListener('mousemove', (e) => {
  const scene = game.getScene();
  const { x, y } = cellAt(e);
  const text = scene?.describe(x, y);
  if (!text) return void (tipEl.hidden = true);
  tipEl.textContent = text;
  tipEl.hidden = false;
  const tw = tipEl.offsetWidth;
  tipEl.style.left = `${Math.min(e.clientX + 14, window.innerWidth - tw - 8)}px`;
  tipEl.style.top = `${e.clientY + 18}px`;
});
mapEl.addEventListener('mouseleave', () => (tipEl.hidden = true));

let walking = 0;
function stopWalk() {
  clearTimeout(walking);
  walking = 0;
}

/** Walk toward a cell a step at a time; stop for anything worth stopping for. */
function startWalk(tx: number, ty: number) {
  stopWalk();
  const scene = game.getScene();
  if (!scene || game.w.pending) return;
  const loc = scene.loc;
  const step = () => {
    const s = game.getScene();
    if (!s || s !== scene || modalOpen()) return stopWalk(); // arrived somewhere else, or through a door
    const hp = game.w.player.hp;
    const foesBefore = s.inSight().filter((a) => a.kind === 'monster' && a.awake).length;
    let result = 'blocked';
    log(game.perform(() => (result = s.walkStep(tx, ty))));
    const foesAfter = s.inSight().filter((a) => a.kind === 'monster' && a.awake).length;
    const interrupted = result !== 'stepped' || game.getScene() !== s || s.opening || s.prompt || game.w.pending || game.w.player.hp < hp || foesAfter > foesBefore || game.w.player.location !== loc;
    if (interrupted) {
      stopWalk();
      if (result === 'blocked') log(['You can’t find a way there.']);
      return after();
    }
    after();
    // Brisk on a long way or a made road; slower for the last few steps, so you can see where you end up.
    const far = Math.abs(s.px - tx) + Math.abs(s.py - ty);
    const road = [':', '='].includes(s.grid.get(s.px, s.py));
    walking = window.setTimeout(step, far > 12 && road ? 28 : far > 6 ? 40 : 60);
  };
  walking = window.setTimeout(step, 0);
}

/** Every named place in town, nearest first: pick one and you walk there (and in, if it's a building). */
function showGoTo() {
  const scene = game.getScene();
  if (!scene || (scene.kind !== 'town' && scene.kind !== 'interior')) return log(['There are no streets to follow out here — click where you want to go.']);
  const town = scene.kind === 'interior' ? scene.parent! : scene;
  const t = town.town!;
  const w = game.w;
  const from = scene.kind === 'interior' ? (town.doorFronts[scene.building!] ?? { x: town.px, y: town.py }) : { x: scene.px, y: scene.py };
  const dist = (p: { x: number; y: number }) => Math.abs(p.x - from.x) + Math.abs(p.y - from.y);
  type Dest = { label: string; sub: string; at: { x: number; y: number } };
  const dests: Dest[] = [];
  const inside = new Set(Object.values(t.buildings));
  for (const [m, p] of Object.entries(town.points)) {
    const name = t.points[m];
    if (!name) continue;
    const building = t.buildings[m];
    if (!building && inside.has(name)) continue;
    if (!building && town.cellBuilding.has(town.grid.idx(p.x, p.y))) continue; // a spot inside a building (the inn counter)
    const mine = m === 'n' && w.flags[`house:${scene.loc}`] === 'n';
    const label = mine ? 'Your house' : name[0].toUpperCase() + name.slice(1);
    const who = Object.values(w.npcs).filter((n) => n.alive && n.home === scene.loc && (w.homes[n.id] ?? t.homes[n.id]) === m).map((n) => n.name);
    dests.push({ label, sub: building ? (who.length ? `home of ${who.slice(0, 3).join(', ')}${who.length > 3 ? '…' : ''}` : 'a building') : 'out in the open', at: building ? town.doors[m] ?? p : p });
  }
  for (const e of town.exits) dests.push({ label: `The road to ${w.locations[e.to]?.name ?? e.to}`, sub: 'leave town', at: e });
  dests.sort((a, b) => dist(a.at) - dist(b.at));
  const go = (d: Dest) => {
    closeModal();
    if (scene.kind === 'interior') {
      // Out of the door first, then on your way.
      game.leaveBuilding();
      after();
    }
    startWalk(d.at.x, d.at.y);
  };
  openModal(
    [
      h('h2', { text: `Go to… (${game.here.name})` }),
      h('p', { class: 'p-sub', text: 'Nearest first. You walk there, and in if it’s a building. Any key stops you.' }),
      h('div', { class: 'goto' }, ...dests.map((d) => h('button', { class: 'act goto-row', 'data-choice': true, onclick: () => go(d) }, h('span', { text: d.label }), h('span', { class: 'j-meta', text: ` — ${d.sub}` })))),
      h('p', {}, h('button', { class: 'act', onclick: closeModal }, 'Close')),
    ],
    { label: 'Go to' },
  );
}

mapEl.addEventListener('click', (e) => {
  const { x, y } = cellAt(e);
  const scene = game.getScene();
  if (scene && scene.grid.inside(x, y) && scene.seen[scene.grid.idx(x, y)]) startWalk(x, y);
});

// ---------- Keyboard ----------

const MOVES: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
};

document.addEventListener('keydown', (e) => {
  if (e.target === input) {
    if (e.key === 'Escape') input.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  tipEl.hidden = true;
  if (walking) stopWalk();
  if (modalOpen()) {
    if (modalKey(e)) e.preventDefault();
    return;
  }
  const scene = game.getScene();
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (scene?.prompt && (key === 'y' || key === 'Enter')) {
    e.preventDefault();
    return act(() => scene.confirm());
  }
  if (scene?.prompt && (key === 'n' || key === 'Escape')) {
    scene.prompt = undefined;
    return log(['You stay where you are.']);
  }
  const panels: Record<string, () => void> = { p: togglePause, k: () => showSkills(ctx), v: toggleNearby, n: showNote, g: showGoTo, j: () => showJournal(ctx), i: () => showBag(ctx), m: () => showWorldMap(ctx), '?': showHelp, o: showSettings, '`': () => showDev(ctx) };
  if (panels[key]) {
    e.preventDefault();
    return panels[key]();
  }
  if (key === '/') {
    e.preventDefault();
    return input.focus();
  }
  if (key === 'Enter') {
    e.preventDefault();
    return showActions(ctx, () => input.focus(), [
      ['Settings… (O)', showSettings],
      [sound.enabled ? 'Turn sound off' : 'Turn sound on', toggleSound],
      [view.look === 'art' ? 'Switch to ink glyphs' : 'Switch to pictures', toggleLook],
      ['Go to a place in town… (G)', showGoTo],
      ['Write a note for the maker… (N)', showNote],
    ]);
  }
  if (!scene) return;
  // In a fight, the number keys are your actions.
  if (scene.inCombat && /^[1-9]$/.test(key)) {
    const a = combatActions(scene)[Number(key) - 1];
    if (a && !a.why) {
      e.preventDefault();
      return act(a.run);
    }
  }
  const m = MOVES[key];
  if (m) {
    e.preventDefault();
    return act(() => scene.move(m[0], m[1]));
  }
  if (key === 'e') return act(() => scene.interact());
  if (key === 'f') return confirmBurn(ctx);
  if (key === 't') return act(() => game.exec('torch'));
  if (key === 'c') return act(() => game.exec('sneak'));
  if (key === ' ' || key === '.') {
    e.preventDefault();
    act(() => scene.wait());
  }
});

$('cmd').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = '';
  input.blur();
  closeModal();
  command(text);
});

// The touch pad: tap an arrow for a step, hold it to keep walking.
for (const b of document.querySelectorAll<HTMLButtonElement>('#pad button')) {
  let held = 0;
  const once = () => {
    const dir = b.dataset.dir!;
    if (dir === 'menu') return void (modalOpen() || showActions(ctx, () => input.focus(), [['Settings… (O)', showSettings], ['Go to a place in town… (G)', showGoTo]]));
    if (dir === 'map') return void (modalOpen() || showWorldMap(ctx));
    const scene = game.getScene();
    if (!scene || modalOpen() || scene.prompt) return false;
    if (dir === 'wait') return void act(() => scene.wait());
    if (dir === 'use') return void act(() => scene.interact());
    const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] as [number, number];
    const before = game.getScene();
    act(() => scene.move(m[0], m[1]));
    return game.getScene() === before && !scene.hostiles.length; // keep walking only while nothing happens
  };
  const stop = () => (clearInterval(held), (held = 0));
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stop();
    if (once() === true && ['up', 'down', 'left', 'right'].includes(b.dataset.dir!)) held = window.setInterval(() => once() !== true && stop(), 170);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
}

// Swipe on the map to walk: a short flick is a step, a long one a few steps, stopping if anything happens.
let swipe: { x: number; y: number; t: number } | undefined;
let swallowClick = false;
mapEl.addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  swipe = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: Date.now() } : undefined;
}, { passive: true });
mapEl.addEventListener('touchmove', (e) => {
  if (swipe) e.preventDefault(); // keep the page from scrolling under your thumb
}, { passive: false });
mapEl.addEventListener('touchend', (e) => {
  const start = swipe;
  swipe = undefined;
  const t = e.changedTouches[0];
  if (!start || !t) return;
  const dx = t.clientX - start.x;
  const dy = t.clientY - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 28 || Date.now() - start.t > 900) return; // a tap: let the click walk you there
  swallowClick = true;
  setTimeout(() => (swallowClick = false), 400);
  const [mx, my] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  const steps = Math.max(1, Math.min(6, Math.round(dist / 45)));
  for (let i = 0; i < steps; i++) {
    const scene = game.getScene();
    if (!scene || modalOpen() || scene.prompt || scene.hostiles.length) break;
    const before = game.getScene();
    act(() => scene.move(mx, my));
    if (game.getScene() !== before) break;
  }
});
mapEl.addEventListener('click', (e) => {
  if (swallowClick) (e.stopImmediatePropagation(), (swallowClick = false));
}, { capture: true });

window.addEventListener('resize', () => {
  const scene = game.getScene();
  if (scene) view.update(scene, phase(game.w.minute), game.w.weather);
});
// Redraw once the map font and tiles arrive, and when the colour scheme changes.
document.fonts?.ready.then(() => refresh());
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => refresh());

// ---------- Start ----------

if (game.w.day > 1 || game.w.minute !== 8 * 60) log([`Your chronicle continues: day ${game.w.day}, ${game.here.name}. (Type "new" to begin a fresh world.)`]);
else log(game.intro());
hint('walk');
after();
// A fresh world: first, who are you?
if (!game.w.player.look && game.w.day === 1) showCreation(game, () => after());

// Installable and playable offline — except while developing locally, where a cached copy would get in the way.
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    /* no offline copy, then: the game still plays */
  });
}

// ---------- The clock: the world goes on while you stand still ----------

type ClockSpeed = 'fast' | 'real' | 'slow' | 'off';
let clockTimer = 0;
let paused = false;
let lastSaved = 0;

/** One game minute every second (or half-second, or two), unless a window is open, you're mid-fight, or paused. */
function startClock() {
  window.clearInterval(clockTimer);
  const speed = (store.get('emberveil:clock') ?? 'real') as ClockSpeed;
  if (speed === 'off') return;
  clockTimer = window.setInterval(tickClock, { fast: 500, real: 1000, slow: 2000 }[speed]);
}

function tickClock() {
  if (paused || document.hidden || modalOpen() || walking || game.w.pending || game.w.ended) return;
  if (document.activeElement === input) return;
  const scene = game.getScene();
  if (!scene || scene.prompt || scene.inCombat) return;
  const lines = game.perform(() => scene.idle());
  if (lines.length) log(lines);
  if (game.asides.length) log(game.asides.splice(0));
  refresh();
  if (Date.now() - lastSaved > 10000) (save(), (lastSaved = Date.now()));
  // Someone came up to you while you stood there: open what they asked for.
  if (scene.opening && !modalOpen()) after();
}

function togglePause() {
  paused = !paused;
  log([paused ? '(Time stands still. P to let it run again.)' : '(Time runs on.)']);
  refresh();
}

startClock();
