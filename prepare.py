import gzip,csv,json,zipfile,io,sys,math
from collections import defaultdict
z=zipfile.ZipFile(sys.argv[1])
def rows(name):
    return csv.reader(io.TextIOWrapper(z.open(name+'.txt'),encoding='utf-8-sig').read() .splitlines()[1:])
def point(lon,lat):
    x=(float(lon)+73.9857)*844
    y=(float(lat)-40.7484)*1111
    return [round(.875*x-.484*y,3),round(-.484*x-.875*y,3)]
# Keep Manhattan first for the denser Midtown model. Simplify shorelines in map units.
def simplify(points,tolerance=.14):
    if len(points)<3: return points
    (x,z),(a,b)=points[0],points[-1]
    dx,dz=a-x,b-z
    def distance(p):
        u,v=p
        f=max(0,min(1,((u-x)*dx+(v-z)*dz)/(dx*dx+dz*dz or 1)))
        return math.hypot(u-x-f*dx,v-z-f*dz)
    d,i=max((distance(p),i) for i,p in enumerate(points[1:-1],1))
    if d<tolerance: return [points[0],points[-1]]
    return simplify(points[:i+1])[:-1]+simplify(points[i:])
land=[]
for f in sorted(json.load(open(sys.argv[2]))['features'],key=lambda f:f['properties']['BoroCode']):
    if f['properties']['BoroCode']==5: continue
    for poly in sorted(f['geometry']['coordinates'],key=lambda p:-len(p[0])):
        if len(poly[0])>90: land.append(simplify([point(*p) for p in poly[0]]))
stations={}
for i,n,lat,lon,t,parent in rows('stops'):
    p=point(lon,lat)
    if t=='1': stations[i]=[n,*p,[]]
shapes=defaultdict(list)
for s,_,lat,lon in rows('shapes'): shapes[s].append(point(lon,lat))
trips={i:[r,h,s,[]] for r,i,day,h,d,s in rows('trips') if r!='SI' and day==sys.argv[3]}
def seconds(t):
    h,m,s=map(int,t.split(':'))
    return h*3600+m*60+s
for i,k,a,d,_ in rows('stop_times'):
    if i in trips and k[:-1] in stations:
        r,h,s,seq=trips[i]
        k=k[:-1]
        if r not in stations[k][3]: stations[k][3].append(r)
        seq.append([k,seconds(a),seconds(d)])
stations={i:v for i,v in stations.items() if v[3]}
patterns={}
runs=[]
for r,h,s,seq in trips.values():
    if not seq: continue
    key=(r,h,s,tuple(k for k,a,d in seq))
    if key not in patterns:
        path=shapes[s]
        idx=[min(range(len(path)),key=lambda j:math.dist(path[j],stations[k][1:3])) for k,a,d in seq]
        assert idx==sorted(idx), (r,s,idx)
        path=path.copy()
        for (k,a,d),j in zip(seq,idx): path[j]=stations[k][1:3]
        patterns[key]=[len(patterns),[r,h,path[idx[0]:idx[-1]+1],[[k,j-idx[0]] for (k,a,d),j in zip(seq,idx)]]]
    runs.append([patterns[key][0],*[v for k,a,d in seq for v in (a,d)]])
print(len(stations),[i for i,v in stations.items() if not v[3]],len(runs),sorted(set(k[0] for k in patterns)))
json.dump(dict(land=land,stations=stations,patterns=[v for i,v in patterns.values()],runs=runs),gzip.open('public/'+sys.argv[3]+'.json.gz','wt'),separators=(',',':'))
