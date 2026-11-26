// Odd jobs: ask someone at their work if they need a hand. A few hours' honest labour for a few coins and a
// little goodwill — bringing in a field, hauling ore, splitting logs, mending nets, serving tables, standing
// the night watch. Once a day per person. And at dusk the lamplighter may let you do the rounds yourself.

import type { NPC } from '../engine/types.ts';
import { clamp, remember } from '../engine/world.ts';
import { duskHour, seasonOf } from '../content/rules/calendar.ts';
import type { Game } from './game.ts';
import { lampCells, lamplighter } from './scene/lamps.ts';

interface Job {
  id: string;
  roles: string[];
  label: string;
  hours: number;
  pay: number;
  /** Hours of the day it can start. */
  from: number;
  to: number;
  ok?: (g: Game) => boolean;
  done: (g: Game, n: NPC) => string;
}

const JOBS: Job[] = [
  {
    id: 'fields', roles: ['farmer', 'farmhand'], label: 'Help in the fields', hours: 3, pay: 5, from: 7, to: 15,
    ok: (g) => seasonOf(g.w.day) !== 'winter',
    done: (g) => {
      const harvest = seasonOf(g.w.day) === 'autumn';
      g.here.food = clamp(g.here.food + (harvest ? 4 : 2), 0, 100);
      return harvest ? 'You spend the morning cutting and binding sheaves. Your back aches; the barn fills.' : 'You hoe rows and pull weeds until your hands are raw.';
    },
  },
  { id: 'ore', roles: ['miner'], label: 'Haul ore from the mine head', hours: 4, pay: 7, from: 7, to: 14, done: (g) => ((g.here.prosperity = clamp(g.here.prosperity + 1, 0, 100)), 'You push loaded carts from the mine head until your arms shake. Good iron, this.') },
  { id: 'carts', roles: ['carter'], label: 'Load the carts', hours: 2, pay: 4, from: 7, to: 16, done: () => 'Sacks and barrels up onto the cart, one after another.' },
  { id: 'logs', roles: ['woodcutter'], label: 'Split logs', hours: 2, pay: 3, from: 7, to: 17, done: () => 'Thock. Thock. The pile of split logs grows taller than you.' },
  { id: 'nets', roles: ['fisher', 'netmaker'], label: 'Mend nets', hours: 2, pay: 3, from: 7, to: 18, done: () => 'You sit on the shore knotting torn mesh, fingers stinking of fish.' },
  { id: 'bellows', roles: ['smith'], label: 'Work the bellows', hours: 2, pay: 4, from: 8, to: 17, done: () => 'You pump the bellows while the forge roars white. Sweat runs into your eyes.' },
  { id: 'sacks', roles: ['miller'], label: 'Carry flour sacks', hours: 2, pay: 4, from: 7, to: 16, done: () => 'Up the ladder, down the ladder. You are floury to the elbow.' },
  { id: 'dough', roles: ['baker'], label: 'Knead the dough', hours: 2, pay: 3, from: 5, to: 10, done: () => 'You knead and fold until the dough is smooth as skin. The first loaves come out golden.' },
  { id: 'tables', roles: ['innkeeper'], label: 'Serve tables tonight', hours: 3, pay: 5, from: 17, to: 21, done: () => 'You carry ale and stew till late. Someone tries to pinch you; someone else tips you.' },
  { id: 'flock', roles: ['shepherd'], label: 'Help with the flock', hours: 3, pay: 4, from: 7, to: 15, done: () => 'You chase strays back through the gate, twice. The dog does most of the work.' },
  {
    id: 'watch', roles: ['captain', 'guard'], label: 'Stand the night watch', hours: 4, pay: 6, from: 19, to: 22,
    done: (g) => ((g.w.threats.bandits = clamp((g.w.threats.bandits ?? 0) - 1)), (g.w.flags[`patrol:${g.here.id}`] = g.w.day + 2), 'You walk the dark streets with a lantern until midnight. Nothing stirs — this time.'),
  },
];

const hourOf = (g: Game) => g.w.minute / 60;
const doneToday = (g: Game, n: NPC) => g.w.flags[`job:${n.id}`] === g.w.day;

/** Work this person can offer you right now. */
export function jobsFor(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  if (n.location !== g.w.player.location || n.traits.includes('child')) return [];
  const out: Array<{ key: string; label: string; enabled: boolean }> = [];
  const h = hourOf(g);
  for (const j of JOBS) {
    if (!j.roles.includes(n.role) || h < j.from || h >= j.to || (j.ok && !j.ok(g))) continue;
    const busy = g.mapMode ? g.getScene() : undefined;
    const why = busy?.blazes.size ? " — not while there's a fire" : busy?.raid ? ' — not with raiders about' : doneToday(g, n) ? ' — not again today' : n.opinion < -20 ? " — they won't have you" : '';
    out.push({ key: `job:${j.id}`, label: `"Need a hand?" [${j.label}: ${j.hours} hours, ${j.pay} gold${why}]`, enabled: !why });
  }
  // The lamp rounds, at dusk.
  const scene = g.mapMode ? g.getScene() : undefined;
  if (scene?.kind === 'town' && lamplighter(scene)?.id === n.id && h >= duskHour(g.w.day) - 1.5 && h < 21 && g.w.flags[`lampjob:${scene.loc}`] !== g.w.day && lampCells(scene).some((i) => !scene.lit.has(i))) {
    out.push({ key: 'job:lamps', label: `"Let me do the lamp rounds tonight." [Light every street lamp before eleven: 4 gold]`, enabled: n.opinion >= -20 });
  }
  return out;
}

/** Do the work. Returns false if it wasn't a job. */
export function doJob(g: Game, n: NPC, key: string): boolean {
  if (!key.startsWith('job:')) return false;
  const id = key.slice(4);
  if (id === 'lamps') {
    g.w.flags[`lampjob:${g.w.player.location}`] = g.w.day;
    g.say(`${n.name} hands you the long taper. "Every lamp, mind. Before the inn shuts. Four gold when it's done."`);
    return true;
  }
  const j = JOBS.find((x) => x.id === id);
  if (!j) return false;
  g.w.flags[`job:${n.id}`] = g.w.day;
  g.tick(j.hours * 60);
  g.w.player.gold += j.pay;
  remember(g.w, n, { weight: 4, text: 'you worked alongside me for a day', id: `job:${g.w.day}` });
  g.say(j.done(g, n), `${n.name} pays you ${j.pay} gold. "Good work. Come back any time."`);
  g.getScene()?.refresh();
  return true;
}

/** Called when you light a lamp: if you're doing the rounds and that was the last, you're paid. */
export function lampJobCheck(g: Game) {
  const scene = g.getScene();
  if (!scene || scene.kind !== 'town') return;
  const key = `lampjob:${scene.loc}`;
  if (g.w.flags[key] === undefined) return;
  if (g.w.flags[key] !== g.w.day) return void delete g.w.flags[key]; // an old night's job, long lapsed
  if (lampCells(scene).every((i) => scene.lit.has(i))) {
    delete g.w.flags[key];
    g.w.player.gold += 4;
    const keeper = lamplighter(scene);
    if (keeper) remember(g.w, keeper, { weight: 5, text: 'you did my lamp rounds for me', id: `lamps-done:${g.w.day}` });
    g.say(`That's every lamp in ${g.here.name} lit. ${keeper ? `${keeper.name} finds you and counts out 4 gold. "Not bad for a first night."` : 'You keep the 4 gold you were promised.'}`);
  } else if (lampJobLapsed(g)) {
    delete g.w.flags[key];
    g.say("It's late, and some of the lamps are still dark. No pay for half a job.");
  }
}

/** Past eleven (or morning already, or a later day altogether): the night's rounds are over. */
export const lampJobLapsed = (g: Game) => {
  const h = g.w.minute / 60;
  const taken = g.w.flags[`lampjob:${g.w.player.location}`];
  return taken !== g.w.day || h >= 23 || h < duskHour(g.w.day) - 1.5;
};
