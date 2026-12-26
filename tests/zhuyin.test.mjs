import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getSymbolsForLevel,
  buildListeningQuestion,
  createListeningRound,
  createToneRideRound,
  generateMathChallenge,
} from '../js/game.js';
import { ProgressStore, STORAGE_KEY, SCHEMA_VERSION } from '../js/storage.js';
import { ParticleSystem } from '../js/engine/particles.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(__dirname, '../data/zhuyin_db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

test('zhuyin_db.json contains all 37 unique symbols, 5 tones, and 3 tone families', () => {
  assert.equal(db.symbols.length, 37);
  assert.equal(db.tones.length, 5);
  assert.equal(db.tone_families.length, 3);

  const ids = new Set(db.symbols.map((s) => s.id));
  const chars = new Set(db.symbols.map((s) => s.symbol));
  assert.equal(ids.size, 37);
  assert.equal(chars.size, 37);

  for (const sym of db.symbols) {
    assert.ok(sym.tts_hint && sym.tts_hint.length > 0, `${sym.id} missing tts_hint`);
    assert.ok(sym.mouth_tip && sym.mouth_tip.length > 0, `${sym.id} missing mouth_tip`);
    assert.ok(Array.isArray(sym.words) && sym.words.length === 2, `${sym.id} must have 2 words`);
    for (const cId of sym.confusables) {
      assert.ok(ids.has(cId), `${sym.id} has invalid confusable ${cId}`);
    }
  }
});

test('Level filtering unlocks progressively more symbols', () => {
  const lv1 = getSymbolsForLevel(db.symbols, 1);
  const lv2 = getSymbolsForLevel(db.symbols, 2);
  const lv3 = getSymbolsForLevel(db.symbols, 3);

  assert.ok(lv1.length >= 10 && lv1.length < lv2.length);
  assert.ok(lv2.length < lv3.length);
  assert.equal(lv3.length, 37);
});

test('Listening Quiz Level 1 produces 3 options with cross-type distractors', () => {
  const bo = db.symbols.find((s) => s.id === 'zy_01'); // initial
  const q = buildListeningQuestion(db.symbols, 1, bo);

  assert.equal(q.options.length, 3);
  assert.ok(q.options.some((o) => o.id === bo.id));
  const distractors = q.options.filter((o) => o.id !== bo.id);
  assert.ok(distractors.every((d) => d.type !== bo.type), 'Level 1 distractors should prefer different types');
});

test('Listening Quiz Level 3 produces 4 options prioritizing confusables', () => {
  const zhi = db.symbols.find((s) => s.id === 'zy_15'); // ㄓ, confusables: ㄗ, ㄔ, ㄕ
  const q = buildListeningQuestion(db.symbols, 3, zhi);

  assert.equal(q.options.length, 4);
  const distractorIds = new Set(q.options.filter((o) => o.id !== zhi.id).map((o) => o.id));
  for (const cId of zhi.confusables) {
    assert.ok(distractorIds.has(cId), `Expected confusable ${cId} in Level 3 options for ㄓ`);
  }
});

test('createListeningRound and createToneRideRound generate 5 valid questions', () => {
  const quizRound = createListeningRound(db.symbols, 2, 5);
  assert.equal(quizRound.length, 5);
  for (const q of quizRound) {
    assert.equal(q.options.length, 4);
  }

  const toneRound = createToneRideRound(db.tones, db.tone_families, 5);
  assert.equal(toneRound.length, 5);
  const uniqueTones = new Set(toneRound.map((q) => q.targetTone.id));
  assert.equal(uniqueTones.size, 5, '5-question Tone Ride round should cover all 5 distinct tones');
});

test('ProgressStore tracks stars (max 3, 1 star per 2 correct) and exports/imports backup JSON', () => {
  const mem = createMemoryStorage();
  const store = new ProgressStore(mem);

  assert.equal(store.getSymbolProgress('zy_01').stars, 0);
  store.recordAttempt('zy_01', true);
  assert.equal(store.getSymbolProgress('zy_01').stars, 0);
  const res2 = store.recordAttempt('zy_01', true);
  assert.equal(res2.earnedNewStar, true);
  assert.equal(res2.entry.stars, 1);

  for (let i = 0; i < 10; i++) store.recordAttempt('zy_01', true);
  assert.equal(store.getSymbolProgress('zy_01').stars, 3, 'Stars must cap at 3');

  const rawSaved = JSON.parse(mem.getItem(STORAGE_KEY));
  assert.equal(rawSaved.schemaVersion, SCHEMA_VERSION);

  const backupJson = store.exportBackupJson();
  const store2 = new ProgressStore(createMemoryStorage());
  const parsed = store2.parseBackupJson(backupJson);
  assert.equal(parsed.summary.totalStars, 3);
  store2.applyImportedState(parsed.state);
  assert.equal(store2.getTotalStars(), 3);
});

test('ParticleSystem spawns and decays celebration particles cleanly without DOM canvas', () => {
  const ps = new ParticleSystem(null, 50);
  ps.emitCelebration(100, 100, 20);
  assert.equal(ps.getParticleCount(), 20);
  ps.update(2.0);
  assert.equal(ps.getParticleCount(), 0);
});

test('generateMathChallenge returns valid arithmetic challenge', () => {
  const m = generateMathChallenge();
  assert.equal(m.answer, m.a + m.b);
  assert.match(m.prompt, /^\d+ \+ \d+ = \?$/);
});

test('all 127 hybrid audio MP3 files exist and are non-empty', () => {
  const audioDir = path.resolve(__dirname, '../assets/audio');
  const expectedFiles = ['encourage_retry.mp3'];

  for (const sym of db.symbols) {
    expectedFiles.push(`${sym.id}.mp3`);
    sym.words.forEach((_, idx) => {
      expectedFiles.push(`${sym.id}_w${idx + 1}.mp3`);
    });
  }
  for (const fam of db.tone_families) {
    for (const item of fam.items) {
      expectedFiles.push(`${fam.id}_${item.toneId}.mp3`);
    }
  }

  assert.equal(expectedFiles.length, 127);
  for (const file of expectedFiles) {
    const fullPath = path.join(audioDir, file);
    assert.ok(fs.existsSync(fullPath), `Missing audio file: ${file}`);
    assert.ok(fs.statSync(fullPath).size > 500, `Audio file too small: ${file}`);
  }
});

test('createListeningRound prioritizes unmastered symbols with wrongCount > 0', () => {
  const progress = {
    zy_01: { stars: 3, correctCount: 6, wrongCount: 0 },
    zy_02: { stars: 3, correctCount: 6, wrongCount: 0 },
    zy_03: { stars: 0, correctCount: 0, wrongCount: 4 },
    zy_04: { stars: 1, correctCount: 2, wrongCount: 2 },
  };
  const round = createListeningRound(db.symbols, 1, 5, Math.random, progress);
  const targetIds = new Set(round.map((q) => q.target.id));
  assert.ok(targetIds.has('zy_03'), 'Expected weak symbol zy_03 to be prioritized');
  assert.ok(targetIds.has('zy_04'), 'Expected weak symbol zy_04 to be prioritized');
  assert.ok(!targetIds.has('zy_01'), 'Expected mastered symbol zy_01 to be deprioritized when unmastered exist');
});


