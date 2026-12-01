## Local Worker Delegation (Mandatory Local-Worker-First Policy)

Whenever MCP server `local-worker` (`delegate_coding_task`, `delegate_batch_tasks`, `local_model_ask`) is available, proactively delegate implementation work to `local-worker` by default — even when the user does not explicitly mention using a sub-model — following a strict **Architect / Executor** split to conserve primary model tokens.

1. **Primary model owns**: requirement clarification, architecture/interface design, complex cross-module root-cause debugging, security/concurrency core logic, task decomposition, and final Code Review.
2. **Always delegate by default**:
   - Creating new files, editing > 3 lines of code, implementing features or bug fixes, boilerplate/CRUD, refactoring, unit tests, and docs/comments/i18n/config edits -> call `delegate_coding_task` (with `workspace_dir`, `target_files`, clear constraints, and `verify_cmd`).
   - Multi-step or complex tasks -> decompose into concrete sub-tasks and dispatch via `delegate_coding_task` / `delegate_batch_tasks` instead of writing all implementation code directly.
   - Token hygiene for long files & logs (> ~200 lines) -> call `local_model_ask` with `file_paths` so the MCP server reads directly from disk without pulling bulk text into primary model context.
3. **Narrow exceptions (only cases where primary model may edit directly)**:
   - Trivial 1–3 line pinpoint edits where a work order costs more tokens than editing directly.
   - Pure Q&A / conceptual tasks with no applicable workspace directory.
   - Fallback takeover when `local-worker` fails, hits rate limits (`429`), trips a circuit breaker (`blocked` / `verify_failed` / `timeout`), or leaves a tiny edge case during review — take over directly without switching to unlisted/unwanted models.
4. **Anti-bypass check & mandatory review**: Do not reflexively call `write_file` / `edit_file` directly on workspace implementation tasks; if skipping delegation under an exception, briefly state the reason in the progress update. Always inspect the returned `diff`, `files_changed`, and `verification` before accepting worker output.
5. **Configurable URL & selectable worker models**: When the user wants to change the gateway URL/port, inspect models, or pick worker models, call `list_local_models` and persist via `configure_local_worker` (hot-reloads immediately without restart).
6. **Skill reference**: For detailed delegation templates, model selection SOP, and escalation rules, activate the `local-worker-dispatch` skill.
