// Torches. There's no glow about you unless you carry a flame: light a torch (T) and it throws a warm
// pool of light a few steps round you — enough to see by in the dark of a barrow, or to walk the lanes
// after the lamps are out — and burns down over four hours. You start with three; the market sells more.

import type { WorldState } from '../engine/types.ts';
import type { Game } from './game.ts';

export const TORCH_MINUTES = 4 * 60;

export const torchLit = (w: WorldState) => !!w.player.torch?.lit && w.player.torch.left > 0;
export const spareTorches = (w: WorldState) => w.player.goods.torch ?? 0;

/** Light one (the one in your hand if it has life left, or a fresh one from your pack), or put it out. */
export function toggleTorch(g: Game) {
  const p = g.w.player;
  if (torchLit(g.w)) {
    p.torch!.lit = false;
    return g.say(`You put the torch out and stow it. (${Math.ceil(p.torch!.left / 60)} hour${p.torch!.left > 60 ? 's' : ''} of burning left in it.)`);
  }
  if (p.torch && p.torch.left > 0) {
    p.torch.lit = true;
    return g.say('You light your torch again. Warm light jumps up around you.');
  }
  if (!spareTorches(g.w)) return g.say("You've no torches. The market sells them.");
  p.goods.torch -= 1;
  p.torch = { lit: true, left: TORCH_MINUTES };
  g.say(`You strike a light to a fresh torch. It catches, spitting, and the dark draws back. (${spareTorches(g.w)} left in your pack.)`);
}

/** Time passes: a lit torch burns down. Returns a line if it went out. */
export function burnTorch(w: WorldState, minutes: number): string | undefined {
  const t = w.player.torch;
  if (!t?.lit) return undefined;
  t.left -= minutes;
  if (t.left > 0) return undefined;
  delete w.player.torch;
  return `Your torch gutters and goes out.${(w.player.goods.torch ?? 0) ? ' (T to light another.)' : ' That was your last.'}`;
}
