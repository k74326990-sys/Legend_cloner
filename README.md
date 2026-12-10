# LEGEND CLONE STUDIO V2 — MA LEGEND

Created by **MA LEGEND**.

## Deploy
1. Extract this ZIP.
2. Upload the contents of `legend-clone-studio` to your GitHub repository root (do not upload an extra nested folder).
3. Commit the changes and wait for Vercel to deploy.
4. Confirm `/api/clone` returns `{"error":"Use POST."}` when opened with a normal browser GET request.

## Features
- Live original-site preview in an embedded frame when the target site permits framing.
- Button to open the original website in a new tab if framing is blocked.
- Permission-confirmed same-domain HTML page discovery (up to 12 pages).
- Best-effort public asset collection: images, stylesheets, scripts, fonts, icons, media, srcset and limited CSS `url()` assets.
- ZIP export with README and MA LEGEND creator credit.
- Mobile responsive interface and text-selection/context-menu suppression (form controls remain selectable).

## Important technical limits
The preview is a live iframe, not a local rendering of the exported archive. Some sites send `X-Frame-Options` or restrictive Content-Security-Policy headers that prevent embedding.
The exporter is a static archiver, not a full browser automation engine. It does not execute a browser to capture post-JavaScript DOM, and it cannot recreate server-side code, databases, private/login-only areas, protected APIs, payment processing, or backend-dependent interactions. A complete pixel-perfect or fully functional copy cannot be guaranteed. Some external/CDN assets and dynamic content may remain unavailable.
For full browser-rendered captures, deploy a separate authorized browser-rendering service (for example a controlled Playwright worker) and connect it securely; this Vercel-only build does not include that external service.

## Security and permission
Only archive websites you own or have explicit permission to reproduce. Do not bypass access controls, collect credentials, impersonate third parties, or copy private data. The permission checkbox is a user declaration, not independent legal verification.
The API blocks common private-network destinations and limits pages, asset count, asset size, total asset bytes and request time. This is a starter implementation and should receive a professional security review before public high-volume use.
