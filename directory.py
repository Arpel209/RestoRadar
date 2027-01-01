"""Weekly OSM directory discovery. Listings are not verified active businesses."""
import datetime as dt
import gzip
import json
import pathlib
import re
import urllib.parse
import urllib.request
from refresh import distance

ROOT = pathlib.Path("public")
ORIGIN = (43.5515, -79.5868)
QUERY = '[out:json][timeout:120];nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|pub|bar|ice_cream)$"]["name"](around:40000,43.5515,-79.5868);out center tags;'

def parse(elements):
    rows = []
    for item in elements:
        tags = item.get("tags", {})
        coords = item.get("center", item)
        lat, lng = coords.get("lat"), coords.get("lon")
        if not isinstance(lat, (int,float)) or not isinstance(lng, (int,float)):
            continue
        km = distance(lat, lng)
        name = tags.get("name", "").strip()
        if not name or km > 40 or any(tags.get(k) for k in ("disused:amenity","abandoned:amenity","was:amenity")):
            continue
        typ = item.get("type")
        if typ not in ("node","way","relation") or not isinstance(item.get("id"), int): continue
        url = f"https://www.openstreetmap.org/{typ}/{item['id']}"
        city = tags.get("addr:city", "")
        cuisine = tags.get("cuisine", "").split(";")[0].replace("_"," ").title()
        street = " ".join(filter(None, [tags.get("addr:housenumber"),tags.get("addr:street")]))
        site = tags.get("website", tags.get("contact:website",""))
        if not site.startswith(("https://","http://")): site = ""
        features = []
        if tags.get("outdoor_seating") == "yes": features.append("Terrace")
        if tags.get("wheelchair") == "yes": features.append("Wheelchair access")
        rows.append(dict(id=f"osm-{typ}-{item['id']}",name=name,lat=lat,lng=lng,km=round(km,2),city=city,
            area=tags.get("addr:suburb",city),address=", ".join(filter(None,[street,city,tags.get("addr:postcode")])),
            cuisine=cuisine,price="",features=features,dish="",note="",image=-1,flags=[],date="",url=url,site=site,
            source="OpenStreetMap",category=tags.get("amenity"),brand=tags.get("brand",""),operator=tags.get("operator",""),
            hours=tags.get("opening_hours","")))
    return sorted(rows,key=lambda r:r["id"])

def run():
    target = ROOT / "directory.json.gz"
    previous = json.loads(gzip.decompress(target.read_bytes()))
    req = urllib.request.Request("https://overpass-api.de/api/interpreter",data=urllib.parse.urlencode({"data":QUERY}).encode(),
        headers={"User-Agent":"RestoRadar-GTA/1.0 (https://github.com/Arpel209/RestoRadar)"})
    with urllib.request.urlopen(req, timeout=150) as res:
        payload = json.load(res)
    if payload.get("remark"): raise ValueError("Incomplete OSM response")
    rows = parse(payload["elements"])
    if len(rows) < max(500, len(previous["rows"])*0.85): raise ValueError("Directory unexpectedly small")
    if rows == previous["rows"]: return
    tmp = target.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(json.dumps({"imported":dt.date.today().isoformat(),"rows":rows},ensure_ascii=False,separators=(",",":")).encode(),mtime=0))
    tmp.replace(target)

if __name__ == "__main__": run()
