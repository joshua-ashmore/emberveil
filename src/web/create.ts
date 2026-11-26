// Who are you? Name yourself and choose how you look before the story starts: skin, build, hair and its
// colour, a beard or not, the colours you wear. A live portrait shows you as the valley will see you.

import type { Look } from '../engine/types.ts';
import { CLOTHES, HAIR_COLOURS, HAIR_STYLES, SKINS, defaultPlayerLook } from '../game/looks.ts';
import type { Game } from '../game/game.ts';
import { person } from './art/figures.ts';
import { h } from './dom.ts';
import { closeModal, openModal } from './modal.ts';

const NAMES = ['Aren', 'Brynn', 'Cass', 'Dell', 'Emry', 'Fenn', 'Gale', 'Hollis', 'Ives', 'Jem', 'Kestrel', 'Linn', 'Merrit', 'Nyle', 'Orrin', 'Perrin', 'Quinn', 'Rowan', 'Sorrel', 'Teague', 'Wren-of-the-road'];

export function showCreation(game: Game, done: () => void) {
  const look: Look = { ...(game.w.player.look ?? defaultPlayerLook()) };
  let name = game.w.player.name ?? '';
  const portrait = h('canvas', { class: 'create-portrait', width: 96, height: 96, 'aria-label': 'How you look' }) as HTMLCanvasElement;
  const paint = () => {
    const x = portrait.getContext('2d')!;
    x.clearRect(0, 0, 96, 96);
    x.imageSmoothingEnabled = false;
    x.drawImage(person(look, {}, "down"), 0, 0, 96, 96);
  };
  const swatches = (label: string, colours: readonly string[], get: () => number, set: (i: number) => void) => {
    const row = h('div', { class: 'create-row', role: 'radiogroup', 'aria-label': label });
    const draw = () =>
      row.replaceChildren(
        h('span', { class: 'create-label', text: label }),
        ...colours.map((c, i) =>
          h('button', {
            class: `swatch${get() === i ? ' on' : ''}`,
            style: `background:${c}`,
            role: 'radio',
            'aria-checked': get() === i ? 'true' : 'false',
            'aria-label': `${label} ${i + 1}`,
            onclick: () => (set(i), draw(), paint()),
          }),
        ),
      );
    draw();
    return row;
  };
  const choices = <T extends string>(label: string, opts: readonly T[], get: () => T, set: (v: T) => void) => {
    const row = h('div', { class: 'create-row', role: 'radiogroup', 'aria-label': label });
    const draw = () =>
      row.replaceChildren(
        h('span', { class: 'create-label', text: label }),
        ...opts.map((o) => h('button', { class: `act chip${get() === o ? ' on' : ''}`, role: 'radio', 'aria-checked': get() === o ? 'true' : 'false', onclick: () => (set(o), draw(), paint()) }, o)),
      );
    draw();
    return row;
  };
  const nameIn = h('input', { class: 'create-name', value: name, placeholder: 'Your name', 'aria-label': 'Your name', maxlength: '24' }) as HTMLInputElement;
  nameIn.addEventListener('input', () => (name = nameIn.value));
  const rows = () => [
    choices('Build', ['slim', 'broad'] as const, () => look.build as 'slim' | 'broad', (v) => (look.build = v)),
    swatches('Skin', SKINS, () => look.skin, (i) => (look.skin = i)),
    choices('Hair', HAIR_STYLES, () => look.hair as (typeof HAIR_STYLES)[number], (v) => (look.hair = v)),
    swatches('Hair colour', HAIR_COLOURS, () => look.hairColour, (i) => (look.hairColour = i)),
    choices('Beard', ['no', 'yes'] as const, () => (look.beard ? 'yes' : 'no'), (v) => (look.beard = v === 'yes')),
    swatches('Shirt', CLOTHES, () => look.top, (i) => (look.top = i)),
    swatches('Breeches', CLOTHES, () => look.bottom, (i) => (look.bottom = i)),
  ];
  const body = h('div', { class: 'create-rows' }, ...rows());
  const random = () => {
    const r = (n: number) => Math.floor(Math.random() * n);
    Object.assign(look, { skin: r(SKINS.length), hair: HAIR_STYLES[r(HAIR_STYLES.length)], hairColour: r(HAIR_COLOURS.length), build: r(2) ? 'slim' : 'broad', top: r(CLOTHES.length), bottom: r(CLOTHES.length), beard: r(4) === 0 });
    if (!name) (name = NAMES[r(NAMES.length)]), (nameIn.value = name);
    body.replaceChildren(...rows());
    paint();
  };
  const begin = () => {
    game.w.player.look = { ...look };
    const n = name.trim();
    if (n) game.w.player.name = n;
    closeModal();
  };
  openModal(
    [
      h('h2', { text: 'Who are you?' }),
      h('p', { class: 'p-sub', text: 'You come to Ashford with a knife, a pack and twenty gold. How will the valley know you?' }),
      h('div', { class: 'create' }, h('div', { class: 'create-left' }, portrait, nameIn, h('button', { class: 'act', onclick: random }, 'Surprise me')), body),
      h('div', { class: 'p-actions' }, h('button', { class: 'act primary', onclick: begin }, 'Begin')),
    ],
    { label: 'Who are you?', onClose: done },
  );
  paint();
}
