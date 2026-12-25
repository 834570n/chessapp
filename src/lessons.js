// The fundamentals course: short lessons on how to play an opening you don't know by heart.
// A step has a position (`moves` from the start, or a `fen`), the side at the bottom (`side`)
// and drawings, and is one of three kinds:
//   text only            something to look at
//   ask + answers        a move to play; every move in `answers` is right, `good` says why, and
//                        `wrong` explains particular mistakes (by move); `hint` covers the rest
//   ask + options        a question; one option is `ok`, and each has a `why`
export const LESSONS = [
  {
    id: 'centre', name: 'Take the centre', summary: 'Why the first moves are nearly always e4, d4, e5 or d5.',
    steps: [
      { moves: '', shapes: [['d4', null, 'yellow'], ['e4', null, 'yellow'], ['d5', null, 'yellow'], ['e5', null, 'yellow']], text: 'These four squares are the centre. Most opening moves are about them: standing on them, attacking them, or stopping the other side from having them.' },
      { fen: '7k/8/8/8/4N3/8/8/N6K w - - 0 1', shapes: [['d6', null, 'green'], ['f6', null, 'green'], ['c5', null, 'green'], ['g5', null, 'green'], ['c3', null, 'green'], ['g3', null, 'green'], ['d2', null, 'green'], ['f2', null, 'green'], ['b3', null, 'red'], ['c2', null, 'red']], text: 'Here is why. The knight in the middle can go to eight squares. The knight in the corner can go to two. Pieces do more from the centre.' },
      { moves: '', ask: 'Put a pawn in the centre.', answers: ['e4', 'd4'], good: 'Yes. The pawn takes space and opens a path for a bishop, and the queen too.', hint: 'Move the pawn in front of your king or queen two squares.' },
      { moves: 'e4 a6', ask: 'Black made a small move at the edge. Take the space you have been given.', answers: ['d4'], good: 'Two pawns side by side in the centre. That is the best start you can get, so take it when it is free.', wrong: { Nf3: 'A good move, but there is something even better: a second pawn in the centre.', f4: 'This takes space, but it also opens lines to your own king.' }, hint: 'Which pawn can stand next to the one on e4?' },
      { moves: 'e4', side: 'black', ask: 'Now you are Black. Make sure White doesn’t get both centre squares for free.', answers: ['e5', 'c5', 'd5', 'e6', 'c6'], good: 'Good. If White plays d4 now, you can fight for the centre at once. Your own main answer is 1...e5.', wrong: { a6: 'White answers d4 and has the whole centre.', Nf6: 'This attacks e4 and is playable, but White can chase the knight with e5. Use a pawn.' }, hint: 'Use a pawn: your main answer is the king’s pawn, two squares.' },
      { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4', side: 'black', shapes: [['g7', 'd4', 'green'], ['f6', 'e4', 'green']], ask: 'This is your King’s Indian. White has three pawns in the middle and Black has none. Has Black forgotten the rule?', options: [
        { text: 'No. Black attacks the centre with pieces and will hit it with a pawn soon', ok: true, why: 'Exactly. You can let White have the centre if you attack it. In the King’s Indian the attack comes with ...d6 and ...e5.' },
        { text: 'Yes. Black has already lost the opening', why: 'Not at all. Look at the knight and bishop: both already bear down on the centre.' },
        { text: 'It doesn’t matter, because the centre is only important later', why: 'It matters now. If Black never hits this centre, White’s pawns will push the pieces back.' }] },
    ],
  },
  {
    id: 'develop', name: 'Bring out your pieces', summary: 'Knights and bishops first, one move each.',
    steps: [
      { moves: 'e4 e5 Nf3', shapes: [['f3', 'e5', 'green'], ['f3', 'd4', 'green']], text: 'Developing means moving a piece from its starting square to one where it helps. This knight comes out, attacks a pawn and watches the centre, all in one move.' },
      { moves: 'e4 e5 Nf3', side: 'black', ask: 'White attacks your e5 pawn. Protect it by bringing out a piece.', answers: ['Nc6'], good: 'The pawn is safe and a piece is out. A move that does two jobs is what you look for.', wrong: { d6: 'This protects the pawn too, but it shuts in the f8 bishop and no piece comes out.', f6: 'This opens a path to your king. White can even take on e5 and attack with the queen.', Qf6: 'The queen is out too early. White will chase it with a developing move.', Nf6: 'This is a real opening, the Petrov, but it attacks e4 instead of protecting e5.', Bd6: 'This protects the pawn, but the bishop blocks your d-pawn.' }, hint: 'Which knight can protect e5?' },
      { moves: 'e4 e5 Nf3 Nc6', ask: 'Bring out your king’s bishop to a square where it does something.', answers: ['Bc4', 'Bb5'], good: 'From c4 the bishop looks at f7. From b5 it looks at the knight that guards e5. Both are main openings, and c4 is yours: the Italian.', wrong: { Bd3: 'The bishop blocks your own d-pawn, so the other pieces have trouble getting out.', Be2: 'Safe, but the bishop sees very little from there. Go further.', Ba6: 'The b7 pawn just takes it.' }, hint: 'Look for a square on the long diagonal from f1 where it attacks something.' },
      { moves: 'e4 e5 Qh5', side: 'black', shapes: [['h5', 'e5', 'red']], ask: 'The queen comes out on move two and attacks e5. Protect the pawn and develop.', answers: ['Nc6'], good: 'Right. The queen has done nothing yet, and soon you will chase it.', wrong: { g6: 'Careful: Qxe5+ comes with check, and then the queen takes your rook on h8.', Nf6: 'It chases the queen, but White takes on e5 with check.', d6: 'This protects the pawn, but a piece move is better.' }, hint: 'The same knight move as before works again.' },
      { moves: 'e4 e5 Qh5 Nc6 Bc4', side: 'black', shapes: [['h5', 'f7', 'red'], ['c4', 'f7', 'red']], ask: 'Now White threatens checkmate on f7. Stop it and chase the queen.', answers: ['g6'], good: 'The queen has to move again. After Qf3, play ...Nf6. White has moved the queen twice while your pieces came out.', wrong: { Nf6: 'That allows Qxf7, checkmate. Always look at what the last move threatens.', Qe7: 'That stops the mate, but it blocks your bishop. There is a move that also chases the queen.', Qf6: 'That stops the mate, but there is a move that also chases the queen.', Nh6: 'That stops the mate for now, but a pawn can do it and chase the queen.' }, hint: 'One pawn move blocks the queen’s view of f7 and attacks it.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', ask: 'What is the best use of the next few moves?', options: [
        { text: 'Bring out the pieces that haven’t moved, and castle', ok: true, why: 'Yes. Count the pieces still at home: they are your to-do list.' },
        { text: 'Attack at once with the queen and the f3 knight', why: 'Two pieces rarely win a game by themselves. Bring the others first.' },
        { text: 'Push the pawns on the side to be safe', why: 'Pawn moves at the edge bring no piece into the game.' }] },
    ],
  },
  {
    id: 'castle', name: 'Get your king safe', summary: 'Castle early, and see what happens when you don’t.',
    steps: [
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7', shapes: [['e1', 'g1', 'green'], ['h1', 'f1', 'blue']], text: 'The centre is where lines open, so it is the worst place for a king. Castling hides the king behind pawns and brings the rook towards the middle.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7', ask: 'Castle.', answers: ['O-O'], good: 'King safe, rook ready. Try to do this within your first eight moves or so.', hint: 'Move the king two squares towards the rook.' },
      { moves: 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6', shapes: [['e2', 'e8', 'red']], ask: 'Black’s king is still in the middle, on the same line as your queen. Move the knight so that it opens the line and attacks something big.', answers: ['Nc6+'], good: 'The queen gives check and the knight attacks Black’s queen. That is a discovered check, and it wins the queen.', wrong: { 'Ng6+': 'This is a discovered check too, but from g6 the knight only attacks a rook. There is a bigger prize.', 'Nc4+': 'It is check, but the knight attacks nothing big from there.' }, hint: 'Find a knight square that attacks the queen on d8.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', ask: 'You can’t castle while in check, or if the king would cross an attacked square. When can you still castle?', options: [
        { text: 'When only the rook is attacked', ok: true, why: 'Right. The rule is about the king. The rook may be attacked.' },
        { text: 'When the king has moved and gone back', why: 'No. Once the king has moved, castling is gone for the whole game.' },
        { text: 'When a bishop still stands between king and rook', why: 'No. Every square between them has to be empty.' }] },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6', ask: 'You have castled and your opponent has a bishop aimed at your king. Which pawns should you leave alone if you can?', options: [
        { text: 'The three pawns in front of my castled king', ok: true, why: 'Yes. Each step they take leaves a hole. A quiet h3 is sometimes useful, but don’t do it out of habit.' },
        { text: 'The centre pawns', why: 'Those are the ones you do want to use. Look after the pawns in front of the king.' },
        { text: 'None, pawns are free to move', why: 'Pawns can never go back, so the ones guarding your king matter most.' }] },
    ],
  },
  {
    id: 'tempo', name: 'Don’t waste moves', summary: 'What a tempo is, and how to win one.',
    steps: [
      { moves: 'e4 d5 exd5 Qxd5', shapes: [['d5', null, 'yellow']], text: 'One move is called a tempo. In the opening both sides race to get their pieces out. If your opponent has to move a piece again, you gain a tempo.' },
      { moves: 'e4 d5 exd5 Qxd5', ask: 'Win a tempo: bring out a piece and attack the queen.', answers: ['Nc3'], good: 'You developed, and Black has to spend a move on the queen. This is why queens should not come out early.', wrong: { Nf3: 'A good developing move, but the queen can stay where it is. Attack it.', c4: 'This attacks the queen, but a pawn move brings no piece out.' }, hint: 'Which knight can attack d5?' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', shapes: [['f3', 'g5', 'red']], ask: 'Should White play Ng5 here to attack f7?', options: [
        { text: 'No. Black’s queen simply takes the knight', ok: true, why: 'Right: nothing blocks the queen on d8. And even when it is safe, moving a piece twice needs a good reason.' },
        { text: 'Yes. Attacking is always worth a move', why: 'Look at the queen on d8. It can take on g5 for free.' },
        { text: 'Yes, because the knight has only moved once', why: 'That would be its second move, and the queen on d8 takes it.' }] },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', ask: 'When is it right to move the same piece twice in the opening?', options: [
        { text: 'When it is attacked, or when it wins something', ok: true, why: 'Yes. Those are the two good reasons. Otherwise bring out a new piece.' },
        { text: 'Never', why: 'Too strict. If your piece is attacked, you may have to move it.' },
        { text: 'Whenever it looks active', why: 'That is how you fall behind. A new piece usually helps more.' }] },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', shapes: [['b4', 'c5', 'green'], ['c2', 'c3', 'blue'], ['d2', 'd4', 'blue']], text: 'Some openings pay for time. In your Evans Gambit, White gives a pawn, and the bishop has to move again and again while White builds a big centre. That is a gambit: material for time.' },
    ],
  },
  {
    id: 'safe', name: 'Is it safe?', summary: 'The two questions that stop most opening disasters.',
    steps: [
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', side: 'black', shapes: [['g5', 'f7', 'red'], ['c4', 'f7', 'red']], text: 'After every move by your opponent, ask: what does it threaten? Here knight and bishop both attack f7, and only your king protects it.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', side: 'black', ask: 'Block the bishop’s path to f7.', answers: ['d5'], good: 'The pawn closes the diagonal and opens your own bishop. After 5.exd5 the best answer is 5...Na5, which chases the c4 bishop.', wrong: { h6: 'Too slow. White takes on f7 with the knight, attacking queen and rook at once.', Be7: 'White takes on f7 with the knight, attacking queen and rook at once.', d6: 'The bishop still sees f7. White takes there with the knight, attacking queen and rook.' }, hint: 'Which pawn can step between c4 and f7?' },
      { moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', shapes: [['c5', 'd4', 'red'], ['c6', 'd4', 'red'], ['d1', 'd4', 'green']], text: 'The second question is: how many pieces attack it, and how many protect it? The knight on d4 is attacked twice and protected once. That is not enough.' },
      { moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', ask: 'Save your knight: protect it once more, trade it or move it.', answers: ['Be3', 'c3', 'Nxc6', 'Nb3'], good: 'Good. Now the numbers are even or the knight is gone. Count like this before you leave any piece where it is attacked.', wrong: { Nc3: 'Black takes on d4 with the bishop. If your queen takes back, the c6 knight takes your queen.', Bc4: 'A nice square, but Black takes the d4 knight first.', Nf5: 'This saves the knight, but Black gets easy play with ...d5. There are simpler ways.' }, hint: 'Your dark bishop can protect d4.' },
      { moves: 'e4 e5 Nf3 d6 Bc4 h6 Nc3 Bg4', ask: 'The bishop holds your knight in front of your queen. What is this called?', options: [
        { text: 'A pin', ok: true, why: 'Yes. If the knight moves, the bishop can take the queen. Be careful, but always check whether the move is still possible.' },
        { text: 'A fork', why: 'A fork is one piece attacking two things at once. This is a pin.' },
        { text: 'A gambit', why: 'A gambit gives up material in the opening. This is a pin.' }] },
    ],
  },
  {
    id: 'traps', name: 'Early traps to know', summary: 'Four tricks that win many games at this level.',
    steps: [
      { moves: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', side: 'black', shapes: [['c4', 'f7', 'red']], text: 'The most common one is Scholar’s Mate. Black chased the queen without looking at f7. You already know the cure: when queen and bishop aim at f7, deal with that first.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4', ask: 'Black leaves the e5 pawn for you to take. Something is wrong with it. Play a safe move instead.', answers: ['Nxd4', 'O-O', 'c3', 'd3', 'Nc3'], good: 'Good. A knight that moves twice this early gives you extra time. The simplest answer is to trade it and develop.', wrong: { Nxe5: 'That is the trap. Black plays ...Qg5, attacking your knight and the g2 pawn together.' }, hint: 'You can take the knight on d4.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', shapes: [['f3', 'e1', 'red']], text: 'This is what happens to those who take. The bishop on e2 is pinned by the queen, so it cannot take the knight, and it is checkmate. When a pawn is free, ask why.' },
      { moves: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6', shapes: [['g4', 'd1', 'red']], ask: 'Your knight is pinned to the queen, but only the d6 pawn protects e5. Find the surprise.', answers: ['Nxe5'], good: 'If Black takes your queen, Bxf7+ Ke7 and Nd5 is checkmate. If Black takes the knight, you take the g4 bishop and are a pawn up.', wrong: { 'Bxf7+': 'Right area, wrong order. The knight has to move first.', h3: 'A sensible move, but there is much more here.' }, hint: 'The pinned knight can move after all.' },
      { moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4', side: 'black', shapes: [['b3', null, 'yellow']], ask: 'White took back with the queen and forgot the b3 bishop. Attack the queen in a way that also shuts the bishop in.', answers: ['c5'], good: 'The queen has to move, and then ...c4 traps the bishop behind your pawns.', wrong: { Nf6: 'It develops, but lets White off. Use a pawn to gain time.', Be6: 'It develops, but lets White off. Use a pawn to gain time.' }, hint: 'Push the pawn next to your b-pawn.' },
    ],
  },
  {
    id: 'breaks', name: 'Pawn breaks', summary: 'How to open a position when the pawns are stuck.',
    steps: [
      { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2', side: 'black', shapes: [['d4', null, 'yellow'], ['e7', 'e5', 'green'], ['c7', 'c5', 'blue']], text: 'A pawn break is a pawn move that attacks an enemy pawn, to open lines or win space. Pieces behind closed pawns can’t do much, so every opening has its break. In the King’s Indian it hits d4.' },
      { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2', side: 'black', ask: 'Your king is safe. Strike at the d4 pawn.', answers: ['e5', 'c5'], good: 'That is the point of the whole set-up. ...e5 is your main move, and ...c5 is a good one too. Now the g7 bishop has something to look at.', wrong: { d5: 'White takes and you lose a pawn, because White has more pieces aimed at d5.' }, hint: 'The pawn on d6 is ready to protect a pawn on e5.' },
      { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 dxe5 dxe5 Qxd8 Rxd8 Nxe5 Nxe4', side: 'black', shapes: [['g7', 'e5', 'green'], ['e4', 'c3', 'green']], text: 'Doesn’t ...e5 lose a pawn? No. If White trades queens and takes on e5, you take on e4. Your knight moves away, and the g7 bishop suddenly attacks the knight on e5.' },
      { moves: 'e4 e6 d4 d5 e5', side: 'black', ask: 'Now a French. White’s pawns form a chain from d4 to e5. Attack the pawn at the bottom of the chain.', answers: ['c5'], good: 'If the d4 pawn falls, e5 is weak too. Attack a pawn chain at its base.', wrong: { f6: 'This hits the front of the chain and opens your own king. The base is the better target for now.', b6: 'This prepares something, but you can attack d4 right away.' }, hint: 'The base is d4. Which pawn can attack it?' },
      { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', side: 'black', shapes: [['f7', 'f5', 'green'], ['c4', 'c5', 'red']], ask: 'The centre is locked. Your pawns on d6 and e5 point towards White’s king. Where should you play?', options: [
        { text: 'On the king’s side, with ...f5', ok: true, why: 'Yes. Play on the side your pawns point to. First move the f6 knight out of the way.' },
        { text: 'On the queen’s side, with ...b5', why: 'That is where White is stronger. Your pawns point the other way.' },
        { text: 'Nowhere, a locked centre means a draw', why: 'A locked centre means play on the sides, and it is often the sharpest kind of game.' }] },
    ],
  },
  {
    id: 'unknown', name: 'When they leave the book', summary: 'What to do when you see a move you never studied.',
    steps: [
      { moves: 'e4 e5 Nf3 Nc6 h3', side: 'black', text: 'At your level most games leave the known lines within a few moves. That is good news if you have a method. Ask what the move threatens. Then take the centre, bring out a piece, or castle, in that order of need.' },
      { moves: 'e4 e5 Nf3 Nc6 h3', side: 'black', ask: 'White’s h3 threatens nothing. Use your free move well.', answers: ['Nf6', 'Bc5', 'd5'], good: 'A piece out or a pawn in the centre: either way you are now ahead.', wrong: { h6: 'Copying a slow move gives the time back.', Nd4: 'That moves the same piece twice. Bring out a new one.' }, hint: 'Bring out your other knight.' },
      { moves: 'g4', side: 'black', ask: 'A strange first move. Take the centre, and see what your c8 bishop can do.', answers: ['d5', 'e5'], good: 'Your pawn stands in the centre. After ...d5 the c8 bishop attacks g4 straight away.', wrong: { h5: 'It attacks the pawn, but the centre is worth more.', g5: 'Don’t copy a move that weakens the king.' }, hint: 'Which centre pawn opens the path to g4?' },
      { moves: 'e4 h5', ask: 'And as White, against another odd move?', answers: ['d4', 'Nf3', 'Nc3'], good: 'Simple and strong. You don’t need to punish strange moves. Good moves do it by themselves.', wrong: { Be2: 'It eyes h5, but the centre is still free. Take it.', Qxh5: 'You can take, but look at the rook on h8: it takes your queen.' }, hint: 'Take the rest of the centre.' },
      { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', side: 'black', shapes: [], ask: 'Your opponent plays something you don’t know. What is the first thing you do?', options: [
        { text: 'Look for what the move threatens', ok: true, why: 'Always. Only when nothing is threatened do you go on to the centre, development and castling.' },
        { text: 'Bring out the next piece', why: 'That is step two. Here it would cost you the f7 pawn, a queen or a rook.' },
        { text: 'Attack, because they must have made a mistake', why: 'Not every unknown move is bad. Check the threat first.' }] },
    ],
  },
];

// Lessons still to do, in order. `done` maps lesson ids to when they were finished.
export const nextLesson = (done) => LESSONS.find((l) => !done[l.id]) || null;
