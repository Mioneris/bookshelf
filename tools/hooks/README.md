# Хуки автопуша в main

Страховка к правилу из `CLAUDE.md` («пушить в `main` самому»). Работают в Claude Code (локально и в облачных сессиях) на этом репо, если включены в `.claude/settings.json`.

| Скрипт | Событие | Что делает |
|---|---|---|
| `push-main.sh` | PostToolUse, Bash | После любого `git commit`: `git fetch`, `git pull --rebase origin main`, `git push origin HEAD:main`. Конфликт: rebase отменяется, сессия получает сообщение (exit 2). Без force |
| `ensure-pushed.sh` | Stop | В конце сессии, если есть незакоммиченное или незапушенное, один раз возвращает сессию к работе (exit 2). Повторно подряд не блокирует (`stop_hook_active`) |

## Включить

Создать `.claude/settings.json` в корне репо:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR/tools/hooks/push-main.sh\"" }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR/tools/hooks/ensure-pushed.sh\"" }
        ]
      }
    ]
  }
}
```

Закоммитить и запушить файл в `main`. Сессии, начатые до этого, хуки не подхватят; если Claude Code спросит про доверие к хукам проекта, подтвердить.

## Границы

- Хуки не пушат, если сессия вообще не коммитила и ничего не меняла: чистое дерево пропускается.
- `ensure-pushed.sh` напоминает один раз. Если сессия проигнорировала напоминание, в `main` не попадёт.
- Хуки работают только там, где запущен Claude Code с этим репо. Чат в claude.ai без доступа к репо они не затрагивают.
- Проверено на локальном bare-репо 08.11: чистое дерево, незакоммиченное, повторный Stop, автопуш, расхождение (rebase + push), конфликт (откат rebase).
