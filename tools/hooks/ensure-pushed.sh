#!/usr/bin/env bash
# Stop: если в конце сессии есть незакоммиченное или незапушенное, один раз
# возвращает сессию к работе (exit 2). Второй раз подряд не блокирует, чтобы не зациклиться.
input="$(cat)"
printf '%s' "$input" | grep -Eq '"stop_hook_active": *true' && exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
git remote get-url origin >/dev/null 2>&1 || exit 0

git fetch -q origin main 2>/dev/null
dirty="$(git status --porcelain)"
ahead="$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)"

if [ -n "$dirty" ] || [ "$ahead" != "0" ]; then
  {
    echo "Работа не в main. Правило из CLAUDE.md: пушить самой, без просьб Ильяса."
    [ -n "$dirty" ] && echo "Есть незакоммиченные изменения: закоммить их (префикс docs:/feat(fN):/fix:/chore:, по-русски)."
    [ "$ahead" != "0" ] && echo "Есть незапушенные коммиты ($ahead)."
    echo "Выполни: git fetch origin main && git pull --rebase origin main && git push origin HEAD:main"
    echo "Потом сверь git rev-parse HEAD с git rev-parse origin/main и назови хэш в ответе."
  } >&2
  exit 2
fi
exit 0
