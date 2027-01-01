"""Open municipal evidence; inspections and licences are NOT dining ratings."""
import csv, datetime as dt, gzip, json, math, pathlib, re, unicodedata, urllib.parse, urllib.request, tempfile, collections, argparse
from refresh import distance
P=pathlib.Path("public")
TORONTO="https://open.toronto.ca/dataset/dinesafe/"
LICENCE="https://open.toronto.ca/dataset/municipal-licensing-and-standards-business-licences-and-permits/"
TO_TERMS="https://open.toronto.ca/open-data-license/"
MISS="https://www.arcgis.com/home/item.html?id=073787e3977e4e2e9c68ff13093b6d9e"
MISS_TERMS="https://mississauga.maps.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data"
CKAN="https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/"
DINE_URL=CKAN+"b6b4f3fb-2e2c-47e7-931d-b87d22806948/resource/af0f5b8a-4b73-4a50-8781-65e949792b40/download/dinesafe.csv"
LIC_URL=CKAN+"57b2285f-4f80-45fb-ae3e-41a02c3a137f/resource/169e90ba-3ae0-43dd-8b2f-919e87002f50/download/business.licences.csv"
MISS_URL="https://services6.arcgis.com/hM5ymMLbxIyWTjn2/arcgis/rest/services/2025_Mississauga_Business_Directory/FeatureServer/0/query"
def norm(s):
    return re.sub(r"[^a-z0-9]","",unicodedata.normalize("NFKD",str(s or "")).encode("ascii","ignore").decode().lower())
def matchname(s):
    s=re.sub(r"\s+#\s*\d+.*$","",str(s or "").lower()).strip()
    s=re.sub(r"\s+(?:restaurant|restaurants|inc\.?|ltd\.?|limited)$","",s).strip()
    return norm(s)
def street(s):
    s=str(s or "").upper()
    s=re.sub(r"\b(STREET|AVENUE|ROAD|DRIVE|BOULEVARD|COURT|CRESCENT|PLACE|HIGHWAY)\b",lambda m:{"STREET":"ST","AVENUE":"AVE","ROAD":"RD","DRIVE":"DR","BOULEVARD":"BLVD","COURT":"CT","CRESCENT":"CRES","PLACE":"PL","HIGHWAY":"HWY"}[m[0]],s)
    s=re.sub(r"\b(NORTH|SOUTH|EAST|WEST)\b",lambda m:m[0][0],s)
    s=re.split(r",|\b(?:NONE|UNIT|SUITE)\b|#",s)[0]
    s=re.sub(r"\b[A-Z]\d[A-Z]\s*\d[A-Z]\d\b","",s)
    return norm(s)
def date(s):
    for fmt in ("%Y-%m-%d","%d-%b-%Y"):
        try:return dt.datetime.strptime(str(s).strip(),fmt).date().isoformat()
        except ValueError:pass
    return ""
def readcsv(path):
    with open(path,encoding="utf-8-sig",errors="replace",newline="") as f:yield from csv.DictReader(f)
def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":"RestoRadar/1.0 (public municipal open data)"})
    with urllib.request.urlopen(req,timeout=90) as f: return f.read(100_000_001)
def write_download(url,path):
    data=fetch(url)
    if len(data)>100_000_000:raise ValueError("Unexpectedly large municipal feed")
    path.write_bytes(data)
def miss_fetch():
    where="NAICSCode >= 722000 AND NAICSCode < 723000"
    fields="OBJECTID,BusinessName,NAICSCode,NAICSDescription,WebAddress,StreetAddress,BuildingNo,UnitNo,PostalCode,CHArea,BIA,BusinessPhone"
    base={"where":where,"outFields":fields,"outSR":"4326","returnGeometry":"true","f":"json","resultRecordCount":1000,"orderByFields":"OBJECTID ASC"}
    result=[]
    for offset in range(0,10000,1000):
        q=urllib.parse.urlencode({**base,"resultOffset":offset})
        obj=json.loads(fetch(MISS_URL+"?"+q))
        if "error" in obj:raise ValueError("Mississauga feed error")
        result.extend(obj["features"])
        if not obj.get("exceededTransferLimit"):break
    if len(result)<700:raise ValueError("Mississauga feed unexpectedly small")
    return result
def site(s):
    s=str(s or "").strip()
    if not s:return ""
    if not s.startswith(("http://","https://")):s="https://"+s
    try:
        u=urllib.parse.urlparse(s)
        if u.hostname and "." in u.hostname and not u.username and not u.password:return s
    except ValueError:pass
    return ""
def base(id,name,lat,lng,address,city,source,url,category="restaurant",**kwargs):
    return dict(id=id,name=name,lat=lat,lng=lng,km=round(distance(lat,lng),2),address=address,city=city,area=city,cuisine="",price="",features=[],dish="",note="",image=-1,flags=[],date="",url=url,site="",source=source,category=category,**kwargs)
def miss_rows(features):
    result=[]
    for x in features:
        a=x.get("attributes",{});g=x.get("geometry") or {};lat,lng=g.get("y"),g.get("x")
        if not isinstance(lat,(int,float)) or not isinstance(lng,(int,float)) or distance(lat,lng)>40:continue
        name=str(a.get("BusinessName") or "").strip(); addr=str(a.get("StreetAddress") or "").strip()
        if not name or not addr:continue
        if a.get("UnitNo"):addr+=" Unit "+str(a["UnitNo"])
        addr=", ".join(filter(None,[addr,"Mississauga",a.get("PostalCode")]))
        code=str(a.get("NAICSCode")or"")
        category="fast_food" if code=="722513" else "bar" if code.startswith("7224") else "restaurant"
        if code.startswith("7223"):continue # catering, food contractors, mobile vendors
        row=base("miss-dir-"+str(a["OBJECTID"]),name,lat,lng,addr,"Mississauga","Mississauga Business Directory",MISS,category)
        row["site"]=site(a.get("WebAddress"))
        row["area"]=str(a.get("CHArea") or "Mississauga").removesuffix(" NHD").removesuffix(" EA")
        row["civic"]={"directory":{"edition":"2025","type":a.get("NAICSDescription") or "Food service","url":MISS}}
        if a.get("BusinessPhone"):row["phone"]=str(a["BusinessPhone"])
        row["eligibleNew"]=True
        result.append(row)
    return result
def toronto_rows(dinesafe,licences,today):
    active=collections.defaultdict(list)
    licence_count=0
    for x in licences:
        if x.get("Category")!="EATING ESTABLISHMENT" or x.get("Cancel Date","").strip():continue
        n,a=x.get("Operating Name",""),x.get("Licence Address Line 1","");issued=date(x.get("Issued"))
        if n and a and issued and issued<=today:
            active[(norm(n),street(a))].append(dict(number=x.get("Licence No."),issued=issued,url=LICENCE))
            licence_count+=1
    visits=collections.defaultdict(dict); details={}
    severity={"Pass":0,"Conditional Pass":1,"Closed":2,"Temporarily Not Operating":3}
    for x in dinesafe:
        key=x.get("estId") or x.get("oldEstId"); day=date(x.get("inspectionDate"));status=x.get("inspectionStatus")
        if not key or not day or day>today or status not in severity:continue
        try:lat,lng=float(x["latitude"]),float(x["longitude"])
        except (KeyError,ValueError,TypeError):continue
        if not math.isfinite(lat) or not math.isfinite(lng) or distance(lat,lng)>40:continue
        daymap=visits[key]; old=daymap.get(day)
        # The same-day data may repeat for every infraction. Do not count those as inspections.
        if old is None or severity[status]>severity[old]:daymap[day]=status
        if key not in details or day>=details[key][0]:details[key]=(day,x,lat,lng)
    rows=[]
    for key,(day,x,lat,lng) in details.items():
        if (dt.date.fromisoformat(today)-dt.date.fromisoformat(day)).days>730:continue
        name=x.get("estName","").strip();addr=x.get("address","").replace(" None "," ").strip()
        if not name or not addr:continue
        history=sorted(visits[key].items(),reverse=True)
        lic=active.get((norm(name),street(addr)),[])
        # A unique exact normalized name + complete street address supports joining the licence.
        row=base("to-health-"+norm(key),name,lat,lng,addr,"Toronto","Toronto Public Health",TORONTO)
        row["phone"]=str(x.get("phone") or "")
        row["civic"]={"inspection":{"date":history[0][0],"status":history[0][1],"visits":[{"date":d,"status":s} for d,s in history[:5]],"recordId":key,"url":TORONTO}}
        if lic:
            row["civic"]["licence"]=max(lic,key=lambda z:z["issued"])
        row["eligibleNew"]=bool(lic)
        rows.append(row)
    if len(rows)<3000 or licence_count<3000:raise ValueError("Toronto feeds unexpectedly small")
    return rows,licence_count
def run(cache=None):
    today=dt.date.today().isoformat()
    with tempfile.TemporaryDirectory() as tmp:
        root=pathlib.Path(cache or tmp)
        d,l=root/"dinesafe.csv",root/"licences.csv"
        if not cache:write_download(DINE_URL,d);write_download(LIC_URL,l)
        toronto,licence_count=toronto_rows(readcsv(d),readcsv(l),today)
        miss=miss_rows(miss_fetch())
        names=set(matchname(r["name"]) for r in json.loads(gzip.decompress((P/"directory.json.gz").read_bytes()))["rows"]+json.loads((P/"guide.json").read_text())["rows"]+json.loads((P/"local.json").read_text()))
        selected=[r for r in toronto if r["eligibleNew"] or matchname(r["name"]) in names]
        out={"imported":today,"sources":{"torontoInspection":TORONTO,"torontoLicence":LICENCE,"torontoTerms":TO_TERMS,"mississauga":MISS,"mississaugaTerms":MISS_TERMS},"stats":{"torontoPremises":len(toronto),"torontoActiveEatingLicences":licence_count,"mississaugaFoodService":len(miss)},"rows":selected+miss}
        target=P/"civic.json.gz"; temp=target.with_suffix(".tmp")
        if target.exists():
            old=json.loads(gzip.decompress(target.read_bytes()))
            if len(out["rows"])<len(old["rows"])*.60:raise ValueError("Municipal feed unexpectedly shrunk")
        temp.write_bytes(gzip.compress(json.dumps(out,ensure_ascii=False,separators=(",",":")).encode(),mtime=0));temp.replace(target)
        print(out["stats"],"eligible additions:",sum(r["eligibleNew"] for r in out["rows"]))
if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--cache");run(parser.parse_args().cache)
