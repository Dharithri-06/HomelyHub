# Frontend render audit harness

Mounts the real components in jsdom against a running API. Catches
runtime errors that `vite build` cannot: undefined reads, crashed
render paths, broken data contracts.

It is a QA tool, not part of the app build.

```bash
# terminal 1: API with demo data
cd backend && npm run dev:embedded

# terminal 2
cd Frontend
node qa/render.mjs                          # public pages
QA_ENTRY=qa/entry-auth.jsx node qa/render.mjs   # after a real signup + booking
```

Output is a JSON report between `QA_JSON_START` / `QA_JSON_END`:
one row per page with the number of DOM nodes rendered, the visible
text, and any render error, plus every `console.error` React emitted.

A page that renders 0-2 nodes has crashed or fallen through; a page
with real text is rendering. Panels fail independently, so one bad
page does not hide the rest.

The harness supplies props that parent pages normally pass (for
example `accomodation={[]}` for `MyAccomodation`) and shims the
browser pieces jsdom lacks (Leaflet needs `SVGElement`, axios needs
`XMLHttpRequest`, and cookies are forwarded manually because jsdom
has no cookie jar for fetch).
