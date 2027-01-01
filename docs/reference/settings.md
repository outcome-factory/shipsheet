# Settings

Back to the [README](../../README.md).

`.shipsheet/settings.json` holds two keys.

| Key | Values | Default |
|---|---|---|
| `writing` | `default`, or the path of an own guide | `default` |
| `pictures` | `default`, the path of an own guide, or `off` | `default` |

An own guide is Markdown with one json block of limits that `src/style.mjs` reads. The keys for each are in [the style guide](../guides/choose-a-style.md).
