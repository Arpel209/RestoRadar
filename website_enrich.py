"""Collect public menu links and structured first-party business facts, not review scores.
Respect robots.txt, skip private network destinations and rate-limit by hostname.
"""
import math, argparse, concurrent.futures, datetime as dt, gzip, html, ipaddress, json, pathlib, re, socket, urllib.parse, urllib.request, urllib.error, urllib.robotparser, time
from html.parser import HTMLParser
P=pathlib.Path("public")
UA="RestoRadar/1.0 (+https://github.com/Arpel209/RestoRadar)"
def public_url(url):
    u=urllib.parse.urlsplit(url)
    if u.scheme not in ("http","https") or not u.hostname or u.username or u.password or u.port not in (None,80,443):raise ValueError("Not a public web URL")
    if any(not ipaddress.ip_address(x[4][0]).is_global for x in socket.getaddrinfo(u.hostname,u.port or (443 if u.scheme=="https" else 80),type=socket.SOCK_STREAM)):raise ValueError("Non-public address")
    return u
class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        public_url(newurl)
        # No cross-host redirects during automated collection: consult each site's robots first.
        if urllib.parse.urlsplit(newurl).hostname!=urllib.parse.urlsplit(req.full_url).hostname:raise ValueError("Cross-host redirect")
        return super().redirect_request(req,fp,code,msg,headers,newurl)
OPENER=urllib.request.build_opener(SafeRedirect())
def get(url,limit=1_500_000):
    public_url(url)
    req=urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"text/html,application/xhtml+xml,text/plain"})
    with OPENER.open(req,timeout=7) as response:
        if response.headers.get("X-Robots-Tag","").lower().find("noindex")>=0:raise ValueError("Noindex")
        data=response.read(limit+1)
        if len(data)>limit:raise ValueError("Response too large")
        return data.decode(response.headers.get_content_charset() or "utf-8",errors="replace"),response.geturl()
class Page(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.links=[];self.ld=[];self.current=None;self.script=False;self.script_buf=[];self.block=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="meta" and a.get("name","").lower() in ("robots","restoradar") and "noindex" in a.get("content","").lower():self.block=True
        if tag=="a" and a.get("href"):self.current=[a["href"],""]
        if tag=="script" and a.get("type","").lower()=="application/ld+json":self.script=True;self.script_buf=[]
    def handle_data(self,data):
        if self.current:self.current[1]+=data
        if self.script:self.script_buf.append(data)
    def handle_endtag(self,tag):
        if tag=="a" and self.current:self.links.append(self.current);self.current=None
        if tag=="script" and self.script:
            try:self.ld.append(json.loads("".join(self.script_buf)))
            except (ValueError,TypeError):pass
            self.script=False
def walk(x):
    if isinstance(x,dict):
        yield x
        for v in x.values():yield from walk(v)
    elif isinstance(x,list):
        for v in x:yield from walk(v)
def norm(x):return re.sub(r"[^a-z0-9]","",str(x or "").lower())
def street_num(x): return re.match(r"^\s*(\d+)\b",str(x or ""))
def same_branch(r,obj):
    a=obj.get("address")
    if not isinstance(a,dict):return False
    street=a.get("streetAddress","");x=street_num(street);y=street_num(r.get("address"))
    if not x or not y or x[1]!=y[1]:return False
    from civic import street as street_key
    if street_key(street)!=street_key(r.get("address")):return False
    rn,on=norm(r["name"]),norm(obj.get("name"))
    return bool(on and (rn==on or (len(on)>=6 and on in rn) or (len(rn)>=6 and rn in on)))
def menu_link(page,url):
    candidates=[]
    for href,label in page.links:
        target=urllib.parse.urljoin(url,href)
        u=urllib.parse.urlsplit(target)
        if u.scheme not in ("https","http") or u.hostname!=urllib.parse.urlsplit(url).hostname or "#" in href:continue
        words=(label+" "+u.path).lower()
        if re.search(r"\bmenu\b|/menus(?:/|$)",words) and not re.search(r"menu toggle|menu icon|#menu|privacy|employment|careers",words):
            if u.path==urllib.parse.urlsplit(url).path:continue
            candidates.append((0 if re.search(r"\b(dinner|food|main|our) menu\b",label.lower()) else 1,len(target),target))
    return min(candidates)[2] if candidates else ""
def inspect(r):
    url=r["site"]
    try:
        u=public_url(url)
        if any(d in u.hostname for d in ("google.","facebook.","instagram.","tripadvisor.","yelp.","doordash.","ubereats.","opentable.")):return None
        robot=urllib.robotparser.RobotFileParser()
        try:
            data,_=get(f"{u.scheme}://{u.netloc}/robots.txt",250_000)
            robot.parse(data.splitlines())
            if not robot.can_fetch(UA,url) or (robot.crawl_delay(UA) or 0)>10:return None
        except urllib.error.HTTPError as e:
            if e.code not in (404,410):return None
        except Exception:return None
        time.sleep(0.15)
        body,final=get(url)
        pg=Page();pg.feed(body)
        if pg.block:return None
        obj=next((x for x in walk(pg.ld) if (set([x.get("@type")]) if isinstance(x.get("@type"),str) else set(x.get("@type") or []))&{"Restaurant","FoodEstablishment","CafeOrCoffeeShop","BarOrPub","FastFoodRestaurant","LocalBusiness"} and same_branch(r,x)),None)
        record={"id":r["id"],"source":final,"date":dt.date.today().isoformat()}
        menu=menu_link(pg,final)
        if obj:
            record["branchVerified"]=True
            menu_url=obj.get("hasMenu") or obj.get("menu")
            if isinstance(menu_url,dict):menu_url=menu_url.get("url") or menu_url.get("@id")
            if isinstance(menu_url,str):
                t=urllib.parse.urljoin(final,menu_url)
                if urllib.parse.urlsplit(t).scheme in ("https","http"):menu=t
            cuisines=obj.get("servesCuisine")
            if isinstance(cuisines,str):cuisines=[cuisines]
            if isinstance(cuisines,list):record["cuisines"]=[v[:60] for v in cuisines[:8] if isinstance(v,str) and v.strip()]
            price=obj.get("priceRange")
            if isinstance(price,str) and re.fullmatch(r"[$][$]?[$]?[$]?",price.strip()):record["price"]=price.strip()
            hours=obj.get("openingHours")
            if isinstance(hours,str):hours=[hours]
            if isinstance(hours,list):record["hours"]=[v[:100] for v in hours[:14] if isinstance(v,str)]
            record["reservation"]=obj.get("acceptsReservations") if isinstance(obj.get("acceptsReservations"),bool) else None
        if menu:record["menu"]=menu
        if len(record)>3 and (record.get("menu") or record.get("branchVerified")):return record
    except Exception:pass
    return None
def run(limit=90,budget=120):
    target=P/"websites.json"
    old=json.loads(target.read_text()) if target.exists() else {"records":[],"attempted":{}}
    existing={x["id"]:x for x in old.get("records",[])}
    attempted=old.get("attempted",{})
    guide=json.loads((P/"guide.json").read_text())["rows"]
    directory=json.loads(gzip.decompress((P/"directory.json.gz").read_bytes()))["rows"]
    civic=json.loads(gzip.decompress((P/"civic.json.gz").read_bytes()))["rows"]
    # Public neighbourhood centre, never the owner's private address.
    def distance(r):
        try:
            lat, lng=map(math.radians,(float(r["lat"]),float(r["lng"])))
            olat, olng=map(math.radians,(43.53528,-79.61861))
            return 6371*2*math.asin(min(1,math.sqrt(math.sin((lat-olat)/2)**2+math.cos(olat)*math.cos(lat)*math.sin((lng-olng)/2)**2)))
        except (KeyError,TypeError,ValueError):return float("inf")
    # Apply exact manually sourced branch corrections before the rolling lookup.
    research_path=P/"local-research.json"
    research=json.loads(research_path.read_text()).get("records",[]) if research_path.exists() else []
    manual={x["id"]:x for x in research if x.get("id") and x.get("date","")<=dt.date.today().isoformat()}
    def update_branch(row):
        e=manual.get(row["id"])
        if not e or norm(e.get("expectedName"))!=norm(row.get("name")):return row
        if e.get("status") in ("closed","exclude","verify"):return None
        result=dict(row)
        for field in ("name","address","site","cuisine"):
            if e.get(field):result[field]=e[field]
        return result
    candidates=(update_branch(r) for r in directory+civic)
    nearby=sorted([r for r in candidates if r and r.get("site")],key=distance)
    # Interleave a guide candidate with two nearby candidates so neither queue starves.
    rows=[]
    for i in range(max(len(guide),(len(nearby)+1)//2)):
        rows.extend(nearby[2*i:2*i+2])
        if i<len(guide):rows.append(guide[i])
    cutoff=(dt.date.today()-dt.timedelta(days=60)).isoformat()
    picked=[];hosts=set();found=0
    for r in rows:
        if not r.get("site") or attempted.get(r["id"],"")>=cutoff:continue
        host=urllib.parse.urlsplit(r["site"]).hostname
        if not host or host in hosts:continue
        hosts.add(host);picked.append(r)
        if len(picked)>=limit:break
    end=time.monotonic()+budget
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for offset in range(0,len(picked),12):
            if time.monotonic()>=end:break
            batch=picked[offset:offset+12]
            for r,res in zip(batch,pool.map(inspect,batch)):
                attempted[r["id"]]=dt.date.today().isoformat()
                if res:existing[r["id"]]=res;found+=1
    if picked and not found:
        raise ValueError("No website observations collected; retaining the prior edition")
    output={"imported":dt.date.today().isoformat(),"records":sorted(existing.values(),key=lambda x:x["id"]),"attempted":attempted}
    temp=target.with_suffix(".tmp");temp.write_text(json.dumps(output,ensure_ascii=False,separators=(",",":")));temp.replace(target)
    print("Website records:",len(existing),"attempted:",len(attempted))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--limit",type=int,default=90);p.add_argument("--budget",type=int,default=120);a=p.parse_args();run(a.limit,a.budget)
