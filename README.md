# Переплёт (Shelf Shake)

Расслабляющая игра на Three.js + Rapier: встряхни книжную полку и расставь выпавшие книги как хочешь, по цветам или по цели уровня. 3D-вид из моделей glTF, физика кучи в лотке — Rapier, логика отдельно.

Стек: Three.js, Rapier (`@dimforge/rapier3d-compat`), Vite, TypeScript, Vitest, ESLint. Публикация — Playgama (Bridge SDK, Ф2б).

## Как запустить
```bash
npm ci
npm run dev -- --host      # посмотреть; панель замеров: http://<IP>:5173/?fps=1
npm run check              # типы, линтер, тесты, проверка данных
npm run build              # сборка в dist/
```
Все команды и как открыть с телефона — `docs/commands.md`.

## Устройство репо
- `src/domain/` — чистая логика (без движка и DOM); `src/layout/` — раскладка экрана (чистая функция размера окна)
- `src/scene/` — Three.js: сцена, модели, текст «холст → текстура», профили качества; `src/physics/` — Rapier: лоток
- `src/data/` — читалки `config.json` и `assets/style.json`; `src/app/` — сборка и цикл; `src/dev/` — панель замеров (только dev и `build:measure`)
- `tests/`, `tools/` — тесты и проверки данных

## Документы
- `docs/brief.md` — замысел; `docs/spec.md` — правила и числа; `docs/STYLE.md` — вид и звук
- `docs/architecture.md` — устройство кода; `docs/plan.md` — фазы; `docs/workflow.md` — процесс
- `docs/commands.md` — команды; `docs/PLATFORM.md` — платформа Playgama
- `prototype/`, `docs/prototype-findings.md` — прототип и выводы (эталон логики, не продакшн)
- `docs/requests/` — заявки между проектами
