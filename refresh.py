"""Normalize published index facts. Never execute upstream data or copy review prose."""
import csv, io, json, math, os, pathlib, subprocess, datetime
from urllib.parse import urlparse

sources=['AlbertFranquet/michelin-map/HEAD/data/raw/michelin_my_maps.csv','abobabo91/michelin-map/HEAD/outputs/michelin_all.csv']
def download(path):
    return subprocess.check_output(['curl','-fsS','--retry','2','--max-time','80','https://raw.githubusercontent.com/'+path]).decode('utf-8-sig')
def distance(lat,lng):
    a,b,c=map(math.radians,[lat,43.5515,lng+79.5868])
    return 12742*math.asin(math.sqrt(math.sin((a-b)/2)**2+math.cos(a)*math.cos(b)*math.sin(c/2)**2))
def read(path):
    return csv.DictReader(io.StringIO(download(path)))
def run():
    other={r['url'].split('/')[-1]:r for r in read(sources[1]) if r['country']=='CAN'}
    notes={k:v for k,*v in (line.split('|') for line in open('notes.tsv').read().splitlines() if line.strip())}
    closures=set(json.loads(pathlib.Path('closures.json').read_text())) if pathlib.Path('closures.json').exists() else set()
    records={}
    for r in read(sources[0]):
        if not r['Location'].endswith(', Canada'):continue
        lat,lng=float(r['Latitude']),float(r['Longitude'])
        km=distance(lat,lng)
        if not km<=40:continue
        url=r['Url']
        if urlparse(url).hostname!='guide.michelin.com' or not url.startswith('https://'):continue
        key=url.split('/')[-1]
        match=other.get(key)
        name=r['Name'].strip()
        if name in closures:continue
        city=r['Location'].split(',')[0].strip()
        if any(x['name']==name and abs(x['lat']-lat)+abs(x['lng']-lng)<.002 for x in records.values()):continue
        site=r['WebsiteUrl'].strip()
        info=notes.get(name,[city,'-1',''])
        award=r['Award'].split(' Restaurants')[0].strip()
        features=[f.strip() for f in r['FacilitiesAndServices'].split(',') if f.strip()]
        flags=[]
        if match:
            if match['tier']!=award:flags.append('Guide category differs')
            if abs(float(match['lat'])-lat)+abs(float(match['lng'])-lng)>.003:flags.append('Location differs')
        records[key]=dict(id=key,name=name,lat=lat,lng=lng,km=round(km,2),city=city,address=r['Address'].strip(),area=info[0],image=int(info[1]),dish=info[2],note=info[3] if len(info)>3 else '',price=r['Price'].strip(),cuisine=r['Cuisine'].split(',')[0].strip(),award=award,features=features,url=url,site=site if urlparse(site).scheme in ['http','https'] else '',date=match['review_date'][:10] if match else '',flags=flags)
    if len(records)<80:raise ValueError('Incomplete regional feed')
    dest=pathlib.Path('public/guide.json')
    data=list(records.values())
    if dest.exists():
        prev=json.loads(dest.read_text())
        if prev['rows']==data:return
        if len(data)<.9*len(prev['rows']):raise ValueError('Review unexpected data loss')
    temp=dest.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(imported=datetime.date.today().isoformat(),rows=data),ensure_ascii=False,indent=1))
    os.replace(temp,dest)
if __name__=='__main__':run()
