"""Extract facts from regional event listings. Publication links remain attached."""
from refresh import distance, download
import datetime as dt
import re, json, pathlib, os, unicodedata
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

FEED='eltonaguiar/findtorontoevents_antigravity.ca/HEAD/events.json'
DOMAINS={'nowtoronto.com','www.todocanada.ca','www.meetup.com','www.eventbrite.ca','www.eventbrite.com'}
NON_FOOD_EVENTS=re.compile(r'speed dating|singles|dinner with strangers|dating events',re.I)
# Reviewed addresses without exact coordinates use district centres, never precise pins.
anchors={'Williams Fresh Cafe':('Burlington',43.34,-79.82),'Rita Café':('Port Credit',43.552,-79.59),'Bar Soho':('Port Credit',43.552,-79.59),'Lazar Bakery Cafe':('Mississauga',43.58,-79.63)}
venues=['Buka Maranga Cafe & Catering','The Oakville Pump & Patio','Stonehooker Brewing Company','Figaro Coffee House','Andaaz Social Kitchen & Bar','Kabbana Bar + Grill Restaurant',*anchors]

def slugify(name):
    ascii_name=unicodedata.normalize('NFKD',name).encode('ascii','ignore').decode('ascii')
    return re.sub(r'[^a-z0-9]+','-',ascii_name.lower()).strip('-')

def clean_address(addr,city):
    addr=re.sub(r'\s+',' ',addr).strip()
    addr=re.sub(rf',\s*Canada,\s*{re.escape(city)},\s*ON$','',addr,flags=re.I)
    return addr

def parse(items,today):
    upcoming={}
    local={}
    for x in items:
        url=x.get('url') or ''
        host=urlparse(url).hostname
        if not url.startswith('https://') or host not in DOMAINS:continue
        date=(x.get('date') or '')[:10]
        try:dt.date.fromisoformat(date)
        except ValueError:continue
        loc=(x.get('location') or '').strip()
        title=(x.get('title') or '').strip()
        addr=(x.get('address') or '').strip()
        source=(x.get('source') or host or '').strip()
        if date>=today and re.search(r'brunch|food fest|chef.s table|prix fixe|taste of burlington|winterlicious|summerlicious|supper|tasting|restaurant opening|dinner series|culinary',title,re.I):
            if not NON_FOOD_EVENTS.search(title+' '+source) and re.search('Toronto|Burlington|Mississauga|Oakville|Winterlicious|Summerlicious',title+addr+loc,re.I):
                place=re.sub(r'\s+',' ',loc).strip() if loc!=title else ''
                upcoming[date,title.casefold()]=dict(title=title,date=date,url=url,source=source,place=place)
        if loc not in venues or not addr:continue
        city=next((c for c in ['Burlington','Mississauga','Oakville'] if c.lower() in addr.lower()),None)
        if not city:continue
        approx=loc in anchors
        area,lat,lng=anchors.get(loc,(city,x.get('lat'),x.get('lng')))
        # Guard against bad geocodes for the allowlisted western GTA venues.
        if not lat or not lng or lng>-79.5 or not distance(lat,lng)<=40:continue
        if loc.startswith('Kabbana'):area='Port Credit'
        if loc in local and local[loc]['date']>=date:continue
        local[loc]=dict(id='local-'+slugify(loc),name=loc,area=area,city=city,approx=approx,
            lat=lat,lng=lng,km=round(distance(lat,lng),2),date=date,address=clean_address(addr,city),url=url,site='',features=[],dish='',note='',image=-1,flags=[],price='',cuisine='')
    return list(local.values()),[upcoming[k] for k in sorted(upcoming)]
def run():
    items=json.loads(download(FEED))
    today=dt.datetime.now(ZoneInfo('America/Toronto')).date().isoformat()
    local,events=parse(items,today)
    if len(items)<500 or len(local)<6:raise ValueError('Unexpectedly small venue feed, retaining previous edition')
    for key,data in [('local',local),('events',events)]:
        path=pathlib.Path('public/'+key+'.json')
        temp=path.with_suffix('.tmp')
        temp.write_text(json.dumps(data,ensure_ascii=False,indent=1))
        os.replace(temp,path)
if __name__=='__main__':run()
