// Millbrook — a market town on the river. Edit the drawing freely; see the legend in src/engine/map.ts.

import type { TownDef } from '../../engine/map.ts';

export const millbrook: TownDef = {
  id: 'millbrook',
  rows: String.raw`
TTTTTTTTTTTTTTTT2TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
TT  T  T   TTT  :    TT TTTTTT~~~T TT    TTTT T T  TT T TT  TTTT
T               :             ~~~                              T
T  ###########  :             ~~~   #########   ###########    T
T  #.........#  :  ########   ~~~   #.......#   #.........#    T
T  #.___.....#  :  #......#   ~~~   #...h...#   #.__......#    T
T  #..k......#  :  #.F....#   ~~~   #.......#   #.........#    T
T  #......i..#  :  #...g..#   ~~~   #.......#   #....r....#    T
T  #.........#  :  #......#   ~~~   #.......#   #.........#    T
T  #####+#####  :  ###+####   ~~~   ####+####   #####+#####    T
T       :       :     :       ~~~       :            :         T
T       :       :     :       ~~~       :            :         T
1:::::::::::::::::::::::::::::===:::::::::p::::::::::::::::::::3
T     :::::::::::             ~~~    :           :             T
T          :        s         ~~~    :           :             T
T       S  S  S  -----+-----T ~~~ ###+####    ###+#####        T
T          m     |         |  ~~~ #......#    #.......#        T
T                |    y    |  ~~~ #......#    #.......#        T
T                |         |  ~~~ #...l..#    #...q...#        T
T                -----------  ~~~ #......#    #.......#        T
T                  TT T    T  ~~~ ########    #########        T
T  TTTT T  T T T T     T   T T~~~ TT T       TT  TT  T    TT T T
T    T TT     TT  TT  T      T~~~  T     T                   T T
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
`,
  points: {
    i: 'the Drowned Lantern inn',
    k: 'the inn counter',
    g: "Osric's forge",
    m: 'the market',
    h: 'the chapel',
    r: "the reeve's hall",
    q: 'the guardhouse',
    l: 'the mill',
    p: 'the bridge watch',
    s: 'the green',
    y: 'the churchyard',
  },
  exits: { 1: 'ashford', 2: 'whisperwood', 3: 'barrow' },
  homes: { marta: 'i', osric: 'i', corin: 'i', ilse: 'h', pell: 'h', aldous: 'r', hale: 'q' },
  work: { elder: 'r', captain: 'p', innkeeper: 'k', smith: 'g', priest: 'h', urchin: 'm', peddler: 'm' },
  social: 'i',
  lodging: 'i',
  spawn: 's',
  buildings: {
    i: 'the Drowned Lantern inn',
    g: "Osric's forge",
    h: 'the chapel',
    r: "the reeve's hall",
    q: 'the guardhouse',
    l: 'the mill',
  },
  kinds: { i: 'inn', g: 'forge', h: 'chapel', r: 'hall', q: 'guardhouse', l: 'mill' },
};
