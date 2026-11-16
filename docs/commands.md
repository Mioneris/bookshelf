# Переплёт — команды

Ведёт Claude Code. Штаб и владелец берут команды отсюда; в промты фаз не копируются.

## Проверка (гейт B)
- `npm ci && npm run check` — типы, линтер, тесты, проверка данных (`typecheck` + `lint` + `test` + `check:data`)
- `npm run typecheck` — `tsc --noEmit`, strict
- `npm run lint` — ESLint (flat config), границы слоёв: `three` и Rapier — только `src/scene`, `src/physics`, `src/dev` (и корень сборки `src/app`); Bridge — только `src/services/playgama/` (подключается в `src/app/main.ts`); `src/domain`, `src/layout`, `src/platform` без `window` / `document`; Web Storage, IndexedDB, `document.cookie` и прямой `visibilitychange` запрещены во всём `src/`
- `npm run test` — Vitest: домен (24 оценки и 11 случаев ёмкости приложения B, `genSet` на 200 наборах × 15 уровней, звёзды, розыгрыш редкого, сейв и миграции), цепочка «реклама → пауза → звук → сейв» на фейковом Bridge (`tests/platform/`), границы слоёв (`tests/lint/`, нарушение краснит линтер), мутации `check:data` и `pack`, раскладка, физика лотка на живом Rapier, ранги, автоснижение профиля
- `npm run check:data` — `config.json` по схеме (типы, диапазоны, пороги звёзд, набор влезает в `fill_max`, `aligned`), согласование со `style.json`, `locales` (ключи en = ru, нет пустых, 12 редких, ссылки кода и `style.json`), звук по `config.json → audio` (файлы, форматы, размеры, строки в `LICENSES.md`), модели (имена, счёт, расширения GLB, бюджеты, исключения `item_tris_exceptions`, `size_u` / `bounds_u` деталей стеллажа против GLB, размеры мелочей, стены тем)
- `npm run build` — типы + сборка в `dist/` (без панели замеров и dev-набора; `playgama-bridge.js` первым скриптом, `THIRD_PARTY_LICENSES.txt` в корне)

## Сборка архива (перед загрузкой, гейт B для платформы)
- `npm run pack` — сборка и проверки `dist/` (PLATFORM §8.1): `index.html` в корне; имена `[A-Za-z0-9._-]`; ≤ 8000 файлов; нет системных файлов; allowlist по `style.json` и `config.json` (нет `assets/archive/**`, SVG, `OFL.txt`, dev-меток: панель замеров, `?ads=ok`); `playgama-bridge.js` первый скрипт без `async` и побайтно равен файлу из `node_modules`; `playgama-bridge-config.json` с placements; внешних адресов нет (кроме URL внутри самого Bridge — печатаются списком — и строки `http://www.w3.org/1999/xhtml` из three); размер ZIP ≤ `config.json → release.maxArchiveBytes`. Результат: `release/shelf-shake-<версия>-<хэш>.zip` (`release/` в `.gitignore`). `--no-build` — проверить уже собранный `dist/`
- `npm run audit:release` — Playwright по `dist/` как по чёрному ящику (Chromium без видеокарты, SwiftShader). Прогон на настоящем Bridge (локальный режим): `game_ready` один раз, ноль `console.error` и `console.warn`, ноль запросов за origin, старт без звука, 6 размеров окна без прокрутки (360×640, 412×915, 640×360, 915×412, 1280×720, 1920×1080), поворот без перезагрузки. Прогон на двойнике Bridge (подмена `playgama-bridge.js` только в браузере аудита): пауза платформы, свёрнутая вкладка, чужая реклама (interstitial и rewarded: 0 кадров, звука нет, ноль `storage.set`, после закрытия игра идёт сама), один `storage.get` и целый сейв при перезагрузке, звук выключен платформой, ноль Web Storage / IndexedDB / cookies. Нужен установленный Chromium Playwright (`npx playwright install chromium`, если его ещё нет); `--dist <папка>` — проверить другой каталог
- Эти две команды вместе с `npm run check` обязательны перед сдачей фазы, которая трогает платформу, сборку или ассеты

## Замер кучи на настоящем `genSet`
`MEASURE_HEAP=200 npx vitest run tests/physics/heap-measure.test.ts --reporter=verbose` — быстрый режим без отрисовки, по умолчанию ур. 4, 8, 12, 15 (`MEASURE_LEVELS=4,8` — другой список). Печатает строки `MEASURE ур.N …`: доля наборов с телом выше края, сон (медиана, p99), заморожено, страховка. Без переменной тест пропускается и в `check` не входит.

## Посмотреть глазами
- `npm run dev -- --host` — dev-сервер, порт 5173; панель замеров — `http://<IP>:5173/?fps=1`; уровень — `&level=1..15`, язык — `&lang=ru`
- С телефона: телефон и компьютер в одной сети; адрес `http://<IP компьютера>:5173/?fps=1` (IP печатает Vite в строке `Network`). Android Chrome и iPhone Safari открывают его как обычную страницу
- Честный к/с (без dev-сервера): `npm run build:measure && npm run preview:measure -- --host`, адрес и порт печатает Vite (по умолчанию 4173), параметр `?fps=1` тот же
- `npm run preview` — просмотр обычной сборки `dist/` (панели замеров в ней нет)

## Панель замеров (`?fps=1`)
Есть только в dev-сервере и в сборке `build:measure` (флаг `VITE_MEASURE` задаётся режимом `measure`; в обычном `dist/` панели и dev-набора нет). Кнопки: уровень 1–15, тема, профиль, язык, «Встряхнуть», «Сброс», «Снимок» / «Восстановить», «Взять тело» (включить и тапнуть по куче), «Потерять контекст», «Измерить N наборов» (быстрый режим без отрисовки), «Вызовы кадра», ползунок боковых отступов, «Копировать замер» (JSON в буфер — отправить штабу).
