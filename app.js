const form = document.getElementById("clone-form");
const urlInput = document.getElementById("site-url");
const permission = document.getElementById("permission");
const startButton = document.getElementById("start-button");
const progressArea = document.getElementById("progress-area");
const progressTitle = document.getElementById("progress-title");
const progressMessage = document.getElementById("progress-message");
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
    previewFrame.onload = () => { previewStatus.textContent = "Loaded if embedding is allowed"; };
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
  progressTitle.textContent="Collecting authorized website pages…";
  progressMessage.textContent="Saving accessible pages and public assets. Keep this page open.";
  try {
    const response=await fetch("/api/clone",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url:target.href,maxPages:Number(document.getElementById("page-limit").value)})});
    if(!response.ok){let message="The scan could not be completed.";try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
    progressTitle.textContent="Building your ZIP archive…";
    const report = {
      pages: Number(response.headers.get("X-Legend-Pages") || 0),
      assets: Number(response.headers.get("X-Legend-Assets") || 0),
      failed: Number(response.headers.get("X-Legend-Failed-Assets") || 0),
      bytes: Number(response.headers.get("X-Legend-Bytes") || 0),
      apiReferences: Number(response.headers.get("X-Legend-Api-References") || 0)
    };
    const blob=await response.blob(); if(!blob.size) throw new Error("The server returned an empty archive.");
    const disposition=response.headers.get("Content-Disposition")||"";
    const match=disposition.match(/filename="?([^"]+)"?/i);
    const link=document.createElement("a"), objectUrl=URL.createObjectURL(blob);
    link.href=objectUrl;link.download=match?match[1]:"legend-clone-project.zip";
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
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
    progressArea.hidden=true;result.hidden=false;result.style.borderColor="rgba(255,130,150,.3)";
    result.style.background="rgba(255,100,130,.06)";result.style.color="#ffc2cc";result.textContent=error.message||"Unexpected export error.";
  } finally { startButton.disabled=false; }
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
document.getElementById("clear-history")?.addEventListener("click",()=>{try{localStorage.removeItem(HISTORY_KEY)}catch{}renderHistory()});
renderHistory();
