/** Private portal API. Deploy only after publication contract and SMTP are verified. */
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const ORIGIN="https://german-psaltica.github.io";
const SUB="german-psaltica/submissions", NOTES="german-psaltica/notations";
const MAX=10*1024*1024; const SHA=/^[a-f0-9]{40}$/;
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json"}});
class PortalError extends Error{constructor(message:string,readonly status=400){super(message)}}
const need=(b:unknown,msg:string,status=400)=>{if(!b)throw new PortalError(msg,status)};
const secrets=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}");
const service=createClient(Deno.env.get("SUPABASE_URL")!,secrets.default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const enumFields:Record<string,string[]>={
 books:["menaion","triodion","pentecostarion","octoechos","horologion","irmologion","euchologion","other"],
 services:["liturgy","presanctified","orthros","vespers","compline","hours","midnight","typika","sacrament","memorial","other"],
 genres:["troparion","apolytikion","kontakion","sticheron","cherubikon","trisagion","koinonikon","canon","katavasia","irmos","doxology","liturgical_responses","psalm","antiphon","prokeimenon","akathist","other"],
 styles:["heirmologic","sticheraric","papadic","other"],languages:["de","el","de-el","other"],
 scopes:["hymn","collection","service"],notations:["byzantine","western","both","text"],formats:["typeset","handwritten","historical_scan","other"],
 versions:["current","preliminary","archive"],calendar_usage:["both","new","old"],occasion_types:["fixed","pascha","weekly","general"]
};
const arrayFields=new Set(["books","services","genres","styles","languages"]);
const textFields=["title","feast","composer","translator","arranger","source"];
function text(v:unknown,limit=250){need(typeof v==="string"&&v.length<=limit&&!/[\x00-\x1f\x7f]/.test(v),"Ungültige Textangabe.");return (v as string).trim()}
function validateMeta(raw:unknown) {
 need(raw&&typeof raw==="object"&&!Array.isArray(raw),"Ungültige Metadaten.");
 const m=raw as Record<string,unknown>, out:Record<string,unknown>={schema:1};
 const allowed=new Set([...Object.keys(enumFields),...textFields,"modes","fixed_date","pascha_offset","weekday","schema"]);
 if("schema" in m)need(m.schema===1,"Unbekannte Metadatenversion.");
 for(const k of Object.keys(m))need(allowed.has(k),"Unbekanntes Metadatenfeld.");
 for(const k of textFields)if(k in m)out[k]=text(m[k]);
 need(out.title && out.title!=="","Titel erforderlich.");
 for(const [k,values] of Object.entries(enumFields)){
  if(!(k in m)||m[k]===""||m[k]==null)continue;
  const v=m[k];
  if(arrayFields.has(k)){need(Array.isArray(v)&&v.length<=12&&v.every(x=>typeof x==="string"&&values.includes(x)),"Ungültige Auswahl.");out[k]=Array.from(new Set(v as string[]));}
  else {need(typeof v==="string"&&values.includes(v),"Ungültige Auswahl.");out[k]=v;}
 }
 if("modes" in m){const v=m.modes;need(Array.isArray(v)&&v.every(x=>Number.isInteger(x)&&x>=1&&x<=8),"Ungültiger Modus.");out.modes=Array.from(new Set(v as number[])).sort();}
 if(out.occasion_types==="fixed"){const v=text(m.fixed_date,5);need(/^\d{2}-\d{2}$/.test(v)&&new Date("2000-"+v+"T00:00:00Z").toISOString().slice(5,10)===v,"Ungültiges Festdatum.");out.fixed_date=v;}
 if(out.occasion_types==="pascha"){need(Number.isInteger(m.pascha_offset)&&Number(m.pascha_offset)>=-100&&Number(m.pascha_offset)<=100,"Ungültiger Pascha-Abstand.");out.pascha_offset=m.pascha_offset;}
 if(out.occasion_types==="weekly"){need(Number.isInteger(m.weekday)&&Number(m.weekday)>=1&&Number(m.weekday)<=7,"Ungültiger Wochentag.");out.weekday=m.weekday;}
 // Drafts stay in the portal; public versions need editorial approval.
 return out;
}
function pdfPath(value:unknown){
 const p=text(value,500),parts=p.split("/");
 need(parts.length>=2&&/^0[1-8]_.+/.test(parts[0])&&parts.every(x=>x&&!x.startsWith(".")&&!/[\\]/.test(x))&&/\.pdf$/i.test(p),"Ungültiger PDF-Pfad.");
 return p;
}
async function gh(repo:string,endpoint:string,method="GET",body?:unknown){
 need(repo===SUB||repo===NOTES,"Nicht erlaubtes Repository.",500);
 const key=repo===SUB?Deno.env.get("GP_SUBMISSION_TOKEN"):Deno.env.get("GP_DISPATCH_TOKEN");
 need(key,"GitHub-Verbindung nicht eingerichtet.",503);
 const r=await fetch("https://api.github.com/repos/"+repo+"/"+endpoint,{method,headers:{"Authorization":"Bearer "+key,"Accept":"application/vnd.github+json","Content-Type":"application/json","User-Agent":"German-Psaltica-Portal","X-GitHub-Api-Version":"2022-11-28"},body:body===undefined?undefined:JSON.stringify(body),redirect:"error"});
 if(!r.ok)throw new PortalError("GitHub-Vorgang fehlgeschlagen (HTTP "+r.status+").",502);
 return r.status===204?{}:await r.json();
}
async function officialIndex(){
 const t=await gh(NOTES,"git/trees/master?recursive=1");
 need(!t.truncated&&Array.isArray(t.tree),"Notenverzeichnis unvollständig.",503);
 return t;
}
async function officialTarget(path:string, index?:any){
 const t=index||await officialIndex();
 const parent=path.slice(0,path.lastIndexOf("/"));
 need(t.tree.some((x:any)=>x.path===parent&&x.type==="tree"),"Zielordner nicht vorhanden.");
 const existing=t.tree.find((x:any)=>x.path===path);need(!existing||(existing.type==="blob"&&existing.mode==="100644"),"Ungültige Zieldatei.");
 const fold=path.normalize("NFC").toLocaleLowerCase("de");
 need(!t.tree.some((x:any)=>x.path!==path&&x.path.normalize("NFC").toLocaleLowerCase("de")===fold),"Ähnlicher Dateiname existiert bereits.");
 return existing;
}
const sidecarPath=(path:string)=>".gp-metadata/"+path+".json";
function officialFile(index:any,path:string){
 const entry=index.tree.find((x:any)=>x.path===path);
 need(!entry||(entry.type==="blob"&&entry.mode==="100644"&&SHA.test(entry.sha)),"Ungültige Zieldatei.");
 return entry;
}
async function officialDocument(path:string,index?:any){
 const t=index||await officialIndex(), pdf=await officialTarget(path,t);
 need(pdf&&SHA.test(pdf.sha),"Dokument nicht mehr vorhanden.",409);
 const side=officialFile(t,sidecarPath(path));
 let raw:Record<string,unknown>={};
 if(side){
  need(side.size>0&&side.size<=32*1024,"Metadatendatei zu groß.",409);
  const blob=await gh(NOTES,"git/blobs/"+side.sha);
  need(blob.encoding==="base64"&&blob.size===side.size,"Ungültige Metadatendatei.",409);
  const bytes=Uint8Array.from(atob(String(blob.content).replace(/\s/g,"")),c=>c.charCodeAt(0));
  need(await digest(bytes)===side.sha,"Metadaten stimmen nicht überein.",409);
  try{raw=JSON.parse(new TextDecoder().decode(bytes))}catch{throw new PortalError("Metadaten ungültig.",409)}
  need(raw&&typeof raw==="object"&&!Array.isArray(raw),"Metadaten ungültig.",409);
 }
 return {pdf_sha:pdf.sha,metadata_sha:side?.sha||null,metadata:raw,index:t};
}
function encode64(data:Uint8Array){let out="";for(let i=0;i<data.length;i+=0x6000)out+=String.fromCharCode(...data.subarray(i,i+0x6000));return btoa(out)}
async function digest(data:Uint8Array){
 const pre=new TextEncoder().encode("blob "+data.length+"\0"),buf=new Uint8Array(pre.length+data.length);buf.set(pre);buf.set(data,pre.length);
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",buf)),x=>x.toString(16).padStart(2,"0")).join("");
}
async function asset(row:any,name:string){
 const r=await service.storage.from("gp-staging").download(row.owner_id+"/"+row.id+"/"+name);
 if(r.error||!r.data)throw new PortalError("Datei fehlt: "+name);
 need(r.data.size>0&&r.data.size<=MAX,"Datei zu groß.");
 return new Uint8Array(await r.data.arrayBuffer());
}
async function blobEntry(path:string,data:Uint8Array){
 const sha=await digest(data);
 const result=await gh(SUB,"git/blobs","POST",{encoding:"base64",content:encode64(data)});
 need(result.sha===sha,"GitHub-Datei stimmt nicht überein.",502);
 return {path,mode:"100644",type:"blob",sha};
}
async function audit(id:string|null,actor:string,action:string,detail={}){
 const r=await service.from("gp_audit").insert({submission_id:id,actor_id:actor,action,detail});
 if(r.error)console.error("Audit write failed"); // no credentials or user data in logs
}
async function rowById(id:unknown){need(typeof id==="string"&&/^[a-f0-9-]{36}$/i.test(id),"Ungültige Einreichung.");const r=await service.from("gp_submissions").select("*").eq("id",id).maybeSingle();need(!r.error&&r.data,"Einreichung nicht gefunden.",404);return r.data!}
async function transition(id:string,from:string,to:string,patch:Record<string,unknown>={}){
 const r=await service.from("gp_submissions").update({state:to,updated_at:new Date().toISOString(),...patch}).eq("id",id).eq("state",from).select("*").maybeSingle();
 need(!r.error&&r.data,"Einreichung wurde inzwischen geändert.",409);return r.data!;
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"Methode nicht erlaubt."},405);
 if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return json({error:"Nicht erlaubter Ursprung."},403);
 try{
  const token=(req.headers.get("authorization")||"").replace(/^Bearer /i,"");
  need(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token),"Anmeldung erforderlich.",401);
  const auth=await service.auth.getUser(token);need(!auth.error&&auth.data.user&&auth.data.user.email_confirmed_at,"Anmeldung erforderlich.",401);
  const user=auth.data.user!;
  const member=await service.from("gp_members").select("role,email").eq("user_id",user.id).eq("enabled",true).maybeSingle();
  need(!member.error&&member.data&&member.data.email===user.email?.toLowerCase(),"Kein freigeschalteter Zugang.",403);
  const isEditor=member.data!.role==="editor";
  const body=await req.json();need(body&&typeof body==="object","Ungültige Anfrage.");
  const action=body.action;
  if(action==="whoami")return json({role:member.data!.role,email:member.data!.email});
  if(action==="list"){
    const q=service.from("gp_submissions").select("*").order("created_at",{ascending:false}).limit(100);
    const r=await (isEditor?q:q.eq("owner_id",user.id));need(!r.error,"Einreichungen nicht abrufbar.",503);const members=isEditor?await service.from("gp_members").select("user_id,email"):null;
    need(!members?.error,"Zugänge nicht abrufbar.",503);
    const emails=new Map((members?.data||[]).map(m=>[m.user_id,m.email]));
    return json({submissions:(r.data||[]).map(s=>({...s, ...(isEditor?{submitter_email:emails.get(s.owner_id)||"Unbekannt"}:{})}))});
  }
  if(action==="members"){
    need(isEditor,"Redaktion erforderlich.",403);
    const r=await service.from("gp_members").select("email,role,enabled,created_at").order("email");need(!r.error,"Zugänge nicht abrufbar.",503);return json({members:r.data});
  }
  if(action==="memberStatus"){
    need(isEditor,"Redaktion erforderlich.",403);
    const email=text(body.email,254).toLowerCase();need(email!==member.data!.email,"Eigenen Zugang nicht ändern.");
    need(typeof body.enabled==="boolean","Ungültiger Status.");
    const r=await service.from("gp_members").update({enabled:body.enabled}).eq("email",email).eq("role","contributor").select("email").maybeSingle();
    need(!r.error&&r.data,"Zugang nicht gefunden.",404);await audit(null,user.id,body.enabled?"member_enabled":"member_disabled");return json({ok:true});
  }
  if(action==="invite"){
    need(isEditor,"Redaktion erforderlich.",403);
    const email=text(body.email,254).toLowerCase();need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Ungültige E-Mail-Adresse.");
    const role="contributor";
    const old=await service.from("gp_members").select("*").eq("email",email).maybeSingle();
    need(!old.data,"Adresse bereits vorhanden.",409);
    const created=await service.auth.admin.inviteUserByEmail(email,{redirectTo:ORIGIN+"/redaktion/"});need(!created.error&&created.data.user,"Einladung konnte nicht gesendet werden.",409);
    const r=await service.from("gp_members").insert({email,user_id:created.data.user!.id,role});
    need(!r.error,"Freischaltung fehlgeschlagen.",503);await audit(null,user.id,"invite",{role});return json({ok:true});
  }
  if(action==="inspectDocument"){
    need(isEditor,"Redaktion erforderlich.",403);
    const path=pdfPath(body.path), current=await officialDocument(path);
    const fields=[...Object.keys(enumFields),...textFields,"modes","fixed_date","pascha_offset","weekday"];
    const metadata=Object.fromEntries(fields.filter(k=>k in current.metadata).map(k=>[k,current.metadata[k]]));
    return json({path,pdf_sha:current.pdf_sha,metadata_sha:current.metadata_sha,metadata});
  }
  if(action==="manageDocument"){
    need(isEditor,"Redaktion erforderlich.",403);
    need(body.confirmed===true,"Redaktionelle Änderung ausdrücklich bestätigen.");
    const operation=body.operation;need(["move","metadata","remove"].includes(operation),"Ungültige Änderung.");
    const source=pdfPath(body.source), current=await officialDocument(source);
    need(body.expected_sha===current.pdf_sha&&body.expected_meta_sha===current.metadata_sha,"Dokument oder Angaben wurden inzwischen geändert. Bitte neu auswählen.",409);
    let target:string|null=operation==="remove"?null:source, metadata:Record<string,unknown>|null=null;
    if(operation==="move"){
      target=pdfPath(body.target);
      need(target!==source,"Bitte neuen Zielordner oder Dateinamen wählen.");
      need(!await officialTarget(target,current.index)&&!officialFile(current.index,sidecarPath(target)),"Ziel ist bereits belegt.",409);
    }else if(operation==="metadata"){
      const records=current.metadata.recordings??[];
      need(Array.isArray(records)&&records.length<=5&&(!records.length||current.metadata.pdf_sha===current.pdf_sha),"Vorhandene Aufnahmen stimmen nicht mit der PDF überein.",409);
      metadata={...validateMeta(body.metadata),pdf_sha:current.pdf_sha,recordings:records};
    }
    const label=operation==="move"?"Verschieben/Umbenennen":operation==="metadata"?"Angaben ändern":"Aus Bibliothek entfernen";
    const title=text(body.title,250)||source.split("/").pop()!;
    const recordMeta={...(metadata||{}),title,management:{operation,source,target}};
    // A management record is never an upload draft; no storage files are required.
    const add=await service.from("gp_submissions").insert({owner_id:user.id,state:"submitting",target_path:target||source,metadata:recordMeta,note:"",rights_confirmed:true,pdf_required:false,submission_kind:"legacy",target_base_sha:current.pdf_sha}).select("*").single();
    need(!add.error&&add.data,"Änderung konnte nicht gespeichert werden.",503);
    const id=add.data.id;
    try{
      const command={schema:1,operation,source,target,pdf_sha:current.pdf_sha,metadata_sha:current.metadata_sha,metadata};
      const entry=await blobEntry(".gp-review/manage.json",new TextEncoder().encode(JSON.stringify(command,null,2)+"\n"));
      const base=await gh(SUB,"git/ref/heads/main"), parent=base.object.sha, commit=await gh(SUB,"git/commits/"+parent);
      const tree=await gh(SUB,"git/trees","POST",{base_tree:commit.tree.sha,tree:[entry]});
      const made=await gh(SUB,"git/commits","POST",{message:"Redaktionelle Katalogänderung "+id,tree:tree.sha,parents:[parent]});
      need(SHA.test(made.sha),"Ungültiger Git-Commit.",502);
      const branch="portal-"+id;await gh(SUB,"git/refs","POST",{ref:"refs/heads/"+branch,sha:made.sha});
      const pr=await gh(SUB,"pulls","POST",{title:label+": "+title.slice(0,100),body:"Redaktionell bestätigte Änderung "+id,head:branch,base:"main"});
      await transition(id,"submitting","approving",{github_pr:pr.number,github_head:made.sha,reviewer_id:user.id,reviewed_at:new Date().toISOString()});
      await audit(id,user.id,"management_approved",{operation,pr:pr.number,head:made.sha});
      try{
        await gh(NOTES,"actions/workflows/publish-submission.yml/dispatches","POST",{ref:"master",inputs:{submission_number:String(pr.number),mode:"publish",reviewed_commit:made.sha}});
        await transition(id,"approving","publishing");
        return json({ok:true,id,pr:pr.number});
      }catch(e){await transition(id,"approving","failed",{failure:"Veröffentlichung prüfen; nicht blind erneut starten."});throw e}
    }catch(e){
      const existing=await rowById(id);
      if(existing.state==="submitting")await transition(id,"submitting","failed",{failure:"Redaktionelle Änderung fehlgeschlagen."});
      throw e;
    }
  }
  if(action==="begin"){
    const path=pdfPath(body.path),metadata=validateMeta(body.metadata);
    const kind=body.kind??"new";need(kind==="new"||kind==="replace","Ungültige Einreichungsart.");
    const existing=await officialTarget(path);
    need(kind==="replace"?!!existing:!existing,kind==="replace"?"Die ausgewählte Note ist nicht mehr vorhanden.":"Diese Note existiert bereits. Bitte als Aktualisierung einreichen.",409);
    const before=existing?.sha||null;
    need(body.rights===true,"Veröffentlichungsrechte müssen bestätigt werden.");
    const r=await service.from("gp_submissions").insert({owner_id:user.id,target_path:path,metadata,note:text(String(body.note||"").replace(/\r?\n/g," "),2000),rights_confirmed:true,pdf_required:true,submission_kind:kind,target_base_sha:before}).select("*").single();
    need(!r.error,"Entwurf konnte nicht gespeichert werden.",503);await audit(r.data.id,user.id,"draft_created");
    return json({id:r.data.id,prefix:user.id+"/"+r.data.id+"/"});
  }
  const row=await rowById(body.id);
  if(action==="submit"){
    need(row.pdf_required===true&&row.owner_id===user.id&&row.state==="draft","Eigener Entwurf erforderlich.",403);
    await transition(row.id,"draft","submitting");
    try{
      const data=await asset(row,"score.pdf"),header=new TextDecoder().decode(data.slice(0,16)),tail=new TextDecoder().decode(data.slice(-2048));
      need(/^%PDF-[12]\.\d/.test(header)&&tail.includes("%%EOF"),"Ungültige PDF-Datei.");
      const path=pdfPath(row.target_path);const current=await officialTarget(path);
      if(row.submission_kind!=="legacy")need((current?.sha||null)===row.target_base_sha,"Die veröffentlichte Note wurde inzwischen geändert. Bitte neu einreichen.",409);
      const entry=await blobEntry(path,data), metadata=validateMeta(row.metadata);
      const entries=[entry], recordings=[];
      if(body.audio===true){
        const audio=await asset(row,"recording-1.mp3");need((audio[0]===73&&audio[1]===68&&audio[2]===51)||(audio[0]===255&&(audio[1]&224)===224),"Ungültige MP3-Datei.");
        const sha=await digest(audio), audioEntry=await blobEntry(".gp-audio/"+sha+".mp3",audio);entries.push(audioEntry);
        recordings.push({path:sha+".mp3",sha,title:text(body.audio_title||"Aufnahme"),performer:text(body.performer||"")});
      }
      const manifest={...metadata,pdf_sha:entry.sha,recordings};entries.push(await blobEntry(".gp-metadata/"+path+".json",new TextEncoder().encode(JSON.stringify(manifest,null,2)+"\n")));
      if(row.submission_kind!=="legacy")entries.push(await blobEntry(".gp-review/target.json",new TextEncoder().encode(JSON.stringify({schema:1,path,previous_sha:row.target_base_sha})+"\n")));
      const base=await gh(SUB,"git/ref/heads/main"), parent=base.object.sha, commit=await gh(SUB,"git/commits/"+parent);
      const tree=await gh(SUB,"git/trees","POST",{base_tree:commit.tree.sha,tree:entries});
      const made=await gh(SUB,"git/commits","POST",{message:"Portal-Einreichung "+row.id,tree:tree.sha,parents:[parent]});
      need(SHA.test(made.sha),"Ungültiger Git-Commit.",502);
      const branch="portal-"+row.id;await gh(SUB,"git/refs","POST",{ref:"refs/heads/"+branch,sha:made.sha});
      const pr=await gh(SUB,"pulls","POST",{title:"Noteneinreichung: "+String(metadata.title).slice(0,100),body:"Portal-Einreichung "+row.id+"\n\nFreigabe nur durch die Redaktion.",head:branch,base:"main"});
      await transition(row.id,"submitting","submitted",{github_pr:pr.number,github_head:made.sha,metadata:manifest});
      await audit(row.id,user.id,"submitted",{pr:pr.number,head:made.sha});return json({ok:true,pr:pr.number});
    }catch(e){await transition(row.id,"submitting","failed",{failure:"Einreichung fehlgeschlagen; Redaktion kontaktieren."});throw e}
  }
  if(action==="approve"){
    need(isEditor&&row.state==="submitted"&&row.pdf_required===true,"Redaktion und offene Einreichung erforderlich.",403);
    need(SHA.test(body.reviewed_commit||"")&&body.reviewed_commit===row.github_head,"Geprüfter Commit stimmt nicht überein.",409);
    const current=await officialTarget(pdfPath(row.target_path));if(row.submission_kind!=="legacy")need((current?.sha||null)===row.target_base_sha,"Die veröffentlichte Note wurde inzwischen geändert. Bitte neu prüfen und einreichen.",409);
    const pr=await gh(SUB,"pulls/"+row.github_pr);need(pr.state==="open"&&!pr.draft&&pr.head.sha===row.github_head&&pr.base.ref==="main"&&pr.head.repo.full_name===SUB,"GitHub-Einreichung wurde geändert.",409);
    await transition(row.id,"submitted","approving",{reviewer_id:user.id,reviewed_at:new Date().toISOString()});
    // A dispatch failure may be ambiguous: do not automatically retry with write access.
    try{
      await gh(NOTES,"actions/workflows/publish-submission.yml/dispatches","POST",{ref:"master",inputs:{submission_number:String(row.github_pr),mode:"publish",reviewed_commit:row.github_head}});
      await transition(row.id,"approving","publishing");await audit(row.id,user.id,"approved",{pr:row.github_pr,head:row.github_head});return json({ok:true});
    }catch(e){await transition(row.id,"approving","failed",{failure:"Veröffentlichung prüfen; nicht blind erneut starten."});throw e}
  }
  if(action==="reject"){
    need(isEditor&&row.state==="submitted"&&row.pdf_required===true,"Redaktion und offene Einreichung erforderlich.",403);
    await transition(row.id,"submitted","approving");
    try{await gh(SUB,"pulls/"+row.github_pr,"PATCH",{state:"closed"});await transition(row.id,"approving","rejected",{rejection_reason:text(body.reason||"Nicht freigegeben.",2000),reviewer_id:user.id,reviewed_at:new Date().toISOString()});await audit(row.id,user.id,"rejected");return json({ok:true});}
    catch(e){await transition(row.id,"approving","failed",{failure:"Ablehnung überprüfen."});throw e}
  }
  if(action==="sync"){
    need(isEditor||row.owner_id===user.id,"Kein Zugriff.",403);
    if(row.state==="publishing"){
      const pr=await gh(SUB,"pulls/"+row.github_pr);
      const comments=await gh(SUB,"issues/"+row.github_pr+"/comments?per_page=100");
      if(pr.state==="closed"&&!pr.merged&&comments.some((c:any)=>c.body.includes("Geprüfter Stand `"+row.github_head+"` erfolgreich veröffentlicht."))){
        await transition(row.id,"publishing","published");await audit(row.id,user.id,"publication_confirmed");return json({ok:true,state:"published"});
      }
      if(pr.state==="open"&&comments.some((c:any)=>c.body==="Veröffentlichung des geprüften Stands `"+row.github_head+"` fehlgeschlagen. Bitte GitHub Actions prüfen.")){
        await transition(row.id,"publishing","failed",{failure:"Veröffentlichung fehlgeschlagen. GitHub Actions prüfen; nicht blind erneut starten."});await audit(row.id,user.id,"publication_failed");return json({ok:true,state:"failed"});
      }
    }
    return json({ok:true,state:row.state});
  }
  throw new PortalError("Unbekannte Aktion.");
 }catch(e){if(e instanceof PortalError)return json({error:e.message},e.status);console.error("Portal request failed");return json({error:"Vorgang fehlgeschlagen. Bitte später erneut versuchen."},500);}
});
