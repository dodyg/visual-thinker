# Agent notes

## Desktop framework (NeoAstra)

Before changing the desktop host, its RPC services or how the frontend calls them, read
`.agents/skills/neoastra/SKILL.md` (a general NeoAstra guide, with pointers to the package's own docs).

## .NET tests (TUnit)

All .NET tests use TUnit. Before writing, changing or troubleshooting a .NET test, read
`.agents/skills/tunit/SKILL.md` (the official TUnit skill; it routes each task to the right page of the TUnit
docs) and §6.1 of `docs/IMPLEMENTATION_PLAN.md` (this project's TUnit rules). Where the two disagree, the plan
wins. The frontend uses vitest and Playwright, not TUnit.

## Implementation plan

Build work follows `docs/IMPLEMENTATION_PLAN.md`; read its §0 before starting any task.

## Cloudflare
When interacting with Cloudflare, use the `cf` CLI unless the project has a
Wrangler configuration file.
