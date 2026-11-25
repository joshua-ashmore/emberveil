// Ashford — a farming hamlet. Edit the drawing freely; see the legend in src/engine/map.ts.
// Lower-case letters are named spots, digits are roads out. Run `npm run maps` to check your edits.

import type { TownDef } from '../../engine/map.ts';

export const ashford: TownDef = {
  id: 'ashford',
  rows: String.raw`
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT22TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
TTT TTTTTTTTTT TT   T T TTTT T::TTTTT TT TT  T T  T TT TTT    TT
T   -------------------       ::                            T TT
T   |"""""""""""""""""|       ::  ########    #########       TT
T   |""""""""f""""""""|       ::  #......#    #.......#        T
T   |"""""""""""""""""|       ::  #._.b..#    #._..c..#        T
TTT |"""""""""""""""""|       ::  #......#    #.......#    TTT T
TT  --------+----------       ::  ###+####    ####+####    T   T
TT          :                 ::     :            :            T
T  #########::::::::::::::::::::::::::::::::::::::::::         T
T  #.......#        :   S S S               :              T   T
T T#._.a...+:::::::::     m     o           :              T T T
T  #.......#        :           w           :::::::::::::::::::1
T  #########        :                       :      :           T
T T                 :::::::::::::::::::::::::  ####+##### T  T T
T T                           -----+-----      #........#    T T
T      ~~~~~     T  TT     T  |    y    |    T #...d....#    T T
TTT ~~~~~~~~~~~        TT    T|         |      #........#T     T
T  ~~~~~~~~~~~~~              ----------- T    ##########      T
T   ~~~~~~~~~~~    T                           T T             T
T      ~~~~~ T   T   T T           TT  T   T T         T T     T
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT
`,
  points: {
    a: "Bram's farmhouse",
    b: "Edda's cottage",
    c: "the healer's house",
    d: 'the old barn',
    f: 'the fields',
    w: 'the well',
    m: 'the market stalls',
    y: 'the churchyard',
  },
  exits: { 1: 'millbrook', 2: 'whisperwood' },
  homes: { bram: 'a', tomas: 'a', edda: 'b', wren: 'c' },
  work: { farmer: 'f', farmhand: 'f', elder: 'w', healer: 'c', peddler: 'm' },
  social: 'w',
  lodging: 'd',
  spawn: 'w',
  buildings: { a: "Bram's farmhouse", b: "Edda's cottage", c: "the healer's house", d: 'the old barn' },
  kinds: { a: 'farmhouse', b: 'cottage', c: 'healer', d: 'barn' },
};
