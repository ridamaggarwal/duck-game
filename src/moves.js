import { TORSO } from './pose.js';

// Turns your tracked body into a runner on the road: which lane you're in,
// whether you're ducking or in the air, and where your joints are in metres.
// Turn these down to make the runner react to smaller movements.
const LANE_STEP = 0.55; // how far you step to change lane, in shoulder-widths
const LANE_BACK = 0.3; // and how near the middle you come to return
const DUCK_DEPTH = 0.3;
const JUMP_RISE = 0.24;
const LONGEST_DUCK = 2.5; // seconds; after this, you must be standing like that
const MOVED = 0.07; // looking this much bigger or smaller means you moved nearer or further

export const LANE_WIDTH = 1.5; // metres
export const HEAD_HEIGHT = 1.6; // everyone is drawn this tall, to the middle of the head
export const AIR_TIME = 0.72; // seconds a jump lasts in the game
const AIR_HEIGHT = 0.95;
const JUMP_CLIMB = 0.15; // a jump rises at least this much within CLIMB_TIME
const CLIMB_TIME = 0.14;

const UPPER = ['head', 'chest', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'handL', 'handR'];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// A jump lifts your head and your hips together, and fast. Raising your arms,
// standing on tiptoe or straightening up after a duck does not.
export function createJump() {
  const history = []; // recent [time, rise]
  let time = 0;
  let since = Infinity; // seconds since take-off
  let lowAt = -Infinity;
  let armed = true;

  return function update(headRise, hipsRise, dt) {
    time += dt;
    since += dt;
    const rise = hipsRise === null ? headRise * 0.85 : Math.min(headRise, hipsRise);
    if (headRise < -0.4) lowAt = time;
    history.push([time, rise]);
    while (history.length > 2 && history[1][0] <= time - CLIMB_TIME) history.shift();
    if (rise < JUMP_RISE * 0.6) armed = true;
    // Coming up from a crouch carries you a little past standing, so ask for more.
    const need = time - lowAt < 0.35 ? JUMP_RISE * 1.4 : JUMP_RISE;
    let started = false;
    if (armed && since > AIR_TIME && rise > need && rise - history[0][1] > JUMP_CLIMB) {
      started = true;
      armed = false;
      since = 0;
    }
    return { started, airborne: since < AIR_TIME, progress: clamp(since / AIR_TIME, 0, 1), rise };
  };
}

// Joints in metres: x from the middle of your body, y up from the road.
function toPoints(body, base, size, { headExtra = 0, hipsExtra = 0, lift = 0 } = {}) {
  const middle = (body.chest.x + body.hips.x) / 2;
  const p = {};
  const put = (name, down) => {
    p[name] = {
      x: (body[name].x - middle) * size,
      y: HEAD_HEIGHT - (body[name].y - base + lift) * size - down,
      v: body[name].v,
    };
  };
  for (const name of UPPER) put(name, headExtra);
  put('hips', hipsExtra);
  const u = body.unit * size;
  // Bigger movement, but never a longer or a folded body.
  p.hips.y = clamp(p.hips.y, Math.max(u * 1.05, p.chest.y - u * TORSO), Math.max(u * 1.05, p.chest.y - u * 0.55));
  return p;
}

const scaleOf = (body) => HEAD_HEIGHT / Math.max(0.1, body.floor - body.stand);

// You as you stand, for the menu screens.
export function standing(body) {
  const size = scaleOf(body);
  return {
    lane: 0, x: 0, air: 0, airborne: false, ducked: false, rise: 0, drift: 0, unit: body.unit * size, p: toPoints(body, body.stand, size),
  };
}

// Have you moved nearer or further since `then`? Bending and turning change some
// parts of you, but only moving makes them all look bigger or all look smaller.
function hasMoved(now, then) {
  const ratios = now.map((span, i) => (span && then[i] ? span / then[i] : null)).filter(Boolean);
  return Math.max(...ratios) < 1 - MOVED || Math.min(...ratios) > 1 + MOVED;
}

const ease = (from, to, share) => from.map((n, i) => (n && to[i] ? n + (to[i] - n) * share : to[i]));

// Call once as a run starts. Where you stand then is the middle lane. After a
// pause, call it again with `was`, from the old one's where(), to keep that middle
// but measure how you stand afresh.
export function createMoves(start, was = null) {
  const { unit } = start;
  const size = scaleOf(start);
  const jump = createJump();
  const base = { head: was ? start.stand : start.head.y, hips: start.hipsY ?? start.hips.y };
  const centre = (body) => (body.chest.x + body.hips.x) / 2;
  let home = was ? was.home * (unit / was.unit) : centre(start);
  let lane = was?.lane ?? 0;
  let x = was?.x ?? 0;
  let sunk = 0; // eases to 1 while ducking
  let lowFor = 0;
  let looks = start.spans; // how big you look now, evened out over a moment
  let sizeAt = start.spans; // and how big you looked when `base` was last right

  // Follow slow changes in how you stand, but not a jump or a duck.
  function settle(key, y, dt) {
    const off = (y - base[key]) / unit;
    let pace = 0.02;
    if (Math.abs(off) < 0.2) pace = 0.5;
    else if (off < 0) pace = 0.9; // up, but not jumping: you moved closer
    else if (hasMoved(looks, sizeAt)) pace = 5; // down, but only because you moved
    else if (lowFor > LONGEST_DUCK) pace = 1.5; // you really are lower now
    base[key] += (y - base[key]) * Math.min(1, pace * dt);
  }

  function update(body, dt) {
    looks = ease(looks, body.spans, 1 - Math.exp(-dt * 9));
    const down = (body.head.y - base.head) / unit;
    const hipsRise = body.hipsY === null ? null : (base.hips - body.hipsY) / unit;
    const air = jump(-down, hipsRise, dt);
    lowFor = down > DUCK_DEPTH * 0.7 ? lowFor + dt : 0;
    // Coming closer lifts your head in the picture, so `base` follows it up. Remember
    // how near you were, to know why your head comes down again.
    if (down < DUCK_DEPTH * 0.7) sizeAt = ease(sizeAt, looks, 1 - Math.exp(-dt * 3));
    if (!air.airborne) {
      settle('head', body.head.y, dt);
      if (body.hipsY !== null) settle('hips', body.hipsY, dt);
    }

    const off = (centre(body) - home) / unit;
    if (Math.abs(off) > LANE_STEP) lane = Math.sign(off);
    else if (Math.abs(off) < LANE_BACK) lane = 0;
    if (lane === 0 && Math.abs(off) < LANE_BACK) home += (centre(body) - home) * Math.min(1, 0.15 * dt);
    // A little of your real movement shows inside the lane, so it feels alive.
    const to = lane * LANE_WIDTH + clamp(off - lane * 0.9, -0.6, 0.6) * 0.25;
    x += (to - x) * (1 - Math.exp(-dt * 15));

    const ducked = down > DUCK_DEPTH && !air.airborne;
    sunk += ((ducked ? 1 : 0) - sunk) * (1 - Math.exp(-dt * 18));
    const deeper = clamp(down, 0, 1.6) * unit * size * 0.6 + sunk * 0.2;
    const lift = Math.max(0, -down) * unit; // the jump itself is drawn by the game
    return {
      lane, x, ducked, airborne: air.airborne, started: air.started,
      rise: -down, drift: off - lane, // where you are heading, in shoulder-widths
      air: air.airborne ? 4 * air.progress * (1 - air.progress) * AIR_HEIGHT : 0,
      unit: unit * size,
      p: toPoints(body, base.head, size, { headExtra: deeper, hipsExtra: deeper * 0.8, lift }),
    };
  }

  return Object.assign(update, { where: () => ({ home, unit, lane, x }) });
}
