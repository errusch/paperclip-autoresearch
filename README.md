# paperclip-autoresearch

Plugin-native Paperclip autoresearch for skill and product-skill experiments.

This repo rebuilds the broken `paperclip-plugin-autoresearch` concept as a real Paperclip plugin instead of a UI wrapper around missing host dashboard fields. The plugin owns:

- experiments
- rounds
- benchmark results
- scorecards
- issue-linked comments
- dashboard and plugin-page rendering

## What it ships

- `dashboardWidget`
  - active experiments, blocked runs, recent deltas
- `page`
  - full autoresearch console at the plugin route
- `settingsPage`
  - plugin config for benchmark defaults and comment behavior
- `detailTab` on issues
  - linked experiment and round history

## Core model

Each experiment stores:

- target kind and target ref
- project/workspace binding
- optional linked issue
- optional agent
- benchmark command and metric parser
- eval plan text
- scorecard text
- baseline and candidate round ids

Each round stores:

- kind: `baseline` or `candidate`
- metric result
- score result
- confidence
- git refs before/after
- agent summary
- artifacts

## Install

This repo is structured as a normal Paperclip plugin package.

1. Build the plugin:

```bash
pnpm install
pnpm build
```

2. Install the package into your Paperclip instance using the runtime plugin install flow.

3. Verify these surfaces render:

- dashboard widget
- plugin page
- settings page
- issue detail tab

## Local development

```bash
pnpm install
pnpm dev
pnpm demo:bootstrap
pnpm test
pnpm typecheck
pnpm smoke:package
```

The UI bundle is built from `src/ui/index.tsx` and the worker/manifest are bundled via the Paperclip SDK bundler presets.

## Try the local demo

With a local Paperclip instance running, you can seed a usable demo project/workspace directly from this repo:

```bash
pnpm demo:bootstrap
```

That command will:

- confirm Paperclip is healthy at `http://127.0.0.1:3100`
- ensure a local company exists
- ensure a `paperclip-autoresearch local demo` project exists
- attach this repo as the project's primary workspace
- print the dashboard and plugin console URLs

Then open the plugin console and use the built-in **Try the local demo** card:

1. Click `Start acceptance demo`
2. Wait for the baseline round to finish
3. Click `Run candidate` in the experiment detail
4. Review the linked issue comments and the `Autoresearch` issue tab

If you want to test recovery behavior instead, click `Start recovery demo`, then restart Paperclip while the baseline is still running.

## Important design choices

- no dependency on `/api/companies/:companyId/dashboard`
- no dependency on a fake core `/autoresearch` route
- plugin-owned state is the source of truth
- issue comments are part of the product, not an afterthought
- skill autoresearch is the first-class workflow in v1

## Product docs

- `docs/PRODUCT_SPEC_OUTLINE.md`
- `docs/WORKING_STRUCTURE.md`
- `docs/COMPATIBILITY_MATRIX.md`
- `docs/RELEASE_CHECKLIST.md`

## Fresh-instance verification

This repo has been verified against a clean local Paperclip instance:

- Paperclip app: `/Users/eric/.openclaw/paperclip-app`
- data dir: `/Users/eric/.paperclip-fresh`
- plugin key: `errusch.paperclip-autoresearch`
- verified routes:
  - `/OPE/dashboard`
  - `/OPE/autoresearch`

The compatibility matrix and release checklist both assume that fresh-instance verification is part of every release candidate.

## Source inspiration

- [karpathy/autoresearch](https://github.com/karpathy/autoresearch)
- [paperclipai/paperclip](https://github.com/paperclipai/paperclip)
- [NousResearch/hermes-paperclip-adapter](https://github.com/NousResearch/hermes-paperclip-adapter)
- [gianfrancopiana/openclaw-autoresearch](https://github.com/gianfrancopiana/openclaw-autoresearch)
