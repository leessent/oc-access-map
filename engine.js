/* The map's engine, in a worker of its own so the page never waits: it reads the packed map data (the iPhone app's own
   files), makes the slope tiles, and finds routes, steps, places and what is within reach. A port of the app's Swift
   code (MapData, Router, Crossings, Directions, Reach, PlaceIndex), so both give the same answers. */
'use strict';

const WORLD = 268435456;                       // map points across the world, as in the app
const RAD = Math.PI / 180;
const px = lon => (lon + 180) / 360 * WORLD;
const py = lat => { const s = Math.sin(lat * RAD); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD; };
const lonOf = x => x / WORLD * 360 - 180;
const latOf = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / WORLD))) / RAD;
const perMeterAt = lat => WORLD / (2 * Math.PI * 6378137) / Math.cos(lat * RAD);
const metersBetween = (la1, lo1, la2, lo2) => {
  const dy = (la2 - la1) * 111320, dx = (lo2 - lo1) * 111320 * Math.cos((la1 + la2) / 2 * RAD);
  return Math.sqrt(dx * dx + dy * dy);
};

/* ---------- files ---------- */
let BASE = 'd/', VERSION = '';
async function getFile(name) {
  let last;
  for (let i = 0; i < 3; i++) {                // a phone on the move loses a request now and then
    try {
      const r = await fetch(BASE + name + VERSION);
      if (r.ok) return await r.arrayBuffer();
      last = new Error(name + ': HTTP ' + r.status);
      if (r.status === 404) break;
    } catch (e) { last = e; }
    await new Promise(ok => setTimeout(ok, 400 * (i + 1)));
  }
  throw last;
}
async function unpack(buffer) {
  if (typeof DecompressionStream === 'function') {
    let ds = null;
    try { ds = new DecompressionStream('deflate-raw'); } catch (e) { ds = null; }      // Safari before 16.4 has none
    if (ds) return new Response(new Blob([buffer]).stream().pipeThrough(ds)).arrayBuffer();
  }
  return inflate(new Uint8Array(buffer)).buffer;
}
const getPacked = async name => unpack(await getFile(name));

/** A plain inflate (RFC 1951) for browsers that cannot unpack by themselves. */
function inflate(src) {
  let out = new Uint8Array(Math.max(65536, src.length * 5)), n = 0, pos = 0, bits = 0, have = 0;
  const room = k => { if (n + k > out.length) { const b = new Uint8Array(Math.max(out.length * 2, n + k)); b.set(out); out = b; } };
  const need = c => { while (have < c) { bits |= src[pos++] << have; have += 8; } };
  const take = c => { if (!c) return 0; need(c); const v = bits & ((1 << c) - 1); bits >>>= c; have -= c; return v; };
  const build = lens => {
    const count = new Uint16Array(16), next = new Uint16Array(16);
    let max = 0;
    for (const l of lens) { count[l]++; if (l > max) max = l; }
    count[0] = 0;
    for (let i = 1, code = 0; i < 16; i++) { code = (code + count[i - 1]) << 1; next[i] = code; }
    const table = new Uint32Array(1 << max);
    lens.forEach((l, s) => {
      if (!l) return;
      let c = next[l]++, r = 0;
      for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
      for (let i = r; i < table.length; i += 1 << l) table[i] = (s << 4) | l;
    });
    return { table, max };
  };
  const sym = h => {
    while (have < h.max && pos < src.length) { bits |= src[pos++] << have; have += 8; }
    const e = h.table[bits & ((1 << h.max) - 1)], l = e & 15;
    bits >>>= l; have -= l;
    return e >> 4;
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let fixed = null;
  for (let final = 0; !final;) {
    final = take(1);
    const type = take(2);
    if (type === 0) {
      bits = 0; have = 0;
      const len = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      room(len);
      out.set(src.subarray(pos, pos + len), n);
      n += len; pos += len;
      continue;
    }
    let lit, dst;
    if (type === 1) {
      if (!fixed) {
        const l = new Array(288);
        for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        fixed = [build(l), build(new Array(30).fill(5))];
      }
      [lit, dst] = fixed;
    } else {
      const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, cl = new Array(19).fill(0);
      const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      for (let i = 0; i < nc; i++) cl[order[i]] = take(3);
      const ch = build(cl), lens = [];
      while (lens.length < nl + nd) {
        const s = sym(ch);
        if (s < 16) lens.push(s);
        else { const v = s === 16 ? lens[lens.length - 1] : 0; for (let k = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7); k > 0; k--) lens.push(v); }
      }
      lit = build(lens.slice(0, nl)); dst = build(lens.slice(nl, nl + nd));
    }
    for (;;) {
      const s = sym(lit);
      if (s === 256) break;
      room(260);
      if (s < 256) { out[n++] = s; continue; }
      const len = LB[s - 257] + take(LX[s - 257]), d = sym(dst), back = DB[d] + take(DX[d]);
      for (let k = 0; k < len; k++, n++) out[n] = out[n - back];
    }
  }
  return out.slice(0, n);
}

/* ---------- which lines touch which cell ---------- */
class Grid {
  constructor(x0, y0, w, h, cell, a, b, nx, ny) {
    const gw = Math.max(1, Math.min(600, Math.ceil(w / cell) + 1)), gh = Math.max(1, Math.min(600, Math.ceil(h / cell) + 1));
    this.x0 = x0; this.y0 = y0; this.cell = cell; this.w = gw; this.h = gh;
    const n = a.length, off = new Uint32Array(gw * gh + 1), clampX = v => Math.max(0, Math.min(gw - 1, Math.trunc(v))), clampY = v => Math.max(0, Math.min(gh - 1, Math.trunc(v)));
    for (let pass = 0, fill = null; pass < 2; pass++) {
      if (pass) {
        for (let i = 0; i < gw * gh; i++) off[i + 1] += off[i];
        this.ids = new Int32Array(off[gw * gh]);
        fill = off.slice(0, gw * gh);
      }
      for (let i = 0; i < n; i++) {
        const x1 = nx[a[i]], y1 = ny[a[i]], x2 = nx[b[i]], y2 = ny[b[i]];
        const cx0 = clampX((Math.min(x1, x2) - x0) / cell), cx1 = clampX((Math.max(x1, x2) - x0) / cell);
        const cy0 = clampY((Math.min(y1, y2) - y0) / cell), cy1 = clampY((Math.max(y1, y2) - y0) / cell);
        for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
          if (pass) this.ids[fill[cy * gw + cx]++] = i; else off[cy * gw + cx + 1]++;
        }
      }
    }
    this.off = off;
  }
  /** Calls body with every line that may touch the box (a line can come more than once). */
  each(minX, minY, maxX, maxY, body) {
    const cx0 = Math.max(0, Math.trunc((minX - this.x0) / this.cell)), cx1 = Math.min(this.w - 1, Math.trunc((maxX - this.x0) / this.cell));
    const cy0 = Math.max(0, Math.trunc((minY - this.y0) / this.cell)), cy1 = Math.min(this.h - 1, Math.trunc((maxY - this.y0) / this.cell));
    if (maxX < this.x0 || maxY < this.y0) return;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let k = this.off[cy * this.w + cx], e = this.off[cy * this.w + cx + 1]; k < e; k++) body(this.ids[k]);
    }
  }
}

/* ---------- one map group: its nodes and the short pieces between them ---------- */
const GAP = 9;
class Group {
  constructor(id, buffer) {
    const v = new DataView(buffer);
    if (v.getUint32(0) !== 0x4f434d31 || v.getUint32(4, true) !== 1) throw new Error('group ' + id + ' is not readable');   // OCM1
    const nn = v.getUint32(8, true), nc = v.getUint32(12, true), ni = v.getUint32(16, true), np = v.getUint32(20, true);
    const south = v.getFloat64(24, true), west = v.getFloat64(32, true), north = v.getFloat64(40, true), east = v.getFloat64(48, true);
    let la = v.getInt32(56, true), lo = v.getInt32(60, true), z = 0, o = 64;
    const nodes = new Int32Array(buffer, o, 2 * nn); o += 8 * nn;
    const dz = new Int32Array(buffer, o, nn); o += 4 * nn;
    const table = new Uint32Array(buffer, o, 2 * nc); o += 8 * nc;
    const deltas = new Int32Array(buffer, o, ni); o += 4 * ni;
    const slopes = new Int16Array(buffer, o, np); o += 2 * np;
    const sources = new Uint8Array(buffer, o, np);
    this.id = id; this.nodeCount = nn;
    const ila = this.ila = new Int32Array(nn), ilo = this.ilo = new Int32Array(nn), height = this.height = new Float32Array(nn);
    const nx = this.nx = new Float64Array(nn), ny = this.ny = new Float64Array(nn);
    for (let i = 0; i < nn; i++) {
      la += nodes[2 * i]; lo += nodes[2 * i + 1]; z += dz[i];
      ila[i] = la; ilo[i] = lo; height[i] = z / 10;
      nx[i] = px(lo / 1e6); ny[i] = py(la / 1e6);
    }
    const pa = this.pa = new Int32Array(np), pb = this.pb = new Int32Array(np), slope = this.slope = new Float32Array(np);
    const kind = this.kind = new Uint8Array(np), source = this.source = sources.slice(), priv = this.priv = new Uint8Array(np), main = this.main = new Uint8Array(np);
    for (let c = 0, di = 0, si = 0; c < nc; c++) {
      const w = table[2 * c], count = table[2 * c + 1], k = w & 255, flags = (w >> 8) & 255;
      for (let j = 0, node = 0, previous = 0; j < count; j++) {
        node += deltas[di + j];
        if (j) { pa[si] = previous; pb[si] = node; slope[si] = slopes[si] / 1000; kind[si] = k; priv[si] = flags & 2 ? 1 : 0; main[si] = flags & 1; si++; }
        previous = node;
      }
      di += count;
    }
    const x0 = px(west), y0 = py(north), w = px(east) - x0, h = py(south) - y0;
    this.box = [x0, y0, x0 + w, y0 + h];
    const perMeter = this.perMeter = perMeterAt((south + north) / 2), cell = perMeter * 150;
    this.levels = [{ a: pa, b: pb, slope, kind, grid: new Grid(x0, y0, w, h, cell, pa, pb, nx, ny) }, null, null, null];
    this.join = i => joined([0, 9, 18, 36, 70, 140][i] * perMeter, this, x0, y0, w, h, cell);
  }
  /** What to draw: the pieces close up (0), and pieces joined into spans of at least 9, 18 or 36 m further out. */
  level(i) { return this.levels[i] || (this.levels[i] = this.join(i)); }
  nearest(x, y, radius) {
    let best = -1, bestD = radius;
    const { pa, pb, nx, ny, kind } = this;
    this.levels[0].grid.each(x - radius, y - radius, x + radius, y + radius, i => {
      if (kind[i] === GAP) return;
      const d = toSegment(x, y, nx[pa[i]], ny[pa[i]], nx[pb[i]], ny[pb[i]]);
      if (d < bestD || (best < 0 && d <= bestD)) { bestD = d; best = i; }
    });
    return best < 0 ? null : { i: best, d: bestD };
  }
}
function toSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
  const qx = x1 + t * dx - x, qy = y1 + t * dy - y;
  return Math.sqrt(qx * qx + qy * qy);
}
/** Consecutive pieces of a chain joined until a span is at least `min` long. Steps and streets with no sidewalk never join other kinds. */
function joined(min, g, x0, y0, w, h, cell) {
  const { pa, pb, slope, kind, nx, ny } = g, n = pa.length, A = [], B = [], S = [], K = [];
  let start = -1, end = -1, length = 0, rise = 0, first = 0, family = -1;
  const close = () => { if (start >= 0) { A.push(start); B.push(end); S.push(length > 0 ? rise / length : 0); K.push(first); } start = -1; length = 0; rise = 0; };
  for (let i = 0; i < n; i++) {
    const k = kind[i];
    if (k === GAP) { close(); continue; }
    const f = k === 7 ? 1 : k === 8 ? 2 : 0, p = pa[i], q = pb[i], dx = nx[q] - nx[p], dy = ny[q] - ny[p], d = Math.sqrt(dx * dx + dy * dy);
    if (start < 0 || p !== end || f !== family) { close(); start = p; first = k; family = f; }
    end = q; length += d; rise += Math.abs(slope[i]) * d;
    if (length >= min) close();
  }
  close();
  const a = Int32Array.from(A), b = Int32Array.from(B);
  return { a, b, slope: Float32Array.from(S), kind: Uint8Array.from(K), grid: new Grid(x0, y0, w, h, cell, a, b, nx, ny) };
}

/* ---------- the list of groups, and the ones read so far ---------- */
let GROUPS = [], ready = null;
const loaded = new Map();                      // id -> promise of a Group, the last used at the end
let keep = 14;
function start(o) {
  BASE = o.base; VERSION = o.version ? '?v=' + o.version : ''; if (o.keep) keep = o.keep;
  ready = getFile('areas.json').then(b => {
    const j = JSON.parse(new TextDecoder().decode(b));
    GROUPS = j.groups.map(g => ({ id: g.id, box: [px(g.roi[1]), py(g.roi[2]), px(g.roi[3]), py(g.roi[0])] }));
    return j;
  });
  return ready;
}
const touches = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const inside = (b, x, y) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3];
const covers = (la, lo) => { const x = px(lo), y = py(la); return GROUPS.some(g => inside(g.box, x, y)); };
function group(id) {
  let p = loaded.get(id);
  if (p) { loaded.delete(id); loaded.set(id, p); return p; }
  p = getPacked('g/' + id + '.ocm').then(b => new Group(id, b));
  p.catch(() => loaded.delete(id));
  loaded.set(id, p);
  for (const old of loaded.keys()) { if (loaded.size <= keep) break; if (old !== id) loaded.delete(old); }
  return p;
}
const groupsIn = async box => Promise.all(GROUPS.filter(g => touches(g.box, box)).map(g => group(g.id)));

/* ---------- slope colors: which of the 20 steps of the ramp, or past the limit ---------- */
const STOPS = [0, 0.02, 0.035, 0.05, 0.067], BINS = 20;
class Ramp {
  constructor(limit) { this.limit = limit; this.knots = STOPS.filter(v => v < limit - 0.003).concat(limit); }
  bin(s) {
    const a = Math.abs(s), k = this.knots, n = k.length - 1;
    if (a > this.limit + 1e-9) return BINS;
    for (let i = 1; i <= n; i++) if (a <= k[i]) return Math.min(BINS - 1, Math.floor((i - 1 + (a - k[i - 1]) / (k[i] - k[i - 1])) / n * BINS));
    return BINS - 1;
  }
}

/* ---------- slope tiles, as vector tiles (MVT) for the map to draw ---------- */
class Writer {
  constructor(size) { this.b = new Uint8Array(size || 4096); this.n = 0; }
  room(k) { if (this.n + k > this.b.length) { const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); b.set(this.b); this.b = b; } }
  num(v) { this.room(5); while (v > 127) { this.b[this.n++] = (v & 127) | 128; v >>>= 7; } this.b[this.n++] = v; }
  zig(v) { this.num(((v << 1) ^ (v >> 31)) >>> 0); }
  bytes(u) { this.num(u.length); this.room(u.length); this.b.set(u, this.n); this.n += u.length; }
  part(tag, w) { this.num(tag << 3 | 2); this.bytes(w.b.subarray(0, w.n)); }
  text(tag, s) { this.num(tag << 3 | 2); this.bytes(new TextEncoder().encode(s)); }
}
const EXTENT = 4096;
/** A layer whose features each carry one or more whole numbers. features: [{type, geom: Writer, tags: [number...]}] */
function layer(name, keys, features) {
  const w = new Writer(65536), values = new Map();
  w.num(15 << 3); w.num(2);
  w.text(1, name);
  for (const f of features) {
    const tags = new Writer(16), q = new Writer(f.geom.n + 32);
    f.tags.forEach((v, i) => { let id = values.get(v); if (id === undefined) { id = values.size; values.set(v, id); } tags.num(i); tags.num(id); });
    q.part(2, tags); q.num(3 << 3); q.num(f.type); q.part(4, f.geom);
    w.part(2, q);
  }
  for (const k of keys) w.text(3, k);
  for (const v of values.keys()) { const q = new Writer(8); q.num(5 << 3); q.num(v); w.part(4, q); }       // uint_value
  w.num(5 << 3); w.num(EXTENT);
  return w;
}
const LEVEL = { 12: 3, 13: 2, 14: 1 };         // tile zoom (512-pixel tiles) -> which spans to draw; the pieces themselves from 15
/** The slope lines in a tile, one feature for each color step. */
async function slopeLines(z, x, y, count, at, binOf, snap = 1) {
  const S = WORLD / 2 ** z, x0 = x * S, y0 = y * S, k = EXTENT / S, pad = S * 0.02;
  const box = [x0 - pad, y0 - pad, x0 + S + pad, y0 + S + pad], groups = await groupsIn(box);
  const geoms = new Array(count).fill(null), lastX = new Int32Array(count), lastY = new Int32Array(count);
  for (const g of groups) {
    const l = g.level(at), { nx, ny } = g, seen = new Uint8Array(l.a.length), ids = [], lastEnd = new Int32Array(count).fill(-1);
    l.grid.each(box[0], box[1], box[2], box[3], i => { if (!seen[i]) { seen[i] = 1; ids.push(i); } });
    ids.sort((p, q) => p - q);                 // in the order of the chains, so neighbors join into one line
    const runs = new Map();                    // bin -> points of the line being drawn
    const flush = bin => {
      const r = runs.get(bin);
      if (!r || r.length < 4) return;
      let w = geoms[bin];
      if (!w) w = geoms[bin] = new Writer(1024);
      w.num(1 << 3 | 1); w.zig(r[0] - lastX[bin]); w.zig(r[1] - lastY[bin]);
      w.num((r.length / 2 - 1) << 3 | 2);
      for (let i = 2; i < r.length; i += 2) { w.zig(r[i] - r[i - 2]); w.zig(r[i + 1] - r[i - 1]); }
      lastX[bin] = r[r.length - 2]; lastY[bin] = r[r.length - 1];
      runs.delete(bin);
    };
    for (const i of ids) {
      const kd = l.kind[i];
      if (kd === GAP) continue;
      const a = l.a[i], b = l.b[i], ax = nx[a], ay = ny[a], bx = nx[b], by = ny[b];
      if (Math.max(ax, bx) < box[0] || Math.min(ax, bx) > box[2] || Math.max(ay, by) < box[1] || Math.min(ay, by) > box[3]) continue;
      const bin = binOf(kd, l.slope[i]);
      const X = Math.round((bx - x0) * k / snap) * snap, Y = Math.round((by - y0) * k / snap) * snap;
      if (lastEnd[bin] !== a || !runs.has(bin)) { flush(bin); runs.set(bin, [Math.round((ax - x0) * k / snap) * snap, Math.round((ay - y0) * k / snap) * snap]); }
      const r = runs.get(bin);
      if (X !== r[r.length - 2] || Y !== r[r.length - 1]) r.push(X, Y);
      lastEnd[bin] = b;
    }
    for (const bin of [...runs.keys()]) flush(bin);
  }
  const features = [];
  geoms.forEach((geom, bin) => { if (geom) features.push({ type: 2, geom, tags: [bin] }); });
  return features;
}
/** For far zooms, made ahead of time (far.js): each line with its slope in half percents, so any limit can color it. */
async function farTile(z, x, y) {
  await ready;
  const step = z > 11 ? 1 : 2;                 // half percents; whole ones farther out
  const lines = await slopeLines(z, x, y, 43, z > 11 ? 4 : 5, (kd, s) => kd === 7 ? 41 : kd === 8 ? 42 : Math.min(40, Math.round(Math.abs(s) * 200 / step) * step), z > 11 ? 2 : 4);
  if (!lines.length) return new ArrayBuffer(0);
  const out = new Writer(65536);
  out.part(3, layer('far', ['q'], lines));
  return out.b.slice(0, out.n).buffer;
}
/** Steps are 21, streets with no sidewalk 22. */
async function slopeTile(z, x, y, limit) {
  await ready;
  const S = WORLD / 2 ** z, x0 = x * S, y0 = y * S, k = EXTENT / S, ramp = new Ramp(limit);
  const out = new Writer(65536), lines = await slopeLines(z, x, y, BINS + 3, LEVEL[z] || 0, (kd, s) => kd === 7 ? BINS + 1 : kd === 8 ? BINS + 2 : ramp.bin(s));
  if (lines.length) out.part(3, layer('slope', ['b'], lines));
  if (z >= 15) {                               // the rings at crossings and the short steep spots, close up
    const c = await crossings(), s = await spots(), point = (list, X, Y) => {
      const w = new Writer(8); w.num(1 << 3 | 1); w.zig(Math.round((X - x0) * k)); w.zig(Math.round((Y - y0) * k)); return w;
    };
    const cf = [], sf = [];
    c.grid.each(x0, y0, x0 + S, y0 + S, i => { if (inside([x0, y0, x0 + S, y0 + S], c.nx[i], c.ny[i])) cf.push({ type: 1, geom: point(cf, c.nx[i], c.ny[i]), tags: [c.curb[i], i] }); });
    s.grid.each(x0, y0, x0 + S, y0 + S, i => { if (shows(s, i, limit * 100) && inside([x0, y0, x0 + S, y0 + S], s.nx[i], s.ny[i])) sf.push({ type: 1, geom: point(sf, s.nx[i], s.ny[i]), tags: [i] }); });
    if (cf.length) out.part(3, layer('crossing', ['c', 'i'], cf));
    if (sf.length) out.part(3, layer('spot', ['i'], sf));
  }
  return out.b.slice(0, out.n).buffer;
}

/* ---------- crossings and what OpenStreetMap records about their curbs ---------- */
const CURB = { unknown: 0, lowered: 1, flush: 2, none: 3, raised: 4, rolled: 5, likely: 6 };
const goodCurb = c => c === 1 || c === 2 || c === 3;
const caution = c => c === CURB.raised ? 0 : c === CURB.rolled ? 1 : c === CURB.likely ? 3 : goodCurb(c) ? 4 : 2;
function pointGrid(la, lo) {                   // la, lo in degrees
  const n = la.length, nx = new Float64Array(n), ny = new Float64Array(n), ids = new Int32Array(n);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = nx[i] = px(lo[i]), y = ny[i] = py(la[i]); ids[i] = i; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const m = perMeterAt(33.7);
  return { nx, ny, grid: new Grid(x0 - 50 * m, y0 - 50 * m, x1 - x0 + 100 * m, y1 - y0 + 100 * m, 300 * m, ids, ids, nx, ny) };
}
let crossingsP = null, netP = null;
function crossings() {
  if (!crossingsP) {
    crossingsP = getPacked('crossings.ocx').then(b => {
      const v = new DataView(b), n = v.getUint32(4, true), la = new Int32Array(b, 8, n), lo = new Int32Array(b, 8 + 4 * n, n);
      const type = new Uint8Array(b, 8 + 8 * n, n), curb = new Uint8Array(b, 8 + 9 * n, n);
      const lat = Float64Array.from(la, q => q / 1e6), lon = Float64Array.from(lo, q => q / 1e6);
      return { n, lat, lon, type, curb, ...pointGrid(lat, lon) };
    });
    crossingsP.catch(() => { crossingsP = null; });
  }
  return crossingsP;
}
/** The other lists a route needs (net.bin): crossings the map data is missing, places where a route would cross a road
    without a crossing, and short steep spots. */
function net() {
  if (!netP) {
    netP = getPacked('net.bin').then(b => {
      const v = new DataView(b), nx = v.getUint32(4, true), nc = v.getUint32(8, true), ns = v.getUint32(12, true);
      let o = 16;
      const i32 = n => { const a = new Int32Array(b, o, n); o += 4 * n; return a; };
      const missing = i32(4 * nx), cuts = i32(5 * nc), sla = i32(ns), slo = i32(ns), info = i32(ns);
      const lat = Float64Array.from(sla, q => q / 1e6), lon = Float64Array.from(slo, q => q / 1e6);
      // info: percent in tenths (10 bits), kind (4), bearing + 1 (9, 0: not known), percent of its line in tenths (9, at most 511)
      const percent = Float64Array.from(info, q => (q & 1023) / 10), kind = Uint8Array.from(info, q => (q >> 10) & 15);
      const bearing = Int16Array.from(info, q => ((q >> 14) & 511) - 1), line = Float64Array.from(info, q => ((q >>> 23) & 511) / 10);
      return { missing, cuts, spots: { n: ns, lat, lon, percent, kind, bearing, line, ...pointGrid(lat, lon) } };
    });
    netP.catch(() => { netP = null; });
  }
  return netP;
}
const spots = async () => (await net()).spots;
/** Whether the map shows a short steep spot: over this limit (in percent), on a line that is not. */
const shows = (s, i, limit) => s.percent[i] > limit && s.line[i] <= limit;

/** What the person tapped: a crossing, then a short steep spot, then a line. `unit`: map points per screen pixel; `close`: rings and dots are drawn. */
async function tap({ lat, lon, unit, close, limit }) {
  await ready;
  const x = px(lon), y = py(lat);
  if (close) {
    const c = await crossings();
    let best = -1, d = 14 * unit;
    c.grid.each(x - d, y - d, x + d, y + d, i => { const e = Math.hypot(c.nx[i] - x, c.ny[i] - y); if (e <= d) { d = e; best = i; } });
    if (best >= 0) return { what: 'crossing', lat: c.lat[best], lon: c.lon[best], type: c.type[best], curb: c.curb[best] };
    const s = await spots();
    d = 12 * unit;
    s.grid.each(x - d, y - d, x + d, y + d, i => { if (!shows(s, i, limit * 100)) return; const e = Math.hypot(s.nx[i] - x, s.ny[i] - y); if (e <= d) { d = e; best = i; } });
    if (best >= 0) return { what: 'spot', lat: s.lat[best], lon: s.lon[best], percent: s.percent[best], bearing: s.bearing[best] };
  }
  const r = 16 * unit, groups = await groupsIn([x - r, y - r, x + r, y + r]);
  let hit = null;
  for (const g of groups) { const h = g.nearest(x, y, hit ? hit.d : r); if (h && (!hit || h.d < hit.d)) hit = { g, ...h }; }
  if (!hit) return null;
  const { g, i } = hit, a = g.pa[i], b = g.pb[i], la1 = g.ila[a] / 1e6, lo1 = g.ilo[a] / 1e6, la2 = g.ila[b] / 1e6, lo2 = g.ilo[b] / 1e6, s = g.slope[i];
  let toward = null;
  if (Math.abs(s) >= 0.005) {
    const up = s > 0 ? 1 : -1, ang = (Math.atan2((la2 - la1) * up, (lo2 - lo1) * up * Math.cos(la1 * RAD)) / RAD + 360) % 360;
    toward = Math.round(ang / 45) % 8;         // 0 east, 1 northeast, 2 north ...
  }
  return { what: 'piece', slope: s, kind: g.kind[i], source: g.source[i], meters: metersBetween(la1, lo1, la2, lo2), toward, line: [[lo1, la1], [lo2, la2]] };
}

/* ---------- the walking network as one graph ---------- */
const KIND_FACTOR = [1, 1, 1, 1, 1.25, 2.5, 1.05, Infinity, Infinity, 2];
const CROSSING_COST = 15, PRIVATE_FACTOR = 3, UNMARKED_COST = 25, CROSSING = 1, STREET = 4, LOT = 5;

/** Node numbers by position (millionths of a degree), in open addressing: much faster than a Map at a million nodes. */
class NodeIndex {
  constructor(n) { let size = 1024; while (size < n * 2.2) size *= 2; this.mask = size - 1; this.la = new Int32Array(size); this.lo = new Int32Array(size); this.id = new Int32Array(size).fill(-1); }
  slot(la, lo) {
    let h = (Math.imul(la, 0x9e3779b1) ^ Math.imul(lo, 0x85ebca6b)) >>> 0;
    h = (h ^ (h >>> 15)) & this.mask;
    while (this.id[h] >= 0 && (this.la[h] !== la || this.lo[h] !== lo)) h = (h + 1) & this.mask;
    return h;
  }
  get(la, lo) { return this.id[this.slot(la, lo)]; }
}
class Heap {                                   // of nodes by (cost, tie)
  constructor() { this.k = new Float64Array(4096); this.t = new Float64Array(4096); this.v = new Int32Array(4096); this.n = 0; }
  push(key, tie, node) {
    if (this.n === this.v.length) for (const f of ['k', 't', 'v']) { const a = new this[f].constructor(this.n * 2); a.set(this[f]); this[f] = a; }
    const { k, t, v } = this;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!(key < k[p] || (key === k[p] && tie < t[p]))) break;
      k[i] = k[p]; t[i] = t[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; t[i] = tie; v[i] = node;
  }
  /** Takes the smallest one; it is left in key, tie and node. */
  pop() {
    const { k, t, v } = this;
    this.key = k[0]; this.tie = t[0]; this.node = v[0];
    const n = --this.n, key = k[n], tie = t[n], node = v[n];
    let i = 0;
    for (;;) {
      let m = 2 * i + 1;
      if (m >= n) break;
      const r = m + 1;
      if (r < n && (k[r] < k[m] || (k[r] === k[m] && t[r] < t[m]))) m = r;
      if (!(k[m] < key || (k[m] === key && t[m] < tie))) break;
      k[i] = k[m]; t[i] = t[m]; v[i] = v[m]; i = m;
    }
    if (n > 0) { k[i] = key; t[i] = tie; v[i] = node; }
  }
}
const LOOSE = { maxUp: 1, maxDown: 1, avoidStreets: false };

class Graph {
  constructor(groups, net_) {
    let most = 0, pieces = 0;
    for (const g of groups) { most += g.nodeCount; pieces += g.pa.length; }
    pieces += net_.missing.length / 4;
    const index = new NodeIndex(most), ila = new Int32Array(most), ilo = new Int32Array(most), height = new Float32Array(most);
    let ea = new Int32Array(pieces), eb = new Int32Array(pieces), slope = new Float32Array(pieces), length = new Float32Array(pieces);
    let kind = new Uint8Array(pieces), priv = new Uint8Array(pieces), src = new Uint8Array(pieces), nn = 0, ne = 0;
    const snap = new Uint8Array(most);
    for (const g of groups) {
      const local = new Int32Array(g.nodeCount).fill(-1);
      const node = i => {
        if (local[i] >= 0) return local[i];
        const la = g.ila[i], lo = g.ilo[i], h = index.slot(la, lo);
        if (index.id[h] < 0) { index.id[h] = nn; index.la[h] = la; index.lo[h] = lo; ila[nn] = la; ilo[nn] = lo; height[nn] = g.height[i]; nn++; }
        return (local[i] = index.id[h]);
      };
      for (let i = 0, n = g.pa.length; i < n; i++) {
        const k = g.kind[i];
        if (k === 7 || k === 8) continue;      // steps and streets with no sidewalk are never used
        const a = node(g.pa[i]), b = node(g.pb[i]);
        if (a === b) continue;
        ea[ne] = a; eb[ne] = b; slope[ne] = g.slope[i]; kind[ne] = k; priv[ne] = g.priv[i]; src[ne] = g.source[i];
        length[ne] = metersBetween(ila[a] / 1e6, ilo[a] / 1e6, ila[b] / 1e6, ilo[b] / 1e6);
        if (g.main[i] && k <= 6) { snap[a] = 1; snap[b] = 1; }
        ne++;
      }
    }
    // crossings the map data is missing: used as unmarked crossings, never drawn
    const firstUnmarked = ne, m = net_.missing;
    for (let q = 0; q < m.length; q += 4) {
      const a = index.get(m[q], m[q + 1]), b = index.get(m[q + 2], m[q + 3]);
      if (a < 0 || b < 0 || a === b) continue;
      const d = metersBetween(ila[a] / 1e6, ilo[a] / 1e6, ila[b] / 1e6, ilo[b] / 1e6);
      if (d < 0.5) continue;
      ea[ne] = a; eb[ne] = b; kind[ne] = CROSSING; src[ne] = 255;
      slope[ne] = Math.max(-0.05, Math.min(0.05, Math.fround(height[b] - height[a]) / d)); length[ne] = d;
      ne++;
    }
    ea = ea.subarray(0, ne); eb = eb.subarray(0, ne); slope = slope.subarray(0, ne); length = length.subarray(0, ne);
    kind = kind.subarray(0, ne); priv = priv.subarray(0, ne); src = src.subarray(0, ne);
    // the pieces at each node, in compressed rows
    const off = new Int32Array(nn + 1);
    for (let e = 0; e < ne; e++) { off[ea[e] + 1]++; off[eb[e] + 1]++; }
    for (let i = 0; i < nn; i++) off[i + 1] += off[i];
    const fill = off.slice(0, nn), adjV = new Int32Array(2 * ne), adjE = new Int32Array(2 * ne), adjD = new Int8Array(2 * ne);
    for (let e = 0; e < ne; e++) {
      const a = ea[e], b = eb[e];
      let k = fill[a]++; adjV[k] = b; adjE[k] = e; adjD[k] = 1;
      k = fill[b]++; adjV[k] = a; adjE[k] = e; adjD[k] = -1;
    }
    // places where a route would cross a road without using a crossing: meters added to that piece
    const extra = new Float32Array(ne), c = net_.cuts;
    for (let q = 0; q < c.length; q += 5) {
      const a = index.get(c[q], c[q + 1]);
      if (a < 0) continue;
      const b = index.get(c[q + 2], c[q + 3]);
      if (b < 0 || a === b) continue;
      for (let k = off[a]; k < off[a + 1]; k++) if (adjV[k] === b) { const e = adjE[k]; if (kind[e] === 4 || kind[e] === 6 || kind[e] === 9) extra[e] = c[q + 4]; }
    }
    Object.assign(this, { ids: groups.map(g => g.id).sort((p, q) => p - q), nn, ne, ila, ilo, height, ea, eb, slope, length, kind, priv, src, firstUnmarked, extra, off, adjV, adjE, adjD });
    this.spot = this.placeSpots(net_.spots, groups);
    let count = 0;
    for (let i = 0; i < nn; i++) count += snap[i];
    this.snapNodes = new Int32Array(count);
    for (let i = 0, j = 0; i < nn; i++) if (snap[i]) this.snapNodes[j++] = i;
    this.cost = new Float64Array(nn); this.prevNode = new Int32Array(nn); this.prevEdge = new Int32Array(nn); this.prevDir = new Int8Array(nn);
  }

  /** Short steep spots, each on the piece it sits on: the same kind of path, within 4 m. Per piece the steepest one, below zero if it goes down from ea to eb. */
  placeSpots(s, groups) {
    const { ne, nn, ila, ilo, ea, eb, kind, slope, firstUnmarked } = this, out = new Float32Array(ne);
    const mx = 111320 * Math.cos(33.7 * RAD), my = 111320, C = 20;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < nn; i++) { if (ila[i] < y0) y0 = ila[i]; if (ila[i] > y1) y1 = ila[i]; if (ilo[i] < x0) x0 = ilo[i]; if (ilo[i] > x1) x1 = ilo[i]; }
    const here = [];
    for (let i = 0; i < s.n; i++) if (s.lat[i] * 1e6 >= y0 - 100 && s.lat[i] * 1e6 <= y1 + 100 && s.lon[i] * 1e6 >= x0 - 100 && s.lon[i] * 1e6 <= x1 + 100) here.push(i);
    if (!here.length) return out;
    const key = (x, y) => Math.floor(x / C) * 4194304 + Math.floor(y / C), wanted = new Map();
    for (const i of here) { const x = s.lon[i] * mx, y = s.lat[i] * my; for (let dx = -C; dx <= C; dx += C) for (let dy = -C; dy <= C; dy += C) { const k = key(x + dx, y + dy); if (!wanted.has(k)) wanted.set(k, []); } }
    for (let e = 0; e < firstUnmarked; e++) {
      if (kind[e] > 3) continue;
      const a = ea[e], b = eb[e], ax = ilo[a] / 1e6 * mx, ay = ila[a] / 1e6 * my, bx = ilo[b] / 1e6 * mx, by = ila[b] / 1e6 * my;
      const k1 = key(ax, ay), k2 = key(bx, by), k3 = key((ax + bx) / 2, (ay + by) / 2);
      let l = wanted.get(k1); if (l) l.push(e);
      if (k2 !== k1 && (l = wanted.get(k2))) l.push(e);
      if (k3 !== k1 && k3 !== k2 && (l = wanted.get(k3))) l.push(e);
    }
    const byEnds = new Map(), ends = (p, q) => Math.min(p, q) * 8388608 + Math.max(p, q);
    for (const i of here) {
      const x = s.lon[i] * mx, y = s.lat[i] * my, k = s.kind[i];
      let best = -1, bestD = 4;
      for (let dx = -C; dx <= C; dx += C) for (let dy = -C; dy <= C; dy += C) for (const e of wanted.get(key(x + dx, y + dy)) || []) {
        if (kind[e] !== k) continue;
        const d = toSegment(x, y, ilo[ea[e]] / 1e6 * mx, ila[ea[e]] / 1e6 * my, ilo[eb[e]] / 1e6 * mx, ila[eb[e]] / 1e6 * my);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (best < 0) continue;
      const low = Math.min(ea[best], eb[best]), high = Math.max(ea[best], eb[best]), id = ends(low, high);
      let climbs = (slope[best] >= 0) === (ea[best] === low);          // no bearing: the piece's own slope says
      if (s.bearing[i] >= 0) { const b = s.bearing[i] * RAD; climbs = (ilo[high] - ilo[low]) / 1e6 * mx * Math.sin(b) + (ila[high] - ila[low]) / 1e6 * my * Math.cos(b) >= 0; }
      const v = Math.fround(s.percent[i] / 100);
      if (v > Math.abs(byEnds.get(id) || 0)) byEnds.set(id, climbs ? v : -v);
    }
    if (byEnds.size) for (let e = 0; e < ne; e++) if (kind[e] <= 3) { const v = byEnds.get(ends(ea[e], eb[e])); if (v) out[e] = ea[e] <= eb[e] ? v : -v; }
    return out;
  }

  lat(n) { return this.ila[n] / 1e6; }
  lon(n) { return this.ilo[n] / 1e6; }
  meters(la, lo, n) { return metersBetween(la, lo, this.ila[n] / 1e6, this.ilo[n] / 1e6); }
  /** The routable node nearest to a place, within 400 m; -1 if none. */
  snap(la, lo) {
    let best = -1, bestD = 400;
    for (const n of this.snapNodes) {
      if (Math.abs(this.ila[n] / 1e6 - la) * 111320 > bestD) continue;
      const d = this.meters(la, lo, n);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }
  near(node, r) {
    const la = this.lat(node), lo = this.lon(node), out = [];
    for (const n of this.snapNodes) { if (Math.abs(this.ila[n] / 1e6 - la) * 111320 > r) continue; const d = this.meters(la, lo, n); if (d <= r) out.push([n, d]); }
    return out.sort((a, b) => a[1] - b[1]);
  }
  factor(e, o) {
    const k = this.kind[e];
    if (k === STREET && o.avoidStreets) return Infinity;
    return KIND_FACTOR[k] * (this.priv[e] ? PRIVATE_FACTOR : 1);
  }
  /** Meters each piece counts as, taken from ea to eb and back, for these limits. Worked out once per search setting. */
  costs(o) {
    const key = o.maxUp + '/' + o.maxDown + '/' + !!o.avoidStreets;
    if (this.costKey === key) return;
    const { ne, slope, length, kind, spot, extra, firstUnmarked } = this, C1 = this.c1 || new Float64Array(ne), C2 = this.c2 || new Float64Array(ne);
    const spotCost = along => { const lim = along > 0 ? o.maxUp : o.maxDown, steep = Math.abs(along); return steep > lim && lim < 1 ? Math.min(1000, 5000 * (steep - lim)) : 0; };
    for (let e = 0; e < ne; e++) {
      const kf = this.factor(e, o);
      if (kf === Infinity) { C1[e] = C2[e] = Infinity; continue; }
      const len = length[e], fixed = (kind[e] === CROSSING ? CROSSING_COST : 0) + (e >= firstUnmarked ? UNMARKED_COST + CROSSING_COST * Math.max(0, Math.ceil(len / 4.5) - 1) : 0) + extra[e];
      for (let q = 0; q < 2; q++) {
        const dir = q ? -1 : 1, s = slope[e] * dir, up = Math.max(0, s), down = Math.max(0, -s);
        let w = Infinity;
        if (!(up > o.maxUp + 1e-9 || down > o.maxDown + 1e-9)) {
          const u = up / o.maxUp, d = down / o.maxDown;
          w = len * kf * (1 + 6 * u * u + 3 * d * d) + fixed + spotCost(spot[e] * dir);
        }
        (q ? C2 : C1)[e] = w;
      }
    }
    this.c1 = C1; this.c2 = C2; this.costKey = key;
  }
  search(seeds, target, o) {
    this.costs(o);
    const { cost, prevNode, prevEdge, prevDir, off, adjV, adjE, adjD, c1, c2 } = this, heap = new Heap();
    cost.fill(Infinity); prevNode.fill(-1);
    for (const [n, c] of seeds) if (c < cost[n]) { cost[n] = c; heap.push(c, 0, n); }
    while (heap.n) {
      heap.pop();
      const u = heap.node, du = heap.key;
      if (du > cost[u]) continue;
      if (u === target) break;
      for (let q = off[u], end = off[u + 1]; q < end; q++) {
        const e = adjE[q], dir = adjD[q], v = adjV[q], nd = du + (dir > 0 ? c1[e] : c2[e]);
        if (nd < cost[v]) { cost[v] = nd; prevNode[v] = u; prevEdge[v] = e; prevDir[v] = dir; heap.push(nd, 0, v); }
      }
    }
  }
  /** The route whose steepest stretch, measured against the limits, is as gentle as possible (then the shortest). */
  gentlest(from, to, o) {
    const { cost, prevNode, prevEdge, prevDir, off, adjV, adjE, adjD, slope, length } = this, heap = new Heap(), dist = new Float64Array(this.nn).fill(Infinity);
    cost.fill(Infinity); prevNode.fill(-1);
    cost[from] = 0; dist[from] = 0;
    heap.push(0, 0, from);
    while (heap.n) {
      heap.pop();
      const u = heap.node, w = heap.key, d = heap.tie;
      if (w > cost[u] || (w === cost[u] && d > dist[u])) continue;
      if (u === to) break;
      for (let q = off[u]; q < off[u + 1]; q++) {
        const e = adjE[q], dir = adjD[q], v = adjV[q], kf = this.factor(e, o);
        if (kf === Infinity) continue;
        const sl = slope[e] * dir, r = Math.ceil(Math.max(Math.max(0, sl) / o.maxUp, Math.max(0, -sl) / o.maxDown) * 100) / 100;
        const nw = Math.max(w, r), nd = d + length[e] * kf;
        if (nw < cost[v] || (nw === cost[v] && nd < dist[v])) { cost[v] = nw; dist[v] = nd; prevNode[v] = u; prevEdge[v] = e; prevDir[v] = dir; heap.push(nw, nd, v); }
      }
    }
  }
  path(target) {
    if (target < 0 || this.cost[target] === Infinity) return null;
    const nodes = [target], edges = [], dirs = [];
    for (let v = target; this.prevNode[v] !== -1;) { edges.push(this.prevEdge[v]); dirs.push(this.prevDir[v]); v = this.prevNode[v]; nodes.push(v); }
    return nodes.length < 2 ? null : { nodes: nodes.reverse(), edges: edges.reverse(), dirs: dirs.reverse() };
  }
  line(nodes) { return nodes.map(n => [this.ilo[n] / 1e6, this.ila[n] / 1e6]); }

  result(p, kind, o) {
    const n = p.nodes.length, r = {
      kind, line: this.line(p.nodes), gaps: [], up: 0, down: 0, climb: 0, steepPieces: 0, crossings: 0, unmarked: 0, steepSpots: 0, steepestSpot: 0, steepestSpotUp: true, fromPoints: 0, fromModel: 0,
      meters: 0, at: new Float64Array(n), height: new Float32Array(n), slope: new Float32Array(n), kinds: new Uint8Array(n - 1)
    };
    r.height[0] = this.height[p.nodes[0]];
    for (let k = 0, before = 255; k < n - 1; k++) {
      const e = p.edges[k], dir = p.dirs[k], kd = this.kind[e], len = this.length[e], s = this.slope[e] * dir, along = this.spot[e] * dir;
      if (kd === CROSSING && before !== CROSSING) r.crossings++;
      before = r.kinds[k] = kd;
      if (Math.abs(along) > (along > 0 ? o.maxUp : o.maxDown)) { r.steepSpots++; if (Math.abs(along) > r.steepestSpot) { r.steepestSpot = Math.abs(along); r.steepestSpotUp = along > 0; } }
      r.meters += len;
      if (e >= this.firstUnmarked) r.unmarked++; else if (this.src[e] <= 1) r.fromPoints += len; else if (this.src[e] <= 3) r.fromModel += len;
      r.up = Math.max(r.up, s); r.down = Math.max(r.down, -s);
      if (s > 0) r.climb += s * len;
      if (s > o.maxUp + 1e-9 || -s > o.maxDown + 1e-9) r.steepPieces++;
      r.at[k + 1] = r.meters; r.height[k + 1] = this.height[p.nodes[k + 1]]; r.slope[k + 1] = s;
    }
    return r;
  }
  /** When no route stays within the limits, the place itself often sits on a steep driveway or path: start anywhere
      within 150 m and end at the reachable point within 150 m of the destination that is closest to it. */
  nearby(from, to, o) {
    this.search(this.near(from, 150).map(([n, d]) => [n, d * 20]), -1, o);
    let best = -1, bestCost = Infinity;
    for (const [n, d] of this.near(to, 150)) { const c = this.cost[n] + d * 20; if (c < bestCost) { bestCost = c; best = n; } }
    if (best < 0) return null;
    const p = this.path(best);
    if (!p) return null;
    const first = p.nodes[0], last = p.nodes[p.nodes.length - 1];
    if (first === from && last === to) return null;
    const r = this.result(p, 'nearby', o);
    if (first !== from) { this.search([[from, 0]], first, LOOSE); const g = this.path(first); if (g) r.gaps.push(this.line(g.nodes)); }
    if (last !== to) { this.search([[last, 0]], to, LOOSE); const g = this.path(to); if (g) r.gaps.push(this.line(g.nodes)); }
    return r;
  }
  /** A route within the limits; else one that starts or ends a little away from the places; else the gentlest one. */
  route(from, to, o) {
    this.search([[from, 0]], to, o);
    let p = this.path(to);
    if (p) return this.result(p, 'within', o);
    const r = this.nearby(from, to, o);
    if (r) return r;
    this.gentlest(from, to, o);
    p = this.path(to);
    return p ? this.result(p, 'gentlest', o) : null;
  }
  /** What is within `range` meters of walking, along stretches no steeper than the uphill limit either way, so the same way leads back. */
  reach(start, range, o) {
    const { off, adjV, adjE, slope, length, ea, eb, ne } = this, far = new Float64Array(this.nn).fill(Infinity), heap = new Heap();
    const open = e => Math.abs(slope[e]) <= o.maxUp + 1e-9 && this.factor(e, o) !== Infinity;
    far[start] = 0;
    heap.push(0, 0, start);
    while (heap.n) {
      heap.pop();
      const u = heap.node, d = heap.key;
      if (d > far[u]) continue;
      for (let q = off[u]; q < off[u + 1]; q++) {
        const e = adjE[q], v = adjV[q], nd = d + length[e];
        if (nd < far[v] && nd <= range && open(e)) { far[v] = nd; heap.push(nd, 0, v); }
      }
    }
    const lines = [];
    for (let e = 0; e < ne; e++) if (far[ea[e]] !== Infinity && far[eb[e]] !== Infinity && open(e)) for (const n of [ea[e], eb[e]]) lines.push(px(this.ilo[n] / 1e6), py(this.ila[n] / 1e6));
    return { lines, far };
  }
}
let graphNow = null;
async function graphOf(ids) {
  const key = ids.join('-');
  if (graphNow && graphNow.key === key) return graphNow.graph;
  const [n, ...groups] = await Promise.all([net(), ...ids.map(group)]);
  graphNow = null;                             // let go of the old one before the new one is made
  graphNow = { key, graph: new Graph(groups, n) };
  return graphNow.graph;
}
/** The groups a route between two places may need: every group within 1.5 km of the box around them. */
function groupsBetween(a, b) {
  const x1 = px(a.lon), y1 = py(a.lat), x2 = px(b.lon), y2 = py(b.lat), pad = perMeterAt((a.lat + b.lat) / 2) * 1500;
  if (!covers(a.lat, a.lon) || !covers(b.lat, b.lon)) return [];
  const box = [Math.min(x1, x2) - pad, Math.min(y1, y2) - pad, Math.max(x1, x2) + pad, Math.max(y1, y2) + pad];
  return GROUPS.filter(g => touches(g.box, box)).map(g => g.id).sort((p, q) => p - q);
}
/** The steep stretches (5% and up) of a route, each at its steepest spot: [lon, lat, slope along the way]. A short easier
    part does not end a stretch, and a stretch under 8 m counts only if it holds the steepest spot of the whole route. */
function grades(r) {
  const out = [], n = r.at.length, steepest = r.slope.reduce((m, s, i) => i ? Math.max(m, Math.abs(s)) : m, 0);
  let way = 0, first = 0, last = 0, top = 0;
  const close = () => {
    if (way && (r.at[last] - r.at[first - 1] >= 8 || Math.abs(r.slope[top]) === steepest)) {
      const a = r.line[top - 1], b = r.line[top];
      out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, r.slope[top]]);
    }
    way = 0;
  };
  for (let i = 1; i < n; i++) {
    const s = r.slope[i], now = Math.abs(s) >= .05 ? Math.sign(s) : 0;
    if (way && (now && now !== way || r.at[i - 1] - r.at[last] > 25)) close();
    if (!now) continue;
    if (!way) { way = now; first = top = i; }
    last = i;
    if (Math.abs(s) > Math.abs(r.slope[top])) top = i;
  }
  close();
  return out;
}
/** {route} or {problem}. */
async function route({ from, to, up, down, avoidStreets }) {
  await ready;
  if (!covers(from.lat, from.lon)) return { problem: 'startOutside' };
  if (!covers(to.lat, to.lon)) return { problem: 'endOutside' };
  const ids = groupsBetween(from, to);
  if (!ids.length) return { problem: 'outside' };
  if (ids.length > 16) return { problem: 'far' };
  const [g] = await Promise.all([graphOf(ids), crossings()]), s = g.snap(from.lat, from.lon), t = g.snap(to.lat, to.lon);
  if (s < 0) return { problem: 'startNoPath' };
  if (t < 0) return { problem: 'endNoPath' };
  if (s === t) return { problem: 'same' };
  const r = g.route(s, t, { maxUp: up / 100, maxDown: down / 100, avoidStreets });
  if (!r) return { problem: 'none' };
  r.grades = grades(r);
  r.curbs = await curbsOf(r);
  r.steps = await stepsOf(r, ids);
  return { route: r };
}

/* ---------- the curbs of the crossings a route uses ---------- */
/** The crossing on this stretch of route, if one lies within meters of it: the one with the most cautious record, then the nearest. */
function crossingOn(c, line, i0, i1, meters) {
  const pts = [];
  for (let i = i0; i <= i1; i++) pts.push([px(line[i][0]), py(line[i][1])]);
  const r = perMeterAt(line[i0][1]) * meters, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  let best = -1, bestD = Infinity;
  c.grid.each(Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r, i => {
    let d = pts.length === 1 ? toSegment(c.nx[i], c.ny[i], ...pts[0], ...pts[0]) : Infinity;
    for (let k = 0; k < pts.length - 1; k++) d = Math.min(d, toSegment(c.nx[i], c.ny[i], ...pts[k], ...pts[k + 1]));
    if (d > r) return;
    d += caution(c.curb[i]) * 1e9;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
async function curbsOf(r) {
  const c = await crossings(), s = { ramps: 0, raised: 0, rolled: 0, likely: 0, unknown: 0, raisedAt: [] }, n = r.kinds.length;
  for (let i = 0; i < n;) {
    if (r.kinds[i] !== CROSSING) { i++; continue; }
    let j = i;
    while (j + 1 < n && r.kinds[j + 1] === CROSSING) j++;
    const hit = crossingOn(c, r.line, i, j + 1, 4), k = hit < 0 ? CURB.unknown : c.curb[hit];
    if (goodCurb(k)) s.ramps++;
    else if (k === CURB.raised) { s.raised++; s.raisedAt.push(i); }
    else if (k === CURB.rolled) s.rolled++;
    else if (k === CURB.likely) s.likely++;
    else s.unknown++;
    i = j + 1;
  }
  return s;
}

/* ---------- street names, for the steps ---------- */
const roadsP = new Map(), RC = 0.001;
class Roads {
  constructor(buffer) {
    const v = new DataView(buffer), nn = v.getUint32(4, true), nr = v.getUint32(8, true), np = v.getUint32(12, true), bla = v.getInt32(16, true), blo = v.getInt32(20, true), text = new TextDecoder();
    let o = 24;
    this.names = [];
    for (let i = 0; i < nn; i++) { const l = v.getUint16(o, true); this.names.push(text.decode(new Uint8Array(buffer, o + 2, l))); o += 2 + l; }
    const nameOf = i => v.getUint16(o + 2 * i, true), counts = o + 2 * nr, deltas = counts + 4 * nr;
    this.lat = new Float64Array(np); this.lon = new Float64Array(np); this.seg = new Int32Array(np).fill(-1); this.cells = new Map();
    for (let r = 0, k = 0; r < nr; r++) {
      const n = v.getUint32(counts + 4 * r, true);
      for (let j = 0, a = bla, b = blo; j < n && k < np; j++, k++) {
        a += v.getInt32(deltas + 8 * k, true); b += v.getInt32(deltas + 8 * k + 4, true);
        this.lat[k] = a / 1e6; this.lon[k] = b / 1e6;
        if (j < n - 1) this.seg[k] = nameOf(r);
      }
    }
    for (let k = 0; k < np - 1; k++) {
      if (this.seg[k] < 0) continue;
      const y0 = Math.floor(Math.min(this.lat[k], this.lat[k + 1]) / RC), y1 = Math.floor(Math.max(this.lat[k], this.lat[k + 1]) / RC);
      const x0 = Math.floor(Math.min(this.lon[k], this.lon[k + 1]) / RC), x1 = Math.floor(Math.max(this.lon[k], this.lon[k + 1]) / RC);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const id = y * 1048576 + x; const l = this.cells.get(id); if (l) l.push(k); else this.cells.set(id, [k]); }
    }
  }
  /** The named street closest to a spot, within `meters`, running roughly along `bearing` (parallel) or across it. */
  street(la, lo, bearing, parallel, meters) {
    const kx = 111320 * Math.cos(la * RAD), ky = 111320, dLat = meters / ky, dLon = meters / kx;
    let best = -1, bestD = Infinity;
    for (let y = Math.floor((la - dLat) / RC); y <= Math.floor((la + dLat) / RC); y++) for (let x = Math.floor((lo - dLon) / RC); x <= Math.floor((lo + dLon) / RC); x++) {
      for (const k of this.cells.get(y * 1048576 + x) || []) {
        if (k === best) continue;
        const ax = (this.lon[k] - lo) * kx, ay = (this.lat[k] - la) * ky, dx = (this.lon[k + 1] - this.lon[k]) * kx, dy = (this.lat[k + 1] - this.lat[k]) * ky, l2 = dx * dx + dy * dy;
        if (!(l2 > 0.01)) continue;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)), d = Math.hypot(ax + t * dx, ay + t * dy);
        if (!(d <= meters && d < bestD)) continue;
        let diff = Math.abs((Math.atan2(dx, dy) / RAD - bearing) % 180);
        if (diff > 90) diff = 180 - diff;      // streets have no direction
        if (parallel ? diff <= 30 : diff >= 45) { best = k; bestD = d; }
      }
    }
    return best < 0 ? null : { name: this.names[this.seg[best]], d: bestD };
  }
}
function roads(id) {
  if (!roadsP.has(id)) { const p = getPacked('r/' + id + '.ocr').then(b => new Roads(b)).catch(() => { roadsP.delete(id); return null; }); roadsP.set(id, p); }
  return roadsP.get(id);
}

/* ---------- step-by-step directions; the page puts them into words ---------- */
const WALK = 0, CROSS = 1, ROAD = 2, LOTS = 3;
function bearing(a, b) {                       // [lon, lat]
  const d = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD;
  return d < 0 ? d + 360 : d;
}
async function stepsOf(r, ids) {
  const list = (await Promise.all(ids.map(roads))).filter(Boolean), c = await crossings(), n = r.line.length, pieces = [];
  if (n < 2) return [];
  for (let i = 0; i < n - 1; i++) {
    const a = r.line[i], b = r.line[i + 1], length = r.at[i + 1] - r.at[i], k = r.kinds[i], last = pieces[pieces.length - 1];
    const cat = k === 1 ? CROSS : k === 4 || k === 8 || k === 9 ? ROAD : k === 5 ? LOTS : k === 6 ? (last ? last.cat : WALK) : WALK;
    let name = last ? last.name : null;
    if (cat === LOTS) name = null;             // a parking aisle is one step, whatever street is near
    else if (length >= 3 && k !== 6) {
      const la = (a[1] + b[1]) / 2, lo = (a[0] + b[0]) / 2, across = cat === CROSS;
      let best = null;
      for (const road of list) { const hit = road.street(la, lo, bearing(a, b), !across, across ? 25 : 35); if (hit && hit.d < (best ? best.d : Infinity)) best = hit; }
      name = best ? best.name : null;
    }
    pieces.push({ kind: k, cat, name, length, slope: r.slope[i + 1] });
  }
  // stretches of one kind along one street; one crossing stays one step even when split at a median
  const legs = [], len = l => r.at[l.last + 1] - r.at[l.first];
  pieces.forEach((p, i) => {
    const last = legs[legs.length - 1];
    if (last && last.cat === p.cat && (last.name === p.name || p.cat === CROSS)) { last.last = i; if (last.name === null) last.name = p.name; }
    else legs.push({ cat: p.cat, name: p.name, first: i, last: i });
  });
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < legs.length;) {        // short stretches join a neighbor
      const l = legs[i];
      if (l.cat !== CROSS && len(l) < 25 && legs.length > 1) {
        if (i > 0 && legs[i - 1].cat !== CROSS) { legs[i - 1].last = l.last; legs.splice(i, 1); changed = true; continue; }
        if (i + 1 < legs.length && legs[i + 1].cat !== CROSS) { legs[i + 1].first = l.first; legs.splice(i, 1); changed = true; continue; }
      }
      i++;
    }
    for (let k = 1; k < legs.length - 1; k++) { // a short blip between two stretches of the same street
      const a = legs[k - 1], l = legs[k], b = legs[k + 1];
      if (l.cat === WALK && a.cat === WALK && b.cat === WALK && a.name === b.name && l.name !== a.name && len(l) < 60) { l.name = a.name; changed = true; }
    }
    for (let j = 1; j < legs.length;) {
      if (legs[j].cat === legs[j - 1].cat && legs[j].name === legs[j - 1].name && legs[j].cat !== CROSS) { legs[j - 1].last = legs[j].last; legs.splice(j, 1); changed = true; } else j++;
    }
  }
  const startBearing = l => { let j = l.first + 1; while (j <= l.last && r.at[j] - r.at[l.first] < 15) j++; return bearing(r.line[l.first], r.line[Math.min(j, l.last + 1)]); };
  const endBearing = l => { let j = l.last; while (j > l.first && r.at[l.last + 1] - r.at[j] < 15) j--; return bearing(r.line[j], r.line[l.last + 1]); };
  const steps = legs.map((l, index) => {
    let turn = 0;                              // 0 straight on, 1 bear, 2 turn, 3 turn around; below zero to the left
    if (index) {
      let delta = (startBearing(l) - endBearing(legs[index - 1])) % 360;
      if (delta > 180) delta -= 360;
      if (delta <= -180) delta += 360;
      const m = Math.abs(delta), size = m < 25 ? 0 : m < 60 ? 1 : m < 150 ? 2 : 3;
      turn = size === 3 ? 3 : delta > 0 ? size : -size;
    }
    const byKind = {};
    let up = 0, down = 0, most = 0, main = 0;
    for (let i = l.first; i <= l.last; i++) {
      const p = pieces[i];
      if (p.kind !== 6) { byKind[p.kind] = (byKind[p.kind] || 0) + p.length; if (byKind[p.kind] > most) { most = byKind[p.kind]; main = p.kind; } }
      up = Math.max(up, p.slope); down = Math.max(down, -p.slope);
    }
    const s = { cat: l.cat, name: l.name, turn, first: index === 0, head: Math.floor(((startBearing(l) + 22.5) % 360) / 45) % 8, kind: main, meters: len(l), up, down, at: l.first };
    if (l.cat === CROSS) { const hit = crossingOn(c, r.line, l.first, l.last + 1, 4); s.curb = hit < 0 ? CURB.unknown : c.curb[hit]; }
    return s;
  });
  steps.push({ arrive: true, at: n - 1, meters: 0, up: 0, down: 0 });
  return steps;
}

/* ---------- where I can go ---------- */
/** The outline around these paths: everything within `radius` meters of one, with small gaps filled and the corners rounded. */
function outline(lines, radius, cell, perMeter) {
  if (lines.length < 4) return { outer: [], holes: [] };
  const step = cell * perMeter, reach = radius / cell;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < lines.length; i += 2) { minX = Math.min(minX, lines[i]); maxX = Math.max(maxX, lines[i]); minY = Math.min(minY, lines[i + 1]); maxY = Math.max(maxY, lines[i + 1]); }
  const margin = Math.ceil(reach) + 3, x0 = minX - margin * step, y0 = minY - margin * step;
  const w = Math.ceil((maxX - minX) / step) + 2 * margin + 1, h = Math.ceil((maxY - minY) / step) + 2 * margin + 1;
  if (w <= 2 || h <= 2 || w * h >= 1000000) return { outer: [], holes: [] };
  const most = reach + 1.5, span = Math.ceil(most), far = new Float32Array(w * h).fill(most), edge = Math.fround(reach);
  for (let i = 0; i < lines.length; i += 4) {
    const ax = (lines[i] - x0) / step, ay = (lines[i + 1] - y0) / step, vx = (lines[i + 2] - x0) / step - ax, vy = (lines[i + 3] - y0) / step - ay, l2 = vx * vx + vy * vy;
    const gx0 = Math.max(0, Math.trunc(Math.min(ax, ax + vx)) - span), gx1 = Math.min(w - 1, Math.trunc(Math.max(ax, ax + vx)) + span + 1);
    const gy0 = Math.max(0, Math.trunc(Math.min(ay, ay + vy)) - span), gy1 = Math.min(h - 1, Math.trunc(Math.max(ay, ay + vy)) + span + 1);
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const qx = gx - ax, qy = gy - ay, t = l2 > 0 ? Math.max(0, Math.min(1, (qx * vx + qy * vy) / l2)) : 0, dx = qx - t * vx, dy = qy - t * vy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < far[gy * w + gx]) far[gy * w + gx] = d;
    }
  }
  // small gaps between paths count as within reach: fill the ones no wider than a big block
  const seen = new Uint8Array(w * h), stack = [], most2 = Math.trunc((160 / cell) * (160 / cell));
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || far[s] < edge) continue;
    const gap = [];
    let open = false;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const c = stack.pop(), cx = c % w, cy = (c - cx) / w;
      gap.push(c);
      if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) open = true;
      if (cx > 0 && !seen[c - 1] && far[c - 1] >= edge) { seen[c - 1] = 1; stack.push(c - 1); }
      if (cx < w - 1 && !seen[c + 1] && far[c + 1] >= edge) { seen[c + 1] = 1; stack.push(c + 1); }
      if (cy > 0 && !seen[c - w] && far[c - w] >= edge) { seen[c - w] = 1; stack.push(c - w); }
      if (cy < h - 1 && !seen[c + w] && far[c + w] >= edge) { seen[c + w] = 1; stack.push(c + w); }
    }
    if (!open && gap.length < most2) for (const c of gap) far[c] = 0;
  }
  // walk around it: each grid square the edge passes through gives a short line, and the lines join into loops
  const next = new Map(), spot = new Map();
  const cross = (a, b) => {
    const id = a * 2 + (b === a + 1 ? 0 : 1);
    if (!spot.has(id)) { const f = (edge - far[a]) / (far[b] - far[a]), x = a % w, y = Math.trunc(a / w); spot.set(id, b === a + 1 ? [x + f, y] : [x, y + f]); }
    return id;
  };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = y * w + x, b = a + 1, c = a + w, d = c + 1, code = (far[a] < edge ? 1 : 0) + (far[b] < edge ? 2 : 0) + (far[d] < edge ? 4 : 0) + (far[c] < edge ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const top = () => cross(a, b), right = () => cross(b, d), bottom = () => cross(c, d), left = () => cross(a, c), go = (p, q) => next.set(p, q);
    switch (code) {                            // the inside stays on the right hand
      case 1: go(top(), left()); break; case 2: go(right(), top()); break; case 3: go(right(), left()); break; case 4: go(bottom(), right()); break;
      case 5: go(top(), right()); go(bottom(), left()); break; case 6: go(bottom(), top()); break; case 7: go(bottom(), left()); break; case 8: go(left(), bottom()); break;
      case 9: go(top(), bottom()); break; case 10: go(right(), bottom()); go(left(), top()); break; case 11: go(right(), bottom()); break; case 12: go(left(), right()); break;
      case 13: go(top(), right()); break; default: go(left(), top());
    }
  }
  const outer = [], holes = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const loop = [];
    let at = start;
    while (next.has(at)) { const to = next.get(at); next.delete(at); loop.push(spot.get(at)); at = to; }
    if (at !== start || loop.length < 8) continue;
    let area = 0;
    for (let i = 0; i < loop.length; i++) { const p = loop[i], q = loop[(i + 1) % loop.length]; area += p[0] * q[1] - q[0] * p[1]; }
    let p = loop;
    for (let round = 0; round < 6; round++) p = p.map((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length]; return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4]; });
    const ring = p.map(q => [lonOf(x0 + q[0] * step), latOf(y0 + q[1] * step)]);
    ring.push(ring[0]);
    (area > 0 ? outer : holes).push(ring);
  }
  return { outer, holes };
}
/** Every place the person can get to and come back from without a stretch over their limit. */
async function reach({ lat, lon, miles, limit, avoidStreets }) {
  await ready;
  if (!covers(lat, lon)) return { problem: 'outside' };
  const range = miles * 1609.344, r = perMeterAt(lat) * range, x = px(lon), y = py(lat), box = [x - r, y - r, x + r, y + r];
  const ids = GROUPS.filter(g => touches(g.box, box)).map(g => g.id).sort((p, q) => p - q), [g, index] = await Promise.all([graphOf(ids), places()]), s = g.snap(lat, lon);
  if (s < 0) return { problem: 'startNoPath' };
  const { lines, far } = g.reach(s, range, { maxUp: limit, maxDown: limit, avoidStreets }), shape = outline(lines, Math.max(35, range / 32), Math.max(8, range / 80), perMeterAt(lat));
  // how far it is to walk to a place: to the path nearest to it, the one a route would end on, if within 120 m
  const C = 0.0012, cells = new Map(), key = (la, lo, dy, dx) => (Math.floor(la / C) + dy) * 1048576 + Math.floor(lo / C) + dx, la0 = g.lat(s), lo0 = g.lon(s), tall = (range + 200) / 111320, wide = tall / Math.cos(la0 * RAD);
  for (const n of g.snapNodes) { const la = g.lat(n), lo = g.lon(n); if (Math.abs(la - la0) > tall || Math.abs(lo - lo0) > wide) continue; const k = key(la, lo, 0, 0), l = cells.get(k); if (l) l.push(n); else cells.set(k, [n]); }
  const out = [];
  for (const p of index.around(lat, lon, range)) {
    let best = Infinity, bestD = 120;
    const squeeze = Math.cos(p.lat * RAD);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const n of cells.get(key(p.lat, p.lon, dy, dx)) || []) {
      const qy = (g.lat(n) - p.lat) * 111320, qx = (g.lon(n) - p.lon) * 111320 * squeeze, d = Math.sqrt(qx * qx + qy * qy);
      if (d < bestD) { bestD = d; best = far[n]; }
    }
    if (best !== Infinity) out.push({ ...p, meters: best });
  }
  out.sort((a, b) => a.meters - b.meters);
  return { ...shape, places: out };
}

/* ---------- places, streets and addresses ---------- */
const OPTIONAL = new Set(['the', 'a', 'an', 'of', 'at', 'in', 'on', 'oc', 'ca', 'mall', 'plaza', 'center', 'centre', 'shopping', 'store', 'shop', 'hospital', 'dealer', 'dealership', 'company', 'inc', 'co']);
const SAME = { saint: 'st', mount: 'mt' }, STREET_KIND = 250, VILLAGE_KIND = 251;
function searchKey(s) {
  const out = s.normalize('NFD').replace(/[\p{M}'’‘ʼ`]+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return /saint|mount/.test(out) ? out.split(' ').map(w => SAME[w] || w).join(' ') : out;
}
/* the other way to write a word: "jeffrey rd" finds Jeffrey Road, "4th st" also Fourth Street */
const FULL = { st: 'street', ave: 'avenue', av: 'avenue', dr: 'drive', cir: 'circle' };      // these start the long word anyway; only the order of the results needs them
const SHORT = {
  rd: 'road', blvd: 'boulevard', bl: 'boulevard', pkwy: 'parkway', pky: 'parkway', hwy: 'highway', ln: 'lane', ct: 'court', pl: 'place', sq: 'square', ter: 'terrace', terr: 'terrace', trl: 'trail', cyn: 'canyon',
  ctr: 'center', hts: 'heights', fwy: 'freeway', plz: 'plaza', vlg: 'village', wy: 'way', mtn: 'mountain', apts: 'apartments',
};
const OTHER = {
  ...SHORT, '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth', '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth',
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th',
};
const WAY = { n: 'north', s: 'south', e: 'east', w: 'west' }, DIRECTION = new Set([...Object.keys(WAY), ...Object.values(WAY)]);
const NUMBER = /^\p{N}/u, starts = (key, t) => key.startsWith(t) || key.includes(' ' + t), has = (key, words) => (' ' + key + ' ').includes(' ' + words + ' ');
/** Many names as one row of text, each after a space and before a line end, so a single pass finds a word in all of them. */
class NameRow {
  constructor(keys) {
    this.begin = new Int32Array(keys.length + 1);
    keys.forEach((k, i) => { this.begin[i + 1] = this.begin[i] + k.length + 2; });
    this.text = keys.length ? ' ' + keys.join('\n ') + '\n' : '';
  }
  /** Which names have a word that starts with one of `words` (or, with `whole`, is one of them). */
  having(words, whole) {
    const { begin, text } = this, out = new Uint8Array(begin.length - 1);
    for (const w of words) {
      const look = ' ' + w;
      for (let at = text.indexOf(look), i = 0; at >= 0; at = text.indexOf(look, at + 1)) {
        while (begin[i + 1] <= at) i++;
        const after = text.charCodeAt(at + look.length);
        if (!whole || after === 32 || after === 10) out[i] = 1;
      }
    }
    return out;
  }
}
/** The names that have every word, except optional ones, and at least one of them. */
function matches(words, list) {
  const out = [], n = words[0][list].length;
  for (let i = 0; i < n; i++) {
    let hit = false, miss = false;
    for (const w of words) if (w[list][i]) hit = true; else if (!w.optional) { miss = true; break; }
    if (hit && !miss) out.push(i);
  }
  return out;
}
class Places {
  constructor(buffer, outlines) {
    const v = new DataView(buffer), text = new TextDecoder(), counts = [0, 1, 2, 3, 4, 5].map(i => v.getUint32(4 + 4 * i, true)), [nt, ns, na, np, nf, nv] = counts;
    let o = 28;
    const str = (l, skip) => { const s = text.decode(new Uint8Array(buffer, o + skip, l)); o += skip + l; return s; };
    const s8 = () => str(v.getUint8(o), 1), s16 = () => str(v.getUint16(o, true), 2), ints = (T, n) => { const a = new T(buffer.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += a.byteLength; return a; };
    this.types = []; for (let i = 0; i < nt; i++) this.types.push(s8());
    this.streets = []; for (let i = 0; i < ns; i++) this.streets.push(s16());
    this.start = ints(Uint32Array, ns + 1); this.ala = ints(Int32Array, na); this.alo = ints(Int32Array, na); this.numOff = ints(Uint32Array, na + 1); this.numBytes = ints(Uint8Array, this.numOff[na]);
    const n = np + nf + nv;
    this.names = new Array(n); this.kinds = new Uint8Array(n); this.la = new Int32Array(n); this.lo = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      this.names[i] = s16();
      this.kinds[i] = i < np ? v.getUint8(o++) : i < np + nf ? STREET_KIND : VILLAGE_KIND;
      this.la[i] = v.getInt32(o, true); this.lo[i] = v.getInt32(o + 4, true); o += 8;
    }
    this.streetKeys = this.streets.map(searchKey); this.keys = this.names.map(searchKey); this.outlines = outlines;
    this.villages = [];
    for (let i = np + nf; i < n; i++) this.villages.push([this.names[i], this.la[i] / 1e5, this.lo[i] / 1e5]);
    this.nameRow = new NameRow(this.keys); this.streetRow = new NameRow(this.streetKeys);
    this.areaKeys = new Set([...outlines.flatMap(o => [o.d, ...o.d.split(', ')]), ...this.villages.map(p => p[0])].map(searchKey));
    for (const o of outlines) {                // south, north, west and east end, to pass over far areas quickly
      o.box = [Infinity, -Infinity, Infinity, -Infinity];
      for (const g of o.r) for (let i = 0; i < g.length - 1; i += 2) o.box = [Math.min(o.box[0], g[i]), Math.max(o.box[1], g[i]), Math.min(o.box[2], g[i + 1]), Math.max(o.box[3], g[i + 1])];
    }
  }
  /** The addresses come later, in a file of their own: 606,000 of them. */
  addAddresses(buffer) {
    const v = new DataView(buffer), u = new Uint8Array(buffer), text = new TextDecoder(), ns = v.getUint32(4, true), na = v.getUint32(8, true), nb = v.getUint32(12, true), streets = new Array(ns), start = new Uint32Array(ns + 1), numOff = new Uint32Array(na + 1);
    let o = 24;
    for (let i = 0; i < ns; i++) { const l = v.getUint16(o, true); streets[i] = text.decode(u.subarray(o + 2, o + 2 + l)); o += 2 + l; }
    for (let i = 0; i < ns; i++, o += 2) start[i + 1] = start[i] + v.getUint16(o, true);
    const column = first => { const a = new Int32Array(na); let q = first; for (let i = 0; i < na; i++) { const z = u[o + i] | u[o + na + i] << 8 | u[o + 2 * na + i] << 16; q += (z >>> 1) ^ -(z & 1); a[i] = q; } o += 3 * na; return a; };
    const ala = column(v.getInt32(16, true)), alo = column(v.getInt32(20, true));
    for (let i = 0; i < na; i++) numOff[i + 1] = numOff[i] + u[o + i];
    Object.assign(this, { streets, start, ala, alo, numOff, numBytes: u.slice(o + na, o + na + nb), streetKeys: streets.map(searchKey) });
    this.streetRow = new NameRow(this.streetKeys);
  }
  /** The city a point is in, or the nearest neighborhood past the outlines. */
  area(la, lo) {
    for (const o of this.outlines) if (la >= o.box[0] && la <= o.box[1] && lo >= o.box[2] && lo <= o.box[3]) for (const r of o.r) {
      if (r.length < 6) continue;
      let inside = false;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i] > la) !== (r[j] > la) && lo < (r[j + 1] - r[i + 1]) * (la - r[i]) / (r[j] - r[i]) + r[i + 1]) inside = !inside;
      if (inside) return o.d;
    }
    let best = '', bestD = Infinity;
    for (const [name, a, b] of this.villages) { const d = (a - la) ** 2 + (b - lo) ** 2 * 0.69; if (d < bestD) { bestD = d; best = name; } }
    return best;
  }
  number(a) { let s = ''; for (let k = this.numOff[a]; k < this.numOff[a + 1]; k++) s += String.fromCharCode(this.numBytes[k]); return s; }
  /** The nearest mapped address to a point, such as "120 Meander", if one is within `meters`. */
  address(lat, lon, meters = 60) {
    const la = Math.round(lat * 1e5), lo = Math.round(lon * 1e5), limit = meters / 1.11, { ala, alo, start } = this;
    let best = -1, bestD = limit * limit;
    for (let i = 0, n = ala.length; i < n; i++) { const dy = ala[i] - la; if (dy > limit || dy < -limit) continue; const dx = alo[i] - lo, d = dy * dy + dx * dx * 0.69; if (d < bestD) { bestD = d; best = i; } }
    if (best < 0) return null;
    let low = 0, high = start.length - 1;
    while (high - low > 1) { const mid = (low + high) >> 1; if (start[mid] <= best) low = mid; else high = mid; }
    return low < this.streets.length ? this.number(best) + ' ' + this.streets[low] : null;
  }
  /** Places and addresses for what was typed; equally good ones come nearest first. */
  search(query, near, limit = 25) {
    const tokens = searchKey(query.replace(/#/g, ' unit ')).split(' ').filter(Boolean);
    while (tokens.length > 1 && /^(ca|california|usa|us|\d{5}|\d{9})$/.test(tokens[tokens.length - 1])) tokens.pop();
    if (tokens.length > 3 && NUMBER.test(tokens[0])) {       // "4199 campus dr suite 550, irvine"
      const i = tokens.findIndex((t, k) => k >= 2 && ['apt', 'suite', 'ste', 'unit', 'bldg'].includes(t));
      if (i > 0) tokens.splice(i, 2);
    }
    if (!tokens.length) return [];
    const i = tokens.indexOf('pch'), own = this.find(tokens, near, limit);
    if (i < 0) return own;
    const hits = this.find([...tokens.slice(0, i), 'pacific', 'coast', 'highway', ...tokens.slice(i + 1)], near, limit);
    return [...hits, ...own.filter(h => !hits.some(o => o.id === h.id))].slice(0, limit);
  }
  /** Everything with all of the words. The last ones may also name the city, "1201 n main st santa ana" or "costco tustin",
      and when nothing is found the first ones, "irvine target", or a direction may be left out. With `about`, the house
      numbers closest to the one that was typed. */
  find(tokens, near, limit, about) {
    const numbered = tokens.length > 1 && NUMBER.test(tokens[0]);
    const words = tokens.map((t, i) => {
      const way = i < tokens.length - 1 ? WAY[t] : null, forms = way ? [t, way] : OTHER[t] ? [t, OTHER[t]] : [t];      // the "s" of "s main st" is South, not the S of Street
      return { text: t, long: way || FULL[t] || SHORT[t] || t, optional: OPTIONAL.has(t), names: this.nameRow.having(forms, !!way), streets: numbered && i ? this.streetRow.having(forms, !!way) : null };
    });
    let hits = [];
    for (const plain of [false, true]) {
      const list = plain ? words.filter(w => !DIRECTION.has(w.text)) : words, text = part => part.map(w => w.text);
      if (plain && (!list.length || list.length === words.length)) break;
      if (!(plain && numbered)) hits = this.hits(list, [], plain, near, limit, about);      // a house number on a street without its direction needs the city too
      for (let cut = 1; cut <= 3 && cut < list.length; cut++) {
        const city = text(list.slice(-cut));
        if (!this.isArea(city, hits.length > 0)) continue;
        const more = this.hits(list.slice(0, -cut), city, plain, near, limit, about);
        if (!more.length) continue;
        hits.push(...more.filter(h => !hits.some(o => o.id === h.id)));
        break;
      }
      for (let cut = 1; cut <= 3 && !hits.length && !numbered && cut < list.length; cut++) {
        const city = text(list.slice(0, cut));
        if (this.isArea(city, true)) hits = this.hits(list.slice(cut), city, plain, near, limit);
      }
      if (hits.length) break;
    }
    return hits.slice(0, limit);
  }
  /** No such house number on the map: the closest ones on that street, then the street itself. */
  closest(query, near) {
    const tokens = searchKey(query.replace(/#.*/, '')).split(' ').filter(Boolean);
    while (tokens.length > 1 && /^(ca|california|usa|us|\d{5}|\d{9})$/.test(tokens[tokens.length - 1])) tokens.pop();
    if (tokens.length < 2 || !/^\d+$/.test(tokens[0])) return [];
    return [...this.find(tokens, near, 25, +tokens[0]).filter(h => h.kind === 'address').slice(0, 4), ...this.find(tokens.slice(1), near, 25).filter(h => h.kind === 'street').slice(0, 4)];
  }
  /** Whether these words name a city or a neighborhood of the map; with `whole`, its full name. */
  isArea(words, whole) {
    if (whole) return this.areaKeys.has(words.join(' '));
    for (const k of this.areaKeys) if (words.every(t => starts(k, t))) return true;
    return false;
  }
  /** `plain`: a direction was left out, so "1201 s main st" must not end up at 1201 North Main Street. */
  hits(words, city, plain, near, limit, about) {
    if (city.length && words.every(w => w.optional)) return [];
    const away = (la, lo) => near ? distance(near.lat, near.lon, la, lo) : 0, turned = k => plain && DIRECTION.has(k.split(' ', 1)[0]);
    const inCity = (la, lo) => { if (!city.length) return true; const k = searchKey(this.area(la, lo)); return city.every(t => starts(k, t)); };
    const hits = [];
    if (words.length >= 2 && NUMBER.test(words[0].text)) {       // "120 meander": a house number, then the street
      const number = words[0].text, list = [];
      for (const s of matches(words.slice(1), 'streets')) {
        if (turned(this.streetKeys[s])) continue;
        for (let a = this.start[s]; a < this.start[s + 1]; a++) {
          let off = 0;
          if (about) { off = Math.abs(parseInt(this.number(a), 10) - about); if (!(off <= 100)) continue; }
          else if (this.numOff[a + 1] - this.numOff[a] !== number.length || this.number(a).toLowerCase() !== number) continue;
          const la = this.ala[a] / 1e5, lo = this.alo[a] / 1e5;
          if (inCity(la, lo)) list.push({ off, m: away(la, lo), a, s, la, lo });
        }
      }
      list.sort((a, b) => a.off - b.off || a.m - b.m || a.a - b.a);
      for (const f of list.slice(0, limit)) hits.push({ id: -1 - f.a, title: this.number(f.a) + ' ' + this.streets[f.s], kind: 'address', area: this.area(f.la, f.lo), meters: f.m, lat: f.la, lon: f.lo });
      if (hits.length >= limit) return hits;
    }
    const q = words.map(w => w.text).join(' '), long = words.map(w => w.long).join(' '), found = [];       // places, named streets and villages
    for (const i of matches(words, 'names')) {
      const k = this.keys[i], la = this.la[i] / 1e5, lo = this.lo[i] / 1e5, kind = this.kinds[i];
      if (turned(k) || !inCity(la, lo)) continue;
      // first by how well the name fits, then by distance, with a small head start for neighborhoods, schools, parks and shopping centers and for shorter names (the school before the school's sports field)
      const rank = k === q || k === long ? 0 : k.startsWith(q) || k.startsWith(long) || has(k, q) || has(k, long) ? 1 : 2, m = away(la, lo), late = kind === VILLAGE_KIND ? 0 : kind === STREET_KIND ? 4 : ['school', 'park', 'center'].includes(this.types[kind]) ? 1 : 2;
      found.push({ rank, i, m, far: m + 400 * late + 40 * Math.max(0, k.length - q.length) });
    }
    found.sort((a, b) => a.rank - b.rank || a.far - b.far || a.i - b.i);
    const seen = new Map();                    // listed twice, as a point and as a building: shown once
    for (const f of found) {
      const i = f.i, la = this.la[i] / 1e5, lo = this.lo[i] / 1e5, name = this.names[i], twins = seen.get(name) || [];
      if (twins.some(t => distance(t[0], t[1], la, lo) < 60)) continue;
      twins.push([la, lo]); seen.set(name, twins);
      const kind = this.kinds[i];
      hits.push({ id: i, title: name, kind: kind === VILLAGE_KIND ? 'area' : kind === STREET_KIND ? 'street' : this.types[kind], area: kind === VILLAGE_KIND ? '' : this.area(la, lo), meters: f.m, lat: la, lon: lo });
      if (hits.length >= limit) break;
    }
    return hits;
  }
  /** Shops, food, parks and the other places around a spot (no streets or areas); a place that is in the list twice counts once. */
  around(lat, lon, meters) {
    const out = [], byName = new Map();
    for (let i = 0; i < this.names.length; i++) {
      if (this.kinds[i] >= this.types.length) continue;
      const la = this.la[i] / 1e5, lo = this.lo[i] / 1e5;
      if (Math.abs(la - lat) * 111320 > meters || distance(lat, lon, la, lo) > meters) continue;
      const twins = byName.get(this.keys[i]) || [];
      if (twins.some(t => distance(t[0], t[1], la, lo) < 60)) continue;
      twins.push([la, lo]); byName.set(this.keys[i], twins);
      out.push({ name: this.names[i], kind: this.types[this.kinds[i]], lat: la, lon: lo });
    }
    return out;
  }
}
const distance = (la1, lo1, la, lo) => { const dy = (la - la1) * 111320, dx = (lo - lo1) * 111320 * Math.cos(la1 * RAD); return Math.sqrt(dx * dx + dy * dy); };
let placesP = null;
function places() {
  if (!placesP) {
    placesP = Promise.all([getPacked('names.ocp'), getFile('outlines.json')]).then(([b, o]) => new Places(b, JSON.parse(new TextDecoder().decode(o))));
    placesP.catch(() => { placesP = null; });
  }
  return placesP;
}
let addressesP = null;
function addresses() {
  if (!addressesP) {
    addressesP = Promise.all([places(), getPacked('addresses.oca')]).then(([p, b]) => { p.addAddresses(b); return p; });
    addressesP.catch(() => { addressesP = null; });
  }
  return addressesP;
}

/* ---------- what the page can ask for ---------- */
const CALLS = {
  start, route, reach, tap,
  tile: ({ z, x, y, limit }) => slopeTile(z, x, y, limit),
  far: ({ z, x, y }) => getPacked('s/' + z + '/' + x + '/' + y + '.bin'),
  base: ({ z, x, y }) => getPacked('t/' + z + '/' + x + '/' + y + '.bin'),
  unpack: ({ data }) => unpack(data),
  places: async () => { await places(); addresses().catch(() => {}); return true; },
  search: async ({ text, near, limit }) => { const list = await (/\d/.test(text) ? addresses() : places()), hits = list.search(text, near, limit); return hits.length ? hits : list.closest(text, near); },
  address: async ({ lat, lon }) => (await addresses()).address(lat, lon),
  covers: async ({ lat, lon }) => { await ready; return covers(lat, lon); },
  warm: async ({ from, to }) => { await ready; const ids = groupsBetween(from, to); if (ids.length && ids.length <= 16) await graphOf(ids); return true; }
};
if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined') self.onmessage = async e => {
  const { id, call, args } = e.data;
  try {
    const value = await CALLS[call](args || {});
    self.postMessage({ id, value }, value instanceof ArrayBuffer ? [value] : []);
  } catch (err) { self.postMessage({ id, error: String((err && err.message) || err) }); }
};
if (typeof module !== 'undefined') module.exports = { farTile, CALLS, Group, Graph, Places, Ramp, inflate, outline, getPacked, group, net, crossings, searchKey };
