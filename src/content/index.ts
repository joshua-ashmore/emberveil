// The content pack. The engine only ever sees this object — swap it to make a different game.

import type { Content } from '../engine/sim.ts';
import { dialogue } from './dialogue.ts';
import { requests } from './requests.ts';
import { calendarRules } from './rules/calendar.ts';
import { economyRules } from './rules/economy.ts';
import { healthRules } from './rules/health.ts';
import { populationRules } from './rules/population.ts';
import { relationshipRules } from './rules/relationships.ts';
import { veilRules } from './rules/veil.ts';
import { socialRules } from './rules/social.ts';
import { threatRules } from './rules/threats.ts';
import { dungeons, townFor, towns, wilds } from './maps/index.ts';
import { upgradeWorld } from './maps/thornwick.ts';
import { cultRules } from './rules/cult.ts';
import { leadRules } from './leads.ts';
import { highlandRules } from './rules/highlands.ts';
import { homeRules } from './rules/home.ts';
import { dilemmaRules } from './dilemmas.ts';
import { arsonRules } from './arson.ts';
import { firebugRules } from './firebug.ts';
import { taleRules } from './tales.ts';
import { checkTitles } from './titles.ts';
import { createWorld } from './world.ts';

export const content: Content = {
  createWorld,
  rules: [...calendarRules, ...economyRules, ...threatRules, ...socialRules, ...relationshipRules, ...healthRules, ...populationRules, ...veilRules, ...cultRules, ...leadRules, ...highlandRules, ...homeRules, ...dilemmaRules, ...arsonRules, ...firebugRules, ...taleRules],
  requests,
  dialogue,
  checkTitles,
  towns,
  townFor,
  upgrade: upgradeWorld,
  dungeons,
  wilds,
};
