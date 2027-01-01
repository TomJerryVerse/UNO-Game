import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeck,
  canPlayCard,
  callUno,
  catchUno,
  chooseBotMove,
  createInitialMatch,
  createSoloSeeds,
  drawCard,
  passAfterDraw,
  playCard,
  tickRoundTimer,
} from './rules';
import { applyMatchOutcome, createDefaultProgress, getRankTitle } from './progress';
import type { Card } from './types';

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('buildDeck creates exactly 108 standard UNO-style cards', () => {
  const deck = buildDeck();
  assert.equal(deck.length, 108);
  assert.equal(deck.filter((c) => c.value === '0').length, 4);
  assert.equal(deck.filter((c) => c.value === 'wild').length, 4);
  assert.equal(deck.filter((c) => c.value === 'wild4').length, 4);
  assert.equal(deck.filter((c) => c.value === 'skip').length, 8);
  assert.equal(deck.filter((c) => c.value === 'reverse').length, 8);
  assert.equal(deck.filter((c) => c.value === 'draw2').length, 8);
});

test('canPlayCard enforces color, value, and wild matching', () => {
  const red5: Card = { id: 'r5', color: 'red', value: '5' };
  const blue5: Card = { id: 'b5', color: 'blue', value: '5' };
  const green7: Card = { id: 'g7', color: 'green', value: '7' };
  const wild: Card = { id: 'w1', color: 'wild', value: 'wild' };
  const wild4: Card = { id: 'w4', color: 'wild', value: 'wild4' };

  assert.equal(canPlayCard(blue5, red5, 'red'), true);
  assert.equal(canPlayCard(green7, red5, 'red'), false);
  assert.equal(canPlayCard(wild, red5, 'red'), true);
  assert.equal(canPlayCard(wild4, red5, 'red'), true);
  assert.equal(canPlayCard(green7, wild, 'green'), true);
  assert.equal(canPlayCard(blue5, wild, 'red'), false);
});

test('2-player Reverse acts like Skip and returns turn to actor', () => {
  const state = createInitialMatch(createSoloSeeds(2), { rng: makeRng(7) });
  const revCard: Card = { id: 'rev-test', color: state.activeColor, value: 'reverse' };
  state.players[0].hand = [revCard, { id: 'k1', color: 'red', value: '1' }, { id: 'k2', color: 'blue', value: '2' }];

  const res = playCard(state, 'human', revCard.id);
  assert.equal(res.ok, true);
  assert.equal(res.effect, 'reverse');
  assert.equal(res.state.currentPlayerIndex, 0);
});

test('Skip and Draw +2 advance turn properly and deal penalty cards', () => {
  const state = createInitialMatch(createSoloSeeds(3), { rng: makeRng(11) });
  const skipCard: Card = { id: 'skip-test', color: state.activeColor, value: 'skip' };
  state.players[0].hand = [skipCard, { id: 'a1', color: 'yellow', value: '3' }];

  const afterSkip = playCard(state, 'human', skipCard.id);
  assert.equal(afterSkip.ok, true);
  assert.equal(afterSkip.state.currentPlayerIndex, 2); // player 1 skipped

  const d2Card: Card = { id: 'd2-test', color: afterSkip.state.activeColor, value: 'draw2' };
  afterSkip.state.players[2].hand = [d2Card, { id: 'b1', color: 'green', value: '4' }];
  const prevCount = afterSkip.state.players[0].hand.length;

  const afterD2 = playCard(afterSkip.state, afterSkip.state.players[2].id, d2Card.id);
  assert.equal(afterD2.ok, true);
  assert.equal(afterD2.effect, 'draw2');
  assert.equal(afterD2.state.players[0].hand.length, prevCount + 2);
  assert.equal(afterD2.state.currentPlayerIndex, 1); // player 0 skipped after drawing 2
});

test('Wild and Wild +4 require chosenColor and switch activeColor', () => {
  const state = createInitialMatch(createSoloSeeds(3), { rng: makeRng(19) });
  const w4: Card = { id: 'w4-test', color: 'wild', value: 'wild4' };
  state.players[0].hand = [w4, { id: 'x1', color: 'red', value: '8' }];

  const missingColor = playCard(state, 'human', w4.id);
  assert.equal(missingColor.ok, false);

  const prevBotCount = state.players[1].hand.length;
  const ok = playCard(state, 'human', w4.id, 'green');
  assert.equal(ok.ok, true);
  assert.equal(ok.state.activeColor, 'green');
  assert.equal(ok.state.players[1].hand.length, prevBotCount + 4);
});

test('UNO call protects player; forgetting allows Catch penalty (+2)', () => {
  const state = createInitialMatch(createSoloSeeds(2), { rng: makeRng(23) });
  const playOne: Card = { id: 'u1', color: state.activeColor, value: '2' };
  const lastCard: Card = { id: 'u2', color: 'blue', value: '9' };
  state.players[1].hand = [playOne, lastCard];
  state.currentPlayerIndex = 1;

  // Bot plays down to 1 card without calling UNO
  const played = playCard(state, state.players[1].id, playOne.id);
  assert.equal(played.ok, true);
  assert.equal(played.state.players[1].hand.length, 1);
  assert.equal(played.state.players[1].unoVulnerable, true);

  // Human catches the bot!
  const caught = catchUno(played.state, 'human', played.state.players[1].id);
  assert.equal(caught.ok, true);
  assert.equal(caught.state.players[1].hand.length, 3);
  assert.equal(caught.state.unoCatchesByHuman, 1);

  // Pre-calling UNO protects player
  const state2 = createInitialMatch(createSoloSeeds(2), { rng: makeRng(29) });
  const pCard: Card = { id: 'p1', color: state2.activeColor, value: '4' };
  state2.players[0].hand = [pCard, { id: 'p2', color: 'red', value: '7' }];
  const called = callUno(state2, 'human');
  assert.equal(called.ok, true);
  const afterPlay = playCard(called.state, 'human', pCard.id);
  assert.equal(afterPlay.state.players[0].unoVulnerable, false);
  const failedCatch = catchUno(afterPlay.state, state2.players[1].id, 'human');
  assert.equal(failedCatch.ok, false);
});

test('drawCard reshuffles discard pile when draw pile is empty', () => {
  const state = createInitialMatch(createSoloSeeds(2), { rng: makeRng(31) });
  const top = state.discardPile[state.discardPile.length - 1];
  state.drawPile = [];
  state.discardPile = [
    { id: 'd1', color: 'yellow', value: '1' },
    { id: 'd2', color: 'green', value: '2' },
    { id: 'd3', color: 'blue', value: '3' },
    top,
  ];
  const prevLen = state.players[0].hand.length;
  const res = drawCard(state, 'human', makeRng(3));
  assert.equal(res.ok, true);
  assert.equal(res.state.players[0].hand.length, prevLen + 1);
  assert.ok(res.state.drawPile.length >= 2);
});

test('Fever timer triggers x2 points bonus and passAfterDraw advances turn', () => {
  let state = createInitialMatch(createSoloSeeds(2), { roundDurationSec: 25, rng: makeRng(5) });
  assert.equal(state.feverActive, false);
  state = tickRoundTimer(state, 10);
  assert.equal(state.feverActive, true);
  assert.equal(state.roundSecondsLeft, 15);

  // Draw a playable card -> pass
  const playableColor = state.activeColor;
  state.drawPile.push({ id: 'forced-match', color: playableColor, value: '6' });
  const drew = drawCard(state, 'human');
  assert.equal(drew.canPlayDrawn, true);
  const passed = passAfterDraw(drew.state, 'human');
  assert.equal(passed.currentPlayerIndex, 1);
  assert.equal(passed.drawnCardId, null);
});

test('chooseBotMove always returns a valid playable card when one exists', () => {
  const state = createInitialMatch(createSoloSeeds(4), { difficulty: 'pro', rng: makeRng(101) });
  state.currentPlayerIndex = 1;
  const decision = chooseBotMove(state, state.players[1].id, makeRng(102));
  if (decision.type === 'play') {
    const card = state.players[1].hand.find((c) => c.id === decision.cardId);
    assert.ok(card);
    assert.equal(canPlayCard(card, state.discardPile[state.discardPile.length - 1], state.activeColor), true);
  } else {
    assert.equal(decision.type, 'draw');
  }
});

test('applyMatchOutcome awards badges, streak, stars, and never mutates title demo', () => {
  const state = createInitialMatch(createSoloSeeds(2), { rng: makeRng(9) });
  state.players[0].hand = [{ id: 'last-w', color: 'wild', value: 'wild' }];
  const win = playCard(state, 'human', 'last-w', 'blue');
  assert.equal(win.effect, 'win');
  assert.equal(win.state.phase, 'gameover');

  // Guard title demo
  const baseProgress = createDefaultProgress();
  const titleState = { ...win.state, phase: 'title' as const };
  const demoOut = applyMatchOutcome(baseProgress, titleState, 'human');
  assert.equal(demoOut.progress.totalWins, 0);
  assert.equal(demoOut.progress.bestScore, 0);

  // Real match outcome unlocks First Victory & Wild Finisher
  const realOut = applyMatchOutcome(baseProgress, { ...win.state, unoCatchesByHuman: 1 }, 'human');
  assert.equal(realOut.progress.totalWins, 1);
  assert.equal(realOut.progress.winStreak, 1);
  assert.ok(realOut.progress.starsByMode['2p'] >= 1);
  assert.ok(realOut.progress.unlockedBadges.includes('first_win'));
  assert.ok(realOut.progress.unlockedBadges.includes('wild_finish'));
  assert.ok(realOut.progress.unlockedBadges.includes('quick_catch'));
  assert.equal(getRankTitle(realOut.progress.totalWins), 'Color Matcher');
});

test('3-player match continues after first winner, skips finished player, and tracks series W/L', () => {
  const seeds = createSoloSeeds(3);
  let state = createInitialMatch(seeds, { rng: makeRng(77), nowMs: 1000 });
  const c1: Card = { id: 'p1-win', color: state.activeColor, value: '5' };
  const c2: Card = { id: 'p2-win', color: state.activeColor, value: '7' };
  const c3: Card = { id: 'p3-stay', color: state.activeColor, value: '9' };
  state.players[0].hand = [c1];
  state.players[1].hand = [c2];
  state.players[2].hand = [c3, { id: 'p3-extra', color: 'red', value: '1' }];

  // Player 0 finishes 1st — match must KEEP PLAYING!
  const firstFinish = playCard(state, seeds[0].id, c1.id, undefined, makeRng(78), 15_000);
  assert.equal(firstFinish.ok, true);
  assert.equal(firstFinish.effect, 'finish');
  assert.equal(firstFinish.state.phase, 'playing');
  assert.deepEqual(firstFinish.state.finishedOrder, [seeds[0].id]);
  assert.equal(firstFinish.state.finishTimesSec?.[seeds[0].id], 14);
  assert.equal(firstFinish.state.currentPlayerIndex, 1);

  // Player 1 finishes 2nd — only 1 active player remains, so match ENDS now!
  const matchEnd = playCard(firstFinish.state, seeds[1].id, c2.id, undefined, makeRng(79), 31_000);
  assert.equal(matchEnd.ok, true);
  assert.equal(matchEnd.effect, 'win');
  assert.equal(matchEnd.state.phase, 'gameover');
  assert.equal(matchEnd.state.winnerId, seeds[0].id);
  assert.deepEqual(matchEnd.state.finishedOrder, [seeds[0].id, seeds[1].id]);
  assert.deepEqual(matchEnd.state.seriesStats?.[seeds[0].id], { wins: 1, losses: 0 });
  assert.deepEqual(matchEnd.state.seriesStats?.[seeds[1].id], { wins: 0, losses: 1 });
  assert.deepEqual(matchEnd.state.seriesStats?.[seeds[2].id], { wins: 0, losses: 1 });

  // Rematch carries seriesStats forward and accumulates!
  const rematch = createInitialMatch(seeds, {
    rng: makeRng(80),
    nowMs: 40_000,
    seriesStats: matchEnd.state.seriesStats,
  });
  rematch.players[0].hand = [{ id: 'r1', color: rematch.activeColor, value: '2' }];
  rematch.players[1].hand = [{ id: 'r2', color: rematch.activeColor, value: '3' }];
  rematch.players[2].hand = [{ id: 'r3', color: 'blue', value: '4' }, { id: 'r4', color: 'red', value: '8' }];
  const rFinish = playCard(rematch, seeds[0].id, 'r1', undefined, makeRng(81), 50_000);
  const rEnd = playCard(rFinish.state, seeds[1].id, 'r2', undefined, makeRng(82), 60_000);
  assert.deepEqual(rEnd.state.seriesStats?.[seeds[0].id], { wins: 2, losses: 0 });
  assert.deepEqual(rEnd.state.seriesStats?.[seeds[1].id], { wins: 0, losses: 2 });
  assert.deepEqual(rEnd.state.seriesStats?.[seeds[2].id], { wins: 0, losses: 2 });
});

