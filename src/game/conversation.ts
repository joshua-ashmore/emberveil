// Conversations with choices. The options are built from what the simulation knows about this person
// right now — their request, their feud, what you're carrying, what they think of you.
// UI-agnostic: a front-end shows `lines` and `choices`, and calls choose() with a choice's key.

import { accusation, confess } from '../content/arson.ts';
import { lifeTopics, newsLine, workTopic } from '../content/dialogue.ts';
import { doJob, jobsFor } from './jobs.ts';
import { approach, wayChoices } from './approach.ts';
import { craftChoices, doCraft } from './craft.ts';
import { doGuild, guildChoices } from './guild.ts';
import type { Way } from './approach.ts';
import { ACTIONS, learn, teachable } from './skills.ts';
import { careerChoices, careerOf, hire, moreCareerChoices, quit, reportQuest, takeApprentice, takeQuest, transfer, workShift } from './careers.ts';
import { firebugActive, keepFirebugSecret, motive, tellOnFirebug } from '../content/firebug.ts';
import { dilemmaChoices, resolveDilemma } from '../content/dilemmas.ts';
import { canPropose, marry } from './bonds.ts';
import { leadFor } from '../content/leads.ts';
import { HOUSE, HOUSE_PRICE, buyHouse, owns } from './home.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { expose, renounce } from '../content/rules/cult.ts';
import { LORE, sealVeil, shardsHeld } from '../content/rules/veil.ts';
import { clamp, feudsOf, is, knownNews, news, otherSide, record, remember, reputation, residents, romanceOf, partnerIn, tag, untag } from '../engine/world.ts';
import { promise, talkTo } from './commands.ts';
import { dismiss, recruit, whyNot } from './companion.ts';
import { commitCrime, lawOf } from './crime.ts';
import type { Game } from './game.ts';


export interface Choice {
  key: string;
  label: string;
  enabled: boolean;
}

export interface Conversation {
  npc: NPC;
  feeling: string;
  lines: string[];
  choices: Choice[];
  ended?: boolean;
  /** The front-end should open this shop next. */
  shop?: ShopKind;
  /** The front-end should confirm, then attack this person. */
  attack?: string;
}

export type ShopKind = 'market' | 'smithy' | 'inn' | 'fence';

export function feelingWord(opinion: number): string {
  if (opinion >= 50) return 'devoted to you';
  if (opinion >= 20) return 'warm toward you';
  if (opinion > -20) return 'neutral';
  if (opinion > -50) return 'cold toward you';
  return 'hostile';
}

// ---------------------------------------------------------------- asking

const toldBy = (w: WorldState, npc: NPC) => (w.player.told ??= {})[npc.id] ?? [];
/** Remember that this person has told you this. */
function tell(w: WorldState, npc: NPC, key: string) {
  const all = (w.player.told ??= {});
  const list = (all[npc.id] ??= []);
  if (!list.includes(key)) list.push(key);
  if (list.length > 30) list.splice(0, list.length - 30);
}

/** News this person knows that you haven't heard yet, freshest first. */
const untoldNews = (w: WorldState, npc: NPC) => knownNews(w, npc).filter((x) => !x.heard);
const untoldLife = (g: Game, npc: NPC) => lifeTopics(g.w, g.rng, npc).filter((t) => !toldBy(g.w, npc).includes(t.key));
const meKey = (w: WorldState, npc: NPC) => {
  const best = [...npc.memories].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
  const home = w.locations[npc.home];
  const rep = home?.kind === 'village' ? reputation(w, home.id) : 0;
  return `me:${best?.id ?? 'none'}:${rep >= 15 ? 'good' : rep <= -15 ? 'bad' : 'mixed'}`;
};

/** The questions you can put to someone, and whether they've anything new to say. */
function askChoices(g: Game, npc: NPC): Choice[] {
  const w = g.w;
  const out: Choice[] = [];
  const ask = (key: string, q: string, fresh: boolean, none: string) => out.push({ key, label: fresh ? q : `${q} (${none})`, enabled: fresh });
  const news = untoldNews(w, npc).length;
  ask('ask:news', '"What\'s the news?"', news > 0, "nothing you haven't heard");
  const life = lifeTopics(w, g.rng, npc).length;
  if (!npc.traits.includes('child')) ask('ask:life', '"How are things with you?"', untoldLife(g, npc).length > 0, life ? "you've heard how they are" : 'nothing much to tell');
  const work = workTopic(npc);
  if (work && !npc.traits.includes('child')) ask('ask:work', '"What\'s your work like?"', !toldBy(w, npc).includes(work.key), "they've told you about it");
  ask('me', '"What do people say about me?"', !toldBy(w, npc).includes(meKey(w, npc)), 'nothing new since you asked');
  return out;
}

/** One answer to one question. Ask again for the next thing they know. */
function answer(g: Game, npc: NPC, key: string) {
  const w = g.w;
  if (key === 'ask:news') {
    const items = untoldNews(w, npc);
    const item = items.find((x) => x.location === npc.location) ?? items[0];
    if (!item) return g.say('"That\'s all I\'ve heard. I told you already."');
    item.heard = true;
    return g.say(newsLine(npc, item.text, items.length > 1));
  }
  if (key === 'ask:life') {
    const t = untoldLife(g, npc)[0];
    if (!t) return g.say('"Same as I told you. Nothing\'s changed."');
    tell(w, npc, t.key);
    return g.say(t.line);
  }
  if (key === 'ask:work') {
    const t = workTopic(npc);
    if (!t) return g.say('"Nothing much to tell."');
    tell(w, npc, t.key);
    return g.say(t.line);
  }
  if (key === 'me') {
    tell(w, npc, meKey(w, npc));
    const best = [...npc.memories].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
    const home = w.locations[npc.home];
    const rep = home?.kind === 'village' ? reputation(w, home.id) : 0;
    const town = rep >= 15 ? 'folk speak well of you' : rep <= -15 ? "folk don't trust you" : "most folk don't know what to make of you";
    const said = !best
      ? '"Folk don\'t know you yet."'
      : best.source && w.npcs[best.source]
        ? `"${w.npcs[best.source].name} says ${best.text}."`
        : best.weight >= 0
          ? `"Me? I remember that ${best.text}."`
          : `"I haven't forgotten that ${best.text}."`;
    return g.say(said, ...(home?.kind === 'village' ? [`"Around ${home.name}, ${town}."`] : []));
  }
  if (key === 'ask:trouble') {
    const r = npc.request;
    if (!r) return g.say('"No, no. I\'m fine."');
    const def = g.content.requests[r.kind];
    r.known = true;
    r.noticed = true;
    const left = r.deadline - w.day;
    return g.say(`${npc.name} hesitates, then it comes out.`, `${def.describe(w, npc, r)} [${def.title}: ${left <= 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`} left]`);
  }
}

/** Typed: "ask edda news" (or life, work, trouble, me). */
export function askAbout(g: Game, npc: NPC, about: string) {
  const key = ({ news: 'ask:news', life: 'ask:life', how: 'ask:life', work: 'ask:work', trouble: 'ask:trouble', me: 'me' } as Record<string, string>)[about];
  if (!key) return g.say('Ask about what? (news, life, work, trouble, me)');
  answer(g, npc, key);
}

/** Talking a different way (charm, flatter, lean on them…): the list of ways, while it's open. */
const waysOpen = new Set<string>();

export function choicesFor(g: Game, npc: NPC): Choice[] {
  const w = g.w;
  const p = w.player;
  const out: Choice[] = [];
  const add = (key: string, label: string, enabled = true) => out.push({ key, label, enabled });
  if (waysOpen.has(npc.id)) {
    for (const c of wayChoices(g, npc)) add(c.key, c.label, c.enabled);
    add('ways:back', '(Back)');
    return out;
  }

  if (is(npc, 'bandit')) {
    const standing = p.outlaw ?? 0;
    for (const c of guildChoices(g, npc)) add(c.key, c.label, c.enabled);
    if (npc.role === 'fence') add('trade', standing >= 10 ? '"Let\'s see what you\'ve got."' : '"Let\'s see what you\'ve got." (they don\'t know you yet)', standing >= 10);
    else if (!is(npc, 'leader')) add('persuade', `"Come home, ${npc.name}."`);
    if (is(npc, 'leader') && !p.goods['shard:hollow']) add('ask-shard', `"That shard round your neck. I need it." (needs the outlaws' trust)`, standing >= 40);
    add('bye', 'Leave.');
    return out;
  }

  const req = npc.request;
  if (req) {
    const def = g.content.requests[req.kind];
    if (req.progress >= def.goal) add('report', `"It's done." (${def.title})`);
    else if (!req.accepted && !req.known) add('ask:trouble', '"Is something on your mind?"');
    else if (!req.accepted) add('promise', `"I'll do it." (${def.title})`);
    else add('remind', `"About ${def.title.toLowerCase()}..."`);
  }
  const wantsFood = !!req && g.content.requests[req.kind].accepts === 'food' && req.progress < g.content.requests[req.kind].goal;
  if (p.food > 0) add('give-food', wantsFood ? `[Give food for the ${req!.kind === 'wedding' ? 'feast' : 'hungry'}] (you have ${p.food})` : `[Give 1 food] (you have ${p.food})`);
  if (req?.kind === 'pelts' && req.progress < 3 && (p.goods.pelt ?? 0) > 0) add('give-pelts', `[Give wolf pelts] (you have ${p.goods.pelt})`);
  const fevered = is(npc, 'sick') || req?.kind === 'herbs';
  if (p.herbs > 0 && fevered) add('give-herbs', `[Give feverwort] (you have ${p.herbs})`);

  const feud = feudsOf(w, npc).sort((a, b) => b.heat - a.heat)[0];
  if (feud) {
    const o = w.npcs[otherSide(feud, npc.id)];
    if (o.location === npc.location) add('mediate', `"You and ${o.name} should talk." [Try to make peace]`);
    add('side', `"I'm with you against ${o.name}." [Take their side]`);
  }

  const veil = w.threats.veil ?? 0;
  if (['priest', 'elder', 'healer'].includes(npc.role) && veil >= 15 && !w.flags.veilSealed) {
    add('lore', w.flags.veilKnown ? '"Tell me again about the Emberveil."' : '"The red skies — what do they mean?"');
  }
  const priestAlive = Object.values(w.npcs).some((n) => n.alive && n.role === 'priest');
  if ((npc.role === 'priest' || (npc.role === 'elder' && !priestAlive)) && shardsHeld(w) === 3 && !w.flags.veilSealed) {
    add('seal', '[Lay the three ember shards before them] Seal the Emberveil');
  }
  const village = w.locations[npc.home];
  if (npc.role === 'elder' && npc.location === npc.home && village?.kind === 'village' && p.home !== npc.home) {
    const price = HOUSE_PRICE[npc.home] ?? 40;
    add('settle', `"I hear there's an empty house. I'd like to buy it, and make my home in ${village.name}." (${price} gold)`, p.gold >= price);
  }
  // The law, if you're wanted here.
  const fine = p.bounty?.[npc.location] ?? 0;
  if (fine > 0 && lawOf(g, npc.location)?.id === npc.id) {
    add('pay-fine', `[Pay your fine] (${fine} gold)`, p.gold >= fine);
    add('serve', '[Go quietly] Three days in the cells, and it\'s settled');
    if (npc.role === 'captain') add('resist', '[Resist]');
  }
  for (const j of craftChoices(g, npc)) add(j.key, j.label, j.enabled);
  for (const j of careerChoices(g, npc)) add(j.key, j.label, j.enabled);
  for (const j of moreCareerChoices(g, npc)) add(j.key, j.label, j.enabled);
  if (careerOf(w)?.employer !== npc.id) for (const j of jobsFor(g, npc)) add(j.key, j.label, j.enabled);
  // The night fires: you saw who it was.
  const bug = firebugActive(w);
  if (bug?.seen && npc.location === bug.loc && w.player.location === bug.loc) {
    const culprit = w.npcs[bug.culprit];
    if (lawOf(g, bug.loc)?.id === npc.id) add('firebug-tell', `"I know who's been setting the night fires. I saw ${culprit.name} do it."`);
    if (npc.id === bug.culprit) {
      if (!w.flags.firebugConfronted) add('firebug-confront', '"I saw you last night. By the fire."');
      else add('firebug-keep', '"Stop, and I\'ll say nothing. That\'s the bargain."');
    }
  }
  // A fire you set, and someone else blamed for it.
  const blamed = accusation(w, npc.location);
  if (blamed && lawOf(g, npc.location)?.id === npc.id && w.player.location === npc.location) add('confess-arson', `"It was me. I set the fire at ${blamed.what}." (${w.npcs[blamed.suspect]?.name ?? 'Someone'} is blamed for it)`);
  // Companions.
  if (npc.role === 'hermit' && !w.flags[`taught:${npc.id}`]) add('learn', '"They say you know the old ways. Would you teach me?"', npc.opinion >= -10);
  if (p.companion === npc.id) add('dismiss', '"Go home. I\'ll manage from here."');
  for (const d of dilemmaChoices(w, npc)) add(d.key, d.label, d.enabled);
  if (canPropose(g, npc)) add('propose', `"Marry me, ${npc.name}."`);
  if (p.companion === npc.id && p.home && owns(w, p.home) && !w.flags[`housemate:${p.home}`] && npc.opinion >= 50) {
    add('move-in', `"Come and live with me — in my house in ${w.locations[p.home].name}."`);
  }
  else if (!npc.traits.includes('child')) {
    const why = whyNot(g, npc);
    add('recruit', `"Come with me — travel with me."${why && !why.includes('already') ? ` (${why})` : ''}`, !why);
  }
  if (npc.role === 'urchin' && npc.opinion >= -10) add('lockpicks', '"Know where I could get lockpicks?"');
  // The Kindled: expose the ones you know of to someone who can act — or confront them yourself.
  const known = Object.values(w.npcs).filter((n) => n.alive && is(n, 'kindled') && w.flags[`known:${n.id}`] && n.id !== npc.id);
  if (['captain', 'elder', 'priest'].includes(npc.role)) for (const k of known.slice(0, 3)) add(`expose:${k.id}`, `[Expose ${k.name} as one of the Kindled]`);
  if (is(npc, 'kindled') && w.flags[`known:${npc.id}`]) add('confront', p.goods[`token:${npc.id}`] ? '[Show them the ember token]' : '"I saw you at the Old Stones."');
  // Asking: one answer at a time; greyed out once you've heard all they have to say.
  for (const a of askChoices(g, npc)) add(a.key, a.label, a.enabled);
  if (!is(npc, 'bandit')) add('ways:open', '(Speak to them differently…)');
  for (const t of teachable(w, npc)) add(`learn:${t.action}`, `"Could you teach me to ${ACTIONS[t.action].name.toLowerCase()}?" [${t.price} gold, an afternoon${p.gold < t.price ? ' — not enough gold' : npc.opinion < 0 ? ` — ${npc.name} won't` : ''}]`, p.gold >= t.price && npc.opinion >= 0);
  if (npc.role === 'smith' && w.player.location === npc.location) add('trade', '"Show me your wares."');
  if (npc.role === 'innkeeper' && w.player.location === npc.location) add('trade', '"I need a bed."');
  if (!npc.traits.includes('child') && p.companion !== npc.id) add('attack', '[Attack them]');
  add('bye', 'Goodbye.');
  return out;
}

function wrap(g: Game, npc: NPC, lines: string[], extra: Partial<Conversation> = {}): Conversation {
  return { npc, feeling: feelingWord(npc.opinion), lines, choices: choicesFor(g, npc), ...extra };
}

export function startConversation(g: Game, id: string): Conversation {
  const npc = g.w.npcs[id];
  waysOpen.delete(id);
  return wrap(g, npc, g.perform(() => talkTo(g, npc)));
}

export function choose(g: Game, id: string, key: string): Conversation {
  const w = g.w;
  const p = w.player;
  const npc = w.npcs[id];
  let shop: ShopKind | undefined;
  let attack: string | undefined;
  let ended = false;
  const lines = g.perform(() => {
    if (key.startsWith('craft:')) return doCraft(g, npc, key);
    if (key.startsWith('guild:')) return doGuild(g, npc, key);
    if (key === 'ways:open') return void waysOpen.add(npc.id);
    if (key === 'ways:back') return void waysOpen.delete(npc.id);
    if (key.startsWith('way:')) {
      waysOpen.delete(npc.id);
      return approach(g, npc, key.slice(4) as Way);
    }
    if (key.startsWith('learn:')) {
      const t = teachable(w, npc).find((x) => x.action === key.slice(6));
      if (t) learn(g, npc, t.action, t.price);
      return;
    }
    if (key.startsWith('dl:')) {
      ended = true;
      return g.say(...resolveDilemma(w, npc, key.slice(3)));
    }
    if (key.startsWith('expose:')) {
        const k = w.npcs[key.slice(7)];
        expose(w, k, npc.name);
        remember(w, npc, { weight: 8, text: `you rooted out ${k.name}, one of the Kindled`, id: `expose:${k.id}` });
        return g.say(`${npc.name} listens, grim-faced. "${k.name}? …I'll see to it." By morning, ${k.name} is gone.`);
    }
    switch (key) {
      case 'promise':
        return promise(g, npc);
      case 'report':
        return void g.tryComplete(npc);
      case 'remind': {
        const r = npc.request!;
        const left = r.deadline - w.day;
        return g.say(g.content.requests[r.kind].describe(w, npc, r), `"${left <= 0 ? 'Today. It has to be today.' : `${left} day${left === 1 ? '' : 's'}. Don't forget.`}"`);
      }
      case 'give-food': {
        const r = npc.request;
        const def = r && g.content.requests[r.kind];
        const n = def?.accepts === 'food' ? Math.min(w.player.food, def.goal - r!.progress) : 1;
        return g.exec(`give food ${Math.max(1, n)} ${npc.id}`);
      }
      case 'give-pelts': {
        const r = npc.request!;
        const n = Math.min(w.player.goods.pelt ?? 0, 3 - r.progress);
        w.player.goods.pelt -= n;
        r.progress += n;
        g.say(`You hand over ${n} pelt${n === 1 ? '' : 's'}.`);
        return void g.tryComplete(npc);
      }
      case 'give-herbs':
        return g.exec(`give herbs ${npc.id}`);
      case 'mediate':
        return g.exec(`mediate ${npc.id}`);
      case 'side':
        return g.exec(`side ${npc.id}`);
      case 'ask:news':
      case 'ask:life':
      case 'ask:work':
      case 'ask:trouble':
      case 'news':
        return answer(g, npc, key === 'news' ? 'ask:news' : key);
      case 'me':
        return answer(g, npc, 'me');
      case 'pay-fine': {
        const f = p.bounty![npc.location];
        p.gold -= f;
        p.bounty![npc.location] = 0;
        remember(w, npc, { weight: 3, text: 'you paid your fine without fuss', id: `paid:${w.day}` });
        ended = true;
        return g.say(`You count out ${f} gold. ${npc.name} pockets it. "Settled. Don't make me regret it."`);
      }
      case 'job:lamps':
      case 'job:fields':
      case 'job:ore':
      case 'job:carts':
      case 'job:logs':
      case 'job:nets':
      case 'job:bellows':
      case 'job:sacks':
      case 'job:dough':
      case 'job:tables':
      case 'job:flock':
      case 'job:watch':
        ended = true;
        doJob(g, npc, key);
        return;
      case 'firebug-tell': {
        ended = true;
        const culprit = w.npcs[firebugActive(w)!.culprit];
        const paid = tellOnFirebug(w);
        return g.say(`${npc.name} listens, grim. "${culprit.name}? ... I'll see to it." ${paid}`);
      }
      case 'firebug-confront': {
        w.flags.firebugConfronted = true;
        const f = firebugActive(w)!;
        return g.say(`${npc.name} goes white. Then it all comes out:`, motive(w, f));
      }
      case 'firebug-keep': {
        ended = true;
        keepFirebugSecret(w);
        return g.say(`${npc.name} nods, shaking. "No more. I swear it. ...Thank you."`);
      }
      case 'career:hire':
        return hire(g, npc);
      case 'career:shift':
        ended = true;
        return workShift(g);
      case 'career:quest':
        return takeQuest(g, npc);
      case 'career:report':
        return reportQuest(g, npc);
      case 'career:transfer':
        return transfer(g, npc);
      case 'career:apprentice':
        return takeApprentice(g, npc);
      case 'career:quit':
        ended = true;
        return quit(g);
      case 'confess-arson': {
        const a = confess(w, npc.location)!;
        const sev = 7 * 8;
        (p.bounty ??= {})[npc.location] = (p.bounty[npc.location] ?? 0) + sev;
        p.outlaw = (p.outlaw ?? 0) + 4;
        return g.say(`${npc.name} stares at you a long moment. "You. Well — at least you said so." ${w.npcs[a.suspect]?.name ?? 'They'} is cleared. There's a fine of ${p.bounty[npc.location]} gold on your head.`);
      }
      case 'serve': {
        p.bounty![npc.location] = 0;
        ended = true;
        g.say(`${npc.name} walks you to the cells. The door shuts. Three days pass, slowly.`);
        g.advance(3);
        w.minute = 8 * 60;
        return g.say(`${npc.name} lets you out. "Square now. Keep it that way."`);
      }
      case 'resist': {
        ended = true;
        g.say(`${npc.name} draws steel. "Have it your way."`);
        const scene = g.getScene();
        scene?.provoke(npc.id);
        if (scene) commitCrime(g, scene, 'assault', npc, [npc]);
        return;
      }
      case 'recruit': {
        recruit(g, npc);
        g.getScene()?.refresh();
        ended = true;
        return g.say(`${npc.name} looks at you a long moment, then shoulders a pack. "All right. Where are we going?"`);
      }
      case 'learn': {
        w.flags[`taught:${npc.id}`] = true;
        const lead = leadFor(w, npc.id);
        if (lead) lead.done = true;
        remember(w, npc, { weight: 10, text: 'you climbed all this way to learn from me', id: 'taught' });
        if (npc.home === 'pass') {
          p.maxHp += 6;
          p.hp += 6;
          p.attack += 1;
          record(w, `${npc.name}, the old soldier above the pass, taught you to fight like one.`);
          return g.say(`${npc.name} makes you stand, and breathe, and stand again, until the sun's down. "Guard high. Breathe low. Don't die." (+6 health, +1 attack)`);
        }
        w.flags.herbcraft = true;
        p.herbs += 2;
        record(w, `${npc.name}, the hermit of the Old Stones, taught you the herbs of the wood.`);
        return g.say(`${npc.name} walks you round the stones, naming every leaf. "Feverwort grows where the light comes slant. Look there." (+2 feverwort; you'll find more when you forage)`);
      }
      case 'propose': {
        marry(g, npc);
        ended = true;
        return g.say(`${npc.name} laughs, and then doesn't, and then says yes. By evening half the town knows; by the next, the whole valley.`);
      }
      case 'move-in': {
        const home = p.home!;
        npc.home = home;
        w.homes[npc.id] = HOUSE;
        w.flags[`housemate:${home}`] = npc.id;
        remember(w, npc, { weight: 15, text: 'you asked me to share your home', id: 'housemate' });
        record(w, `${npc.name} came to live with you in ${w.locations[home].name}.`);
        return g.say(`${npc.name} is quiet a moment, then smiles. "I'd like that. I'll bring my things." (They'll live in your house when they're not on the road with you.)`);
      }
      case 'dismiss':
        ended = true;
        return dismiss(g, '"If you\'re sure. Look after yourself."');
      case 'lockpicks': {
        if (p.gold < 10) return g.say(`${npc.name} grins. "Ten gold for three. Come back when you're richer."`);
        p.gold -= 10;
        p.goods.lockpick = (p.goods.lockpick ?? 0) + 3;
        remember(w, npc, { weight: 2, text: 'you bought my lockpicks and kept your mouth shut', id: `picks:${w.day}` });
        return g.say(`${npc.name} glances about, then presses three thin picks into your palm. "Ten gold. You didn't get these from me." (+3 lockpicks)`);
      }
      case 'attack':
        ended = true;
        return void (attack = npc.id);
      case 'ask-shard':
        p.goods['shard:hollow'] = 1;
        record(w, `${npc.name}, chief of the Hollow, gave you their ember shard — a favour between outlaws.`);
        return g.say(`${npc.name} weighs you up, then lifts the thong over their head. "Take it. Whatever you want it for — I'd rather you owed me."`);
      case 'confront': {
        delete p.goods[`token:${npc.id}`];
        if (npc.opinion >= 20 || npc.traits.includes('kind')) {
          renounce(w, npc);
          ended = true;
          return g.say(`${npc.name} goes white, then sits down heavily. "I was frightened. They said the fire would make it stop. …I'm done with them. I swear it."`);
        }
        expose(w, npc, 'no one but yourself');
        ended = true;
        return g.say(`${npc.name} stares at you — then runs. By morning they're gone, and the whisper is they went to the Hollow.`);
      }
      case 'trade':
        shop = npc.role === 'smith' ? 'smithy' : npc.role === 'fence' ? 'fence' : 'inn';
        ended = true;
        return;
      case 'persuade': {
        const chance = clamp(0.3 + npc.opinion / 100, 0.05, 0.85);
        if (g.rng.chance(chance)) {
          untag(npc, 'bandit');
          tag(npc, 'returned');
          npc.location = npc.home;
          w.threats.bandits = clamp(w.threats.bandits - 4);
          remember(w, npc, { weight: 15, text: `you talked ${npc.name} into coming home from the Hollow`, id: `home:${npc.id}:${w.day}` });
          news(w, npc.home, `${npc.name} has left the Hollow and come home to ${w.locations[npc.home]?.name ?? 'town'}.`);
          ended = true;
          return g.say(`${npc.name} is quiet a long while. Then they pick up their pack. "...All right. I'll go home."`);
        }
        remember(w, npc, { weight: -3, text: 'you lectured them about coming home', id: `nag:${npc.id}:${w.day}` });
        return g.say(`${npc.name} shakes their head. "It's not that simple. Go away."`);
      }
      case 'lore': {
        const first = !w.flags.veilKnown;
        w.flags.veilKnown = true;
        if (first) record(w, `You learned the old story of the Emberveil from ${npc.name}.`);
        return g.say(...LORE, `(${shardsHeld(w)} of 3 shards found. Your journal will keep track.)`);
      }
      case 'seal': {
        sealVeil(w, npc.name);
        ended = true;
        return g.say(
          `${npc.name} takes the three shards and lays them in a ring on the stone. They speak words older than the valley.`,
          'The shards flare white, then gold, then nothing at all. Outside, the red goes out of the sky like a breath let go.',
        );
      }
      case 'settle': {
        p.gold -= HOUSE_PRICE[npc.home] ?? 40;
        buyHouse(g, npc.home);
        const place = w.locations[npc.home].name;
        for (const r of residents(w, npc.home)) remember(w, r, { weight: 6, text: `you made your home among us in ${place}`, id: `settled:${npc.home}` });
        return g.say(`${npc.name} clasps your hand and gives you the key. "Then you're one of us. There's a bed for you here, always. It's bare, mind — you'll want to furnish it." (Rest here free; inside, use furnish, store and fetch.)`);
      }
      case 'bye': {
        ended = true;
        const r = romanceOf(w, npc);
        return g.say(r && r.stage === 'betrothed' ? `"Come to the wedding, if you can!" ${npc.name} calls after you. (${partnerIn(w, r, npc.id).name}, day ${r.weddingDay})` : `${npc.name} nods. "Safe roads."`);
      }
    }
  });
  return wrap(g, npc, lines.filter(Boolean), { ended, shop, attack });
}
