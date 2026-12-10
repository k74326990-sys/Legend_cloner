# LEGEND CLONE STUDIO

A mobile-friendly, permission-first website archiver starter for Vercel.

## Deploy

1. Upload this folder to a new GitHub repository.
2. Import the repository into Vercel.
3. Vercel detects the project automatically. No build command is required.
4. Deploy, then open the generated Vercel URL.

## Use

1. Enter a public website URL that you own or have permission to archive.
2. Choose a page limit.
3. Confirm the permission statement.
4. Select **Analyze & export project**.
5. The browser downloads a ZIP containing accessible same-domain HTML snapshots and supported same-domain assets.

## Important limitations

This first version is a lightweight static archiver. It does not run a full browser engine, so JavaScript-rendered pages may be incomplete. It does not copy login-protected areas, bypass access controls, reproduce backend databases, or guarantee functional forms. Some CSS asset references, external assets, `srcset`, and dynamic behavior need manual reconstruction.

Use only on sites you own or have explicit permission to archive and reproduce. Respect copyright, trademarks, licenses, privacy and site terms. The permission checkbox is a user confirmation, not a legal verification mechanism.

## Technical notes

- Frontend: HTML, CSS, vanilla JavaScript
- API: Vercel Node.js function
- Parsing: Cheerio
- ZIP: JSZip
- Same-domain page crawl, capped at 12 pages
- Asset download capped at 35 assets and 2 MB each
- Basic private-network URL protections are included; this is not a substitute for a hardened production crawler.
