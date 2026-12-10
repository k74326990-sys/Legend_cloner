# LEGEND CLONE STUDIO — V5
Created by **MA LEGEND**.

A permission-first website preview and static reconstruction starter. Use it only for websites you own or have explicit authorization to reproduce.

## V5 features
- Live original-site preview (subject to the target site's iframe policy).
- Static same-domain page discovery and ZIP export.
- Supported image, stylesheet, script, font, icon, media and responsive-image collection.
- Scan summary in the dashboard and ZIP README: pages, assets, bytes, and skipped/failed asset requests.
- Local-only scan history stored in the current browser/device.
- Blocks requests targeting the studio's own request hostname, plus optional protected domains.
- Basic per-instance rate limiting.
- Dashboard text selection disabled except form controls.

## Deploy
1. Upload/replace the project files in your GitHub repository.
2. Ensure Vercel uses the correct repository and production branch.
3. Deploy the latest commit to Production.
4. Optional: in Vercel → Settings → Environment Variables, add `LEGEND_PROTECTED_DOMAINS` with comma-separated hostnames you own and want this tool to refuse to archive, e.g. `legend-cloner.vercel.app,legendmod.net,www.legendmod.net`. Redeploy after adding it.

The current deployment hostname is blocked automatically when requests are made to that hostname. Add any other owned domains to `LEGEND_PROTECTED_DOMAINS`.

## Important security note
The protection is a deterrent inside this tool, not a guarantee against copying. Public frontend HTML/CSS/JS must be delivered to browsers and can be inspected or downloaded by other tools. Do not store secrets, API keys, private source code, or credentials in frontend files. For stronger protection, keep valuable logic server-side, use authentication for private features, and avoid exposing private content publicly. Basic in-memory rate limiting can reset when serverless instances restart and is not a substitute for a shared rate-limit service.

## Known limitations
This is still a best-effort static archive, not a full browser-rendered clone. It does not execute the target site's JavaScript to capture the final rendered DOM and does not copy backend code, databases, authentication, private pages, protected APIs, payment systems, or server-side functionality. Dynamic routes, lazy-loaded content, third-party resources, complex CSS, and forms may need manual reconstruction. Live preview may be blocked by the target site's iframe policy.

The API uses SSRF checks, redirect revalidation, size/count caps, timeouts, and a basic request limit. Review and test before public high-volume use.


## LEGEND CODE ANALYZER (passive)
The export includes `API-INTELLIGENCE-REPORT.json`, which records API/GraphQL-like references detected in publicly delivered HTML and JavaScript, with the source file where each reference appeared. This is static pattern detection only: it does not call endpoints, bypass authentication, recover private backend code, or reveal server-side secrets. Detected references may be incomplete or inactive.


V5 FEATURES
- Light Crystal and Dark Glass themes (saved locally)
- Responsive desktop, tablet and mobile dashboard
- Original live preview with explicit iframe-blocking limitation
- In-browser ZIP file explorer and HTML source inspector
- Project manifest and passive API reference report in each export
- Device-local scan history and display preferences

ZIP inspection uses JSZip from jsDelivr CDN. If that CDN is unavailable, the normal server-side ZIP export still works, but the in-browser inspector will ask you to reconnect and reload.


V5.1 ULTIMATE COMMAND CENTER
- Adds a unified command-center overview with local project metrics, recent activity and navigation shortcuts.
- Metrics are derived from browser-local scan history only; they do not represent live server health.
- This is not an authenticated admin console. Configure server-side authentication and roles before adding private admin operations.
