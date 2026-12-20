import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createBundledCards, mergeBundledCards } from '../src/data/bundledDecks.js';
import fs from 'node:fs/promises';
const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const cards=createBundledCards();
assert.equal(cards.length,858);
assert.deepEqual([...new Set(cards.map(c=>c.deckName))],['Goethe A2 Vocabulary']);
const saved=structuredClone(cards); saved[0].favorite=true; saved[0].reviewCount=7;
saved.push({...saved[0],id:'preloaded-german-practice-retired',deckName:'Goethe A2 Vocabulary'});
const merged=mergeBundledCards(cards,saved);
assert.equal(merged.length,858); assert.equal(merged[0].reviewCount,7);assert.equal(merged[0].favorite,true);
const browser=await chromium.launch({channel:process.platform === 'win32' ? 'msedge' : undefined,headless:true});
await fs.mkdir('artifacts/simplified',{recursive:true});
try {
for(const [width,height] of [[1440,900],[1024,768],[390,844],[320,568],[844,390]]) {
 const context=await browser.newContext({viewport:{width,height}});
 await context.route('**/.netlify/functions/auth-user',r=>r.fulfill({json:{user:null}}));
 const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.TEST_APP_URL||'http://127.0.0.1:5173/');
 await page.getByRole('dialog',{name:'Welcome to Recall Studio',exact:true}).waitFor();
 await page.screenshot({path:`artifacts/simplified/tour-${width}.png`});
 for(let i=0;i<6;i++) await page.getByRole('button',{name:'Next',exact:true}).click();
 await page.getByRole('button',{name:'Start studying',exact:true}).click();
 await page.reload();await page.locator('.flashcard').waitFor();
 assert.equal(await page.locator('.welcome-tour,.detail-section').count(),0);
 const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('recall-studio-state-v1')));
 assert.equal(state.cards.length,858);
 await page.waitForTimeout(600);
 assert(await page.locator('.controls').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:`artifacts/simplified/study-${width}.png`});
 assert.equal(await page.locator('.left-rail').isVisible(),width>860);
 if(width>860){
   await page.getByTitle('Expand Goethe A2 Vocabulary',{exact:true}).click();
   await page.locator('.left-rail .category-branch button').first().click();
   await page.locator('.left-rail .category-branch button.selected').waitFor();
   assert(await page.locator('.simple-stats').isVisible());
 }
 await page.getByRole('button',{name:'Open settings',exact:true}).click();
 const settings=page.locator('.settings-modal');
 assert.equal(await settings.getByTitle('Goethe A2 Vocabulary',{exact:true}).count(),1);
 assert.equal(await settings.locator('.mastery-ring').count(),0);
 await settings.getByRole('button',{name:'Replay tutorial',exact:true}).click();
 await page.getByRole('button',{name:'Skip tutorial',exact:true}).click();
 await page.locator('.flashcard-front h2').click();
 await page.locator('.flashcard-front .example-toggle[aria-expanded="true"]').waitFor();
 await page.locator('.flashcard-front h2').click();
 await page.locator('[aria-label="Answer side"]').waitFor();
 await page.keyboard.press('3');
 await page.locator('.controls button:enabled').filter({hasText:'Undo'}).click();
 await page.getByRole('button',{name:'Typed',exact:true}).click();
 const input=page.locator('.typing-answer-area textarea');
 await input.waitFor();
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 await input.fill('Test');
 await input.press('Enter');
 await page.locator('.typing-comparison-row').waitFor();
 assert.equal(await page.locator('.review-buttons button:enabled').count(),4);
 assert.deepEqual(errors,[]);
 await context.close();console.log('Passed tutorial, single deck, simplified layout and replay',width,height);
}
}finally{await browser.close();}
