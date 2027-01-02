// What a new player is offered first: one opening for each situation. An option brings what it takes to play it
// (`openings`, ids in path.js): the opening itself and an answer to the other moves the opponent may choose.
// Only openings with a course are here. A situation can have several options, of which a player takes one.
export const STARTERS = [
  { side: 'white', when: 'Your first move', options: [
    { id: 'italian', name: 'Italian Game', text: 'Open, attacking games', section: 'italian', moves: 'e4 e5 Nf3 Nc6 Bc4', openings: ['italian', 'sicilian', 'french', 'carokann', 'scandinavian', 'whiteopen', 'whiteother'] },
    { id: 'london', name: 'London System', text: 'The same solid set-up every game', section: 'londond5', moves: 'd4 d5 Bf4', openings: ['londonwhite'] },
  ] },
  { side: 'black', when: 'When White plays 1.e4', options: [
    { id: 'e5', name: '1...e5', text: 'Teaches the basics best', section: 'ruy', moves: 'e4 e5', openings: ['italianblack', 'ruy', 'scotch', 'blackopen'] },
    { id: 'carokann', name: 'Caro-Kann Defence', text: 'Solid, with few early tricks', section: 'carokann', moves: 'e4 c6 d4 d5', openings: ['carokannblack'] },
  ] },
  { side: 'black', when: 'When White plays 1.d4', options: [
    { id: 'kid', name: 'King’s Indian Defence', text: 'One set-up, then you attack', section: 'kid', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', openings: ['kid', 'london', 'blackother'] },
    { id: 'qgd', name: 'Queen’s Gambit Declined', text: 'Classical and hard to break', section: 'qgd', moves: 'd4 d5 c4 e6', openings: ['qgd', 'blackother'] },
  ] },
];

// Pure. The map sections to keep at hand for these openings: one for each option that is taken as a whole, and the
// first section of every other opening.
export function keptAtHand(openings, unit) {
  const whole = STARTERS.flatMap((s) => s.options).filter((o) => o.openings.every((id) => openings.includes(id)));
  const rest = openings.filter((id) => !whole.some((o) => o.openings.includes(id)));
  return [...new Set([...whole.map((o) => o.section), ...rest.map((id) => unit(id).sections[0])])].slice(0, 4);
}
