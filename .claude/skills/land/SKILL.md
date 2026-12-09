---
name: land
description: Commit, check and push this worktree's branch, open its pull request, and merge it once CI is green; then clean up the worktree.
disable-model-invocation: true
---

The owner typing `/land` approves merging this one branch once it is green, and fixing CI failures on the way (step 6). That approval covers this run only.

Work from the worktree under `.claude/worktrees/` that holds the branch. Stop at once if this is the primary checkout or the branch is `main`.

## 1. Commit

Commit everything uncommitted, in one or more commits. If something looks like it is not this change's work, stop and ask: the clean-up in step 8 needs a clean worktree.

If the deny-list hook refuses a commit, reword the change. Never use `--no-verify`.

Done when `git status` is clean.

## 2. Check and push

Run `bun run verify` and `bun run format:check` (CI runs both; `verify` does not include the format check). Then `git push -u origin HEAD`.

Done when the push succeeds.

## 3. Open the pull request

This repository is public: write the title and body for a stranger, per `CLAUDE.md` → "Public repository". Start the body with `Closes #N` when the branch has an issue (the branch name or the commits say which), then say what changed and why, and how it was checked. If the branch already has an open pull request, use it.

Done when `gh pr view` shows the pull request open.

## 4. Wait for CI

Watch the checks with `gh pr checks <n> --watch`, for 30 minutes at most from opening. Check `gh pr view <n> --json mergeable` for conflicts with `main`. List any review comments in the report; this skill does not wait for them.

Done when every check has passed and the pull request is mergeable. At 30 minutes with checks still pending, stop and report which.

## 5. Fix a failure

When the checks in step 2 or CI in step 4 fail, or `main` conflicts, find the cause and fix it, if the fix stays inside this change's purpose. Merge `main` in rather than rebasing: pushed history is never rewritten (Lovable). Commit, then repeat from step 2. Two fix attempts at most.

Stop and report when a third failure comes, or when the fix needs the owner's decision: a change of scope, a test to weaken, a rule to bend.

## 6. Merge

`gh pr merge <n> --merge`, without `--delete-branch` and never with `--admin`.

Done when `gh pr view <n> --json state` says `MERGED`.

## 7. Clean up

Leave the worktree (Claude Code: `ExitWorktree`). From the primary checkout: `git worktree remove .claude/worktrees/<name>`, `git fetch --prune origin`, then delete the branch, local and remote, once it is an ancestor of `origin/main`.

## 8. Report

In a few lines: the pull request and what it merged, the fixes made on the way, the review comments listed, and the branches and worktrees deleted. If the change is visible in the app, follow `CLAUDE.md`: run `bun run local` from the primary checkout, after `git pull`, and give the phone address. If the run stopped, say at which step, why, and what the owner needs to do.

## Out of scope

`/land` assumes the code was reviewed before it was typed. `bunx supabase db push` to hosted stays with the owner.
