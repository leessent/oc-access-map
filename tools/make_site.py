"""Builds site.html (the map as shown inside sciforward.org/access-map) from index.html.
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
i=t.index("if (FIRST_OV) map.setView(");t=t[:i]+"new ResizeObserver(() => map.invalidateSize({ animate: false, debounceMoveend: true })).observe(map.getContainer());\n"+t[i:]
r("if (iSchool >= 0 && iTJ >= 0) { setEnd('from', poiSpec(iSchool)); setEnd('to', poiSpec(iTJ)); maybeRoute(); }\nelse renderMessage('Pick a start and a destination to see a route.');",
"""if (iSchool >= 0 && iTJ >= 0 && area === 'Irvine') {
  $('sample').hidden = false;
  $('sample').onclick = () => { setEnd('from', poiSpec(iSchool)); setEnd('to', poiSpec(iTJ)); maybeRoute(true); };
}
$('edit-route').onclick = () => { document.querySelector('.panel').scrollTop = 0; $('from-q').focus({ preventScroll: true }); };
renderMessage('Choose a start and destination to see the route.');""")
r('<title>','<meta name="robots" content="noindex"><link rel="canonical" href="https://leessent.github.io/oc-access-map/">\n<title>')
open(D+'/site.html','w',encoding='utf-8').write(t);print('site.html',len(t))
