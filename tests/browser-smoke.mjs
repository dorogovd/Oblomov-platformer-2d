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
  await page.addInitScript(() => localStorage.setItem('oblomov_platformer_leaderboard_v1',JSON.stringify([
    {name:'Игрок с меньшим счётом',score:1200,coins:2,timeSeconds:180,difficulty:'easy'},
    {name:'Лучший игрок',score:2400,coins:8,timeSeconds:150,difficulty:'medium'}
  ])));
  await page.goto('http://127.0.0.1:4173/', {waitUntil:'networkidle'});
  await page.locator('#game').waitFor();
  const canvas = await page.locator('#game').evaluate(el => ({width:el.width,height:el.height}));
  assert.deepEqual(canvas,{width:960,height:540},'Игровое поле имеет ожидаемое разрешение 16:9');
  assert.ok(await page.locator('#mainAction').isVisible(),'Главное меню и кнопка старта доступны');
  assert.ok((await page.locator('#modal').innerText()).includes('Обломов'),'Главное меню содержит название игры');
  await page.locator('#secondaryActionOne').click();
  await page.locator('#leaderboardBody tr').first().waitFor();
  assert.ok((await page.locator('#leaderboardBody tr').first().innerText()).includes('Лучший игрок'),
    'Таблица рекордов показывает записи в порядке убывания очков');
  await page.locator('#mainAction').click();
  await page.waitForTimeout(80);

  await page.locator('#difficultySelect').selectOption('easy');
  assert.ok((await page.locator('#difficultyDescription').innerText()).includes('5 жизней'),
    'Выбор сложности обновляет её описание');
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
  const pausedSave = await page.evaluate(() => JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
  assert.equal(pausedSave.difficultyId,'easy','Пауза сохраняет выбранную сложность');
  assert.equal(pausedSave.levelIndex,0,'Пауза сохраняет текущую главу');
  await page.reload({waitUntil:'networkidle'});
  assert.ok((await page.locator('#modalTitle').innerText()).includes('С возвращением'),
    'После перезагрузки показывается меню продолжения сохранённой игры');
  assert.equal(await page.locator('#difficultySelect').inputValue(),'easy',
    'Сохранённая сложность восстанавливается в меню');
  assert.equal((await page.locator('#mainAction').innerText()).toLocaleLowerCase('ru-RU'),'продолжить игру',
    'Главное действие предлагает продолжить сохранение');
  await page.locator('#mainAction').click();
  await page.waitForTimeout(180);
  assert.ok(await page.locator('#overlay').evaluate(el => el.classList.contains('hidden')),
    'Продолжение загружает сохранённую игровую сцену');

  await page.locator('#musicToggle').click();
  await page.locator('#effectsToggle').click();
  assert.equal(await page.locator('#musicToggle').getAttribute('aria-pressed'),'false',
    'Переключатель музыки отражает выключенное состояние');
  assert.equal(await page.locator('#effectsToggle').getAttribute('aria-pressed'),'false',
    'Переключатель эффектов отражает выключенное состояние');
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await page.locator('#musicToggle').getAttribute('aria-pressed'),'false',
    'Настройка музыки сохраняется после перезагрузки');
  assert.equal(await page.locator('#effectsToggle').getAttribute('aria-pressed'),'false',
    'Настройка эффектов сохраняется после перезагрузки');
  await page.locator('#musicToggle').click();
  await page.locator('#effectsToggle').click();
  assert.equal(await page.locator('#musicToggle').getAttribute('aria-pressed'),'true',
    'Музыку можно снова включить после восстановления настроек');
  assert.equal(await page.locator('#effectsToggle').getAttribute('aria-pressed'),'true',
    'Звуковые эффекты можно снова включить после восстановления настроек');

  for (const viewport of [{width:320,height:568},{width:390,height:844},{width:680,height:900},{width:768,height:1024}]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(60);
    const layout = await page.evaluate(() => ({
      viewport:window.innerWidth,
      documentWidth:document.documentElement.scrollWidth,
      bodyWidth:document.body.scrollWidth,
      touchVisible:getComputedStyle(document.querySelector('.touch-controls')).display !== 'none',
      pauseVisible:getComputedStyle(document.querySelector('#touchPause')).display !== 'none',
      touchBounds:Array.from(document.querySelectorAll('.touch-btn')).map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right};}),
      pauseBounds:(()=>{const r=document.querySelector('#touchPause').getBoundingClientRect();return {left:r.left,right:r.right};})()
    }));
    assert.ok(layout.documentWidth <= viewport.width + 1 && layout.bodyWidth <= viewport.width + 1,
      'Интерфейс не создаёт горизонтальную прокрутку при ширине ' + viewport.width + 'px');
    assert.equal(layout.touchVisible,viewport.width <= 680,
      'Сенсорная панель корректно переключается при ширине ' + viewport.width + 'px');
    assert.equal(layout.pauseVisible,viewport.width <= 680,
      'Кнопка паузы корректно переключается при ширине ' + viewport.width + 'px');
    if (layout.touchVisible) {
      assert.ok(layout.touchBounds.every(bounds=>bounds.left >= -1 && bounds.right <= viewport.width + 1),
        'Все сенсорные кнопки остаются внутри экрана при ширине ' + viewport.width + 'px');
      assert.ok(layout.pauseBounds.left >= -1 && layout.pauseBounds.right <= viewport.width + 1,
        'Кнопка паузы остаётся внутри экрана при ширине ' + viewport.width + 'px');
    }
  }
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.touch-controls').isVisible(),'Сенсорное управление доступно на мобильной ширине');
  assert.ok(await page.locator('#touchPause').isVisible(),'На мобильной ширине доступна отдельная кнопка паузы');
  await page.locator('#touchPause').click();
  await page.waitForTimeout(100);
  assert.ok(!(await page.locator('#overlay').evaluate(el=>el.classList.contains('hidden'))),
    'Сенсорная кнопка паузы открывает меню передышки');
  assert.ok((await page.locator('#mainAction').innerText()).toLocaleLowerCase('ru-RU').includes('продолжить'),
    'Меню передышки предлагает продолжить игру');
  await page.locator('#mainAction').click();
  await page.waitForTimeout(100);
  assert.ok(await page.locator('#overlay').evaluate(el=>el.classList.contains('hidden')),
    'Кнопка «Продолжить» возвращает в игру после сенсорной паузы');
  const touchRight = page.locator('.touch-btn[data-key="ArrowRight"]');
  const touchBounds = await touchRight.boundingBox();
  await page.mouse.move(touchBounds.x + touchBounds.width / 2,touchBounds.y + touchBounds.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(100);
  assert.ok(await touchRight.evaluate(el => el.classList.contains('active')),
    'Сенсорная кнопка движения удерживается при нажатии');
  await page.mouse.up();
  assert.ok(!(await touchRight.evaluate(el => el.classList.contains('active'))),
    'Сенсорная кнопка движения отпускается после pointerup');
  await page.screenshot({path:'/tmp/oblomov-browser-smoke.png',fullPage:true});

  assert.deepEqual(pageErrors,[],'В браузере нет необработанных JavaScript-ошибок');
  await page.close();

  // Malformed saves must fall back to a clean new game instead of breaking startup.
  const corruptSavePage = await browser.newPage({viewport:{width:1280,height:900}});
  const recoveryErrors = [];
  corruptSavePage.on('pageerror',error=>recoveryErrors.push(error.message));
  await corruptSavePage.addInitScript(()=>localStorage.setItem('oblomov_platformer_save_v1','{broken json'));
  await corruptSavePage.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
  assert.ok((await corruptSavePage.locator('#modalTitle').innerText()).includes('Пора просыпаться'),
    'Повреждённое сохранение не мешает открыть новое прохождение');
  await corruptSavePage.locator('#mainAction').click();
  await corruptSavePage.waitForTimeout(220);
  assert.equal(await corruptSavePage.evaluate(()=>localStorage.getItem('oblomov_platformer_save_v1')),null,
    'Начало новой игры очищает повреждённое сохранение');
  assert.deepEqual(recoveryErrors,[],'Повреждённое сохранение не вызывает JavaScript-ошибок');
  await corruptSavePage.close();

  // Unknown difficulty identifiers in older or edited saves safely fall back to Medium.
  const legacySavePage = await browser.newPage({viewport:{width:1280,height:900}});
  const legacyErrors = [];
  legacySavePage.on('pageerror',error=>legacyErrors.push(error.message));
  await legacySavePage.addInitScript(()=>localStorage.setItem('oblomov_platformer_save_v1',JSON.stringify({
    levelIndex:1,totalCoins:4,levelCoins:1,enemyStomps:0,elapsed:90,lives:3,difficultyId:'nightmare'
  })));
  await legacySavePage.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
  assert.equal(await legacySavePage.locator('#difficultySelect').inputValue(),'medium',
    'Неизвестная сложность в сохранении заменяется нормальной');
  await legacySavePage.locator('#mainAction').click();
  await legacySavePage.waitForTimeout(220);
  assert.ok(await legacySavePage.locator('#overlay').evaluate(el=>el.classList.contains('hidden')),
    'Старое сохранение без completedTasks успешно продолжает игру');
  assert.deepEqual(legacyErrors,[],'Совместимое старое сохранение не вызывает JavaScript-ошибок');
  await legacySavePage.close();

  console.log('Browser smoke: menu, save/resume, audio, leaderboard, mobile controls and save recovery passed');
} finally {
  await browser.close();
}
