import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LANE_WIDTH } from './moves.js';
import { COLOR, ROAD, bake, soften } from './models3d.js';
import { buildCrowd } from './crowd.js';
import { LENGTH, MAKERS, SECTIONS, WIDE } from './scenery.js';

// The road, the sky, and the scenery from scenery.js going past.
const LOOP = LENGTH * SECTIONS;
const PASSED = 5; // metres behind you that a stretch is out of sight
const TILE = 6; // metres of road in one picture
const LONG = 110;
const SEA_TILE = 9; // metres in one picture of the sea
const FOAM_TILE = 12;

const LOOKS = {
  city: { sky: ['#1b1748', '#6b3f9e', '#ff9d8a'], ground: '#2b2750', road: '#4c4a6b', side: '#7d79a6', light: '#ffc7b5' },
  park: { sky: ['#3d8fe0', '#8fd0f5', '#fff0cf'], ground: '#8dbb6c', road: '#626a80', side: '#cbbd9c', light: '#fff4d8' },
  beach: { sky: ['#243a86', '#c26aa8', '#ffc58f'], ground: '#d9b183', road: '#6b6480', side: '#d2bd9b', light: '#ffd9b0' },
};

const box = new THREE.BoxGeometry(1, 1, 1);
const rod = new THREE.CylinderGeometry(1, 1, 1, 10);

function paper(w, h) {
  const c = document.createElement('canvas').getContext('2d');
  c.canvas.width = w;
  c.canvas.height = h;
  return c;
}

function texture(c) {
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// One tile of road, seen from above.
function paintRoad(look) {
  const c = paper(768, 512);
  const m = 768 / WIDE;
  c.fillStyle = look.side;
  c.fillRect(0, 0, 768, 512);
  c.fillStyle = 'rgba(0,0,0,.14)';
  for (let i = 0; i < 4; i += 1) c.fillRect(0, i * 128, 768, 5);
  const left = 384 - ROAD * m;
  c.fillStyle = look.road;
  c.fillRect(left, 0, ROAD * 2 * m, 512);
  c.fillStyle = 'rgba(255,255,255,.05)';
  for (let i = 0; i < 260; i += 1) c.fillRect(left + ((i * 193) % (ROAD * 2 * m)), (i * 71) % 512, 4, 3);
  c.fillStyle = 'rgba(255,255,255,.85)';
  for (const s of [-1, 1]) {
    c.fillRect(384 + s * (ROAD - 0.08) * m - 4, 0, 8, 512);
    c.fillRect(384 + s * (LANE_WIDTH / 2) * m - 4, 0, 8, 250);
  }
  const t = texture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, LONG / TILE);
  return t;
}

// The sky fills the top fifth of the picture; the ground covers the rest.
function paintSky(look, name) {
  const c = paper(1024, 512);
  const g = c.createLinearGradient(0, 0, 0, 125);
  look.sky.forEach((color, i) => g.addColorStop(i / 2, color));
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  const x = name === 'park' ? 700 : 512;
  const glow = c.createRadialGradient(x, 96, 4, x, 96, 150);
  glow.addColorStop(0, 'rgba(255,255,255,.95)');
  glow.addColorStop(0.16, 'rgba(255,240,220,.8)');
  glow.addColorStop(0.2, 'rgba(255,235,215,.25)');
  glow.addColorStop(1, 'rgba(255,235,215,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, 1024, 250);
  // Soft clouds by day.
  if (name !== 'city') {
    for (const [cx, cy, w] of [[150, 58, 90], [330, 30, 60], [880, 44, 100], [620, 20, 50]]) {
      c.fillStyle = name === 'park' ? 'rgba(255,255,255,.55)' : 'rgba(255,225,235,.3)';
      for (const [dx, dy, k] of [[0, 0, 1], [-0.6, 0.06, 0.6], [0.6, 0.05, 0.7]]) {
        c.beginPath();
        c.ellipse(cx + dx * w, cy + dy * w, w * k * 0.7, w * k * 0.15, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  return texture(c);
}

// The sea, seen from above: blue with short bright waves.
function paintSea() {
  const c = paper(512, 512);
  c.fillStyle = '#3a86cc';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 150; i += 1) {
    const [x, y, w] = [(i * 197) % 512, (i * 83) % 512, 14 + ((i * 31) % 40)];
    c.fillStyle = i % 5 === 0 ? 'rgba(255,240,225,.9)' : i % 2 ? 'rgba(130,200,240,.55)' : 'rgba(30,90,165,.5)';
    for (const dx of [0, -512]) for (const dy of [0, -512]) c.fillRect(x + dx, y + dy, w, i % 5 === 0 ? 4 : 7);
  }
  const t = texture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(58 / SEA_TILE, LONG / SEA_TILE);
  return t;
}

// Foam where the sea meets the sand, with a wavy edge.
function paintFoam() {
  const c = paper(128, 512);
  for (const [reach, color] of [[104, 'rgba(255,255,255,.45)'], [78, 'rgba(255,255,255,.95)'], [52, 'rgba(120,195,235,1)']]) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 0);
    for (let y = 0; y <= 512; y += 8) c.lineTo(reach + Math.sin((y / 512) * Math.PI * 6) * 9 + Math.sin((y / 512) * Math.PI * 2 + 1) * 12, y);
    c.lineTo(0, 512);
    c.fill();
  }
  const t = texture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, LONG / FOAM_TILE);
  return t;
}

// The film at the cinema, starring you know who.
function paintPoster() {
  const c = paper(512, 424);
  const g = c.createLinearGradient(0, 0, 0, 424);
  g.addColorStop(0, '#3a1f7a');
  g.addColorStop(1, '#ff7fb0');
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 424);
  c.fillStyle = 'rgba(255,220,190,.28)';
  for (let i = 0; i < 9; i += 1) {
    c.beginPath();
    c.moveTo(256, 210);
    c.arc(256, 210, 420, (i / 9) * Math.PI * 2, ((i + 0.5) / 9) * Math.PI * 2);
    c.fill();
  }
  const round = (color, x, y, rx, ry) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
  };
  round('#fff6e0', 250, 262, 112, 74);
  round('#fff6e0', 306, 158, 58, 56);
  round('#ff9a3d', 368, 172, 34, 15);
  c.fillStyle = '#17132b';
  c.fillRect(272, 136, 84, 24); // sunglasses
  c.fillRect(252, 138, 24, 8);
  round('#e6d8c0', 214, 262, 60, 38);
  c.textAlign = 'center';
  c.fillStyle = '#ffffff';
  c.font = '700 84px Bahnschrift, "Arial Black", sans-serif';
  c.fillText('BATUK', 256, 398);
  c.font = '700 34px Bahnschrift, "Arial Black", sans-serif';
  c.fillText('The duck is back', 256, 52);
  return texture(c);
}

// Painted boards facing you, so you can read them as you run up.
function boardMeshes(boards) {
  const layers = [];
  const place = ({ at, size }) => new THREE.PlaneGeometry(...size).translate(...at);
  for (const board of boards.filter((b) => b.poster)) layers.push([place(board), soften(new THREE.MeshBasicMaterial({ map: paintPoster() }))]);
  const words = boards.filter((b) => b.text);
  if (!words.length) return layers;
  const [w, h, rows] = [512, 160, Math.ceil(words.length / 2)];
  const c = paper(w * 2, h * rows);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const planes = words.map((board, i) => {
    const [col, row] = [i % 2, Math.floor(i / 2)];
    const [x, y] = [col * w, row * h];
    c.fillStyle = board.color;
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 9;
    c.strokeRect(x + 13, y + 13, w - 26, h - 26);
    c.fillStyle = '#ffffff';
    c.font = '700 96px Bahnschrift, "Arial Black", sans-serif';
    c.fillText(board.text, x + w / 2, y + h / 2 + 5, w - 70);
    const plane = place(board);
    const { uv } = plane.attributes;
    for (let k = 0; k < uv.count; k += 1) uv.setXY(k, (col + uv.getX(k)) / 2, 1 - (row + 1 - uv.getY(k)) / rows);
    return plane;
  });
  layers.push([mergeGeometries(planes), soften(new THREE.MeshBasicMaterial({ map: texture(c) }))]);
  return layers;
}

// Flags, leaves and washing: each corner moves by its own `sway`, in metres.
function windy(time) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = `attribute float sway; uniform float time;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += sway * sin(time * 2.4 + position.z * 0.8 + position.y * 1.5);
      transformed.z += sway * cos(time * 2.0 + position.x * 1.6);`)}`;
  };
  return material;
}

function bakeLoose(groups) {
  return mergeGeometries(groups.map(({ parts, sway }) => {
    const g = bake(parts);
    const { position } = g.attributes;
    const amount = new Float32Array(position.count);
    for (let i = 0; i < position.count; i += 1) amount[i] = sway(position.getX(i), position.getY(i), position.getZ(i));
    g.setAttribute('sway', new THREE.BufferAttribute(amount, 1));
    return g;
  }));
}

// Where you catch your breath: a table of water under a blue canopy.
function stationParts() {
  const parts = [[box, '#ffffff', [0, 0.82, 0], [0.8, 0.07, 2.6]], [box, COLOR.suit, [0, 0.5, 0], [0.7, 0.6, 2.5]]];
  for (const z of [-1.4, 1.4]) for (const x of [-0.6, 0.6]) parts.push([rod, '#ffffff', [x, 1.25, z], [0.04, 2.5, 0.04]]);
  parts.push([box, COLOR.suit, [0, 2.55, 0], [1.6, 0.12, 3.2]], [box, '#ffffff', [0, 2.42, 0], [1.62, 0.14, 3.22]]);
  for (let i = 0; i < 12; i += 1) parts.push([rod, '#d6f4ff', [-0.24 + (i % 3) * 0.24, 0.95, -1 + Math.floor(i / 3) * 0.62], [0.07, 0.19, 0.07]]);
  parts.push([rod, '#8be4ff', [0, 1.15, 1.05], [0.2, 0.55, 0.2]]);
  return parts;
}

export function buildRoad() {
  const root = new THREE.Group();
  const lay = (w, h, material, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, 12 - h / 2);
    root.add(m);
    return m;
  };
  const ground = new THREE.MeshLambertMaterial();
  lay(220, LONG, ground, -0.03);
  const surface = new THREE.MeshLambertMaterial();
  lay(WIDE, LONG, surface, 0).receiveShadow = true;

  const paint = soften(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const time = { value: 0 };
  const wind = soften(windy(time));
  const beside = new THREE.Group();
  root.add(beside);
  const crowd = buildCrowd();
  root.add(crowd.root);

  const sea = lay(58, LONG, new THREE.MeshLambertMaterial({ map: paintSea() }), 0.01);
  sea.position.x = -39;
  const foam = lay(3.4, LONG, new THREE.MeshLambertMaterial({ map: paintFoam(), transparent: true }), 0.02);

  const roads = Object.fromEntries(Object.keys(MAKERS).map((name) => [name, { stretches: [], made: [] }]));
  // Builds one more stretch of a road. False if it was finished already.
  function extend(name) {
    const road = roads[name];
    if (road.stretches.length === SECTIONS) return false;
    const made = MAKERS[name](road.stretches.length);
    const group = new THREE.Group();
    group.visible = false;
    const layers = [[bake(made.parts), paint], ...boardMeshes(made.boards)];
    if (made.loose.length) layers.push([bakeLoose(made.loose), wind]);
    for (const [geometry, material] of layers) group.add(new THREE.Mesh(geometry, material));
    beside.add(group);
    road.stretches.push(group);
    road.made.push(made);
    road.map ??= paintRoad(LOOKS[name]);
    road.sky ??= paintSky(LOOKS[name], name);
    return true;
  }
  // Where a stretch begins now: each one goes past you, then joins the far end.
  let gone = 0;
  const startOf = (i) => {
    const near = LENGTH + PASSED;
    return near - ((((near - gone + i * LENGTH) % LOOP) + LOOP) % LOOP);
  };

  const station = new THREE.Mesh(bake(stationParts()), new THREE.MeshLambertMaterial({ vertexColors: true }));
  station.castShadow = true;
  station.visible = false;
  root.add(station);

  let shown = null;
  return {
    root,
    light: (name) => LOOKS[name].light,
    setRoute(name, scene) {
      if (name === shown) return;
      shown = name;
      while (extend(name));
      const road = roads[name];
      for (const other of Object.values(roads)) if (other !== road) for (const group of other.stretches) group.visible = false;
      crowd.set(name, road.made);
      sea.visible = name === 'beach';
      foam.visible = sea.visible;
      surface.map = road.map;
      surface.needsUpdate = true;
      ground.color.set(LOOKS[name].ground);
      scene.background = road.sky;
      scene.fog.color.set(LOOKS[name].sky[2]).lerp(new THREE.Color(LOOKS[name].sky[1]), 0.45);
    },
    // Builds the other roads a bit at a time, while nothing is coming at you.
    // False once they are all there.
    prepare: () => Object.keys(MAKERS).some(extend),
    pictures: () => [sea.material.map, foam.material.map, ...Object.values(roads).flatMap(({ map, sky }) => [map, sky])],
    // `stationAt` is how far down the road the water is, or null. `x` is where you are.
    update(dist, stationAt, { now, dt, x, still }) {
      gone = dist;
      time.value = still ? 0 : now / 1000;
      roads[shown].stretches.forEach((group, i) => {
        group.position.z = startOf(i);
        group.visible = group.position.z - LENGTH < PASSED;
      });
      crowd.update({ startOf, now, dt, x, still, keepClear: stationAt === null ? null : dist - stationAt });
      sea.material.map.offset.set(Math.sin(time.value * 0.25) * 0.06, (dist / SEA_TILE + time.value * 0.03) % 1);
      foam.material.map.offset.y = (dist / FOAM_TILE) % 1;
      foam.position.x = -10.4 + Math.sin(time.value * 0.9) * 0.6;
      if (surface.map) surface.map.offset.y = (dist / TILE) % 1;
      station.visible = stationAt !== null && stationAt - dist > -12;
      if (station.visible) station.position.set(ROAD + 0.75, 0, dist - stationAt);
    },
  };
}
