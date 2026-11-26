// The first hour: a few small things that teach the game by doing them. Someone in Ashford greets you;
// you buy food at the stalls; you take on what someone asks; you win your first fight. Each step shows
// in the "Next" line until you've done it, and someone says a word when you have. Only for new worlds,
// and it never blocks anything — do things in any order, or ignore it entirely.

import type { NPC, WorldState } from '../engine/types.ts';
import { living, record } from '../engine/world.ts';
import type { Game } from './game.ts';

interface Beat {
  id: string;
  /** What to do, for the Next line. */
  next: (g: Game, greeter: NPC | undefined) => string;
  done: (g: Game) => boolean;
  /** Said once it's done. */
  then: (g: Game, greeter: NPC | undefined) => string[];
  /** Done already, or can't be done here — skip it. */
  skip?: (g: Game) => boolean;
}

const snap = (w: WorldState) => w.flags.openingSnap as string | undefined;

const BEATS: Beat[] = [
  {
    id: 'greet',
    next: (_, n) => (n ? `${n.name} is waving you over. Stand beside them and press E (or click them, or their name on the right).` : 'Stand beside someone and press E to talk to them.'),
    // Done when you've spoken to whoever was waving you over (or anyone, if they're not about).
    done: (g) => {
      const id = g.w.flags.greeter;
      const greeter = typeof id === 'string' ? g.w.npcs[id] : undefined;
      return greeter?.alive && greeter.location === g.w.player.location ? g.w.player.met.includes(greeter.id) : g.w.player.met.length > 0;
    },
    then: (g, n) => {
      g.w.player.food += 1;
      return [`${n?.name ?? 'They'} presses a heel of bread into your hand. "For the road. You'll want more than that — the stalls in the square sell food. Stand beside one and press E."`];
    },
  },
  {
    id: 'trade',
    next: () => 'Buy some food at a market stall in the square: stand beside a stall and press E (the key icon shows over it), then choose what to buy.',
    done: (g) => {
      const [food, bag] = (snap(g.w) ?? '0,0').split(',').map(Number);
      return g.w.player.food > food || g.w.player.bag.length > bag;
    },
    then: () => ['(Eat from your pack with I when you\'re hurt or hungry. Food keeps you on your feet.)'],
  },
  {
    id: 'promise',
    next: (g) => {
      const asker = askerHere(g);
      return asker ? `${asker.name} wants a word — talk to them, and promise to help.` : 'People ask for help when they need it. Look for “wants a word” on the right.';
    },
    done: (g) => living(g.w).some((n) => n.request?.accepted) || g.w.flags.firstDone !== undefined,
    skip: (g) => !living(g.w).some((n) => n.request && !n.request.accepted),
    then: () => ['(Your journal, J, keeps every promise and how long you have. Keep your word and people remember it. So do they if you don\'t.)'],
  },
  {
    id: 'fight',
    next: () => 'Win a fight. Wolves prowl the Whisperwood, north of Ashford — walk into one to strike. (M for the map.)',
    done: (g) => g.w.flags.firstWin !== undefined,
    then: () => ['(Wounded beasts may run. Rest at an inn, eat, or chew feverwort to heal. A sword from the forge in Millbrook helps.)'],
  },
];

function askerHere(g: Game): NPC | undefined {
  return living(g.w).find((n) => n.location === g.w.player.location && n.request && !n.request.accepted);
}

function greeterOf(w: WorldState): NPC | undefined {
  const here = w.player.location;
  const edda = w.npcs.edda;
  if (edda?.alive && edda.location === here) return edda;
  return living(w).find((n) => n.location === here && n.age >= 18 && !n.status.includes('bandit'));
}

/** Start the first hour, for a brand-new world. */
export function beginOpening(g: Game) {
  const w = g.w;
  w.flags.opening = 0;
  const greeter = greeterOf(w);
  if (greeter) w.flags.greeter = greeter.id;
  snapshot(w);
}

function snapshot(w: WorldState) {
  w.flags.openingSnap = `${w.player.food},${w.player.bag.length}`;
}

/** Called as time passes: notice what you've done, and move the opening along. */
export function tendOpening(g: Game) {
  const w = g.w;
  let i = w.flags.opening;
  if (typeof i !== 'number' || i >= BEATS.length) return;
  const greeter = typeof w.flags.greeter === 'string' ? w.npcs[w.flags.greeter] : undefined;
  while (i < BEATS.length && (BEATS[i].done(g) || BEATS[i].skip?.(g))) {
    if (BEATS[i].done(g)) g.aside(...BEATS[i].then(g, greeter));
    i++;
    snapshot(w);
  }
  w.flags.opening = i;
  if (i >= BEATS.length) {
    record(w, 'You found your feet in the valley.');
    g.aside("(You've found your feet. The Next line on the right keeps suggesting things to do — or go where you like. The world won't wait.)");
  }
}

/** The opening's next step, if it's still going. */
export function openingStep(g: Game): string | undefined {
  const w = g.w;
  const i = w.flags.opening;
  if (typeof i !== 'number' || i >= BEATS.length) return undefined;
  const greeter = typeof w.flags.greeter === 'string' ? w.npcs[w.flags.greeter] : undefined;
  return `${i + 1} of ${BEATS.length} · ${BEATS[i].next(g, greeter?.alive ? greeter : undefined)}`;
}
