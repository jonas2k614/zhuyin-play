/**
 * Core game logic for Zhuyin Play:
 * - Level filtering
 * - Dynamic distractor generation (cross-type for Level 1, confusables-first for Level 2-3)
 * - Listening Quiz & Tone Ride round builders
 * - Parental Gate math challenge generator
 */

export function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getSymbolsForLevel(allSymbols, level) {
  const lvl = Math.min(3, Math.max(1, Number(level) || 1));
  return allSymbols.filter((s) => s.level <= lvl);
}

/**
 * Generates options for Listening Quiz:
 * - Level 1: 3 options, distractors drawn preferentially from different `type`
 * - Level 2-3: 4 options, distractors drawn preferentially from `confusables`
 */
export function buildListeningQuestion(allSymbols, level, target, rng = Math.random) {
  const lvl = Math.min(3, Math.max(1, Number(level) || 1));
  const pool = getSymbolsForLevel(allSymbols, lvl);
  const optionCount = lvl === 1 ? 3 : 4;
  const needed = optionCount - 1;

  const distractors = [];
  const usedIds = new Set([target.id]);

  const tryAdd = (candidates) => {
    for (const c of shuffle(candidates, rng)) {
      if (distractors.length >= needed) break;
      if (!c || usedIds.has(c.id)) continue;
      usedIds.add(c.id);
      distractors.push(c);
    }
  };

  if (lvl === 1) {
    // Prefer different type (e.g. initial paired with medial/final)
    const diffType = pool.filter((s) => s.id !== target.id && s.type !== target.type);
    tryAdd(diffType);
    // Fallback within pool if needed
    tryAdd(pool);
  } else {
    // Level 2-3: prioritize confusables
    const confusableIds = new Set(Array.isArray(target.confusables) ? target.confusables : []);
    const confusableInPool = pool.filter((s) => confusableIds.has(s.id));
    tryAdd(confusableInPool);
    // Also allow confusables from full DB if pool didn't have enough
    if (distractors.length < needed) {
      const confusableAny = allSymbols.filter((s) => confusableIds.has(s.id));
      tryAdd(confusableAny);
    }
    // Fill remaining from pool
    tryAdd(pool);
  }

  return {
    target,
    options: shuffle([target, ...distractors], rng),
  };
}

export function createListeningRound(allSymbols, level, roundSize = 5, rng = Math.random, progress = null) {
  const pool = getSymbolsForLevel(allSymbols, level);
  if (pool.length === 0) return [];

  const chosenTargets = [];
  if (progress && typeof progress === 'object') {
    // Weakness-first adaptive buckets:
    // 1. Symbols with wrongCount > 0 and stars < 3
    // 2. Other unmastered symbols (stars < 3)
    // 3. Mastered symbols (stars >= 3)
    const needsReview = [];
    const learning = [];
    const mastered = [];
    for (const sym of pool) {
      const p = progress[sym.id];
      const stars = p ? Number(p.stars) || 0 : 0;
      const wrong = p ? Number(p.wrongCount) || 0 : 0;
      if (stars >= 3) mastered.push(sym);
      else if (wrong > 0) needsReview.push(sym);
      else learning.push(sym);
    }
    const prioritized = [
      ...shuffle(needsReview, rng),
      ...shuffle(learning, rng),
      ...shuffle(mastered, rng),
    ];
    while (chosenTargets.length < roundSize) {
      for (const item of prioritized) {
        if (chosenTargets.length >= roundSize) break;
        chosenTargets.push(item);
      }
    }
  } else {
    while (chosenTargets.length < roundSize) {
      const batch = shuffle(pool, rng);
      for (const item of batch) {
        if (chosenTargets.length >= roundSize) break;
        chosenTargets.push(item);
      }
    }
  }

  return chosenTargets.map((target) => buildListeningQuestion(allSymbols, level, target, rng));
}

export function createToneRideRound(tones, toneFamilies, roundSize = 5, rng = Math.random) {
  if (!Array.isArray(tones) || !Array.isArray(toneFamilies) || toneFamilies.length === 0) {
    return [];
  }

  const toneMap = new Map(tones.map((t) => [t.id, t]));
  // Rotate across all 3 families (ㄇㄚ, ㄅㄚ, ㄉㄚ), prioritizing ㄇㄚ first in shuffled order
  const orderedFamilies = [toneFamilies[0], ...shuffle(toneFamilies.slice(1), rng)];
  const questions = [];

  for (let i = 0; i < roundSize; i++) {
    const family = orderedFamilies[i % orderedFamilies.length];
    const items = Array.isArray(family.items) ? family.items : [];
    if (items.length === 0) continue;

    // Pick a tone we haven't used yet in this round if possible
    const usedToneIds = new Set(questions.map((q) => q.targetTone.id));
    const freshItems = items.filter((it) => !usedToneIds.has(it.toneId));
    const candidates = freshItems.length > 0 ? freshItems : items;
    const item = candidates[Math.floor(rng() * candidates.length)];
    const targetTone = toneMap.get(item.toneId);
    if (!targetTone) continue;

    questions.push({
      family,
      item,
      targetTone,
    });
  }

  return questions;
}

export function generateMathChallenge(rng = Math.random) {
  const a = 4 + Math.floor(rng() * 6); // 4..9
  const b = 3 + Math.floor(rng() * 6); // 3..8
  return {
    a,
    b,
    prompt: `${a} + ${b} = ?`,
    answer: a + b,
  };
}
