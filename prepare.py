import csv,json,zipfile,io,sys,math
from collections import defaultdict
z=zipfile.ZipFile(sys.argv[1])
def rows(name):
    return csv.reader(io.TextIOWrapper(z.open(name+'.txt'),encoding='utf-8-sig').read() .splitlines()[1:])
def point(lon,lat):
    x=(float(lon)+73.9857)*844
    y=(float(lat)-40.7484)*1111
    return [round(.875*x-.484*y,3),round(-.484*x-.875*y,3)]
polys=sorted([p[0] for f in json.load(open(sys.argv[2]))['features'] if f['properties']['BoroCode']==1 for p in f['geometry']['coordinates']],key=len,reverse=True)
land=[[point(*p) for p in poly] for poly in polys[:5]]
def inside(x,y):
    return sum((b>y)!=(d>y) and x<a+(c-a)*(y-b)/(d-b) for (a,b),(c,d) in zip(land[0],land[0][1:]))%2
stations={}
for i,n,lat,lon,t,parent in rows('stops'):
    p=point(lon,lat)
    if t=='1' and (inside(*p) or i in ('106','B06')): stations[i]=[n,*p,[]]
shapes=defaultdict(list)
for s,_,lat,lon in rows('shapes'): shapes[s].append(point(lon,lat))
trips={i:[r,h,s,[]] for r,i,day,h,d,s in rows('trips') if day=='Weekday'}
def seconds(t):
    h,m,s=map(int,t.split(':'))
    return h*3600+m*60+s
for i,k,a,d,_ in rows('stop_times'):
    if i in trips and k[:-1] in stations:
        r,h,s,seq=trips[i]
        k=k[:-1]
        if r not in stations[k][3]: stations[k][3].append(r)
        seq.append([k,seconds(a),seconds(d)])
patterns={}
runs=[]
for r,h,s,seq in trips.values():
    if not seq: continue
    key=(r,h,s,tuple(k for k,a,d in seq))
    if key not in patterns:
        path=shapes[s]
        idx=[min(range(len(path)),key=lambda j:math.dist(path[j],stations[k][1:3])) for k,a,d in seq]
        assert idx==sorted(idx)
        path=path.copy()
        for (k,a,d),j in zip(seq,idx): path[j]=stations[k][1:3]
        patterns[key]=[len(patterns),[r,h,path[idx[0]:idx[-1]+1],[[k,j-idx[0]] for (k,a,d),j in zip(seq,idx)]]]
    runs.append([patterns[key][0],*[v for k,a,d in seq for v in (a,d)]])
print(len(stations),[i for i,v in stations.items() if not v[3]],len(runs),sorted(set(k[0] for k in patterns)))
json.dump(dict(land=land,stations=stations,patterns=[v for i,v in patterns.values()],runs=runs),open('public/mta.json','w'),separators=(',',':'))
