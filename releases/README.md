# Releases

One pair of files per version: `<version>.md` (English) and `<version>.de.md`
(German), images under `assets/<version>/`.

```
releases/
  0.2.0.md
  0.2.0.de.md
  assets/0.2.0/screenshot.png
```

## Releasing

Actions → **Release** → _Run workflow_ (from `main`):

| Input                             | Meaning                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `version`                         | e.g. `0.2.0`. Empty: proposed from the Conventional Commits since the last tag                                         |
| `highlights_en` / `highlights_de` | The text at the top of the notes, Markdown, `\n` for a line break. Empty: a file already in `releases/` stays as it is |
| `publish`                         | Off: preview only, shown in the job summary, nothing is written. On: release                                           |

Run it without `publish` first, read the preview, fix the inputs, run again with
`publish`. The run then:

1. commits `package.json`, the Helm chart (`version`, `appVersion` and the
   image Artifact Hub lists, all set to the release) and `releases/` to `main`;
2. creates the GitHub release on tag `vX.Y.Z`: the English notes, the German
   ones folded underneath, relative image paths rewritten to the tag's raw
   files. Attached are the installer's files — `install.sh`,
   `docker-compose.yml`, `Caddyfile`, `example.env` — their `SHA256SUMS` and
   `install.sh.sigstore.json` (a keyless cosign signature of the installer);
3. builds the Docker image on the tag (`docker-build.yml`): `X.Y.Z` and
   `latest`, multi-arch, scanned and signed;
4. after that, publishes the signed Helm chart (`helm-release.yml`);
5. last, asks [barynt-homepage](https://github.com/barynt-dev/barynt-homepage) to rebuild
   the start page and docs for this version (`repository_dispatch`
   `barynt-release` with the version): header, commands, the "Latest release"
   widget and the release notes page all follow the new release. Needs the
   secret `SITE_DISPATCH_TOKEN` (fine-grained, for `barynt-dev/barynt-homepage`,
   Contents: read and write); without it this step only warns.

So once the run is green, `curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh | sh`,
`barynt upgrade` and `helm install oci://ghcr.io/barynt-dev/charts/barynt` all
get the new version. The sidebar's update card compares against the release.

Each file is the highlights you wrote (text, screenshots) above a generated
block between `<!-- changes:start -->` and `<!-- changes:end -->`: the changes
grouped by `feat`/`fix`/…, the previous version and a compare link. The block
is rewritten on every run, everything else is kept. The German file gets the
same list (commit messages are English).

Longer notes or screenshots: commit `releases/<version>.md` (+ `.de.md`) and
`releases/assets/<version>/` in a normal PR beforehand and leave the inputs
empty — images are linked as `![Board](assets/0.2.0/board.png)`.

`fix:` bumps the patch, `feat:` the minor, `feat!:` / `BREAKING CHANGE:` the
major (below 1.0: the minor). With only `chore:`, `docs:`, `test:` since the
last tag there is nothing to propose — give a `version` to release anyway.

The part you write is also what the app shows: the notes button under the user
card opens a window with these notes, one entry per version, in the viewer's
language. The generated change block, the heading and HTML comments stay out of
it; images are served from `releases/assets/`. The window labels each version
by its number: `x.0.0` a major update, `x.y.0` new features, `x.y.z` fixes and
small improvements (1.0.1 and 1.0.2 are listed as feature updates in
`features/releases/kind.ts`). After an update with news the window opens once
by itself; a bug-fix release alone doesn't open it, and neither does anything
for someone who switched it off (`releaseNotesAutoOpen`).

Videos (`.mp4`, `.webm`) are written like an image on a line of their own,
`![What it shows](assets/1.1.0/clip.webm)`. The window plays them as a muted
loop with the alt text as caption; the GitHub release gets a link to the file
instead, since GitHub shows no video from Markdown.

Some things belong in the GitHub release but not in the app's window, for
example how to install Barynt: the people reading the window already run it.
Put them between `<!-- github-only:start -->` and `<!-- github-only:end -->`
(the markers are comments, so they never show). The GitHub release (and the
website) keep the block, the window leaves it out, content included.

## Betas

A beta (`1.1.0-beta.3`) is no release here: no notes file, no commit to
`main`. Actions → **Beta** (`beta.yml`) builds it from any branch into its own
image, `ghcr.io/barynt-dev/barynt-beta` (`<version>` and `beta`), and — with
`prerelease` on, the default — creates a GitHub **pre-release** `v<version>`
with the same installer files, `SHA256SUMS` and signature as a release. That
pre-release is what the CLI's beta channel installs (`barynt channel beta`,
`barynt upgrade --beta`); it is never `latest`, so stable installations and
`/releases/latest` don't see it. The release workflow counts changes from the
last *release* tag and skips beta tags (`scripts/release/cli.ts`, `lastTag`).
