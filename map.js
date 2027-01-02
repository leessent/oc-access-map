/* The map: a quiet base map from OpenStreetMap, the slope lines the engine makes, and everything drawn on top of them. */
'use strict';
const D = 'd/', V = document.currentScript.src.split('?v=')[1] || '';

/* ---------- the engine, twice: one for what the map draws, one for routes and search, so neither waits for the other ---------- */
class Engine {
  constructor(keep) {
    this.w = new Worker('engine.js' + (V ? '?v=' + V : '')); this.n = 0; this.open = new Map();
    this.w.onmessage = e => { const { id, value, error } = e.data, p = this.open.get(id); if (!p) return; this.open.delete(id); error ? p.no(new Error(error)) : p.ok(value); };
    this.w.onerror = e => { for (const p of this.open.values()) p.no(new Error(e.message || 'engine')); this.open.clear(); };
    this.ready = this.ask('start', { base: D, version: V, keep });
  }
  ask(call, args) { return new Promise((ok, no) => { const id = ++this.n; this.open.set(id, { ok, no }); this.w.postMessage({ id, call, args }); }); }
}
const SMALL = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
const drawer = new Engine(SMALL ? 30 : 90), finder = new Engine(SMALL ? 30 : 90);

/* ---------- tiles ---------- */
const HAVE = {};                                // which tiles there are, of the base map (t) and of the far slope lines (s): {z: {x: [first, last, first, last...]}}
const haveP = Promise.all(['t', 's'].map(k => fetch(D + k + '/have.json' + (V ? '?v=' + V : '')).then(r => r.json()).then(j => { HAVE[k] = j; })));
const inRuns = (t, z, x, y) => { const r = t[z] && t[z][x]; if (!r) return false; for (let i = 0; i < r.length; i += 2) if (y >= r[i] && y <= r[i + 1]) return true; return false; };
let moving = () => false;
maplibregl.addProtocol('oc', async (p, stop) => {
  if (moving()) {                               // on the way somewhere: only fetch what is still wanted a moment later
    await new Promise(ok => setTimeout(ok, 130));
    if (stop && stop.signal.aborted) throw new DOMException('passed by', 'AbortError');
  }
  const [, what, z, x, y, limit] = /^oc:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)\/?([\d.]*)$/.exec(p.url);
  if (what !== 'slope') {
    await haveP;
    if (!inRuns(HAVE[what === 'far' ? 's' : 't'], z, x, y)) return { data: what === 'base' && inRuns(HAVE.t.sea, z, x, y) ? Uint8Array.from(atob(HAVE.t.seatile), c => c.charCodeAt(0)).buffer : new ArrayBuffer(0) };
    return { data: await drawer.ask(what, { z, x, y }) };
  }
  return { data: await drawer.ask('tile', { z: +z, x: +x, y: +y, limit: +limit }) };
});

/* ---------- how the base map looks ---------- */
const FONT = ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial'];
const font = weight => ['OC ' + weight, ...FONT];
const zoomed = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const grow = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const LAND = { 1: '#efede8', 2: '#e0ebcf', 3: '#d6e7bf', 4: '#f2ecdd', 5: '#faf1e2', 7: '#e3ecd6', 8: '#f7eecd', 9: '#f1efe9', 10: '#efeff3', 11: '#e6e6ec' };
const roadWidth = k => grow(8, .3 * k, 11, .9 * k, 13, 2 * k, 15, 5 * k, 17, 13 * k, 19, 40 * k);
const ROADS = [[5, .42], [4, .72], [3, .9], [2, 1.05], [1, 1.25], [0, 1.5]];              // drawn last on top
const baseLayers = () => [
  { id: 'ground', type: 'background', paint: { 'background-color': '#f6f5f0' } },
  { id: 'land', type: 'fill', source: 'base', 'source-layer': 'land', filter: ['!', ['in', ['get', 'c'], ['literal', [1, 9]]]],
    paint: { 'fill-color': ['match', ['get', 'c'], ...Object.entries(LAND).flatMap(([c, v]) => [+c, v]), '#f1efe9'], 'fill-antialias': false } },
  { id: 'lots', type: 'fill', source: 'base', 'source-layer': 'land', minzoom: 14, filter: ['==', ['get', 'c'], 1], paint: { 'fill-color': LAND[1] } },
  { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#bfe4f6' } },
  { id: 'deep', type: 'raster', source: 'deep', maxzoom: 11.5, paint: { 'raster-fade-duration': 0, 'raster-opacity': zoomed(10, 1, 11.5, 0) } },        // from far away: the sea gets deeper, with pale lines along the coast
  { id: 'shore', type: 'line', source: 'shore', maxzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 1.3, 'line-opacity': zoomed(10, ['match', ['get', 'k'], 0, .6, 1, .4, .25], 11.5, 0) } },
  { id: 'piers', type: 'fill', source: 'base', 'source-layer': 'land', filter: ['==', ['get', 'c'], 9], paint: { 'fill-color': LAND[9] } },
  { id: 'streams', type: 'line', source: 'base', 'source-layer': 'stream', minzoom: 12, paint: { 'line-color': '#bfe4f6', 'line-width': grow(12, .6, 16, 3, 19, 8) } },
  { id: 'houses', type: 'fill', source: 'base', 'source-layer': 'bld', minzoom: 14, paint: { 'fill-color': '#ebe9e4', 'fill-outline-color': '#e0ddd6', 'fill-opacity': zoomed(14, 0, 14.6, 1) } },
  { id: 'runways', type: 'line', source: 'base', 'source-layer': 'line', filter: ['in', ['get', 'k'], ['literal', ['runway', 'taxiway']]],
    paint: { 'line-color': '#dcdde4', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, ['match', ['get', 'k'], 'runway', 1.2, .4], 18, ['match', ['get', 'k'], 'runway', 110, 40]] } },
  { id: 'pierlines', type: 'line', source: 'base', 'source-layer': 'line', filter: ['==', ['get', 'k'], 'pier'], paint: { 'line-color': LAND[9], 'line-width': grow(13, 1, 18, 10) } },
  ...ROADS.map(([c, k]) => ({ id: 'edge' + c, type: 'line', source: 'base', 'source-layer': 'road', minzoom: c > 3 ? 13.4 : 11, filter: ['==', ['get', 'c'], c], layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': c === 0 ? '#c9cfd8' : '#dfdcd5', 'line-gap-width': roadWidth(k), 'line-width': zoomed(11, .5, 15, 1) } })),
  ...ROADS.map(([c, k]) => ({ id: 'road' + c, type: 'line', source: 'base', 'source-layer': 'road', filter: ['==', ['get', 'c'], c], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': c === 0 ? zoomed(9, '#c3cad4', 13, '#dde2e8') : c < 3 ? zoomed(10, '#d9d6cf', 12.5, '#ffffff') : '#ffffff', 'line-width': roadWidth(k) } })),
  { id: 'rail', type: 'line', source: 'base', 'source-layer': 'line', minzoom: 11, filter: ['==', ['get', 'k'], 'rail'], paint: { 'line-color': '#c9ccd2', 'line-width': grow(11, .6, 16, 2), 'line-dasharray': [6, 2] } }
];
/* Air photos in place of the drawn base map, only when asked for: public photos from the USGS, loaded as the map moves, nothing of them in
   the map's own files. Far out the ready-made tiles of the USGS, close up our own of the newest photos (USDA NAIP), in a repository of their own. The drawn map stays under them,
   so where a photo is missing or there is no connection it shows through. */
const USGS = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
const PHOTOS = 'https://leessent.github.io/oc-access-map-photos/', NOTHING = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYGBgAAAABQABeqhXUAAAAABJRU5ErkJggg==';      // one clear point
let closeTiles = null;                          // which close-up tiles there are, none until they are published: {x: [first, last, first, last...]}
maplibregl.addProtocol('photo', async (p, stop) => {
  const [, z, x, y] = /^photo:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(p.url), o = { signal: stop && stop.signal };
  const have = await (closeTiles = closeTiles || fetch(D + 'photos.json' + (V ? '?v=' + V : '')).then(r => { if (!r.ok) throw new Error('photos ' + r.status); return r.json(); }).catch(e => { closeTiles = null; throw e; }));
  if (!inRuns({ 16: have }, z, x, y)) return { data: Uint8Array.from(atob(NOTHING), c => c.charCodeAt(0)).buffer };
  const r = await fetch(PHOTOS + z + '/' + x + '/' + y + '.webp', o); if (!r.ok) throw new Error('photo ' + r.status);
  return { data: await r.arrayBuffer() };
});
const PHOTO = { text: '#ffffff', halo: 'rgba(16,26,38,.82)', veil: '#0f1a26', veilOpacity: .42, sea: '#1b4058' };
const POI = { food: '#e8833a', shop: '#d39a1d', park: '#4e9a51', school: '#8a7a5c', health: '#d9566c', bank: '#6b7a8c', center: '#d39a1d', other: '#7c8a99' };
const labelLayers = () => [
  { id: 'streetnames', type: 'symbol', source: 'base', 'source-layer': 'name', minzoom: 12.4,
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': font('Medium'), 'text-size': zoomed(12, 10, 15, 11, 18, 13.5), 'text-max-angle': 32, 'text-padding': 6, 'symbol-spacing': 340, 'symbol-sort-key': ['get', 'c'], 'text-letter-spacing': .02 },
    paint: { 'text-color': '#6d747c', 'text-halo-color': 'rgba(255,255,255,.92)', 'text-halo-width': 1.6 } },
  { id: 'pois', type: 'symbol', source: 'base', 'source-layer': 'poi', minzoom: 14.6,
    layout: { 'icon-image': ['concat', 'poi-', ['get', 'k']], 'icon-size': zoomed(14.6, .8, 17, 1), 'text-field': ['get', 'n'], 'text-font': font('Semibold'), 'text-size': zoomed(14.6, 10.5, 18, 12), 'text-max-width': 8, 'text-line-height': 1.1,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1, 'text-justify': 'auto', 'text-optional': true, 'icon-padding': 3, 'text-padding': 4, 'symbol-sort-key': ['get', 'r'] },
    paint: { 'text-color': ['match', ['get', 'k'], ...Object.entries({ food: '#9a5318', shop: '#7d5a0c', park: '#2f6d33', school: '#5f5237', health: '#a2354a', center: '#7d5a0c' }).flat(), '#56626e'], 'text-halo-color': 'rgba(255,255,255,.9)', 'text-halo-width': 1.4 } },
  { id: 'quarters', type: 'symbol', source: 'base', 'source-layer': 'place', minzoom: 11.6, maxzoom: 15.5, filter: ['>', ['get', 'r'], 2],
    layout: { 'text-field': ['upcase', ['get', 'n']], 'text-font': font('Semibold'), 'text-size': zoomed(11.6, 9.5, 15, 12), 'text-letter-spacing': .09, 'text-max-width': 7, 'symbol-sort-key': ['get', 'r'], 'text-padding': 10 },
    paint: { 'text-color': '#8b949e', 'text-halo-color': 'rgba(255,255,255,.85)', 'text-halo-width': 1.4 } },
  { id: 'towns', type: 'symbol', source: 'base', 'source-layer': 'place', maxzoom: 13.6, filter: ['<', ['get', 'r'], 3],
    layout: { 'text-field': ['get', 'n'], 'text-font': font('Semibold'), 'text-size': zoomed(8, ['match', ['get', 'r'], 1, 12.5, 10.5], 13, ['match', ['get', 'r'], 1, 18, 15.5]), 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'p']], 'text-padding': 5 },
    paint: { 'text-color': '#3c4754', 'text-halo-color': 'rgba(255,255,255,.88)', 'text-halo-width': 1.7 } }
];

/* ---------- small pictures ---------- */
const PR = 2;
function drawn(w, h, f, scale) {
  const k = scale || PR, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); f(g);
  return g.getImageData(0, 0, c.width, c.height);
}
const NAVY = '#1f4a78', INK = '#14263a';
const CURB_COLOR = ['#8a949e', '#178f45', '#178f45', '#178f45', '#d22f2a', '#c77700', '#178f45', '#178f45', '#178f45', '#178f45', '#178f45'];
const GLYPH = {                                // drawn in a box of 12 by 12
  food: g => { g.moveTo(4, 1.6); g.lineTo(4, 10.4); g.moveTo(2.6, 1.6); g.lineTo(2.6, 4); g.quadraticCurveTo(2.6, 5, 4, 5); g.quadraticCurveTo(5.4, 5, 5.4, 4); g.lineTo(5.4, 1.6); g.moveTo(8.4, 10.4); g.lineTo(8.4, 1.6); g.quadraticCurveTo(10, 3, 9.8, 6.4); g.lineTo(8.4, 6.4); },
  shop: g => { g.rect(2.4, 4.2, 7.2, 6); g.moveTo(4.2, 4.2); g.quadraticCurveTo(4.2, 1.8, 6, 1.8); g.quadraticCurveTo(7.8, 1.8, 7.8, 4.2); },
  park: g => { g.moveTo(6, 10.6); g.lineTo(6, 7); g.moveTo(6, 1.4); g.lineTo(2.6, 7.4); g.lineTo(9.4, 7.4); g.closePath(); },
  school: g => { g.moveTo(1.4, 4.6); g.lineTo(6, 2.4); g.lineTo(10.6, 4.6); g.lineTo(6, 6.8); g.closePath(); g.moveTo(3.4, 6); g.lineTo(3.4, 8.6); g.quadraticCurveTo(6, 10.4, 8.6, 8.6); g.lineTo(8.6, 6); },
  health: g => { g.moveTo(6, 2.4); g.lineTo(6, 9.6); g.moveTo(2.4, 6); g.lineTo(9.6, 6); },
  bank: g => { g.moveTo(1.8, 4.6); g.lineTo(6, 2); g.lineTo(10.2, 4.6); g.closePath(); g.moveTo(3.2, 5); g.lineTo(3.2, 9); g.moveTo(6, 5); g.lineTo(6, 9); g.moveTo(8.8, 5); g.lineTo(8.8, 9); g.moveTo(1.8, 10); g.lineTo(10.2, 10); },
  other: g => { g.arc(6, 6, 2, 0, 7); }
};
GLYPH.center = GLYPH.shop;
function chairPath(g, power, solid, x, y, h) {  // the app's small figure (chair.js), its wheels on y + h
  const k = h / 116; g.beginPath();
  for (const ring of CHAIR[(power ? 'power' : 'manual') + (solid ? 'Back' : 'Rings')]) { for (let i = 0; i < ring.length; i += 2) g[i ? 'lineTo' : 'moveTo'](x + ring[i] / 10 * k, y + ring[i + 1] / 10 * k); g.closePath(); }
}
function pictures(map) {
  const add = (id, d, o) => { if (!map.hasImage(id)) map.addImage(id, d, Object.assign({ pixelRatio: PR }, o)); };
  for (const [k, color] of Object.entries(POI)) add('poi-' + k, drawn(20, 20, g => {
    g.beginPath(); g.arc(10, 10, 8.6, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#fff'; g.stroke();
    g.translate(4, 4); g.lineWidth = 1.3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); GLYPH[k](g); g.stroke(); if (k === 'park' || k === 'other') { g.fillStyle = '#fff'; g.fill(); }
  }));
  for (const edge of [0, 2]) CURB_COLOR.forEach((color, c) => add((edge ? 'ringw-' : 'ring-') + c, drawn(24, 24, g => {
    const r = c ? 8 : 5, w = c ? 3.5 : 2, step = 2 * Math.PI * (r - w / 2) / 10;
    g.beginPath(); g.arc(12, 12, r + edge, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.lineWidth = w; g.strokeStyle = color; g.setLineDash(c >= 6 ? [step * .6, step * .4] : []); g.beginPath(); g.arc(12, 12, r - w / 2, 0, 2 * Math.PI); g.stroke();
  })));
  add('tap-ring', drawn(44, 44, g => { for (const [c, w] of [['#fff', 7], [NAVY, 3.5]]) { g.beginPath(); g.arc(22, 22, 16, 0, 7); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } }));
  add('tap-up', drawn(44, 44, g => {
    g.beginPath(); g.arc(22, 22, 14, 0, 7); g.fillStyle = NAVY; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
    g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(22, 29.5); g.lineTo(22, 15); g.moveTo(16, 21); g.lineTo(22, 15); g.lineTo(28, 21); g.stroke();
  }));
  for (const [id, letter, color] of [['pin-a', 'A', '#178f45'], ['pin-b', 'B', '#d22f2a']]) add(id, drawn(40, 48, g => {
    g.shadowColor = 'rgba(20,38,58,.35)'; g.shadowBlur = 5; g.shadowOffsetY = 2; g.beginPath(); g.moveTo(20, 45); g.lineTo(13, 33); g.lineTo(27, 33); g.closePath(); g.arc(20, 20, 16, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.shadowColor = 'transparent'; g.beginPath(); g.arc(20, 20, 13.6, 0, 7); g.fillStyle = color; g.fill();
    g.fillStyle = '#fff'; g.font = '700 16px ' + FONT.join(','); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(letter, 20, 20.8);
  }));
  for (const power of [false, true]) add('me-' + (power ? 'power' : 'manual'), drawn(46, 56, g => {
    const shape = () => { g.beginPath(); g.moveTo(23, 52); g.lineTo(15, 39); g.lineTo(31, 39); g.closePath(); g.moveTo(42, 23); g.arc(23, 23, 19, 0, 7); };
    g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#fff'; shape(); g.stroke(); g.fillStyle = NAVY; shape(); g.fill();
    chairPath(g, power, false, 9.6, 9.4, 26); g.fillStyle = '#fff'; g.fill('evenodd');
  }));
  add('here', drawn(26, 26, g => { g.shadowColor = 'rgba(20,38,58,.35)'; g.shadowBlur = 4; g.beginPath(); g.arc(13, 13, 9, 0, 7); g.fillStyle = '#fff'; g.fill(); g.shadowColor = 'transparent'; g.beginPath(); g.arc(13, 13, 6.4, 0, 7); g.fillStyle = '#1a73e8'; g.fill(); }));
  add('heading', drawn(52, 52, g => { const q = g.createRadialGradient(26, 26, 6, 26, 26, 26); q.addColorStop(0, 'rgba(26,115,232,.55)'); q.addColorStop(1, 'rgba(26,115,232,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(26, 26); g.arc(26, 26, 26, -Math.PI / 2 - .55, -Math.PI / 2 + .55); g.closePath(); g.fill(); }));
}
/** A small white label with a tip that points at the spot, edged in the color of its slope: "↑7%". */
function gradeLabel(text, color) {
  const f = '700 12.5px ' + FONT.join(','), c = document.createElement('canvas').getContext('2d'); c.font = f;
  const w = Math.ceil(c.measureText(text).width) + 14, E = 4, H = 22, T = 5;
  return drawn(w + 2 * E, H + T + 2 * E, g => {
    const r = H / 2, x = E, y = E, m = x + w / 2;
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2); g.lineTo(m + 5, y + H); g.lineTo(m, y + H + T); g.lineTo(m - 5, y + H); g.lineTo(x + r, y + H); g.arc(x + r, y + r, r, Math.PI / 2, 1.5 * Math.PI); g.closePath();
    g.lineJoin = 'round'; g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 3; g.shadowOffsetY = 1; g.fillStyle = '#fff'; g.fill(); g.restore();
    g.lineWidth = 2; g.strokeStyle = color; g.stroke(); g.fillStyle = INK; g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, m, y + r + .5);
  });
}

/** What the arrow on a tapped slope means, in a white label: "7.4% uphill". */
function saysLabel(text) {
  const f = '700 13.5px ' + FONT.join(','), c = document.createElement('canvas').getContext('2d'); c.font = f;
  const w = Math.ceil(c.measureText(text).width) + 20, E = 4, H = 27;
  return drawn(w + 2 * E, H + 2 * E, g => {
    g.beginPath(); g.roundRect ? g.roundRect(E, E, w, H, H / 2) : g.rect(E, E, w, H);
    g.save(); g.shadowColor = 'rgba(20,38,58,.32)'; g.shadowBlur = 4; g.shadowOffsetY = 1; g.fillStyle = '#fff'; g.fill(); g.restore();
    g.fillStyle = NAVY; g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, E + w / 2, E + H / 2 + .5);
  });
}

/* ---------- the map ---------- */
const NONE = { type: 'FeatureCollection', features: [] };
const feature = (type, coordinates, properties) => ({ type: 'Feature', properties: properties || {}, geometry: { type, coordinates } });
const all = features => ({ type: 'FeatureCollection', features });
const COUNTY = [-118.1157, 33.3859, -117.5523, 33.9488];
const OV = [[COUNTY[0], COUNTY[3]], [COUNTY[2], COUNTY[3]], [COUNTY[2], COUNTY[1]], [COUNTY[0], COUNTY[1]]];
const SEA = [[-118.7497, 34.35], [-116.9513, 34.35], [-116.9513, 32.95], [-118.7497, 32.95]];     // where d/sea.png lies
const EMPTY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** All around the map, for what fades: everything out of reach, or everything beside a route. */
const WORLD = [[-120, 32], [-116, 32], [-116, 35], [-120, 35], [-120, 32]];
class AccessMap {
  constructor(box, o) {
    this.limit = o.limit; this.pad = o.pad || { top: 0, right: 0, bottom: 0, left: 0 };
    this.map = new maplibregl.Map({
      container: box, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, minZoom: 8, maxZoom: 19.5, maxBounds: [[-118.75, 32.95], [-116.95, 34.35]],
      fadeDuration: 200, refreshExpiredTiles: false, cooperativeGestures: false, bounds: o.bounds || COUNTY, fitBoundsOptions: { padding: o.fitPad || 20 }, localIdeographFontFamily: false, renderWorldCopies: false,
      style: { version: 8, sources: this.sources(), layers: this.layers() }
    });
    this.map.touchZoomRotate.disableRotation(); this.map.keyboard.disableRotation();
    this.map.on('error', e => { console.warn(e.error || e); if (this.photo && o.noPhoto && (e.sourceId === 'photo' || e.sourceId === 'close')) o.noPhoto(); });
    moving = () => this.map.isMoving();
    pictures(this.map);
    this.map.setPadding(this.pad);
    this.ready = new Promise(ok => this.map.once('load', ok));
    this.overview();
    this.gestures(o);
  }
  slopeURL() { return 'oc://slope/{z}/{x}/{y}/' + this.limit; }
  sources() {
    const j = { type: 'geojson', data: NONE };
    return {
      base: { type: 'vector', tiles: ['oc://base/{z}/{x}/{y}'], minzoom: 8, maxzoom: 14 },
      photo: { type: 'raster', tiles: [USGS], tileSize: 256, maxzoom: 16 },
      close: { type: 'raster', tiles: ['photo://{z}/{x}/{y}'], tileSize: 256, minzoom: 16, maxzoom: 16, bounds: COUNTY },
      far: { type: 'vector', tiles: ['oc://far/{z}/{x}/{y}'], minzoom: 11, maxzoom: 12, bounds: COUNTY },
      slope: { type: 'vector', tiles: [this.slopeURL()], minzoom: 13, maxzoom: 15, bounds: COUNTY },
      deep: { type: 'image', url: D + 'sea.png' + (V ? '?v=' + V : ''), coordinates: SEA },
      shore: { type: 'geojson', data: D + 'sea.json' + (V ? '?v=' + V : '') },
      ov: { type: 'image', url: EMPTY_PNG, coordinates: OV },
      reach: j, route: { ...j, tolerance: .2 }, grade: j, ends: j, mark: j, dot: j, me: j
    };
  }
  layers() {
    const ramp = new RAMP.Ramp(this.limit), width = k => zoomed(13, 1.4 * k, 17.5, 5 * k), round = { 'line-cap': 'round', 'line-join': 'round' };
    const line = (id, filter, paint, layout) => ({ id, type: 'line', source: 'slope', 'source-layer': 'slope', minzoom: 13, filter, layout: layout || round, paint });
    const icons = (id, source, layout) => ({ id, type: 'symbol', source, layout: Object.assign({ 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-ignore-placement': false }, layout) });
    return [
      ...baseLayers(),
      { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } },
      { id: 'close', type: 'raster', source: 'close', minzoom: 15, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } },
      { id: 'photo-sea', type: 'fill', source: 'base', 'source-layer': 'water', maxzoom: 13.5, layout: { visibility: 'none' }, paint: { 'fill-color': PHOTO.sea, 'fill-opacity': zoomed(12, 1, 13.5, 0) } },      // the photos end in steps off the coast: from far away one calm sea over them
      { id: 'overview', type: 'raster', source: 'ov', maxzoom: 11.5, paint: { 'raster-fade-duration': 0, 'raster-opacity': zoomed(10.95, .95, 11.5, 0) } },
      { id: 'far', type: 'line', source: 'far', 'source-layer': 'far', maxzoom: 13.7, layout: round, paint: { 'line-color': this.farColors(ramp), 'line-width': zoomed(11, .85, 12, 1.15, 13, 1.35), 'line-opacity': zoomed(13.3, 1, 13.7, 0) } },
      line('under', ['any', ['<=', ['get', 'b'], 21], ['all', ['>=', ['get', 'b'], 24], ['<=', ['get', 'b'], 44]]], { 'line-color': '#fff', 'line-opacity': .9, 'line-width': zoomed(13, this.edge(1.9, 1.3), 15, this.edge(4, 2.8), 17.5, this.edge(8, 5)) }, { ...round, visibility: 'none' }),      // on a photo: a white edge
      line('none', ['==', ['get', 'b'], 22], { 'line-color': RAMP.NONE, 'line-width': width(.55) }),
      line('trail', ['==', ['get', 'b'], 23], { 'line-color': RAMP.TRAIL, 'line-width': width(.5), 'line-dasharray': [2.6, 2] }, { 'line-cap': 'butt' }),
      line('blank', ['==', ['get', 'b'], 45], { 'line-color': RAMP.BLANK, 'line-width': width(.8) }),       // slope not known yet
      line('slope-thin', ['all', ['>=', ['get', 'b'], 24], ['<', ['get', 'b'], 44]], { 'line-color': this.colors(ramp, 24), 'line-width': width(.5) }),       // no sidewalk seen
      line('slope', ['<', ['get', 'b'], 20], { 'line-color': this.colors(ramp), 'line-width': width(1) }),
      line('steps', ['==', ['get', 'b'], 21], { 'line-color': RAMP.STEPS, 'line-width': width(1), 'line-dasharray': [.7, .7] }, { 'line-cap': 'butt' }),
      line('over', ['==', ['get', 'b'], 20], { 'line-color': RAMP.OVER, 'line-width': width(.75), 'line-dasharray': [2.4, 2.9] }),
      line('over-thin', ['==', ['get', 'b'], 44], { 'line-color': RAMP.OVER, 'line-width': width(.45), 'line-dasharray': [4, 4.4] }),
      ...labelLayers(),
      { id: 'picked', type: 'line', source: 'mark', filter: ['==', ['geometry-type'], 'LineString'], layout: round, paint: { 'line-color': RAMP.MARK, 'line-width': 7 } },
      { id: 'faded', type: 'fill', source: 'reach', filter: ['==', ['get', 'k'], 'out'], paint: { 'fill-color': '#f3f4f1', 'fill-opacity': .66 } },
      { id: 'edge-w', type: 'line', source: 'reach', filter: ['==', ['get', 'k'], 'edge'], layout: round, paint: { 'line-color': '#fff', 'line-width': 6 } },
      { id: 'edge-n', type: 'line', source: 'reach', filter: ['==', ['get', 'k'], 'edge'], layout: round, paint: { 'line-color': NAVY, 'line-width': 2.8 } },
      { id: 'veil', type: 'fill', source: 'route', filter: ['==', ['get', 'k'], 'veil'], paint: { 'fill-color': '#f3f4f1', 'fill-opacity': .66 } },      // with a route on the map everything else steps back
      { id: 'way', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'way'], layout: round, paint: { 'line-color': ['get', 'c'], 'line-width': 10 } },
      { id: 'way-slope', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'slope'], layout: round, paint: { 'line-color': ['get', 'c'], 'line-width': 5 } },
      { id: 'way-gap', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'gap'], layout: round, paint: { 'line-color': '#5f6368', 'line-width': 4, 'line-dasharray': [1, 2.4] } },
      { id: 'rings', type: 'symbol', source: 'slope', 'source-layer': 'crossing', minzoom: 15.4, layout: { 'icon-image': ['concat', 'ring-', ['get', 'c']], 'icon-size': zoomed(16.8, 1, 17.2, 1.14), 'icon-allow-overlap': true, 'icon-padding': 0, 'symbol-sort-key': ['match', ['get', 'c'], 0, 0, 4, 3, 1] } },
      { id: 'spots', type: 'circle', source: 'slope', 'source-layer': 'spot', minzoom: 15.4, paint: { 'circle-radius': zoomed(16.8, 2.75, 17.2, 3.75), 'circle-color': '#e0457b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } },
      icons('grades', 'grade', { 'icon-allow-overlap': false, 'icon-anchor': 'bottom', 'icon-offset': [0, 4], 'icon-padding': 6, 'symbol-sort-key': ['get', 's'] }),
      icons('dot', 'dot', { 'icon-ignore-placement': true }),
      { id: 'mark-says', type: 'symbol', source: 'mark', filter: ['has', 'says'], layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-anchor': ['get', 'says'], 'icon-offset': ['match', ['get', 'says'], 'left', ['literal', [15, 0]], 'right', ['literal', [-15, 0]], 'bottom', ['literal', [0, -14]], ['literal', [0, 14]]] } },
      icons('mark', 'mark', { 'icon-rotate': ['coalesce', ['get', 'r'], 0], 'icon-rotation-alignment': 'map', 'icon-ignore-placement': true }),
      { id: 'near', type: 'circle', source: 'me', filter: ['==', ['get', 'k'], 'near'], paint: { 'circle-color': '#1a73e8', 'circle-opacity': .13, 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 8, ['/', ['get', 'm'], 254], 20, ['*', ['get', 'm'], 16.12]] } },
      icons('me', 'me', { 'icon-rotate': ['coalesce', ['get', 'r'], 0], 'icon-rotation-alignment': 'map', 'icon-ignore-placement': true }),
      icons('ends', 'ends', { 'icon-anchor': 'bottom', 'icon-offset': [0, 3], 'symbol-z-order': 'source' })
    ].map(l => l.id === 'me' ? Object.assign(l, { filter: ['has', 'i'] }) : l.id === 'mark' ? Object.assign(l, { filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'says']]] }) : l);
  }
  colors(ramp, first = 0) { return ['match', ['get', 'b'], ...ramp.colors.flatMap((c, i) => [first + i, c]), RAMP.OVER]; }
  farColors(ramp) { return ['match', ['get', 'q'], ...Array.from({ length: 41 }, (_, q) => [q, ramp.color(q / 200)]).flat(), 41, RAMP.STEPS, RAMP.NONE]; }
  /** Data for one of the layers. A link can ask for something before the map is up (a slow start): kept until it is. */
  set(id, data) {
    const s = this.map.getSource(id); if (s) { s.setData(data); return; }
    if (!this.early) { const early = this.early = new Map(); this.map.once('style.load', () => { this.early = null; for (const [k, d] of early) this.set(k, d); }); }
    this.early.set(id, data);
  }

  /** The colors follow the person's uphill limit. */
  setLimit(limit) {
    if (Math.abs(limit - this.limit) < 1e-6) return;
    this.limit = limit;
    this.ready.then(() => {
      const ramp = new RAMP.Ramp(limit);
      this.map.setPaintProperty('slope', 'line-color', this.colors(ramp));
      this.map.setPaintProperty('slope-thin', 'line-color', this.colors(ramp, 24));
      this.map.setPaintProperty('far', 'line-color', this.farColors(ramp));
      this.map.getSource('slope').setTiles([this.slopeURL()]);
      this.paintOverview();
    });
  }
  edge(wide, thin) { return ['case', ['>=', ['get', 'b'], 24], thin, wide]; }
  /** The air photo in place of the drawn map, or back. Names turn white, and what steps back gets darker, not paler. */
  setPhoto(on) {
    if (on === !!this.photo) return;
    this.photo = on;
    this.ready.then(() => {
      const m = this.map, was = this.drawnLook = this.drawnLook || {}, put = (id, k, v) => { const key = id + '|' + k; if (!(key in was)) was[key] = m.getPaintProperty(id, k); m.setPaintProperty(id, k, this.photo ? v : was[key]); };
      for (const id of ['photo', 'close', 'under', 'photo-sea']) m.setLayoutProperty(id, 'visibility', this.photo ? 'visible' : 'none');
      for (const { id } of labelLayers()) { put(id, 'text-color', PHOTO.text); put(id, 'text-halo-color', PHOTO.halo); }
      for (const id of ['faded', 'veil']) { put(id, 'fill-color', PHOTO.veil); put(id, 'fill-opacity', PHOTO.veilOpacity); }
      put('water', 'fill-color', PHOTO.sea);                                                       // where a photo of the sea is missing
      put('way', 'line-color', ['match', ['get', 'c'], '#203f8c', '#ffffff', ['get', 'c']]);      // navy is lost on a dark photo
      m.setLayoutProperty('rings', 'icon-image', ['concat', this.photo ? 'ringw-' : 'ring-', ['get', 'c']]);
    });
  }
  /** Every city at once, from one picture that holds slopes, not colors, so it can be made for any limit. */
  async overview() {
    const r = await fetch(D + 'ov1.bin' + (V ? '?v=' + V : '')), raw = new Uint8Array(await drawer.ask('unpack', { data: await r.arrayBuffer() }));
    this.ov = { w: raw[4] + raw[5] * 256, h: raw[6] + raw[7] * 256, raw };
    this.paintOverview();
  }
  paintOverview() {
    if (!this.ov) return;
    const { w, h, raw } = this.ov, n = w * h, ramp = new RAMP.Ramp(this.limit), over = [0x8b, 0x1a, 0x2b], lut = new Uint32Array(256), turn = (this.painting = (this.painting || 0) + 1);
    for (let i = 0; i < 256; i++) { const b = ramp.bin(i / 1000), c = b === RAMP.BINS ? over : ramp.rgb[b]; lut[i] = c[0] | c[1] << 8 | c[2] << 16; }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), d = g.createImageData(w, h), out = new Uint32Array(d.data.buffer);
    for (let i = 0; i < n; i++) { const a = raw[8 + i]; if (a) out[i] = (lut[raw[8 + n + i]] | (a * 220 / 255 | 0) << 24) >>> 0; }
    g.putImageData(d, 0, 0);
    c.toBlob(b => {
      if (turn !== this.painting) return;
      const url = URL.createObjectURL(b), s = this.map.getSource('ov'), put = () => { this.map.getSource('ov').updateImage({ url, coordinates: OV }); setTimeout(() => URL.revokeObjectURL(url), 20000); };
      s ? put() : this.ready.then(put);
    });
  }

  /* what the panels cover: the map keeps routes and places clear of them */
  setPad(pad) { if (['top', 'right', 'bottom', 'left'].every(k => Math.abs(pad[k] - this.pad[k]) < 1)) return false; this.pad = pad; return true; }
  room(more) { const p = this.pad, m = more || 24; return { top: p.top + m, right: p.right + m, bottom: p.bottom + m, left: p.left + m }; }
  fit(box, o) {
    o = o || {};
    const c = this.map.getContainer(), r = o.room || this.room(o.more);
    if (r.left + r.right > c.clientWidth - 60 || r.top + r.bottom > c.clientHeight - 60) { r.left = r.right = 12; r.top = Math.min(r.top, c.clientHeight * .2); r.bottom = Math.min(r.bottom, c.clientHeight * .55); }
    this.map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    this.map.fitBounds(box, { padding: r, maxZoom: o.maxZoom || 17, duration: still() || o.now ? 0 : o.duration || 900, essential: true, bearing: 0 });
  }
  /** Puts a spot in the middle of the part of the map the panels leave open. */
  go(lon, lat, o) {
    o = Object.assign({ duration: 700 }, o);
    const p = this.pad, off = [(p.left - p.right) / 2, (p.top - p.bottom) / 2], z = o.zoom === undefined ? this.map.getZoom() : o.zoom;
    this.map.easeTo(Object.assign({ center: [lon, lat], zoom: z, bearing: o.bearing === undefined ? this.map.getBearing() : o.bearing, offset: off, duration: still() ? 0 : o.duration, essential: true }, o.linear ? { easing: t => t } : {}));
  }
  zoomBy(d) { this.map.easeTo({ zoom: this.map.getZoom() + d, around: this.middle(), duration: still() ? 0 : 300, essential: true }); }
  middle() { const c = this.map.getContainer(), p = this.pad; return this.map.unproject([(p.left + c.clientWidth - p.right) / 2, (p.top + c.clientHeight - p.bottom) / 2]); }
  visible(lon, lat) { const q = this.map.project([lon, lat]), c = this.map.getContainer(), p = this.pad; return q.x > p.left + 10 && q.x < c.clientWidth - p.right - 10 && q.y > p.top + 10 && q.y < c.clientHeight - p.bottom - 10; }

  /* the route: a dark edge, its slope colors, and how steep the steep stretches get */
  showRoute(r, up, down) {
    this.besideRoute(r && r.line);
    if (!r) { this.set('route', NONE); this.set('grade', NONE); this.routeBox = null; return; }
    const ramp = new RAMP.RouteRamp(up / 100, down / 100), f = [feature('Polygon', [WORLD], { k: 'veil' }), feature('LineString', r.line, { k: 'way', c: r.kind === 'gentlest' ? '#c25e00' : '#203f8c' })], n = r.line.length;
    const rough = j => r.kinds[j - 1] >= 10, blank = j => r.blanks && r.blanks[j - 1], bin = j => rough(j) ? -1 : blank(j) ? -2 : ramp.bin(r.slope[j]);      // an unpaved stretch is brown, one whose slope is not known gray
    for (let j = 1, from = 1; j < n; j++) if (j === n - 1 || bin(j + 1) !== bin(j)) {
      f.push(feature('LineString', r.line.slice(from - 1, j + 1), { k: 'slope', c: rough(j) ? RAMP.ROUGH : blank(j) ? RAMP.BLANK_LIGHT : ramp.color(r.slope[j]) })); from = j + 1;
    }
    const ends = (r.ends || []).map(e => e.line);
    for (const g of [...r.gaps, ...ends]) if (g.length > 1) f.push(feature('LineString', g, { k: 'gap' }));
    this.set('route', all(f));
    this.set('grade', all(r.grades.map(([lon, lat, s]) => {
      const text = (s > 0 ? '↑' : '↓') + Math.round(Math.abs(s) * 100) + '%', color = ramp.color(s), id = 'g' + text + color;
      if (!this.map.hasImage(id)) this.map.addImage(id, gradeLabel(text, color), { pixelRatio: PR });
      return feature('Point', [lon, lat], { i: id, s: -Math.abs(s) });
    })));
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of [r.line, ...r.gaps, ...ends]) for (const [x, y] of l) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    this.routeBox = box;
  }
  /** Crossings and steep spots within 8 m of the route stay as they are, the others step back with the map under them. */
  besideRoute(line) {
    const keep = line && line.length > 1 ? ['case', ['<=', ['distance', { type: 'LineString', coordinates: line }], 8], 1, .3] : 1;
    this.ready.then(() => { this.map.setPaintProperty('rings', 'icon-opacity', keep); for (const k of ['circle-opacity', 'circle-stroke-opacity']) this.map.setPaintProperty('spots', k, keep); });
  }
  fitRoute(o) { if (this.routeBox) { const r = this.room(26); r.top += 22; r.right += this.pad.left > 100 ? 14 : 50; this.fit(this.routeBox, Object.assign({ room: r }, o)); } }
  showEnds(a, b) { this.set('ends', all([a && feature('Point', [a.lon, a.lat], { i: 'pin-a' }), b && feature('Point', [b.lon, b.lat], { i: 'pin-b' })].filter(Boolean))); }
  showDot(p) { this.set('dot', p ? feature('Point', p, { i: 'here' }) : NONE); }
  /** The piece, crossing or steep spot a card is about: on a slope an arrow that points uphill, and beside it what that means ("7.4% uphill"). */
  showMark(m, says, sign) {
    this.marked = null; this.signed = sign ? m : null;
    if (!m) { this.set('mark', NONE); return; }
    if (m.line) {
      const [a, b] = m.line, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], up = Math.abs(m.slope) >= .005, k = m.slope > 0 ? 1 : -1;
      const r = Math.atan2((b[0] - a[0]) * k * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * k) * 180 / Math.PI, f = [feature('LineString', m.line), feature('Point', mid, { i: up ? 'tap-up' : 'tap-ring', r: up ? r : 0 })];
      this.saying(f, a, b, mid, up && says);
    } else { const p = [m.lon, m.lat]; this.saying([feature('Point', p, { i: sign ? this.signOf(sign) : 'tap-ring' })], p, p, p, says); }
  }
  /** A restroom, parking or a stop beside the destination: its white sign on a navy disc. */
  signOf(name) {
    const id = 'sign-' + name;
    if (!this.map.hasImage(id)) this.map.addImage(id, drawn(44, 44, g => {
      for (const [c, r] of [['#fff', 20], [NAVY, 17.5]]) { g.beginPath(); g.arc(22, 22, r, 0, 7); g.fillStyle = c; g.fill(); }
      g.fillStyle = g.strokeStyle = '#fff';
      if (name === 'parking') { g.font = '800 23px ' + FONT.join(','); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 22.5, 23); return; }
      const p = new Path2D(PATHS[name].match(/ d="([^"]+)"/)[1]); g.translate(11, 11); g.scale(22 / 24, 22 / 24);
      if (name === 'restroom') g.fill(p); else { g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; g.stroke(p); }
    }), { pixelRatio: PR });
    return id;
  }
  saying(f, a, b, mid, says) {
    if (!says) { this.set('mark', all(f)); return; }
    const id = 'says' + says; let img = this.map.getImage(id);
    if (!img) { const d = saysLabel(says); this.map.addImage(id, d, { pixelRatio: PR }); img = { data: d }; }
    this.marked = { f, a, b, mid, id, w: img.data.width / PR, side: '' };
    this.besideMark();
  }
  /** Those words go beside the arrow, off the line it is on and inside the part of the map that shows. */
  besideMark() {
    const m = this.marked; if (!m) return;
    const a = this.map.project(m.a), b = this.map.project(m.b), c = this.map.project(m.mid), p = this.pad, fits = c.x + 20 + m.w < this.map.getContainer().clientWidth - p.right - 6, across = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) || !fits && c.x - 20 - m.w < p.left + 6;
    const side = across ? (c.y - 54 > p.top ? 'bottom' : 'top') : fits ? 'left' : 'right';      // the side of the words that is next to the arrow
    if (side === m.side) return;
    m.side = side; this.set('mark', all(m.f.concat([feature('Point', m.mid, { i: m.id, says: side })])));
  }
  showReach(a) {
    if (!a) { this.set('reach', NONE); return; }
    const close = r => (r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : r.concat([r[0]])), out = a.outer.map(close), holes = (a.holes || []).map(close);
    this.set('reach', all([feature('Polygon', [WORLD, ...out], { k: 'out' }), ...holes.map(h => feature('Polygon', [h], { k: 'out' })), ...[...out, ...holes].map(r => feature('LineString', r, { k: 'edge' }))]));
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of out) for (const [x, y] of r) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    this.reachBox = out.length ? box : null;
  }
  showMe(p) {                                   // {lon, lat, accuracy, heading}, or a person's figure at the middle of their reach
    if (!p) { this.set('me', NONE); return; }
    const at = [p.lon, p.lat], f = [];
    if (p.accuracy > 8) f.push(feature('Point', at, { k: 'near', m: Math.min(p.accuracy, 400) }));
    if (p.heading !== undefined && p.heading !== null) f.push(feature('Point', at, { i: 'heading', r: p.heading }));
    f.push(feature('Point', at, { i: 'here' }));
    this.set('me', all(f));
  }
  showPerson(p, power) { this.set('ends', p ? feature('Point', [p.lon, p.lat], { i: 'me-' + (power ? 'power' : 'manual') }) : NONE); }

  /* taps, and press and hold */
  gestures(o) {
    const m = this.map;
    m.on('click', e => {
      if (this.held) { this.held = false; return; }
      const z = m.getZoom(), unit = 268435456 / (512 * 2 ** z);
      o.tap({ lat: e.lngLat.lat, lon: e.lngLat.lng, unit, close: z >= 15.4, any: z >= 12.6, x: e.point.x, y: e.point.y });
    });
    m.on('contextmenu', e => { if (e.originalEvent.pointerType === 'touch') return; o.hold({ lat: e.lngLat.lat, lon: e.lngLat.lng, x: e.point.x, y: e.point.y }); });
    let timer = 0, from = null;
    const off = () => { clearTimeout(timer); timer = 0; };
    m.on('touchstart', e => { off(); if (e.points.length !== 1) return; from = e.point; const q = { lat: e.lngLat.lat, lon: e.lngLat.lng, x: e.point.x, y: e.point.y }; timer = setTimeout(() => { this.held = true; setTimeout(() => { this.held = false; }, 900); o.hold(q); }, 520); });
    m.on('touchmove', e => { if (from && Math.hypot(e.point.x - from.x, e.point.y - from.y) > 9) off(); });
    for (const k of ['touchend', 'touchcancel', 'zoomstart', 'dragstart']) m.on(k, off);
    m.on('dragstart', () => o.drag && o.drag());
    m.on('moveend', () => { this.besideMark(); if (o.moved) o.moved(); });
  }
}
