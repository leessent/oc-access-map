"""Builds site-map.html (the map as shown inside sciforward.org/access-map) and site.html (the frame around it) from index.html.
Run it after every change to index.html:  python3 tools/make_site.py"""
import os,re
D=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
t=open(D+'/index.html',encoding='utf-8').read();head=open(D+'/tools/site_head.html',encoding='utf-8').read();foot=open(D+'/tools/site_foot.html',encoding='utf-8').read()
def r(a,b):
    global t
    assert t.count(a)==1,('found %d times'%t.count(a),a[:90]);t=t.replace(a,b)
def cut(a,b,new):
    """replace everything from a up to and with b"""
    global t
    assert t.count(a)==1,(t.count(a),a[:90]);i=t.index(a);j=t.index(b,i)+len(b);t=t[:i]+new+t[j:]
r('<html data-theme="light">','<html lang="en" data-theme="light">')
r('</head><body>\n','\n')
t=re.sub(r'<link[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\n','',t)
cut('<div class="launcher" id="launcher" hidden>','<div class="app">\n',head)
cut('      <h1>Orange County Access Map</h1>','        <select id="village"></select>\n      </label>\n','<label class="f city" for="village">Area<select id="village"><option>Irvine</option></select></label>\n')
r('      <h2 id="h-route">Find a route</h2>','      <div class="subhead"><h2 id="h-route">Find a route</h2><button type="button" class="sample" id="sample" hidden>Try a sample route</button></div>')
r('placeholder="Address, place or village"','placeholder="Address or place"');r('placeholder="Where to? Address or place"','placeholder="Address or place"')
r('      <h2>Route</h2>','      <div class="subhead"><h2>Route</h2><button class="back-route" type="button" id="edit-route">Edit route</button></div>')
# the note and the footer go right before the scripts
m=re.search(r'\n<script[^>]*src="[^"]*leaflet[^"]*"[^>]*></script>',t);k=t.rindex('<script type="application/json"',0,m.start()) if '<script type="application/json"' in t[:m.start()] else m.start()+1
k=min([x.start() for x in re.finditer(r'<script[^>]*(?:application/json|src=)',t) if x.start()>t.index('id="edit-route"')]);t=t[:k]+foot+'\n'+t[k:]
cut('if (EMBED && (innerWidth < 820','  return;\n}\n','')
cut("  let saved = null; try { saved = localStorage.getItem('iam-view')",'\n','  const saved = null;\n')
r("RID = inReg(saved, VBYSLUG.get(h).group) ? saved : VBYSLUG.get(h).group;","RID = VBYSLUG.get(h).group;")
r("const v = villageAt(33.700, -117.745) || VLIST[0]; VSEL = v.slug; RID = v.group; FIRST_OV = true;","const v = VBYSLUG.get('woodbury') || VLIST[0]; VSEL = v.slug; RID = v.group;")
r("{ const sel = $('village');\n","{ const sel = $('village'); sel.replaceChildren();\n")
r("      if (loaded.length) {   //","      if (loaded.length && !WHOLE) {   //")
r("!box || window.matchMedia('(max-width: 820px)').matches || panel","!box || panel")
cut("    '<p class=\"hint\" style=\"margin-top:8px\">Slopes are estimated from USGS lidar",'\n',"    '<p class=\"outlook\">Slopes are estimates. Check the route for barriers before you go.' + (WHOLE ? '' : ' Local data only. Selecting All 34 cities may change the route.') + '</p>' +\n")
r("(curbs.raised ? ' warn'","(curbs.unknown || curbs.raised ? ' warn'")
r("p.push(c.unknown + ' not recorded');","p.push(c.unknown + (c.unknown === 1 ? ' crossing with no curb information' : ' crossings with no curb information'));")
r("'Curbs: ' + p.join","'Curb check \u00b7 ' + p.join")
i=t.index("if (FIRST_OV) map.setView(");t=t[:i]+"""// The site can start this page before its frame has a size. Hold the wanted view until there is room for it.
{ const fit0 = map.fitBounds.bind(map), view0 = map.setView.bind(map), small = () => { const s = map.getSize(); return s.x < 60 || s.y < 60; };
  let owed = null;
  map.setView = (c, z, o) => { owed = null; return view0(c, z, o); };
  map.fitBounds = (b, o) => { if (!small()) return fit0(b, o); view0(L.latLngBounds(b).getCenter(), 13, { animate: false }); owed = [b, o]; return map; };
  new ResizeObserver(() => { map.invalidateSize({ animate: false, debounceMoveend: true }); if (owed && !small()) { const [b, o] = owed; owed = null; fit0(b, Object.assign({}, o, { animate: false })); } }).observe(map.getContainer()); }
"""+t[i:]
r("if (iSchool >= 0 && iTJ >= 0) { setEnd('from', poiSpec(iSchool)); setEnd('to', poiSpec(iTJ)); maybeRoute(); }\nelse renderMessage('Pick a start and a destination to see a route.');",
"""if (iSchool >= 0 && iTJ >= 0 && area === 'Irvine') {
  $('sample').hidden = false;
  $('sample').onclick = () => { setEnd('from', poiSpec(iSchool)); setEnd('to', poiSpec(iTJ)); maybeRoute(true); };
}
$('edit-route').onclick = () => { document.querySelector('.panel').scrollTop = 0; $('from-q').focus({ preventScroll: true }); };
renderMessage('Choose a start and destination to see the route.');""")
r('<title>','<meta name="robots" content="noindex"><link rel="canonical" href="https://leessent.github.io/oc-access-map/">\n<title>')
r("""  location.hash = reg ? reg.id : target.slug;
  location.reload();
""","""  const h = '#' + (reg ? reg.id : target.slug);
  try { if (window.parent !== window && window.parent.ocamOpen) { window.parent.ocamOpen(h, String(window.name)); return; } } catch (e) { /* not inside site.html */ }
  location.hash = h;
  location.reload();
""")
r("const xingsP = getJSON(","requestAnimationFrame(() => requestAnimationFrame(() => { try { window.parent.ocamReady(); } catch (e) { /* not inside site.html */ } }));\nconst xingsP = getJSON(")
open(D+'/site-map.html','w',encoding='utf-8').write(t);print('site-map.html',len(t))
# Google Sites shows a blank box as soon as a page inside it navigates or reloads. site.html never does:
# each area opens in a new frame, and the old frame goes away once the new one is there.
shell="""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><link rel="canonical" href="https://leessent.github.io/oc-access-map/">
<title>Orange County Access Map</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body>
<script>
let shown = null, V = '%s';
window.ocamOpen = (hash, name) => {
  const f = document.createElement('iframe');
  f.title = 'Orange County Access Map'; f.allow = 'geolocation; fullscreen; clipboard-write'; if (name) f.name = name;
  f.src = 'site-map.html?v=' + V + (hash || '');
  const swap = () => { for (const q of document.querySelectorAll('iframe')) if (q !== shown) q.remove(); };   // the old map stays in front until the new one has something to show
  window.ocamReady = swap; f.onload = () => setTimeout(swap, 1500);
  shown = f; document.body.prepend(f);
};
// Browsers keep this small page for up to 10 minutes. Ask which map is the newest one, so an update shows on the next visit
Promise.race([fetch('site-version.txt?t=' + Date.now(), { cache: 'no-store' }).then(q => q.ok ? q.text() : ''), new Promise(go => setTimeout(go, 1500, ''))]).catch(() => '')
  .then(v => { if (/^[0-9a-f]{8}$/.test(String(v).trim())) V = v.trim(); ocamOpen(location.hash, ''); });
</script></body></html>
"""
import hashlib
ver=hashlib.sha1(t.encode()).hexdigest()[:8];open(D+'/site-version.txt','w').write(ver+'\n')
open(D+'/site.html','w',encoding='utf-8').write(shell.replace('%s',ver));print('site.html written')
