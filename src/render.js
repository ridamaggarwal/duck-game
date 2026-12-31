import {
  canPunch, eta, fitAt, isClear, isFood, isJunk, laneX,
} from './game.js';
import { characterOf } from './characters.js';
import { createHud } from './hud.js';
import {
  BAR_HEIGHT, COLOR, PIT_LENGTH, ROAD, arriving, grown, grownBlock, grownCow, liftOf, paintRays,
} from './models3d.js';
import { LANE_WIDTH } from './moves.js';
import { STEPS, poseOnPodium } from './podium.js';
import { LOOSE, createStumble, flailing, knocked, skipped, tipped } from './stumble.js';

// The flat view, for browsers that can't do 3D. Same road, simpler pictures.
const CAMERA = { y: 2.55, z: 3.35, pitch: 0.273 };
const LENS = 1 / Math.tan((25 * Math.PI) / 180);
const FAR = 60;
const LINES = 540; // the scene is drawn small and stretched, because this view is for slower computers
const PICTURES = {
  burger: '🍔', fries: '🍟', donut: '🍩', pizza: '🍕', soda: '🥤',
  apple: '🍏', carrot: '🥕', broccoli: '🥦', avocado: '🥑', grapes: '🍇', gold: 'gold',
  magnet: '🧲', shield: '🛡️',
};
const LOOKS = {
  city: { sky: '#6b3f9e', ground: '#2b2750', road: '#4c4a6b' },
  park: { sky: '#2f93a3', ground: '#2c6a5a', road: '#5b6472' },
  beach: { sky: '#c26aa8', ground: '#b98f63', road: '#6b6480' },
};

export function createRenderer(canvas, hudCanvas) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(hudCanvas);
  let width = 0;
  let height = 0;
  let scale = 1;
  let middle = 0;
  let sway = 0;
  let stride = 0;
  const stumble = createStumble();
  let fall = null; // how a knock has moved you
  let shattered = 0; // 1 as your shield breaks, down to 0
  let zoom = 1; // flat-layer pixels to one scene pixel

  // A point on the road, in metres, to [x, y, pixels per metre].
  function spot(x, y, z) {
    const [dy, dz] = [y - CAMERA.y, CAMERA.z - Math.min(z, CAMERA.z - 0.6)];
    const [sin, cos] = [Math.sin(CAMERA.pitch), Math.cos(CAMERA.pitch)];
    const away = Math.max(0.3, dz * cos - dy * sin);
    const size = ((height / 2) * LENS * scale) / away;
    return [middle + (x - sway) * size, height / 2 - (dy * cos + dz * sin) * size, size];
  }

  // The same point on the sharper layer that holds the words and score.
  const onHud = (x, y, z) => spot(x, y, z).slice(0, 2).map((n) => n * zoom);

  function patch(points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [x, y, z] of points) ctx.lineTo(...spot(x, y, z).slice(0, 2));
    ctx.closePath();
    ctx.fill();
  }
  const flat = (left, right, near, far, fill, y = 0) => patch([[left, y, near], [right, y, near], [right, y, far], [left, y, far]], fill);
  const upright = (left, right, low, high, z, fill) => patch([[left, low, z], [right, low, z], [right, high, z], [left, high, z]], fill);

  // A board that may have been knocked off and be tumbling away.
  function board(left, right, z, at, from, to, fill) {
    const [cos, sin] = [Math.cos(at.pitch), Math.sin(at.pitch)];
    const corner = (x, high) => [x, at.y + high * cos, z + at.z + high * sin];
    patch([corner(left, from), corner(right, from), corner(right, to), corner(left, to)], fill);
  }

  // Food and arrows are drawn once and reused, because drawing text at a new
  // size for every picture is very slow.
  const stamps = new Map();
  // There is no picture of a golden apple to borrow, and a red one would say "avoid".
  function paintGold(c) {
    const oval = (x, y, wide, tall, fill, turn = 0) => {
      c.fillStyle = fill;
      c.beginPath();
      c.ellipse(x, y, wide, tall, turn, 0, Math.PI * 2);
      c.fill();
    };
    for (const [grow, fill] of [[6, COLOR.ink], [0, '#ffd54a']]) for (const x of [80, 112]) oval(x, 106, 40 + grow, 48 + grow, fill);
    oval(98, 54, 5, 17, '#6b4226', 0.2);
    oval(118, 48, 20, 8, '#3fae4a', -0.45);
    oval(62, 88, 7, 13, COLOR.white, 0.4);
    c.font = '700 58px "Segoe UI Emoji", sans-serif';
    c.fillStyle = COLOR.band;
    c.fillText('\u2665', 96, 112);
  }
  function stamp(text) {
    if (!stamps.has(text)) {
      const c = document.createElement('canvas').getContext('2d');
      c.canvas.width = 192;
      c.canvas.height = 192;
      c.font = '700 128px Bahnschrift, "Segoe UI Emoji", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = COLOR.white;
      if (text === 'gold') paintGold(c);
      else if (text === 'rays') paintRays(c, 192);
      else c.fillText(text, 96, 96);
      stamps.set(text, c.canvas);
    }
    return stamps.get(text);
  }

  function words(text, x, y, z, size) {
    const [sx, sy, metre] = spot(x, y, z);
    const wide = metre * size * 1.5;
    ctx.drawImage(stamp(text), sx - wide / 2, sy - wide / 2, wide, wide);
  }

  function limb(points, thick, color) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [extra, stroke] of [[0.05, COLOR.ink], [0, color]]) {
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      let metre = 1;
      for (const point of points) {
        const [x, y, m] = spot(...point);
        metre = m;
        ctx.lineTo(x, y);
      }
      ctx.lineWidth = (thick + extra) * metre;
      ctx.stroke();
    }
  }

  function blob([x, y, z], wide, tall, color) {
    const [sx, sy, metre] = spot(x, y, z);
    ctx.beginPath();
    ctx.ellipse(sx, sy, wide * metre, tall * metre, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 0.025 * metre;
    ctx.strokeStyle = COLOR.ink;
    ctx.stroke();
  }

  function drawRoad(game) {
    const look = LOOKS[game?.route ?? 'city'];
    const dist = game?.dist ?? 0;
    ctx.fillStyle = look.sky;
    ctx.fillRect(0, 0, width, height);
    const [, horizon] = spot(0, 0, -FAR);
    ctx.fillStyle = look.ground;
    ctx.fillRect(0, horizon, width, height);
    flat(-ROAD, ROAD, 2.4, -FAR, look.road);
    for (const s of [-1, 1]) flat(s * ROAD - 0.05, s * ROAD + 0.05, 2.4, -FAR, COLOR.white);
    for (let z = 3 + (dist % 6) - 6; z > -FAR; z -= 6) {
      for (const s of [-1, 1]) flat(s * (LANE_WIDTH / 2) - 0.04, s * (LANE_WIDTH / 2) + 0.04, Math.min(2.4, z), z - 3, 'rgba(255,255,255,.7)');
    }
  }

  function drawThing(thing, game, player) {
    const z = stumble.place(thing, game);
    if (z > (thing.state === 'hit' ? 2.2 : 1.2) || z < -FAR) return;
    if (thing.state === 'smashed') return;
    const hit = thing.touchedAt !== undefined;
    const far = grown(z);
    const push = (kind) => knocked(kind, stumble.push(thing), hit ? game.time - thing.touchedAt : null);
    if (thing.kind === 'pit') {
      const half = (PIT_LENGTH / 2) * (1 + (far - 1) * 0.6);
      flat(-ROAD, ROAD, z + half + 0.12, z - half - 0.12, COLOR.danger);
      flat(-ROAD, ROAD, z + half, z - half, '#0a0610');
      const tall = Math.min(1.9, far);
      for (const s of [-1, 1]) {
        const x = s * (ROAD + 0.2 + 0.32 * (tall - 1));
        upright(x - 0.32 * tall, x + 0.32 * tall, 0.7 * tall, 1.4 * tall, z, COLOR.danger);
        words('↑', x, 1.05 * tall, z, 0.6 * tall);
      }
    } else if (thing.kind === 'bar') {
      for (const s of [-1, 1]) upright(s * ROAD - 0.06, s * ROAD + 0.06, 0, BAR_HEIGHT + 0.7 * far, z, COLOR.white);
      const at = push('bar');
      board(-ROAD, ROAD, z, at, -LOOSE.bar.half, LOOSE.bar.half * (2 * far - 1), COLOR.danger);
      if (!hit) for (const x of [-1.5, 0, 1.5]) words('↓', x, BAR_HEIGHT + 0.36 * far, z, 0.6 * far);
    } else if (thing.kind === 'cow') {
      const skip = skipped(hit ? game.time - thing.touchedAt : null, thing.side);
      const step = thing.walking ? Math.abs(Math.sin(thing.steps * 5)) * 0.05 : 0;
      const size = grownCow(z);
      const [x, y, metre] = spot(thing.x + skip.x, 0.72 * size + skip.y + step, z + skip.z);
      const wide = metre * 2.1 * size;
      ctx.save();
      ctx.translate(x, y);
      if (thing.side < 0) ctx.scale(-1, 1); // the picture faces left
      ctx.drawImage(stamp('🐄'), -wide / 2, -wide / 2, wide, wide);
      ctx.restore();
    } else if (thing.kind === 'block') {
      const [wide, high] = grownBlock(z);
      const half = 0.68 * wide;
      for (const lane of thing.lanes) {
        const x = laneX(lane);
        const [to] = [...thing.free].sort((a, b) => Math.abs(a - lane) - Math.abs(b - lane));
        const struck = lane === thing.struck;
        const at = struck ? push('block') : knocked('block', 0, null);
        const up = (y) => (y + 0.62) * high - 0.62; // it grows from the ground
        board(x - half, x + half, z, at, -0.62, up(0.63), COLOR.danger);
        board(x - half, x + half, z, at, up(-0.42), up(-0.27), COLOR.white);
        if (!(hit && struck)) words(to < lane ? '←' : '→', x, 0.92 * high, z, Math.min(1.05, 0.8 * high));
      }
    } else if (thing.state === 'coming') {
      const junk = isJunk(thing);
      const near = junk ? Math.min(-0.35, z) : z;
      const gold = thing.kind === 'gold';
      const { drop, size, beam } = gold ? arriving(game.time - thing.born) : { drop: 0, size: 1, beam: 0 };
      const away = gold ? Math.min(1, Math.max(0, (-near - 5) / 25)) : 0;
      const big = gold ? 1.5 * size * (1 + away * 0.8) : far;
      const high = thing.y + (gold ? drop : liftOf(far));
      const [x, y, metre] = spot(thing.x, high, near);
      if (gold) {
        const [, floor] = spot(thing.x, 0, near);
        const light = ctx.createLinearGradient(0, floor - metre * 7, 0, floor);
        light.addColorStop(0, 'rgba(255,236,160,0)');
        light.addColorStop(1, `rgba(255,240,180,${0.6 * beam * Math.min(1, Math.max(0.15, -near / 14))})`);
        ctx.fillStyle = light;
        ctx.fillRect(x - metre * 0.6, floor - metre * 7, metre * 1.2, metre * 7);
        const wide = metre * 2.9 * size * (1 + away * 1.4);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(game.time * 0.6);
        ctx.drawImage(stamp('rays'), -wide / 2, -wide / 2, wide, wide);
        ctx.restore();
      }
      ctx.beginPath();
      if (junk) {
        for (let i = 0; i < 24; i += 1) {
          const [a, r] = [(i / 24) * Math.PI * 2, metre * big * (i % 2 ? 0.31 : 0.42)];
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.closePath();
      } else ctx.arc(x, y, metre * 0.36 * big, 0, Math.PI * 2);
      ctx.fillStyle = junk ? (canPunch(game, thing) ? COLOR.white : COLOR.smash) : COLOR.take;
      ctx.fill();
      words(PICTURES[thing.kind], thing.x, high, near, 0.42 * big);
    } else if (thing.state === 'eaten') {
      words(PICTURES[thing.kind], player.x, player.p.head.y, -0.3, 0.3);
    }
  }

  function drawPlayer(player, { who, fit, pace = 0, outline = null, x = 0, y = 0, z = 0, pitch = 0, back = false }) {
    const { skin, hair, band, hairstyle, top: cut, bottom: legs, sock, shoe, outfit } = characterOf(who);
    const { top, bottom, hood } = outfit;
    const { p, unit: u } = player;
    const put = (px, high) => {
      const to = tipped({ pitch, y: y + player.air, z }, high);
      return [player.x + x + px, to.y, to.z];
    };
    const at = (q, dx = 0, dy = 0) => put(q.x + dx, q.y + dy);
    const belly = u * (1.75 - fit * 0.8);
    const [sleeves, long] = [['jacket', 'hoodie', 'suit'].includes(cut), ['leggings', 'trackpants'].includes(legs)];
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const step = stride + (s < 0 ? 0 : Math.PI);
      const lift = player.airborne ? 0.5 : Math.max(0, -Math.sin(step)) * 0.8 * pace;
      const foot = put(p.hips.x + s * u * 0.35, u * (0.15 + lift));
      const hip = at(p.hips, s * u * 0.28);
      const knee = [hip[0] + s * u * 0.15, (hip[1] + foot[1]) / 2, (hip[2] + foot[2]) / 2];
      limb([hip, knee, foot], u * (0.5 - fit * 0.12), long ? bottom : legs === 'suitlegs' ? sock : skin);
      blob(foot, u * 0.24, u * 0.18, shoe);
      if (!long) limb([hip, put(p.hips.x + s * u * 0.33, p.hips.y - u * 0.45)], u * (0.8 - fit * 0.2), bottom);
      limb([at(p[`sh${side}`]), at(p[`el${side}`]), at(p[`wr${side}`])], u * 0.32, sleeves ? top : skin);
    }
    const trunk = put((p.chest.x + p.hips.x) / 2, (p.chest.y + p.hips.y) / 2);
    const tall = Math.max(u * 0.5, (p.chest.y - p.hips.y) * 0.62);
    if (outline) blob(trunk, belly / 2 + u * 0.14, tall + u * 0.14, outline);
    blob(trunk, belly / 2, tall, top);

    // The head, from behind while you run and from the front otherwise.
    const head = (dx, dy, wide, high, color) => blob(at(p.head, dx * u, dy * u), wide * u, high * u, color);
    const strap = (dy, thick, color) => limb([at(p.head, -u * 0.3, dy * u), at(p.head, u * 0.3, dy * u)], u * thick, color);
    if (hairstyle === 'curly') head(0, 0.06, 0.68, 0.64, hair);
    const covered = { short: hair, braids: hair, curly: hair, cap: hair, duck: hood, bald: skin }[hairstyle];
    head(0, 0, 0.43, 0.46, covered);
    if (!back) {
      head(0, -0.08, 0.34, 0.34, skin);
      for (const s of [-1, 1]) head(s * 0.13, -0.04, 0.035, 0.05, '#1a1430');
      if (hairstyle === 'bald') head(0, -0.22, 0.15, 0.05, hair);
    } else if (hairstyle === 'bald') strap(-0.08, 0.2, hair);
    if (hairstyle === 'short' || hairstyle === 'curly') strap(0.16, 0.16, band);
    if (hairstyle === 'cap') head(0, 0.2, 0.44, 0.28, band);
    if (hairstyle === 'duck') {
      head(0, 0.5, 0.06, 0.14, hood);
      if (!back) head(0, 0.14, 0.2, 0.07, band);
    }
    if (hairstyle === 'braids') {
      strap(0.18, 0.1, band);
      const out = back ? 0.28 : 0.45; // beside the face, not over it
      for (const s of [-1, 1]) limb([at(p.head, s * u * out, -u * 0.1), at(p.head, s * u * (out + 0.06), -u * 0.95)], u * 0.15, hair);
    }
    for (const side of ['L', 'R']) blob(at(p[`hand${side}`]), u * 0.25, u * 0.25, skin);
  }

  // A dome that is clear in the middle and bright at the edge. `broken` runs from 0 to 1.
  function drawShield(player, broken) {
    const tall = ((player.p.head.y + 0.5) / 2) * 1.05;
    const [x, y, metre] = spot(player.x, player.air + tall, 0);
    ctx.save();
    ctx.globalAlpha = 1 - broken;
    ctx.translate(x, y);
    ctx.scale(metre * 0.76 * (1 + broken * 0.7), metre * tall * (1 + broken * 0.5));
    const glow = ctx.createRadialGradient(0, 0, 0.45, 0, 0, 1);
    glow.addColorStop(0, 'rgba(127,230,255,.06)');
    glow.addColorStop(0.75, 'rgba(127,230,255,.24)');
    glow.addColorStop(1, 'rgba(220,250,255,.85)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 0.022;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    if (broken) ctx.setLineDash([0.22, 0.16]);
    ctx.beginPath();
    for (const wide of [0.4, 0.8, 1]) {
      ctx.moveTo(wide, 0);
      ctx.ellipse(0, 0, wide, 1, 0, 0, Math.PI * 2);
    }
    for (const high of [-0.5, 0, 0.5]) {
      const half = Math.sqrt(1 - high * high);
      ctx.moveTo(half, high);
      ctx.ellipse(0, high, half, 0.12 * half, 0, 0, Math.PI);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPodium(crowd, now, z) {
    crowd.map((one, i) => [one, i]).reverse().forEach(([one, i]) => {
      const { x, high } = STEPS[i];
      upright(x - 0.6, x + 0.6, 0, high, z, ['#7a4be0', '#2f7de0', '#c13fa8'][i]);
      words(String(one.place), x, high / 2, z, Math.min(0.36, high * 0.8));
      drawPlayer(poseOnPodium(i, now, false), { ...one, x, y: high, z });
    });
  }

  return {
    is3d: false,
    relight: (now) => hud.relight(now),
    clearEffects() {
      stumble.clear();
      shattered = 0;
      hud.clearEffects();
    },
    prepare() {}, // nothing here takes long to make

    react(event, practising, player) {
      const { type, thing } = event;
      const points = practising ? 0 : event.points;
      const above = () => onHud(player.x, player.p.head.y + player.air + 0.6, 0);
      if (type === 'smash') hud.pow(...onHud(thing.x, thing.y, -0.3), points || null, false);
      else if (type === 'gulp') hud.say(...onHud(thing.x, thing.y, -0.3), 'Missed', '#e4e1f5');
      else if (type === 'eat') {
        if (points) hud.gain(...above(), points, COLOR.takeEdge);
        else if (!thing.follows) hud.say(...above(), event.heals ? 'Life back!' : 'Yum', COLOR.takeEdge);
      }
      else if (type === 'clear') hud.say(...above(), event.close ? 'Close one!' : points ? `+${points}` : 'Clear', COLOR.safe);
      else if (type === 'blocked') {
        shattered = 1;
        hud.say(...above(), 'Blocked!', COLOR.safe);
      }
      else if (type === 'hit') hud.flash();
      else if (type === 'chosen') hud.wipe();
    },

    draw({ now, dt, aspect, mode, who, player, game, score, fit = 0, spot: seen, problem, rival, crowd = [] }) {
      const ratio = Math.min(devicePixelRatio || 1, 1.5);
      const [w, h] = [Math.round(innerWidth * ratio), Math.round(innerHeight * ratio)];
      zoom = Math.max(1, h / LINES);
      width = Math.round(w / zoom);
      height = Math.round(h / zoom);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      scale = Math.min(1, width / height / aspect);
      const menu = mode !== 'play';
      const wide = width / height > 1.2;
      middle = width * (menu && wide ? 0.72 : 0.5);
      hud.resize(w, h, aspect);
      const playing = Boolean(game) && Boolean(player) && (mode === 'play' || mode === 'start');
      sway += ((playing ? player.x * 0.5 : 0) - sway) * Math.min(1, dt * 7);
      fall = playing ? stumble.update(game, mode === 'play' && problem ? 0 : game.dt ?? 0) : null;
      drawRoad(game);
      if (playing) {
        const coming = game.things.filter((t) => t.state === 'coming' && (isJunk(t) || eta(game, t) > -0.12)).sort((a, b) => a.at - b.at);
        const [next] = coming;
        let outline = null;
        if (next && !isJunk(next) && eta(game, next) < 2.4) {
          const clear = isClear(next, player);
          const z = Math.max(-FAR, stumble.place(next, game));
          ctx.globalAlpha = 0.4;
          if (isFood(next)) flat(next.x - 0.6, next.x + 0.6, 0.5, z, COLOR.take);
          for (const lane of next.lanes) flat(laneX(lane) - 0.6, laneX(lane) + 0.6, 0.5, z, COLOR.danger);
          ctx.globalAlpha = 1;
          if (!isFood(next) && eta(game, next) < 1.2) outline = clear ? COLOR.safe : COLOR.danger;
        }
        const pace = Math.min(1, game.speed / 8);
        stride += dt * (problem ? 0 : 1) * (pace * (8.5 + game.speed * 0.35) + fall.flail * 16);
        const order = [...game.things].sort((a, b) => b.at - a.at);
        const behindYou = (thing) => thing.kind === 'pit' || stumble.place(thing, game) <= 0 || thing.state === 'hit';
        for (const thing of order) if (behindYou(thing)) drawThing(thing, game, player);
        if (game.tumble || game.time >= game.safeUntil || Math.floor(now / 110) % 2 === 0) {
          ctx.save();
          if (fall.y < 0) { // the near edge of the pit hides the rest of you
            ctx.beginPath();
            ctx.rect(0, 0, width, spot(0, 0, PIT_LENGTH / 2)[1]);
            ctx.clip();
            ctx.globalAlpha = Math.max(0, 1 + fall.y / 1.7); // into the dark
          }
          drawPlayer(flailing(player, fall), { who, fit: fitAt(game.weight), pace, outline: game.tumble ? null : outline, y: fall.y, z: fall.z, pitch: fall.pitch, back: true });
          ctx.restore();
          if (fall.dizzy > 0.3) {
            const head = tipped(fall, player.p.head.y);
            for (let i = 0; i < 4; i += 1) {
              const turn = (i / 4) * Math.PI * 2 + fall.since * 7;
              words('★', player.x + player.p.head.x + Math.cos(turn) * 0.42, head.y + 0.36 + Math.sin(turn) * 0.1, head.z, 0.16);
            }
          }
        }
        shattered = Math.max(0, shattered - dt * 2.4);
        const resting = game.phase === 'break';
        if ((game.power.shield && !resting) || shattered > 0) drawShield(player, game.power.shield ? 0 : 1 - shattered);
        for (const thing of order) if (!behindYou(thing)) drawThing(thing, game, player);
      } else if (mode === 'podium') drawPodium(crowd, now, wide ? -1.6 : -3.4);
      else if (player && menu) drawPlayer(player, { who, fit, z: -0.3 });
      hud.draw({ now, dt, mode, score, game: mode === 'play' ? game : null, spot: seen, problem, aspect, rival, middle: playing ? onHud(player.x, 1, 0)[0] : 0 });
    },
  };
}
