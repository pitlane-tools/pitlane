---
description: Which pitlane command proves each kind of completion claim, and where pitlane's own checks live — the project half of Workbench's verification and enforcement-hierarchy rules.
---

# Pitlane Verification

Workbench's `verification` and `enforcement-hierarchy` rules apply in this repository. This rule names pitlane's commands for them.

## What proves what

| Claim | Required evidence | Insufficient |
| --- | --- | --- |
| Tests pass | `mise run test`, or `mise run test:<pkg>` for one package, 0 failures, this turn | "Last run was clean"; another package's suite |
| A package builds | `mise run build:<pkg>` exit 0, this turn | `mise run test:<pkg>` passing, or `tsrs` passing |
| The repo gate passes | `mise run check` exit 0, this turn | One of its steps run alone |
| Linter clean | `mise run lint` output, 0 errors, this turn | A partial check, or related code passing |
| The record and Workbench setup are valid | `mise run validate` exit 0, this turn | Frontmatter that reads correctly |
| The repository policies hold | `mise run policies` exit 0, this turn | `mise run validate` passing |
| The policy, lint, and release tooling works | `mise run tools:test` exit 0, this turn | `mise run policies` passing on today's code |
| Published prose is clean | `vale docs/app/content/guides/<page>.md`, or `mise run docs:prose`, no findings | The extension's report from before your last edit |
| The preview works | Install the pkg.pr.new build, or open the Workers preview URL, then exercise the changed behavior | `pkg-preview.yml` or `preview.yml` going green |
| A package is installable | `npm install @pitlane/<name>@<version>` in an empty directory | `npm view` naming the version |
| Proposal implemented | `mise run check` exit 0, plus `mise run test:<pkg>` and `mise run build:<pkg>` for each package changed | The code looking right |

`mise run check` runs `hk check --all` — whitespace, newlines, merge-conflict markers, actionlint, Oxfmt, Oxlint, and typecheck — plus `validate`, `tools:test`, `policies`, and the docs tasks. The per-package suites are not in it; CI runs them as a matrix in `.github/workflows/test.yml`. `mise run fmt` and `mise run lint` rewrite files instead of reporting on them, so neither proves a gate on its own. And a version is not installable the moment `publish.yml` goes green: the packument `npm view` reads catches up about a minute after the publish, its tarball two to six minutes later, so an install in an empty directory is the only check that fails where a consumer would — see `AGENTS.md`, "A green job is not yet an installable package".

## Where a new check goes

Besides Workbench's own checks, pitlane's checks are the repository policies in `tools/policies/` (`mise run policies`), the `pitlane` Oxlint plugin in `tools/lint/`, and TypeDoc's validation in `mise run docs:api`. A check over one source file is an Oxlint rule; a check that needs built packages or several files at once is a module in `tools/policies/` (policy.0015). Beyond `mise run check` and `mise run fmt`, the tasks the process invokes by name are `mise run docs:prose` and, for a package, `mise run test:<pkg>` and `mise run build:<pkg>`.
