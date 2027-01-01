# Status

Back to the [README](../../README.md).

`.github/workflows/status.yml` runs on each merge to main and once a day. It runs `scripts/status.mjs` and writes `status.json` on the branch `status`:

```
{ writtenAt, lines: { <name>: { value, items: [{ name, ok }] } } }
```

A line whose part fails has `value` 0, no items and an `error`. The job keeps every line it does not own. Add a line by adding a function to `LINES` in `src/status.mjs`.

| Line | Items | Value |
|---|---|---|
| `pastNotes` | Each of the 51 notes saved in `src/fixtures/past-notes.json`, replayed | How many came out equal |
| `setupTests` | The four cases of the setup command: first change, files kept, second run, private refused | How many passed |
| `styleTests` | Each of the 6 mixes of writing (`default`, `own`) and pictures (`default`, `own`, `off`) | How many passed the check and came out as a note in a release |
| `readme` | Each Readmerlin check that ran on the README, AGENTS.md, CONTRIBUTING and every docs page | How many failed |

## The readme line

The status job runs `readmerlin check --pages` from a pinned checkout, and `src/readme.mjs` turns its result into the line. An item is one Readmerlin check by its rule id: `ok` when no page failed it. `value` is the number of checks that failed. A check that did not run is left out of the items, and the line lists it under `notRun` with the reason. When the check itself cannot run, the line has `value` 0, no items and an `error`.
