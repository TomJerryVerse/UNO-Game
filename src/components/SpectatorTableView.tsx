import React, { useEffect, useMemo, useState } from 'react';
import type {
  Card,
  FlyingCardAnim,
  GameEventBanner,
  GameState,
  PlayerState,
  SeriesPlayerStat,
} from '../game/types';
import {
  formatOrdinalRank,
  getPlayerFinishRank,
  getSeriesSummary,
  getTopDiscard,
} from '../game/rules';
import { SUIT_PALETTE, UnoCardSvg } from './UnoCardSvg';
import { F4TAvatar, F4TName } from './F4TProfile';
import { TableFxLayer } from './TableFxLayer';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Eye,
  LogOut,
  RotateCcw,
  RotateCw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface FloatingReaction {
  id: number;
  emoji: string;
  senderName: string;
  leftPct: number;
  driftPx: number;
}

export interface LiveMoveItem {
  id: number;
  text: string;
  tone: GameEventBanner['tone'];
}

export const SPECTATOR_EMOJIS = ['🔥', '👏', '😂', '😱', '🎉'] as const;

interface SpectatorTableViewProps {
  gameState: GameState;
  seriesStats: Record<string, SeriesPlayerStat>;
  watcherCount?: number;
  inFree4Talk: boolean;
  muted: boolean;
  flyingCards: FlyingCardAnim[];
  confettiBurstKey: number;
  discardPopKey: number;
  reactions: FloatingReaction[];
  moveFeed?: LiveMoveItem[];
  myFinishRank: number | null;
  showResultsButton?: boolean;
  onShowResults?: () => void;
  onReact: (emoji: string) => void;
  onToggleMute: () => void;
  onLeave: () => void;
}

function getBroadcastSeatSlot(
  playerIndex: number,
  total: number
): 'bottom' | 'left' | 'top' | 'right' {
  if (total <= 2) return playerIndex === 0 ? 'bottom' : 'top';
  if (total === 3) {
    if (playerIndex === 0) return 'bottom';
    if (playerIndex === 1) return 'left';
    return 'right';
  }
  if (playerIndex === 0) return 'bottom';
  if (playerIndex === 1) return 'left';
  if (playerIndex === 2) return 'top';
  return 'right';
}

function getPodiumBadgeStyle(rank: number): string {
  if (rank === 1) return 'bg-[#F4BE2A] text-[#14161C]';
  if (rank === 2) return 'bg-[#D7DEE8] text-[#1E293B]';
  if (rank === 3) return 'bg-[#E5A970] text-[#3B1F06]';
  return 'bg-[#64748B] text-white';
}

function formatElapsedClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(rem)}`;
  return `${m}:${pad(rem)}`;
}

export const SpectatorTableView: React.FC<SpectatorTableViewProps> = ({
  gameState,
  seriesStats,
  inFree4Talk,
  muted,
  flyingCards,
  confettiBurstKey,
  discardPopKey,
  reactions,
  myFinishRank,
  showResultsButton = false,
  onShowResults,
  onReact,
  onToggleMute,
  onLeave,
}) => {
  const [boardExpanded, setBoardExpanded] = useState(true);
  const [mobileBoardOpen, setMobileBoardOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - gameState.startedAtMs) / 1000))
  );

  // Live ticking elapsed match duration (freezes once the round ends)
  useEffect(() => {
    const computeFrozenSec = (): number | null => {
      if (gameState.phase !== 'gameover') return null;
      const times = Object.values(gameState.finishTimesSec ?? {});
      if (times.length > 0) return Math.max(...times);
      return Math.max(0, Math.floor((Date.now() - gameState.startedAtMs) / 1000));
    };

    const frozen = computeFrozenSec();
    if (frozen !== null) {
      setElapsedSec(frozen);
      return;
    }

    const update = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - gameState.startedAtMs) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [gameState.finishTimesSec, gameState.matchId, gameState.phase, gameState.startedAtMs]);

  useEffect(() => {
    if (!mobileBoardOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileBoardOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileBoardOpen]);

  const finishedOrder = gameState.finishedOrder ?? [];
  const activeSeriesStats = gameState.seriesStats ?? seriesStats;
  const isGameOver = gameState.phase === 'gameover';
  const currentTurnPlayer = gameState.players[gameState.currentPlayerIndex];
  const topDiscard: Card = getTopDiscard(gameState);
  const activeSuitPal = SUIT_PALETTE[gameState.activeColor];
  const useF4tTurnName = Boolean(inFree4Talk && currentTurnPlayer?.f4tUserId);
  const seriesSummary = useMemo(
    () => getSeriesSummary(activeSeriesStats, gameState.players),
    [activeSeriesStats, gameState.players]
  );
  const currentMatchNumber = isGameOver
    ? Math.max(1, seriesSummary.totalMatches)
    : seriesSummary.totalMatches + 1;

  const seats = useMemo(() => {
    const map: Partial<Record<'bottom' | 'left' | 'top' | 'right', PlayerState>> = {};
    gameState.players.forEach((p, idx) => {
      map[getBroadcastSeatSlot(idx, gameState.players.length)] = p;
    });
    return map;
  }, [gameState.players]);

  const scoreboardRows = useMemo(() => {
    return gameState.players
      .map((p) => {
        const finishRank = getPlayerFinishRank(p.id, finishedOrder, gameState.players, isGameOver);
        const stat = activeSeriesStats[p.id] ?? { wins: 0, losses: 0 };
        const isTurn =
          finishRank === null &&
          currentTurnPlayer?.id === p.id &&
          gameState.phase === 'playing';
        return {
          player: p,
          finishRank,
          isTurn,
          wins: stat.wins,
          losses: stat.losses,
        };
      })
      .sort((a, b) => {
        const ra = a.finishRank ?? 99;
        const rb = b.finishRank ?? 99;
        if (ra !== rb) return ra - rb;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return a.player.hand.length - b.player.hand.length;
      });
  }, [activeSeriesStats, currentTurnPlayer?.id, finishedOrder, gameState.phase, gameState.players, isGameOver]);

  const renderScoreboardRows = () => (
    <>
      {seriesSummary.totalMatches > 0 && seriesSummary.leaders.length > 0 && (
        <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-[#F4BE2A]/35 bg-[#2A2611]/75 px-2 py-1 text-[10px] font-bold text-[#FFD859]">
          <Crown className="h-3 w-3 shrink-0 fill-[#F4BE2A] text-[#FFD859]" />
          <span className="truncate">
            {seriesSummary.leaders.length === 1
              ? `1st: ${seriesSummary.leaders[0].name} (${seriesSummary.topWins}W/${seriesSummary.totalMatches})`
              : `Tie: ${seriesSummary.leaders.map((p) => p.name).join(' & ')} (${seriesSummary.topWins}W)`}
          </span>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {scoreboardRows.map(({ player, finishRank, isTurn, wins, losses }) => {
          const useF4tRowName = Boolean(inFree4Talk && player.f4tUserId);
          const isUno = finishRank === null && player.hand.length === 1;
          return (
            <div
              key={player.id}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                finishRank === 1
                  ? 'border-[#F4BE2A]/60 bg-[#2A2611]/75'
                  : finishRank !== null
                  ? 'border-[#FFF9EE]/12 bg-[#0E4438]/75'
                  : isTurn
                  ? 'border-[#FFD859]/80 bg-[#125344]/95'
                  : 'border-transparent bg-[#0E4438]/65'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                {finishRank !== null ? (
                  <span
                    className={`inline-flex w-[26px] shrink-0 items-center justify-center rounded px-1 py-0.5 text-[9px] font-bold tabular-nums leading-none ${getPodiumBadgeStyle(
                      finishRank
                    )}`}
                  >
                    {formatOrdinalRank(finishRank)}
                  </span>
                ) : (
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full border border-[#14161C] ${
                      isTurn ? 'ring-2 ring-[#FFD859]/75' : ''
                    }`}
                    style={{ backgroundColor: player.avatarColor }}
                  />
                )}
                {useF4tRowName ? (
                  <F4TName
                    f4tUserId={player.f4tUserId}
                    inFree4Talk={inFree4Talk}
                    fallbackName={player.name}
                    className="h-[15px] flex-1 min-w-0 text-[10px] font-bold text-[#FFF9EE]"
                    color="#FFF9EE"
                    fontSize="10px"
                    fontWeight="700"
                    lineHeight="15px"
                  />
                ) : (
                  <span className="truncate text-[#FFF9EE]">{player.name}</span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                {finishRank === null && (
                  <span
                    className={`rounded px-1 py-0.5 text-[9px] font-bold leading-none ${
                      isUno
                        ? 'bg-[#E13B33] text-white'
                        : 'bg-[#072821]/85 text-[#FFF9EE]/80'
                    }`}
                  >
                    {isUno ? 'UNO!' : `${player.hand.length}c`}
                  </span>
                )}
                <span className="text-[10px]">
                  <span className="text-[#4ADE80]">{wins}W</span>
                  <span className="mx-0.5 text-[#FFF9EE]/30">·</span>
                  <span className="text-[#FF958F]">{losses}L</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );

  const renderSeat = (
    player: PlayerState | undefined,
    position: 'bottom' | 'left' | 'top' | 'right',
    compactMobilePair = false
  ) => {
    if (!player) return null;
    const finishRank = getPlayerFinishRank(player.id, finishedOrder, gameState.players, isGameOver);
    const isFinished = finishRank !== null;
    const isTurn =
      !isFinished &&
      currentTurnPlayer?.id === player.id &&
      gameState.phase === 'playing';
    const stat = activeSeriesStats[player.id] ?? { wins: 0, losses: 0 };
    const hasRecord = stat.wins > 0 || stat.losses > 0;
    const maxFanCards = isFinished
      ? 0
      : Math.min(player.hand.length, position === 'top' || position === 'bottom' ? 7 : 5);
    const isDangerUno = !isFinished && player.hand.length === 1;
    const useF4tSeatName = Boolean(inFree4Talk && player.f4tUserId);

    return (
      <div
        className={`relative flex flex-col items-center gap-1 ${
          compactMobilePair ? 'min-w-0 flex-1 max-w-[172px]' : ''
        }`}
      >
        <div
          className={`relative flex items-center gap-2 rounded-2xl border-[2.5px] transition-all sp-seat-box ${
            compactMobilePair
              ? 'w-full min-w-0 px-2 py-1.5'
              : 'min-w-[136px] sm:min-w-[160px] px-2.5 py-1.5 sm:px-3 sm:py-2'
          } ${
            isFinished
              ? 'border-[#F4BE2A] bg-[#FFF9EE] text-[#14161C] shadow-[0_5px_0_#14161C,0_0_20px_rgba(244,190,42,0.34)]'
              : isTurn
              ? 'border-[#FFD859] bg-[#FFF9EE] text-[#14161C] scale-[1.03] sm:scale-[1.05] shadow-[0_5px_0_#14161C,0_0_26px_rgba(255,216,89,0.52)]'
              : 'border-[#14161C] bg-[#FFF9EE]/95 text-[#14161C] shadow-[0_4px_0_#14161C]'
          }`}
        >
          {isTurn && (
            <span
              className={`absolute -top-3 z-20 rounded-md border-2 border-[#14161C] bg-[#F4BE2A] px-2 py-0.5 font-display text-[9px] font-bold uppercase tracking-wider text-[#14161C] shadow-[0_2px_0_#14161C] ${
                isDangerUno ? 'left-2' : 'left-1/2 -translate-x-1/2'
              }`}
            >
              Turn
            </span>
          )}
          {isDangerUno && (
            <span className="uno-ready-pulse absolute -right-2 -top-2.5 z-20 rounded-md border-2 border-[#14161C] bg-[#E13B33] px-1.5 py-0.5 font-display text-[9px] font-bold leading-none text-white">
              UNO!
            </span>
          )}
          {isFinished && finishRank !== null && (
            <span
              className={`absolute -top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-0.5 rounded-md border-2 border-[#14161C] px-2 py-0.5 font-display text-[10px] font-bold leading-none shadow-[0_2px_0_#14161C] whitespace-nowrap ${getPodiumBadgeStyle(
                finishRank
              )}`}
            >
              {finishRank === 1 && <Trophy className="h-3 w-3 fill-[#14161C] text-[#14161C]" />}
              {formatOrdinalRank(finishRank)}
            </span>
          )}

          <F4TAvatar
            f4tUserId={player.f4tUserId}
            inFree4Talk={inFree4Talk}
            fallbackText={player.avatarInitial}
            bgColor={player.avatarColor}
            className="sp-seat-avatar h-8 w-8 sm:h-10 sm:w-10 shrink-0 text-xs sm:text-sm text-[#14161C]"
          />
          <div className="min-w-0 flex-1 leading-tight">
            {useF4tSeatName ? (
              <F4TName
                f4tUserId={player.f4tUserId}
                inFree4Talk={inFree4Talk}
                fallbackName={player.name}
                className="h-[17px] w-full max-w-[96px] text-xs font-bold text-[#14161C]"
                color="#14161C"
                fontSize="12px"
                fontWeight="700"
                lineHeight="17px"
              />
            ) : (
              <div className="truncate text-xs sm:text-[13px] font-bold text-[#14161C]">
                {player.name}
              </div>
            )}
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-bold tabular-nums whitespace-nowrap">
              {isFinished ? (
                <span className="text-[#169C54]">Finished</span>
              ) : (
                <span className={isDangerUno ? 'text-[#C83730]' : 'text-[#5C4B38]'}>
                  {player.hand.length} {player.hand.length === 1 ? 'card' : 'cards'}
                </span>
              )}
              {hasRecord && !compactMobilePair && (
                <span className="rounded bg-[#EFE3CA] px-1 py-px text-[9px] font-bold text-[#14161C]">
                  {stat.wins}W·{stat.losses}L
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Keep consistent vertical slot height across all seats */}
        <div className="sp-hide-fan ls-hide-fan flex min-h-[26px] sm:min-h-[34px] items-center justify-center">
          {maxFanCards > 0 &&
            Array.from({ length: maxFanCards }).map((_, i) => {
              const offset = i - (maxFanCards - 1) / 2;
              return (
                <div
                  key={i}
                  className="h-[24px] w-[17px] sm:h-[32px] sm:w-[22px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
                  style={{
                    marginLeft: i === 0 ? 0 : '-9px',
                    transform: `rotate(${offset * 6}deg) translateY(${Math.abs(offset) * 1.1}px)`,
                  }}
                >
                  <UnoCardSvg faceDown />
                </div>
              );
            })}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`felt-table safe-table-pad relative flex h-full w-full flex-col justify-between overflow-hidden sm:px-5 sm:py-3 ${
        gameState.feverActive ? 'fever-frame' : ''
      }`}
    >
      {/* Floating Top-Left Combined Timer + Scoreboard (does NOT shift the centered table!) */}
      <div className="pointer-events-auto absolute left-2 top-2 sm:left-4 sm:top-3 z-30">
        {/* Desktop (lg+): Combined Timer + Collapsible Scoreboard Panel */}
        <div className="hidden lg:block w-[224px] overflow-hidden rounded-2xl border-2 border-[#14161C] bg-[#072821]/92 shadow-[0_5px_0_rgba(0,0,0,0.36)]">
          <button
            type="button"
            onClick={() => setBoardExpanded((v) => !v)}
            aria-expanded={boardExpanded}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer hover:bg-[#0E4438]/65 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tabular-nums text-[#FFD859]">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#FFD859]" />
              <span>{formatElapsedClock(elapsedSec)}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="rounded bg-[#0E4438] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider tabular-nums text-[#FFF9EE]/90">
                Match #{currentMatchNumber}
              </span>
              {boardExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-[#FFF9EE]/70" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[#FFF9EE]/70" />
              )}
            </span>
          </button>
          {boardExpanded && (
            <div className="border-t border-[#FFF9EE]/10 px-2 pb-2 pt-1.5">
              {renderScoreboardRows()}
            </div>
          )}
        </div>

        {/* Mobile / Tablet (< lg): Compact Timer + Scoreboard Toggle Chip */}
        <button
          type="button"
          onClick={() => setMobileBoardOpen((v) => !v)}
          aria-expanded={mobileBoardOpen}
          aria-label="Toggle timer and scoreboard"
          className="tactile-btn flex lg:hidden h-9 items-center gap-1.5 rounded-xl border-2 border-[#14161C] bg-[#072821]/94 px-2.5 text-xs font-bold tabular-nums text-[#FFD859] shadow-[0_3px_0_rgba(0,0,0,0.35)] cursor-pointer"
        >
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#FFD859]" />
          <span>{formatElapsedClock(elapsedSec)}</span>
          <span className="h-3 w-px bg-[#FFF9EE]/20" aria-hidden="true" />
          <span className="text-[10px] font-bold uppercase tracking-wide text-[#FFF9EE]/90">
            #{currentMatchNumber}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-[#FFF9EE]/75 transition-transform ${mobileBoardOpen ? 'rotate-180' : ''}`} />
        </button>

        {/* Mobile / Tablet Dropdown Scoreboard Card */}
        {mobileBoardOpen && (
          <>
            <div
              className="fixed inset-0 z-20 lg:hidden"
              onClick={() => setMobileBoardOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-30 mt-2 w-[240px] max-w-[84vw] rounded-2xl border-2 border-[#14161C] bg-[#072821]/96 p-2.5 shadow-[0_7px_0_rgba(0,0,0,0.45)] lg:hidden">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFD859]">
                  Scoreboard · Match #{currentMatchNumber}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileBoardOpen(false)}
                  aria-label="Close scoreboard"
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-[#14161C] bg-[#EFE3CA] text-[#14161C] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {renderScoreboardRows()}
            </div>
          </>
        )}
      </div>

      {/* Floating Top-Right Action Buttons (does NOT shift the centered table!) */}
      <div className="pointer-events-auto absolute right-2 top-2 sm:right-4 sm:top-3 z-30 flex items-center gap-1.5">
        {showResultsButton && onShowResults && (
          <button
            type="button"
            onClick={onShowResults}
            className="tactile-btn flex h-9 items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] px-2.5 font-display text-xs font-bold text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>Results</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute your audio' : 'Mute your audio'}
          title={muted ? 'Sound Off (only for you)' : 'Sound On (only for you)'}
          className={`tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer ${
            muted ? 'bg-[#E13B33] text-white' : 'bg-[#FFF9EE] text-[#14161C] hover:bg-[#FFE9B0]'
          }`}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave Watch Mode"
          className="tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>

      {/* Main Stage: 100% Centered Full-Viewport Table */}
      <div className="sp-stage-gap relative z-10 flex flex-1 min-h-0 w-full items-center justify-center pt-10 pb-2 sm:pt-6">
        <div className="flex h-full max-h-[600px] w-full max-w-[740px] flex-col items-center justify-between gap-1 sm:gap-2">
          {/* Top Seat */}
          <div className="flex items-center justify-center pt-2 sm:pt-3">
            {renderSeat(seats.top, 'top')}
          </div>

          {/* Middle Row: Left Seat · Center Piles · Right Seat */}
          <div className="flex w-full flex-1 items-center justify-center sm:justify-between gap-2 sm:gap-4 md:gap-5 px-1 sm:px-3">
            <div className="hidden sm:flex w-[156px] md:w-[176px] shrink-0 items-center justify-center">
              {renderSeat(seats.left, 'left')}
            </div>

            <div className="relative mx-auto flex flex-col items-center justify-center">
              <div
                className={`sp-ring ls-ring pointer-events-none absolute h-[168px] w-[168px] sm:h-[228px] sm:w-[228px] rounded-full border-[3px] border-dashed transition-colors duration-300 ${
                  gameState.direction === 1 ? 'ring-cw' : 'ring-ccw'
                }`}
                style={{ borderColor: `${activeSuitPal.main}BB` }}
                aria-hidden="true"
              />
              <div
                className="sp-spot ls-spot pointer-events-none absolute h-[136px] w-[136px] sm:h-[192px] sm:w-[192px] rounded-full opacity-25 transition-colors duration-300"
                style={{ backgroundColor: activeSuitPal.main }}
                aria-hidden="true"
              />

              <div className="relative mb-2 inline-flex items-center gap-1 rounded-full border border-[#14161C]/70 bg-[#072821]/92 px-2.5 py-0.5 text-[10px] font-bold text-[#FFF9EE]/95 shadow-[0_2px_0_rgba(0,0,0,0.3)]">
                {gameState.direction === 1 ? (
                  <RotateCw className="h-3 w-3 text-[#FFD859]" />
                ) : (
                  <RotateCcw className="h-3 w-3 text-[#FFD859]" />
                )}
                <span>{gameState.direction === 1 ? 'Clockwise' : 'Counter'}</span>
              </div>

              {/* Perfectly aligned piles with DECK count tucked cleanly underneath draw pile */}
              <div className="relative flex items-center gap-3.5 sm:gap-5 pb-4">
                <div className="relative">
                  <div className="sp-pile ls-pile relative h-[94px] w-[66px] sm:h-[126px] sm:w-[88px] rounded-[11px] shadow-[0_6px_0_rgba(0,0,0,0.45)]">
                    <span
                      className="pointer-events-none absolute -bottom-1.5 -right-1.5 inset-0 rounded-[12px] border-2 border-[#14161C] bg-[#2D2F3B]"
                      aria-hidden="true"
                    />
                    <UnoCardSvg faceDown className="relative" />
                  </div>
                  <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-[#14161C]/70 bg-[#072821]/94 px-1.5 py-0.5 text-[9px] font-bold tabular-nums tracking-wider text-[#FFF9EE]/90 shadow-[0_2px_0_rgba(0,0,0,0.3)]">
                    DECK · {gameState.drawPile.length}
                  </span>
                </div>

                <div
                  key={discardPopKey}
                  className="discard-pop sp-pile ls-pile relative h-[94px] w-[66px] sm:h-[126px] sm:w-[88px] drop-shadow-[0_10px_18px_rgba(0,0,0,0.48)]"
                  style={{ '--disc-rot': `${((gameState.turnNumber % 5) - 2) * 3}deg` } as React.CSSProperties}
                >
                  <UnoCardSvg
                    card={topDiscard}
                    chosenColor={topDiscard.color === 'wild' ? gameState.activeColor : undefined}
                  />
                </div>
              </div>
            </div>

            <div className="hidden sm:flex w-[156px] md:w-[176px] shrink-0 items-center justify-center">
              {renderSeat(seats.right, 'right')}
            </div>
          </div>

          {/* Mobile Side Seats Row (fits smoothly 2-up even at 320px width) */}
          {(seats.left || seats.right) && (
            <div className="flex sm:hidden w-full items-stretch justify-center gap-2.5 px-1 pt-1">
              {seats.left && renderSeat(seats.left, 'left', true)}
              {seats.right && renderSeat(seats.right, 'right', true)}
            </div>
          )}

          {/* Bottom Seat (ALWAYS visible so Player 0 never disappears) */}
          <div className="flex items-center justify-center pb-1">
            {renderSeat(seats.bottom, 'bottom')}
          </div>
        </div>
      </div>

      {/* Floating Live Emoji Reaction Bubbles — dead center over the full table */}
      <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="emoji-float absolute bottom-20 flex flex-col items-center gap-0.5"
            style={
              {
                left: `${r.leftPct}%`,
                '--ex': `${r.driftPx}px`,
              } as React.CSSProperties
            }
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#14161C] bg-[#FFF9EE]/95 text-xl shadow-[0_3px_0_rgba(0,0,0,0.35)]">
              {r.emoji}
            </span>
            {r.senderName && (
              <span className="max-w-[72px] truncate rounded-full border border-[#14161C]/70 bg-[#072821]/90 px-1.5 py-px text-[9px] font-bold text-[#FFD859]">
                {r.senderName}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Flying cards, confetti & event banner — dead center on the full viewport (hidden behind GameOverModal) */}
      <TableFxLayer
        flyingCards={flyingCards}
        eventBanner={isGameOver ? null : gameState.lastEvent}
        confettiBurstKey={confettiBurstKey}
        inFree4Talk={inFree4Talk}
        bannerTopClassName="top-[30%] sm:top-[28%]"
      />

      {/* Interactive Bottom Spectator Dock — dead center below the table */}
      <footer className="relative z-20 flex w-full items-center justify-center pb-0.5 sm:pb-1">
        <div className="sp-dock flex max-w-[96vw] flex-wrap items-center justify-center gap-x-2.5 gap-y-2 rounded-2xl border-[2.5px] border-[#14161C] bg-[#072821]/95 px-3 py-2 sm:px-4 shadow-[0_5px_0_rgba(0,0,0,0.45)]">
          {/* Cluster 1: Turn / Winner Status */}
          <div className="flex items-center gap-1 text-xs font-bold text-[#FFF9EE] whitespace-nowrap">
            {myFinishRank !== null ? (
              <>
                <span
                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${getPodiumBadgeStyle(
                    myFinishRank
                  )}`}
                >
                  {myFinishRank === 1 && <Trophy className="h-3 w-3" />}
                  {formatOrdinalRank(myFinishRank)}
                </span>
                <span className="ml-1 text-[#FFD859]">
                  {isGameOver ? 'Round over' : 'Watching'}
                </span>
              </>
            ) : isGameOver ? (
              <>
                <Trophy className="h-3.5 w-3.5 text-[#FFD859]" />
                <span className="text-[#FFD859]">Round over</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 shrink-0 text-[#FFD859]" />
                <span className="hidden sm:inline text-[#FFF9EE]/75">Watching</span>
                <span className="hidden sm:inline text-[#FFF9EE]/40">·</span>
                {useF4tTurnName ? (
                  <span className="inline-flex items-center text-[#FFD859]">
                    <F4TName
                      f4tUserId={currentTurnPlayer?.f4tUserId}
                      inFree4Talk={inFree4Talk}
                      fallbackName={currentTurnPlayer?.name ?? 'Player'}
                      className="h-[17px] w-[72px] text-xs font-bold text-[#FFD859]"
                      color="#FFD859"
                      fontSize="12px"
                      fontWeight="700"
                      lineHeight="17px"
                      textAlign="right"
                    />
                    <span>&apos;s turn</span>
                  </span>
                ) : (
                  <span className="text-[#FFD859]">
                    {currentTurnPlayer?.name ?? 'Player'}&apos;s turn
                  </span>
                )}
              </>
            )}
          </div>

          <span className="hidden sm:inline h-5 w-px bg-[#FFF9EE]/15" aria-hidden="true" />

          {/* Cluster 2: Emoji Reactions */}
          <div className="flex items-center gap-1.5">
            {SPECTATOR_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onReact(emoji)}
                aria-label={`React ${emoji}`}
                className="tactile-btn flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-base sm:text-lg shadow-[0_2px_0_#14161C] cursor-pointer transition-transform hover:-translate-y-0.5 hover:scale-105 hover:bg-[#FFE9B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD859]"
              >
                {emoji}
              </button>
            ))}
          </div>

          <span className="hidden sm:inline h-5 w-px bg-[#FFF9EE]/15" aria-hidden="true" />

          {/* Cluster 3: Leave Button */}
          <button
            type="button"
            onClick={onLeave}
            className="tactile-btn inline-flex items-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] px-3 py-1.5 font-display text-xs font-bold text-[#14161C] shadow-[0_2px_0_#14161C] cursor-pointer hover:bg-[#EFE3CA]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
