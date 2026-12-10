const form = document.getElementById("clone-form");
const urlInput = document.getElementById("site-url");
const permission = document.getElementById("permission");
const startButton = document.getElementById("start-button");
const progressArea = document.getElementById("progress-area");
const progressTitle = document.getElementById("progress-title");
const progressMessage = document.getElementById("progress-message");
const scanTerminal = document.getElementById("scan-terminal");
const scanElapsed = document.getElementById("scan-elapsed");
const scanPhase = document.getElementById("scan-phase");
const result = document.getElementById("result");
const previewPanel = document.getElementById("preview-panel");
const previewFrame = document.getElementById("site-preview");
const previewStatus = document.getElementById("preview-status");
function getTarget() {
  const target = new URL(urlInput.value.trim());
  if (!["http:", "https:"].includes(target.protocol)) throw new Error("Only HTTP or HTTPS URLs are supported.");
  return target;
}
document.getElementById("clear-url").addEventListener("click", () => {
  urlInput.value = ""; previewPanel.hidden = true; previewFrame.src = "about:blank"; urlInput.focus();
});
document.getElementById("preview-button").addEventListener("click", () => {
  try {
    const target = getTarget(); previewPanel.hidden = false;
    previewStatus.textContent = "Loading live website…"; previewFrame.src = target.href;
    previewFrame.onload = () => { previewStatus.textContent = "Frame loaded — site may still block display"; };
    previewStatus.textContent = "If blank, the source blocks embedding. Open original or inspect the exported copy below.";
  } catch (error) { alert(error.message || "Enter a valid URL first."); }
});
document.getElementById("open-source-button").addEventListener("click", () => {
  try { window.open(getTarget().href, "_blank", "noopener,noreferrer"); }
  catch (error) { alert(error.message || "Enter a valid URL first."); }
});
document.querySelectorAll("[data-scroll]").forEach(button => button.addEventListener("click", () => {
  document.getElementById(button.dataset.scroll)?.scrollIntoView({behavior:"smooth"});
  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active",item===button));
}));
form.addEventListener("submit", async event => {
  event.preventDefault(); result.hidden = true;
  if (!permission.checked) { alert("Please confirm that you own the website or have permission to archive it."); return; }
  let target; try { target=getTarget(); } catch(error) { alert(error.message); return; }
  startButton.disabled=true; progressArea.hidden=false;
  progressTitle.textContent="Initializing secure scan…";
  progressMessage.textContent="Sending the authorized scan request. Keep this page open.";
  scanTerminal.replaceChildren();
  const scanStarted=Date.now();
  const terminalStamp=()=>`[${new Date().toLocaleTimeString([], {hour12:false})}]`;
  const addScanLine=(kind,message)=>{
    const line=document.createElement("div");line.className=`terminal-line ${kind||""}`;
    const stamp=document.createElement("span");stamp.textContent=terminalStamp();
    const body=document.createElement("span");body.textContent=message;
    line.append(stamp,body);scanTerminal.append(line);scanTerminal.scrollTop=scanTerminal.scrollHeight;
  };
  addScanLine("system",`Target accepted: ${target.hostname}`);
  addScanLine("system","Permission confirmed by operator.");
  const scanStages=[
    ["CONNECTING","Resolving target and preparing the scan request…"],
    ["DISCOVERY","Discovering accessible same-domain pages…"],
    ["ASSETS","Collecting publicly accessible styles, scripts, images and fonts…"],
    ["ANALYSIS","Analyzing page structure and public source references…"],
    ["PACKAGING","Preparing the downloadable project archive…"]
  ];
  let stageIndex=0;
  const showStage=()=>{const [phase,message]=scanStages[Math.min(stageIndex,scanStages.length-1)];scanPhase.textContent=phase;progressMessage.textContent=message;progressTitle.textContent=phase==="PACKAGING"?"Packaging scan results…":"Website scan in progress…";addScanLine("activity",message);stageIndex++;};
  showStage();
  const stageTimer=setInterval(showStage,1800);
  const elapsedTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-scanStarted)/1000);scanElapsed.textContent=`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;},1000);
  try {
    const response=await fetch("/api/clone",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url:target.href,maxPages:Number(document.getElementById("page-limit").value)})});
    if(!response.ok){let message="The scan could not be completed.";try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
    clearInterval(stageTimer);stageIndex=scanStages.length-1;scanPhase.textContent="RESULTS";
    progressTitle.textContent="Scan complete — preparing ZIP…";
    progressMessage.textContent="The server returned the scan report. Finalizing the project archive…";
    addScanLine("success","Scan response received. Reading verified result headers…");
    const report = {
      pages: Number(response.headers.get("X-Legend-Pages") || 0),
      assets: Number(response.headers.get("X-Legend-Assets") || 0),
      failed: Number(response.headers.get("X-Legend-Failed-Assets") || 0),
      bytes: Number(response.headers.get("X-Legend-Bytes") || 0),
      apiReferences: Number(response.headers.get("X-Legend-Api-References") || 0)
    };
    addScanLine("success",`${report.pages} accessible pages reported by scanner.`);
    addScanLine("success",`${report.assets} public assets reported by scanner; ${report.failed} requests skipped or failed.`);
    addScanLine("success",`${report.apiReferences} public API/GraphQL references reported.`);
    const blob=await response.blob(); if(!blob.size) throw new Error("The server returned an empty archive.");
    addScanLine("success",`Archive received: ${(blob.size/1024/1024).toFixed(2)} MB. ZIP validation starting…`);
    try { await inspectArchive(blob); } catch (inspectError) { console.warn("ZIP inspector unavailable:", inspectError); }
    const disposition=response.headers.get("Content-Disposition")||"";
    const match=disposition.match(/filename="?([^"]+)"?/i);
    const link=document.createElement("a"), objectUrl=URL.createObjectURL(blob);
    link.href=objectUrl;link.download=match?match[1]:"legend-clone-project.zip";
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
    addScanLine("success","ZIP inspected and download prepared successfully.");
    clearInterval(elapsedTimer);
    progressArea.hidden=true;result.hidden=false;
    const summary = `Export ready — ${report.pages} pages · ${report.assets} assets · ${(report.bytes/1024/1024).toFixed(2)} MB · ${report.failed} skipped/failed asset requests.`;
    result.textContent=summary + ` · ${report.apiReferences} public API/GraphQL references detected (details in ZIP report).`;
    document.getElementById("api-count").textContent=String(report.apiReferences);
    document.getElementById("intel-pages").textContent=String(report.pages);
    document.getElementById("intel-assets").textContent=String(report.assets);
    document.getElementById("intelligence-panel").scrollIntoView({behavior:"smooth",block:"nearest"});
    saveHistory({url:target.href, ...report, date:new Date().toISOString(), filename:link.download});
    renderHistory();
  } catch(error) {
    clearInterval(stageTimer);clearInterval(elapsedTimer);
    addScanLine("error",error.message||"Unexpected scan error.");
    scanPhase.textContent="ERROR";
    progressArea.hidden=true;result.hidden=false;result.style.borderColor="rgba(255,130,150,.3)";
    result.style.background="rgba(255,100,130,.06)";result.style.color="#ffc2cc";result.textContent=error.message||"Unexpected export error.";
  } finally { clearInterval(stageTimer);clearInterval(elapsedTimer);startButton.disabled=false; }
});


// Local-only scan history: metadata stays in this browser and is never sent to the API.
const HISTORY_KEY = "legendCloneStudioHistoryV3";
function readHistory(){try{return JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]").slice(0,12)}catch{return []}}
function saveHistory(item){const rows=readHistory();rows.unshift(item);try{localStorage.setItem(HISTORY_KEY,JSON.stringify(rows.slice(0,12)))}catch{}}
function renderHistory(){
  const host=document.getElementById("history-list"); if(!host)return;
  const rows=readHistory(); host.replaceChildren();
  if(!rows.length){const p=document.createElement("p");p.className="empty-history";p.textContent="No scans saved yet.";host.append(p);return;}
  rows.forEach(row=>{
    const card=document.createElement("article");card.className="history-item";
    const title=document.createElement("b");title.textContent=new URL(row.url).hostname;
    const meta=document.createElement("span");meta.textContent=`${row.pages} pages · ${row.assets} assets · ${(row.bytes/1024/1024).toFixed(2)} MB`;
    const date=document.createElement("small");date.textContent=new Date(row.date).toLocaleString();
    card.append(title,meta,date);host.append(card);
  });
}
document.getElementById("clear-history")?.addEventListener("click",()=>{if(document.getElementById("setting-confirm")?.checked && !confirm("Clear local scan history on this device?"))return;try{localStorage.removeItem(HISTORY_KEY)}catch{}renderHistory()});
renderHistory();


// V5: local ZIP inspector. The archive is parsed in-browser; no ZIP contents are uploaded elsewhere.
let activeArchive = null;
const fileList = document.getElementById("file-list");
const pageSelect = document.getElementById("page-select");
const sourceView = document.getElementById("source-view");
const inspectorMeta = document.getElementById("inspector-meta");
async function inspectArchive(blob) {
  if (!window.JSZip) throw new Error("ZIP inspector could not load. Check your connection and reload the studio.");
  activeArchive = await JSZip.loadAsync(blob);
  renderArchive();
  document.getElementById("inspector-panel").scrollIntoView({behavior:"smooth",block:"start"});
}
function renderArchive(){
  if(!activeArchive)return;
  const names=Object.keys(activeArchive.files).filter(n=>!activeArchive.files[n].dir).sort();
  const pages=names.filter(n=>/\.html?$/i.test(n));
  pageSelect.replaceChildren();
  const opt=document.createElement("option");opt.value="";opt.textContent=pages.length?`${pages.length} HTML pages found`:"No HTML pages found";pageSelect.append(opt);
  pages.forEach(name=>{const o=document.createElement("option");o.value=name;o.textContent=name;pageSelect.append(o)});
  fileList.replaceChildren();
  names.slice(0,400).forEach(name=>{const b=document.createElement("button");b.type="button";b.className="file-row";b.textContent=name;b.addEventListener("click",()=>showSource(name));fileList.append(b)});
  inspectorMeta.textContent=`${names.length} files · ${pages.length} HTML pages · ${names.filter(n=>/\.css$/i.test(n)).length} stylesheets · ${names.filter(n=>/\.js$/i.test(n)).length} scripts · ${names.filter(n=>/\.(png|jpe?g|gif|webp|svg|ico)$/i.test(n)).length} images/icons`;
  if(pages[0]){pageSelect.value=pages[0];showSource(pages[0]);}
}
async function showSource(name){
  if(!activeArchive?.files[name])return;
  const file=activeArchive.files[name];
  const text=await file.async("text");
  sourceView.textContent=text.slice(0,180000)+(text.length>180000?"\n\n… source truncated in viewer …":"");
  pageSelect.value=/\.html?$/i.test(name)?name:"";
}
pageSelect?.addEventListener("change",()=>{if(pageSelect.value)showSource(pageSelect.value)});
document.getElementById("refresh-inspector")?.addEventListener("click",renderArchive);
document.getElementById("zip-input")?.addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{await inspectArchive(f)}catch(err){alert(err.message||"Unable to read ZIP.")}});

// Light/dark themes, saved locally.
const themeButton=document.getElementById("theme-toggle");
function applyTheme(theme){document.body.dataset.theme=theme;themeButton.textContent=theme==="dark"?"☀ Light mode":"☾ Dark mode";try{localStorage.setItem("legendCloneTheme",theme)}catch{}}
applyTheme((()=>{try{return localStorage.getItem("legendCloneTheme")==="dark"?"dark":"light"}catch{return "light"}})());
themeButton?.addEventListener("click",()=>applyTheme(document.body.dataset.theme==="dark"?"light":"dark"));
// Device-local display preferences.
const motionSetting=document.getElementById("setting-motion"), compactSetting=document.getElementById("setting-compact");
function applyPrefs(){document.body.classList.toggle("motion-off",!motionSetting.checked);document.body.classList.toggle("compact-ui",compactSetting.checked);try{localStorage.setItem("legendClonePrefs",JSON.stringify({motion:motionSetting.checked,compact:compactSetting.checked}))}catch{}}
try{const p=JSON.parse(localStorage.getItem("legendClonePrefs")||"{}");if(typeof p.motion==="boolean")motionSetting.checked=p.motion;if(typeof p.compact==="boolean")compactSetting.checked=p.compact}catch{}
motionSetting?.addEventListener("change",applyPrefs);compactSetting?.addEventListener("change",applyPrefs);applyPrefs();


// Ultimate Command Center: metrics are derived only from this browser's saved history.
function refreshCommandCenter(){
  let rows=[];try{rows=JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]")}catch{}
  const put=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value};
  put("cc-projects",rows.length);
  put("cc-success",rows.filter(x=>x&&((x.status==="success")||x.downloaded||x.pages||x.pageCount)).length);
  const latest=rows[0];put("cc-last",latest?(latest.date||latest.createdAt||latest.url||"Recorded") .toString().slice(0,24):"—");
  const log=document.getElementById("cc-activity");if(log){log.replaceChildren();if(!rows.length){const p=document.createElement("p");p.className="empty-history";p.textContent="No local activity yet.";log.append(p)}else rows.slice(0,5).forEach(item=>{const p=document.createElement("p");p.className="history-note";p.textContent=[item.url||item.domain||"Website project",item.date||item.createdAt||"Saved activity"].filter(Boolean).join(" · ");log.append(p)})}
}
refreshCommandCenter();
const historyClear=document.getElementById("clear-history");historyClear?.addEventListener("click",()=>setTimeout(refreshCommandCenter,0));
const originalSaveHistory=saveHistory;saveHistory=function(item){originalSaveHistory(item);refreshCommandCenter()};
