"""Build a local search index from NYC DOHMH restaurant inspection records."""
import csv, gzip, json, sys, urllib.parse, urllib.request, io

query = urllib.parse.urlencode({
    '$select': 'distinct camis,dba,building,street,boro,cuisine_description,latitude,longitude',
    '$where': 'latitude > 40 AND dba is not null',
    '$limit': 50000,
})
url = 'https://data.cityofnewyork.us/resource/43nn-pn8j.csv?' + query
source = open(sys.argv[1]) if len(sys.argv)>1 else io.TextIOWrapper(urllib.request.urlopen(url))
rows = set()
for r in csv.DictReader(source):
    if not r['longitude'] or not r['latitude'] or not r['street']: continue
    lon, lat = round(float(r['longitude']),5), round(float(r['latitude']),5)
    if not (-74.3 < lon < -73.65 and 40.45 < lat < 40.95): continue
    name = ' '.join(r['dba'].split()).title()
    address = ' '.join((r['building']+' '+r['street']).split()).title()+', '+r['boro']
    rows.add((name,lon,lat,address,r['cuisine_description']))
assert 10000<len(rows)<50000
with open('public/venues.json.gz','wb') as f:
    f.write(gzip.compress(json.dumps(sorted(rows),separators=(',',':')).encode(),mtime=0))
print(len(rows))
