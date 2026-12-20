import assert from 'node:assert/strict';
import test from 'node:test';
import { createBundledCards, mergeBundledCards } from '../src/data/bundledDecks.js';
test('only Goethe A2 is bundled; retired decks disappear while retained reviews and personal imports survive',()=>{
 const base=createBundledCards();
 assert.equal(base.length,858);
 assert.deepEqual([...new Set(base.map(c=>c.deckName))],['Goethe A2 Vocabulary']);
 const saved=structuredClone(base);
 saved[0].favorite=true;saved[0].reviewCount=7;
 const personal={...saved[0],id:'personal-card',deckName:'My imported words'};
 saved.push(personal,{...saved[0],id:'preloaded-german-practice-old'},{...saved[0],id:'preloaded-lln-old'});
 const merged=mergeBundledCards(base,saved,[base[3].id]);
 assert.equal(merged.find(c=>c.id===base[0].id).reviewCount,7);
 assert.equal(merged.find(c=>c.id===base[0].id).favorite,true);
 assert(merged.some(c=>c.id===personal.id));
 assert(!merged.some(c=>c.id===base[3].id||c.id==='preloaded-german-practice-old'||c.id==='preloaded-lln-old'));
});
