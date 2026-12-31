import { createGame, eta, isFood, isJunk, step } from './game.js';
import { createMoves } from './moves.js';
import { createPose, standIn } from './pose.js';

// The home screen plays the real game with a pretend player, one move at a time.
const ASPECT = 16 / 9;
const CAPTIONS = {
  junk: 'Smash junk food', good: 'Get in line for healthy food', pit: 'Jump over pits', bar: 'Duck under bars', block: 'Move around roadblocks',
};

export function createDemo() {
  const pose = createPose();
  let { body } = pose.update(standIn(), 0, ASPECT, false);
  const moves = createMoves(body);
  let player = moves(body, 0);
  const game = createGame();
  game.phase = 'demo';
  game.weight = 112;
  let x = 0;
  let drop = 0;
  let hop = Infinity; // seconds since the last jump
  let hand = null;
  let caption = '';

  return {
    game,
    get player() { return player; },
    get caption() { return caption; },
    update(dt) {
      const thing = game.things.find((t) => t.state === 'coming');
      const u = body.unit;
      const metre = u / player.unit; // camera units in a metre on the road
      const aim = { lane: 0, drop: 0, hand: null };
      hop += dt;
      if (thing) {
        const left = eta(game, thing);
        caption = CAPTIONS[thing.family];
        if (isJunk(thing)) {
          if (left < 0.16) aim.hand = { x: thing.x - player.x, y: thing.y };
        } else if (isFood(thing)) aim.lane = thing.lane;
        else if (thing.kind === 'block' && left < 1.1) [aim.lane] = [...thing.free].sort((a, b) => Math.abs(a) - Math.abs(b));
        else if (thing.kind === 'bar' && left < 0.45) aim.drop = u * 0.9;
        else if (thing.kind === 'pit' && left < 0.45 && hop > 1) hop = 0;
      }
      const ease = 1 - Math.exp(-dt * 10);
      x += (aim.lane * u * 1.1 - x) * ease;
      drop += (aim.drop - drop) * ease;
      const lift = hop < 0.5 ? 4 * 0.6 * u * (hop / 0.5) * (1 - hop / 0.5) : 0;
      const chest = body.chest;
      const rest = { x: (thing?.side ?? 1) * u * 0.42, y: chest.y - u * 0.08 };
      const to = aim.hand ? { x: aim.hand.x * metre, y: body.stand - (aim.hand.y - 1.6) * metre } : rest;
      const quick = 1 - Math.exp(-dt * 24);
      hand = hand ? { x: hand.x + (to.x - hand.x) * quick, y: hand.y + (to.y - hand.y) * quick } : rest;
      const reach = thing && isJunk(thing) ? { x: x + hand.x, y: hand.y } : null;
      ({ body } = pose.update(standIn({ x, drop, reach, unit: u, lift }), dt, ASPECT, true));
      player = moves(body, dt);
      return step(game, dt, player, { shielded: true });
    },
  };
}
