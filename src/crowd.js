import * as THREE from 'three';
import { bake, soften } from './models3d.js';
import { dice } from './scenery.js';

// The life beside the road: people who cheer as you come, birds that fly off, and
// kites in the sky. Models that go out of sight are kept and used again.
const FAR = 50; // metres ahead that you can still make people out
const CHEER_FROM = 26; // metres ahead that they start cheering
const SCARED = 9; // metres ahead that birds take off
const FLIGHT = 3.2; // seconds until they are gone
const FLOCK = 6;

const ball = new THREE.SphereGeometry(1, 8, 6);
const rod = new THREE.CylinderGeometry(1, 1, 1, 8);
const taper = new THREE.CylinderGeometry(0.62, 1, 1, 10);
const triangle = (...points) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));

const SKIN = '#c98d62';
const HAIR = '#1c1a38';
const face = [
  [ball, SKIN, [0, 1.52, 0], [0.13, 0.155, 0.135]], [ball, '#17132b', [-0.05, 1.54, 0.125], [0.017, 0.024, 0.012]], [ball, '#17132b', [0.05, 1.54, 0.125], [0.017, 0.024, 0.012]],
  [ball, '#ffffff', [0, 1.465, 0.122], [0.045, 0.018, 0.014]],
];
const SHAPES = {
  // A long shirt over white trousers.
  man: {
    cloth: [[taper, '#ffffff', [0, 1.02, 0], [0.23, 0.74, 0.16]], [ball, '#ffffff', [-0.18, 1.31, 0], 0.085], [ball, '#ffffff', [0.18, 1.31, 0], 0.085]],
    rest: [...face, [ball, HAIR, [0, 1.6, -0.025], [0.145, 0.115, 0.145]], ...[-0.08, 0.08].flatMap((x) => [[rod, '#f3eefc', [x, 0.36, 0], [0.07, 0.66, 0.07]], [ball, '#5a4038', [x, 0.05, 0.04], [0.065, 0.05, 0.12]]])],
  },
  // A saree, with its end over one shoulder and a bun.
  woman: {
    cloth: [[taper, '#ffffff', [0, 0.52, 0], [0.27, 1, 0.24]], [taper, '#e4e0ea', [0, 1.14, 0], [0.18, 0.42, 0.13]], [ball, '#ffffff', [0.1, 1.2, 0.07], [0.07, 0.25, 0.08], [0, 0, 0.5]]],
    rest: [...face, [ball, HAIR, [0, 1.58, -0.03], [0.15, 0.135, 0.145]], [ball, HAIR, [0, 1.56, -0.18], 0.075], [ball, '#ff9f5a', [0.03, 1.63, -0.19], 0.035], [ball, '#5a4038', [-0.07, 0.03, 0.12], [0.05, 0.03, 0.08]], [ball, '#5a4038', [0.07, 0.03, 0.12], [0.05, 0.03, 0.08]]],
  },
};
const ARM = [[rod, SKIN, [0, -0.26, 0], [0.042, 0.52, 0.042]], [ball, SKIN, [0, -0.54, 0], 0.058]];
const CLOTHES = ['#ff7fc0', '#8a5cff', '#ff9a4d', '#3f8fe0', '#ffffff', '#b8e0ff', '#c04fa8', '#f0b8ff'];
const BIRDS = { city: '#a7abc9', park: '#a7abc9', beach: '#ffffff' };
const KITES = {
  city: [[-2.3, 8.6, -58], [1.9, 10.2, -66]],
  park: [[-9, 8, -52], [-4, 10.5, -60], [7, 9, -55], [13, 7.4, -50], [2.5, 7.4, -66]],
  beach: [[-15, 8, -52], [-8, 10, -58], [5, 8.4, -56], [11, 10, -60], [-22, 9.6, -60], [16, 7.6, -50]],
};

export function buildCrowd() {
  const root = new THREE.Group();
  const paint = soften(new THREE.MeshLambertMaterial({ vertexColors: true }));
  // Every kind of model, in each colour it comes in.
  const kinds = {};
  const make = (kind, build) => {
    kinds[kind] = { build, all: [], used: 0 };
  };
  const take = (kind) => {
    const pool = kinds[kind];
    if (pool.used === pool.all.length) {
      const model = pool.build();
      root.add(model.root ?? model);
      pool.all.push(model);
    }
    pool.used += 1;
    return pool.all[pool.used - 1];
  };
  const armShape = bake(ARM);
  const person = (body) => {
    const model = { root: new THREE.Mesh(body, paint), arms: [-1, 1].map((s) => new THREE.Mesh(armShape, paint)) };
    model.arms.forEach((arm, i) => arm.position.set((i ? 1 : -1) * 0.21, 1.31, 0));
    model.root.add(...model.arms);
    return model;
  };
  for (const [kind, { cloth, rest }] of Object.entries(SHAPES)) {
    CLOTHES.forEach((color, i) => {
      let body = null; // baked when it is first needed
      const dyed = cloth.map(([shape, , ...where]) => [shape, color, ...where]);
      make(kind + i, () => person(body ??= bake([...dyed, ...rest])));
    });
  }

  const thin = soften(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const wing = bake([[triangle([0, -0.16], [0, 0.16], [0.3, 0.1], [0.56, -0.12]), '#e4e6f2', [0, 0, 0], 1, [-Math.PI / 2, 0, 0]]]);
  for (const color of new Set(Object.values(BIRDS))) {
    const body = bake([[ball, color, [0, 0.13, 0], [0.085, 0.085, 0.17]], [ball, color, [0, 0.25, 0.13], 0.06], [ball, '#ff9f5a', [0, 0.245, 0.2], [0.018, 0.018, 0.04]], [ball, '#8f94b5', [0, 0.13, -0.2], [0.05, 0.02, 0.1]]]);
    make(color, () => {
      const model = { root: new THREE.Mesh(body, paint), wings: [-1, 1].map(() => new THREE.Mesh(wing, thin)) };
      model.wings.forEach((w, i) => w.position.set((i ? 1 : -1) * 0.05, 0.17, 0));
      model.root.add(...model.wings);
      model.root.scale.setScalar(1.15);
      return model;
    });
  }
  const sky = soften(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  CLOTHES.slice(0, 6).forEach((color, i) => {
    const kite = bake([
      [triangle([0, 1], [0, -1.1], [-0.75, 0.15]), color], [triangle([0, 1], [0.75, 0.15], [0, -1.1]), `#${new THREE.Color(color).multiplyScalar(0.72).getHexString()}`],
      ...[0, 1, 2].map((k) => [triangle([-0.2, 0.12], [0.2, 0.12], [0, -0.18]), color, [Math.sin(k * 1.7) * 0.22, -1.5 - k * 0.5, 0]]),
    ]);
    make(`kite${i}`, () => {
      const mesh = new THREE.Mesh(kite, sky);
      mesh.scale.setScalar(0.85);
      return mesh;
    });
  });

  let folk = [];
  let flocks = [];
  let route = null;

  function drawPerson(one, z, x, now, still) {
    const near = -z < CHEER_FROM && z < 1;
    const beat = still ? 0 : now / 1000 + one.offset;
    const hop = near && one.does === 'cheer' ? Math.abs(Math.sin(beat * 6)) * 0.16 : 0;
    const { root: body, arms } = take(one.kind + one.color);
    body.position.set(one.x, hop, z);
    body.rotation.y = Math.atan2(x - one.x, Math.max(1.5, 1 - z));
    body.scale.setScalar(one.size);
    for (const s of [-1, 1]) {
      let turn = [Math.sin(beat * 1.5) * 0.06, 0, s * 0.14];
      if (near && one.does === 'clap') turn = [-1.35, 0, -s * (0.32 + Math.sin(beat * 13) * 0.16)];
      else if (near && (one.does === 'cheer' || s === one.hand)) turn = [0, 0, s * (2.65 + Math.sin(beat * 9) * 0.32)];
      arms[s < 0 ? 0 : 1].rotation.set(...turn);
    }
  }

  // Each flock sits on the pavement until you come close, and is back the next time round.
  function drawFlock(flock, z, dt, still) {
    if (z < -FAR) flock.gone = 0;
    else if (flock.gone > 0 || (-z < SCARED && !still)) flock.gone += dt;
    if (z < -FAR || flock.gone > FLIGHT) return;
    const s = Math.sign(flock.x);
    flock.birds.forEach((bird) => {
      const t = Math.max(0, flock.gone - bird.late);
      const up = t > 0;
      const { root: body, wings } = take(BIRDS[route]);
      body.position.set(flock.x + bird.x + s * t * bird.fast * 0.9, t * 1.9 + t * t * 0.5, z + bird.z - t * 4.5);
      body.rotation.set(up ? 0.5 : 0, up ? Math.PI - s * 1.05 : bird.turn, up ? s * 0.45 : 0);
      const flap = Math.sin(t * 26 + bird.turn) * 0.75 + 0.15;
      wings.forEach((w, i) => {
        w.visible = up; // folded away on the ground
        w.rotation.set(0, i ? 0 : Math.PI, flap);
      });
    });
  }

  return {
    root,

    // `sections` is what scenery.js made, near to far.
    set(name, sections) {
      route = name;
      const r = dice(77);
      folk = sections.flatMap(({ people: list }, section) => list.map(([x, z, does, size]) => ({
        section, x, z, does, size, kind: r() < 0.5 ? 'man' : 'woman', color: Math.floor(r() * CLOTHES.length), offset: r() * 9, hand: r() < 0.5 ? -1 : 1,
      })));
      flocks = sections.flatMap(({ birds: list }, section) => list.map(([x, z]) => ({
        section, x, z, gone: 0, birds: Array.from({ length: FLOCK }, () => ({ x: (r() - 0.5) * 0.9, z: (r() - 0.5) * 2.4, turn: r() * 6.28, late: r() * 0.35, fast: 0.6 + r() })),
      })));
    },

    // `startOf(section)` is where a stretch begins now. `keepClear` is where the water stand is, or null.
    update({ startOf, now, dt, x, still, keepClear }) {
      for (const pool of Object.values(kinds)) pool.used = 0;
      const inWay = (one, z) => keepClear !== null && one.x > 2 && one.x < 4.6 && Math.abs(z - keepClear) < 3;
      for (const one of folk) {
        const z = startOf(one.section) + one.z;
        if (z < 4 && z > -FAR && !inWay(one, z)) drawPerson(one, z, x, now, still);
      }
      for (const flock of flocks) {
        const z = startOf(flock.section) + flock.z;
        if (!inWay(flock, z)) drawFlock(flock, z, dt, still);
      }
      (KITES[route] ?? []).forEach(([kx, ky, kz], i) => {
        const beat = still ? i : now / 1000 + i * 2.1;
        const kite = take(`kite${(i * 3 + (i > 1 ? 1 : 0)) % 6}`);
        kite.position.set(kx + Math.sin(beat * 0.7) * 1.1, ky + Math.sin(beat * 1.1) * 0.45, kz);
        kite.rotation.set(0, Math.sin(beat * 0.9) * 0.5, Math.sin(beat * 0.7 + 1) * 0.35);
      });
      for (const { all, used } of Object.values(kinds)) {
        all.forEach((model, i) => {
          (model.root ?? model).visible = i < used;
        });
      }
    },
  };
}
