"""Fill missing municipality labels with public Ontario boundary polygons."""
import json, gzip, pathlib, urllib.parse, urllib.request, datetime as dt
P=pathlib.Path("public")
URL="https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open03/MapServer/14/query"
SOURCE="https://data.ontario.ca/dataset/municipal-boundaries"
def inside(x,y,ring):
    c=False
    for (ax,ay),(bx,by) in zip(ring,ring[1:]+ring[:1]):
        if (ay>y)!=(by>y) and x<(bx-ax)*(y-ay)/(by-ay)+ax:c=not c
    return c
def run():
    params={"where":"1=1","geometry":"-80.2,43.1,-79.0,44.0","geometryType":"esriGeometryEnvelope","inSR":"4326","outSR":"4326","outFields":"MUNICIPAL_NAME_SHORTFORM,MUNICIPAL_NAME","returnGeometry":"true","geometryPrecision":"5","maxAllowableOffset":"0.00012","f":"json"}
    req=urllib.request.Request(URL+"?"+urllib.parse.urlencode(params),headers={"User-Agent":"RestoRadar/1.0"})
    with urllib.request.urlopen(req,timeout=60) as res: obj=json.load(res)
    polys=[]
    for f in obj["features"]:
        a=f["attributes"]; n=a.get("MUNICIPAL_NAME_SHORTFORM") or a.get("MUNICIPAL_NAME")
        if not n:continue
        rings=[]
        for ring in f["geometry"]["rings"]:
            if len(ring)<4:continue
            xs,ys=zip(*ring);rings.append((min(xs),min(ys),max(xs),max(ys),ring))
        polys.append((n.title(),rings))
    if len(polys)<8:raise ValueError("Municipal polygon data incomplete")
    directory=json.loads(gzip.decompress((P/"directory.json.gz").read_bytes()))["rows"]
    result={}
    for r in directory:
        if r["city"]:continue
        x,y=r["lng"],r["lat"]
        found=[]
        for n,rings in polys:
            hit=sum(inside(x,y,ring) for loX,loY,hiX,hiY,ring in rings if loX<=x<=hiX and loY<=y<=hiY)
            if hit%2:found.append(n)
        if len(set(found))==1:result[r["id"]]=found[0]
    print("Polygons:",[(n,len(rings)) for n,rings in polys],"assigned",len(result));
    if len(result)<3000:raise ValueError("Too few municipality assignments")
    target=P/"municipalities.json.gz";temp=target.with_suffix(".tmp")
    temp.write_bytes(gzip.compress(json.dumps({"imported":dt.date.today().isoformat(),"source":SOURCE,"terms":"https://www.ontario.ca/page/open-government-licence-ontario","cities":result},separators=(",",":")).encode(),mtime=0));temp.replace(target)
    print("Resolved missing city:",len(result))
if __name__=="__main__":run()
