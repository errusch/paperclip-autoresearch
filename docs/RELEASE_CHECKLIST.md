# Release Checklist

## Before Tagging

- update README if install or compatibility expectations changed
- update any docs affected by worker or UI behavior changes
- make sure Linear issue notes reflect what actually shipped

## Required Checks

- `pnpm test`
- `pnpm typecheck`
- `pnpm build`
- `pnpm smoke:package`

## Fresh Install Walkthrough

- start a fresh Paperclip instance
- install the built plugin package
- verify:
  - dashboard widget
  - plugin page
  - settings page
  - issue detail tab
- create a real experiment
- run one baseline round
- verify the issue comment contract

## Latest Verified Local Environment

- Paperclip app: `/Users/eric/.openclaw/paperclip-app`
- Paperclip data dir: `/Users/eric/.paperclip-fresh`
- plugin key: `errusch.paperclip-autoresearch`
- healthy local server: `http://127.0.0.1:3100`

## Product-Quality Checks

- experiment status is understandable without reading logs
- round history is understandable without reading worker code
- issue comments and UI agree on the latest round result
- blocked/stale states are visible and honest
- settings names are understandable to an operator

## Release Notes Should Mention

- engine/state changes
- UI surface changes
- compatibility notes
- any migration or behavior changes for existing experiments
