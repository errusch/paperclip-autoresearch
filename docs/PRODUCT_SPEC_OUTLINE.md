# Paperclip Autoresearch Product Spec Outline

This document is written to be easy to copy into Notion or expand into a full product spec.

## Product

**paperclip-autoresearch**

A plugin-native Paperclip product for running skill and product-skill autoresearch experiments with visible experiment state, round history, benchmark results, scorecards, and issue-linked summaries.

## Product Goal

Make autoresearch inside Paperclip feel native, inspectable, and reliable.

The plugin should let an operator:

- create an experiment for a skill or product-skill
- attach it to a Paperclip project/workspace and optional issue
- run baseline and candidate rounds
- score and compare rounds visibly
- keep or discard candidates explicitly
- review the current state from the dashboard, plugin page, settings page, and linked issue tab

## Core User Promise

Paperclip should stop feeling like a black box when running autoresearch. Every experiment must have:

- visible current status
- visible round history
- visible deltas
- visible keep/discard decisions
- visible issue comments summarizing what changed and what still fails

## Primary Surfaces

### Dashboard widget

Purpose:

- show active experiments quickly
- show blocked/running state
- show best recent gains
- provide a direct path into the full console

### Full autoresearch console

Purpose:

- create experiments
- inspect experiment details
- inspect round history
- trigger baseline/candidate work
- review deltas and artifacts

### Settings page

Purpose:

- configure benchmark defaults
- configure allowed agents/models
- configure retry behavior
- configure comment verbosity
- configure git safety

### Issue detail tab

Purpose:

- make linked experiment history visible where the work is being tracked
- show the latest round result without leaving the issue

## Core Domain Model

### Experiment

Stores:

- target kind
- target ref
- project/workspace binding
- optional linked issue
- optional agent
- benchmark configuration
- eval plan
- scorecard
- baseline round id
- best round id
- current round id
- overall status

### Round

Stores:

- baseline or candidate kind
- status
- metric result
- score result
- confidence
- agent summary
- artifacts
- optional git refs before/after

### Dashboard summary

Derived from plugin state and used by the dashboard widget and console summary views.

## Core Actions

- create experiment
- start baseline round
- start candidate round
- keep round
- discard round
- pause experiment
- resume experiment
- cancel experiment

## First-Class v1 Target Types

- `skill`
- `product_skill`

`repo_workflow` stays supported in the model, but skill improvement is the primary product focus.

## Worker Rules

- one active round per experiment
- one active experiment lease per workspace target by default
- no silent auto-keep
- every round must end with a visible logged result
- interrupted or stale rounds must recover safely

## Issue Comment Contract

Every completed round should leave a visible issue comment with:

- baseline
- latest result
- delta
- keep/discard
- what changed
- what still fails

## Quality Bar

The plugin is not done when the worker runs. It is done when:

- dashboard widget renders correctly
- plugin page renders correctly
- settings page renders correctly
- issue detail tab renders correctly
- an experiment survives restart/recovery
- issue comments and UI agree on the latest result

## Release Criteria

- package builds cleanly
- install works against a fresh Paperclip instance
- no dependency on fake host dashboard payloads
- no dependency on Paperclip core patches
- README includes compatibility notes and install steps
