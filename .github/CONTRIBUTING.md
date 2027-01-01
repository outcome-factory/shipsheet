# Contributing

Shipsheet turns merged pull requests into release notes. This page holds what a contributor needs; the README is for people who only want to use it.

## Add it to a product

In the product's folder, run the setup script. It writes the settings file, the workflow and a pointer line in AGENTS.md, and a second run changes nothing:

```
node <path to shipsheet>/scripts/setup.mjs
```

The steps, the flags and what each file holds are in [the add-it guide](../docs/guides/add-to-a-product.md).

## How the pieces fit

```
change file  ->  gate check  ->  merge to main  ->  release step  ->  release + notes.json
(.shipsheet/      (src/check)     (pull request)     (src/release-run)   shipsheet.json, held.json
 changes/*.md)                                                           cursor.json
```

- `src/change.mjs` reads a change file, and also the old pull request lines.
- `src/check.mjs` applies the rules to one pull request; `src/run.mjs` runs it in the gate.
- `src/release-run.mjs` picks the version, writes the notes and makes the release; `scripts/release.mjs` and `action.yml` call it.
- `src/style.mjs` reads the style settings for the check and the release.
- `src/status.mjs` builds `status.json`; each line is one function in `LINES`.

## Order of work

1. Write the change and a test that fails without it.
2. Run only the test file you wrote and the one that covers each file you changed: `node --test src/<file>.test.mjs`.
3. Add a change file when people feel the change. A fix that nobody sees needs only `kind: fix`.
4. Open the pull request. The `gate` check runs the tests, the change check and the README check.

## Checks in the gate

The `gate` workflow is the one check a merge needs. It runs the tests, `spillproof`, the change check on pull requests and the Readmerlin check on every page. The Readmerlin step is pinned to a commit in `.github/workflows/gate.yml`. Move the pin when you want a newer Readmerlin, and run the check by hand first:

```
node <path to readmerlin>/skills/readmerlin/scripts/readmerlin.mjs check --pages
```

`readmerlin.json` holds this repository's settings for it. The rule `shape/hero-visual` is off until the site has a picture to capture; switch it back on when the hero arrives.

## Status

`.github/workflows/status.yml` runs `scripts/status.mjs` on each merge and once a day, and publishes `status.json` on the branch `status`. The lines are [described here](../docs/reference/status.md).

## Badges

The clone count comes from `.github/workflows/clonometer.yml`. It needs a `TRAFFIC_TOKEN` secret: a fine-grained token on this repository with Contents write and Administration read. The badge recipes, once the first run has written the numbers to the branch `badges`:

```
clones: https://img.shields.io/badge/dynamic/json?url=https://raw.githubusercontent.com/outcome-factory/shipsheet/badges/clones.json&query=$.badge&label=clones&logo=github&logoColor=white
views:  https://img.shields.io/badge/dynamic/json?url=https://raw.githubusercontent.com/outcome-factory/shipsheet/badges/views.json&query=$.badge&label=views&logo=github&logoColor=white
```
