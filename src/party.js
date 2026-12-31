// Party mode: 2 to 6 people take turns, each playing until their lives run out.
// Only the order, the results and who is ahead live here.
export const FEWEST = 2;
export const MOST = 6;

export function createParty(count) {
  return {
    turn: 0,
    round: 1,
    players: Array.from({ length: count }, (_, i) => ({ number: i + 1, who: null, result: null, wins: 0 })),
  };
}

export const current = (party) => party.players[party.turn];
export const taken = (party) => party.players.filter((p) => p !== current(party) && p.who).map((p) => p.who);
export const upNext = (party) => party.players[party.turn + 1] ?? null;
export const isFinished = (party) => party.players.every((p) => p.result);

// Everyone who has played, best first. Equal scores share a place.
export function standings(party) {
  const done = party.players.filter((p) => p.result).sort((a, b) => b.result.score - a.result.score);
  return done.map((player) => ({ player, place: 1 + done.filter((d) => d.result.score > player.result.score).length }));
}

// The best run so far by anyone but the person playing now.
export function toBeat(party) {
  return standings(party).map((s) => s.player).find((p) => p !== current(party)) ?? null;
}

export function finishTurn(party, result) {
  current(party).result = result;
  if (!isFinished(party)) return;
  for (const { player, place } of standings(party)) if (place === 1) player.wins += 1;
}

export function nextTurn(party) {
  party.turn += 1;
}

// Same people, same characters, clean scores.
export function rematch(party) {
  party.turn = 0;
  party.round += 1;
  for (const player of party.players) player.result = null;
}
