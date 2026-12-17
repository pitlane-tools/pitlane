---
description: Pitlane's additions to Workbench's commit discipline — package-scoped pull request titles, Changesets notes in place of Knope change files, version-only `release:` commits, and the changes that may go straight to `main`.
---

# Pitlane Pull Requests and Releases

Workbench's `commit-discipline` rule applies in this repository. This rule adds what is true only of pitlane, and says so where pitlane differs.

## Pull request titles

A pull request title is a Scoped Commits subject whose scope names what the pull request is _about_, not the kind of file it happens to contain. That is usually the package the work serves:

- A proposal pull request takes the scope of the package it proposes to change or create, even when that package does not exist yet: `theme: build theme bundler optimization through Airfoil`, `routing: file system routing and virtual file routes`. No hook checks a title, so a speculative package name is fine there; commits still use scopes `workbench commits scopes` lists until the package is added to `.agents/commit-scopes`.
- One scope per title, never a comma-separated list: the package the work is mainly about. A package and its adapters take the parent's name — `image: image infrastructure packages` covers `@pitlane/image-cloudflare` too. Two unrelated changes that seem to need two scopes belong in two pull requests.
- Work with no package uses the scope of that area: `tooling: adopt Changesets with on-request releases`.

## Changesets notes, not change files

Pitlane releases with Changesets, not Knope. Where Workbench says to add a change file with `workbench change-files create`, or to carry a `Release-Note: none` trailer, pitlane adds a Changesets note instead:

- Work that changes what a package's consumers see adds a note with `mise run changeset` and commits it alongside the work, under the scope of that work. Its frontmatter names each affected package, quoted, with a semver level: `"@pitlane/assets": patch`. Its body is the changelog entry, written for someone deciding whether to upgrade, and it opens with prose: Changesets writes the body's first line as the changelog bullet, so a `# heading` there would be printed literally.
- Work that releases nothing still adds a note: `mise run changeset -- --empty`. A `Release-Note: none` trailer does not count here.
- The `changeset` job in `.github/workflows/test.yml` runs `tools/check-changeset.ts` and rejects a pull request that adds no note. `workbench change-files check` does not run: it accepts only notes that open with a heading and name a package, so it would reject every changelog-ready note and every empty one.
- Nothing on a feature branch edits a `version` field or writes a numbered `## x.y.z` section into a `CHANGELOG.md`. `mise run changeset:version` generates both, and only when the human asks for a release.

## Release commits

A release is a tag plus a GitHub release on `main`, never a commit, and it happens only when the human asks for one. `AGENTS.md` and the `releasing-pitlane-packages` skill own the mechanics, which replace the Knope release Workbench's `completing-a-feature` describes. Two of their rules are commit-message rules:

- `release:` is reserved for version-only commits. Such a commit holds exactly what `mise run changeset:version` produced — the generated changelog sections, the notes it consumed, the rewritten package manifests, and the refreshed lockfile — and nothing else. A commit that also changes code or prose takes the scope of what it changes. Both such commits so far bumped several packages at once:

    ```text
    release: @pitlane/dev@0.2.0 and @pitlane/theme@0.2.0
    release: @pitlane/crawler@0.2.1, @pitlane/data-table-d1@0.2.1, and @pitlane/theme@0.4.1
    ```

- Never claim a release in a subject unless the commit is that version-only bump. Staging a release is what a note does, and a note is not a version; a subject that claims a release nobody performed costs a reviewer the time it takes to disprove it.

## When `main` is reachable directly

Workbench sends all work to the default branch through a pull request, and that is the path to assume. Pitlane allows one exception: a change that decides nothing may be committed straight to `main`. The test is whether a reviewer would have anything to say. Moving a file and deleting the directory it left behind is the canonical case; so are a typo, a dead link, a path left stale by an earlier move, and a generated file refreshed by its generator.

All three must hold:

- **No decision.** Intent already exists — a proposal promised the behavior, or the correct outcome was never in question. A change to how a package behaves fails this by definition, whatever its size.
- **Nothing to review.** The change is mechanical or factual, not a judgement someone could reasonably have made differently.
- **Verified by the gate.** `mise run check`, or the narrower task covering the change, passes — and passing is the whole proof, with no judgement left over.

Anything failing one of the three goes through a pull request. When it is genuinely unclear, open one: an unnecessary pull request costs seconds, and a skipped one costs a merged decision nobody saw. A human asking for a pull request is always right and never has to justify it.

Batching is not a way around this. Three mechanical commits may land together; a mechanical commit riding along with a substantive one may not.

## Never commit

Anything under `docs/app/content/api/`. TypeDoc generates it, and it is gitignored.
