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

/**
 * Stand right next to someone, wherever they are in this town: in the street, or inside a building (you
 * go in by its door). Puts you there directly — tests about walking itself use walkTo — so the clock
 * doesn't run on while you chase them about.
 */
export function walkBeside(g: Game, id: string): boolean {
  let s = g.getScene()!;
  if (s.kind === 'interior' && !s.actors.some((a) => a.id === id)) {
    g.leaveBuilding();
    s = g.getScene()!;
  }
  if (s.kind === 'town' && !s.actors.some((a) => a.id === id)) {
    const pt = s.indoors.get(id);
    if (!pt || !s.doorFronts[pt]) return false;
    [s.px, s.py] = [s.doorFronts[pt].x, s.doorFronts[pt].y];
    g.enterBuilding(pt);
    s = g.getScene()!;
  }
  const a = s.actors.find((x) => x.id === id);
  if (!a) return false;
  const spot = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y));
  if (!spot) return false;
  [s.px, s.py] = [spot.x, spot.y];
  s.updateView();
  return true;
}
