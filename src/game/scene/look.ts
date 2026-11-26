// How the scene looks: tiles, describing what you point at, and what the renderer draws.

import type { NPC } from '../../engine/types.ts';
import type { PickupKind } from '../../engine/map.ts';
import { feudsOf, is, living, otherSide, partnerIn, romanceOf } from '../../engine/world.ts';
import { foodPriceAt } from '../standing.ts';
import { darkOut, dayOfSeason, isBonfireDay, seasonOf } from '../../content/rules/calendar.ts';
import { feelingWord } from '../conversation.ts';
import { cap, hash, NEIGHBOURS8, WALLS, bar, CRITTER_NAMES } from './util.ts';
import { whoInside } from './buildings.ts';
import { ambientInside, describeInside, terrainInside } from './interior.ts';
import type { Scene, Actor, Cell, Drawable, Ambient, Tone } from '../scene.ts';
import { PROP_GLYPH, bonfireAt, festoons, lampLights, propWords } from './props.ts';
import { burningAt, flames } from './fire.ts';
import { torchLit } from '../torch.ts';
import { bodiesHere } from './hunting.ts';
import { awarenessOf } from './stealth.ts';

/** Words for whatever is at (x, y) — and, where the simulation explains it, why it is that way. */
export function describe(scene: Scene, x: number, y: number, tileOverride?: string): string | undefined {
  const w = scene.g.w;
  const g = scene.g;
  const loc = g.here;
  if (!tileOverride) {
    if (!scene.grid.inside(x, y) || !scene.seen[scene.grid.idx(x, y)]) return undefined;
    if (x === scene.px && y === scene.py) return `You. ${w.player.hp}/${w.player.maxHp} HP ${bar(w.player.hp, w.player.maxHp)}`;
    const lit = scene.sees(x, y);
    const a = lit ? scene.actorAt(x, y) : undefined;
    if (a) return scene.describeActor(a);
    const critter = lit ? scene.critters.find((c) => c.x === x && c.y === y && !scene.critterHidden(c)) : undefined;
    if (critter) return CRITTER_NAMES[critter.kind];
    const pk = lit ? scene.pickups.find((p) => p.x === x && p.y === y) : undefined;
    if (pk) {
      return {
        herb: 'Feverwort — pale and bitter. Good against fever, or your own wounds. Walk over it to gather it.',
        chest: 'An old chest, iron-bound. Stand by it and press E to open it.',
        heirloom: `Something glints in the leaf litter. ${pk.owner ? `Could it be ${w.npcs[pk.owner]?.name}'s lost heirloom?` : ''}`,
        shard: 'Something warm glows in the dark: an ember shard.',
        box: `A strongbox${pk.locked ? ', locked' : ''}. Whatever's in it isn't yours.`,
      }[pk.kind];
    }
    const grave = scene.graveAt(x, y);
    if (grave) {
      const n = w.npcs[grave.npc];
      return `Here lies ${n.name}, ${n.role} — ${n.causeOfDeath}. Day ${grave.day}.`;
    }
    const blaze = scene.kind === 'town' ? burningAt(scene, x, y) : undefined;
    if (blaze) return `${blaze.pt ? cap(scene.town!.buildings[blaze.pt]) : 'It'} is on fire${blaze.heat > 70 ? ' — and burning fiercely' : ''}! (E to beat at the flames, or throw water.)`;
    const prop = scene.props.get(scene.grid.idx(x, y));
    if (prop) return propWords(prop, scene);
    if (scene.churchyard.some((p) => p.x === x && p.y === y)) return 'The churchyard.';
    if (scene.grid.get(x, y) === '+' && scene.isLocked(x, y)) return 'A door, locked for the night.';
    const exit = scene.exits.find((e) => e.x === x && e.y === y);
    if (exit) {
      const e = loc.exits.find((r) => r.to === exit.to);
      return `The way to ${w.locations[exit.to].name}${e ? ` — ${e.days} day${e.days === 1 ? '' : 's'} on foot` : ''}.`;
    }
    for (const [pt, cells] of Object.entries(scene.buildings)) {
      if (!cells.has(scene.grid.idx(x, y))) continue;
      const name = cap(scene.town!.buildings[pt]);
      const burned = w.flags[`burned:${scene.loc}:${pt}`];
      if (typeof burned === 'number') {
        const by = w.flags[`burnedBy:${scene.loc}:${pt}`] ?? 'raiders';
        const left = Math.max(0, 25 - (w.day - burned));
        const t = scene.town!;
        const displaced = living(w).filter((n) => n.home === scene.loc && [n.id, n.spouse, ...n.kin].some((id) => id && (w.homes[id] ?? t.homes[id]) === pt));
        const lodging = displaced.length ? ` ${displaced.map((n) => n.name).join(' and ')} ${displaced.length > 1 ? 'are' : 'is'} lodging at ${t.buildings[t.lodging] ?? 'the inn'} until then.` : '';
        const stage = w.day - burned >= 8 && loc.prosperity > 20 ? `Timber's going up — rebuilt in about ${left} days.` : loc.prosperity > 20 ? `They'll start rebuilding in ${Math.max(1, 8 - (w.day - burned))} days.` : 'No one can afford to rebuild it.';
        return `${name} — ${w.day - burned >= 8 && loc.prosperity > 20 ? 'being rebuilt' : 'a burned shell'}. Torched by ${by} on day ${burned}. ${stage}${lodging}`;
      }
      const folk = living(w).filter((n) => n.home === scene.loc && scene.homeOf(n) === pt && !is(n, 'bandit')).map((n) => n.name);
      const inside = whoInside(scene, pt);
      const within = inside.length ? ` Inside: ${inside.join(', ')}.` : scene.isLocked(scene.doors[pt]?.x ?? -1, scene.doors[pt]?.y ?? -1) ? ' Locked up for the night.' : ' No one seems to be in.';
      return `${folk.length ? `${name}. Home of ${folk.join(' and ')}.` : `${name}.`}${within} (Walk through the door ∩ to go in.)`;
    }
  }
  if (scene.kind === 'interior') {
    const words = describeInside(scene, x, y, tileOverride);
    if (words) return words;
  }
  const c = tileOverride ?? scene.grid.get(x, y);
  switch (c) {
    case 'S':
      return loc.food >= 25 ? `Market stalls. Food is ${foodPriceAt(scene.g.w, loc)}g — prices rise as the stores fall.` : `Empty market stalls. ${loc.name}'s stores are nearly gone.`;
    case 'F': {
      const smith = living(w).find((n) => n.role === 'smith' && n.home === scene.loc);
      if (scene.forgeLit()) return `${smith!.name}'s forge, glowing hot. Stand by it and press E to trade.`;
      const dead = Object.values(w.npcs).find((n) => n.role === 'smith' && !n.alive);
      if (!smith && dead) return `A cold forge. ${dead.name} is dead — ${dead.causeOfDeath}.`;
      if (smith && smith.location !== scene.loc) return `A cold forge. ${smith.name} isn't in town.`;
      return 'The forge is banked for the night.';
    }
    case '"':
      return loc.food >= 35 ? 'Wheat, ripening.' : `Withered crops. ${loc.name} is going hungry.`;
    case 'o':
      return 'The well. Press E beside it for a drink.';
    case '~':
      return 'Water, cold and deep.';
    case 'T':
      return 'Old trees.';
    case '_':
      return scene.loc === 'millbrook' ? 'The inn counter. Press E beside it for a bed.' : 'A table.';
    case 'A':
      return scene.hostiles.length ? 'A bandit tent.' : 'An abandoned tent.';
    case 'x':
      return scene.hostiles.length ? 'A cookfire.' : 'Cold ashes.';
    case '^':
      return 'Sheer rock.';
    case '>':
      return 'Stairs leading down, into colder air.';
    case '<':
      return scene.level === 1 ? 'Stairs up, to daylight.' : 'Stairs leading up.';
    case '%':
      return 'Old bones.';
    case '|':
      return scene.kind === 'wild' ? 'A palisade of sharpened stakes.' : 'A fence.';
    case '-':
      return 'A fence.';
  }
  if (scene.town) {
    for (const [m, p] of Object.entries(scene.points)) {
      if (Math.abs(p.x - x) + Math.abs(p.y - y) <= 1 && !scene.town.buildings[m]) return cap(scene.town.points[m]) + '.';
    }
  }
  return undefined;
}

export function describeActor(scene: Scene, a: Actor): string {
  const w = scene.g.w;
  if (a.kind === 'monster') {
    const state = a.carrying ? ' — running off with stolen grain' : a.fled ? ' — fleeing' : a.awake ? '' : " — hasn't noticed you";
    return `${cap(a.name)} ${bar(a.hp, a.maxHp)}${state}`;
  }
  const n = w.npcs[a.id];
  const bits = [`${n.name}, ${n.role}`];
  const st = n.status.filter((s) => !['displaced', 'returned'].includes(s));
  if (st.length) bits.push(st.join(', '));
  if (w.player.met.includes(n.id)) bits.push(feelingWord(n.opinion));
  if (n.spouse) bits.push(w.npcs[n.spouse].alive ? `married to ${w.npcs[n.spouse].name}` : `widowed (${w.npcs[n.spouse].name})`);
  const r = romanceOf(w, n);
  if (r) bits.push(r.stage === 'betrothed' ? `to marry ${partnerIn(w, r, n.id).name} on day ${r.weddingDay}` : `courting ${partnerIn(w, r, n.id).name}`);
  for (const f of feudsOf(w, n)) bits.push(`feuding with ${w.npcs[otherSide(f, n.id)].name}`);
  if (n.request && n.request.progress < scene.g.content.requests[n.request.kind].goal) bits.push(n.request.accepted ? 'waiting on your promise' : 'wants a word');
  if (a.ally && n.fighter) bits.push(`travelling with you ${bar(n.fighter.hp, n.fighter.maxHp)}`);
  if (w.flags[`known:${n.id}`]) bits.push('one of the Kindled');
  const chat = scene.chatter.get(a.id);
  if (chat) bits.push(`talking with ${w.npcs[chat.with].name} ${chat.topic}`);
  else if (scene.peopled) bits.push(scene.activity(n).label);
  return bits.join(' · ');
}

export function forgeLit(scene: Scene) {
  const smith = living(scene.g.w).find((n) => n.role === 'smith' && n.location === scene.loc);
  return !!smith && scene.hour >= 7 && scene.hour < 19 && !scene.burned('g');
}

export function burnedAt(scene: Scene, i: number) {
  for (const [pt, cells] of Object.entries(scene.buildings)) if (scene.burned(pt) && cells.has(i)) return true;
  return false;
}

export function graveAt(scene: Scene, x: number, y: number) {
  if (!scene.churchyard.length) return undefined;
  const graves = scene.g.w.graves.filter((gr) => gr.loc === scene.loc);
  // Graves fill the churchyard in rows, leaving the path from the gate clear.
  const plots = scene.churchyard.filter((p) => p.x % 2 === 0 && !(p.x === scene.points.y.x));
  const i = plots.findIndex((p) => p.x === x && p.y === y);
  return i >= 0 ? graves[i] : undefined;
}

export function wallGlyph(scene: Scene, x: number, y: number) {
  const wall = (c: string) => c === '#' || c === '+';
  const g = scene.grid;
  const k = (wall(g.get(x, y - 1)) ? 1 : 0) | (wall(g.get(x + 1, y)) ? 2 : 0) | (wall(g.get(x, y + 1)) ? 4 : 0) | (wall(g.get(x - 1, y)) ? 8 : 0);
  return WALLS[k];
}

/** Solid rock is blank; only its face (next to open ground) is drawn, as hatched stone. */
export function rockFace(scene: Scene, x: number, y: number, rock: string): Cell {
  for (const [dx, dy] of NEIGHBOURS8) if (scene.grid.get(x + dx, y + dy) !== rock && scene.grid.inside(x + dx, y + dy)) return { ch: '▒', tone: 'mid' };
  return { ch: ' ', tone: 'ink' };
}

/** The ground itself, before people and lighting. */
export function terrain(scene: Scene, x: number, y: number): Cell {
  const c = scene.grid.get(x, y);
  const h = hash(x, y);
  const loc = scene.g.here;

  if (scene.kind === 'dungeon') {
    if (c === '#') return scene.rockFace(x, y, '#');
    if (c === '.') return { ch: '·', tone: 'faint' };
    if (c === '%') return { ch: h % 2 ? ',' : '%', tone: 'faint' };
    return { ch: c, tone: 'bold' }; // stairs
  }
  if (scene.kind === 'interior') return terrainInside(scene, x, y);
  const season = seasonOf(scene.g.w.day);
  const deep = dayOfSeason(scene.g.w.day) > 4; // a few days in before the season shows
  if (c === 'R') return season === 'winter' && deep ? { ch: '░', tone: 'ink' } : { ch: '╱', tone: 'faint' }; // snow on the roofs
  if (scene.kind === 'wild') {
    switch (c) {
      case '^':
        return scene.rockFace(x, y, '^');
      case 'A':
        return { ch: '▲', tone: 'ink' };
      case 'x':
        return scene.hostiles.length ? { ch: '☼', tone: 'ember' } : { ch: '∴', tone: 'faint' };
      case '|':
        return { ch: '║', tone: 'ink' };
    }
  }

  if (scene.burnedAt(scene.grid.idx(x, y))) {
    if (c === '#' || c === '+') return { ch: '░', tone: 'mid' };
    return { ch: h % 3 ? '▒' : '░', tone: 'faint' };
  }
  if (scene.graveAt(x, y)) return { ch: '†', tone: 'ink' };
  if (scene.kind === 'town' && burningAt(scene, x, y) && (!scene.cellBuilding.has(scene.grid.idx(x, y)) || hash(x, y) % 3 === 0)) return { ch: '▲', tone: 'ember' };
  const prop = scene.props.get(scene.grid.idx(x, y));
  if (prop) {
    if (prop.kind === 'lamp') return { ch: PROP_GLYPH.lamp, tone: scene.lit.has(scene.grid.idx(x, y)) ? 'ember' : 'ink' };
    if ((prop.kind === 'flowers' || prop.kind === 'flowerbed') && season === 'winter') return { ch: '·', tone: 'faint' };
    return { ch: PROP_GLYPH[prop.kind], tone: prop.kind === 'flowers' || prop.kind === 'flowerbed' ? 'ember' : prop.kind === 'bush' ? 'mid' : 'ink' };
  }
  if (scene.festive && (c === ' ' || c === ':')) {
    const s = scene.points[scene.town!.social];
    if (s && Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) <= 4 && h % 4 === 0) return { ch: '*', tone: 'mid' };
  }
  switch (c) {
    case '#':
      return { ch: scene.wallGlyph(x, y), tone: 'ink' };
    case '+':
      return { ch: '∩', tone: 'ink' };
    case '.':
      return { ch: ' ', tone: 'ink' };
    case ':':
      return { ch: scene.isExit(x, y) ? '◇' : '·', tone: 'mid' };
    case ' ':
      if (season === 'winter' && deep && h % 3 !== 2) return { ch: h % 7 === 0 ? '∙' : '·', tone: h % 2 ? 'mid' : 'faint' }; // snow lying
      if (scene.g.w.weather === 'snow' && h % 5 === 0) return { ch: '·', tone: 'faint' };
      if (season === 'spring' && h % 19 === 0) return { ch: '•', tone: h % 2 ? 'ember' : 'mid' }; // flowers in the grass
      if (season === 'autumn' && deep && h % 13 === 0) return { ch: ',', tone: 'ember' }; // fallen leaves
      return { ch: h % 17 === 0 ? "'" : h % 17 === 1 ? ',' : ' ', tone: 'faint' };
    case 'T':
      if (season === 'autumn' && deep && h % 3 !== 0) return { ch: h % 3 === 1 ? '♣' : '♠', tone: h % 2 ? 'ember' : 'mid' }; // turning
      if (season === 'winter' && deep && h % 3 !== 0) return { ch: '♣', tone: 'mid' }; // bare and frosted
      return { ch: h % 3 === 0 ? '♠' : '♣', tone: 'ink' };
    case '~':
      if (season === 'winter' && deep && scene.kind === 'town') return { ch: h % 3 ? '─' : ' ', tone: 'faint' }; // iced over
      return { ch: h % 3 === 0 ? '~' : '≈', tone: 'mid' };
    case '"': // crops wither in a famine; ripen gold in autumn; under snow in winter
      if (scene.g.w.maps[scene.loc]?.scorched?.[scene.grid.idx(x, y)] !== undefined) return { ch: '.', tone: 'faint' };
      if (season === 'winter' && deep) return { ch: h % 2 ? '·' : ' ', tone: 'faint' };
      if (loc.food < 35) return { ch: h % 2 ? ',' : ' ', tone: 'faint' };
      if (season === 'spring') return { ch: h % 3 ? ',' : '"', tone: 'faint' }; // new shoots
      return { ch: '"', tone: season === 'autumn' ? 'ember' : 'mid' };
    case 'o':
      return { ch: 'o', tone: 'ink' };
    case '_':
      return { ch: '╤', tone: 'ink' };
    case 'F':
      return scene.forgeLit() ? { ch: '☼', tone: 'ember' } : { ch: '▲', tone: 'faint' };
    case 'S':
      return loc.food >= 25 ? { ch: '■', tone: 'ink' } : { ch: '□', tone: 'faint' };
    case '=':
      return { ch: '═', tone: 'mid' };
    case '-':
      return { ch: '─', tone: 'mid' };
    case '|':
      return { ch: '│', tone: 'mid' };
    default:
      return { ch: c, tone: 'ink' };
  }
}

/** The ground at (x, y) as you know it: lit, remembered (dim), or unknown (blank). No one standing on it. */
export function ground(scene: Scene, x: number, y: number): Cell {
  const i = scene.grid.idx(x, y);
  if (!scene.seen[i]) return { ch: ' ', tone: 'ink' };
  const t = scene.terrain(x, y);
  return scene.visible[i] ? t : { ch: t.ch, tone: 'dim' };
}

/** Everything that stands on the ground and can be seen: you, people, foes, animals, things to gather. */
export function drawables(scene: Scene): Drawable[] {
  const out: Drawable[] = [];
  const lit = (x: number, y: number) => scene.sees(x, y);
  const PICK: Record<PickupKind, [string, Tone]> = { herb: ['*', 'bold'], chest: ['¤', 'bold'], heirloom: ['♦', 'bold'], shard: ['◆', 'ember'], box: ['¤', 'mid'] };
  for (const [i, b] of bodiesHere(scene).entries()) if (lit(b.x, b.y)) out.push({ id: `body${i}`, x: b.x, y: b.y, ch: '%', tone: 'mid', kind: 'body' });
  for (const p of scene.pickups) if (lit(p.x, p.y)) out.push({ id: p.id, x: p.x, y: p.y, ch: PICK[p.kind][0], tone: PICK[p.kind][1], kind: 'pickup' });
  scene.critters.forEach((c, i) => {
    if (lit(c.x, c.y) && !scene.critterHidden(c)) out.push({ id: `critter${i}`, x: c.x, y: c.y, ch: c.ch, tone: 'mid', kind: 'critter' });
  });
  for (const a of scene.actors) {
    if (!lit(a.x, a.y)) continue;
    const n = a.kind === 'npc' ? scene.g.w.npcs[a.id] : undefined;
    const torch = n && carriesTorch(scene, n);
    out.push({ id: a.id, x: a.x, y: a.y, ch: a.glyph, tone: a.kind === 'monster' && a.awake && !a.fled ? 'ember' : 'bold', kind: a.kind, bucket: a.bucket || undefined, holding: torch ? 'torch' : undefined, intent: scene.intentOf(a), aware: awareMark(scene, a) });
  }
  out.push({ id: '@', x: scene.px, y: scene.py, ch: '@', tone: 'bold', kind: 'player', bucket: scene.playerBucket || undefined, holding: torchLit(scene.g.w) ? 'torch' : undefined, crouched: !!scene.g.w.player.sneaking || undefined });
  return out;
}

/** Smoke, sparks, embers and lights, for the renderer to animate. */
export function ambient(scene: Scene): Ambient {
  const w = scene.g.w;
  const out: Ambient = { smoke: [], sparks: [], embers: [], lights: [] };
  const h = scene.hour;
  if (scene.kind === 'interior') return ambientInside(scene);
  const outdoorsDark = scene.kind !== 'dungeon' && (scene.night || darkOut(w.day, w.minute));
  if (scene.kind === 'town') {
    for (const [pt, top] of Object.entries(scene.chimneys)) {
      const burned = w.flags[`burned:${scene.loc}:${pt}`];
      if (typeof burned === 'number') {
        if (w.day - burned <= 2) {
          out.smoke.push({ x: top.x, y: top.y });
          const cells = [...scene.buildings[pt]];
          for (let k = 0; k < 4; k++) {
            const i = cells[(k * 7) % cells.length];
            out.embers.push({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) });
          }
        }
        continue;
      }
      const occupied = [...scene.indoors.values()].includes(pt) || w.player.inside === pt;
      const hearth = (pt === 'i' || (pt === 'g' && scene.forgeLit())) || (occupied && (h < 9 || h >= 17));
      if (hearth) out.smoke.push({ x: top.x, y: top.y - 1 });
      if (occupied && outdoorsDark && h < 23) {
        const door = [...scene.buildings[pt]].map((i) => ({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) })).find((p) => scene.grid.get(p.x, p.y) === '+');
        if (door) out.lights.push({ ...door, r: 2.5, kind: 'fire' });
      }
    }
    if (scene.forgeLit() && scene.chimneys.g && scene.doors.g) {
      out.sparks.push({ x: scene.chimneys.g.x, y: scene.chimneys.g.y - 1 });
      out.lights.push({ ...scene.doors.g, r: 3.5, kind: 'fire' }); // the glow of the forge through its open door
    }
    if (scene.festive && scene.points[scene.town!.social]) out.lights.push({ ...scene.points[scene.town!.social], r: 5, kind: 'fire' });
    // Lanterns by the well and the market stalls.
    if (outdoorsDark)
      scene.grid.cells.forEach((c, i) => {
        const x = i % scene.grid.w;
        const y = Math.floor(i / scene.grid.w);
        if (c === 'o' || (c === 'S' && (x + y) % 2 === 0)) out.lights.push({ x, y, r: 2.6, kind: 'lantern' });
      });
    if (outdoorsDark) out.lights.push(...lampLights(scene));
    // Fair-day lanterns strung across the green.
    if (outdoorsDark) for (const i of festoons(scene)) if (i % 2 === 0) out.lights.push({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w), r: 1.6, kind: 'lantern' });
    // Bonfire night.
    const fire = bonfireLit(scene) ? bonfireAt(scene) : undefined;
    if (fire) {
      (out.flames ??= []).push({ ...fire, heat: 90 }, { x: fire.x, y: fire.y, heat: 70 });
      out.smoke.push({ x: fire.x, y: fire.y - 1 });
      out.sparks.push(fire, fire);
      out.lights.push({ ...fire, r: 7, kind: 'fire' });
    }
    if (scene.blazes.size) {
      out.flames = [...(out.flames ?? []), ...flames(scene)];
      for (const f of out.flames) {
        if (hash(f.x, f.y) % 2 === 0) out.smoke.push({ x: f.x, y: f.y - 1 });
        if (f.heat > 30) out.sparks.push(f);
      }
      for (const b of scene.blazes.values()) out.lights.push({ x: b.x, y: b.y, r: 2 + b.heat / 18, kind: 'fire' });
    }
  }
  if (scene.kind === 'wild' && scene.hostiles.length) {
    scene.grid.cells.forEach((c, i) => {
      if (c !== 'x') return;
      const p = { x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) };
      out.smoke.push(p);
      out.lights.push({ ...p, r: 5, kind: 'fire' });
      out.sparks.push(p);
    });
  }
  // Those out after dark with a torch light their way.
  if (scene.kind === 'town' && outdoorsDark) {
    for (const a of scene.actors) {
      const n = a.kind === 'npc' ? w.npcs[a.id] : undefined;
      if (n && carriesTorch(scene, n)) out.lights.push({ x: a.x, y: a.y, r: 3.5, kind: 'torch' });
    }
  }
  // No glow about you unless you're carrying a flame.
  if (torchLit(w)) out.lights.push({ x: scene.px, y: scene.py, r: 5.5, kind: 'torch' });
  return out;
}

/** Bonfire night, after dark until late. */
export function bonfireLit(scene: Scene): boolean {
  const w = scene.g.w;
  const h = w.minute / 60;
  return scene.kind === 'town' && isBonfireDay(w.day) && h >= 18 && h < 23.5 && !['rain', 'storm', 'snow'].includes(w.weather);
}

/** While you sneak: a ? over anyone growing suspicious, a ! once they've seen you. */
function awareMark(scene: Scene, a: Actor): 'suspicious' | 'noticed' | undefined {
  if (!scene.g.w.player.sneaking || a.ally || (a.kind === 'monster' && a.awake)) return undefined;
  const v = awarenessOf(scene, a.id);
  return v >= 60 ? 'noticed' : v >= 20 ? 'suspicious' : undefined;
}

/** The lamplighter on their rounds, the watch on patrol: out after dark with a flame in hand. */
export function carriesTorch(scene: Scene, n: NPC): boolean {
  return scene.peopled && darkOut(scene.g.w.day, scene.g.w.minute) && /street lamps|on patrol|night watch/.test(scene.activity(n).label);
}

/** Text-only rendering, for tools and tests. */
export function display(scene: Scene, x: number, y: number): Cell {
  const d = scene.drawables().find((a) => a.x === x && a.y === y && a.kind !== 'critter');
  return d ? { ch: d.ch, tone: d.tone } : scene.ground(x, y);
}
