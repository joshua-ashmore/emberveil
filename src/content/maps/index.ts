import type { DungeonDef, TownDef, WildDef } from '../../engine/map.ts';
import { ashfordTown } from './ashford.ts';
import { barrow } from './barrow.ts';
import { emberdeep } from './emberdeep.ts';
import { hollow } from './hollow.ts';
import { millbrookTown } from './millbrook.ts';
import { stones } from './stones.ts';
import { thornwickTown } from './thornwick.ts';
import { whisperwood } from './whisperwood.ts';
import { crag, highmoorTown, pass } from './highlands.ts';

/** Every town is grown from the world seed. */
export const towns: Record<string, (seed: number) => TownDef> = { ashford: ashfordTown, millbrook: millbrookTown, thornwick: thornwickTown, highmoor: highmoorTown };
export const dungeons: Record<string, DungeonDef> = { barrow, emberdeep, crag };
export const wilds: Record<string, WildDef> = { whisperwood, hollow, stones, pass };

/** The town plan for a location (hand-drawn, or generated for this world), if it has one. */
export function townFor(w: { seed: number }, id: string): TownDef | undefined {
  return towns[id]?.(w.seed);
}
export const townIds = ['ashford', 'millbrook', 'thornwick', 'highmoor'];
