# Release

Back to the [README](../../README.md).

```
node scripts/release.mjs --repo <owner/name> [--also <owner/name>] [--done ids] [--cancelled ids] [--upload] [tags]
```

| Flag | Meaning |
|---|---|
| `--repo` | The repository whose merged pull requests it reads |
| `--also` | A second repository to read; a note whose `Outcome:` line names an outcome not in `--done` is held until it is done |
| `--done`, `--cancelled` | Outcome ids that are done or cancelled |
| `--upload` | Make the release `v<version>` at `--target`, when it does not exist, and add the files to it |
| `--trial` | Make the version, the notes and the files and publish nothing |

The version comes from `src/version.mjs`: a feature raises the middle number and a fix the last. The run writes `release-notes.md`, the feed `notes.json`, `shipsheet.json` (`{ version, notes: [{ title, sentence, kind, from }] }`, with an empty list when nothing is new) and `held.json`. The logic is in `src/release-run.mjs`.

Each release holds `notes.json`, `shipsheet.json`, `held.json` and `cursor.json`, the time of the newest merge it covers. A merge that changes only files in `.shipsheet/not-shipped`, or that brings no new change, makes no release. When the repository has no release yet, the step makes one for each merged pull request, oldest first. The default token cannot tag every old commit: the release then points at the tip of the default branch and the cursor keeps the order right.

## One decision, trial and real

The step judges shipped files from the newest `vX.Y.Z` release tag to the target commit, in trial and in real mode alike, so a shipped change whose own release run failed is released by the next merge. The action gives two outputs: `release` (`true` or `false`) and `version` (such as `0.4.0`, empty when there is no release). A job that publishes elsewhere, such as an npm publish, skips its steps when `release` is `false`.
