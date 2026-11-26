// Terminal front-end. The only file that knows about stdin/stdout and the filesystem.
// A browser front-end would replace this with a text box, an output div, and localStorage.

import { beginOpening } from './game/opening.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { content } from './content/index.ts';
import { Game } from './game/game.ts';

const SAVE_DIR = new URL('../saves/', import.meta.url);
const savePath = (slot: string) => new URL(`${slot.replace(/[^\w-]/g, '') || 'save'}.json`, SAVE_DIR);

const seedArg = process.argv.find((a) => a.startsWith('--seed='));
let game = seedArg ? Game.newGame(content, Number(seedArg.split('=')[1])) : Game.newGame(content);
beginOpening(game);

const print = (lines: string[]) => console.log(lines.join('\n'));
const rl = createInterface({ input: stdin, output: stdout });

const prompt = () => stdout.write(`\n[${game.statusLine()}] > `);
print(game.intro());
prompt();
for await (const line of rl) {
  if (!stdin.isTTY) console.log(line); // echo scripted input so transcripts read naturally
  const [verb, arg] = line.trim().split(/\s+/);
  if (verb === 'quit' || verb === 'exit') break;
  if (verb === 'save') {
    mkdirSync(SAVE_DIR, { recursive: true });
    writeFileSync(savePath(arg ?? 'save'), game.toJSON());
    console.log(`Saved to slot "${arg ?? 'save'}".`);
    prompt();
    continue;
  }
  if (verb === 'load') {
    const p = savePath(arg ?? 'save');
    if (!existsSync(p)) {
      console.log('No such save.');
      prompt();
      continue;
    }
    game = Game.fromJSON(readFileSync(p, 'utf8'), content);
    console.log(`Loaded. ${game.statusLine()}`);
    prompt();
    continue;
  }
  if (verb === 'seed') {
    console.log(`World seed: ${game.w.seed}`);
    prompt();
    continue;
  }
  print(game.handle(line));
  prompt();
}
rl.close();
