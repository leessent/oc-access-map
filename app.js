/* The web map's screens, the same ones as in the iPhone app: the first screen with the hill, Where to?, the route, Where I can go,
   guidance, and the cards for a tapped street, crossing or steep spot. */
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keep = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* for this visit only */ } }, drop(k) { try { localStorage.removeItem(k); } catch (e) { /* fine */ } } };
const EMBED = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const FULL = 'https://leessent.github.io/oc-access-map/', STORE = 'https://apps.apple.com/app/id6844239034', MAIL = 'sciforward.ocaccess@gmail.com';
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const wide = () => innerWidth >= 760;

/* ---------- words ---------- */
const LANGS = [['en', 'English'], ['es', 'Español'], ['vi', 'Tiếng Việt'], ['ko', '한국어'], ['zh-Hans', '简体中文']];
let W = {}, LANG = 'en';
const L = k => W[k] || (k === 'action.start' ? 'Start' : k === 'kind.steps' ? 'Steps' : k);
/** A text with its blanks filled in: %@ for words, %ld for whole numbers, in order or numbered (%2$@). */
const LF = (k, ...a) => { let i = 0; return L(k).replace(/%(?:(\d+)\$)?(?:@|ld)|%%/g, (m, n) => m === '%%' ? '%' : String(a[n ? n - 1 : i++])); };
async function language(code) {
  LANG = LANGS.some(l => l[0] === code) ? code : 'en';
  W = LANG === 'en' ? {} : await fetch('words/' + LANG + '.json' + (V ? '?v=' + V : '')).then(r => r.json()).catch(() => { LANG = 'en'; return {}; });
  document.documentElement.lang = LANG;
}
/** English for everybody, until another language is picked on the About screen. */
const wantedLanguage = () => keep.get('iam-lang') || 'en';

/* ---------- icons ---------- */
const PATHS = {
  layers: '<path d="M12 3.2 21 8l-9 4.8L3 8zM3.6 12.2 12 16.7l8.4-4.5M3.6 16.2 12 20.7l8.4-4.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.3"/><path d="M15.3 15.3 20.5 20.5"/>', right: '<path d="M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5"/>', house: '<path d="M3.5 11.6 12 4l8.5 7.6M6 9.6V20h4.3v-5.6h3.4V20H18V9.6"/>',
  work: '<rect x="3.5" y="7.6" width="17" height="12" rx="2.2"/><path d="M8.6 7.6V5.7A1.7 1.7 0 0 1 10.3 4h3.4a1.7 1.7 0 0 1 1.7 1.7v1.9M3.5 12.8h17M12 12v2"/>', star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  school: '<path d="M2.5 9.2 12 4.6l9.5 4.6-9.5 4.6zM6.4 11.3v5c3 2.5 8.2 2.5 11.2 0v-5M21.5 9.2v5.6"/>', plus: '<path d="M12 4.8v14.4M4.8 12h14.4"/>', minus: '<path d="M4.8 12h14.4"/>', map: '<path d="M9 4.4 3.5 6.8v13L9 17.4l6 2.4 5.5-2.4v-13L15 6.8zM9 4.4v13M15 6.8v13"/>',
  here: '<path d="M20.6 3.4 3.4 10.6l7.4 2.6 2.6 7.4z"/>', info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11.2v5M12 7.7v.1"/>', x: '<path d="M5 5l14 14M19 5 5 19"/>', next: '<path d="m9 5 7 7-7 7"/>', prev: '<path d="m15 5-7 7 7 7"/>',
  reach: '<circle cx="12" cy="12" r="8.7" stroke-dasharray="2.7 4.133"/><circle cx="12" cy="12" r="2.7" fill="currentColor" stroke="none"/>',
  tap: '<path d="M9 12.6V5.4a1.6 1.6 0 0 1 3.2 0v5.2M12.2 10.4a1.6 1.6 0 0 1 3.2 0v1.2M15.4 11.4a1.6 1.6 0 0 1 3.2 0v3.8c0 3.4-2.1 5.6-5.3 5.6h-1c-2 0-3.4-.8-4.5-2.5l-2.9-4.5c-.5-.8-.3-1.7.4-2.1.7-.5 1.6-.3 2.1.4L9 14.6"/>',
  list: '<path d="M8.6 6h12M8.6 12h12M8.6 18h12M4 6h.01M4 12h.01M4 18h.01"/>', updown: '<path d="M12 3.6v16.8M8 7.6l4-4 4 4M8 16.4l4 4 4-4"/>', shrink: '<path d="M10 19.5V14H4.5M10 14l-6 6M14 4.5V10h5.5M14 10l6-6"/>', swap: '<path d="M8 4v15.5M4.4 7.6 8 4l3.6 3.6M16 20V4.5M12.4 16.4 16 20l3.6-3.6"/>',
  restroom: '<path fill="currentColor" stroke="none" d="M3.9 3.7a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0zM4 7H8.4Q10.2 7 10.2 8.8V14.6H8.7V22.4H3.7V14.6H2.2V8.8Q2.2 7 4 7zM15.1 3.7a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0zM15.9 7H18.9Q20.1 7 20.5 8.2L22.8 16.4H19.7V22.4H15.1V16.4H12L14.3 8.2Q14.7 7 15.9 7z"/>', bus: '<path d="M5 6.4A2.4 2.4 0 0 1 7.4 4h9.2A2.4 2.4 0 0 1 19 6.4v10.8H5zM5 11.8h14M7.6 17.2v2.6M16.4 17.2v2.6M8.4 14.5h.01M15.6 14.5h.01"/>',
  food: '<path d="M7 3v18M4.4 3v4.4A2.6 2.6 0 0 0 7 10a2.6 2.6 0 0 0 2.6-2.6V3M17.4 13H14V9.6C14 6.6 15 4.4 17.4 3v18"/>', shop: '<path d="M5.4 8h13.2l1 12.4H4.4zM8.7 10.6V7a3.3 3.3 0 0 1 6.6 0v3.6"/>', park: '<path d="M12 21v-5M12 3 6.6 9.6H9L5.2 16h13.6L15 9.6h2.4z"/>', health: '<path d="M9.4 4h5.2v5.4H20v5.2h-5.4V20H9.4v-5.4H4V9.4h5.4z"/>',
  share: '<path d="M12 14.4V3.6M7.8 7.6 12 3.4l4.200 4.200M8 10.600H5.600v9.800h12.800v-9.800H16"/>', parking: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.4"/><path d="M9.4 17V7.4h3.5a2.9 2.9 0 0 1 0 5.8H9.4"/>',
  globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c5 5 5 12.6 0 17.6M12 3.2c-5 5-5 12.6 0 17.6"/>', mail: '<rect x="3.4" y="5.4" width="17.2" height="13.2" rx="2.2"/><path d="m4 7 8 6 8-6"/>', trash: '<path d="M4.5 7h15M9.5 7V4.4h5V7M6.6 7l1 13h8.8l1-13"/>', phone: '<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6"/><path d="M11 18h2"/>',
  up: '<path d="M12 20V4.6M5.6 11 12 4.6l6.4 6.4"/>', bearR: '<path d="M7 20v-6.4L17.6 5.4M10.2 5.2h7.6v7.6"/>', turnR: '<path d="M6 20v-7a4.2 4.2 0 0 1 4.2-4.2H19M14.4 4.2 19 8.8l-4.6 4.6"/>', around: '<path d="M7 20V9.4a5 5 0 0 1 10 0v6M12.8 11.6l4.2 4.2 4.2-4.2"/>', cross: '<path d="M3.4 12h17.2M7.6 7.6 3.2 12l4.4 4.4M16.4 7.6l4.4 4.4-4.4 4.4"/>',
  flag: '<path d="M5.6 21V4M5.6 5c4.4-2.2 7.6 2 12.8 0v8.4c-5.2 2-8.4-2.2-12.8 0"/>', warn: '<path d="M12 4.2 3 19.6h18zM12 10v4.4M12 17v.1"/>', speak: '<path d="M4 9.4v5.2h3.4L12 18.6V5.4L7.4 9.4zM15.4 9.2a4 4 0 0 1 0 5.6M18 6.4a8 8 0 0 1 0 11.2"/>', mute: '<path d="M4 9.4v5.2h3.4L12 18.6V5.4L7.4 9.4zM16 9.6l4.8 4.8M20.8 9.6 16 14.4"/>',
  compass: '<circle cx="12" cy="12" r="8.8"/><path d="m15.8 8.2-2.2 5.4-5.4 2.2 2.2-5.4z"/>', north: '<circle cx="12" cy="12" r="8.8"/><path d="M9.2 16V8l5.6 8V8"/>', full: '<path d="M4 9.5V4h5.5M14.500 4H20v5.500M20 14.500V20h-5.500M9.500 20H4v-5.500"/>'
};
const FILLED = { go: 'M12 2.800 4.800 20.200l7.200-3.200 7.200 3.200z', play: 'M7 4.200v15.600L20 12z', pause: 'M6.500 4.500h4v15h-4zM13.500 4.500h4v15h-4z', here: 'M21 3 3 10.500l7.800 2.700L13.500 21z', house: 'M12 3.200 2.800 11.400h2.600V20.500h5.200v-6h2.800v6h5.200v-9.100h2.600z', work: 'M8 6.800V5.600A2.400 2.400 0 0 1 10.400 3.200h3.200A2.400 2.400 0 0 1 16 5.600v1.200h3a2 2 0 0 1 2 2V18.500a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.800a2 2 0 0 1 2-2zM10 6.800h4V5.600a.5.500 0 0 0-.5-.5h-3a.5.500 0 0 0-.5.500z', star: 'm12 2.800 2.900 5.900 6.500.9-4.700 4.600 1.100 6.500-5.800-3.100-5.800 3.100 1.100-6.500L2.600 9.600l6.500-.9z', school: 'M12 4 1.500 9.200 12 14.400l8.300-4.100v5.500h1.700V9.200zM5.800 12.900v3.700c3.400 3 9 3 12.400 0v-3.700L12 16z' };
const icon = (n, more) => { const flip = n === 'bearL' || n === 'turnL', p = PATHS[flip ? n.slice(0, -1) + 'R' : n]; return '<svg class="i' + (more ? ' ' + more : '') + '" viewBox="0 0 24 24" aria-hidden="true"' + (flip ? ' style="transform:scaleX(-1)"' : '') + '>' + p + '</svg>'; };
const solid = n => '<svg class="i f" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' + FILLED[n] + '"/></svg>';
const rings = k => CHAIR[k].map(r => 'M' + r.map((v, i) => (i % 2 ? '' : i ? 'L' : '') + v / 10 + (i % 2 ? '' : ' ')).join('') + 'Z').join('');
const chair = power => '<svg viewBox="0 0 120 116" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + rings(power ? 'powerRings' : 'manualRings') + '"/></svg>';

/* ---------- numbers ---------- */
const percent = s => (s * 100 < 10 ? (s * 100).toFixed(1) : (s * 100).toFixed(0)) + '%';
const limit = p => (Math.round(p * 10) % 10 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%';
/** Feet, to the nearest 10 unless exact, then miles from 1,000 ft. */
const distance = (m, exact) => { const ft = m * 3.28084; return ft < 1000 ? LF('%ld ft', exact ? Math.round(ft) : Math.round(ft / 10) * 10) : LF('%@ mi', (ft / 5280).toFixed(1)); };
const metersApart = (a, b) => Math.hypot((b.lat - a.lat) * 110540, (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
const COVER = 'You\'re outside the map area. This map covers 34 cities and nearby communities in Orange County, California.';

/* ---------- what is going on ---------- */
const LIMITS = { manual: [8.3, 10], power: [12.5, 12.5] };
const CHAIRS = [['manual', 'Manual', 'Manual chair'], ['power', 'Power', 'Power chair'], ['custom', 'Custom', 'Custom']];
const S = {
  chair: 'manual', up: 8.3, down: 10, avoid: false, saved: [], rolled: false,
  where: null,                                  // Where to? {start, editing, text, startText, hits, message}
  route: null,                                  // {from, to, busy, locating, status, r, editing, pick, scrub, playing, only, tall}
  reach: null,                                  // {start, miles, busy, message, area, places, limit, pick}
  card: null,                                   // what was tapped
  nav: null
};
function limitsOf(chair) {
  if (LIMITS[chair]) return LIMITS[chair];
  const n = (k, usual) => { const v = parseFloat(keep.get(k)); return v >= 4 && v <= 15 ? v : usual; };
  return [n('iam-up', 8), n('iam-down', 10)];
}
{
  const c = keep.get('iam-chair'); if (CHAIRS.some(x => x[0] === c)) S.chair = c;
  [S.up, S.down] = limitsOf(S.chair);
  try { S.saved = (JSON.parse(keep.get('iam-saved') || '[]') || []).filter(p => p && typeof p.la === 'number' && typeof p.lo === 'number' && p.name); } catch (e) { S.saved = []; }
}
const place = p => ({ name: p.name, lat: p.la, lon: p.lo });
const savedAs = k => S.saved.find(p => p.icon === k);
const storeSaved = () => keep.set('iam-saved', JSON.stringify(S.saved));
const savedAt = p => S.saved.some(q => Math.abs(q.la - p.lat) < 5e-5 && Math.abs(q.lo - p.lon) < 5e-5);
let M = null;                                   // the map

/* ---------- where the person is ---------- */
let fix = null;                                 // the last good one
let blocked = false;                            // the browser, or the page around this one, does not give it
try { const pol = document.permissionsPolicy || document.featurePolicy; if (pol && !pol.allowsFeature('geolocation')) blocked = true; } catch (e) { /* asked later */ }
try { navigator.permissions.query({ name: 'geolocation' }).then(q => { const see = () => { blocked = blocked && EMBED || q.state === 'denied'; if (S.where) draw(); }; see(); q.onchange = see; }).catch(() => {}); } catch (e) { /* asked later */ }
function locate() {
  if (fix && Date.now() - fix.t < 15000 && fix.accuracy <= 50) return Promise.resolve(fix);
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no({ code: 2 });
    navigator.geolocation.getCurrentPosition(p => ok(got(p)), no, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
  });
}
const got = p => (fix = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, course: p.coords.heading, speed: p.coords.speed, t: Date.now() });
const covered = p => finder.ask('covers', { lat: p.lat, lon: p.lon });
const noPlace = e => { if (e && e.code === 1) blocked = true; return why(e); };
const why = e => e && e.code === 1 ? (EMBED ? L('Location can\'t be used inside this page.') : L('Location is off for this site. You can allow it in your browser\'s settings.')) : L('Your location is not available right now.');
/** Where the person is, when that is on this map; otherwise says why not. */
async function here() { let p; try { p = await locate(); } catch (e) { throw noPlace(e); } M.showMe(p); if (!await covered(p)) throw L(COVER); return p; }

/* ---------- drawing the screens ---------- */
const VIEWS = {};
let shown = '';
const view = () => S.nav ? 'nav' : S.card ? 'card' : S.route && S.route.pick ? 'pick' : S.where ? 'where' : S.route ? 'route' : S.reach ? 'reach' : 'home';
function draw() {
  const v = view(), p = $('panel'), same = v === shown, top = same ? p.scrollTop : 0;
  if (!same) stopPlay();
  const held = same && document.activeElement && p.contains(document.activeElement) ? document.activeElement.dataset.do + '|' + (document.activeElement.dataset.v || '') : null;
  shown = v;
  document.body.className = [v === 'home' ? 'at-home' : '', v === 'reach' ? 'in-reach' : '', v === 'pick' || v === 'reach' && S.reach.pick ? 'picking' : '', v === 'where' ? 'in-where' : '', v === 'where' && typingWhere() ? 'typing' : '', v === 'nav' ? 'guiding' : ''].join(' ').trim();
  VIEWS[v](p);
  if (same) p.scrollTop = top;
  if (held) { const [d, x] = held.split('|'), b = [...p.querySelectorAll('[data-do]')].find(q => q.dataset.do === d && (q.dataset.v || '') === x); if (b) b.focus({ preventScroll: true }); }
  $('top').innerHTML = v === 'nav' && !beside() ? navHead() : v === 'reach'
    ? '<button class="pill back" data-do="closeReach">' + icon('prev') + esc(L('Where I can go')) + '</button>'
    : '<button class="pill brand" data-do="goHome" title="' + esc(L('Back to the first screen')) + '">' + mark() + '<span class="words"><b>OC Access Map</b><span>' + esc(L('Sidewalk slopes for wheelchairs')) + '</span></span><span class="sr">. ' + esc(L('Back to the first screen')) + '</span></button><button class="round" data-do="about" aria-label="' + esc(L('About this map')) + '">' + icon('info') + '</button>';
  const more = v === 'home', me = v !== 'reach' && v !== 'nav';
  $('tools').innerHTML = (more ? '<div class="zoom"><button data-do="areas" aria-label="' + esc(L('Areas')) + '">' + icon('map') + '</button><button data-do="myspot" aria-label="' + esc(L('My location')) + '">' + icon('here') + '</button></div>' : '') +
    '<button class="round' + (S.photo ? ' on' : '') + '" data-do="photo" aria-pressed="' + !!S.photo + '" title="' + esc(L('Satellite photo')) + '" aria-label="' + esc(L('Satellite photo')) + '">' + icon('layers') + '</button>' +
    '<div class="zoom z"><button data-do="zoom" data-v="1" aria-label="' + esc(L('Zoom in')) + '">' + icon('plus') + '</button><button data-do="zoom" data-v="-1" aria-label="' + esc(L('Zoom out')) + '">' + icon('minus') + '</button></div>';
  $('ranges').hidden = !(v === 'reach' && !S.reach.pick);
  if (v === 'reach') $('ranges').innerHTML = [.5, 1, 2].map(m => '<button data-do="miles" data-v="' + m + '" aria-pressed="' + (S.reach.miles === m) + '">' + esc(LF('%@ mi', m === .5 ? '½' : m)) + '</button>').join('');
  measure();
  remember();
}
/** What the panel covers, so the map keeps things clear of it. */
function measure() {
  const p = $('panel'), r = p.getBoundingClientRect(), big = wide() || shown === 'nav' && beside();
  document.documentElement.style.setProperty('--ph', big ? '0px' : Math.max(0, innerHeight - r.top) + 'px');
  if (!M) return;
  M.setPad(big ? { top: 16, right: 70, bottom: 30, left: r.right + 6 } : { top: shown === 'nav' ? $('top').getBoundingClientRect().bottom : 66, right: 0, bottom: Math.min(innerHeight * .7, Math.max(0, innerHeight - r.top) + 0), left: 0 });
}
/** The back button of a phone or browser closes what is open instead of leaving the map. */
let pushed = false, skip = false;
function remember() {
  if (EMBED) return;
  const deep = shown !== 'home';
  if (deep && !pushed) { history.pushState({ map: 1 }, ''); pushed = true; } else if (!deep && pushed) { pushed = false; skip = true; history.back(); }
}
addEventListener('popstate', e => {
  if (skip) { skip = false; return; }
  if (!pushed || sentTrip() && !e.state) return;      // a link with a trip, opened over the map: hashchange opens it
  pushed = false;
  const open = document.querySelector('dialog[open]');
  if (open) { open.close(); remember(); return; }
  goBack();
});
function goBack() {
  if (S.nav) DO.endNav(); else if (S.card) DO.closeCard(); else if (S.route && S.route.pick) DO.cancelPick(); else if (S.where) DO.closeWhere(); else if (S.route) DO.closeRoute(); else if (S.reach && S.reach.pick && S.reach.area) DO.reachKeep(); else if (S.reach) DO.closeReach();
}

/* ---------- the first screen ---------- */
const tabs = () => '<div class="tabs" role="radiogroup" aria-label="' + esc(L('My limits')) + '">' + CHAIRS.map(([id, short, name]) =>
  '<button class="tab" role="radio" data-do="chair" data-v="' + id + '" aria-checked="' + (S.chair === id) + '" aria-label="' + esc(L(name)) + '">' + (id === 'custom' ? '' : chair(id === 'power')) +
  '<span class="w"><span class="g" aria-hidden="true">' + esc(L(short)) + '</span><span>' + esc(L(short)) + '</span></span></button>').join('') + '</div>';
VIEWS.home = p => {
  const h = savedAs('house'), w = savedAs('work'), others = S.saved.filter(q => q !== h && q !== w);
  const b = (q, name, ic, what) => '<button data-do="' + (q ? 'goSaved' : 'addPlace') + '" data-v="' + (q ? S.saved.indexOf(q) : what) + '"' + (q ? ' aria-label="' + esc(LF('Route to %@', q.name)) + '"' : '') + '>' + icon(ic) + '<span>' + esc(q ? q.name : name) + '</span></button>';
  p.className = 'home';
  p.innerHTML = '<div class="go"><button class="whereto" data-do="where" aria-label="' + esc(L('Where to? Search for a destination')) + '">' + icon('search') + '<span>' + esc(L('Where to?')) + '</span></button>' +
    '<div class="short' + (others.length ? '' : ' even') + '">' + [b(h, L('Home'), 'house', 'house'), b(w, L('Work'), 'work', 'work'), ...others.map(q => b(q, q.name, PATHS[q.icon] ? q.icon : 'star')), b(null, L('Add'), 'plus', 'any')].join('') + '</div>' +
    '<button class="reach first" data-do="reach">' + icon('reach') + '<span>' + esc(L('See where I can go')) + '</span>' + icon('next') + '</button></div>' +
    '<div class="mine">' + tabs() + scale() + '</div>' +
    (installer && !wide() && innerHeight >= 700 && keep.get('iam-noinstall') !== '1' ? '<div class="install"><img src="icon-192.png' + (V && '?v=' + V) + '" alt="" width="38" height="38"><b>' + esc(L('Put the map on your home screen')) + '</b><button class="btn s main" data-do="install">' + esc(L('Install')) + '</button><button class="x" data-do="noInstall" aria-label="' + esc(L('Close')) + '">' + icon('x') + '</button></div>' : '');
};
/** The round sign beside the name: the app's icon, a pin on a slope. */
const mark = () => '<img class="mark" src="icon.png' + (V && '?v=' + V) + '" alt="" width="38" height="38">';
/** What the map's colors mean: from level to the person's own limit, then what is over it. */
function scale() {
  const W = 340, H = 42, FOOT = 38, x1 = W * .84 - 3, y = x => FOOT - 4 - 21 * (x / W) ** 1.7;                 // a gentle slope in the map's colors, with the person's chair on it
  const way = (a, b) => 'M' + Array.from({ length: 31 }, (_, i) => { const x = a + (b - a) * i / 30; return x.toFixed(1) + ' ' + y(x).toFixed(1); }).join('L');
  const ramp = new RAMP.Ramp(S.up / 100), stops = Array.from({ length: 11 }, (_, i) => '<stop offset="' + i * 10 + '%" stop-color="' + ramp.color(i / 10 * S.up / 100) + '"/>').join('');
  const at = W * .4, lean = Math.atan2(y(at + 2) - y(at - 2), 4) * 180 / Math.PI;
  const hill = '<svg class="hill" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><defs><linearGradient id="hill-c" gradientUnits="userSpaceOnUse" x1="0" x2="' + x1 + '" y1="0" y2="0">' + stops + '</linearGradient><linearGradient id="hill-s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1f4a78" stop-opacity=".1"/><stop offset="1" stop-color="#1f4a78" stop-opacity=".02"/></linearGradient></defs>' +
    '<path d="' + way(0, W) + 'L' + W + ' ' + FOOT + 'L0 ' + FOOT + 'Z" fill="url(#hill-s)"/><path d="' + way(3, x1) + '" fill="none" stroke="url(#hill-c)" stroke-width="6" stroke-linecap="round"/><path d="' + way(x1 + 6, W) + '" fill="none" stroke="' + RAMP.OVER + '" stroke-width="6" stroke-dasharray="7 4"/>' +
    '<g transform="translate(' + at + ' ' + (y(at) - 2.6).toFixed(1) + ') rotate(' + lean.toFixed(1) + ')">' + chair(S.chair === 'power').replace('<svg ', '<svg x="-15.5" y="-29.4" width="31" height="30" ') + '</g></svg>';
  return '<div class="scale"><div class="grow">' + hill + '<div class="ends2" aria-hidden="true"><span>' + esc(L('Level')) + '</span><span>' + esc(LF('max %@', '\u2191' + limit(S.up) + ' \u2193' + limit(S.down))) + '</span></div><p class="sr">' + esc(LF('Limits: %@ uphill, %@ downhill', limit(S.up), limit(S.down))) + '</p></div></div>';
}

/* ---------- where to? ---------- */
const KIND = { bank: 'Bank', center: 'Shopping center', food: 'Food and drink', health: 'Health', other: 'Place', park: 'Park', school: 'School', shop: 'Shop or service', area: 'Area', street: 'Street', city: 'City', corner: 'Intersection', station: 'Train or bus station', stop: 'Bus stop', restroom: 'Restroom', access: 'Restroom, wheelchair accessible', parking: 'Parking', water: 'Place' };
const WHEEL = ['', 'Wheelchair accessible', 'Partly wheelchair accessible', 'Not wheelchair accessible'];       // as recorded in OpenStreetMap
const wheels = h => (h.note ? ' · ' + noteOf(h.note) : '') + (h.wheel ? ' · ' + L(WHEEL[h.wheel]) : '');
/* what else is known: the buses at a stop as they are, the spaces of a lot in words */
const noteOf = t => { const m = /^(\d+) spaces?$/.exec(t); return m ? m[1] === '1' ? L('1 space') : LF('%@ spaces', m[1]) : t; };
const describe = h => (h.meters === undefined || h.meters === null ? '' : distance(h.meters) + ' · ') + (h.kind === 'address' ? LF('Address, %@', h.area) : L(h.trail ? 'Path' : KIND[h.kind] || 'Place') + (h.area ? ', ' + h.area : '') + wheels(h));
const item = (d, v, ic, title, more, cls) => '<button class="item" data-do="' + d + '" data-v="' + esc(v) + '">' + (ic ? '<span class="disc' + (cls ? ' ' + cls : '') + '">' + ic + '</span>' : '') + '<span class="grow"><b>' + esc(title) + '</b>' + (more ? '<small' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(more) + '</small>' : '') + '</span></button>';
const savedIcon = p => solid(FILLED[p.icon] ? p.icon : 'star');
/** Beside each end of a trip: the next click on the map sets this one. Filled while it is this end's turn. */
const mapButton = (d, v, what, on) => '<button class="onmap' + (on ? ' on' : '') + '" data-do="' + d + '" data-v="' + v + '"' + (on === undefined ? '' : ' aria-pressed="' + on + '"') + ' aria-label="' + esc(L(what) + ': ' + L('Choose on the map')) + '">' + icon('tap') + esc(L('Map')) + '</button>';
VIEWS.where = p => {
  const w = S.where, typing = typingWhere();
  p.className = 'where' + (typing && (!wide() || (w.editing ? w.startText : w.text)) ? ' open' : '');
  if (!$('w-ends') || p.dataset.lang !== LANG) {
    p.dataset.lang = LANG;
    p.innerHTML = '<div class="stack" style="flex:1;min-height:0"><div class="head"><h2>' + esc(L('Where to?')) + '</h2><button class="x big" data-do="closeWhere" aria-label="' + esc(L('Close')) + '">' + icon('x') + '</button></div><div class="ends" id="w-ends"></div><div class="small quiet" id="w-note" role="status"></div><div id="w-more" class="stack" style="flex:1;min-height:0"></div></div>';
  }
  const ends = $('w-ends'), mode = w.editing ? 'start' : 'end';
  if (ends.dataset.mode !== mode) {
    ends.dataset.mode = mode;
    ends.innerHTML = '<label class="end"' + (w.editing ? '' : ' data-do="editStart"') + '><span class="dot"></span><span class="grow"><small>' + esc(L('Start')) + '</small>' + (w.editing ? '<input id="w-start" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(L('Address or place')) + '">' : '<b id="w-from"></b>') + '</span><span id="w-smap"></span></label>' +
      '<label class="end"><span class="dot b"></span><span class="grow"><small>' + esc(L('Destination')) + '</small><input id="w-end" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(L('Address or place')) + '"></span><button class="clear" data-do="clearEnd" id="w-clear" aria-label="' + esc(L('Clear the search')) + '">' + icon('x') + '</button><span id="w-emap"></span></label>';
    $('w-end').value = w.text;
  }
  // whose turn it is on the map: the start's once its button is pressed, otherwise the destination's
  const first = !!(w.editing || w.startOnMap), low = wide() || !typing, link = (d, t) => '<button class="link" data-do="' + d + '">' + esc(L(t)) + '</button>';
  $('w-smap').innerHTML = w.editing ? link('keepStart', 'Cancel') : low ? mapButton('startOnMap', '', 'Start', first) : link('editStart', 'Change');
  $('w-emap').innerHTML = low && !(w.text && !w.editing) ? mapButton('endOnMap', '', 'Destination', !first) : '';
  if (!w.editing) { const b = $('w-from'); b.textContent = w.start ? w.start.name : L(blocked ? 'Choose a start' : 'My location'); b.className = !w.start && blocked ? 'quiet' : ''; }
  $('w-clear').hidden = !w.text || w.editing;
  const tip = wide() ? (w.editing || w.startOnMap ? 'Click the map to set the start.' : 'Click the map to set the destination.') : typing ? '' : w.startOnMap ? 'Tap the map to choose a start.' : 'Tap the map to choose a destination.';
  $('w-note').className = w.message ? 'small quiet' : 'tip now'; $('w-note').innerHTML = w.message ? esc(w.message) : tip ? icon('tap') + '<span>' + esc(L(tip)) + '</span>' : ''; $('w-note').hidden = !w.message && !tip;
  const more = $('w-more');
  if (!typing) {
    const h = savedAs('house'), k = savedAs('work');
    more.innerHTML = '<div class="chips"><button data-do="chip" data-v="house">' + icon('house') + esc(h ? h.name : L('Home')) + '</button><button data-do="chip" data-v="work">' + icon('work') + esc(k ? k.name : L('Work')) + '</button></div>' +
      (wide() || blocked ? '<button class="link" data-do="example" style="justify-content:center">' + esc(L('Try an example route')) + '</button>' : '');
  } else {
    const q = (w.editing ? w.startText : w.text).trim().toLowerCase(), kept = S.saved.filter(s => !q || s.name.toLowerCase().includes(q));
    more.innerHTML = '<div class="list" id="w-list">' + (w.editing ? item('startHere', '', solid('here'), L('My location')) : '') + (q ? '' : item(w.editing ? 'startOnMap' : 'lower', '', icon('tap'), L('Choose on the map'))) + (kept.length ? '<h3>' + esc(L('Saved')) + '</h3>' + kept.map(s => item('pickSaved', S.saved.indexOf(s), savedIcon(s), s.name)).join('') : '') +
      (w.hits && w.hits.length ? '<h3>' + esc(L('On this map')) + '</h3>' + w.hits.map((h, i) => item('pickHit', i, '', h.title, describe(h))).join('') : q && w.hits ? '<p class="note">' + esc(L('Nothing found on this map. Try an address, a street or the name of a place.')) + '</p>' : q ? '<p class="note row"><span class="spin"></span>' + esc(L('Looking around...')) + '</p>' : '') + '</div>';
  }
};
/** Fetches the data around the start while the destination is being chosen, so the route comes quickly. */
async function warm() {
  let p = fix; const c = M.middle();
  if (!p && !blocked) try { if ((await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') p = await locate(); } catch (e) { p = null; }
  if (p && !await covered(p).catch(() => false)) p = null;
  if (!p && M.map.getZoom() > 12.5) p = { lat: c.lat, lon: c.lng };
  if (p) finder.ask('warm', { lat: p.lat, lon: p.lon }).catch(() => {});
}
/** On a phone the panel stays low, with the map above it, until a field is being typed in. */
const typingWhere = () => { const w = S.where; return !!(w && (w.editing || w.text || w.typing && !wide())); };
let looking = 0;
async function look(text, near) {
  const w = S.where, n = ++looking;
  if (!text.trim()) { w.hits = []; draw(); return; }
  const slow = setTimeout(() => { if (n === looking) { w.hits = null; draw(); } }, 250);
  const c = M.middle(), spot = near || (fix && Math.abs(fix.lat - 33.7) < .6 ? fix : { lat: c.lat, lon: c.lng });
  try { const hits = await finder.ask('search', { text, near: { lat: spot.lat, lon: spot.lon }, limit: 25 }); if (n !== looking || S.where !== w) return; w.hits = hits; draw(); } catch (e) { if (n === looking) toast(L('The map data could not be loaded. Check your connection and try again.')); } finally { clearTimeout(slow); }
}
document.addEventListener('input', e => {
  const t = e.target, w = S.where;
  if (t.id === 'w-end') { w.text = t.value; look(t.value, w.start); } else if (t.id === 'w-start') { w.startText = t.value; look(t.value); }
  else if (t.dataset.limit) { slide(t); } else if (t.id === 'p-q') pickerLook(t.value); else if (t.id === 'a-q') areaList(t.value);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.target.id === 'w-end' || e.target.id === 'w-start' || e.target.id === 'p-q')) { const f = (e.target.id === 'p-q' ? $('sheet') : $('panel')).querySelector('.list .item[data-do^=pick]'); e.preventDefault(); if (f) f.click(); }
  else if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!$('menu').hidden) $('menu').hidden = true; else goBack(); }
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.getAttribute('role') === 'radio') { const all_ = [...e.target.parentElement.children], i = (all_.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : all_.length - 1)) % all_.length; e.preventDefault(); all_[i].focus(); }
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.id === 'graph' && S.route && S.route.r) { e.preventDefault(); scrub(Math.max(0, Math.min(S.route.r.at.length - 1, (S.route.scrub === null ? 0 : S.route.scrub) + (e.key === 'ArrowRight' ? 3 : -3)))); }
});
document.addEventListener('focusin', e => {
  const w = S.where; if (e.target.id !== 'w-end' || !w) return;
  if (w.editing || w.startOnMap && !blocked) DO.keepStart();
  if (!w.typing) { w.typing = true; if (!wide()) draw(); }
});

/* ---------- the route ---------- */
const newRoute = o => Object.assign({ from: null, to: null, extra: 0, other: null, busy: false, locating: false, status: '', problem: '', apart: 0, long: '', r: null, editing: false, pick: null, scrub: null, playing: false, only: false, tall: false }, o);
const endLine = (name, b) => '<div class="line"><span class="dot' + (b ? ' b' : '') + '"></span><span>' + esc(name) + '</span></div>';
/** Pushed by hand, or by a motor that keeps its speed uphill? With limits of their own: a motor from 10% uphill on. */
const byHand = () => S.chair === 'manual' || S.chair === 'custom' && S.up <= 10;
/** How long a route takes from `from` meters on: 1 m/s (2.2 mph), and by hand 8% slower for every percent uphill and 7.2% for every percent downhill, never under 0.3 m/s.
    Measured: 1.01 m/s on a level floor, 0.37 up an 8% ramp (Cowan 2009); of 0.67 on level ground 0.41 up and 0.45 down at 5%, 0.22 up and 0.26 down at 8.3% (PLOS One 2025). The same in RouteResult.seconds. */
function minutes(r, from = 0) {
  let t = 0; const hand = byHand();
  for (let k = 1; k < r.at.length; k++) { const len = r.at[k] - Math.max(from, r.at[k - 1]); if (len > 0) t += len / (hand ? Math.max(.3, 1 - (r.slope[k] > 0 ? 8 : -7.2) * r.slope[k]) : 1); }
  return Math.max(1, Math.round(t / 60));
}
/** "about 45 min", from two hours on in half hours: "about 2.5 hr". */
const hours = m => String(Math.round(m / 30) / 2), howLong = m => m < 120 ? LF('about %ld min', m) : LF('about %@ hr', hours(m));
VIEWS.pick = p => {
  p.className = 'card';
  p.innerHTML = '<div class="row" style="gap:12px"><span style="color:var(--navy)">' + icon('tap') + '</span><b class="grow" style="font-weight:600">' + esc(L(S.route.pick === 'from' ? 'Tap the map to choose a start.' : 'Tap the map to choose a destination.')) + '</b><button class="link" data-do="cancelPick">' + esc(L('Cancel')) + '</button></div>';
};
VIEWS.route = p => {
  const R = S.route, r = R.r, bad = refusal(R), inputs = R.editing || !!bad || (!r && !R.busy), from = R.from ? R.from.name : R.locating ? L('My location') : null;
  p.className = R.only ? '' : 'scrolls' + (inputs && r ? ' more' : '');
  if (R.only && r) { p.innerHTML = graphHTML(r, true); graph(); return; }
  let h = '<div class="route"><div class="head" style="gap:4px">' + (r && !inputs ? '<div class="far grow">' + esc(distance(r.meters)) + ' <span>· ' + esc(howLong(minutes(r))) + '</span></div>' : '<h2>' + esc(L('Route')) + '</h2>');
  if (r && !inputs) h += '<button data-do="share" aria-label="' + esc(L('Share this route')) + '" title="' + esc(L('Share this route')) + '" style="width:44px;height:44px;display:grid;place-items:center;color:var(--navy)">' + icon('share') + '</button>';
  if (R.to && R.to.name !== L('My location') && !savedAt(R.to)) h += '<button data-do="saveTo" aria-label="' + esc(L('Save the destination')) + '" style="width:44px;height:44px;display:grid;place-items:center;color:var(--navy)">' + icon('star') + '</button>';
  if (r && R.editing) h += '<button class="link" data-do="fold" style="padding:0 6px">' + esc(L('Done')) + '</button>';
  h += '<button class="x" data-do="closeRoute" aria-label="' + esc(L('Close route')) + '">' + icon('x') + '</button></div>';
  if (!inputs && from && R.to) h += '<div class="row"><div class="grow" style="display:grid;gap:4px" aria-label="' + esc(LF('%@ to %@', from, R.to.name)) + '">' + endLine(from) + endLine(R.to.name, true) + '</div><button class="link" data-do="editRoute">' + esc(L('Change')) + '</button></div>';
  if (r && !inputs) h += nearChips(R);
  if (inputs) {
    const end = (k, name, what, none) => '<div class="end"><button data-do="pickEnd" data-v="' + k + '"><span class="dot' + (k === 'to' ? ' b' : '') + '"></span><span class="grow"><small>' + esc(L(what)) + '</small><b' + (name ? '' : ' class="quiet"') + '>' + esc(name || L(none)) + '</b></span></button>' + mapButton('pickOnMap', k, what) + '</div>';
    h += '<div class="setup"><div class="ends">' + end('from', from, 'Start', 'Choose a start') + end('to', R.to && R.to.name, 'Destination', 'Choose a destination') + '</div><button class="x" data-do="swap" aria-label="' + esc(L('Swap start and destination')) + '">' + icon('swap') + '</button></div>' + (bad ? whyBox(bad) : '');
    if (R.editing || !bad) h += tabs() +
      (S.chair === 'custom' ? sliders() : '<p class="small quiet">' + esc(LF('Limits: %@ uphill, %@ downhill', limit(S.up), limit(S.down))) + '</p>') +
      '<label class="switch"><span>' + esc(L('Avoid streets without a known sidewalk')) + '</span><input type="checkbox" role="switch" id="avoid"' + (S.avoid ? ' checked' : '') + '></label>' + (bad ? '' : '<hr>');
  }
  if (R.busy) h += '<div class="row" style="min-height:44px" role="status"><span class="spin"></span>' + esc(R.status) + '</div>';
  else if (bad) ;                                 // the box above says it all
  else if (r) {
    if (inputs) h += '<p style="font-size:15px"><b>' + esc(distance(r.meters)) + '</b> <span class="quiet">· ' + esc(howLong(minutes(r))) + '</span></p>';
    h += numbers(r) + heed(r) + '<div class="pair three"><button class="btn wide" data-do="steps">' + icon('list') + esc(L('Steps')) + '</button>' + playButton('wide') + '<button class="btn main wide" data-do="startNav">' + solid('go') + esc(L('action.start')) + '</button></div>';
    if (r.kind !== 'within') h += '<p class="small warn" role="status">' + esc(R.status) + '</p>';
    h += wayBack(r) + otherWay(R) + graphHTML(r) + summary(r) + '<p class="tiny quiet row" style="align-items:flex-start;gap:7px">' + icon('info') + '<span>' + esc(L('Slopes are estimated from USGS lidar, not measured on the ground. Real slopes can differ, so check before you go.')) + '</span></p>';
  } else {
    h += '<p class="small quiet" role="status">' + esc(R.status) + '</p>';
    if (!R.from && !R.to) h += '<button class="link" data-do="example">' + esc(L('Try an example route')) + '</button>';
  }
  p.innerHTML = h + '</div>';
  if (r && !R.busy && !bad) graph();
};
/** Why there is no route to show, and the buttons that help: {title, text, go: [[what to do, its value, words], ...]}; null when there is one. */
function refusal(R) {
  const p = R.problem, at = R.apart ? distance(R.apart) : '', other = k => ['pickEnd', k, k === 'from' ? 'Change the start' : 'Change destination'];
  if (R.busy || !R.from || !R.to) return null;
  if (R.r) return R.r.kind !== 'gentlest' ? null : { title: 'No route within your limits', text: LF('The gentlest way is %@ long. %@ of it is too steep, up to %@.', distance(R.r.meters), far(R.r.steepMeters), percent(R.r.steepest)), go: R.editing && S.chair === 'custom' ? [] : [['tune', '', 'Change my limits']] };
  switch (p) {
    case 'long': return { title: 'A long trip', text: LF('It is %@ in a straight line. Check your battery and the way back before you go.', at), go: [other('to'), ['goAnyway', '', 'Go anyway']] };
    case 'far': return { title: 'Too far for one route', text: LF('It is %@ in a straight line. This map plans up to %@.', at, LF('%@ mi', 20)), go: [other('to')] };
    case 'startOutside': return { title: 'Outside this map', text: L('The start is not in the area this map covers in Orange County, California.'), go: [other('from')] };
    case 'endOutside': case 'outside': return { title: 'Outside this map', text: L('The destination is not in the area this map covers in Orange County, California.'), go: [other('to')] };
    case 'startNoPath': return { title: 'No sidewalk near the start', text: L('There is no mapped path within a quarter mile of it.'), go: [other('from')] };
    case 'endNoPath': return { title: 'No sidewalk near the destination', text: L('There is no mapped path within a quarter mile of it.'), go: [other('to')] };
    case 'same': return { title: 'Start and destination are the same', text: '', go: [other('to')] };
    case 'street': return { title: 'No way on known sidewalks', text: L('Every way there uses a street without a known sidewalk.'), go: [['allowStreets', '', 'Allow those streets']] };
    case 'none': return { title: 'No path connects these places', text: L('The sidewalks on this map do not meet between them.'), go: [other('to')] };
    case 'failed': return { title: 'The map could not be loaded', text: L('Check your connection and try again.'), go: [['again', '', 'Try again']] };
  }
  return null;
}
const whyBox = w => '<div class="why" role="alert">' + icon('warn') + '<div class="grow"><b>' + esc(L(w.title)) + '</b>' + (w.text ? '<p>' + esc(w.text) + '</p>' : '') + '</div>' + (w.go.length ? '<div class="go2">' + w.go.map(([what, v, words], i) => '<button class="btn' + (i < w.go.length - 1 ? '' : ' main') + '" data-do="' + what + '" data-v="' + v + '">' + esc(L(words)) + '</button>').join('') + '</div>' : '') + '</div>';
/** Beside the destination: a restroom, accessible parking, buses, and how far each is to roll. */
const NEAR = { restroom: ['restroom', 'Restroom'], access: ['restroom', 'Restroom, wheelchair accessible'], parking: ['parking', 'Accessible parking'], stop: ['bus'] };
const busesOf = p => p.buses.slice(0, 4).join(', ') + (p.buses.length > 4 ? ' +' + (p.buses.length - 4) : '');
const nearSays = p => p.kind === 'stop' ? LF('Bus %@', busesOf(p)) : L(NEAR[p.kind][1]) + (p.kind === 'parking' && p.note ? ', ' + noteOf(p.note) : '');
const nearChips = R => !R.near || !R.near.length ? '' : '<div class="near" role="group" aria-label="' + esc(L('Near the destination')) + '">' + R.near.map((p, i) => '<button class="btn s" data-do="nearHit" data-v="' + i + '" aria-pressed="' + (M.signed === p) + '" title="' + esc(LF('%@, %@ from the destination', nearSays(p), distance(p.meters))) + '">' + icon(NEAR[p.kind][0]) + '<span class="sr">' + esc(p.kind === 'stop' ? LF('Bus %@', '').trim() : nearSays(p)) + ' </span>' + (p.kind === 'stop' ? '<span>' + esc(busesOf(p)) + '</span> <small aria-hidden="true">·</small> ' : '') + '<small>' + esc(distance(p.meters)) + '</small></button>').join('') + '</div>';
const wayRow = (go, title, text, warn) => '<button class="reach way' + (warn ? ' warn' : '') + '" data-do="' + go + '"><span>' + esc(title) + (text ? '<small>' + esc(text) + '</small>' : '') + '</span><em>' + esc(L('Show')) + '</em></button>';
/** What is over the limits on the same way back: a slope that is fine to go down can be too steep to come back up. */
const backOver = r => r.down > S.up / 100 + 1e-6 ? ['Going back the same way is over your limit, up to %@ uphill.', r.down] : r.up > S.down / 100 + 1e-6 ? ['Going back the same way is over your limit, up to %@ downhill.', r.up] : null;
function wayBack(r) {
  const over = r.back && backOver(r);
  return over ? wayRow('swap', r.back.fine ? LF('Another way back: %@', distance(r.back.meters)) : L('No way back stays within your limits'), LF(over[0], percent(over[1])), !r.back.fine) : '';
}
/** The other way there: a much shorter one that is a little over the limits, or back to the gentler one. */
function otherWay(R) {
  if (!R.other) return '';
  const r = R.other.r, short = r.kind === 'shorter', text = short && r.steepMeters ? LF('%@ of it is over your limits, up to %@.', far(r.steepMeters), percent(r.steepest)) : short || r.kind === 'within' ? withinText(r) : '';
  return wayRow('otherWay', LF(short ? 'Shorter way: %@' : 'Gentler way: %@', distance(r.meters)), text);
}
const far = m => distance(Math.max(m, 3.1));            // never "0 ft"
const withinText = r => L(r.blank >= 3 ? 'Every stretch whose slope is known stays within your limits.' : 'Every stretch stays within your limits.');
const statusOf = r => r.kind === 'within' ? withinText(r) : r.kind === 'nearby' ? L('No route stays within your limits right at these spots. This one starts or ends a short way off; the dashed part is steeper.')
  : r.kind === 'shorter' ? (r.steepMeters ? LF('This way is shorter, but %@ of it is over your limits, up to %@.', far(r.steepMeters), percent(r.steepest)) : L('This way is shorter and steeper, but every stretch stays within your limits.'))
  : LF('No route stays within your limits. This one comes closest: %@ of it is steeper, up to %@.', far(r.steepMeters), percent(r.steepest));
const sliders = () => [['up', 'Uphill'], ['down', 'Downhill']].map(([k, name]) => '<label class="slide"><span>' + esc(L(name)) + '</span><input type="range" min="4" max="15" step=".5" data-limit="' + k + '" value="' + S[k] + '" style="--at:' + ((S[k] - 4) / 11 * 100) + '%"><output>' + S[k].toFixed(1) + '%</output></label>').join('');
function curbText(c) {
  const parts = [[c.ramps, '%ld with curb ramps'], [c.raised, '%ld with a raised curb'], [c.rolled, '%ld with a rolled curb'], [c.likely, '%ld with ramps likely'], [c.unknown, '%ld not recorded']].filter(x => x[0]).map(x => LF(x[1], x[0]));
  return parts.length ? LF('Curbs: %@', parts.join(', ')) : '';
}
/** The numbers that decide whether to go: high in the panel, so they never slide below its edge. */
function numbers(r) {
  const stat = (v, k) => '<div><b>' + esc(v) + '</b><span>' + esc(L(k)) + '</span></div>';
  return '<div class="stats">' + stat(percent(r.up), 'Steepest up') + stat(percent(r.down), 'Steepest down') + stat(LF('%ld ft', Math.round(r.climb * 3.28084)), 'Total climb') + stat(r.crossings, 'Crossings') + '</div>';
}
const GATE_SAYS = { 2: 'passes a private gate that may be locked', 3: 'passes a gate that may be closed', 4: 'changes level: elevator likely, not confirmed' };
/** What can stop a person on the way altogether stands over the buttons, not under the graph. */
function heed(r) {
  const row = t => '<p class="heed">' + icon('warn') + '<span>' + esc(t) + '</span></p>'; let h = '';
  if (r.lifts) h += row(r.lifts === 1 ? L('Changes level at one place. An elevator is likely there, not confirmed.') : LF('Changes level at %ld places. Elevators are likely there, not confirmed.', r.lifts));
  if (r.locked) h += row(r.locked === 1 ? L('Goes through a gate marked private. It may be locked.') : LF('Goes through %ld gates marked private. They may be locked.', r.locked));
  return h;
}
function summary(r) {
  const from = r.fromPoints + r.fromModel, model = from > 0 ? Math.round(100 * r.fromModel / from) : 0, line = (t, warn) => '<p class="small ' + (warn ? 'warn' : 'quiet') + '" style="font-size:13.5px">' + esc(t) + '</p>', curbs = curbText(r.curbs);
  let h = '';
  if (curbs) h += line(curbs, r.curbs.raised > 0);
  for (const e of r.ends || []) if (e.meters > 100) h += line(LF(e.start ? 'No path is mapped for the first %@ from %@.' : 'No path is mapped for the last %@ to %@.', distance(e.meters), e.name), true);
  if (r.trail >= 3) h += line(LF('%@ of this route is on an unpaved path or trail. It may be hard or impossible to roll on.', distance(r.trail)), true);
  if (r.golf >= 3) h += line(LF('%@ of this route is on a golf cart path. It may not be open to the public.', distance(r.golf)), true);
  if (r.gates) h += line(r.gates === 1 ? L('Goes through a gate. It may be closed.') : LF('Goes through %ld gates. They may be closed.', r.gates), true);
  if (r.noWalk > 15) h += line(LF('%@ of this route runs along streets where no sidewalk was seen. You may have to share the road with cars.', distance(r.noWalk)), true);
  if (r.beside > 40) h += line(LF('%@ of this route is on a street with a sidewalk beside it. The sidewalk is over your limits there or has a gap on the map, so look at it first.', distance(r.beside)), true);
  if (r.bare) h += line(r.bare === 1 ? L('Crosses a wide street where the map has no signal, stop sign or crosswalk. Cars may not stop there.') : LF('Crosses wide streets %ld times where the map has no signal, stop sign or crosswalk. Cars may not stop there.', r.bare), true);
  if (r.blank >= 3) h += line(LF('The slope of %@ of this route is not known. Those streets are newer than the lidar surveys, so look at them first.', distance(r.blank)), true);
  if (r.found > 100) h += line(LF('%@ of this route follows sidewalks found in lidar surveys and air photos. They are likely there, but nobody has confirmed them yet.', distance(r.found)));
  if (r.unsure > 100) h += line(LF('For %@ of this route it is not known whether the street has a sidewalk.', distance(r.unsure)));
  if (r.steepSpots === 1) h += line(LF(r.steepestSpotUp ? 'Passes a short steep spot over your limit (%@ uphill across about 10 ft). It may be a curb ramp or a driveway dip. Check it in person.' : 'Passes a short steep spot over your limit (%@ downhill across about 10 ft). It may be a curb ramp or a driveway dip. Check it in person.', percent(r.steepestSpot)), true);
  else if (r.steepSpots) h += line(LF('Passes %ld short steep spots over your limit (up to %@ across about 10 ft). They may be curb ramps or driveway dips. Check them in person.', r.steepSpots, percent(r.steepestSpot)), true);
  if (r.unmarked) h += line(r.unmarked === 1 ? L('Crosses once where OpenStreetMap has no crossing mapped. It was added where the sidewalks meet at an intersection, so check that you can cross there.') : LF('Crosses %ld times where OpenStreetMap has no crossing mapped. These were added where the sidewalks meet at an intersection, so check that you can cross there.', r.unmarked), true);
  if (model >= 1) h += line(LF('Slopes on this route: %ld%% from lidar points, %ld%% from the 1 m elevation model, which is less detailed.', 100 - model, model));
  return h;
}
/** A trip as a link: start, destination and limits stand behind the #, which browsers never send to a server. */
const named = p => p.name && p.name !== L('My location');
function tripLink(R) {
  const q = [['from', R.from], ['to', R.to]].flatMap(([k, p]) => [k + '=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5), ...(named(p) ? [k + '-name=' + encodeURIComponent(p.name).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())] : [])]);
  return FULL + '#' + [...q, 'limits=' + S.up + ',' + S.down, ...(S.avoid ? ['avoid=1'] : []), ...(R.extra ? ['more=' + R.extra] : [])].join('&');
}
/** Where a person is now, as a link: the spot, when it was taken (seconds since 1970) and, when it is rough, how many meters it may be off. */
const spotLink = p => FULL + '#here=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5) + '&when=' + Math.round(p.t / 1000) + (p.accuracy > 30 ? '&within=' + Math.round(p.accuracy) : '');
/** 10:32 AM, and the day as well when it was not today. */
const clock = t => { const d = new Date(t), day = d.toDateString() === new Date().toDateString() ? {} : { month: 'short', day: 'numeric' }; return d.toLocaleString({ en: 'en-US', es: 'es-US', vi: 'vi-VN', ko: 'ko-KR', 'zh-Hans': 'zh-CN' }[LANG], { ...day, hour: 'numeric', minute: '2-digit' }); };
const sentTrip = () => /[#&](to|here)=-?\d/.test(location.hash);
const forgetSent = () => { if (sentTrip()) history.replaceState(history.state, '', location.pathname + location.search); };
/** Opens the trip of a link, with the limits it was planned with. */
function openSent() {
  const q = new URLSearchParams(location.hash.slice(1)), nums = k => { const v = (q.get(k) || '').split(',').map(Number); return v.length === 2 && v.every(n => Number.isFinite(n)) ? v : null; };
  const end = (k, none) => { const v = nums(k); return v && v[0] > 32 && v[0] < 35 && v[1] > -120 && v[1] < -116 && { name: (q.get(k + '-name') || '').trim().slice(0, 90) || L(none), lat: v[0], lon: v[1] }; }, from = end('from', 'Start'), to = end('to', 'Destination'), limits = nums('limits'), more = +q.get('more');
  if (!to) { const at = end('here', 'Point on the map'); if (at) openSpot(at, +q.get('when'), +q.get('within')); return; }
  const back = location.hash; forgetSent();                              // the page below stays the plain map: the back button closes the route
  if (limits && limits.every(n => n >= 4 && n <= 15)) {
    [S.up, S.down] = limits; S.chair = (CHAIRS.find(([k]) => LIMITS[k] && LIMITS[k][0] === S.up && LIMITS[k][1] === S.down) || ['custom'])[0]; limitsChanged();
  }
  S.avoid = q.get('avoid') === '1'; if (S.nav) nav.stop(); S.reach = null; M.showReach(null); M.showPerson(null);
  if (from && more >= 1 && more <= 4) { S.where = S.card = null; S.route = newRoute({ from, to, extra: more }); find({ same: true }); } else plan(from || null, to);
  if (!EMBED) history.replaceState(history.state, '', back);
  toast(L('A route someone sent you.') + ' ' + LF('Limits: %@ uphill, %@ downhill', limit(S.up), limit(S.down)));
}
/** The spot someone sent: a card with when they were there, nothing else of theirs. */
function openSpot(at, when, within) {
  const back = location.hash, t = when * 1000, known = t > 1.7e12 && t < Date.now() + 6e5; forgetSent();
  if (S.nav) nav.stop(); S.where = S.route = S.reach = null; M.showRoute(null); M.showEnds(); M.showReach(null); M.showPerson(null);
  const c = S.card = { what: 'here', lat: at.lat, lon: at.lon, when: known ? t : 0, within: within > 30 && within < 20000 ? within : 0, near: '' };
  M.showMark(c, c.when ? clock(c.when) : ''); draw(); M.go(c.lon, c.lat, { zoom: c.within > 300 ? 14 : 16.4 });
  if (!EMBED) history.replaceState(history.state, '', back);
  finder.ask('address', { lat: c.lat, lon: c.lon }).then(a => { if (a && S.card === c) { c.near = a; draw(); } }, () => {});
}
let asked = 0;
/** From the start and the destination to the mapped path nearest to them, when that is more than 25 m away: [{name, line, meters}, ...]. */
function offMap(r, from, to) {
  const spots = [r.line, ...r.gaps].flatMap(l => l.length ? [l[0], l[l.length - 1]] : []).map(([lon, lat]) => ({ lat, lon }));
  return [from, to].map((p, i) => { const near = spots.reduce((a, b) => metersApart(p, b) < metersApart(p, a) ? b : a); return { name: p.name, start: i === 0, meters: metersApart(p, near), line: [[p.lon, p.lat], [near.lon, near.lat]] }; }).filter(e => e.meters > 25);
}
/** A long trip is asked about once: the yes holds while one of its ends stays. */
const spotOf = p => p.lat + ',' + p.lon;
async function find(o) {
  const R = S.route; if (!R) return;
  const n = ++asked;
  R.other = R.near = null; if (S.card === null) M.showMark(null); if (!(o && o.same)) R.extra = 0;                       // a new trip starts within the limits again
  M.showEnds(R.from, R.to);
  stopPlay(); R.scrub = null; R.only = false; M.showDot(null);
  if (!R.from || !R.to) {
    R.r = null; R.busy = R.locating; R.status = R.locating ? L('Finding your location...') : L((R.pick || (R.from ? 'to' : 'from')) === 'from' ? 'Tap the map or search to choose a start.' : 'Tap the map or search to choose a destination.');
    M.showRoute(null); draw(); return;
  }
  R.busy = true; R.problem = ''; R.status = L('Finding a route...'); draw();
  const trip = { from: R.from, to: R.to, up: S.up, down: S.down, avoidStreets: S.avoid, anyway: [R.from, R.to].some(p => spotOf(p) === R.long) || !!S.nav }, still = () => n === asked && S.route === R;
  const dressed = r => { r.ends = offMap(r, trip.from, trip.to); r.words = stepWords(r, trip.to.name); return r; };
  let got_;
  try { got_ = await finder.ask('route', { ...trip, extra: R.extra }); } catch (e) { got_ = { failed: true }; }
  if (!still()) return;
  const r = got_.route || null;
  if (S.nav && (!r || r.kind === 'gentlest')) {                            // no way within the limits from here: the old route stays
    const why = refusal({ ...R, r, busy: false, problem: got_.failed ? 'failed' : got_.problem === 'none' && trip.avoidStreets ? 'street' : got_.problem || 'none' });
    R.busy = false; if (S.nav.was) R.from = S.nav.was; S.nav.was = null; M.showEnds(R.from, R.to);
    nav.refuse(L(why.title) + (r ? (LANG === 'zh-Hans' ? '。' : '. ') + why.text : '')); return;
  }
  R.busy = false; R.r = r;
  if (r) { dressed(r); R.editing = R.editing && !!(o && o.stay); R.status = statusOf(r); }          // folded again, unless a slider is being moved
  else { R.problem = got_.failed ? 'failed' : got_.problem === 'none' && trip.avoidStreets ? 'street' : got_.problem || 'none'; R.apart = got_.apart || 0; R.status = ''; }
  M.showRoute(r, S.up, S.down);
  draw();
  if (S.nav && r) nav.replace(r); else if (r) M.fitRoute(); else if (R.from && R.to) M.fit([Math.min(R.from.lon, R.to.lon), Math.min(R.from.lat, R.to.lat), Math.max(R.from.lon, R.to.lon), Math.max(R.from.lat, R.to.lat)], { more: 60, maxZoom: 15 });
  if (!r || S.nav || r.kind === 'gentlest') return;
  const mine = () => still() && !S.nav, more = () => { if (!R.playing) draw(); };
  if (!R.near) finder.ask('nearby', { lat: trip.to.lat, lon: trip.to.lon, limit: Math.min(S.up, S.down) / 100, avoidStreets: S.avoid }).then(list => { if (mine()) { R.near = list; more(); } }, () => {});
  if (R.extra) return;
  if (r.kind === 'within' && backOver(r)) try { const b = (await finder.ask('back', trip)).route; if (mine() && b) { r.back = { meters: b.meters, fine: b.kind === 'within' }; more(); } } catch (e) { /* the route itself is there */ }
  if (mine()) try { const x = await finder.ask('shorter', { ...trip, meters: r.meters }); if (mine() && R.r === r && x.route) { R.other = { r: dressed(x.route), extra: x.extra }; more(); } } catch (e) { /* the route itself is there */ }
}
/** With a destination and no start yet, start from the person's spot when it is on the map. Otherwise the route panel asks for a start. */
async function startFromHere() {
  const R = S.route; if (!R || !R.to || R.from) return;
  if (blocked) { find(); return; }
  R.locating = true; find();
  let p = null, why = '';
  try { p = await here(); } catch (e) { why = String(e); }
  if (S.route !== R || R.from) return;
  R.locating = false;
  if (p) { R.from = { name: L('My location'), lat: p.lat, lon: p.lon }; find(); } else { await find(); R.status = why; draw(); }
}
function plan(from, to) { if (S.route) forgetSent(); S.where = null; S.card = null; M.showMark(null); S.route = newRoute({ from, to }); if (S.reach) M.showReach(null); if (from && to) find(); else startFromHere(); }

/* the words of the steps, from the structured ones the engine sends */
const TURN = { 0: ['Continue', 'up'], 1: ['Bear right', 'bearR'], '-1': ['Bear left', 'bearL'], 2: ['Turn right', 'turnR'], '-2': ['Turn left', 'turnL'], 3: ['Turn around', 'around'] };
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function stepWords(r, to) {
  return r.steps.map((s, id) => {
    if (s.arrive) return { id, icon: 'flag', text: LF('Arrive at %@', to), detail: '', at: s.at, warn: false };
    const [turn, arrow] = TURN[s.turn], head = LF('Head %@', L(COMPASS[s.head])), along = s.name ? LF(' along %@', s.name) : '', way = L(s.kind === 2 ? 'the path' : s.kind === 3 ? 'the walking and bike path' : s.kind === 10 ? 'the unpaved path' : s.kind === 11 ? 'the golf cart path' : 'the sidewalk');
    let text, ic = s.first ? 'chair' : arrow;
    if (s.cat === 1) { text = s.name ? LF('Cross %@', s.name) : L('Cross the street'); if (s.noStop) text = LF('%@ (no signal or crosswalk on the map)', text); ic = 'cross'; }
    else if (s.cat === 0 || s.cat === 4) text = s.first ? LF('%@ on %@%@', head, way, along) : s.turn ? LF('%@ onto %@%@', L(turn), way, along) : LF('Continue on %@%@', way, along);
    else if (s.cat === 2) { const go = s.first ? head : L(turn), road = s.name || L('the street'); text = s.walk === 4 ? LF('%@ along %@ (no sidewalk seen for %@)', go, road, distance(s.bare)) : LF(['%@ along %@ (no sidewalk mapped)', '%@ along %@', '%@ along %@ (sidewalk likely)', '%@ along %@ (no sidewalk seen)', '', '%@ along %@ (a sidewalk runs beside it)'][s.walk], go, road); }
    else text = LF('%@ through the driveway or parking aisle', s.first ? head : L(turn));
    const worst = Math.max(s.up, s.down); let detail = distance(s.meters), raised = false;
    if (worst >= .02) detail += ' · ' + LF(s.up >= s.down ? 'up to %@ uphill' : 'up to %@ downhill', percent(worst));
    if (s.blank >= 15 || s.blank > s.meters / 2) detail += ' · ' + L(s.blank > s.meters * .9 ? 'slope not known' : 'slope not known in places');
    if (s.cat === 1) { raised = s.curb === 4; detail += ' · ' + L(raised ? 'raised curb, no ramp recorded' : s.curb >= 1 && s.curb <= 3 ? 'curb ramp recorded' : s.curb >= 6 ? 'curb ramp likely, not confirmed' : 'curb not recorded'); }
    if (s.gate) detail += ' · ' + L(GATE_SAYS[s.gate]);
    return { id, icon: ic, text, detail, at: s.at, warn: worst >= .05 || raised || !!s.noStop || s.gate === 2 || s.gate === 4 || s.cat === 4 || (s.cat === 2 && (s.walk === 3 || s.walk === 4)) };
  });
}
/** The steps as the list shows them: what goes on straight along one street is one row, the crossings on the way are small rows in it.
    Each row's part of the route runs from `at` to `to`; a row without words is the street going on after a crossing. */
function stepRows(r) {
  const rows = [], n = r.at.length - 1; let big = null, like = '';
  r.steps.forEach((s, i) => {
    const w = r.words[i], to = i + 1 < r.steps.length ? r.steps[i + 1].at : n, row = { id: i, at: s.at, to, warn: w.warn };
    if (s.arrive) { rows.push(Object.assign(row, { big: true, icon: 'flag', title: w.text, detail: '' })); return; }
    if (s.cat === 1) {
      const worst = Math.max(s.up, s.down), says = [];
      if (s.noStop) says.push(L('No signal or crosswalk on the map'));
      says.push(L(s.curb === 4 ? 'Raised curb, no ramp recorded' : s.curb >= 1 && s.curb <= 3 ? 'Curb ramp recorded' : s.curb >= 6 ? 'Curb ramp likely' : 'Curb not recorded'));
      if (worst >= .05) says.push(LF(s.up >= s.down ? 'up to %@ uphill' : 'up to %@ downhill', percent(worst)));
      if (s.gate) says.push(L(GATE_SAYS[s.gate]));
      rows.push(Object.assign(row, { title: s.name ? LF('Cross %@', s.name) : L('Cross the street'), detail: says.join(' · '), amber: row.warn || !s.curb })); return;
    }
    const plain = s.cat === 0 && s.kind === 0, me = [s.cat, s.name, s.kind, s.walk].join('|');
    if (big && !s.turn && s.name && me === like) { Object.assign(big, { end: to, up: Math.max(big.up, s.up), down: Math.max(big.down, s.down), blank: big.blank + s.blank, gate: Math.max(big.gate, s.gate || 0), warn: big.warn || w.warn }); rows.push(Object.assign(row, { on: true, name: s.name })); return; }
    like = me; big = Object.assign(row, { big: true, icon: w.icon, name: s.name, end: to, up: s.up, down: s.down, blank: s.blank, gate: s.gate || 0,
      title: !plain || !s.name || s.first ? w.text : s.turn ? LF('%@ onto %@', L(TURN[s.turn][0]), s.name) : LF('Along %@', s.name) }); rows.push(big);
  });
  for (const b of rows) if (b.end) {
    const m = r.at[b.end] - r.at[b.at], worst = Math.max(b.up, b.down); b.detail = distance(m);
    if (worst >= .02) b.detail += ' · ' + LF(b.up >= b.down ? 'up to %@ uphill' : 'up to %@ downhill', percent(worst));
    if (b.blank >= 15 || b.blank > m / 2) b.detail += ' · ' + L(b.blank > m * .9 ? 'slope not known' : 'slope not known in places'); else if (worst < .02) b.detail += ' · ' + L('nearly level');
    if (b.gate) b.detail += ' · ' + L(GATE_SAYS[b.gate]);
  }
  return rows;
}
/** A part of the route as a strip from top to bottom; each of its ten bits has the color of the steepest slope in it. */
function strip(r, a, b) {
  if (b <= a) return '';
  const ramp = new RAMP.RouteRamp(S.up / 100, S.down / 100), A = r.at[a], len = Math.max(.1, r.at[b] - A), hard = s => Math.abs(s) / (s < 0 ? S.down : S.up), c = [];
  for (let k = 0; k < 10; k++) {
    const lo = A + len * k / 10, hi = lo + len / 10; let w = null, rough = false, none = true;
    for (let j = a + 1; j <= b; j++) if (r.at[j] > lo && r.at[j - 1] < hi) { if (r.kinds[j - 1] >= 10) rough = true; if (!r.blanks[j - 1]) { none = false; if (w === null || hard(r.slope[j]) > hard(w)) w = r.slope[j]; } }
    c.push((rough ? RAMP.ROUGH : none ? '#a9b2bc' : ramp.color(w || 0)) + ' ' + k * 10 + '% ' + (k + 1) * 10 + '%');
  }
  return '<i class="strip" style="background:linear-gradient(' + c.join(',') + ')"></i>';
}
function stepList() {
  const r = S.route.r, N = S.nav && !S.nav.arrived ? S.nav : null, along = N ? N.along : -1, last = r.at[r.at.length - 1]; let name = '', h = '';
  for (const b of stepRows(r)) {
    const at = r.at[b.at], on = N && !(b.big && !b.end) && along >= at && along < r.at[b.to], past = N && at <= along ? ' past' : '', far = N ? (past ? '' : distance(at - along)) : at > 0 ? distance(at) : '';
    if (b.big) name = b.name || '';
    const s = strip(r, b.at, b.to);
    if (b.on) h += on ? '' : '<div class="on' + past + '">' + s + '</div>';
    else h += '<button class="' + (b.big ? 'big' : 'small') + past + '" data-do="step" data-v="' + b.id + '">' + s + (b.big ? '<span class="disc' + (b.warn ? ' warn' : '') + '">' + stepIcon(b.icon) + '</span>' : '<i class="spot' + (b.warn ? ' warn' : '') + '"></i>') +
      '<span class="grow"><b>' + esc(b.title) + '</b>' + (b.detail ? '<small' + (b.warn || b.amber ? ' class="warn"' : '') + '>' + esc(b.detail) + '</small>' : '') + '</span>' + (far ? '<span class="far2">' + esc(far) + '</span>' : '') + '</button>';
    if (on) h += '<div class="here" id="s-here">' + s + '<i class="me"></i><b>' + esc(L('You are here')) + (name ? ' · ' + esc(name) : '') + '</b></div>';
  }
  return '<div class="list"><div class="rail">' + h + '</div><p class="note">' + esc(L('"Likely" means that nobody has confirmed it.')) + ' ' + esc(L('Tap a step to see where it starts on the map. Street names come from the nearest named street, so check signs as you go.')) + '</p></div>';
}
const stepIcon = n => n === 'chair' ? chair(S.chair === 'power').replace('<svg ', '<svg width="22" height="21" ') : icon(n);

/* the height graph: where the climbs and the steep stretches are, never drawn more than 5 times steeper than the ground */
const GRAPH_LEFT = 58;                          // room for the heights beside it; .axis in app.css has the same
const playButton = cls => '<button class="btn ' + cls + '" data-do="play" aria-label="' + esc(L(S.route.playing ? 'Pause the route preview' : 'Play the route from start to end')) + '">' + solid(S.route.playing ? 'pause' : 'play') + esc(L(S.route.playing ? 'Pause' : 'Play')) + '</button>';
const graphHTML = (r, playing) => '<div class="' + (playing ? '' : 'height') + '"><div class="graphbar"><b id="g-name">' + esc(L('Height')) + '</b><span id="g-say"></span>' +
  (playing ? playButton('s') + '<button class="btn s" data-do="showAll" aria-label="' + esc(L('Show route details')) + '">' + icon('up') + '</button>' : '<button class="link" data-do="tall">' + icon(S.route.tall ? 'shrink' : 'updown') + esc(L(S.route.tall ? 'Real scale' : 'Stretch height')) + '</button>') + '</div>' +
  '<canvas class="graph" id="graph" tabindex="0" role="img"></canvas><div class="axis"><span>' + esc(L('Start')) + '</span><span>' + esc(distance(r.at[r.at.length - 1])) + '</span></div></div>';
function graph() {
  const c = $('graph'), R = S.route; if (!c || !R || !R.r) return;
  const r = R.r, n = r.at.length, dpr = Math.min(3, devicePixelRatio || 1), W_ = c.clientWidth, H = c.clientHeight, g = c.getContext('2d'), ramp = new RAMP.RouteRamp(S.up / 100, S.down / 100);
  if (!W_) return;
  c.width = W_ * dpr; c.height = H * dpr; g.scale(dpr, dpr);
  const total = Math.max(1, r.at[n - 1]), left = GRAPH_LEFT, strip = 6, w = Math.max(1, W_ - left), h = H - strip - 5;
  let low = Infinity, high = -Infinity; for (const v of r.height) { if (v < low) low = v; if (v > high) high = v; }
  const span = R.tall ? Math.max(1.5, high - low) : Math.max(3, high - low, total * (h / w) / 5), bottom = low - (span - (high - low)) / 2, X = i => left + w * r.at[i] / total, Y = v => h * (1 - (v - bottom) / span), lowFt = Math.round(low * 3.28084), highFt = Math.round(high * 3.28084);
  g.fillStyle = 'rgba(120,130,140,.14)'; g.beginPath(); g.moveTo(left, h); for (let i = 0; i < n; i++) g.lineTo(X(i), Y(r.height[i])); g.lineTo(left + w, h); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(120,130,140,.45)'; g.lineWidth = .5; g.setLineDash([3, 3]); for (const v of highFt === lowFt ? [high] : [high, low]) { g.beginPath(); g.moveTo(left, Y(v)); g.lineTo(left + w, Y(v)); g.stroke(); } g.setLineDash([]);
  g.fillStyle = '#506274'; g.font = '13px ' + getComputedStyle(document.body).fontFamily; g.textAlign = 'right';
  if (highFt === lowFt) { g.textBaseline = 'middle'; g.fillText(LF('%ld ft', highFt), left - 6, Y(high)); } else { g.textBaseline = 'bottom'; g.fillText(LF('%ld ft', highFt), left - 6, Math.max(Y(high), 14)); g.textBaseline = 'top'; g.fillText(LF('%ld ft', lowFt), left - 6, Math.min(Y(low), h - 13)); }
  g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; const steepOnes = [];
  for (let j = 1, from = 1; j < n; j++) {
    const none = r.blanks[j - 1], b = none ? -1 : ramp.bin(r.slope[j]); if (j < n - 1 && (r.blanks[j] ? -1 : ramp.bin(r.slope[j + 1])) === b) continue;
    g.strokeStyle = none ? '#a9b2bc' : ramp.color(r.slope[j]); g.beginPath(); g.moveTo(X(from - 1), Y(r.height[from - 1])); for (let i = from; i <= j; i++) g.lineTo(X(i), Y(r.height[i])); g.stroke();
    const steep = Math.abs(r.slope[j]) >= .05, x0 = X(from - 1), x1 = X(j), k = Math.max(x1 - x0, steep ? 3 : .75), box = [steep ? (x0 + x1 - k) / 2 : x0, H - strip, k, strip, g.strokeStyle];
    if (steep) steepOnes.push(box); else { g.fillStyle = box[4]; g.fillRect(box[0], box[1], box[2] + .4, box[3]); }
    from = j + 1;
  }
  for (const b of steepOnes) { g.fillStyle = b[4]; g.fillRect(b[0], b[1], b[2], b[3]); }
  for (let j = 1, from = 0; j <= n; j++) {              // unpaved stretches are brown in the strip, as on the map
    const rough = j < n && r.kinds[j - 1] >= 10;
    if (rough && !from) from = j; else if (!rough && from) { g.fillStyle = RAMP.ROUGH; g.fillRect(X(from - 1), H - strip, Math.max(3, X(j - 1) - X(from - 1)), strip); from = 0; }
  }
  const say = $('g-say');
  if (R.scrub !== null) {
    const i = R.scrub, x = X(i); g.strokeStyle = '#203f8c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.beginPath(); g.arc(x, Y(r.height[i]), 5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.stroke();
    const s = r.slope[i]; say.className = 'on'; say.textContent = distance(r.at[i]) + ' · ' + LF('%ld ft', Math.round(r.height[i] * 3.28084)) + ' · ' + (i && r.blanks[i - 1] ? L('slope not known') : Math.abs(s) < .005 ? L('level') : LF(s > 0 ? '%@ uphill' : '%@ downhill', percent(Math.abs(s))));
  } else { say.className = ''; say.textContent = L('Drag the graph, or press Play'); if (say.scrollWidth > say.clientWidth) say.textContent = ''; }      // the hint when there is room for all of it
  c.setAttribute('aria-label', LF('Height along the route, between %ld and %ld feet', lowFt, highFt));
}
const indexAt = (r, m) => { let a = 0, b = r.at.length - 1; while (b - a > 1) { const k = (a + b) >> 1; if (r.at[k] < m) a = k; else b = k; } return m - r.at[a] < r.at[b] - m ? a : b; };
function scrub(i, follow) {
  const R = S.route; if (!R || !R.r) return;
  R.scrub = i; graph(); M.showDot(R.r.line[i]);
  const [x, y] = R.r.line[i];
  if (!follow && !M.visible(x, y)) M.go(x, y, { duration: 300 });
}
{ let on = false;
  const move = e => { const c = $('graph'), r = S.route.r, b = c.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - b.left - GRAPH_LEFT) / Math.max(1, b.width - GRAPH_LEFT))); if (S.route.playing) stopPlay(true); scrub(indexAt(r, f * r.at[r.at.length - 1])); };
  document.addEventListener('pointerdown', e => { if (e.target.id !== 'graph') return; on = true; e.target.setPointerCapture(e.pointerId); move(e); });
  document.addEventListener('pointermove', e => { if (on && $('graph')) move(e); });
  for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { on = false; });
}
/* Play: the spot travels from start to destination in 15 to 45 seconds and the map follows it */
let player = 0;
function stopPlay(redraw) { if (player) cancelAnimationFrame(player); player = 0; if (S.route && S.route.playing) { S.route.playing = false; if (redraw) draw(); } }
function startPlay() {
  const R = S.route, r = R.r, total = r.at[r.at.length - 1], speed = total / Math.min(45, Math.max(15, total / 120));
  stopPlay(); R.scrub = 0; R.only = !wide(); R.playing = true; draw();
  M.showDot(r.line[0]); M.go(r.line[0][0], r.line[0][1], { zoom: 15.6, duration: 700 });
  let last = 0, m = 0, moved = 0;
  const step = t => {
    if (!R.playing || S.route !== R) return;
    if (!last) last = t + 700;                 // a moment at the start while the map flies there
    if (t > last) { m += speed * Math.min(.1, (t - last) / 1000); last = t; }
    if (m >= total) { stopPlay(); R.only = false; R.scrub = r.at.length - 1; draw(); M.showDot(r.line[r.line.length - 1]); M.fitRoute(); return; }
    const i = indexAt(r, m);
    if (i !== R.scrub) scrub(i, true);
    if (m > 0 && t - moved > 90) { moved = t; M.go(r.line[i][0], r.line[i][1], { zoom: 15.6, duration: 120, linear: true }); }
    player = requestAnimationFrame(step);
  };
  player = requestAnimationFrame(step);
}

/* ---------- the limits ---------- */
let slid = 0;
function slide(t) {
  const k = t.dataset.limit; S[k] = +t.value; t.style.setProperty('--at', (S[k] - 4) / 11 * 100 + '%'); t.parentElement.querySelector('output').textContent = S[k].toFixed(1) + '%';
  keep.set(k === 'up' ? 'iam-up' : 'iam-down', S[k]);
  clearTimeout(slid); slid = setTimeout(limitsChanged, 350);
}
function limitsChanged() { M.setLimit(S.up / 100); if (S.route && !S.nav) find({ stay: S.chair === 'custom' }); else if (S.reach) reach(); if (view() === 'home') draw(); }

/* ---------- where I can go ---------- */
const REACH = [['food', 'Food', 'food'], ['shop', 'Shops', 'shop'], ['park', 'Parks', 'park'], ['health', 'Health', 'health'], ['restroom', 'Restrooms', 'restroom'], ['stop', 'Transit', 'bus']];
/* the places of one tile; bus stops are only counted under Transit */
const reachable = k => S.reach.places.filter(q => !k ? q.kind !== 'stop' : q.kind === k || k === 'restroom' && q.kind === 'access' || k === 'stop' && q.kind === 'station');
VIEWS.reach = p => {
  const R = S.reach, of = reachable, count = R.places ? of('').length : 0;
  p.className = '';
  if (R.pick) {                                  // the start comes from the map or a search
    p.innerHTML = '<div class="stack" style="gap:12px">' + (R.message ? '<p class="small quiet" role="status">' + esc(R.message) + '</p>' : '') + '<div class="tip now" style="min-height:32px">' + icon('tap') + '<span class="grow">' + esc(L(wide() ? 'Click the map to set the start.' : 'Tap the map to choose a start.')) + '</span>' + (R.area ? '<button class="link" data-do="reachKeep">' + esc(L('Cancel')) + '</button>' : '') + '</div>' +
      '<button class="box find" data-do="reachStart">' + icon('search') + '<span>' + esc(L('Address or place')) + '</span></button></div>';
    return;
  }
  p.innerHTML = '<div style="display:grid;gap:12px"><div class="row from"><span class="dot"></span><b class="grow">' + esc(R.start ? R.start.name : L('My location')) + '</b><button class="link" data-do="reachPick" aria-label="' + esc(L('Start') + ': ' + L('Change')) + '">' + esc(L('Change')) + '</button></div><button class="count" data-do="places" data-v=""' + (R.busy || !count ? ' disabled' : '') + '><b role="status">' + esc(R.busy ? L('Looking around...') : count === 1 ? L('1 place I can reach') : LF('%ld places I can reach', count)) + (R.busy ? '<i class="spin"></i>' : count ? icon('next') : '') + '</b><span>' + esc(LF('There and back from here, max slope %@', limit(R.limit * 100))) + '</span></button>' + (!R.busy && R.area && R.area.blank > 150 ? '<p class="small warn">' + esc(LF('Includes %@ of new streets whose slope is not known yet.', distance(R.area.blank))) + '</p>' : '') +
    '<div class="tiles">' + REACH.map(([k, name, ic]) => '<button class="tile" data-do="places" data-v="' + k + '"' + (R.busy || !of(k).length ? ' disabled' : '') + '>' + icon(ic) + '<span>' + esc(L(name)) + (R.busy ? '' : ' ' + of(k).length) + '</span></button>').join('') + '</div></div>';
};
let reached = 0;
async function reach() {
  const R = S.reach; if (!R || !R.start) return;
  const n = ++reached;
  R.limit = Math.min(S.up, S.down) / 100; R.busy = true; R.message = ''; R.pick = false; draw();   // there and back, so the smaller of the two limits counts both ways
  let a;
  try { a = await finder.ask('reach', { lat: R.start.lat, lon: R.start.lon, miles: R.miles, limit: R.limit, avoidStreets: S.avoid }); } catch (e) { a = { failed: true }; }
  if (n !== reached || S.reach !== R) return;
  R.busy = false;
  if (a.outer) { R.area = a; R.places = a.places; } else { R.places = []; R.area = null; R.message = a.failed ? L('The map data could not be loaded. Check your connection and try again.') : a.problem === 'outside' ? L('The start is outside the map area. This map covers 34 cities and nearby communities in Orange County, California.') : L('There is no mapped path within 400 m of the start.'); R.pick = true; }
  draw(); M.showReach(R.area); M.showPerson(R.area ? R.start : null, S.chair === 'power');
  if (R.area && M.reachBox) M.fit(M.reachBox, { more: 18 });
}
async function openReach(start) {
  S.where = null; S.card = null; S.route = null; M.showRoute(null); M.showEnds(); M.showMark(null);
  const R = S.reach = { start, miles: S.reach ? S.reach.miles : 1, busy: !!start || !blocked, message: '', area: null, places: [], limit: Math.min(S.up, S.down) / 100, pick: !start && blocked };
  draw();
  if (R.pick) return;                            // no location to be had here: the map or a search gives the start
  if (!start) {
    const slow = setTimeout(() => { if (S.reach === R && !R.start) { R.pick = true; R.message = L('Finding your location...'); draw(); } }, 900);      // nobody has to wait for it
    try { const p = await here(); if (S.reach !== R) return; R.start = { name: L('My location'), lat: p.lat, lon: p.lon }; } catch (e) { if (S.reach !== R) return; R.busy = false; R.pick = true; R.message = String(e); draw(); return; } finally { clearTimeout(slow); }
  }
  reach();
}

/* ---------- the cards ---------- */
const PIECES = ['Sidewalk', 'Crossing', 'Path', 'Shared walking and bike path', 'Street, sidewalk not mapped', 'Driveway, parking aisle or complex road', 'Short connection', 'kind.steps', 'Street with no sidewalk', 'Street beside a mapped sidewalk', 'Unpaved path or trail', 'Golf cart path'];
const CLASS = [['Level', 'under 2%', 'within the ADA limit for a level landing'], ['Gentle', '2 to 5%', 'easy for a few steps, tiring over a long stretch'], ['Moderate', '5 to 8.3%', 'counts as a ramp under ADA'], ['Steep', '8.3 to 12.5%', 'steeper than the 1:12 ramp limit'], ['Very steep', 'over 12.5%', 'hard for most wheelchair users']];
const SOURCE = ['2023 lidar points', '2018 lidar points', 'the 2023 1 m elevation model', 'the 2018 1 m elevation model', '2011 lidar points', 'lidar', '2016 lidar points', 'lidar'];
/* a street that has no sidewalk drawn, by what is known about one (SIDEWALK in engine.js) */
const STREETS = ['Street, sidewalk not mapped', 'Street with a sidewalk', 'Street, sidewalk likely', 'Street, no sidewalk seen'], pieceName = c => c.kind === 4 ? STREETS[c.walk || 0] : c.kind === 0 && c.walk === 2 ? 'Sidewalk, likely' : PIECES[c.kind] || 'Path';
/* a sidewalk or a crossing that OpenStreetMap does not have (NOTE in engine.js): how it got on the map, and where its slope was measured */
const FOUND = [[null, 'OpenStreetMap records a sidewalk on this side of the street. Exactly where it runs is an estimate.', 'Found in lidar surveys and air photos on this side of the street. OpenStreetMap does not have it yet.'],
  [null, null, 'It runs from corner to corner between two sidewalks. OpenStreetMap has no crossing here yet.', 'The map has no signal, stop sign or crosswalk here, so cars may not stop. A crossing with a signal is safer.']];
const foundNote = c => (FOUND[c.kind] || [])[c.walk || 0] || '';
const TOWARD = ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast'];
const CURB_NAME = { 1: 'Curb ramp (lowered curb)', 2: 'Flush curb, level with the street', 3: 'No curb', 4: 'Raised curb, no ramp', 5: 'Rolled curb' }, CURB_LIKELY = 'Curb ramp likely, not confirmed';
const CURB_NOTE = { 6: 'About 96 of 100 marked crosswalks whose curbs are recorded have ramps, but nobody has recorded this one. Check before you cross.', 7: 'Yellow warning pads are recorded here, and they are put on curb ramps. Check before you cross.', 8: 'This area was built after 1985, and nearly all corners of that age have ramps, but nobody has recorded this one. Check before you cross.', 9: 'A ramp is recorded on one side of this crossing. The other side nearly always has one too. Check before you cross.', 10: 'Yellow warning pads, which are put on curb ramps, can be seen here in air photos from 2020 to 2024. Nobody has checked them on the ground. Check before you cross.' };
const CROSS_NAME = { 1: 'With walk signals', 2: 'Marked crosswalk', 3: 'Marked, no signal', 4: 'No markings', 5: 'At a street corner', 6: 'At a traffic signal', 7: 'Wide street, no signal or crosswalk on the map', 8: 'Painted crosswalk, seen in air photos' };
const CLIMBS = COMPASS.map(c => 'Goes up toward the ' + c);
function mail(lat, lon, details) {
  const spot = lat.toFixed(5) + ', ' + lon.toFixed(5), body = L('What did you find here? (For example: the slope looks wrong, no curb ramp, a blocked sidewalk.)') + '\n\n\n---\nSpot: ' + spot + '\nhttps://maps.apple.com/?ll=' + lat.toFixed(6) + ',' + lon.toFixed(6) + (details ? '\n' + details : '');
  return 'mailto:' + MAIL + '?subject=' + encodeURIComponent('OC Access Map: problem at ' + spot) + '&body=' + encodeURIComponent(body);
}
const report = (c, details) => '<a class="link small" style="min-height:32px;font-size:13.5px" href="' + esc(mail(c.lat, c.lon, details)) + '"' + (EMBED ? ' target="_blank" rel="noopener"' : '') + '>' + icon('mail') + esc(L('Report a problem here')) + '</a>';
const closer = '<button class="x" data-do="closeCard" aria-label="Close">' + icon('x') + '</button>';
VIEWS.card = p => {
  const c = S.card, spotButtons = '<div class="pair" style="margin-top:4px"><button class="btn m wide" style="min-height:42px;font-size:14px" data-do="spotFrom">' + esc(L('Route from here')) + '</button><button class="btn m wide" style="min-height:42px;font-size:14px" data-do="spotTo">' + esc(L('Route to here')) + '</button></div>';
  p.className = 'card';
  let h = '<div class="info">';
  if (c.what === 'here') {
    const at = c.lat.toFixed(5) + ',' + c.lon.toFixed(5);
    h += '<div class="row"><h2 class="grow" style="font-size:20px">' + esc(c.when ? LF('They were here at %@', clock(c.when)) : L('They were here')) + '</h2>' + closer + '</div>' + (c.near ? '<p>' + esc(LF('Near %@', c.near)) + '</p>' : '') + (c.within ? '<p class="small warn">' + esc(LF('This spot may be off by about %@.', distance(c.within))) + '</p>' : '') +
      '<p class="small quiet">' + esc(L('Someone sent you this spot. It does not move with them.')) + '</p><div class="pair" style="margin-top:4px"><button class="btn m wide" style="min-height:42px;font-size:14px" data-do="spotTo">' + esc(L('Route to here')) + '</button><a class="btn m wide" style="min-height:42px;font-size:14px;text-decoration:none" href="' + (APPLE ? 'https://maps.apple.com/?q=' : 'https://www.google.com/maps/search/?api=1&amp;query=') + at + '" target="_blank" rel="noopener">' + (APPLE ? 'Apple Maps' : 'Google Maps') + '</a></div>';
  } else if (c.what === 'piece' && c.source === 5 && c.kind !== 7) {
    const feet = Math.round(c.meters * 3.28084), found = c.kind === 0 && c.walk === 2 ? '' : foundNote(c), rough = c.kind >= 10;
    h += '<div class="row"><h2 class="grow" style="font-size:20px">' + esc(L('Slope not known yet')) + '</h2>' + closer + '</div><p>' + esc(L(pieceName(c))) + '</p>' + (rough ? '<p class="small" style="font-weight:600">' + esc(L('Routes keep off it unless there is no other way.')) + '</p>' : '') + (found ? '<p class="small' + (c.kind === 1 && c.walk === 3 ? ' warn' : ' quiet') + '">' + esc(L(found)) + '</p>' : '') +
      '<p class="small quiet">' + esc(L('Built after the lidar surveys, or hidden from them by a bridge or a roof.')) + '</p><p class="small quiet">' + esc(LF('%ld ft long.', feet)) + '</p>' + report(c, 'The map says: slope not known yet, ' + pieceName(c) + ', ' + feet + ' ft long.');
  } else if (c.what === 'piece') {
    const s = Math.abs(c.slope), k = s < .02 ? 0 : s < .05 ? 1 : s < .0833 ? 2 : s < .125 ? 3 : 4, rough = c.kind >= 10, color = c.kind === 7 ? RAMP.STEPS : new RAMP.Ramp(S.up / 100).color(c.slope), pct = (s * 100 < 10 ? (s * 100).toFixed(1) : (s * 100).toFixed(0)) + '%', feet = Math.round(c.meters * 3.28084), range = L(CLASS[k][1]) + ': ' + L(CLASS[k][2]), found = foundNote(c);
    h += '<div class="row"><span class="pct">' + pct + '</span><span class="badge" style="background:' + color + ';color:' + (k === 0 || k >= 3 || s > S.up / 100 ? '#fff' : '#000') + '">' + esc(L(CLASS[k][0])) + '</span><span class="grow"></span>' + closer + '</div>' +
      (s > S.up / 100 + 1e-9 && c.kind !== 7 ? '<p class="over">' + esc(LF('Over your limit of %@', limit(S.up))) + '</p>' : '') + '<p>' + esc(L(pieceName(c)) + (c.toward === null ? '' : LF(', uphill toward the %@', L(TOWARD[c.toward])))) + '</p>' + (rough ? '<p class="small" style="font-weight:600">' + esc(L('Routes keep off it unless there is no other way.')) + '</p>' : '') + (found ? '<p class="small' + (c.kind === 1 && c.walk === 3 ? ' warn' : ' quiet') + '">' + esc(L(found)) + '</p>' : '') + '<p class="small quiet">' + esc(range.charAt(0).toUpperCase() + range.slice(1)) + '</p>' +
      '<p class="small quiet">' + esc(LF(!found || (c.kind === 0 && c.source !== 7) ? '%ld ft long. Slope from %@.' : c.kind === 1 ? '%ld ft long. Slope from %@, measured along the streets that meet here.' : '%ld ft long. Slope from %@, measured along the street beside it.', feet, SOURCE[c.source] ? L(SOURCE[c.source]) : 'lidar')) + '</p><p class="tiny quiet">' + icon('info') + '<span>' + esc(L('Slopes are estimated from USGS lidar, not measured on the ground. Real slopes can differ, so check before you go.')) + '</span></p>' +
      report(c, 'The map says: ' + (s * 100).toFixed(1) + '%, ' + pieceName(c) + ', ' + feet + ' ft long, slope from ' + (SOURCE[c.source] || 'lidar') + '.');
  } else if (c.what === 'crossing') {
    const color = CURB_COLOR[c.curb] || CURB_COLOR[0], likely = c.curb >= 6, note = c.curb === 6 && (c.type === 1 || c.type === 6) ? 'Nearly every crossing with walk signals whose curb is recorded has a ramp, but nobody has recorded this one. Check before you cross.' : likely ? CURB_NOTE[c.curb] : CURB_NAME[c.curb] ? 'Curb information from OpenStreetMap. Check before you cross.' : c.type === 4 ? 'Nobody has recorded the curbs here. At about 1 in 7 older crossings without markings, a curb has no ramp. Check before you cross.' : c.type === 5 ? 'Nobody has recorded the curbs here. In older areas about 3 corners in 10 have no ramp. Check before you cross.' : c.type === 7 ? FOUND[1][3] : 'OpenStreetMap has no curb information here yet. Check before you cross.';
    h += '<div class="row"><h2 class="grow" style="font-size:20px">' + esc(L('Crossing')) + '</h2>' + closer + '</div><p>' + esc(L(CROSS_NAME[c.type] || 'Type not recorded')) + '</p><p class="row" style="font-weight:600"><span style="width:14px;height:14px;border-radius:50%;border:3px ' + (likely ? 'dashed ' : 'solid ') + color + '"></span>' + esc(L(likely ? CURB_LIKELY : CURB_NAME[c.curb] || 'Curb not recorded')) + '</p><p class="small quiet">' + esc(L(note)) + '</p>' + spotButtons + report(c);
  } else {
    h += '<div class="row"><h2 class="grow" style="font-size:20px">' + esc(L('Short steep spot')) + '</h2>' + closer + '</div><p style="font-weight:600;color:#c22f66">' + esc(LF('%@ over about 10 ft', c.percent.toFixed(1) + '%')) + '</p>' + (c.bearing >= 0 ? '<p class="small" style="font-weight:600">' + esc(L(CLIMBS[Math.round(c.bearing / 45) % 8])) + '</p>' : '') +
      '<p class="small quiet">' + esc(L('Found in USGS lidar points. It may be a curb ramp, a driveway dip or a short ramp. The slope drawn on the map averages it out over 10 m (33 ft).')) + '</p><p class="small quiet">' + esc(L('Steeper than the 1:12 ramp limit if it is real. Worth measuring in person.')) + '</p>' + spotButtons + report(c);
  }
  p.innerHTML = h + '</div>';
};
async function tapped(e) {
  $('menu').hidden = true;
  if (S.nav) return;
  const R = S.route;
  const where = S.where && !S.card, end = R && (R.pick || !R.from && !R.locating || !R.to);      // a tap sets the start or the destination
  const around = !S.card && !R && S.reach && S.reach.pick;                                       // ... or where Where I can go starts
  if ((where || end || around) && M.map.getZoom() < 12.6) { M.go(e.lon, e.lat, { zoom: 14.6 }); toast(L('Now tap the exact spot.')); return; }
  if (where) { DO.took(await spot(e)); return; }
  if (around) { openReach(await spot(e)); return; }
  if (end) { setEnd(R.pick || (R.from ? 'to' : 'from'), await spot(e)); return; }
  if (!e.any) { if (S.card) DO.closeCard(); return; }
  const hit = await drawer.ask('tap', { lat: e.lat, lon: e.lon, unit: e.unit, close: e.close, limit: S.up / 100 });
  if (!hit) { if (S.card) DO.closeCard(); return; }
  if (hit.what === 'piece') { const [a, b] = hit.line; hit.lat = (a[1] + b[1]) / 2; hit.lon = (a[0] + b[0]) / 2; }
  forgetSent(); S.card = hit; M.showMark(hit, hit.what === 'piece' && hit.source !== 5 ? LF('%@ uphill', percent(Math.abs(hit.slope))) : ''); draw();
  if (!M.visible(hit.lon, hit.lat)) M.go(hit.lon, hit.lat);
}
/** A spot chosen on the map, named after the nearest mapped address when one is close. */
async function spot(p) { const a = await finder.ask('address', { lat: p.lat, lon: p.lon }).catch(() => ''); return { name: a ? LF('Near %@', a) : L('Point on the map'), lat: p.lat, lon: p.lon }; }
function setEnd(k, p) {
  forgetSent(); if (!S.route) S.route = newRoute();
  const R = S.route; R.pick = null; S.where = null; S.card = null; M.showMark(null); if (S.reach) { S.reach = null; M.showReach(null); M.showPerson(null); }
  R[k] = p;
  if (k === 'to' && !R.from) startFromHere(); else find();
}

/* press and hold, or a right click */
let held = null;
function hold(e) {
  if (S.nav) return;
  held = { lat: e.lat, lon: e.lon };
  const m = $('menu');
  m.innerHTML = '<button data-do="heldFrom">' + '<span class="dot"></span>' + esc(L('Route from here')) + '</button><button data-do="heldTo"><span class="dot b"></span>' + esc(L('Route to here')) + '</button><button data-do="heldSave">' + icon('star') + esc(L('Save this place')) + '</button><a data-do="heldReport" href="' + esc(mail(e.lat, e.lon)) + '"' + (EMBED ? ' target="_blank" rel="noopener"' : '') + '>' + icon('mail') + esc(L('Report a problem here')) + '</a>';
  m.hidden = false;
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, e.x - 20)) + 'px'; m.style.top = Math.max(8, Math.min(innerHeight - m.offsetHeight - 8, e.y + 12)) + 'px';
}

/* ---------- guidance ---------- */
const nav = {
  lands: 0,
  start() {
    const R = S.route, r = R.r; stopPlay(); R.only = false; R.scrub = null; M.showDot(null); S.card = null; M.showMark(null);
    S.nav = { to: R.to.name, home: R.from, voice: keep.get('iam-voice') !== '0', north: keep.get('iam-north') === '1', follow: true, arrived: false };
    this.load(r); draw();
    this.say(r.words[0] ? LF('Starting the route. %@', r.words[0].text) : L('Starting the route.'));
    this.look(true);
    if (navigator.geolocation) this.watch = navigator.geolocation.watchPosition(p => this.update(got(p)), e => { if (S.nav && !S.nav.at) { S.nav.trouble = noPlace(e); draw(); } }, { enableHighAccuracy: true, maximumAge: 1000 }); else { S.nav.trouble = noPlace({ code: 2 }); draw(); }
    this.awake();
  },
  async awake() { try { this.lock = await navigator.wakeLock.request('screen'); } catch (e) { this.lock = null; } },
  load(r) {
    Object.assign(S.nav, { r, last: 0, off: 0, lost: false, no: '', was: null, far: -1, near: -1, curb: -1, steep: 0, over: 0, waiting: true, icon: r.words[0].icon, text: r.words[0].text, dist: '', then: this.then(r, 0), warn: '', left: this.left(r), along: 0, at: null, heading: this.bearing(r.line[0], this.ahead(r, 0, 0, 15)) || 0 });
  },
  /** Asked for a new route, but there is none to guide along: says why, and the old route stays. */
  refuse(why) { if (!S.nav.lost) return; S.nav.no = why; this.say([why, L('The route you had stays on the map.')].map(t => /[.。]$/.test(t) ? t : t + (LANG === 'zh-Hans' ? '。' : '.')).join(' ')); draw(); },
  replace(r) { this.load(r); this.say(L('New route found.')); draw(); this.look(true); },
  stop() { if (this.watch !== undefined) navigator.geolocation.clearWatch(this.watch); this.watch = undefined; if (this.lock) this.lock.release().catch(() => {}); this.lock = null; if (window.speechSynthesis) speechSynthesis.cancel(); S.nav = null; },
  /** What comes after step i, unless that is only the same street going on. */
  then: (r, i) => { const b = stepRows(r).find(b => b.id > i && !b.on); return b ? { icon: b.icon || 'cross', text: b.title } : null; },
  left: (r, along = 0) => ({ time: howLong(minutes(r, along)), way: LF('%@ left', distance(Math.max(0, r.meters - along))) }),
  bearing(a, b) { const dx = (b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), dy = b[1] - a[1]; if (!dx && !dy) return null; const d = Math.atan2(dx, dy) * 180 / Math.PI; return d < 0 ? d + 360 : d; },
  ahead(r, i, t, m) { const n = r.line.length; if (i + 1 >= n) return r.line[n - 1]; const s = r.at[i] + t * (r.at[i + 1] - r.at[i]); let k = i + 1; while (k < n - 1 && r.at[k] < s + m) k++; return r.line[k]; },
  project(p, line, from, to) {
    let best = { i: from, t: 0, d: Infinity }; const kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110540;
    for (let i = from; i <= to && i + 1 < line.length; i++) { const ax = (line[i][0] - p.lon) * kx, ay = (line[i][1] - p.lat) * ky, dx = (line[i + 1][0] - line[i][0]) * kx, dy = (line[i + 1][1] - line[i][1]) * ky, l = dx * dx + dy * dy, t = l > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy); if (d < best.d) best = { i, t, d }; }
    return best;
  },
  update(p) {
    const N = S.nav, first = N && !N.at; if (N) N.at = p;
    if (!N || N.arrived) return;
    N.trouble = ''; const r = N.r, n = r.line.length;
    M.showMe({ lon: p.lon, lat: p.lat, accuracy: p.accuracy, heading: p.course === null || isNaN(p.course) ? undefined : p.course });
    if (p.accuracy > 65) { if (first) draw(); this.look(); return; }          // a rough spot can be sent too
    N.waiting = false;
    let hit = this.project(p, r.line, Math.max(0, N.last - 30), Math.min(n - 2, N.last + 300));
    if (hit.d > 25) { const any = this.project(p, r.line, 0, n - 2); if (any.d < hit.d) hit = any; }
    if (hit.d > 30 + Math.min(p.accuracy, 30)) {         // farther from the route than the fix's accuracy explains, three times in a row
      if (p.course !== null && p.speed > .5) N.heading = p.course;
      if (++N.off >= 3 && !N.lost) { N.lost = true; N.warn = ''; this.say(L('You are off the route.')); draw(); }
      this.look(); return;
    }
    N.off = 0; N.lost = false; N.no = ''; N.last = hit.i;
    const a = r.line[hit.i], b = r.line[hit.i + 1], on = [a[0] + (b[0] - a[0]) * hit.t, a[1] + (b[1] - a[1]) * hit.t], h = this.bearing(on, this.ahead(r, hit.i, hit.t, 15)); if (h !== null) N.heading = h;
    const along = r.at[hit.i] + hit.t * (r.at[hit.i + 1] - r.at[hit.i]), total = r.at[n - 1], end = { lon: r.line[n - 1][0], lat: r.line[n - 1][1] };
    N.along = along; N.left = this.left(r, along);
    if (total - along < 12 || metersApart(p, end) < 12) { N.arrived = true; N.icon = 'flag'; N.text = LF('You have arrived at %@.', N.to); N.dist = N.warn = ''; N.then = null; this.say(N.text); draw(); this.look(); return; }
    const next = r.words.find(s => s.at < n && r.at[s.at] > along + 3);
    if (next) {
      const d = r.at[next.at] - along; N.icon = next.icon; N.text = next.text; N.dist = distance(d); N.then = this.then(r, next.id);
      if (d <= 15 && N.near !== next.id) { N.near = N.far = next.id; this.say(next.text); } else if (d <= 50 && N.far !== next.id) { N.far = next.id; this.say(LF('In %@, %@', LF('%ld feet', Math.max(10, Math.round(d * 3.28084 / 10) * 10)), next.text)); }
    }
    N.warn = '';
    const over = this.stretch(r, hit.i + 1, along, S.up / 100 + .0005, S.down / 100 + .0005), steep = over || this.stretch(r, hit.i + 1, along, .05, .05);
    if (steep) {
      const up = steep.steepest > 0, t = LF(over ? (up ? 'Over your limit, up to %@ uphill for %@' : 'Over your limit, up to %@ downhill for %@') : up ? 'Steep, up to %@ uphill for %@' : 'Steep, up to %@ downhill for %@', percent(Math.abs(steep.steepest)), distance(steep.length));
      N.warn = steep.ahead > 5 ? LF('In %@: %@', distance(steep.ahead), t) : t;
      if (over ? steep.ahead <= 40 && steep.start >= N.over : steep.ahead <= 40 && steep.start >= N.steep) { if (over) N.over = steep.end; N.steep = Math.max(N.steep, steep.end); this.say(L(over ? (up ? 'Steep uphill ahead, over your limit.' : 'Steep downhill ahead, over your limit.') : up ? 'Steep uphill ahead.' : 'Steep downhill ahead.')); }
    }
    const c = r.curbs.raisedAt.find(i => i > hit.i && i < n && r.at[i] - along <= 40);
    if (c !== undefined) { if (!N.warn) N.warn = L('Raised curb ahead, no ramp recorded'); if (N.curb !== c) { N.curb = c; this.say(L('Raised curb ahead. No curb ramp is recorded at this crossing.')); } }
    draw(); this.look();
  },
  /** The next part, starting within 60 m, that climbs at least `up` or falls at least `down`; easier bits of up to 15 m belong to it. */
  stretch(r, first, along, up, down) {
    const n = r.at.length, way = i => r.slope[i] >= up ? 1 : -r.slope[i] >= down ? -1 : 0;
    for (let j = Math.max(1, first); j < n && r.at[j - 1] - along <= 60;) {
      const w = way(j); if (!w) { j++; continue; }
      let end = j + 1, steepest = r.slope[j];
      for (let k = j + 1; k < n; k++) { const q = way(k); if (q === w) { end = k + 1; if (Math.abs(r.slope[k]) > Math.abs(steepest)) steepest = r.slope[k]; } else if (q || r.at[k] - r.at[end - 1] > 15) break; }
      const from = Math.max(along, r.at[j - 1]), length = r.at[end - 1] - from;
      if (length >= 3) return { start: j, end, ahead: Math.max(0, r.at[j - 1] - along), length, steepest };
      j = end;
    }
    return null;
  },
  look(jump) {
    const N = S.nav; if (!N || !N.follow) return;
    const p = N.at ? [N.at.lon, N.at.lat] : N.r.line[0];
    const now = performance.now(); if (jump) this.lands = now + 900;
    const rest = this.lands - now;                                          // a fix during the zoom in must not stop it halfway
    M.go(p[0], p[1], { zoom: rest > 0 ? 17 : undefined, bearing: N.north ? 0 : N.heading, duration: rest > 0 ? Math.max(rest, 250) : 800 });
  },
  say(t) {
    if (S.nav && t && navigator.vibrate) navigator.vibrate(120);           // a tap in the hand too, for those who do not hear it (Android)
    if (!S.nav || !S.nav.voice || !t || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(t); u.lang = { en: 'en-US', es: 'es-US', vi: 'vi-VN', ko: 'ko-KR', 'zh-Hans': 'zh-CN' }[LANG]; speechSynthesis.speak(u);
  }
};
document.addEventListener('visibilitychange', () => { if (S.nav && !document.hidden) nav.awake(); });
/** Large at the top: what to do next, then a steep part or a raised curb ahead, or else what comes after it. */
function navHead() {
  const N = S.nav, list = (cls, ic, t) => '<button class="then ' + cls + '" data-do="steps" aria-label="' + esc(t + '. ' + L('Steps')) + '">' + icon(ic) + '<span class="grow">' + esc(t) + '</span>' + icon('list') + '</button>';
  const big = N.lost ? icon('warn') : N.icon === 'chair' ? chair(S.chair === 'power').replace('<svg ', '<svg class="i" ') : icon(N.icon);
  return '<div class="next"><div class="now">' + big + '<div class="grow" role="status">' + (N.lost ? '<p class="say">' + esc(L('You are off the route')) + '</p>' : (N.dist ? '<p class="dist">' + esc(N.dist) + '</p>' : '') + '<p class="say">' + esc(N.text) + '</p>') + '</div></div>' +
    (N.lost ? '<div class="again"><button class="btn m" data-do="reroute">' + esc(L('New route from here')) + '</button></div>' + (N.no ? '<p class="then alert" role="alert">' + icon('warn') + '<span class="grow">' + esc(N.no) + '<br>' + esc(L('The route you had stays on the map.')) + '</span></p>' : '') : N.trouble ? '<p class="then alert">' + icon('warn') + '<span class="grow">' + esc(N.trouble) + (EMBED ? ' <a href="' + FULL + '" target="_blank" rel="noopener">' + esc(L('Open the full map')) + '</a>' : '') + '</span></p>' :
      N.arrived ? '' : N.waiting ? '<p class="then">' + icon('here') + '<span class="grow">' + esc(L('Waiting for your location...')) + '</span></p>' : N.warn ? list('alert', 'warn', N.warn) : N.then ? list('', N.then.icon, LF('Then: %@', N.then.text)) : '') + '</div>';
}
/** Where there is no room over the map (a wide screen, a phone on its side) both parts stand in the panel. */
const beside = () => wide() || innerHeight <= 480;
VIEWS.nav = p => {
  const N = S.nav, tool = (d, ic, t, more) => '<button data-do="' + d + '"' + (more || '') + '>' + ic + '<span>' + esc(L(t)) + '</span></button>'; p.className = 'card guide' + (beside() ? ' beside' : '');
  p.innerHTML = (beside() ? navHead() : '') + '<div class="foot"><div class="row"><div class="left">' + (N.arrived || N.lost ? '' : '<b>' + esc(N.left.time) + '</b><span>' + esc(N.left.way) + '</span>') + '</div>' + (N.arrived ? '<button class="btn m" data-do="goBack">' + esc(L('Way back')) + '</button>' : '') + '<button class="btn m ' + (N.arrived ? 'main' : 'end') + '" data-do="endNav">' + esc(L(N.arrived ? 'Done' : 'End')) + '</button></div>' +
    '<div class="aids">' + tool('voice', icon(N.voice ? 'speak' : 'mute'), N.voice ? 'Voice on' : 'Voice off', ' aria-label="' + esc(L(N.voice ? 'Turn voice off' : 'Turn voice on')) + '"') +
    tool('north', icon(N.north ? 'north' : 'compass'), N.north ? 'North up' : 'Map turns', ' aria-label="' + esc(L(N.north ? 'Map: north up' : 'Map: the way you are going')) + '"') + tool('follow', solid('here'), 'Follow me') + (N.at ? tool('sendSpot', icon('share'), 'Send my spot') : '') + '</div></div>';
};

/* ---------- on the home screen like an app, and without a connection ---------- */
const OFFLINE = !EMBED && !!V && 'serviceWorker' in navigator && 'caches' in window, HERE = location.href.replace(/[?#].*/, '').replace(/[^/]*$/, ''), WHOLE_MB = 75;
const TOGETHER = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installer = null;                           // Chrome and Edge can put the map on the home screen
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view() === 'home') draw(); });
addEventListener('appinstalled', () => { installer = null; if (view() === 'home') draw(); });
/** Once the map shows: from now on the service worker keeps every part of the map that is opened, and what the page cannot start without. */
async function keepOffline() {
  if (!OFFLINE) return;
  await navigator.serviceWorker.register('sw.js');
  const r = await navigator.serviceWorker.ready, data = ['areas.json', 'ov1.bin', 'sea.png', 'sea.json', 'outlines.json', 'names.ocp', 't/have.json', 's/have.json'].map(f => 'd/' + f);
  r.active.postMessage({ up: V, keep: keep.get('iam-whole') || '', files: ['icon.png', 'app.css', 'maplibre-gl.js', 'ramp.js', 'chair.js', 'map.js', 'app.js', 'engine.js', ...(LANG === 'en' ? [] : ['words/' + LANG + '.json']), ...data].map(f => f + '?v=' + V) });
  const saved = keep.get('iam-whole'), net = navigator.connection || {};
  if (saved && saved !== V && !net.saveData && net.type !== 'cellular') saveWhole();          // a newer map: only what has changed is loaded
}
const whole = { busy: false, done: 0, trouble: '' };
const wholeSays = () => whole.busy ? '<p role="status">' + esc(LF('Saving the map: %ld%%', whole.done)) + '</p>' : keep.get('iam-whole') === V ? '<p><b>' + esc(L('The whole map is saved on this device.')) + '</b></p>'
  : (whole.trouble ? '<p class="warn">' + esc(L(whole.trouble)) + '</p>' : '') + '<button class="btn m main" data-do="saveWhole">' + esc(LF('Save the whole map (about %ld MB)', WHOLE_MB)) + '</button>';
const wholeShow = () => { const e = $('whole'); if (e) e.innerHTML = wholeSays(); };
/** All 34 cities on this device. Parts that have not changed since an older map was saved are taken from that one. */
async function saveWhole() {
  if (whole.busy) return;
  Object.assign(whole, { busy: true, done: 0, trouble: '' }); wholeShow();
  try {
    const q = '?v=' + V, now = await caches.open('map-' + V), listed = await fetch('d/files.json' + q), copy = listed.clone(), list = Object.entries(await listed.json()), old = [];
    for (const k of await caches.keys()) if (k.startsWith('map-') && k !== 'map-' + V) { const c = await caches.open(k), o = '?v=' + k.slice(4), f = await c.match(HERE + 'd/files.json' + o); if (f) old.push([c, o, await f.json()]); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const have = new Set((await now.keys()).map(r => r.url)), total = list.reduce((t, [, [size]]) => t + size, 0); let got = 0, next = 0;
    const load = async (f, hash) => {
      const to = HERE + 'd/' + f + q; if (have.has(to)) return;
      for (const [c, o, was] of old) if (was[f] && was[f][1] === hash) { const same = await c.match(HERE + 'd/' + f + o); if (same) { await now.put(to, same); return; } }
      for (let i = 0; ; i++) try { const a = await fetch('d/' + f + q); if (a.status !== 200) throw new Error(f + ' ' + a.status); await now.put(to, a); return; } catch (e) { if (i === 3) throw e; await new Promise(ok => setTimeout(ok, 700 * (i + 1))); }
    };
    await Promise.all(Array.from({ length: 8 }, async () => { while (next < list.length) { const [f, [size, hash]] = list[next++]; await load(f, hash); got += size; const d = Math.floor(100 * got / total); if (d !== whole.done) { whole.done = d; wholeShow(); } } }));
    await now.put(HERE + 'd/files.json' + q, copy);
    keep.set('iam-whole', V); for (const [, o] of old) await caches.delete('map-' + o.slice(3));
  } catch (e) { console.warn(e); whole.trouble = e && e.name === 'QuotaExceededError' ? 'There is not enough room on this device.' : 'The connection was lost. Press again to go on where it stopped.'; }
  whole.busy = false; wholeShow();
}

/* ---------- sheets ---------- */
function sheet(title, body, o) {
  const d = $('sheet'); o = o || {};
  d.innerHTML = '<div class="head"><h2>' + esc(title) + '</h2><button class="x big" data-do="closeSheet" aria-label="' + esc(L('Close')) + '">' + icon('x') + '</button></div>' + body;
  d.dataset.kind = o.kind || ''; if (!d.open) d.showModal();
  const f = o.focus && $(o.focus); if (f && (wide() || o.type)) f.focus();
  d.onclose = () => { d.innerHTML = ''; if (o.closed) o.closed(); };
}
$('sheet').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
const box = (id, hint) => '<div class="box">' + icon('search') + '<input id="' + id + '" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="' + esc(L(hint)) + '" aria-label="' + esc(L(hint)) + '"></div>';
let picker = null, pickN = 0;                   // choosing a place: {what, done, hits, onMap}
function choose(what, title, done, o) { picker = Object.assign({ what, done, hits: [], text: '' }, o); sheet(L(title), box('p-q', 'Address or place') + '<div class="list" id="p-list"></div>', { focus: 'p-q', type: true, closed: () => { picker = null; } }); pickerDraw(); finder.ask('places').catch(() => {}); }
function pickerDraw() {
  const P = picker, l = $('p-list'); if (!l) return;
  l.innerHTML = item('pickHere', '', solid('here'), L('My location')) + (P.onMap ? item('pickMap', '', icon('tap'), L('Choose on the map')) : '') + (P.message ? '<p class="note" role="status">' + esc(P.message) + '</p>' : '') +
    (S.saved.length && !P.text && P.what !== 'house' && P.what !== 'work' && P.what !== 'any' ? '<h3>' + esc(L('Saved')) + '</h3>' + S.saved.map((s, i) => '<div class="row" style="gap:0">' + item('pickKept', i, savedIcon(s), s.name) + '<button class="item del" style="width:52px;min-height:56px;padding:0" data-do="forget" data-v="' + i + '" aria-label="' + esc(L('Remove') + ' ' + s.name) + '">' + icon('trash') + '</button></div>').join('') : '') +
    (P.hits && P.hits.length ? '<h3>' + esc(L('On this map')) + '</h3>' + P.hits.map((h, i) => item('pickFound', i, '', h.title, describe(h))).join('') : P.text && P.hits ? '<p class="note">' + esc(L('Nothing found on this map. Try an address, a street or the name of a place.')) + '</p>' : P.text ? '<p class="note row"><span class="spin"></span>' + esc(L('Looking around...')) + '</p>' : '');
}
async function pickerLook(text) {
  const P = picker, n = ++pickN; P.text = text.trim(); if (!P.text) { P.hits = []; pickerDraw(); return; }
  const c = M.middle(), R = S.route, near = P.what === 'to' && R && R.from ? R.from : fix && Math.abs(fix.lat - 33.7) < .6 ? fix : { lat: c.lat, lon: c.lng }, slow = setTimeout(() => { if (n === pickN && picker === P) { P.hits = null; pickerDraw(); } }, 250);
  const hits = await finder.ask('search', { text, near: { lat: near.lat, lon: near.lon }, limit: 25 }).catch(() => []); clearTimeout(slow);
  if (n === pickN && picker === P) { P.hits = hits; pickerDraw(); }
}
function picked(p) { const P = picker, d = P.done; $('sheet').close(); d(p); }
let AREAS = [];
const CITY = { work: 'Irvine', home: 'Irvine', open: 'Irvine', tustin: 'Tustin', lakeforest: 'Lake Forest', santaana: 'Santa Ana', costamesa: 'Costa Mesa', newportbeach: 'Newport Beach', huntington: 'Huntington Beach', fountainvalley: 'Fountain Valley', lagunabeach: 'Laguna Beach', lagunawoods: 'Laguna Woods', lagunahills: 'Laguna Hills', westminster: 'Westminster', gardengrove: 'Garden Grove', missionviejo: 'Mission Viejo', alisoviejo: 'Aliso Viejo', lagunaniguel: 'Laguna Niguel', villapark: 'Villa Park', orange: 'Orange', anaheim: 'Anaheim', fullerton: 'Fullerton', placentia: 'Placentia', yorbalinda: 'Yorba Linda', brea: 'Brea', lahabra: 'La Habra', buenapark: 'Buena Park', stanton: 'Stanton', cypress: 'Cypress', lapalma: 'La Palma', losalamitos: 'Los Alamitos', sealbeach: 'Seal Beach', sanclemente: 'San Clemente', danapoint: 'Dana Point', sanjuancapistrano: 'San Juan Capistrano', ranchosantamargarita: 'Rancho Santa Margarita' };
function areaList(text) { const q = text.trim().toLowerCase(); $('a-list').innerHTML = AREAS.map((a, i) => [a, i]).filter(([a]) => !q || (a.name + ' ' + a.city).toLowerCase().includes(q)).map(([a, i]) => item('area', i, '', a.name, a.city === a.name ? '' : a.city)).join(''); }
function savePlace(p, name) {
  const taken = ['house', 'work'].filter(savedAs), kinds = [['house', 'Home'], ['school', 'School'], ['work', 'Work'], ['star', 'Other']].filter(k => !taken.includes(k[0]));
  picker = null; saving = { p, icon: 'star' };
  sheet(L('Save place'), '<div class="body stack" style="gap:14px"><input class="name" id="s-name" value="' + esc(name) + '" aria-label="' + esc(L('Name')) + '" maxlength="60"><div class="kinds">' + kinds.map(([k, n]) => '<button data-do="saveKind" data-v="' + k + '" aria-pressed="' + (k === 'star') + '">' + solid(k) + esc(L(n)) + '</button>').join('') + '</div><button class="btn main" data-do="saveNow">' + esc(L('Save')) + '</button><p class="small quiet">' + esc(L('Saved places stay in this browser. Tap one on the first screen to get a route there.')) + '</p></div>', { focus: 's-name' });
}
let saving = null;
function about() {
  const p = t => '<p>' + esc(L(t)) + '</p>', part = (h, ...ps) => '<section><h3>' + esc(L(h)) + '</h3>' + ps.join('') + '</section>', fold = (h, ...ps) => '<details><summary>' + esc(L(h)) + '</summary><div class="in">' + ps.join('') + '</div></details>';
  sheet(L('About'), '<div class="body about"><section><p class="lead">' + esc(L('Made to help wheelchair users get around independently.')) + '</p>' + p('See how steep each sidewalk, path and crossing is before you go, and find routes that stay within your own limits, in 34 Orange County cities.') + '</section>' +
    '<section class="langs"><h3>' + icon('globe') + 'Language</h3><div>' + LANGS.map(([id, n]) => '<button data-do="lang" data-v="' + id + '" lang="' + id + '" aria-pressed="' + (LANG === id) + '">' + n + '</button>').join('') + '</div></section>' +
    part('Using the map', p('Zoom in and tap a sidewalk for its slope. The arrow there points uphill. Press and hold a spot to route from it or report a problem.'), p('The colors run from green, which is level, to red, which is your own uphill limit: 8.3% for a manual chair, 12.5% for a power chair, or the one you set under Custom. Anything steeper is dashed in dark red. Going down, routes allow a manual chair up to 10%.'), p('Thin lines are streets where no sidewalk was seen. Routes avoid them when there is a reasonable way around.'), p('Gray lines are new streets, built after the lidar surveys, so their slope is not known yet.'), p('Thin brown dashes are unpaved paths, trails and golf cart paths. Routes keep off them unless there is no other way.'), p('On a route, small labels mark the steep stretches: ↑ going up, ↓ going down.'), p('A route also tells you when the same way back is over your limit, and shows a restroom, accessible parking and buses near the destination.')) +
    part('Before you go', p('Slopes are estimates, not yet checked on the ground. The map can\'t see curb ramps, cross slope, broken pavement, construction or obstacles.'), p('Most of the sidewalks were found in lidar surveys and air photos, and nobody has confirmed them yet. A few may be missing or run in a slightly different place.')) +
    part('Report a problem', p('Found a wrong slope, a missing curb ramp or a blocked sidewalk? Tap that line on the map and choose Report a problem here, or press and hold the spot. The email fills in where it is.'), '<p><a href="mailto:' + MAIL + '?subject=OC%20Access%20Map%20feedback"' + (EMBED ? ' target="_blank" rel="noopener"' : '') + '>' + esc(L('Email us')) + '</a></p>') +
    '<section>' + fold('How slopes are measured', p('Each short piece of sidewalk gets its slope from the ground points of USGS lidar surveys, mostly flown in 2018 and 2023, fitted along the line. About 70% of sidewalks and paths use the lidar points themselves; the rest use the 1 m elevation models USGS made from them. About 30 miles of streets were built after the surveys, so their slope is not known yet.'), p('Under the ADA, a slope under 2% is level and 8.3% (1:12) is the steepest a ramp may be.'), p('How far to trust them: the sidewalks and paths were compared with a separate survey flown in 2011. Where the ground has stayed the same, 90% of the slopes agree within 1 percentage point and 98% within 2, and 99% of the pieces shown as steeper than 8.3% came out steeper than 7% there too. They have not been checked against measurements on the ground yet.'), p('On most bridges the slope comes from lidar points on the bridge itself. Where there are not enough of them, and where a path passes under a bridge, it comes from the ground on both sides instead.')) +
      fold('Where the sidewalks come from', p('OpenStreetMap has about 1,700 miles of sidewalks drawn here. For most other streets the map adds them itself: about 750 miles where OpenStreetMap only records that a street has one, and about 7,800 miles found in USGS lidar surveys of 2011 and 2018 and in public air photos of 2020, 2022 and 2024. The surveys show the shape and brightness of the edges of a street, the photos what lies beside it. These are called likely, because nobody has confirmed them yet.'), p('How far to trust them: where OpenStreetMap records which sides of a street have a sidewalk, 99 of 100 miles the map adds are right, and it finds 93 of 100 miles that are there. About 9 of 10 sidewalks came out within 6 feet of where they are drawn. Of 48 random places looked at in aerial photos, 42 were on a sidewalk, 1 was not and 5 were hard to tell.'), p('Where no sidewalk was seen, the map follows the street and says so. Crossings are added from corner to corner where sidewalks meet a street. Streets may have changed since the surveys and photos.')) +
      fold('Crossings and curb ramps', p('Zoom in to see a ring at each mapped crossing: green where OpenStreetMap records a curb ramp or a level curb, dashed green where a ramp is likely, red where a raised curb is recorded, gray where nothing is known. About one crossing in forty has its curb recorded so far.'), p('A ramp is called likely where nearly all crossings of the same kind have one: with walk signals, with a marked crosswalk, with yellow warning pads, recorded or seen in air photos, or in an area built after 1985. In a check against the corner lists of three cities, both corners had a ramp at 1,639 of 1,682 such crossings.')) +
      fold('Guidance', p('Times are estimates: about 2.2 mph on level ground, and slower on slopes, up or down, for a chair pushed by hand, less than half of that speed at 8%. Waiting at signals and resting are not included.') + p('Press Start on a route to be guided along it. The map follows your location, shows the next step, and warns you about steep stretches and raised curbs just ahead, out loud if you like. It works while this page is open.') + p('While you are guided, Send my spot makes a link with the spot where you are and the time. Whoever gets it sees that spot on the map.')) +
      (TOGETHER || APPLE || wide() && !installer ? '' : fold('Put the map on your home screen', p('It opens like an app, full screen.'), installer ? '<button class="btn m main" data-do="install">' + esc(L('Install')) + '</button>' : p('In Chrome, open the menu with the three dots and choose Add to Home screen.'))) +
      (OFFLINE ? fold('Use it without a connection', p('The parts of the map you have looked at open without a connection too. To have all 34 cities on this device, save the whole map once.'), '<div id="whole">' + wholeSays() + '</div>') : '') +
      fold('Data', p('Sidewalks, paths and crossings © OpenStreetMap contributors, available under the Open Database License.'), '<p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">openstreetmap.org/copyright</a></p>', p('Ground heights from the USGS 3D Elevation Program (public domain).'), p('Air photos from the USDA National Agriculture Imagery Program (public domain).'), p('Bus lines at the stops from the Orange County Transportation Authority, November 2026.'), p('House numbers of places outside the cities from the County of Orange\'s public address file, by way of the Overture Maps Foundation.')) +
      fold('Privacy', p('This page collects no personal data. Your location and saved places stay in this browser.') + p('When you share a route, the link itself holds the start, the destination and the slope limits. It goes only to the people you send it to.') + p('When you send where you are, the link itself holds that spot and the time. It goes only to the people you send it to, and it does not follow you.'), '<p><a href="privacy.html" target="_blank" rel="noopener">' + esc(L('Privacy policy')) + '</a></p>') + '</section>' +
    '<section><p style="margin-bottom:10px"><a href="' + STORE + '" target="_blank" rel="noopener">' + esc(L('Get the iPhone app')) + '</a></p><p style="color:var(--ink)">' + esc(L('Developed by Aidan Lee')) + '</p>' + p('Independent Access Project, SCI Forward') + p('Inspired by AccessMap from the Taskar Center for Accessible Technology, University of Washington.') + '<p>© 2026 Aidan Lee</p></section></div>');
}
let toastT = 0;
function toast(t) { const b = $('toast'); b.textContent = t; b.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { b.hidden = true; }, 5200); }

/* ---------- what the buttons do ---------- */
const DO = {
  photo() {                                     // for this visit only: the drawn map is the one that opens, and photos use data
    if (!M) return;
    if (!S.photo && navigator.onLine === false) { toast(L('Satellite photos need an internet connection.')); return; }
    S.photo = !S.photo; photoTold = false; M.setPhoto(S.photo); words(); draw();
  },
  about, zoom: v => M.zoomBy(+v), saveWhole,
  async install() { const e = installer; if (!e) return; installer = null; if ($('sheet').open) $('sheet').close(); e.prompt(); await Promise.resolve(e.userChoice).catch(() => {}); if (view() === 'home') draw(); },
  noInstall() { keep.set('iam-noinstall', '1'); draw(); },
  areas() { sheet(L('Areas'), box('a-q', 'City') + '<div class="list" id="a-list"></div>', { focus: 'a-q' }); areaList(''); },
  area(v) { const a = AREAS[+v], b = a.box; $('sheet').close(); M.fit([b[1], b[0], b[3], b[2]], { more: 10 }); if (!EMBED) history.replaceState(history.state, '', '#' + a.slug); },
  async myspot() { try { const p = await here(); M.go(p.lon, p.lat, { zoom: 15.4, duration: 900 }); } catch (e) { toast(String(e)); } },
  closeSheet() { $('sheet').close(); },
  /* the name at the top: back to the first screen and the whole map. While guided it asks first. */
  goHome() {
    if (S.nav && !S.nav.arrived) { sheet(L('End guidance and go back to the first screen?'), '<div class="body"><div class="pair"><button class="btn wide" data-do="closeSheet">' + esc(L('Cancel')) + '</button><button class="btn end wide" data-do="leaveNav">' + esc(L('End')) + '</button></div></div>'); return; }
    if (S.nav) nav.stop();
    asked++; reached++; forgetSent(); stopPlay(); $('menu').hidden = true;
    S.where = S.route = S.reach = S.card = null;
    M.showRoute(null); M.showMark(null); M.showReach(null); M.showPerson(null); M.showEnds(); M.showDot(null);
    draw(); M.fit(COUNTY);
  },
  leaveNav() { $('sheet').close(); if (S.nav) nav.stop(); DO.goHome(); },
  chair(v) {
    const again = S.chair === v; S.chair = v; keep.set('iam-chair', v);
    if (!again) { [S.up, S.down] = limitsOf(v); limitsChanged(); draw(); }
    if (v === 'custom' && view() === 'home') sheet(L('My limits'), '<div class="body stack"><p class="quiet" style="font-size:15px">' + esc(L('The steepest slope you want to take. The map\'s colors and your routes follow it.')) + '</p>' + sliders() + '<p class="small quiet">' + esc(L('8.3% (1:12) is the steepest a ramp may be under the ADA.')) + '</p></div>');
  },
  where() { S.where = { start: null, editing: false, startOnMap: blocked, typing: false, text: '', startText: '', hits: [], message: '' }; const seen = fix && M && M.visible(fix.lon, fix.lat); draw(); if (seen && !M.visible(fix.lon, fix.lat)) M.go(fix.lon, fix.lat, { duration: 400 }); if (wide()) $('w-end').focus(); finder.ask('places').catch(() => {}); warm(); },
  closeWhere() { if (!wide() && typingWhere()) { S.where.editing = false; DO.lower(); return; } S.where = null; M.showEnds(); draw(); },
  editStart() { Object.assign(S.where, { editing: true, startOnMap: false, startText: '', hits: [], message: '' }); draw(); $('w-start').focus(); },
  keepStart() { const w = S.where; w.editing = false; w.startOnMap = blocked && !w.start; w.startText = ''; w.hits = []; draw(); if (w.text) look(w.text, w.start); },
  clearEnd() { S.where.text = ''; S.where.hits = []; $('w-end').value = ''; draw(); $('w-end').focus(); },
  async startHere() { const w = S.where; w.message = L('Finding your location...'); draw(); try { await here(); w.start = null; w.message = ''; M.showEnds(); DO.keepStart(); if (wide()) $('w-end').focus(); else DO.lower(); } catch (e) { w.message = String(e); draw(); } },
  pickHit(v) { const h = S.where.hits[+v]; DO.took({ name: h.title, lat: h.lat, lon: h.lon }, true); },
  pickSaved(v) { DO.took(place(S.saved[+v]), true); },
  // a tap on the map can set the start first; a place from the list belongs to the box it was typed in
  took(p, list) { const w = S.where; if (!w.editing && (list || !w.startOnMap)) { plan(w.start, p); return; } w.start = p; M.showEnds(p, null); DO.keepStart(); if (wide()) $('w-end').focus(); else DO.lower();
    if (!M.visible(p.lon, p.lat) || M.map.getZoom() < 13.5) setTimeout(() => { if (S.where === w) M.go(p.lon, p.lat, { zoom: Math.max(14.6, M.map.getZoom()), duration: 900 }); }, 80);          // the destination is often close by
  },
  chip(k) { const s = savedAs(k); if (s) plan(S.where.start, place(s)); else choose(k, k === 'house' ? 'Home' : 'Work', p => { const start = S.where && S.where.start; DO.setKept(k, p); plan(start || null, { ...p, name: L(k === 'house' ? 'Home' : 'Work') }); }); },
  setKept(k, p) { S.saved = S.saved.filter(q => q.icon !== k); S.saved.push({ name: L(k === 'house' ? 'Home' : 'Work'), la: p.lat, lo: p.lon, icon: k }); storeSaved(); },
  endOnMap() { Object.assign(S.where, { editing: false, startText: '', hits: [], startOnMap: false }); draw(); },
  startOnMap() { const w = S.where; Object.assign(w, { editing: false, startText: '', startOnMap: true }); DO.lower(); },
  /** Back to the low panel, with the map above it. */
  lower() { const w = S.where; Object.assign(w, { typing: false, text: '', hits: [], message: '' }); if (blocked && !w.start) w.startOnMap = true; looking++; if (document.activeElement) document.activeElement.blur(); $('w-end').value = ''; draw(); },
  reach() { openReach(null); },
  example() { S.where = null; S.route = newRoute({ from: { name: 'Woodbury Community Park', lat: 33.69749, lon: -117.75165 }, to: { name: 'Crean Lutheran High School', lat: 33.70393, lon: -117.73054 } }); find(); },
  goSaved(v) { S.card = null; plan(null, place(S.saved[+v])); },
  addPlace(v) { if (v === 'any') choose('any', 'Add a place', async p => savePlace(p, p.name === L('My location') ? await finder.ask('address', { lat: p.lat, lon: p.lon }).catch(() => '') || L('Saved place') : p.name)); else choose(v, v === 'house' ? 'Home' : 'Work', p => { DO.setKept(v, p); draw(); }); },
  closeRoute() { asked++; forgetSent(); stopPlay(); S.route = null; M.showRoute(null); M.showMark(null); M.showEnds(); M.showDot(null); if (S.reach && S.reach.area) { M.showReach(S.reach.area); M.showPerson(S.reach.start, S.chair === 'power'); } draw(); if (S.reach && M.reachBox) M.fit(M.reachBox, { more: 18 }); },
  goAnyway() { S.route.long = spotOf(S.route.to); find(); }, again() { find(); }, allowStreets() { S.avoid = false; find(); },
  tune() { S.route.editing = true; DO.chair('custom'); },
  editRoute() { S.route.editing = true; draw(); }, fold() { S.route.editing = false; draw(); M.fitRoute(); },
  pickEnd(k) { choose(k, k === 'from' ? 'Start' : 'Destination', p => { forgetSent(); S.route[k] = p; find(); }, { onMap: true }); },
  swap() { const R = S.route; forgetSent(); [R.from, R.to] = [R.to, R.from]; find(); },
  cancelPick() { const R = S.route; R.pick = null; if (!R.from && !R.to || !R.to && !R.r) { DO.closeRoute(); return; } if (R.r) draw(); else find(); },
  pickOnMap(k) { S.route.pick = k; draw(); },                    // the old one stays until the map is clicked
  saveTo() { const t = S.route.to; savePlace(t, t.name); },
  steps() { sheet(L('Steps'), stepList()); const h = $('s-here'); if (h) h.scrollIntoView({ block: 'center' }); },
  step(v) { const s = S.route.r.words[+v]; $('sheet').close(); if (S.nav) S.nav.follow = false; scrub(s.at); const [x, y] = S.route.r.line[s.at]; M.go(x, y, { zoom: Math.max(16, M.map.getZoom()) }); },
  play() { if (S.route.playing) stopPlay(true); else startPlay(); },
  tall() { S.route.tall = !S.route.tall; draw(); }, showAll() { stopPlay(); S.route.only = false; draw(); },
  startNav() { nav.start(); }, endNav() { nav.stop(); S.route.scrub = null; M.showDot(null); draw(); M.map.easeTo({ bearing: 0, duration: 0 }); M.fitRoute(); },
  voice() { S.nav.voice = !S.nav.voice; keep.set('iam-voice', S.nav.voice ? '1' : '0'); if (!S.nav.voice && window.speechSynthesis) speechSynthesis.cancel(); draw(); },
  north() { S.nav.north = !S.nav.north; keep.set('iam-north', S.nav.north ? '1' : '0'); S.nav.follow = true; draw(); nav.look(); }, follow() { S.nav.follow = true; S.route.scrub = null; M.showDot(null); nav.look(true); },
  nearHit(i) { const p = S.route.near[+i]; stopPlay(true); M.showMark(p, nearSays(p), NEAR[p.kind][0]); draw();
    const b = S.route.to; M.fit([Math.min(p.lon, b.lon), Math.min(p.lat, b.lat), Math.max(p.lon, b.lon), Math.max(p.lat, b.lat)], { more: 78, duration: 700 }); },     // the destination too, so it is clear where the place is from there
  share() {
    const R = S.route, text = (minutes(R.r) < 120 ? LF('Wheelchair route, %@, about %ld min', distance(R.r.meters), minutes(R.r)) : LF('Wheelchair route, %@, about %@ hr', distance(R.r.meters), hours(minutes(R.r)))) + (named(R.from) && named(R.to) ? ': ' + LF('%@ to %@', R.from.name, R.to.name) : '');
    return DO.send(text, tripLink(R), 'Share this route');
  },
  /** While guiding: the spot where the person is now, for family or a friend. A fresh fix if one comes within three seconds, or else the last one with its own time. */
  async sendSpot() {
    const N = S.nav, p = await Promise.race([locate().catch(() => null), new Promise(ok => setTimeout(ok, 3000, null))]) || N && N.at;
    if (p) DO.send(LF('I\'m here. Time: %@', clock(p.t)), spotLink(p), 'Send where I am');
  },
  async send(text, url, title) {
    if (navigator.share && !EMBED) try { await navigator.share({ title: 'OC Access Map', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + '\n' + url); toast(L('Link copied. Paste it into a message.')); } catch (e) { sheet(L(title), '<div class="body stack"><p class="quiet" style="font-size:15px">' + esc(L('Copy this link into a message.')) + '</p><textarea class="copy" readonly rows="5">' + esc(url) + '</textarea></div>'); document.querySelector('.copy').select(); }
  },
  /** After arriving: from here to where the trip started. */
  goBack() {
    const { at, home } = S.nav, to = S.route.to;
    nav.stop(); M.map.easeTo({ bearing: 0, duration: 0 });
    plan(at ? { name: L('My location'), lat: at.lat, lon: at.lon } : to, home.name === L('My location') ? { ...home, name: L('Where you started') } : home);
  },
  /** Between the gentler way and the shorter one. */
  otherWay() {
    const R = S.route, o = R && R.other; if (!o) return;
    R.other = { r: R.r, extra: R.extra }; R.r = o.r; R.extra = o.extra; R.status = statusOf(R.r);
    stopPlay(); R.scrub = null; R.only = false; M.showDot(null); M.showRoute(R.r, S.up, S.down); draw(); M.fitRoute();
  },
  async reroute() { try { const p = await here(); if (S.nav && S.route) { S.nav.was = S.nav.was || S.route.from; S.nav.no = ''; S.route.from = { name: L('My location'), lat: p.lat, lon: p.lon }; find({ same: true }); } } catch (e) { toast(String(e)); } },
  closeReach() { reached++; S.reach = null; M.showReach(null); M.showPerson(null); draw(); }, miles(v) { S.reach.miles = +v; reach(); },
  reachStart() { choose('here', 'Start', p => openReach(p)); }, reachPick() { S.reach.pick = true; S.reach.message = ''; draw(); }, reachKeep() { S.reach.pick = false; S.reach.message = ''; draw(); },
  places(k) { const l = reachable(k), t = k ? REACH.find(x => x[0] === k)[1] : 'All places'; DO.list = l; sheet(L(t), '<div class="list">' + l.slice(0, 400).map((q, i) => item('reachGo', i, '', q.name, distance(q.meters) + ' · ' + L(KIND[q.kind] || 'Place') + wheels(q))).join('') + '</div>'); },
  reachGo(v) { const q = DO.list[+v]; $('sheet').close(); plan(S.reach.start, { name: q.name, lat: q.lat, lon: q.lon }); },
  closeCard() { if (S.card && S.card.what === 'here') forgetSent(); S.card = null; M.showMark(null); draw(); },
  async spotFrom() { const c = S.card; setEnd('from', await spot(c)); }, async spotTo() { const c = S.card; setEnd('to', await spot(c)); },
  async heldFrom() { $('menu').hidden = true; setEnd('from', await spot(held)); }, async heldTo() { $('menu').hidden = true; setEnd('to', await spot(held)); }, heldReport() { $('menu').hidden = true; },
  async heldSave() { $('menu').hidden = true; const p = held; savePlace(p, await finder.ask('address', { lat: p.lat, lon: p.lon }).catch(() => '') || L('Saved place')); },
  async pickHere() { const P = picker; P.message = L('Finding your location...'); pickerDraw(); try { const p = await here(); if (picker === P) picked({ name: L('My location'), lat: p.lat, lon: p.lon }); } catch (e) { if (picker === P) { P.message = String(e); pickerDraw(); } } },
  pickMap() { const k = picker.what; $('sheet').close(); DO.pickOnMap(k); }, pickFound(v) { const h = picker.hits[+v]; picked({ name: h.title, lat: h.lat, lon: h.lon }); }, pickKept(v) { picked(place(S.saved[+v])); },
  forget(v) { S.saved.splice(+v, 1); storeSaved(); pickerDraw(); draw(); },
  saveKind(v, b) { saving.icon = v; for (const q of b.parentElement.children) q.setAttribute('aria-pressed', q === b); },
  saveNow() { const n = $('s-name').value.trim() || L('Saved place'); S.saved.push({ name: n.slice(0, 60), la: saving.p.lat, lo: saving.p.lon, icon: saving.icon }); storeSaved(); $('sheet').close(); draw(); },
  async lang(v) { keep.set('iam-lang', v); await language(v); $('sheet').close(); if (S.route && S.route.r) S.route.r.words = stepWords(S.route.r, S.route.to.name); words(); draw(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!$('menu').hidden && !e.target.closest('#menu')) $('menu').hidden = true;
  if (!b || b.disabled) return;
  if (b.tagName !== 'A') e.preventDefault();
  DO[b.dataset.do](b.dataset.v, b);
});
document.addEventListener('change', e => { if (e.target.id === 'avoid') { S.avoid = e.target.checked; find(); } });
let photoTold = false;
const noPhoto = () => { if (!photoTold) { photoTold = true; toast(L(navigator.onLine === false ? 'Satellite photos need an internet connection.' : 'Some satellite photos could not be loaded.')); } };      // the drawn map shows through
function words() { $('credit').innerHTML = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' + (wide() ? ' · ' + esc(L('Slopes')) + ' USGS lidar' : '') + (S.photo ? ' · ' + esc(L('Photos')) + ' USDA, USGS' : ''); }

/* ---------- start ---------- */
(async () => {
  if (EMBED && !/[?&]site/.test(location.search) && (innerWidth < 760 || innerHeight < 480)) {      // a small frame inside another page: a door to the map instead
    document.body.insertAdjacentHTML('beforeend', '<div class="door"><img src="preview.webp" alt=""><div><b>OC Access Map</b><p>Sidewalk slopes and wheelchair routes in 34 Orange County cities.</p><nav><a class="btn main" href="' + FULL + '" target="_blank" rel="noopener">Open the map</a>' + (APPLE ? '<a class="btn" href="' + STORE + '" target="_blank" rel="noopener">Get the iPhone app</a>' : '') + '</nav></div></div>');
    return;
  }
  await language(wantedLanguage());
  words(); draw();
  { let gl = null; try { const c = document.createElement('canvas'); gl = c.getContext('webgl2') || c.getContext('webgl'); } catch (e) { gl = null; } if (!gl) { location.replace('classic.html' + location.hash); return; } }      // the old map draws without it
  let last = null; try { last = JSON.parse(keep.get('iam-spot') || 'null'); } catch (e) { last = null; }
  const pad = $('panel').getBoundingClientRect(), room = wide() ? { top: 24, right: 70, bottom: 30, left: pad.right + 20 } : { top: 70, right: 12, bottom: Math.min(innerHeight * .5, innerHeight - pad.top + 30), left: 12 };
  try {
    M = new AccessMap($('map'), { limit: S.up / 100, tap: e => tapped(e).catch(err => { console.warn(err); toast(L('The map data could not be loaded. Check your connection and try again.')); }), hold, drag() { if (S.nav) S.nav.follow = false; $('menu').hidden = true; }, moved() { const c = M.middle(); keep.set('iam-spot', JSON.stringify([+c.lng.toFixed(5), +c.lat.toFixed(5), +M.map.getZoom().toFixed(2)])); }, fitPad: room, noPhoto });
  } catch (e) { console.warn(e); location.replace('classic.html' + location.hash); return; }
  measure();
  drawer.ready.then(j => { AREAS = j.areas.map(a => ({ ...a, city: CITY[a.kind] || 'Orange County' })).sort((a, b) => a.name.localeCompare(b.name)); jump(last); }).catch(() => toast(L('The map data could not be loaded. Check your connection and try again.')));
  function jump(back) {
    let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch (e) { /* as it is */ }
    const a = AREAS.find(q => q.slug === h);
    if (sentTrip()) openSent(); else if (a) M.fit([a.box[1], a.box[0], a.box[3], a.box[2]], { more: 10, now: true }); else if (back && !h && back.length === 3 && back[2] > 9.6) M.go(back[0], back[1], { zoom: back[2], duration: 0 });
  }
  addEventListener('hashchange', () => jump(null));
  M.map.once('idle', () => setTimeout(() => keepOffline().catch(e => console.warn(e)), 1500));
  if (EMBED) {                                  // inside a page the wheel scrolls the page until the map is clicked
    const w = $('wheel'); let t = 0; M.map.scrollZoom.disable();
    $('map').addEventListener('wheel', () => { if (M.map.scrollZoom.isEnabled()) return; w.textContent = L('Click the map to zoom with the wheel'); w.hidden = false; clearTimeout(t); t = setTimeout(() => { w.hidden = true; }, 1200); }, { passive: true });
    document.addEventListener('pointerdown', e => { if (e.target.closest('#map')) { M.map.scrollZoom.enable(); w.hidden = true; } });
    document.addEventListener('pointerleave', () => M.map.scrollZoom.disable());
  }
})();
new ResizeObserver(() => { measure(); if ($('graph')) graph(); }).observe($('panel'));
addEventListener('resize', () => { words(); if (shown === 'nav') draw(); else measure(); });
if (window.visualViewport) visualViewport.addEventListener('resize', () => { const k = innerHeight - visualViewport.height; document.documentElement.style.setProperty('--kb', k > 120 ? k + 'px' : '0px'); });
$('panel').addEventListener('wheel', e => { const s = e.target.closest('.short'); if (s && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
