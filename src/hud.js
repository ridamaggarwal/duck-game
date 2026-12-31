import {
  BREAK, LAST_LEVEL, LIVES, MAX_STREAK, POWERS, ROUTES, weightOf,
} from './game.js';
import { COLOR } from './models3d.js';

// The flat layer over the 3D view: neon sign, score, lives, streak and pop-ups.
const GLYPHS = {
  0: [0.6, 'M.3 0C.05 0 0 .2 0 .5S.05 1 .3 1 .6 .8 .6 .5 .55 0 .3 0Z'],
  1: [0.4, 'M.05 .2L.3 0V1'],
  2: [0.6, 'M.02 .25C.05-.08 .58-.08 .58 .28C.58 .55 .1 .7 .02 1H.6'],
  3: [0.6, 'M.04 .1C.2-.05 .56-.03 .56 .25C.56 .42 .4 .48 .25 .48C.45 .48 .6 .56 .6 .74C.6 1.05 .15 1.07 0 .86'],
  4: [0.6, 'M.45 1V0L0 .68H.6'],
  5: [0.6, 'M.55 0H.1L.05 .45C.25 .32 .6 .36 .6 .67C.6 1.05 .15 1.08 0 .88'],
  6: [0.6, 'M.5 .02C.2 .1 0 .4 0 .68C0 1.1 .6 1.1 .6 .68C.6 .32 .08 .32 .01 .62'],
  7: [0.6, 'M0 0H.6L.2 1'],
  8: [0.6, 'M.3 .47C.02 .47 .02 0 .3 0S.58 .47 .3 .47C-.08 .47-.08 1 .3 1S.68 .47 .3 .47'],
  9: [0.6, 'M.1 .98C.4 .9 .6 .6 .6 .32C.6-.1 0-.1 0 .32C0 .68 .52 .68 .59 .38'],
  '+': [0.5, 'M.25 .3V.8M0 .55H.5'],
  D: [0.62, 'M0 0V1H.2C.8 1 .8 0 .2 0Z'],
  U: [0.62, 'M0 0V.65C0 1.12 .62 1.12 .62 .65V0'],
  C: [0.62, 'M.62 .18C.45-.1 0-.05 0 .5S.45 1.1 .62 .82'],
  K: [0.62, 'M0 0V1M.58 0L.02 .55M.2 .4L.62 1'],
  '!': [0.16, 'M.08 0V.66M.08 .94V1'],
};
for (const glyph of Object.values(GLYPHS)) glyph[1] = new Path2D(glyph[1]);

const NUMBERS = 0.094; // height of your weight, as a share of the screen: readable from 2 metres
const HEART = new Path2D('M0 .45C-.62 .02-.6-.45-.27-.45C-.1-.45 0-.32 0-.22C0-.32 .1-.45 .27-.45C.6-.45 .62 .02 0 .45Z');
const POWER_ICONS = {
  magnet: [new Path2D('M-.28 .34V-.04A.28 .28 0 0 1 .28-.04V.34'), COLOR.take],
  shield: [new Path2D('M0-.42L.36-.28V.02C.36 .26 .16 .38 0 .45C-.16 .38-.36 .26-.36 .02V-.28Z'), COLOR.safe],
};
const BARRIER = new Path2D('M-1.5-.3H1.5V.3H-1.5Z');
const STRIPES = new Path2D('M-1.05-.3L-1.3 .3M-.35-.3L-.6 .3M.35-.3L.1 .3M1.05-.3L.8 .3');

// Stacked strokes, widest and faintest first: [times tube width, opacity].
const GLOW = [
  [9, 0.012], [7.8, 0.014], [6.7, 0.017], [5.7, 0.02], [4.8, 0.025], [4, 0.032],
  [3.3, 0.04], [2.7, 0.052], [2.1, 0.07], [1.5, 0.12], [1, 0.9],
];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let scale = 1; // pixels per screen height
  let popups = [];
  let hurt = 0;
  let litFrom = 0;
  let wipe = 0;
  let scales = null; // the weight on show, and the latest jump in it

  // Run `paint` with the origin at (x, y) and `size` pixels to one unit.
  function at(x, y, size, angle, paint) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    paint();
    ctx.restore();
  }

  function shape(path, fill, edge, thick) {
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.strokeStyle = edge;
    ctx.lineWidth = thick;
    ctx.stroke(path);
  }

  function tube(path, color, thick, { zoom = 1, power = 1, lit = true } = {}) {
    const stroke = path ? () => ctx.stroke(path) : () => ctx.stroke();
    const base = thick / zoom;
    if (!lit) {
      ctx.globalAlpha = power;
      ctx.strokeStyle = COLOR.unlit;
      ctx.lineWidth = base * 0.7;
      stroke();
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    for (const [wide, alpha] of GLOW) {
      ctx.globalAlpha = alpha * power;
      ctx.lineWidth = base * wide;
      stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.85 * power;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = base * 0.32;
    stroke();
    ctx.globalAlpha = 1;
  }

  function measure(text, size) {
    return [...text].reduce((sum, c) => sum + (GLYPHS[c][0] + 0.22) * size, -0.22 * size);
  }

  function write(text, x, y, size, color, options = {}) {
    let left = x - measure(text, size) * (options.align ?? 0);
    for (const c of text) {
      const [w, path] = GLYPHS[c];
      at(left, y, size, 0, () => tube(path, color, size * 0.1, { ...options, zoom: size }));
      left += (w + 0.22) * size;
    }
  }

  // Big rounded words that read over anything.
  function letter(text, x, y, size, color) {
    ctx.font = `700 ${size}px Bahnschrift, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = size * 0.22;
    ctx.strokeStyle = COLOR.ink;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function label(text, x, y, size, color, align = 'center') {
    ctx.font = `600 ${size}px Bahnschrift, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = size * 0.24;
    ctx.strokeStyle = COLOR.ink;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // Every digit gets the same room, so a changing number never shakes. Returns its width.
  function digits(text, x, y, size, color) {
    ctx.font = `700 ${size}px Bahnschrift, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const [wide, dot] = [ctx.measureText('0').width, ctx.measureText('.').width];
    const spots = [];
    let left = x;
    for (const c of text) {
      const w = c === '.' ? dot : wide;
      spots.push([c, left + w / 2]);
      left += w;
    }
    ctx.lineWidth = size * 0.22;
    ctx.strokeStyle = COLOR.ink;
    for (const [c, at] of spots) ctx.strokeText(c, at, y);
    ctx.fillStyle = color;
    for (const [c, at] of spots) ctx.fillText(c, at, y);
    return left - x;
  }

  // A break: a ring to breathe with, then a choice of two roads. `middle` is where you are on screen.
  function drawBreak(rest, middle) {
    if (rest.part === 'breathe') {
      const [x, y, most] = [middle, height * 0.6, scale * 0.36];
      const r = most * (0.45 + 0.55 * rest.guide);
      ctx.lineWidth = scale * 0.006;
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.arc(x, y, most, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = scale * (0.012 + 0.016 * Math.max(0, rest.match));
      ctx.strokeStyle = COLOR.safe;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      const beat = 1 + 0.16 * Math.max(0, Math.sin((performance.now() / 60000) * rest.heart * Math.PI * 2));
      const side = Math.max(scale * 0.12, x - most - scale * 0.14); // the drinks are on your right
      at(side, y - scale * 0.03, scale * 0.09 * (calm.matches ? 1 : beat), 0, () => shape(HEART, COLOR.band, COLOR.white, 0.07));
      label(String(Math.round(rest.heart)), side, y + scale * 0.07, scale * 0.065, COLOR.white);
      label('heart rate', side, y + scale * 0.12, scale * 0.034, COLOR.white);
    }
    if (rest.part !== 'choose') return;
    const [w, h] = [Math.min(scale * 0.46, width * 0.3), scale * 0.24];
    rest.roads.forEach((road, i) => {
      const picked = rest.pick === i;
      const x = width / 2 + (i ? 1 : -1) * (scale * 0.32 + w / 2);
      const y = height * 0.42;
      ctx.fillStyle = picked ? COLOR.suit : 'rgba(8,8,24,.72)';
      ctx.strokeStyle = picked ? COLOR.white : 'rgba(255,255,255,.4)';
      ctx.lineWidth = scale * (picked ? 0.01 : 0.004);
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, scale * 0.03);
      ctx.fill();
      ctx.stroke();
      label(i ? 'Right' : 'Left', x, y - h * 0.3, scale * 0.032, COLOR.white);
      label(ROUTES[road].name, x, y, scale * 0.05, COLOR.white);
      label(ROUTES[road].hint, x, y + h * 0.28, scale * 0.03, COLOR.white);
      if (!picked) return;
      ctx.fillStyle = COLOR.white;
      ctx.fillRect(x - w * 0.42, y + h / 2 - scale * 0.02, w * 0.84 * Math.max(0, rest.left / BREAK.choose), scale * 0.008);
    });
  }

  // Hides the moment one road becomes the next.
  function drawWipe(dt) {
    if (wipe <= 0) return;
    ctx.fillStyle = `rgba(10,10,32,${Math.min(1, wipe)})`;
    ctx.fillRect(0, 0, width, height);
    wipe -= dt * 1.8;
  }

  // A comic-book burst for a clean hit.
  function star(turn) {
    ctx.beginPath();
    for (let i = 0; i < 22; i += 1) {
      const a = turn + (i / 22) * Math.PI * 2;
      const r = i % 2 ? 0.66 : 1 + 0.14 * Math.sin(i * 5);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.82);
    }
    ctx.closePath();
    ctx.fillStyle = COLOR.white;
    ctx.fill();
    ctx.strokeStyle = COLOR.ink;
    ctx.lineWidth = 0.09;
    ctx.stroke();
  }

  function drawPopups(dt) {
    popups = popups.filter((p) => (p.life -= dt) > 0);
    for (const p of popups) {
      p.age = (p.age ?? 0) + dt;
      ctx.globalAlpha = Math.min(1, p.life * 8);
      const grow = calm.matches ? 1 : Math.min(1, 0.4 + p.age * 9) * (1 + 0.25 * Math.exp(-p.age * 14));
      if (p.pow) {
        at(p.x, p.y, scale * 0.105 * grow, 0, () => star(p.turn));
        letter('POW!', p.x, p.y, scale * 0.062 * grow, COLOR.band);
        if (p.heals) at(p.x, p.y - scale * 0.13, scale * 0.09, 0, () => shape(HEART, COLOR.band, COLOR.white, 0.08));
        else if (p.points) letter(`+${p.points}`, p.x, p.y + scale * 0.115, scale * 0.05, COLOR.white);
      } else {
        p.y -= dt * 0.07 * scale;
        letter(p.text, p.x, p.y, scale * 0.06 * grow, p.color);
      }
    }
    ctx.globalAlpha = 1;
  }

  // A little picture of what the camera sees, with you in it.
  function drawSpot(spot, problem, aspect) {
    const h = scale * 0.17;
    const w = h * aspect;
    const [x, y] = [width - w - scale * 0.05, scale * 0.05];
    ctx.fillStyle = 'rgba(8,8,24,.72)';
    ctx.strokeStyle = problem ? COLOR.white : COLOR.safe;
    ctx.lineWidth = scale * 0.005;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, scale * 0.014);
    ctx.fill();
    ctx.stroke();
    if (spot) {
      ctx.save();
      ctx.clip();
      const u = spot.unit * h;
      ctx.translate(x + spot.x * w, y + spot.y * h);
      ctx.fillStyle = problem ? '#c9c6e6' : COLOR.safe;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-u * 0.6, u * 0.52, u * 1.2, u * 1.7, u * 0.35);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-u * 0.42, u * 1.9, u * 0.84, u * 2.4, u * 0.2);
      ctx.fill();
      ctx.restore();
    }
    ctx.font = `500 ${scale * 0.022}px Bahnschrift, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#d9d6f2';
    ctx.fillText('What the camera sees', x + w, y + h + scale * 0.012);
  }

  // The edges of the screen flash red when something hits you.
  function drawHurt(dt) {
    if (hurt <= 0) return;
    hurt = Math.max(0, hurt - dt * 1.6);
    const edge = ctx.createRadialGradient(width / 2, height / 2, height * 0.35, width / 2, height / 2, width * 0.7);
    edge.addColorStop(0, 'rgba(232,50,42,0)');
    edge.addColorStop(1, `rgba(232,50,42,${0.55 * hurt})`);
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
  }

  // Your weight. The number rolls instead of jumping, and food shows what it did.
  function drawWeight(game, dt, x, y) {
    if (scales?.game !== game) scales = { game, shown: game.weight, last: game.weight, jump: 0, left: 0 };
    const change = game.weight - scales.last;
    scales.last = game.weight;
    scales.left -= dt;
    if (Math.abs(change) > 0.06) { // running alone never changes it this fast
      scales.jump = (scales.left > 0 && Math.sign(scales.jump) === Math.sign(change) ? scales.jump : 0) + change;
      scales.left = 1.1;
    }
    scales.shown += (game.weight - scales.shown) * (1 - Math.exp(-dt * 7));
    const size = scale * NUMBERS;
    const wide = digits(scales.shown.toFixed(1), x, y, size, COLOR.white);
    label('kg', x + wide + size * 0.16, y + size * 0.13, size * 0.55, COLOR.white, 'left');
    if (scales.left <= 0) return;
    ctx.globalAlpha = Math.min(1, scales.left * 4);
    const text = `${scales.jump < 0 ? '−' : '+'}${Math.abs(scales.jump).toFixed(1)}`;
    label(text, x + wide + size * 1, y, size * 0.7, scales.jump < 0 ? COLOR.safe : COLOR.smash, 'left');
    ctx.globalAlpha = 1;
  }

  // The power-ups you have, under your lives. The ring shows the time left.
  function drawPowers(power, right, top) {
    const r = scale * 0.055;
    let x = right - r;
    for (const [kind, [path, color]] of Object.entries(POWER_ICONS)) {
      const left = power[kind];
      if (!left) continue;
      const share = kind === 'shield' ? 1 : left / POWERS[kind];
      const y = top + r;
      ctx.fillStyle = 'rgba(8,8,24,.75)';
      ctx.beginPath();
      ctx.arc(x, y, r * 1.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = scale * 0.011;
      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
      ctx.stroke();
      at(x, y, r * 1.25, 0, () => {
        ctx.fillStyle = COLOR.white;
        ctx.strokeStyle = COLOR.white;
        ctx.lineWidth = 0.2;
        if (kind === 'magnet') {
          ctx.lineCap = 'butt';
          ctx.stroke(path);
        } else ctx.fill(path);
      });
      x -= r * 2.6;
    }
  }

  // Darker behind the numbers and lives, so signs and sky never drown them.
  function shadeCorners() {
    for (const x of [0, width]) {
      const shade = ctx.createRadialGradient(x, 0, 0, x, 0, scale * 0.62);
      shade.addColorStop(0, 'rgba(10,10,32,.82)');
      shade.addColorStop(0.55, 'rgba(10,10,32,.6)');
      shade.addColorStop(1, 'rgba(10,10,32,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(x ? width - scale * 0.62 : 0, 0, scale * 0.62, scale * 0.62);
    }
  }

  function drawScoreboard(game, dt, rival) {
    shadeCorners();
    const size = scale * NUMBERS;
    const pad = scale * 0.045;
    digits(String(game.score), pad, pad + size * 0.55, size * 1.3, COLOR.suitEdge);
    for (let i = 0; i < LIVES; i += 1) {
      const full = i < game.lives;
      at(width - pad - size * (0.5 + i * 1.15), pad + size * 0.5, size, 0, () => {
        shape(HEART, full ? COLOR.band : 'rgba(0,0,0,.35)', full ? COLOR.white : COLOR.unlit, 0.07);
      });
    }
    drawWeight(game, dt, pad, pad + size * 1.9);
    // Something to read while you rest. The two roads need the room when you choose.
    if (game.phase === 'break' && game.pause?.part !== 'choose') {
      label(game.level < LAST_LEVEL ? `Next goal: ${weightOf(game.level + 1)} kg` : 'Fully fit!', pad, pad + size * 2.85, scale * 0.052, COLOR.white, 'left');
    }
    // In a party, the score to beat goes under your lives.
    if (rival) label(rival.beaten ? 'You’re in the lead' : `Beat ${rival.name}: ${rival.score}`, width - pad, pad + size * 1.5, scale * 0.055, rival.beaten ? COLOR.safe : COLOR.white, 'right');
    drawPowers(game.power, width - pad, pad + size * (rival ? 2 : 1.3));
    if (game.streak < 2 || game.phase === 'break') return;
    // The streak: how much each smash is multiplied by.
    const pip = scale * 0.035;
    const top = pad + size * 2.6;
    label(`x${game.streak}`, pad, top + size * 0.45, size * 0.95, COLOR.smash, 'left');
    for (let i = 0; i < MAX_STREAK; i += 1) {
      ctx.beginPath();
      const x = pad + i * pip * 1.3;
      ctx.moveTo(x, top + size * 1.1);
      ctx.lineTo(x + pip, top + size * 1.1);
      tube(null, COLOR.smash, scale * 0.008, { lit: i < game.streak });
    }
  }

  // In a wide window the title sits on the left, above the menu.
  const wide = () => width / height > 1.2;
  const title = () => (wide()
    ? { size: Math.min(height * 0.25, width * 0.115), top: height * 0.13 }
    : { size: Math.min(height * 0.2, width * 0.17), top: height * 0.07 });

  // The sign on the start screen lives up to its name: letters duck under a barrier.
  function drawSign(now) {
    const { size, top } = title();
    const text = 'DUCK!';
    const cycle = ((now - litFrom) / 1000) % 5;
    const flying = !calm.matches && cycle > 2.6 && cycle < 4.2;
    const across = wide() ? width * 0.06 + measure(text, size) + size : width + size;
    const barrierX = -size + ((cycle - 2.6) / 1.6) * (across + size);
    let x = wide() ? width * 0.06 : (width - measure(text, size)) / 2;
    [...text].forEach((c, i) => {
      const [w, path] = GLYPHS[c];
      const near = flying ? Math.max(0, 1 - Math.abs(barrierX - x - (w * size) / 2) / (size * 1.15)) : 0;
      const squash = 1 - 0.55 * Math.min(1, near * 1.7);
      const since = now - litFrom - i * 170;
      const lit = calm.matches || (since > 0 && !(since > 70 && since < 150));
      ctx.save();
      ctx.translate(x, top + size * (1 - squash));
      ctx.scale(size, size * squash);
      tube(path, COLOR.band, size * 0.085, { zoom: size, lit });
      ctx.restore();
      x += (w + 0.22) * size;
    });
    if (flying) {
      ctx.globalAlpha = Math.min(1, (4.2 - cycle) * 5);
      at(barrierX, top + size * 0.2, size * 0.22, 0, () => {
        shape(BARRIER, COLOR.danger, COLOR.dangerEdge, 0.08);
        ctx.strokeStyle = COLOR.white;
        ctx.lineWidth = 0.24;
        ctx.stroke(STRIPES);
      });
      ctx.globalAlpha = 1;
    }
  }

  return {
    resize(w, h, aspect) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      width = w;
      height = h;
      scale = Math.min(h, w / aspect);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    },
    relight(now) {
      litFrom = now;
    },
    clearEffects() {
      popups = [];
      hurt = 0;
      wipe = 0;
    },
    wipe() {
      wipe = 1.2;
    },
    say(x, y, text, color) {
      popups.push({ x, y, text, color, life: 0.75 });
    },
    // Points that come in a row add up in one place.
    gain(x, y, points, color) {
      const old = popups.find((p) => p.gain && p.life > 0);
      const gain = (old?.gain ?? 0) + points;
      popups = popups.filter((p) => p !== old);
      popups.push({ x, y, text: `+${gain}`, color, gain, life: 0.75, age: old ? 0.2 : 0 });
    },
    pow(x, y, points, heals) {
      popups.push({ pow: true, x, y, points, heals, turn: Math.random(), life: heals ? 1 : 0.55 });
    },
    flash() {
      hurt = 1;
    },
    draw({ now, dt, mode, score, game, spot, problem, aspect, rival, middle }) {
      ctx.clearRect(0, 0, width, height);
      drawWipe(dt);
      drawHurt(dt);
      drawPopups(dt);
      if (mode === 'start' || mode === 'ready' || mode === 'count' || mode === 'loading') drawSign(now);
      if (mode === 'over') {
        const { size, top } = title();
        const text = String(score);
        const fit = Math.min(size, (size * width * 0.44) / measure(text, size));
        if (wide()) write(text, width * 0.06, top, fit, COLOR.smash);
        else write(text, width / 2, top, fit, COLOR.smash, { align: 0.5 });
      }
      if (game && game.phase !== 'practice' && !problem) {
        drawScoreboard(game, dt, rival);
        if (game.phase === 'break' && game.pause) drawBreak(game.pause, middle);
      }
      if (mode === 'ready' || mode === 'count' || (mode === 'play' && problem)) drawSpot(spot, problem, aspect);
    },
  };
}
