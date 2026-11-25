// Shared helpers for the test suite: make a game, walk somewhere, stand next to someone.
import { content } from '../src/content/index.ts';
import { DIRS, distanceField } from '../src/engine/map.ts';
import type { Point } from '../src/engine/map.ts';
import { Game } from '../src/game/game.ts';

export { content };

export function newGame(seed: number, at?: string, minute?: number): Game {
  const g = Game.newGame(content, seed);
  g.mapMode = true;
  if (minute !== undefined) g.w.minute = minute;
  if (at) moveTo(g, at);
  g.getScene();
  return g;
}

/** Put the player somewhere directly (no travel time). */
export function moveTo(g: Game, loc: string) {
  g.w.player.location = loc;
  delete g.w.player.pos;
  delete g.w.player.inside;
  g.getScene();
}

/** Walk a step at a time toward a point (or until next to it, if it's solid). Returns true if arrived. */
export function walkTo(g: Game, t: Point, max = 400): boolean {
  const start = g.getScene()!;
  for (let i = 0; i < max; i++) {
    const s = g.getScene()!;
    if (s !== start) return true; // through a door
    if (s.px === t.x && s.py === t.y) return true;
    const f = distanceField(s.grid, t, (x, y) => s.passable(x, y) || (x === t.x && y === t.y));
    const d = f[s.grid.idx(s.px, s.py)];
    if (d === 1 && (s.actorAt(t.x, t.y) || !s.passable(t.x, t.y))) return true;
    const step = DIRS.find(([dx, dy]) => f[s.grid.idx(s.px + dx, s.py + dy)] === d - 1 && !s.actorAt(s.px + dx, s.py + dy));
    g.perform(() => (step ? s.move(step[0], step[1]) : s.wait()));
    s.opening = undefined;
  }
  return false;
}

export function walkBeside(g: Game, id: string): boolean {
  for (let i = 0; i < 40; i++) {
    const s = g.getScene()!;
    const a = s.actors.find((x) => x.id === id);
    if (!a) {
      // Indoors somewhere: go in after them (or out, if you're in the wrong building).
      const pt = s.kind === 'town' ? s.indoors.get(id) : undefined;
      if (s.kind === 'interior') walkTo(g, s.plan!.entrance, 80);
      else if (pt) walkTo(g, s.doors[pt], 200);
      else return false;
      continue;
    }
    if (Math.abs(a.x - s.px) + Math.abs(a.y - s.py) === 1) return true;
    walkTo(g, { x: a.x, y: a.y }, 15);
  }
  return false;
}
