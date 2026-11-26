// Eating, brewing feverwort and buying at the market and the forge.

import { toggleTorch } from '../torch.ts';
import { toggleSneak } from '../scene/stealth.ts';
import { living } from '../../engine/world.ts';
import { custom, foodPriceAt, standing } from '../standing.ts';
import type { Command } from './shared.ts';

export const tradeCommands: Command[] = [
  {
    verbs: ['eat'],
    usage: 'eat',
    help: 'Eat some of your food (+6 HP).',
    run(g) {
      const p = g.w.player;
      if (p.food < 1) return g.say('You have no food.');
      if (p.hp >= p.maxHp) return g.say("You're not hungry, and not hurt.");
      p.food--;
      if (g.mapMode) g.getScene()?.gestureNow('eat');
      const healed = Math.min(6, p.maxHp - p.hp);
      p.hp += healed;
      g.say(`You eat a hunk of bread and cheese. (+${healed} HP)`);
    },
  },
  {
    verbs: ['sneak', 'crouch'],
    usage: 'sneak',
    help: 'Crouch and move softly (or stand up again): slower, quieter, harder to see. C on the map.',
    run(g) {
      const s = g.mapMode ? g.getScene() : undefined;
      if (!s) return g.say('Sneak where? (On the map: C.)');
      toggleSneak(s);
    },
  },
  {
    verbs: ['torch'],
    usage: 'torch',
    help: 'Light a torch (or put out the one you carry). Four hours of light each; the market sells them.',
    run(g) {
      toggleTorch(g);
      const s = g.mapMode ? g.getScene() : undefined;
      if (s) (s.gestureNow('light'), s.updateView());
    },
  },
  {
    verbs: ['brew', 'chew'],
    usage: 'brew',
    help: 'Use feverwort on your own wounds (+15 HP).',
    run(g) {
      const p = g.w.player;
      if (p.herbs < 1) return g.say('You have no feverwort.');
      if (p.hp >= p.maxHp) return g.say("You're not hurt. Better to save it for someone who is.");
      p.herbs--;
      const healed = Math.min(15, p.maxHp - p.hp);
      p.hp += healed;
      g.say(`You chew bitter feverwort and pack it into your wounds. The ache dulls. (+${healed} HP)`);
    },
  },
  {
    verbs: ['buy'],
    usage: 'buy <food [n]|sword|mail>',
    help: 'Buy from the market or smithy.',
    run(g, args) {
      const l = g.here;
      const p = g.w.player;
      const [item, num] = args;
      if (item === 'food') {
        if (!l.tags.includes('market')) return g.say('There is no market here.');
        const n = Math.max(1, parseInt(num ?? '1', 10) || 1);
        const price = foodPriceAt(g.w, l);
        if (l.food < n + 5) return g.say(`"Can't spare it — we've barely enough for ourselves."`);
        if (p.gold < price * n) return g.say(`Food costs ${price}g each here. You can't afford ${n}.`);
        p.gold -= price * n;
        p.food += n;
        l.food -= n;
        custom(g.w, l.id);
        const why = standing(g.w, l.id).why;
        return g.say(`You buy ${n} food for ${price * n}g. (Price here: ${price}g — scarcity drives it up${why ? `; ${why}` : ''}.)`);
      }
      if (item === 'sword' || item === 'mail') {
        if (!l.tags.includes('smithy')) return g.say('There is no smithy here.');
        const smith = living(g.w).find((n) => n.role === 'smith' && n.location === l.id);
        if (!smith) return g.say('The forge is cold. There is no smith to sell to you.');
        if (p.items.includes(item)) return g.say('You already have one.');
        const cost = Math.round((item === 'sword' ? 40 : 35) * (smith.opinion >= 30 ? 0.75 : 1));
        if (p.gold < cost) return g.say(`${smith.name} wants ${cost}g for it.`);
        p.gold -= cost;
        p.items.push(item);
        if (item === 'sword') p.attack += 3;
        else {
          p.maxHp += 15;
          p.hp += 15;
        }
        return g.say(`${smith.name} sells you a fine ${item === 'sword' ? 'sword (+3 attack)' : 'mail shirt (+15 max HP)'} for ${cost}g.`);
      }
      g.say('Buy what? food, sword, or mail.');
    },
  },
];
