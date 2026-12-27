# Pitlane

Use Workbench for process decisions the human leaves open. Their explicit instructions in this conversation take precedence over all Workbench guidance, including the setup steps below.

Workbench loads from `.workbench`, a gitignored link that `mise install` restores: when `.workbench` is missing or dangling, the harness loads no Workbench content and tasks that call `workbench` fail.

This file holds only what is true of this project. The process itself comes from the Workbench package. Pitlane's additions to it are the rules in [`.agents/rules/`](.agents/rules/) and the proposal, guide, and readiness-report templates in [`.agents/templates/`](.agents/templates/), which override the package's.

## First-run setup

Before any other work, check that `.workbench/rules/workbench.md` exists. When it is missing or dangling, or `workbench` is not on `PATH`, this machine is not set up for the project yet:

1. Run `./scripts/bootstrap`. It installs mise if it is missing, trusts `mise.toml`, runs `mise install` (which links `.workbench`) and `mise run setup` (which here also installs the pnpm dependencies and refreshes the vendored Remix skills), and finishes with `workbench project doctor`. Run without a terminal, it never edits the human's shell startup files.
2. Read what `workbench project doctor` reported. If `agent-shell-path` failed, ask the human before running `./scripts/bootstrap --configure-shell`, or show them the lines its fix gives. If `gh-auth` warned, walk them through `gh auth login`. `mise run doctor` checks again.
3. Stay in this session: read `.workbench/rules/workbench.md` now and follow it, reading each skill it names from `.workbench/skills/<name>/SKILL.md`. Orient with `workbench workflow status`, or `mise exec -- workbench workflow status` while `workbench` is not on this shell's `PATH`.
4. Tell the human that `/reload-plugins` in Claude Code or Oh My Pi (`/restart` in Oh My Pi if that is not enough) loads Workbench's skills and contract without losing this conversation, and that in other harnesses a new session does.

Harnesses without a Workbench plugin declaration, such as Codex, Cursor, or GitHub Copilot, do not load Workbench themselves: read `.workbench/rules/workbench.md` and the skills in `.workbench/skills/` directly.

## Purpose and layout

Pitlane is a pnpm workspace of Remix 3 packages. Each package under `packages/<name>/` publishes as `@pitlane/<name>`, carries its own Vitest suite and tsdown build, and is documented at [pitlane.tools](https://pitlane.tools) from `docs/`. `packages/pitlane` is the umbrella that re-exports them all. Vite 8 is the product's platform, not a repository wrapper: the packages are Vite plugins and runtime libraries, and the repository's own tasks live in `mise.toml`.

- `packages/<name>/` holds each package; `<pkg>` below is `assets`, `content`, `crawler`, `data-table-d1`, `pitlane`, `theme`, `vite-plugin-fetch-server`, or `vite-plugin-remix`. `packages/create-pitlane` reserves an npm name.
- `docs/` is the documentation site, a Remix app deployed to Cloudflare Workers from `docs/cloudflare/`. Its guides are the published pages under `docs/app/content/guides/`, typechecked through the MDX content mapper that `docs/app/content/tsconfig.json` registers; `.typedoc/` generates the reference under `docs/app/content/api/`.
- `demos/` holds runnable demos; `tools/` holds the repository policies, the `pitlane` Oxlint plugin, the release-preparation wrapper `version.ts`, the changeset check, and the Remix skill refresh.
- `VISION.md`, `proposals/`, `policies/`, and `decisions/` are the record. They are not published, and `mise run validate` checks them.

## Commands

mise owns every task and every toolchain. Node, pnpm, hk, `gh`, actionlint, `wt`, `bd`, Varlock, and the Workbench CLI are pinned in `mise.toml` and `mise.lock`; Oxfmt, Oxlint, tsdown, tsrs, Vite, Vitest, TypeDoc, Vale, and Changesets are devDependencies that `[env] _.path` puts on `PATH`, so no task needs a `pnpm exec` prefix. `mise run deps:install` alone runs `pnpm install --frozen-lockfile`. Add a task rather than documenting a bare command; `mise tasks` lists them all.

| Task | What it does |
| --- | --- |
| `mise run check` | the single gate; CI runs the same task on every push to a pull request |
| `mise run fmt` · `lint` · `typecheck` | Oxfmt, Oxlint `--fix`, tsrs over the four TypeScript projects, the authored MDX among them |
| `mise run test` · `test:<pkg>` | every package's Vitest suite, or one package's |
| `mise run build` · `build:<pkg>` | tsdown over every publishable package, or one with its workspace dependencies first |
| `mise run validate` | the record and the Workbench setup |
| `mise run policies` · `tools:test` | the repository policies, and the policy, lint, and release tooling's own tests |
| `mise run docs:dev` · `docs:build` · `docs:serve` · `docs:test` | the documentation site |
| `mise run docs:api` · `docs:api:test` · `docs:prose` | TypeDoc reference, its tests, Vale |
| `mise run changeset` · `changeset:status` · `changeset:version` | release notes, the pending plan, and applying it |
| `mise run status` · `beads:sync` · `beads:claim` · `beads:close` | where the work stands, and this machine's Beads replica |
| `mise run doctor` | whether this machine and its agent shells are ready for the project |
| `mise run update-remix-skills` | refresh the vendored Remix skills in `.agents/skills/remix/` |

`mise run check` is `hk check --all` (whitespace, newlines, conflict markers, actionlint, Oxfmt, Oxlint, typecheck) plus `validate`, `tools:test`, `policies`, and the docs tasks; the per-package suites stay in CI's matrix. [`.agents/rules/pitlane-verification.md`](.agents/rules/pitlane-verification.md) says which of these proves which claim.

`mise run validate` runs `workbench records validate` and `workbench project validate`. The second always reports `.changeset/config.json`, which Changesets still needs; the task accepts that one violation and fails on any other.

## Releases

A release is a git tag plus a GitHub release on `main`. That is the only thing `.github/workflows/publish.yml` listens for (`on: release: types: [published]`), and it is the only route to npm for a package that already exists there. Never cut a tag or a release from a feature branch, and never reach for `npm publish` to ship a version the workflow could have shipped.

This section is the mechanics. The order around them — what to update before the merge, and what is still in its pre-release state after the tag — is [`.agents/skills/releasing-pitlane-packages/`](.agents/skills/releasing-pitlane-packages/). It takes the place of the release steps in Workbench's `completing-a-feature`, which describe a Knope release pull request pitlane does not have: bring `VISION.md` up to date on the feature pull request before its merge (its section 1), choose squash or merge as its section 2 says, and move dependents off pkg.pr.new builds after a publish (its section 4).

Pitlane releases with Changesets, not with Knope, so a Changesets note takes the place of the change file and the `Release-Note: none` trailer Workbench describes. Feature and fix pull requests capture consumer-visible package changes in `.changeset/*.md`, naming each affected package, quoted, with a patch, minor, or major bump: `"@pitlane/assets": patch`. Write the body for someone deciding whether to upgrade, and open it with prose rather than a heading, since Changesets prints its first line as the changelog bullet. Keep package versions and numbered changelog sections unchanged until release preparation. A change confined to repository tooling or agent guidance releases nothing, so it carries an empty note instead; the `changeset` job in `test.yml` (`tools/check-changeset.ts`) rejects a pull request that adds none, and stands in for `workbench change-files check`, which would reject both kinds of note. [`.agents/rules/pitlane-pull-requests-and-releases.md`](.agents/rules/pitlane-pull-requests-and-releases.md) holds the commit and pull-request rules that go with this.

```sh
mise run changeset             # add a pending note
mise run changeset -- --empty  # nothing releasable changed
mise run changeset:status      # inspect pending packages and bump levels
```

Prepare versions only when the human requests it. Review the complete plan with them, including computed dependent bumps, before running:

```sh
mise run changeset:version
```

This consumes all pending notes, updates package versions and changelogs, and refreshes the pnpm lockfile. It neither commits, tags, nor publishes. Versions remain independent; private workspaces are excluded. Existing changelog history is retained. Land the preparation under the normal commit and review rules, then obtain explicit authorization to publish through the existing GitHub Release workflow. There is no automatically maintained release pull request.

Keep capture, preparation, and publication distinct in commit messages: `release:` is reserved for version-only commits, as [`.agents/rules/pitlane-pull-requests-and-releases.md`](.agents/rules/pitlane-pull-requests-and-releases.md) describes.

Checking what is actually published beats reasoning about it:

```sh
npm view @pitlane/content versions # what npm has
git ls-remote --tags origin        # what has been tagged
```

### The umbrella releases by hand

`pitlane` releases only when a pending note names it: `mise run changeset` and pick `pitlane`, or write `"pitlane": minor` into a note. Write one when enough package changes have accumulated to be worth an umbrella upgrade, not after every package release. Its body is the umbrella's changelog entry, so say what the release rolls up.

The umbrella pins every `@pitlane/*` package at `workspace:*`, which `pnpm pack` turns into exact versions, so a release ships whatever versions are current when it is prepared. That also puts it out of range after every package release, and Changesets bumps it each time. `tools/version.ts`, which `changeset:version` runs, undoes that bump unless a note names `pitlane`, and lists the pinned versions in the section of a release that was asked for. `changeset:status` does not know this and lists `pitlane` whenever a package changes.

Both rules live in `.changeset/release.json`. `manual` names the packages that release only on a note. `prerelease` keeps a package on a channel: `{ "pitlane": "alpha" }` turns whatever Changesets computed into the next `alpha.N` and retitles the changelog section to match, so `changeset:status` prints `1.0.0` where preparation writes `1.0.0-alpha.2`. Deleting the entry ends the prerelease at the version Changesets computes.

Tag and release `pitlane@<version>` like any package, **after** the packages it pins. The `publish-pitlane` job waits up to twenty minutes for each pinned version's tarball to answer, so cutting every release in one sitting is safe. It publishes a prerelease to `latest` until a stable `1.0.0` or later exists, and to `next` from then on.

### A green job is not yet an installable package

`publish.yml` finishing green means npm accepted the publish. It does not mean anyone can install the version yet, and the two halves of the registry catch up in the order that looks most like failure:

| What                                                        | When it caught up       |
| ----------------------------------------------------------- | ----------------------- |
| `npm view <package> version`                                | about a minute          |
| `registry.npmjs.org/@pitlane/<name>/-/<name>-<version>.tgz` | two to six more minutes |

So there is a window, minutes long, where `npm view` names the new version and `npm install` still fails with a 404 on its tarball. All four releases on 2026-09-10 behaved this way. Do not re-cut a tag or re-run the workflow into it.

Read the job log instead of guessing. `+ @pitlane/<name>@<version>` and a `Provenance statement published to transparency log` line mean npm took it, and npm says so itself: `Your package is being processed and may take a few minutes to become available`.

The only check worth trusting is an install, which is what a consumer hits:

```sh
cd "$(mktemp -d)" && npm init -y >/dev/null
npm install @pitlane/<name>@<version>
```

That is also the gate for releasing a dependent. `pnpm pack` writes the resolved version into the dependent's manifest, so `@pitlane/vite-plugin-remix` naming `@pitlane/crawler@^0.2.1` is uninstallable until crawler's own install works.

### A package's first publish is manual, once

`publish.yml` authenticates through npm Trusted Publishing (OIDC). A trusted publisher cannot be configured for a package that does not exist yet, so the workflow cannot perform a package's **first** publish: it fails with `ENEEDAUTH`, which is not a misconfiguration and not worth debugging. That is the one case where publishing from a laptop is correct.

Cut the tag and the GitHub release first, exactly as always. Then, from the released commit with a clean tree:

```sh
git checkout main && git pull --ff-only
test "$(git rev-parse '@pitlane/<name>@<version>^{commit}')" = "$(git rev-parse HEAD)"   # fails unless the tag points at HEAD

mise run test:<name> && mise run build:<name>   # the gates publish.yml would have run

cd packages/<name>
npm pack --dry-run               # read the file list before it is permanent

npm login --auth-type=web
npm publish --access public --tag latest
```

Two flags earn their place. `--access public` is required because a scoped package defaults to restricted, and the default would publish something nobody can install. `--provenance` is **omitted**: it needs a CI OIDC token, so it fails from a laptop. That first version is the only one without a provenance attestation.

With 2FA set to `auth-and-writes`, `npm publish` opens a second browser approval after `npm login`. Both are interactive, so run them where a person can answer.

Afterwards, configure the trusted publisher on npmjs.com (package settings → Trusted Publisher → GitHub Actions, naming this repo and `publish.yml`). Every later version then goes through the release workflow, with provenance.

A first publish is the slow case: `npm view` itself 404s for several minutes, because the packument is being created rather than invalidated. The install check above is still the gate.

### Preview builds are not releases

`pkg-preview.yml` publishes an installable build of `@pitlane/assets`, `@pitlane/content`, `@pitlane/crawler`, `@pitlane/data-table-d1`, `@pitlane/theme`, `@pitlane/vite-plugin-fetch-server`, `@pitlane/vite-plugin-remix`, and `pitlane` to [pkg.pr.new](https://pkg.pr.new) once per commit: from the push for a branch of this repository, and from the pull request for a fork. Its job is named `preview` so a green check on a PR cannot be mistaken for a publish; it was called `publish` once, and it was. The npm workflow has no `push` or `pull_request` trigger and cannot run on a PR at all.

Releasing a package that the [templates](https://github.com/pitlane-tools/templates) depend on has one more ordering rule: publish the package first, then merge the companion templates branch. See [`.agents/skills/adopting-packages-into-templates/`](.agents/skills/adopting-packages-into-templates/).

## Guides and reference

A guide is a published page under `docs/app/content/guides/`, not a file in `guides/`. Extend the page that already owns the workflow; start a new one from [`.agents/templates/GUIDE.md`](.agents/templates/GUIDE.md). Keep its `title` and `description` frontmatter accurate — both feed the page title and its meta and Open Graph description — and add a new page to `GUIDE_GROUPS` in `docs/app/components/navigation.ts`, the sidebar serving both `/guides/` and `/deploy/`; without that entry the build publishes a page the site never links to. `mise run docs:build` fails on a link to a page that does not exist, so a guide and the pages it links land together. Every example must run as printed.

### Package reference docs are generated

Every page under `docs/app/content/api/` is emitted by TypeDoc from the packages' TSDoc comments and is gitignored. The whole TypeDoc setup lives in `.typedoc/`: one config per documented package (`assets.json`, `content.json`, `crawler.json`, `data-table-d1.json`, `theme.json`, `vite-plugin-fetch-server.json`, `vite-plugin-remix.json`), each extending `base.json`, which registers the local theme and router in `plugin.ts`. `mise run docs:api` runs them all through `.typedoc/build.ts`, as one command, because every run merges into the same `docs/.generated/reference*.json` files and a separately invoked run would replay a stale copy of them.

Paths inside those configs resolve relative to the config file, not the repo root, so a package's entry points read `../packages/<name>/src/...` and its output `../docs/app/content/api/<name>`. Adding a documented package means adding a config there plus its name in `CONFIGS` in `.typedoc/build.ts`.

`.typedoc/` is also a workspace package, and that is deliberate. TypeDoc is built on the TypeScript JS compiler API, and its peer range stops at 6.0.x. Its `package.json` therefore holds `typescript` as an alias for `@typescript/typescript6`, while the repo root and every package typecheck and emit declarations with tsrs, the Rust port of TypeScript 7.1, and declare no `typescript` dependency. `docs:api` runs from `.typedoc/` so TypeDoc picks up its own copy, and `mise run typecheck` gives it its own `tsrs --project .typedoc/tsconfig.json` pass for the same reason. Do not move TypeDoc back to the root: that is what made `typescript` mean 6 repo-wide.

Never edit a file under `docs/app/content/api/`; the next build overwrites it. Change the TSDoc comment in `packages/<name>/src/` instead. Narrative documentation belongs in `docs/app/content/guides/`.

### Docs prose linting

Hand-written user-facing docs are linted with [Vale](https://vale.sh) using the [vale-ai-tells](https://github.com/tbhb/vale-ai-tells) style package. Configuration lives in `.vale.ini`; synced styles land in the gitignored `.vale/` directory.

`.omp/extensions/vale-prose.ts` automates this: after every successful `edit`/`write` touching those directories, it reports Vale's findings alongside the tool result, so the agent sees prose feedback immediately. It no-ops until `mise run docs:prose` has downloaded the Vale binary.

**When the extension is inactive (or you are a different agent), run Vale manually after every edit to a page under `docs/app/content/guides/`, `docs/app/content/deployment/`, or `docs/app/content/_partials/`, and fix the findings before committing:**

```sh
vale docs/app/content/guides/styling.md   # one page; mise puts node_modules/.bin on PATH
mise run docs:prose                       # sync styles + lint all user-facing docs
```

If `vale` reports a missing binary, run `mise run docs:prose` at the repo root; it downloads the binary and syncs the styles. Installing dependencies deliberately skips that download — see `allowBuilds` in `pnpm-workspace.yaml`.

Internal documents (`docs/internal/`, `docs/superpowers/`) are exempt, and so is the record: `VISION.md`, `proposals/`, `policies/`, and `decisions/` are not published, so Vale never sees them.

## Platform rules and preview

- **No build-tool wrappers.** Vite, Vitest, Oxfmt, Oxlint, tsdown, TypeDoc and tsrs are invoked directly by mise tasks. Do not add ESLint, Prettier, Biome, Vite+, a `scripts` block, or a second task graph in a `vite.config.ts`.
- **Never cut a tag or a release from a feature branch**, and never `npm publish` a version `publish.yml` could have published. The one exception is a package's first publish, above.
- **Never edit a generated page under `docs/app/content/api/`.** Change the TSDoc comment in `packages/<name>/src/`.
- **A package's public surface is a decision.** policy.0007 and policy.0012 govern whether behavior belongs in a new package or an existing one, and the proposal's Package placement section answers both before code exists.
- **Scripts are TypeScript run by Node** (`node tools/policies.ts`), zero dependencies, with `node:test` tests beside them.
- **Every pull request carries a changeset**: a package note when consumers see a difference, an empty one when nothing releasable changed.
- **Markdown prose stays unwrapped**: one source line per paragraph. Oxfmt's Markdown setting is `proseWrap: never`; preserve structural line breaks.

Pitlane has exactly two preview mechanisms, and both already run in CI:

| What the change touches | Preview |
| --- | --- |
| A package's behavior | the pkg.pr.new build: `npm i https://pkg.pr.new/pitlane-tools/pitlane/@pitlane/<name>@<sha>` |
| The docs site, or any guide | the Workers preview URL that `preview.yml` comments on the pull request |

Producing the preview therefore means confirming it installs or renders and linking it with what to try — not building a mechanism. A green workflow is not evidence.

The readiness report is posted from the authenticated `gh` identity, since this repository configures no service account; the report says so.

## Harness setup

| What | Where it comes from |
| --- | --- |
| The process, its skills, rules, and templates | the Workbench package at `.workbench`, which `.claude/settings.json` and `.omp/config.yml` declare |
| Pitlane's rules, skills, and template overrides | `.agents/rules/`, `.agents/skills/`, and `.agents/templates/`; Claude Code reads the first two through `.claude/rules` and `.claude/skills` |
| Role briefs | `.omp/agents/` — `implementer`, `reframer`, and `adversary` — with their models in `modelRoles` in `.omp/config.yml`. Dispatch the `adversary` brief for the independent review, so it runs on a different model |
| After every edit | `.omp/extensions/vale-prose.ts` adds Vale's findings for a published prose page |

Git hooks belong to hk, not to a harness: `mise run setup` installs them, and they run for every commit regardless of who or what made it.

Pitlane's own craft skills: [`.agents/skills/remix/`](.agents/skills/remix/) for the vendored Remix 3 documentation, [`.agents/skills/copyediting/`](.agents/skills/copyediting/) and [`.agents/skills/write-better-prose/`](.agents/skills/write-better-prose/) for published prose, [`.agents/skills/releasing-pitlane-packages/`](.agents/skills/releasing-pitlane-packages/) for a release, and [`.agents/skills/adopting-packages-into-templates/`](.agents/skills/adopting-packages-into-templates/) for the starter templates.
