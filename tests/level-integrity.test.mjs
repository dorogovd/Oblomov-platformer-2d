import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const data = JSON.parse(fs.readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8'));
const phaseTwoStart = source.indexOf('function drawBossPhaseTwoVisual');
const phaseTwoEnd = source.indexOf('function drawBossVector', phaseTwoStart);
assert.ok(phaseTwoStart >= 0 && phaseTwoEnd > phaseTwoStart, 'Отрисовка второй фазы босса существует');
const phaseTwoSource = source.slice(phaseTwoStart, phaseTwoEnd);
assert.doesNotMatch(phaseTwoSource, /сонное лицо|глаза|веки|мордочка|Чашка чая/, 'Во второй фазе нет лица и чашки');
assert.match(phaseTwoSource, /drawQuiltRosette/, 'Во второй фазе сохранён вышитый орнамент одеяла');
assert.match(phaseTwoSource, /rollJumpCueShown/, 'Во второй фазе сохранена подсказка к прыжку');
assert.match(phaseTwoSource, /ОПАСНАЯ ЗОНА/, 'Во второй фазе сохранена визуализация опасной зоны');

const worlds = data.levels;
assert.ok(!worlds[0].coins.some(([x,y]) => x === 2580 && y === 422), 'На диване в финале Гороховой нет монеты');
assert.ok(!worlds[1].coins.some(([x,y]) => x === 3360 && y === 422), 'За финальной дверью Обломовки нет монеты');
assert.equal(worlds.length, 3, 'Ожидаются три основных мира');
assert.equal(new Set(worlds.map(w => w.kind)).size, 3, 'У каждого мира свой тип окружения');
for (const world of worlds) {
  assert.ok(world.width > 0, world.name + ': задана ширина');
  assert.ok(Number.isFinite(world.goal) && world.goal > 0 && world.goal < world.width,
    world.name + ': финиш находится внутри границ уровня');
  for (const p of world.platforms) assert.ok(p.x >= 0 && p.w > 0 && p.x + p.w <= world.width, world.name + ': платформа в пределах мира');
  for (const [x,y] of world.coins) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= world.width && y >= 0 && y <= 540,
      world.name + ': монета находится в пределах игрового поля');
    assert.ok(x < world.goal - 36,
      world.name + ': монеты не размещаются внутри или за финальным выходом');
  }
  for (const task of (world.tasks || [])) {
    assert.ok(task.x < world.goal - 36,
      world.name + ': интерактивные объекты не размещаются внутри или за финальным выходом');
  }
  for (const h of world.hazards) {
    assert.ok(h.x >= 0 && h.w > 0 && h.x + h.w <= world.width, world.name + ': опасность в пределах мира');
    assert.ok(h.y >= 0 && h.h > 0 && h.y + h.h <= 540, world.name + ': опасность в пределах высоты сцены');
  }
  for (const [difficultyId, hazards] of Object.entries(world.hazardsByDifficulty)) {
    assert.ok(data.difficulties[difficultyId], world.name + ': опасности привязаны к существующей сложности');
    for (const h of hazards) {
      assert.ok(h.x >= 0 && h.w > 0 && h.x + h.w <= world.width,
        world.name + ': препятствие сложности ' + difficultyId + ' находится в пределах уровня');
      assert.ok(h.y >= 0 && h.h > 0 && h.y + h.h <= 540,
        world.name + ': препятствие сложности ' + difficultyId + ' находится в пределах сцены');
    }
  }
  for (const enemy of world.enemies) {
    assert.ok(Number.isFinite(enemy.x) && enemy.min >= 0 && enemy.min <= enemy.x &&
      enemy.x <= enemy.max && enemy.max <= world.width,
      world.name + ': патруль противника находится внутри уровня');
    assert.ok(Number.isFinite(enemy.speed) && enemy.speed >= 0,
      world.name + ': скорость противника задана неотрицательным числом');
  }
  assert.ok(world.enemies.length > 0, world.name + ': есть противники');
}
const roomFurnitureRenderer = source.match(/function drawRoomFurniture\(\)\s*\{[\s\S]*?\n  \}\n\n  function drawRoomSofa/);
assert.ok(roomFurnitureRenderer, 'Отрисовка мебели и ковров первой комнаты доступна для проверки');
assert.match(roomFurnitureRenderer[0], /for\s*\(const rx of \[960,1608\]\)/, 'В гостиной остаются два ковра, но ковёр у финального дивана удалён');
assert.doesNotMatch(roomFurnitureRenderer[0], /2520/, 'Декоративный ковёр не размещается у финального дивана');
const room = worlds[0];
assert.equal(room.width, 3270, 'Ширина Гороховой оставляет место для урока и не растягивает комнату чрезмерно');
assert.doesNotMatch(html,/F.{0,50}бытовое дело \(Выборгская сторона\)/, 'Контекстная клавиша F удалена из постоянной легенды управления');
assert.equal(room.goal, 3150, 'Диван находится на естественном расстоянии от последней вазы');
const lastVase=room.hazards.find(h=>h.x===2184);
assert.ok(lastVase&&room.goal-174-(lastVase.x+lastVase.w)===720,'Между последней вазой и краем дивана оставлено 720 px для обучения одеялу');
for(const difficulty of ['easy','medium','hard','oblomov']) assert.ok(room.hazardsByDifficulty[difficulty].some(h=>h.x===2184),'Последняя ваза присутствует на Гороховой на сложности '+difficulty);
assert.match(source,/const finalVaseOnSideboard=levelIndex===0&&raw\.x===2184;[\s\S]*?kind==='room'&&!finalVaseOnSideboard/, 'Последняя ваза не переносится с комода из-за проверки свободного места для осколков');
assert.ok(room.platforms.some(p => p.x === 2496 && p.y === 470 && p.w === 756), 'Площадка урока продлена до скорректированной границы комнаты');
assert.equal(room.blanketLesson.triggerX,2568,'Точка обучения начинается после последней ямы');
assert.equal(room.blanketLesson.fallbackSpawnX,2568,'Порог урока установлен после последней ямы');
const lessonPit=room.platforms.filter(p=>p.y===470).find(p=>p.x===1980);
const lessonGround=room.platforms.find(p=>p.y===470&&p.x===2496);
assert.ok(lessonPit&&lessonGround&&lessonGround.x-(lessonPit.x+lessonPit.w)===120,'За Обломовым оставлена яма шириной 120 px — гости могут провалиться');
assert.ok(room.blanketLesson.visitors.every(v=>v.x>room.blanketLesson.triggerX&&v.speed>0),'Гости появляются впереди Обломова и идут к нему, а затем продолжают путь к яме');
assert.equal(room.blanketLesson.visitors.length, 3, 'В обучении участвуют три гостя из первой части романа');
assert.deepEqual(room.blanketLesson.visitors.map(v => v.visitorName), ['Волков','Судьбинский','Тарантьев'], 'Гости соответствуют персонажам романа');
assert.deepEqual(room.blanketLesson.visitors.map(v=>v.visitorRole), ['volkov','sudbinsky','tarantyev'], 'Имена связаны с правильными силуэтами гостей');
assert.deepEqual(room.blanketLesson.visitors.map(v=>v.x),[2808,2880,2928],'Гости выходят у дивана, а не рядом с Обломовым');
assert.ok(room.blanketLesson.visitors[0].x-room.blanketLesson.fallbackSpawnX>=500,'При запасном запуске первый гость появляется не ближе 500 px перед Обломовым');
assert.equal(room.blanketLesson.visitors[2].x+48,room.goal-174,'Последний гость появляется непосредственно перед диваном');
assert.ok(room.blanketLesson.visitors.every(v=>v.speed>0),'У каждого гостя задана скорость движения к Обломову');
assert.match(source,/tutorialVisitor:true,falling:false,vy:0,fellIntoPit:false/, 'Гости создаются как отдельные учебные противники с физикой падения');
assert.match(source,/p\.x>=level\.blanketLesson\.triggerX&&p\.grounded/, 'Урок начинается после перепрыгивания ямы и приземления');
assert.match(source,/mode='blanketTutorial'[\s\S]*?showOverlay\('УРОК ОДЕЯЛА'/, 'Перед появлением гостей игра ставится на паузу и показывает инструкцию');
assert.doesNotMatch(source,/if\(!protectedStart\)visitor\.x=p\.x/, 'При запасном запуске гости не телепортируются вплотную к Обломову');
assert.match(source,/mode==='blanketTutorial'&&e\.code==='KeyE'[\s\S]*?mode='playing';hideOverlay\(\)/, 'Игра продолжается только после нажатия E');
assert.match(source,/if\(enemy\.tutorialVisitor\)\{if\(p\.blanketActive\)handleBlanketContact\(enemy,hitbox\)/, 'Гости не погибают от прыжка или наскока');
assert.match(source,/if\(!supported\)enemy\.falling=true[\s\S]*?enemy\.fellIntoPit=true/, 'Гости падают в яму при потере опоры');
assert.match(source,/function drawBlanketLessonPrompt\([\s\S]*?СНАЧАЛА НАКРОЙТЕСЬ ОДЕЯЛОМ[\s\S]*?Удерживайте E/, 'Во время урока видна постоянная инструкция укрыться одеялом');
assert.match(source,/blanketLesson:src\.blanketLesson\?\{\.\.\.src\.blanketLesson,started:false,completed:false/, 'Состояние урока сбрасывается при новом запуске главы');
assert.match(source,/if \(p\.blanketHits < 2\)/, 'Одеяло поглощает только два столкновения, третье срывает укрытие');
assert.match(source,/blanketUnlocked:levelIndex>0/, 'Одеяло доступно во втором и третьем мирах');
assert.match(source,/if \(!p\.blanketUnlocked\) \{[\s\S]*?return;/, 'До обучения способность заблокирована');
assert.match(source,/player\.blanketUnlocked=true/, 'Способность открывается при начале учебного эпизода');
assert.match(source,/ОДЕЯЛО НЕ ИЗУЧЕНО/, 'HUD показывает, что способность ещё не освоена');
assert.match(source,/ПАРАД ГОСТЕЙ: удерживайте E/, 'При входе в урок показывается краткая подсказка одеяла');
assert.match(source,/ОБУЧЕНИЕ: удерживайте E, чтобы накрыться одеялом/, 'Нижняя подсказка прямо объясняет требуемое действие');
assert.match(source,/e\.type==='visitor'[\s\S]*?e\.visitorRole==='tarantyev'[\s\S]*?e\.visitorRole==='volkov'[\s\S]*?e\.visitorRole==='sudbinsky'/, 'У трёх литературных гостей разные визуальные детали');

for (const item of room.furniture) {
  assert.ok(room.platforms.some(p => p.y === 470 && p.x <= item.x && p.x + p.w >= item.x + item.w), item.name + ': основание полностью над непрерывным полом');
}
const z = room.zakhar;
assert.ok(z.min < z.x && z.x < z.max, 'Захар начинает внутри патрульного диапазона');
assert.ok(z.max - z.min >= 144, 'Патруль Захара не короче 48 px');
assert.ok(room.platforms.some(p => p.y === 470 && p.x <= z.min && p.x + p.w >= z.max), 'Патруль Захара находится над полом');
assert.ok(Math.abs(z.x - room.enemies.find(e => e.type === 'dust').x) < 100, 'Захар рядом с первым облаком пыли');
// The painterly Oblomov sprite sheet is a local, transparent WebP asset.
const heroSprite = fs.readFileSync(new URL('../assets/images/oblomov-run-4f.webp', import.meta.url));
assert.equal(heroSprite.toString('ascii', 0, 4), 'RIFF', 'Спрайт Обломова имеет корректный контейнер WebP');
assert.equal(heroSprite.toString('ascii', 8, 12), 'WEBP', 'Спрайт Обломова действительно закодирован как WebP');
assert.ok(source.includes("oblomovRunImage.src = 'assets/images/oblomov-run-4f.webp'"), 'Игровой персонаж загружает иллюстрированный атлас из локальных ресурсов');
assert.ok(source.includes('frame*80,0,80,80'), 'Анимация Обломова использует четыре кадра спрайт-листа');
const headerSprite = fs.readFileSync(new URL('../assets/images/oblomov-header-sofa.webp', import.meta.url));
assert.equal(headerSprite.toString('ascii', 0, 4), 'RIFF', 'Иллюстрация шапки имеет корректный контейнер WebP');
assert.equal(headerSprite.toString('ascii', 8, 12), 'WEBP', 'Иллюстрация шапки действительно закодирована как WebP');
assert.ok(html.includes('assets/images/oblomov-header-sofa.webp'), 'В шапке подключена новая иллюстрация спящего Обломова');




assert.ok(source.includes('function requestZakharComplaint()'), 'Есть очередь жалоб Обломова на Захара');
assert.ok(source.includes('ROOM_ZAKHAR_COMPLAINTS'), 'Есть варианты реплик Обломова');
assert.ok(source.includes('requestZakharComplaint();'), 'Жалоба вызывается после игровых событий');
assert.ok(source.includes('hazard.complaintTriggered'), 'Одна опасность не вызывает повторные жалобы');
assert.ok(source.includes('enemy.complaintTriggered'), 'Один противник не вызывает повторные жалобы');

assert.ok(source.includes("level?.kind!=='room'||endingSleepState||!pendingRoomComplaint"), 'Жалобы заблокированы во время засыпания на диване');
assert.ok(source.includes("pendingRoomComplaint=false;characterSpeech=null;"), 'При переходе ко сну очередь и активная жалоба очищаются');


const garden = worlds[1];
const gardenFloor = garden.platforms.filter(p => p.y === 470).sort((a,b) => a.x-b.x);
const gardenGaps = gardenFloor.slice(0,-1).map((p,i) => gardenFloor[i+1].x-(p.x+p.w));
assert.ok(gardenGaps.some(gap => gap >= 500), 'В Обломовке есть большой овраг как главное испытание');
assert.ok(garden.platforms.some(p => p.x >= 1100 && p.x < 1400 && p.y < 422), 'У оврага есть верхний альтернативный маршрут');
assert.ok(garden.enemies.length <= 2, 'В Обломовке меньше противников, чем в городском мире');
assert.match(garden.intro, /овраг/i, 'Вступление объясняет главное испытание Обломовки');
assert.equal(garden.tasks.filter(task => task.type.startsWith('memory_') && task.type !== 'memory_cache').length, 3, 'В Обломовке есть три самостоятельных воспоминания');
assert.ok(garden.tasks.filter(task => task.type.startsWith('memory_') && task.type !== 'memory_cache').every(task => task.reward === 1),
  'Каждое воспоминание даёт одну монету');
assert.deepEqual(garden.tasks.find(task => task.id === 'memory_cache').requires, ['memory_apple','memory_basin','memory_home'], 'Семейный ларец открывается только после трёх воспоминаний');
assert.equal(garden.tasks.find(task => task.id === 'memory_cache').reward,5,'Семейный ларец даёт пять монет после выполнения условий');
const loftMemory = garden.tasks.find(task => task.id === 'memory_basin');
assert.equal(loftMemory.type, 'memory_dovecote', 'Вместо выдуманной каменной чаши используется описанный в романе сеновал и голубятня');
assert.equal(loftMemory.x, 840, 'Сеновал и голубятня расположены на приподнятой площадке рядом с началом усадьбы');
assert.equal(loftMemory.platformY, 362, 'Сеновал и голубятня стоят на поверхности своей приподнятой платформы');
assert.equal(loftMemory.title, 'Вспомнить сеновал и голубятню', 'Название воспоминания прямо называет объекты из «Сна Обломова»');
assert.equal(garden.tasks.find(task => task.id === 'memory_apple').platformY, 470, 'Яблоневый сад привязан к основной поверхности');
const homeMemory = garden.tasks.find(task => task.id === 'memory_home');
assert.equal(homeMemory.x, 2382, 'Родной дом расположен в центре дальней платформы');
assert.equal(homeMemory.platformY, 362, 'Родной дом привязан к высоте своей приподнятой платформы');
for (const memory of [garden.tasks.find(task => task.id === 'memory_apple'), loftMemory, homeMemory]) {
  assert.ok(garden.platforms.some(platform => platform.x <= memory.x && platform.x + platform.w >= memory.x && platform.y === memory.platformY),
    memory.id + ': интерактивное воспоминание стоит на своей платформе');
  assert.equal(memory.radius, 72, memory.id + ': радиус взаимодействия ограничен областью рядом с объектом');
}
assert.match(source,/function isTaskNearPlayer\(task,p\)[\s\S]*?horizontalDistance<\=\(task\.radius\|\|72\)[\s\S]*?verticalDistance<\=30/,
  'Единая проверка близости учитывает точную горизонтальную и вертикальную позицию героя');
assert.match(source,/const sx=task\.x-camera;/, 'Воспоминания рисуются в мировых координатах с полным смещением камеры, а не в параллаксе');
assert.match(source,/const near=isTaskNearPlayer\(task,player\);/, 'Подсказка F использует ту же зону близости, что и активация');
assert.match(source,/ЯБЛОНЕВЫЙ САД[\s\S]*?СЕНОВАЛ И ГОЛУБЯТНЯ[\s\S]*?РОДНОЙ ДОМ/, 'Три воспоминания получают понятные визуальные подписи');
assert.ok(source.includes('function updateGardenTasks(p)'), 'Воспоминания Обломовки имеют отдельную игровую логику');
assert.ok(source.includes('function taskRequirementsMet(task)'), 'Зависимые задания проверяют необходимые условия');

const city = worlds[2];
assert.equal(city.tasks.length, 3, 'В Выборгской стороне есть три бытовых дела');
const cityGate = city.tasks.find(task => task.id === 'gate');
assert.equal(cityGate.x, 1536, 'Калитка центрирована на участке дворового прохода');
assert.equal(cityGate.obstacleWidth, 88, 'Коллизия калитки совпадает с шириной видимой створки');
assert.equal(cityGate.obstacleHeight, 144, 'Коллизия калитки выше максимального прыжка героя');
assert.equal(new Set(city.tasks.map(task => task.id)).size, city.tasks.length, 'У бытовых дел уникальные идентификаторы');
assert.ok(city.tasks.every(task => task.x >= 0 && task.x <= city.width && task.radius > 0), 'Бытовые дела находятся в пределах уровня');
assert.ok(city.tasks.every(task => task.platformY === 470), 'Все три бытовых дела Выборгской стороны привязаны к уровню основного двора');
assert.ok(city.tasks.every(task => city.platforms.some(p => p.y === task.platformY && p.x <= task.x && p.x + p.w >= task.x)),
  'Каждое бытовое дело находится над реальным непрерывным участком пола');
assert.equal(city.tasks.find(task => task.id === 'woodpile').obstacleWidth, 84, 'Коллизия поленницы совпадает с видимой шириной');
assert.equal(city.tasks.find(task => task.id === 'woodpile').obstacleHeight, 144, 'Поленница перекрывает высоту прыжка с земли');
assert.equal(city.tasks.find(task => task.id === 'gate').obstacleHeight, 144, 'Закрытая калитка перекрывает высоту прыжка с земли');
const maxJumpHeight = 625 ** 2 / (2 * 1640);
for (const task of city.tasks.filter(task => task.blocking)) {
  const obstacleLeft = task.x - task.obstacleWidth / 2;
  const nearestHighPlatform = city.platforms.filter(p => p.x < task.x && p.x + p.w > obstacleLeft - 24)
    .reduce((highest, p) => Math.min(highest, p.y), 470);
  const minimumFeetY = nearestHighPlatform - maxJumpHeight;
  const obstacleTop = 470 - task.obstacleHeight;
  assert.ok(minimumFeetY > obstacleTop + 10, task.id + ': препятствие нельзя перепрыгнуть с ближайшей платформы');
}
assert.equal(city.tasks.find(task => task.id === 'gate').obstacleWidth, 88, 'Коллизия калитки совпадает с шириной створки');
assert.equal(city.tasks.find(task => task.id === 'gate').obstacleHeight, 144, 'Коллизия калитки совпадает с высокой закрытой створкой');
const cowTask = city.tasks.find(task => task.type === 'cow');
assert.ok(cowTask, 'Третье дело связано с Акулиной и коровой из романа');
assert.equal(cowTask.blocking, false, 'Корова не перекрывает маршрут');
assert.equal(cowTask.x, 2184, 'Коровье место находится на свободном участке двора');
assert.ok(!city.platforms.some(p => p.y < cowTask.platformY && p.x < cowTask.x + 48 && p.x + p.w > cowTask.x - 48), 'Над коровой нет приподнятой платформы, мешающей подойти к заданию');
assert.ok(!('obstacleHeight' in cowTask) && !('obstacleWidth' in cowTask), 'У коровы нет искусственной коллизии препятствия');
assert.match(source,/task\.type==='cow'[\s\S]*?Акулина доит корову во дворе Пшеницыной/, 'Для нового задания нарисована корова');
assert.ok(!source.includes("task.type==='laundry'"), 'Старый рендер бельевой корзины удалён');
assert.match(source,/else if\(isTaskNearPlayer\(task,player\)\)/, 'Подсказка F для городских заданий использует ту же проверку близости, что и активация');
const cityTaskRendererStart = source.indexOf('// Дом, двор и хозяйственная зона Выборгской стороны');
const cityTaskRendererEnd = source.indexOf('// Передняя полоса оставлена только для сада и мостовой', cityTaskRendererStart);
const cityTaskRenderer = source.slice(cityTaskRendererStart, cityTaskRendererEnd);
assert.match(cityTaskRenderer,/const sx=task\.x-camera;/, 'Городские задания рисуются с полным смещением камеры в мировых координатах');
assert.ok(!cityTaskRenderer.includes('task.x-offset'), 'Городские задания не используют параллаксное смещение дальнего фона');

assert.ok(city.tasks.every(task => city.platforms.some(p => p.y === 470 && task.x >= p.x+24 && task.x <= p.x+p.w-24)), 'Все бытовые дела доступны на непрерывных участках пола');
assert.match(city.intro, /нажмите F/i, 'Вступление объясняет управление бытовыми делами');
assert.ok(city.tasks.filter(task => task.blocking).every(task => task.obstacleWidth >= 64 && task.obstacleHeight >= 44), 'Блокирующие дела создают физические преграды');
assert.equal(city.tasks.filter(task => task.blocking).length, 2, 'Дело у коровы не блокирует маршрут');
assert.ok(city.tasks.every(task => task.reward === 1), 'Каждое бытовое дело даёт одну бонусную монету');
assert.ok(source.includes('task.done||!task.blocking'), 'Выполненная задача освобождает проход');
assert.ok(source.includes('function updateCityTasks(p)'), 'Есть логика выполнения бытовых дел');
assert.ok(source.includes("keys.has('KeyF')"), 'Бытовые дела активируются отдельной клавишей');
assert.ok(source.includes("Воспоминания: '+found+'/3"), 'HUD показывает прогресс трёх воспоминаний Обломовки');
assert.ok(source.includes("СЕМЕЙНЫЙ ЛАРЕЦ ОТКРЫТ"), 'HUD сообщает об открытии семейного ларца');
assert.ok(source.includes("Хозяйственные дела: '+done+'/3"), 'HUD показывает прогресс хозяйственных дел Выборгской стороны');
assert.ok(source.includes("tasks:(src.tasks||[]).map(task=>({...task,done:false}))"), 'Состояние бытовых дел инициализируется для новой главы');
assert.ok(source.includes("'KeyE','KeyF','KeyP'"), 'Клавиша F учитывается глобальным обработчиком');

// The first-world ending is triggered at the geometric midpoint of the sofa.
// The player's center reaches the seat center; the sleep animation uses that same point.
assert.match(source,/const sofaCenterX=level\.goal-82;[\s\S]*?if\(levelIndex===0 && p\.x\+p\.w\/2>=sofaCenterX\)[\s\S]*?p\.x=sofaCenterX-p\.w\/2;/,
  'Обломов начинает укладываться, когда центр героя достигает середины дивана');
assert.match(source,/const x=level\.goal-174-camera,y=FLOOR-58;/,
  'Геометрия дивана используется как основа для расчёта его середины');
assert.match(source,/const p=player,cx=level\.goal-82,cy=FLOOR-48,t=endingSleepState\.time;/,
  'Анимация укладывания центрирована на середине дивана');

// Opening lines in chapters 2 and 3 use the same character speech bubble as chapter 1.
assert.ok(source.includes("showCharacterSpeech('player',levelIndex===1"), 'Вступления Обломовки и Выборгской стороны оформляются речевым облачком Обломова');
assert.ok(!source.includes('showStoryDialogue(levelIndex===1'), 'Вступления глав 2 и 3 больше не используют отдельную верхнюю плашку');
assert.ok(source.includes("showCharacterSpeech('player','Гороховая… Опять полдня прошло. Но, кажется, часы ещё можно догнать.',4.8)"), 'Восстановлена полная реплика Гороховой');
assert.ok(source.includes("'Обломовка! Здесь прошло моё детство. Каждая дорожка хранит знакомые воспоминания.'"), 'Утверждённая вступительная реплика Обломовки сохранена дословно');
assert.ok(source.includes("'Невский гудит, все спешат по делам. А где же место простой человеческой жизни?'"), 'Восстановлена первоначальная реплика третьего мира');
assert.ok(source.includes(" : 'Невский гудит, все спешат по делам. А где же место простой человеческой жизни?',4.8);"), 'Вступления следующих миров используют общий тайминг речевого облачка');
assert.ok(source.includes('function drawCharacterSpeech(){'), 'Все реплики персонажей проходят через единый визуальный рендерер');


// Safe-ground respawn behaves as a rolling checkpoint: the last safe position is remembered,
// searched backwards when the player is hurt, and used for the actual respawn.
assert.match(source,/if\(p\.grounded && isSafeRespawnX\(p\.x\)\) p\.safeX=p\.x;/,
  'Последняя безопасная точка обновляется только на земле вне опасностей');
assert.match(source,/function findSafeRespawnX\(\)[\s\S]*?Number\.isFinite\(player\.safeX\) \? player\.safeX/,
  'Поиск точки возрождения использует последнюю безопасную позицию');
assert.match(source,/const respawnX = findSafeRespawnX\(\)[\s\S]*?player\.safeX=respawnX[\s\S]*?saveProgress\(\)/,
  'После потери жизни герой возвращается к безопасной точке и прогресс сохраняется');

// Household task completion must survive save/resume and must not award duplicate coins.
assert.ok(source.includes('completedTasks: (level?.tasks || []).filter(task => task.done).map(task => task.id)'), 'Выполненные бытовые дела записываются в сохранение');
assert.ok(source.includes('new Set(Array.isArray(saved.completedTasks) ? saved.completedTasks : [])'), 'Старые сохранения безопасно читаются без списка бытовых дел');
assert.ok(source.includes('task.done = completedTasks.has(task.id)'), 'Выполненные бытовые дела восстанавливаются при продолжении');

// Approximate platform reachability audit using the actual player launch speed,
// gravity and run speed. This is a geometry guard, not a substitute for playtesting.
const launchVelocity = 625;
const gravity = 1640;
const maxHorizontalSpeed = 355;
const grid = 12;
function descendingTime(fromY, toY) {
  const discriminant = launchVelocity ** 2 + 2 * gravity * (toY - fromY);
  if (discriminant < 0) return null;
  return (launchVelocity + Math.sqrt(discriminant)) / gravity;
}
function hasGeometricRoute(world, settings) {
  const platforms = world.platforms.map((platform, id) => ({...platform, id}));
  const floors = platforms.filter(platform => platform.y === 470).sort((a,b) => a.x-b.x);
  for (let i=0; i<floors.length-1; i++) {
    const left = floors[i], right = floors[i+1], adjust = settings.gapDelta/2;
    left.w = Math.max(grid, Math.round((left.w-adjust)/grid)*grid);
    right.x = Math.round((right.x+adjust)/grid)*grid;
  }
  const edges = new Map(platforms.map(platform => [platform.id, []]));
  for (const from of platforms) for (const to of platforms) {
    if (from.id === to.id) continue;
    const time = descendingTime(from.y, to.y);
    if (time === null) continue;
    const gap = to.x >= from.x+from.w ? to.x-(from.x+from.w)
      : from.x >= to.x+to.w ? from.x-(to.x+to.w) : 0;
    if (gap <= maxHorizontalSpeed*time) edges.get(from.id).push(to.id);
  }
  const start = floors.find(platform => platform.x <= 60 && platform.x+platform.w >= 60);
  const goal = floors.find(platform => platform.x <= world.goal && platform.x+platform.w >= world.goal);
  if (!start || !goal) return false;
  const visited = new Set([start.id]), queue = [start.id];
  for (let i=0; i<queue.length; i++) {
    for (const next of edges.get(queue[i])) if (!visited.has(next)) {
      visited.add(next); queue.push(next);
    }
  }
  return visited.has(goal.id);
}
for (const [difficulty, settings] of Object.entries(data.difficulties)) {
  for (const world of worlds) {
    assert.ok(hasGeometricRoute(world, settings), world.name + ': геометрический маршрут достижим на сложности ' + difficulty);
  }
}

console.log('Level integrity: all checks passed');

assert.match(source,/roundRect\(ctx,-27,436,54,34/, 'Ларец опущен до поверхности пола');
assert.match(source,/mode==='blanketTutorial'&&e\.code==='KeyE'/, 'Обучение возобновляется клавишей E');

assert.match(source,/if\(endingSleepState\.time>=endingSleepState\.duration\)[\s\S]*?mode='transition'[\s\S]*?showOverlay\('Глава пройдена'/, 'После финальной сцены Гороховой открывается экран «Глава пройдена»');

assert.match(source,/const visitorLabel=String\(e\.visitorName\|\|'ГОСТЬ'\)\.toUpperCase\(\)[\s\S]*?roundRect\(ctx,-visitorLabelWidth\/2,visitorLabelY-12,visitorLabelWidth,12/, 'Имена гостей показаны на отдельных читаемых табличках');
