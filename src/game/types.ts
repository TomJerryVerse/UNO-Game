export type CardColor = 'red' | 'yellow' | 'green' | 'blue';
export type WildColor = 'wild';
export type CardSuit = CardColor | WildColor;

export type CardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface Card {
  id: string;
  color: CardSuit;
  value: CardValue;
}

export type Difficulty = 'easy' | 'normal' | 'pro';
export type GameMode = 'solo' | 'room';
export type PlayerCount = 2 | 3 | 4;

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  isHost?: boolean;
  avatarColor: string;
  avatarInitial: string;
  f4tUserId?: string;
  hand: Card[];
  unoCalled: boolean;
  unoVulnerable: boolean; // True when player has 1 card and hasn't called UNO yet
  score: number;
  lastAction?: string;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface GameEventBanner {
  id: number;
  text: string;
  tone: 'red' | 'yellow' | 'green' | 'blue' | 'wild' | 'gold';
  subjectF4tUserId?: string;
  subjectName?: string;
  prefixText?: string;
  suffixText?: string;
}

export interface LastPlayInfo {
  playerId: string;
  playerName: string;
  card: Card;
  chosenColor?: CardColor;
  timestamp: number;
}

export interface SeriesPlayerStat {
  wins: number;
  losses: number;
}

export interface RoundSummaryPlayerRow {
  id: string;
  name: string;
  f4tUserId?: string;
  wins: number;
  losses: number;
  finishRank: number | null;
  finishTimeSec: number | null;
  cardsLeft: number;
}

export interface RoundSummary {
  winnerId: string;
  winnerName: string;
  winnerF4tUserId?: string;
  winnerIsHuman: boolean;
  winnerElapsedSec: number;
  pointsEarned: number;
  basePoints: number;
  feverBonus: boolean;
  starsEarned: 0 | 1 | 2 | 3;
  isNewBest: boolean;
  wonWithWild: boolean;
  unoCatchesThisMatch: number;
  elapsedSeconds: number;
  cardsLeftByPlayer: { id: string; name: string; f4tUserId?: string; count: number; value: number }[];
  seriesRows: RoundSummaryPlayerRow[];
  totalSeriesMatches?: number;
  seriesLeaderNames?: string[];
  seriesTopWins?: number;
  newlyUnlockedBadges: string[];
  modeKey: ModeKey;
  rankTitle: string;
  streakAfter: number;
}

export interface GameState {
  matchId: string;
  phase: GamePhase;
  mode: GameMode;
  difficulty: Difficulty;
  players: PlayerState[];
  currentPlayerIndex: number;
  direction: 1 | -1; // 1 = clockwise, -1 = counter-clockwise
  drawPile: Card[];
  discardPile: Card[];
  activeColor: CardColor;
  drawnCardId: string | null; // Card drawn this turn that can still be played immediately
  turnNumber: number;
  startedAtMs: number;
  roundSecondsLeft: number; // Fast countdown to trigger Fever Round!
  roundDurationSec: number;
  feverActive: boolean; // Final 15 seconds = 2x points!
  pendingPenaltyNote: string | null;
  lastPlay: LastPlayInfo | null;
  winnerId: string | null;
  finishedOrder?: string[];
  finishTimesSec?: Record<string, number>;
  seriesStats?: Record<string, SeriesPlayerStat>;
  seriesStatsRecorded?: boolean;
  wonWithWild: boolean;
  unoCatchesByHuman: number;
  eventCounter: number;
  lastEvent: GameEventBanner | null;
}

export type ModeKey = '2p' | '3p' | '4p' | 'room';

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  icon: 'trophy' | 'zap' | 'flame' | 'sparkles' | 'crown';
}

export interface ProgressData {
  bestScore: number;
  totalWins: number;
  totalGames: number;
  winStreak: number;
  bestStreak: number;
  unoCatches: number;
  wildFinishes: number;
  starsByMode: Record<ModeKey, number>; // 0..3
  unlockedBadges: string[];
  muted: boolean;
  musicMuted: boolean;
  preferredPlayers: PlayerCount;
  preferredDifficulty: Difficulty;
}

export interface FlyingCardAnim {
  id: number;
  card: Card;
  faceDown: boolean;
  from: 'deck' | 'player' | 'top' | 'left' | 'right';
  to: 'discard' | 'player' | 'top' | 'left' | 'right';
}
