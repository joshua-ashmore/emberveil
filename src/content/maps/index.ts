import type { DungeonDef, TownDef, WildDef } from '../../engine/map.ts';
import { ashford } from './ashford.ts';
import { barrow } from './barrow.ts';
import { emberdeep } from './emberdeep.ts';
import { hollow } from './hollow.ts';
import { millbrook } from './millbrook.ts';
import { stones } from './stones.ts';
import { thornwickTown } from './thornwick.ts';
import { whisperwood } from './whisperwood.ts';

export const towns: Record<string, TownDef> = { ashford, millbrook };
export const dungeons: Record<string, DungeonDef> = { barrow, emberdeep };
export const wilds: Record<string, WildDef> = { whisperwood, hollow, stones };

/** The town plan for a location (hand-drawn, or generated for this world), if it has one. */
export function townFor(w: { seed: number }, id: string): TownDef | undefined {
  return id === 'thornwick' ? thornwickTown(w.seed) : towns[id];
}
export const townIds = ['ashford', 'millbrook', 'thornwick'];
