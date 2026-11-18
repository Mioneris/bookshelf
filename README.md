# Переплёт (Shelf Shake)

Расслабляющая игра на Three.js + Rapier: встряхни книжную полку и расставь выпавшие книги как хочешь, по цветам или по цели уровня. 3D-вид из моделей glTF, физика кучи в лотке — Rapier, логика отдельно.

Стек: Three.js, Rapier (`@dimforge/rapier3d-compat`), Vite, TypeScript, Vitest, ESLint. Публикация — Playgama (`@playgama/bridge`, адаптер в `src/services/playgama/`).

## Как запустить
```bash
npm ci
npm run dev -- --host      # играть с уровня 1; другой уровень: ?level=8; меню: ?screen=menu; чистый сейв: ?fresh=1; реклама-заглушка: ?ads=ok (или ?ads=skip — закрытие без награды); платформа выключила звук: ?mute=1; панель замеров: http://<IP>:5173/?fps=1
npm run check              # типы, линтер, тесты, проверка данных
npm run build              # сборка в dist/
npm run pack               # проверки dist/ и ZIP в release/
npm run audit:release      # Playwright по dist/ (нужен Chromium)
npm run shots              # стенд кадров света: PNG в release/shots/, таблица пересвета и контраста; пороги — config.json → release.shots, превышение = код 1 (нужен Chromium)
```
Все команды и как открыть с телефона — `docs/commands.md`.

## Устройство репо
- `src/domain/` — чистая логика (без движка и DOM); `src/layout/` — раскладка экрана (чистая функция размера окна)
- `src/platform/` — порты платформы и их логика (`PlatformPort`, `StoragePort` + `SaveScheduler`, `AdsPort` + `AdFlow`, `PauseGate`, `VolumeController`, `AnalyticsPort`, `InputGuard`) и фейки; `src/services/playgama/` — адаптер Bridge (единственное место, где он виден)
- `src/scene/` — Three.js: сцена, модели, текст «холст → текстура», профили качества; `src/physics/` — Rapier: лоток
- `src/physics/` — Rapier: ящик (`tray.ts`), тела на ярусах и кинематический стеллаж (`tiers.ts`, `fall.ts`), качка (`shelfShake.ts`); замер падения — `FALL_MEASURE=200 npx vitest run tests/physics/fall-measure.test.ts` (см. `docs/commands.md`)
- `src/data/` — читалки `config.json` и `assets/style.json`; `src/app/` — сборка и цикл; `src/dev/` — панель замеров (только dev и `build:measure`)
- `tests/`, `tools/` — тесты, проверки данных, `pack`, `audit:release`

Лицензии сторонних компонентов — `LICENSES.md` (в репозитории) и `THIRD_PARTY_LICENSES.txt` (в архиве игры).

## Документы
- `docs/brief.md` — замысел; `docs/spec.md` — правила и числа; `docs/STYLE.md` — вид и звук
- `docs/architecture.md` — устройство кода; `docs/plan.md` — фазы; `docs/workflow.md` — процесс
- `docs/commands.md` — команды; `docs/PLATFORM.md` — платформа Playgama
- `prototype/`, `docs/prototype-findings.md` — прототип и выводы (эталон логики, не продакшн)
- `docs/requests/` — заявки между проектами
