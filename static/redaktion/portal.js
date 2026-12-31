"use strict";
(() => {
 const $=id=>document.getElementById(id); const cfg=window.GP_PORTAL_CONFIG||{};
 const ready=!!cfg.url&&!!cfg.publishableKey; const apiBase=String(cfg.url||"").replace(/\/$/,"");
 let session=null, me=null, documents=[], taxonomy={}, email="", loginType="email";
 const states={draft:"Entwurf",submitting:"Wird eingereicht",submitted:"Wartet auf Prüfung",approving:"Wird geprüft",publishing:"Wird veröffentlicht",published:"Veröffentlicht",rejected:"Abgelehnt",failed:"Fehlgeschlagen"};
 const status=(s)=>{$("status").textContent=s||""};
 function el(tag,txt){let e=document.createElement(tag);if(txt!=null)e.textContent=txt;return e}
 function option(v,t){const o=el("option",t);o.value=v;return o}
 function button(t,fn,secondary=false){const b=el("button",t);b.type="button";if(secondary)b.className="secondary";b.addEventListener("click",()=>run(fn,b));return b}
 async function run(fn,b){if(b)b.disabled=true;try{status("");await fn()}catch(e){status(e.message||"Vorgang fehlgeschlagen.")}finally{if(b)b.disabled=false}}
 const headers=()=>({"apikey":cfg.publishableKey,...(session?.access_token?{"Authorization":"Bearer "+session.access_token}:{})});
 async function request(url,opts={}){
  const res=await fetch(url,opts); let result; try{result=await res.json()}catch{result={}};
  if(!res.ok)throw Error(result.error_description||result.msg||result.error||"Vorgang fehlgeschlagen ("+res.status+").");return result;
 }
 async function auth(path,data){return request(apiBase+"/auth/v1/"+path,{method:"POST",headers:{...headers(),"Content-Type":"application/json"},body:JSON.stringify(data)})}
 async function ensureSession(){
  if(!session)throw Error("Bitte melde dich an.");
  if(Date.now()/1000>Number(session.expires_at||0)-30){
    session=await auth("token?grant_type=refresh_token",{refresh_token:session.refresh_token});
    session.expires_at=session.expires_at||Math.floor(Date.now()/1000)+session.expires_in;
    sessionStorage.setItem("gp_session",JSON.stringify(session));
  }
 }
 async function api(action,data={}){await ensureSession();return request(apiBase+"/functions/v1/portal",{method:"POST",headers:{...headers(),"Content-Type":"application/json"},body:JSON.stringify({action,...data})})}
 async function store(path,file,type){await ensureSession();if(!file||file.size<1||file.size>10*1024*1024)throw Error("Datei muss kleiner als 10 MiB sein.");await request(apiBase+"/storage/v1/object/gp-staging/"+path.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers:{...headers(),"Content-Type":type,"x-upsert":"false"},body:file})}
 async function showFile(row,name){
  await ensureSession();const url=apiBase+"/storage/v1/object/authenticated/gp-staging/"+[row.owner_id,row.id,name].map(encodeURIComponent).join("/");
  const r=await fetch(url,{headers:headers()});if(!r.ok)throw Error("Datei nicht verfügbar.");
  const blob=await r.blob(),link=el("a");link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }
 function view(name){document.querySelectorAll(".view").forEach(e=>e.hidden=e.id!==name);document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===name));if(name==="submissions")run(refresh);if(name==="members")run(refreshMembers)}
 async function openApp(){me=await api("whoami");$("session-account").textContent=me.email+" · "+(me.role==="editor"?"Redaktion":"Mitwirkende");$("session-account").hidden=false;$("login").hidden=true;$("app").hidden=false;$("logout").hidden=false;document.querySelectorAll("[data-editor]").forEach(e=>e.hidden=me.role!=="editor");if(me.role==="editor")view("submissions");else view("upload")}
 function logout(){session=null;me=null;sessionStorage.removeItem("gp_session");$("session-account").hidden=true;$("app").hidden=true;$("login").hidden=false;$("logout").hidden=true;$("email-form").hidden=false;$("code-form").hidden=true;$("otp").value=""}
 $("logout").addEventListener("click",()=>run(async()=>{try{await auth("logout",{})}finally{logout()}}));
 $("email-form").addEventListener("submit",e=>{e.preventDefault();run(async()=>{if(!ready)throw Error("Der Redaktionsbereich wird eingerichtet.");email=$("email").value.trim().toLowerCase();loginType="email";try{await auth("otp",{email,create_user:false});}catch(err){if(!/signups not allowed|user not found/i.test(err.message))throw Error("Login-Code konnte nicht versendet werden. Bitte versuche es später erneut.");}$("email-form").hidden=true;$("code-form").hidden=false;status("Falls die Adresse bereits aktiviert ist, erhältst du einen Login-Code. Beim ersten Zugang verwende den Einladungscode.");$("otp").focus()},e.submitter)});
 $("code-form").addEventListener("submit",e=>{e.preventDefault();run(async()=>{session=await auth("verify",{email,token:$("otp").value.trim(),type:loginType});session.expires_at=session.expires_at||Math.floor(Date.now()/1000)+session.expires_in;sessionStorage.setItem("gp_session",JSON.stringify(session));try{await openApp()}catch(err){logout();throw err}},e.submitter)});
 $("invite-code").addEventListener("click",()=>run(async()=>{if(!ready)throw Error("Der Redaktionsbereich wird eingerichtet.");if(!$("email").reportValidity())return;email=$("email").value.trim().toLowerCase();loginType="invite";$("email-form").hidden=true;$("code-form").hidden=false;status("Gib den Einladungscode aus deiner E-Mail ein.");$("otp").focus()},$("invite-code")));
 $("back-email").addEventListener("click",()=>{$("code-form").hidden=true;$("email-form").hidden=false;status("")});
 document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>view(b.dataset.view)));
 const facetLabels={books:"Liturgisches Buch",services:"Gottesdienst",genres:"Gesangsform",styles:"Melodischer Stil",scopes:"Umfang",notations:"Notationssystem",formats:"Ausführung",versions:"Fassung",languages:"Sprache",calendar_usage:"Kalenderzuordnung"};
 const multi=new Set(["books","services","genres","styles","languages"]);
 async function loadCatalog(){
   const [idx,tx]=await Promise.all([request("../catalog-index.json"),request("../catalog-taxonomy.json")]);documents=idx.documents;taxonomy=tx;
   idx.folders.forEach(p=>$("folder").append(option(p,p.replace(/(^|\/)\d\d_/g,"$1").replaceAll("_"," "))));
   Object.entries(facetLabels).forEach(([key,label])=>{const box=el("label",label),select=el("select");select.id="meta-"+key;select.multiple=multi.has(key);if(select.multiple){select.size=Math.min(5,Object.keys(taxonomy[key]||{}).length)}else{select.append(option("","Ohne Angabe"));}Object.entries(taxonomy[key]||{}).forEach(([k,v])=>select.append(option(k,v)));box.append(select);$("taxonomy-fields").append(box)});
   for(let i=1;i<=8;i++){const l=el("label"),c=el("input");c.type="checkbox";c.value=String(i);l.append(c,document.createTextNode(i+". Modus"));$("modes").append(l)}
 }
 const kind=()=>document.querySelector('input[name="upload-kind"]:checked')?.value||"new";
 function plain(v){return String(v||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/ß/g,"ss").replaceAll("_"," ")}
 function populateExisting(){
   const select=$("existing"),prior=select.value,q=plain($("doc-search").value).trim().split(/\s+/).filter(Boolean);
   const matches=documents.filter(d=>q.every(word=>plain([d.title,d.path,d.metadata?.feast,...(d.metadata?.books||[])].join(" ")).includes(word)));
   select.replaceChildren(option("","Dokument auswählen…"));
   const shown=matches.slice(0,100);const keep=documents.find(d=>d.path===prior);
   if(keep&&!shown.some(d=>d.path===keep.path))shown.unshift(keep);
   for(const d of shown)select.append(option(d.path,d.title+" — "+d.path.slice(0,d.path.lastIndexOf("/")).replace(/(^|\/)\d\d_/g,"$1").replaceAll("_"," ")));
   if(prior&&shown.some(d=>d.path===prior))select.value=prior;
   $("search-count").textContent=matches.length+" passende Dokumente"+(matches.length>100?" · Suche verfeinern":"");
 }
 function prefill(d){
   $("title").value=d?.title||"";const m=d?.metadata||{};
   for(const key of Object.keys(facetLabels)){const item=m[key],select=$("meta-"+key);if(!select)continue;if(select.multiple){Array.from(select.options).forEach(o=>o.selected=Array.isArray(item)&&item.includes(o.value))}else select.value=item||""}
   document.querySelectorAll("#modes input").forEach(i=>i.checked=(m.modes||[]).includes(Number(i.value)));
   ["feast","composer","translator","arranger","source"].forEach(k=>$(k).value=m[k]||"");$("occasion").value=m.occasion_types||"";$("fixed").value=m.fixed_date||"";$("pascha").value=m.pascha_offset??"";$("weekday").value=m.weekday||"";updateOccasion();
 }
 function displaySelected(d){
   $("selected-doc").hidden=!d;
   if(d){$("selected-title").textContent=d.title;$("selected-path").textContent=d.path;$("selected-pdf").href="../library/"+d.path.split("/").map(encodeURIComponent).join("/")}
 }
 function updateKind(reset=false){
   const replacing=kind()==="replace";
   $("new-target").hidden=replacing;$("folder").disabled=replacing;$("folder").required=!replacing;
   $("replace-target").hidden=!replacing;$("existing").disabled=!replacing;$("existing").required=replacing;
   $("score-help").textContent=replacing?"Maximal 10 MiB. Der vorhandene Dateiname und Link bleiben erhalten.":"Maximal 10 MiB.";
   if(reset){$("existing").value="";$("doc-search").value="";displaySelected(null);prefill(null)}
   if(replacing)populateExisting();
 }
 document.querySelectorAll('input[name="upload-kind"]').forEach(r=>r.addEventListener("change",()=>updateKind(true)));
 $("doc-search").addEventListener("input",populateExisting);
 $("existing").addEventListener("change",()=>{const d=documents.find(d=>d.path===$("existing").value);displaySelected(d);prefill(d)});
 $("score").addEventListener("change",()=>{if(kind()==="new"&&!$("title").value&&$("score").files[0])$("title").value=$("score").files[0].name.replace(/\.pdf$/i,"").replaceAll("_"," ")});
 function updateOccasion(){const v=$("occasion").value;for(const [id,k] of [["fixed","fixed"],["pascha","pascha"],["weekday","weekly"]]){$(id+"-wrap").hidden=v!==k;$(id).required=v===k}}
 $("occasion").addEventListener("change",updateOccasion);
 function meta(){const result={title:$("title").value.trim(),modes:Array.from(document.querySelectorAll("#modes input:checked")).map(i=>Number(i.value))};for(const key of Object.keys(facetLabels)){const select=$("meta-"+key);if(select.multiple){const values=Array.from(select.selectedOptions).map(o=>o.value);if(values.length)result[key]=values}else if(select.value)result[key]=select.value}["feast","composer","translator","arranger","source"].forEach(k=>{if($(k).value.trim())result[k]=$(k).value.trim()});const occ=$("occasion").value;if(occ)result.occasion_types=occ;if(occ==="fixed")result.fixed_date=$("fixed").value;if(occ==="pascha")result.pascha_offset=Number($("pascha").value);if(occ==="weekly")result.weekday=Number($("weekday").value);return result}
 $("upload-form").addEventListener("submit",e=>{e.preventDefault();run(async()=>{
   const pdf=$("score").files[0],audio=$("recording").files[0];if(!pdf||!pdf.name.toLowerCase().endsWith(".pdf")||pdf.size>10*1024*1024)throw Error("Bitte gültige PDF bis 10 MiB auswählen.");
   if(audio&&(!audio.name.toLowerCase().endsWith(".mp3")||audio.size>10*1024*1024))throw Error("Bitte MP3 bis 10 MiB auswählen.");
   const replacing=kind()==="replace";if(replacing&&!$("existing").value)throw Error("Bitte die vorhandene Note auswählen.");
   const path=replacing?$("existing").value:$("folder").value+"/"+pdf.name;
   if(!replacing&&documents.some(d=>d.path.normalize("NFC").toLocaleLowerCase("de")===path.normalize("NFC").toLocaleLowerCase("de")))throw Error("Dieses Dokument existiert bereits. Wähle „Vorhandene Note aktualisieren“.");
   const start=await api("begin",{path,kind:replacing?"replace":"new",metadata:meta(),rights:$("rights").checked,note:$("note").value});
   status("PDF wird privat hochgeladen …");await store(start.prefix+"score.pdf",pdf,"application/pdf");
   if(audio){status("Aufnahme wird privat hochgeladen …");await store(start.prefix+"recording-1.mp3",audio,"audio/mpeg")}
   status("Einreichung wird in GitHub erfasst …");await api("submit",{id:start.id,audio:!!audio,audio_title:$("audio-title").value,performer:$("performer").value});
   e.target.reset();updateKind(true);updateOccasion();status("Die Einreichung wartet auf redaktionelle Freigabe.");view("submissions");
 },e.submitter)});
 async function refresh(){
   const result=await api("list"),list=$("submission-list");list.replaceChildren();
   if(!result.submissions.length){list.append(el("p","Keine Einreichungen."));return}
   for(const row of result.submissions){const card=el("article");card.className="entry";card.append(el("h2",row.metadata?.title||row.target_path),el("p",row.target_path));const badge=el("span",states[row.state]||row.state);badge.className="state";card.append(badge);if(row.submission_kind==="replace"||row.submission_kind==="new")card.append(el("p",row.submission_kind==="replace"?"Aktualisierung einer vorhandenen Note":"Neue Note"));
    if(row.submitter_email)card.append(el("p","Eingereicht von: "+row.submitter_email+" · "+new Date(row.created_at).toLocaleString("de-AT")));
    const dl=el("dl");dl.className="meta-review";const m=row.metadata||{};
    for(const [key,label] of Object.entries(facetLabels)){if(!m[key])continue;const values=Array.isArray(m[key])?m[key]:[m[key]];dl.append(el("dt",label),el("dd",values.map(v=>taxonomy[key]?.[v]||v).join(", ")))}
    for(const [key,label] of Object.entries({feast:"Fest",modes:"Modus",fixed_date:"Datum",pascha_offset:"Tage relativ zu Pascha",weekday:"Wochentag",composer:"Komponist",translator:"Übersetzung",arranger:"Bearbeitung",source:"Quelle"})){if(m[key]===undefined||m[key]===""||(Array.isArray(m[key])&&!m[key].length))continue;dl.append(el("dt",label),el("dd",Array.isArray(m[key])?m[key].join(", "):String(m[key])))}
    if(dl.children.length)card.append(dl);card.append(el("p",row.rights_confirmed?"Veröffentlichungsrechte bestätigt":"Veröffentlichungsrechte nicht bestätigt"));
    if(row.submission_kind==="replace"){const original=el("a","Bisherige öffentliche PDF öffnen");original.href="../library/"+row.target_path.split("/").map(encodeURIComponent).join("/");original.target="_blank";original.rel="noopener noreferrer";const p=el("p");p.append(original);card.append(p)}
    if(row.note)card.append(el("p",row.note));if(row.rejection_reason)card.append(el("p",row.rejection_reason));if(row.failure)card.append(el("p",row.failure));
    const actions=el("div");actions.className="actions";
    if(row.github_pr&&me.role==="editor"){const link=el("a","GitHub-Verlauf #"+row.github_pr);link.href="https://github.com/german-psaltica/submissions/pull/"+Number(row.github_pr);link.target="_blank";link.rel="noopener noreferrer";const linkP=el("p");linkP.append(link);card.append(linkP)}
    actions.append(button("PDF herunterladen",()=>showFile(row,"score.pdf"),true));if(row.metadata?.recordings?.length)actions.append(button("Aufnahme herunterladen",()=>showFile(row,"recording-1.mp3"),true));
    if(me.role==="editor"&&row.state==="submitted"){
      const check=el("input");check.type="checkbox";const lab=el("label","Ich habe PDF, Angaben und Rechte geprüft.");lab.className="check";lab.prepend(check);card.append(lab);
      const approve=button("Freigeben und veröffentlichen",async()=>{if(!check.checked)throw Error("Bitte Prüfung bestätigen.");await api("approve",{id:row.id,reviewed_commit:row.github_head});await refresh();status("Veröffentlichung gestartet.")});approve.disabled=true;check.addEventListener("change",()=>approve.disabled=!check.checked);actions.append(approve,button("Ablehnen",async()=>{const reason=prompt("Begründung für die Ablehnung:");if(reason===null)return;await api("reject",{id:row.id,reason});await refresh()},true));
    }
    if(row.state==="publishing")actions.append(button("Status prüfen",async()=>{await api("sync",{id:row.id});await refresh()},true));
    card.append(actions);list.append(card);
   }
 }
 async function refreshMembers(){const result=await api("members"),list=$("member-list");list.replaceChildren();for(const member of result.members){const card=el("article");card.className="entry";card.append(el("strong",member.email),el("p",(member.role==="editor"?"Redaktion":"Mitwirkende")+" · "+(member.enabled?"Aktiv":"Gesperrt")));if(member.role==="contributor")card.append(button(member.enabled?"Zugang sperren":"Zugang aktivieren",async()=>{await api("memberStatus",{email:member.email,enabled:!member.enabled});await refreshMembers()},true));list.append(card)}}
 $("refresh").addEventListener("click",()=>run(refresh,$("refresh")));
 $("invite-form").addEventListener("submit",e=>{e.preventDefault();run(async()=>{await api("invite",{email:$("invite-email").value,role:"contributor"});e.target.reset();await refreshMembers();status("Einladung versendet. Nach Bestätigung kann die Person einen Login-Code anfordern.")},e.submitter)});
 async function init(){try{await loadCatalog();updateKind()}catch(e){status("Der Katalog ist noch nicht verfügbar.")}if(!ready){status("Der private Redaktionsbereich ist noch nicht aktiviert.");return}try{const fragment=new URLSearchParams(location.hash.slice(1));if(fragment.has("access_token")||fragment.has("error")){history.replaceState(null,"",location.pathname+location.search);if(fragment.get("type")==="invite"&&fragment.has("access_token")&&fragment.has("refresh_token")){session={access_token:fragment.get("access_token"),refresh_token:fragment.get("refresh_token"),expires_at:Math.floor(Date.now()/1000)+Number(fragment.get("expires_in")||3600)};sessionStorage.setItem("gp_session",JSON.stringify(session))}}if(!session)session=JSON.parse(sessionStorage.getItem("gp_session")||"null");if(session)await openApp()}catch(e){logout();status("Bitte melde dich erneut an.")}}
 init();
})();
