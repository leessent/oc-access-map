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

/* ---------- one square of the map: its nodes, the short pieces between them, and what goes with them ---------- */
const GAP = 9, TRAIL = 10, GOLF = 11;          // kinds: a street beside a mapped sidewalk; an unpaved path or trail; a golf cart path
/* what is known about the sidewalk of a street that has none drawn (kind 4): nothing, recorded in OpenStreetMap, likely by the laser surveys, none seen in them.
   The same on a sidewalk or a crossing (kinds 0 and 1) that is not in OpenStreetMap: found by laser on a street with a recorded or a likely one. On a street with a
   sidewalk of its own (kind 9): its size, 0 small, 1 medium, 2 wide. On a driveway or a short connection (5, 6): 1 between the sidewalk and the middle of
   the street, which is not drawn. */
const NOTE = { recorded: 1, likely: 2, bare: 3 }, SIDEWALK = { unknown: 0, recorded: 1, likely: 2, none: 3 }, THIN = 12;      // THIN: only for drawing, a street where no sidewalk was seen
/* a gate or another barrier on the way: a stile, a turnstile or one recorded as no way for wheelchairs; one marked private; a gate or a chain nobody says more about; a short link to another level where an elevator is likely. How many meters a route goes round to avoid it */
const GATE = { none: 1, locked: 2, closed: 3, lift: 4 }, GATE_COST = [0, 0, 1000, 80, 300];
/* where the slope of a piece comes from: 0 to 4 and 6 the laser surveys (SOURCE in app.js), 7 the street beside an added sidewalk, 5 nowhere yet: the street is newer than the survey. Its slope is 0 in the data;
   it is drawn gray (BLANK, only for drawing), and a route takes it as if it were half as long again, for nobody knows how steep it is. */
const UNMEASURED = 5, BLANK = 13, BLANK_FACTOR = 1.5;
class Group {
  constructor(id, buffer) {
    const v = new DataView(buffer);
    if (v.getUint32(0) !== 0x4f434d31 || v.getUint32(4, true) !== 1) throw new Error('square ' + id + ' is not readable');   // OCM1
    const nn = v.getUint32(8, true), nc = v.getUint32(12, true), ni = v.getUint32(16, true), np = v.getUint32(20, true);
    const south = v.getFloat64(24, true), west = v.getFloat64(32, true), north = v.getFloat64(40, true), east = v.getFloat64(48, true);
    const la0 = v.getInt32(56, true), lo0 = v.getInt32(60, true);
    let la = la0, lo = lo0, z = 0, o = 64;
    const nodes = new Int32Array(buffer, o, 2 * nn); o += 8 * nn;
    const dz = new Int32Array(buffer, o, nn); o += 4 * nn;
    const table = new Uint32Array(buffer, o, 2 * nc); o += 8 * nc;
    const deltas = new Int32Array(buffer, o, ni); o += 4 * ni;
    const slopes = new Int16Array(buffer, o, np); o += 2 * np;
    const sources = new Uint8Array(buffer, o, np); o = (o + np + 3) & ~3;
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
    const walk = this.walk = new Uint8Array(np), style = this.style = new Uint8Array(np);
    for (let c = 0, di = 0, si = 0; c < nc; c++) {
      const w = table[2 * c], count = table[2 * c + 1], k = w & 255, flags = (w >> 8) & 255;
      for (let j = 0, node = 0, previous = 0; j < count; j++) {
        node += deltas[di + j];
        if (j) { pa[si] = previous; pb[si] = node; slope[si] = slopes[si] / 1000; kind[si] = k; priv[si] = flags & 2 ? 1 : 0; main[si] = flags & 1; walk[si] = k === 1 ? (flags >> 2) & 15 : (flags >> 2) & 3; style[si] = (k === 5 || k === 6) && walk[si] === 1 ? GAP : sources[si] === UNMEASURED && k !== GAP && k !== 7 ? BLANK : k === 4 && walk[si] === SIDEWALK.none ? THIN : k; si++; }
        previous = node;
      }
      di += count;
    }
    const x0 = px(west), y0 = py(north), w = px(east) - x0, h = py(south) - y0;
    this.box = [x0, y0, x0 + w, y0 + h];
    const perMeter = this.perMeter = perMeterAt((south + north) / 2), cell = perMeter * 150;
    this.levels = [{ a: pa, b: pb, slope, kind: style, grid: new Grid(x0, y0, w, h, cell, pa, pb, nx, ny) }, null, null, null];
    this.join = i => joined([0, 9, 18, 36, 70, 140][i] * perMeter, this, x0, y0, w, h, cell);
    if (o < buffer.byteLength) this.lists(buffer, o, la0, lo0);
  }
  lists(buffer, o, la, lo) {
    const [nm, nx, ns, nc, ng] = new Uint32Array(buffer, o, 5);
    o += 20;
    const ints = n => { const a = new Int32Array(buffer, o, n); o += 4 * n; return a; }, bytes = n => { const a = new Uint8Array(buffer, o, n); o += n; return a; }, degrees = (n, first) => Float64Array.from(ints(n), q => (q + first) / 1e6);
    /* crossings the map data is missing: the two ends (lat, lon, lat, lon in millionths of a degree) */
    this.missing = ints(4 * nm).map((q, i) => q + (i & 1 ? lo : la));
    /* pieces on which a route would cross a road without using a crossing, and the meters added for it */
    let i = 0;
    const at = ints(nx).map(q => i += q), sla = degrees(ns, la), slo = degrees(ns, lo), words = ints(ns), cla = degrees(nc, la), clo = degrees(nc, lo), gla = ints(ng).map(q => q + la), glo = ints(ng).map(q => q + lo);
    this.extra = { at, meters: bytes(nx) };
    /* crossings with what OpenStreetMap records about their curbs */
    this.crossings = { n: nc, lat: cla, lon: clo, type: bytes(nc), curb: bytes(nc), ...pointGrid(cla, clo) };
    /* gates and other barriers on the paths (GATE) */
    this.gates = { n: ng, la: gla, lo: glo, type: bytes(ng) };
    /* short steep spots: percent in tenths (10 bits), kind (4), bearing + 1 (9, 0: not known), percent of its line in tenths (9, at most 511) */
    this.spots = { n: ns, lat: sla, lon: slo, percent: Float64Array.from(words, q => (q & 1023) / 10), kind: Uint8Array.from(words, q => (q >>> 10) & 15), bearing: Int16Array.from(words, q => ((q >>> 14) & 511) - 1), line: Float64Array.from(words, q => ((q >>> 23) & 511) / 10), ...pointGrid(sla, slo) };
  }
  /** What to draw: the pieces close up (0), and pieces joined into spans of at least 9, 18 or 36 m further out. */
  level(i) { return this.levels[i] || (this.levels[i] = this.join(i)); }
  nearest(x, y, radius) {
    let best = -1, bestD = radius;
    const { pa, pb, nx, ny, style } = this;
    this.levels[0].grid.each(x - radius, y - radius, x + radius, y + radius, i => {
      if (style[i] === GAP) return;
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
/** Consecutive pieces of a chain joined until a span is at least `min` long. Steps, streets with no sidewalk and trails never join other kinds, since they are drawn differently. */
function joined(min, g, x0, y0, w, h, cell) {
  const { pa, pb, slope, style: kind, nx, ny } = g, n = pa.length, A = [], B = [], S = [], K = [];
  let start = -1, end = -1, length = 0, rise = 0, first = 0, family = -1;
  const close = () => { if (start >= 0) { A.push(start); B.push(end); S.push(length > 0 ? rise / length : 0); K.push(first); } start = -1; length = 0; rise = 0; };
  for (let i = 0; i < n; i++) {
    const k = kind[i];
    if (k === GAP) { close(); continue; }
    const f = k === 7 ? 1 : k === 8 ? 2 : k === THIN ? 4 : k === BLANK ? 5 : k >= TRAIL ? 3 : 0, p = pa[i], q = pb[i], dx = nx[q] - nx[p], dy = ny[q] - ny[p], d = Math.sqrt(dx * dx + dy * dy);
    if (start < 0 || p !== end || f !== family) { close(); start = p; first = k; family = f; }
    end = q; length += d; rise += Math.abs(slope[i]) * d;
    if (length >= min) close();
  }
  close();
  const a = Int32Array.from(A), b = Int32Array.from(B);
  return { a, b, slope: Float32Array.from(S), kind: Uint8Array.from(K), grid: new Grid(x0, y0, w, h, cell, a, b, nx, ny) };
}

/* ---------- the areas the map covers, and the squares read so far ---------- */
let GROUPS = [], ready = null, keep = 40;      // squares to keep in memory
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
/* The map in squares, one for each map tile of zoom 14, so the page fetches only what it shows and what lies on the way (d/c, made by cells.py). */
const CELL = 14, SIDE = WORLD / 2 ** CELL, cells = new Map();
let haveP = null;
/** Which squares there are: {c: {x: [first, last, first, last...]}, a: ...}. */
function have() { if (!haveP) { haveP = getFile('c/have.json').then(b => JSON.parse(new TextDecoder().decode(b))); haveP.catch(() => { haveP = null; }); } return haveP; }
const among = (runs, y) => { for (let i = 0; runs && i < runs.length; i += 2) if (y >= runs[i] && y <= runs[i + 1]) return true; return false; };
function square(cx, cy) {
  const id = cx + '/' + cy;
  let p = cells.get(id);
  if (p) { cells.delete(id); cells.set(id, p); return p; }
  p = have().then(h => among(h.c[cx], cy) ? getPacked('c/' + id + '.ocm').then(b => new Group(id, b)) : null);
  p.catch(() => cells.delete(id));
  cells.set(id, p);
  for (const old of cells.keys()) { if (cells.size <= keep) break; if (old !== id) cells.delete(old); }
  return p;
}
/** The squares a tile needs, each with the part of the map to take from it. */
async function squaresFor(z, x, y, box) {
  const list = [];
  if (z === CELL - 1) {
    for (let i = 0; i < 4; i++) { const cx = 2 * x + (i & 1), cy = 2 * y + (i >> 1); list.push(square(cx, cy).then(g => g && [g, [cx * SIDE, cy * SIDE, (cx + 1) * SIDE, (cy + 1) * SIDE]])); }
  } else list.push(square(x >> (z - CELL), y >> (z - CELL)).then(g => g && [g, box]));
  return (await Promise.all(list)).filter(Boolean);
}
async function squaresIn(box) {
  const list = [];
  for (let cx = Math.floor(box[0] / SIDE); cx <= Math.floor(box[2] / SIDE); cx++) for (let cy = Math.floor(box[1] / SIDE); cy <= Math.floor(box[3] / SIDE); cy++) list.push(square(cx, cy));
  return (await Promise.all(list)).filter(Boolean);
}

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
const LEVEL = { 13: 2, 14: 1 };                // tile zoom (512-pixel tiles) -> which spans to draw; the pieces themselves from 15. Zoom 11 and 12 are made ahead of time (far.js)
/** The part of the map a tile shows, with a little around it. */
const tileBox = (z, x, y) => { const S = WORLD / 2 ** z, pad = S * 0.02; return [x * S - pad, y * S - pad, (x + 1) * S + pad, (y + 1) * S + pad]; };
/** The slope lines in a tile, one feature for each color step. from: [[square, the part of the map to take from it]...] */
function slopeLines(from, z, x, y, count, at, binOf, snap = 1) {
  const S = WORLD / 2 ** z, x0 = x * S, y0 = y * S, k = EXTENT / S;
  const geoms = new Array(count).fill(null), lastX = new Int32Array(count), lastY = new Int32Array(count);
  for (const [g, box] of from) {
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
/** Steps are 21, streets with no sidewalk 22, trails 23; from 24 to 44 the same color steps again, for streets where no sidewalk was seen; 45 where the slope is not known. */
async function slopeTile(z, x, y, limit) {
  await ready;
  const S = WORLD / 2 ** z, x0 = x * S, y0 = y * S, k = EXTENT / S, ramp = new Ramp(limit);
  const from = await squaresFor(z, x, y, tileBox(z, x, y)), out = new Writer(65536), lines = slopeLines(from, z, x, y, 2 * BINS + 6, LEVEL[z] || 0, (kd, s) => kd === 7 ? BINS + 1 : kd === 8 ? BINS + 2 : kd === THIN ? BINS + 4 + ramp.bin(s) : kd === BLANK ? 2 * BINS + 5 : kd >= TRAIL ? BINS + 3 : ramp.bin(s));
  if (lines.length) out.part(3, layer('slope', ['b'], lines));
  if (z >= 15 && from.length) {                // the rings at crossings and the short steep spots, close up
    const { crossings: c, spots: s } = from[0][0], here = [x0, y0, x0 + S, y0 + S], cf = [], sf = [];
    const point = (X, Y) => { const w = new Writer(8); w.num(1 << 3 | 1); w.zig(Math.round((X - x0) * k)); w.zig(Math.round((Y - y0) * k)); return w; };
    c.grid.each(...here, i => { if (inside(here, c.nx[i], c.ny[i])) cf.push({ type: 1, geom: point(c.nx[i], c.ny[i]), tags: [c.curb[i]] }); });
    s.grid.each(...here, i => { if (shows(s, i, limit * 100) && inside(here, s.nx[i], s.ny[i])) sf.push({ type: 1, geom: point(s.nx[i], s.ny[i]), tags: [] }); });
    if (cf.length) out.part(3, layer('crossing', ['c'], cf));
    if (sf.length) out.part(3, layer('spot', [], sf));
  }
  return out.b.slice(0, out.n).buffer;
}

/* ---------- crossings and what OpenStreetMap records about their curbs ---------- */
/* 6 to 10: a ramp is likely, for nearly all crossings of that kind have one: walk signals or a marked crosswalk, yellow pads, a newer area, a ramp on one side, yellow pads in the air photos */
const CURB = { unknown: 0, lowered: 1, flush: 2, none: 3, raised: 4, rolled: 5, likely: 6 };
const goodCurb = c => c === 1 || c === 2 || c === 3, likelyCurb = c => c >= 6 && c <= 10;
const caution = c => c === CURB.raised ? 0 : c === CURB.rolled ? 1 : likelyCurb(c) ? 3 : goodCurb(c) ? 4 : 2;
function pointGrid(la, lo) {                   // la, lo in degrees
  const n = la.length, nx = new Float64Array(n), ny = new Float64Array(n), ids = new Int32Array(n);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = nx[i] = px(lo[i]), y = ny[i] = py(la[i]); ids[i] = i; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const m = perMeterAt(33.7);
  return { nx, ny, grid: new Grid(x0 - 50 * m, y0 - 50 * m, x1 - x0 + 100 * m, y1 - y0 + 100 * m, 300 * m, ids, ids, nx, ny) };
}
/** Whether the map shows a short steep spot: over this limit (in percent), on a line that is not. */
const shows = (s, i, limit) => s.percent[i] > limit && s.line[i] <= limit;

/** What the person tapped: a crossing, then a short steep spot, then a line. `unit`: map points per screen pixel; `close`: rings and dots are drawn. */
async function tap({ lat, lon, unit, close, limit }) {
  await ready;
  const x = px(lon), y = py(lat), r = 16 * unit, squares = await squaresIn([x - r, y - r, x + r, y + r]);
  if (close) {
    const closest = (what, d, ok) => { let best = null; for (const g of squares) { const c = g[what]; c.grid.each(x - d, y - d, x + d, y + d, i => { if (!ok(c, i)) return; const e = Math.hypot(c.nx[i] - x, c.ny[i] - y); if (e <= d) { d = e; best = [c, i]; } }); } return best; };
    const c = closest('crossings', 14 * unit, () => true), s = c ? null : closest('spots', 12 * unit, (s, i) => shows(s, i, limit * 100));
    if (c) return { what: 'crossing', lat: c[0].lat[c[1]], lon: c[0].lon[c[1]], type: c[0].type[c[1]], curb: c[0].curb[c[1]] };
    if (s) return { what: 'spot', lat: s[0].lat[s[1]], lon: s[0].lon[s[1]], percent: s[0].percent[s[1]], bearing: s[0].bearing[s[1]] };
  }
  let hit = null;
  for (const g of squares) { const h = g.nearest(x, y, hit ? hit.d : r); if (h && (!hit || h.d < hit.d)) hit = { g, ...h }; }
  if (!hit) return null;
  const { g, i } = hit, a = g.pa[i], b = g.pb[i], la1 = g.ila[a] / 1e6, lo1 = g.ilo[a] / 1e6, la2 = g.ila[b] / 1e6, lo2 = g.ilo[b] / 1e6, s = g.slope[i];
  let toward = null;
  if (Math.abs(s) >= 0.005) {
    const up = s > 0 ? 1 : -1, ang = (Math.atan2((la2 - la1) * up, (lo2 - lo1) * up * Math.cos(la1 * RAD)) / RAD + 360) % 360;
    toward = Math.round(ang / 45) % 8;         // 0 east, 1 northeast, 2 north ...
  }
  return { what: 'piece', slope: s, kind: g.kind[i], walk: g.walk[i] & 3, source: g.source[i], meters: metersBetween(la1, lo1, la2, lo2), toward, line: [[lo1, la1], [lo2, la2]] };
}

/* ---------- the walking network as one graph ---------- */
/* how many meters each meter counts as, by kind; a street with a sidewalk of its own beside it only to get across or onto the sidewalk; unpaved paths, trails and golf cart paths only where there is no other way within 20 times the distance */
const KIND_FACTOR = [1, 1, 1, 1, 1.25, 2.5, 1.05, Infinity, Infinity, 4, 20, 20];
/* the same for a street that has no sidewalk drawn, by what is known about one: a street where none was seen only when it saves more than half the way */
const WALK_FACTOR = [1.5, 1.1, 1.15, 2.5];
/* meters added to a driveway, a path or a short connection that meets the middle of a street with a sidewalk of its own: getting across there and not at a crossing. By the size of the street (small, medium, wide). */
const ACROSS = [0, 30, 60, 200, 200];
/* the same for the middle of a street itself, on each side of a junction with such a street: through the junction and not around it */
const THROUGH = [0, 25, 40, 200, 200];
/* meters added for each piece of a crossing (3 to 4.5 m), by its note (the first two bits of walk): 0 drawn in OpenStreetMap, 1 over a street whose cars stop or give way there,
   2 found from the sidewalks on both sides, 3 the same over a wide street with no signal, stop sign or marking on the map; and by its curbs (the next two bits): 0 a ramp is
   recorded or likely, 1 nothing known, 2 nothing known at a corner in an older area, where about 1 crossing in 4 lacks one, 3 a raised curb is recorded */
const CROSSING_BY = [0, 5, 10, 60].flatMap(curb => [15, 8, 15, 60].map(note => note + curb));
const SAME_SIDE = 60;                         // meters a way may count more that stays on its side of a street instead of going over and back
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
  /** squares: what it is made of; box: the area they cover together, or null when they are all there is. */
  constructor(squares, box) {
    let most = 0, pieces = 0;
    for (const g of squares) { most += g.nodeCount; pieces += g.pa.length + g.missing.length / 4; }
    const index = new NodeIndex(most), ila = new Int32Array(most), ilo = new Int32Array(most), height = new Float32Array(most);
    let ea = new Int32Array(pieces), eb = new Int32Array(pieces), slope = new Float32Array(pieces), length = new Float32Array(pieces);
    let kind = new Uint8Array(pieces), walk = new Uint8Array(pieces), priv = new Uint8Array(pieces), src = new Uint8Array(pieces), extra = new Float32Array(pieces), nn = 0, ne = 0;
    const snap = new Uint8Array(most);
    for (const g of squares) {
      const local = new Int32Array(g.nodeCount).fill(-1), { at, meters } = g.extra;
      const node = i => {
        if (local[i] >= 0) return local[i];
        const la = g.ila[i], lo = g.ilo[i], h = index.slot(la, lo);
        if (index.id[h] < 0) { index.id[h] = nn; index.la[h] = la; index.lo[h] = lo; ila[nn] = la; ilo[nn] = lo; height[nn] = g.height[i]; nn++; }
        return (local[i] = index.id[h]);
      };
      for (let i = 0, j = 0, n = g.pa.length; i < n; i++) {
        const k = g.kind[i], more = at[j] === i ? meters[j++] : 0;
        if (k === 7 || k === 8) continue;      // steps and streets with no sidewalk are never used
        const a = node(g.pa[i]), b = node(g.pb[i]);
        if (a === b) continue;
        ea[ne] = a; eb[ne] = b; slope[ne] = g.slope[i]; kind[ne] = k; walk[ne] = g.walk[i]; priv[ne] = g.priv[i]; src[ne] = g.source[i]; extra[ne] = more;
        length[ne] = metersBetween(ila[a] / 1e6, ilo[a] / 1e6, ila[b] / 1e6, ilo[b] / 1e6);
        if (g.main[i] && k <= 6) { snap[a] = 1; snap[b] = 1; }
        ne++;
      }
    }
    // crossings the map data is missing: used as unmarked crossings, never drawn
    const firstUnmarked = ne, had = new Set();
    for (const { missing: m } of squares) for (let q = 0; q < m.length; q += 4) {
      const a = index.get(m[q], m[q + 1]), b = index.get(m[q + 2], m[q + 3]), id = a * 8388608 + b;
      if (a < 0 || b < 0 || a === b || had.has(id)) continue;      // two squares may both have it
      had.add(id);
      const d = metersBetween(ila[a] / 1e6, ilo[a] / 1e6, ila[b] / 1e6, ilo[b] / 1e6);
      if (d < 0.5) continue;
      ea[ne] = a; eb[ne] = b; kind[ne] = CROSSING; src[ne] = 255;
      slope[ne] = Math.max(-0.05, Math.min(0.05, Math.fround(height[b] - height[a]) / d)); length[ne] = d;
      ne++;
    }
    ea = ea.subarray(0, ne); eb = eb.subarray(0, ne); slope = slope.subarray(0, ne); length = length.subarray(0, ne);
    kind = kind.subarray(0, ne); walk = walk.subarray(0, ne); priv = priv.subarray(0, ne); src = src.subarray(0, ne); extra = extra.subarray(0, ne);
    // gates: a route goes through one by way of the two pieces that meet there
    const gate = new Uint8Array(nn);
    for (const { gates: q } of squares) for (let i = 0; i < q.n; i++) { const n = index.get(q.la[i], q.lo[i]); if (n >= 0) gate[n] = q.type[i]; }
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
    // the middle of a street that has a sidewalk of its own (1 small, 2 medium, 3 wide), and how many streets meet there (a piece that two squares both have counts once)
    const mid = new Uint8Array(nn), legs = new Uint8Array(nn), street = e => kind[e] === GAP || kind[e] === STREET;
    for (let e = 0; e < firstUnmarked; e++) if (kind[e] === GAP) { const a = ea[e], b = eb[e], v = walk[e] + 1; if (mid[a] < v) mid[a] = v; if (mid[b] < v) mid[b] = v; }
    for (let n = 0; n < nn; n++) {
      if (!mid[n]) continue;
      for (let k = off[n], end = off[n + 1]; k < end; k++) {
        if (!street(adjE[k])) continue;
        let j = off[n];
        while (j < k && !(adjV[j] === adjV[k] && street(adjE[j]))) j++;
        if (j === k) legs[n]++;
      }
    }
    for (let e = 0; e < firstUnmarked; e++) {
      const k = kind[e], n = ea[e], m = eb[e], a = mid[n], b = mid[m];
      if (k === GAP || k === STREET) { const v = Math.max(legs[n] > 2 ? a : 0, legs[m] > 2 ? b : 0); if (v) extra[e] = Math.max(extra[e], THROUGH[v]); }
      else if ((k === 2 || k === 3 || k === LOT || k === 6 || k === TRAIL) && !a !== !b) extra[e] = Math.max(extra[e], ACROSS[Math.max(a, b)]);
    }
    Object.assign(this, { squares, box, nn, ne, ila, ilo, height, ea, eb, slope, length, kind, walk, priv, src, firstUnmarked, extra, gate, off, adjV, adjE, adjD });
    this.spot = this.placeSpots();
    let count = 0;
    for (let i = 0; i < nn; i++) count += snap[i];
    this.snapNodes = new Int32Array(count);
    for (let i = 0, j = 0; i < nn; i++) if (snap[i]) this.snapNodes[j++] = i;
    this.cost = new Float64Array(nn); this.prevNode = new Int32Array(nn); this.prevEdge = new Int32Array(nn); this.prevDir = new Int8Array(nn);
  }

  /** Short steep spots, each on the piece it sits on: the same kind of path, within 4 m. Per piece the steepest one, below zero if it goes down from ea to eb. */
  placeSpots() {
    const { squares, ne, ila, ilo, ea, eb, kind, slope, firstUnmarked } = this, out = new Float32Array(ne);
    const mx = 111320 * Math.cos(33.7 * RAD), my = 111320, C = 20, here = [];
    for (const { spots: s } of squares) for (let i = 0; i < s.n; i++) here.push({ x: s.lon[i] * mx, y: s.lat[i] * my, kind: s.kind[i], bearing: s.bearing[i], percent: s.percent[i] });
    if (!here.length) return out;
    const key = (x, y) => Math.floor(x / C) * 4194304 + Math.floor(y / C), wanted = new Map();
    for (const { x, y } of here) for (let dx = -C; dx <= C; dx += C) for (let dy = -C; dy <= C; dy += C) { const k = key(x + dx, y + dy); if (!wanted.has(k)) wanted.set(k, []); }
    for (let e = 0; e < firstUnmarked; e++) {
      if (kind[e] > 3) continue;
      const a = ea[e], b = eb[e], ax = ilo[a] / 1e6 * mx, ay = ila[a] / 1e6 * my, bx = ilo[b] / 1e6 * mx, by = ila[b] / 1e6 * my;
      const k1 = key(ax, ay), k2 = key(bx, by), k3 = key((ax + bx) / 2, (ay + by) / 2);
      let l = wanted.get(k1); if (l) l.push(e);
      if (k2 !== k1 && (l = wanted.get(k2))) l.push(e);
      if (k3 !== k1 && k3 !== k2 && (l = wanted.get(k3))) l.push(e);
    }
    const byEnds = new Map(), ends = (p, q) => Math.min(p, q) * 8388608 + Math.max(p, q);
    for (const { x, y, kind: k, bearing: way, percent } of here) {
      let best = -1, bestD = 4;
      for (let dx = -C; dx <= C; dx += C) for (let dy = -C; dy <= C; dy += C) for (const e of wanted.get(key(x + dx, y + dy)) || []) {
        if (kind[e] !== k) continue;
        const d = toSegment(x, y, ilo[ea[e]] / 1e6 * mx, ila[ea[e]] / 1e6 * my, ilo[eb[e]] / 1e6 * mx, ila[eb[e]] / 1e6 * my);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (best < 0) continue;
      const low = Math.min(ea[best], eb[best]), high = Math.max(ea[best], eb[best]), id = ends(low, high);
      let climbs = (slope[best] >= 0) === (ea[best] === low);          // no bearing: the piece's own slope says
      if (way >= 0) { const b = way * RAD; climbs = (ilo[high] - ilo[low]) / 1e6 * mx * Math.sin(b) + (ila[high] - ila[low]) / 1e6 * my * Math.cos(b) >= 0; }
      const v = Math.fround(percent / 100);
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
    if (this.gate[this.ea[e]] === GATE.none || this.gate[this.eb[e]] === GATE.none) return Infinity;
    const more = (this.priv[e] ? PRIVATE_FACTOR : 1) * (this.src[e] === UNMEASURED ? BLANK_FACTOR : 1);
    if (k !== STREET) return KIND_FACTOR[k] * more;
    const w = this.walk[e];
    return o.avoidStreets && (w === SIDEWALK.unknown || w === SIDEWALK.none) ? Infinity : WALK_FACTOR[w] * more;
  }
  /** Meters added for the gates at the two ends of a piece: half of each, for the next piece adds the other half. */
  gates(e) { return (GATE_COST[this.gate[this.ea[e]]] + GATE_COST[this.gate[this.eb[e]]]) / 2; }
  /** Meters each piece counts as, taken from ea to eb and back, for these limits. Past them there is no way through, unless
      `over`: then a meter costs something at once and more and more the steeper it is. Worked out once per search setting. */
  costs(o) {
    const key = o.maxUp + '/' + o.maxDown + '/' + !!o.avoidStreets + '/' + !!o.over;
    if (this.costKey === key) return;
    const { ne, slope, length, kind, walk, spot, extra, firstUnmarked } = this, C1 = this.c1 || new Float64Array(ne), C2 = this.c2 || new Float64Array(ne);
    const spotCost = along => { const lim = along > 0 ? o.maxUp : o.maxDown, steep = Math.abs(along); return steep > lim && lim < 1 ? Math.min(1000, 5000 * (steep - lim)) : 0; };
    for (let e = 0; e < ne; e++) {
      const kf = this.factor(e, o);
      if (kf === Infinity) { C1[e] = C2[e] = Infinity; continue; }
      const len = length[e], fixed = (kind[e] === CROSSING ? CROSSING_BY[walk[e]] : 0) + (e >= firstUnmarked ? UNMARKED_COST + CROSSING_COST * Math.max(0, Math.ceil(len / 4.5) - 1) : 0) + extra[e] + this.gates(e);
      for (let q = 0; q < 2; q++) {
        const dir = q ? -1 : 1, s = slope[e] * dir, up = Math.max(0, s), down = Math.max(0, -s);
        let w = Infinity;
        if (o.over || !(up > o.maxUp + 1e-9 || down > o.maxDown + 1e-9)) {
          const u = Math.min(1, up / o.maxUp), d = Math.min(1, down / o.maxDown), past = Math.max(up / o.maxUp, down / o.maxDown) - 1;
          w = len * kf * (1 + 6 * u * u + 3 * d * d + (o.over && past > 1e-9 ? 4 + 30 * past + 75 * past * past : 0)) + fixed + spotCost(spot[e] * dir);
        }
        (q ? C2 : C1)[e] = w;
      }
    }
    this.c1 = C1; this.c2 = C2; this.costKey = key;
  }
  /** The cheapest ways from the seeds; `back`: the ways to them. It ends at the target, after `most` nodes, or once no end in `ends` ([node, cost on top]) can
      be reached for less than the best of them. Returns whether it saw everything that can be reached. */
  search(seeds, target, o, back, most = Infinity, ends = []) {
    this.costs(o);
    const mark = this.mark || (this.mark = new Uint8Array(this.nn)), onTop = new Map(ends);
    let left = most, best = Infinity, all = true;
    for (const [n] of ends) mark[n] = 1;
    const { cost, prevNode, prevEdge, prevDir, off, adjV, adjE, adjD } = this, c1 = back ? this.c2 : this.c1, c2 = back ? this.c1 : this.c2, heap = new Heap();
    cost.fill(Infinity); prevNode.fill(-1);
    for (const [n, c] of seeds) if (c < cost[n]) { cost[n] = c; heap.push(c, 0, n); }
    while (heap.n) {
      heap.pop();
      const u = heap.node, du = heap.key;
      if (du > cost[u]) continue;
      if (u === target || du >= best || left-- <= 0) { all = false; break; }
      if (mark[u]) best = Math.min(best, du + onTop.get(u));
      for (let q = off[u], end = off[u + 1]; q < end; q++) {
        const e = adjE[q], dir = adjD[q], v = adjV[q], nd = du + (dir > 0 ? c1[e] : c2[e]);
        if (nd < cost[v]) { cost[v] = nd; prevNode[v] = u; prevEdge[v] = e; prevDir[v] = dir; heap.push(nd, 0, v); }
      }
    }
    for (const [n] of ends) mark[n] = 0;
    return all;
  }
  /** Whether nothing within the limits leads from the starts to the ends, as seen from the side of the ends: often they lie on a small patch of paths of its own,
      and that is known at once, not only after looking at everything around the starts. */
  shut(starts, ends, o) { return this.search(ends.map(([n]) => [n, 0]), -1, o, true, 4000) && !starts.some(([n]) => this.cost[n] !== Infinity) && this.stays(); }
  path(target) {
    if (target < 0 || this.cost[target] === Infinity) return null;
    const nodes = [target], edges = [], dirs = [];
    for (let v = target; this.prevNode[v] !== -1;) { edges.push(this.prevEdge[v]); dirs.push(this.prevDir[v]); v = this.prevNode[v]; nodes.push(v); }
    return nodes.length < 2 ? null : { nodes: nodes.reverse(), edges: edges.reverse(), dirs: dirs.reverse() };
  }
  /** A path that goes over a street and, within a kilometer, back to the same side: the way that stays on this side takes its place where that costs hardly more
      (SAME_SIDE) and is not worse in any way: not much longer, not steeper, no more crossings, raised curbs, steep spots or meters on the street. */
  sameSide(p, o) {
    this.costs(o);
    for (let at = 0; ;) { const c = this.overAndBack(p, at); if (!c) return p; const w = this.stayHere(p, c, o); if (w) p = w; at = c[0] + 1; }
  }
  /** The first crossing from node `at` of the path on that is taken back later: [start, end of it, start, end of the way back]. */
  overAndBack(p, at) {
    const n = p.edges.length, runs = [], way = new Float64Array(n + 1), kx = 111320 * Math.cos(this.lat(p.nodes[0]) * RAD), from = (i, j) => [(this.lon(p.nodes[j]) - this.lon(p.nodes[i])) * kx, (this.lat(p.nodes[j]) - this.lat(p.nodes[i])) * 111320];
    for (let i = 0; i < n; i++) way[i + 1] = way[i] + this.length[p.edges[i]];
    while (at > 0 && at < n && this.kind[p.edges[at]] === CROSSING && this.kind[p.edges[at - 1]] === CROSSING) at++;      // not from the middle of one
    for (let i = at; i < n; i++) if (this.kind[p.edges[i]] === CROSSING) { let j = i; while (j + 1 < n && this.kind[p.edges[j + 1]] === CROSSING) j++; if (way[j + 1] - way[i] >= 5) runs.push([i, j + 1]); i = j; }
    for (let x = 0; x < runs.length; x++) for (let y = x + 1; y < runs.length; y++) {
      const [a0, a1] = runs[x], [b0, b1] = runs[y], between = way[b0] - way[a1];
      if (between > 1000) break;
      const [ax, ay] = from(a0, a1), [bx, by] = from(b0, b1), la = Math.sqrt(ax * ax + ay * ay), lb = Math.sqrt(bx * bx + by * by);
      if (between < 8 || ax * bx + ay * by > -.77 * la * lb) continue;
      const [nx, ny] = from(a0, b1);
      if (Math.abs(nx * ax + ny * ay) / la <= Math.max(.5 * la + 4, .25 * Math.sqrt(nx * nx + ny * ny))) return [a0, a1, b0, b1];
    }
    return null;
  }
  /** What a person would mind about a stretch. */
  burden(nodes, edges, dirs, o) {
    const my = o.own || { up: o.maxUp, down: o.maxDown }, r = { meters: 0, crossings: 0, curbs: 0, bare: 0, spots: 0, street: 0, steep: 0, top: 0 }, kx = 111320 * Math.cos(this.lat(nodes[0]) * RAD);
    let before = 255, raised = false, bare = false, way = null;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i], k = this.kind[e], len = this.length[e], s = this.slope[e] * dirs[i], along = this.spot[e] * dirs[i];
      if (k === CROSSING) {
        const a = nodes[i], b = nodes[i + 1], x = (this.lon(b) - this.lon(a)) * kx, y = (this.lat(b) - this.lat(a)) * 111320, turned = before === CROSSING && len >= 3 && way && x * way[0] + y * way[1] < .5 * Math.sqrt((x * x + y * y) * (way[0] * way[0] + way[1] * way[1]));
        if (before !== CROSSING || turned) { r.crossings++; raised = bare = false; way = null; }      // turned: the next street at the same corner
        if (len >= 3) way = [x, y];
        if (this.walk[e] >> 2 === 3 && !raised) { raised = true; r.curbs++; }
        if ((this.walk[e] & 3) === NOTE.bare && !bare) { bare = true; r.bare++; }
      }
      before = k; r.meters += len; r.top = Math.max(r.top, Math.abs(s));
      if (k === STREET || k === GAP || k >= TRAIL) r.street += len;
      if (Math.abs(along) > (along > 0 ? my.up : my.down)) r.spots++;
      if (s > my.up + 1e-9 || -s > my.down + 1e-9) r.steep += len;
    }
    return r;
  }
  stayHere(p, [a0, a1, b0, b1], o) {
    const { off, adjV, adjE, adjD, c1, c2 } = this, s = p.nodes[a0], t = p.nodes[b1], shut = new Set(), ends = (a, b) => Math.min(a, b) * 8388608 + Math.max(a, b), price = (e, dir) => dir > 0 ? c1[e] : c2[e];
    let most = SAME_SIDE;
    for (let i = a0; i < b1; i++) { most += price(p.edges[i], p.dirs[i]); if (i < a1 || i >= b0) shut.add(ends(p.nodes[i], p.nodes[i + 1])); }
    const cost = new Map([[s, 0]]), prev = new Map(), heap = new Heap();
    heap.push(0, 0, s);
    let found = false;
    while (heap.n) {
      heap.pop();
      const u = heap.node, du = heap.key;
      if (du > cost.get(u)) continue;
      if (u === t) { found = true; break; }
      for (let q = off[u]; q < off[u + 1]; q++) {
        const e = adjE[q], dir = adjD[q], v = adjV[q], nd = du + price(e, dir);
        if (!(nd <= most) || (cost.has(v) && nd >= cost.get(v)) || shut.has(ends(u, v))) continue;
        cost.set(v, nd); prev.set(v, [u, e, dir]); heap.push(nd, 0, v);
      }
    }
    if (!found) return null;
    const w = { nodes: [t], edges: [], dirs: [] };
    for (let v = t; v !== s;) { const [u, e, dir] = prev.get(v); w.nodes.push(u); w.edges.push(e); w.dirs.push(dir); v = u; }
    for (const l of [w.nodes, w.edges, w.dirs]) l.reverse();
    const old = this.burden(p.nodes.slice(a0, b1 + 1), p.edges.slice(a0, b1), p.dirs.slice(a0, b1), o), now = this.burden(w.nodes, w.edges, w.dirs, o);
    if (now.meters > 1.15 * old.meters + 25 || now.top > Math.max(.05, old.top + .01) || now.steep > old.steep || now.street > old.street + 15 || this.overAndBack(w, 0)) return null;
    for (const k of ['crossings', 'curbs', 'bare', 'spots']) if (now[k] > old[k]) return null;
    return { nodes: [...p.nodes.slice(0, a0), ...w.nodes, ...p.nodes.slice(b1 + 1)], edges: [...p.edges.slice(0, a0), ...w.edges, ...p.edges.slice(b1)], dirs: [...p.dirs.slice(0, a0), ...w.dirs, ...p.dirs.slice(b1)] };
  }
  line(nodes) { return nodes.map(n => [this.ilo[n] / 1e6, this.ila[n] / 1e6]); }

  result(p, kind, o) {
    const { up: myUp, down: myDown } = o.own || { up: o.maxUp, down: o.maxDown }, n = p.nodes.length, r = {
      kind, line: this.line(p.nodes), gaps: [], up: 0, down: 0, climb: 0, steepMeters: 0, steepest: 0, crossings: 0, unmarked: 0, steepSpots: 0, steepestSpot: 0, steepestSpotUp: true, fromPoints: 0, fromModel: 0, trail: 0, golf: 0, noWalk: 0, unsure: 0, beside: 0, found: 0, bare: 0, blank: 0, gates: 0, locked: 0, lifts: 0, gateAt: [],
      meters: 0, at: new Float64Array(n), height: new Float32Array(n), slope: new Float32Array(n), kinds: new Uint8Array(n - 1), walks: new Uint8Array(n - 1), blanks: new Uint8Array(n - 1)
    };
    r.height[0] = this.height[p.nodes[0]];
    for (let k = 0, before = 255, bare = false; k < n - 1; k++) {
      const e = p.edges[k], dir = p.dirs[k], kd = this.kind[e], len = this.length[e], s = this.slope[e] * dir, along = this.spot[e] * dir;
      if (kd === CROSSING) { if (before !== CROSSING) { r.crossings++; bare = false; } if ((this.walk[e] & 3) === NOTE.bare && !bare) { bare = true; r.bare++; } } else if (kd === 0 && this.walk[e] === NOTE.likely) r.found += len;
      before = r.kinds[k] = kd; r.walks[k] = this.walk[e];
      if (Math.abs(along) > (along > 0 ? myUp : myDown)) { r.steepSpots++; if (Math.abs(along) > r.steepestSpot) { r.steepestSpot = Math.abs(along); r.steepestSpotUp = along > 0; } }
      r.meters += len;
      if (k < n - 2) { const t = this.gate[p.nodes[k + 1]]; if (t === GATE.locked) r.locked++; else if (t === GATE.closed) r.gates++; else if (t === GATE.lift) r.lifts++; if (t) r.gateAt.push([k + 1, t]); }
      if (kd === TRAIL) r.trail += len; else if (kd === GOLF) r.golf += len; else if (kd === GAP) r.beside += len; else if (kd === STREET) { if (this.walk[e] === SIDEWALK.none) r.noWalk += len; else if (this.walk[e] === SIDEWALK.unknown) r.unsure += len; }
      if (e >= this.firstUnmarked) r.unmarked++; else if (this.src[e] === UNMEASURED) { r.blank += len; r.blanks[k] = 1; } else if (this.src[e] <= 1 || this.src[e] === 4 || this.src[e] >= 6) r.fromPoints += len; else if (this.src[e] <= 3) r.fromModel += len;
      r.up = Math.max(r.up, s); r.down = Math.max(r.down, -s);
      if (s > 0) r.climb += s * len;
      if (s > myUp + 1e-9 || -s > myDown + 1e-9) { r.steepMeters += len; r.steepest = Math.max(r.steepest, Math.abs(s)); }
      r.at[k + 1] = r.meters; r.height[k + 1] = this.height[p.nodes[k + 1]]; r.slope[k + 1] = s;
    }
    // where the slope is not known, the heights are of the ground before the street was built: a straight line instead, from the last known point to the next
    if (r.blank) for (let k = 0; k < n - 1; k++) {
      if (!r.blanks[k]) continue;
      let j = k;
      while (j < n - 1 && r.blanks[j]) j++;
      const a = k > 0 ? r.height[k] : j < n - 1 ? r.height[j] : r.height[0], b = j < n - 1 ? r.height[j] : a, d = r.at[j] - r.at[k] || 1;
      for (let i = k; i <= j; i++) r.height[i] = a + (b - a) * (r.at[i] - r.at[k]) / d;
      k = j;
    }
    return r;
  }
  /** When no route stays within the limits, the place itself often sits on a steep driveway or path: start anywhere
      within 150 m and end at the reachable point within 150 m of the destination that is closest to it. */
  nearby(from, to, o) {
    const starts = this.near(from, 150), ends = this.near(to, 150);
    if (this.shut(starts, ends, o)) return null;
    this.search(starts.map(([n, d]) => [n, d * 20]), -1, o, false, Infinity, ends.map(([n, d]) => [n, d * 20]));
    let best = -1, bestCost = Infinity;
    for (const [n, d] of ends) { const c = this.cost[n] + d * 20; if (c < bestCost) { bestCost = c; best = n; } }
    if (best < 0) {
      if (!this.stays()) { this.search(ends.map(([n]) => [n, 0]), -1, o, true); if (!this.stays()) return { more: Infinity }; }
      return null;
    }
    const p = this.path(best);
    if (!p) return o.exact && bestCost + 300 > this.wayRound(from, to) ? { more: bestCost + 300 } : null;
    const first = p.nodes[0], last = p.nodes[p.nodes.length - 1];
    if (first === from && last === to) return null;
    const r = this.sure(this.result(this.sameSide(p, o), 'nearby', o), bestCost + 300, from, to, o);
    if (r.more) return r;
    let sure = true;
    const gap = (a, b) => { this.search([[a, 0]], b, LOOSE); const g = this.path(b); if (this.cost[b] > this.wayRound(a, b)) sure = false; if (g) r.gaps.push(this.line(g.nodes)); };
    if (first !== from) gap(from, first);
    if (last !== to) gap(last, to);
    return sure || o.last ? r : { more: Infinity };
  }
  /** What a path between two nodes costs at least if it leaves the box of squares this graph was made of. */
  wayRound(a, b) {
    if (!this.box) return Infinity;
    const [x0, y0, x1, y1] = this.box, ax = px(this.lon(a)), ay = py(this.lat(a)), bx = px(this.lon(b)), by = py(this.lat(b)), w = Math.abs(ax - bx), h = Math.abs(ay - by);
    return Math.min(Math.hypot(ax + bx - 2 * x0, h), Math.hypot(2 * x1 - ax - bx, h), Math.hypot(ay + by - 2 * y0, w), Math.hypot(2 * y1 - ay - by, w)) / perMeterAt(Math.max(this.lat(a), this.lat(b))) * 0.998;
  }
  /** Whether what the last search reached for less than `below` stays clear of the edge of the box, so there is no way on outside it either. */
  stays(below = Infinity) {
    if (!this.box) return true;
    const { cost, ila, ilo } = this, m = perMeterAt(34) * 150, la0 = latOf(this.box[3] - m) * 1e6, la1 = latOf(this.box[1] + m) * 1e6, lo0 = lonOf(this.box[0] + m) * 1e6, lo1 = lonOf(this.box[2] - m) * 1e6;
    for (let i = 0; i < this.nn; i++) if (cost[i] < below && (ila[i] < la0 || ila[i] > la1 || ilo[i] < lo0 || ilo[i] > lo1)) return false;
    return true;
  }
  /** A route within the limits; else one that starts or ends a little away from the places; else the one that comes closest:
      steep stretches cost more the longer and the steeper they are, so it takes few of them and no absurd way round.
      {more: cost}: a better one may lead through squares this graph does not have; without a cost, any of them. */
  route(from, to, o) {
    const shut = this.shut([[from, 0]], [[to, 0]], o);
    let p = null;
    if (!shut) {
      this.search([[from, 0]], to, o);
      p = this.path(to);
      if (p) return this.sure(this.result(this.sameSide(p, o), 'within', o), this.cost[to], from, to, o);
    }
    if (o.only) return null;
    if (!shut && !this.stays()) { this.search([[to, 0]], -1, o, true); if (!this.stays()) return { more: Infinity }; }
    const close = this.nearby(from, to, o);
    if (close) return close;
    this.search([[from, 0]], to, { ...o, over: true });
    p = this.path(to);
    if (!p) return this.box ? { more: Infinity } : null;
    return this.sure(this.result(this.sameSide(p, { ...o, over: true }), 'gentlest', o), this.cost[to], from, to, o);
  }
  /** The route, unless a better one could lead through squares this graph does not have. Nobody wants one that leads much farther away, so to look for ways
      half as long again and 3 km more will do (`exact`: for all that could cost less). */
  sure(r, cost, from, to, o) {
    const enough = o.exact ? cost : Math.min(cost, 1.5 * r.meters + 3000);
    return o.last || enough <= this.wayRound(from, to) ? r : { more: enough };
  }
  /** What is within `range` meters of walking, along stretches no steeper than the uphill limit either way, so the same way leads back. */
  reach(start, range, o) {
    const { off, adjV, adjE, slope, length, ea, eb, ne } = this, far = new Float64Array(this.nn).fill(Infinity), heap = new Heap();
    const open = e => Math.abs(slope[e]) <= o.maxUp + 1e-9 && this.kind[e] < TRAIL && this.factor(e, o) !== Infinity;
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
    let blank = 0;
    for (let e = 0; e < ne; e++) if (far[ea[e]] !== Infinity && far[eb[e]] !== Infinity && open(e)) { if (this.src[e] === UNMEASURED) blank += length[e]; for (const n of [ea[e], eb[e]]) lines.push(px(this.ilo[n] / 1e6), py(this.ila[n] / 1e6)); }
    return { lines, far, blank };
  }
}
let graphNow = null;
/** The graph of a box (in map points, grown to whole squares); without a box, of everything in these groups. */
async function graphOf(box, ids) {
  // a very dear detour asks for room far beyond the map (millions of squares): only squares where there is a map
  const all = GROUPS.reduce((m, g) => both(m, g.box), GROUPS[0].box), want = new Set(), add = b => { for (let cx = Math.floor(Math.max(b[0], all[0]) / SIDE); cx <= Math.floor(Math.min(b[2], all[2]) / SIDE); cx++) for (let cy = Math.floor(Math.max(b[1], all[1]) / SIDE); cy <= Math.floor(Math.min(b[3], all[3]) / SIDE); cy++) want.add(cx * 65536 + cy); };
  if (box) { add(box); box = [Math.floor(box[0] / SIDE) * SIDE, Math.floor(box[1] / SIDE) * SIDE, Math.floor(box[2] / SIDE + 1) * SIDE, Math.floor(box[3] / SIDE + 1) * SIDE]; }
  else for (const g of GROUPS) if (ids.includes(g.id)) add(g.box);
  const now = graphNow, key = box ? '' : ids.join('-');
  if (now && (box ? now.box && now.box[0] <= box[0] && now.box[1] <= box[1] && now.box[2] >= box[2] && now.box[3] >= box[3] : now.key === key)) return now.graph;
  const squares = (await Promise.all([...want].sort((a, b) => a - b).map(k => square(k >> 16, k & 65535)))).filter(Boolean);
  graphNow = null;                             // let go of the old one before the new one is made
  graphNow = { key, box, graph: new Graph(squares, box) };
  return graphNow.graph;
}
const around = (p, meters) => { const x = px(p.lon), y = py(p.lat), r = perMeterAt(p.lat) * meters; return [x - r, y - r, x + r, y + r]; };
const both = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
/** The box no path of this length between two places can leave. */
function roomFor(a, b, meters) {
  const x1 = px(a.lon), y1 = py(a.lat), x2 = px(b.lon), y2 = py(b.lat), d = Math.hypot(x2 - x1, y2 - y1) || 1e-9, long = Math.max(d, meters * 1.005 * perMeterAt(Math.max(a.lat, b.lat))) / 2, short2 = long * long - d * d / 4;
  const c = (x2 - x1) / d, s = (y2 - y1) / d, w = Math.sqrt(long * long * c * c + short2 * s * s), h = Math.sqrt(long * long * s * s + short2 * c * c), x = (x1 + x2) / 2, y = (y1 + y2) / 2;
  return [x - w, y - h, x + w, y + h];
}
/** The groups a route between two places may need: every group within 1.5 km of the box around them. */
function groupsBetween(a, b, wide) {
  const x1 = px(a.lon), y1 = py(a.lat), x2 = px(b.lon), y2 = py(b.lat), pad = perMeterAt((a.lat + b.lat) / 2) * 1500;
  if (!covers(a.lat, a.lon) || !covers(b.lat, b.lon)) return [];
  const box = [Math.min(x1, x2) - pad, Math.min(y1, y2) - pad, Math.max(x1, x2) + pad, Math.max(y1, y2) + pad];
  let list = GROUPS.filter(g => touches(g.box, box)), along = false;
  if (list.length > 16) {                      // a long trip: only the areas along the straight line, or it takes too much memory
    const r = wide ? 3 * pad : pad, n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (pad / 6)), at = Array.from({ length: n + 1 }, (_, k) => [x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n]);
    list = list.filter(g => at.some(([x, y]) => touches(g.box, [x - r, y - r, x + r, y + r]))); along = true;
  }
  return Object.assign(list.map(g => g.id).sort((p, q) => p - q), { along });
}
/** Straight lines in meters: a longer trip is asked about first; an even longer one is not planned. The app has the same (RouteModel.swift). */
const LONG = 10 * 1609.344, LONGEST = 20 * 1609.344;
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
/** {route} or {problem}. `extra`: percent the limits are raised by on this trip; the person's own ones still say what is over.
    `atMost`: only a route within the limits will do, and only one of so many meters. `exact`: join the nearest path, whatever house is there (for tests). */
async function route({ from, to, up, down, avoidStreets, extra = 0, atMost, exact, anyway, wide }) {
  await ready;
  if (!covers(from.lat, from.lon)) return { problem: 'startOutside' };
  if (!covers(to.lat, to.lon)) return { problem: 'endOutside' };
  const ids = groupsBetween(from, to, wide);
  if (!ids.length) return { problem: 'outside' };
  const apart = distance(from.lat, from.lon, to.lat, to.lon);
  if (apart > LONGEST || apart > LONG && !anyway) return { problem: apart > LONGEST ? 'far' : 'long', apart };
  // first the squares close to the two places; more of them only if a better way might lead through there
  const ends = both(around(from, 450), around(to, 450)), o = { maxUp: raised(up, extra) / 100, maxDown: raised(down, extra) / 100, avoidStreets, only: !!atMost, exact, own: { up: up / 100, down: down / 100 } };
  let g, r, box = ids.along ? null : both(ends, roomFor(from, to, atMost ? atMost + 900 : 1.5 * distance(from.lat, from.lon, to.lat, to.lon) + 600));
  for (let turn = 1; ; turn++) {
    g = await graphOf(box, ids);
    const s = exact ? g.snap(from.lat, from.lon) : await join(g, from), t = exact ? g.snap(to.lat, to.lon) : await join(g, to);
    if (s < 0) return { problem: 'startNoPath' };
    if (t < 0) return { problem: 'endNoPath' };
    if (s === t) return { problem: 'same' };
    r = g.route(s, t, { ...o, last: turn > 2 && !exact });
    if (ids.along && !wide && !atMost && (!r || r.kind === 'gentlest')) return route({ from, to, up, down, avoidStreets, extra, exact, anyway, wide: true });      // more room to look for one
    if (!r) return { problem: 'none' };
    if (!r.more || !box) break;
    const [x0, y0, x1, y1] = g.box;
    box = turn > 2 ? null : r.more < Infinity ? both(ends, roomFor({ lat: g.lat(s), lon: g.lon(s) }, { lat: g.lat(t), lon: g.lon(t) }, r.more + 5)) : turn < 2 ? [x0 - SIDE / 2, y0 - SIDE / 2, x1 + SIDE / 2, y1 + SIDE / 2] : exact ? null : [x0 - 1.5 * SIDE, y0 - 1.5 * SIDE, x1 + 1.5 * SIDE, y1 + 1.5 * SIDE];
  }
  if (extra && r.kind === 'within') r.kind = 'shorter';
  r.grades = grades(r);
  const xs = r.line.map(p => px(p[0])), ys = r.line.map(p => py(p[1])), m = perMeterAt(from.lat) * 60, near = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m];
  r.steps = await stepsOf(r, g.squares, ids.filter(id => touches(GROUPS.find(a => a.id === id).box, near)));
  cornersOf(r); r.curbs = curbsOf(r, g.squares);
  return { route: r };
}

let trips = 0;                                      // how many routes the page has asked for
const TOP = 15, raised = (limit, extra) => Math.max(limit, Math.min(TOP, limit + extra));
/** A much shorter way than one of `meters`, for a slope a little over the limits: they go up a percent at a time, by at most 4 and to at most 15%.
    {route, extra} if it saves at least a third of the way and 400 m, else {}. */
async function shorter({ from, to, up, down, avoidStreets, meters }) {
  if (meters - distance(from.lat, from.lon, to.lat, to.lon) < 400) return {};
  for (let extra = 1, mine = trips; extra <= 4; extra++) {
    if (raised(up, extra) === raised(up, extra - 1) && raised(down, extra) === raised(down, extra - 1)) break;
    await new Promise(go => setTimeout(go));      // let other questions in; a new trip makes this one pointless
    if (trips !== mine) break;
    const { route: r } = await route({ from, to, up, down, avoidStreets, extra, atMost: meters * 2 / 3, anyway: true });
    if (r && r.kind === 'shorter' && r.meters <= meters * 2 / 3 && meters - r.meters >= 400) return { route: r, extra };
  }
  return {};
}

/* ---------- the curbs of the crossings a route uses ---------- */
/** What is recorded about the curbs of the crossing on this stretch of route, if one lies within meters of it: the most cautious record, then the nearest. */
function curbOn(squares, line, i0, i1, meters) {
  const pts = [];
  for (let i = i0; i <= i1; i++) pts.push([px(line[i][0]), py(line[i][1])]);
  const r = perMeterAt(line[i0][1]) * meters, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), box = [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r];
  let curb = CURB.unknown, bestD = Infinity;
  for (const { box: own, crossings: c } of squares) if (touches(own, box)) c.grid.each(...box, i => {
    let d = pts.length === 1 ? toSegment(c.nx[i], c.ny[i], ...pts[0], ...pts[0]) : Infinity;
    for (let k = 0; k < pts.length - 1; k++) d = Math.min(d, toSegment(c.nx[i], c.ny[i], ...pts[k], ...pts[k + 1]));
    if (d > r) return;
    d += caution(c.curb[i]) * 1e9;
    if (d < bestD) { bestD = d; curb = c.curb[i]; }
  });
  return curb;
}
/** Two streets crossed one after the other at a corner are two crossings: the steps know, from the streets' names. */
function cornersOf(r) {
  r.corners = r.steps.filter((s, k) => k && s.cat === CROSS && r.steps[k - 1].cat === CROSS && r.kinds[s.at] === CROSSING && r.kinds[s.at - 1] === CROSSING).map(s => s.at);
  if (!r.corners.length) return;
  r.crossings += r.corners.length; r.bare = 0;
  for (let i = 0, bare = false; i < r.kinds.length; i++) { if (r.kinds[i] !== CROSSING) continue; if (!i || r.kinds[i - 1] !== CROSSING || r.corners.includes(i)) bare = false; if ((r.walks[i] & 3) === NOTE.bare && !bare) { bare = true; r.bare++; } }
}
function curbsOf(r, squares) {
  const s = { ramps: 0, raised: 0, rolled: 0, likely: 0, unknown: 0, raisedAt: [] }, n = r.kinds.length;
  for (let i = 0; i < n;) {
    if (r.kinds[i] !== CROSSING) { i++; continue; }
    let j = i;
    while (j + 1 < n && r.kinds[j + 1] === CROSSING && !r.corners.includes(j + 1)) j++;
    const k = curbOn(squares, r.line, i, j + 1, 4);
    if (goodCurb(k)) s.ramps++;
    else if (k === CURB.raised) { s.raised++; s.raisedAt.push(i); }
    else if (k === CURB.rolled) s.rolled++;
    else if (likelyCurb(k)) s.likely++;
    else s.unknown++;
    i = j + 1;
  }
  return s;
}

/* ---------- street names, for the steps ---------- */
const roadsP = new Map(), RC = 0.001, ON_TRAIL = 5;
class Roads {
  constructor(buffer) {
    const v = new DataView(buffer), nn = v.getUint32(4, true), nr = v.getUint32(8, true), np = v.getUint32(12, true), bla = v.getInt32(16, true), blo = v.getInt32(20, true), text = new TextDecoder();
    let o = 24;
    this.names = [];
    for (let i = 0; i < nn; i++) { const l = v.getUint16(o, true); this.names.push(text.decode(new Uint8Array(buffer, o + 2, l))); o += 2 + l; }
    this.trail = this.names.map(n => n[0] === '~');            // the name of a trail or a walkway, which only counts on it
    this.names = this.names.map(n => n[0] === '~' ? n.slice(1) : n);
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
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)), d = Math.hypot(ax + t * dx, ay + t * dy), trail = this.trail[this.seg[k]];
        if (!(d <= (trail ? ON_TRAIL : meters) && d < bestD) || trail && !parallel) continue;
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
const WALK = 0, CROSS = 1, ROAD = 2, LOTS = 3, ROUGH = 4;
function bearing(a, b) {                       // [lon, lat]
  const d = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD;
  return d < 0 ? d + 360 : d;
}
/** What a step along a street says about its sidewalk: 3 none seen, 4 none seen on a part of it, 5 one is drawn beside it, 0 not known, 1 recorded, 2 likely. */
function walkOf(m, meters, beside) {
  if (m[3] > 15) return m[3] >= 0.6 * meters ? 3 : 4;
  return beside > 0.5 * meters ? 5 : m[0] > 0.5 * meters ? 0 : m[1] >= m[2] ? 1 : 2;
}
async function stepsOf(r, squares, ids) {
  const list = (await Promise.all(ids.map(roads))).filter(Boolean), n = r.line.length, pieces = [];
  if (n < 2) return [];
  for (let i = 0; i < n - 1; i++) {
    const a = r.line[i], b = r.line[i + 1], length = r.at[i + 1] - r.at[i], k = r.kinds[i], last = pieces[pieces.length - 1];
    const cat = k === 1 ? CROSS : k === 4 || k === 8 || k === 9 ? ROAD : k === 5 ? LOTS : k === 6 ? (last ? last.cat : WALK) : k >= TRAIL ? ROUGH : WALK;
    let name = last ? last.name : null;
    if (cat === LOTS || cat === ROUGH) name = null;      // a parking aisle or a trail is one step, whatever street is near
    else if (length >= 3 && k !== 6) {
      const la = (a[1] + b[1]) / 2, lo = (a[0] + b[0]) / 2, across = cat === CROSS;
      let best = null;
      for (const road of list) { const hit = road.street(la, lo, bearing(a, b), !across, across ? 25 : 35); if (hit && hit.d < (best ? best.d : Infinity)) best = hit; }
      name = best ? best.name : null;
    }
    pieces.push({ kind: k, walk: r.walks[i], cat, name, length, slope: r.slope[i + 1], blank: r.blanks[i] });
  }
  // stretches of one kind along one street; one crossing stays one step even when split at a median, but another street,
  // crossed in another direction, is a crossing of its own
  const legs = [], len = l => r.at[l.last + 1] - r.at[l.first], way = i => bearing(r.line[i], r.line[i + 1]);
  pieces.forEach((p, i) => {
    const last = legs[legs.length - 1], clear = p.kind === CROSSING && p.length >= 3;
    let other = false;
    if (clear && last && last.cat === CROSS && last.name !== null && p.name !== null && last.name !== p.name && last.way >= 0) { const d = Math.abs(way(i) - last.way) % 180; other = Math.min(d, 180 - d) > 50; }
    if (last && last.cat === p.cat && (last.name === p.name || p.cat === CROSS) && !other) { last.last = i; if (last.name === null) last.name = p.name; }
    else legs.push({ cat: p.cat, name: p.name, first: i, last: i, way: -1 });
    if (clear) legs[legs.length - 1].way = way(i);
  });
  for (const l of legs) if (l.cat === CROSS) {   // a bit of another street's crossing at its beginning or end does not name it
    const most = new Map();
    for (let i = l.first; i <= l.last; i++) if (pieces[i].name !== null) most.set(pieces[i].name, (most.get(pieces[i].name) || 0) + pieces[i].length);
    let top = -1;
    for (const [name, m] of most) if (m > top) { top = m; l.name = name; }
  }
  for (let k = 1; k < legs.length;) {          // too short to be a street of its own
    const a = legs[k - 1], l = legs[k];
    if (a.cat === CROSS && l.cat === CROSS && Math.min(len(a), len(l)) < 7) { if (len(l) > len(a)) a.name = l.name; a.last = l.last; legs.splice(k, 1); } else k++;
  }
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
    const byKind = {}, byWalk = [0, 0, 0, 0];
    let beside = 0, up = 0, down = 0, most = 0, main = 0, blank = 0;
    for (let i = l.first; i <= l.last; i++) {
      const p = pieces[i];
      if (p.kind !== 6) { byKind[p.kind] = (byKind[p.kind] || 0) + p.length; if (byKind[p.kind] > most) { most = byKind[p.kind]; main = p.kind; } }
      if (p.kind === GAP) beside += p.length; else if (p.kind === STREET) byWalk[p.walk] += p.length;
      up = Math.max(up, p.slope); down = Math.max(down, -p.slope);
      if (p.blank) blank += p.length;
    }
    const s = { cat: l.cat, name: l.name, turn, first: index === 0, head: Math.floor(((startBearing(l) + 22.5) % 360) / 45) % 8, kind: main, meters: len(l), up, down, blank, at: l.first };
    if (l.cat === CROSS) { s.curb = curbOn(squares, r.line, l.first, l.last + 1, 4); s.noStop = pieces.slice(l.first, l.last + 1).some(p => p.kind === CROSSING && (p.walk & 3) === NOTE.bare); }
    if (l.cat === ROAD) { s.walk = walkOf(byWalk, s.meters, beside); if (s.walk === 4) s.bare = byWalk[3]; }
    for (const [i, t] of r.gateAt) if (i > l.first && i <= l.last + 1 && s.gate !== GATE.lift && (s.gate !== GATE.locked || t === GATE.lift)) s.gate = t;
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
async function reach({ lat, lon, miles, limit, avoidStreets, exact }) {
  await ready;
  if (!covers(lat, lon)) return { problem: 'outside' };
  const range = miles * 1609.344, [g, index] = await Promise.all([graphOf(around({ lat, lon }, range + 450)), places()]), s = exact ? g.snap(lat, lon) : await join(g, { lat, lon });
  if (s < 0) return { problem: 'startNoPath' };
  const { lines, far, blank } = g.reach(s, range, { maxUp: limit, maxDown: limit, avoidStreets }), shape = outline(lines, Math.max(35, range / 32), Math.max(8, range / 80), perMeterAt(lat));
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
  return { ...shape, places: out, blank };
}

/** What someone may need where a trip ends: a restroom, accessible parking and a stop of a bus that is known, each no more than a quarter mile away and there and back within the limit. */
async function nearby({ lat, lon, limit, avoidStreets }) {
  const { places: all = [] } = await reach({ lat, lon, miles: .25, limit, avoidStreets }), list = all.filter(p => p.wheel !== 3 && distance(lat, lon, p.lat, p.lon) > 8 && (p.kind !== 'stop' || /^\d/.test(p.note))), first = kind => list.find(p => p.kind === kind);
  const any = first('restroom'), wide = first('access'), stop = first('stop');
  // the buses of all stops around that one: the other side of the street, the next corner
  if (stop) stop.buses = [...new Set(list.filter(p => p.kind === 'stop' && p.meters <= stop.meters + 120).flatMap(p => p.note.split(', ').map(t => t.split(' ')[0])).filter(t => /^\d/.test(t)))].sort((a, b) => a - b);
  return [wide && (!any || wide.meters <= any.meters + 150) ? wide : any, first('parking'), stop].filter(Boolean);
}

/* ---------- places, streets and addresses ---------- */
const OPTIONAL = new Set(['the', 'a', 'an', 'and', 'of', 'at', 'in', 'on', 'oc', 'ca', 'mall', 'plaza', 'center', 'centre', 'shopping', 'store', 'shop', 'hospital', 'dealer', 'dealership', 'company', 'inc', 'co']);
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
/** "restrooms", "churches", "libraries": the word for one of them. */
const single = w => w.length < 4 || !w.endsWith('s') || w.endsWith('ss') ? w : w.endsWith('ies') ? w.slice(0, -3) + 'y' : /(ch|sh|x)es$/.test(w) ? w.slice(0, -2) : w.slice(0, -1);
const NAMED = 5000;                              // a neighborhood reaches this far from its middle, in meters
const NUMBER = /^\p{N}/u, starts = (key, t) => key.startsWith(t) || key.includes(' ' + t), has = (key, words) => (' ' + key + ' ').includes(' ' + words + ' ');
/** "3131,3141" and "201-225" stand for several house numbers. */
function isNumber(text, number) {
  if (text === number) return true;
  return /[,;&/-]/.test(text) && text.split(/[,;&/]/).some(part => {
    const r = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(part);
    return r ? +r[1] <= +number && +number <= +r[2] && ((r[2] - r[1]) % 2 !== 0 || (number - r[1]) % 2 === 0) : part.trim() === number;
  });
}
const GENERIC = new Set([...Object.keys(FULL), ...Object.values(FULL), ...Object.keys(SHORT), ...Object.values(SHORT)]);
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
    this.also = new Array(n).fill(null);         // what else people call it: "dmv", "train station"
    this.big = new Uint8Array(n);                // hospitals, colleges, malls, stations...
    this.note = new Map(); this.trails = new Set();
    this.wheel = new Uint8Array(n);              // recorded for wheelchairs: 1 accessible, 2 partly, 3 not
    this.names = new Array(n); this.kinds = new Uint8Array(n); this.la = new Int32Array(n); this.lo = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const s = s16(), tab = s.indexOf('\t');
      this.names[i] = tab < 0 ? s : s.slice(0, tab);
      if (i >= np && i < np + nf && s[0] === '~') { this.trails.add(i); this.names[i] = s.slice(1); }      // a trail or a walkway, not a street
      if (tab >= 0) {                              // the other names, written the way searchKey writes them; then what to say about it: the buses at a stop, the spaces of a lot
        const [also, note] = s.slice(tab + 1).split('\t');
        if (also) this.also[i] = also.split(';');
        if (note) this.note.set(i, note);
      }
      if (i < np) { const k = v.getUint8(o++); this.kinds[i] = k & 15; this.wheel[i] = k >> 4 & 3; this.big[i] = k >> 7; } else this.kinds[i] = i < np + nf ? STREET_KIND : VILLAGE_KIND;
      this.la[i] = v.getInt32(o, true); this.lo[i] = v.getInt32(o + 4, true); o += 8;
    }
    this.streetKeys = this.streets.map(searchKey); this.keys = this.names.map(searchKey); this.outlines = outlines;
    this.villages = [];
    for (let i = np + nf; i < n; i++) this.villages.push([this.names[i], this.la[i] / 1e5, this.lo[i] / 1e5]);
    this.nameRow = new NameRow(this.keys.map((k, i) => this.also[i] ? k + ' ' + this.also[i].join(' ') : k)); this.streetRow = new NameRow(this.streetKeys);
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
  /** Places and addresses for what was typed; equally good ones come nearest first. */
  search(query, near, limit = 25) {
    const tokens = searchKey(query.replace(/#/g, ' unit ')).split(' ').filter(Boolean);
    while (tokens.length > 1 && /^(ca|california|usa|us|\d{5}|\d{9})$/.test(tokens[tokens.length - 1])) tokens.pop();
    if (tokens.length > 3 && NUMBER.test(tokens[0])) {       // "4199 campus dr suite 550, irvine"
      const i = tokens.findIndex((t, k) => k >= 2 && ['apt', 'suite', 'ste', 'unit', 'bldg'].includes(t));
      if (i > 0) tokens.splice(i, 2);
    }
    // "restroom near me", "nearest pharmacy"
    if (tokens.length > 2 && tokens[tokens.length - 2] === 'near' && tokens[tokens.length - 1] === 'me') tokens.splice(-2);
    else if (tokens.length > 1 && /^(nearby|near)$/.test(tokens[tokens.length - 1])) tokens.pop();
    if (tokens.length > 1 && /^(nearest|closest)$/.test(tokens[0])) tokens.shift();
    if (!tokens.length) return [];
    const i = tokens.indexOf('pch'), own = this.find(tokens, near, limit);
    if (i < 0) return own;
    const hits = this.find([...tokens.slice(0, i), 'coast', 'highway', ...tokens.slice(i + 1)], near, limit);
    return [...hits, ...own.filter(h => !hits.some(o => o.id === h.id))].slice(0, limit);
  }
  /** Everything with all of the words. The last ones may also name the city, "1201 n main st santa ana" or "costco tustin",
      and when nothing is found the first ones, "irvine target", or a direction may be left out. With `about`, the house
      numbers closest to the one that was typed. */
  find(tokens, near, limit, about) {
    const numbered = tokens.length > 1 && NUMBER.test(tokens[0]);
    const words = tokens.map((t, i) => {
      const way = i < tokens.length - 1 ? WAY[t] : null, forms = way ? [t, way] : OTHER[t] ? [t, OTHER[t]] : single(t) !== t ? [t, single(t)] : [t];      // the "s" of "s main st" is South, not the S of Street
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
  /** No such house number on the map: the same number just over the city limit, or else the closest ones on that street, then the street itself. */
  closest(query, near) {
    const tokens = searchKey(query.replace(/#.*/, '')).split(' ').filter(Boolean);
    while (tokens.length > 1 && /^(ca|california|usa|us|\d{5}|\d{9})$/.test(tokens[tokens.length - 1])) tokens.pop();
    if (tokens.length < 2) return [];
    if (!/^\d+$/.test(tokens[0])) {              // "dmv laguna hills": none in that city, so the ones closest to it
      for (let cut = Math.min(3, tokens.length - 1); cut; cut--) {
        const at = this.middle(tokens.slice(-cut));
        if (!at) continue;
        const list = this.find(tokens.slice(0, -cut), at, 25).slice(0, 5);
        if (list.length) return list.map(h => ({ ...h, meters: near ? distance(near.lat, near.lon, h.lat, h.lon) : h.meters }));
      }
      return [];
    }
    const number = +tokens[0], houses = (words, off) => this.find(words, near, 25, off && { number, off }).filter(h => h.kind === 'address').slice(0, 4);
    let found = houses(tokens, 100), rest = tokens;
    for (let cut = 1; cut <= 3 && cut < tokens.length - 1; cut++) if (this.isArea(tokens.slice(-cut), true)) rest = tokens.slice(0, -cut);
    if (!found.length && rest !== tokens) found = houses(rest);
    if (!found.length) found = houses(tokens, 500);
    if (!found.length && rest !== tokens) found = houses(rest, 100);
    let streets = this.find(tokens.slice(1), near, 25).filter(h => h.kind === 'street');
    if (!streets.length && rest !== tokens) streets = this.find(rest.slice(1), near, 25).filter(h => h.kind === 'street');
    return [...found, ...streets.slice(0, 4)];
  }
  /** The neighborhoods with this name: "corona del mar" on an envelope is a part of Newport Beach. A city's own name is not one. */
  named(words) {
    if (!words.length) return [];
    const q = words.join(' ');
    return this.outlines.some(o => searchKey(o.d) === q) ? [] : this.villages.filter(v => searchKey(v[0]) === q);
  }
  /** The middle of a city or a neighborhood with this name, or null. */
  middle(words) {
    const q = words.join(' '), city = this.names.findIndex((n, i) => this.kinds[i] < this.types.length && this.types[this.kinds[i]] === 'city' && this.keys[i] === q), v = city < 0 && this.villages.find(v => searchKey(v[0]) === q);
    return city >= 0 ? { lat: this.la[city] / 1e5, lon: this.lo[city] / 1e5 } : v ? { lat: v[1], lon: v[2] } : null;
  }
  /** How far it is from the middle of the closest one of them. */
  toward(villages, la, lo) { let m = Infinity; for (const v of villages) m = Math.min(m, distance(v[1], v[2], la, lo)); return m; }
  /** Whether these words name a city or a neighborhood of the map; with `whole`, its full name. */
  isArea(words, whole) {
    if (whole) return this.areaKeys.has(words.join(' '));
    for (const k of this.areaKeys) if (words.every(t => starts(k, t))) return true;
    return false;
  }
  /** `plain`: a direction was left out, so "1201 s main st" must not end up at 1201 North Main Street. */
  hits(words, city, plain, near, limit, about) {
    if (city.length && words.every(w => w.optional)) return [];
    const named = this.named(city), turned = k => plain && DIRECTION.has(k.split(' ', 1)[0]);
    const away = (la, lo) => { const v = this.toward(named, la, lo); return v < NAMED ? v : near ? distance(near.lat, near.lon, la, lo) : 0; };
    const inCity = (la, lo) => { if (!city.length) return true; const k = searchKey(this.area(la, lo)); return city.every(t => starts(k, t)) || this.toward(named, la, lo) < NAMED; };
    const hits = [];
    if (words.length >= 2 && NUMBER.test(words[0].text) && !(plain && words.slice(1).every(w => GENERIC.has(w.text)))) {       // "120 meander": a house number, then the street; without its directions "222 n east st" would be any street
      const number = words[0].text, list = [], way = words.slice(1), whole = matches(way.map(w => ({ ...w, optional: false })), 'streets');      // Center Avenue is not just any avenue
      for (const s of whole.length ? whole : matches(way, 'streets')) {
        if (turned(this.streetKeys[s])) continue;
        for (let a = this.start[s]; a < this.start[s + 1]; a++) {
          let off = 0;
          if (about) { off = Math.abs(parseInt(this.number(a), 10) - about.number); if (!(off <= about.off)) continue; }
          else { const l = this.numOff[a + 1] - this.numOff[a]; if (l < number.length || !isNumber(this.number(a).toLowerCase(), number)) continue; }
          const la = this.ala[a] / 1e5, lo = this.alo[a] / 1e5;
          if (inCity(la, lo)) list.push({ off, m: away(la, lo), a, s, la, lo });
        }
      }
      list.sort((a, b) => a.off - b.off || a.m - b.m || a.a - b.a);
      for (const f of list.slice(0, limit)) hits.push({ id: -1 - f.a, title: (about || !/[,;&/-]/.test(this.number(f.a)) ? this.number(f.a) : number.toUpperCase()) + ' ' + this.streets[f.s], kind: 'address', area: this.area(f.la, f.lo), meters: f.m, lat: f.la, lon: f.lo });
      if (hits.length >= limit) return hits;
    }
    const q = words.map(w => w.text).join(' '), long = words.map(w => w.long).join(' '), one = words.map((w, i) => i === words.length - 1 ? single(w.text) : w.text).join(' '), found = [];       // places, named streets and villages
    for (const i of matches(words, 'names')) {
      const k = this.keys[i], la = this.la[i] / 1e5, lo = this.lo[i] / 1e5, kind = this.kinds[i];
      if (turned(k) || !inCity(la, lo)) continue;
      // first by how well the name fits, then by distance, with a small head start for neighborhoods, schools, parks and shopping centers and for shorter names (the school before the school's sports field)
      // what else it is called counts like the name ("dmv", "gas station"), and a well-known place comes before the small ones near it
      const also = this.also[i], called = also && (also.includes(q) || also.includes(one)), own = k === q || k === long;
      const rank = own || called ? 0 : k.startsWith(q) || k.startsWith(long) || has(k, q) || has(k, long) || also && also.some(a => a.startsWith(q) || has(a, q)) ? 1 : 2;
      const type = kind < this.types.length ? this.types[kind] : '', m = away(la, lo), late = kind === VILLAGE_KIND || type === 'city' ? 0 : kind === STREET_KIND ? 4 : ['school', 'park', 'center', 'station'].includes(type) ? 1 : type === 'stop' ? 3 : (type === 'parking' || type === 'water') && !called && !k.startsWith(q) ? 40 : 2;      // the parking beside a place comes after the place
      found.push({ rank, i, m, far: m + 400 * late + (called && !own ? 0 : 40 * Math.max(0, k.length - q.length)) - (rank && this.big[i] ? 6000 : 0) - (own && type === 'city' ? 1e7 : 0) });
    }
    found.sort((a, b) => a.rank - b.rank || a.far - b.far || a.i - b.i);
    const seen = new Map();                    // listed twice, as a point and as a building: shown once
    for (const f of found) {
      const i = f.i, la = this.la[i] / 1e5, lo = this.lo[i] / 1e5, name = this.names[i], note = this.note.get(i) || '', twins = seen.get(name + note) || [];       // two stops of one name with other buses are two
      if (twins.some(t => distance(t[0], t[1], la, lo) < 60)) continue;
      twins.push([la, lo]); seen.set(name + note, twins);
      const kind = this.kinds[i];
      hits.push({ id: i, trail: this.trails.has(i), title: name, kind: kind === VILLAGE_KIND ? 'area' : kind === STREET_KIND ? 'street' : this.types[kind], area: kind === VILLAGE_KIND ? '' : this.area(la, lo), meters: f.m, lat: la, lon: lo, wheel: this.wheel[i], note });
      if (hits.length >= limit) break;
    }
    return hits;
  }
  /** Shops, food, parks, bus stops and the other places around a spot (no streets or areas); a place that is in the list twice counts once. */
  around(lat, lon, meters) {
    const out = [], byName = new Map(), skip = new Set([this.types.indexOf('city')]);
    for (let i = 0; i < this.names.length; i++) {
      if (this.kinds[i] >= this.types.length || skip.has(this.kinds[i])) continue;
      const la = this.la[i] / 1e5, lo = this.lo[i] / 1e5;
      if (Math.abs(la - lat) * 111320 > meters || distance(lat, lon, la, lo) > meters) continue;
      const note = this.note.get(i) || '', twins = byName.get(this.keys[i] + note) || [];
      if (twins.some(t => distance(t[0], t[1], la, lo) < 60)) continue;
      twins.push([la, lo]); byName.set(this.keys[i] + note, twins);
      out.push({ name: this.names[i], kind: this.types[this.kinds[i]], lat: la, lon: lo, wheel: this.wheel[i], note });
    }
    return out;
  }
}
/** The corners where two named streets meet: "culver and barranca". */
class Corners {
  constructor(buffer) {
    const v = new DataView(buffer), u = new Uint8Array(buffer), text = new TextDecoder(), ns = v.getUint32(4, true), n = v.getUint32(8, true);
    let o = 20;
    this.streets = new Array(ns);
    for (let i = 0; i < ns; i++) { this.streets[i] = text.decode(u.subarray(o + 1, o + 1 + u[o])); o += 1 + u[o]; }
    const two = () => { const a = new Uint16Array(buffer.slice(o, o + 2 * n)); o += 2 * n; return a; };
    const column = first => { const a = new Int32Array(n); let q = first; for (let i = 0; i < n; i++) { const z = u[o + i] | u[o + n + i] << 8 | u[o + 2 * n + i] << 16; q += (z >>> 1) ^ -(z & 1); a[i] = q; } o += 3 * n; return a; };
    if (o & 1) o++;
    this.a = two(); this.b = two(); this.la = column(v.getInt32(12, true)); this.lo = column(v.getInt32(16, true));
    this.keys = this.streets.map(searchKey); this.row = new NameRow(this.keys);
  }
  /** Which streets have every one of these words. */
  having(tokens) {
    const words = tokens.map((t, i) => { const way = i < tokens.length - 1 ? WAY[t] : null; return { streets: this.row.having(way ? [t, way] : OTHER[t] ? [t, OTHER[t]] : [t], !!way), optional: false }; }), out = new Uint8Array(this.streets.length);
    for (const s of matches(words, 'streets')) out[s] = 1;
    return out;
  }
  search(left, right, near, places, limit) {
    for (let cut = 0; cut <= 3 && cut < right.length; cut++) {          // the last words may name the city
      const city = right.slice(right.length - cut);
      if (cut && !places.isArea(city, false)) continue;
      const end = right.slice(0, right.length - cut), A = this.having(left), B = this.having(end), extra = (s, q) => Math.max(0, this.keys[s].length - q.join(' ').length), hits = [];
      for (let i = 0; i < this.a.length; i++) {
        const [s, t] = [this.a[i], this.b[i]], turn = A[s] && B[t] ? 0 : A[t] && B[s] ? 1 : -1;
        if (turn < 0) continue;
        const la = this.la[i] / 1e5, lo = this.lo[i] / 1e5, [p, q] = turn ? [t, s] : [s, t], m = near ? distance(near.lat, near.lon, la, lo) : 0;
        hits.push({ i, p, q, la, lo, m, far: m + 60 * (extra(p, left) + extra(q, end)) });
      }
      hits.sort((x, y) => x.far - y.far || x.i - y.i);
      const out = [];
      for (const h of hits) {
        if (out.some(o => distance(o.lat, o.lon, h.la, h.lo) < 60)) continue;          // East and West 17th Street begin at the same corner
        const area = places.area(h.la, h.lo), k = searchKey(area);
        if (!city.every(t => starts(k, t))) continue;
        out.push({ id: -1e7 - h.i, title: this.streets[h.p] + ' & ' + this.streets[h.q], kind: 'corner', area, meters: h.m, lat: h.la, lon: h.lo });
        if (out.length >= limit) break;
      }
      if (out.length) return out;
    }
    return [];
  }
}
/** The two streets of "jeffrey & alton" or "culver dr at barranca": their words, or null. */
function twoStreets(text) {
  const p = text.split(/\s*[&@/+]\s*|\s+(?:and|at)\s+/i).map(s => searchKey(s).replace(/\bpch\b/, 'coast highway').split(' ').filter(Boolean));
  if (p.length !== 2 || !p[0].length || !p[1].length || p.some(w => w.join('').length < 2)) return null;
  while (p[1].length > 1 && /^(ca|california|usa|us|\d{5}|\d{9})$/.test(p[1][p[1].length - 1])) p[1].pop();
  return p;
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
let cornersP = null;
function corners() {
  if (!cornersP) { cornersP = getPacked('corners.oci').then(b => new Corners(b)); cornersP.catch(() => { cornersP = null; }); }
  return cornersP;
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
/* ---------- the house number at a spot, from small squares of their own (d/a) ---------- */
const doorsP = new Map();
function doors(cx, cy) {
  const id = cx + '/' + cy;
  if (!doorsP.has(id)) {
    const p = have().then(h => among(h.a[cx], cy) ? getPacked('a/' + id + '.oca').then(b => {
      const v = new DataView(b), ns = v.getUint32(4, true), n = v.getUint32(8, true), text = new TextDecoder(), names = [];
      let o = 20 + 9 * n, q = o;
      for (let i = 0; i < n; i++) q += v.getUint8(20 + 6 * n + i);
      for (let i = 0; i < ns; i++) { const l = v.getUint8(q); names.push(text.decode(new Uint8Array(b, q + 1, l))); q += 1 + l; }
      return Array.from({ length: n }, (_, i) => { const l = v.getUint8(20 + 6 * n + i), number = text.decode(new Uint8Array(b, o, l)); o += l; return [v.getInt32(12, true) + v.getUint16(20 + 2 * i, true), v.getInt32(16, true) + v.getUint16(20 + 2 * n + 2 * i, true), number + ' ' + names[v.getUint16(20 + 4 * n + 2 * i, true)], v.getInt8(20 + 7 * n + i), v.getInt8(20 + 8 * n + i)]; });
    }) : []);
    p.catch(() => doorsP.delete(id));
    doorsP.set(id, p);
  }
  return doorsP.get(id);
}
/** The house number closest to a point, within `meters`: its name, the spot in front of it where a trip should end (on its own street, if the nearest path is another one) and how far it is. */
async function houseNear({ lat, lon }, meters) {
  const b = around({ lat, lon }, 65), list = [], la = Math.round(lat * 1e5), lo = Math.round(lon * 1e5);
  for (let cx = Math.floor(b[0] / SIDE); cx <= Math.floor(b[2] / SIDE); cx++) for (let cy = Math.floor(b[1] / SIDE); cy <= Math.floor(b[3] / SIDE); cy++) list.push(doors(cx, cy));
  let best = null, bestD = (meters / 1.11) ** 2;
  for (const l of await Promise.all(list)) for (const [a, o, name, fa, fo] of l) { const dy = a - la, dx = o - lo, d = dy * dy + dx * dx * 0.69; if (d < bestD) { bestD = d; best = { name, lat: (a + fa) / 1e5, lon: (o + fo) / 1e5 }; } }
  return best && { ...best, meters: Math.sqrt(bestD) * 1.11 };
}
/** The nearest mapped address to a point, such as "120 Meander", if one is within 60 m. */
async function address(p) { const h = await houseNear(p, 60); return h && h.name; }
/** Where a trip joins the paths: at the nearest one. A house number, or a spot inside a house (the location at home, a tap on a house), goes by the street the house stands on, not by the one behind it. */
async function join(g, p) {
  const s = g.snap(p.lat, p.lon), d = s < 0 ? 0 : g.meters(p.lat, p.lon, s);
  if (s < 0) return s;
  const h = await houseNear(p, 12).catch(() => null), front = h && (h.meters < 2 || (d > 10 && h.meters < d - 3)) ? g.snap(h.lat, h.lon) : -1;
  return front >= 0 ? front : s;
}

const CALLS = {
  start, route, shorter, reach, nearby, tap, address,
  /** The best way back, for a trip whose way there is too steep the other way around. */
  back: ({ from, to, ...rest }) => route({ ...rest, from: to, to: from }),
  tile: ({ z, x, y, limit }) => slopeTile(z, x, y, limit),
  far: ({ z, x, y }) => getPacked('s/' + z + '/' + x + '/' + y + '.bin'),
  base: ({ z, x, y }) => getPacked('t/' + z + '/' + x + '/' + y + '.bin'),
  unpack: ({ data }) => unpack(data),
  places: async () => { await places(); return true; },
  /** Fetches the squares around a start while the destination is still being chosen. */
  warm: async p => { await ready; if (covers(p.lat, p.lon)) await squaresIn(around(p, 1200)); },
  search: async ({ text, near, limit }) => {
    const list = await (/\d/.test(text) ? addresses() : places()), hits = list.search(text, near, limit), two = twoStreets(text);
    if (two) {                                 // "harbor and ball": the corner first, unless a place is called that ("Barnes and Noble")
      const met = await corners().then(c => c.search(two[0], two[1], near, list, 12), () => []), said = searchKey(text);
      if (met.length) return (hits.length && (searchKey(hits[0].title).includes(said) || hits[0].kind === 'address') ? [...hits.slice(0, 13), ...met] : [...met, ...hits]).slice(0, limit);
    }
    return hits.length ? hits : list.closest(text, near);
  },
  covers: async ({ lat, lon }) => { await ready; return covers(lat, lon); }
};
if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined') self.onmessage = async e => {
  const { id, call, args } = e.data;
  if (call === 'route') trips++;
  try {
    const value = await CALLS[call](args || {});
    self.postMessage({ id, value }, value instanceof ArrayBuffer ? [value] : []);
  } catch (err) { self.postMessage({ id, error: String((err && err.message) || err) }); }
};
if (typeof module !== 'undefined') module.exports = { CALLS, Group, Graph, Places, Ramp, Writer, WORLD, layer, slopeLines, tileBox, inflate, outline, searchKey, graphOf, around, join };
