# paperclip-autoresearch Codex Operating Guide

This repo is a plugin-native Paperclip product. Treat it as an OSS integration project with three active surfaces:

- plugin worker / experiment engine
- plugin UI / dashboard surfaces
- install/test compatibility against a real Paperclip instance

Use the smallest plugin bundle that matches the task.

## Default Plugin Bundle

Use these first for most work in this repo:

- `GitHub`: repo context, upstream Paperclip repo inspection, issues, PRs, release/publish workflow
- `Figma`: UI planning for dashboard widget, full plugin page, settings page, and issue detail tab
- `Notion`: product spec, experiment workflow docs, plugin behavior docs, compatibility notes
- `Linear`: backlog/state tracking for plugin engine work, UI work, and Paperclip compatibility tasks
- `Google Drive`: screenshots, demos, reference docs, exports, and handoff material

## Secondary Bundle

Use these when the task clearly needs them:

- `Gmail`: GitHub/npm/release/support email triage, collaborator threads
- `Slack`: only if plugin design/release work is happening in a real Slack workspace
- `Canva`: release decks, launch graphics, explainer visuals, marketplace collateral
- `Sentry`: only after the plugin is deployed in a context where runtime monitoring is actually useful
- `Vercel`: only for docs, demo site, or marketing/docs hosting around the plugin; not for the plugin runtime itself

## Rare / Low-Value for This Repo

- `Stripe`: only if this becomes a paid product later
- `Cloudflare`: only if docs/demo infra moves there
- `Hugging Face`: not part of the core plugin workflow
- `Netlify`: only for a docs/demo property if chosen
- `Box`: only if source/reference docs actually live there
- `Build iOS Apps`
- `Test Android Apps`
- `Game Studio`
- `Build Web Apps`

## Best Workflows

### Plugin engine work

Use `GitHub` + `Notion` or `Linear`.

- inspect upstream Paperclip and related repos
- track engine/state/action gaps
- turn findings into implementation tasks
- keep compatibility decisions documented

### UI and UX iteration

Use `Figma` + `GitHub`.

- design plugin-native screens before rewriting UI
- validate dashboard/page/detail-tab hierarchy
- implement with a tight design-to-code loop

### Install and compatibility work

Use `GitHub` + `Notion` + `Google Drive`.

- track Paperclip runtime compatibility
- document install steps and breaking changes
- keep screenshots and proof of render/install behavior

### Release and launch prep

Use `GitHub` + `Gmail` + `Canva`.

- prep README/release notes
- manage notifications and collaborator threads
- create launch visuals or short decks if needed

## Default Session Order

1. `GitHub`
2. `Figma`
3. `Notion` or `Linear`
4. `Google Drive`
5. add `Gmail`, `Slack`, `Canva`, or `Sentry` only if the task requires them

## Anti-pattern

Do not approach this repo like a generic website project.

- The core challenge is plugin/runtime/product fit, not just frontend polish.
- Do not default to `Vercel` or `Build Web Apps` unless the task is specifically docs, demo, or marketing.
- Start with repo + upstream context, then add design/planning tools only where they reduce ambiguity.
