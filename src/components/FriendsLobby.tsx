import React, { useState } from 'react';
import type { PlayerCount } from '../game/types';
import type { OnlinePlayer } from '../firebase/roomService';
import { f4tSdk } from '../free4talk/sdk';
import {
  Bot,
  Check,
  Crown,
  LogOut,
  Play,
  Share2,
  Users,
} from 'lucide-react';

interface FriendsLobbyProps {
  players: OnlinePlayer[];
  myPlayerId: string;
  hostId: string;
  isHost: boolean;
  maxPlayers: PlayerCount;
  fillWithBots: boolean;
  inFree4Talk: boolean;
  onStartMatch: () => void;
  onChangeMaxPlayers: (count: PlayerCount) => void;
  onToggleFillBots: () => void;
  onLeave: () => void;
}

export const FriendsLobby: React.FC<FriendsLobbyProps> = ({
  players,
  myPlayerId,
  hostId,
  isHost,
  maxPlayers,
  fillWithBots,
  inFree4Talk,
  onStartMatch,
  onChangeMaxPlayers,
  onToggleFillBots,
  onLeave,
}) => {
  const [shared, setShared] = useState(false);

  const hostPlayer = players.find((p) => p.id === hostId) ?? players[0];
  const hostName = hostPlayer?.name ?? 'Host';
  const targetSeats = Math.max(maxPlayers, players.length);
  const canHostStart = isHost && (players.length >= 2 || (fillWithBots && targetSeats >= 2));
  const emptySeats = Math.max(0, targetSeats - players.length);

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
          text: `${hostName} created a UNO room! Open & tap Join Room.`,
          url: shareUrl,
        })
        .then(done)
        .catch(() => {
          // fallback copy if share cancelled/blocked inside iframe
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
    <div className="felt-table relative flex h-full w-full flex-col items-center justify-center overflow-y-auto px-4 py-5">
      <div className="w-full max-w-[430px] rounded-2xl border-[3px] border-[#14161C] bg-[#0B3A2F]/95 p-5 shadow-[0_10px_0_rgba(0,0,0,0.45)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] text-[#14161C]">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-xl font-bold leading-tight text-[#FFF9EE]">
                {inFree4Talk ? 'Free4Talk Room' : 'Live Lobby'}
              </h1>
              <p className="text-[11px] font-semibold text-[#FFF9EE]/75">
                {players.length}/{targetSeats} joined · {isHost ? 'You are the Host' : `Hosted by ${hostName}`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!inFree4Talk && (
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share Room Link"
                className="tactile-btn flex h-9 items-center justify-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#1E6FD9] px-2.5 text-xs font-bold text-white shadow-[0_3px_0_#14161C] cursor-pointer hover:brightness-110"
              >
                {shared ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>{shared ? 'Copied!' : 'Share'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLeave}
              aria-label="Leave Room"
              className="tactile-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#E13B33] text-white shadow-[0_3px_0_#14161C] cursor-pointer hover:brightness-110"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Seats */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#FFF9EE]/75">
            <span>Players at Table</span>
            <span className="text-[#FFD859]">
              {targetSeats} Players
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {players.map((p) => {
              const isMe = p.id === myPlayerId;
              const isSeatHost = p.id === hostId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-2.5 ${
                    isMe
                      ? 'border-[#FFD859] bg-[#175B4B]'
                      : 'border-[#14161C] bg-[#072821]'
                  }`}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#14161C] font-display text-sm font-bold text-[#14161C]"
                    style={{ backgroundColor: p.avatarColor }}
                  >
                    {p.f4tUserId && inFree4Talk ? (
                      <iframe
                        src={f4tSdk.getAvatarIframeUrl(p.f4tUserId)}
                        title={p.name}
                        className="h-full w-full border-0 pointer-events-none"
                        sandbox="allow-scripts allow-same-origin"
                      />
                    ) : (
                      p.name.charAt(0).toUpperCase()
                    )}
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-bold text-[#FFF9EE]">
                        {p.name}
                      </span>
                      {isSeatHost && (
                        <Crown className="h-3.5 w-3.5 shrink-0 fill-[#FFD859] text-[#FFD859]" />
                      )}
                    </div>
                    <div className="text-[10px] font-semibold text-[#FFF9EE]/65">
                      {isSeatHost ? (isMe ? 'You · Host' : 'Host') : isMe ? 'You' : 'Friend'}
                    </div>
                  </div>
                </div>
              );
            })}

            {Array.from({ length: emptySeats }).map((_, idx) => (
              <div
                key={`empty-${idx}`}
                className="flex items-center gap-2 rounded-xl border-2 border-dashed border-[#FFF9EE]/25 bg-[#072821]/55 px-2.5 py-2.5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#FFF9EE]/25 bg-[#0D3C31] text-[#FFF9EE]/50">
                  {fillWithBots ? <Bot className="h-4 w-4" /> : <Users className="h-3.5 w-3.5" />}
                </span>
                <span className="text-[11px] font-semibold text-[#FFF9EE]/60">
                  {fillWithBots ? 'Bot Seat' : 'Waiting…'}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-2.5 text-center text-[11px] font-semibold text-[#FFF9EE]/70">
            Friends see this lobby live and just tap <strong className="text-[#FFD859]">Join Room</strong>.
          </p>
        </div>

        {/* Host Controls: Player Count (2 / 3 / 4) + Optional Bot Fill */}
        {isHost && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-[#14161C] bg-[#072821] p-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#FFF9EE]/75">
                <span>How Many Players?</span>
                <span className="text-[#FFD859]">{targetSeats}P Table</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([2, 3, 4] as PlayerCount[]).map((count) => {
                  const active = maxPlayers === count;
                  const tooSmall = count < players.length;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={tooSmall}
                      onClick={() => onChangeMaxPlayers(count)}
                      aria-label={`${count} Players`}
                      className={`tactile-btn rounded-xl border-2 py-2 font-display text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'border-[#14161C] bg-[#F4BE2A] text-[#14161C] shadow-[0_3px_0_#14161C]'
                          : 'border-[#14161C]/70 bg-[#0D3C31] text-[#FFF9EE]/80 hover:bg-[#125344]'
                      }`}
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
                Add bots if seats are empty
              </span>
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
            </div>
          </div>
        )}

        {/* Host Start Button / Guest Waiting Message */}
        <div className="mt-4">
          {isHost ? (
            <button
              type="button"
              data-start="true"
              onClick={onStartMatch}
              disabled={!canHostStart}
              className="tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl border-[3px] border-[#14161C] bg-[#F4BE2A] py-3.5 font-display text-xl font-bold text-[#14161C] shadow-[0_5px_0_#14161C] cursor-pointer hover:bg-[#FFD24A] disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <Play className="h-5 w-5 fill-[#14161C]" />
              {canHostStart
                ? `Start Match (${fillWithBots ? targetSeats : players.length}P)`
                : 'Wait for Friends to Join'}
            </button>
          ) : (
            <div className="rounded-xl border-2 border-[#14161C] bg-[#125344] px-4 py-3 text-center font-display text-sm font-bold text-[#FFD859]">
              Waiting for {hostName} to start the match…
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
