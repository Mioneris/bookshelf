# Отчёт Ф2к «Числа в данные»

Дата: 24.11.2026 · Коммит-основание (`git rev-parse --short HEAD` до работы): `4dba7fe`

Работа шла на `main` по решению Ильяса (сессия стартовала на ветке `claude/sharp-bell-nu3z23`, коммиты перенесены и запушены `git push origin HEAD:main`; удалённых веток не создавала).

## Что сделано
1. **Вход.** `config.json` v7 (ключи `ui.*`, `tutorial.*`, `audio.fallback_effect_ms`) и `style.json` v18 (ключи R-30, `<о>.result.rare_kept`) на месте. Базовый `npm ci && npm run check` до правок: красных ровно 2 — «лишний ключ верхнего уровня ui» и «… tutorial» в `tests/data/check-data.test.ts`; других нет.
2. **`fac8a5a` — `check:data` знает `ui` и `tutorial`** (`tools/lib/config-check.mjs`): ключи в `TOP_KEYS`, `ui.banner_ms`, `near_banner_ms`, `near_highlight_ms` > 0, `tutorial.hand_period_ms` > 0, `hand_pause` 0…0,5, `audio.fallback_effect_ms` > 0; тест на плохие значения (9 мутаций + `hand_pause = 0` допустим). `main` зелёным сразу после этого коммита.
3. **`9c553d4` — проверка и типы ключей `style.json` v18.** `checkStyleNumbers` (новая, подключена в `tools/check-data.mjs`): глубины, `motion.fx` (диапазоны `[min, max]`, `max` целое, стопы спрайта), `motion.ui`, `warm_depth_u` / `warm_size_k`, `ui.on_dim`, все кегли `ui.font.sizes`, `ui.icons.use_px.hand`, `panel_content`, `level_tile`, `goal_banner`, `near_banner`, `goal_chip`, `collection_zoom`, `<о>.result.rare_kept`; ключи R-33 (`result_reveal`, `<о>.result.reveal`, `collection_trinkets`, `reveal_fresh`) проверяются на тип и диапазон, код их не читает; возврат `rare_reveal` — ошибка. Тест: 23 плохих значения. Типы — `src/data/config.ts`, `src/data/style.ts`.
4. **`211e5cb` — тайминги из `config.json`:** `config.ui.banner_ms` (`shell.ts`), `near_banner_ms` и `near_highlight_ms` (`play.ts`, через чистую `nearTimeline`), `tutorial.hand_period_ms` и `hand_pause` (`play.ts`, через чистую `handProgress` в `inputMath.ts`), `audio.fallback_effect_ms` (`AudioEngine.durationMs`). Константы `BANNER_MS` и `TUTORIAL_HAND_MS` удалены (их никто больше не импортировал).
5. **`2fbd436` — числа вида из `style.json` v18:** `fx.ts` (частицы, спрайт, глубина, `lite_factor`, свечение лампы), `hud.ts` (пульс «Встряхнуть», выскок звезды, чип цели, плашка «Почти!», кегли), `shell.ts` (баннер цели), `screens.ts` (панели, плитка уровня, «Моя полка», показ крупно, блок редкого `rare_kept`), `play.ts` (глубина руки, размер руки); `uiNumbers.ts` передаёт числа в чистые виды.
6. **Тесты (группа на группу):** `tests/app/numbers.test.ts` (5: прежние числа из `config.json`, цикл руки 1,8 с / пауза 15 % сверен со старой формулой на шаге 37 мс, «почти» 2,6 с + 1,5 с, голос эффекта 250 мс, рука 44 px / глубина 104), `tests/layout/numbers.test.ts` (16: прежние числа `style.json` и места элементов в окнах 360×640 и 640×360 — пауза, согласие, «Все пройдены», плитка, блок редкого, подпись крупно; ландшафтная зона `rare_kept` = прежней `[rare_buttons[0].x, 50, rare_buttons[0].w, 260]`).

## Таблица «число → ключ → файл»
| Число (прежнее) | Ключ в данных | Где читается |
|---|---|---|
| баннер цели 2000 мс | `config.json → ui.banner_ms` | `src/app/shell.ts` |
| баннер «почти» 2600 мс | `config.json → ui.near_banner_ms` | `src/app/play.ts` |
| подсветка цели +1500 мс | `config.json → ui.near_highlight_ms` | `src/app/play.ts` |
| период руки 1800 мс | `config.json → tutorial.hand_period_ms` | `src/app/play.ts` (`handProgress`) |
| пауза цикла 0,15 / 0,85 | `config.json → tutorial.hand_pause` | `src/app/play.ts` |
| голос эффекта до декодирования 0,25 с | `config.json → audio.fallback_effect_ms` | `src/audio/engine.ts` |
| рука обучения 44 px (рамка 20) | `style.json → ui.icons.use_px.hand`, `ui.icons.size_px` | `src/app/play.ts` |
| `HAND_DEPTH` 100, рука обучения 104 | `render3d.depth_u.hand_drag`, `tutorial_hand_lift` | `src/app/play.ts` |
| `FX_DEPTH` 70 | `render3d.depth_u.fx` | `src/scene/fx.ts` |
| `MAX` 96, половина частиц в lite | `motion.fx.max`, `lite_factor` | `src/scene/fx.ts` |
| диапазоны пыли, листков, облачка (vx, vy, задержка, поворот, фаза, рост 0,5→1,5, период качания 400) | `motion.fx.dust.*`, `sheets.*`, `impact_puff.*` | `src/scene/fx.ts` |
| спрайт частицы 64 px, стопы градиента | `motion.fx.sprite` | `src/scene/fx.ts` |
| глубина 100 и размер ×1,4 свечения лампы | `motion.finale.warm_depth_u`, `warm_size_k` | `src/scene/fx.ts` (`Glow`) |
| пульс 0,03 / 220 мс | `motion.ui.primary_pulse_amp`, `primary_pulse_rad_ms` | `src/scene/hud.ts` |
| выскок звезды 0,35 / 0,3 | `motion.ui.star_pop_amp`, `star_pop_settle` | `src/scene/hud.ts` |
| кегли 12–24 px | `ui.font.sizes.*` (19 ключей) | `hud.ts`, `screens.ts`, `shell.ts` |
| чип цели: иконка 20, отступы 6 / 10 / 32, 0,36 / 0,74, шкала 4, метка 3, обводка 2, подложка 0,55, радиус 17 | `ui.icons.use_px.chip`, `geometry.layouts.goal_chip.*`, `ui.radius.chip` | `src/scene/hud.ts` |
| плашка «Почти!»: 28 / 30 / 15 / −4 / 11, `rgba(255,248,236,0.94)` | `geometry.layouts.near_banner.*` | `src/scene/hud.ts` |
| баннер цели: 34, −112, +10, 200, подъём 30, модель | `geometry.layouts.goal_banner.*` | `src/app/shell.ts` |
| кнопки панелей 188×44, смещения паузы / согласия / «Все пройдены» / языков, ширина текста 190 | `geometry.layouts.panel_content.*` | `src/layout/screens.ts` |
| плитка: номер +26, звёзды +56 шаг 15 (13 px), замок +54 (26 px), закрытые 0,5 | `geometry.layouts.level_tile.*`, `ui.icons.use_px.tile_star`, `tile_lock` | `src/layout/screens.ts` |
| круглая кнопка 32 px | `ui.size.round_button` | `src/layout/screens.ts` |
| доска 331, просвет 315, ярус 78, задник 90, доска 12, боковина 8 | `geometry.shelf_inner_w_px`, `side_px`, `tier_inner_px`, `board_px` | `src/layout/screens.ts` |
| «Моя полка» крупно: 0,8 / −8 / +22 / поля 20, цвет `#FFF8EC` | `geometry.layouts.collection_zoom.*`, `ui.on_dim` | `src/layout/screens.ts` |
| зона блока редкого, масштаб 0,5 / 0,95, привязки модели, названия и «Новое издание», подъём 20 | `geometry.layouts.<о>.result.rare_kept.*` | `src/layout/screens.ts` |

## Остаток (шаг 4) — в данные без штаба не переносила
Поиск по таблице и по числам 2000, 2600, 1500, 1800, 0.25, 264, 44 в `src/app`, `src/scene`, `src/layout`, `src/audio` (плюс проход по всему `src/` на 2000 / 2600 / 1500 / 1800 / 0.25). Найдено сверх таблицы:
1. `src/layout/hud.ts:58–59` — отступ 44 px от краёв верхней панели до чипов целей (раскладка).
2. `src/app/play.ts:334` — подъём метки подсказки слота на 36 px.
3. Толщины моделей и ступени глубины: `ICON_THICK` 1,8 и 2,6 (звезда, рука), «панель + 8», «+ 14», «+ 0,4» (`hud.ts`, `screens.ts`, `uiNumbers.ts`, баннер цели `d + 1,8` в `shell.ts`) — «Стиль» ключей не заводила (`render3d.ui.note`).
4. `src/layout/screens.ts` — запасные значения необязательных ключей плашки «Моей полки» (`plaque_x_px ?? 14`, `plaque_below_px ?? 8`, `+ 2`), глубина задника `shelf_front − 60`, плашка `+ 8`; имена моделей кнопок блока редкого по ориентации (`'196'` / `'264'`).
5. `src/scene/hud.ts` — шаг пульса для ключа кэша холста (`* 3`); `src/scene/fx.ts` — спрайт свечения лампы 128 px (стопы 4 / 63).
6. `src/scene/text/fonts.ts` — `15px` в пробной подгрузке шрифта.
7. `src/platform/adFlow.ts:31` — `noEventMs ?? 2000` (число рекламы; платформа и реклама не переделываются, в данных ключа нет).
8. Инструменты разработчика (по плану не входят): `src/scene/probe.ts` (156 / 44 / 15 / 78 / 22), `src/dev/stubAds.ts` (`showMs` 1500), `src/dev/panel.ts` (1500, 1800), `src/dev/devSet.ts` (2000 — смещение зерна).

Ключи v18, которые код сознательно не читает: `goal_banner.size_px` (размер плашки даёт модель `ui_button_dim_264`, ключ дублирует каталог), R-33 — `result_reveal`, `<о>.result.reveal`, `collection_trinkets`, `ui.font.sizes.reveal_fresh` (подфаза правок).

## Решено Claude
- Чистые функции: `handProgress` (ход руки) и `nearTimeline` (конец баннера и подсветки) вынесены в `src/app/inputMath.ts` — без three и DOM, чтобы поведение таймлайнов проверялось тестом; формулы те же.
- `Play.highlightUntil` — отдельное поле вместо `bannerUntil + 1500`: то же время, значение приходит из `nearTimeline`.
- Радиус обводки чипа 17 взят из `style.ui.radius.chip` (в данных уже был).
- Круглая кнопка 32 / 16 — из `ui.size.round_button`; рамка иконки 20 — из `ui.icons.size_px`.
- Задник «Моей полки» 90 считается как `tier_inner_px + board_px` (78 + 12), а не берётся из `tier_pitch_px`: смысл «ярус + доска», числа равны.
- Градиент спрайта частицы: внешний радиус `px / 2 − 1` (31 при 64) — как был в коде.
- `UiNumbers` (`src/layout/screens.ts`) получила новые поля; слой раскладки по-прежнему данных не читает, числа приходят параметром из `src/app/uiNumbers.ts`.

## Допущения
- Новых нет. Рабочее допущение: значения ключей v17/v18 равны прежним числам кода (подтверждено тестами выше; расхождений не нашла).

## Что удалено или изменено вне плана
- Удалены экспортируемые константы `BANNER_MS` (`shell.ts`) и `TUTORIAL_HAND_MS` (`play.ts`) — заменены чтением данных. Остальное в плане.
- `assets/**`, `config.json`, `docs/**`, `LICENSES.md`, `locales/**` не тронуты. `docs/commands.md` и `README.md` — команды не менялись, не правила.

## Вопросы в штаб
1. Остаток (список выше): какие пункты 1–7 штаб хочет в данные и кому заводить ключи («Стиль» — геометрия и глубины, штаб — `adFlow.noEventMs`)? Особенно п. 3 (толщины и ступени глубины) — их можно было бы собрать одним блоком `render3d.ui.steps`.
2. `geometry.layouts.goal_banner.size_px` [264, 44] код не читает (размер задаёт модель). Оставить как справочное значение, или «Стилю» убрать, или добавить проверку «равно размеру модели в каталоге»?
3. `npm run shots`: «кадры без отличий» буквально проверить нельзя — кадры с живой сценой (игра, меню, пауза, согласие) шумят от случайной физики, частиц и качания лампы. Что я сделала: база (`9c553d4`, до правок кода) и после — снимки, затем второй прогон «после» как мера шума; попиксельно (порог 8 из 255): шесть кадров результата — 0 отличий (в двух по 1–3 px), остальные 29 отличаются как два прогона одной сборки друг от друга (0,2–4,6 % против шума 0,1–4,4 %); три кадра чуть выше шума — `menu_clean-portrait` (сильные пиксели в зоне лампы по центру), `game_wood_light-portrait`, `game_wood@t50-landscape` (раскладка книг на ярусах). Достаточно ли такого критерия или нужен детерминированный режим стенда (фиксированный `seed` и остановка частиц и лампы)?

## Результаты проверок
- `npm ci && npm run check` на коммите кода `2fbd436`: зелёный (rc=0), файлов 34 прошло + 2 пропущено, тестов 625 + 16 пропущено; `check:data` ок (config по схеме, 52 ключа локали, 32 файла звука, 2 файла моделей). До работы было 600 + 16 пропущено, 2 красных; тестов добавлено 25.
- `npm run pack`: зелёный, 48 файлов, `dist/` 10 946 827 Б, **архив 6 425 261 Б** при лимите 30 000 000 Б (на приёмке Ф2и: 10 941 548 Б и 6 423 684 Б; +5 279 Б и +1 577 Б — код чтения ключей и новые данные `style.json` / `config.json` в сборке).
- `npm run audit:release`: проверок 108, красных 0.
- `npm run shots`: пороги выдержаны (✓), контраст текста (все ≥ 4,5): меню 4,68 / 4,73 / 5,01 / 4,73 (в прогоне «до правок» те же числа; на приёмке Ф2и 4,67 / 4,69 / 4,98 / 4,69 — разница в сотых); пауза 5,87 / 5,66, согласие 5,96 / 5,86, результат 6,20 / 6,26 — те же, что на Ф2и. Сравнение кадров — вопрос 3.

## Что не проверено
- Телефон (Android Chrome, iPhone Safari): глазами баннеры, цикл руки, подписи и кегли; звук эффекта до загрузки файла (в тесте — только `durationMs`, звук не слушала).
- «Уровень с „почти“» на экране сессией не проходился: поведение таймлайна — тест чистой функции и сверка чисел, не прохождение уровня.
- Кадры SwiftShader не телефон; шум стенда — см. вопрос 3.

## Проверь сам
(последнее сообщение сессии — копия блока ниже, после финального пуша)

## Сообщение коммита и хэш пуша
```text
feat(f2k): числа вида из style.json v18 — частицы, чип цели, пульс, баннеры, панели, плитки, блок редкого
```
Коммиты: `fac8a5a`, `9c553d4`, `211e5cb`, `2fbd436`; отчёт — следующим коммитом.
