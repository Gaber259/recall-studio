import test from "node:test";
import assert from "node:assert/strict";
import { learningStats } from "../src/utils/learningStats.js";
import { createBundledCards } from "../src/data/bundledDecks.js";
import { buildQueue, getDeckScopeTree, makeCategoryScope, getMasteryPercentage } from "../src/utils/queueManager.js";

test("first mastery uses spaced recalls, resets on Again, and excludes sentence reviews and repeat mastery", () => {
  const cards = [{ id:"a", typingKind:"word" }, { id:"b", typingKind:"sentence" }];
  const now = new Date(2026, 2, 18);
  const logs = [3,3,1,3,3,3,1,3,3,3].map((rating,i) => ({
    cardId:"a", rating, reviewedAt:new Date(2026,1,22+i), countedRecall:rating===3,
  }));
  const history = [...logs, ...logs.map(log=>({...log,cardId:"b"}))];
  const weekly = learningStats(cards,history,"week",now);
  assert.equal(weekly.average,1/3);
  assert.equal(weekly.days,10);
  assert.deepEqual(weekly.ratings,[4,0,16,0]);
  assert.equal(learningStats(cards,history,"month",now).buckets.at(-2).words,1);
  assert.equal(learningStats(cards,history,"month",now).average,null);
  assert.equal(learningStats(cards,history,"week",new Date(2026,4,1)).average,0);
});

test("empty Favorites are 0%; explicit sentence study works without unlocking mixed study", () => {
  const cards = createBundledCards();
  assert.equal(getDeckScopeTree(cards).favorites.progress.percent,0);
  assert.equal(getMasteryPercentage(cards,"Favorites"),0);
  const scope = makeCategoryScope("Goethe A2 Vocabulary","Communication Sentences");
  const direct = buildQueue(cards,scope);
  assert(direct.length > 0);
  assert(!buildQueue(cards).some(id=>direct.includes(id)));
  assert.equal(buildQueue(cards,scope,new Date(),{studyMode:"oral"}).length,0);
});
