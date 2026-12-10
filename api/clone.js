const cheerio = require("cheerio");
const JSZip = require("jszip");
const dns = require("node:dns/promises");
const net = require("node:net");
const path = require("node:path").posix;

const MAX_ASSET_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_ASSETS = 70;
const MAX_TOTAL_BYTES = 24 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 5;
const requestHits = new Map();

function isProtectedHost(host, requestHost) {
  const protectedHosts = new Set([
    (requestHost || "").split(":")[0].toLowerCase(),
    ...String(process.env.LEGEND_PROTECTED_DOMAINS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean)
  ]);
  return protectedHosts.has(host.toLowerCase());
}
function rateLimited(ip) {
  const now = Date.now();
  const hits = (requestHits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX) { requestHits.set(ip, hits); return true; }
  hits.push(now); requestHits.set(ip, hits);
  return false;
}

function private4(ip) {
  const p=ip.split(".").map(Number);
  return p.length!==4 || p[0]===10 || p[0]===127 || p[0]===0 || p[0]>=224 ||
    (p[0]===169&&p[1]===254) || (p[0]===172&&p[1]>=16&&p[1]<=31) ||
    (p[0]===192&&p[1]===168);
}
function private6(ip) {
  const x=ip.toLowerCase();
  return x==="::"||x==="::1"||x.startsWith("fc")||x.startsWith("fd")||
    x.startsWith("fe80:")||x.startsWith("::ffff:127.")||x.startsWith("::ffff:10.")||
    x.startsWith("::ffff:192.168.");
}
async function checkUrl(raw) {
  const u=new URL(raw);
  if(!["http:","https:"].includes(u.protocol)||u.username||u.password) throw new Error("Only public HTTP/HTTPS URLs are supported.");
  const host=u.hostname.toLowerCase();
  if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")) throw new Error("Local/private addresses are not allowed.");
  const type=net.isIP(host);
  if(type===4&&private4(host)) throw new Error("Private network addresses are not allowed.");
  if(type===6&&private6(host)) throw new Error("Private network addresses are not allowed.");
  if(!type){
    const rows=await dns.lookup(host,{all:true});
    if(!rows.length||rows.some(r=>(net.isIP(r.address)===4&&private4(r.address))||(net.isIP(r.address)===6&&private6(r.address))))
      throw new Error("The hostname resolves to a private or unsupported address.");
  }
  return u;
}
async function fetchSafe(raw) {
  let current=raw;
  for(let n=0;n<=4;n++){
    await checkUrl(current);
    const r=await fetch(current,{redirect:"manual",signal:AbortSignal.timeout(TIMEOUT_MS),
      headers:{"User-Agent":"LEGEND-CLONE-STUDIO/2.0 (authorized static archiver)"}});
    if([301,302,303,307,308].includes(r.status)){
      const loc=r.headers.get("location");if(!loc)return r;current=new URL(loc,current).href;continue;
    }
    return r;
  }
  throw new Error("Too many redirects.");
}
function cleanPath(raw, fallback=".html") {
  const u=new URL(raw);
  let p=decodeURIComponent(u.pathname||"/").replace(/\\/g,"/").split("/")
    .filter(x=>x&&x!=="."&&x!=="..").map(x=>x.replace(/[^a-zA-Z0-9._-]/g,"_")).join("/");
  if(!p)p="index.html";else if(u.pathname.endsWith("/"))p+="/index.html";
  else if(!/\.[a-zA-Z0-9]{1,8}$/.test(p.split("/").pop()))p+=fallback;
  if(u.search)p=p.replace(/(\.[^.]+)?$/,`-${Buffer.from(u.search).toString("hex").slice(0,10)}$1`);
  return p;
}
function localAssetPath(raw) {
  const u=new URL(raw);let p=cleanPath(u.href,".bin");
  return `assets/${u.hostname.replace(/[^a-z0-9.-]/gi,"_")}/${p}`.replace(/\/+/g,"/");
}
function rel(fromFile,toFile){return path.relative(path.dirname(fromFile),toFile)||path.basename(toFile);}
function htmlType(t){return /text\/html|application\/xhtml\+xml/i.test(t||"");}
function assetType(t){return /^(image\/|font\/|text\/css|application\/javascript|text\/javascript|application\/font|application\/octet-stream|audio\/|video\/)/i.test(t||"");}
// Passive source inspection only: never calls discovered endpoints or bypasses auth.
function inspectApiReferences(source, sourceFile, findings) {
  if (!source || findings.size >= 250) return;
  const patterns = [
    /(?:fetch|axios\.(?:get|post|put|patch|delete)|\$\.ajax)\s*\(\s*[`'"]([^`'"]{1,300})/gi,
    /(?:url|endpoint|baseURL|graphqlEndpoint)\s*[:=]\s*[`'"]([^`'"]{1,300})/gi,
    /["'`]((?:https?:\/\/)[^"'`\s]{1,300})["'`]/gi,
    /["'`]((?:\/api\/|\/graphql\b|\/v[0-9]+\/)[^"'`\s]{0,220})["'`]/gi
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(source)) && findings.size < 250) {
      let value = String(m[1] || "").trim();
      if (!value || value.startsWith("data:") || /(?:token|secret|password|authorization|apikey)=/i.test(value)) continue;
      // Keep only URL-like references; discard dynamic template expressions.
      if (/[${}]/.test(value)) continue;
      try {
        const absolute = new URL(value, "https://placeholder.invalid");
        if (absolute.hostname === "placeholder.invalid" && !/^\/(?:api\/|graphql|v[0-9]+\/)/i.test(value)) continue;
        const key = value.slice(0, 300);
        if (!findings.has(key)) findings.set(key, { reference: key, source: sourceFile, type: /graphql/i.test(key) ? "GraphQL reference" : "HTTP/API reference", verification: "Detected in public source; not actively tested" });
      } catch {}
    }
  }
}

module.exports=async function handler(req,res){
  if(req.method!=="POST")return res.status(405).json({error:"Use POST."});
  try{
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const ip = forwarded || req.socket?.remoteAddress || "unknown";
    if (rateLimited(ip)) return res.status(429).json({error:"Rate limit reached. Please try again later."});
    const {url,maxPages=8}=req.body||{};
    if(typeof url!=="string"||url.length>2048)return res.status(400).json({error:"A valid website URL is required."});
    const start=await checkUrl(url);
    if (isProtectedHost(start.hostname, req.headers.host)) return res.status(403).json({error:"This LEGEND CLONE STUDIO website is protected and cannot be archived through this tool."});
    const origin=start.origin;
    const pageLimit=Math.min(12,Math.max(1,Number(maxPages)||8));
    const zip=new JSZip(), queue=[start.href], visited=new Set(), savedAssets=new Map();
    let assetBytes=0, assetCount=0, failedAssets=0;
    const apiFindings = new Map();
    async function saveAsset(raw, depth=0){
      let u;try{u=await checkUrl(raw);}catch{failedAssets++;return null;}
      if(savedAssets.has(u.href))return savedAssets.get(u.href);
      if(assetCount>=MAX_TOTAL_ASSETS||assetBytes>=MAX_TOTAL_BYTES||depth>2)return null;
      try{
        const r=await fetchSafe(u.href);
        if(!r.ok||!assetType(r.headers.get("content-type")))return null;
        const type=(r.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
        const buf=Buffer.from(await r.arrayBuffer());
        if(!buf.length||buf.length>MAX_ASSET_BYTES||assetBytes+buf.length>MAX_TOTAL_BYTES)return null;
        let output=buf;
        const file=localAssetPath(u.href);
        if (/javascript|ecmascript/i.test(type) || /\.m?js$/i.test(u.pathname)) inspectApiReferences(buf.toString("utf8"), u.pathname, apiFindings);
        if(type==="text/css"||u.pathname.toLowerCase().endsWith(".css")){
          let css=buf.toString("utf8");
          const matches=[...css.matchAll(/url\(\s*(['"]?)(?!data:|#)([^)'"]+)\1\s*\)/gi)];
          for(const m of matches.slice(0,60)){
            const ref=m[2].trim();if(!ref||ref.startsWith("data:")||ref.startsWith("#"))continue;
            try{
              const absolute=new URL(ref,u.href).href;
              const child=await saveAsset(absolute,depth+1);
              if(child)css=css.replace(m[0],`url("${rel(file,child)}")`);
            }catch{}
          }
          output=Buffer.from(css);
        }
        zip.file(file,output);savedAssets.set(u.href,file);assetCount++;assetBytes+=buf.length;
        return file;
      }catch{failedAssets++;return null;}
    }
    while(queue.length&&visited.size<pageLimit){
      const pageUrl=queue.shift();if(visited.has(pageUrl))continue;visited.add(pageUrl);
      let r;try{r=await fetchSafe(pageUrl);}catch{continue;}
      if(!r.ok||!htmlType(r.headers.get("content-type")))continue;
      const raw=await r.text();if(raw.length>3_000_000)continue;
      inspectApiReferences(raw, new URL(pageUrl).pathname, apiFindings);
      const $=cheerio.load(raw);const pageFile=cleanPath(pageUrl);
      const pageDir=path.dirname(pageFile);
      $("base").remove();
      $("a[href]").each((_,el)=>{
        const href=$(el).attr("href");if(!href||/^(mailto:|tel:|javascript:|data:|#)/i.test(href))return;
        try{
          const u=new URL(href,pageUrl);u.hash="";
          if(u.origin===origin&&["http:","https:"].includes(u.protocol)){
            if(!visited.has(u.href)&&!queue.includes(u.href)&&queue.length<60)queue.push(u.href);
            $(el).attr("href",rel(pageFile,cleanPath(u.href)));
          }
        }catch{}
      });
      const candidates=[
        ["img[src]","src"],["script[src]","src"],["source[src]","src"],
        ["video[poster]","poster"],["video[src]","src"],["audio[src]","src"],
        ["link[href]","href"],["input[src]","src"]
      ];
      for(const [selector,attr] of candidates){
        for(const el of $(selector).toArray()){
          const rawAttr=$(el).attr(attr);if(!rawAttr||/^(data:|javascript:|#|mailto:)/i.test(rawAttr))continue;
          if(selector==="link[href]"){
            const relAttr=($(el).attr("rel")||"").toLowerCase();
            if(!/(stylesheet|icon|preload|modulepreload|apple-touch-icon)/.test(relAttr))continue;
          }
          try{
            const absolute=new URL(rawAttr,pageUrl).href;
            const local=await saveAsset(absolute);
            if(local)$(el).attr(attr,rel(pageFile,local));
          }catch{}
        }
      }
      // Save responsive image candidates where possible.
      for(const el of $("img[srcset],source[srcset]").toArray()){
        const srcset=$(el).attr("srcset");if(!srcset)continue;
        const rewritten=[];
        for(const part of srcset.split(",")){
          const bits=part.trim().split(/\s+/);if(!bits[0])continue;
          try{const local=await saveAsset(new URL(bits[0],pageUrl).href);rewritten.push(`${local?rel(pageFile,local):bits[0]} ${bits.slice(1).join(" ")}`.trim());}
          catch{rewritten.push(part.trim());}
        }
        $(el).attr("srcset",rewritten.join(", "));
      }
      $("form").each((_,el)=>$(el).attr("data-legend-note","Form/backend actions may require manual reconstruction."));
      zip.file(pageFile,$.html());
    }
    if(!Object.keys(zip.files).length)return res.status(422).json({error:"No accessible HTML pages were found. Check the URL and public access."});
    const readme=`LEGEND CLONE STUDIO V5 — ULTIMATE EDITION — CREATED BY MA LEGEND

Source: ${start.href}
HTML pages saved: ${Object.keys(zip.files).filter(x=>x.endsWith(".html")).length}
Assets saved: ${assetCount}
Asset bytes: ${assetBytes}
Asset fetches skipped or failed: ${failedAssets}

WHAT THIS EXPORT INCLUDES
- Accessible same-domain HTML pages (up to ${pageLimit})
- Public linked images, scripts, stylesheets, fonts, icons, media and responsive image candidates where accessible
- CSS url() assets collected to a limited depth
- Internal page links rewritten to local files

IMPORTANT LIMITATIONS
This is a best-effort static archive, not a complete running copy of a website.
The preview inside the studio shows the live original site and may be blocked by that site's iframe policy.
JavaScript may require original APIs, server-side code, environment variables, databases or services.
Login-only/private content, payment systems, protected APIs and access controls are not copied or bypassed.
Some third-party assets, lazy-loaded content, complex CSS, dynamic routes and forms may need manual work.
No tool can guarantee that every website element can be copied or made functional from public pages alone.

Use only sites you own or have explicit permission to reproduce. Respect copyright, licenses, privacy and terms.`;
    zip.file("README.txt",readme);
    zip.file("API-INTELLIGENCE-REPORT.json", JSON.stringify({
      title: "LEGEND CODE ANALYZER — Passive API Reference Report",
      source: start.href,
      generatedAt: new Date().toISOString(),
      mode: "passive-source-inspection",
      endpointsDetected: apiFindings.size,
      references: [...apiFindings.values()],
      limitations: [
        "References are patterns found in publicly delivered HTML/JavaScript, not proof that an endpoint is live.",
        "No endpoint is called, fuzzed, authenticated against, or tested for vulnerabilities.",
        "Private server routes, hidden backend code, secrets, and authenticated APIs cannot be recovered from a public URL.",
        "Some references may be incomplete, dynamic, deprecated, or false positives."
      ]
    }, null, 2));
    const htmlFiles = Object.keys(zip.files).filter(name => name.endsWith(".html"));
    const assetFiles = Object.keys(zip.files).filter(name => !name.endsWith(".html") && name !== "README.txt" && !name.endsWith(".json"));
    zip.file("CLONE-MANIFEST.json", JSON.stringify({
      product: "LEGEND CLONE STUDIO V5",
      creator: "MA LEGEND",
      source: start.href,
      generatedAt: new Date().toISOString(),
      scope: "same-domain accessible public pages",
      pageCount: htmlFiles.length,
      assetCount,
      failedAssetRequests: failedAssets,
      apiReferencesDetected: apiFindings.size,
      pages: htmlFiles,
      assets: assetFiles,
      limitations: ["Static reconstruction only; server-side behavior and private content are not copied.", "Some dynamic pages and third-party resources may need manual reconstruction.", "Use only websites you own or are authorized to archive."]
    }, null, 2));
    const output=await zip.generateAsync({type:"nodebuffer",compression:"DEFLATE",compressionOptions:{level:5}});
    const filename=`legend-clone-${start.hostname.replace(/[^a-z0-9.-]/gi,"-")}.zip`;
    res.setHeader("Content-Type","application/zip");
    res.setHeader("Content-Disposition",`attachment; filename="${filename}"`);
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Legend-Pages", String(Object.keys(zip.files).filter(x=>x.endsWith(".html")).length));
    res.setHeader("X-Legend-Assets", String(assetCount));
    res.setHeader("X-Legend-Failed-Assets", String(failedAssets));
    res.setHeader("X-Legend-Bytes", String(assetBytes));
    res.setHeader("X-Legend-Api-References", String(apiFindings.size));
    return res.status(200).send(output);
  }catch(error){return res.status(400).json({error:error.message||"Unable to create the archive."});}
};
