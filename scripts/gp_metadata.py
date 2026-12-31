"""Public metadata only. Never import account emails, submission notes or secrets."""
from __future__ import annotations
import hashlib
import json
import re
from datetime import date
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import quote

TAXONOMY_PATH = Path(__file__).resolve().parents[1] / "data" / "taxonomy.json"
TAXONOMY = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
SHA = re.compile(r"[a-f0-9]{40}\Z")
LIST_FIELDS = ("books", "services", "genres", "styles", "languages")
SINGLE_FIELDS = ("scopes", "notations", "formats", "versions", "calendar_usage", "occasion_types")
PUBLIC_KEYS = set(LIST_FIELDS + SINGLE_FIELDS) | {"title", "modes", "feast", "fixed_date", "pascha_offset", "weekday", "composer", "translator", "arranger", "source", "recordings", "pdf_sha", "schema"}
TEXT_FIELDS = ("title", "feast", "composer", "translator", "arranger", "source")
MONTHS = {"jan":1,"januar":1,"january":1,"feb":2,"februar":2,"february":2,"mar":3,"mär":3,"maerz":3,"märz":3,"march":3,"apr":4,"april":4,"mai":5,"may":5,"jun":6,"juni":6,"june":6,"jul":7,"juli":7,"july":7,"aug":8,"august":8,"sep":9,"sept":9,"september":9,"okt":10,"oct":10,"oktober":10,"october":10,"nov":11,"november":11,"dez":12,"dec":12,"dezember":12,"december":12}
def blob_sha(data: bytes) -> str:
    return hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()

def safe_text(v: Any, maxlen=250) -> str:
    if not isinstance(v,str) or len(v)>maxlen or any(ord(c)<32 for c in v):
        raise ValueError("Invalid metadata text")
    return v.strip()

def parse_date(name: str) -> str | None:
    m=re.search(r"(?<!\d)([0-3]?\d)\s*\.\s*([A-Za-zÄÖÜäöü]+)",name)
    if not m: return None
    month=MONTHS.get(m.group(2).casefold())
    if not month: return None
    try: return date(2000,month,int(m.group(1))).strftime("%m-%d")
    except ValueError: return None

def inferred(rel: str, mode: int | None, archive: bool, status: str | None) -> dict:
    parts=PurePosixPath(rel).parts
    root=parts[0] if parts else ""
    section="/".join(parts[:-1]).casefold()
    m={"schema":1,"modes":[mode] if mode else [],"classification":"inferred"}
    service={"01_Liturgie":"liturgy","04_Morgenlob":"orthros","05_Vesper":"vespers","07_Andere Gottesdienste":"other"}.get(root)
    if service: m["services"]=[service]
    if "vorgeweihten gaben" in section: m["services"]=["presanctified"]
    if "totengedenken" in section: m["services"]=["memorial"]
    if "priester_weihe" in section: m["services"]=["sacrament"]
    genres=[]
    for phrase,key in [("trisagion","trisagion"),("cherubikon","cherubikon"),("liturgika","liturgical_responses"),("kinonikon","koinonikon"),("doxologie","doxology"),("kanons und katavasias","canon")]:
        if phrase in section: genres.append(key)
    if root=="02_Troparien": genres.append("troparion")
    if root=="03_Kondakien": genres.append("kontakion")
    if root=="06_Psalmen": genres.append("psalm")
    if genres: m["genres"]=list(dict.fromkeys(genres))
    if "sonntag_auferstehung" in section: m["books"]=["octoechos"];m["occasion_types"]="weekly";m["weekday"]=7
    fixed=parse_date(parts[-1])
    if fixed and root in {"02_Troparien","03_Kondakien"}:
        m.update(books=["menaion"],occasion_types="fixed",fixed_date=fixed)
    if "/sammlungen" in section: m["scopes"]="collection"
    if archive: m["versions"]="archive"
    elif status in {"Entwurf","WIP","Unvollständig"}: m["versions"]="preliminary"
    return m

def validated(raw: dict, pdf_sha: str, source: Path, rel: str) -> dict:
    if not isinstance(raw,dict) or set(raw)-PUBLIC_KEYS or raw.get("schema")!=1 or raw.get("pdf_sha")!=pdf_sha:
        raise ValueError("Unknown metadata fields or different PDF version")
    out={"schema":1,"classification":"reviewed"}
    for k in LIST_FIELDS:
        if k not in raw: continue
        v=raw[k]
        if not isinstance(v,list) or len(v)>12 or any(not isinstance(x,str) or x not in TAXONOMY[k] for x in v):
            raise ValueError("Invalid "+k)
        out[k]=list(dict.fromkeys(v))
    for k in SINGLE_FIELDS:
        if k in raw:
            if not isinstance(raw[k],str) or raw[k] not in TAXONOMY[k]: raise ValueError("Invalid "+k)
            out[k]=raw[k]
    if "modes" in raw:
        v=raw["modes"]
        if not isinstance(v,list) or any(type(x) is not int or not 1<=x<=8 for x in v): raise ValueError("Invalid mode")
        out["modes"]=sorted(set(v))
    for k in TEXT_FIELDS:
        if k in raw: out[k]=safe_text(raw[k])
    if "fixed_date" in raw:
        v=raw["fixed_date"]
        if not isinstance(v,str) or not re.fullmatch(r"\d{2}-\d{2}",v): raise ValueError("Invalid fixed date")
        date.fromisoformat("2000-"+v);out["fixed_date"]=v
    if "pascha_offset" in raw:
        v=raw["pascha_offset"]
        if type(v) is not int or not -100<=v<=100: raise ValueError("Invalid Pascha offset")
        out["pascha_offset"]=v
    if "weekday" in raw:
        v=raw["weekday"]
        if type(v) is not int or not 1<=v<=7: raise ValueError("Invalid weekday")
        out["weekday"]=v
    occasion=out.get("occasion_types")
    for field,kind in [("fixed_date","fixed"),("pascha_offset","pascha"),("weekday","weekly")]:
        if (field in out)!=(occasion==kind): raise ValueError("Occasion/date mismatch")
    recordings=raw.get("recordings",[])
    if not isinstance(recordings,list) or len(recordings)>5: raise ValueError("Invalid recordings")
    pub=[]
    for rec in recordings:
        if not isinstance(rec,dict) or set(rec)!={"path","title","performer","sha"}: raise ValueError("Invalid audio metadata")
        audio=rec["path"]
        if not isinstance(audio,str) or not re.fullmatch(r"[a-z0-9]{40}\.mp3",audio): raise ValueError("Invalid audio name")
        if rec["sha"]!=audio[:-4] or not SHA.fullmatch(rec["sha"]): raise ValueError("Invalid audio hash")
        file=source/".gp-audio"/audio
        if not file.is_file() or file.is_symlink() or file.stat().st_size>10*1024*1024 or blob_sha(file.read_bytes())!=rec["sha"]: continue
        pub.append({"url":"recordings/"+quote(audio),"title":safe_text(rec["title"]),"performer":safe_text(rec["performer"])})
    out["recordings"]=pub
    return out

def metadata_for(source: Path, rel: str, mode: int|None, archive: bool, status: str|None) -> dict:
    fallback=inferred(rel,mode,archive,status)
    sidecar=source/".gp-metadata"/(rel+".json")
    if not sidecar.is_file() or sidecar.is_symlink(): return fallback
    try:
        if sidecar.stat().st_size>32*1024: raise ValueError("Metadata too large")
        raw=json.loads(sidecar.read_text(encoding="utf-8"))
        reviewed=validated(raw,blob_sha((source/rel).read_bytes()),source,rel)
        return {**fallback,**reviewed} if not archive else {**fallback,**reviewed,"versions":"archive"}
    except (OSError,ValueError,TypeError):
        return {**fallback,"classification":"needs_review"}

def labels(meta:dict)->list[str]:
    result=[]
    for k in LIST_FIELDS+SINGLE_FIELDS:
        values=meta.get(k,[])
        if isinstance(values,str): values=[values]
        result.extend(TAXONOMY[k][v] for v in values if v in TAXONOMY[k])
    result.extend(str(meta.get(k,"")) for k in TEXT_FIELDS+("fixed_date",))
    result.extend(f"{n}. Modus" for n in meta.get("modes",[]))
    return result
