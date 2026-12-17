# Pickleball App campaign landing page

Snapshot acfea298fc8f6246d71371b2fe620bbab3abe4e1 from the private preview. This is the complete static landing page, separate from the main web and mobile apps. No dependencies or build step. The hosting platform's project metadata and Git history are omitted.

## Local preview

From this folder run `python3 -m http.server 8080 --bind 127.0.0.1 --directory site`. Open http://127.0.0.1:8080/ and http://127.0.0.1:8080/?platform=android . Serve site at the host root because paths use a root base. Opening the HTML directly from disk will break assets.

## Integration brief for Claude Code

1. Inspect the destination repository, current changes, conventions and hosting configuration. Work on a separate branch such as feature/pickleball-downloads. Preserve unrelated changes. Treat site/ as the source of truth. Copy into a standalone, tracked marketing directory appropriate to the repo. Check git ignore rules. Keep the current homepage, app routes and authentication unchanged.
2. Preserve the navy and gold design, black and red court, real app screens, phone composition, unnumbered section headings and numbered how-to steps. The five HTML files are identical with route-dependent content in inline JavaScript. Maintain parity if editing them. Shared Android styles and behavior are in android.css and android.js.
3. Test /, /partners/, /marketplace/, /groups/ and /tournaments/ on mobile and desktop. Check direct reloads, images, FAQ, feature switcher, sticky header, QR destination and all download buttons. Test default and Android modes, including modal focus and dismissal. Confirm the existing pickleballapp.app/get-app redirects and campaign parameters. The current ct labels do not establish verified install attribution. QR uses a fixed campaign label.
4. Android is a teaser only. The form is deliberately disabled. register() has no implementation. No emails are collected, no database migration has run and no launch email automation exists. Keep disabled pending separate approval. If approved later, validate project ownership, add a dedicated waitlist endpoint with validation, rate limits, duplicate-safe responses, restricted reads and launch-only consent. Store page, placement and UTM tags. Keep secrets server-side. Test before enabling.
5. Prepare hosting instructions for get.pickleballapp.app with site/ as the publish root or equivalent. Report checks, screenshots, changed files and remaining decisions. Do not deploy, modify DNS, send emails or change production data without approval.
