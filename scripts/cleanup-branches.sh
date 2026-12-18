#!/bin/sh
# Run after syncing main, either manually or as a local post-merge hook.
set -eu

[ "$(git symbolic-ref --quiet HEAD)" = refs/heads/main ] || exit 0
main=$(git rev-parse --verify refs/heads/main)
[ "$main" = "$(git rev-parse --verify refs/remotes/origin/main)" ] || exit 0

# Exclude checked-out branches, including branches in other worktrees.
# Never delete remote refs or force deletion against an unmerged upstream.
git for-each-ref --merged="$main" --format='%(refname:strip=2) %(worktreepath)' refs/heads/codex/ |
while read -r branch worktree; do
  [ -z "$worktree" ] || continue
  git branch -d -- "$branch"
done
