# Paperclip Autoresearch Working Structure

## External Working Surfaces

### Linear project

- [paperclip-autoresearch](https://linear.app/oessai/project/paperclip-autoresearch-90f0a19db7ff)

### Figma / FigJam screen map

- [Paperclip Autoresearch Screen Map](https://www.figma.com/online-whiteboard/create-diagram/3df5cf60-afda-4152-af00-601dab18f056?utm_source=other&utm_content=edit_in_figjam&oai_id=&request_id=80a25fb2-507c-47e8-a250-2733eeb957f8)

## Linear Issue Breakdown

- [OES-5 Define experiment and round state model](https://linear.app/oessai/issue/OES-5/define-experiment-and-round-state-model)
- [OES-6 Implement worker orchestration and stale-run recovery](https://linear.app/oessai/issue/OES-6/implement-worker-orchestration-and-stale-run-recovery)
- [OES-7 Build dashboard widget and experiment console](https://linear.app/oessai/issue/OES-7/build-dashboard-widget-and-experiment-console)
- [OES-8 Ship settings page and issue detail tab UX](https://linear.app/oessai/issue/OES-8/ship-settings-page-and-issue-detail-tab-ux)
- [OES-9 Standardize issue comment summaries and visibility](https://linear.app/oessai/issue/OES-9/standardize-issue-comment-summaries-and-visibility)
- [OES-10 Create compatibility and install test matrix](https://linear.app/oessai/issue/OES-10/create-compatibility-and-install-test-matrix)
- [OES-11 Document product spec, screen map, and release path](https://linear.app/oessai/issue/OES-11/document-product-spec-screen-map-and-release-path)
- [OES-12 Design skill-autoresearch-first templates and eval flow](https://linear.app/oessai/issue/OES-12/design-skill-autoresearch-first-templates-and-eval-flow)

## Recommended Build Order

1. `OES-5` state model
2. `OES-6` worker orchestration and stale-run recovery
3. `OES-9` issue comment summaries and visibility
4. `OES-7` dashboard widget and experiment console
5. `OES-8` settings page and issue detail tab
6. `OES-12` skill-first templates and eval flow
7. `OES-10` compatibility and install test matrix
8. `OES-11` release path and product documentation polish

## Surface Ownership

### Worker / engine

- experiment lifecycle
- round state
- benchmark execution
- scorecard results
- stale-run recovery

Primary issues:

- `OES-5`
- `OES-6`
- `OES-9`
- `OES-12`

### UI

- dashboard widget
- autoresearch console
- settings page
- issue detail tab

Primary issues:

- `OES-7`
- `OES-8`

### Compatibility and release

- install flow
- smoke tests
- render verification
- release notes and README consistency

Primary issues:

- `OES-10`
- `OES-11`

## Source of Truth

- repo contracts and implementation: `src/`
- product framing and execution map: this document plus `docs/PRODUCT_SPEC_OUTLINE.md`
- backlog/state tracking: Linear project above
- screen relationships and UI planning: FigJam screen map above
