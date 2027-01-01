# Add Shipsheet to a product

Back to the [README](../../README.md).

The product must be a public repository. A private one is refused with one sentence.

1. In the product's folder, run the setup script:

   ```
   node <path to shipsheet>/scripts/setup.mjs
   ```

   To start the feed from notes you already have, give it the old notes:

   ```
   node <path to shipsheet>/scripts/setup.mjs --notes old-notes.json
   ```

2. Read what it says it wrote. It asks nothing and keeps every file that is already there:
   - `.shipsheet/settings.json`, with writing and pictures both `default`.
   - `.github/workflows/shipsheet.yml`, with a check job on pull requests and a release step on main, both pinned to the commit the script ran from.
   - one pointer line in `AGENTS.md`, or in `CLAUDE.md` when that is the file there.
3. Commit those files. From then on each pull request that changes shipped files needs a [change file](../reference/change-file.md), and each merge to main makes a release.

A second run changes nothing.

## Use the step in your own jobs

`action.yml` at the root runs Shipsheet as a step. Pin it to a full commit:

```yaml
- uses: outcome-factory/shipsheet@<full commit>
  with:
    mode: check
```

```yaml
- uses: outcome-factory/shipsheet@<full commit>
  with:
    mode: release
    trial: false
```

Release mode needs only the default token of the repository, with `contents: write`. Set `trial: true` to make the version and the notes and publish nothing.
