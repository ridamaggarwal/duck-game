import * as THREE from 'three';
import { COLOR } from './models3d.js';

// What stands beside each road. A road is made of SECTIONS stretches, each LENGTH
// metres long and each with its own landmark, and then it starts again. Nothing out
// here is plain red, yellow or green near the road, because those colours carry the
// rules.
//
// A stretch runs from z = 0 (near) to z = -LENGTH (far) and gives:
//   parts   solid things, for bake()
//   loose   things that move in the wind: { parts, sway(x, y, z) in metres }
//   boards  painted signs facing you: { text, color, at, size }
//   people  [x, z, what they do, size]
//   birds   [x, z] where a flock sits
export const LENGTH = 36;
export const SECTIONS = 4;
export const WIDE = 9; // road and pavements

const ball = new THREE.SphereGeometry(1, 12, 9);
const dot = new THREE.SphereGeometry(1, 6, 5);
const box = new THREE.BoxGeometry(1, 1, 1);
const rod = new THREE.CylinderGeometry(1, 1, 1, 10);
const taper = new THREE.CylinderGeometry(0.72, 1, 1, 12);
const cone = new THREE.ConeGeometry(1, 1, 10);
const flag = new THREE.ShapeGeometry(new THREE.Shape([[-0.5, 0], [0.5, 0], [0, -1]].map(([x, y]) => new THREE.Vector2(x, y))));
const sail = new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [1, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))));

const PRETTY = ['#ff8fc8', '#cbb0ff', '#ffb27a', '#a9d9ff', '#ffffff'];
const CROSSWAYS = [0, 0, Math.PI / 2];

// Steady "random" numbers, so the scenery is the same every time.
export function dice(seed) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

const stretch = () => ({ parts: [], loose: [], boards: [], people: [], birds: [] });

// A few people along the far side of the pavements, well clear of the road. `free(x, z)` says where there's room.
function gather(out, r, groups, free = () => true) {
  for (let i = 0; i < groups; i += 2) { // every other spot stays empty
    const s = (i / 2) % 2 ? 1 : -1;
    const z = -((i + 0.2 + r() * 0.6) * LENGTH) / groups;
    const many = 1 + Math.floor(r() * 2);
    for (let k = 0; k < many; k += 1) {
      const at = [s * (3.7 + r() * 0.5), z - k * 0.75];
      if (free(...at)) out.people.push([...at, ['wave', 'cheer', 'clap'][Math.floor(r() * 3)], r() < 0.3 ? 0.68 : 0.95 + r() * 0.12]);
    }
  }
}

// A line that sags between the two sides of the road.
function hang(z, high, sag, half, count) {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / (count - 1)) * 2 - 1;
    return [t * half, high - (1 - t * t) * sag, z];
  });
}

function wire(parts, points, color = '#1f1b45', thick = 0.025) {
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    parts.push([box, color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]], [long, thick, thick], [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]]);
  }
}

function lightString(out, z, high = 5) {
  const points = hang(z, high, 0.9, 5, 15);
  wire(out.parts, points);
  points.forEach(([x, y], i) => out.parts.push([dot, ['#ffe6b8', '#ffc9e4', '#cfe9ff'][i % 3], [x, y - 0.1, z], 0.11]));
}

function bunting(out, z, high = 5) {
  const points = hang(z, high, 0.8, 5, 13);
  wire(out.parts, points, '#f3eaff', 0.02);
  out.loose.push({
    parts: points.slice(1, -1).map(([x, y], i) => [flag, PRETTY[i % 5], [x, y, z], [0.62, 0.62, 1]]),
    sway: (x, y) => Math.max(0, high - 0.8 * (1 - (x / 5) ** 2) - y) * 0.3,
  });
}

// A flag on a pole at [x, y, z], flying to one side.
function pennant(out, x, y, z, color, size = 0.8) {
  out.loose.push({ parts: [[flag, color, [x, y, z], [size * 0.55, size, 1], [0, 0, Math.PI / 2]]], sway: (px) => Math.abs(px - x) * 0.3 });
}

// A cart with a striped roof, on the left pavement.
function cart(out, z, body, stripe) {
  const x = -3.75;
  out.parts.push([box, body, [x, 0.62, z], [0.7, 0.55, 1.5]], [box, '#f3dcc4', [x, 0.93, z], [0.8, 0.07, 1.6]]);
  for (const dz of [-0.5, 0.5]) for (const dx of [-0.38, 0.38]) out.parts.push([rod, '#2b2140', [x + dx, 0.27, z + dz], [0.27, 0.06, 0.27], CROSSWAYS]);
  for (const dz of [-0.7, 0.7]) out.parts.push([rod, '#f3eaff', [x - 0.3, 1.5, z + dz], [0.03, 1.15, 0.03]]);
  for (let k = 0; k < 6; k += 1) out.parts.push([box, k % 2 ? '#ffffff' : stripe, [x, 2.12, z - 0.75 + k * 0.3], [1.05, 0.08, 0.3], [0, 0, 0.12]]);
}

// ---- City ----

const SHOP_LONG = 4.5;
const FRONT = WIDE / 2 + 0.6; // how far the shop fronts are from the middle of the road
const SIGN_COLORS = ['#8a3ffc', '#d63a96', '#2466c9', '#c2571a'];
const SHOPS = [
  'Chai', 'Sweets', 'Books', 'Tailor', 'Dosa', 'Mobiles', 'Sarees', 'Lassi', 'Kirana', 'Samosa', 'Radio', 'Bangles', 'Kulfi', 'Cycles', 'Toys', 'Pakora',
  'Biryani', 'Shoes', 'Optician', 'Jalebi', 'Watches', 'Paan', 'Music', 'Stationery', 'Vada Pav', 'Silks', 'Juice', 'Barber', 'Perfumes', 'Flowers', 'Paratha', 'Hardware',
  'Chaat', 'Jewels', 'Momos', 'Photos', 'Carpets', 'Bakery', 'Idli', 'Spices', 'Kites', 'Turbans', 'Pottery', 'Sports', 'Falooda', 'Lamps', 'Travels', 'Coffee',
  'Pav Bhaji', 'Dairy', 'Handloom', 'Bags', 'Chole', 'Gifts', 'Drums', 'Umbrellas',
];
const WALLS = [
  ['#4a3f8f', '#5b4aa8', '#37508f', '#6d4a94', '#3f3a78'], ['#7a4a86', '#8a5590', '#5f4a99', '#94587a', '#4f4488'],
  ['#35568f', '#4a6aa3', '#5a4aa0', '#3f7a9a', '#40407f'], ['#8a5a78', '#6a4a94', '#a0687a', '#544690', '#7a5299'],
];

// What is under an awning: an open counter, a glass window with a door, or a shutter.
function shopFront(parts, s, z, kind) {
  // A box on the shop front: how far out, how high, how far along, and its size.
  const on = (color, out, y, along, thick, high, long) => parts.push([box, color, [s * (FRONT - out), y, z + along], [thick, high, long]]);
  if (kind === 0) {
    on('#33204f', 0.02, 1.2, 0, 0.12, 1.8, 3.4);
    on('#ffd9a0', 0.09, 1.98, 0, 0.06, 0.12, 3.2);
    on('#6a4a8c', 0.1, 1.45, 0, 0.1, 0.07, 3.2);
    on('#c98a5a', 0.3, 0.5, 0, 0.5, 0.8, 3.2);
    on('#f3dcc4', 0.3, 0.93, 0, 0.58, 0.07, 3.3);
    for (let k = 0; k < 7; k += 1) {
      const along = (k - 3) * 0.43;
      parts.push([rod, PRETTY[k % 4], [s * (FRONT - 0.32), 1.1, z + along], [0.12, 0.28, 0.12]]);
      parts.push([rod, PRETTY[(k + 1) % 4], [s * (FRONT - 0.12), 1.6, z + along], [0.09, 0.22, 0.09]]);
    }
  } else if (kind === 1) {
    on('#5a3f7c', 0.02, 1.15, 0, 0.12, 1.9, 3.5);
    on('#bfe4ff', 0.08, 1.3, 0.62, 0.06, 1.2, 1.9);
    on('#ffffff', 0.12, 1.3, 0.62, 0.04, 1.2, 0.07);
    on('#8b5a7a', 0.1, 1, -1.15, 0.08, 1.9, 0.95);
    on('#bfe4ff', 0.15, 1.35, -1.15, 0.04, 0.8, 0.65);
    for (let k = 0; k < 3; k += 1) on(PRETTY[k], 0.13, 0.98, 0.05 + k * 0.58, 0.06, 0.5 - k * 0.07, 0.34);
  } else {
    on('#8f8bb5', 0.02, 1.15, 0, 0.1, 1.9, 3.4);
    for (let k = 0; k < 8; k += 1) on(k % 2 ? '#a9a5cc' : '#b9b5da', 0.08, 0.32 + k * 0.23, 0, 0.08, 0.13, 3.3);
    on('#5a5680', 0.13, 0.36, 0, 0.06, 0.08, 0.5);
  }
}

// A building with a shop in it. `slot` counts along the street from the near end.
function building(out, r, i, s, slot) {
  const z = -slot * SHOP_LONG;
  const mid = z - SHOP_LONG / 2;
  const [high, deep] = [5 + r() * 9, 5];
  const x = s * (FRONT + deep / 2);
  out.parts.push([box, WALLS[i][Math.floor(r() * 5)], [x, high / 2, mid], [deep, high, SHOP_LONG - 0.35]]);
  out.parts.push([box, '#cfc8f5', [x, high, mid], [deep + 0.2, 0.18, SHOP_LONG - 0.2]]);
  // Lit windows, facing the road and facing you.
  for (let y = 2.9; y < high - 0.8; y += 1.5) {
    for (const dz of [0.9, 2.1, 3.3]) if (r() < 0.7) out.parts.push([box, r() < 0.6 ? '#ffe2b8' : '#a9d9ff', [x - (s * deep) / 2, y, z - dz], [0.08, 0.85, 0.65]]);
    for (const dx of [-1.4, 0, 1.4]) if (r() < 0.6) out.parts.push([box, '#ffd9c2', [x + dx, y, z - 0.17], [0.75, 0.85, 0.08]]);
  }
  // Some have a balcony with washing on the line.
  if (r() < 0.3) {
    const bx = s * (FRONT - 0.4);
    out.parts.push([box, '#cfc8f5', [bx, 3.35, mid], [0.8, 0.1, 2.6]], [box, '#8a7fc0', [bx - s * 0.36, 3.65, mid], [0.06, 0.5, 2.6]]);
    out.loose.push({ parts: [0, 1, 2, 3].map((k) => [box, PRETTY[(k + slot) % 5], [bx - s * 0.42, 3.98, mid - 0.95 + k * 0.62], [0.03, 0.55, 0.42]]), sway: (_, y) => Math.max(0, 4.25 - y) * 0.22 });
  }
  out.parts.push([box, r() < 0.5 ? COLOR.band : '#8a5cff', [s * (FRONT - 0.4), 2.2, mid], [0.9, 0.14, SHOP_LONG - 0.9], [0, 0, s * 0.3]]);
  shopFront(out.parts, s, mid, Math.floor(r() * 3));
  const n = i * 14 + slot + (s > 0 ? 7 : 0);
  out.boards.push({ text: SHOPS[n % SHOPS.length], color: SIGN_COLORS[(n * 3 + i) % 4], at: [s * (FRONT - 0.65), 2.8, z - 0.35], size: [1.25, 0.39] });
}

function temple(out, z) {
  const x = -8;
  const [stone, trim] = ['#f0c4a0', '#ffe9d2'];
  for (let k = 0; k < 4; k += 1) out.parts.push([box, k % 2 ? trim : '#dba985', [x + 0.4 - k * 0.12, 0.12 + k * 0.18, z], [6 - k * 0.55, 0.2, 7.4 - k * 0.5]]);
  // The porch, open on every side, and the tower behind it.
  for (const dx of [2, 0.2]) for (const dz of [-2, -0.7, 0.7, 2]) out.parts.push([rod, trim, [x + dx, 1.75, z + dz], [0.14, 2, 0.14]]);
  out.parts.push([box, stone, [x + 1.1, 2.85, z], [2.9, 0.3, 5.4]], [box, trim, [x + 1.1, 3.05, z], [2.5, 0.14, 4.9]], [ball, stone, [x + 1.1, 3.05, z], [1, 0.75, 1.6]]);
  for (let k = 0; k < 8; k += 1) {
    const w = 3 * (1 - (k / 8) ** 1.7 * 0.75);
    out.parts.push([box, k % 2 ? trim : stone, [x - 1.6, 1.3 + k * 0.72, z], [w, 0.7, w]]);
    for (const dz of [-0.33, 0, 0.33]) out.parts.push([box, '#e08a5e', [x - 1.6 + w / 2, 1.3 + k * 0.72, z + dz * w], [0.1, 0.4, w * 0.16]]);
  }
  out.parts.push([ball, trim, [x - 1.6, 7.1, z], [0.6, 0.3, 0.6]], [ball, '#e8a24a', [x - 1.6, 7.5, z], [0.26, 0.32, 0.26]], [rod, '#8a5a3a', [x - 1.6, 8.1, z], [0.03, 1.3, 0.03]]);
  pennant(out, x - 1.6, 8.6, z, '#ff8a3d', 1.3);
  // Bells and a string of marigolds under the porch roof.
  for (let k = 0; k < 17; k += 1) out.parts.push([dot, k % 2 ? '#ff8a1f' : '#ffa94d', [x + 2.52, 2.62 - Math.abs(Math.sin((k / 16) * Math.PI * 4)) * 0.22, z - 2.4 + k * 0.3], 0.11]);
  for (const dz of [-1.35, 1.35]) out.parts.push([cone, '#d99a4a', [x + 2.2, 2.3, z + dz], [0.16, 0.3, 0.16]]);
}

function cinema(out, z) {
  // Set back from the street, so its big poster faces you as you run up.
  out.parts.push([box, '#d8b8e8', [9.5, 0.05, z + 1], [9.8, 0.1, 11]], [box, '#6a2f86', [9.1, 3.6, z - 5.7], [8, 7.2, 2.4]], [box, '#ffd0ec', [9.1, 7.2, z - 5.7], [8.2, 0.25, 2.6]]);
  out.parts.push([box, '#2b1b4d', [7.6, 3.1, z - 4.46], [4.5, 3.7, 0.1]]);
  for (let k = 0; k < 13; k += 1) for (const y of [1.18, 5.02]) out.parts.push([dot, k % 2 ? '#ffe6b8' : '#ffc9e4', [5.4 + k * 0.367, y, z - 4.35], 0.1]);
  for (let k = 0; k < 10; k += 1) for (const x of [5.4, 9.8]) out.parts.push([dot, k % 2 ? '#ffe6b8' : '#ffc9e4', [x, 1.35 + k * 0.385, z - 4.35], 0.1]);
  out.boards.push({ poster: true, at: [7.6, 3.1, z - 4.38], size: [4.1, 3.4] });
  out.boards.push({ text: 'Duck Talkies', color: '#d63a96', at: [FRONT - 0.95, 3.3, z - 4.6], size: [2.1, 0.66] });
}

function crossing(out, z) {
  for (const s of [-1, 1]) {
    out.parts.push([box, '#4c4a6b', [s * 24.5, 0, z], [40, 0.03, 7]]);
    for (let k = 0; k < 9; k += 1) out.parts.push([box, '#e9e6ff', [s * (6 + k * 2.4), 0.03, z], [1.1, 0.02, 0.12]]);
    for (const [dx, dz, high] of [[9.5, -6.5, 7], [16, -6.5, 10], [23, -6.5, 6], [31, -2, 12]]) {
      out.parts.push([box, WALLS[3][Math.floor(dx) % 5], [s * (dx + 3.6), high / 2, z + dz], [6.4, high, 5.5]]);
      for (let y = 1.6; y < high - 1; y += 1.7) for (const w of [-1.8, 0, 1.8]) out.parts.push([box, (w + y) % 2 > 1 ? '#ffe2b8' : '#a9d9ff', [s * (dx + 3.6) + w, y, z + dz + 2.78], [0.9, 0.9, 0.08]]);
    }
    // Leaning poles, with a tangle of wires between them.
    for (const dz of [-4, 4]) out.parts.push([rod, '#3a2f5c', [s * 3.75, 2.5, z + dz], [0.08, 5, 0.08], [0, 0, s * 0.03]], [box, '#3a2f5c', [s * 3.75, 4.6, z + dz], [1, 0.09, 0.09]], [rod, '#8f8bb5', [s * 4.05, 3.9, z + dz], [0.17, 0.5, 0.17]]);
  }
  for (const dz of [-4, 4]) for (const [high, sag] of [[4.65, 0.5], [4.6, 0.8], [4.85, 0.35], [4.5, 1.05]]) wire(out.parts, hang(z + dz, high, sag, 3.9, 11));
  // Zebra stripes, where people cross.
  for (const dz of [2.4]) for (let k = 0; k < 8; k += 1) out.parts.push([box, '#dcd9f2', [-2.1 + k * 0.6, 0.004, z + dz], [0.32, 0.004, 1.7]]);
}

function city(i) {
  const r = dice(5 + i * 101);
  const out = stretch();
  // Slots without a shop, left and right, because something else stands there.
  const gaps = { '-1': [[], [2, 3, 4], [], [3, 4]][i], 1: [[], [], [2, 3, 4], [3, 4]][i] };
  for (const s of [-1, 1]) {
    for (let slot = 0; slot < 8; slot += 1) if (!gaps[s].includes(slot)) building(out, r, i, s, slot);
    for (let k = 0; k < 3; k += 1) {
      const z = -6 - k * 12;
      if (i === 3 && k === 1) continue; // the crossing has its own poles
      out.parts.push([rod, '#1f1b45', [s * 3.5, 1.9, z], [0.05, 3.8, 0.05]], [box, '#1f1b45', [s * 3.15, 3.8, z], [0.8, 0.07, 0.07]], [ball, '#fff1dc', [s * 2.85, 3.68, z], [0.2, 0.12, 0.2]]);
    }
  }
  if (i === 0) {
    cart(out, -12, '#2466c9', '#8a3ffc'); // chai: a kettle and glasses
    const [x, z] = [-3.75, -12];
    out.parts.push([ball, '#c8cbe0', [x, 1.12, z + 0.3], [0.2, 0.17, 0.2]], [rod, '#c8cbe0', [x + 0.2, 1.17, z + 0.3], [0.03, 0.22, 0.03], [0, 0, -0.9]], [ball, '#2b2140', [x, 1.3, z + 0.3], 0.05]);
    for (let k = 0; k < 4; k += 1) out.parts.push([rod, '#c98a5a', [x + 0.12, 1.04, z - 0.55 + k * 0.15], [0.045, 0.14, 0.045]]);
    lightString(out, -9);
    bunting(out, -26);
  } else if (i === 1) {
    temple(out, -17.5);
    // A small square with a tree, so you can see the temple coming.
    out.parts.push([box, '#a99fd0', [-8, 0.02, -11.2], [7, 0.06, 4.6]], [rod, '#e9dcf5', [-7.6, 0.3, -11], [1.1, 0.5, 1.1]], [rod, '#6a4a5c', [-7.6, 1.5, -11], [0.2, 2.4, 0.2]]);
    for (const [dx, y, w] of [[0, 3.3, 1.25], [-0.8, 2.8, 0.9], [0.9, 2.9, 0.85]]) out.parts.push([ball, '#3f7f7a', [-7.6 + dx, y, -11], w]);
    for (let k = 0; k < 14; k += 1) out.parts.push([dot, PRETTY[k % 3], [-7.6 + Math.cos(k * 2.4) * (0.6 + (k % 4) * 0.25), 3.1 + Math.sin(k * 1.7) * 0.8, -11 + 1.05 - (k % 3) * 0.12], 0.13]);
    lightString(out, -30);
  } else if (i === 2) {
    cinema(out, -15.5);
    cart(out, -25, '#b0509a', '#2466c9'); // fruit
    for (let k = 0; k < 14; k += 1) out.parts.push([dot, ['#ff9f5a', '#c48ae0', '#ffb8d8'][Math.floor(k / 5)], [-3.92 + (k % 2) * 0.24, 1.03 + (k % 3) * 0.04, -25.6 + k * 0.09], 0.11]);
    bunting(out, -9);
    lightString(out, -29);
  } else {
    crossing(out, -18);
    bunting(out, -32);
  }
  const busy = (x, z) => x < -3 && ((i === 0 && Math.abs(z + 12) < 1.6) || (i === 2 && Math.abs(z + 25) < 1.6));
  gather(out, r, 7, (x, z) => !busy(x, z));
  if (i % 2) out.birds.push([i > 1 ? 4 : -4, [-29, -21, -8, -13][i]]);
  return out;
}

// ---- Park ----

const LEAVES = ['#4d9b66', '#6aae5c', '#3f8a68', '#83b765'];

function tree(parts, x, z, size, look) {
  const leaves = LEAVES[look % 4];
  parts.push([rod, '#7a5a48', [x, size * 0.9, z], [0.16 * size, size * 1.8, 0.16 * size]]);
  if (look % 3 === 0) for (const [y, w] of [[1.9, 1.35], [2.9, 1.05], [3.8, 0.7]]) parts.push([cone, leaves, [x, y * size, z], [w * size, 1.5 * size, w * size]]);
  else {
    for (const [dx, y, w] of [[0, 2.8, 1.25], [-0.7, 2.3, 0.9], [0.75, 2.35, 0.85]]) parts.push([ball, leaves, [x + dx * size, y * size, z], w * size]);
    // Some are in blossom.
    if (look % 3 === 1) for (let k = 0; k < 16; k += 1) parts.push([dot, k % 3 ? '#ffb3dc' : '#ffffff', [x + Math.cos(k * 2.4) * size * (0.4 + (k % 4) * 0.22), size * (2.7 + Math.sin(k * 1.9) * 0.8), z + size * (1.05 - (k % 4) * 0.12)], 0.14 * size]);
  }
}

function banyan(parts, x, z) {
  parts.push([rod, '#efe3d0', [x, 0.25, z], [2, 0.5, 2]], [rod, '#d8c4a8', [x, 0.52, z], [2.1, 0.08, 2.1]]);
  for (const [dx, dz, w] of [[0, 0, 0.5], [0.45, 0.2, 0.3], [-0.45, 0.15, 0.32], [0.1, -0.4, 0.3]]) parts.push([taper, '#8a6a55', [x + dx, 2, z + dz], [w, 3.2, w], [0, 0, dx * -0.3]]);
  for (const [dx, y, dz, w] of [[0, 4.5, 0, 2.1], [2, 4, 0.4, 1.6], [-2, 4.1, 0.2, 1.7], [0.9, 4.1, 1.6, 1.5], [-0.9, 4.2, -1.4, 1.6]]) parts.push([ball, dx > 1 ? LEAVES[1] : LEAVES[0], [x + dx, y, z + dz], [w, w * 0.62, w]]);
  for (let k = 0; k < 14; k += 1) {
    const long = 1.3 + (k % 4) * 0.4;
    parts.push([rod, '#a5846b', [x + Math.cos(k * 1.35) * (1.4 + (k % 3) * 0.6), 3.7 - long / 2, z + Math.sin(k * 1.35) * 1.3], [0.025, long, 0.025]]);
  }
}

function bandstand(parts, x, z) {
  const [cream, rose] = ['#fff3e2', '#f0a8c0'];
  parts.push([rod, '#e8d5bd', [x, 0.2, z], [2.6, 0.4, 2.6]], [rod, cream, [x, 0.45, z], [2.4, 0.12, 2.4]]);
  for (let k = 0; k < 8; k += 1) parts.push([rod, cream, [x + Math.cos((k / 8) * Math.PI * 2 + 0.4) * 2.05, 1.6, z + Math.sin((k / 8) * Math.PI * 2 + 0.4) * 2.05], [0.1, 2.3, 0.1]]);
  parts.push([rod, cream, [x, 2.85, z], [2.5, 0.22, 2.5]], [ball, rose, [x, 2.95, z], [1.95, 1.5, 1.95]], [rod, '#ffffff', [x, 4.5, z], [0.3, 0.14, 0.3]], [ball, '#e8a24a', [x, 4.75, z], [0.16, 0.28, 0.16]]);
  // The band: drums and a harmonium.
  for (const [dx, c] of [[-0.8, '#b0509a'], [0, '#2f7de0'], [0.8, '#c2571a']]) parts.push([rod, c, [x + dx, 0.85, z + 0.7], [0.3, 0.6, 0.3]], [rod, cream, [x + dx, 1.17, z + 0.7], [0.31, 0.05, 0.31]]);
}

function lake(parts, x, z) {
  parts.push([rod, '#e6d8b0', [x, 0, z], [6.8, 0.03, 11]], [rod, '#58b4e6', [x, 0.03, z], [6.2, 0.03, 10.3]], [rod, '#8bd0f2', [x - 1, 0.05, z + 1], [3.6, 0.02, 6]]);
  // A humped bridge across it.
  for (let k = -8; k <= 8; k += 1) {
    const y = 0.35 + Math.cos((k / 8) * 1.45) * 1.15;
    parts.push([box, k % 2 ? '#d79a6a' : '#c78757', [x + k * 0.78, y, z - 1], [0.76, 0.12, 1.7]]);
    if (k % 2 === 0) for (const dz of [-0.8, 0.8]) parts.push([rod, '#fff3e2', [x + k * 0.78, y + 0.4, z - 1 + dz], [0.05, 0.8, 0.05]]);
    if (k < 8) for (const dz of [-0.8, 0.8]) parts.push([box, '#fff3e2', [x + (k + 0.5) * 0.78, 0.35 + Math.cos(((k + 0.5) / 8) * 1.45) * 1.15 + 0.78, z - 1 + dz], [0.8, 0.08, 0.08], [0, 0, -Math.sin(((k + 0.5) / 8) * 1.45) * 0.27]]);
  }
  // Real ducks, at last.
  for (const [dx, dz, w] of [[-3.6, 5, 1], [-2.9, 4.2, 0.6], [-2.6, 5.3, 0.6], [-4, 2.4, 1]]) {
    parts.push([ball, '#ffffff', [x + dx, 0.2, z + dz], [0.26 * w, 0.19 * w, 0.42 * w]], [ball, '#ffffff', [x + dx, 0.2 + 0.32 * w, z + dz + 0.3 * w], 0.16 * w], [cone, '#ff9a3d', [x + dx, 0.2 + 0.3 * w, z + dz + 0.5 * w], [0.07 * w, 0.2 * w, 0.07 * w], [Math.PI / 2, 0, 0]]);
  }
}

function playground(out, x, z) {
  const { parts } = out;
  parts.push([box, '#e9cfa0', [x, 0.02, z], [7, 0.05, 9]]);
  // Swings: the seats move.
  for (const dz of [-1.6, 1.6]) for (const lean of [-0.28, 0.28]) parts.push([rod, '#8a5cff', [x - 1.2 + lean * 1.6, 1.25, z + 1.5 + dz], [0.06, 2.6, 0.06], [0, 0, lean]]);
  parts.push([rod, '#8a5cff', [x - 1.2, 2.5, z + 1.5], [0.06, 3.4, 0.06], [Math.PI / 2, 0, 0]]);
  out.loose.push({
    parts: [-0.8, 0.8].flatMap((dz) => [[box, COLOR.band, [x - 1.2, 0.6, z + 1.5 + dz], [0.35, 0.07, 0.6]], ...[-0.27, 0.27].map((e) => [box, '#4c4580', [x - 1.2, 1.55, z + 1.5 + dz + e], [0.03, 1.9, 0.03]])]),
    sway: (_, y) => (2.5 - y) * 0.4,
  });
  // A slide.
  parts.push([box, '#3f8fd0', [x + 0.4, 1, z - 2.4], [0.8, 0.09, 3.2], [-0.62, 0, 0]], [box, '#ff9f5a', [x + 0.4, 1.95, z - 4.1], [0.9, 0.12, 0.9]]);
  for (const dx of [0, 0.8]) for (const dz of [-3.75, -4.45]) parts.push([rod, '#ff9f5a', [x + dx, 1.3, z + dz], [0.05, 2.6, 0.05]]);
}

function yoga(parts, r) {
  for (let k = 0; k < 7; k += 1) {
    const [x, z] = [-6.4 - (k % 3) * 1.6, -9 - Math.floor(k / 3) * 2.8];
    const cloth = ['#8a5cff', '#ff7fc0', '#3f8fd0', '#ff9f5a', '#ffffff'][Math.floor(r() * 5)];
    parts.push([box, ['#b79cf0', '#8fc4ee', '#f5b3d6'][k % 3], [x, 0.05, z], [0.75, 0.04, 1.7]]);
    // On one leg, hands together overhead.
    parts.push([rod, '#f3eaff', [x, 0.45, z], [0.08, 0.8, 0.08]], [rod, '#f3eaff', [x + 0.16, 0.66, z], [0.07, 0.45, 0.07], [0, 0, 1]], [taper, cloth, [x, 1.12, z], [0.2, 0.6, 0.15]], [ball, '#a3673f', [x, 1.58, z], [0.13, 0.16, 0.13]], [ball, '#1c1a38', [x, 1.66, z - 0.02], [0.14, 0.12, 0.14]]);
    for (const s of [-1, 1]) parts.push([rod, '#a3673f', [x + s * 0.12, 1.75, z], [0.045, 0.75, 0.045], [0, 0, s * 0.28]]);
  }
}

function park(i) {
  const r = dice(11 + i * 101);
  const out = stretch();
  const { parts } = out;
  // Keep trees out of what each landmark needs: [side, from, to].
  const clear = [[[-1, -4, -18]], [[1, -5, -32], [-1, -13, -27]], [[-1, -11, -24]], [[1, -7, -23], [-1, -18, -30]]][i];
  const taken = (s, z) => clear.some(([side, from, to]) => side === s && z < from && z > to);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 13; k += 1) {
      const z = -(k + r() * 0.6) * (LENGTH / 13);
      const x = s * (6 + (k % 3) * 2.8 + r());
      if (taken(s, z)) tree(parts, s * (15 + r() * 6), z, 1.1 + r() * 0.5, k + i); // further back instead
      else tree(parts, x, z, 0.85 + r() * 0.5, k + i + (s > 0 ? 2 : 0));
    }
    // Flower beds along the path, and benches.
    for (let k = 0; k < 4; k += 1) {
      const z = -3.5 - k * 9;
      parts.push([box, '#9a7358', [s * 4.85, 0.1, z], [0.8, 0.2, 5]]);
      parts.push([box, LEAVES[k % 2], [s * 4.85, 0.24, z], [0.7, 0.16, 4.9]]);
      for (let f = 0; f < 44; f += 1) parts.push([dot, PRETTY[(Math.floor(f / 9) + k + i) % 5], [s * (4.55 + r() * 0.6), 0.34 + r() * 0.12, z - 2.35 + r() * 0.12 + f * 0.105], 0.06 + r() * 0.05]);
    }
    for (const z of [-8, -26]) parts.push([box, '#b3835c', [s * 3.95, 0.46, z], [0.5, 0.08, 1.7]], [box, '#b3835c', [s * 4.2, 0.8, z], [0.08, 0.5, 1.7]], [box, '#3b3f55', [s * 3.95, 0.22, z], [0.42, 0.42, 0.1]]);
  }
  if (i === 0) yoga(parts, r);
  else if (i === 1) {
    lake(parts, 13, -18);
    banyan(parts, -8.6, -20);
  } else if (i === 2) {
    bandstand(parts, -8.2, -17.5);
    bunting(out, -8, 4.6);
    bunting(out, -26, 4.6);
    for (const z of [-8, -26]) for (const s of [-1, 1]) parts.push([rod, '#fff3e2', [s * 5, 2.3, z], [0.07, 4.6, 0.07]]);
  } else {
    playground(out, 8.6, -14.5);
    // A game of cricket.
    for (const dx of [-0.14, 0, 0.14]) parts.push([rod, '#f3dcc4', [-7.4 + dx, 0.4, -24], [0.03, 0.8, 0.03]]);
    parts.push([box, '#cdb58a', [-7.4, 0.02, -22], [1.6, 0.05, 7]]);
    out.people.push([-7.9, -23.4, 'wave', 0.72], [-7.3, -19, 'cheer', 0.72], [-9.3, -21, 'clap', 0.7], [-6, -22, 'cheer', 0.7]);
  }
  gather(out, r, 5, (_, z) => Math.abs(z + 8) > 1.4 && Math.abs(z + 26) > 1.4);
  if (i % 2) out.birds.push([i > 1 ? 4 : -4, [-18, -14, -20, -30][i]]);
  return out;
}

// ---- Beach ----

function palm(out, x, z, s, high) {
  const lean = s * -0.09;
  const top = x - lean * high;
  out.parts.push([rod, '#a87a5a', [x - lean * high * 0.5, high / 2, z], [0.13, high, 0.13], [0, 0, lean]]);
  for (let k = 0; k < 3; k += 1) out.parts.push([dot, '#b5703c', [top + Math.cos(k * 2.1) * 0.2, high - 0.28, z + Math.sin(k * 2.1) * 0.2], 0.17]);
  const leaves = [];
  for (let k = 0; k < 7; k += 1) {
    const a = (k / 7) * Math.PI * 2;
    leaves.push([ball, k % 2 ? '#2f8f78' : '#3fa585', [top + Math.cos(a) * 0.95, high - 0.12, z + Math.sin(a) * 0.95], [1.05, 0.09, 0.26], [0, -a, -0.32]]);
  }
  out.loose.push({ parts: leaves, sway: (px, _, pz) => Math.hypot(px - top, pz - z) * 0.09 });
}

function lighthouse(parts, x, z) {
  parts.push([rod, '#c9b7a0', [x, 0.4, z], [2, 0.8, 2]]);
  for (let k = 0; k < 6; k += 1) parts.push([taper, k % 2 ? '#3f6fd0' : '#ffffff', [x, 1.35 + k * 1.05, z], [1.3 - k * 0.11, 1.06, 1.3 - k * 0.11]]);
  parts.push([rod, '#2b2750', [x, 7.2, z], [1, 0.14, 1]], [rod, '#ffe9b8', [x, 7.7, z], [0.5, 0.9, 0.5]], [cone, '#8a5cff', [x, 8.5, z], [0.8, 0.8, 0.8]]);
  parts.push([box, '#5a3f7c', [x - 1.15, 1.5, z + 0.35], [0.3, 1.5, 0.7]], [box, '#ffffff', [x + 2.8, 1, z - 0.5], [2.6, 2, 2.6]], [cone, '#8a5cff', [x + 2.8, 2.5, z - 0.5], [2.3, 1.1, 2.3], [0, Math.PI / 4, 0]]);
}

function pier(out, z) {
  for (let k = 0; k < 26; k += 1) out.parts.push([box, k % 2 ? '#b98a68' : '#a97a5a', [-8.6 - k, 0.95, z], [0.96, 0.12, 2.2]]);
  for (let k = 0; k < 7; k += 1) for (const dz of [-0.95, 0.95]) out.parts.push([rod, '#8a6248', [-9 - k * 4, 0.9, z + dz], [0.1, 2, 0.1]]);
  out.parts.push([box, '#b98a68', [-7.7, 0.5, z], [1.5, 0.12, 2.2], [0, 0, -0.62]], [box, '#fff3e0', [-31, 2, z], [3, 2, 2]], [cone, '#8a5cff', [-31, 3.6, z], [2.5, 1.2, 2.5], [0, Math.PI / 4, 0]]);
  for (const x of [-10, -17, -24]) {
    out.parts.push([rod, '#ffffff', [x, 2.6, z - 0.95], [0.05, 3.2, 0.05]]);
    pennant(out, x, 3.95, z - 0.95, x === -17 ? '#ffb27a' : COLOR.band, 1.2);
  }
}

// A painted fishing boat pulled up on the sand, its bow towards the road.
function boat(out, x, z, turn, hull, stripe) {
  const at = (dx, dy, dz) => [x + dx * Math.cos(turn) + dz * Math.sin(turn), dy, z - dx * Math.sin(turn) + dz * Math.cos(turn)];
  out.parts.push([ball, hull, at(0, 0.5, 0), [0.8, 0.52, 2.3], [0, turn, 0]], [ball, stripe, at(0, 0.66, 0), [0.84, 0.2, 2.38], [0, turn, 0]], [ball, '#6b4a3a', at(0, 0.86, 0), [0.66, 0.2, 2.05], [0, turn, 0]]);
  for (const dz of [-0.9, 0, 0.9]) out.parts.push([box, '#e8c8a0', at(0, 1.05, dz), [1.25, 0.07, 0.3], [0, turn, 0]]);
  out.parts.push([rod, '#f3dcc4', at(0, 2, 0.4), [0.05, 2.4, 0.05]]);
  const [mx, , mz] = at(0, 0, 0.4);
  pennant(out, mx, 3, mz, stripe, 0.9);
}

function beach(i) {
  const r = dice(23 + i * 101);
  const out = stretch();
  const { parts } = out;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k += 1) {
      const z = -3 - k * 9 - r() * 3;
      if (i === 1 && s < 0 && Math.abs(z + 20) < 3) continue; // the pier
      palm(out, s * (5 + r() * 1.5), z, s, 4.2 + r() * 1.4);
    }
  }
  // Parasols and loungers, where there is room for them.
  const spots = [[[7.6, -6], [8.8, -17], [7.3, -29], [-7.8, -25]], [[7.4, -9], [8.8, -21], [-7.6, -8], [-7.9, -31]], [[-7.7, -10], [-8, -20], [8, -33]], [[7.4, -8], [8.6, -19], [7.6, -30]]][i];
  spots.forEach(([x, z], k) => {
    parts.push([rod, '#ffffff', [x, 1.1, z], [0.05, 2.2, 0.05]], [cone, [COLOR.band, '#8a5cff', '#3f8fd0', '#ff9f5a'][(k + i) % 4], [x, 2.25, z], [1.4, 0.6, 1.4]], [dot, '#ffffff', [x, 2.6, z], 0.1]);
    parts.push([box, '#fff3e0', [x + 0.8, 0.25, z], [0.7, 0.12, 1.3]], [box, '#fff3e0', [x + 0.8, 0.5, z - 0.85], [0.7, 0.12, 0.8], [0.7, 0, 0]], [ball, PRETTY[k % 4], [x - 0.7, 0.3, z + 0.8], 0.3]);
  });
  // Sails out at sea.
  for (const [x, z, c] of [[-26 - i * 3, -9, '#ffffff'], [-41 + i * 4, -26, '#ffd6ea']]) parts.push([ball, '#6a4a8c', [x, 0.25, z], [0.7, 0.4, 1.8]], [rod, '#f3dcc4', [x, 1.9, z], [0.05, 3.4, 0.05]], [sail, c, [x + 0.08, 0.8, z], [1.8, 2.7, 1]], [sail, '#ffb27a', [x - 0.08, 0.8, z], [-1.1, 2.1, 1]]);
  if (i === 0) {
    cart(out, -14, '#3f6fd0', '#ff8f5a'); // coconuts
    for (let k = 0; k < 12; k += 1) parts.push([ball, k % 3 ? '#d98a4a' : '#e8a060', [-3.92 + (k % 2) * 0.3, 1.1 + (k % 4 === 3 ? 0.2 : 0), -14.6 + k * 0.105], [0.15, 0.17, 0.15]]);
    out.boards.push({ text: 'Nariyal Pani', color: '#2466c9', at: [-3.7, 2.5, -13.1], size: [1.7, 0.53] });
    parts.push([box, '#f5e4ff', [12, 1.2, -12], [3.4, 2.4, 3]], [cone, '#7a5ac8', [12, 3, -12], [2.9, 1.3, 2.9], [0, Math.PI / 4, 0]]);
    // A sandcastle.
    for (const [dx, dz, h] of [[0, 0, 0.9], [-0.6, 0.4, 0.6], [0.6, 0.4, 0.6], [0, 0.7, 0.45]]) parts.push([rod, '#e0b27a', [6.6 + dx, h / 2, -23 + dz], [0.28, h, 0.28]], [cone, '#c98f5a', [6.6 + dx, h + 0.14, -23 + dz], [0.32, 0.3, 0.32]]);
    out.people.push([7.7, -22.6, 'cheer', 0.66], [5.6, -22.4, 'wave', 0.66]);
  } else if (i === 1) pier(out, -20);
  else if (i === 2) {
    lighthouse(parts, 9.6, -19);
    cart(out, -27, '#8a4a9a', '#ffffff'); // roasted corn over coals
    parts.push([box, '#2b2140', [-3.75, 1.02, -27], [0.5, 0.12, 0.9]]);
    for (let k = 0; k < 6; k += 1) parts.push([rod, k % 2 ? '#ffdf9a' : '#e8b870', [-3.75, 1.13, -27.35 + k * 0.14], [0.05, 0.42, 0.05], CROSSWAYS]);
    out.boards.push({ text: 'Bhutta', color: '#c2571a', at: [-3.7, 2.5, -26.1], size: [1.4, 0.44] });
  } else {
    boat(out, -7.4, -9, 0.9, '#3f6fd0', '#ffb27a');
    boat(out, -8, -17, 0.6, '#d85a9a', '#ffffff');
    boat(out, -7.3, -26, 1.1, '#7a4fd0', '#a9d9ff');
    for (const z of [-13, -21.5]) for (let k = 0; k < 7; k += 1) parts.push([dot, '#ffb27a', [-6.9 + Math.cos(k * 0.9) * 0.6, 0.12, z + Math.sin(k * 0.9) * 0.6], 0.12]);
  }
  const busy = (x, z) => x < -3 && ((i === 0 && Math.abs(z + 14) < 1.6) || (i === 2 && Math.abs(z + 27) < 1.6));
  gather(out, r, 5, (x, z) => !busy(x, z));
  if (i % 2) out.birds.push([i > 1 ? 4 : -4, [-24, -12, -16, -29][i]]);
  return out;
}

export const MAKERS = { city, park, beach };
