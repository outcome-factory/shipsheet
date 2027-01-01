---
kind: fix
---
A release counts only the merges that are in the commit it is made at. A merge that reached the main branch after that commit waits for the next release, with everything merged since it, in the other repositories too. Before, its note and its version step went out one release early.
