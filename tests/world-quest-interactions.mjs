import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function openWorld(page,levelIndex){
  await page.addInitScript(({levelIndex})=>localStorage.setItem('oblomov_platformer_save_v1',JSON.stringify({
    levelIndex,totalCoins:0,levelCoins:0,enemyStomps:0,elapsed:0,lives:4,difficultyId:'medium',completedTasks:[]
  })),{levelIndex});
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
  await page.locator('#mainAction').click();await page.waitForTimeout(300);
  assert.ok(await page.locator('#overlay').evaluate(el=>el.classList.contains('hidden')));
}
try{
  const garden=await browser.newPage({viewport:{width:1280,height:900}});
  await openWorld(garden,1);
  await garden.keyboard.down('ArrowRight');await garden.waitForTimeout(550);
  await garden.keyboard.up('ArrowRight');await garden.keyboard.down('f');await garden.waitForTimeout(120);await garden.keyboard.up('f');await garden.waitForTimeout(180);
  const gardenSave=await garden.evaluate(()=>JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
  assert.ok(gardenSave.completedTasks.includes('memory_apple'),'F сохраняет найденное воспоминание Обломовки');
  assert.equal(gardenSave.totalCoins,1,'Воспоминание даёт одну монету');
  await garden.keyboard.down('f');await garden.waitForTimeout(120);await garden.keyboard.up('f');await garden.waitForTimeout(120);
  const gardenRepeat=await garden.evaluate(()=>JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
  assert.equal(gardenRepeat.totalCoins,1,'Повторное взаимодействие не начисляет монету за то же воспоминание');
  await garden.close();

  const city=await browser.newPage({viewport:{width:1280,height:900}});
  await openWorld(city,2);
  await city.keyboard.down('ArrowRight');await city.waitForTimeout(550);
  await city.keyboard.up('ArrowRight');await city.keyboard.down('f');await city.waitForTimeout(120);await city.keyboard.up('f');await city.waitForTimeout(180);
  const citySave=await city.evaluate(()=>JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
  assert.ok(citySave.completedTasks.includes('woodpile'),'F выполняет первое хозяйственное дело Выборгской стороны');
  assert.equal(citySave.totalCoins,1,'Хозяйственное дело даёт одну монету');
  await city.keyboard.down('f');await city.waitForTimeout(120);await city.keyboard.up('f');await city.waitForTimeout(120);
  const cityRepeat=await city.evaluate(()=>JSON.parse(localStorage.getItem('oblomov_platformer_save_v1')));
  assert.equal(cityRepeat.totalCoins,1,'Повторное взаимодействие не начисляет монету за то же бытовое дело');
  await city.close();
  console.log('World quest interactions: garden memory and city obstruction passed');
}finally{await browser.close();}
