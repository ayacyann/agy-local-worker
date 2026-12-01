---
name: local-worker-dispatch
description: >-
  Use when delegating coding, refactoring, testing, documentation, or large-log
  analysis tasks to a configurable local OpenAI-compatible worker model (default
  127.0.0.1:3425), configuring URL/port or choosing among multiple pulled models,
  and reviewing the worker's diff output.
---

# Local Worker Dispatch & Model Selection SOP

This skill guides the primary architect model (e.g., Gemini 4 Neon) when coordinating with the `local-worker` MCP server so that granular execution consumes zero primary-model tokens while architecture and review quality stay high.

## 1. Configuring URL / Port and Selecting Worker Models

Users can switch gateway URL/port or pick which model acts as their subagent/worker in **three ways** (all persist to `~/.gemini/config/agy-local-worker/config.json` and hot-reload immediately without restarting Antigravity):

1. **In conversation (via MCP tools)**:
   - Call `list_local_models` (optionally passing `base_url` such as `http://127.0.0.1:3425` or `http://127.0.0.1:11434/v1`) to fetch all models exposed by that URL along with context window, tool-calling capability, and supported reasoning levels.
   - Present the discovered models to the user (prefer `ask_question` when choosing among 2+ models) so the user can choose:
     - Primary active worker (`default_model`)
     - Optional fallback order (`fallback_models`)
     - Optional per-role models (`role_models`: `coding`, `batch`, `ask`)
   - Persist via `configure_local_worker` (`action: "update"` or `"save_endpoint"` / `"switch_endpoint"`).
   - Optionally run `configure_local_worker` with `action: "probe_model"` to confirm end-to-end inference.
2. **One-off override per task**:
   - Pass `model` and/or `base_url` directly on `delegate_coding_task`, `delegate_batch_tasks`, or `local_model_ask` without changing global defaults.
3. **Visual Sidebar Panel (Antigravity Desktop)**:
   - Point the user to the `[Local Worker](sidecar://agy-local-worker/local_worker_ui/)` side panel to edit URL/port, pull models, click to switch active/fallback/role models, test connectivity, and view recent task metrics.

## 2. Task Dispatch Checklist (Zero-Ambiguity Work Order)

**Division of labor**: Gemini (primary model) owns complex logic, task assignment, framework/project scaffolding, collaboration/architecture/design documents, and final review. The local worker executes assigned tasks **strictly according to the brief and referenced documentation content**, including implementation and unit testing (`verify_cmd`).

Before calling `delegate_coding_task` or `delegate_batch_tasks`, verify your work order contains:

1. **Concrete goal & doc/spec contract**: exact file behavior, interface signatures, or referenced documentation sections the worker should implement.
2. **`workspace_dir`**: absolute path of the target project root.
3. **`target_files`**: relative paths the worker should read/modify first (prevents blind repo scans).
4. **`constraints`**: hard guardrails (e.g. `"Do not alter public exports"`, `"Keep zero external dependencies"`, `"Preserve existing error codes"`).
5. **`verify_cmd`**: exact shell command to verify changes when testing is part of the delegated task (e.g. `node --test test/foo.test.mjs`, `npm test`, `pytest tests/test_x.py`).

### Token Hygiene Rule
- **Never** read huge log files or 2,000-line source files into primary model context just to summarize or paste them into `task`.
- For long files & logs (`> ~150 lines`), config/doc surveys, and multi-file summaries, call `local_model_ask` with `file_paths` and let the MCP server read files directly from disk into the local model's context.
- Use `local_model_ask` for codebase exploration, log triage, and multi-file summaries — bulk text stays in the worker's context, not yours.

## 3. Model & `reasoning_effort` Selection Guide

**Default policy: omit `reasoning_effort`.** Do not pass `reasoning_effort` on `delegate_coding_task`, `delegate_batch_tasks`, or `local_model_ask` by default, so every delegated task inherits `defaultReasoningEffort` from `~/.gemini/config/agy-local-worker/config.json` (default `"low"` — fast default). The user can raise it to `medium` / `high` / `max` (or `xhigh` / `ultra`) anytime via `configure_local_worker` (`default_reasoning_effort`) or `agy-team --worker-effort`; both hot-reload instantly. Only pass an explicit `reasoning_effort` when the user asks to override it for a specific task.

**Default step, concurrency & timeout allowances**: `defaultMaxSteps: 40`, `maxStepsHardLimit: 100` (tunable up to `200`), **`maxBatchConcurrency: 2`** (prevent excessive concurrency), `requestTimeoutMs: 180000`, `taskTimeoutMs: 600000`. Keep `delegate_batch_tasks` concurrency at **`2`** so gateway load stays smooth and wall-clock stays comfortably inside the ~3m host MCP client timeout.

| Task Type | Owner / Recommended Route | `reasoning_effort` |
| :--- | :--- | :--- |
| Complex logic, task assignment, framework scaffolding, collaboration/design docs | **Primary model (Gemini)** directly | N/A |
| Implementing module code, unit tests & verification from spec/docs | `delegate_coding_task` (with `verify_cmd`) | Omit (inherit config default, e.g. `"low"`) |
| UI/HTML/CSS/scripts/CLI plumbing, CRUD, boilerplate, routine bug fixes, refactors | `delegate_coding_task` (with `verify_cmd`) | Omit (inherit config default, e.g. `"low"`) |
| Cohesive multi-file edits (scaffolding & contracts already set by Gemini) | `delegate_coding_task`, `target_files` listing touched files | Omit (inherit config default, e.g. `"low"`) |
| Batch independent edits across non-overlapping files | `delegate_batch_tasks` (`max_concurrency: 2`) | Omit (inherit config default, e.g. `"low"`) |
| Long file/log reading (`> ~150 lines`) & multi-file summarization | `local_model_ask` with `file_paths` | Omit (inherit config default, e.g. `"low"`) |
| Rate-limited or unavailable primary model | Automatic fallback via `fallbackModels`, or run `list_local_models` and override `model` | Omit (inherit config default, e.g. `"low"`) |

## 4. Mandatory Architect Review & Escalation Protocol

After every `delegate_coding_task` or `delegate_batch_tasks` return:

1. **Inspect `status` and `verification`**:
   - Confirm `verification.ran === true` and `verification.exit_code === 0` whenever `verify_cmd` was supplied.
2. **Audit `files_changed` and `diff`**:
   - Check that only intended files were touched and edits strictly match the assigned task & documentation content.
   - Verify contracts, edge cases, error handling, and security boundaries.
   - If `full_diff_path` is present (diff exceeded 12KB), inspect the saved diff file only for critical hunks before approving.
3. **When to re-delegate vs take over**:
   - **Re-delegate (1 targeted follow-up)**: `status === "partial"` with clear remaining work, minor edge case missed, formatting/lint failure, or a missing test case with clear fix instructions. Prefer this single targeted follow-up over immediately rewriting large chunks on the primary model.
   - **Escalate back to primary model (Gemini)**: `status === "verify_failed"` (circuit breaker tripped after consecutive verify failures), `status === "blocked"` (duplicate tool-call loop), `status === "timeout"`, or complex architectural/logic root causes.
