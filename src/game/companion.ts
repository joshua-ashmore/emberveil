// A companion: someone who trusts you enough to travel with you. They follow you everywhere, fight
// beside you, say what they think — and think about what you do. Crimes they dislike cost you their
// regard; hurt their family and they leave. If they fall, they're gone for good.

import { trustOf } from './approach.ts';
import type { NPC } from '../engine/types.ts';
import { clamp, record, remember, tag, untag } from '../engine/world.ts';
import type { CrimeKind } from './crime.ts';
import type { Game } from './game.ts';
import { assignThread } from './bonds.ts';
import type { Scene } from './scene.ts';

const KEEPS_TOWN_RUNNING = ['elder', 'priest', 'captain', 'healer', 'innkeeper', 'smith', 'peddler'];

export function companionOf(g: Game): NPC | undefined {
  const id = g.w.player.companion;
  const c = id ? g.w.npcs[id] : undefined;
  return c?.alive ? c : undefined;
}

/** Can this person come with you? Returns a reason if not. */
export function whyNot(g: Game, n: NPC): string | undefined {
  if (n.traits.includes('child')) return "They're a child.";
  if (KEEPS_TOWN_RUNNING.includes(n.role)) return `${n.name} can't leave — the town needs its ${n.role}.`;
  if (n.status.includes('bandit')) return 'Not while they ride with the Hollow.';
  if (companionOf(g)) return `${companionOf(g)!.name} is already with you.`;
  if (trustOf(g.w, n) < 30) return `${n.name} doesn't trust you enough yet.${n.opinion >= 15 ? ' (Reason with them — it might tip it.)' : ''}`;
  return undefined;
}

export function recruit(g: Game, n: NPC) {
  const brave = n.traits.includes('brave');
  const hunter = n.role === 'hunter';
  n.fighter = { hp: 22 + (brave ? 8 : 0) + (hunter ? 4 : 0), maxHp: 22 + (brave ? 8 : 0) + (hunter ? 4 : 0), attack: 3 + (brave ? 1 : 0) + (hunter ? 2 : 0) };
  tag(n, 'companion');
  g.w.player.companion = n.id;
  n.location = g.w.player.location;
  record(g.w, `${n.name} left ${g.w.locations[n.home]?.name ?? 'home'} to travel with you.`);
  assignThread(g.w, n);
}

export function dismiss(g: Game, why: string) {
  const c = companionOf(g);
  if (!c) return;
  untag(c, 'companion');
  delete g.w.player.companion;
  c.location = c.home;
  g.say(`${c.name}: ${why}`, `(${c.name} heads home to ${g.w.locations[c.home]?.name ?? 'the valley'}.)`);
  record(g.w, `${c.name} stopped travelling with you.`);
}

/** Say something, as a floating line over them and in the log. */
export function companionSays(g: Game, scene: Scene | undefined, text: string) {
  const c = companionOf(g);
  if (!c) return;
  const a = scene?.actors.find((x) => x.id === c.id);
  if (a && scene) scene.barks.set(a.id, { text: text.replace(/^"|"$/g, ''), until: scene.turnNo + 5 });
  g.say(`${c.name}: ${text}`);
}

/** How your companion takes what you just did. */
export function companionReacts(g: Game, scene: Scene | undefined, kind: CrimeKind, victim?: NPC) {
  const c = companionOf(g);
  if (!c || !scene?.actors.some((a) => a.id === c.id)) return;
  const kin = victim && (c.kin.includes(victim.id) || c.spouse === victim.id);
  if (kin) {
    remember(g.w, c, { weight: -60, text: `you ${kind === 'murder' ? 'killed' : 'turned on'} ${victim!.name}, my own family`, id: `kin:${victim!.id}` });
    return dismiss(g, `"${victim!.name}? My own family? Get away from me."`);
  }
  const petty = kind === 'pickpocket' || kind === 'theft' || kind === 'trespass';
  if (petty && c.traits.includes('desperate')) {
    c.opinion = clamp(c.opinion + 2, -100, 100);
    if (g.rng.chance(0.5)) companionSays(g, scene, '"Ha. Needs must."');
    return;
  }
  const cost = { trespass: 3, pickpocket: 5, theft: 8, assault: 15, arson: 20, murder: 30 }[kind];
  remember(g.w, c, { weight: -cost, text: kind === 'arson' ? 'you set a fire in front of me' : `you ${kind === 'murder' ? 'killed' : kind === 'assault' ? 'attacked' : 'robbed'} ${victim?.name ?? 'someone'} in front of me`, id: `seen:${kind}:${victim?.id ?? 'x'}:${g.w.day}` });
  companionSays(g, scene, kind === 'arson' ? '"Are you mad? Put it out!"' : kind === 'murder' ? '"What have you done?"' : petty ? '"I didn\'t see that. I didn\'t."' : '"Stop! This isn\'t who I thought you were."');
  if (c.opinion < 5) dismiss(g, '"I can\'t follow you any more. I\'m going home."');
}

/** Approval for doing good. */
export function companionApproves(g: Game, scene: Scene | undefined, why: string) {
  const c = companionOf(g);
  if (!c) return;
  remember(g.w, c, { weight: 3, text: why, id: `approve:${g.w.day}:${why}` });
  if (g.rng.chance(0.6)) companionSays(g, scene, g.rng.pick(['"That was good of you."', '"I\'m glad I came."', '"You\'re all right, you know that?"'])!);
}

const ARRIVE: Record<string, string> = {
  ashford: '"Ashford. Smells like home."',
  millbrook: '"Millbrook. Mind your purse."',
  thornwick: '"Thornwick! Smell that smoked eel."',
  whisperwood: '"Listen. Wolves, somewhere."',
  hollow: '"Stay close. I mean it."',
  barrow: '"I hate this place. I always have."',
  emberdeep: '"It\'s warm down here. Too warm."',
  stones: '"The old stones. My gran said not to come here after dark."',
  highmoor: '"Highmoor. Even the air tastes of iron up here."',
  pass: '"The pass. Watch the rocks — and the people on them."',
  crag: '"Can you smell that? Like a smithy gone wrong. It\'s in there."',
};
export const arrivalLine = (loc: string) => ARRIVE[loc];
