import React, { useState } from 'react';
import type { BadgeDef, ProgressData, RoundSummary } from '../game/types';
import { BADGE_DEFS, getRankTitle, getTotalStars, RANK_TITLES } from '../game/progress';
import { formatOrdinalRank } from '../game/rules';
import { UnoCardSvg } from './UnoCardSvg';
import { F4TName } from './F4TProfile';
import {
  BookOpen,
  Check,
  Copy,
  Crown,
  Flame,
  Home,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';

function renderBadgeIcon(icon: BadgeDef['icon'], unlocked: boolean) {
  const cls = `h-5 w-5 ${unlocked ? 'text-[#14161C]' : 'text-[#8C7E68]'}`;
  if (icon === 'trophy') return <Trophy className={cls} />;
  if (icon === 'zap') return <Zap className={cls} />;
  if (icon === 'flame') return <Flame className={cls} />;
  if (icon === 'sparkles') return <Sparkles className={cls} />;
  return <Crown className={cls} />;
}

/* ───────────── PAUSE MODAL ───────────── */
export const PauseModal: React.FC<{
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  isRoomMatch?: boolean;
  isOwner?: boolean;
  onBackToLobby?: () => void;
}> = ({ onResume, onRestart, onTitle, isRoomMatch = false, isOwner = true, onBackToLobby }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/65 p-3 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-label="Game Paused"
  >
    <div className="my-auto max-h-[88dvh] w-full max-w-[330px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 sm:p-5 text-[#14161C] shadow-[0_8px_0_#14161C]">
      <h2 className="font-display text-3xl font-bold text-center">Paused</h2>
      <div className="mt-5 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="tactile-btn flex items-center justify-center gap-2 rounded-xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-3 font-display text-lg font-bold shadow-[0_4px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
        >
          <Play className="h-5 w-5 fill-[#14161C]" />
          Resume
        </button>
        {(!isRoomMatch || isOwner) && (
          <button
            type="button"
            onClick={onRestart}
            className="tactile-btn flex items-center justify-center gap-2 rounded-xl border-[3px] border-[#14161C] bg-[#169C54] py-2.5 font-display text-base font-bold text-white shadow-[0_4px_0_#14161C] cursor-pointer hover:brightness-105"
          >
            <RotateCcw className="h-4 w-4" />
            Restart Match
          </button>
        )}
        {isRoomMatch && isOwner && onBackToLobby && (
          <button
            type="button"
            onClick={onBackToLobby}
            className="tactile-btn flex items-center justify-center gap-2 rounded-xl border-[3px] border-[#14161C] bg-[#1E6FD9] py-2.5 font-display text-base font-bold text-white shadow-[0_4px_0_#14161C] cursor-pointer hover:brightness-110"
          >
            <Home className="h-4 w-4" />
            Back to Lobby
          </button>
        )}
        <button
          type="button"
          onClick={onTitle}
          className="tactile-btn flex items-center justify-center gap-2 rounded-xl border-[3px] border-[#14161C] bg-[#EFE3CA] py-2.5 font-display text-base font-bold text-[#14161C] shadow-[0_4px_0_#14161C] cursor-pointer hover:bg-[#E5D4B3]"
        >
          <Home className="h-4 w-4" />
          {isRoomMatch ? 'Leave Room' : 'Main Menu'}
        </button>
      </div>
    </div>
  </div>
);

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}m` : `${m}m ${rem}s`;
}

function getPodiumBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-[#F4BE2A] text-[#14161C] border border-[#14161C]/30';
  if (rank === 2) return 'bg-[#D7DEE8] text-[#1E293B] border border-[#64748B]/30';
  if (rank === 3) return 'bg-[#E5A970] text-[#3B1F06] border border-[#92400E]/30';
  return 'bg-[#EFE3CA] text-[#5C4B38] border border-[#14161C]/15';
}

/* ───────────── ROUND SUMMARY / VICTORY / DEFEAT MODAL ───────────── */
export const GameOverModal: React.FC<{
  summary: RoundSummary;
  onPlayAgain: () => void;
  onTitle: () => void;
  onClose?: () => void;
  isRoomMatch?: boolean;
  isOwner?: boolean;
  inFree4Talk?: boolean;
  onBackToLobby?: () => void;
}> = ({
  summary,
  onPlayAgain,
  onTitle,
  onClose,
  isRoomMatch = false,
  isOwner = true,
  inFree4Talk = false,
  onBackToLobby,
}) => {
  const won = summary.winnerIsHuman;
  const winTimeText = formatDuration(summary.winnerElapsedSec ?? summary.elapsedSeconds);
  const rows = summary.seriesRows ?? [];
  const totalSeriesMatches = summary.totalSeriesMatches ?? 0;
  const leaderNames = summary.seriesLeaderNames ?? [];
  const topWins = summary.seriesTopWins ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/65 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={won ? 'Victory' : 'Round Complete'}
    >
      <div className="relative my-auto max-h-[86dvh] w-full max-w-[330px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 text-[#14161C] shadow-[0_7px_0_#14161C]">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            title="Close & watch table"
            className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#14161C] bg-[#EFE3CA] text-[#14161C] cursor-pointer hover:bg-[#E5D4B3]"
          >
            <X className="h-4 w-4 stroke-[2.5]" />
          </button>
        )}

        <div className="pr-6 text-center pl-6">
          <div className="flex flex-wrap items-center justify-center gap-1 font-f4t text-[18px] font-bold leading-[24px] text-[#14161C]">
            <Trophy className="h-4 w-4 shrink-0 fill-[#F4BE2A] text-[#14161C]" />
            {won ? (
              <span>You Finished 1st!</span>
            ) : (
              <>
                <F4TName
                  f4tUserId={summary.winnerF4tUserId}
                  inFree4Talk={inFree4Talk}
                  fallbackName={summary.winnerName}
                  className={
                    inFree4Talk && summary.winnerF4tUserId
                      ? 'h-[24px] w-[108px] text-[18px] font-bold text-[#14161C]'
                      : 'h-[24px] max-w-[140px] text-[18px] font-bold text-[#14161C]'
                  }
                  color="#14161C"
                  fontSize="18px"
                  fontWeight="700"
                  lineHeight="24px"
                  textAlign="center"
                  fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
                />
                <span className="inline-flex h-[24px] items-center leading-[24px]">· 1st</span>
              </>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-[#14161C]/20 bg-[#EFE3CA] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#5C4B38]">
              Won in {winTimeText}
            </span>
            {totalSeriesMatches > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#14161C]/20 bg-[#0E4A3C] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#FFD859]">
                {totalSeriesMatches === 1 ? '1 Match' : `${totalSeriesMatches} Matches`}
              </span>
            )}
          </div>
          {totalSeriesMatches >= 2 && leaderNames.length > 0 && (
            <div className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#D97706]/35 bg-[#FFF2C2] px-2 py-0.5 text-[10px] font-bold text-[#593A00]">
              <Crown className="h-3 w-3 shrink-0 fill-[#F4BE2A] text-[#593A00]" />
              <span>
                {leaderNames.length === 1
                  ? `Series 1st: ${leaderNames[0]} (${topWins}W)`
                  : `Series Tie: ${leaderNames.join(' & ')} (${topWins}W)`}
              </span>
            </div>
          )}
        </div>

        {/* 1st / 2nd / 3rd / 4th placements + win/loss tally across continuous matches */}
        <div className="mt-3 divide-y divide-[#14161C]/12 rounded-xl border-2 border-[#14161C] bg-white px-2.5 py-0.5">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-2 py-1.5 text-xs font-bold">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                {row.finishRank !== null ? (
                  <span
                    className={`inline-flex w-[32px] shrink-0 items-center justify-center rounded px-1 py-0.5 text-[9px] font-bold tabular-nums leading-none ${getPodiumBadgeClass(
                      row.finishRank
                    )}`}
                  >
                    {formatOrdinalRank(row.finishRank)}
                  </span>
                ) : (
                  <span className="w-[32px] shrink-0 text-center text-[9px] font-bold text-[#8C7E68]">
                    —
                  </span>
                )}
                <F4TName
                  f4tUserId={row.f4tUserId}
                  inFree4Talk={inFree4Talk}
                  fallbackName={row.name}
                  className={
                    inFree4Talk && row.f4tUserId
                      ? 'h-[18px] w-[108px] text-xs font-bold text-[#14161C]'
                      : 'h-[18px] flex-1 min-w-0 text-xs font-bold text-[#14161C]'
                  }
                  color="#14161C"
                  fontSize="12px"
                  fontWeight="700"
                  lineHeight="18px"
                />
              </div>
              <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                {row.finishTimeSec !== null && (
                  <span className="text-[10px] font-semibold text-[#8C7E68]">
                    {formatDuration(row.finishTimeSec)}
                  </span>
                )}
                <span className="text-[11px] font-bold">
                  <span className="text-[#169C54]">{row.wins}W</span>
                  <span className="mx-0.5 text-[#A89A82]">·</span>
                  <span className="text-[#C83730]">{row.losses}L</span>
                </span>
              </div>
            </div>
          ))}
        </div>

        {isRoomMatch && !isOwner ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <div className="rounded-lg border border-[#14161C]/25 bg-[#EFE3CA] px-2.5 py-1.5 text-center text-[11px] font-bold text-[#5C4B38]">
              Waiting for Host to rematch…
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="tactile-btn flex items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] py-2 font-display text-xs font-bold text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
                >
                  Close
                </button>
              )}
              <button
                type="button"
                onClick={onTitle}
                className={`tactile-btn flex items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-white py-2 font-display text-xs font-bold text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#EFE3CA] ${
                  onClose ? '' : 'col-span-2'
                }`}
              >
                <Home className="h-3.5 w-3.5" />
                Leave
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={isRoomMatch && onBackToLobby ? onBackToLobby : onTitle}
              className="tactile-btn flex items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] py-2.5 font-display text-sm font-bold shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#E5D4B3]"
            >
              <Home className="h-4 w-4" />
              {isRoomMatch && onBackToLobby ? 'Lobby' : 'Menu'}
            </button>
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="tactile-btn flex items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] py-2.5 font-display text-sm font-bold shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
            >
              <RotateCcw className="h-4 w-4" />
              Rematch
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ───────────── TROPHIES & STATS MODAL ───────────── */
export const TrophiesModal: React.FC<{
  progress: ProgressData;
  onClose: () => void;
}> = ({ progress, onClose }) => {
  const rankTitle = getRankTitle(progress.totalWins);
  const totalStars = getTotalStars(progress);
  const nextRank = RANK_TITLES.find((t) => t.minWins > progress.totalWins);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trophies and Stats"
    >
      <div className="relative my-auto max-h-[88dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 sm:p-5 text-[#14161C] shadow-[0_8px_0_#14161C]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Trophies"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] cursor-pointer hover:bg-[#E5D4B3]"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-bold">Trophies &amp; Rank</h2>
        <p className="text-xs font-bold text-[#66523D]">
          {rankTitle}
          {nextRank ? ` · ${nextRank.minWins - progress.totalWins} more wins to ${nextRank.title}` : ' · Max Rank!'}
        </p>

        <div className="mt-4 grid grid-cols-4 gap-2">
          <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-2 text-center">
            <div className="font-display text-lg font-bold tabular-nums">{progress.bestScore}</div>
            <div className="text-[10px] font-bold uppercase text-[#66523D]">Best</div>
          </div>
          <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-2 text-center">
            <div className="font-display text-lg font-bold tabular-nums">{progress.totalWins}</div>
            <div className="text-[10px] font-bold uppercase text-[#66523D]">Wins</div>
          </div>
          <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-2 text-center">
            <div className="font-display text-lg font-bold tabular-nums">{progress.bestStreak}</div>
            <div className="text-[10px] font-bold uppercase text-[#66523D]">Best Run</div>
          </div>
          <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-2 text-center">
            <div className="font-display text-lg font-bold tabular-nums">{totalStars}</div>
            <div className="text-[10px] font-bold uppercase text-[#66523D]">Stars</div>
          </div>
        </div>

        <h3 className="mt-4 mb-2 font-display text-base font-bold">Badges</h3>
        <div className="flex flex-col gap-2">
          {BADGE_DEFS.map((badge) => {
            const unlocked = progress.unlockedBadges.includes(badge.id);
            return (
              <div
                key={badge.id}
                className={`flex items-center gap-3 rounded-xl border-2 border-[#14161C] p-2.5 ${
                  unlocked ? 'bg-[#FFF0B8]' : 'bg-[#EFE7D6] opacity-75'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] ${
                    unlocked ? 'bg-[#F4BE2A]' : 'bg-[#DDD3C0]'
                  }`}
                >
                  {renderBadgeIcon(badge.icon, unlocked)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold leading-tight">{badge.title}</div>
                  <div className="text-xs text-[#5C4B38]">{badge.description}</div>
                </div>
                {unlocked && <Check className="h-5 w-5 shrink-0 text-[#169C54]" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ───────────── FREE4TALK PUBLISH GUIDE MODAL ───────────── */
const APP_NAME = 'UNO';
const APP_DESC =
  'Fast UNO-style card game for Free4Talk rooms & solo bots. Match colors, play Wild +4, slam UNO!, earn streaks & badges.';

const EMAIL_TEMPLATE = `App Name: ${APP_NAME}
App Description: ${APP_DESC}
GitHub Username: [your-github-username]
GitHub Repository: [your-repo-name]
App Path: /
Live URL: https://[your-github-username].github.io/[your-repo-name]/
Contact Email: [your-reply-email]`;

export const PublishGuideModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(EMAIL_TEMPLATE).then(done).catch(done);
    } else {
      const ta = document.createElement('textarea');
      ta.value = EMAIL_TEMPLATE;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
      done();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Free4Talk Publish Guide"
    >
      <div className="relative my-auto max-h-[88dvh] w-full max-w-[460px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 sm:p-5 text-[#14161C] shadow-[0_8px_0_#14161C]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Publish Guide"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] cursor-pointer hover:bg-[#E5D4B3]"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-bold pr-10">Free4Talk Publish Guide</h2>

        {/* Exact 48x48 Icon Preview */}
        <div className="mt-3 flex items-center gap-3 rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-3">
          <img
            src="./icon.png"
            alt="Free4Talk 48x48 App Icon"
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-lg border-2 border-[#14161C] bg-[#0E4E3E]"
          />
          <div className="min-w-0 text-xs">
            <div className="font-display text-sm font-bold">{APP_NAME} ({APP_NAME.length}/20 chars)</div>
            <div className="text-[#5C4B38]">
              Icon: exact <strong>48 × 48 px PNG</strong> at <code className="font-mono">./icon.png</code>
            </div>
            <div className="text-[#5C4B38]">Description: {APP_DESC.length}/150 chars</div>
          </div>
        </div>

        {/* Trademark friendly tip */}
        <div className="mt-3 rounded-xl border-2 border-[#D97706] bg-[#FFF4D4] p-2.5 text-xs text-[#593A00]">
          <strong>Review tip:</strong> Because “UNO” is a well-known trademarked title, if Free4Talk review asks for an original name, just reply with a fresh title (e.g. <em>ONE! Cards</em> or <em>Last Card</em>) using the exact same GitHub repo &amp; URL.
        </div>

        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold">Email to free4talk.help@gmail.com</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14161C] bg-[#F4BE2A] px-2.5 py-1 text-[11px] font-bold cursor-pointer hover:bg-[#FFD24A]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Template'}
            </button>
          </div>
          <pre className="whitespace-pre-wrap break-words rounded-xl border-2 border-[#14161C] bg-[#1E1915] p-3 font-mono text-[11px] leading-relaxed text-[#FAF3E0]">
            {EMAIL_TEMPLATE}
          </pre>
        </div>

        <p className="mt-3 text-[11px] text-[#5C4B38]">
          Subject: <strong>Request to Publish an External App on Free4Talk</strong> · GitHub Pages workflow uses Bun (<code className="font-mono">.github/workflows/deploy.yml</code>) with <code className="font-mono">public/.nojekyll</code>. Test in a room by adding <code className="font-mono">&amp;app-store-dev=true</code> (without trailing slash on Endpoint).
        </p>
      </div>
    </div>
  );
};

/* ───────────── GAME RULES MODAL ───────────── */
const RULE_CARDS = [
  {
    id: 'rule-skip',
    card: { id: 'rc-skip', color: 'blue' as const, value: 'skip' as const },
    title: 'Skip',
    desc: 'Skips the next player’s turn.',
  },
  {
    id: 'rule-rev',
    card: { id: 'rc-rev', color: 'green' as const, value: 'reverse' as const },
    title: 'Reverse',
    desc: 'Reverses play direction (acts like Skip with 2 players).',
  },
  {
    id: 'rule-d2',
    card: { id: 'rc-d2', color: 'red' as const, value: 'draw2' as const },
    title: 'Draw +2',
    desc: 'Next player draws 2 cards and loses their turn.',
  },
  {
    id: 'rule-wild',
    card: { id: 'rc-wild', color: 'wild' as const, value: 'wild' as const },
    title: 'Wild',
    desc: 'Play anytime and pick the new color.',
  },
  {
    id: 'rule-w4',
    card: { id: 'rc-w4', color: 'wild' as const, value: 'wild4' as const },
    title: 'Wild +4',
    desc: 'Pick any color — next player draws 4 and skips their turn.',
  },
];

export const RulesModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-label="Game Rules"
  >
    <div className="relative my-auto max-h-[88dvh] w-full max-w-[460px] overflow-y-auto rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-4 sm:p-5 text-[#14161C] shadow-[0_8px_0_#14161C]">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close Rules"
        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] cursor-pointer hover:bg-[#E5D4B3]"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="flex items-center gap-2.5 pr-10">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#F4BE2A]">
          <BookOpen className="h-5 w-5 text-[#14161C]" />
        </span>
        <div>
          <h2 className="font-display text-2xl font-bold leading-tight">How to Play</h2>
          <p className="text-[11px] font-bold text-[#66523D]">Quick UNO rules before you deal</p>
        </div>
      </div>

      {/* Core steps */}
      <div className="mt-4 flex flex-col gap-2">
        <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-3 text-xs leading-relaxed">
          <div className="font-display text-sm font-bold text-[#14161C]">1. Goal</div>
          <p className="mt-0.5 font-medium text-[#4A3B2C]">
            Be the first player to play <strong>all cards</strong> from your hand. You start with <strong>7 cards</strong>.
          </p>
        </div>
        <div className="rounded-xl border-2 border-[#14161C] bg-[#EFE3CA] p-3 text-xs leading-relaxed">
          <div className="font-display text-sm font-bold text-[#14161C]">2. Match or Draw</div>
          <p className="mt-0.5 font-medium text-[#4A3B2C]">
            Match the top card by <strong>color</strong>, <strong>number</strong>, or <strong>symbol</strong>. No match? Tap the deck to draw 1 card — play it immediately if it fits, or tap <strong>PASS</strong>.
          </p>
        </div>
        <div className="rounded-xl border-2 border-[#14161C] bg-[#FFF2C2] p-3 text-xs leading-relaxed">
          <div className="font-display text-sm font-bold text-[#9A231D]">3. Shout UNO! &amp; Catch +2</div>
          <p className="mt-0.5 font-medium text-[#4A3B2C]">
            When you drop to <strong>1 card</strong>, tap <strong>UNO!</strong> right away. If you forget, anyone can tap <strong>Catch +2!</strong> to make you draw 2 penalty cards.
          </p>
        </div>
      </div>

      {/* Action Cards */}
      <h3 className="mt-4 mb-2 font-display text-base font-bold">Action &amp; Wild Cards</h3>
      <div className="flex flex-col gap-2">
        {RULE_CARDS.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-3 rounded-xl border-2 border-[#14161C] bg-white px-3 py-2"
          >
            <div className="h-[52px] w-[36px] shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.28)]">
              <UnoCardSvg card={item.card} />
            </div>
            <div className="min-w-0 text-xs">
              <div className="font-display text-sm font-bold text-[#14161C]">{item.title}</div>
              <div className="font-medium text-[#5C4B38]">{item.desc}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Fever & Scoring */}
      <div className="mt-4 rounded-xl border-2 border-[#14161C] bg-[#0E4A3C] p-3 text-xs text-[#FFF9EE]">
        <div className="font-display text-sm font-bold text-[#FFD859]">Fever Time (×2 Points)</div>
        <p className="mt-0.5 text-[#FFF9EE]/85">
          In the final <strong>20 seconds</strong>, Fever Time glows gold — winning before time ends doubles your score!
        </p>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="tactile-btn mt-4 w-full rounded-xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-2.5 font-display text-base font-bold text-[#14161C] shadow-[0_4px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
      >
        Got It!
      </button>
    </div>
  </div>
);

