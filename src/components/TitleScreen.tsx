import React from 'react';
import type { GameMode, PlayerCount, ProgressData } from '../game/types';
import { getRankTitle, getTotalStars } from '../game/progress';
import type { F4TState } from '../free4talk/sdk';
import type { OnlinePlayer } from '../firebase/roomService';
import { UnoCardSvg } from './UnoCardSvg';
import {
  BookOpen,
  Bot,
  Crown,
  Flame,
  Info,
  Music,
  Play,
  Plus,
  Star,
  Trophy,
  UserRound,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface LiveLobbyPreview {
  status: 'waiting' | 'playing';
  hostName: string;
  players: OnlinePlayer[];
  maxPlayers: number;
}

interface TitleScreenProps {
  progress: ProgressData;
  playerName: string;
  lobbyError: string | null;
  busy: boolean;
  liveLobby: LiveLobbyPreview | null;
  playerCount: PlayerCount;
  gameMode: GameMode;
  f4tState: F4TState;
  onChangeName: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onSelectPlayers: (count: PlayerCount) => void;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onOpenRules: () => void;
  onOpenTrophies: () => void;
  onOpenPublishGuide: () => void;
}

const DEMO_CARDS = [
  { id: 't1', color: 'blue' as const, value: 'reverse' as const, cls: 'left-[3%] top-[18%] sm:left-[7%] sm:top-[20%] w-[72px] sm:w-[116px]', r: '-18deg', delay: '0s' },
  { id: 't2', color: 'yellow' as const, value: '7' as const, cls: 'left-[7%] bottom-[13%] sm:left-[12%] sm:bottom-[16%] w-[68px] sm:w-[108px]', r: '-9deg', delay: '0.7s' },
  { id: 't3', color: 'wild' as const, value: 'wild4' as const, cls: 'right-[4%] top-[16%] sm:right-[8%] sm:top-[19%] w-[74px] sm:w-[122px]', r: '17deg', delay: '0.35s' },
  { id: 't4', color: 'green' as const, value: 'skip' as const, cls: 'right-[6%] bottom-[14%] sm:right-[11%] sm:bottom-[16%] w-[70px] sm:w-[110px]', r: '10deg', delay: '1.1s' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  progress,
  playerName,
  lobbyError,
  busy,
  liveLobby,
  playerCount,
  gameMode,
  f4tState,
  onChangeName,
  onCreateRoom,
  onJoinRoom,
  onSelectPlayers,
  onSelectMode,
  onStart,
  onToggleMute,
  onToggleMusic,
  onOpenRules,
  onOpenTrophies,
  onOpenPublishGuide,
}) => {
  const totalStars = getTotalStars(progress);
  const rankTitle = getRankTitle(progress.totalWins);
  const modeStarCount = (count: PlayerCount) =>
    progress.starsByMode[count === 2 ? '2p' : count === 3 ? '3p' : '4p'] ?? 0;

  const botCount = playerCount - 1;
  const lobbyIsWaiting = liveLobby?.status === 'waiting';
  const lobbyIsPlaying = liveLobby?.status === 'playing';
  const lobbyIsFull = Boolean(
    liveLobby && liveLobby.players.length >= liveLobby.maxPlayers
  );

  return (
    <div className="felt-table relative flex h-full w-full flex-col items-center justify-between overflow-y-auto overflow-x-hidden px-4 py-3 sm:py-5">
      {/* Decorative subtle table ring */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#FFF9EE]/10 sm:h-[540px] sm:w-[540px]"
        aria-hidden="true"
      />

      {/* Ambient floating vector cards behind title */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {DEMO_CARDS.map((dc) => (
          <div
            key={dc.id}
            className={`card-float absolute opacity-80 sm:opacity-95 drop-shadow-[0_14px_24px_rgba(0,0,0,0.42)] ${dc.cls}`}
            style={{ '--r': dc.r, animationDelay: dc.delay } as React.CSSProperties}
          >
            <UnoCardSvg card={{ id: dc.id, color: dc.color, value: dc.value }} />
          </div>
        ))}
      </div>

      {/* Top utility strip */}
      <div className="relative z-10 flex w-full max-w-[960px] items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#FFF9EE]/90">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Star className="h-4 w-4 fill-[#F4BE2A] text-[#F4BE2A]" />
            {totalStars}
          </span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Flame className="h-4 w-4 fill-[#FF7B54] text-[#FF7B54]" />
            {progress.winStreak}
          </span>
          <span aria-hidden="true" className="hidden sm:inline opacity-45">·</span>
          <span className="hidden sm:inline text-[#FFD859]">{rankTitle}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Game Rules"
            className="tactile-btn flex h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] px-2.5 sm:px-3 text-xs font-bold text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
          >
            <BookOpen className="h-4 w-4 text-[#169C54]" />
            <span>Rules</span>
          </button>
          <button
            type="button"
            onClick={onOpenTrophies}
            aria-label="Trophies and Badges"
            className="tactile-btn flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
          >
            <Trophy className="h-4 w-4 text-[#C08A00]" />
          </button>
          <button
            type="button"
            onClick={onOpenPublishGuide}
            aria-label="Free4Talk Publish Guide"
            className="tactile-btn flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
          >
            <Info className="h-4 w-4 text-[#1E6FD9]" />
          </button>
          <button
            type="button"
            onClick={onToggleMusic}
            aria-label={progress.musicMuted ? 'Enable background music' : 'Mute background music'}
            title={progress.musicMuted ? 'Music Off' : 'Music On'}
            className={`tactile-btn flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer ${
              progress.musicMuted
                ? 'bg-[#264D43] text-[#FFF9EE]/75 hover:bg-[#2F6154]'
                : 'bg-[#F4BE2A] text-[#14161C]'
            }`}
          >
            <Music className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={progress.muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className={`tactile-btn flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer ${
              progress.muted
                ? 'bg-[#E13B33] text-white'
                : 'bg-[#FFF9EE] text-[#14161C] hover:bg-[#FFE9B0]'
            }`}
          >
            {progress.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Center bespoke SVG emblem + Player Name + Live Lobby / Create / Solo Setup */}
      <div className="relative z-10 my-2 flex w-full max-w-[430px] flex-col items-center">
        <svg
          viewBox="0 0 360 140"
          className="w-[210px] sm:w-[270px] drop-shadow-[0_10px_22px_rgba(0,0,0,0.45)]"
          role="img"
          aria-label="UNO"
        >
          <rect x="64" y="18" width="66" height="94" rx="12" transform="rotate(-24 97 65)" fill="#1E6FD9" stroke="#14161C" strokeWidth="5.5" />
          <rect x="230" y="18" width="66" height="94" rx="12" transform="rotate(24 263 65)" fill="#169C54" stroke="#14161C" strokeWidth="5.5" />
          <rect x="147" y="8" width="66" height="94" rx="12" transform="rotate(3 180 55)" fill="#F2B705" stroke="#14161C" strokeWidth="5.5" />
          <ellipse cx="180" cy="73" rx="124" ry="52" transform="rotate(-7 180 73)" fill="#14161C" />
          <ellipse cx="180" cy="69" rx="122" ry="50" transform="rotate(-7 180 69)" fill="#E13B33" stroke="#FFF9EE" strokeWidth="6" />
          <ellipse cx="180" cy="69" rx="112" ry="42" transform="rotate(-7 180 69)" fill="none" stroke="rgba(255,216,89,0.55)" strokeWidth="2.5" />
          <g transform="translate(180 87) rotate(-7)">
            <text x="6" y="7" textAnchor="middle" fontFamily="Fredoka, Plus Jakarta Sans, sans-serif" fontWeight="700" fontSize="76" letterSpacing="-1" fill="#14161C">UNO</text>
            <text x="0" y="0" textAnchor="middle" fontFamily="Fredoka, Plus Jakarta Sans, sans-serif" fontWeight="700" fontSize="76" letterSpacing="-1" fill="#FFD859" stroke="#14161C" strokeWidth="10" paintOrder="stroke fill" strokeLinejoin="round">UNO</text>
          </g>
        </svg>

        {/* Setup Card */}
        <div className="mt-1 w-full rounded-2xl border-[3px] border-[#14161C] bg-[#0B3A2F]/95 p-4 shadow-[0_8px_0_rgba(0,0,0,0.45)]">
          {/* Player Name Input */}
          <div>
            <label
              htmlFor="player-name-input"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFD859]"
            >
              <UserRound className="h-3.5 w-3.5" />
              Your Name
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onChangeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (gameMode === 'room') {
                    if (lobbyIsWaiting) onJoinRoom();
                    else if (!lobbyIsPlaying) onCreateRoom();
                  } else {
                    onStart();
                  }
                }
              }}
              placeholder="Enter your name"
              autoComplete="nickname"
              className="w-full rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] px-3.5 py-2.5 text-sm font-bold text-[#14161C] placeholder:text-[#8E7F6B] focus:outline-none focus:ring-3 focus:ring-[#F4BE2A]"
            />
          </div>

          {/* Mode Toggle: Friends Room / Solo vs Bots */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#072821] p-1 border-2 border-[#14161C]">
            <button
              type="button"
              onClick={() => onSelectMode('room')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                gameMode === 'room'
                  ? 'bg-[#1E6FD9] text-white'
                  : 'text-[#FFF9EE]/75 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Friends Room
              {lobbyIsWaiting && (
                <span className="ml-0.5 h-2 w-2 rounded-full bg-[#4ADE80]" aria-label="Lobby live" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('solo')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                gameMode === 'solo'
                  ? 'bg-[#F4BE2A] text-[#14161C]'
                  : 'text-[#FFF9EE]/75 hover:text-white'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              Solo vs Bots
            </button>
          </div>

          {gameMode === 'room' ? (
            <div className="mt-3.5 flex flex-col gap-2.5">
              {/* Live Lobby Preview (visible automatically as soon as host creates the room!) */}
              {liveLobby ? (
                <>
                  <div className="rounded-xl border-2 border-[#FFD859] bg-[#072821] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            lobbyIsWaiting ? 'bg-[#4ADE80] animate-pulse' : 'bg-[#F4BE2A]'
                          }`}
                        />
                        <span className="truncate text-xs font-bold text-[#FFF9EE]">
                          {lobbyIsWaiting
                            ? `Lobby by ${liveLobby.hostName}`
                            : `Playing · ${liveLobby.hostName}'s table`}
                        </span>
                      </div>
                      <span className="shrink-0 font-display text-xs font-bold tabular-nums text-[#FFD859]">
                        {liveLobby.players.length}/{liveLobby.maxPlayers}
                      </span>
                    </div>

                    {liveLobby.players.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {liveLobby.players.map((p, idx) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FFF9EE]/15 bg-[#114A3C] px-2 py-1 text-[11px] font-bold text-[#FFF9EE]"
                          >
                            <span
                              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-[#14161C]"
                              style={{ backgroundColor: p.avatarColor }}
                            >
                              {p.name.charAt(0).toUpperCase()}
                            </span>
                            <span className="max-w-[90px] truncate">{p.name}</span>
                            {idx === 0 && (
                              <Crown className="h-3 w-3 shrink-0 fill-[#FFD859] text-[#FFD859]" />
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {lobbyIsWaiting ? (
                      <button
                        type="button"
                        data-join-room="true"
                        onClick={onJoinRoom}
                        disabled={busy || lobbyIsFull}
                        className="tactile-btn mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-[3px] border-[#14161C] bg-[#169C54] py-3 font-display text-lg font-bold text-white shadow-[0_4px_0_#14161C] cursor-pointer hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <Users className="h-5 w-5" />
                        {busy ? 'Joining…' : lobbyIsFull ? 'Room Full' : 'Join Room'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#14161C] bg-[#1F4A40] py-2.5 font-display text-sm font-bold text-[#FFF9EE]/75 cursor-not-allowed"
                      >
                        Match in progress — wait to join
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    data-create-room="true"
                    onClick={onCreateRoom}
                    disabled={busy}
                    className="tactile-btn flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] py-2.5 font-display text-sm sm:text-base font-bold text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFD24A] disabled:opacity-60 disabled:cursor-wait"
                  >
                    <Plus className="h-4 w-4 stroke-[3]" />
                    {busy ? 'Creating Room…' : 'Create New Room'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-create-room="true"
                    onClick={onCreateRoom}
                    disabled={busy}
                    className="tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-3.5 font-display text-lg sm:text-xl font-bold text-[#14161C] shadow-[0_5px_0_#14161C] cursor-pointer hover:bg-[#FFD24A] disabled:opacity-60 disabled:cursor-wait"
                  >
                    <Plus className="h-5 w-5 stroke-[3]" />
                    {busy ? 'Creating Room…' : 'Create Room'}
                  </button>

                  <p className="text-center text-[11px] font-semibold text-[#FFF9EE]/75">
                    Others in the room see it right away &amp; tap Join.
                  </p>
                </>
              )}

              {lobbyError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#FF9B95] bg-[#5C1A16] px-3 py-1.5 text-center text-xs font-bold text-[#FFDAD7]"
                >
                  {lobbyError}
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Bot count selector: 1 Bot, 2 Bots, or 3 Bots */}
              <div className="mt-3">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#FFF9EE]/75">
                  <span>How Many Bots?</span>
                  <span className="tabular-nums text-[#FFD859]">
                    You + {botCount} {botCount === 1 ? 'Bot' : 'Bots'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([2, 3, 4] as PlayerCount[]).map((count) => {
                    const bots = count - 1;
                    const stars = modeStarCount(count);
                    const active = playerCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => onSelectPlayers(count)}
                        aria-label={`Play against ${bots} ${bots === 1 ? 'Bot' : 'Bots'}`}
                        className={`tactile-btn flex flex-col items-center rounded-xl border-2 border-[#14161C] py-2.5 cursor-pointer ${
                          active
                            ? 'bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C]'
                            : 'bg-[#125344] text-[#FFF9EE] hover:bg-[#186856]'
                        }`}
                      >
                        <span className="font-display text-sm font-bold">
                          {bots} {bots === 1 ? 'Bot' : 'Bots'}
                        </span>
                        <span className="mt-0.5 flex items-center gap-0.5" aria-label={`${stars} of 3 stars`}>
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`h-3 w-3 ${
                                s <= stars
                                  ? 'fill-[#F4BE2A] text-[#14161C]'
                                  : active
                                  ? 'fill-[#DFD4BF] text-[#A89A82]'
                                  : 'fill-[#082620] text-[#5C9A89]'
                              }`}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Solo Start CTA */}
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-3.5 font-display text-lg sm:text-xl font-bold text-[#14161C] shadow-[0_5px_0_#14161C] cursor-pointer hover:bg-[#FFD24A]"
              >
                <Play className="h-5 w-5 fill-[#14161C]" />
                Play vs {botCount} {botCount === 1 ? 'Bot' : 'Bots'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Flat borderless bottom hint */}
      <p className="relative z-10 text-center text-[11px] sm:text-xs font-semibold text-[#FFF9EE]/70">
        Tap Rules anytime to learn · Match color, number, or symbol
      </p>
    </div>
  );
};
