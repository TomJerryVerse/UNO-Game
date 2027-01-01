import React, { useState } from 'react';
import type { PlayerCount, SeriesPlayerStat } from '../game/types';
import type { OnlinePlayer } from '../firebase/roomService';
import { UNO_SEAT_ROLES } from '../free4talk/sdk';
import { ColorShapeMark } from './UnoCardSvg';
import { F4TAvatar, F4TName } from './F4TProfile';
import {
  BookOpen,
  Bot,
  Check,
  Crown,
  Eye,
  Lock,
  LogOut,
  Play,
  Share2,
  UserX,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface LobbySeatPlayer extends OnlinePlayer {
  seatIndex?: number | null;
}

interface FriendsLobbyProps {
  players: LobbySeatPlayer[];
  myPlayerId: string;
  myF4tUserId?: string;
  hostId: string;
  isHost: boolean;
  maxPlayers: PlayerCount;
  fillWithBots: boolean;
  inFree4Talk: boolean;
  muted?: boolean;
  seriesStats?: Record<string, SeriesPlayerStat>;
  onSelectSeat: (seatIndex: number | null) => void;
  onKickPlayer?: (playerId: string) => void;
  onStartMatch: () => void;
  onChangeMaxPlayers: (count: PlayerCount) => void;
  onToggleFillBots: () => void;
  onOpenRules?: () => void;
  onToggleMute?: () => void;
  onLeave: () => void;
}

function resolveSeatMap(
  players: LobbySeatPlayer[],
  maxPlayers: PlayerCount
): Map<number, LobbySeatPlayer> {
  const map = new Map<number, LobbySeatPlayer>();
  const unassigned: LobbySeatPlayer[] = [];

  for (const p of players) {
    if (
      typeof p.seatIndex === 'number' &&
      p.seatIndex >= 0 &&
      p.seatIndex < maxPlayers &&
      !map.has(p.seatIndex)
    ) {
      map.set(p.seatIndex, p);
    } else if (p.seatIndex === undefined) {
      unassigned.push(p);
    }
  }

  // Fallback for standalone Firestore players whose chosen seat is encoded by avatarColor
  for (const p of unassigned) {
    const colorMatch = UNO_SEAT_ROLES.find(
      (role) => role.index < maxPlayers && role.hex.toUpperCase() === p.avatarColor.toUpperCase()
    );
    if (colorMatch && !map.has(colorMatch.index)) {
      map.set(colorMatch.index, p);
      continue;
    }
    const open = UNO_SEAT_ROLES.find((r) => r.index < maxPlayers && !map.has(r.index));
    if (open) {
      map.set(open.index, p);
    }
  }

  return map;
}

export const FriendsLobby: React.FC<FriendsLobbyProps> = ({
  players,
  myPlayerId,
  myF4tUserId,
  hostId,
  isHost,
  maxPlayers,
  fillWithBots,
  inFree4Talk,
  muted = false,
  seriesStats,
  onSelectSeat,
  onKickPlayer,
  onStartMatch,
  onChangeMaxPlayers,
  onToggleFillBots,
  onOpenRules,
  onToggleMute,
  onLeave,
}) => {
  const [shared, setShared] = useState(false);

  const seatMap = resolveSeatMap(players, maxPlayers);
  const seatedPlayers = Array.from(seatMap.values());
  const seatedIds = new Set(seatedPlayers.map((p) => p.id));
  const spectators = players.filter((p) => !seatedIds.has(p.id));

  const myPlayer = players.find((p) => p.id === myPlayerId);
  let mySeatIndex: number | null = null;
  seatMap.forEach((p, idx) => {
    if (p.id === myPlayerId) mySeatIndex = idx;
  });

  const ownerPlayer = players.find((p) => p.id === hostId) ?? players.find((p) => p.isHost) ?? players[0];
  const ownerName = ownerPlayer?.name ?? (isHost ? 'You' : 'Owner');
  const ownerF4tUserId = ownerPlayer?.f4tUserId;
  const activeRoles = UNO_SEAT_ROLES.slice(0, maxPlayers);
  const canOwnerStart = isHost && (seatedPlayers.length >= 2 || (fillWithBots && maxPlayers >= 2));

  const totalSeriesMatches = seriesStats
    ? Object.values(seriesStats).reduce((sum, s) => sum + (s?.wins ?? 0), 0)
    : 0;
  let seriesTopWins = 0;
  if (seriesStats) {
    for (const p of players) {
      const w = seriesStats[p.id]?.wins ?? 0;
      if (w > seriesTopWins) seriesTopWins = w;
    }
  }
  const seriesLeaders =
    totalSeriesMatches > 0 && seriesTopWins > 0
      ? players.filter((p) => (seriesStats?.[p.id]?.wins ?? 0) === seriesTopWins)
      : [];

  const handleShare = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    const done = () => {
      setShared(true);
      window.setTimeout(() => setShared(false), 1800);
    };

    if (navigator.share) {
      navigator
        .share({
          title: 'UNO — Join My Room',
          text: `${ownerName} opened a UNO room! Open & pick a seat.`,
          url: shareUrl,
        })
        .then(done)
        .catch(() => {
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(shareUrl).then(done).catch(() => {});
          }
        });
      return;
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).then(done).catch(() => fallbackCopy(shareUrl, done));
    } else {
      fallbackCopy(shareUrl, done);
    }
  };

  const fallbackCopy = (text: string, onDone: () => void) => {
    const ta = document.createElement('textarea');
    ta.value = text;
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
    onDone();
  };

  return (
    <div className="felt-table safe-screen-pad relative flex h-full w-full flex-col items-center overflow-y-auto overflow-x-hidden sm:px-4 sm:py-5">
      <div className="my-auto w-full max-w-[460px] rounded-2xl border-[3px] border-[#14161C] bg-[#0B3A2F]/95 p-3.5 sm:p-5 shadow-[0_10px_0_rgba(0,0,0,0.45)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] text-[#14161C]">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg sm:text-xl font-bold leading-tight text-[#FFF9EE]">
                {inFree4Talk ? 'Shared Room Lobby' : 'Live Lobby'}
              </h1>
              <p className="font-f4t flex items-center gap-1 truncate text-[11px] leading-[16px] font-semibold text-[#FFF9EE]/85">
                <span className="inline-flex h-[16px] shrink-0 items-center leading-[16px] whitespace-nowrap">
                  {seatedPlayers.length}/{maxPlayers} seated ·
                </span>
                {isHost ? (
                  <span className="inline-flex h-[16px] items-center leading-[16px] text-[#FFD859]">
                    You are the Owner
                  </span>
                ) : inFree4Talk && ownerF4tUserId ? (
                  <span className="inline-flex h-[16px] min-w-0 items-center gap-1 text-[#FFD859]">
                    <span className="inline-flex h-[16px] shrink-0 items-center leading-[16px]">
                      Owner:
                    </span>
                    <F4TName
                      f4tUserId={ownerF4tUserId}
                      inFree4Talk
                      fallbackName={ownerName}
                      className="h-[16px] w-[96px] text-[11px] font-semibold text-[#FFD859]"
                      color="#FFD859"
                      fontSize="11px"
                      fontWeight="600"
                      lineHeight="16px"
                      textAlign="left"
                      fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
                    />
                  </span>
                ) : (
                  <span className="truncate text-[#FFD859]">Owner: {ownerName}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onOpenRules && (
              <button
                type="button"
                onClick={onOpenRules}
                aria-label="Game Rules"
                title="Rules"
                className="tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
              >
                <BookOpen className="h-4 w-4 text-[#169C54]" />
              </button>
            )}
            {onToggleMute && (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute' : 'Mute'}
                className={`tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer ${
                  muted ? 'bg-[#E13B33] text-white' : 'bg-[#FFF9EE] text-[#14161C] hover:bg-[#FFE9B0]'
                }`}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            )}
            {!inFree4Talk && (
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share Room Link"
                className="tactile-btn flex h-9 items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#1E6FD9] px-2.5 text-xs font-bold text-white shadow-[0_3px_0_#14161C] cursor-pointer hover:brightness-110"
              >
                {shared ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{shared ? 'Copied!' : 'Share'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLeave}
              aria-label={inFree4Talk ? 'Solo Practice / Menu' : 'Leave Room'}
              title={inFree4Talk ? 'Solo Practice / Menu' : 'Leave Room'}
              className="tactile-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#E13B33] text-white shadow-[0_3px_0_#14161C] cursor-pointer hover:brightness-110"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Continuous Series Tally Strip (shown between rematches) */}
        {totalSeriesMatches > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#F4BE2A]/55 bg-[#2A2611]/85 px-3 py-1.5 text-[11px] font-bold text-[#FFD859]">
            <span className="inline-flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5 shrink-0 fill-[#F4BE2A] text-[#FFD859]" />
              {seriesLeaders.length === 1
                ? `1st: ${seriesLeaders[0].name} (${seriesTopWins}W)`
                : seriesLeaders.length > 1
                ? `Tie: ${seriesLeaders.map((p) => p.name).join(' & ')} (${seriesTopWins}W)`
                : 'Series in progress'}
            </span>
            <span className="rounded bg-[#072821] px-2 py-0.5 text-[10px] tabular-nums text-[#FFF9EE]">
              {totalSeriesMatches === 1 ? '1 Match played' : `${totalSeriesMatches} Matches played`}
            </span>
          </div>
        )}

        {/* Official Free4Talk Profile Strip (read-only — zero manual username input) */}
        {inFree4Talk && myF4tUserId && (
          <div className="mt-3 flex items-center gap-2.5 rounded-xl border-2 border-[#14161C] bg-[#072821] px-2.5 py-2">
            <F4TAvatar
              f4tUserId={myF4tUserId}
              inFree4Talk={inFree4Talk}
              fallbackText="P"
              bgColor="#1E6FD9"
              className="h-8 w-8 text-xs text-white"
              title="Your profile avatar"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFF9EE]/55">
                Signed in via Free4Talk
              </div>
              <F4TName
                f4tUserId={myF4tUserId}
                inFree4Talk={inFree4Talk}
                fallbackName={myPlayer?.name ?? 'You'}
                className="h-[18px] w-full max-w-[200px]"
                color="#FFF9EE"
                fontSize="13px"
                fontWeight="700"
                lineHeight="18px"
              />
            </div>
            {isHost && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#F4BE2A] px-1.5 py-0.5 text-[10px] font-bold text-[#14161C]">
                <Crown className="h-3 w-3 fill-[#14161C]" />
                Owner
              </span>
            )}
          </div>
        )}

        {/* Role / Seat Selection Grid */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#FFF9EE]/80">
            <span>Pick Your UNO Seat</span>
            <span className="text-[#FFD859]">{maxPlayers}P Table</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {activeRoles.map((role) => {
              const occupant = seatMap.get(role.index);
              const isMe = occupant?.id === myPlayerId;
              const isSeatOwner = occupant?.id === hostId || Boolean(occupant?.isHost);

              if (occupant) {
                return (
                  <div
                    key={role.index}
                    className={`min-w-0 flex flex-col gap-2 rounded-xl border-2 p-2 sm:p-2.5 transition-colors ${
                      isMe
                        ? 'border-[#FFD859] bg-[#175B4B]'
                        : 'border-[#14161C] bg-[#072821]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex min-w-0 items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#FFF9EE]/85">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#FFF9EE]">
                          <ColorShapeMark color={role.colorKey} size={11} />
                        </span>
                        <span className="truncate">
                          {role.label}
                          <span className="hidden min-[400px]:inline"> · S{role.index + 1}</span>
                        </span>
                      </span>
                      {isMe ? (
                        <button
                          type="button"
                          onClick={() => onSelectSeat(null)}
                          className="shrink-0 rounded-md bg-[#0B342A] px-1.5 py-0.5 sm:px-2 sm:py-1 text-[9px] sm:text-[10px] font-bold text-[#FFD859] hover:bg-[#14161C] cursor-pointer whitespace-nowrap"
                        >
                          Stand Up
                        </button>
                      ) : isHost && onKickPlayer ? (
                        <button
                          type="button"
                          onClick={() => onKickPlayer(occupant.id)}
                          aria-label={`Kick ${occupant.name}`}
                          title="Kick player"
                          className="shrink-0 inline-flex items-center gap-0.5 sm:gap-1 rounded-md bg-[#5C1A16] px-1.5 py-0.5 sm:px-2 sm:py-1 text-[9px] sm:text-[10px] font-bold text-[#FFDAD7] hover:bg-[#E13B33] hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          <UserX className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                          <span>Kick</span>
                        </button>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <F4TAvatar
                        f4tUserId={occupant.f4tUserId}
                        inFree4Talk={inFree4Talk}
                        fallbackText={occupant.name.charAt(0).toUpperCase()}
                        bgColor={role.hex}
                        className="h-9 w-9 text-sm text-white"
                      />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="flex items-center gap-1">
                          <F4TName
                            f4tUserId={occupant.f4tUserId}
                            inFree4Talk={inFree4Talk}
                            fallbackName={occupant.name}
                            className="h-[17px] w-full max-w-[106px] text-xs font-bold text-[#FFF9EE]"
                            color="#FFF9EE"
                            fontSize="12px"
                            fontWeight="700"
                            lineHeight="17px"
                          />
                          {isSeatOwner && (
                            <Crown className="h-3.5 w-3.5 shrink-0 fill-[#FFD859] text-[#FFD859]" />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#FFF9EE]/65">
                          <span>{isMe ? (isSeatOwner ? 'You · Owner' : 'You') : isSeatOwner ? 'Owner' : 'Ready'}</span>
                          {seriesStats?.[occupant.id] &&
                            (seriesStats[occupant.id].wins > 0 || seriesStats[occupant.id].losses > 0) && (
                              <span className="tabular-nums font-bold text-[#FFD859]">
                                {seriesStats[occupant.id].wins}W·{seriesStats[occupant.id].losses}L
                              </span>
                            )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <button
                  key={role.index}
                  type="button"
                  data-pick-seat={role.index}
                  onClick={() => onSelectSeat(role.index)}
                  style={{ borderColor: `${role.hex}AA` }}
                  className="tactile-btn flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed bg-[#072821]/75 p-3 text-center cursor-pointer hover:bg-[#104A3B]"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#FFF9EE]">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FFF9EE] border border-[#14161C]">
                      <ColorShapeMark color={role.colorKey} size={13} />
                    </span>
                    {role.label} · S{role.index + 1}
                  </span>
                  <span
                    className="rounded-lg border border-[#14161C] px-2.5 py-0.5 text-[11px] font-bold text-white"
                    style={{ backgroundColor: fillWithBots ? '#2B463F' : role.hex }}
                  >
                    {fillWithBots && mySeatIndex !== null ? 'Bot Seat (Swap)' : 'Pick Seat'}
                  </span>
                </button>
              );
            })}
          </div>

          {mySeatIndex === null && (
            <p className="mt-2 text-center text-[11px] font-bold text-[#FFD859]">
              Tap any open UNO seat above to join the table!
            </p>
          )}

          {spectators.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#FFF9EE]/15 bg-[#072821]/60 px-2.5 py-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FFF9EE]/70">
                <Eye className="h-3.5 w-3.5" />
                Watching ({spectators.length}):
              </span>
              {spectators.map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-1 rounded-md bg-[#125344] px-2 py-0.5 text-[11px] font-semibold text-[#FFF9EE]"
                >
                  <F4TName
                    f4tUserId={s.f4tUserId}
                    inFree4Talk={inFree4Talk}
                    fallbackName={s.name}
                    className="h-[16px] w-[72px] text-[11px] font-semibold text-[#FFF9EE]"
                    color="#FFF9EE"
                    fontSize="11px"
                    fontWeight="600"
                    lineHeight="16px"
                  />
                  {s.id === myPlayerId ? <span>(You)</span> : null}
                  {isHost && s.id !== myPlayerId && onKickPlayer && (
                    <button
                      type="button"
                      onClick={() => onKickPlayer(s.id)}
                      aria-label={`Kick ${s.name}`}
                      title="Kick spectator"
                      className="ml-0.5 flex h-4 w-4 items-center justify-center rounded bg-[#5C1A16] text-[#FFDAD7] hover:bg-[#E13B33] hover:text-white cursor-pointer"
                    >
                      <X className="h-2.5 w-2.5 stroke-[3]" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}

          {myPlayer && myPlayer.seatIndex === null && spectators.length === 0 && (
            <div className="mt-2 text-center text-[10px] font-semibold text-[#FFF9EE]/60">
              Currently spectating
            </div>
          )}
        </div>

        {/* Game Settings — Interactive ONLY for Room Owner */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-[#14161C] bg-[#072821] p-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#FFF9EE]/75">
              <span>Table Size</span>
              {isHost ? (
                <span className="text-[#FFD859]">Owner Controls</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#FFF9EE]/60">
                  <Lock className="h-3 w-3" />
                  Owner Only
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {([2, 3, 4] as PlayerCount[]).map((count) => {
                const active = maxPlayers === count;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onChangeMaxPlayers(count)}
                    aria-label={`${count} Players`}
                    className={`tactile-btn rounded-xl border-2 py-2.5 sm:py-2 font-display text-xs sm:text-sm font-bold whitespace-nowrap ${
                      isHost ? 'cursor-pointer' : 'cursor-not-allowed'
                    } ${
                      active
                        ? 'border-[#14161C] bg-[#F4BE2A] text-[#14161C] shadow-[0_3px_0_#14161C]'
                        : 'border-[#14161C]/70 bg-[#0D3C31] text-[#FFF9EE]/70'
                    } ${!isHost && !active ? 'opacity-50' : ''}`}
                  >
                    {count} Players
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[#FFF9EE]/10 pt-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FFF9EE]">
              <Bot className="h-4 w-4 text-[#FFD859]" />
              Add bots for empty seats
            </span>
            {isHost ? (
              <button
                type="button"
                role="switch"
                aria-checked={fillWithBots}
                onClick={onToggleFillBots}
                className={`relative h-6 w-11 shrink-0 rounded-full border-2 border-[#14161C] transition-colors cursor-pointer ${
                  fillWithBots ? 'bg-[#169C54]' : 'bg-[#2B463F]'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-[#FFF9EE] transition-transform ${
                    fillWithBots ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            ) : (
              <span className="rounded-md bg-[#0D3C31] px-2 py-0.5 text-[11px] font-bold text-[#FFF9EE]/80">
                {fillWithBots ? 'On' : 'Off'}
              </span>
            )}
          </div>
        </div>

        {/* Owner Start Game Button / Guest Waiting Banner */}
        <div className="mt-4">
          {isHost ? (
            <button
              type="button"
              data-start="true"
              onClick={onStartMatch}
              disabled={!canOwnerStart}
              className="tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-3.5 font-display text-xl font-bold text-[#14161C] shadow-[0_5px_0_#14161C] cursor-pointer hover:bg-[#FFD24A] disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <Play className="h-5 w-5 fill-[#14161C]" />
              {canOwnerStart
                ? `Start Game (${fillWithBots ? maxPlayers : seatedPlayers.length}P)`
                : 'Need 2+ Seats (or Bots On)'}
            </button>
          ) : (
            <div className="font-f4t flex flex-wrap items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#125344] px-4 py-3 text-center text-[14px] leading-[20px] font-bold text-[#FFD859]">
              <span className="inline-flex h-[20px] items-center leading-[20px]">Waiting for</span>
              <F4TName
                f4tUserId={ownerF4tUserId}
                inFree4Talk={inFree4Talk}
                fallbackName={ownerName}
                className="h-[20px] w-[90px] text-[14px] font-bold text-[#FFD859]"
                color="#FFD859"
                fontSize="14px"
                fontWeight="700"
                lineHeight="20px"
                textAlign="center"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
              />
              <span className="inline-flex h-[20px] items-center leading-[20px]">
                (Owner) to start…
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
