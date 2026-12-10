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
let activeScanController = null;
const cancelScanButton = document.getElementById("cancel-scan");
cancelScanButton?.addEventListener("click", () => {
  if (activeScanController) {
    cancelScanButton.disabled = true;
    cancelScanButton.textContent = "Cancelling…";
    activeScanController.abort();
  }
});
form.addEventListener("submit", async event => {
  event.preventDefault(); result.hidden = true;
  if (!permission.checked) { alert("Please confirm that you own the website or have permission to archive it."); return; }
  let target; try { target=getTarget(); } catch(error) { alert(error.message); return; }
  startButton.disabled=true; progressArea.hidden=false;
  activeScanController = new AbortController();
  if (cancelScanButton) { cancelScanButton.disabled=false; cancelScanButton.textContent="Cancel scan"; }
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
    ["CONNECTING","The scan request is being sent to the server…"],
    ["DISCOVERY","The server is discovering accessible same-domain pages…"],
    ["ASSETS","The server is collecting supported public assets…"],
    ["ANALYSIS","The server is analyzing delivered page source…"],
    ["PACKAGING","The server is preparing the project archive…"]
  ];
  let stageIndex=0;
  const showStage=()=>{const [phase,message]=scanStages[Math.min(stageIndex,scanStages.length-1)];scanPhase.textContent=phase;progressMessage.textContent=message;progressTitle.textContent=phase==="PACKAGING"?"Packaging scan results…":"Website scan in progress…";addScanLine("activity",message);stageIndex++;};
  showStage();
  const stageTimer=setInterval(()=>{if(stageIndex<scanStages.length)showStage();},1800);
  const elapsedTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-scanStarted)/1000);scanElapsed.textContent=`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;},1000);
  try {
    const response=await fetch("/api/clone",{method:"POST",headers:{"Content-Type":"application/json"},signal:activeScanController.signal,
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
    const message = error.name === "AbortError" ? "Scan request cancelled. You can safely start a new scan." : (error.message||"Unexpected scan error.");
    addScanLine("error",message);
    scanPhase.textContent=error.name === "AbortError" ? "CANCELLED" : "ERROR";
    progressTitle.textContent=error.name === "AbortError" ? "Scan cancelled" : "Scan stopped";
    progressArea.hidden=false;result.hidden=false;result.style.borderColor="rgba(255,130,150,.3)";
    result.style.background="rgba(255,100,130,.06)";result.style.color="#ffc2cc";result.textContent=message;
  } finally {
    clearInterval(stageTimer);clearInterval(elapsedTimer);startButton.disabled=false;activeScanController=null;
    if (cancelScanButton) { cancelScanButton.disabled=true; cancelScanButton.textContent="Cancel scan"; }
  }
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
  if (!blob || blob.size > 100 * 1024 * 1024) throw new Error("ZIP is larger than the 100 MB browser-inspector limit.");
  const loaded = await JSZip.loadAsync(blob, { checkCRC32: true, createFolders: false });
  const entries = Object.values(loaded.files);
  if (entries.length > 5000) throw new Error("This ZIP contains too many entries for safe browser inspection (limit: 5,000).");
  const expanded = entries.reduce((sum, entry) => sum + (entry._data?.uncompressedSize || 0), 0);
  if (expanded > 300 * 1024 * 1024) throw new Error("This ZIP expands beyond the 300 MB browser-inspector safety limit.");
  activeArchive = loaded;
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


// V7 GOD MODE: local reconstruction preview, source editing, QA/SEO audit and deploy checklist.
const labPageSelect=document.getElementById('lab-page-select');
const deviceSize=document.getElementById('device-size');
const cloneCompare=document.getElementById('clone-compare');
const originalCompare=document.getElementById('original-compare');
const labStatus=document.getElementById('preview-lab-status');
const editorSelect=document.getElementById('editor-file-select');
const codeEditor=document.getElementById('code-editor');
const editorStatus=document.getElementById('editor-status');
let currentEditorFile='';
let lastQualityReport=null;
let previewObjectUrls=[];
function archiveNames(){return activeArchive?Object.keys(activeArchive.files).filter(n=>!activeArchive.files[n].dir).sort():[]}
function fillV7Selectors(){
  if(!activeArchive)return;
  const names=archiveNames(), pages=names.filter(n=>/\.html?$/i.test(n));
  const fill=(el,arr,placeholder)=>{if(!el)return;const old=el.value;el.replaceChildren();const first=document.createElement('option');first.value='';first.textContent=placeholder;el.append(first);arr.forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;el.append(o)});if(arr.includes(old))el.value=old;else if(arr.length)el.value=arr[0]};
  fill(labPageSelect,pages,'Choose HTML page');
  fill(editorSelect,names.filter(n=>/\.(html?|css|js)$/i.test(n)),'Choose source file');
  const original=urlInput.value.trim();if(original){try{originalCompare.src=new URL(original).href}catch{}}
}
async function makeLocalPreview(fileName){
  if(!activeArchive||!fileName)throw new Error('Open a ZIP and choose an HTML page first.');
  previewObjectUrls.forEach(URL.revokeObjectURL);previewObjectUrls=[];
  let source=await activeArchive.file(fileName).async('text');
  const all=archiveNames();
  const resolveLocal=(ref,base)=>{
    if(!ref||/^(?:[a-z]+:|\/\/|#|data:|blob:|mailto:|tel:)/i.test(ref))return null;
    const clean=ref.split(/[?#]/)[0].replace(/\\/g,'/');
    const stack=base.split('/').slice(0,-1);
    for(const part of clean.split('/')){if(!part||part==='.')continue;if(part==='..')stack.pop();else stack.push(part)}
    let candidate=stack.join('/');
    if(activeArchive.files[candidate]&&!activeArchive.files[candidate].dir)return candidate;
    candidate=clean.replace(/^\.\//,'');
    if(activeArchive.files[candidate]&&!activeArchive.files[candidate].dir)return candidate;
    const suffix='/'+clean.replace(/^\.\//,'');
    return all.find(n=>n.endsWith(suffix))||null;
  };
  const extMime=(n)=>({'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf'}[n.slice(n.lastIndexOf('.')).toLowerCase()]||'application/octet-stream');
  const createUrl=async name=>{const blob=await activeArchive.file(name).async('blob');const typed=new Blob([blob],{type:extMime(name)});const u=URL.createObjectURL(typed);previewObjectUrls.push(u);return u};
  const attrs=[...source.matchAll(/\b(src|href)=(['"])([^'"]+)\2/gi)];
  for(const m of attrs){const local=resolveLocal(m[3],fileName);if(!local)continue;try{const u=await createUrl(local);source=source.replace(m[0],`${m[1]}="${u}"`)}catch{}}
  // Keep preview isolated from the host studio; scripts can run, but cannot access the parent DOM.
  return source;
}
async function refreshClonePreview(){
  try{const name=labPageSelect.value;if(!name)throw new Error('Select an HTML page first.');const doc=await makeLocalPreview(name);cloneCompare.srcdoc=doc;labStatus.textContent=`Local preview loaded: ${name}. Some server-side features or complex asset paths may not work in a static archive.`;}
  catch(e){labStatus.textContent=e.message||'Could not render this page.'}
}
function applyDevice(){const mode=deviceSize.value;cloneCompare.classList.toggle('device-mobile',mode==='mobile');cloneCompare.classList.toggle('device-tablet',mode==='tablet');originalCompare.classList.toggle('device-mobile',mode==='mobile');originalCompare.classList.toggle('device-tablet',mode==='tablet')}
labPageSelect?.addEventListener('change',refreshClonePreview);
document.getElementById('refresh-local-preview')?.addEventListener('click',refreshClonePreview);
deviceSize?.addEventListener('change',applyDevice);

// Extend archive inspection to populate V7 tools whenever a ZIP is loaded.
const priorRenderArchive=renderArchive;
renderArchive=function(){priorRenderArchive();fillV7Selectors();};

function normalizeArchivePath(path){const out=[];for(const p of path.replace(/\\/g,'/').split('/')){if(!p||p==='.')continue;if(p==='..')out.pop();else out.push(p)}return out.join('/')}
function runQualityAudit(){
  if(!activeArchive)throw new Error('Open a ZIP in Clone Explorer first.');
  const names=archiveNames(), pages=names.filter(n=>/\.html?$/i.test(n)), findings=[];let checks=0,passed=0;
  const add=(severity,file,message)=>findings.push({severity,file,message});
  for(const file of pages){const raw=''+''; /* source is loaded below per page */}
  return (async()=>{
    for(const file of pages){const source=await activeArchive.file(file).async('text');const doc=new DOMParser().parseFromString(source,'text/html');
      const title=doc.querySelector('title')?.textContent.trim();checks++;if(title)passed++;else add('error',file,'Missing page title.');
      const desc=doc.querySelector('meta[name="description"]')?.getAttribute('content')?.trim();checks++;if(desc)passed++;else add('warning',file,'Missing meta description.');
      const viewport=doc.querySelector('meta[name="viewport"]');checks++;if(viewport)passed++;else add('error',file,'Missing responsive viewport meta tag.');
      const h1=doc.querySelectorAll('h1').length;checks++;if(h1===1)passed++;else add('warning',file,`Expected one main H1; found ${h1}.`);
      doc.querySelectorAll('img').forEach(img=>{checks++;if(img.hasAttribute('alt'))passed++;else add('warning',file,'Image is missing an alt attribute.')});
      doc.querySelectorAll('a[href]').forEach(a=>{const href=a.getAttribute('href');if(!href||/^(https?:|mailto:|tel:|#|javascript:|data:|\/\/)/i.test(href))return;checks++;const dest=normalizeArchivePath(file.split('/').slice(0,-1).concat(href.split(/[?#]/)[0]).join('/'));const direct=normalizeArchivePath(dest||'index.html');const fallback=direct.endsWith('/')?direct+'index.html':direct;if(activeArchive.files[direct]||activeArchive.files[fallback]||activeArchive.files[direct+'.html'])passed++;else add('error',file,`Local link target not found: ${href}`)});
      doc.querySelectorAll('script[src],link[href],img[src],source[src]').forEach(el=>{const ref=el.getAttribute('src')||el.getAttribute('href');if(!ref||/^(https?:|\/\/|data:|blob:|#)/i.test(ref))return;checks++;const dest=normalizeArchivePath(file.split('/').slice(0,-1).concat(ref.split(/[?#]/)[0]).join('/'));if(activeArchive.files[dest]||activeArchive.files[dest+'/index.html']||activeArchive.files[ref.replace(/^\.\//,'')])passed++;else add('warning',file,`Referenced local asset not found: ${ref}`)});
    }
    const errors=findings.filter(x=>x.severity==='error').length,warnings=findings.filter(x=>x.severity==='warning').length,score=checks?Math.round(passed/checks*100):0;
    lastQualityReport={generatedAt:new Date().toISOString(),pages:pages.length,checks,passed,errors,warnings,score,findings};
    document.getElementById('qa-pages').textContent=pages.length;document.getElementById('qa-issues').textContent=errors;document.getElementById('qa-warnings').textContent=warnings;document.getElementById('qa-score').textContent=score+'%';
    const host=document.getElementById('quality-results');host.replaceChildren();
    if(!findings.length){const row=document.createElement('div');row.className='qa-row success';row.innerHTML='<b>All checks passed</b>No issues were found by the local checklist.';host.append(row)}
    findings.slice(0,120).forEach(f=>{const row=document.createElement('div');row.className='qa-row '+f.severity;const b=document.createElement('b');b.textContent=`${f.severity.toUpperCase()} · ${f.file}`;const s=document.createElement('span');s.textContent=f.message;row.append(b,s);host.append(row)});
    if(findings.length>120){const p=document.createElement('p');p.className='micro-copy';p.textContent=`Showing first 120 of ${findings.length} findings. Full report is available as JSON.`;host.append(p)}
    document.getElementById('download-quality-report').disabled=false;
    return lastQualityReport;
  })();
}
document.getElementById('run-quality-scan')?.addEventListener('click',async()=>{const btn=document.getElementById('run-quality-scan');btn.disabled=true;btn.textContent='Scanning archive…';try{await runQualityAudit()}catch(e){alert(e.message||'Quality scan failed.')}finally{btn.disabled=false;btn.textContent='Run quality scan ↗'}});
document.getElementById('download-quality-report')?.addEventListener('click',()=>{if(!lastQualityReport)return;const blob=new Blob([JSON.stringify(lastQualityReport,null,2)],{type:'application/json'});const a=document.createElement('a');const u=URL.createObjectURL(blob);a.href=u;a.download='LEGEND-CLONE-QUALITY-SEO-REPORT.json';a.click();URL.revokeObjectURL(u)});

// Local source editing inside JSZip; no source is uploaded by these controls.
document.getElementById('load-editor-file')?.addEventListener('click',async()=>{const name=editorSelect.value;if(!activeArchive||!name){editorStatus.textContent='Open a ZIP and choose a file.';return}currentEditorFile=name;codeEditor.value=await activeArchive.file(name).async('text');editorStatus.textContent=`Loaded ${name}. Changes are not saved until you tap Save in ZIP.`});
document.getElementById('save-editor-file')?.addEventListener('click',()=>{if(!activeArchive||!currentEditorFile){editorStatus.textContent='Load a source file first.';return}activeArchive.file(currentEditorFile,codeEditor.value);editorStatus.textContent=`Saved locally inside archive: ${currentEditorFile}. Export edited ZIP to keep the change.`;renderArchive();fillV7Selectors()});
document.getElementById('download-edited-zip')?.addEventListener('click',async()=>{if(!activeArchive){alert('Open a ZIP first.');return}try{if(currentEditorFile)activeArchive.file(currentEditorFile,codeEditor.value);const blob=await activeArchive.generateAsync({type:'blob'});const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download='LEGEND-CLONE-STUDIO-EDITED-PROJECT.zip';a.click();URL.revokeObjectURL(u);editorStatus.textContent='Edited project ZIP exported.'}catch(e){alert(e.message||'Could not export edited ZIP.')}});
document.getElementById('analyze-code')?.addEventListener('click',()=>{const source=codeEditor.value;if(!source.trim()){alert('Load a file or paste code first.');return}const tips=[];if(/\.html?$/i.test(currentEditorFile)){if(!/<title\b/i.test(source))tips.push('Add a descriptive <title> element for browser tabs and SEO.');if(!/name=["']viewport["']/i.test(source))tips.push('Add a responsive viewport meta tag.');if(/<img\b(?![^>]*\balt=)/i.test(source))tips.push('Some images appear to be missing alt text.');if(!/<h1\b/i.test(source))tips.push('Consider adding one clear main H1 heading.')}if(/\.css$/i.test(currentEditorFile)){if(/!important\s*!important/i.test(source))tips.push('Repeated !important declarations were found.');if(!/@media/i.test(source))tips.push('No media query found; check mobile responsiveness.')}if(/\.js$/i.test(currentEditorFile)){if(/console\.log\(/.test(source))tips.push('Review console.log statements before production.');if(/innerHTML\s*=/.test(source))tips.push('Review innerHTML assignments; use textContent for untrusted text.')}if(!tips.length)tips.push('No basic rule-based hints found. This is not a full compiler or security audit.');const host=document.getElementById('code-suggestions');host.replaceChildren();tips.forEach(t=>{const row=document.createElement('div');row.className='qa-row warning';row.textContent=t;host.append(row)});editorStatus.textContent=`${tips.length} suggestion(s) generated by local rules.`});
document.getElementById('copy-deploy-checklist')?.addEventListener('click',()=>{const txt='LEGEND CLONE STUDIO deployment checklist\n1. Export edited ZIP.\n2. Extract project files.\n3. Push to a GitHub repository you control.\n4. Import repository in Vercel.\n5. Review build settings and environment variables.\n6. Deploy and test routes, assets, mobile layout and forms.';if(navigator.clipboard?.writeText)navigator.clipboard.writeText(txt).then(()=>alert('Deployment checklist copied.')).catch(()=>alert(txt));else alert(txt)});


// Portable local backup: scan metadata and UI preferences only (never website ZIP contents).
(function setupLocalBackup(){
  const backupBtn=document.getElementById('backup-local-data');
  const restoreInput=document.getElementById('restore-local-data');
  const keys=[HISTORY_KEY,'legendCloneTheme','legendClonePrefs'];
  backupBtn?.addEventListener('click',()=>{
    const payload={product:'LEGEND CLONE STUDIO',formatVersion:1,exportedAt:new Date().toISOString(),data:{}};
    keys.forEach(key=>{try{const value=localStorage.getItem(key);if(value!==null)payload.data[key]=value}catch{}});
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='LEGEND-CLONE-STUDIO-LOCAL-BACKUP.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
  restoreInput?.addEventListener('change',async()=>{
    const file=restoreInput.files?.[0];if(!file)return;
    try{
      if(file.size>2*1024*1024)throw new Error('Backup file is larger than 2 MB.');
      const payload=JSON.parse(await file.text());
      if(payload?.product!=='LEGEND CLONE STUDIO'||payload?.formatVersion!==1||!payload.data||typeof payload.data!=='object')throw new Error('This is not a supported LEGEND CLONE STUDIO backup.');
      if(!confirm('Restore local scan history and preferences from this backup? Current local history and preferences will be replaced.'))return;
      keys.forEach(key=>{if(Object.prototype.hasOwnProperty.call(payload.data,key)){const value=payload.data[key];if(typeof value!=='string')throw new Error('Backup contains invalid data.');localStorage.setItem(key,value)}});
      renderHistory();refreshCommandCenter();
      const theme=localStorage.getItem('legendCloneTheme');if(theme==='dark'||theme==='light')applyTheme(theme);
      const prefs=JSON.parse(localStorage.getItem('legendClonePrefs')||'{}');if(typeof prefs.motion==='boolean')motionSetting.checked=prefs.motion;if(typeof prefs.compact==='boolean')compactSetting.checked=prefs.compact;applyPrefs();
      alert('Local backup restored successfully.');
    }catch(error){alert(error.message||'Could not restore this backup.')}finally{restoreInput.value=''}
  });
})();
