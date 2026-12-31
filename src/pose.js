// Turns what the camera sees into a body that always looks like a person, and
// says what is wrong when the camera can't see you properly.
//
// Lengths are in shoulder-widths ("units"). Your unit is measured while you get
// ready and locked during a round, so nothing can stretch, however badly the
// camera guesses. x runs from the middle, y runs down, as in tracking.js.

const NECK = 0.72; // shoulders to middle of head
export const TORSO = 1.47; // hips to shoulders
const UPPER_ARM = 0.88;
const FOREARM = 0.82;
const FIST = 0.28;
const LEG = 1.2; // each half of a leg
const HEAD_TO_FLOOR = 4.5;
const HOLD = 0.25; // seconds a lost part keeps its last position before relaxing
const LEAP = 1.3; // a head can't really move this far between two pictures
const LEAP_HOLD = 0.35;
const AIRBORNE = 0.6; // seconds you may be out of view at the top of a jump
const HEADROOM = 0.09; // space needed above your head before a run

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const plus = (a, x, y) => ({ x: a.x + x, y: a.y + y, v: 1 });
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const length = (d) => Math.hypot(d.x, d.y);
const blend = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function limit(d, least, most) {
  const long = length(d);
  if (long < 1e-6) return { x: 0, y: least };
  const k = clamp(long, least, most) / long;
  return { x: d.x * k, y: d.y * k };
}

// Something hanging downwards that may only swing so far to either side.
function hang(d, least, most, swing) {
  const long = clamp(length(d), least, most);
  const angle = clamp(Math.atan2(d.x, Math.max(d.y, 0.001)), -swing, swing);
  return { x: Math.sin(angle) * long, y: Math.cos(angle) * long };
}

const hipsSeen = (raw) => raw.hips.v > 0.3 && raw.hips.y < 1.02;

// How big your shoulders, neck and trunk look, each in units. The trunk is null
// when your hips are out of view.
const spansOf = (raw) => [
  length(minus(raw.shR, raw.shL)),
  length(minus(raw.head, raw.chest)) / 0.7,
  hipsSeen(raw) ? length(minus(raw.hips, raw.chest)) / TORSO : null,
];

// Turning or leaning only ever makes you look smaller, so trust the largest.
const measure = (raw) => clamp(Math.max(...spansOf(raw)), 0.05, 0.6);

// A made-up body in camera units, for the demo and for when you're out of view.
export function standIn({ x = 0, drop = 0, reach = null, unit = 0.16, guard = true, lift = 0, cheer = 0 } = {}) {
  const at = (dx, y) => ({ x: x + dx * unit, y: y - lift, v: 1 });
  const top = 0.2 + drop;
  const chestY = top + NECK * unit;
  const hipY = Math.min(chestY + TORSO * unit, 0.92 - unit * 0.7);
  const raw = {
    head: at(0, top), chest: at(0, chestY), hips: at(0, hipY),
    shL: at(-0.5, chestY), shR: at(0.5, chestY), hipL: at(-0.3, hipY), hipR: at(0.3, hipY),
    anL: at(-0.42, 0.9), anR: at(0.42, 0.9),
    knL: at(-0.45 - drop * 2, (hipY + 0.9) / 2), knR: at(0.45 + drop * 2, (hipY + 0.9) / 2),
  };
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    raw[`el${side}`] = at(s * (guard ? 0.75 : 0.65), chestY + unit * 0.72);
    raw[`wr${side}`] = at(s * (guard ? 0.5 : 0.75), chestY + unit * (guard ? 0.12 : 1.35));
    raw[`hand${side}`] = at(s * (guard ? 0.42 : 0.78), chestY + unit * (guard ? -0.08 : 1.55));
  }
  if (cheer) { // both arms up, 1 being as high as they go
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      raw[`el${side}`] = at(s * 0.95, chestY - unit * 0.7 * cheer);
      raw[`wr${side}`] = at(s * 0.95, chestY - unit * 1.5 * cheer);
      raw[`hand${side}`] = at(s * 0.95, chestY - unit * 1.75 * cheer);
    }
  }
  if (reach) {
    const side = reach.x < x ? 'L' : 'R';
    const from = raw[`sh${side}`];
    const to = { ...reach, v: 1 };
    raw[`hand${side}`] = to;
    raw[`wr${side}`] = { ...blend(from, to, 0.86), v: 1 };
    raw[`el${side}`] = plus(blend(from, to, 0.46), 0, unit * 0.1);
  }
  return raw;
}

export function createPose() {
  let unit = 0;
  let stand = 0.2; // where your head is when you stand up straight
  let floor = 0.92;
  let ready = false;
  let lastRaw = null;
  let leapFor = 0;
  let hipsAt = 0; // where your hips are when you stand
  let upFor = Infinity; // seconds since you were last seen in mid-jump
  let body = null;
  const parts = new Map(); // how much to believe each part, and where it last was

  // Ease between where a part was last seen and a natural resting place.
  function part(name, seen, offset, rest, dt) {
    let p = parts.get(name);
    if (!p) parts.set(name, p = { trust: 0, lost: 1, offset: rest });
    if (seen) {
      p.lost = 0;
      p.offset = offset;
      p.trust += (1 - p.trust) * (1 - Math.exp(-dt * 20));
    } else {
      p.lost += dt;
      if (p.lost > HOLD) p.trust *= Math.exp(-dt * 6);
    }
    return { ...blend(rest, p.offset, p.trust), sure: p.trust > 0.4 };
  }

  // What stops the camera from following you, if anything.
  function findProblem(raw, aspect, playing) {
    const edge = aspect / 2;
    if (!raw) {
      if (playing && upFor < AIRBORNE) return null;
      const last = lastRaw?.chest.x ?? 0;
      if (last > edge - unit * 1.1) return 'left';
      return last < -edge + unit * 1.1 && lastRaw ? 'right' : 'lost';
    }
    const u = unit || measure(raw);
    if (raw.chest.x > edge - u * 0.5) return 'left';
    if (raw.chest.x < -edge + u * 0.5) return 'right';
    const near = measure(raw) > (playing ? u * 1.45 : 0.3);
    // A jump can take your head out of the top of the picture, and that's fine.
    if (playing && upFor < AIRBORNE) return null;
    if (raw.head.y < 0.02) return 'close';
    if (!playing && raw.head.y < HEADROOM) return 'high';
    if (!hipsSeen(raw)) {
      // Ducking can take your hips out of view, and that's fine.
      const crouched = playing && raw.head.y > stand + u * 0.55;
      if (!crouched) return near ? 'close' : 'back';
    }
    return near && playing ? 'close' : null;
  }

  function learnSize(raw, dt) {
    const size = measure(raw);
    const feet = Math.max(raw.anL.y, raw.anR.y);
    const feetSeen = Math.min(raw.anL.v, raw.anR.v) > 0.5 && feet < 1.02;
    const tall = feetSeen ? clamp((feet - raw.head.y) / size + 0.12, 4, 5) : HEAD_TO_FLOOR;
    const ease = ready ? 1 - Math.exp(-dt * 5) : 1;
    unit += (size - unit) * ease;
    stand += (raw.head.y - stand) * ease;
    if (hipsSeen(raw)) hipsAt += (raw.hips.y - hipsAt) * ease;
    floor += (raw.head.y + tall * size - floor) * ease;
    ready = true;
  }

  function build(raw, dt) {
    const u = unit;
    const out = { unit: u, stand, floor, hipsY: hipsSeen(raw) ? raw.hips.y : null, spans: spansOf(raw) };
    const head = { x: raw.head.x, y: raw.head.y, v: 1 };
    const neck = hang(minus(raw.chest, raw.head), u * 0.5, u * 0.8, 0.7);
    const chest = plus(head, neck.x, neck.y);
    const across = minus(raw.shR, raw.shL);
    const tilt = clamp(Math.atan2(across.y, Math.abs(across.x) + 0.001), -0.6, 0.6);
    const half = clamp(length(across) / 2, u * 0.36, u * 0.52);
    const shift = { x: Math.cos(tilt) * half, y: Math.sin(tilt) * half };

    const trunk = part('hips', hipsSeen(raw), minus(raw.hips, raw.chest), { x: 0, y: u * TORSO }, dt);
    const down = hang(trunk, u * TORSO * 0.6, u * TORSO, 0.6);
    const hips = plus(chest, down.x, down.y);
    hips.y = Math.max(chest.y + u * 0.4, Math.min(hips.y, floor - u * 0.55));
    Object.assign(out, {
      head, chest, hips,
      shL: plus(chest, -shift.x, -shift.y), shR: plus(chest, shift.x, shift.y),
      hipL: plus(hips, -u * 0.3, 0), hipR: plus(hips, u * 0.3, 0),
    });

    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const [sh, el, wr, hand] = [`sh${side}`, `el${side}`, `wr${side}`, `hand${side}`];
      const armSeen = raw[el].v > 0.4 && raw[wr].v > 0.4;
      const bend = part(el, armSeen, minus(raw[el], raw[sh]), { x: s * u * 0.25, y: u * 0.72 }, dt);
      const fore = part(wr, armSeen, minus(raw[wr], raw[el]), { x: -s * u * 0.25, y: -u * 0.6 }, dt);
      const fist = part(hand, armSeen, minus(raw[hand], raw[wr]), { x: -s * u * 0.08, y: -u * 0.2 }, dt);
      const a = limit(bend, 0, u * UPPER_ARM);
      const b = limit(fore, 0, u * FOREARM);
      const c = limit(fist, 0, u * FIST);
      out[el] = plus(out[sh], a.x, a.y);
      out[wr] = plus(out[el], b.x, b.y);
      out[hand] = plus(out[wr], c.x, c.y);
      out[hand].v = fist.sure ? 1 : 0; // a guessed hand can't punch

      const [hip, kn, an] = [`hip${side}`, `kn${side}`, `an${side}`];
      const legSeen = raw[kn].v > 0.5 && raw[an].v > 0.5 && raw[an].y < 1.03;
      const foot = part(an, legSeen, { x: raw[an].x - raw.hips.x, y: 0 }, { x: s * u * 0.42, y: 0 }, dt);
      const ankle = { x: hips.x + clamp(foot.x, -u * 1.2, u * 1.2), y: floor - u * 0.14, v: 1 };
      const middle = blend(out[hip], ankle, 0.5);
      const knee = part(kn, legSeen, minus(raw[kn], blend(raw[hip], raw[an], 0.5)), { x: s * u * 0.04, y: 0 }, dt);
      const k = limit(minus(plus(middle, clamp(knee.x, -u * 0.5, u * 0.5), 0), out[hip]), 0, u * LEG);
      out[an] = ankle;
      out[kn] = plus(out[hip], k.x, k.y);
    }
    return out;
  }

  return {
    // Call every frame with the latest tracked body, or null when there is none.
    // Your size is locked while `playing`, unless you are `returning` from a pause:
    // you may be standing nearer or further away than before.
    update(raw, dt, aspect, playing, returning = false) {
      let use = raw;
      if (raw && lastRaw && raw !== lastRaw && ready) {
        // A sudden leap is the camera mistaking something else for you.
        const leap = length(minus(raw.head, lastRaw.head)) > unit * LEAP;
        leapFor = leap ? leapFor + dt : 0;
        if (leap && leapFor < LEAP_HOLD) use = lastRaw;
        else leapFor = 0;
      }
      upFor += dt;
      if (use && hipsAt && hipsSeen(use) && hipsAt - use.hips.y > unit * 0.25 && stand - use.head.y > unit * 0.25) upFor = 0;
      const problem = findProblem(use, aspect, playing);
      if (use) {
        if (!problem && (!playing || (returning && hipsSeen(use)))) learnSize(use, dt);
        else if (!ready) {
          unit = clamp(measure(use), 0.08, 0.22);
          stand = use.head.y;
          floor = stand + unit * HEAD_TO_FLOOR;
        }
        // While you're half out of view, keep the last good pose instead of a bad guess.
        if (!problem || !body) body = build(use, dt);
        lastRaw = use;
      }
      return {
        body,
        problem,
        seen: {
          head: Boolean(use),
          hands: Boolean(use) && ['elL', 'wrL', 'elR', 'wrR'].every((n) => use[n].v > 0.4 && use[n].y < 1.02),
          hips: Boolean(use) && hipsSeen(use),
        },
        spot: use && { x: use.head.x / aspect + 0.5, y: use.head.y, unit: measure(use) },
      };
    },
  };
}
