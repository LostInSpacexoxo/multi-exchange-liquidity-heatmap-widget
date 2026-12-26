# Liquidity heatmap v0.1.0

## Goal
Deliver a self-contained canvas Web Component, static demo, TypeScript ESM analytics, and a keyless CLI and local snapshot server for the ten requested Siebly SDKs.

## Decisions
- Use public spot USD or USDT books and Hyperliquid perpetual L2. Treat quotes as comparable without FX adjustment. Keep SDK defaults and attribution. Record failures per venue.
- Bucket notionals by side relative to one cross-venue midpoint. Use the median of populated buckets for walls. Ship raw normalized levels with snapshots so the widget can reselect venues and recompute.
- Keep browser code free of SDKs. Use deterministic data unless a snapshot is supplied. The CLI can reproduce the offline preview with `snapshot --demo`. The served demo uses an on-demand cache with CORS, a one-cycle stale fallback and clean shutdown.
- Use esbuild-wasm for the browser bundle so development installs also avoid postinstall hooks.

## Acceptance criteria
- All ten adapters call the real public SDK methods. No credentials, private operations or raw exchange requests.
- The widget displays quotes, walls, venue health, depth totals and interactive bucket details in both themes. Static and served demos work.
- CLI text, JSON, files and server routes work from an installed tarball on Node 20+.

## Test plan
Use offline fixtures and intercepted SDK transports for analytics, attribution, CLI, HTTP and browser behavior. Run typecheck, lint, build, offline tests and package installation smoke checks. Verify that live tests reject missing opt-in. Do not contact production exchanges during development.
