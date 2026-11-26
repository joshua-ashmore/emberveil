// Player commands, by theme (src/game/commands/): add a verb to the module it belongs with.
// This file gathers them, in one list the game looks verbs up in.

import { homeCommands } from './home.ts';
import { infoCommands } from './commands/info.ts';
import { peopleCommands } from './commands/people.ts';
import type { Command } from './commands/shared.ts';
import { timeCommands } from './commands/time.ts';
import { tradeCommands } from './commands/trade.ts';
import { wildsCommands } from './commands/wilds.ts';

export type { Command } from './commands/shared.ts';
export { promise, talkTo } from './commands/shared.ts';
export { foodPrice } from './standing.ts';

export const commands: Command[] = [...infoCommands, ...timeCommands, ...peopleCommands, ...tradeCommands, ...wildsCommands, ...homeCommands];
