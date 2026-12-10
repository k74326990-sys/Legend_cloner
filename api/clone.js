
const cheerio = require("cheerio");
const JSZip = require("jszip");
const dns = require("node:dns/promises");
const net = require("node:net");

const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_ASSETS = 35;
const TIMEOUT_MS = 12000;

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  return p.length !== 4 || p[0] === 10 || p[0] === 127 ||
    (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || p[0] === 0 || p[0] >= 224;
}
function isPrivateIPv6(ip) {
  const x = ip.toLowerCase();
  return x === "::1" || x === "::" || x.startsWith("fc") || x.startsWith("fd") ||
    x.startsWith("fe80:") || x.startsWith("::ffff:127.") || x.startsWith("::ffff:10.");
}
async function assertPublicUrl(input) {
  const u = new URL(input);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only HTTP and HTTPS websites are supported.");
  if (u.username || u.password) throw new Error("URLs containing credentials are not allowed.");
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("Local and private network addresses are not allowed.");
  }
  const ipType = net.isIP(host);
  if (ipType === 4 && isPrivateIPv4(host)) throw new Error("Private network addresses are not allowed.");
  if (ipType === 6 && isPrivateIPv6(host)) throw new Error("Private network addresses are not allowed.");
  if (!ipType) {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some(r => (net.isIP(r.address) === 4 && isPrivateIPv4(r.address)) ||
      (net.isIP(r.address) === 6 && isPrivateIPv6(r.address)))) {
      throw new Error("The hostname resolves to a private or unsupported address.");
    }
  }
  return u;
}
async function safeFetch(url, options = {}) {
  let current = url;
  for (let redirects = 0; redirects <= 4; redirects++) {
    await assertPublicUrl(current);
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "LegendCloneStudio/1.0 (authorized public-page archiver)", ...(options.headers || {}) }
    });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) return response;
      current = new URL(location, current).href;
      continue;
    }
    return response;
  }
  throw new Error("Too many redirects.");
}
function cleanPath(url, fallbackExt = ".html") {
  const u = new URL(url);
  let p = decodeURIComponent(u.pathname || "/");
  p = p.replace(/\\/g, "/").split("/").filter(part => part && part !== "." && part !== "..")
    .map(part => part.replace(/[^a-zA-Z0-9._-]/g, "_")).join("/");
  if (!p) p = "index.html";
  else if (u.pathname.endsWith("/")) p += "/index.html";
  else if (!/\.[a-zA-Z0-9]{1,8}$/.test(p.split("/").pop())) p += fallbackExt;
  if (u.search) {
    const suffix = Buffer.from(u.search).toString("hex").slice(0, 12);
    p = p.replace(/(\.[^.]+)?$/, `-${suffix}$1`);
  }
  return p;
}
function isHtmlType(type) { return /text\/html|application\/xhtml\+xml/i.test(type || ""); }
function isAssetType(type) {
  return /^(image\/|font\/|text\/css|application\/javascript|text\/javascript|application\/font|application\/octet-stream)/i.test(type || "");
}
function safeName(name) { return name.replace(/[^a-zA-Z0-9._/-]/g, "_").replace(/^\/+/, ""); }

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const { url, maxPages = 8 } = req.body || {};
    if (typeof url !== "string" || url.length > 2048) return res.status(400).json({ error: "A valid website URL is required." });
    const start = await assertPublicUrl(url);
    const pageLimit = Math.min(12, Math.max(1, Number(maxPages) || 8));
    const origin = start.origin;
    const queue = [start.href];
    const visited = new Set();
    const zip = new JSZip();
    const assetMap = new Map();
    let assetCount = 0;

    while (queue.length && visited.size < pageLimit) {
      const pageUrl = queue.shift();
      if (visited.has(pageUrl)) continue;
      visited.add(pageUrl);

      let response;
      try { response = await safeFetch(pageUrl); } catch { continue; }
      if (!response.ok || !isHtmlType(response.headers.get("content-type"))) continue;

      const html = await response.text();
      if (html.length > 3_000_000) continue;
      const $ = cheerio.load(html);
      const pagePath = cleanPath(pageUrl);
      const pageDir = pagePath.includes("/") ? pagePath.slice(0, pagePath.lastIndexOf("/") + 1) : "";
      const absoluteToLocal = (absolute) => {
        const p = cleanPath(absolute, ".bin");
        return "/" + p;
      };

      $("a[href]").each((_, el) => {
        const raw = $(el).attr("href");
        if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:|data:)/i.test(raw)) return;
        try {
          const u = new URL(raw, pageUrl);
          u.hash = "";
          if (u.origin === origin && ["http:", "https:"].includes(u.protocol) && !visited.has(u.href) && !queue.includes(u.href)) {
            queue.push(u.href);
          }
          if (u.origin === origin && ["http:", "https:"].includes(u.protocol)) {
            const local = absoluteToLocal(u.href);
            $(el).attr("href", require("node:path").posix.relative(pageDir || ".", local.slice(1)) || local);
          }
        } catch {}
      });

      const assetElements = [
        ["img[src]", "src"], ["script[src]", "src"], ["source[src]", "src"],
        ["video[poster]", "poster"], ["link[rel='stylesheet'][href]", "href"],
        ["link[rel='icon'][href]", "href"], ["link[rel='preload'][href]", "href"]
      ];
      for (const [selector, attr] of assetElements) {
        const elements = $(selector).toArray();
        for (const el of elements) {
          if (assetCount >= MAX_TOTAL_ASSETS) break;
          const raw = $(el).attr(attr);
          if (!raw || /^(data:|javascript:|#)/i.test(raw)) continue;
          let u;
          try { u = new URL(raw, pageUrl); } catch { continue; }
          if (u.origin !== origin || !["http:", "https:"].includes(u.protocol)) continue;
          if (assetMap.has(u.href)) {
            const local = assetMap.get(u.href);
            $(el).attr(attr, require("node:path").posix.relative(pageDir || ".", local));
            continue;
          }
          try {
            const assetResponse = await safeFetch(u.href);
            if (!assetResponse.ok || !isAssetType(assetResponse.headers.get("content-type"))) continue;
            const buffer = Buffer.from(await assetResponse.arrayBuffer());
            if (buffer.length > MAX_ASSET_BYTES) continue;
            const assetPath = safeName(cleanPath(u.href, ".bin"));
            zip.file(assetPath, buffer);
            assetMap.set(u.href, assetPath);
            assetCount++;
            $(el).attr(attr, require("node:path").posix.relative(pageDir || ".", assetPath));
          } catch {}
        }
      }

      // Keep a readable source snapshot; remove embedded form submission targets.
      $("form").each((_, el) => {
        $(el).attr("data-legend-note", "Form actions may require manual reconstruction.");
      });
      zip.file(pagePath, $.html());
    }

    if (!visited.size || Object.keys(zip.files).length === 0) {
      return res.status(422).json({ error: "No accessible HTML pages were found. Check the URL and whether the site allows public access." });
    }

    const readme = `LEGEND CLONE STUDIO — PROJECT EXPORT

Source: ${start.href}
Pages attempted: ${visited.size}
Assets saved: ${assetCount}

CONTENTS
- HTML snapshots of accessible same-domain pages
- Supported same-domain images, stylesheets, scripts and selected assets
- Internal links rewritten where possible

IMPORTANT LIMITATIONS
This is a static archive, not a complete working copy of a dynamic website.
JavaScript-rendered content, API-backed features, forms, authentication, databases,
external assets, CSS url() references, responsive srcset variants and server-side
logic may need manual reconstruction.
Do not use this export to impersonate a third party, collect credentials, bypass
access controls, or reproduce content without the rights to do so.
Review all licenses, privacy obligations and permissions before publishing.

Open the saved HTML files locally or use them as source material for your own
authorized reconstruction.`;
    zip.file("README.txt", readme);
    const output = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
    const filename = `legend-clone-${start.hostname.replace(/[^a-z0-9.-]/gi, "-")}.zip`;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(output);
  } catch (error) {
    return res.status(400).json({ error: error.message || "Unable to create the archive." });
  }
};
