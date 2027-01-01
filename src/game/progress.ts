import type {
  BadgeDef,
  GameState,
  ModeKey,
  ProgressData,
  RoundSummary,
} from './types';
import { calculateHandPoints, getModeKey, getPlayerFinishRank, getSeriesSummary } from './rules';

export const PROGRESS_STORAGE_KEY = 'uno-f4t-progress-v1';

export const BADGE_DEFS: BadgeDef[] = [
  {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first UNO match.',
    icon: 'trophy',
  },
  {
    id: 'quick_catch',
    title: 'Sharp Eyes',
    description: 'Catch an opponent who forgot to call UNO.',
    icon: 'zap',
  },
  {
    id: 'hot_streak',
    title: 'Hot Streak',
    description: 'Win 3 matches in a row.',
    icon: 'flame',
  },
  {
    id: 'wild_finish',
    title: 'Wild Finisher',
    description: 'Win a match with a Wild or Wild +4 card.',
    icon: 'sparkles',
  },
  {
    id: 'all_tables',
    title: 'Table Champion',
    description: 'Earn stars in 2P, 3P, and 4P solo matches.',
    icon: 'crown',
  },
];

export const RANK_TITLES: Array<{ minWins: number; title: string }> = [
  { minWins: 0, title: 'Card Rookie' },
  { minWins: 1, title: 'Color Matcher' },
  { minWins: 4, title: 'Skip Tactician' },
  { minWins: 8, title: 'Wild Strategist' },
  { minWins: 15, title: 'Deck Champion' },
  { minWins: 25, title: 'Grandmaster' },
];

export function getRankTitle(totalWins: number): string {
  let title = RANK_TITLES[0].title;
  for (const tier of RANK_TITLES) {
    if (totalWins >= tier.minWins) title = tier.title;
  }
  return title;
}

export function createDefaultProgress(): ProgressData {
  return {
    bestScore: 0,
    totalWins: 0,
    totalGames: 0,
    winStreak: 0,
    bestStreak: 0,
    unoCatches: 0,
    wildFinishes: 0,
    starsByMode: { '2p': 0, '3p': 0, '4p': 0, room: 0 },
    unlockedBadges: [],
    muted: false,
    musicMuted: true,
    preferredPlayers: 4,
    preferredDifficulty: 'normal',
  };
}

export function loadProgress(): ProgressData {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<ProgressData>;
    const defaults = createDefaultProgress();
    return {
      ...defaults,
      ...parsed,
      starsByMode: {
        ...defaults.starsByMode,
        ...(parsed.starsByMode ?? {}),
      },
      unlockedBadges: Array.isArray(parsed.unlockedBadges) ? parsed.unlockedBadges : [],
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress: ProgressData): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export function computeStarsForWin(points: number, elapsedSeconds: number): 1 | 2 | 3 {
  if (points >= 140 || elapsedSeconds <= 42) return 3;
  if (points >= 75 || elapsedSeconds <= 68) return 2;
  return 1;
}

export function applyMatchOutcome(
  progress: ProgressData,
  state: GameState,
  humanId: string,
  nowMs: number = Date.now()
): { progress: ProgressData; summary: RoundSummary } {
  const modeKey: ModeKey = getModeKey(state.mode, state.players.length);
  const finishedOrder = state.finishedOrder ?? (state.winnerId ? [state.winnerId] : []);
  const finishTimesSec = state.finishTimesSec ?? {};
  const seriesStats = state.seriesStats ?? {};
  const winnerId = finishedOrder[0] ?? state.winnerId ?? state.players[0].id;
  const winner = state.players.find((p) => p.id === winnerId) ?? state.players[0];
  const winnerIsHuman = winner.id === humanId;
  const elapsedSeconds = Math.max(1, Math.round((nowMs - state.startedAtMs) / 1000));
  const winnerElapsedSec = finishTimesSec[winner.id] ?? elapsedSeconds;

  const cardsLeftByPlayer = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    f4tUserId: p.f4tUserId,
    count: p.hand.length,
    value: calculateHandPoints(p.hand),
  }));

  const isGameOver = state.phase === 'gameover';
  const seriesSummary = getSeriesSummary(seriesStats, state.players);
  const seriesRows = state.players
    .map((p) => {
      const finishRank = getPlayerFinishRank(p.id, finishedOrder, state.players, isGameOver);
      const stat = seriesStats[p.id] ?? { wins: 0, losses: 0 };
      return {
        id: p.id,
        name: p.name,
        f4tUserId: p.f4tUserId,
        wins: stat.wins,
        losses: stat.losses,
        finishRank,
        finishTimeSec: finishRank !== null ? (finishTimesSec[p.id] ?? null) : null,
        cardsLeft: p.hand.length,
      };
    })
    .sort((a, b) => {
      const ra = a.finishRank ?? 99;
      const rb = b.finishRank ?? 99;
      if (ra !== rb) return ra - rb;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.cardsLeft - b.cardsLeft;
    });

  const rawPoints = winner.score;
  const basePoints = state.feverActive ? Math.round(rawPoints / 2) : rawPoints;
  const starsEarned: 0 | 1 | 2 | 3 = winnerIsHuman
    ? computeStarsForWin(rawPoints, winnerElapsedSec)
    : 0;

  // Never mutate real progress when called from a Title demo
  if (state.phase === 'title') {
    return {
      progress,
      summary: {
        winnerId: winner.id,
        winnerName: winner.name,
        winnerF4tUserId: winner.f4tUserId,
        winnerIsHuman,
        winnerElapsedSec,
        pointsEarned: rawPoints,
        basePoints,
        feverBonus: state.feverActive,
        starsEarned,
        isNewBest: false,
        wonWithWild: state.wonWithWild,
        unoCatchesThisMatch: state.unoCatchesByHuman,
        elapsedSeconds: winnerElapsedSec,
        cardsLeftByPlayer,
        seriesRows,
        totalSeriesMatches: seriesSummary.totalMatches,
        seriesLeaderNames: seriesSummary.leaders.map((p) => p.name),
        seriesTopWins: seriesSummary.topWins,
        newlyUnlockedBadges: [],
        modeKey,
        rankTitle: getRankTitle(progress.totalWins),
        streakAfter: progress.winStreak,
      },
    };
  }

  const nextStreak = winnerIsHuman ? progress.winStreak + 1 : 0;
  const nextWins = progress.totalWins + (winnerIsHuman ? 1 : 0);
  const nextGames = progress.totalGames + 1;
  const isNewBest = winnerIsHuman && rawPoints > progress.bestScore;
  const nextBest = isNewBest ? rawPoints : progress.bestScore;
  const nextCatches = progress.unoCatches + state.unoCatchesByHuman;
  const nextWildFinishes = progress.wildFinishes + (winnerIsHuman && state.wonWithWild ? 1 : 0);
  const nextStarsByMode = {
    ...progress.starsByMode,
    [modeKey]: Math.max(progress.starsByMode[modeKey] ?? 0, starsEarned),
  };

  const unlocked = new Set(progress.unlockedBadges);
  const newlyUnlockedBadges: string[] = [];
  const checkUnlock = (id: string, condition: boolean) => {
    if (condition && !unlocked.has(id)) {
      unlocked.add(id);
      newlyUnlockedBadges.push(id);
    }
  };

  checkUnlock('first_win', nextWins >= 1);
  checkUnlock('quick_catch', nextCatches >= 1);
  checkUnlock('hot_streak', nextStreak >= 3);
  checkUnlock('wild_finish', nextWildFinishes >= 1);
  checkUnlock(
    'all_tables',
    nextStarsByMode['2p'] >= 1 && nextStarsByMode['3p'] >= 1 && nextStarsByMode['4p'] >= 1
  );

  const nextProgress: ProgressData = {
    ...progress,
    bestScore: nextBest,
    totalWins: nextWins,
    totalGames: nextGames,
    winStreak: nextStreak,
    bestStreak: Math.max(progress.bestStreak, nextStreak),
    unoCatches: nextCatches,
    wildFinishes: nextWildFinishes,
    starsByMode: nextStarsByMode,
    unlockedBadges: Array.from(unlocked),
  };

  return {
    progress: nextProgress,
    summary: {
      winnerId: winner.id,
      winnerName: winner.name,
      winnerF4tUserId: winner.f4tUserId,
      winnerIsHuman,
      winnerElapsedSec,
      pointsEarned: rawPoints,
      basePoints,
      feverBonus: state.feverActive,
      starsEarned,
      isNewBest,
      wonWithWild: state.wonWithWild,
      unoCatchesThisMatch: state.unoCatchesByHuman,
      elapsedSeconds: winnerElapsedSec,
      cardsLeftByPlayer,
      seriesRows,
      totalSeriesMatches: seriesSummary.totalMatches,
      seriesLeaderNames: seriesSummary.leaders.map((p) => p.name),
      seriesTopWins: seriesSummary.topWins,
      newlyUnlockedBadges,
      modeKey,
      rankTitle: getRankTitle(nextWins),
      streakAfter: nextStreak,
    },
  };
}

export function getTotalStars(progress: ProgressData): number {
  return (
    (progress.starsByMode['2p'] ?? 0) +
    (progress.starsByMode['3p'] ?? 0) +
    (progress.starsByMode['4p'] ?? 0) +
    (progress.starsByMode.room ?? 0)
  );
}
