"""Build a compact direction lookup from the same GTFS zip as prepare.py and MTA station metadata."""
import csv
import gzip
import io
import json
import sys
import zipfile
from collections import defaultdict

with open(sys.argv[2], encoding="utf-8-sig") as metadata:
    labels = {r["gtfs_stop_id"]: [r["north_direction_label"], r["south_direction_label"]]
              for r in csv.DictReader(metadata)}

# The schedule bundle already contains station IDs in pattern order. Verify that
# each first leg uniquely identifies the platform suffix across all service days.
legs = {}
trips = defaultdict(list)
with zipfile.ZipFile(sys.argv[1]) as archive:
    with io.TextIOWrapper(archive.open("stop_times.txt"), encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            trips[row["trip_id"]].append(row["stop_id"])
for stops in trips.values():
    if len(stops)<2:
        continue
    suffix = stops[0][-1]
    assert suffix in ("N","S") and all(stop.endswith(suffix) for stop in stops)
    key = stops[0][:-1] + "/" + stops[1][:-1]
    assert legs.setdefault(key,suffix) == suffix

active,used=set(),set()
for day in ["Weekday","Saturday","Sunday"]:
    with gzip.open("public/"+day+".json.gz") as data:
        network=json.load(data)
    active.update(network["stations"])
    for route,head,path,stops in network["patterns"]:
        if len(stops)>1:
            used.add(stops[0][0]+"/"+stops[1][0])
with open("directions.json","w") as out:
    json.dump({"labels":{k:labels[k] for k in sorted(active)},
               "legs":{k:legs[k] for k in sorted(used)}},out,indent=1)
