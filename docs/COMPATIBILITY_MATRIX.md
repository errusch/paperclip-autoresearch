# Compatibility and Install Test Matrix

## Goal

Verify that `paperclip-autoresearch` installs and renders cleanly against a fresh Paperclip instance without requiring Paperclip core patches.

## Minimum Surface Checks

For every install candidate, verify:

- dashboard widget renders
- plugin page renders
- settings page renders
- issue detail tab renders for a linked issue
- create experiment works
- baseline round works
- candidate round works
- keep/discard works
- restart/recovery does not silently lose state

## Fresh Instance Matrix

### Fresh local instance

Environment:

- Paperclip app checkout: `/Users/eric/.openclaw/paperclip-app`
- Paperclip data dir: `/Users/eric/.paperclip-fresh`
- plugin key: `errusch.paperclip-autoresearch`

Verified:

- plugin installs from the built local package
- dashboard widget renders
- plugin page renders at `/OPE/autoresearch`
- settings page renders through plugin settings
- issue detail tab is registered
- no dependency on fake host dashboard payloads
- no Paperclip core patching required

Evidence:

- `npx paperclipai plugin inspect -d /Users/eric/.paperclip-fresh errusch.paperclip-autoresearch --json`
- `GET http://127.0.0.1:3100/api/health`
- `GET http://127.0.0.1:3100/OPE/autoresearch`
- `GET http://127.0.0.1:3100/OPE/dashboard`

Release rule:

- re-run the fresh-instance walkthrough before every release candidate

## Release Verification Checklist

1. `pnpm test`
2. `pnpm typecheck`
3. `pnpm build`
4. `pnpm smoke:package`
5. install into a fresh Paperclip instance
6. verify dashboard widget
7. verify plugin page
8. verify settings page
9. verify issue detail tab
10. create one skill experiment and complete one baseline round

## Known Compatibility Risks

- Paperclip plugin SDK API drift
- host UI slot changes
- agent session API changes
- issue comment API changes
- plugin config serialization changes

## Signoff Rule

Do not call a release candidate good until both:

- the repo checks pass
- the fresh-instance install walkthrough passes
