# История изменений

## 2026-12-03 — Безопасные препятствия, единый спящий герой и сюжетные реплики

- Генератор препятствий оставляет не менее 72 px от краёв платформ и ограничивает высоту физического хитбокса так, чтобы приседание действительно проходило под балкой/ветвью.
- В спальне используется тот же самый игровой спрайт-рисунок Обломова, повёрнутый на бок; закрытые веки, дыхание и одеяло добавлены поверх него.
- Добавлены четыре реплики Обломова: после пробуждения, при входе в Обломовку, на Невском и перед финальной битвой.
- Удалено полное имя автора из запускаемой страницы и README в соответствии с требованием не включать персональные данные.


## 2026-12-02 — Кровать, короткое пробуждение и финальная арена

- Кровать уменьшена до пропорций ниже роста Обломова; персонаж храпит на ней и затем сразу появляется стоящим рядом, без промежуточных поз.
- Убраны текстовые подписи над дверями выхода и двери босса.
- Экипаж опущен к поверхности дороги: колёса, копыта и упряжь согласованы с уровнем земли.
- При входе на арену босса жизни пополняются до начального запаса на лёгком, нормальном и сложном режимах; в Обломовщине восстановления нет.
- Автоматический поиск безопасного маршрута проверен для 12 сочетаний «мир × сложность» с учётом всех платформ, препятствий, прыжков и падений.


## 2026-12-02 — Исправление визуальной части

- Возвращена классическая векторная отрисовка Обломова и исходная анимация пробуждения на кровати; временный 16-кадровый атлас удалён. Полноценный единый спрайт-лист отложен до подготовки кадров с неизменным обликом героя.
- Исправлено мерцание настенных картин: зоны противников резервируются по полной траектории, а видимость декораций больше не зависит от движения камеры.
- Задний план третьего мира заменён исторической застройкой Петербурга конца XIX века с мансардами, арочными окнами, Адмиралтейской иглой и куполом собора.
- Расположение препятствий различается между тремя мирами и четырьмя уровнями сложности.


В `history/versions/` сохранены 20 контрольных HTML-сборок, которые удалось восстановить из файлов проекта и вложений переписки. Они расположены в хронологическом порядке. Каждая папка содержит самостоятельный `index.html`.

**Важно:** это архив доступных сохранённых сборок, а не гарантия наличия каждого промежуточного коммита, упоминавшегося в обсуждении. Некоторые соседние сборки отличаются лишь небольшими исправлениями. Для отсутствующих промежуточных файлов не создавались фиктивные копии.

| Снимок | Этап разработки |
|---|---|
| v01–v06 | Первые версии платформера: базовое управление, миры, противники, монеты, жизни, сохранения и звуки. |
| v07–v10 | Исправления меню и финального выхода; добавление Великой Обломовщины, её арены и руководства; баланс жизней. |
| v11–v15 | Улучшение арены, персонажа и босса; фазы сражения, атаки подушками, переходы, звуки и механика рывка. |
| v16 | Сохранённая сборка после доработки механики босса и возвращения платформы-ступени. |
| v17 | Сборка после настройки времени первой атаки подушки. |
| v18 | Сборка до финальной серии исправлений способности «Одеяло». |
| v19 | Сборка после добавления способности и индикатора, до последних исправлений её поведения. |
| v20 | Текущая сохранённая сборка: Обломов неподвижен под одеялом; повторные касания одного противника корректно расходуют защиту. |

## Восстановление версии

Откройте нужный файл, например `history/versions/v14/index.html`. Чтобы сделать его текущей сборкой, скачайте файл и замените им корневой `index.html`, затем создайте коммит.

Текущая сборка также находится в корне репозитория.


## v21 — Modular project structure

- Separated the page markup, stylesheet, and gameplay script into dedicated files.
- Extracted the final boss artwork from the JavaScript Base64 data URI into `assets/images/boss-art.png`.
- Replaced the remaining inline header style with a CSS class.
- Added English project documentation in `README.md`; preserved the Russian documentation as `README_RU.md`.
- Kept the 20 historical standalone builds unchanged.


## v22 — External game data

- Moved level layouts, difficulty settings, and music themes into `data/game-data.json`.
- Updated the game startup sequence to load the JSON configuration before initializing gameplay.
- Updated the English and Russian launch instructions to use a local HTTP server.


## v23 — Blanket cooldown and user guide

- The Blanket ability now starts its 10-second cooldown whenever an active use ends, including when the player releases E.
- A torn blanket and an interruption caused by damage use the same cooldown handling.
- Holding E through the cooldown no longer triggers an automatic reactivation when the timer expires; the key must be released and pressed again.
- Added a Russian user guide covering launch, controls, gameplay, difficulty modes, the Blanket ability, saving, and the final boss.
- Updated the English and Russian README descriptions to match the current launch and ability behavior.


## v25 — Third blanket contact no longer causes damage

- Fixed the third-contact collision result: it now only tears the blanket, starts cooldown, and preserves the player's life.
- Collisions after the blanket has broken remain dangerous during cooldown.
- Updated both README files to describe the corrected ability behavior.
- Removed the temporary text-only manual that was added by mistake.


## v26 — One hit per continuous enemy pass and whole-second cooldown display

- A single continuous enemy overlap now counts as one blanket contact, regardless of how long the enemy's hitbox overlaps the player.
- The same enemy can count as a new contact only after leaving the player's hitbox and entering it again.
- The third contact still only tears the blanket; the collision is absorbed and does not cost a life.
- The cooldown indicator now displays whole seconds, without decimal fractions.


## v27 — Russian ability documentation

- Clarified in the Russian README that one continuous enemy pass counts as one blanket contact.
- Documented that a new contact is counted only after the enemy exits the player's hitbox and enters it again.
- Confirmed the third contact tears the blanket without damage or loss of a life.


## v28 — Final arena entrance, pause menu, authorship, and obstacle redesign

- The final boss arena now opens only when the player reaches and enters the door at the end of the third world; the same door becomes the exit after the boss is defeated.
- Added pause-menu actions to restart the run from the beginning or return to the main menu while preserving saved progress.
- Added the author credit “Dmitrii Dorogov” to the game header and project documentation.
- Added separate obstacle layouts for every world and difficulty: fewer, narrower obstacles and fewer enemies on Easy; a more spaced-out route on Medium; denser, wider obstacles on Hard and Oblomovshchina.
- Replaced identical low-bar artwork with room-specific wooden beams, garden branches, and urban construction scaffolding.


## v29 — Results leaderboard, audio recovery, and collision-safe layouts

- Added a victory-screen name field and a local results leaderboard available from the main menu.
- Added a transparent scoring formula: 1,000 completion points, 100 per collected coin, 50 per enemy stomp, 250 per remaining life, and a time bonus of up to 3,600 points. Paused/menu time is excluded.
- Separated real coin collection from enemy-stomp rewards so the HUD and leaderboard report the actual coin count.
- Persisted elapsed run time and enemy-stomp count in checkpoint saves.
- Improved Web Audio recovery after browser suspension, tab switching, keyboard input, and sound-toggle interactions.
- Added collision-aware obstacle and coin placement; generated items are checked against platforms, each other, enemy spawn positions, and door areas.
- Reworked the room obstacle as a low velvet canopy and replaced the modern Nevsky scaffold with period-appropriate wooden poles, planks, and rope lashings.
- Documented that leaderboard records are stored locally in the current browser and are not shared online.

## v30 — Continuous music across browser tab changes

- Fixed menu and in-game music restarting from the beginning when returning to the game tab.
- Restores a suspended Web Audio context while preserving the active music timer and beat position; only starts a theme if playback had not begun yet.

## v31 — Надёжное сохранение таблицы рекордов

- Добавлена резервная запись результатов через IndexedDB, если браузер запрещает запись в localStorage или превышена его квота.
- Таблица объединяет записи из обоих локальных хранилищ и загружает сохранённые результаты после перезапуска игры.
- Ошибка сохранения теперь показывает реальные причины; при недоступности обоих постоянных хранилищ результат остаётся в памяти только до закрытия страницы.

## v32 — Safari audio startup and browser storage context

- Defer Web Audio initialization until a user gesture and recreate a pre-gesture suspended AudioContext inside the first gesture for better Safari compatibility.
- Prevent overlapping audio-unlock attempts and restore menu music after the context becomes available.
- Explain that persistent leaderboard storage requires a normal HTTP localhost or HTTPS origin; `file://` and opaque sandbox previews may block both localStorage and IndexedDB.
- Added actionable storage-context guidance to the result-save error message.

## v33 — Восстановление звука в Safari

- Возвращён прежний общий AudioContext и проверенная схема разблокировки звука при первом пользовательском действии.
- Разблокировка запускается и на `pointerdown`, и на доверенном `click`; звуки интерфейса и игры используют тот же работающий AudioContext.
- Добавлено принудительное обновление URL скрипта, чтобы Safari не использовал закэшированную версию аудиокода.

## v34 — Единый запуск музыки и звуковых эффектов

- Убраны конкурирующие вызовы `AudioContext.resume()` при включении музыки: запуск темы выполняется одним обработчиком после разблокировки аудиоконтекста.
- Первый жест мышью, клавиатурой или доверенный клик запускает разблокировку общего аудиоконтекста.

## v35 — Резервное сохранение рекордов в текущей сессии

- Добавлена запись таблицы через `sessionStorage`, если `localStorage` недоступен; записи переживают обновление страницы и сохраняются до закрытия вкладки, если браузер разрешает sessionStorage.
- Если все браузерные хранилища заблокированы, рекорд сохраняется в памяти активной страницы и сразу доступен в таблице до перезагрузки/закрытия.
- В этом последнем режиме кнопка показывает «Сохранено в сессии» вместо ложной ошибки и не создаёт дубликаты от повторного нажатия.
- Обновлён URL основного скрипта для сброса кэша браузера.


## v36 — Исправление подсказок битвы с боссом

- Длинные всплывающие сообщения автоматически переносятся и остаются внутри своих плашек.
- Нижняя подсказка игрового поля переносится на несколько строк при необходимости; высота плашки подстраивается под текст.
- Подписи фаз и переходов босса ограничены шириной декоративных панелей.


## v37 — Уровень сложности в таблице рекордов

- Добавлена колонка «Сложность» с названием режима для каждой записи таблицы рекордов.
- Новые результаты сохраняют и идентификатор, и локализованное название сложности.
- Сложность показывается в предварительной сводке после победы; старые записи без этого параметра остаются в таблице с прочерком.


## v38 — Разные маршруты трёх миров

- Перестроены участки пола и приподнятые маршруты во всех трёх главах: различаются число островков, длина промежутков и расположение платформ.
- Перераспределены препятствия по каждому миру и уровню сложности; безопасное размещение сохраняет заданное количество препятствий.
- В комнате на Гороховой низкие препятствия получили новый вид: резной деревянный карниз, бордовая парча, вышитые медальоны и кисти вместо прежней простой драпировки.
- Приподнятые платформы получили разное оформление по миру: мебельные поверхности, корни/ветви и деревянные настилы.


## v39 — Агрессивные анимированные препятствия

- Препятствия во всех мирах получили анимацию и более явные сигналы опасности: пульсирующий красный отблеск и движущиеся угрожающие детали.
- В комнате раскачивается парчовая завеса с острыми подвесами; в Обломовке изгибаются ветви, дёргаются листья и лианы с шипами; на Невском дрожат деревянные леса, связки и щепки.
- Расширены консервативные границы визуальных силуэтов для безопасной расстановки объектов. Физические хитбоксы, урон и игровые маршруты не изменялись.


## v40 — Поле имени, читаемая опасность и экран победы

- Глобальный обработчик клавиатуры не перехватывает клавиши в полях ввода; русские буквы на WASD-клавишах печатаются корректно.
- В комнате над бордовой завесой поднимаются анимированные языки огня; в Обломовке из листвы выглядывают насекомые с движущимися жвалами; на Невском раскачивается опасная кладка.
- Под каждым препятствием добавлена приглушённая зелёная направляющая со стрелками, показывающая безопасный проход в приседе.
- Физические хитбоксы препятствий не изменены; расширены только границы размещения для новых декоративных элементов.
- Экран победы оформлен как парадный книжный разворот с временной гравюрой рассвета и часов. Отдельная иллюстрация проснувшегося Ильи Ильича остаётся ожидающей генерации.


## v41 — Новые противники, Невский и пробуждение

- Пыльные клубы теперь парят по вертикали и завихряются; в комнате появились быстрые мыши и пауки, спускающиеся на паутине.
- На Невском вместо одиночного экипажа-коробки и чиновников появились подробно прорисованный конный экипаж с парой лошадей и группы прохожих.
- Во все три мира добавлен дополнительный декоративный слой: картины, бра и лепнина комнаты; ограда, цветы, птички и чаши Обломовки; фонари, вывески, маркизы и балконы Невского. Декор динамически пропускает зону вокруг выхода.
- Новая игра начинается с анимированной сцены пробуждения Ильи Ильича на диване; управление включается после того, как герой встанет. Сцену можно пропустить Enter, пробелом, Esc или нажатием по игровому полю.


## v42 — Финальная полировка сцены и проверка маршрутов

- Вступительная сцена дополнена тёмным паркетом, орнаментальным ковром, дыханием спящего героя и коротким звуковым по смыслу визуальным жестом «хр-р».
- Увеличен запас пространства между дополнительными противниками на высокой сложности; городские группы прохожих и экипажи сохранены крупными, но не закрывают полосы препятствий.
- Зона двери передаётся в алгоритмы размещения опасностей и монет для всех трёх миров. Полный диапазон паутины и вертикальный путь летающей пыли также учитываются при расстановке.
- Проверены 12 комбинаций «мир × сложность»: число препятствий соответствует режиму, все монеты сохранены, пересечений врагов, препятствий, монет и дверей не обнаружено.
- Дополнительная проверка отрисовки Canvas охватила все типы противников и вступительную анимацию; синтаксис JavaScript и JSON корректен.


## v44 — Окна, кровать и бесшовное пробуждение

- Оконные проёмы первой комнаты получили многослойное стекло, вид на крыши, портьеры с ручными складками, защёлки и подоконники; картины смещены строго в простенки между окнами и используют идентичный параллакс.
- Вступительный цикл теперь проходит в обычном игровом кадре первого мира: камера, HUD, монеты и противники не исчезают; после храпа, пробуждения, подъёма и вставания управление включается без смены экрана.
- Герой окончательно встаёт справа от кровати; музыка и сохранение запускаются в момент передачи управления.
- Подробная кровать, резное изголовье, матрас, подушка, одеяло и ножки добавлены как постоянная часть интерьера.


## v45 — Геометрия пробуждения и финальная доводка

- Герой заканчивает пробуждение стоя справа от изножья кровати; масштаб анимированного тела согласован с обычным игровым спрайтом, а первая монета остаётся чуть впереди.
- В начале первой главы резервируются кровать, место вставания и безопасный подход; низкие препятствия не размещаются в зоне пробуждения.
- Обновлены версии JS, CSS и JSON в адресах загрузки, чтобы браузер получил актуальную геометрию комнаты.


## v46 — Финальная проверка размещения

- Перемещены первые две монеты комнаты, чтобы не пересекаться с кроватью и конечной точкой пробуждения. Они остаются частью маршрута сбора.
- Вступительная анимация завершается в точке x=280, справа от изножья; передача управления, запуск музыки и сохранение выполняются после вставания.
- Повторная проверка 12 комбинаций «мир × сложность» подтвердила сохранение всех монет и нужного числа препятствий; коллизий с дверьми, кроватью и точкой пробуждения не обнаружено.
- Обновлены версии загрузки JavaScript, CSS и JSON для обхода старого браузерного кэша.


## v47 — Единая модульная сетка мира

- Введена единая невидимая сетка 12 px с общей точкой отсчёта по горизонтали и вертикальной привязкой к линии пола; координаты платформ, монет, выходов, препятствий и противников нормализованы.
- Генераторы противников, препятствий и монет используют тот же модуль; маршруты патрулирования резервируются как часть габарита противника.
- Препятствия размещаются первыми, затем для противников прокладываются свободные сеточные коридоры; монеты учитывают весь этот набор.
- Картины, бра, шкафы, ограды, чаши, кусты, фонари, маркизы, балконы и рисунок пола перестроены в повторяющиеся модули, кратные сетке.
- Передний декор проверяет резервные зоны: приподнятые платформы, препятствия, монеты, траектории противников, кровать, стартовое пространство и двери; конфликтующие группы пропускаются.
- Кровать, дверные проёмы, платформы и визуальные направляющие препятствий получили согласованные сеточные габариты и ритм отделки.
