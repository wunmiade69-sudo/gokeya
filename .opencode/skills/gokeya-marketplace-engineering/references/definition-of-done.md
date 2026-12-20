# GOKEYA definition of done

This project-local reference supplements missing upstream workflow references; it does not change or repair installed vendor skills.

1. The current scope, environment, specification and required approvals are explicit. A multi-capability feature has an approved capability map; module specifications, plan and tasks have passed their separate review gates.
2. Only intended files changed. Existing behavior, architecture, identity, tenant relationships, approved UI and commerce invariants remain intact. No unrelated cleanup, dependency upgrade or later-phase work is mixed in.
3. Behavioral work has observable failing-before/passing-after tests using real core logic and fake external boundaries. Record refactor/regression checks, meaningful boundary/state tests and an appropriate test-effectiveness mutation check; restore only the deliberate mutation.
4. Relevant build, syntax, type, SQL/RLS, browser and native checks actually ran, or are clearly marked blocked with reasons. A missing runtime/toolchain is not a pass. Preserve baseline failures and do not silently weaken tests.
5. Correctness, readability, architecture, security and performance were reviewed. Record severity, evidence and unresolved risks; do not claim a full security audit from static checks alone.
6. No secrets, personal fixture credentials, generated caches or unrelated user work are staged. Use an explicit reviewed path list, local branch/checkpoints and a non-destructive rollback procedure.
7. Handover lists exact files, commands, results/logs, limitations and outstanding decisions. Update applicable canonical docs without rewriting history.
8. Stop before any unapproved remote integration, model call, deployment, paid service, customer message, financial action or next phase. Local completion is not release approval.

Documentation-only and instruction-only changes use structural, reference, consistency, discovery and unchanged-source checks; do not invent an application TDD/build result when no application code changed.
