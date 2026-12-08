import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
const data = JSON.parse(fs.readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8'));

const chapterCoinTotals = data.levels.map(level =>
  level.coins.length + (level.tasks || []).reduce((sum, task) => sum + (Number(task.reward) || 0), 0)
);
assert.deepEqual(chapterCoinTotals, [21, 35, 30], 'Бюджет монет по главам должен оставаться предсказуемым');
assert.equal(chapterCoinTotals.reduce((sum, count) => sum + count, 0), 86, 'За прохождение доступно максимум 86 монет');

assert.equal(data.difficulties.easy.startingLives, 5);
assert.equal(data.difficulties.medium.startingLives, 4);
assert.equal(data.difficulties.hard.startingLives, 3);
assert.equal(data.difficulties.oblomov.startingLives, 3);
assert.equal(data.difficulties.easy.restoreLivesOnLevel, true);
assert.equal(data.difficulties.medium.restoreLivesOnLevel, true);
assert.equal(data.difficulties.hard.restoreLivesOnLevel, true);
assert.equal(data.difficulties.oblomov.restoreLivesOnLevel, false,
  'Только «Обломовщина» сохраняет потерянные жизни между главами');

assert.match(source, /const SHOP_PRICES = \{ extraLife: 24, restoreLife: 18, blanketCharge: 8 \}/,
  'Цены магазина должны быть централизованы');
assert.match(source, /bonusLives < 2/, 'Постоянное увеличение запаса жизней ограничено двумя покупками');
assert.match(source, /blanketCharges < 3/, 'Запас экстренных зарядов одеяла ограничен тремя');
assert.match(source, /pendingShop/, 'Состояние магазина сохраняется при продолжении игры');
assert.match(source, /openChapterShop\(chapterStory\)/, 'Магазин открывается при переходе между главами');
assert.match(source, /Экстренный заряд использован/, 'Купленный заряд снимает перезарядку одеяла');
assert.match(source, /getMaxLives\(\)/, 'Интерфейс и логика используют увеличенный максимум жизней');

console.log('Проверки экономики монет и магазина пройдены.');
