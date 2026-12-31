import {
  eta, isClear, isFood, isJunk, laneX,
} from './game.js';

// The big sign at the top of the screen: your next move. It fills with colour when it's time to make it.

const SHOW_FROM = 2.2; // seconds before something arrives
// Seconds before it arrives that it's time to move.
const MOVE_AT = { junk: 0.2, pit: 0.62, bar: 0.6, block: 0.7, cow: 0.7, good: 0.4, gold: 0.4, power: 0.4 };
// Something red costs a life, so once it's this close it goes before food.
const RED_FIRST = { food: 0.2, junk: -0.08 }; // seconds before it's time to move
const KEEP_OUT = 1.1; // seconds before a roadblock arrives that its lane stops being worth stepping into

const ARROW = 'M50 6L90 50H64V94H36V50H10Z';
const FINGERS = [20, 36, 52, 68].map((x) => `<rect x="${x}" y="18" width="14" height="40" rx="7"/>`).join('');
export const ICONS = {
  up: `<path d="${ARROW}"/>`,
  down: `<path d="${ARROW}" transform="rotate(180 50 50)"/>`,
  left: `<path d="${ARROW}" transform="rotate(-90 50 50)"/>`,
  right: `<path d="${ARROW}" transform="rotate(90 50 50)"/>`,
  fist: `${FINGERS}<rect x="20" y="46" width="62" height="38" rx="13"/><rect class="thumb" x="13" y="50" width="46" height="18" rx="9"/>`,
};

const isRed = (thing) => !isJunk(thing) && !isFood(thing);
const inLane = (thing) => thing.lanes.length > 0 || isFood(thing);

// Food you'd have to step in front of a roadblock for.
const isTrap = (food, coming, game, player) => isFood(food) && !isClear(food, player)
  && coming.some((t) => t.lanes.some((lane) => Math.abs(laneX(lane) - food.x) < 0.5) && eta(game, t) < KEEP_OUT);

// The nearest place, in metres across the road, where this can't hurt you or you can take it.
function goalFor(thing, player) {
  const spots = thing.lanes.length ? thing.free.map(laneX) : [thing.x];
  return spots.sort((a, b) => Math.abs(a - player.x) - Math.abs(b - player.x))[0];
}

// Seconds until it's time to move. Two lanes over takes longer than one.
function untilMove(game, thing, player) {
  const far = thing.lanes.length ? Math.max(0, Math.abs(goalFor(thing, player) - player.x) - laneX(1)) : 0;
  return eta(game, thing) - MOVE_AT[thing.family] - far * 0.3;
}

// Returns null when you're fine where you are.
function moveFor(thing, player) {
  if (isJunk(thing)) return { icon: 'fist', word: 'Smash', color: 'smash', flip: thing.side > 0 };
  if (isClear(thing, player)) return thing.kind === 'bar' ? { icon: 'down', word: 'Stay low', color: 'safe' } : null;
  if (thing.kind === 'pit') return { icon: 'up', word: 'Jump', color: 'danger' };
  if (thing.kind === 'bar') return { icon: 'down', word: 'Duck', color: 'danger' };
  const way = goalFor(thing, player) < player.x ? 'left' : 'right';
  return { icon: way, word: way === 'left' ? 'Left' : 'Right', color: isFood(thing) ? 'take' : 'danger' };
}

export function createSign() {
  // Returns null when there is nothing to do, else what to show. `now` is true
  // once it's time to move.
  return (game, player) => {
    if (game.tumble || game.phase === 'break') return null;
    const coming = game.things
      .filter((t) => t.state === 'coming' && eta(game, t) < SHOW_FROM && (isJunk(t) || eta(game, t) > -0.05))
      .sort((a, b) => a.at - b.at)
      .filter((t, i, all) => !isTrap(t, all, game, player));
    let [thing] = coming;
    if (!thing) return null;
    // Already in the right lane? Then show what comes after, unless that would
    // send you out of the lane too early.
    if (inLane(thing) && isClear(thing, player)) {
      const after = coming.find((t) => !(inLane(t) && isClear(t, player)));
      if (after && !inLane(after)) thing = after;
    }
    if (!isRed(thing)) {
      const soon = isJunk(thing) ? RED_FIRST.junk : RED_FIRST.food;
      thing = coming.find((t) => isRed(t) && !isClear(t, player) && untilMove(game, t, player) < soon) ?? thing;
    }
    const move = moveFor(thing, player);
    return move && { ...move, now: move.color !== 'safe' && untilMove(game, thing, player) <= 0 };
  };
}
