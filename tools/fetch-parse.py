"""Turn OpenStreetMap extracts (osm/*.osm, downloaded by hand) into osm/a.json.
Then: python3 tools/build-world.py osm/a.json public/data/world.json"""
import xml.etree.ElementTree as ET,glob,json,pickle
from concurrent.futures import ProcessPoolExecutor
def one(f):
    N={};W={};R={}
    for _,e in ET.iterparse(f):
        if e.tag=='node':
            N[e.get('id')]=(float(e.get('lat')),float(e.get('lon')),{t.get('k'):t.get('v') for t in e.findall('tag')});e.clear()
        elif e.tag=='way':
            W[e.get('id')]=([n.get('ref') for n in e.findall('nd')],{t.get('k'):t.get('v') for t in e.findall('tag')});e.clear()
        elif e.tag=='relation':
            R[e.get('id')]=([(m.get('type'),m.get('ref'),m.get('role')) for m in e.findall('member')],{t.get('k'):t.get('v') for t in e.findall('tag')});e.clear()
    return N,W,R
if __name__=='__main__':
    N={};W={};R={}
    with ProcessPoolExecutor() as p:
        for a,b,c in p.map(one,sorted(glob.glob('osm/*.osm'))):N.update(a);W.update(b);R.update(c)
    out=[]
    for i,(ns,t) in W.items():
        if t: out.append({'type':'way','id':i,'tags':t,'geometry':[{'lat':N[n][0],'lon':N[n][1]} for n in ns if n in N]})
    for i,(ms,t) in R.items():
        if t.get('natural')=='water' or t.get('golf') or t.get('leisure'):
            for ty,r,ro in ms:
                if ty=='way' and r in W: out.append({'type':'way','id':r,'tags':{**t,'role':ro},'geometry':[{'lat':N[n][0],'lon':N[n][1]} for n in W[r][0] if n in N]})
    for i,(a,b,t) in N.items():
        if t: out.append({'type':'node','id':i,'lat':a,'lon':b,'tags':t})
    json.dump({'elements':out},open('osm/a.json','w'))
