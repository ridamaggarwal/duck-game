// Shapes people out of soft clay. Simple blobs are blended into one smooth
// skin, clothes are cut from that skin with clean hems, and every point knows
// where it sits on a heavy body and on a fit one.
//
// A blob is [numbers when fit, numbers when heavy]. Six numbers are an egg:
// middle, then size. Eight are a limb: start, end, then how thick at each.
// Everything is the same on both sides, so blobs only describe the right half.

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const ease = (from, to, n) => {
  const t = clamp((n - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

function blend(a, b, soft) {
  const h = Math.max(soft - Math.abs(a - b), 0) / soft;
  return Math.min(a, b) - h * h * soft * 0.25;
}

function distance(n, x, y, z) {
  if (n.length === 6) {
    const [px, py, pz] = [x - n[0], y - n[1], z - n[2]];
    const near = Math.hypot(px / n[3], py / n[4], pz / n[5]);
    const slope = Math.hypot(px / (n[3] * n[3]), py / (n[4] * n[4]), pz / (n[5] * n[5]));
    return slope < 1e-6 ? -Math.min(n[3], n[4], n[5]) : (near * (near - 1)) / slope;
  }
  const [bx, by, bz] = [n[3] - n[0], n[4] - n[1], n[5] - n[2]];
  const [px, py, pz] = [x - n[0], y - n[1], z - n[2]];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (n[6] + (n[7] - n[6]) * t);
}

// How far a point is from the surface; negative inside. `groups` are lists of
// blobs, each with how softly it melts into the rest.
function fieldOf(groups, fat) {
  const ready = groups.map(({ blobs, soft }) => ({
    soft, blobs: blobs.map(([fit, heavy = fit]) => fit.map((n, i) => n + (heavy[i] - n) * fat)),
  }));
  return (x, y, z) => {
    const side = Math.abs(x);
    let d = Infinity;
    for (const { blobs, soft } of ready) {
      for (const blob of blobs) {
        const next = distance(blob, side, y, z);
        d = d === Infinity ? next : blend(d, next, soft);
      }
    }
    return d;
  };
}

function slopeOf(field, x, y, z) {
  const e = 0.012;
  const [a, b, c, d] = [field(x + e, y - e, z - e), field(x - e, y - e, z + e), field(x - e, y + e, z - e), field(x + e, y + e, z + e)];
  const [gx, gy, gz] = [a - b - c + d, c - a - b + d, b - a - c + d];
  const long = Math.hypot(gx, gy, gz) || 1;
  return [gx / long, gy / long, gz / long];
}

// ---- From clay to triangles ----

// One corner per grid cell the surface passes through, joined up into squares.
function wrap(field, [x0, y0, z0], [x1, y1, z1], cell) {
  const nx = Math.ceil((x1 - x0) / cell) + 1;
  const ny = Math.ceil((y1 - y0) / cell) + 1;
  const nz = Math.ceil((z1 - z0) / cell) + 1;
  const id = (i, j, k) => i + nx * (j + ny * k);
  const values = new Float32Array(nx * ny * nz);
  // Look roughly first, and closely only near the surface.
  const B = 4;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const middle = field(x0 + (i + B / 2) * cell, y0 + (j + B / 2) * cell, z0 + (k + B / 2) * cell);
    const far = Math.abs(middle) > B * cell * 1.5;
    for (let c = k; c < Math.min(nz, k + B); c += 1) for (let b = j; b < Math.min(ny, j + B); b += 1) for (let a = i; a < Math.min(nx, i + B); a += 1) {
      values[id(a, b, c)] = far ? middle : field(x0 + a * cell, y0 + b * cell, z0 + c * cell);
    }
  }
  const corner = new Int32Array(values.length).fill(-1);
  const points = [];
  const tris = [];
  for (let k = 0; k < nz - 1; k += 1) for (let j = 0; j < ny - 1; j += 1) for (let i = 0; i < nx - 1; i += 1) {
    let [sx, sy, sz, n] = [0, 0, 0, 0];
    const cross = (a, b, c, dx, dy, dz) => {
      const from = values[id(i + a, j + b, k + c)];
      const to = values[id(i + a + dx, j + b + dy, k + c + dz)];
      if ((from < 0) === (to < 0)) return;
      const t = from / (from - to);
      sx += a + dx * t; sy += b + dy * t; sz += c + dz * t; n += 1;
    };
    for (let u = 0; u < 2; u += 1) for (let v = 0; v < 2; v += 1) {
      cross(0, u, v, 1, 0, 0);
      cross(u, 0, v, 0, 1, 0);
      cross(u, v, 0, 0, 0, 1);
    }
    if (!n) continue;
    corner[id(i, j, k)] = points.length;
    points.push([x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell]);
  }
  const square = (a, b, c, d, flip) => {
    if (flip) tris.push(a, c, b, a, d, c);
    else tris.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k += 1) for (let j = 1; j < ny - 1; j += 1) for (let i = 1; i < nx - 1; i += 1) {
    const inside = values[id(i, j, k)] < 0;
    const at = (a, b, c) => corner[id(i - a, j - b, k - c)];
    if (inside !== values[id(i + 1, j, k)] < 0) square(at(0, 1, 1), at(0, 0, 1), at(0, 0, 0), at(0, 1, 0), !inside);
    if (inside !== values[id(i, j + 1, k)] < 0) square(at(1, 0, 1), at(1, 0, 0), at(0, 0, 0), at(0, 0, 1), !inside);
    if (inside !== values[id(i, j, k + 1)] < 0) square(at(1, 1, 0), at(0, 1, 0), at(0, 0, 0), at(1, 0, 0), !inside);
  }
  return { points, tris };
}

// A mesh is a list of corners and triangles. Each corner is a row of numbers, so
// cutting a triangle only has to mix rows:
// 0 where it starts, 3 fit place, 6 fit direction, 9 heavy place, 12 heavy
// direction, 15 on: how much each bone moves it.
const ROW = 15;

function settle(field, point) {
  let [x, y, z] = point;
  for (let i = 0; i < 7; i += 1) {
    const d = field(x, y, z);
    if (Math.abs(d) < 0.001) break;
    const [gx, gy, gz] = slopeOf(field, x, y, z);
    x -= gx * d * 0.95; y -= gy * d * 0.95; z -= gz * d * 0.95;
  }
  return [x, y, z, ...slopeOf(field, x, y, z)];
}

// Share each bone's pull with the points around it, so skin bends without creasing.
function loosen(rows, tris) {
  const bones = rows[0].length - ROW;
  if (!bones) return;
  for (let pass = 0; pass < 5; pass += 1) {
    const sum = new Float32Array(rows.length * bones);
    const count = new Float32Array(rows.length);
    for (let t = 0; t < tris.length; t += 1) {
      const [a, b] = [tris[t], tris[t % 3 === 2 ? t - 2 : t + 1]];
      count[a] += 1;
      for (let n = 0; n < bones; n += 1) sum[a * bones + n] += rows[b][ROW + n];
    }
    rows.forEach((row, i) => {
      for (let n = 0; n < bones; n += 1) row[ROW + n] = (row[ROW + n] + sum[i * bones + n] / count[i]) / 2;
    });
  }
}

export function sculpt(groups, low, high, cell, bonesAt = () => []) {
  const { points, tris } = wrap(fieldOf(groups, 0.5), low, high, cell);
  const [fit, heavy] = [fieldOf(groups, 0), fieldOf(groups, 1)];
  const rows = points.map((p) => [...p, ...settle(fit, p), ...settle(heavy, p), ...bonesAt(...p)]);
  loosen(rows, tris);
  return { rows, tris, fit, heavy };
}

// ---- Tailoring ----

// Split a mesh where `h` crosses zero. Returns [where h is positive, the rest].
export function cut(mesh, h) {
  const heights = mesh.rows.map((r) => h(r[0], r[1], r[2]) || 1e-9);
  const parts = [{ rows: [], tris: [] }, { rows: [], tris: [] }];
  const maps = [new Map(), new Map()];
  const put = (side, key, make) => {
    let at = maps[side].get(key);
    if (at === undefined) {
      at = parts[side].rows.length;
      maps[side].set(key, at);
      parts[side].rows.push(make());
    }
    return at;
  };
  const keep = (side, i) => put(side, i, () => [...mesh.rows[i]]);
  const between = (side, i, j) => {
    const [a, b] = i < j ? [i, j] : [j, i];
    return put(side, `${a}/${b}`, () => {
      const t = heights[a] / (heights[a] - heights[b]);
      return mesh.rows[a].map((n, k) => n + (mesh.rows[b][k] - n) * t);
    });
  };
  for (let t = 0; t < mesh.tris.length; t += 3) {
    const three = [mesh.tris[t], mesh.tris[t + 1], mesh.tris[t + 2]];
    for (const side of [0, 1]) {
      const inside = (i) => (heights[i] > 0) === (side === 0);
      const shape = [];
      three.forEach((i, n) => {
        const j = three[(n + 1) % 3];
        if (inside(i)) shape.push(keep(side, i));
        if (inside(i) !== inside(j)) shape.push(between(side, i, j));
      });
      for (let n = 2; n < shape.length; n += 1) parts[side].tris.push(shape[0], shape[n - 1], shape[n]);
    }
  }
  return parts;
}

// Work out which way each corner faces from the triangles around it.
function reface(mesh, hems) {
  const before = hems.map((i) => mesh.rows[i].slice(6, 15));
  for (const [place, facing] of [[3, 6], [9, 12]]) {
    for (const r of mesh.rows) r[facing] = r[facing + 1] = r[facing + 2] = 0;
    for (let t = 0; t < mesh.tris.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((n) => mesh.rows[mesh.tris[t + n]]);
      const [ux, uy, uz] = [0, 1, 2].map((n) => b[place + n] - a[place + n]);
      const [vx, vy, vz] = [0, 1, 2].map((n) => c[place + n] - a[place + n]);
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const r of [a, b, c]) for (let i = 0; i < 3; i += 1) r[facing + i] += n[i];
    }
    for (const r of mesh.rows) {
      const long = Math.hypot(r[facing], r[facing + 1], r[facing + 2]) || 1;
      for (let i = 0; i < 3; i += 1) r[facing + i] /= long;
    }
  }
  // Too few triangles meet at a hem to tell, so those keep facing as the skin did.
  hems.forEach((i, n) => { [0, 1, 2, 6, 7, 8].forEach((k) => { mesh.rows[i][6 + k] = before[n][k]; }); });
}

const push = (row, by) => {
  for (let i = 0; i < 3; i += 1) {
    row[3 + i] += row[6 + i] * by;
    row[9 + i] += row[12 + i] * by;
  }
};

// Lift a piece of skin off the body so it becomes cloth, with thickness at its hems.
export function tailor(mesh, thick, folds = null) {
  const seen = new Set();
  for (let t = 0; t < mesh.tris.length; t += 3) for (let n = 0; n < 3; n += 1) seen.add(`${mesh.tris[t + n]}/${mesh.tris[t + ((n + 1) % 3)]}`);
  const edges = [...seen].map((e) => e.split('/').map(Number)).filter(([a, b]) => !seen.has(`${b}/${a}`));
  for (const row of mesh.rows) {
    const by = typeof thick === 'function' ? thick(row[0], row[1], row[2]) : thick;
    push(row, by + (folds ? folds(row[0], row[1], row[2]) : 0));
  }
  if (folds || typeof thick === 'function') reface(mesh, [...new Set(edges.flat())]);
  const under = new Map();
  const below = (i) => {
    if (!under.has(i)) {
      const row = [...mesh.rows[i]];
      push(row, -0.13);
      under.set(i, mesh.rows.push(row) - 1);
    }
    return under.get(i);
  };
  for (const [a, b] of edges) mesh.tris.push(b, a, below(a), b, below(a), below(b));
  return mesh;
}

// A flat shape printed on the front or back. `outline` goes round its middle.
export function print(body, outline, [cx, cy], size, facing, lift, bonesAt = () => [], hollow = false) {
  const rows = [];
  const tris = [];
  const RINGS = 4;
  const add = (x, y) => {
    const places = [body.fit, body.heavy].flatMap((field) => {
      let z = facing * 2.4;
      for (let i = 0; i < 60; i += 1) z -= facing * (field(x, y, z) - lift) * 0.8;
      return [x, y, z, ...slopeOf(field, x, y, z)];
    });
    rows.push([x, y, places[2], ...places, ...bonesAt(x, y, places[2])]);
  };
  add(cx, cy);
  for (let ring = 1; ring <= RINGS; ring += 1) for (const [x, y] of outline) add(cx + (x * size * ring) / RINGS, cy + (y * size * ring) / RINGS);
  const n = outline.length;
  const tri = (a, b, c) => tris.push(...(facing > 0 ? [a, c, b] : [a, b, c]));
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    if (!hollow) tri(0, 1 + i, 1 + j);
    for (let ring = hollow ? RINGS - 1 : 1; ring < RINGS; ring += 1) {
      const [near, far] = [1 + (ring - 1) * n, 1 + ring * n];
      tri(near + i, far + i, far + j);
      tri(near + i, far + j, near + j);
    }
  }
  return { rows, tris };
}

// A ready-made shape set down on the front of a head, riding on whatever is under it.
export function rest(body, geometry, [x, y], out = 0) {
  const surface = (field) => {
    let z = 2.4;
    for (let i = 0; i < 60; i += 1) z -= field(x, y, z) * 0.8;
    return z + out;
  };
  const [fit, heavy] = [surface(body.fit), surface(body.heavy)];
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const rows = [];
  for (let i = 0; i < p.count; i += 1) {
    const [px, py, pz] = [p.getX(i) + x, p.getY(i) + y, p.getZ(i)];
    const way = [n.getX(i), n.getY(i), n.getZ(i)];
    rows.push([px, py, pz, px, py, pz + fit, ...way, px, py, pz + heavy, ...way]);
  }
  return { rows, tris: rows.map((_, i) => i) };
}

export const BONES_FROM = ROW;
