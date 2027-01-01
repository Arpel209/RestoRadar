"""Store compact weekly observations. A newly mapped venue is not necessarily a new opening."""
import datetime as dt
import gzip
import json
from pathlib import Path
P=Path("public")
def load(name):
    if name in ("directory","history"): return json.loads(gzip.decompress((P/(name+".json.gz")).read_bytes()))
    return json.loads((P/(name+".json")).read_text())
def run():
    old=load("history")
    guide, directory=load("guide"),load("directory")
    now=dt.date.today().isoformat()
    rows={r["id"]:r for r in guide["rows"]+directory["rows"]}
    snapshot={"date":now,"guideDate":guide["imported"],"directoryDate":directory["imported"],
              "venues":{k:[r["name"],r.get("award",""),r.get("price",""),r.get("operator",""),r.get("brand","")] for k,r in rows.items()}}
    editions=old["editions"]
    if editions and all(editions[-1].get(k)==snapshot[k] for k in ("guideDate","directoryDate","venues")):return
    editions=[x for x in editions if x["date"] != now]
    editions.append(snapshot)
    # Keep a year of compact snapshots; Git retains earlier editions.
    target=P/"history.json.gz"
    tmp=target.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(json.dumps({"editions":editions[-53:]},ensure_ascii=False,separators=(",",":")).encode(),mtime=0))
    tmp.replace(target)
if __name__=="__main__":run()
