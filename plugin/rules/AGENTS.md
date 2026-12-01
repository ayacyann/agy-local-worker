## Local Worker Delegation (Neon Architect + Configurable Local Executor)

When MCP server `local-worker` is available, follow a strict **Architect / Executor** split to conserve primary model tokens:
1. **Primary model (you) owns**: requirement clarification, architecture/interface design, complex cross-module root-cause debugging, security/concurrency core logic, and final Code Review.
2. **Delegate to `local-worker` (`delegate_coding_task` / `delegate_batch_tasks` / `local_model_ask`)**: well-scoped implementation from your design, boilerplate/CRUD, repetitive multi-file refactors, unit tests, docs/comments/i18n batch edits, and summarizing large logs or long files.
3. **Token hygiene**: Do NOT read huge files or long logs into your own context just to forward them—pass `file_paths` / `target_files` and let the local worker read them directly.
4. **Configurable URL & selectable worker models**: When the user wants to change the gateway URL/port, inspect models on a gateway, or choose which model acts as the subagent/worker, call `list_local_models` and let the user choose, then persist via `configure_local_worker` (changes hot-reload immediately without restarting).
5. **Mandatory review**: Always inspect the returned `diff` and `verification` output before accepting a worker result. If flawed, issue a targeted follow-up task or fix the final edge case directly.
6. For detailed delegation templates, model selection SOP, and escalation rules, activate the `local-worker-dispatch` skill.
