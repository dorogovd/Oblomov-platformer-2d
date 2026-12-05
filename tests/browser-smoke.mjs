import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
const page = await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});
const pageErrors = [];
const spriteResponses = [];
page.on('pageerror', error => pageErrors.push(error.message));
page.on('response', response => {
  if (new URL(response.url()).pathname.endsWith('/assets/images/oblomov-run-4f.webp')) {
    spriteResponses.push(response.status());
  }
});

try {
  await page.goto('http://127.0.0.1:4173/', {waitUntil:'networkidle'});
  await page.locator('#game').waitFor();
  const canvas = await page.locator('#game').evaluate(el => ({width:el.width,height:el.height}));
  assert.deepEqual(canvas,{width:960,height:540},'Игровое поле имеет ожидаемое разрешение 16:9');
  assert.ok(await page.locator('#mainAction').isVisible(),'Главное меню и кнопка старта доступны');
  assert.ok((await page.locator('#modal').innerText()).includes('Обломов'),'Главное меню содержит название игры');

  await page.locator('#mainAction').click();
  await page.waitForTimeout(2300);
  const overlayHidden = await page.locator('#overlay').evaluate(el => el.classList.contains('hidden'));
  assert.ok(overlayHidden,'После нажатия «Начать» игра переходит к первой сцене');
  assert.ok(spriteResponses.includes(200),'Браузер успешно загрузил локальный спрайт Обломова');

  // Pause and resume must preserve the live game session and return to the same scene.
  await page.keyboard.press('p');
  await page.waitForTimeout(120);
  assert.ok(await page.locator('#modalTitle').innerText().then(text => text.includes('Обломов задумался')),
    'Клавиша P открывает меню паузы');
  assert.ok(!(await page.locator('#overlay').evaluate(el => el.classList.contains('hidden'))),
    'Во время паузы игровое меню поверх сцены открыто');
  await page.keyboard.press('p');
  await page.waitForTimeout(120);
  assert.ok(await page.locator('#overlay').evaluate(el => el.classList.contains('hidden')),
    'Повторное нажатие P возвращает в текущую игровую сцену');

  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.touch-controls').isVisible(),'Сенсорное управление доступно на мобильной ширине');
  await page.screenshot({path:'/tmp/oblomov-browser-smoke.png',fullPage:true});

  assert.deepEqual(pageErrors,[],'В браузере нет необработанных JavaScript-ошибок');
  console.log('Browser smoke: menu, game start, hero sprite and mobile controls passed');
} finally {
  await browser.close();
}
