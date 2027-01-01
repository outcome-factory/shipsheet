# Agents

This repository is worked by Outcome Factory. Goals come in as tracker tickets; a build session changes the code and opens a pull request.

- Read the [README](README.md) first, then [CONTRIBUTING](.github/CONTRIBUTING.md), then the code the ticket names.
- Run no test suite on your machine. You may run the one test file you are writing. CI runs everything.
- The session that writes a change opens its pull request. It fixes what fails and merges it once the `gate` check is green. When its prompt says to commit and end first, it does that.
- A change people see needs a change file under `.shipsheet/changes/`. The fields are in [the change file reference](docs/reference/change-file.md).
- A change to the README, CONTRIBUTING or a docs page keeps `readmerlin check --pages` clean: the `gate` check runs it.
- Put no secret, token or private name in a file, a commit or a pull request.
