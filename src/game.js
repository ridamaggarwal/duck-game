import { LANE_WIDTH } from './moves.js';

// The rules, with no drawing or sound. step() returns what happened so the
// rest of the app can react to it.
//
// A game runs through phases: practice (optional), a moment to get ready, then
// rounds of running with a break after each. Things sit at fixed distances
// along the road, in metres, and you run towards them.

export const LIVES = 3;
export const MAX_STREAK = 5;
export const JUNK = ['burger', 'fries', 'donut', 'pizza', 'soda'];
export const HEALTHY = ['apple', 'carrot', 'broccoli', 'avocado', 'grapes'];
export const ROUND = 40; // seconds of running between breaks

// Each road has its own mix. Everything turns up on every road.
export const ROUTES = {
  city: { name: 'Burger Street', hint: 'More junk to smash', mix: ['junk', 'junk', 'junk', 'good', 'pit', 'bar', 'block'] },
  park: { name: 'Green Park', hint: 'More roadblocks', mix: ['junk', 'junk', 'good', 'good', 'pit', 'bar', 'block', 'block'] },
  beach: { name: 'Hurdle Beach', hint: 'More jumps and ducks', mix: ['junk', 'junk', 'good', 'pit', 'pit', 'bar', 'bar', 'block'] },
};

// How long each part of a break lasts. Nothing in a break gives points, lives
// or weight loss, and the speed-up waits too.
export const BREAK = { slow: 1.2, breathe: 7.2, reveal: 2.2, choose: 3 };
export const BREATH = { in: 1.7, out: 1.9 };

const LESSONS = ['junk', 'good', 'pit', 'bar', 'block'];
const DEMO = ['junk', 'good', 'pit', 'junk', 'bar', 'block'];
const LESSON_SPEED = 9;
const VIEW = 44; // metres ahead that things first appear
const TRAIL = 3; // healthy food comes in rows
const TRAIL_GAP = 0.3; // seconds between the pieces
const EXTRAS_AFTER = 40; // from here, a row of food can follow a roadblock
const APART = 1; // seconds between any two obstacles, however fast you run
const LAND_FIRST = 1.25; // and between a jump and a duck, to land or stand up in between
// Now and then a cow wanders on instead of a roadblock. It stands still in its
// lane well before you get there, so it never steps in front of you.
const COW_FIRST = 12; // seconds of running before the first one
const COW_EVERY = 28;
const COW_STILL = 1.3; // seconds before you reach it
const COW_PACE = 1.9; // metres a second
const COW_EDGE = 3.9; // where it starts, in metres from the middle of the road
const JUNK_LOCKS = 0.6; // seconds before it arrives that junk stops following you
const PUNCH_EARLY = 0.2;
const PUNCH_LATE = 0.35;
const FOOD_LATE = 0.12; // seconds after food passes that you can still take it
// The camera shows you a little late. So when something reaches you, the verdict
// waits for the picture of that very moment, plus JUDGE_LATE, and a bit longer when
// a move is under way, because a move takes a moment to recognise. Being clear
// earlier doesn't count: you have to be clear when it gets to you.
const JUDGE_LATE = 0.02;
const RECOGNISE = { pit: 0.14, bar: 0.06, block: 0.06, cow: 0.06 };
const MOST_DELAY = 0.25;
const SAFE_AFTER_SHIELD = 0.6;
// A hit knocks you down for this long. You slow down, but the road keeps moving.
const TUMBLE = { pit: 0.85, bar: 0.75, block: 0.75, cow: 0.8 };
const LAST_TUMBLE = 1.3; // your last hit, before the score comes up
export const PIT_STAY = 0.35; // seconds in a pit before you leap out
const SLOWED = 3.5; // metres a second
const LEAP = 8;
// Seconds before its middle reaches you that a thing touches you. A shield is
// bigger than you are.
const contactOf = (shielded) => (shielded ? 0.08 : 0.03);
// Shorter than the gap to the next thing, so you never run through one unharmed.
const SAFE_AFTER_TUMBLE = 0.5;
const LEAVE_TIME = 0.5;
const WRECK_TIME = 1.7; // things you knocked over stay a little longer
const REACH_IN = 0.68; // how near the middle of a lane you must be to pick food up
const HAND = 0.13;
// Your weight, in kilos. It drops the whole time you run, quickly at first, and
// closes in on LEAST without ever reaching it, so the number never stops moving.
export const START_WEIGHT = 120;
const FIT_WEIGHT = 70; // you look fully fit from here on
const LEAST = 60;
// Each of these takes off a share of what is left to lose.
const LOSE = { run: 1 / 260, smash: 0.012, eat: 0.005, clear: 0.002 }; // `run` is per second
const GULP = 0.2; // kilos you gain when you let junk food through

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Speed in metres a second, and seconds between things, by the heat: seconds of
// running, but counted faster while you do well and turned back when you're hit.
// It never falls far behind the real time, so every run ends eventually.
const LEAST_HEAT = 0.3;
const ROLL = 20; // seconds without a mistake before you're told you are on a roll
export const speedAt = (t) => 9.5 + 13 * (1 - Math.exp(-t / 130)) + Math.min(4, Math.max(0, t - 250) * 0.012);
export const gapAt = (t) => 0.42 + 1.45 * Math.exp(-t / 70);

// Every STEP_DOWN kilos a power-up turns up on the road.
export const STEP_DOWN = 10;
export const LAST_LEVEL = (START_WEIGHT - FIT_WEIGHT) / STEP_DOWN;
export const weightOf = (level) => START_WEIGHT - level * STEP_DOWN;

// Things you pick up that help you for a while, in seconds. A shield lasts until
// something hits you.
export const POWERS = { magnet: 8, shield: Infinity };
const POWER_FIRST = 14; // seconds of running before the first one
const POWER_EVERY = 26; // then this long between them, and longer the further you get
const PULL_FROM = 0.9; // seconds before food arrives that a magnet starts to pull it

// How the body looks at a weight: 0 is where you start, 1 is as fit as you can get.
export const fitAt = (weight) => clamp((START_WEIGHT - weight) / (START_WEIGHT - FIT_WEIGHT), 0, 1);

export const isJunk = (thing) => JUNK.includes(thing.kind);
export const isPower = (thing) => thing.kind in POWERS;
export const isFood = (thing) => HEALTHY.includes(thing.kind) || thing.kind === 'gold' || isPower(thing);
// Spacing goes by the speed you will be running at when things arrive. Right
// after a break you are still picking up speed.
const paceOf = (game) => (game.phase === 'run' ? speedAt(game.heat + 8) : game.speed);

export const laneX = (lane) => lane * LANE_WIDTH;

export function createGame({ practice = false, random = Math.random } = {}) {
  return {
    phase: practice ? 'practice' : 'ready',
    lesson: 0,
    announced: false,
    wait: practice ? 0.8 : 1.2,
    round: 1,
    route: 'city',
    pause: null, // the break you are in
    stage: 1,

    dist: 0,
    speed: LESSON_SPEED,
    nextAt: 0,
    goldAt: Infinity,
    bag: [],
    lastRed: null, // the last obstacle put on the road, and where
    foods: {},
    met: new Map(), // how often you have faced each kind

    time: 0, // game time: slows down and freezes
    clock: 0, // real time
    ran: 0, // seconds of running, without breaks
    heat: 0, // how hard it is now
    steady: 0, // seconds since your last mistake
    slowUntil: 0,
    safeUntil: 0,
    hurryUntil: 0,
    score: 0,
    lives: LIVES,
    streak: 0,
    weight: START_WEIGHT,
    level: 0, // how many steps down in weight you have made
    power: { magnet: 0, shield: false }, // seconds left of each
    tumble: null, // the fall you are in
    powerAt: POWER_FIRST,
    cowAt: COW_FIRST + random() * 12,
    over: false,
    things: [],
    random,
  };
}

// Seconds until a thing reaches you. Negative once it has gone past.
export const eta = (game, thing) => (thing.at - game.dist) / Math.max(4, game.speed);

function shuffle(items, random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Deal from shuffled bags, so nothing goes missing for long.
function deal(game, name, items) {
  if (!game.foods[name]?.length) game.foods[name] = shuffle(items, game.random);
  return game.foods[name].pop();
}

function add(game, kind, family, at, extra = {}) {
  const thing = {
    kind, at, born: game.time, state: 'coming', stateAt: 0, x: 0, y: 0, lanes: [], cleared: false, isNew: false, ...extra,
  };
  if (!extra.follows) game.met.set(family, (game.met.get(family) ?? 0) + 1);
  thing.isNew = game.met.get(family) <= 2;
  thing.family = family;
  game.things.push(thing);
  return thing;
}

function addTrail(game, lane, at) {
  const kind = deal(game, 'healthy', HEALTHY);
  const step = TRAIL_GAP * paceOf(game);
  for (let i = 0; i < TRAIL; i += 1) add(game, kind, 'good', at + i * step, { x: laneX(lane), y: 0.95, lane, follows: i > 0 });
  return (TRAIL - 1) * step;
}

const otherLane = (game, lane) => {
  const others = [-1, 0, 1].filter((l) => l !== lane);
  return others[Math.floor(game.random() * others.length)];
};

// Puts the next thing on the road and returns how much road it takes up.
function place(game, family, player, at) {
  const { random } = game;
  if (family === 'junk') {
    add(game, deal(game, 'junk', JUNK), 'junk', at, {
      side: random() < 0.5 ? -1 : 1, reach: 0.5 + random() * 0.17, y: 1.1 + random() * 0.45,
    });
    return 0;
  }
  if (family === 'good') return addTrail(game, random() < 0.75 ? otherLane(game, player.lane) : player.lane, at);
  if (family === 'gold') {
    add(game, 'gold', 'gold', at, { x: laneX(otherLane(game, player.lane)), y: 1 });
    return 0;
  }
  if (family === 'power') {
    let kind = deal(game, 'power', Object.keys(POWERS));
    if (kind === 'shield' && game.power.shield) kind = 'magnet';
    const lane = otherLane(game, player.lane);
    add(game, kind, 'power', at, { x: laneX(lane), y: 1, lane });
    return 0;
  }
  if (family === 'block') {
    // Usually in your way, and there is always a free lane.
    const first = random() < 0.8 ? player.lane : otherLane(game, player.lane);
    const cow = game.phase === 'run' && game.ran >= game.cowAt;
    const lanes = !cow && random() < 0.55 ? [first, otherLane(game, first)] : [first];
    const free = [-1, 0, 1].filter((l) => !lanes.includes(l));
    const side = first || (random() < 0.5 ? -1 : 1); // where it comes from, and where it goes if you run into it
    if (cow) {
      game.cowAt = game.ran + COW_EVERY + random() * 22;
      add(game, 'cow', 'cow', at, { lanes, free, side, off: Infinity, steps: 0 });
    } else add(game, 'block', 'block', at, { lanes, free });
    if (game.phase === 'run' && game.ran > EXTRAS_AFTER && random() < 0.4) {
      return addTrail(game, free[Math.floor(random() * free.length)], at + 0.35 * paceOf(game)) + 0.35 * paceOf(game);
    }
    return 0;
  }
  add(game, family, family, at);
  return 0;
}

// Moves an obstacle back if it would come too soon after the last one.
function spaceOut(game, family, at) {
  if (!['pit', 'bar', 'block'].includes(family)) return at;
  const last = game.lastRed;
  const twist = last && last.family !== family && last.family !== 'block' && family !== 'block';
  const spot = last ? Math.max(at, last.at + (twist ? LAND_FIRST : APART) * paceOf(game)) : at;
  game.lastRed = { family, at: spot };
  return spot;
}

// It walks in from the side of the road, no faster as you speed up.
function stroll(game, cow) {
  const x = laneX(cow.lanes[0]);
  const left = (cow.at - game.dist) / paceOf(game); // by your full speed, so a slow moment doesn't make it dash later
  const off = clamp((left - COW_STILL) * COW_PACE, 0, COW_EDGE - cow.side * x);
  const walked = cow.off === Infinity ? 0 : Math.max(0, cow.off - off);
  cow.off = Math.min(cow.off, off);
  cow.steps += walked;
  cow.walking = walked > 0;
  cow.x = x + cow.side * cow.off;
}

function settle(game, thing, state) {
  thing.state = state;
  thing.stateAt = game.time;
}

const lose = (game, share) => {
  if (game.phase !== 'practice') game.weight -= (game.weight - LEAST) * share;
};
const gain = (game, kilos) => {
  if (game.phase !== 'practice') game.weight = Math.min(START_WEIGHT, game.weight + kilos);
};
const scores = (game) => game.phase !== 'practice' && game.phase !== 'demo';

// ---- Phases ----

function runPractice(game, player, events) {
  if (game.things.length || (game.wait -= game.dt) > 0) return;
  const family = LESSONS[game.lesson];
  place(game, family, player, game.dist + 2.6 * game.speed);
  events.push({ type: 'lesson', family });
}

function runDemo(game, player) {
  if (game.things.length || (game.wait -= game.dt) > 0) return;
  place(game, DEMO[game.lesson % DEMO.length], player, game.dist + 2.6 * game.speed);
  game.lesson += 1;
  game.wait = 0.5;
}

function passLesson(game, events) {
  game.lesson += 1;
  game.wait = 0.9;
  events.push({ type: 'learned' });
  if (game.lesson < LESSONS.length) return;
  events.push({ type: 'practiced' });
  game.phase = 'ready';
  game.wait = 2.2;
}

function startRunning(game) {
  game.phase = 'run';
  game.nextAt = game.dist + VIEW;
  game.lastRed = null;
}

function runReady(game, events) {
  if (!game.announced) {
    game.announced = true;
    events.push({ type: 'go' });
  }
  game.wait -= game.dt;
  if (game.wait <= 0 && !game.things.length) startRunning(game);
}

// A golden apple only turns up when you have a life to win back, and takes
// longer to come the further you get.
function planGold(game) {
  if (game.lives === LIVES) game.goldAt = Infinity;
  else if (game.goldAt === Infinity) game.goldAt = game.ran + 6 + game.ran * 0.12 + game.random() * 7;
}

// Powers only run down while you run, so a break never wastes one.
function runPowers(game, player, events) {
  if (game.power.magnet <= 0) return;
  game.power.magnet = Math.max(0, game.power.magnet - game.dt);
  if (game.power.magnet <= 0) {
    events.push({ type: 'powerDown', kind: 'magnet' });
    return;
  }
  for (const thing of game.things) {
    if (thing.state === 'coming' && isFood(thing) && eta(game, thing) < PULL_FROM) thing.x += (player.x - thing.x) * Math.min(1, game.dt * 9);
  }
}

function checkLevel(game, events) {
  const level = Math.min(LAST_LEVEL, Math.floor((START_WEIGHT - game.weight) / STEP_DOWN));
  if (level <= game.level) return;
  game.level = level;
  game.powerAt = Math.min(game.powerAt, game.ran);
  events.push({ type: 'milestone', level, weight: weightOf(level) });
}

// Difficulty follows how you're doing: up to three times as fast while you
// make no mistakes, a step back after a hit, and a bigger one if you were hit just before.
function heatUp(game, events) {
  const before = game.steady;
  game.steady += game.dt;
  game.heat += game.dt * (1 + clamp((game.steady - 6) / 12, 0, 2));
  if (before < ROLL && game.steady >= ROLL) events.push({ type: 'roll' });
}
function coolDown(game) {
  game.heat = Math.max(game.ran * LEAST_HEAT, game.heat * (game.steady < 20 ? 0.5 : 0.72));
  game.steady = 0;
}

// While you're down, the run waits: no speeding up, no weight lost, nothing new.
function runTumble(game, events) {
  const { tumble } = game;
  tumble.gone += game.dt;
  let pace = SLOWED;
  if (tumble.kind === 'pit') pace = tumble.gone < PIT_STAY ? 0 : LEAP;
  game.speed += ((tumble.out ? 0 : pace) - game.speed) * Math.min(1, game.dt * 12);
  if (tumble.gone < tumble.length) return;
  if (tumble.out) {
    game.over = true;
    events.push({ type: 'over' });
  } else game.tumble = null;
}

function runRound(game, player, events) {
  game.ran += game.dt;
  heatUp(game, events);
  runPowers(game, player, events);
  lose(game, LOSE.run * game.dt);
  const pickUp = game.time < game.hurryUntil ? 5 : 2.2; // quicker after a fall
  game.speed += (speedAt(game.heat) - game.speed) * Math.min(1, game.dt * pickUp);
  planGold(game);
  const roundEnd = game.round * ROUND;
  while (game.nextAt - game.dist < VIEW && game.ran + (game.nextAt - game.dist) / speedAt(game.heat) < roundEnd) {
    let family;
    if (game.ran >= game.goldAt) {
      game.goldAt = Infinity;
      family = 'gold';
      events.push({ type: 'golden' });
    } else if (game.ran >= game.powerAt) {
      game.powerAt = game.ran + POWER_EVERY + game.ran * 0.8 + game.random() * 10;
      family = 'power';
    } else {
      if (!game.bag.length) game.bag = shuffle(ROUTES[game.route].mix, game.random);
      family = game.bag.pop();
    }
    const at = spaceOut(game, family, game.nextAt);
    const used = place(game, family, player, at);
    if (family === 'block' && game.things.some((t) => t.kind === 'cow' && t.at === at)) events.push({ type: 'cow' });
    // Leave time to land or stand up again before the next thing.
    const least = family === 'pit' || family === 'bar' ? 0.85 : 0;
    game.nextAt = at + used + Math.max(least, gapAt(game.heat)) * paceOf(game);
  }
  if (game.ran >= roundEnd && !game.things.length) {
    game.phase = 'break';
    const roads = Object.keys(ROUTES).filter((r) => r !== game.route);
    game.pause = {
      part: 'slow', left: BREAK.slow, breath: null, heart: 158, match: 0,
      roads: shuffle(roads, game.random), pick: game.random() < 0.5 ? 0 : 1, from: game.pause?.to ?? START_WEIGHT, to: game.weight,
    };
    events.push({ type: 'break' });
  }
}

// Where your arms are, from 0 (down) to 1 (above your head).
const armsUp = ({ p }) => clamp((Math.min(p.handL.y, p.handR.y) - (p.chest.y - 0.35)) / (p.head.y - p.chest.y + 0.5), 0, 1);

function runBreak(game, player, realDt, events) {
  const now = game.pause;
  now.left -= realDt;
  game.speed *= Math.exp(-realDt * 3.2);
  if (now.part === 'slow') {
    if (now.left > 0) return;
    Object.assign(now, { part: 'breathe', left: BREAK.breathe });
  }
  if (now.part === 'breathe') {
    // Your heart slows by itself, and faster if you breathe along.
    const at = (BREAK.breathe - now.left) % (BREATH.in + BREATH.out);
    const breath = at < BREATH.in ? 'in' : 'out';
    now.guide = breath === 'in' ? at / BREATH.in : 1 - (at - BREATH.in) / BREATH.out;
    now.match += ((1 - Math.abs(armsUp(player) - now.guide)) - now.match) * Math.min(1, realDt * 4);
    now.heart += (92 - now.heart) * realDt * (0.08 + 0.3 * clamp(now.match * 2 - 1, 0, 1));
    if (now.left > 0) {
      if (breath !== now.breath) {
        now.breath = breath;
        events.push({ type: 'breath', breath });
      }
      return;
    }
    Object.assign(now, { part: 'reveal', left: BREAK.reveal, breath: null });
    events.push({ type: 'reveal', from: now.from, to: now.to });
    return;
  }
  if (now.part === 'reveal') {
    if (now.left > 0) return;
    Object.assign(now, { part: 'choose', left: BREAK.choose });
    events.push({ type: 'choose', roads: now.roads });
    return;
  }
  if (player.x < -LANE_WIDTH / 2) now.pick = 0;
  else if (player.x > LANE_WIDTH / 2) now.pick = 1;
  if (now.left > 0) return;
  game.route = now.roads[now.pick];
  game.bag = [];
  game.round += 1;
  game.stage += 1;
  events.push({ type: 'chosen', route: game.route });
  startRunning(game);
}

// ---- Judging ----

const blocked = (thing, player) => thing.lanes.some((lane) => Math.abs(player.x - laneX(lane)) < LANE_WIDTH / 2);

export function isClear(thing, player) {
  if (thing.kind === 'pit') return player.airborne;
  if (thing.kind === 'bar') return player.ducked;
  if (thing.lanes.length) return !blocked(thing, player);
  if (isFood(thing)) return Math.abs(player.x - thing.x) < REACH_IN;
  return true;
}

export const canPunch = (game, thing) => eta(game, thing) <= PUNCH_EARLY;

// In practice, the road stops until you make the right move.
const WAIT_AT = { junk: 0, good: 0.45, pit: 0.24, bar: 0.4, block: 0.45 };
function isWaiting(game, player) {
  if (game.phase !== 'practice') return false;
  const thing = game.things.find((t) => t.state === 'coming');
  if (!thing) return false;
  const left = eta(game, thing);
  if (isJunk(thing)) return left <= 0;
  return left <= WAIT_AT[thing.family] && left > 0.05 && !isClear(thing, player);
}

function judgeJunk(game, thing, player, events) {
  const left = eta(game, thing);
  if (left > JUNK_LOCKS || thing.x === 0) thing.x = player.x + thing.side * thing.reach;
  if (left > PUNCH_EARLY) return;
  const hit = [player.p.handL, player.p.handR].some(
    (hand) => hand.v > 0.4 && Math.hypot(player.x + hand.x - thing.x, hand.y - thing.y) < 0.27 + HAND,
  );
  if (hit) {
    game.streak = Math.min(MAX_STREAK, game.streak + 1);
    const points = scores(game) ? 100 * game.streak : 0;
    game.score += points;
    lose(game, LOSE.smash);
    game.slowUntil = game.clock + 0.06; // a tiny freeze makes the punch land
    settle(game, thing, 'smashed');
    events.push({ type: 'smash', thing, points, streak: game.streak });
    if (game.phase === 'practice') passLesson(game, events);
  } else if (left < -PUNCH_LATE) {
    game.streak = 0;
    game.steady *= 0.5;
    gain(game, GULP);
    settle(game, thing, 'gulped');
    events.push({ type: 'gulp', thing });
  }
}

function judgeFood(game, thing, player, events, delay) {
  const left = eta(game, thing);
  if (left > 0.04) return;
  const last = !game.things.some((t) => t !== thing && t.state === 'coming' && t.family === thing.family);
  if (isClear(thing, player) && isPower(thing)) {
    game.power[thing.kind] = thing.kind === 'shield' ? true : POWERS[thing.kind];
    settle(game, thing, 'eaten');
    events.push({ type: 'power', kind: thing.kind, thing });
  } else if (isClear(thing, player)) {
    const heals = thing.kind === 'gold' && game.lives < LIVES;
    let points = thing.kind === 'gold' ? 500 : 30 * Math.max(1, game.streak);
    if (heals || !scores(game)) points = 0;
    game.score += points;
    if (heals) game.lives += 1;
    lose(game, LOSE.eat);
    settle(game, thing, 'eaten');
    events.push({ type: 'eat', thing, points, heals });
    if (game.phase === 'practice' && last) passLesson(game, events);
  } else if (left < -FOOD_LATE - delay) {
    settle(game, thing, 'passed');
    if (game.phase === 'practice' && last) game.wait = 0.9;
  }
}

// What to do differently next time.
const ADVICE = { pit: 'Jump the pit', bar: 'Duck under the bar', block: 'Move to a free lane', cow: 'Go around the cow' };

// You have begun the right move, but not far enough yet to count.
function underWay(thing, player) {
  if (thing.kind === 'pit') return player.rise > 0.08;
  if (thing.kind === 'bar') return player.rise < -0.1;
  return Math.abs(player.drift) > 0.3 || Math.abs(player.x - laneX(player.lane)) > 0.3;
}

// It knocks into you. This only happens once it's certain, so a knock always
// costs you a life or your shield.
function touch(game, thing, player, events) {
  if (thing.touchedAt !== undefined) return;
  thing.touchedAt = game.time;
  [thing.struck] = [...thing.lanes].sort((a, b) => Math.abs(laneX(a) - player.x) - Math.abs(laneX(b) - player.x));
  events.push({ type: 'touch', thing, shield: game.power.shield });
}

function judgeObstacle(game, thing, player, events, shielded, delay) {
  const since = -eta(game, thing);
  if (since < -contactOf(game.power.shield)) return;
  thing.cleared ||= isClear(thing, player);
  const safe = shielded || game.time < game.safeUntil;
  // Up against you, or your shield, until the verdict.
  thing.held = scores(game) && !thing.cleared && !safe;
  thing.close ||= thing.held && since > 0; // it can look like a touch, so say it was a dodge
  if (!thing.cleared && since < delay + JUDGE_LATE + (underWay(thing, player) ? RECOGNISE[thing.kind] : 0)) return;
  if (since < 0) return;
  if (thing.cleared) {
    const points = scores(game) ? 25 : 0;
    game.score += points;
    lose(game, LOSE.clear);
    settle(game, thing, 'passed');
    events.push({ type: 'clear', thing, points, close: Boolean(thing.close) });
    if (game.phase === 'practice') passLesson(game, events);
  } else if (!scores(game)) {
    settle(game, thing, 'passed');
    game.wait = 0.9;
    if (game.phase === 'practice') events.push({ type: 'retry', thing });
  } else if (safe) {
    settle(game, thing, 'passed');
  } else if (game.power.shield) {
    touch(game, thing, player, events);
    game.power.shield = false;
    game.steady = 0;
    game.safeUntil = game.time + SAFE_AFTER_SHIELD;
    settle(game, thing, thing.kind === 'pit' ? 'passed' : 'hit');
    events.push({ type: 'blocked', thing });
  } else {
    game.lives -= 1;
    coolDown(game);
    game.streak = 0;
    const out = game.lives === 0;
    const length = out ? LAST_TUMBLE : TUMBLE[thing.kind];
    game.tumble = { kind: thing.kind, thing, gone: 0, length, out };
    game.safeUntil = game.time + length + SAFE_AFTER_TUMBLE;
    game.hurryUntil = game.time + length + 1.4;
    touch(game, thing, player, events);
    settle(game, thing, 'hit');
    events.push({ type: 'hit', thing, lives: game.lives, tip: ADVICE[thing.kind] });
  }
}

// After a pause, move everything back up the road so nothing lands on you at once.
export function resume(game) {
  if (game.phase === 'break') return;
  const back = 0.9 * game.speed;
  for (const thing of game.things) if (thing.state === 'coming') thing.at += back;
  game.nextAt += back;
}

// Nothing can hurt you while shielded, for moments when the camera is unsure.
// `delay` is how many seconds behind real life the player is.
export function step(game, realDt, player, { shielded = false, delay = 0 } = {}) {
  const late = clamp(delay, 0, MOST_DELAY);
  const events = [];
  if (game.over) return events;

  game.clock += realDt;
  const slow = game.clock < game.slowUntil ? 0.35 : 1;
  game.dt = isWaiting(game, player) ? 0 : realDt * slow;
  game.time += game.dt;
  game.dist += game.speed * game.dt;

  if (game.phase === 'practice') runPractice(game, player, events);
  else if (game.phase === 'ready') runReady(game, events);
  else if (game.phase === 'demo') runDemo(game, player);
  else if (game.tumble) runTumble(game, events);
  else if (game.phase === 'run') runRound(game, player, events);
  else runBreak(game, player, realDt, events);

  for (const thing of game.things) {
    if (game.lives === 0) break; // nothing counts after your last fall
    if (thing.state !== 'coming') continue;
    if (thing.kind === 'cow') stroll(game, thing);
    if (isJunk(thing)) judgeJunk(game, thing, player, events);
    else if (isFood(thing)) judgeFood(game, thing, player, events, late);
    else judgeObstacle(game, thing, player, events, shielded, late);
  }
  if (game.phase === 'run' && !game.tumble) checkLevel(game, events);
  game.things = game.things.filter((t) => t.state === 'coming' || game.time - t.stateAt < (t.state === 'hit' ? WRECK_TIME : LEAVE_TIME));
  return events;
}
