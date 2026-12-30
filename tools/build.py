"""Puts version stamps on the web map and writes the version for sciforward.org.  python3 tools/build.py [folder]
Every file the page loads is asked for with ?v=<stamp>, so browsers never mix an old file with a new one."""
import hashlib,json,os,re,sys
R=sys.argv[1] if len(sys.argv)>1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T=os.path.dirname(os.path.abspath(__file__))
# d/files.json: every part of the map with its size and a mark of its content, for those who save the whole map on their device
L={}
for d,_,fs in sorted(os.walk(os.path.join(R,'d'))):
    for f in sorted(fs):
        n=os.path.relpath(os.path.join(d,f),os.path.join(R,'d')).replace(os.sep,'/')
        if n!='files.json': b=open(os.path.join(d,f),'rb').read(); L[n]=[len(b),hashlib.sha1(b).hexdigest()[:8]]
json.dump(L,open(os.path.join(R,'d','files.json'),'w'),separators=(',',':'))
h=hashlib.sha1()
for d,_,fs in sorted(os.walk(R)):
    rel=os.path.relpath(d,R)
    if rel.split(os.sep)[0] in ('.git','data','tools'): continue
    for f in sorted(fs):
        if rel=='.' and f not in ('index.html','app.css','app.js','map.js','ramp.js','chair.js','engine.js','maplibre-gl.js','icon.png'): continue
        b=open(os.path.join(d,f),'rb').read()
        if f=='index.html': b=re.sub(rb'\?v=[0-9a-f]{8}',b'',b)
        h.update((rel+'/'+f).encode()); h.update(b)
v=h.hexdigest()[:8]
p=os.path.join(R,'index.html'); s=re.sub(r'\?v=[0-9a-f]{8}','',open(p,encoding='utf-8').read())
s=re.sub(r'(src|href)="((?:app|map|ramp|chair|maplibre-gl)\.(?:js|css))"',lambda m:f'{m.group(1)}="{m.group(2)}?v={v}"',s); open(p,'w',encoding='utf-8').write(s)
open(os.path.join(R,'site.html'),'w',encoding='utf-8').write(open(os.path.join(T,'site_page.html'),encoding='utf-8').read().replace('%VERSION%',v)); open(os.path.join(R,'site-version.txt'),'w').write(v+'\n'); print('version',v)
