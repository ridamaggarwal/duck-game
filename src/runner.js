import * as THREE from 'three';
import {
  COLOR, bake, inkMaterial, vinyl,
} from './models3d.js';
import {
  BONES_FROM, cut, ease, print, rest, sculpt, tailor,
} from './sculpt.js';

// The person you play as: one smooth body that bends at its joints, moved by
// what the camera sees. Lengths are in shoulder-widths ("units") with the hips
// at the origin, facing +z. Seen from behind, the whole runner is mirrored.
const ARM = 0.86;
const FORE = 0.8;
const THIGH = 1.16;
const SHIN = 1.12;
const TORSO = 1.47;
const NECK = 0.72;
const HEAD = 0.44; // the head is modelled at radius 1
const HAND = 0.25; // hands are modelled at radius 1
const BONES = ['hips', 'torso', 'neck', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'];
const UP = new THREE.Vector3(0, 1, 0);

// The pose the body is modelled in: arms held out and a little down, feet apart.
const OUT = { x: Math.cos(0.52), y: -Math.sin(0.52) };
const LEG = { x: Math.sin(0.2), y: -Math.cos(0.2) };
const HIP = { x: 0.28, y: -0.05 };
const alongArm = (far) => [0.5 + OUT.x * far, TORSO + OUT.y * far, 0];
const alongLeg = (far, z = 0) => [HIP.x + LEG.x * far, HIP.y + LEG.y * far, z];

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Where a point is along the arm or leg it belongs to.
function places(x, y, z) {
  const side = Math.abs(x);
  const across = (side - 0.5) * -OUT.y + (y - TORSO) * OUT.x;
  const near = ease(-0.42, -0.28, across); // anything else is nowhere on the arm
  const arm = ((side - 0.5) * OUT.x + (y - TORSO) * OUT.y) * near - 0.4 * (1 - near);
  const leg = (side - HIP.x) * LEG.x + (y - HIP.y) * LEG.y;
  const off = Math.hypot((side - HIP.x) * -LEG.y + (y - HIP.y) * LEG.x, z);
  return { side, arm, leg, off };
}

function bonesAt(x, y, z) {
  const { side, arm, leg, off } = places(x, y, z);
  const onArm = ease(-0.16, 0.3, arm) * ease(0.3, 0.6, side);
  const fore = ease(-0.2, 0.2, arm - ARM);
  const onLeg = ease(-0.15, 0.4, leg) * ease(0.8, 0.52, off) * (1 - onArm);
  const shin = ease(-0.24, 0.24, leg - THIGH);
  const right = ease(-0.08, 0.08, x);
  const trunk = Math.max(0, 1 - onArm - onLeg);
  const chest = ease(-0.15, 0.6, y);
  const neck = ease(1.5, 1.85, y) * ease(0.5, 0.3, side);
  const w = [trunk * (1 - chest), trunk * chest * (1 - neck), trunk * chest * neck];
  const [L, R] = x < 0 ? [1, 0] : [0, 1];
  w.push(onArm * (1 - fore) * L, onArm * (1 - fore) * R, onArm * fore * L, onArm * fore * R);
  w.push(onLeg * (1 - shin) * (1 - right), onLeg * (1 - shin) * right, onLeg * shin * (1 - right), onLeg * shin * right);
  return w;
}
const onHips = () => BONES.map((_, i) => (i ? 0 : 1));

// ---- The body ----

function bodyBlobs({ shoulder: s, waist: w, hip: h, limb: l }) {
  const limb = (from, to, fit, heavy) => [[...from, ...to, ...fit.map((n) => n * l)], [...from, ...to, ...heavy.map((n) => n * l)]];
  const wide = 0.5; // shoulders stay where the camera puts them
  return [
    { soft: 0.26, blobs: [
      [[0, 1.04, 0, 0.5 * s, 0.55, 0.3], [0, 1.0, 0.06, 0.62 * s, 0.6, 0.5]], // ribs
      [[0.27 * s, 1.02, -0.06, 0.29, 0.42, 0.22], [0.3 * s, 0.95, -0.08, 0.34, 0.46, 0.36]], // back
      [[0, 0.42, 0.01, 0.35 * w, 0.42, 0.24], [0, 0.42, 0.24, 0.86 * w, 0.7, 0.8]], // waist, or belly
      [[0.12, 0.35, -0.02, 0.2 * w, 0.3, 0.17], [0.42 * w, 0.28, -0.12, 0.42, 0.34, 0.38]], // sides
      [[0.05, 0.02, 0, 0.4 * h, 0.27, 0.27], [0.08, 0, 0.04, 0.66 * h, 0.4, 0.52]], // hips
      [[0.19 * h, -0.1, -0.15, 0.24 * h, 0.25, 0.2], [0.3 * h, -0.1, -0.26, 0.38 * h, 0.36, 0.32]], // seat
      [[0, -0.02, -0.15, 0.24, 0.26, 0.19], [0, -0.02, -0.3, 0.36, 0.38, 0.3]], // and its middle
      [[0.21 * s, 1.16, 0.2, 0.25 * s, 0.17, 0.12], [0.26 * s, 1.0, 0.36, 0.34 * s, 0.3, 0.22]], // chest
      [[0.02, 1.7, -0.04, 0.44, 1.46, -0.03, 0.13, 0.13], [0.04, 1.72, -0.05, 0.46, 1.48, -0.04, 0.22, 0.2]], // shoulders to neck
      [[0, 1.4, -0.01, 0, 2.05, 0.03, 0.2 * l, 0.17 * l], [0, 1.4, 0, 0, 2.05, 0.05, 0.33, 0.3]], // neck
    ] },
    { soft: 0.13, blobs: [
      [[wide + 0.04, TORSO - 0.03, 0, 0.25 * l, 0.23 * l, 0.23 * l], [wide + 0.03, TORSO - 0.03, 0, 0.3 * l, 0.28 * l, 0.29 * l]],
      limb(alongArm(0.05), alongArm(ARM), [0.17, 0.13], [0.25, 0.19]),
      limb(alongArm(ARM), alongArm(ARM + FORE), [0.13, 0.1], [0.19, 0.14]),
      limb(alongArm(0.36), alongArm(0.6), [0.2, 0.165], [0.25, 0.22]), // upper arm
      limb(alongArm(ARM + 0.12), alongArm(ARM + 0.36), [0.165, 0.13], [0.21, 0.18]), // forearm
    ] },
    { soft: 0.15, blobs: [
      limb(alongLeg(0), alongLeg(THIGH), [0.27, 0.165], [0.4, 0.25]),
      limb(alongLeg(0.3, 0.05), alongLeg(0.75, 0.05), [0.265, 0.2], [0.37, 0.29]), // front of the thigh
      limb(alongLeg(THIGH), alongLeg(THIGH + SHIN), [0.155, 0.1], [0.23, 0.14]),
      limb(alongLeg(THIGH + 0.24, -0.06), alongLeg(THIGH + 0.52, -0.04), [0.185, 0.13], [0.22, 0.17]), // calf
    ] },
  ];
}

// How each garment sits: where it covers (above zero), how thick, how wide a trim.
const crease = (much) => (x, y, z) => much * Math.sin(x * 15 + z * 9 + Math.sin(y * 9) * 1.4) * ease(1.9, 0.1, Math.abs(y - 0.3));
const neckline = (deep, wide) => (x, y, z) => Math.hypot(x, (y - (1.78 - (z > 0 ? deep : 0))) * 0.9) - wide;
const waistline = (x, y, z) => y - 0.1 + z * 0.12;
const TOPS = {
  tank: { over: (x, y, z) => Math.min(waistline(x, y, z), 0.1 - places(x, y, z).arm, neckline(0.14, 0.4)(x, y, z)), thick: 0.035, trim: 0.05 },
  racer: { over: (x, y, z) => Math.min(waistline(x, y, z), 0.02 - places(x, y, z).arm, neckline(0.2, 0.38)(x, y, z), z < 0 ? Math.hypot(Math.abs(x) - 0.52, y - 1.2) - 0.27 : 1), thick: 0.03, trim: 0.045 },
  tee: { over: (x, y, z) => Math.min(waistline(x, y, z), 0.5 - places(x, y, z).arm, neckline(0.04, 0.3)(x, y, z)), thick: (x, y, z) => 0.05 + 0.06 * ease(0.1, 0.5, places(x, y, z).arm), folds: 0.012, trim: 0.045 },
  jacket: { over: (x, y, z) => Math.min(waistline(x, y, z), 1.52 - places(x, y, z).arm, 1.86 - y), thick: (x, y, z) => 0.065 + 0.03 * ease(0.3, 1.2, places(x, y, z).arm), folds: 0.014, trim: 0.09 },
  hoodie: { over: (x, y, z) => Math.min(waistline(x, y, z), 1.5 - places(x, y, z).arm, 1.8 - y), thick: (x, y, z) => 0.085 + 0.035 * ease(0.3, 1.2, places(x, y, z).arm), folds: 0.018, trim: 0.1 },
  suit: { over: (x, y, z) => Math.min(waistline(x, y, z) + 0.02, 1.52 - places(x, y, z).arm, 1.84 - y), thick: 0.1, folds: 0.01, trim: 0 },
};
const legs = (end) => (x, y, z) => Math.min(-waistline(x, y, z), end - places(x, y, z).leg);
const BOTTOMS = {
  shorts: { over: legs(0.72), thick: (x, y, z) => 0.045 + 0.09 * ease(0, 0.75, places(x, y, z).leg), folds: 0.016, trim: 0.07 },
  leggings: { over: legs(2.0), thick: 0.022, trim: 0 },
  trackpants: { over: legs(2.16), thick: (x, y, z) => 0.06 + 0.05 * ease(1.2, 2.1, places(x, y, z).leg), folds: 0.016, trim: 0 },
  suitlegs: { over: legs(0.95), thick: (x, y, z) => 0.1 + 0.05 * ease(0.2, 0.9, places(x, y, z).leg), folds: 0.012, trim: 0 },
};
const SOCKS = { ankle: 1.78, long: 1.42, legs: 0.6 };

const outline = (n, point) => Array.from({ length: n }, (_, i) => point((i / n) * Math.PI * 2));
const along = (points) => points.flatMap(([x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length];
  return [0, 1, 2].map((s) => [x + ((nx - x) * s) / 3, y + ((ny - y) * s) / 3]);
});
// Printed on the front and the back of the top. Each runs clockwise from the top.
const EMBLEMS = {
  star: along(outline(10, (a) => { const r = Math.round((a / Math.PI) * 5) % 2 ? 0.46 : 1; return [Math.sin(a) * r, Math.cos(a) * r]; })),
  heart: outline(36, (a) => [0.94 * Math.sin(a) ** 3, 0.76 * Math.cos(a) - 0.3 * Math.cos(2 * a) - 0.12 * Math.cos(3 * a) - 0.06 * Math.cos(4 * a) + 0.1]),
  bolt: along([[0.3, 1], [0.12, 0.2], [0.6, 0.2], [-0.3, -1], [-0.08, -0.16], [-0.58, -0.16]]),
  ring: outline(28, (a) => [Math.sin(a) * 0.9, Math.cos(a) * 0.9]),
};

function buildBody(spec) {
  const body = sculpt(bodyBlobs(spec.build), [-2.3, -2.55, -1.0], [2.3, 2.2, 1.25], 0.068, bonesAt);
  const pieces = [];
  const wear = (from, over, thick, part, { folds = 0, trim = 0 } = {}) => {
    const [inside, left] = cut(from, over);
    const wave = folds ? crease(folds) : null;
    if (trim) {
      const [main, edge] = cut(inside, (x, y, z) => over(x, y, z) - trim);
      const thicker = typeof thick === 'function' ? (x, y, z) => thick(x, y, z) + 0.014 : thick + 0.014;
      pieces.push([part, tailor(main, thick, wave)], ['trim', tailor(edge, thicker, wave)]);
    } else pieces.push([part, tailor(inside, thick, wave)]);
    return left;
  };
  const bottom = BOTTOMS[spec.bottom];
  const top = TOPS[spec.top];
  let bare = wear(body, bottom.over, bottom.thick, 'bottom', bottom);
  bare = wear(bare, top.over, top.thick, 'top', top);
  if (spec.socks) {
    const from = SOCKS[spec.socks];
    const over = (x, y, z) => places(x, y, z).leg - from;
    if (spec.stripe) {
      // A stripe round the top of the sock.
      const stripes = (x, y, z) => Math.min(over(x, y, z) - 0.09, 0.23 - over(x, y, z));
      const [sock, left] = cut(bare, over);
      const [stripe, plain] = cut(sock, stripes);
      pieces.push(['stripe', tailor(stripe, 0.034)], ['sock', tailor(plain, 0.03)]);
      bare = left;
    } else bare = wear(bare, over, 0.03, 'sock');
  }
  pieces.push(['skin', bare]);
  const outer = typeof top.thick === 'function' ? 0.075 : top.thick;
  if (spec.emblem) {
    for (const facing of [1, -1]) pieces.push(['emblem', print(body, EMBLEMS[spec.emblem], [0, facing > 0 ? 1.06 : 1.0], 0.2, facing, outer + (top.folds ?? 0) + 0.02, bonesAt, spec.emblem === 'ring')]);
  }
  if (spec.top === 'jacket') {
    // A stripe down each sleeve and leg.
    for (const [part, mesh] of [...pieces]) {
      if (part !== 'top' && part !== 'bottom') continue;
      const [line, plain] = cut(mesh, (x, y, z) => {
        const { arm, leg, side } = places(x, y, z);
        if (part === 'top') return Math.min(0.05 - Math.abs(z), arm - 0.02, y - TORSO - OUT.y * arm);
        return Math.min(0.055 - Math.abs(z), side - HIP.x - LEG.x * leg - 0.05);
      });
      pieces.splice(pieces.findIndex((p) => p[1] === mesh), 1, [part, plain], ['trim', line]);
    }
  }
  const hump = (blobs, low, high, bones) => sculpt([{ soft: 0.1, blobs }], low, high, 0.05, bones);
  if (spec.top === 'hoodie') {
    pieces.push(['top', hump([
      [[0, 1.5, -0.32, 0.34, 0.24, 0.16], [0, 1.5, -0.5, 0.42, 0.26, 0.2]], [[0.2, 1.62, -0.16, 0.2, 0.17, 0.2], [0.27, 1.64, -0.24, 0.26, 0.2, 0.26]],
    ], [-0.8, 1.05, -0.85], [0.8, 2, 0.25], () => BONES.map((_, i) => (i === 1 ? 1 : 0)))]);
  }
  if (spec.top === 'suit') {
    pieces.push(['top', hump([ // a tail
      [[0, 0.1, -0.34, 0, 0.6, -0.74, 0.23, 0.03], [0, 0.12, -0.56, 0, 0.66, -1.0, 0.28, 0.03]], [[0.08, 0.08, -0.34, 0.3, 0.46, -0.66, 0.19, 0.03], [0.1, 0.1, -0.56, 0.36, 0.5, -0.9, 0.23, 0.03]],
    ], [-0.6, -0.25, -1.3], [0.6, 0.85, 0], onHips)]);
    pieces.push(['trim', hump([ // a bow tie
      [[0, 1.5, 0.36, 0.07, 0.07, 0.06], [0, 1.46, 0.66, 0.08, 0.08, 0.06]], [[0.17, 1.5, 0.35, 0.13, 0.11, 0.05], [0.2, 1.46, 0.65, 0.15, 0.12, 0.05]],
    ], [-0.5, 1.2, 0.2], [0.5, 1.75, 0.85], () => BONES.map((_, i) => (i === 1 ? 1 : 0)))]);
  }
  return pieces;
}

// ---- The head, at radius 1 ----

const egg = new THREE.SphereGeometry(1, 20, 14);
const HEAD_BLOBS = [{ soft: 0.22, blobs: [
  [[0, 0.14, -0.1, 0.84, 0.88, 0.9]], // skull
  [[0, -0.4, 0.2, 0.52, 0.52, 0.56], [0, -0.44, 0.18, 0.78, 0.6, 0.68]], // jaw
  [[0.36, -0.2, 0.42, 0.28, 0.24, 0.26], [0.46, -0.3, 0.42, 0.38, 0.32, 0.34]], // cheek
  [[0, -0.02, 0.76, 0, -0.2, 0.92, 0.07, 0.115], [0, -0.02, 0.78, 0, -0.2, 0.96, 0.08, 0.13]], // nose
] }, { soft: 0.06, blobs: [
  [[0.85, -0.1, -0.08, 0.1, 0.2, 0.14], [0.88, -0.1, -0.08, 0.11, 0.2, 0.14]], // ear
] }];
const HAIRLINE = {
  short: (x, y, z) => Math.min(y - 0.42 * ease(-0.3, 0.6, z) + 0.42 * ease(0.2, -0.5, z), 1),
  tuft: (x, y, z) => Math.min(0.16 - y, y + 0.42, -z - 0.02 + Math.abs(x) * 0.35),
  braids: (x, y, z) => y - 0.4 * ease(-0.3, 0.6, z) + 0.55 * ease(0.2, -0.5, z),
  cap: (x, y, z) => y - 0.2 + 0.12 * ease(0.4, -0.6, z),
};
const ring = (low, high) => (x, y) => Math.min(y - low, high - y);

function buildHead(spec) {
  const head = sculpt(spec.hairstyle === 'duck' ? HEAD_BLOBS.slice(0, 1) : HEAD_BLOBS, // a hood hides the ears
     [-1.25, -1.35, -1.25], [1.25, 1.3, 1.3], 0.105);
  const pieces = [];
  const style = spec.hairstyle;
  let bare = head;
  const cover = (over, thick, part) => {
    const [on, left] = cut(bare, over);
    pieces.push([part, tailor(on, thick)]);
    bare = left;
  };
  if (style === 'duck') {
    // A hood with a hole for the face.
    cover((x, y, z) => Math.max(Math.hypot(x / 0.62, (y + 0.16) / 0.6) - 1, 0.1 - z), 0.17, 'hood');
  } else {
    if (style === 'short' || style === 'curly') cover(ring(0.32, 0.56), style === 'curly' ? 0.1 : 0.08, 'band');
    if (style === 'cap') cover(HAIRLINE.cap, 0.13, 'band');
    if (style === 'cap') cover((x, y, z) => Math.min(y + 0.42, 0.1 - z), 0.09, 'hair');
    if (style === 'bald') cover(HAIRLINE.tuft, 0.1, 'hair');
    if (style === 'short' || style === 'curly') cover(HAIRLINE.short, 0.055, 'hair');
    if (style === 'braids') {
      cover(ring(0.5, 0.64), 0.1, 'band');
      cover(HAIRLINE.braids, 0.06, 'hair');
    }
  }
  pieces.push(['skin', bare]);

  const clay = (part, blobs, low, high, cell = 0.09, soft = 0.12) => pieces.push([part, sculpt([{ soft, blobs }], low, high, cell)]);
  if (style === 'curly') {
    // Big round curls, all the way round the back.
    const curls = [];
    for (const [y, r, n, size] of [[1.0, 0.36, 3, 0.4], [0.74, 0.78, 5, 0.42], [0.3, 1.02, 5, 0.44], [-0.16, 1.02, 4, 0.42], [-0.56, 0.8, 3, 0.38]]) {
      for (let i = 0; i < n; i += 1) {
        const a = (i / (n - 0.5)) * Math.PI * (y > 0.6 ? 0.98 : 0.68); // from the back round to the side
        curls.push([[Math.sin(a) * r, y, -Math.cos(a) * r * 0.95 - 0.12, size, size, size]]);
      }
    }
    clay('hair', curls, [-1.7, -1.15, -1.75], [1.7, 1.6, 1.2], 0.1, 0.1);
  }
  if (style === 'cap') {
    clay('band', [[[0, 0.16, -1.2, 0.56, 0.06, 0.48]], [[0, 1.12, -0.1, 0.1, 0.07, 0.1]]], [-0.8, -0.05, -1.85], [0.8, 1.3, 0.1], 0.06, 0.04); // the peak, at the back
  }
  if (style === 'duck') {
    clay('band', [[[0, 0.52, 0.98, 0.42, 0.1, 0.36]], [[0, 0.42, 0.9, 0.34, 0.07, 0.28]]], [-0.65, 0.2, 0.4], [0.65, 0.75, 1.5], 0.06, 0.02); // the beak
    clay('hood', [[[0, 1.12, -0.12, 0, 1.5, -0.34, 0.12, 0.05]], [[0, 1.12, -0.02, 0, 1.44, 0.04, 0.12, 0.05]]], [-0.4, 0.9, -0.6], [0.4, 1.7, 0.35], 0.06);
  }

  // The face.
  const on = (part, shape, at, out) => pieces.push([part, rest(head, shape, at, out)]);
  const oval = (w, h, d) => egg.clone().scale(w, h, d);
  for (const s of [-1, 1]) {
    on('white', oval(0.155, 0.19, 0.07), [s * 0.31, 0.03], -0.01);
    on('eye', oval(0.095, 0.135, 0.05), [s * 0.29, 0.02], 0.045);
    on('white', oval(0.035, 0.042, 0.02), [s * 0.29 + 0.035, 0.075], 0.095);
    on('brow', new THREE.CapsuleGeometry(0.036, 0.19, 4, 8).rotateZ(Math.PI / 2 - s * 0.14), [s * 0.32, 0.29], 0.02);
    if (style === 'duck') on('eye', oval(0.1, 0.13, 0.08), [s * 0.36, 0.76], 0.17); // the hood's eyes
    if (style === 'bald') on('glass', new THREE.TorusGeometry(0.23, 0.028, 8, 24), [s * 0.31, 0.02], 0.13);
  }
  if (style === 'bald') {
    clay('hair', [[[0.05, -0.36, 0.86, 0.3, -0.46, 0.76, 0.1, 0.05], [0.05, -0.36, 0.92, 0.34, -0.48, 0.84, 0.11, 0.06]]], [-0.6, -0.7, 0.5], [0.6, -0.15, 1.2], 0.055); // moustache
    on('glass', new THREE.CapsuleGeometry(0.024, 0.1, 4, 8).rotateZ(Math.PI / 2), [0, 0.05], 0.1);
  } else on('mouth', new THREE.TorusGeometry(0.19, 0.034, 8, 18, Math.PI * 0.8).rotateZ(Math.PI * 1.1), [0, -0.38], 0.01);
  return pieces;
}

// Things that hang off the back of the head and swing.
function buildTails(spec) {
  if (spec.hairstyle === 'short') return [-1, 1].map((s) => ({ at: [s * 0.06, 0.44, -1.06], lean: s * 0.3, swing: 1, parts: [['band', new THREE.BoxGeometry(0.24, 1, 0.06).translate(0, -0.5, 0)]] }));
  if (spec.hairstyle !== 'braids') return [];
  return [-1, 1].map((s) => ({
    at: [s * 0.42, 0.1, -0.86], lean: s * 0.1, swing: 0.8,
    parts: [
      ...Array.from({ length: 9 }, (_, i) => ['hair', egg.clone().scale(0.2 - i * 0.009, 0.17, 0.18 - i * 0.009).translate(i % 2 ? 0.03 : -0.03, -0.1 - i * 0.235, 0)]),
      ['band', new THREE.SphereGeometry(0.14, 14, 10).translate(0, -2.2, 0)],
    ],
  }));
}

// ---- Hands and shoes ----

// A loose fist, pointing along +y, with a stub of wrist that sits in the forearm.
// Blobs are the same on both sides of x, so the knuckles run along z.
function buildHand() {
  const fingers = [-0.45, -0.15, 0.15, 0.45].flatMap((z) => {
    const top = 0.62 - z * z * 0.5;
    return [[[0, top, z, 0.3, top - 0.04, z, 0.2, 0.2]], [[0.36, top - 0.12, z, 0.42, 0.02, z * 0.95, 0.18, 0.17]]];
  });
  const fist = sculpt([
    { soft: 0.16, blobs: [[[0, 0.08, 0, 0.46, 0.6, 0.6]], [[0, -0.4, 0, 0, -1.3, 0, 0.44, 0.42]]] },
    { soft: 0.05, blobs: fingers },
    { soft: 0.1, blobs: [[[0, -0.3, 0.5, 0, 0.3, 0.76, 0.22, 0.2]]] }, // thumb
  ], [-0.95, -1.95, -1], [0.95, 1.15, 1.25], 0.085);
  return [['skin', fist]];
}

function buildShoe(webbed) {
  if (webbed) {
    return [['shoe', sculpt([{ soft: 0.08, blobs: [[[0, 0.06, -0.08, 0.17, 0.17, 0.2]], [[0, -0.06, 0.02, 0, -0.1, 0.62, 0.12, 0.1]], [[0.1, -0.08, 0.05, 0.3, -0.11, 0.5, 0.1, 0.09]]] }], [-0.6, -0.4, -0.45], [0.6, 0.4, 0.95], 0.055)]];
  }
  const shoe = sculpt([{ soft: 0.12, blobs: [
    [[0, 0.04, -0.04, 0.2, 0.2, 0.25]], [[0, -0.03, 0.3, 0.215, 0.15, 0.27]], [[0, 0.12, -0.03, 0, 0.26, -0.04, 0.16, 0.155]], [[0, -0.1, -0.06, 0, -0.1, 0.34, 0.17, 0.18]],
  ] }], [-0.45, -0.45, -0.5], [0.45, 0.6, 0.8], 0.05);
  const [upper, sole] = cut(shoe, (x, y, z) => y + 0.1 - 0.03 * z);
  const [cuff, leather] = cut(upper, (x, y) => y - 0.24);
  return [['shoe', leather], ['sole', tailor(sole, 0.025)], ['sock', cuff]];
}

// ---- Putting it together ----

// Joins pieces into one shape that can slide between heavy and fit, and change colour.
function compile(pieces, skinned = false) {
  const total = pieces.reduce((n, [, mesh]) => n + mesh.rows.length, 0);
  const g = new THREE.BufferGeometry();
  const make = (size) => new Float32Array(total * size);
  const store = { fit: [make(3), make(3)], heavy: [make(3), make(3)] };
  const parts = [];
  const index = [];
  const [bones, pull] = [new Uint8Array(total * 4), make(4)];
  let from = 0;
  for (const [part, { rows, tris }] of pieces) {
    parts.push([part, from, from + rows.length]);
    rows.forEach((row, i) => {
      const at = (from + i) * 3;
      for (let n = 0; n < 3; n += 1) {
        store.fit[0][at + n] = row[3 + n];
        store.fit[1][at + n] = row[6 + n];
        store.heavy[0][at + n] = row[9 + n];
        store.heavy[1][at + n] = row[12 + n];
      }
      if (!skinned) return;
      const most = row.slice(BONES_FROM).map((w, bone) => [w, bone]).sort((a, b) => b[0] - a[0]).slice(0, 4);
      const sum = most.reduce((n, [w]) => n + w, 0) || 1;
      most.forEach(([w, bone], n) => {
        bones[(from + i) * 4 + n] = bone;
        pull[(from + i) * 4 + n] = w / sum;
      });
    });
    for (const t of tris) index.push(from + t);
    from += rows.length;
  }
  g.setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(make(3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(make(3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(make(3), 3));
  if (skinned) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(pull, 4));
  }
  const tint = new THREE.Color();
  const api = {
    geometry: g,
    // From 0, where you start, to 1, as fit as you can get.
    reshape(fitness) {
      ['position', 'normal'].forEach((name, n) => {
        const { array } = g.attributes[name];
        const [a, b] = [store.heavy[n], store.fit[n]];
        for (let i = 0; i < array.length; i += 1) array[i] = a[i] + (b[i] - a[i]) * fitness;
        g.attributes[name].needsUpdate = true;
      });
    },
    paint(colorOf) {
      const { array } = g.attributes.color;
      for (const [part, start, end] of parts) {
        tint.set(colorOf(part));
        for (let i = start; i < end; i += 1) tint.toArray(array, i * 3);
      }
      g.attributes.color.needsUpdate = true;
    },
  };
  api.reshape(1);
  return api;
}

const v = (q, z = 0) => new THREE.Vector3(q.x, q.y, z);
const [axisX, axisY, axisZ, turn] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()];

// Turn something so its length runs along `way` and it still faces forwards.
function aim(target, way) {
  axisY.copy(way).normalize();
  axisX.set(1, 0, 0).addScaledVector(axisY, -axisY.x).normalize();
  axisZ.crossVectors(axisX, axisY);
  return target.setFromRotationMatrix(turn.makeBasis(axisX, axisY, axisZ));
}

const LENGTH = { hips: 1, torso: TORSO, neck: NECK, arm: ARM, fore: FORE, thigh: THIGH, shin: SHIN };

export function buildRunner(spec) {
  const root = new THREE.Group();
  root.visible = false;
  const skin = vinyl({ transparent: true, shininess: 26, specular: '#3a3a44' });
  // The outline goes down first and the solid parts on top, so one clean line
  // runs round the whole body.
  const ink = inkMaterial(COLOR.ink, 0.014, { transparent: true, depthWrite: false });
  const piece = (geometry, material, parent, layer) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.renderOrder = layer + 1;
    const line = new THREE.Mesh(geometry, ink);
    line.renderOrder = layer;
    mesh.add(line);
    parent.add(mesh);
    return mesh;
  };

  // ---- Bones ----
  const bones = Object.fromEntries(BONES.map((name) => [name, new THREE.Bone()]));
  const restArm = {};
  const inverses = BONES.map((name) => {
    const s = name.endsWith('L') ? -1 : 1;
    const from = new THREE.Vector3();
    const facing = new THREE.Quaternion();
    if (name === 'neck') from.set(0, TORSO, 0);
    if (/^(arm|fore)/.test(name)) {
      const way = new THREE.Vector3(OUT.x * s, OUT.y, 0);
      facing.setFromUnitVectors(UP, way);
      restArm[name.at(-1)] = { way, facing: facing.clone() };
      const [x, y] = alongArm(name.startsWith('fore') ? ARM : 0);
      from.set(x * s, y, 0);
    }
    if (/^(thigh|shin)/.test(name)) {
      aim(facing, new THREE.Vector3(LEG.x * s, LEG.y, 0));
      const [x, y] = alongLeg(name.startsWith('shin') ? THIGH : 0);
      from.set(x * s, y, 0);
    }
    root.add(bones[name]);
    return new THREE.Matrix4().compose(from, facing, new THREE.Vector3(1, 1, 1)).invert();
  });
  const skeleton = new THREE.Skeleton(Object.values(bones), inverses);

  const shapes = { body: compile(buildBody(spec), true), head: compile(buildHead(spec)), hand: compile(buildHand()), shoe: compile(buildShoe(spec.hairstyle === 'duck')) };
  const flesh = new THREE.SkinnedMesh(shapes.body.geometry, skin);
  const line = new THREE.SkinnedMesh(shapes.body.geometry, ink);
  for (const mesh of [flesh, line]) {
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  flesh.castShadow = true;
  flesh.renderOrder = 2;
  line.renderOrder = 1;

  const head = piece(shapes.head.geometry, skin, root, 1);
  const fixed = {
    skin: spec.skin, hair: spec.hair, brow: spec.brow, band: spec.band, sock: spec.sock, shoe: spec.shoe, sole: spec.sole, stripe: spec.stripe,
    white: COLOR.white, eye: '#1a1430', mouth: '#5a2230', glass: '#2b2b46',
  };
  const tails = buildTails(spec).map(({ at, lean, swing, parts }) => {
    const hinge = new THREE.Group();
    hinge.position.set(...at);
    piece(bake(parts.map(([part, shape]) => [shape, fixed[part]])), skin, hinge, 1);
    head.add(hinge);
    return { hinge, lean, swing };
  });
  const hands = {};
  const palms = {};
  const boots = {};
  shapes.hand.paint((part) => fixed[part]);
  shapes.shoe.paint((part) => fixed[part]);
  for (const name of ['body', 'head']) shapes[name].paint((part) => spec.outfit[part] ?? fixed[part]);
  for (const side of ['L', 'R']) {
    // Its own material, so the hand to hit with can light up.
    palms[side] = vinyl({ transparent: true, shininess: 26, specular: '#3a3a44', emissive: COLOR.smashEdge, emissiveIntensity: 0 });
    hands[side] = piece(shapes.hand.geometry, palms[side], root, 1); // points along +y, away from the elbow
    boots[side] = piece(shapes.shoe.geometry, skin, root, 1);
  }

  // ---- Shape and clothes ----
  let shape = -1;
  const girth = { belly: [0, 0], waist: [0, 0] }; // [heavy, fit]
  [0, 1].forEach((fitness) => {
    shapes.body.reshape(fitness);
    const { array } = shapes.body.geometry.attributes.position;
    for (let i = 0; i < array.length; i += 3) {
      if (array[i + 1] < -0.1 || array[i + 1] > 0.8 || Math.abs(array[i]) > 1.15) continue;
      girth.waist[fitness] = Math.max(girth.waist[fitness], array[i]);
      girth.belly[fitness] = Math.max(girth.belly[fitness], array[i + 2]);
    }
  });

  const depth = {}; // smoothed forward reach of each joint
  const lunge = { L: 0, R: 0 }; // a hand jumps forward as it lands
  const girthOf = (key) => girth[key][0] + (girth[key][1] - girth[key][0]) * shape;

  // The webcam gives a flat picture. When a limb looks shorter than it is, it
  // must be pointing towards or away from the camera, so lean it forward.
  function reach(key, length, a, b, most) {
    const flat = Math.hypot(a.x - b.x, a.y - b.y);
    const wanted = Math.min(most, Math.sqrt(Math.max(0, length * length - flat * flat)) * 0.75);
    depth[key] = (depth[key] ?? wanted) + (wanted - (depth[key] ?? wanted)) * 0.25;
    return depth[key];
  }

  // How far forward a hand must be to clear the belly or the face behind it.
  function clearOf(p, hand, lean, u) {
    const bulge = (x, y, wide, tall) => Math.sqrt(Math.max(0, 1 - ((hand.x - x) / wide) ** 2 - ((hand.y - y) / tall) ** 2));
    const belly = bulge((p.hips.x + p.chest.x) / 2, (p.hips.y + p.chest.y) / 2, u * 1.3, u * 1.3) * girthOf('belly') * u;
    const face = bulge(p.head.x, p.head.y, u * 0.75, u * 0.8) * u * 0.5;
    return lean + Math.max(belly, face) + u * 0.25;
  }

  // Arms hanging at your sides rest around the belly instead of inside it. Only
  // for looks: hits still go by where your hands really are.
  function besideBelly(p, q, u) {
    const middle = (p.hips.x + p.chest.x) / 2;
    const off = q.x - middle;
    const hanging = clamp((Math.abs(off) / u - 0.45) / 0.2, 0, 1) * clamp((p.chest.y - q.y) / u / 0.7, 0, 1);
    const out = Math.max(Math.abs(off), girthOf('waist') * u + u * 0.16);
    return { ...q, x: middle + Math.sign(off) * (Math.abs(off) + (out - Math.abs(off)) * hanging) };
  }

  // Bend a leg of fixed length so the foot reaches the ground.
  function kneeOf(hip, foot, thigh, shin) {
    const way = foot.clone().sub(hip);
    const far = clamp(way.length(), 0.05, (thigh + shin) * 0.995);
    way.normalize();
    foot.copy(hip).addScaledVector(way, far);
    const down = (thigh * thigh - shin * shin + far * far) / (2 * far);
    const out = Math.sqrt(Math.max(0, thigh * thigh - down * down));
    const bend = new THREE.Vector3(0, 0, 1);
    bend.addScaledVector(way, -bend.dot(way)).normalize();
    return hip.clone().addScaledVector(way, down).addScaledVector(bend, out);
  }

  const way = new THREE.Vector3();
  // Lay a bone from one joint to the next. Its length follows the joints.
  function lay(name, a, b, u, wide = 1) {
    const bone = bones[name];
    way.subVectors(b, a);
    const long = Math.max(0.001, way.length());
    bone.position.copy(a);
    bone.scale.set(u * wide, long / LENGTH[name.replace(/[LR]$/, '')], u);
    way.divideScalar(long);
    return bone;
  }
  const upper = new THREE.Vector3();
  const swing = new THREE.Quaternion();

  return {
    root, ink, id: spec.id,
    punch(side) {
      lunge[side] = 1;
    },
    reshape(fitness) {
      if (Math.abs(fitness - shape) < 0.004) return;
      shape = fitness;
      shapes.body.reshape(fitness);
      shapes.head.reshape(fitness);
    },
    dispose() {
      for (const { geometry } of Object.values(shapes)) geometry.dispose();
      skeleton.dispose();
    },

    // `pace` is 0 standing still and 1 at a full run.
    pose(player, dt, {
      now, facingUs = false, x = 0, y = 0, z = 0, outline: glow = null, near = null, pace = 0, stride = 0, pitch = 0, roll = 0,
    }) {
      const { p, unit: u } = player;
      root.visible = true;
      const bounce = player.airborne ? 0 : Math.abs(Math.sin(stride)) * 0.05 * pace;
      root.position.set(player.x + x, player.air + bounce + y, z);
      root.scale.z = facingUs ? 1 : -1;
      root.rotation.set(pitch, 0, roll); // tips over about your feet
      ink.color.set(glow ?? COLOR.ink);
      ink.inkWidth.value = glow ? 0.034 : 0.014;

      const lean = Math.max(reach('lean', TORSO * u, p.hips, p.chest, u * 0.6), pace * u * 0.16);
      const hips = v(p.hips);
      const chest = v(p.chest, lean);
      const face = v(p.head, lean * 1.25);
      const turned = clamp(Math.hypot(p.shL.x - p.shR.x, p.shL.y - p.shR.y) / u, 0.75, 1);
      aim(lay('torso', hips, chest, u, turned).quaternion, way);
      // The hips turn halfway with a lean, so they join the top to the legs.
      const up = chest.clone().sub(hips).normalize().add(UP).normalize();
      aim(lay('hips', hips, up.multiplyScalar(u).add(hips), u).quaternion, way);
      aim(lay('neck', chest, face, u).quaternion, way);
      head.position.copy(face);
      head.scale.setScalar(u * HEAD * (spec.build.head ?? 1));
      const tilt = clamp((p.head.x - p.chest.x) / (u * 1.4), -0.5, 0.5);
      head.rotation.set(0, 0, -tilt);
      tails.forEach((tail, i) => {
        const flap = calm.matches ? 0 : Math.sin(now / 160 + i) * 0.12 + Math.sin(stride * 2) * 0.1 * pace;
        tail.hinge.rotation.set((0.2 + pace * 0.35 + flap) * tail.swing, 0, tail.lean + flap * 0.5 + tilt);
      });

      for (const side of ['L', 'R']) {
        const sh = p[`sh${side}`];
        const [el, wr, hand] = ['el', 'wr', 'hand'].map((n) => besideBelly(p, p[n + side], u));
        lunge[side] = Math.max(0, lunge[side] - dt * 5);
        const elbowZ = lean + reach(`el${side}`, u * ARM, sh, el, u * 0.7);
        const wristZ = Math.max(elbowZ + reach(`wr${side}`, u * FORE, el, wr, u * 0.7), clearOf(p, hand, lean, u));
        const a = v(sh, lean);
        const b = v(el, elbowZ);
        const c = v(wr, wristZ);
        const fist = v(hand, wristZ + u * 0.12 + lunge[side] * 0.4);
        // Swing the arm from how it was modelled, then the forearm from there.
        const { way: from, facing } = restArm[side];
        const arm = lay(`arm${side}`, a, b, u);
        arm.quaternion.copy(swing.setFromUnitVectors(from, way)).multiply(facing);
        upper.copy(way);
        const fore = lay(`fore${side}`, b, c, u);
        fore.quaternion.copy(swing.setFromUnitVectors(upper, way)).multiply(arm.quaternion);
        const mine = hands[side];
        mine.position.copy(fist);
        way.subVectors(fist, b).normalize();
        mine.quaternion.copy(swing.setFromUnitVectors(UP, way));
        const lit = near === side;
        mine.scale.setScalar(u * HAND * (1 + lunge[side] * 0.45 + (lit ? 0.22 : 0)));
        palms[side].emissiveIntensity = lit ? 0.3 : lunge[side] * 0.5;

        // The legs run by themselves.
        const s = side === 'L' ? -1 : 1;
        const step = stride + (side === 'L' ? 0 : Math.PI);
        const forward = player.airborne ? s * 0.55 : Math.cos(step) * 0.85 * pace;
        const lift = player.airborne ? 0.55 : Math.max(0, -Math.sin(step)) * 0.8 * pace;
        const apart = 0.4 + (1 - shape) * 0.06 - pace * 0.1;
        const hip = new THREE.Vector3(p.hips.x + s * u * HIP.x, p.hips.y + HIP.y * u, 0);
        const foot = new THREE.Vector3(p.hips.x + s * u * apart, u * (0.24 + lift) - bounce, forward * u);
        const knee = kneeOf(hip, foot, u * THIGH, u * SHIN);
        aim(lay(`thigh${side}`, hip, knee, u).quaternion, way);
        aim(lay(`shin${side}`, knee, foot, u).quaternion, way);
        const boot = boots[side];
        boot.position.set(foot.x, foot.y - u * 0.03, foot.z);
        boot.rotation.set(lift * 0.8, s * 0.12, 0, 'YXZ');
        boot.scale.setScalar(u);
      }
    },
  };
}
