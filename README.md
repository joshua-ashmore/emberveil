# Emberveil — living-world text adventure (prototype)

A world that keeps moving whether you act or not. NPCs remember what you did (and didn't do),
gossip spreads your reputation, and small independent rules chain into big consequences.

## Run it

    npm run web                  # play in the browser with maps → http://127.0.0.1:5173
    npm run build:web            # build web/ into a static site you can host anywhere
    npm run maps                 # check every town and dungeon map, and print them
    npm run bot                  # a headless player tries everything; reports balance and rules that never fire
    npm run play                 # play the text-only version in the terminal (random world)
    npm run play -- --seed=42    # play a specific, reproducible world
    npm run sim -- 150 --seed=7  # watch a world evolve for 150 days with no player
    npm run sim -- 100 --runs=100  # balance stats across 100 worlds
    npm run check                # type-check
    npm test                     # the test suite (maps, dungeons, crime, story, interiors, simulation)

Requires Node 23.6+ (runs TypeScript directly, no build step).

**Play anywhere.** The built site (`npm run build:web` → `web/`) installs as an app on a phone or desktop
("Add to Home Screen" / the install button) and opens offline once it's been visited (a small service
worker keeps a copy of the game; it's switched off on localhost so development always sees the latest).
To publish it, push to GitHub and turn on Pages (Settings → Pages → Source: GitHub Actions):
`.github/workflows/pages.yml` tests, builds and deploys on every push to main.

**Playtesting.** Press **N** in the game to write a note: it keeps the moment with it — day, hour, place,
where you're standing, and the whole game — and "Download notes" saves them all to one file to send on.
**See the whole game at once** at `/tour.html` (every town, wild place and interior at any season and
hour, fair days and bonfire night included) and every single picture at `/gallery.html`.

In game: `help`, `look`, `go <place>`, `talk <name>`, `journal`, `news`, `hunt`, `forage`,
`delve`, `attack`, `give food 3 edda`, `buy sword`, `rest`, `wait 5`, `save`, `load`,
`mediate <name>` (try to end a feud — both must be present), `side <name>` (back someone publicly).

## Relationships

Every NPC has a bond (-100..100) with everyone else. Bonds drift daily toward a natural level set by
per-world chemistry, traits, family, marriage — and feuds (people cool on whoever is feuding with
someone they love). Out of that drift:

- **Courtship → betrothal → wedding.** Ages within 15 years, no kin. Families who dislike the match may
  forbid it (starting a feud) or grudgingly allow it. Betrothed couples may ask you to help fill the
  wedding feast; attend in person and the whole village remembers. Rivals for someone's affection get jealous.
- **Feuds** start from famine ("hoarding grain"), jealousy, forbidden matches, broken courtships, and
  outlaws returning home to neighbours who lost family in the raids. They heat up when the two share a
  village and cool when apart: shouting matches → brawls → rarely, a killing, after which the killer
  flees to the Hollow and the victim's family inherits the feud. Weddings can bury small grudges.
- **Marriage ties fates.** Spouses leave famine together — or one refuses to follow the other into
  the Hollow, and never forgives it. The widowed grieve and may remarry after mourning.

## The map (browser version)

Walk with arrow keys / WASD, or click where you want to go (click a person to walk over and talk).
Hover anything to see what it is — and why: who burned that house, why the stalls are empty, who's
feuding with whom. Walk into enemies to fight, through doors to go in, into your companion to swap places.
**Everything else waits to be asked** (`src/game/scene/use.ts`): stand beside a person, a lamp, the well,
a stall, the forge, a counter, a bench, a chest, a door, a haystack — a little **E** key bobs over whoever
or whatever E will use — and
press E (or click it, or the pad's *use* button) for what you can do: talk, trade, work your shift, pick a
pocket or attack (those two ask first), light or snuff a lamp, drink
or fill a pail, buy, trade, work your shift, sit a while, read the notice board or the signpost, pick
berries, knock or pick a lock, open a chest, practise on the straw man, sleep in your own bed, set
something alight (it asks first). Walking into them only tells you what they are. Typed: `use`, then
`use 2`. Space waits, J opens the journal (tasks, people, chronicle),
I your pack (eat, use feverwort), M the world map (click a neighbouring place to travel), O settings,
? the keys.
**Everything can be played with direction keys + Enter:** Enter on the map opens an actions menu (talk to
anyone in sight, use, wait, rest, journal, pack, world map, type a command); inside any menu WASD/arrows
move between options — lists, tabs and places on the world map alike — Enter or Space picks, Esc closes.
`/` opens the command box directly; every text command still works there.

The map is drawn on a canvas with every glyph in a fixed cell and walls as joined lines, so it lines up
exactly with any fonts installed, and the mouse maps to cells exactly. Big maps scroll with you, the
camera gliding a step behind. On a phone, swipe on the map to walk (or tap where you want to go), or use
the pad under the map — hold an arrow to keep walking.

**Settings** (O, or the Settings button): sound, music, pictures or ink, zoom (far, auto, close), text size,
and whether to show the touch pad.

**The first hour** of a new world teaches by doing: someone in Ashford waves you over, you buy food at the
stalls, take on what someone asks, and win your first fight. Each step shows in the Next line until it's
done, and you can ignore it entirely.

Every town is **grown from the world seed** (`src/engine/towngen.ts`): a ragged clearing in the forest
(or rock, up in the hills), roads winding in to a market square, houses — some L-shaped — facing the
street they stand on, yards, fields and gardens, a river with bridges or a lake with a shore. The same
houses and people every world, laid out differently each time. Dungeon rooms come round, cross-shaped,
cut-cornered or pillared; indoors, furniture faces the right way (chairs to tables, windows out).

### Work, a home, and what the town thinks of you

- `work` puts in a shift — at the forge, the inn, the mill, the smokehouse, in the fields, with the flock,
  on the nets or down the mine — for coin and the employer's good opinion. Once a day, by day.
- Every town has an **empty house**; the elder will sell it. It starts bare. Inside, `furnish` (bed, table,
  rug, shelves, candles, barrels, loom, a rack of wolf pelts) and see it fill up; `store` and `fetch` keep
  gold and gear safe there. Sleep at home for free. Your deeds hang on the walls as trophies (the drake's
  scale, the Old Grey's pelt…); neighbours who like you call by; a companion who loves you can move in. A
  garden out back grows food (`fetch food`); a fat stash draws thieves while you're away, unless you've a
  stout lock or a hound.
- **Standing:** the well liked pay less, the hated more; a regular gets a little off; a fond innkeeper
  won't take your money; friends press gifts on you. Rob a house and it stays bolted for a month, with a
  dog on the step; after any crime the captain and the guards walk the town at night.
- **Rumours worth chasing:** a buried strongbox, a Kindled offering, a smugglers' cache, the Old Grey wolf,
  a child or old one lost in the woods (find them and lead them home — or nobody does), hermits who'll teach
  you. Hear it and it's in your journal — and it's really out there. Some send you over the pass and back.

**Getting around:** press G (or *Go to*) for every place in town, nearest first; pick one and you walk there,
and in. Long walks and made roads go briskly, and roads cost half the time. Doors face their street, and
inside, the room is turned so you come in through the wall you walked up to.

**Seasons show:** flowers in spring, turning trees and gold fields in autumn, snow on the roofs and iced
ponds in winter, and a fair in the square at each season's turning.

### Who you are, and what you become

At the start you name yourself and choose your look (build, skin, hair and its colour, a beard, the colours
you wear). The valley sees you as you are: mail and a sword when you've bought them, an outlaw's hood if
the Hollow counts you one of its own, a hero's cape once your name is known. Townsfolk call out your title
as you pass — warmly or not — and children trail after a famous hero.

**Each morning** a short brief says what changed while you slept and who needs you: a town going hungry or
afraid, a threat crossing a line, a promise nearly due, a friend taken ill, a wedding or funeral, your
garden ready, your house broken into.

**Companions have their own stories** — a grudge against the bandit chief, a brother gone to the Hollow, a
grave they've never visited, a fear of the Barrow, a wish to see the Greyfells, a neighbour they fell out
with years ago, a sweetheart they've never dared tell, a wish to see Cinderwing fall, bread to leave at the
old stones for a mother who's gone. They tell you once they trust you; see it through together and
they're bound to you, and a bound companion might marry you (unless their sweetheart said yes). As you
go they talk: about their family and old friends when you pass them, the one they can't stand, someone
who looks troubled, the weather, a hungry town, a festival.

**Choices with no right answer:** the ore price between Highmoor and Millbrook (back one town, broker a
fair price if both trust you, or let it sour and the carts stop); paying the brigands' toll on the pass
(no one dies, but they come back for more, and Highmoor may hear of it); a deserter hiding in the
Whisperwood (turn them in, let them go, or talk them into going back).

**Endings that fit the life:** the chronicle reads whether you lived as a hero, an outlaw, a householder, a
highlander, a peacemaker, an honest worker or a wanderer, and its *Afterwards* tells what became of the
people and towns you touched.

### Over the pass: the Greyfells

South of Millbrook the **Greyfell Pass** climbs to **Highmoor**, a mining town under the crags. Brigands
gather on the pass if no one clears them, and while they hold the road Highmoor's trade dries up — and the
valley's forges go without Highmoor iron. Up on
the **Drake's Crag**, Cinderwing the drake takes the flocks — and, as it grows bolder, the people.

- **Conversations have choices** built from the simulation: promise to help (and pay for breaking your
  word), report a task done, give food or feverwort, make peace in a feud or take a side, ask the news or
  what people say about you, trade, or coax an outlaw home from the Hollow.
- **You see consequences:** "✦ Edda will remember this kindly" notes when you change someone's mind, and
  a "While time passed…" summary when days go by.
- **Combat:** health bars for you and every foe in sight, damage numbers, a flash when you're hit;
  wounded wolves and cutthroats may run.
- First-time hints appear once each, and a **Next** line on the right suggests what to do (trouble first,
  then your promises, then the story and the places worth finding). Type `next` for the same in text.

### Indoors

Every building has a roof you can't see through, and a door (∩). Walk through the door — or just click
the building — to go inside: a separate, furnished map of rooms generated for what the building is
(a cottage's hearth, table and bedroom; the inn's counter, tables and guest rooms; the forge and anvil;
the chapel's pews and altar; the reeve's hall and office; the guardhouse bunks; the mill; Thornwick's
longhouse and smokehouse…), the same every visit.

- People walk to their door and go in. Inside they sleep in their beds, eat at the table, sit by the fire,
  work the forge or the counter or kneel at the altar — and come out again when their day moves on.
  On fair evenings the town gathers out of doors — round the well, on the green, chatting over the fence,
  the old sitting out on the bench; foul weather (and late drinkers) fill the inn.
- Firelight, candlelight, and daylight through the windows; walls hide the rooms you haven't looked into.
- The town carries on while you're inside: people come and go, raids happen without you.
- Homes keep their strongbox inside. At night, a house that isn't yours is someone's bedroom: sleepers
  may wake. The inn, the chapel and the barns are open to anyone.
- Trade at the forge and the inn counter from inside; warm yourself at a lit hearth.

### The story, and the valley over time
- **The Emberveil.** An ember sleeps under the valley, bound by three shards. The binding thins every day —
  faster with every grave and while the Barrow is at its worst — bringing omens, then ember-wights walking
  into villages at night (live, like raids), then scorched harvests, and at the last the valley burns.
  Ask a priest, elder or healer about the red skies; find the shards (the Barrow-King, the chief of the
  Hollow, the Ember Heart at the bottom of the Ember Deep) and bring them to a priest to seal it.
- **The chronicle.** Your deeds are recorded as you do them. When the story ends — the Veil sealed, the
  valley burned, or you choose "End my story here…" — the game writes your chronicle: what you did, what
  they called you, who loved and hated you and why, the valley's weddings, births and graves. Save it as a
  text file. (Journal → Chronicle → "Read the story of your life so far" any time; `chronicle` in the
  terminal.)
- **Titles** are earned, not grinded — Friend of Ashford, Wolfbane, Warden of the Valley, Bane of the
  Hollow, Peacemaker, Healer's Hand, Keeper of the Veil… each makes you hardier.
- **A home**: tell a village elder you'd like to settle (40 gold); rest there free.
- **Population**: couples have children who grow up and take up a trade; the old die; trades pass to
  heirs; newcomers arrive to fill empty roles and empty houses. Bandit camps that bleed the valley dry turn
  on themselves; the priest's vigils quiet the Barrow; carters keep food moving. The valley has cycles.
- **Thornwick**, a third village, is generated per world (layout and people) by the town generator in
  `src/engine/map.ts`. **The Ember Deep** below it is generated caverns with spiders, bats, ash-slimes,
  fire imps and the Ember Heart.
- **Gear** is generated from the 1-bit pack: weapons, armour, rings, amulets, potions — with quality and
  epithets. It drops from the dead and waits in a chest on every dungeon level; the forge stocks new gear
  weekly and buys yours. Wear it from your pack (I).
- **More errands**: carry a parcel to someone in another village; find a lost heirloom in the
  Whisperwood; bring wolf pelts. Ordinary people ask these of you now and then.

### People, crime and companions
- **Daily routines**: breakfast, work, lunch at the inn or home, an afternoon market run (more often when
  food is scarce) or chores in the yard, evenings with friends, bed. Field hands spread across the whole
  field and shift about; healers, weavers, smiths and millers step outside now and then to dry herbs,
  hang cloth or cool a blade. Hover anyone to see what they're doing.
- **Conversations you steer** (`src/content/dialogue.ts`, `src/game/conversation.ts`). People greet you
  (and mention what they're in the middle of); the rest you ask for — "What's the news?", "How are things
  with you?", "What's your work like?", "Is something on your mind?", "What do people say about me?". Each
  question gets one answer; ask again for the next. Once you've heard all they know, the question greys
  out ("nothing you haven't heard") until something new happens. Someone who came looking for you, or
  whose trouble can't wait, tells you straight out. Typed: `ask edda news`.
- **Skills and actions** (`src/game/skills.ts`, K for the panel). Nine skills grow as you use them:
  persuasion, intimidation, deception, charm, athletics, sleight of hand, stealth, perception, survival.
  Everyone can shove, pick a pocket, persuade, intimidate, examine and search; the rest are taught, for a
  price and an afternoon — the captain or a guard teaches grappling and disarming, the urchin how to trip a
  man and knock him cold, the innkeeper charm and flattery, the peddler how to lie and grease a palm, the
  hunter how to search properly. Ask them in conversation.
- **Ways of talking** (`src/game/approach.ts`): "Speak to them differently…" — reason, be warm, flatter,
  lean on them, lie, offer coin. People take each their own way: the proud lap up flattery and bristle at
  threats; the kind warm to warmth; the brave respect a straight argument and see through praise; the
  desperate fold to menace and take any coin; children believe anything. Persuaded, someone trusts you
  more for the day (enough, perhaps, to travel with you or take you on); threatened, they tell you what
  they know — and remember it; lied to and catching you, they won't forget. Once a day per way per person.
- **Hands** (`src/game/scene/moves.ts`): in the E menu, grouped — with your hands (shove anyone; in a
  fight grapple a foe so it can't strike, trip it so your next blow lands harder, disarm the armed) and
  against the law (pick a pocket, knock someone out from behind for an hour, attack).
- **Examine and search** (`src/game/scene/perceive.ts`): Examine replaces Look; a sharper eye sees more —
  how old a thing is, who's been at it, a token under someone's shirt, smoke on someone's sleeves — and
  spots what's hidden. Search a woodpile, a crate, a hollow log: coins, a torch, feverwort, or things worth
  keeping (rope, nails, flint, cloth, scrap iron). Rummaging by someone's house, seen, is theft.
- **Tales travel** (`src/content/tales.ts`): once a deed is the talk of one village it travels to the
  next within a week, fainter and taller with each telling — so a hero is greeted warmly where they've
  never been, and a murderer finds doors shut.
- **Rumours are real information.** People who were there know what happened; they tell their friends;
  the peddler carries news between villages. You hear what the people around you know — by asking, on
  arrival, or by **overhearing** two people chatting near you.
- **Voices**: the proud are curt, the kind warm, gossips can't help themselves, the brave are blunt,
  the desperate anxious, children ask if you've killed a wolf. People talk about their family, their
  neighbours, their trade, the sky — and try not to repeat themselves.
- **Crime.** Pick pockets and attack people (Enter menu, or in conversation — always confirmed). Doors are
  locked at night; every home has a strongbox; deeper dungeon chests are locked. Lockpicks (from Pell, or
  the fence) can snap. Anyone awake who sees you is a witness: they remember, the story spreads, and in a
  village a fine goes on your head — shops refuse you and the captain (or elder) comes for you: pay, serve
  three days, or resist. The beaten beg for mercy; killing is murder.
- **Fire** (`src/game/scene/fire.ts`). Press **F** (or Enter → Set fire…, or type `burn`) beside a haystack,
  a woodpile, a cart, a field of ripe wheat or the wall of a house, and strike a flint — it asks first.
  Fire grows, leaps to whatever's beside it, and burns it: things to ash (for a dozen days), fields to black
  stubble (and the town's food with them), a house to a shell (rebuilt in time, if the town can afford it).
  Rain damps it down and nothing catches in a downpour. When the bell rings the town turns out: the able
  run to the well, the river, a trough or a water butt and throw pails on the flames; children and the old
  stand back and watch. Walk into flames to beat at them yourself. Seen setting it, it's arson — a big
  fine, and a family burned out of their home won't forget. Leave town mid-blaze and the big fires take
  what they were taking. Join the bucket line yourself: walk into the well (or the water) for a pail, then
  into the flames — carry a few and the town thanks you (and someone presses a coin on you).
  A burned-out family lodges at the inn or barn; after a week the ruin becomes scaffolding, with the
  labourers and the family at work on it, until it stands again. **Nobody saw you?** The law blames
  someone — whoever has a quarrel with the family, or a name for trouble. Go to the captain (or elder) and
  own up, or in three days they take the stocks and the fine for you, and your chronicle says so.
- **A trade of your own** (`src/game/careers.ts`): ask any master "Would you take me on?" — the smith, the
  innkeeper, the captain of the watch, a farmer, the miller, the baker, the healer, the weaver, a fisher,
  a miner, a carter, a woodcutter, a shepherd, the priest, the elder. You start at the bottom (bellows-hand,
  pot-washer, recruit, field hand…) and work shifts — use the workplace (the forge, the counter, the door)
  or tell them you're here for your shift — at the right hours, once a day. Turn up and you're promoted
  (apprentice, journeyman, master; server, cellarman, right hand; watchman, sergeant, lieutenant…) with
  better pay and something besides: a discount at the forge, a free bed at the inn, food or feverwort to
  take home, fewer bandits on the roads, a town that eats or prospers better. Stay away three days and
  your standing slips; a week and you're put back a rank; a fortnight (or a week at the bottom) and you're
  let go. Crimes in the town cost standing; assault, murder or arson — or turning on your master — and
  you're out on the spot. One trade at a time; you can give notice. `status` and the side panel show
  where you stand, you wear your trade (an apron at the forge, a helm and later a sergeant's cape in the
  watch, flour on your cap at the mill), and folk where you work greet you by your rank. Once trusted, ask
  your master for **a bigger job** — spearheads for the watch, a feast for the inn, the harvest in early,
  the Hollow pushed back — and see it through by its day for a purse; **move to a rival master** of the
  same trade at your rank (your old master minds); and as a master, **take an apprentice** who works your
  shifts with you and in time becomes a smith (or a baker, or a healer) in their own right.
- **Odd jobs** (`src/game/jobs.ts`): ask people at their work "Need a hand?" — help in the fields (more food
  for the town at harvest), haul ore, split logs, mend nets, work the bellows, carry flour, knead dough,
  serve tables at the inn, help with the flock, or stand the night watch (it keeps the bandits back a
  little). Hours pass, you're paid a few coins, and they think better of you; once a day each. At dusk the
  lamplighter will let you do the lamp rounds: light every lamp before eleven for 4 gold.
- **Street lamps** (`src/game/scene/lamps.ts`): each town has a lamplighter who goes round at dusk lighting
  them and at dawn putting them out; lose the lamplighter and the lamps stay however they were left. Walk
  into a lamp to light or snuff it — putting the town's lamps out after dark gets you told off. Dusk comes
  by the season (half past four in winter, half past seven in summer) and the lamplighter keeps those
  hours. On fair days and wedding days strings of paper lanterns hang across the green, and in mid-autumn
  it's **bonfire night**: a great fire on the green and the whole town round it. Fire itself goes by the
  season too: tinder-dry in late summer, damp in spring, and green spring shoots won't catch at all.
- **The night fires** (`src/content/firebug.ts`): some weeks in, someone in one of the villages starts
  setting fires after dark — a haystack, a woodpile, then a house. The law blames the lamplighter: who
  else is out every night with a flame? Sit up late in that town on a fire night (after the inn shuts) and
  you may see who it really is. Tell the law — they're taken up, the lamplighter's cleared, the town pays
  you — or face them, hear why, and keep their secret if they stop.
- **Companion.** Ask someone who trusts you to travel with you. They follow, fight beside you, comment on
  what happens and judge what you do — hurt their family and they leave. Walk into them to swap places.
  If they fall, they're buried at home.
- **The outlaws.** Crimes and mercies raise your standing with them; killing bandits lowers it. Trusted,
  you can walk into the Hollow, pass highwaymen unmolested, trade with the fence (better prices, lockpicks)
  and even talk the chief out of their ember shard.
- **The Kindled**, a cult that wants the Veil open, recruits the unhappy once the sky turns red. They feed
  the Veil and set fires. Overhear them, lift an ember token from one's purse, or watch who gathers at
  **the Old Stones** (a new generated place north of the Whisperwood) after dark — then expose them to a
  captain, elder or priest, or confront them yourself.
- **Developer panel**: press **`** (backquote). See `PLAYTEST.md` for a guided first hour.

### A living world
- **Seasons and weather** (28-day seasons; rain, storms, snow, fog) change the harvest, give raiders cover,
  and bring winter fevers — and you see them: rain streaks, snow, lightning, fog banks.
- **Night** falls with pools of light around you, fires, the forge and lit windows.
- **People talk**: barks drawn from their lives as you pass, pairs chatting (hover them to hear what
  about — often you), feuds boiling over in the street with a crowd, someone walking up to you with a
  request, travellers arriving along the roads.
- **Events on the map**: if you're in town when bandits raid, the raiders come in along the roads for the
  stores and houses — fight them off and the town remembers. Funerals gather at the churchyard, where
  every villager who dies gets a grave you can read. Weddings fill the square with bunting and bells.
- **Letters** from people you know reach you on the road.
- **Ambient life**: chickens, a dog that tags along, the inn cat, crows over failing fields, birds that
  scatter in the Whisperwood, rats underground; chimney smoke, forge sparks, smouldering ruins,
  shimmering water, hatched shadows. An ember accent marks fire and danger. Motion is smoothed and
  respects reduced-motion settings.
- **The clock runs** (Settings → Clock): a minute a second while you stand still (fast, steady, slow,
  or off — only when you act), so the town goes about its day around you. It stops while a window is
  open, while you type, and for a fight. P pauses it.
- **Fights, turn by turn**: when something hostile is awake and near, a bar under the map shows who's in
  it — you and each foe, with health and what they mean to do (*will strike*, *closing in*, *reeling*,
  *running*) — and an icon over each foe says the same. Your actions sit on the bar, numbered: strike,
  your moves (shove, grapple, trip, disarm), dodge (a good chance the next blow misses), drink a
  draught, eat, hold still. Press 1–9, or walk into a foe to strike as before.
- **Hunting**: beasts you kill in the wilds lie where they fell for a day. Skin them with your knife (a
  pelt, if your hand's steady) and cut meat; cook it over a hearth, a campfire, or a fire you build at an
  old fire ring with a lit torch or a flint (it feeds you better than bread, and survival grows with it).
  A hunter tans pelts into leather (or buys them raw); the smith, weaver and peddler buy leather.
- **Sneaking** (`src/game/scene/stealth.ts`, **C** to crouch): slower (until you've practised), silent,
  and much harder to see. Whether anyone notices you depends on the light on you (a lit torch is a
  beacon), which way they're looking, how near you are, and whether they hear your footsteps (beasts hear
  further). Each person and beast grows aware of you while they can see or hear you, and forgets when
  they can't; while you sneak, a **?** shows over the suspicious and a **!** over those who've seen you.
  Witnesses to a crime are only those who actually make you out; sleeping wolves stay asleep if you creep
  past; sleepers in a house you've broken into are less likely to wake. Stealth grows as you sneak near
  people who might have seen you.
- **The guild** (`src/game/guild.ts`): the fence in the Hollow takes on people with light fingers (lift a
  purse or two first). Ask for work: cutpurses lift three purses in a town; burglars crack a particular
  strongbox; shadows listen in on someone up close, unnoticed, or put them to sleep with no one seeing;
  the Knife of the Hollow takes the contracts no one else will. Clean work is paid and, in time, promoted
  (two lockpicks each rank); be seen, or miss the day, and the job's blown and the fence remembers. The
  journal's Tasks tab shows the job in hand.
- **Seeing and hearing** (`src/game/scene/sight.ts`): you see what's in line, in light, and in the
  direction you're facing — clearly ahead, less to the sides, only what's beside you behind your back.
  By day the sky lights everything; at night only lamps, windows, fires and your torch, with a little
  starlight; underground only what you carry. What's out of view fades softly rather than in blocks.
  What you can't see you may hear: a ripple marks the sound and a sign says what it is (a paw print for a
  beast, footprints, voices, a fight, a dog), and growls and fights are told in the log ("You hear a grey
  wolf growling, somewhere to the west"). Loud things carry further; far sounds are vaguer.
- **Torches** (`src/game/torch.ts`): no glow about you unless you carry a flame. **T** lights one (or puts
  it out); it burns four hours, lights a warm pool round you and shows in your hand. You start with three;
  the market sells three for 5 gold. The lamplighter and the night watch carry them too. Your hands show
  what you do — a bite of bread to the mouth, something tucked into your pack, a light struck.
- **Two looks**: colour pixel art (the default) or ink glyphs. Every picture is drawn by the game itself, in
  code (`src/web/art/`): seasonal grass, paths and shores and fences that join their neighbours, trees
  that stand over the row behind, roofs with dormers and weathering, two-storey timber-framed or stone
  front walls (upper windows that light up in the evening, a hood over the door) with braces, shutters, window boxes and a stone footing, trade signs over the inn, forge, healer and the
  rest, floorboards, rugs and furniture drawn facing the way it stands, and people built in
  layers — skin, build, hair, beard, clothes, and whatever their work puts on them. People face the way
  they walk (front, back and side) with a two-step stride; a blow lunges and the struck flash white.
  Pixel rain splashes, snow drifts, smoke rises in puffs, rings spread on the water; at night windows glow
  where someone's home, and street lamps along the roads and lanterns by the well and stalls light the way:
  warm, gently wavering pools of amber light, a halo round each flame, moths about the lamps on summer
  nights, and the wet ground shining under them in the rain.
- **Towns full of things** (`src/game/scene/props.ts`): street lamps, a signpost at each road out,
  benches and a notice board in the square, and round every building what its trade leaves about — kegs
  and tables at the inn, an anvil and quenching trough at the forge, a haycart at the barn, herb beds at
  the healer's, nets and fish racks at the smokehouse, woodpiles and washing lines at the cottages — plus
  bushes, stumps, stones, wildflowers and a scarecrow in every field. They're placed from the world seed,
  the same each visit; the solid ones block the way, but never so as to cut anywhere off. The wilds are
  dressed too: bracken, mushrooms, brambles and mossy fallen logs in the Whisperwood, heather, boulders and
  a standing stone or two on the moor and at the Old Stones, old fire rings round the Hollow. Indoors,
  the walls carry what each house would: herbs drying at the healer's, pans and strings of onions in a
  cottage, tools in the barn, horseshoes at the forge, shields and spears in the guardhouse. **See every picture at
  `/gallery.html`** (zoom, filter, three backgrounds) while `npm run web` runs.
- **Sound and music** (off by default; Settings): wind, rain, fire, bells, blows; footsteps that change
  with the ground (grass, road, boards, stone, snow, a splash); birds by day — busy in spring, few in
  winter — and owls at night; and music made up as it plays: a lute in town, a flute in the wilds, a drone
  and far bell underground, a jig in a full inn, drums in a fight. All generated in the browser.

Each step is a minute; crossing midnight runs a day of the simulation. `wait until evening` (or the
Enter menu) skips ahead a few hours. Saves go to browser storage
automatically (`save` / `load` / `new` in the command box). The **Saves** button has three named slots
(save, load, delete) and can save the game to a `.json` file and load one back — to keep a copy, move to
another browser, or send someone a world where something odd happened.

- **Towns are drawn by hand** in `src/content/maps/*.ts` — just text. Legend is in `src/engine/map.ts`.
  Lower-case letters mark named spots (homes, workplaces) and digits mark roads out; each town file says
  who lives and works where. Run `npm run maps` after editing.
- **Dungeons are generated** from the world's seed: the Barrow differs in every world but stays the
  same within one. Explored tiles and the dead you've laid to rest are remembered.
- **The simulation shows on the map:** people keep daily routines (fields by day, the well or inn at
  dusk, home at night); sick people stay in bed; feuding neighbours avoid each other; raids can burn a
  building, which stays a ruin until rebuilt (and its family sleeps elsewhere); crops wither and market
  stalls empty in a famine; the forge is cold if the smith is gone; bunting goes up for weddings; at night
  you can only see what's near you.
- **The Whisperwood and the Hollow are generated per world** (`src/content/maps/whisperwood.ts`, `hollow.ts`).
  The forest grows from a cellular automaton with clearings, a pond and paths winding to every road;
  each day brings a new wolf pack (bigger while someone's asked you to deal with it) and fresh feverwort
  (`*`, walk over it). The Hollow is a ravine camp — palisade, tents, cookfires, the chief's great tent —
  and who's in it comes from the simulation: bandit strength sets the guards, villagers who fled appear
  by name (hostile if they hate you, willing to talk if not), and beating the chief asks you to spare or kill.

## Architecture

    src/engine/    Generic, game-agnostic. Pure functions over plain JSON state. No I/O.
      types.ts     WorldState — everything is serialisable data (save = JSON.stringify)
      rng.ts       Seeded RNG; its state is stored in the world so runs are reproducible
      rules.ts     The rule (storylet) runner
      sim.ts       One tick = one day: run rules, expire ignored requests
      world.ts     Helpers: remember(), kill(), news(), giveRequest() ...
    src/content/   Everything specific to this game. Data + rules.
      world.ts     Locations, NPCs, starting state
      rules/*.ts   Economy, threats, social, health rules
      requests.ts  What NPCs can ask for — and what happens if you ignore them
      dialogue.ts  Speech assembled from state (opinion, memories, needs, rumours)
    src/game/      Player-facing layer: commands, combat, the Game class (input → output lines)
    src/game/scene.ts  The walkable map: movement, clock, sight and turns (UI-agnostic); its parts live in
      scene/         townsfolk (routines, chatter), buildings (roofs, doors, in and out), interior (rooms,
                     occupants, lighting), thievery, fighting, raids, places, companions, look (drawing, hover text)
    src/engine/interior.ts  Generated building interiors: rooms, furniture, beds, seats, work places
    src/engine/towngen.ts   Generated towns (organic clearings, streets, houses facing them, water)
    src/game/commands.ts   Gathers the text commands, which live by theme in src/game/commands/
                   (info, time, people, trade, wilds, shared helpers)
    src/game/home.ts   Day jobs, the house you can buy, furnishing and your stash
    src/game/standing.ts   Prices by reputation, regulars, bolted doors, night patrols
    src/content/leads.ts   Rumours that lead somewhere; folk.ts the ordinary townsfolk;
                   maps/highlands.ts and rules/highlands.ts the Greyfells
    src/game/guide.ts  The "Next" suggestion
    src/game/conversation.ts, shop.ts   Choices and shop stock, built from the world (UI-agnostic)
    src/cli.ts     Terminal front-end
    src/web/       Browser front-end: main.ts (input, log, saves, hints), panels.ts (talk, shop, journal,
                   pack, world map, help), render.ts (the map), modal.ts, dom.ts — plus web/ (html, css)
    src/tools/     simulate.ts (the world alone, for tuning), bot.ts (a headless player that tries
                   everything — settling, companions, marriage, tolls, dilemmas — logs the world every ten
                   days, warns when it drifts out of balance and lists rules that never fire —
                   `npm run bot`), maps.ts (preview and check every map)
    src/game/opening.ts  The first hour; scene/remarks.ts what your companion says as you go
    src/web/art/   All the pictures, drawn in code: pixels.ts (palette, painter), ground.ts (terrain,
                   buildings, interiors, furniture), figures.ts (people in layers, beasts), items.ts
    src/web/create.ts  "Who are you?" — naming yourself and choosing your look
    src/web/gallery.ts Every picture on one page (web/gallery.html)
    src/web/tour.ts    Every place drawn whole, at any season and hour (web/tour.html)
    src/web/sound.ts   Ambience, footsteps, birds and generated music
    tests/         `npm test` (node:test): reachability of every map, dungeon balance (a bot), crime and
                   companions, rumours, the Kindled, the ending, old saves, interiors, the guide,
                   simulation health, determinism and save size, standing, jobs and houses, rumours,
                   the Greyfells

Both front-ends run exactly the same engine, content and game code.

## Adding content

- **New event:** append a `Rule` to a file in `content/rules/`. Give it a `scope`
  (world / location / npc), a `when` condition, a `chance`, and a `fire` effect. Rules never call
  each other — chains emerge when one rule's effects meet another's conditions.
- **New quest type:** add a `RequestDef` in `requests.ts` (describe / onComplete / onExpire),
  and a rule that hands it out via `giveRequest()`.
- **New place or person:** add to `content/world.ts` (give them an `age`, `kin` and optional `spouse`).
- **Relationship rules** live in `content/rules/relationships.ts`.
- After any change, run `npm test`, and `npm run sim -- 100 --runs=100` to check the world neither dies
  instantly nor stagnates.
- **New building:** give its spot a name in the town's `buildings` and a kind in `kinds` (cottage, inn,
  forge, chapel, hall, guardhouse, mill, longhouse, smokehouse, healer, weaver, hunter, farmhouse, barn) —
  its interior is generated from that.
