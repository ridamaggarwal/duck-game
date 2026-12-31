import { PIT_STAY } from './game.js';

// What a hit looks like, for both views. Nothing here changes the rules.
//
// The camera shows you a little late, so the rules only know you missed a jump
// once the pit is already behind you. Until then the thing stays up against you.
// The road itself never stops or jumps back, because that looks like a stutter.
const TOUCH = { pit: 0.1, bar: -0.3, block: -0.42, cow: -0.55 }; // metres past the middle of you
const GUARD = -0.85; // and against your shield
const HOLE = 2.1; // how far you drop, in metres
const GRAVITY = 12;
const ARM = 0.84; // in shoulder-widths, like the rest of the body
const STILL = { y: 0, z: 0, pitch: 0, roll: 0, sit: 0, flail: 0, dizzy: 0 };

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const smooth = (t) => t * t * (3 - 2 * t);

export function createStumble() {
  let behind = new WeakMap(); // how far each thing is shown short of where the rules have it
  let move = { ...STILL, kind: null, since: 0 };

  function keepClose(thing, game, dt) {
    const was = behind.get(thing) ?? 0;
    const guarded = game.power.shield && thing.kind !== 'pit';
    let now = was;
    if (thing.state === 'coming' && thing.held) now = Math.max(0, game.dist - thing.at - (guarded ? GUARD : TOUCH[thing.kind]));
    else if (thing.kind === 'pit' && game.tumble?.thing === thing && (game.tumble.out || game.tumble.gone < PIT_STAY)) now = Math.max(0, game.dist - thing.at - TOUCH.pit);
    else if (thing.state !== 'hit' || thing.kind === 'pit') now = was * Math.exp(-dt * 12);
    behind.set(thing, now);
  }

  function fallen(thing, game) {
    const tumble = game.tumble?.thing === thing ? game.tumble : null;
    const since = game.time - thing.touchedAt;
    const left = tumble && !tumble.out ? tumble.gone : 0;
    if (thing.kind === 'pit') {
      // Straight down, a moment out of sight, then a leap out of the far side.
      const climb = left ? clamp((left - PIT_STAY) / (tumble.length - PIT_STAY), 0, 1) : 0;
      const y = climb ? -HOLE * (1 - smooth(Math.min(1, climb * 1.6))) + Math.sin(climb * Math.PI) * 0.6 : -Math.min(HOLE, 10 * since * since);
      return { y, z: 0, pitch: -0.3 * (1 - climb), roll: Math.sin(since * 16) * 0.12 * (1 - climb), sit: 0, flail: climb > 0.7 ? (1 - climb) / 0.3 : 1, dizzy: climb };
    }
    // Knocked down, then back up on your feet with a wobble.
    const up = left ? clamp((left / tumble.length - 0.35) / 0.65, 0, 1) : 0;
    const share = smooth(clamp(since / 0.16, 0, 1)) * (1 - smooth(up));
    const dizzy = smooth(clamp(since / 0.25, 0, 1));
    // You bounce off a cow and sit down.
    if (thing.kind === 'cow') return { y: 0, z: -0.45 * share, pitch: 0.3 * share, roll: Math.sin(since * 13) * 0.08 * share, sit: share, flail: clamp(share * 1.6, 0, 1), dizzy };
    const back = thing.kind === 'bar';
    return {
      y: 0, z: (back ? -0.75 : 0.35) * share, pitch: (back ? 1.15 : -1.05) * share, roll: Math.sin(since * 15) * 0.16 * share,
      sit: 0, flail: clamp(share * 1.6, 0, 1), dizzy,
    };
  }

  return {
    clear() {
      behind = new WeakMap();
      move = { ...STILL, kind: null, since: 0 };
    },

    // Call once for each picture. `dt` is game time, so a pause freezes a fall.
    update(game, dt) {
      for (const thing of game.things) if (thing.kind in TOUCH) keepClose(thing, game, dt);
      const thing = game.tumble?.thing ?? game.things.find((t) => t.state === 'coming' && t.touchedAt !== undefined && !t.cleared);
      if (thing) move = { ...fallen(thing, game), kind: thing.kind, since: game.time - thing.touchedAt };
      else {
        // Up again, or saved by a late move: ease out of it.
        move = { ...move, since: move.since + dt };
        for (const key of Object.keys(STILL)) move[key] = Math.abs(move[key]) < 0.01 ? 0 : move[key] * Math.exp(-dt * (key === 'dizzy' ? 4 : 14));
      }
      return move;
    },

    // Where a thing is on screen, in metres past you.
    place: (thing, game) => game.dist - thing.at - (behind.get(thing) ?? 0),
    // Leaning on you but not knocked over yet, from 0 to 1.
    push: (thing) => (thing.held ? clamp((behind.get(thing) ?? 0) / 1.5, 0, 1) : 0),
  };
}

// Your arms and legs go everywhere while you fall.
export function flailing(player, { flail, kind, since, sit }) {
  if (flail <= 0) return player;
  const u = player.unit;
  const p = { ...player.p };
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const angle = kind === 'pit' ? 1.15 + Math.sin(since * 22 + s) * 0.4 : since * 15 + (s > 0 ? 0 : 1.2);
    const [x, y] = [Math.cos(angle) * s, Math.sin(angle)];
    const from = player.p[`sh${side}`];
    [['el', ARM], ['wr', ARM * 1.9], ['hand', ARM * 2.2]].forEach(([part, far]) => {
      const now = player.p[part + side];
      p[part + side] = { ...now, x: now.x + (from.x + x * far * u - now.x) * flail, y: now.y + (from.y + y * far * u - now.y) * flail };
    });
  }
  if (sit > 0) {
    const down = sit * Math.max(0, player.p.hips.y - 0.42);
    for (const part of Object.keys(p)) p[part] = { ...p[part], y: Math.max(0.1, p[part].y - down) };
  }
  return { ...player, p, air: 0, airborne: sit > 0 ? false : flail > 0.4 };
}

// A cow is never hurt: it skips ahead and out of your way. `gone` is null until you bump it.
export function skipped(gone, side) {
  if (gone === null) return { x: 0, y: 0, z: 0, hop: 0 };
  const t = clamp(gone / 0.5, 0, 1);
  return { x: side * 1.9 * smooth(t), y: Math.abs(Math.sin(t * Math.PI * 2)) * 0.16, z: -3.4 * (1 - Math.exp(-gone * 4)), hop: t < 1 ? gone : 0 };
}

// Where a point on your body ends up when you tip over, turning about your feet.
export const tipped = ({ pitch, y, z }, high) => ({ y: high * Math.cos(pitch) + y, z: high * Math.sin(pitch) + z });

// Up, down, and one small bounce.
function tossed(t, from, lift, rest) {
  const land = (lift + Math.sqrt(lift * lift + 2 * GRAVITY * (from - rest))) / GRAVITY;
  if (t < land) return { y: from + lift * t - (GRAVITY / 2) * t * t, turn: t / land };
  const after = t - land;
  return { y: rest + Math.max(0, 1.5 * after - (GRAVITY / 2) * after * after), turn: 1 };
}

// The part of a bar or roadblock that you knock off: its middle, and how it has turned.
export const LOOSE = { bar: { middle: 1.77, half: 0.4 }, block: { middle: 0.72, half: 0.68 } };
export function knocked(kind, push, gone) {
  const { middle } = LOOSE[kind];
  const lean = -0.3 * push;
  if (gone === null) return { y: middle, z: 0, pitch: lean, yaw: 0, roll: 0, fade: 1 };
  const { y, turn } = tossed(gone, middle, kind === 'bar' ? 0.9 : 2.4, 0.13);
  const end = kind === 'bar' ? -Math.PI * 2.5 : -Math.PI / 2;
  return {
    y, z: -5 * (1 - Math.exp(-gone * 3)), pitch: lean + (end - lean) * turn, yaw: 0.35 * turn, roll: Math.sin(turn * Math.PI) * 0.35, fade: clamp((1.65 - gone) / 0.4, 0, 1),
  };
}
