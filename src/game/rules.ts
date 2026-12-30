import type {
  Card,
  CardColor,
  CardValue,
  Difficulty,
  GameMode,
  GameState,
  ModeKey,
  PlayerState,
} from './types';

export const CARD_COLORS: CardColor[] = ['red', 'yellow', 'green', 'blue'];
export const DEFAULT_ROUND_SECONDS = 90;
export const FEVER_THRESHOLD_SECONDS = 20;

export const COLOR_LABELS: Record<CardColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
};

export interface PlayerSeed {
  id: string;
  name: string;
  isBot: boolean;
  isHost?: boolean;
  avatarColor: string;
  f4tUserId?: string;
}

export const BOT_ROSTER: Array<{ name: string; color: string }> = [
  { name: 'Sunny', color: '#E13B33' },
  { name: 'Milo', color: '#1E6FD9' },
  { name: 'Pip', color: '#169C54' },
  { name: 'Nova', color: '#D97706' },
];

export function getModeKey(mode: GameMode, playerCount: number): ModeKey {
  if (mode === 'room') return 'room';
  if (playerCount <= 2) return '2p';
  if (playerCount === 3) return '3p';
  return '4p';
}

export function cardPointValue(card: Card): number {
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return Number(card.value);
}

export function buildDeck(): Card[] {
  const deck: Card[] = [];
  let seq = 0;
  const push = (color: Card['color'], value: CardValue) => {
    seq += 1;
    deck.push({ id: `${color}-${value}-${seq}`, color, value });
  };

  for (const color of CARD_COLORS) {
    // One 0 per color
    push(color, '0');
    // Two of each 1..9 and action cards per color
    for (let n = 1; n <= 9; n += 1) {
      const v = String(n) as CardValue;
      push(color, v);
      push(color, v);
    }
    for (const action of ['skip', 'reverse', 'draw2'] as CardValue[]) {
      push(color, action);
      push(color, action);
    }
  }

  // Four Wild and four Wild +4 cards
  for (let i = 0; i < 4; i += 1) {
    push('wild', 'wild');
    push('wild', 'wild4');
  }

  return deck;
}

export function shuffleCards<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getTopDiscard(state: GameState): Card {
  return state.discardPile[state.discardPile.length - 1];
}

export function canPlayCard(card: Card, topCard: Card, activeColor: CardColor): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (topCard.color !== 'wild' && card.value === topCard.value) return true;
  // Matching action symbols even when a wild is underneath isn't standard; only color matches wild.
  if (topCard.color === 'wild' && card.color === activeColor) return true;
  return false;
}

export function getPlayableCards(state: GameState, playerId: string): Card[] {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];
  const top = getTopDiscard(state);
  const playable = player.hand.filter((card) => canPlayCard(card, top, state.activeColor));
  if (state.drawnCardId) {
    return playable.filter((c) => c.id === state.drawnCardId);
  }
  return playable;
}

function nextIndex(current: number, direction: 1 | -1, total: number, steps = 1): number {
  return (((current + direction * steps) % total) + total) % total;
}

function refillDrawPile(drawPile: Card[], discardPile: Card[], rng: () => number): {
  drawPile: Card[];
  discardPile: Card[];
} {
  if (drawPile.length > 0 || discardPile.length <= 1) {
    return { drawPile, discardPile };
  }
  const top = discardPile[discardPile.length - 1];
  const rest = discardPile.slice(0, -1);
  return {
    drawPile: shuffleCards(rest, rng),
    discardPile: [top],
  };
}

function drawFromPiles(
  drawPile: Card[],
  discardPile: Card[],
  count: number,
  rng: () => number
): { drawn: Card[]; drawPile: Card[]; discardPile: Card[] } {
  let dPile = [...drawPile];
  let disc = [...discardPile];
  const drawn: Card[] = [];

  for (let i = 0; i < count; i += 1) {
    if (dPile.length === 0) {
      const refilled = refillDrawPile(dPile, disc, rng);
      dPile = refilled.drawPile;
      disc = refilled.discardPile;
    }
    const card = dPile.pop();
    if (!card) break;
    drawn.push(card);
  }

  return { drawn, drawPile: dPile, discardPile: disc };
}

export function isFeverActive(roundSecondsLeft: number, players: PlayerState[]): boolean {
  if (roundSecondsLeft <= FEVER_THRESHOLD_SECONDS) return true;
  // Also spark Fever if the table gets tense with any player down to 1 card!
  return players.some((p) => p.hand.length === 1);
}

export function createInitialMatch(
  seeds: PlayerSeed[],
  options: {
    mode?: GameMode;
    difficulty?: Difficulty;
    roundDurationSec?: number;
    rng?: () => number;
    nowMs?: number;
    matchId?: string;
    phase?: GameState['phase'];
  } = {}
): GameState {
  const rng = options.rng ?? Math.random;
  const mode = options.mode ?? 'solo';
  const difficulty = options.difficulty ?? 'normal';
  const roundDurationSec = options.roundDurationSec ?? DEFAULT_ROUND_SECONDS;
  const nowMs = options.nowMs ?? Date.now();

  let drawPile = shuffleCards(buildDeck(), rng);
  const players: PlayerState[] = seeds.map((seed) => {
    const hand = drawPile.splice(drawPile.length - 7, 7);
    return {
      id: seed.id,
      name: seed.name,
      isBot: seed.isBot,
      isHost: seed.isHost,
      avatarColor: seed.avatarColor,
      avatarInitial: seed.name.trim().charAt(0).toUpperCase() || 'P',
      f4tUserId: seed.f4tUserId,
      hand,
      unoCalled: false,
      unoVulnerable: false,
      score: 0,
    };
  });

  // Flip first discard: prefer a colored number card for a clean instant start
  let firstIdx = drawPile.length - 1;
  while (
    firstIdx >= 0 &&
    (drawPile[firstIdx].color === 'wild' ||
      drawPile[firstIdx].value === 'skip' ||
      drawPile[firstIdx].value === 'reverse' ||
      drawPile[firstIdx].value === 'draw2')
  ) {
    firstIdx -= 1;
  }
  if (firstIdx < 0) firstIdx = drawPile.length - 1;
  const [starterCard] = drawPile.splice(firstIdx, 1);
  const activeColor: CardColor =
    starterCard.color === 'wild' ? CARD_COLORS[Math.floor(rng() * 4)] : starterCard.color;

  return {
    matchId: options.matchId ?? `m-${nowMs}-${Math.floor(rng() * 10000)}`,
    phase: options.phase ?? 'playing',
    mode,
    difficulty,
    players,
    currentPlayerIndex: 0,
    direction: 1,
    drawPile,
    discardPile: [starterCard],
    activeColor,
    drawnCardId: null,
    turnNumber: 1,
    startedAtMs: nowMs,
    roundSecondsLeft: roundDurationSec,
    roundDurationSec,
    feverActive: false,
    pendingPenaltyNote: null,
    lastPlay: null,
    winnerId: null,
    wonWithWild: false,
    unoCatchesByHuman: 0,
    eventCounter: 1,
    lastEvent: {
      id: 1,
      text: `${COLOR_LABELS[activeColor]} ${starterCard.value.toUpperCase()} starts!`,
      tone: activeColor,
    },
  };
}

export function createSoloSeeds(playerCount: 2 | 3 | 4, humanName = 'You'): PlayerSeed[] {
  const seeds: PlayerSeed[] = [
    {
      id: 'human',
      name: humanName,
      isBot: false,
      isHost: true,
      avatarColor: '#F2B705',
    },
  ];
  for (let i = 0; i < playerCount - 1; i += 1) {
    const bot = BOT_ROSTER[i % BOT_ROSTER.length];
    seeds.push({
      id: `bot-${i + 1}`,
      name: bot.name,
      isBot: true,
      avatarColor: bot.color,
    });
  }
  return seeds;
}

export interface PlayResult {
  ok: boolean;
  reason?: string;
  state: GameState;
  effect?: 'normal' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4' | 'win';
  targetPlayerId?: string;
  drewCount?: number;
}

export function playCard(
  state: GameState,
  playerId: string,
  cardId: string,
  chosenColor?: CardColor,
  rng: () => number = Math.random
): PlayResult {
  if (state.phase !== 'playing' && state.phase !== 'title') {
    return { ok: false, reason: 'Game is not active.', state };
  }
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.id !== playerId) {
    return { ok: false, reason: 'Not your turn.', state };
  }
  if (state.drawnCardId && state.drawnCardId !== cardId) {
    return { ok: false, reason: 'You may only play the card you just drew or pass.', state };
  }

  const cardIdx = current.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) {
    return { ok: false, reason: 'Card not found in hand.', state };
  }

  const card = current.hand[cardIdx];
  const top = getTopDiscard(state);
  if (!canPlayCard(card, top, state.activeColor)) {
    return { ok: false, reason: 'Card does not match active color or symbol.', state };
  }

  if (card.color === 'wild' && !chosenColor) {
    return { ok: false, reason: 'Choose a color for your Wild card.', state };
  }

  const nextColor: CardColor = card.color === 'wild' ? (chosenColor as CardColor) : card.color;
  const players = state.players.map((p) => ({ ...p, hand: [...p.hand] }));
  const actor = players[state.currentPlayerIndex];
  actor.hand.splice(cardIdx, 1);

  let drawPile = [...state.drawPile];
  let discardPile = [...state.discardPile, card];
  let direction: 1 | -1 = state.direction;
  let nextTurnIndex = state.currentPlayerIndex;
  let effect: PlayResult['effect'] = 'normal';
  let targetPlayerId: string | undefined;
  let drewCount = 0;
  let eventText = `${actor.name} played ${card.value.toUpperCase()}`;
  let eventMeta: Pick<
    NonNullable<GameState['lastEvent']>,
    'subjectF4tUserId' | 'subjectName' | 'prefixText' | 'suffixText'
  > = {
    subjectF4tUserId: actor.f4tUserId,
    subjectName: actor.name,
    suffixText: `played ${card.value.toUpperCase()}`,
  };
  let eventTone: NonNullable<GameState['lastEvent']>['tone'] = nextColor;

  // UNO call tracking: if player drops to 1 card without pre-calling UNO, they are vulnerable!
  if (actor.hand.length === 1) {
    actor.unoVulnerable = !actor.unoCalled;
  } else {
    actor.unoCalled = false;
    actor.unoVulnerable = false;
  }

  // Victory check!
  if (actor.hand.length === 0) {
    const feverNow = isFeverActive(state.roundSecondsLeft, players);
    const opponentPoints = players
      .filter((p) => p.id !== actor.id)
      .reduce((sum, p) => sum + p.hand.reduce((s, c) => s + cardPointValue(c), 0), 0);
    const finalPoints = Math.max(25, opponentPoints) * (feverNow ? 2 : 1);
    actor.score += finalPoints;

    const eventCounter = state.eventCounter + 1;
    return {
      ok: true,
      effect: 'win',
      state: {
        ...state,
        phase: state.phase === 'title' ? 'title' : 'gameover',
        players,
        drawPile,
        discardPile,
        activeColor: nextColor,
        drawnCardId: null,
        feverActive: feverNow,
        winnerId: actor.id,
        wonWithWild: card.color === 'wild',
        lastPlay: {
          playerId: actor.id,
          playerName: actor.name,
          card,
          chosenColor: card.color === 'wild' ? nextColor : undefined,
          timestamp: Date.now(),
        },
        eventCounter,
        lastEvent: {
          id: eventCounter,
          text: `${actor.name} wins! +${finalPoints}`,
          tone: 'gold',
          subjectF4tUserId: actor.f4tUserId,
          subjectName: actor.name,
          suffixText: `wins! +${finalPoints}`,
        },
      },
    };
  }

  const total = players.length;

  if (card.value === 'reverse') {
    effect = 'reverse';
    if (total === 2) {
      // Official 2-player rule: Reverse acts as Skip
      const skippedIdx = nextIndex(state.currentPlayerIndex, direction, total, 1);
      targetPlayerId = players[skippedIdx].id;
      nextTurnIndex = state.currentPlayerIndex;
      eventText = `REVERSE! ${players[skippedIdx].name} skipped`;
      eventMeta = {
        prefixText: 'REVERSE!',
        subjectF4tUserId: players[skippedIdx].f4tUserId,
        subjectName: players[skippedIdx].name,
        suffixText: 'skipped',
      };
    } else {
      direction = direction === 1 ? -1 : 1;
      nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 1);
      eventText = `REVERSE!`;
      eventMeta = {};
    }
    actor.lastAction = 'Reverse';
  } else if (card.value === 'skip') {
    effect = 'skip';
    const skippedIdx = nextIndex(state.currentPlayerIndex, direction, total, 1);
    targetPlayerId = players[skippedIdx].id;
    nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 2);
    eventText = `SKIP! ${players[skippedIdx].name}`;
    eventMeta = {
      prefixText: 'SKIP!',
      subjectF4tUserId: players[skippedIdx].f4tUserId,
      subjectName: players[skippedIdx].name,
    };
    actor.lastAction = 'Skip';
  } else if (card.value === 'draw2') {
    effect = 'draw2';
    const targetIdx = nextIndex(state.currentPlayerIndex, direction, total, 1);
    targetPlayerId = players[targetIdx].id;
    const drawRes = drawFromPiles(drawPile, discardPile, 2, rng);
    drawPile = drawRes.drawPile;
    discardPile = drawRes.discardPile;
    players[targetIdx].hand.push(...drawRes.drawn);
    players[targetIdx].unoCalled = false;
    players[targetIdx].unoVulnerable = false;
    drewCount = drawRes.drawn.length;
    nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 2);
    eventText = `+2 to ${players[targetIdx].name}!`;
    eventMeta = {
      prefixText: '+2 to',
      subjectF4tUserId: players[targetIdx].f4tUserId,
      subjectName: players[targetIdx].name,
      suffixText: '!',
    };
    actor.lastAction = 'Draw +2';
  } else if (card.value === 'wild') {
    effect = 'wild';
    nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 1);
    eventText = `WILD → ${COLOR_LABELS[nextColor]}`;
    eventMeta = {};
    eventTone = nextColor;
    actor.lastAction = `Wild (${COLOR_LABELS[nextColor]})`;
  } else if (card.value === 'wild4') {
    effect = 'wild4';
    const targetIdx = nextIndex(state.currentPlayerIndex, direction, total, 1);
    targetPlayerId = players[targetIdx].id;
    const drawRes = drawFromPiles(drawPile, discardPile, 4, rng);
    drawPile = drawRes.drawPile;
    discardPile = drawRes.discardPile;
    players[targetIdx].hand.push(...drawRes.drawn);
    players[targetIdx].unoCalled = false;
    players[targetIdx].unoVulnerable = false;
    drewCount = drawRes.drawn.length;
    nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 2);
    eventText = `WILD +4 → ${COLOR_LABELS[nextColor]}!`;
    eventMeta = {};
    eventTone = 'wild';
    actor.lastAction = `Wild +4 (${COLOR_LABELS[nextColor]})`;
  } else {
    nextTurnIndex = nextIndex(state.currentPlayerIndex, direction, total, 1);
    actor.lastAction = `${COLOR_LABELS[nextColor]} ${card.value}`;
  }

  const eventCounter = state.eventCounter + 1;
  const feverActive = isFeverActive(state.roundSecondsLeft, players);
  return {
    ok: true,
    effect,
    targetPlayerId,
    drewCount,
    state: {
      ...state,
      players,
      currentPlayerIndex: nextTurnIndex,
      direction,
      drawPile,
      discardPile,
      activeColor: nextColor,
      drawnCardId: null,
      turnNumber: state.turnNumber + 1,
      feverActive,
      pendingPenaltyNote: drewCount > 0 ? `${eventText}` : null,
      lastPlay: {
        playerId: actor.id,
        playerName: actor.name,
        card,
        chosenColor: card.color === 'wild' ? nextColor : undefined,
        timestamp: Date.now(),
      },
      eventCounter,
      lastEvent: {
        id: eventCounter,
        text: eventText,
        tone: eventTone,
        ...eventMeta,
      },
    },
  };
}

export interface DrawResult {
  ok: boolean;
  reason?: string;
  state: GameState;
  drawnCard?: Card;
  canPlayDrawn: boolean;
}

export function drawCard(
  state: GameState,
  playerId: string,
  rng: () => number = Math.random
): DrawResult {
  if (state.phase !== 'playing' && state.phase !== 'title') {
    return { ok: false, reason: 'Game is not active.', state, canPlayDrawn: false };
  }
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.id !== playerId) {
    return { ok: false, reason: 'Not your turn.', state, canPlayDrawn: false };
  }
  if (state.drawnCardId) {
    return { ok: false, reason: 'Already drew this turn.', state, canPlayDrawn: false };
  }

  const drawRes = drawFromPiles(state.drawPile, state.discardPile, 1, rng);
  const drawnCard = drawRes.drawn[0];
  if (!drawnCard) {
    // Extremely rare: no cards left anywhere
    const nextTurnIndex = nextIndex(state.currentPlayerIndex, state.direction, state.players.length, 1);
    return {
      ok: true,
      canPlayDrawn: false,
      state: {
        ...state,
        currentPlayerIndex: nextTurnIndex,
        turnNumber: state.turnNumber + 1,
      },
    };
  }

  const players = state.players.map((p) => ({ ...p, hand: [...p.hand] }));
  const actor = players[state.currentPlayerIndex];
  actor.hand.push(drawnCard);
  actor.unoCalled = false;
  actor.unoVulnerable = false;
  actor.lastAction = 'Drew 1';

  const top = getTopDiscard({ ...state, discardPile: drawRes.discardPile });
  const canPlayDrawn = canPlayCard(drawnCard, top, state.activeColor);
  const eventCounter = state.eventCounter + 1;

  if (canPlayDrawn) {
    // Player gets the chance to immediately slam the drawn card or pass
    return {
      ok: true,
      drawnCard,
      canPlayDrawn: true,
      state: {
        ...state,
        players,
        drawPile: drawRes.drawPile,
        discardPile: drawRes.discardPile,
        drawnCardId: drawnCard.id,
        eventCounter,
        lastEvent: {
          id: eventCounter,
          text: `${actor.name} drew a playable card!`,
          tone: drawnCard.color === 'wild' ? 'wild' : drawnCard.color,
          subjectF4tUserId: actor.f4tUserId,
          subjectName: actor.name,
          suffixText: 'drew a playable card!',
        },
      },
    };
  }

  const nextTurnIndex = nextIndex(state.currentPlayerIndex, state.direction, players.length, 1);
  return {
    ok: true,
    drawnCard,
    canPlayDrawn: false,
    state: {
      ...state,
      players,
      currentPlayerIndex: nextTurnIndex,
      drawPile: drawRes.drawPile,
      discardPile: drawRes.discardPile,
      drawnCardId: null,
      turnNumber: state.turnNumber + 1,
      eventCounter,
      lastEvent: {
        id: eventCounter,
        text: `${actor.name} drew & passed`,
        tone: state.activeColor,
        subjectF4tUserId: actor.f4tUserId,
        subjectName: actor.name,
        suffixText: 'drew & passed',
      },
    },
  };
}

export function passAfterDraw(state: GameState, playerId: string): GameState {
  const current = state.players[state.currentPlayerIndex];
  if (!current || current.id !== playerId || !state.drawnCardId) return state;
  const nextTurnIndex = nextIndex(state.currentPlayerIndex, state.direction, state.players.length, 1);
  const eventCounter = state.eventCounter + 1;
  return {
    ...state,
    currentPlayerIndex: nextTurnIndex,
    drawnCardId: null,
    turnNumber: state.turnNumber + 1,
    eventCounter,
    lastEvent: {
      id: eventCounter,
      text: `${current.name} kept card`,
      tone: state.activeColor,
      subjectF4tUserId: current.f4tUserId,
      subjectName: current.name,
      suffixText: 'kept card',
    },
  };
}

export function callUno(state: GameState, playerId: string): { ok: boolean; state: GameState } {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return { ok: false, state };
  const target = state.players[idx];
  // Can call UNO when holding 1 card OR pre-call when holding 2 cards on your turn!
  const canCall =
    target.hand.length === 1 || (target.hand.length === 2 && state.currentPlayerIndex === idx);
  if (!canCall) return { ok: false, state };

  const players = state.players.map((p, i) =>
    i === idx ? { ...p, unoCalled: true, unoVulnerable: false, lastAction: 'UNO!' } : p
  );
  const eventCounter = state.eventCounter + 1;
  return {
    ok: true,
    state: {
      ...state,
      players,
      eventCounter,
      lastEvent: {
        id: eventCounter,
        text: `${target.name} shouted UNO!`,
        tone: 'gold',
        subjectF4tUserId: target.f4tUserId,
        subjectName: target.name,
        suffixText: 'shouted UNO!',
      },
    },
  };
}

export function catchUno(
  state: GameState,
  catcherId: string,
  targetId: string,
  rng: () => number = Math.random
): { ok: boolean; state: GameState } {
  if (catcherId === targetId) return { ok: false, state };
  const targetIdx = state.players.findIndex((p) => p.id === targetId);
  const catcherIdx = state.players.findIndex((p) => p.id === catcherId);
  if (targetIdx === -1 || catcherIdx === -1) return { ok: false, state };

  const target = state.players[targetIdx];
  if (!target.unoVulnerable || target.hand.length !== 1) {
    return { ok: false, state };
  }

  const drawRes = drawFromPiles(state.drawPile, state.discardPile, 2, rng);
  const players = state.players.map((p) => ({ ...p, hand: [...p.hand] }));
  players[targetIdx].hand.push(...drawRes.drawn);
  players[targetIdx].unoCalled = false;
  players[targetIdx].unoVulnerable = false;
  players[targetIdx].lastAction = 'Caught! +2';

  const catcher = players[catcherIdx];
  const isHumanCatch = !catcher.isBot;
  const eventCounter = state.eventCounter + 1;
  return {
    ok: true,
    state: {
      ...state,
      players,
      drawPile: drawRes.drawPile,
      discardPile: drawRes.discardPile,
      unoCatchesByHuman: state.unoCatchesByHuman + (isHumanCatch ? 1 : 0),
      eventCounter,
      lastEvent: {
        id: eventCounter,
        text: `CAUGHT! ${target.name} draws +2`,
        tone: 'red',
        prefixText: 'CAUGHT!',
        subjectF4tUserId: target.f4tUserId,
        subjectName: target.name,
        suffixText: 'draws +2',
      },
    },
  };
}

export function pickDominantColor(hand: Card[]): CardColor {
  const counts: Record<CardColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const card of hand) {
    if (card.color !== 'wild') {
      counts[card.color] += 1;
    }
  }
  let best: CardColor = 'red';
  let bestCount = -1;
  for (const color of CARD_COLORS) {
    if (counts[color] > bestCount) {
      bestCount = counts[color];
      best = color;
    }
  }
  return best;
}

export interface BotDecision {
  type: 'play' | 'draw' | 'pass';
  cardId?: string;
  chosenColor?: CardColor;
  shouldCallUno?: boolean;
}

export function chooseBotMove(
  state: GameState,
  botId: string,
  rng: () => number = Math.random
): BotDecision {
  const botIdx = state.players.findIndex((p) => p.id === botId);
  if (botIdx === -1) return { type: 'draw' };
  const bot = state.players[botIdx];
  const playable = getPlayableCards(state, botId);

  if (playable.length === 0) {
    return state.drawnCardId ? { type: 'pass' } : { type: 'draw' };
  }

  // Easy bot plays randomly
  if (state.difficulty === 'easy') {
    const pick = playable[Math.floor(rng() * playable.length)];
    const forgetChance = 0.42;
    return {
      type: 'play',
      cardId: pick.id,
      chosenColor: pick.color === 'wild' ? pickDominantColor(bot.hand) : undefined,
      shouldCallUno: bot.hand.length === 2 && rng() > forgetChance,
    };
  }

  // Normal & Pro bots evaluate strategically
  const nextIdx = nextIndex(botIdx, state.direction, state.players.length, 1);
  const nextDanger = state.players[nextIdx].hand.length <= 2;
  const colorCounts: Record<CardColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of bot.hand) {
    if (c.color !== 'wild') colorCounts[c.color] += 1;
  }

  const scored = playable.map((card) => {
    let score = 0;
    if (card.color !== 'wild') {
      // Favor matching color with largest remaining group
      score += 10 + colorCounts[card.color] * 3;
      // High-value cards shed early on Pro
      if (state.difficulty === 'pro') {
        score += cardPointValue(card) * 0.35;
      }
      if (card.value === 'draw2') score += nextDanger ? 35 : 8;
      if (card.value === 'skip') score += nextDanger ? 30 : 7;
      if (card.value === 'reverse') score += nextDanger ? 22 : 5;
    } else {
      // Save wilds unless urgent or down to last 2 cards
      if (bot.hand.length <= 2) {
        score += 40;
      } else if (nextDanger && card.value === 'wild4') {
        score += 45;
      } else {
        score += card.value === 'wild4' ? 2 : 4;
      }
    }
    return { card, score: score + rng() * 3 };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0].card;
  const forgetChance = state.difficulty === 'pro' ? 0.14 : 0.28;

  return {
    type: 'play',
    cardId: chosen.id,
    chosenColor: chosen.color === 'wild' ? pickDominantColor(bot.hand) : undefined,
    shouldCallUno: bot.hand.length === 2 && rng() > forgetChance,
  };
}

export function tickRoundTimer(state: GameState, deltaSec = 1): GameState {
  if (state.phase !== 'playing') return state;
  const nextSec = Math.max(0, state.roundSecondsLeft - deltaSec);
  const feverNow = isFeverActive(nextSec, state.players);
  const enteredFever = feverNow && !state.feverActive;

  if (!enteredFever) {
    return {
      ...state,
      roundSecondsLeft: nextSec,
      feverActive: feverNow,
    };
  }

  const eventCounter = state.eventCounter + 1;
  return {
    ...state,
    roundSecondsLeft: nextSec,
    feverActive: true,
    eventCounter,
    lastEvent: {
      id: eventCounter,
      text: 'FEVER TIME! ×2 POINTS',
      tone: 'gold',
    },
  };
}

export function calculateHandPoints(hand: Card[]): number {
  return hand.reduce((sum, c) => sum + cardPointValue(c), 0);
}
