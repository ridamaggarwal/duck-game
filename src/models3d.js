import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOSE, knocked } from './stumble.js';

// Everything solid in the 3D view: glossy vinyl toys with an ink outline. Three
// colours carry the rules: yellow is for smashing, green is for taking and red
// is for avoiding. Light blue means you're clear.
export const COLOR = {
  smash: '#ffc928', smashEdge: '#fff0a8', take: '#2fd35c', takeEdge: '#c4ffd0',
  danger: '#e8322a', dangerDark: '#7d1220', dangerEdge: '#ff9a8c',
  suit: '#2f7de0', suitEdge: '#8be4ff', skin: '#b97a58', hair: '#1c1a38', ink: '#0b0d22',
  band: '#ff4fb0', safe: '#7fe6ff', unlit: '#4c4580', white: '#ffffff',
};
export const ROAD = 2.4; // half the road's width, in metres
export const BAR_HEIGHT = 1.42; // the lower edge of the bar you duck under
// Far things are drawn bigger, so you can read them from across a room, and
// shrink to their true size before they reach you. Only the picture changes: the
// rules never see this. `z` is where a thing is, in metres, negative up the road.
export const grown = (z) => Math.min(3.1, 1 + 0.07 * Math.max(0, -z - 3));
// Lanes are 1.5 m wide, so what blocks one may hardly get wider, only taller.
export const grownBlock = (z) => [Math.min(1.24, grown(z)), 1 + (grown(z) - 1) * 0.65];
export const grownCow = (z) => Math.min(1.45, 1 + (grown(z) - 1) * 0.35);
// Lifts big food so it stays off the road.
export const liftOf = (size) => (size - 1) * 0.2;
const UP = new THREE.Vector3(0, 1, 0);
const FLAT = [Math.PI / 2, 0, 0];

const ball = new THREE.SphereGeometry(1, 24, 16);
const rod = new THREE.CylinderGeometry(1, 1, 1, 22);
const cone = new THREE.ConeGeometry(1, 1, 16);
const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.06);

// ---- Making parts ----

// Join coloured shapes into one, so a whole burger costs as much to draw as a ball.
// Each part is [shape, colour, position, scale, rotation].
export function bake(parts) {
  const place = new THREE.Object3D();
  const tint = new THREE.Color();
  // Shapes that share their corners between faces are several times quicker to draw.
  const shared = parts.every(([shape]) => shape.index);
  return mergeGeometries(parts.map(([shape, color, position = [0, 0, 0], scale = 1, rotation = [0, 0, 0]]) => {
    const g = shape.index && !shared ? shape.toNonIndexed() : shape.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    place.position.set(...position);
    if (Array.isArray(scale)) place.scale.set(...scale);
    else place.scale.setScalar(scale);
    place.rotation.set(...rotation);
    place.updateMatrix();
    g.applyMatrix4(place.matrix);
    tint.set(color);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) tint.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }));
}

function outlineShape(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return shape;
}

function solid(shape, depth, bevel) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

// The outline is the same shape again, inside out and slightly fatter. It
// thickens a little with distance so far things still stand out.
export function inkMaterial(color = COLOR.ink, thick = 0.014, options = {}) {
  const width = { value: thick };
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false, ...options });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.inkWidth = width;
    shader.vertexShader = `uniform float inkWidth;\n${shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_SKINNING
        vec3 outwards = normalMatrix * objectNormal;
      #else
        vec3 outwards = normalMatrix * normal;
      #endif
      mvPosition.xyz += normalize(outwards) * inkWidth * clamp(-mvPosition.z * 0.28, 1.0, 2.2);
      gl_Position = projectionMatrix * mvPosition;`)}`;
  };
  material.inkWidth = width;
  return material;
}

export function vinyl(options = {}) {
  return new THREE.MeshPhongMaterial({
    vertexColors: true, fog: false, shininess: 55, specular: '#4a4a55', ...options,
  });
}

function toy(geometry, skin, ink, parent, order = 0) {
  const mesh = new THREE.Mesh(geometry, skin);
  mesh.castShadow = true;
  mesh.renderOrder = order;
  if (ink) {
    const line = new THREE.Mesh(geometry, ink);
    line.renderOrder = order;
    mesh.add(line);
  }
  parent.add(mesh);
  return mesh;
}

// ---- Shapes ----

const heartShape = new THREE.Shape();
heartShape.moveTo(0, -0.45);
heartShape.bezierCurveTo(-0.62, -0.02, -0.6, 0.45, -0.27, 0.45);
heartShape.bezierCurveTo(-0.1, 0.45, 0, 0.32, 0, 0.22);
heartShape.bezierCurveTo(0, 0.32, 0.1, 0.45, 0.27, 0.45);
heartShape.bezierCurveTo(0.6, 0.45, 0.62, -0.02, 0, -0.45);
const heart = solid(heartShape, 0.12, 0.05);
const arrowDown = solid(outlineShape([
  [0, -0.6], [0.6, 0], [0.24, 0], [0.24, 0.6], [-0.24, 0.6], [-0.24, 0], [-0.6, 0],
]), 0.1, 0.03);
const tickShape = solid(outlineShape([
  [-0.5, 0.02], [-0.32, 0.2], [-0.1, -0.03], [0.4, 0.5], [0.58, 0.32], [-0.1, -0.4],
]), 0.12, 0.04);
const arrowUp = arrowDown.clone().rotateZ(Math.PI);
const starShape = solid(outlineShape(Array.from({ length: 10 }, (_, i) => {
  const [turn, far] = [(i / 10) * Math.PI * 2 + Math.PI / 2, i % 2 ? 0.42 : 1];
  return [Math.cos(turn) * far, Math.sin(turn) * far];
})), 0.2, 0.05);

// ---- Food, about 1 unit in radius ----

const bun = '#d98a3d';
const leaf = '#3fae4a';
const sprinkles = [];
for (let i = 0; i < 12; i += 1) {
  const a = (i / 12) * Math.PI * 2;
  sprinkles.push([box, ['#ffffff', COLOR.suitEdge, '#8a5cff'][i % 3], [Math.cos(a) * 0.62, Math.sin(a) * 0.62 + (i % 2) * 0.05, 0.34], [0.17, 0.06, 0.06], [0, 0, a * 2.3]]);
}
const seeds = [];
for (let i = 0; i < 9; i += 1) seeds.push([ball, '#ffe9bd', [Math.sin(i * 2.4) * 0.17 * Math.sqrt(i), 0.72 - i * 0.035, Math.cos(i * 2.4) * 0.17 * Math.sqrt(i) + 0.25], [0.07, 0.04, 0.045]]);
const chips = [];
for (let i = 0; i < 11; i += 1) chips.push([box, i % 2 ? '#ffd766' : '#f3bb3d', [-0.5 + (i % 6) * 0.2, 0.42 + ((i * 7) % 5) * 0.09, i < 6 ? 0.12 : -0.12], [0.15, 0.95, 0.15], [0, 0, (2.5 - (i % 6)) * 0.07]]);
const cherry = (x, y, r) => [rod, '#c2452f', [x, y, 0.17], [r, 0.08, r], FLAT];
const floret = (x, y, z, r) => [ball, '#2f9440', [x, y, z], [r, r * 0.88, r]];
const grapes = [];
for (let row = 0; row < 4; row += 1) for (let i = 0; i <= 3 - row; i += 1) grapes.push([ball, i % 2 ? '#8d4fd0' : '#7a3cbc', [(i - (3 - row) / 2) * 0.44, 0.36 - row * 0.38, (row % 2) * 0.12], 0.29]);
const pear = new THREE.LatheGeometry([[0, -0.95], [0.5, -0.86], [0.74, -0.5], [0.7, -0.1], [0.45, 0.4], [0.34, 0.72], [0.18, 0.92], [0, 0.96]].map(([x, y]) => new THREE.Vector2(x, y)), 26);
const appleParts = (skin) => [
  [ball, skin, [-0.2, -0.05, 0], [0.7, 0.8, 0.76]], [ball, skin, [0.2, -0.05, 0], [0.7, 0.8, 0.76]],
  [rod, '#6b4226', [0.03, 0.85, 0], [0.06, 0.4, 0.06], [0, 0, -0.2]],
  [ball, leaf, [0.34, 0.92, 0], [0.32, 0.1, 0.17], [0, 0, 0.45]],
  [ball, '#ffffff', [-0.42, 0.28, 0.56], [0.12, 0.19, 0.06], [0, 0, -0.4]],
];

const shieldShape = new THREE.Shape();
shieldShape.moveTo(0, 0.95);
shieldShape.lineTo(0.8, 0.65);
shieldShape.lineTo(0.8, 0);
shieldShape.bezierCurveTo(0.8, -0.55, 0.35, -0.85, 0, -1);
shieldShape.bezierCurveTo(-0.35, -0.85, -0.8, -0.55, -0.8, 0);
shieldShape.lineTo(-0.8, 0.65);
const shieldBody = solid(shieldShape, 0.22, 0.07);

const FOOD = {
  magnet: [
    [new THREE.TorusGeometry(0.58, 0.25, 14, 26, Math.PI), '#8a5cff', [0, 0.15, 0]],
    ...[-0.58, 0.58].flatMap((x) => [[rod, '#8a5cff', [x, -0.12, 0], [0.25, 0.55, 0.25]], [rod, COLOR.white, [x, -0.6, 0], [0.26, 0.42, 0.26]]]),
  ],
  shield: [[shieldBody, COLOR.suit], [shieldBody, COLOR.suitEdge, [0, 0.01, 0.1], [0.72, 0.72, 0.9]], [heart, COLOR.white, [0, 0, 0.28], 0.75]],
  burger: [
    [rod, bun, [0, -0.62, 0], [0.86, 0.28, 0.86]], [ball, bun, [0, -0.74, 0], [0.82, 0.18, 0.82]],
    [rod, '#5a2d1a', [0, -0.34, 0], [0.96, 0.3, 0.96]], [box, '#ffb52e', [0, -0.14, 0], [1.46, 0.08, 1.46], [0, 0.5, 0]],
    [rod, '#7ccb4b', [0, -0.05, 0], [1.02, 0.1, 1.02]], [ball, bun, [0, 0.04, 0], [0.94, 0.74, 0.94]], ...seeds,
  ],
  fries: [
    ...chips, [new THREE.CylinderGeometry(0.72, 0.5, 1.1, 4, 1).rotateY(Math.PI / 4), COLOR.band, [0, -0.35, 0], [1, 1, 0.62]],
    [rod, '#ffffff', [0, -0.35, 0.34], [0.27, 0.06, 0.27], [Math.PI / 2 - 0.12, 0, 0]],
  ],
  donut: [
    [new THREE.TorusGeometry(0.62, 0.36, 14, 30), '#cf9350'], [new THREE.TorusGeometry(0.62, 0.335, 14, 30), COLOR.band, [0, 0, 0.09]], ...sprinkles,
  ],
  pizza: [
    [solid(outlineShape([[-0.8, 0.62], [0.8, 0.62], [0, -0.98]]), 0.16, 0.05), '#ffbf45'],
    [new THREE.CapsuleGeometry(0.17, 1.55, 6, 12), '#c9843c', [0, 0.72, 0.03], 1, [0, 0, Math.PI / 2]],
    cherry(-0.34, 0.32, 0.2), cherry(0.32, 0.26, 0.19), cherry(0, -0.26, 0.17),
  ],
  soda: [
    [new THREE.CylinderGeometry(0.6, 0.44, 1.45, 24), COLOR.suit, [0, -0.2, 0]], [new THREE.CylinderGeometry(0.575, 0.505, 0.5, 24), '#ffffff', [0, -0.2, 0], [1.02, 1, 1.02]],
    [rod, '#ffffff', [0, 0.56, 0], [0.66, 0.13, 0.66]], [rod, COLOR.band, [0.12, 0.95, 0], [0.07, 0.85, 0.07], [0, 0, -0.18]],
  ],
  apple: appleParts('#7ed03e'),
  gold: [...appleParts('#ffd54a'), [heart, COLOR.band, [0, -0.08, 0.84], 0.62]],
  carrot: [
    [new THREE.ConeGeometry(0.42, 1.6, 20), '#ff8a1f', [0, -0.3, 0], 1, [Math.PI, 0, 0]], [ball, '#ff8a1f', [0, 0.48, 0], [0.42, 0.17, 0.42]],
    ...[-0.4, 0, 0.4].map((a) => [ball, leaf, [a * 0.6, 0.86, 0], [0.13, 0.42, 0.13], [0, 0, -a]]),
    ...[-0.25, 0.1, 0.32].map((y) => [box, '#d96a0c', [0.06, y, 0.3 + y * 0.12], [0.3, 0.035, 0.12]]),
  ],
  broccoli: [
    [new THREE.CylinderGeometry(0.2, 0.28, 0.95, 16), '#a5d86e', [0, -0.5, 0]],
    floret(0, 0.42, 0, 0.55), floret(-0.48, 0.12, 0.1, 0.42), floret(0.48, 0.12, 0.1, 0.42), floret(0, 0.12, 0.42, 0.4), floret(-0.25, 0.55, 0.25, 0.3), floret(0.28, 0.5, 0.28, 0.3),
  ],
  avocado: [
    [pear, '#2f5d2c', [0, 0, -0.06], [1, 1, 0.62]], [pear, '#d9ec8e', [0, -0.02, 0.09], [0.86, 0.88, 0.58]], [ball, '#8a5429', [0, -0.34, 0.42], [0.33, 0.33, 0.24]],
  ],
  grapes: [...grapes, [rod, '#6b4226', [0, 0.78, 0], [0.05, 0.4, 0.05]], [ball, leaf, [0.26, 0.76, 0.05], [0.32, 0.18, 0.08], [0, 0, 0.3]]],
};
// What flies off when you smash or eat it.
export const CRUMBS = {
  burger: [bun, '#7ccb4b', '#5a2d1a'], fries: ['#ffd766', COLOR.band], donut: [COLOR.band, '#cf9350'], pizza: ['#ffbf45', '#c2452f'], soda: [COLOR.suitEdge, '#ffffff'],
};

// Behind junk food sits a jagged yellow burst, behind healthy food a smooth
// green ring, so you can tell them apart by shape as well as colour.
const jagged = [];
for (let i = 0; i < 28; i += 1) {
  const a = (i / 28) * Math.PI * 2;
  jagged.push([Math.sin(a) * (i % 2 ? 1.22 : 1.62), Math.cos(a) * (i % 2 ? 1.22 : 1.62)]);
}
const burstShape = new THREE.ShapeGeometry(outlineShape(jagged));
const haloShape = new THREE.TorusGeometry(1.42, 0.13, 10, 44);
const plateShape = new THREE.CircleGeometry(1.42, 40);

// ---- The golden apple's entrance ----

// It drops out of the sky down a beam of light, bounces, and then keeps shining.
// `age` is seconds since it appeared.
export function arriving(age) {
  const t = Math.min(1, Math.max(0, age / 0.55));
  const after = Math.max(0, age - 0.55);
  return {
    drop: age < 0.55 ? (1 - t * t) * 2.2 : Math.abs(Math.sin(after * 9)) * 0.5 * Math.exp(-after * 5), // metres up
    size: Math.min(1, 0.4 + t * 0.6),
    beam: Math.min(1, age / 0.2),
    flash: age < 0.55 ? 0 : Math.min(1, after / 0.5), // a ring spreads as it lands
  };
}

// Soft light, drawn once: a glow with rays, and a beam that fades out upwards.
function paintLight(width, height, paint) {
  const c = document.createElement('canvas').getContext('2d');
  c.canvas.width = width;
  c.canvas.height = height;
  paint(c);
  const map = new THREE.CanvasTexture(c.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
export function paintRays(c, size) {
  const half = size / 2;
  c.translate(half, half);
  for (let i = 0; i < 12; i += 1) {
    const long = half * (i % 2 ? 0.72 : 0.98);
    const g = c.createRadialGradient(0, 0, half * 0.2, 0, 0, long);
    g.addColorStop(0, 'rgba(255,240,180,.95)');
    g.addColorStop(1, 'rgba(255,225,130,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, long, (i / 12) * Math.PI * 2 - 0.11, (i / 12) * Math.PI * 2 + 0.11);
    c.fill();
  }
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, half * 0.8);
  glow.addColorStop(0, 'rgba(255,236,160,.9)');
  glow.addColorStop(1, 'rgba(255,220,120,0)');
  c.fillStyle = glow;
  c.fillRect(-half, -half, size, size);
  c.setTransform(1, 0, 0, 1, 0, 0);
}
const twinkle = [];
for (let i = 0; i < 8; i += 1) twinkle.push([Math.sin((i / 8) * Math.PI * 2) * (i % 2 ? 0.2 : 1), Math.cos((i / 8) * Math.PI * 2) * (i % 2 ? 0.2 : 1)]);
const twinkleShape = new THREE.ShapeGeometry(outlineShape(twinkle));
const BEAM = { wide: 1.5, high: 22 }; // in apple radii
const STARS = 6;

function addShine(model, skin, fades) {
  const light = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, ...extra });
  const raysSkin = light(paintLight(256, 256, (c) => paintRays(c, 256)));
  const beamSkin = light(paintLight(4, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,236,160,0)');
    g.addColorStop(0.75, 'rgba(255,236,160,.75)');
    g.addColorStop(1, 'rgba(255,248,215,.95)');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 128);
  }), { side: THREE.DoubleSide });
  const starSkin = light(null, { color: COLOR.white });
  const flashSkin = light(null, { color: '#fff3c0' });

  const rays = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), raysSkin);
  rays.position.z = -0.9;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(BEAM.wide * 0.8, BEAM.wide, BEAM.high, 24, 1, true), beamSkin);
  const flash = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), flashSkin);
  const stars = Array.from({ length: STARS }, () => new THREE.Mesh(twinkleShape, starSkin));
  rays.renderOrder = -3;
  beam.renderOrder = -4;
  flash.renderOrder = -2;
  stars.forEach((star) => { star.renderOrder = 5; });

  // The apple moves inside its root, so the beam stays put while it drops.
  const inner = new THREE.Group();
  inner.add(model.sign, model.spinner, rays, ...stars);
  model.root.add(inner, beam, flash);
  skin.emissive.set('#ffae00');
  fades.push([starSkin, 1]);

  // `size` is metres to one apple radius, `near` is 0 far away and 1 at your feet.
  model.shine = (now, age, size, height, near, opacity, still) => {
    const { drop, size: grown, beam: lit, flash: spread } = arriving(still ? 9 : age);
    const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 170);
    inner.position.y = drop / size;
    const far = 1 - near; // bigger and brighter far away, so you notice it early
    inner.scale.setScalar(grown * (1 + far * 0.8));
    rays.rotation.z = still ? 0 : now / 1600;
    rays.scale.setScalar((0.92 + pulse * 0.16) * (1 + far * 0.5));
    raysSkin.opacity = opacity * (0.75 + pulse * 0.25);
    skin.emissiveIntensity = 0.12 + pulse * 0.22;
    // The beam thins out as it gets close, so it never hides what comes next.
    beam.position.y = BEAM.high / 2 - height / size;
    beam.scale.set(1 + far * 0.5, 1, 1 + far * 0.5);
    beamSkin.opacity = opacity * lit * (0.1 + far * 0.85);
    flash.visible = spread > 0 && spread < 1;
    flash.scale.setScalar(1.6 + spread * 7);
    flashSkin.opacity = opacity * (1 - spread);
    stars.forEach((star, i) => {
      const turn = (i / STARS) * Math.PI * 2 + (still ? 0 : now / 1500);
      const out = 1.55 + (i % 2) * 0.55;
      star.position.set(Math.cos(turn) * out, Math.sin(turn) * out, 0.5);
      star.scale.setScalar(still ? 0.25 : 0.06 + 0.36 * Math.max(0, Math.sin(now / 210 + i * 2.1)));
    });
  };
}

// ---- Obstacles, in metres ----

// The board comes off its posts when you run into it, so they are made apart.
const barParts = [];
const postParts = [];
const STRIPES = 13;
for (let i = 0; i < STRIPES; i += 1) {
  const wide = (ROAD * 2 + 0.3) / STRIPES;
  barParts.push([rod, i % 2 ? COLOR.white : COLOR.danger, [(i - (STRIPES - 1) / 2) * wide, BAR_HEIGHT + 0.09, 0], [0.09, wide, 0.09], [0, 0, Math.PI / 2]]);
}
barParts.push([new RoundedBoxGeometry(ROAD * 2, 0.6, 0.12, 2, 0.04), COLOR.danger, [0, BAR_HEIGHT + 0.52, 0]]);
for (const x of [-1.5, 0, 1.5]) barParts.push([arrowDown, COLOR.white, [x, BAR_HEIGHT + 0.52, 0.06], 0.36]);
for (const s of [-1, 1]) {
  postParts.push([rod, COLOR.white, [s * (ROAD + 0.12), 1.15, 0], [0.07, 2.3, 0.07]], [box, COLOR.dangerDark, [s * (ROAD + 0.12), 0.06, 0], [0.5, 0.12, 0.6]]);
}

export const PIT_LENGTH = 2.4;
const pitParts = [];
const pitSignParts = [];
for (const z of [-PIT_LENGTH / 2, PIT_LENGTH / 2]) {
  for (let i = 0; i < 12; i += 1) pitParts.push([box, i % 2 ? COLOR.white : COLOR.danger, [(i - 5.5) * (ROAD / 6), 0.03, z], [ROAD / 6, 0.07, 0.2]]);
}
pitSignParts.push(
  [rod, COLOR.white, [0, 0.45, 0], [0.05, 0.9, 0.05]], [new RoundedBoxGeometry(0.62, 0.72, 0.1, 2, 0.04), COLOR.danger, [0, 1.1, 0]], [arrowUp, COLOR.white, [0, 1.1, 0.05], 0.42],
);

const BLOCK = { wide: 1.36, high: 1.35 };
const blockParts = [
  [box, COLOR.danger, [0, 0.95, 0], [BLOCK.wide, 0.8, 0.2]], [box, COLOR.white, [0, 0.4, 0], [BLOCK.wide, 0.2, 0.18]], [box, COLOR.danger, [0, 0.2, 0], [BLOCK.wide, 0.2, 0.18]],
];
for (const s of [-1, 1]) {
  blockParts.push([box, COLOR.dangerDark, [s * 0.5, 0.05, 0], [0.16, 0.1, 0.7]], [rod, COLOR.white, [s * 0.5, BLOCK.high + 0.02, 0], [0.09, 0.14, 0.09]], [ball, '#ffb0a6', [s * 0.5, BLOCK.high + 0.13, 0], 0.1]);
}

// A cow facing +x, in parts so that it can walk and look round. It wears a string
// of marigolds, and its horns are painted.
const cream = '#f6eee0';
const patch = '#a06a45';
const COW = {
  body: [
    [ball, cream, [0.02, 0.86, 0], [0.56, 0.32, 0.29]], [ball, cream, [-0.32, 0.88, 0], [0.27, 0.3, 0.28]], [ball, cream, [0.34, 0.9, 0], [0.26, 0.31, 0.26]],
    [ball, cream, [0.27, 1.17, 0], [0.19, 0.16, 0.14]], [ball, cream, [0.5, 1.02, 0], [0.2, 0.2, 0.15], [0, 0, 0.6]],
    ...[-1, 1].flatMap((s) => [[ball, patch, [-0.22, 0.98, s * 0.17], [0.23, 0.17, 0.135]], [ball, patch, [0.16, 0.84, s * 0.2], [0.14, 0.12, 0.1]]]),
    [ball, '#f2a9a0', [-0.2, 0.55, 0], [0.13, 0.08, 0.11]],
  ],
  head: [
    [ball, cream, [0.12, 0.08, 0], [0.18, 0.155, 0.14]], [ball, cream, [0.24, 0, 0], [0.16, 0.11, 0.11]], [ball, '#f2a9a0', [0.35, -0.03, 0], [0.09, 0.09, 0.115]], [ball, patch, [0.09, 0.16, 0], [0.12, 0.09, 0.1]],
    ...[-1, 1].flatMap((s) => [
      [ball, '#1a1430', [0.21, 0.1, s * 0.115], [0.025, 0.036, 0.024]], [ball, '#7a3b3b', [0.425, -0.01, s * 0.045], [0.018, 0.022, 0.018]],
      [ball, patch, [0.04, 0.08, s * 0.21], [0.05, 0.05, 0.12], [s * 0.35, 0, 0]],
      [cone, COLOR.band, [0.05, 0.29, s * 0.1], [0.038, 0.22, 0.038], [s * 0.3, 0, 0]], [ball, COLOR.white, [0.05, 0.395, s * 0.13], 0.025],
    ]),
  ],
  leg: [[rod, cream, [0, -0.28, 0], [0.075, 0.56, 0.075]], [rod, '#4a3a44', [0, -0.57, 0], [0.085, 0.1, 0.085]]],
  tail: [[rod, cream, [0, -0.22, 0], [0.025, 0.46, 0.025]], [ball, patch, [0, -0.48, 0], [0.05, 0.1, 0.05]]],
  beads: Array.from({ length: 12 }, (_, i) => [ball, i % 2 ? '#ff8a1f' : '#ffa94d', [0.47 - Math.cos((i / 12) * Math.PI * 2) * 0.09, 0.96 + Math.cos((i / 12) * Math.PI * 2) * 0.23, Math.sin((i / 12) * Math.PI * 2) * 0.2], 0.055]),
};
COW.body.push(...COW.beads, [rod, '#c9a15a', [0.61, 0.7, 0], [0.05, 0.09, 0.05]]);

const baked = {
  cowBody: bake(COW.body), cowHead: bake(COW.head), cowLeg: bake(COW.leg), cowTail: bake(COW.tail),
  bar: bake(barParts).translate(0, -LOOSE.bar.middle, 0), posts: bake(postParts), pit: bake(pitParts), pitSign: bake(pitSignParts), block: bake(blockParts).translate(0, -LOOSE.block.middle, 0), arrow: bake([[arrowDown, COLOR.white]]),
  ...Object.fromEntries(Object.entries(FOOD).map(([kind, parts]) => [kind, bake(parts)])),
};
const JUNK_LOOK = new Set(Object.keys(CRUMBS));

// Looking down into a hole you see its far wall, then darkness.
function paintPit() {
  const c = document.createElement('canvas').getContext('2d');
  c.canvas.width = 256;
  c.canvas.height = 128;
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#8a5b3c');
  g.addColorStop(0.3, '#4a2c22');
  g.addColorStop(0.55, '#130a12');
  g.addColorStop(1, '#050308');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 128);
  c.fillStyle = 'rgba(0,0,0,.28)';
  for (let i = 0; i < 26; i += 1) c.fillRect((i * 97) % 256, 6 + ((i * 53) % 34), 18, 5);
  const map = new THREE.CanvasTexture(c.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// How far a bar or roadblock has been knocked. `gone` is null until you've really hit it.
export function knockThing(model, thing, push, gone) {
  if (!model.knock) return { z: 0, fade: 1 };
  const at = knocked(thing.kind, push, gone);
  model.knock(at, thing.struck, thing.lanes);
  return at;
}

export function buildThing(kind) {
  const root = new THREE.Group();
  const skin = vinyl({ transparent: true });
  const ink = inkMaterial(COLOR.ink, 0.016, { transparent: true });
  const model = { root, kind };
  const fades = [[skin, 1], [ink, 1]];
  if (kind === 'block') {
    const slabs = [0, 1].map(() => {
      const slab = new THREE.Group();
      toy(baked.block, skin, ink, slab);
      const arrow = toy(baked.arrow, skin, null, slab);
      arrow.castShadow = false;
      arrow.position.set(0, 0.96 - LOOSE.block.middle, 0.12);
      root.add(slab);
      return { slab, arrow };
    });
    // Every arrow points at the nearest free lane.
    model.fit = (lanes, free, laneWidth, [wide, high]) => {
      slabs.forEach(({ slab, arrow }, i) => {
        slab.visible = i < lanes.length;
        if (!slab.visible) return;
        slab.position.set(lanes[i] * laneWidth, LOOSE.block.middle * high, 0);
        slab.scale.set(wide, high, 1);
        slab.rotation.set(0, 0, 0);
        const [to] = [...free].sort((a, b) => Math.abs(a - lanes[i]) - Math.abs(b - lanes[i]));
        arrow.rotation.z = to < lanes[i] ? -Math.PI / 2 : Math.PI / 2;
        // Lying on its side, the arrow swaps height for width. This keeps its shape.
        const size = Math.min(0.46 * high, 0.6);
        arrow.scale.set(size / high, size / wide, 1);
      });
    };
    model.knock = (at, struck, lanes) => {
      const { slab } = slabs[Math.max(0, lanes.indexOf(struck))];
      slab.position.y = at.y + LOOSE.block.middle * (slab.scale.y - 1);
      slab.position.z = at.z;
      slab.rotation.set(at.pitch, at.yaw, at.roll);
    };
  } else if (kind === 'bar') {
    const board = new THREE.Group();
    toy(baked.bar, skin, ink, board);
    const posts = toy(baked.posts, skin, ink, root);
    root.add(board);
    // It grows upwards: the edge you duck under stays where it is.
    model.grow = (size) => {
      board.scale.y = size;
      board.position.y += LOOSE.bar.half * (size - 1);
      posts.scale.y = (BAR_HEIGHT + LOOSE.bar.half * 2 * size) / (BAR_HEIGHT + LOOSE.bar.half * 2);
    };
    model.knock = (at) => {
      board.position.set(0, at.y, at.z);
      board.rotation.set(at.pitch, at.yaw, at.roll);
    };
  } else if (kind === 'cow') {
    const cow = new THREE.Group();
    cow.position.x = -0.12; // so its middle, head and all, is over its lane
    toy(baked.cowBody, skin, ink, cow);
    const joint = (geometry, x, y, z) => {
      const part = new THREE.Group();
      part.position.set(x, y, z);
      toy(geometry, skin, ink, part);
      cow.add(part);
      return part;
    };
    const head = joint(baked.cowHead, 0.6, 1.12, 0);
    const tail = joint(baked.cowTail, -0.57, 1.02, 0);
    const legs = [[0.36, 0.15], [0.36, -0.15], [-0.36, 0.15], [-0.36, -0.15]].map(([x, z]) => joint(baked.cowLeg, x, 0.62, z));
    root.add(cow);
    // `way` is 1 when it walks to the right, `stare` is how far it has turned to look at you.
    model.walk = ({ way, steps, moving, stare, now }) => {
      root.rotation.y = way > 0 ? 0 : Math.PI;
      legs.forEach((leg, i) => { leg.rotation.z = Math.sin(steps * 5 + [0, Math.PI, Math.PI * 1.5, Math.PI / 2][i]) * 0.42 * moving; });
      head.rotation.set(0, -way * stare * 1.35, moving ? Math.sin(steps * 5) * 0.06 : Math.sin(now / 130) * 0.035);
      tail.rotation.set(Math.sin(now / 260) * 0.35, 0, -0.22);
    };
  } else if (kind === 'pit') {
    const ground = new THREE.Group();
    toy(baked.pit, skin, ink, ground);
    const signs = [-1, 1].map((s) => {
      const post = new THREE.Group();
      toy(baked.pitSign, skin, ink, post);
      post.userData.side = s;
      root.add(post);
      return post;
    });
    root.add(ground);
    model.grow = (size) => {
      ground.scale.z = 1 + (size - 1) * 0.6;
      const tall = Math.min(1.9, size); // no taller, or they'd reach the sign at the top of the screen
      for (const post of signs) {
        post.scale.setScalar(tall);
        post.position.set(post.userData.side * (ROAD + 0.2 + 0.31 * (tall - 1)), 0, PIT_LENGTH / 2);
      }
    };
    const dark = new THREE.MeshBasicMaterial({ map: paintPit(), transparent: true, fog: false });
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2, PIT_LENGTH), dark);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.016;
    fades.push([dark, 1]);
    ground.add(hole);
  } else {
    const junk = JUNK_LOOK.has(kind);
    model.spinner = new THREE.Group();
    toy(baked[kind], skin, ink, model.spinner);
    const color = junk ? COLOR.smash : COLOR.take;
    const back = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, fog: false });
    model.sign = new THREE.Group();
    model.sign.position.z = -0.75;
    if (junk) {
      model.sign.add(new THREE.Mesh(burstShape, back));
      fades.push([back, 0.85]);
    } else {
      const plate = new THREE.MeshBasicMaterial({ color: '#0d3b1c', transparent: true, depthWrite: false, fog: false });
      model.sign.add(new THREE.Mesh(plateShape, plate), new THREE.Mesh(haloShape, back));
      fades.push([back, 1], [plate, 0.55]);
    }
    model.sign.children.forEach((m) => { m.renderOrder = -1; });
    root.add(model.sign, model.spinner);
    if (kind === 'gold') addShine(model, skin, fades);
  }
  model.fade = (opacity) => {
    for (const [material, full] of fades) material.opacity = opacity * full;
    root.visible = opacity > 0.01;
  };
  return model;
}

// ---- Markers ----

function marker(color, options = {}) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, fog: false, ...options });
}

export function buildMarkers() {
  const root = new THREE.Group();
  const onTop = { depthTest: false };

  // Smash here. The disc fills the ring as the food arrives.
  const target = new THREE.Group();
  const rim = marker(COLOR.smash, onTop);
  const fill = marker(COLOR.smash, onTop);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 56), rim);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), fill);
  target.add(disc, ring);

  // Lanes to leave are red, the lane to be in is green.
  const flat = (material) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    strip.rotation.x = -Math.PI / 2;
    return strip;
  };
  const zone = marker(COLOR.danger);
  const strips = [flat(zone), flat(zone)];
  const good = marker(COLOR.take);
  const path = flat(good);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2, 0.045), zone);

  const arrowSkin = marker(COLOR.white, onTop);
  const arrowInk = inkMaterial(COLOR.ink, 0.025, { ...onTop, transparent: true });
  const arrows = [0, 1].map(() => {
    const arrow = new THREE.Group();
    const back = new THREE.Mesh(arrowDown, arrowInk);
    const front = new THREE.Mesh(arrowDown, arrowSkin);
    front.renderOrder = 11;
    arrow.add(back, front);
    return arrow;
  });
  const tick = new THREE.Mesh(tickShape, marker(COLOR.safe, onTop));

  // Rings drawn in by a magnet.
  const pulls = [0, 1].map(() => {
    const pull = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 48), marker(COLOR.take));
    pull.rotation.x = -Math.PI / 2;
    return pull;
  });

  // Circling your head after a knock.
  const stars = [0, 1, 2, 3].map(() => new THREE.Mesh(starShape, marker(COLOR.white, onTop)));

  root.add(...pulls, ...stars, target, line, path, tick, ...strips, ...arrows);
  root.traverse((m) => {
    if (m.isMesh && m.material.depthTest === false && !m.renderOrder) m.renderOrder = 10;
  });
  return { root, target, rim, fill, disc, zone, strips, good, path, line, arrows, tick, pulls, stars };
}

// ---- The shield ----

// A dome of glowing panels around you. The middle stays clear so you can see the
// road through it, and it bursts into its panels when something breaks it.
export function buildShield() {
  const geometry = new THREE.IcosahedronGeometry(1, 3); // every panel has its own corners
  const { position } = geometry.attributes;
  const [corner, middle, seed] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3), new Float32Array(position.count)];
  for (let i = 0; i < position.count; i += 3) {
    const random = Math.random();
    for (let j = 0; j < 3; j += 1) {
      corner[(i + j) * 3 + j] = 1;
      seed[i + j] = random;
      ['getX', 'getY', 'getZ'].forEach((get, k) => { middle[(i + j) * 3 + k] = (position[get](i) + position[get](i + 1) + position[get](i + 2)) / 3; });
    }
  }
  geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 3));
  geometry.setAttribute('middle', new THREE.BufferAttribute(middle, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const uniforms = { time: { value: 0 }, broken: { value: 0 }, flash: { value: 0 }, tint: { value: new THREE.Color('#35ccff') } };
  const dome = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `
      attribute vec3 corner; attribute vec3 middle; attribute float seed;
      uniform float broken;
      varying vec3 vCorner; varying float vSeed; varying float vHigh; varying float vRim;
      void main() {
        vec3 away = normalize(middle);
        vec3 at = middle + (position - middle) * (1.0 - broken * 0.5) + away * broken * (0.5 + seed * 0.9);
        at.y -= broken * broken * 0.7;
        vec4 seen = modelViewMatrix * vec4(at, 1.0);
        vRim = 1.0 - abs(dot(normalize(normalMatrix * position), normalize(-seen.xyz)));
        vCorner = corner; vSeed = seed; vHigh = position.y;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `
      uniform float time; uniform float broken; uniform float flash; uniform vec3 tint;
      varying vec3 vCorner; varying float vSeed; varying float vHigh; varying float vRim;
      void main() {
        float near = min(vCorner.x, min(vCorner.y, vCorner.z));
        float line = 1.0 - smoothstep(0.0, fwidth(near) * 1.6 + 0.02, near);
        float rim = pow(vRim, 2.4);
        float sweep = pow(0.5 + 0.5 * sin(vHigh * 3.5 - time * 2.6), 10.0);
        float panel = step(0.86, fract(vSeed * 7.0 + time * 0.22)) * 0.13;
        float light = 0.03 + rim * 0.85 + line * (0.07 + rim * 0.5 + sweep * 0.3) + panel + sweep * 0.07 + flash * 0.4 + broken * 0.35;
        gl_FragColor = vec4(mix(tint, vec3(1.0), clamp(line * 0.3 + rim * 0.12 + flash * 0.5, 0.0, 1.0)), min(0.95, light) * (1.0 - broken));
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = 6;
  dome.frustumCulled = false;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 56), marker(COLOR.safe));
  ring.rotation.x = -Math.PI / 2;
  const root = new THREE.Group();
  root.add(dome, ring);
  root.visible = false;

  let size = 0; // it springs open when you pick it up
  let gone = 1; // and this runs from 0 to 1 as it bursts
  return {
    root,
    hit() {
      uniforms.flash.value = 1;
    },
    burst() {
      gone = 0;
    },
    clear() {
      size = 0;
      gone = 1;
      uniforms.flash.value = 0;
    },
    update(on, player, dt, still) {
      size = on ? Math.min(1, size + dt * 3.2) : 0;
      if (!on) gone = Math.min(1, gone + dt * 2);
      uniforms.flash.value = Math.max(0, uniforms.flash.value - dt * 4);
      root.visible = on || gone < 1;
      if (!root.visible) return;
      if (!still) uniforms.time.value += dt;
      uniforms.broken.value = on ? 0 : 1 - (1 - gone) ** 2;
      const spring = on ? 1 + 2.7 * (size - 1) ** 3 + 1.7 * (size - 1) ** 2 : 1;
      const tall = (player.p.head.y + 0.5) / 2;
      root.position.set(player.x, player.air, 0);
      dome.position.y = tall * 0.92;
      dome.scale.set(0.78, tall * 1.02, 0.72).multiplyScalar(spring);
      ring.position.y = 0.05;
      ring.scale.setScalar((on ? 0.55 : 0.55 + gone * 1.6) * spring);
      ring.material.opacity = on ? 0.85 : 1 - gone;
    },
  };
}

// ---- Crumbs ----

export function buildBits(limit) {
  const mesh = new THREE.InstancedMesh(
    new RoundedBoxGeometry(1.2, 0.8, 0.6, 1, 0.2),
    new THREE.MeshLambertMaterial({ color: '#ffffff', fog: false, emissive: '#333333' }),
    limit,
  );
  mesh.setColorAt(0, new THREE.Color('#ffffff')); // makes room for a colour each
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

// Scenery is a touch hazier than the road, so what you must react to stands out.
const GREY = 0.06;
const HAZE = 0.08;
export function soften(material) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, gl) => {
    before.call(material, shader, gl);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))), ${GREY});
      #ifdef USE_FOG
        outgoingLight = mix(outgoingLight, fogColor, ${HAZE});
      #endif
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `soft ${before}`;
  return material;
}
