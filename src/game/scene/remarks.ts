// Your companion talks as you go: about the people you pass (their own family, old friends, the one
// they can't stand, someone who looks troubled), about the weather, the dark, a hungry town, a festival.
// Now and then — not every step — and never the same thing twice in a few days.

import { living } from '../../engine/world.ts';
import { companionOf, companionSays } from '../companion.ts';
import { manhattan } from './util.ts';
import type { Scene } from '../scene.ts';

const lastTurn = new WeakMap<Scene, number>();
const QUIET_TURNS = 35; // at least this many steps between remarks
const FORGET_DAYS = 6; // before the same remark can come round again

/** Maybe say something about what's around you. Called as your companion follows you. */
export function remark(scene: Scene) {
  const g = scene.g;
  const w = g.w;
  const c = companionOf(g);
  const a = scene.allyActor;
  if (!c || !a || scene.hostiles.length || w.pending) return;
  if (scene.turnNo - (lastTurn.get(scene) ?? -QUIET_TURNS) < QUIET_TURNS || !g.rng.chance(0.15)) return;
  const said = (key: string) => {
    const d = w.flags[`said:${c.id}:${key}`];
    return typeof d === 'number' && w.day - d < FORGET_DAYS;
  };
  const options: Array<{ key: string; text: string }> = [];
  const add = (key: string, text: string) => !said(key) && options.push({ key, text });

  // People close by.
  for (const x of scene.actors) {
    if (x.kind !== 'npc' || x.ally || manhattan(x, a) > 4 || !scene.visible[scene.grid.idx(x.x, x.y)]) continue;
    const n = w.npcs[x.id];
    if (!n?.alive || n.status.includes('bandit')) continue;
    const b = c.bonds[n.id] ?? 0;
    const k = (what: string) => `${what}:${n.id}`;
    if (c.spouse === n.id) add(k('spouse'), `"${n.name}! Don't look so surprised — I said I'd be back."`);
    else if (c.kin.includes(n.id)) add(k('kin'), `"There's ${n.name} — family. Go on, say hello. They'll want a look at you."`);
    else if (b >= 60) add(k('love'), `"${n.name}. Do I look all right? Don't answer that."`);
    else if (b >= 25) add(k('friend'), `"${n.name}'s good people. Known them since we were small."`);
    else if (b <= -45) add(k('foe'), `"Don't make me talk to ${n.name}. Please."`);
    else if (b <= -15) add(k('cool'), `"${n.name}. Hm. Let's keep walking."`);
    if (n.request && !n.request.accepted) add(k('worried'), `"${n.name} looks worried. Something's wrong there — ask them."`);
    if (n.status.includes('sick')) add(k('sick'), `"${n.name} looks poorly. Someone ought to fetch the healer."`);
    if (n.traits.includes('gossip')) add(k('gossip'), `"Mind what you say near ${n.name}. The whole valley'll know by supper."`);
    if (n.opinion <= -30) add(k('glare'), `"${n.name}'s giving you a look. What did you do to them?"`);
    else if (n.opinion >= 60) add(k('fond'), `"${n.name} lights up when they see you. You've a friend there."`);
  }

  // The day, the place.
  const here = g.here;
  if (w.weather === 'rain') add('rain', '"We\'ll be soaked through by noon."');
  if (w.weather === 'storm') add('storm', '"This is no weather to be out in. Just so you know."');
  if (w.weather === 'snow') add('snow', '"Snow. I can\'t feel my toes."');
  if (w.weather === 'fog') add('fog', '"Can\'t see a thing. Stay where I can hear you."');
  if (scene.night && scene.kind === 'wild') add(`dark:${scene.loc}`, '"I don\'t like these roads after dark."');
  if (scene.festive) add(`festive:${scene.loc}`, '"Music! Come on — one dance. Just one."');
  if (here.kind === 'village' && here.food < 25) add(`hungry:${here.id}`, `"${here.name}'s going hungry. You can see it in their faces."`);
  if (here.kind === 'village' && here.prosperity >= 70) add(`rich:${here.id}`, `"${here.name}'s doing well for itself. New thatch everywhere."`);
  const buried = w.graves.find((gr) => gr.loc === scene.loc && (c.kin.includes(gr.npc) || (c.bonds[gr.npc] ?? 0) >= 40));
  if (buried) add(`grave:${buried.npc}`, `"${w.npcs[buried.npc]?.name ?? 'Someone I loved'} is buried here. I come by when I can."`);
  if (living(w).some((n) => n.status.includes('leader') && n.location === scene.loc)) add(`chief:${scene.loc}`, '"Keep your head down. Their chief is close."');

  const pick = g.rng.pick(options);
  if (!pick) return;
  lastTurn.set(scene, scene.turnNo);
  w.flags[`said:${c.id}:${pick.key}`] = w.day;
  companionSays(g, scene, pick.text);
}
