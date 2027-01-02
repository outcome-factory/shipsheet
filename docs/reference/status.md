# Status

Back to the [README](../../README.md).

`.github/workflows/status.yml` runs on each merge to main and once a day. It runs `scripts/status.mjs` and writes `status.json` on the branch `status`:

```
{ writtenAt, lines: { <name>: { value, items: [{ name, ok }] } } }
```

The release workflow calls the status workflow as its last job, because a release made with the default token starts no other job. A line whose part fails has `value` 0, no items and an `error`. The job keeps every line it does not own. Add a line by adding a function to `LINES` in `src/status.mjs`.

| Line | Items | Value |
|---|---|---|
| `pastNotes` | Each of the 51 notes saved in `src/fixtures/past-notes.json`, replayed | How many came out equal |
| `setupTests` | The four cases of the setup command: first change, files kept, second run, private refused | How many passed |
| `styleTests` | Each of the 6 mixes of writing (`default`, `own`) and pictures (`default`, `own`, `off`) | How many passed the check and came out as a note in a release |
| `drills` | 12 planted bad notes, each breaking one rule, and one good note that must pass | How many bad notes got through. When the good note is refused, the line has no `value`, no items and an `error`, and the job fails after it publishes |
| `realReleases` | Each of the newest 10 releases that hold `shipsheet.json`, across the products of the owners named in the repository variable `SHIPSHEET_OWNERS` that hold `.shipsheet/settings.json`, and this one. An item is `<product>: <version>` | How many are wrong: the version does not fit its notes, a change file added since the release before is not in its notes, or a picture does not open. A release that could not be read is left out and named in `error` |
| `realNotes` | Each of the newest 10 notes of those products, found by reading back through their releases (at most 100 for each product), checked with the newest rules and the settings of its own product. An item is `<product>: <version> <title>` | How many notes break a rule. A picture may be a repository path or a full raw address, and is read at that address. When the GitHub rate limit is spent and no kept read is there, the last published answer stands in with a `stale` field. A note whose check fails is an item with `ok` false and the fault in words, never left out. The private word rule does not run there, since its word list is a secret only the product holds |
| `readme` | Each Readmerlin check that ran on the README, AGENTS.md, CONTRIBUTING and every docs page | How many failed |

## The readme line

The status job runs `readmerlin check --pages` from a pinned checkout, and `src/readme.mjs` turns its result into the line. An item is one Readmerlin check by its rule id: `ok` when no page failed it. `value` is the number of checks that failed. A check that did not run is left out of the items, and the line lists it under `notRun` with the reason. When the check itself cannot run, the line has `value` 0, no items and an `error`.

## Reading the published numbers

Read `status.json` from its raw address, never with `gh api`. The raw address spends none of the GitHub API rate limit, so a proof that reads it again and again keeps working when the limit is spent:

```
https://raw.githubusercontent.com/outcome-factory/shipsheet/status/status.json
```

Select `lines.<name>.value`, for example `lines.realNotes.value`. A line that GitHub refused for its rate limit keeps its last published answer and carries a `stale` field with the reason.
