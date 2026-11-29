# Переплёт — лицензии сторонних файлов

Ведёт штаб; строки звука дописывает «Аудио» (`docs/PLATFORM.md` §5: страница, автор, лицензия, что за запись, сделана ли человеком). Графика, кроме шрифта, сделана ИИ (Claude) кодом генератора по эталонам, утверждённым владельцем; сторонних картинок нет (`docs/STYLE.md`, «Ассеты этапа 1»). С 15.11.2026 то же верно для 3D: `assets/models/shelf.glb` (модели, атлас текстур) и `assets/themes/*/wall.webp` (рисунки стен) — код генератора «Стиля» (`Mioneris/game_lab_style`) и ИИ, сторонних моделей, текстур и HDRI в них нет (R-10 в `docs/requests/to-hq.md`, слова «Стиля», штаб файлы глазами не смотрел).

Модели `assets/models/shelf.glb` и `ui.glb` (редкие издания, интерфейс, иконки), текстуры и рисунки стен — код генератора `Mioneris/game_lab_style` и ИИ (Claude), сторонних файлов нет (со слов «Стиля», R-10 и R-13); отдельных строк не требуют.

## Шрифты
| Файл | Что | Автор | Лицензия | Источник |
|---|---|---|---|---|
| `assets/fonts/rubik-latin-wght-normal.woff2`, `assets/fonts/rubik-cyrillic-wght-normal.woff2` | шрифт Rubik, переменный по жирности | The Rubik Project Authors | SIL Open Font License 1.1, текст — `assets/fonts/OFL.txt` | npm `@fontsource-variable/rubik` 5.3.0 |

`assets/fonts/OFL.txt` в архив игры не кладётся (в нём адреса сайтов, правило «без внешних адресов»); лицензия хранится в репо.

## Зависимости сборки (код попадает в архив игры)
Каждая зависимость, чей код попадает в `dist/`, получает здесь строку. Версии и лицензии взяты из `package.json` и файлов `node_modules` на гейте Ф2а (16.11.2026, штаб сверил по `package.json` пакетов).

| Пакет | Версия | Для чего | Лицензия |
|---|---|---|---|
| `three` (с `MeshoptDecoder` из `three/examples/jsm/libs`, MIT, © Arseny Kapoulkine) | 0.187.0 | рендер, загрузка GLB со сжатием meshopt | MIT |
| `@dimforge/rapier3d-compat` (wasm внутри бандла) | 0.21.0 | 3D-физика кучи и встряски | Apache-2.0 |
| `@playgama/bridge` (файл `playgama-bridge.js` без правок, отдельным скриптом в `<head>`) | 2.4.2 | SDK площадки Playgama | LGPL-3.0-or-later |

Остальные пакеты (`vite`, `vitest`, `typescript`, `eslint`, `typescript-eslint`, `playwright` 1.63.0 — Apache-2.0, `@types/*`) нужны только для сборки и проверок, в `dist/` не попадают.

**Лицензии в `dist/` (решено на гейте Ф2б, 16.11.2026):** при сборке минификатор вырезает комментарии лицензий, поэтому Vite-плагин `tools/vite-licenses.mjs` кладёт в корень `dist/` файл `THIRD_PARTY_LICENSES.txt` (вариант A, выбор Ильяса): тексты MIT (three, MeshoptDecoder), Apache-2.0 (Rapier) и LGPL-3.0 (Bridge) из `node_modules`, адреса записаны без `http(s)://` (правило «без внешних адресов»). Для Rubik в файле пока только строка авторства; SIL OFL 1.1 требует прикладывать текст лицензии к распространяемому шрифту. **Решено Ильясом 16.11.2026 («Офл да»):** полный текст OFL (из `assets/fonts/OFL.txt`, адреса без схемы) кладётся в тот же `THIRD_PARTY_LICENSES.txt`; делает Claude Code в Ф2в (шаг 1б промта); `OFL.txt` отдельным файлом в архив по-прежнему не идёт.

## Звук
Файлы лежат в `assets/audio/music/` и `assets/audio/sfx/`, у каждого есть пара `.ogg` и `.mp3`. Подбирала и обрабатывала «Аудио» (R-1 в `docs/requests/to-audio.md`); обработка — только монтаж и фильтры записей, синтеза в коде и ИИ-генерации нет. Все источники — CC0.

| Файлы | Что за запись | Автор | Лицензия | Страница | Сделана человеком |
|---|---|---|---|---|---|
| `music/music_main` | джазовая импровизация, петля 2:08 (обрезка начала и конца, громкость −18 LUFS) | Pro Sensory (Alex McCulloch, 2021) | CC0 | https://opengameart.org/content/jazz-improvisation-looped | автор — человек; как записан трек, страница не сообщает |
| `sfx/book_knock_1..3`, `sfx/shelf_shake` | `wood_close_01` (стук, + копии с высотой ±7 %); `shelf_shake` — монтаж `wood_misc_09`, `wood_falling_05`, `wood_hit_05/07/09` из пака «100 CC0 metal and wood SFX» | rubberduck | CC0 | https://opengameart.org/content/100-cc0-metal-and-wood-sfx | не указано автором (записи или сборка — страница не говорит) |
| `sfx/book_thud_1`, `sfx/book_thud_2` | «thunk», предмет, поставленный на поверхность; второй — та же запись ниже на 10 % | Reitanna | CC0 | https://freesound.org/s/323725 | запись, со слов автора |
| `sfx/book_thud_3` | удар деревянного стола (фильтр верха 2,2 кГц) | lovesbody | CC0 | https://freesound.org/s/324307 | запись, со слов автора |
| `sfx/ui_click` | «Basic Click Wooden» | GameAudio | CC0 | https://freesound.org/people/GameAudio/sounds/220200 | происхождение автор не указал |
| `sfx/book_grab`, `sfx/book_return` | «rustling paper» (шорох бумаги); `book_return` ещё содержит тихий слой 323725 | keweldog | CC0 | https://freesound.org/s/181774 | запись, со слов автора |
| `sfx/book_snap`, `sfx/star_1..3`, `sfx/rare_drop` | живые записи: деревянный блок `wood_click_mp`, глокеншпиль C5/G5/C6, маримба C4 и G4 (мягкий удар) | Versilian Community Sample Library (S. Gossner и др.) | CC0 1.0 | https://github.com/sgossner/VCSL | да, записи исполнения на инструментах |
| `sfx/finale_glow` | живая запись: ветряные колокольчики (mark tree), быстрое глиссандо вверх `Mark Trees/Legacy/windchimes_fastAsc1`; обработка — срез тишины в начале, фильтр верха 6 кГц, 2,6 с, затухание 0,8 с | Versilian Community Sample Library (S. Gossner и др.) | CC0 1.0 | https://github.com/sgossner/VCSL | да, запись исполнения на инструменте |
| `sfx/dust_puff` | `book_grab` (шорох бумаги 181774, см. выше), замедлен в 1,47 раза, фильтр низа 1,5 кГц, 0,40 с | keweldog | CC0 | https://freesound.org/s/181774 | запись, со слов автора |
| `sfx/item_drop` | живая запись: тарелка-«тормозной барабан» с заглушкой из пряжи, `Brake Drum/BrakeDrum1_YarnM_v3_rr1_Mid`; обработка — 0,5 с, копия выше на 5 % через 140 мс на −11 dB как отскок, фильтр верха 5 кГц, затухание 0,14 с | Versilian Community Sample Library (S. Gossner и др.) | CC0 1.0 | https://github.com/sgossner/VCSL | да, запись исполнения на инструменте |
| `sfx/heap_bed` | два слоя живых записей: `Ocean Drum/OceanDrum_Sus_3_Mid` (шарики в барабане, окно 10,5–12,3 с, фильтры 250 Гц–7 кГц) и `Shaker, Small/Mid_Shaker_Roll_Fast_rr2` (окно 1,5–3,3 с, фильтры 0,5–5,5 кГц, −7 dB); нарастание 0,3 с, спад 0,6 с, 1,8 с | Versilian Community Sample Library (S. Gossner и др.) | CC0 1.0 | https://github.com/sgossner/VCSL | да, запись исполнения на инструментах |
| `sfx/button_refuse` | живая запись: щелевой барабан (деревянный), `Slit Drum/LogDrumLo_MedM_v3_rr1_Sum`; обработка — срез тишины в начале, лёгкий спад высоты (до ×0,86 к концу), фильтр верха 2,5 кГц, плавный старт 2 мс, 0,32 с, затухание 0,12 с | Versilian Community Sample Library (S. Gossner и др.) | CC0 1.0 | https://github.com/sgossner/VCSL | да, запись исполнения на инструменте |
