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
