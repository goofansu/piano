# ADR 0008: Direct task worktrees without bundled dispatch

Piano development uses dedicated task branches and worktrees created directly with Git, reusing an
assigned worktree or branching from fetched `origin/main` unless another base is explicitly required.
This replaces mandatory session delegation: checkout isolation does not require a separate agent.
It supersedes the dispatched-start-only workflow in ADR 0001 decision 3 and INV-06, while preserving
the verification and PR requirements and the skill-agnostic boundary of INV-13.

Piano no longer ships the dispatch Pi extension or its terminal CLI, including start, wait, status
and follow-up orchestration. Shared session creation, status, project operations and wire contracts
remain; removing these entrypoints is not a migration or deletion of saved sessions. Historical
transcript tool results and delegation links remain readable. The existing worktree option on the
session-creation protocol remains available independently of the retired entrypoints.

Verification checks the installed extension list and the real Pi tool inventory, plus ordinary
session startup. Tests specific to the retired orchestration are removed; retained session protocol,
project and transcript tests continue to protect the shared behavior.
