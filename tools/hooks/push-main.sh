#!/usr/bin/env bash
# PostToolUse(Bash): после любого `git commit` сразу пушит в origin/main.
# Страховка к правилу из CLAUDE.md: сессия пушит сама, Ильяс не просит.
# Без force-push. При конфликте rebase отменяется, сессия получает сообщение (exit 2).
input="$(cat)"
printf '%s' "$input" | grep -q 'git commit' || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
git remote get-url origin >/dev/null 2>&1 || exit 0

# коммит мог не состояться (нечего коммитить, ошибка): пушить нечего
git fetch -q origin main 2>/dev/null
ahead="$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)"
[ "$ahead" = "0" ] && exit 0

err="$(mktemp)"
if ! git pull --rebase -q origin main 2>"$err"; then
  git rebase --abort 2>/dev/null
  echo "Автопуш в main: конфликт при rebase. Прочитай обе версии, объедини, затем git pull --rebase origin main && git push origin HEAD:main. Чужие правки не затирай." >&2
  cat "$err" >&2
  exit 2
fi

if ! git push -q origin HEAD:main 2>"$err"; then
  echo "Автопуш в main не удался. Повтори: git fetch origin main && git pull --rebase origin main && git push origin HEAD:main." >&2
  cat "$err" >&2
  exit 2
fi

echo "Запушено в main: $(git rev-parse --short HEAD)"
exit 0
