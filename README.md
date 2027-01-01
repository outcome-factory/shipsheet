<h1 align="center">🚢 Shipsheet</h1>

<p align="center"><b>Turns each merged change into a release note people read, and keeps it true.</b></p>

<p align="center"><a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/license-MIT-2f6f4e?logo=opensourceinitiative&logoColor=white"></a> <a href=".github/CONTRIBUTING.md#badges"><img alt="clones of this repository, last seven days and all time" src="https://img.shields.io/badge/dynamic/json?url=https://raw.githubusercontent.com/outcome-factory/shipsheet/badges/clones.json&query=$.badge&label=clones&logo=github&logoColor=white"></a></p>

<p align="center">Works with<br><a href="https://cursor.com"><img alt="Cursor" src="https://img.shields.io/badge/Cursor-1e1b4b?logo=cursor&logoColor=white"></a></p>

## Features

Shipsheet writes the release notes of a product, one plain sentence for each change a user can feel.

<p align="center">🗒️<br><b>Notes from the change</b><br>Whoever makes a change writes its note, so no one writes them at release time.</p>

<p align="center">🚀<br><b>Release each merge</b><br>Each merge that people get becomes a numbered release with its notes attached.</p>

<p align="center">✅<br><b>Bad notes never ship</b><br>A note that is too long, full of jargon or a repeat fails its pull request.</p>

<p align="center">🎨<br><b>Your words, your pictures</b><br>Keep the default style, bring your own, or turn pictures off.</p>

<p align="center">🔒<br><b>Private stays private</b><br>A note that holds a private word stops the release before it goes out.</p>

<p align="center">📊<br><b>Numbers that hold</b><br>A published status file counts every check Shipsheet runs on itself.</p>

## In action

Shipsheet made [release v0.8.0](https://github.com/outcome-factory/shipsheet/releases/tag/v0.8.0) of itself from three change files. The release reads:

> **Release on every merge.** The release step makes a new release each time work joins your product, and adds its note to your feed.
>
> **Set up Shipsheet in one command.** Run scripts/setup.mjs once and your product gets its settings file, change check and release step, with nothing to copy by hand.
>
> **Pick your note style.** Set the writing and picture style of your notes once, in the settings file.

The full text is kept in [the release example](docs/examples/release-v0.8.0.md).

## Fit

Use it when:

- Your product has users who read "what's new", not commit logs.
- Your changes reach main through pull requests.
- You want every release note checked before it ships.

Look elsewhere when:

- You need a changelog built from commit messages: try [release-please](https://github.com/googleapis/release-please) or [semantic-release](https://github.com/semantic-release/semantic-release).
- You publish many packages from one repository: try [changesets](https://github.com/changesets/changesets).

It needs only the default token of your repository, and a public repository: a private one is refused. Add the action to your product with one setup script, as [the add-it guide](docs/guides/add-to-a-product.md) says, and switch styles or turn pictures off with [the style guide](docs/guides/choose-a-style.md).

## How it compares

| | [Shipsheet](https://github.com/outcome-factory/shipsheet) | [release-please](https://github.com/googleapis/release-please) | [changesets](https://github.com/changesets/changesets) | [semantic-release](https://github.com/semantic-release/semantic-release) |
|---|---|---|---|---|
| Input | Change file | Commits | Change files | Commits |
| Pictures | ✅ | ❌ | ❌ | ❌ |
| Installation | Action | npm | npm | npm |

## Security and limits

No credential beyond the default token of your repository, with write access to its releases. The checks run in your own workflow, and no model is called.

- ❌ reads your source code: it opens the change files, the notes and the pull request text
- ❌ sends a file anywhere but your own release
- ❌ updates itself: you pin it to a commit
- ❌ names a private word: the list comes from a secret, and a message never shows a word
- ❌ sends telemetry

By default, a repository with no release yet gets one release for each merged pull request, oldest first. A trial run makes the version and the notes and publishes nothing, and pictures set to off drop the picture from every note.
