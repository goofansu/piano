# ADR 0007: Piano skill precedence

Piano skills take precedence over same-name skills in sessions Piano starts. Saving a skill
checks Piano's own library for duplicates and stale edits, without resolving other Pi resources.
The previous check rejected intentional overrides and started a resolver worker on the first save.
Prompts retain their existing conflict policy.

Piano exposes its skills folder as a local Pi resource package passed through `--extension`.
Its generated `package.json` declares only skills, so it does not load executable extensions
from that folder. Pi's native CLI package precedence selects the Piano version; Piano does not
copy, modify or delete the original user skill files or implement a second resource resolver
(INV-12/13). A normal Pi invocation remains unchanged. Removing the Piano version restores the
other version in a new Piano session.

A real-Pi regression checks duplicate-name selection, unrelated skills, and restoration after
removal. The Settings journey checks creating an override and refusing a duplicate within Piano.
