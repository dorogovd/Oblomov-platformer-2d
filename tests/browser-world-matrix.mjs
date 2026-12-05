import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const difficulties = ['easy', 'medium', 'hard', 'oblomov'];
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
const errors = [];

try {
  for (let levelIndex = 0; levelIndex < 3; levelIndex++) {
    for (const difficultyId of difficulties) {
      const page = await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));

      await page.addInitScript(({levelIndex, difficultyId}) => {
        localStorage.setItem('oblomov_platformer_save_v1', JSON.stringify({
          levelIndex,
          totalCoins:0,
          levelCoins:0,
          enemyStomps:0,
          elapsed:0,
          lives:4,
          difficultyId,
          completedTasks:[]
        }));
      }, {levelIndex, difficultyId});

      try {
        await page.goto('http://127.0.0.1:4173/', {waitUntil:'networkidle'});
        assert.ok(await page.locator('#mainAction').isVisible(),
          'Меню доступно: мир ' + (levelIndex + 1) + ', сложность ' + difficultyId);

        await page.locator('#mainAction').click();
        await page.waitForTimeout(260);
        const overlayHidden = await page.locator('#overlay').evaluate(el => el.classList.contains('hidden'));
        assert.ok(overlayHidden,
          'Сохранённая глава открывается: мир ' + (levelIndex + 1) + ', сложность ' + difficultyId);

        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
        assert.equal(saved.levelIndex, levelIndex, 'Загружен правильный индекс мира');
        assert.equal(saved.difficultyId, difficultyId, 'Загружена выбранная сложность');

        const centerPixel = await page.locator('#game').evaluate(canvas => {
          const pixel = canvas.getContext('2d').getImageData(480, 270, 1, 1).data;
          return Array.from(pixel);
        });
        assert.equal(centerPixel[3], 255,
          'Canvas отрисовал сцену: мир ' + (levelIndex + 1) + ', сложность ' + difficultyId);

        // Exercise the real keyboard event path in every world and difficulty.
        await page.keyboard.down('Shift');
        await page.keyboard.down('ArrowRight');
        await page.waitForTimeout(180);
        await page.keyboard.up('ArrowRight');
        await page.keyboard.up('Shift');
        await page.keyboard.press('Space');
        await page.waitForTimeout(180);

        assert.deepEqual(pageErrors, [],
          'Нет необработанных ошибок: мир ' + (levelIndex + 1) + ', сложность ' + difficultyId);
        console.log('Runtime scene passed: world=' + (levelIndex + 1) + ', difficulty=' + difficultyId);
      } catch (error) {
        errors.push('world=' + (levelIndex + 1) + ', difficulty=' + difficultyId + ': ' + error.message);
      } finally {
        await page.close();
      }
    }
  }

  assert.deepEqual(errors, [], 'Все 12 комбинаций мира и сложности должны открываться и принимать управление');
  console.log('Browser world matrix: all 12 combinations passed');
} finally {
  await browser.close();
}
