import * as THREE from 'three';
import {
  canPunch, eta, fitAt, isClear, isFood, isJunk, isPower, laneX,
} from './game.js';
import { characterOf } from './characters.js';
import { createHud } from './hud.js';
import {
  BAR_HEIGHT, COLOR, CRUMBS, buildBits, buildMarkers, buildShield, buildThing, grown, grownBlock, grownCow, knockThing, liftOf,
} from './models3d.js';
import { LANE_WIDTH } from './moves.js';
import { STEPS, buildPodium, poseOnPodium } from './podium.js';
import { buildRoad } from './road.js';
import { buildRunner } from './runner.js';
import { createStumble, flailing, skipped, tipped } from './stumble.js';

// The 3D view, in metres. You run at z = 0 towards -z; the road moves under you.
const HALF_VIEW = Math.tan((25 * Math.PI) / 180);
// These put the end of the road a fifth of the way down the screen, above your
// head, and your feet just above the bottom edge.
const CAMERA = { y: 2.55, z: 3.35, pitch: -0.273 };
const FOOD_SIZE = 0.28;
const BIT_LIMIT = 90;
const WARN = 1.2; // seconds before something red arrives that your outline lights up
const JUMP_CUE = 0.62; // seconds before a pit that the jump arrow shows
// If the picture stutters, draw the 3D layer with fewer pixels, but never fewer
// than LEAST_LINES rows. The words and score stay sharp.
const SLOW_GAP = 34; // ms between pictures
const CHECK_EVERY = 45; // pictures
const LEAST_LINES = 640;
const TURN = { down: 0, up: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function createRenderer(canvas, hudCanvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.NoToneMapping; // keeps the rule colours exact
  const hud = createHud(hudCanvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#000', 26, 82);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 110);
  camera.rotation.x = CAMERA.pitch;

  let shake = 0;
  let sway = 0;
  let aside = 0; // 0 to 1: the scene slides over and back to make room for the menu
  let sharpness = 1;
  let lastDraw = 0;
  let drawn = 0;
  let slow = 0;
  let stride = 0;
  let idle = 0; // pictures drawn while nothing is coming at you
  let ready = false; // every road is built
  let runner = null; // the character on screen
  let stationAt = null;
  const stumble = createStumble();
  let fall = null; // how a knock has moved you
  let bits = [];
  const shown = new Map(); // game thing -> its model
  const spare = {}; // models waiting to be used again, by kind

  // ---- Light ----

  scene.add(new THREE.HemisphereLight('#f4f2ff', '#6a6490', 2.1));
  const fill = new THREE.DirectionalLight('#ffffff', 1.5);
  fill.position.set(-3, 5, 6);
  // Shines almost straight down, so a shadow marks the spot under each thing.
  const sun = new THREE.DirectionalLight('#ffffff', 1.5);
  sun.position.set(0, 14, -7);
  sun.target.position.set(0, 0, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 2048);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 14, bottom: -14, near: 1, far: 20 });
  const rim = new THREE.DirectionalLight('#ffffff', 1.8);
  rim.position.set(0, 4, -9);
  scene.add(fill, sun, sun.target, rim);

  const road = buildRoad();
  const markers = buildMarkers();
  const crumbs = buildBits(BIT_LIMIT);
  const podium = buildPodium();
  const shield = buildShield();
  scene.add(road.root, markers.root, crumbs, podium.root, shield.root);
  const place = new THREE.Object3D();
  const tint = new THREE.Color();

  function watchSpeed(now, mode) {
    const gap = now - lastDraw;
    lastDraw = now;
    // Only while tracking runs too, and not across a pause such as a hidden tab.
    if ((mode !== 'ready' && mode !== 'play') || gap > 1000) return;
    drawn += 1;
    if (gap > SLOW_GAP) slow += 1;
    if (drawn < CHECK_EVERY) return;
    if (slow > CHECK_EVERY * 0.08) {
      const least = Math.min(1, LEAST_LINES / hudCanvas.height);
      sharpness = Math.max(least, sharpness * 0.8);
    }
    drawn = 0;
    slow = 0;
  }

  function resize(aspect) {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.round(innerWidth * ratio);
    const h = Math.round(innerHeight * ratio);
    const [w3, h3] = [Math.round(w * sharpness), Math.round(h * sharpness)];
    if (canvas.width !== w3 || canvas.height !== h3) gl.setSize(w3, h3, false);
    // In a narrow window, see more height rather than cut off the road's sides.
    const tall = Math.max(1, aspect / (w / h));
    camera.fov = (Math.atan(HALF_VIEW * tall * (1 + aside * 0.22)) * 360) / Math.PI;
    camera.setViewOffset(w, h, -aside * 0.22 * w, 0, w, h);
    hud.resize(w, h, aspect);
  }

  // Where a point on the road lands on the flat layer.
  function onScreen(x, y, z) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    return [((p.x + 1) / 2) * hudCanvas.width, ((1 - p.y) / 2) * hudCanvas.height];
  }

  // ---- You ----

  // Making a character takes a moment, so each is made once and kept.
  const runners = new Map();
  function runnerFor(id) {
    if (!runners.has(id)) {
      const runner = buildRunner(characterOf(id));
      runners.set(id, runner);
      scene.add(runner.root);
    }
    return runners.get(id);
  }

  // ---- Things on the road ----

  function modelFor(thing) {
    let model = shown.get(thing);
    if (!model) {
      model = spare[thing.kind]?.pop() ?? buildThing(thing.kind);
      model.root.rotation.set(0, 0, 0);
      model.spinner?.rotation.set(0, 0, 0);
      shown.set(thing, model);
      scene.add(model.root);
    }
    return model;
  }

  function putAway(keep) {
    for (const [thing, model] of shown) {
      if (keep.includes(thing)) continue;
      shown.delete(thing);
      scene.remove(model.root);
      (spare[thing.kind] ??= []).push(model);
    }
  }

  function drawThing(thing, game, player, now) {
    const model = modelFor(thing);
    const { root } = model;
    const gone = thing.state === 'coming' ? 0 : game.time - thing.stateAt;
    const z = stumble.place(thing, game);
    if (thing.kind === 'cow') {
      const bumped = thing.touchedAt === undefined ? null : game.time - thing.touchedAt;
      const skip = skipped(bumped, thing.side);
      root.position.set(thing.x + skip.x, skip.y, z + skip.z);
      root.scale.setScalar(grownCow(z));
      model.walk({
        way: -thing.side, steps: thing.steps + skip.hop * 5, moving: thing.walking || skip.hop ? 1 : 0, now: calm.matches ? 0 : now,
        stare: bumped === null ? clamp(1.4 - eta(game, thing) * 0.8, 0, 0.75) : 1,
      });
      model.fade(clamp(1 - (z + skip.z - 0.3) * 0.9, 0, 1));
      return;
    }
    if (thing.lanes.length) model.fit(thing.lanes, thing.free, LANE_WIDTH, grownBlock(z));
    if (!isJunk(thing) && !isFood(thing)) {
      root.position.set(0, 0, z);
      const loose = knockThing(model, thing, stumble.push(thing), thing.touchedAt === undefined ? null : game.time - thing.touchedAt);
      model.grow?.(grown(z));
      // Fade out what would fill the screen on its way past the camera.
      model.fade(thing.kind === 'pit' ? 1 : loose.fade * clamp(1 - (z + loose.z - 0.3) * 0.9, 0, 1));
      return;
    }
    const bob = calm.matches ? 0 : Math.sin(now / 160 + thing.at) * 0.04;
    // The golden apple has its own way of standing out far away.
    const far = thing.kind === 'gold' || thing.state === 'smashed' ? 1 : grown(z);
    const big = Math.max(far, thing.kind === 'gold' ? 1.5 : isPower(thing) ? 1.35 : 1);
    const lift = liftOf(far);
    root.scale.setScalar(FOOD_SIZE * big);
    if (isJunk(thing)) {
      if (thing.state === 'smashed') {
        // Knocked back up the road, away from you.
        const away = thing.side;
        root.position.set(thing.x + away * gone * 4.5, thing.y + gone * 4 - gone * gone * 5, -0.4 - gone * 18);
        model.spinner.rotation.set(-gone * 14, 0, -away * gone * 9);
        model.fade(clamp(1.4 - gone * 3.4, 0, 1));
      } else {
        // It waits within reach for a moment, so you can still catch it late.
        root.position.set(thing.x, thing.y + bob + lift, gone ? gone * 9 : Math.min(-0.35, z));
        model.spinner.rotation.set(bob * 3, -clamp((thing.x - player.x) * 0.5, -0.4, 0.4), bob * 3);
        model.fade(gone ? Math.max(0, 0.7 - gone * 5) : 1);
      }
      model.sign.visible = thing.state !== 'smashed';
      model.sign.rotation.z = calm.matches ? 0 : now / 1400;
      return;
    }
    if (thing.state === 'eaten') {
      // It flies up into your mouth.
      const t = clamp(gone * 6, 0, 1);
      root.position.set(player.x, thing.y + (player.p.head.y - thing.y) * t, -0.35);
      root.scale.setScalar(FOOD_SIZE * big * (1 - t * 0.8));
      model.fade(1 - t);
    } else {
      root.position.set(thing.x, thing.y + bob + lift, z);
      model.fade(clamp(1 - (z - 0.2) * 1.4, 0, 1));
    }
    if (!calm.matches) model.spinner.rotation.y = Math.sin(now / 420 + thing.at) * 0.5;
    model.sign.visible = thing.state !== 'eaten';
    if (model.shine) {
      const opacity = thing.state === 'eaten' ? 1 - clamp(gone * 6, 0, 1) : clamp(1 - (z - 0.2) * 1.4, 0, 1);
      model.shine(now, game.time - thing.born, FOOD_SIZE * big, thing.y, clamp(1 + (z + 5) / 25, 0, 1), opacity, calm.matches);
    }
  }

  // ---- Markers ----

  function hideMarkers() {
    for (const m of markers.root.children) m.visible = false;
  }

  function layStrip(strip, lane, from) {
    const front = 0.5;
    strip.visible = true;
    strip.position.set(laneX(lane), 0.022, (from + front) / 2);
    strip.scale.set(LANE_WIDTH * 0.86, Math.max(0.01, front - from), 1);
  }

  // The ring fills up as the food arrives, then flashes white: smash it now.
  function markJunk(thing, game, now) {
    const left = clamp(eta(game, thing) / 1.4, 0, 1);
    const open = canPunch(game, thing);
    const pulse = open && !calm.matches ? 0.06 * Math.sin(now / 35) : 0;
    markers.target.visible = true;
    markers.target.position.set(thing.x, thing.y, -0.3);
    markers.target.scale.setScalar(FOOD_SIZE * (1.65 + pulse));
    markers.rim.color.set(open ? COLOR.white : COLOR.smash);
    markers.rim.opacity = open ? 1 : 0.55 + 0.4 * (1 - left);
    markers.disc.scale.setScalar(clamp(1 - left, 0.02, 1));
    markers.fill.opacity = open ? 0.45 : 0.2;
  }

  function markRed(thing, game, clear) {
    const near = clamp(1 - eta(game, thing) / 2, 0, 1);
    // A blocked lane stays red even once you've left it.
    markers.zone.color.set(clear && thing.kind === 'bar' ? COLOR.safe : COLOR.danger);
    markers.zone.opacity = clear ? 0.4 : 0.35 + 0.35 * near;
    if (thing.lanes.length) thing.lanes.forEach((lane, i) => layStrip(markers.strips[i], lane, stumble.place(thing, game)));
    else if (thing.kind === 'bar') {
      // Get your head under this line.
      markers.line.visible = true;
      markers.line.position.set(0, BAR_HEIGHT, 0);
    }
  }

  function markFood(thing, game, clear) {
    markers.good.opacity = clear ? 0.55 : 0.4;
    layStrip(markers.path, Math.round(thing.x / LANE_WIDTH), stumble.place(thing, game));
  }

  function wayFor(thing, player) {
    if (thing.kind === 'pit') return 'up';
    if (thing.kind === 'bar') return 'down';
    const goal = thing.lanes.length
      ? Math.min(...thing.free.map((l) => Math.abs(laneX(l) - player.x)))
      : Math.abs(thing.x - player.x);
    const to = thing.lanes.length ? thing.free.map(laneX).find((x) => Math.abs(x - player.x) === goal) : thing.x;
    return to < player.x ? 'left' : 'right';
  }

  function showWay(thing, player, clear, now) {
    const u = player.unit;
    const head = player.p.head.y + player.air;
    if (clear) {
      markers.tick.visible = true;
      markers.tick.position.set(player.x, head + u * 1.05, 0);
      markers.tick.scale.setScalar(u * 0.6);
      return;
    }
    const way = wayFor(thing, player);
    const bounce = calm.matches ? 0 : Math.abs(Math.sin(now / 150)) * 0.12;
    const y = player.p.chest.y + player.air;
    const sides = way === 'left' ? [-1] : way === 'right' ? [1] : [-1, 1];
    sides.forEach((s, i) => {
      const arrow = markers.arrows[i];
      arrow.visible = true;
      const sideways = way === 'left' || way === 'right';
      arrow.position.set(player.x + s * (u * 2.1 + (sideways ? bounce : 0)), y + (way === 'up' ? bounce : way === 'down' ? -bounce : 0), 0);
      arrow.rotation.z = TURN[way];
      arrow.scale.setScalar(u * 0.62);
    });
  }

  // What a magnet looks like while it lasts.
  function showMagnet(power, player, now) {
    if (power.magnet <= 0) return;
    markers.pulls.forEach((pull, i) => {
      const t = calm.matches ? i * 0.5 : (now / 900 + i * 0.5) % 1;
      pull.visible = true;
      pull.position.set(player.x, 0.05, 0);
      pull.scale.setScalar(1.7 - t * 1.2);
      pull.material.opacity = Math.min(1, t * 2, power.magnet);
    });
  }

  // Stars circle your head while you find your feet.
  function showStars(player) {
    if (fall.dizzy <= 0) return;
    const head = tipped(fall, player.p.head.y);
    markers.stars.forEach((star, i) => {
      const turn = (i / 4) * Math.PI * 2 + (calm.matches ? 0 : fall.since * 7);
      star.visible = true;
      star.position.set(player.x + player.p.head.x + Math.cos(turn) * 0.42, head.y + 0.36 + Math.sin(turn) * 0.09, head.z + Math.sin(turn) * 0.3);
      star.rotation.z = turn;
      star.scale.setScalar(0.085 * fall.dizzy);
    });
  }

  // ---- Crumbs and sparks ----

  function burst(x, y, colors, count, lift = 0.8) {
    for (let i = 0; i < count && bits.length < BIT_LIMIT; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2.4;
      bits.push({
        color: colors[i % colors.length], x, y, z: -0.3, life: 0.4 + Math.random() * 0.4, size: 0.035 + Math.random() * 0.045,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed + lift, vz: -Math.random() * 3,
        turn: (Math.random() - 0.5) * 14, angle,
      });
    }
  }

  function drawBits(dt) {
    bits = bits.filter((b) => (b.life -= dt) > 0);
    bits.forEach((b, i) => {
      b.vy -= dt * 7;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.angle += b.turn * dt;
      place.position.set(b.x, b.y, b.z);
      place.rotation.set(b.angle, b.angle * 0.7, b.angle * 1.3);
      place.scale.setScalar(b.size * Math.min(1, b.life * 4));
      place.updateMatrix();
      crumbs.setMatrixAt(i, place.matrix);
      crumbs.setColorAt(i, tint.set(b.color));
    });
    crumbs.count = bits.length;
    crumbs.instanceMatrix.needsUpdate = true;
    crumbs.instanceColor.needsUpdate = true;
  }

  const nearestHand = (player, thing) => {
    const far = (hand) => Math.hypot(player.x + hand.x - thing.x, hand.y - thing.y);
    return far(player.p.handL) < far(player.p.handR) ? 'L' : 'R';
  };

  function drawPlay(game, player, now, dt, paused) {
    const coming = game.things.filter((t) => t.state === 'coming' && (isJunk(t) || eta(game, t) > -0.12)).sort((a, b) => a.at - b.at);
    for (const thing of game.things) drawThing(thing, game, player, now);

    // Mark the next thing, and one of another kind if it comes right behind.
    const [next] = coming;
    const marked = next && !paused && eta(game, next) < 2.4 ? [next] : [];
    const after = next && coming.find((t) => t.family !== next.family && t.at - next.at < 0.5 * game.speed);
    if (marked.length && after) marked.push(after);
    let outline = null;
    let near = null;
    for (const thing of marked) {
      const left = eta(game, thing);
      const clear = isClear(thing, player);
      if (isJunk(thing)) {
        markJunk(thing, game, now);
        if (left < 0.45) near = nearestHand(player, thing);
        continue;
      }
      if (isFood(thing)) markFood(thing, game, clear);
      else {
        markRed(thing, game, clear);
        if (left < WARN) outline ??= clear ? COLOR.safe : COLOR.danger;
      }
      // Arrows help the first times you meet each kind. The jump needs good
      // timing, so its arrow always comes, at the moment to go.
      const helped = game.phase === 'practice' || game.phase === 'demo' || thing.isNew;
      const jumpNow = thing.kind === 'pit' && left < JUMP_CUE;
      if (thing === next && (jumpNow || (helped && (thing.kind !== 'pit' || clear) && left < 1.8))) showWay(thing, player, clear, now);
    }

    const rest = game.phase === 'break' ? game.pause : null;
    const moving = dt > 0 && !paused ? Math.min(1, (game.dt ?? 0) / dt) : 0;
    const pace = clamp(game.speed / 8, 0, 1);
    stride += dt * moving * (pace * (8.5 + game.speed * 0.35) + fall.flail * 16);

    // In a break you turn round to see how you have changed.
    const facingUs = rest?.part === 'reveal';
    let { weight } = game;
    if (facingUs) {
      const t = clamp((2 - rest.left) / 1.1, 0, 1);
      weight = rest.from + (rest.to - rest.from) * t * t * (3 - 2 * t);
    }
    runner.reshape(fitAt(weight));
    runner.pose(flailing(player, fall), dt, {
      now, outline: game.tumble ? null : outline, near, pace, stride, facingUs, y: fall.y, z: fall.z, pitch: fall.pitch, roll: fall.roll,
    });
    // Your powers wait during a break, so they don't show then.
    if (!rest) showMagnet(game.power, player, now);
    shield.update(game.power.shield && !rest, player, paused ? 0 : dt, calm.matches);
    showStars(player);
    // Blink while you can't be hit again, once you're back on your feet.
    if (game.time < game.safeUntil && !game.tumble && !calm.matches) runner.root.visible = Math.floor(now / 110) % 2 === 0;
  }

  function moveCamera(dt, target) {
    sway += (target - sway) * Math.min(1, dt * 7);
    shake = Math.max(0, shake - dt * 3);
    const amount = calm.matches ? 0 : shake * shake * 0.14;
    camera.position.set(sway + (Math.random() - 0.5) * amount, CAMERA.y + (Math.random() - 0.5) * amount, CAMERA.z);
    camera.updateMatrixWorld();
  }

  return {
    is3d: true,

    onLost(callback) {
      canvas.addEventListener('webglcontextlost', callback);
    },

    relight(now) {
      hud.relight(now);
    },

    // Make a character ahead of time, so switching to it is instant.
    prepare(id) {
      runnerFor(id);
    },

    clearEffects() {
      bits = [];
      shake = 0;
      stationAt = null;
      stumble.clear();
      shield.clear();
      hud.clearEffects();
    },

    // `player` is where you were when it happened.
    react(event, practising, player, game) {
      const { type, thing } = event;
      const points = practising ? 0 : event.points;
      const above = () => onScreen(player.x, player.p.head.y + player.air + 0.6, 0);
      if (type === 'smash') {
        burst(thing.x, thing.y, CRUMBS[thing.kind], 16);
        runner?.punch(nearestHand(player, thing));
        hud.pow(...onScreen(thing.x, thing.y, -0.3), points || null, false);
        shake = Math.max(shake, 0.3);
      } else if (type === 'gulp') {
        hud.say(...onScreen(thing.x, thing.y, -0.3), 'Missed', '#e4e1f5');
      } else if (type === 'eat') {
        burst(player.x, player.p.head.y, thing.kind === 'gold' ? ['#ffd54a', COLOR.white, COLOR.band] : [COLOR.take, COLOR.takeEdge], thing.kind === 'gold' ? 40 : 6);
        if (event.heals) hud.say(...above(), 'Life back!', COLOR.white);
        else if (points) hud.gain(...above(), points, COLOR.takeEdge);
        else if (!thing.follows) hud.say(...above(), 'Yum', COLOR.takeEdge);
      } else if (type === 'power') {
        burst(player.x, 1.2, [COLOR.take, COLOR.takeEdge, COLOR.white], 22, 1.5);
      } else if (type === 'milestone') {
        const { top, bottom } = characterOf(runner.id).outfit;
        burst(player.x, 1.7, [top, bottom, COLOR.white, COLOR.band], 60, 2.4);
      } else if (type === 'blocked') {
        shield.burst();
        burst(player.x, 1.1, [COLOR.safe, COLOR.white], 20);
        hud.say(...above(), 'Blocked!', COLOR.safe);
        shake = Math.max(shake, 0.4);
      } else if (type === 'clear') {
        hud.say(...above(), event.close ? 'Close one!' : points ? `+${points}` : 'Clear', COLOR.safe);
      } else if (type === 'touch') {
        if (event.shield) {
          shield.hit();
          return;
        }
        if (thing.kind === 'pit') burst(player.x, 0.1, ['#8a5b3c', '#c79a72', '#5a3826'], 26, 2.6);
        else if (thing.kind === 'cow') burst(player.x, 0.7, ['#e9dcc3', COLOR.white], 20, 1.4);
        else burst(player.x, thing.kind === 'bar' ? 1.5 : 0.9, [COLOR.danger, COLOR.white], 24);
        shake = 1;
      } else if (type === 'hit') {
        hud.flash();
      } else if (type === 'break') {
        stationAt = game.dist + game.speed / 3.2 + 1.6;
      } else if (type === 'chosen') {
        stationAt = null;
        hud.wipe();
      }
    },

    // `who` is your character. `crowd` is the top three, best first, on the podium.
    draw({ now, dt, aspect, mode, who, player, game, score, fit = 0, spot, problem, rival, crowd = [] }) {
      watchSpeed(now, mode);
      const playing = Boolean(game) && Boolean(player) && (mode === 'play' || mode === 'start');
      const menu = mode !== 'play' && mode !== 'error';
      const wide = innerWidth / innerHeight > 1.2;
      aside += ((menu && wide ? 1 : 0) - aside) * (lastDraw ? Math.min(1, dt * 6) : 1);
      resize(aspect);
      const route = game?.route ?? 'city';
      road.setRoute(route, scene);
      rim.color.set(road.light(route));
      const frozen = mode === 'play' && problem;
      fall = playing ? stumble.update(game, frozen ? 0 : game.dt ?? 0) : null;
      road.update(game?.dist ?? 0, stationAt, { now, dt, x: playing ? player.x : 0, still: calm.matches });
      if (mode !== 'play' || game?.phase === 'break') {
        idle += 1;
        if (!ready && idle % 12 === 0 && !road.prepare()) {
          // Hand it all to the graphics chip now, so a new road starts without a hitch.
          for (const picture of road.pictures()) gl.initTexture(picture);
          gl.compile(scene, camera);
          ready = true;
        }
      }
      hideMarkers();
      for (const { root } of runners.values()) root.visible = false;
      shield.root.visible = false;
      runner = runnerFor(who);
      podium.root.visible = mode === 'podium';
      putAway(playing ? game.things : []);
      moveCamera(dt, playing ? clamp(player.x * 0.5, -0.8, 0.8) : 0);

      if (playing) drawPlay(game, player, now, dt, frozen);
      else if (mode === 'podium') {
        const z = wide ? -1.6 : -3.4;
        podium.root.position.z = z;
        podium.set(crowd);
        crowd.forEach((one, i) => {
          const each = runnerFor(one.who);
          each.reshape(one.fit);
          each.pose(poseOnPodium(i, now, calm.matches), dt, { now: now + i * 700, facingUs: true, x: STEPS[i].x, y: STEPS[i].high, z });
        });
        if (!calm.matches && Math.random() < dt * 9) burst((Math.random() - 0.5) * 3, 2.6, [COLOR.white, COLOR.band, COLOR.safe, '#ffd54a'], 5, 1);
      } else if (player && menu) {
        // Facing you, like a mirror.
        runner.reshape(fit);
        runner.pose(player, dt, { now, facingUs: true, z: wide ? -0.3 : -1.5 });
      }
      drawBits(dt);
      gl.render(scene, camera);
      hud.draw({ now, dt, mode, score, game: mode === 'play' ? game : null, spot, problem, aspect, rival, middle: playing ? onScreen(player.x, 1, 0)[0] : 0 });
    },
  };
}
