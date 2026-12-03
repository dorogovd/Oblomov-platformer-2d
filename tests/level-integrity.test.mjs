import assert from 'node:assert/strict';
import fs from 'node:fs';
const data = JSON.parse(fs.readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8'));
const worlds = data.levels;
assert.equal(worlds.length, 3, 'Ожидаются три основных мира');
assert.equal(new Set(worlds.map(w => w.kind)).size, 3, 'У каждого мира свой тип окружения');
for (const world of worlds) {
  assert.ok(world.width > 0, world.name + ': задана ширина');
  for (const p of world.platforms) assert.ok(p.x >= 0 && p.w > 0 && p.x + p.w <= world.width, world.name + ': платформа в пределах мира');
  for (const h of world.hazards) assert.ok(h.x >= 0 && h.w > 0 && h.x + h.w <= world.width, world.name + ': опасность в пределах мира');
  assert.ok(world.enemies.length > 0, world.name + ': есть противники');
}
const room = worlds[0];
for (const item of room.furniture) {
  assert.ok(room.platforms.some(p => p.y === 470 && p.x <= item.x && p.x + p.w >= item.x + item.w), item.name + ': основание полностью над непрерывным полом');
}
const z = room.zakhar;
assert.ok(z.min < z.x && z.x < z.max, 'Захар начинает внутри патрульного диапазона');
assert.ok(z.max - z.min >= 144, 'Патруль Захара не короче 48 px');
assert.ok(room.platforms.some(p => p.y === 470 && p.x <= z.min && p.x + p.w >= z.max), 'Патруль Захара находится над полом');
assert.ok(Math.abs(z.x - room.enemies.find(e => e.type === 'dust').x) < 100, 'Захар рядом с первым облаком пыли');
console.log('Level integrity: all checks passed');

const source = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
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

const city = worlds[2];
assert.equal(city.tasks.length, 3, 'В Выборгской стороне есть три бытовых дела');
assert.equal(new Set(city.tasks.map(task => task.id)).size, city.tasks.length, 'У бытовых дел уникальные идентификаторы');
assert.ok(city.tasks.every(task => task.x >= 0 && task.x <= city.width && task.radius > 0), 'Бытовые дела находятся в пределах уровня');
assert.ok(city.tasks.every(task => city.platforms.some(p => p.y === 470 && task.x >= p.x+24 && task.x <= p.x+p.w-24)), 'Все бытовые дела доступны на непрерывных участках пола');
assert.match(city.intro, /нажмите F/i, 'Вступление объясняет управление бытовыми делами');
assert.ok(source.includes('function updateCityTasks(p)'), 'Есть логика выполнения бытовых дел');
assert.ok(source.includes("keys.has('KeyF')"), 'Бытовые дела активируются отдельной клавишей');
assert.ok(source.includes("tasks:(src.tasks||[]).map(task=>({...task,done:false}))"), 'Состояние бытовых дел инициализируется для новой главы');
assert.ok(source.includes("'KeyE','KeyF','KeyP'"), 'Клавиша F учитывается глобальным обработчиком');
