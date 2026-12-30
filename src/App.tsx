import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Card,
  CardColor,
  Difficulty,
  FlyingCardAnim,
  GameMode,
  GameState,
  PlayerCount,
  PlayerState,
  ProgressData,
  RoundSummary,
} from './game/types';
import {
  BOT_ROSTER,
  callUno,
  catchUno,
  chooseBotMove,
  COLOR_LABELS,
  createInitialMatch,
  createSoloSeeds,
  drawCard,
  getPlayableCards,
  getTopDiscard,
  passAfterDraw,
  playCard,
  tickRoundTimer,
  type PlayerSeed,
} from './game/rules';
import {
  applyMatchOutcome,
  loadProgress,
  saveProgress,
} from './game/progress';
import { soundEngine } from './game/audio';
import { f4tSdk, UNO_SEAT_ROLES, type F4TLobbyPlayer, type F4TState, type RoomPayload } from './free4talk/sdk';
import { testFirestoreConnection } from './firebase/config';
import {
  createSharedRoomByHost,
  DEFAULT_ROOM_CODE,
  deleteOnlineAction,
  getOrCreateLocalPlayerId,
  isRoomFresh,
  joinSharedRoomByName,
  leaveOnlineRoom,
  pickNextAvatarColor,
  pushRoomGameState,
  resolveEffectiveHostId,
  sanitizePlayerName,
  sendOnlineAction,
  subscribeToRoom,
  subscribeToRoomActions,
  subscribeToRoomPlayers,
  touchRoomHeartbeat,
  updatePlayerSeatColor,
  updateRoomSettings,
  type OnlineActionDoc,
  type OnlinePlayer,
  type OnlineRoomDoc,
} from './firebase/roomService';
import { ColorShapeMark, SUIT_PALETTE, UnoCardSvg } from './components/UnoCardSvg';
import { F4TAvatar, F4TName } from './components/F4TProfile';
import { TableFxLayer } from './components/TableFxLayer';
import { TitleScreen, type LiveLobbyPreview } from './components/TitleScreen';
import { FriendsLobby } from './components/FriendsLobby';
import { WildColorModal } from './components/WildColorModal';
import {
  GameOverModal,
  PauseModal,
  RulesModal,
} from './components/GameModals';
import {
  Eye,
  Pause,
  RotateCcw,
  RotateCw,
  Timer,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';

function getSeatSlot(
  playerIndex: number,
  myIndex: number,
  total: number
): 'player' | 'top' | 'left' | 'right' {
  const rel = (((playerIndex - myIndex) % total) + total) % total;
  if (rel === 0) return 'player';
  if (total === 2) return 'top';
  if (total === 3) return rel === 1 ? 'left' : 'right';
  if (rel === 1) return 'left';
  if (rel === 2) return 'top';
  return 'right';
}

function makeActionId(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function findFirstOpenSeat(
  list: F4TLobbyPlayer[],
  maxPlayers: PlayerCount,
  excludePlayerId?: string
): number | null {
  for (let s = 0; s < maxPlayers; s++) {
    const taken = list.some((p) => p.id !== excludePlayerId && p.seatIndex === s);
    if (!taken) return s;
  }
  return null;
}

function assignSeatAuthoritative(
  list: F4TLobbyPlayer[],
  playerId: string,
  f4tUserId: string,
  name: string,
  seatIndex: number | null,
  maxPlayers: PlayerCount,
  ownerUserId: string | null
): F4TLobbyPlayer[] {
  const cleanName = sanitizePlayerName(name) || 'Player';
  const existing = list.find((p) => p.id === playerId);

  let nextSeat: number | null = existing?.seatIndex ?? null;
  if (seatIndex === null) {
    nextSeat = null;
  } else if (seatIndex >= 0 && seatIndex < maxPlayers) {
    const takenByOther = list.some((p) => p.id !== playerId && p.seatIndex === seatIndex);
    if (!takenByOther) {
      nextSeat = seatIndex;
    }
  }

  const nextColor =
    nextSeat !== null
      ? UNO_SEAT_ROLES[nextSeat].hex
      : existing?.avatarColor ?? pickNextAvatarColor(list.map((p) => p.avatarColor));

  const updated: F4TLobbyPlayer = {
    id: playerId,
    name: cleanName,
    avatarColor: nextColor,
    isHost: Boolean(ownerUserId && f4tUserId === ownerUserId),
    f4tUserId,
    seatIndex: nextSeat,
  };

  const merged = existing
    ? list.map((p) => (p.id === playerId ? updated : { ...p, isHost: Boolean(ownerUserId && p.f4tUserId === ownerUserId) }))
    : [...list.map((p) => ({ ...p, isHost: Boolean(ownerUserId && p.f4tUserId === ownerUserId) })), updated];

  merged.sort((a, b) => {
    const sa = typeof a.seatIndex === 'number' ? a.seatIndex : 99;
    const sb = typeof b.seatIndex === 'number' ? b.seatIndex : 99;
    if (sa !== sb) return sa - sb;
    return a.id.localeCompare(b.id);
  });
  return merged;
}

function getOrderedSeatedPlayers(players: F4TLobbyPlayer[], maxPlayers: PlayerCount): F4TLobbyPlayer[] {
  return players
    .filter((p) => typeof p.seatIndex === 'number' && p.seatIndex >= 0 && p.seatIndex < maxPlayers)
    .sort((a, b) => (a.seatIndex ?? 99) - (b.seatIndex ?? 99));
}

class GameErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.error('UNO UI Error:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="felt-table flex h-full w-full items-center justify-center p-6 text-center">
          <div className="max-w-sm rounded-2xl border-[3px] border-[#14161C] bg-[#FFF9EE] p-6 text-[#14161C] shadow-[0_8px_0_#14161C]">
            <h2 className="font-display text-2xl font-bold">Oops! Connection hiccup</h2>
            <p className="mt-2 text-xs font-semibold text-[#5C4B38]">
              Something went wrong syncing the table. Tap below to reload cleanly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tactile-btn mt-4 rounded-xl border-2 border-[#14161C] bg-[#F4BE2A] px-5 py-2.5 font-display text-sm font-bold shadow-[0_4px_0_#14161C] cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function UnoGameShell() {
  const [progress, setProgress] = useState<ProgressData>(() => loadProgress());
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyBusy, setLobbyBusy] = useState(false);

  const [playerCount, setPlayerCount] = useState<PlayerCount>(progress.preferredPlayers);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  const difficulty: Difficulty = 'normal';
  const [gameMode, setGameMode] = useState<GameMode>('room');
  const [f4tState, setF4tState] = useState<F4TState>(() => f4tSdk.getState());

  // Free4Talk Shared Lobby state (auto-opens for everyone inside a Free4Talk voice room)
  const [inF4tLobby, setInF4tLobby] = useState(false);
  const [f4tExitedLobbyToSolo, setF4tExitedLobbyToSolo] = useState(false);
  const [f4tLobbyPlayers, setF4tLobbyPlayers] = useState<F4TLobbyPlayer[]>([]);
  const [f4tFillWithBots, setF4tFillWithBots] = useState(false);
  const [f4tMaxPlayers, setF4tMaxPlayers] = useState<PlayerCount>(2);
  const [f4tLobbyStatus, setF4tLobbyStatus] = useState<'waiting' | 'playing'>('waiting');

  // Online Firestore shared room state (used when playing outside Free4Talk)
  const localPlayerIdRef = useRef<string>(getOrCreateLocalPlayerId());
  const localPlayerId = localPlayerIdRef.current;
  const [onlineRoomCode, setOnlineRoomCode] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomDoc | null>(null);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayer[]>([]);
  const [previewRoom, setPreviewRoom] = useState<OnlineRoomDoc | null>(null);
  const [previewPlayers, setPreviewPlayers] = useState<OnlinePlayer[]>([]);
  const roomVersionRef = useRef<number>(0);

  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialMatch(createSoloSeeds(progress.preferredPlayers, 'You'), {
      mode: 'solo',
      difficulty: 'normal',
      phase: 'title',
    })
  );
  const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [flyingCards, setFlyingCards] = useState<FlyingCardAnim[]>([]);
  const [confettiBurstKey, setConfettiBurstKey] = useState(0);
  const [discardPopKey, setDiscardPopKey] = useState(0);

  const animSeqRef = useRef(0);
  const seenActionsRef = useRef<Set<string>>(new Set());
  const seenOnlineActionsRef = useRef<Set<string>>(new Set());
  const gameStateRef = useRef(gameState);
  const progressRef = useRef(progress);
  const f4tStateRef = useRef(f4tState);
  const onlineRoomRef = useRef<OnlineRoomDoc | null>(onlineRoom);
  const onlinePlayersRef = useRef<OnlinePlayer[]>(onlinePlayers);
  const inF4tLobbyRef = useRef(inF4tLobby);
  const f4tExitedLobbyToSoloRef = useRef(f4tExitedLobbyToSolo);
  const f4tLobbyPlayersRef = useRef<F4TLobbyPlayer[]>(f4tLobbyPlayers);
  const f4tFillWithBotsRef = useRef(f4tFillWithBots);
  const f4tMaxPlayersRef = useRef<PlayerCount>(f4tMaxPlayers);
  const f4tLobbyStatusRef = useRef<'waiting' | 'playing'>(f4tLobbyStatus);
  const seenF4tParticipantsRef = useRef<Set<string>>(new Set());
  const [kickCooldownUntil, setKickCooldownUntil] = useState(0);
  const [kickSecondsLeft, setKickSecondsLeft] = useState(0);
  const f4tOwnerSeededRef = useRef(false);
  const f4tGuestJoinedRef = useRef(false);
  const f4tRejoinSentAtRef = useRef(0);
  const kickedUntilByPlayerRef = useRef<Map<string, number>>(new Map());
  const kickCooldownUntilRef = useRef(0);
  const onlineEffectiveHostIdRef = useRef<string>(localPlayerId);

  gameStateRef.current = gameState;
  progressRef.current = progress;
  f4tStateRef.current = f4tState;
  onlineRoomRef.current = onlineRoom;
  onlinePlayersRef.current = onlinePlayers;
  inF4tLobbyRef.current = inF4tLobby;
  f4tExitedLobbyToSoloRef.current = f4tExitedLobbyToSolo;
  f4tLobbyPlayersRef.current = f4tLobbyPlayers;
  f4tFillWithBotsRef.current = f4tFillWithBots;
  f4tMaxPlayersRef.current = f4tMaxPlayers;
  f4tLobbyStatusRef.current = f4tLobbyStatus;
  kickCooldownUntilRef.current = kickCooldownUntil;
  if (onlineRoom) {
    roomVersionRef.current = Math.max(roomVersionRef.current, onlineRoom.version);
  }

  // Live 1-second countdown after being kicked (30s rejoin lock)
  useEffect(() => {
    if (kickCooldownUntil <= Date.now()) {
      setKickSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.ceil((kickCooldownUntil - Date.now()) / 1000);
      if (rem <= 0) {
        setKickSecondsLeft(0);
        setKickCooldownUntil(0);
        setLobbyError((prev) =>
          prev && prev.includes('removed from the lobby') ? null : prev
        );
      } else {
        setKickSecondsLeft(rem);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [kickCooldownUntil]);

  const isOnlineRoom = Boolean(onlineRoomCode && onlineRoom);
  const onlineEffectiveHostId = useMemo(() => {
    if (!onlineRoom) return localPlayerId;
    return resolveEffectiveHostId(onlineRoom.hostId, onlinePlayers);
  }, [localPlayerId, onlinePlayers, onlineRoom]);
  onlineEffectiveHostIdRef.current = onlineEffectiveHostId;

  const isOnlineHost = Boolean(isOnlineRoom && onlineEffectiveHostId === localPlayerId);
  const isOnlineGuest = Boolean(isOnlineRoom && onlineEffectiveHostId !== localPlayerId);

  const f4tMyPlayerId = f4tState.me ? `f4t-${f4tState.me.id}` : '';
  const f4tOwnerUserId = useMemo(() => {
    if (!f4tState.inFree4Talk) return null;
    return f4tSdk.getOwnerId();
  }, [f4tState.inFree4Talk, f4tState.me, f4tState.participants]);
  const f4tLobbyHostId = useMemo(() => {
    if (f4tOwnerUserId) return `f4t-${f4tOwnerUserId}`;
    const owner = f4tLobbyPlayers.find((p) => p.isHost);
    if (owner) return owner.id;
    const sorted = [...f4tLobbyPlayers].sort((a, b) => a.id.localeCompare(b.id));
    return sorted[0]?.id ?? f4tMyPlayerId;
  }, [f4tLobbyPlayers, f4tMyPlayerId, f4tOwnerUserId]);
  // Strict Free4Talk Room Owner authority (only the room Owner controls lobby creation, settings & Start Game!)
  const isF4tHost = useMemo(() => {
    if (!f4tState.inFree4Talk || !f4tState.me) return true;
    if (f4tState.me.role === 'OWNER') return true;
    if (f4tState.participants.length === 0) return false;
    return f4tSdk.isHost();
  }, [f4tState.inFree4Talk, f4tState.me, f4tState.participants]);
  const isF4tHostRef = useRef<boolean>(isF4tHost);
  isF4tHostRef.current = isF4tHost;

  // Determine our local player ID on the active table
  const myPlayerId = useMemo(() => {
    if (isOnlineRoom) return localPlayerId;
    if ((gameState.mode === 'room' || inF4tLobby) && f4tState.inFree4Talk && f4tState.me) {
      return `f4t-${f4tState.me.id}`;
    }
    return 'human';
  }, [gameState.mode, inF4tLobby, isOnlineRoom, localPlayerId, f4tState.inFree4Talk, f4tState.me]);

  const isSpectator = useMemo(
    () =>
      gameState.mode === 'room' &&
      gameState.phase !== 'title' &&
      !gameState.players.some((p) => p.id === myPlayerId),
    [gameState.mode, gameState.phase, gameState.players, myPlayerId]
  );

  const myPlayerIndex = useMemo(() => {
    const idx = gameState.players.findIndex((p) => p.id === myPlayerId);
    return idx >= 0 ? idx : 0;
  }, [gameState.players, myPlayerId]);

  const isGuestClient =
    isOnlineGuest || (!isOnlineRoom && gameState.mode === 'room' && f4tState.inFree4Talk && !isF4tHost);

  // Startup Firestore connectivity check (standalone fallback)
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  // Subscribe to live room status on TitleScreen so friends immediately see when host creates a lobby
  useEffect(() => {
    if (gameState.phase !== 'title' || isOnlineRoom || f4tState.inFree4Talk) return;
    const unsub = subscribeToRoom(
      DEFAULT_ROOM_CODE,
      (room) => {
        setPreviewRoom(room);
        if (!room) setPreviewPlayers([]);
      },
      () => {}
    );
    return unsub;
  }, [f4tState.inFree4Talk, gameState.phase, isOnlineRoom]);

  const previewRoomExists = Boolean(previewRoom);

  // Only list preview players when the parent room document actually exists (avoids permission error)
  useEffect(() => {
    if (
      gameState.phase !== 'title' ||
      isOnlineRoom ||
      f4tState.inFree4Talk ||
      !previewRoomExists
    ) {
      if (!previewRoomExists) setPreviewPlayers([]);
      return;
    }
    const unsub = subscribeToRoomPlayers(
      DEFAULT_ROOM_CODE,
      (list) => setPreviewPlayers(list),
      () => {}
    );
    return unsub;
  }, [f4tState.inFree4Talk, gameState.phase, isOnlineRoom, previewRoomExists]);

  // Remove player from standalone Firestore room on tab close / refresh so ghost lobbies never linger
  useEffect(() => {
    if (!onlineRoomCode) return;
    const handleUnload = () => {
      leaveOnlineRoom(onlineRoomCode, localPlayerId).catch(() => {});
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [localPlayerId, onlineRoomCode]);

  // Keep active standalone Firestore rooms fresh while the host is present
  useEffect(() => {
    if (!onlineRoomCode || !onlineRoom || onlineEffectiveHostId !== localPlayerId) return;
    const id = window.setInterval(() => {
      touchRoomHeartbeat(onlineRoomCode, roomVersionRef.current).catch(() => {});
    }, 60_000);
    return () => window.clearInterval(id);
  }, [localPlayerId, onlineEffectiveHostId, onlineRoom, onlineRoomCode]);

  const broadcastF4tLobby = useCallback(
    (
      players: F4TLobbyPlayer[],
      status: 'waiting' | 'playing',
      maxPlayers: PlayerCount,
      fillWithBots: boolean,
      targetUserId?: string
    ) => {
      if (!f4tStateRef.current.inFree4Talk || !f4tSdk.isHost()) return;
      const ownerId = f4tSdk.getOwnerId() ?? '';
      const payload: RoomPayload = {
        type: 'LOBBY_SYNC',
        actionId: makeActionId(),
        players,
        fillWithBots,
        difficulty: 'normal',
        maxPlayers,
        status,
        reset: true,
        hostId: ownerId ? `f4t-${ownerId}` : '',
        ownerId: ownerId || undefined,
      };
      if (targetUserId) {
        f4tSdk.sendTo(targetUserId, payload, 'TCP');
      } else {
        f4tSdk.broadcast(payload, 'TCP');
      }
    },
    []
  );

  // Inside Free4Talk: everyone (including Owner) lands on TitleScreen first; lobby opens only after Owner clicks Create Room
  useEffect(() => {
    if (!f4tState.inFree4Talk || !f4tState.me) return;
    if (f4tExitedLobbyToSoloRef.current) return;
    if (gameState.phase !== 'title') return;
    // Wait briefly for PARTICIPANT_LIST when role isn't explicitly OWNER
    if (f4tState.me.role !== 'OWNER' && f4tState.participants.length === 0) {
      return;
    }

    const me = f4tState.me;
    const myId = `f4t-${me.id}`;
    const ownerUserId = f4tSdk.getOwnerId();
    const amOwner = f4tSdk.isHost();

    // Guests stay on TitleScreen and request live lobby preview until they click "Join Room"
    if (!amOwner && !f4tGuestJoinedRef.current) {
      const req: RoomPayload = { type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId };
      if (ownerUserId) {
        f4tSdk.sendTo(ownerUserId, req, 'TCP');
      } else {
        f4tSdk.broadcast(req, 'TCP');
      }
    }
  }, [f4tState.inFree4Talk, f4tState.me, f4tState.participants, gameState.phase]);

  // Inside Free4Talk: sync newly arriving participants immediately (handles late joiners cleanly!)
  useEffect(() => {
    if (!f4tState.inFree4Talk || !f4tState.me) return;
    const currentIds = f4tState.participants.map((p) => p.id);
    const newIds = currentIds.filter(
      (id) => id !== f4tState.me?.id && !seenF4tParticipantsRef.current.has(id)
    );
    if (newIds.length === 0) return;
    currentIds.forEach((id) => seenF4tParticipantsRef.current.add(id));

    if (f4tSdk.isHost()) {
      const status: 'waiting' | 'playing' =
        gameStateRef.current.mode === 'room' && gameStateRef.current.phase !== 'title'
          ? 'playing'
          : 'waiting';
      newIds.forEach((id) => {
        broadcastF4tLobby(
          f4tLobbyPlayersRef.current,
          status,
          f4tMaxPlayersRef.current,
          f4tFillWithBotsRef.current,
          id
        );
        if (status === 'playing') {
          f4tSdk.sendTo(id, { type: 'STATE_SYNC', actionId: makeActionId(), state: gameStateRef.current }, 'TCP');
        }
      });
      return;
    }

    const myId = `f4t-${f4tState.me.id}`;
    newIds.forEach((id) => {
      f4tSdk.sendTo(id, { type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId }, 'TCP');
    });
  }, [broadcastF4tLobby, f4tState.inFree4Talk, f4tState.me, f4tState.participants]);

  // Live lobby preview shown right on the TitleScreen
  const liveLobby = useMemo<LiveLobbyPreview | null>(() => {
    if (f4tState.inFree4Talk) {
      if (f4tLobbyPlayers.length === 0) return null;
      const host = f4tLobbyPlayers.find((p) => p.isHost) ?? f4tLobbyPlayers[0];
      return {
        status: f4tLobbyStatus,
        hostName: host?.name ?? 'Host',
        hostF4tUserId: host?.f4tUserId,
        players: f4tLobbyPlayers,
        maxPlayers: f4tMaxPlayers,
      };
    }
    if (
      previewRoom &&
      isRoomFresh(previewRoom) &&
      previewPlayers.length > 0 &&
      (previewRoom.status === 'waiting' || previewRoom.status === 'playing')
    ) {
      const hostId = resolveEffectiveHostId(previewRoom.hostId, previewPlayers);
      const hostName =
        previewPlayers.find((p) => p.id === hostId)?.name ?? previewRoom.hostName;
      return {
        status: previewRoom.status,
        hostName,
        players: previewPlayers,
        maxPlayers: previewRoom.maxPlayers || 2,
      };
    }
    return null;
  }, [f4tLobbyPlayers, f4tLobbyStatus, f4tMaxPlayers, f4tState.inFree4Talk, previewPlayers, previewRoom]);

  // Mirror phase to document.body.dataset.state for testability
  useEffect(() => {
    document.body.dataset.state =
      (isOnlineRoom && onlineRoom?.status === 'waiting') || inF4tLobby
        ? 'lobby'
        : gameState.phase;
  }, [gameState.phase, inF4tLobby, isOnlineRoom, onlineRoom?.status]);

  // Sync audio mute preferences
  useEffect(() => {
    soundEngine.setMuted(progress.muted);
    soundEngine.setMusicMuted(progress.musicMuted);
  }, [progress.muted, progress.musicMuted]);

  const spawnFly = useCallback(
    (card: Card, faceDown: boolean, from: FlyingCardAnim['from'], to: FlyingCardAnim['to']) => {
      animSeqRef.current += 1;
      const id = animSeqRef.current;
      setFlyingCards((prev) => [...prev.slice(-6), { id, card, faceDown, from, to }]);
      window.setTimeout(() => {
        setFlyingCards((prev) => prev.filter((item) => item.id !== id));
      }, 390);
    },
    []
  );

  const celebrateEffect = useCallback(
    (
      effect: string | undefined,
      card: Card,
      fromSeat: FlyingCardAnim['from'],
      winnerIsHuman: boolean
    ) => {
      spawnFly(card, false, fromSeat, 'discard');
      setDiscardPopKey((k) => k + 1);
      if (effect === 'win') {
        if (winnerIsHuman) {
          soundEngine.playWin();
          setConfettiBurstKey((k) => k + 1);
        } else {
          soundEngine.playLose();
        }
      } else if (effect === 'skip') {
        soundEngine.playSkip();
      } else if (effect === 'reverse') {
        soundEngine.playReverse();
      } else if (effect === 'draw2') {
        soundEngine.playDrawPenalty(2);
      } else if (effect === 'wild4') {
        soundEngine.playWild();
        soundEngine.playDrawPenalty(4);
      } else if (effect === 'wild') {
        soundEngine.playWild();
      } else {
        soundEngine.playCardSnap();
      }
    },
    [spawnFly]
  );

  const finalizeMatch = useCallback(
    (finishedState: GameState) => {
      const result = applyMatchOutcome(progressRef.current, finishedState, myPlayerId);
      setProgress(result.progress);
      saveProgress(result.progress);
      setRoundSummary(result.summary);
      if (result.summary.winnerIsHuman) {
        setConfettiBurstKey((k) => k + 1);
      }
    },
    [myPlayerId]
  );

  // Push updated gameState to Firestore (when hosting an online room) or Free4Talk
  const broadcastIfHost = useCallback(
    (next: GameState, statusOverride?: 'playing' | 'finished') => {
      if (onlineRoomCode && onlineEffectiveHostIdRef.current === localPlayerId) {
        const nextVersion = roomVersionRef.current + 1;
        roomVersionRef.current = nextVersion;
        const roomStatus = statusOverride ?? (next.phase === 'gameover' ? 'finished' : 'playing');
        pushRoomGameState(onlineRoomCode, roomStatus, nextVersion, next).catch((err) => {
          console.error('Failed to sync room state:', err);
        });
        return;
      }
      if (next.mode === 'room' && f4tStateRef.current.inFree4Talk && isF4tHostRef.current) {
        f4tSdk.broadcast({ type: 'STATE_SYNC', actionId: makeActionId(), state: next }, 'TCP');
      }
    },
    [localPlayerId, onlineRoomCode]
  );

  const executePlay = useCallback(
    (actorId: string, cardId: string, chosenColor?: CardColor) => {
      const current = gameStateRef.current;
      const actorIdx = current.players.findIndex((p) => p.id === actorId);
      const actorCard = current.players[actorIdx]?.hand.find((c) => c.id === cardId);
      const res = playCard(current, actorId, cardId, chosenColor);
      if (!res.ok) return;

      const myIdx = Math.max(
        0,
        res.state.players.findIndex((p) => p.id === myPlayerId)
      );
      const fromSeat = getSeatSlot(actorIdx, myIdx, res.state.players.length);
      if (actorCard) {
        celebrateEffect(res.effect, actorCard, fromSeat, res.state.winnerId === myPlayerId);
      }

      setGameState(res.state);
      broadcastIfHost(res.state, res.effect === 'win' ? 'finished' : 'playing');
      if (res.effect === 'win') {
        finalizeMatch(res.state);
      }
    },
    [broadcastIfHost, celebrateEffect, finalizeMatch, myPlayerId]
  );

  const executeDraw = useCallback(
    (actorId: string) => {
      const current = gameStateRef.current;
      const res = drawCard(current, actorId);
      if (!res.ok) return;
      const actorIdx = res.state.players.findIndex((p) => p.id === actorId);
      const myIdx = Math.max(
        0,
        res.state.players.findIndex((p) => p.id === myPlayerId)
      );
      const toSeat = getSeatSlot(actorIdx, myIdx, res.state.players.length);
      if (res.drawnCard) {
        spawnFly(res.drawnCard, actorId !== myPlayerId, 'deck', toSeat);
      }
      soundEngine.playDraw();
      setGameState(res.state);
      broadcastIfHost(res.state);
    },
    [broadcastIfHost, myPlayerId, spawnFly]
  );

  const executePass = useCallback(
    (actorId: string) => {
      const next = passAfterDraw(gameStateRef.current, actorId);
      setGameState(next);
      broadcastIfHost(next);
    },
    [broadcastIfHost]
  );

  const executeCallUno = useCallback(
    (actorId: string) => {
      const res = callUno(gameStateRef.current, actorId);
      if (!res.ok) return;
      soundEngine.playUnoShout();
      setGameState(res.state);
      broadcastIfHost(res.state);
    },
    [broadcastIfHost]
  );

  const executeCatchUno = useCallback(
    (catcherId: string, targetId: string) => {
      const res = catchUno(gameStateRef.current, catcherId, targetId);
      if (!res.ok) return;
      soundEngine.playCatch();
      setGameState(res.state);
      broadcastIfHost(res.state);
    },
    [broadcastIfHost]
  );

  // Start an online friend match (effective Host only!)
  const startOnlineHostMatch = useCallback(async () => {
    const room = onlineRoomRef.current;
    const joined = onlinePlayersRef.current;
    if (!room || !onlineRoomCode || onlineEffectiveHostIdRef.current !== localPlayerId) return;
    soundEngine.unlock();

    const targetSeats = Math.max(2, Math.min(4, Math.max(room.maxPlayers || 4, joined.length)));
    const effectiveHostId = resolveEffectiveHostId(room.hostId, joined);
    const seeds: PlayerSeed[] = joined.slice(0, targetSeats).map((p) => ({
      id: p.id,
      name: p.name,
      isBot: false,
      isHost: p.id === effectiveHostId,
      avatarColor: p.avatarColor,
    }));

    if (room.fillWithBots && seeds.length < targetSeats) {
      const needed = targetSeats - seeds.length;
      for (let i = 0; i < needed; i += 1) {
        const bot = BOT_ROSTER[i % BOT_ROSTER.length];
        seeds.push({
          id: `bot-${i + 1}`,
          name: bot.name,
          isBot: true,
          avatarColor: bot.color,
        });
      }
    }

    if (seeds.length < 2) return;

    const next = createInitialMatch(seeds, {
      mode: 'room',
      difficulty: 'normal',
      phase: 'playing',
    });

    seenOnlineActionsRef.current.clear();
    setPendingWildCard(null);
    setRoundSummary(null);
    setGameState(next);
    soundEngine.playCardSnap();

    const nextVersion = roomVersionRef.current + 1;
    roomVersionRef.current = nextVersion;
    await pushRoomGameState(onlineRoomCode, 'playing', nextVersion, next);
  }, [localPlayerId, onlineRoomCode]);

  // Subscribe to live Firestore room + players when inside a standalone shared room
  useEffect(() => {
    if (!onlineRoomCode) return;

    const unsubRoom = subscribeToRoom(
      onlineRoomCode,
      (room) => {
        if (!room) {
          setOnlineRoomCode(null);
          setOnlineRoom(null);
          setLobbyError('This room was reset. Tap Join Room to enter again.');
          return;
        }
        setOnlineRoom(room);
        // Guests mirror host's authoritative gameState cleanly
        if (onlineEffectiveHostIdRef.current !== localPlayerId && room.gameState) {
          const prevEvent = gameStateRef.current.eventCounter;
          const prevTurn = gameStateRef.current.turnNumber;
          setGameState(room.gameState);
          if (room.gameState.turnNumber !== prevTurn) {
            setDiscardPopKey((k) => k + 1);
            soundEngine.playCardSnap();
          }
          if (room.gameState.eventCounter !== prevEvent) {
            const evt = room.gameState.lastEvent?.text || '';
            if (evt.includes('UNO!')) soundEngine.playUnoShout();
            else if (evt.includes('CAUGHT')) soundEngine.playCatch();
            else if (evt.includes('FEVER')) soundEngine.playFeverStart();
          }
          if (room.status === 'finished' && room.gameState.winnerId) {
            finalizeMatch(room.gameState);
          } else {
            setRoundSummary(null);
          }
        }
      },
      (err) => {
        console.error('Room listener error:', err);
      }
    );

    const unsubPlayers = subscribeToRoomPlayers(onlineRoomCode, (list) => {
      const wasListed = onlinePlayersRef.current.some((p) => p.id === localPlayerId);
      const stillListed = list.some((p) => p.id === localPlayerId);
      const roomNow = onlineRoomRef.current;
      setOnlinePlayers(list);
      if (
        wasListed &&
        !stillListed &&
        roomNow &&
        roomNow.status === 'waiting' &&
        onlineEffectiveHostIdRef.current !== localPlayerId
      ) {
        setOnlineRoomCode(null);
        setOnlineRoom(null);
        setOnlinePlayers([]);
        setKickCooldownUntil(Date.now() + 30_000);
        setLobbyError('You were removed from the lobby. Please wait 30s to rejoin.');
      }
    });

    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [finalizeMatch, localPlayerId, onlineRoomCode]);

  // Effective host listens to guest move action queue in Firestore
  useEffect(() => {
    if (!onlineRoomCode || !onlineRoom || onlineEffectiveHostId !== localPlayerId) return;

    const unsubActions = subscribeToRoomActions(onlineRoomCode, (action: OnlineActionDoc) => {
      if (!action?.id || seenOnlineActionsRef.current.has(action.id)) return;
      seenOnlineActionsRef.current.add(action.id);

      // Process authoritatively
      if (action.type === 'play' && action.cardId) {
        executePlay(action.playerId, action.cardId, action.chosenColor);
      } else if (action.type === 'draw') {
        executeDraw(action.playerId);
      } else if (action.type === 'pass') {
        executePass(action.playerId);
      } else if (action.type === 'uno') {
        executeCallUno(action.playerId);
      } else if (action.type === 'catch' && action.targetId) {
        executeCatchUno(action.playerId, action.targetId);
      } else if (action.type === 'rematch') {
        startOnlineHostMatch().catch(() => {});
      }

      // Clean up processed action doc
      deleteOnlineAction(onlineRoomCode, action.id).catch(() => {});
    });

    return unsubActions;
  }, [
    executeCallUno,
    executeCatchUno,
    executeDraw,
    executePass,
    executePlay,
    localPlayerId,
    onlineEffectiveHostId,
    onlineRoom,
    onlineRoomCode,
    startOnlineHostMatch,
  ]);

  // Create a room lobby as Host (no manual username prompt — uses Free4Talk profile or auto label)
  const handleCreateRoom = useCallback(async () => {
    setLobbyError(null);
    soundEngine.unlock();

    if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
      const me = f4tStateRef.current.me;
      const myId = `f4t-${me.id}`;
      const displayName = f4tSdk.getDisplayName(me, 1);
      setF4tExitedLobbyToSolo(false);
      setInF4tLobby(true);
      soundEngine.playCardSnap();
      if (f4tSdk.isHost()) {
        f4tOwnerSeededRef.current = true;
        const nextList = assignSeatAuthoritative(
          f4tLobbyPlayersRef.current,
          myId,
          me.id,
          displayName,
          0,
          f4tMaxPlayersRef.current,
          f4tSdk.getOwnerId()
        );
        f4tLobbyPlayersRef.current = nextList;
        setF4tLobbyPlayers(nextList);
        setF4tLobbyStatus('waiting');
        broadcastF4tLobby(nextList, 'waiting', f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
      } else {
        const ownerUserId = f4tSdk.getOwnerId();
        const req: RoomPayload = { type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId };
        if (ownerUserId) f4tSdk.sendTo(ownerUserId, req, 'TCP');
        else f4tSdk.broadcast(req, 'TCP');
      }
      return;
    }

    const autoName = `Player ${localPlayerId.slice(-3).toUpperCase()}`;
    setLobbyBusy(true);
    try {
      const res = await createSharedRoomByHost(localPlayerId, autoName, 2, false, true);
      if (!res.ok) {
        setLobbyError(res.error);
      } else {
        roomVersionRef.current = res.room.version;
        setOnlineRoom(res.room);
        setOnlineRoomCode(res.room.code);
        setOnlinePlayers(res.players);
        soundEngine.playCardSnap();
      }
    } catch (error) {
      console.error('Create room error:', error);
      setLobbyError('Could not create room. Please check your connection and try again.');
    } finally {
      setLobbyBusy(false);
    }
  }, [broadcastF4tLobby, localPlayerId]);

  // Unified Room Join (Free4Talk voice room SDK when inside F4T, Firestore shared room standalone)
  const handleJoinRoomByName = useCallback(async () => {
    const cooldownRemMs = kickCooldownUntilRef.current - Date.now();
    if (cooldownRemMs > 0) {
      const sec = Math.ceil(cooldownRemMs / 1000);
      setLobbyError(`Please wait ${sec}s before rejoining the lobby.`);
      return;
    }
    setLobbyError(null);
    soundEngine.unlock();

    // Inside a Free4Talk voice room: enter Shared Lobby & sync with Room Owner
    if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
      const me = f4tStateRef.current.me;
      const myId = `f4t-${me.id}`;
      const displayName = f4tSdk.getDisplayName(me, 1);
      setF4tExitedLobbyToSolo(false);
      setInF4tLobby(true);
      soundEngine.playCardSnap();
      const ownerUserId = f4tSdk.getOwnerId();
      f4tGuestJoinedRef.current = true;
      f4tRejoinSentAtRef.current = 0;
      const guestEntry: F4TLobbyPlayer = {
        id: myId,
        name: displayName,
        avatarColor: UNO_SEAT_ROLES[1].hex,
        isHost: f4tSdk.isHost(),
        f4tUserId: me.id,
        seatIndex: f4tSdk.isHost() ? 0 : null,
      };
      if (f4tSdk.isHost()) {
        const nextList = assignSeatAuthoritative(
          f4tLobbyPlayersRef.current,
          myId,
          me.id,
          displayName,
          0,
          f4tMaxPlayersRef.current,
          ownerUserId
        );
        f4tLobbyPlayersRef.current = nextList;
        setF4tLobbyPlayers(nextList);
        broadcastF4tLobby(nextList, 'waiting', f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
      } else {
        if (ownerUserId) {
          f4tSdk.sendTo(ownerUserId, { type: 'PLAYER_JOIN', actionId: makeActionId(), player: guestEntry }, 'TCP');
          f4tSdk.sendTo(ownerUserId, { type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId }, 'TCP');
        } else {
          f4tSdk.broadcast({ type: 'PLAYER_JOIN', actionId: makeActionId(), player: guestEntry }, 'TCP');
          f4tSdk.broadcast({ type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId }, 'TCP');
        }
      }
      return;
    }

    // Outside Free4Talk: join the live shared Firestore lobby with an automatic non-personal player label
    const autoName = `Player ${localPlayerId.slice(-3).toUpperCase()}`;
    setLobbyBusy(true);
    try {
      const res = await joinSharedRoomByName(localPlayerId, autoName, difficulty);
      if (!res.ok) {
        setLobbyError(res.error);
      } else {
        roomVersionRef.current = res.room.version;
        setOnlineRoom(res.room);
        setOnlineRoomCode(res.room.code);
        setOnlinePlayers(res.players);
        soundEngine.playCardSnap();
      }
    } catch (error) {
      console.error('Join room error:', error);
      setLobbyError('Could not join room. Please check your connection and try again.');
    } finally {
      setLobbyBusy(false);
    }
  }, [broadcastF4tLobby, difficulty, localPlayerId]);

  const handleLeaveOnlineRoom = useCallback(() => {
    if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
      const myId = `f4t-${f4tStateRef.current.me.id}`;
      const amOwner = f4tSdk.isHost();
      setInF4tLobby(false);
      setF4tExitedLobbyToSolo(true);
      f4tOwnerSeededRef.current = false;
      f4tGuestJoinedRef.current = false;
      f4tRejoinSentAtRef.current = 0;
      if (amOwner) {
        f4tLobbyPlayersRef.current = [];
        setF4tLobbyPlayers([]);
        setF4tLobbyStatus('waiting');
        broadcastF4tLobby([], 'waiting', f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
      } else {
        f4tSdk.broadcast({ type: 'PLAYER_LEAVE', actionId: makeActionId(), playerId: myId }, 'TCP');
        setF4tLobbyPlayers((prev) => {
          const next = prev.filter((p) => p.id !== myId);
          if (next.length === 0) setF4tLobbyStatus('waiting');
          return next;
        });
      }
    }
    if (onlineRoomCode) {
      leaveOnlineRoom(onlineRoomCode, localPlayerId).catch(() => {});
    }
    setOnlineRoomCode(null);
    setOnlineRoom(null);
    setOnlinePlayers([]);
    setPendingWildCard(null);
    setRoundSummary(null);
    setGameState((prev) => ({ ...prev, phase: 'title' }));
  }, [broadcastF4tLobby, localPlayerId, onlineRoomCode]);

  const handleKickPlayer = useCallback(
    (targetPlayerId: string) => {
      if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
        if (!f4tSdk.isHost()) return;
        const myId = `f4t-${f4tStateRef.current.me.id}`;
        if (targetPlayerId === myId) return;
        const filtered = f4tLobbyPlayersRef.current.filter((p) => p.id !== targetPlayerId);
        f4tLobbyPlayersRef.current = filtered;
        setF4tLobbyPlayers(filtered);
        const cooldownMs = 30_000;
        kickedUntilByPlayerRef.current.set(targetPlayerId, Date.now() + cooldownMs);
        const ownerId = f4tSdk.getOwnerId() ?? undefined;
        f4tSdk.broadcast(
          {
            type: 'PLAYER_KICK',
            actionId: makeActionId(),
            playerId: targetPlayerId,
            ownerId,
            cooldownMs,
          },
          'TCP'
        );
        broadcastF4tLobby(
          filtered,
          f4tLobbyStatusRef.current,
          f4tMaxPlayersRef.current,
          f4tFillWithBotsRef.current
        );
        return;
      }

      if (onlineRoomCode && isOnlineHost && targetPlayerId !== localPlayerId) {
        leaveOnlineRoom(onlineRoomCode, targetPlayerId).catch(() => {});
        setOnlinePlayers((prev) => prev.filter((p) => p.id !== targetPlayerId));
      }
    },
    [broadcastF4tLobby, isOnlineHost, localPlayerId, onlineRoomCode]
  );

  const handleSelectSeat = useCallback(
    (seatIndex: number | null) => {
      soundEngine.unlock();
      const displayName = f4tStateRef.current.me ? f4tSdk.getDisplayName(f4tStateRef.current.me, 1) : 'Player';

      if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
        const me = f4tStateRef.current.me;
        const myId = `f4t-${me.id}`;
        if (f4tSdk.isHost()) {
          const nextList = assignSeatAuthoritative(
            f4tLobbyPlayersRef.current,
            myId,
            me.id,
            displayName,
            seatIndex,
            f4tMaxPlayersRef.current,
            f4tSdk.getOwnerId()
          );
          f4tLobbyPlayersRef.current = nextList;
          setF4tLobbyPlayers(nextList);
          soundEngine.playCardSnap();
          broadcastF4tLobby(nextList, f4tLobbyStatusRef.current, f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
        } else {
          const ownerUserId = f4tSdk.getOwnerId();
          const req: RoomPayload = {
            type: 'REQ_SELECT_SEAT',
            actionId: makeActionId(),
            playerId: myId,
            f4tUserId: me.id,
            name: displayName,
            seatIndex,
          };
          if (ownerUserId) {
            f4tSdk.sendTo(ownerUserId, req, 'TCP');
          } else {
            f4tSdk.broadcast(req, 'TCP');
          }
          soundEngine.playCardSnap();
        }
        return;
      }

      if (onlineRoomCode && onlineRoom && seatIndex !== null && seatIndex >= 0 && seatIndex < UNO_SEAT_ROLES.length) {
        const role = UNO_SEAT_ROLES[seatIndex];
        const takenByOther = onlinePlayersRef.current.some(
          (p) => p.id !== localPlayerId && p.avatarColor.toUpperCase() === role.hex.toUpperCase()
        );
        if (takenByOther) return;
        updatePlayerSeatColor(onlineRoomCode, localPlayerId, role.hex).catch(() => {});
        soundEngine.playCardSnap();
      }
    },
    [broadcastF4tLobby, localPlayerId, onlineRoom, onlineRoomCode]
  );

  const handleReturnToLobby = useCallback(() => {
    soundEngine.unlock();
    if (f4tStateRef.current.inFree4Talk && f4tSdk.isHost()) {
      const ownerId = f4tSdk.getOwnerId() ?? '';
      setPendingWildCard(null);
      setRoundSummary(null);
      setF4tLobbyStatus('waiting');
      setInF4tLobby(true);
      setGameState((prev) => ({ ...prev, phase: 'title' }));
      f4tSdk.broadcast({ type: 'RETURN_TO_LOBBY', actionId: makeActionId(), ownerId }, 'TCP');
      broadcastF4tLobby(
        f4tLobbyPlayersRef.current,
        'waiting',
        f4tMaxPlayersRef.current,
        f4tFillWithBotsRef.current
      );
      return;
    }
    if (onlineRoomCode && isOnlineHost) {
      const nextVersion = roomVersionRef.current + 1;
      roomVersionRef.current = nextVersion;
      setPendingWildCard(null);
      setRoundSummary(null);
      pushRoomGameState(onlineRoomCode, 'waiting', nextVersion, null).catch(() => {});
    }
  }, [broadcastF4tLobby, isOnlineHost, onlineRoomCode]);

  const handleToggleFillBots = useCallback(() => {
    if (inF4tLobbyRef.current) {
      if (!f4tSdk.isHost()) return;
      const nextFill = !f4tFillWithBotsRef.current;
      f4tFillWithBotsRef.current = nextFill;
      setF4tFillWithBots(nextFill);
      broadcastF4tLobby(f4tLobbyPlayersRef.current, 'waiting', f4tMaxPlayersRef.current, nextFill);
      return;
    }
    if (!onlineRoomCode || !onlineRoom || !isOnlineHost) return;
    updateRoomSettings(onlineRoomCode, roomVersionRef.current, {
      fillWithBots: !onlineRoom.fillWithBots,
    }).catch(() => {});
  }, [broadcastF4tLobby, isOnlineHost, onlineRoom, onlineRoomCode]);

  const handleChangeMaxPlayers = useCallback(
    (count: PlayerCount) => {
      if (inF4tLobbyRef.current) {
        if (!f4tSdk.isHost()) return;
        const nextList = f4tLobbyPlayersRef.current.map((p) => {
          if (typeof p.seatIndex === 'number' && p.seatIndex >= count) {
            return { ...p, seatIndex: null };
          }
          return p;
        });
        f4tMaxPlayersRef.current = count;
        f4tLobbyPlayersRef.current = nextList;
        setF4tMaxPlayers(count);
        setF4tLobbyPlayers(nextList);
        broadcastF4tLobby(nextList, 'waiting', count, f4tFillWithBotsRef.current);
        return;
      }
      if (!onlineRoomCode || !onlineRoom || !isOnlineHost) return;
      if (count < onlinePlayersRef.current.length) return;
      updateRoomSettings(onlineRoomCode, roomVersionRef.current, {
        maxPlayers: count,
      }).catch(() => {});
    },
    [broadcastF4tLobby, isOnlineHost, onlineRoom, onlineRoomCode]
  );

  // Solo or Free4Talk Voice Room Start
  const startLocalOrF4tMatch = useCallback(
    (modeOverride?: GameMode) => {
      soundEngine.unlock();
      const targetMode = modeOverride ?? gameMode;

      let seeds: PlayerSeed[];
      if (targetMode === 'room' && f4tStateRef.current.inFree4Talk) {
        if (!f4tSdk.isHost()) return;
        const maxSeats = f4tMaxPlayersRef.current;
        const fillBots = f4tFillWithBotsRef.current;
        const orderedSeated = getOrderedSeatedPlayers(f4tLobbyPlayersRef.current, maxSeats);
        const ownerUserId = f4tSdk.getOwnerId();

        seeds = [];
        for (let s = 0; s < maxSeats; s += 1) {
          const role = UNO_SEAT_ROLES[s];
          const seated = orderedSeated.find((p) => p.seatIndex === s);
          if (seated) {
            seeds.push({
              id: seated.id,
              name: seated.name,
              isBot: false,
              isHost: Boolean(ownerUserId && seated.f4tUserId === ownerUserId),
              avatarColor: role.hex,
              f4tUserId: seated.f4tUserId,
            });
          } else if (fillBots) {
            const bot = BOT_ROSTER[s % BOT_ROSTER.length];
            seeds.push({
              id: `bot-${s + 1}`,
              name: bot.name,
              isBot: true,
              isHost: false,
              avatarColor: role.hex,
            });
          }
        }
        if (seeds.length < 2) return;
      } else {
        seeds = createSoloSeeds(playerCount, 'You');
      }

      const next = createInitialMatch(seeds, {
        mode: targetMode === 'room' && f4tStateRef.current.inFree4Talk ? 'room' : 'solo',
        difficulty,
        phase: 'playing',
      });
      setInF4tLobby(false);
      setPendingWildCard(null);
      setRoundSummary(null);
      setShowRules(false);
      setGameState(next);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      soundEngine.playCardSnap();
      if (next.mode === 'room' && f4tStateRef.current.inFree4Talk) {
        setF4tLobbyStatus('playing');
        broadcastF4tLobby(
          f4tLobbyPlayersRef.current,
          'playing',
          f4tMaxPlayersRef.current,
          f4tFillWithBotsRef.current
        );
        f4tSdk.broadcast({ type: 'START_MATCH', actionId: makeActionId(), state: next }, 'TCP');
      }
    },
    [broadcastF4tLobby, difficulty, gameMode, playerCount]
  );

  // Free4Talk SDK integration (Owner-authoritative Shared Lobby + seat selection + live match sync)
  useEffect(() => {
    f4tSdk.init();
    const unsub = f4tSdk.subscribe({
      onStateChange: (st) => {
        setF4tState(st);
        if (st.inFree4Talk && st.participants.length > 0 && f4tSdk.isHost()) {
          const activeIds = new Set(st.participants.map((p) => p.id));
          if (st.me) activeIds.add(st.me.id);
          const prev = f4tLobbyPlayersRef.current;
          const filtered = prev.filter((p) => !p.f4tUserId || activeIds.has(p.f4tUserId));
          if (filtered.length !== prev.length) {
            f4tLobbyPlayersRef.current = filtered;
            setF4tLobbyPlayers(filtered);
            const status: 'waiting' | 'playing' =
              gameStateRef.current.mode === 'room' && gameStateRef.current.phase !== 'title'
                ? 'playing'
                : 'waiting';
            broadcastF4tLobby(filtered, status, f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
          }
        }
      },
      onDisplayMode: (mode) => {
        soundEngine.setForceMuted(mode === 'MINIMIZED');
      },
      onMessage: (fromId, payload: RoomPayload) => {
        if (!payload?.actionId || seenActionsRef.current.has(payload.actionId)) return;
        seenActionsRef.current.add(payload.actionId);
        if (seenActionsRef.current.size > 300) {
          const first = seenActionsRef.current.values().next().value;
          if (first) seenActionsRef.current.delete(first);
        }

        const amOwner = f4tSdk.isHost();
        const ownerUserId = f4tSdk.getOwnerId();

        if (payload.type === 'PLAYER_JOIN') {
          if (amOwner) {
            const p = payload.player;
            const bannedUntil = kickedUntilByPlayerRef.current.get(p.id);
            if (bannedUntil && bannedUntil > Date.now()) {
              const remainingMs = bannedUntil - Date.now();
              const targetUserId = p.f4tUserId ?? (fromId || p.id.replace(/^f4t-/, ''));
              const kickNotice: RoomPayload = {
                type: 'PLAYER_KICK',
                actionId: makeActionId(),
                playerId: p.id,
                ownerId: ownerUserId ?? undefined,
                cooldownMs: remainingMs,
              };
              if (targetUserId) f4tSdk.sendTo(targetUserId, kickNotice, 'TCP');
              else f4tSdk.broadcast(kickNotice, 'TCP');
              return;
            }
            if (bannedUntil) {
              kickedUntilByPlayerRef.current.delete(p.id);
            }
            const existingPlayer = f4tLobbyPlayersRef.current.find((pl) => pl.id === p.id);
            const assignedSeat =
              typeof p.seatIndex === 'number' &&
              p.seatIndex >= 0 &&
              p.seatIndex < f4tMaxPlayersRef.current
                ? p.seatIndex
                : typeof existingPlayer?.seatIndex === 'number' &&
                  existingPlayer.seatIndex >= 0 &&
                  existingPlayer.seatIndex < f4tMaxPlayersRef.current
                ? existingPlayer.seatIndex
                : f4tLobbyStatusRef.current === 'waiting'
                ? findFirstOpenSeat(f4tLobbyPlayersRef.current, f4tMaxPlayersRef.current, p.id)
                : null;
            const nextList = assignSeatAuthoritative(
              f4tLobbyPlayersRef.current,
              p.id,
              p.f4tUserId ?? (fromId || p.id.replace(/^f4t-/, '')),
              p.name,
              assignedSeat,
              f4tMaxPlayersRef.current,
              ownerUserId
            );
            f4tLobbyPlayersRef.current = nextList;
            setF4tLobbyPlayers(nextList);
            broadcastF4tLobby(
              nextList,
              f4tLobbyStatusRef.current,
              f4tMaxPlayersRef.current,
              f4tFillWithBotsRef.current
            );
          }
          return;
        }

        if (payload.type === 'PLAYER_LEAVE') {
          const filtered = f4tLobbyPlayersRef.current.filter((p) => p.id !== payload.playerId);
          f4tLobbyPlayersRef.current = filtered;
          setF4tLobbyPlayers(filtered);
          if (filtered.length === 0) setF4tLobbyStatus('waiting');
          if (amOwner) {
            broadcastF4tLobby(filtered, f4tLobbyStatusRef.current, f4tMaxPlayersRef.current, f4tFillWithBotsRef.current);
          }
          return;
        }

        if (payload.type === 'PLAYER_KICK') {
          if (!f4tSdk.isFromOwner(fromId, payload.ownerId)) return;
          const filtered = f4tLobbyPlayersRef.current.filter((p) => p.id !== payload.playerId);
          f4tLobbyPlayersRef.current = filtered;
          setF4tLobbyPlayers(filtered);
          const me = f4tStateRef.current.me;
          if (me && payload.playerId === `f4t-${me.id}`) {
            const ms = Math.max(1000, payload.cooldownMs ?? 30_000);
            const sec = Math.ceil(ms / 1000);
            f4tGuestJoinedRef.current = false;
            f4tRejoinSentAtRef.current = 0;
            setInF4tLobby(false);
            setGameMode('room');
            setKickCooldownUntil(Date.now() + ms);
            setLobbyError(`You were removed from the lobby. Please wait ${sec}s to rejoin.`);
            if (gameStateRef.current.phase !== 'title') {
              setGameState((prev) => ({ ...prev, phase: 'title' }));
            }
          }
          return;
        }

        if (payload.type === 'REQ_SELECT_SEAT') {
          if (!amOwner) return;
          if (f4tLobbyStatusRef.current === 'playing' && gameStateRef.current.phase !== 'title') return;
          const nextList = assignSeatAuthoritative(
            f4tLobbyPlayersRef.current,
            payload.playerId,
            payload.f4tUserId,
            payload.name,
            payload.seatIndex,
            f4tMaxPlayersRef.current,
            ownerUserId
          );
          f4tLobbyPlayersRef.current = nextList;
          setF4tLobbyPlayers(nextList);
          broadcastF4tLobby(
            nextList,
            f4tLobbyStatusRef.current,
            f4tMaxPlayersRef.current,
            f4tFillWithBotsRef.current
          );
          return;
        }

        if (payload.type === 'REQ_LOBBY_STATE') {
          if (amOwner) {
            const target = fromId || undefined;
            const status: 'waiting' | 'playing' =
              gameStateRef.current.mode === 'room' && gameStateRef.current.phase !== 'title'
                ? 'playing'
                : 'waiting';
            broadcastF4tLobby(
              f4tLobbyPlayersRef.current,
              status,
              f4tMaxPlayersRef.current,
              f4tFillWithBotsRef.current,
              target
            );
            if (status === 'playing') {
              const stateMsg: RoomPayload = {
                type: 'STATE_SYNC',
                actionId: makeActionId(),
                state: gameStateRef.current,
              };
              if (target) f4tSdk.sendTo(target, stateMsg, 'TCP');
              else f4tSdk.broadcast(stateMsg, 'TCP');
            }
          }
          return;
        }

        if (payload.type === 'LOBBY_SYNC') {
          if (!f4tSdk.isFromOwner(fromId, payload.ownerId)) return;
          setF4tLobbyPlayers((prev) => {
            const next = payload.reset
              ? [...payload.players].slice(0, 4)
              : (() => {
                  const map = new Map<string, F4TLobbyPlayer>();
                  for (const p of payload.players) map.set(p.id, p);
                  for (const p of prev) {
                    if (!map.has(p.id)) map.set(p.id, p);
                  }
                  return Array.from(map.values()).slice(0, 4);
                })();
            f4tLobbyPlayersRef.current = next;
            return next;
          });
          setF4tFillWithBots(payload.fillWithBots);
          if (payload.maxPlayers === 2 || payload.maxPlayers === 3 || payload.maxPlayers === 4) {
            setF4tMaxPlayers(payload.maxPlayers);
          }
          if (payload.status === 'waiting' || payload.status === 'playing') {
            setF4tLobbyStatus(payload.status);
          }
          if (
            payload.status === 'waiting' &&
            !f4tExitedLobbyToSoloRef.current &&
            gameStateRef.current.phase === 'title' &&
            (amOwner || f4tGuestJoinedRef.current)
          ) {
            setInF4tLobby(true);
            const me = f4tStateRef.current.me;
            if (!amOwner && me) {
              const myId = `f4t-${me.id}`;
              const alreadyListed = payload.players.some((p) => p.id === myId);
              if (alreadyListed) {
                f4tRejoinSentAtRef.current = 0;
              } else if (Date.now() - f4tRejoinSentAtRef.current > 2500) {
                f4tRejoinSentAtRef.current = Date.now();
                const joinMsg: RoomPayload = {
                  type: 'PLAYER_JOIN',
                  actionId: makeActionId(),
                  player: {
                    id: myId,
                    name: f4tSdk.getDisplayName(me, 2),
                    avatarColor: UNO_SEAT_ROLES[1].hex,
                    isHost: false,
                    f4tUserId: me.id,
                    seatIndex: null,
                  },
                };
                if (ownerUserId) f4tSdk.sendTo(ownerUserId, joinMsg, 'TCP');
                else f4tSdk.broadcast(joinMsg, 'TCP');
              }
            }
          }
          return;
        }

        if (payload.type === 'LOBBY_SETTINGS') {
          if (!f4tSdk.isFromOwner(fromId)) return;
          setF4tFillWithBots(payload.fillWithBots);
          if (payload.maxPlayers === 2 || payload.maxPlayers === 3 || payload.maxPlayers === 4) {
            setF4tMaxPlayers(payload.maxPlayers);
          }
          return;
        }

        if (payload.type === 'RETURN_TO_LOBBY') {
          if (!f4tSdk.isFromOwner(fromId, payload.ownerId)) return;
          setPendingWildCard(null);
          setRoundSummary(null);
          setF4tLobbyStatus('waiting');
          setF4tExitedLobbyToSolo(false);
          setInF4tLobby(true);
          setGameState((prev) => ({ ...prev, phase: 'title' }));
          return;
        }

        if (payload.type === 'START_MATCH' || payload.type === 'STATE_SYNC') {
          if (!f4tSdk.isFromOwner(fromId)) return;
          setInF4tLobby(false);
          setF4tExitedLobbyToSolo(false);
          setF4tLobbyStatus(payload.state.phase === 'gameover' ? 'waiting' : 'playing');
          setPendingWildCard(null);
          setShowRules(false);
          setGameState(payload.state);
          if (payload.state.phase === 'gameover' && payload.state.winnerId) {
            finalizeMatch(payload.state);
          } else {
            setRoundSummary(null);
          }
          return;
        }

        // Strict Owner-only authoritative game move execution
        if (!amOwner) return;
        if (payload.type === 'REQ_PLAY_CARD') {
          executePlay(payload.playerId, payload.cardId, payload.chosenColor);
        } else if (payload.type === 'REQ_DRAW_CARD') {
          executeDraw(payload.playerId);
        } else if (payload.type === 'REQ_PASS_TURN') {
          executePass(payload.playerId);
        } else if (payload.type === 'REQ_CALL_UNO') {
          executeCallUno(payload.playerId);
        } else if (payload.type === 'REQ_CATCH_UNO') {
          executeCatchUno(payload.catcherId, payload.targetId);
        }
      },
    });
    return unsub;
  }, [
    broadcastF4tLobby,
    executeCallUno,
    executeCatchUno,
    executeDraw,
    executePass,
    executePlay,
    finalizeMatch,
  ]);

  // ?autostart=1 support (instant solo table for quick demos & tests)
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autoStartedRef.current = true;
      setGameMode('solo');
      startLocalOrF4tMatch('solo');
    }
  }, [startLocalOrF4tMatch]);

  // Human action dispatchers (route to Firestore queue if online guest, F4T if F4T guest, else direct)
  const dispatchAction = useCallback(
    (action: Omit<OnlineActionDoc, 'id'>) => {
      if (isOnlineGuest && onlineRoomCode) {
        sendOnlineAction(onlineRoomCode, action).catch(() => {});
        return true;
      }
      if (!isOnlineRoom && gameState.mode === 'room' && f4tState.inFree4Talk && !isF4tHost) {
        if (action.type === 'play' && action.cardId) {
          f4tSdk.broadcast({
            type: 'REQ_PLAY_CARD',
            actionId: makeActionId(),
            playerId: action.playerId,
            cardId: action.cardId,
            chosenColor: action.chosenColor,
          });
        } else if (action.type === 'draw') {
          f4tSdk.broadcast({ type: 'REQ_DRAW_CARD', actionId: makeActionId(), playerId: action.playerId });
        } else if (action.type === 'pass') {
          f4tSdk.broadcast({ type: 'REQ_PASS_TURN', actionId: makeActionId(), playerId: action.playerId });
        } else if (action.type === 'uno') {
          f4tSdk.broadcast({ type: 'REQ_CALL_UNO', actionId: makeActionId(), playerId: action.playerId });
        } else if (action.type === 'catch' && action.targetId) {
          f4tSdk.broadcast({
            type: 'REQ_CATCH_UNO',
            actionId: makeActionId(),
            catcherId: action.playerId,
            targetId: action.targetId,
          });
        } else if (action.type === 'rematch') {
          f4tSdk.broadcast({ type: 'REQ_REMATCH', actionId: makeActionId(), playerId: action.playerId });
        }
        return true;
      }
      return false;
    },
    [f4tState.inFree4Talk, gameState.mode, isF4tHost, isOnlineGuest, isOnlineRoom, onlineRoomCode]
  );

  const handleCardTap = useCallback(
    (card: Card) => {
      if (gameState.phase !== 'playing' || isSpectator) return;
      soundEngine.unlock();
      const current = gameState.players[gameState.currentPlayerIndex];
      if (!current || current.id !== myPlayerId) return;
      const playableIds = new Set(getPlayableCards(gameState, myPlayerId).map((c) => c.id));
      if (!playableIds.has(card.id)) return;

      if (card.color === 'wild') {
        setPendingWildCard(card);
        return;
      }

      if (!dispatchAction({ type: 'play', playerId: myPlayerId, cardId: card.id })) {
        executePlay(myPlayerId, card.id);
      }
    },
    [dispatchAction, executePlay, gameState, isSpectator, myPlayerId]
  );

  const handlePickWildColor = useCallback(
    (color: CardColor) => {
      if (!pendingWildCard) return;
      const cardId = pendingWildCard.id;
      setPendingWildCard(null);
      if (!dispatchAction({ type: 'play', playerId: myPlayerId, cardId, chosenColor: color })) {
        executePlay(myPlayerId, cardId, color);
      }
    },
    [dispatchAction, executePlay, myPlayerId, pendingWildCard]
  );

  const handleDrawTap = useCallback(() => {
    if (gameState.phase !== 'playing' || isSpectator) return;
    soundEngine.unlock();
    const current = gameState.players[gameState.currentPlayerIndex];
    if (!current || current.id !== myPlayerId) return;
    if (gameState.drawnCardId) {
      if (!dispatchAction({ type: 'pass', playerId: myPlayerId })) {
        executePass(myPlayerId);
      }
      return;
    }
    if (!dispatchAction({ type: 'draw', playerId: myPlayerId })) {
      executeDraw(myPlayerId);
    }
  }, [dispatchAction, executeDraw, executePass, gameState, isSpectator, myPlayerId]);

  const handleUnoTap = useCallback(() => {
    if (gameState.phase !== 'playing' || isSpectator) return;
    soundEngine.unlock();
    if (!dispatchAction({ type: 'uno', playerId: myPlayerId })) {
      executeCallUno(myPlayerId);
    }
  }, [dispatchAction, executeCallUno, gameState.phase, isSpectator, myPlayerId]);

  const handleCatchTap = useCallback(
    (targetId: string) => {
      if (gameState.phase !== 'playing' || isSpectator) return;
      soundEngine.unlock();
      if (!dispatchAction({ type: 'catch', playerId: myPlayerId, targetId })) {
        executeCatchUno(myPlayerId, targetId);
      }
    },
    [dispatchAction, executeCatchUno, gameState.phase, isSpectator, myPlayerId]
  );

  // Round Fever countdown timer (Host/Solo only)
  useEffect(() => {
    if (gameState.phase !== 'playing' || isGuestClient) return;
    const timer = window.setInterval(() => {
      setGameState((prev) => {
        if (prev.phase !== 'playing') return prev;
        const next = tickRoundTimer(prev, 1);
        if (next.feverActive && !prev.feverActive) {
          soundEngine.playFeverStart();
          broadcastIfHost(next);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [broadcastIfHost, gameState.phase, isGuestClient]);

  // AI Bot turn loop (Host/Solo only)
  useEffect(() => {
    if (gameState.phase !== 'playing' || isGuestClient) return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (!current || !current.isBot) return;

    const delay = gameState.drawnCardId ? 550 : 750 + Math.floor(Math.random() * 450);
    const timer = window.setTimeout(() => {
      const latest = gameStateRef.current;
      if (latest.phase !== 'playing') return;
      const bot = latest.players[latest.currentPlayerIndex];
      if (!bot || !bot.isBot) return;

      const vulnHuman = latest.players.find((p) => !p.isBot && p.unoVulnerable);
      if (
        vulnHuman &&
        Math.random() < (latest.difficulty === 'pro' ? 0.5 : latest.difficulty === 'normal' ? 0.28 : 0.1)
      ) {
        executeCatchUno(bot.id, vulnHuman.id);
        return;
      }

      const decision = chooseBotMove(latest, bot.id);
      if (decision.type === 'play' && decision.cardId) {
        if (decision.shouldCallUno) executeCallUno(bot.id);
        executePlay(bot.id, decision.cardId, decision.chosenColor);
      } else if (decision.type === 'pass') {
        executePass(bot.id);
      } else {
        executeDraw(bot.id);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    executeCallUno,
    executeCatchUno,
    executeDraw,
    executePass,
    executePlay,
    gameState.currentPlayerIndex,
    gameState.drawnCardId,
    gameState.phase,
    gameState.players,
    gameState.turnNumber,
    isGuestClient,
  ]);

  const toggleMute = useCallback(() => {
    soundEngine.unlock();
    setProgress((prev) => {
      const next = { ...prev, muted: !prev.muted };
      saveProgress(next);
      return next;
    });
  }, []);

  const toggleMusic = useCallback(() => {
    soundEngine.unlock();
    setProgress((prev) => {
      const next = { ...prev, musicMuted: !prev.musicMuted, muted: prev.musicMuted ? false : prev.muted };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleSelectPlayers = (count: PlayerCount) => {
    setPlayerCount(count);
    setProgress((prev) => {
      const next = { ...prev, preferredPlayers: count };
      saveProgress(next);
      return next;
    });
  };

  const togglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev.phase === 'playing') return { ...prev, phase: 'paused' };
      if (prev.phase === 'paused') return { ...prev, phase: 'playing' };
      return prev;
    });
  }, []);

  const goToTitle = useCallback(() => {
    if (isOnlineRoom || (gameState.mode === 'room' && f4tStateRef.current.inFree4Talk)) {
      handleLeaveOnlineRoom();
      return;
    }
    setPendingWildCard(null);
    setRoundSummary(null);
    setGameState((prev) => ({ ...prev, phase: 'title' }));
  }, [gameState.mode, handleLeaveOnlineRoom, isOnlineRoom]);

  const handlePlayAgain = useCallback(() => {
    if (isOnlineRoom) {
      if (isOnlineHost) {
        startOnlineHostMatch().catch(() => {});
      } else {
        dispatchAction({ type: 'rematch', playerId: myPlayerId });
      }
      return;
    }
    if (gameState.mode === 'room' && f4tStateRef.current.inFree4Talk) {
      if (isF4tHostRef.current) {
        startLocalOrF4tMatch('room');
      } else {
        dispatchAction({ type: 'rematch', playerId: myPlayerId });
      }
      return;
    }
    startLocalOrF4tMatch();
  }, [dispatchAction, gameState.mode, isOnlineHost, isOnlineRoom, myPlayerId, startLocalOrF4tMatch, startOnlineHostMatch]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'm') {
        toggleMute();
        return;
      }
      if (e.key === 'Escape' || key === 'p') {
        if (pendingWildCard) {
          setPendingWildCard(null);
          return;
        }
        if (showRules) {
          setShowRules(false);
          return;
        }
        if (gameState.phase === 'playing' || gameState.phase === 'paused') {
          togglePause();
        }
        return;
      }
      if (gameState.phase !== 'playing') return;
      if (key === 'd') handleDrawTap();
      if (key === 'u') handleUnoTap();
      if (key >= '1' && key <= '9') {
        const idx = Number(key) - 1;
        const me = gameState.players[myPlayerIndex];
        if (me && me.hand[idx]) handleCardTap(me.hand[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    handleCardTap,
    handleDrawTap,
    handleUnoTap,
    myPlayerIndex,
    pendingWildCard,
    showRules,
    toggleMute,
    togglePause,
  ]);

  /* ───────────── 1. SHARED ROOM LOBBY (FREE4TALK OR STANDALONE FIRESTORE ROOM) ───────────── */
  if (inF4tLobby && f4tState.inFree4Talk) {
    return (
      <>
        <FriendsLobby
          players={f4tLobbyPlayers}
          myPlayerId={f4tMyPlayerId}
          myF4tUserId={f4tState.me?.id}
          hostId={f4tLobbyHostId}
          isHost={isF4tHost}
          maxPlayers={f4tMaxPlayers}
          fillWithBots={f4tFillWithBots}
          inFree4Talk
          muted={progress.muted}
          onSelectSeat={handleSelectSeat}
          onKickPlayer={isF4tHost ? handleKickPlayer : undefined}
          onStartMatch={() => startLocalOrF4tMatch('room')}
          onChangeMaxPlayers={handleChangeMaxPlayers}
          onToggleFillBots={handleToggleFillBots}
          onOpenRules={() => setShowRules(true)}
          onToggleMute={toggleMute}
          onLeave={handleLeaveOnlineRoom}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  if (isOnlineRoom && onlineRoom && onlineRoom.status === 'waiting') {
    const roomMaxPlayers: PlayerCount =
      onlineRoom.maxPlayers === 2 || onlineRoom.maxPlayers === 3 ? onlineRoom.maxPlayers : 4;
    return (
      <>
        <FriendsLobby
          players={onlinePlayers}
          myPlayerId={localPlayerId}
          hostId={onlineEffectiveHostId}
          isHost={isOnlineHost}
          maxPlayers={roomMaxPlayers}
          fillWithBots={onlineRoom.fillWithBots}
          inFree4Talk={false}
          muted={progress.muted}
          onSelectSeat={handleSelectSeat}
          onKickPlayer={isOnlineHost ? handleKickPlayer : undefined}
          onStartMatch={() => startOnlineHostMatch().catch(() => {})}
          onChangeMaxPlayers={handleChangeMaxPlayers}
          onToggleFillBots={handleToggleFillBots}
          onOpenRules={() => setShowRules(true)}
          onToggleMute={toggleMute}
          onLeave={handleLeaveOnlineRoom}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  /* ───────────── 2. TITLE SCREEN (JOIN ROOM / SOLO) ───────────── */
  if (gameState.phase === 'title') {
    return (
      <>
        <TitleScreen
          progress={progress}
          lobbyError={lobbyError}
          busy={lobbyBusy}
          liveLobby={liveLobby}
          playerCount={playerCount}
          gameMode={gameMode}
          f4tState={f4tState}
          isRoomOwner={f4tState.inFree4Talk ? isF4tHost : true}
          joinCooldownSec={kickSecondsLeft}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoomByName}
          onSelectPlayers={handleSelectPlayers}
          onSelectMode={(m) => {
            setGameMode(m);
            setLobbyError(null);
          }}
          onStart={() => startLocalOrF4tMatch('solo')}
          onToggleMute={toggleMute}
          onToggleMusic={toggleMusic}
          onOpenRules={() => setShowRules(true)}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  /* ───────────── 3. ACTIVE GAME TABLE ───────────── */
  const myPlayer = isSpectator ? undefined : gameState.players[myPlayerIndex];
  const currentTurnPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn = !isSpectator && currentTurnPlayer?.id === myPlayerId && gameState.phase === 'playing';
  const topDiscard = getTopDiscard(gameState);
  const playableSet = new Set(
    isMyTurn ? getPlayableCards(gameState, myPlayerId).map((c) => c.id) : []
  );
  const canCallUno =
    !isSpectator &&
    gameState.phase === 'playing' &&
    myPlayer &&
    !myPlayer.unoCalled &&
    (myPlayer.hand.length === 1 || (myPlayer.hand.length === 2 && isMyTurn));
  const catchableOpponents = isSpectator
    ? []
    : gameState.players.filter(
        (p) => p.id !== myPlayerId && p.unoVulnerable && p.hand.length === 1
      );

  const seats: Partial<Record<'top' | 'left' | 'right', PlayerState>> = {};
  gameState.players.forEach((p, idx) => {
    const slot = getSeatSlot(idx, myPlayerIndex, gameState.players.length);
    if (slot !== 'player') seats[slot] = p;
  });

  const activeSuitPal = SUIT_PALETTE[gameState.activeColor];
  const needDrawHint = isMyTurn && playableSet.size === 0 && !gameState.drawnCardId;

  const renderOpponentSeat = (
    player: PlayerState | undefined,
    position: 'top' | 'left' | 'right'
  ) => {
    if (!player) return null;
    const isTurn = currentTurnPlayer?.id === player.id;
    const isCatchable = player.unoVulnerable && player.hand.length === 1;
    const maxFanCards = Math.min(player.hand.length, position === 'top' ? 9 : 6);

    return (
      <div className="relative flex min-w-0 flex-col items-center gap-1">
        <div
          className={`flex items-center gap-1.5 sm:gap-2 rounded-xl border-2 px-1.5 py-1 sm:px-2.5 sm:py-1.5 shadow-[0_4px_0_rgba(0,0,0,0.4)] transition-transform ${
            isTurn
              ? 'border-[#FFD859] bg-[#175B4B] scale-[1.04]'
              : 'border-[#14161C] bg-[#0B342A]/95'
          }`}
        >
          <F4TAvatar
            f4tUserId={player.f4tUserId}
            inFree4Talk={f4tState.inFree4Talk}
            fallbackText={player.avatarInitial}
            bgColor={player.avatarColor}
            className="h-6 w-6 sm:h-8 sm:w-8 text-xs sm:text-sm text-[#14161C]"
          />
          <div className="min-w-0 leading-tight">
            <F4TName
              f4tUserId={player.f4tUserId}
              inFree4Talk={f4tState.inFree4Talk}
              fallbackName={player.name}
              className="h-[15px] sm:h-[17px] w-[54px] sm:w-[96px] text-[10px] sm:text-xs font-bold text-[#FFF9EE]"
              color="#FFF9EE"
              fontSize="11px"
              fontWeight="700"
              lineHeight="16px"
            />
            <div className="flex items-center gap-1 text-[10px] font-bold tabular-nums text-[#FFD859] whitespace-nowrap">
              <span>{player.hand.length}</span>
              <span className="hidden sm:inline">{player.hand.length === 1 ? 'card' : 'cards'}</span>
              {player.unoCalled && player.hand.length === 1 && (
                <span className="rounded bg-[#E13B33] px-1 text-[9px] text-white">UNO!</span>
              )}
            </div>
          </div>
        </div>

        <div className="ls-hide-fan flex items-center justify-center">
          {Array.from({ length: maxFanCards }).map((_, i) => {
            const offset = i - (maxFanCards - 1) / 2;
            return (
              <div
                key={i}
                className="h-[24px] w-[17px] sm:h-[44px] sm:w-[31px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
                style={{
                  marginLeft: i === 0 ? 0 : '-11px',
                  transform: `rotate(${offset * 6}deg) translateY(${Math.abs(offset) * 1.5}px)`,
                }}
              >
                <UnoCardSvg faceDown />
              </div>
            );
          })}
        </div>

        {isCatchable && gameState.phase === 'playing' && (
          <button
            type="button"
            onClick={() => handleCatchTap(player.id)}
            className="tactile-btn uno-ready-pulse mt-0.5 flex items-center gap-0.5 sm:gap-1 rounded-lg border-2 border-[#14161C] bg-[#E13B33] px-2 py-1 sm:px-2.5 font-display text-[10px] sm:text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
          >
            <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5 fill-[#FFD859] text-[#FFD859]" />
            Catch +2!
          </button>
        )}
      </div>
    );
  };

  const myHand = myPlayer?.hand ?? [];
  const isNarrowPhone = viewportWidth < 640;
  const handCardWidth = isNarrowPhone ? 68 : 94;
  const availableHandWidth = Math.min(920, Math.max(280, viewportWidth - (isNarrowPhone ? 24 : 80)));
  const naturalGap = isNarrowPhone ? 4 : 6;
  const fitOverlap =
    myHand.length > 1
      ? Math.floor((availableHandWidth - handCardWidth) / (myHand.length - 1)) - handCardWidth
      : 0;
  const minReadableOverlap = isNarrowPhone ? -42 : -40;
  const cardOverlapPx = Math.max(minReadableOverlap, Math.min(naturalGap, fitOverlap));
  const handOverflows =
    myHand.length > 1 &&
    handCardWidth + (myHand.length - 1) * (handCardWidth + cardOverlapPx) > availableHandWidth;

  return (
    <div
      className={`felt-table safe-table-pad relative flex h-full w-full flex-col justify-between overflow-hidden sm:px-5 sm:py-3 ${
        gameState.feverActive ? 'fever-frame' : ''
      }`}
    >
      {/* Top Compact HUD */}
      <header className="relative z-20 flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 rounded-xl border-2 border-[#14161C] bg-[#0B342A]/95 px-2.5 py-1.5 shadow-[0_3px_0_rgba(0,0,0,0.4)]">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#14161C] bg-[#FFF9EE]"
            title={`Active color: ${COLOR_LABELS[gameState.activeColor]}`}
          >
            <ColorShapeMark color={gameState.activeColor} size={15} />
          </span>
          <span className="hidden sm:inline font-display text-xs font-bold text-[#FFF9EE] whitespace-nowrap">
            {COLOR_LABELS[gameState.activeColor]}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-[#FFF9EE]/35">·</span>
          <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums whitespace-nowrap">
            <Timer className={`h-3.5 w-3.5 ${gameState.feverActive ? 'text-[#FFD859]' : 'text-[#FFF9EE]/75'}`} />
            <span className={gameState.feverActive ? 'text-[#FFD859]' : 'text-[#FFF9EE]'}>
              {gameState.roundSecondsLeft}s
            </span>
          </span>
          {gameState.feverActive && (
            <span className="rounded bg-[#F4BE2A] px-1.5 py-0.5 font-display text-[10px] font-bold text-[#14161C] whitespace-nowrap">
              ×2
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              toggleMute();
            }}
            aria-label={progress.muted ? 'Unmute audio' : 'Mute audio'}
            tabIndex={-1}
            className={`tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer ${
              progress.muted ? 'bg-[#E13B33] text-white' : 'bg-[#FFF9EE] text-[#14161C] hover:bg-[#FFE9B0]'
            }`}
          >
            {progress.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              togglePause();
            }}
            aria-label="Pause game"
            tabIndex={-1}
            className="tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Opponent Row (< sm) */}
      <div className="relative z-10 mt-1 flex sm:hidden items-start justify-center gap-1.5 px-0.5">
        {seats.left && renderOpponentSeat(seats.left, 'left')}
        {seats.top && renderOpponentSeat(seats.top, 'top')}
        {seats.right && renderOpponentSeat(seats.right, 'right')}
      </div>

      {/* Desktop Top Opponent Seat (>= sm) */}
      <div className="ls-top-seat relative z-10 mt-1 hidden sm:flex min-h-[68px] lg:min-h-[94px] items-center justify-center">
        {renderOpponentSeat(seats.top, 'top')}
      </div>

      {/* Middle Arena */}
      <div className="relative z-10 flex flex-1 items-center justify-center sm:justify-between gap-1 sm:gap-4 px-0.5 sm:px-4">
        <div className="hidden sm:flex w-[124px] lg:w-[148px] shrink-0 items-center justify-center">
          {renderOpponentSeat(seats.left, 'left')}
        </div>

        <div className="relative flex flex-col items-center justify-center">
          <div
            className={`ls-ring pointer-events-none absolute h-[186px] w-[186px] sm:h-[252px] sm:w-[252px] rounded-full border-[3px] border-dashed transition-colors duration-300 ${
              gameState.direction === 1 ? 'ring-cw' : 'ring-ccw'
            }`}
            style={{ borderColor: `${activeSuitPal.main}99` }}
            aria-hidden="true"
          />
          <div
            className="ls-spot pointer-events-none absolute h-[152px] w-[152px] sm:h-[212px] sm:w-[212px] rounded-full opacity-25 transition-colors duration-300"
            style={{ backgroundColor: activeSuitPal.main }}
            aria-hidden="true"
          />

          <div className="ls-tight-gap relative mb-2 inline-flex items-center gap-1 rounded-lg border border-[#14161C]/60 bg-[#072821]/85 px-2.5 py-0.5 text-[10px] font-bold text-[#FFF9EE]/90">
            {gameState.direction === 1 ? (
              <RotateCw className="h-3 w-3 text-[#FFD859]" />
            ) : (
              <RotateCcw className="h-3 w-3 text-[#FFD859]" />
            )}
            <span>{gameState.direction === 1 ? 'Clockwise' : 'Counter'}</span>
          </div>

          <div className="relative flex items-center gap-3.5 sm:gap-6">
            <button
              type="button"
              onClick={handleDrawTap}
              disabled={!isMyTurn}
              aria-label={gameState.drawnCardId ? 'Pass turn and keep drawn card' : 'Draw a card'}
              className={`tactile-btn ls-pile relative h-[108px] w-[75px] sm:h-[138px] sm:w-[96px] rounded-[11px] cursor-pointer disabled:cursor-default disabled:opacity-85 ${
                needDrawHint ? 'draw-hint' : 'shadow-[0_6px_0_rgba(0,0,0,0.45)]'
              }`}
            >
              <span
                className="pointer-events-none absolute -bottom-1.5 -right-1.5 inset-0 rounded-[12px] border-2 border-[#14161C] bg-[#2D2F3B]"
                aria-hidden="true"
              />
              <UnoCardSvg faceDown className="relative" />
              <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-md border-2 border-[#14161C] bg-[#FFF9EE] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#14161C] whitespace-nowrap">
                {gameState.drawnCardId ? 'PASS' : 'DECK'}
              </span>
            </button>

            <div
              key={discardPopKey}
              className="discard-pop ls-pile relative h-[108px] w-[75px] sm:h-[138px] sm:w-[96px] drop-shadow-[0_10px_18px_rgba(0,0,0,0.48)]"
              style={{ '--disc-rot': `${((gameState.turnNumber % 5) - 2) * 3}deg` } as React.CSSProperties}
              aria-label={`Discard pile: ${topDiscard.color} ${topDiscard.value}`}
            >
              <UnoCardSvg
                card={topDiscard}
                chosenColor={topDiscard.color === 'wild' ? gameState.activeColor : undefined}
              />
            </div>
          </div>

          <div className="ls-tight-gap relative mt-4 flex items-center justify-center font-f4t text-[13px] leading-[18px] font-bold text-[#FFF9EE]">
            {isMyTurn ? (
              <span className="text-[#FFD859]">
                {gameState.drawnCardId
                  ? 'Play drawn card or tap PASS'
                  : needDrawHint
                  ? 'No match — tap Deck to draw!'
                  : 'Your Turn'}
              </span>
            ) : (
              <span className="inline-flex h-[18px] items-center justify-center gap-0 text-[#FFF9EE]">
                <F4TName
                  f4tUserId={currentTurnPlayer?.f4tUserId}
                  inFree4Talk={f4tState.inFree4Talk}
                  fallbackName={currentTurnPlayer?.name ?? 'Player'}
                  className="h-[18px] w-[86px] text-[13px] font-bold text-[#FFF9EE]"
                  color="#FFF9EE"
                  fontSize="13px"
                  fontWeight="700"
                  lineHeight="18px"
                  textAlign="right"
                  fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
                />
                <span className="inline-flex h-[18px] items-center leading-[18px] whitespace-nowrap">
                  &apos;s turn
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="hidden sm:flex w-[124px] lg:w-[148px] shrink-0 items-center justify-center">
          {renderOpponentSeat(seats.right, 'right')}
        </div>
      </div>

      {/* Bottom Player Dock (or clean Spectator bar when watching a room match) */}
      {isSpectator ? (
        <div className="relative z-20 flex flex-col items-center gap-1.5 pb-3 pt-2">
          <div className="font-f4t flex items-center gap-1 rounded-xl border-2 border-[#FFD859]/80 bg-[#072821]/95 px-4 py-2.5 text-[13px] leading-[18px] font-bold text-[#FFF9EE] shadow-[0_4px_0_rgba(0,0,0,0.4)]">
            <Eye className="h-4 w-4 shrink-0 text-[#FFD859]" />
            <span className="inline-flex h-[18px] items-center leading-[18px] whitespace-nowrap">
              Spectating ·
            </span>
            <span className="inline-flex h-[18px] items-center gap-0 text-[#FFD859]">
              <F4TName
                f4tUserId={currentTurnPlayer?.f4tUserId}
                inFree4Talk={f4tState.inFree4Talk}
                fallbackName={currentTurnPlayer?.name ?? 'Player'}
                className="h-[18px] w-[84px] text-[13px] font-bold text-[#FFD859]"
                color="#FFD859"
                fontSize="13px"
                fontWeight="700"
                lineHeight="18px"
                textAlign="right"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
              />
              <span className="inline-flex h-[18px] items-center leading-[18px] whitespace-nowrap">
                &apos;s turn
              </span>
            </span>
          </div>
        </div>
      ) : (
        <div className="relative z-20 flex flex-col items-center gap-1.5 pb-1">
          <div className="flex w-full max-w-[780px] items-center justify-between gap-2 px-1">
            <div className="font-f4t flex items-center gap-1.5 text-[12px] leading-[18px] font-bold text-[#FFF9EE]">
              <span className="inline-flex h-[18px] items-center leading-[18px] tabular-nums whitespace-nowrap">
                {myHand.length} cards
              </span>
              <span aria-hidden="true" className="inline-flex h-[18px] items-center leading-[18px] opacity-40">
                ·
              </span>
              <F4TName
                f4tUserId={myPlayer?.f4tUserId}
                inFree4Talk={f4tState.inFree4Talk}
                fallbackName={myPlayer?.name ?? 'You'}
                className="h-[18px] w-[96px] text-[12px] font-bold text-[#FFF9EE]"
                color="#FFF9EE"
                fontSize="12px"
                fontWeight="700"
                lineHeight="18px"
                textAlign="left"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
              />
              {myPlayer?.unoCalled && myHand.length <= 2 && (
                <span className="rounded bg-[#E13B33] px-1.5 py-0.5 font-display text-[10px] text-white whitespace-nowrap">
                  UNO SAFE
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {catchableOpponents.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleCatchTap(catchableOpponents[0].id)}
                  className="tactile-btn uno-ready-pulse flex min-h-[40px] items-center gap-1 rounded-xl border-[3px] border-[#14161C] bg-[#1E6FD9] px-3 py-1.5 font-display text-xs sm:text-sm font-bold text-white shadow-[0_4px_0_#14161C] cursor-pointer whitespace-nowrap"
                >
                  <Zap className="h-4 w-4 fill-[#FFD859] text-[#FFD859]" />
                  <span>Catch +2!</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleUnoTap}
                disabled={!canCallUno}
                aria-label="Shout UNO"
                className={`tactile-btn min-h-[40px] rounded-xl border-[3px] border-[#14161C] px-4 py-1.5 font-display text-sm sm:text-base font-bold tracking-wide cursor-pointer transition-all disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap ${
                  canCallUno
                    ? 'uno-ready-pulse bg-[#E13B33] text-[#FFD859] shadow-[0_4px_0_#7A1914]'
                    : 'bg-[#10473A] text-[#FFF9EE]/70 shadow-[0_3px_0_#0A2922]'
                }`}
              >
                UNO!
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-[980px]">
            <div
              aria-hidden="true"
              className="hand-table-shadow pointer-events-none absolute inset-x-2 sm:inset-x-4 bottom-0 h-24 sm:h-32"
            />
            <div
              className={`ls-hand-wrap hand-scroll relative z-10 no-scrollbar flex w-full items-end overflow-x-auto px-3 sm:px-5 pb-3 pt-9 sm:pt-10 ${
                handOverflows ? 'justify-start' : 'justify-center'
              }`}
            >
              <div className="flex shrink-0 items-end justify-center">
              {myHand.map((card, idx) => {
                const playable = playableSet.has(card.id);
                const center = (myHand.length - 1) / 2;
                const angle = Math.max(
                  -10,
                  Math.min(10, (idx - center) * (isNarrowPhone ? 1.5 : myHand.length > 9 ? 1.5 : 2.35))
                );
                const arcDrop =
                  Math.pow(Math.abs(idx - center), 1.3) * (isNarrowPhone ? 1.1 : myHand.length > 8 ? 1.4 : 2.1);
                const liftY = playable ? arcDrop - (isNarrowPhone ? 14 : 18) : arcDrop + 2;
                const suitLabel = `${card.color === 'wild' ? 'Wild' : COLOR_LABELS[card.color]} ${card.value}`;

                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleCardTap(card)}
                    disabled={!playable}
                    aria-label={`Play ${suitLabel}${playable ? '' : ' (cannot play)'}`}
                    style={
                      {
                        marginLeft: idx === 0 ? 0 : `${cardOverlapPx}px`,
                        zIndex: idx,
                        '--card-rot': `${angle.toFixed(2)}deg`,
                        '--card-y': `${liftY.toFixed(1)}px`,
                      } as React.CSSProperties
                    }
                    className={`ls-hand-card hand-card relative h-[98px] w-[68px] sm:h-[136px] sm:w-[94px] shrink-0 rounded-[13px] focus-visible:outline-none ${
                      playable
                        ? 'hand-card-playable cursor-pointer'
                        : 'hand-card-muted cursor-not-allowed'
                    }`}
                  >
                    <UnoCardSvg card={card} highlight={playable} />
                  </button>
                );
              })}
              </div>
            </div>
          </div>
        </div>
      )}

      <TableFxLayer
        flyingCards={flyingCards}
        eventBanner={gameState.lastEvent}
        confettiBurstKey={confettiBurstKey}
        inFree4Talk={f4tState.inFree4Talk}
      />

      {pendingWildCard && (
        <WildColorModal
          isWild4={pendingWildCard.value === 'wild4'}
          onPick={handlePickWildColor}
          onCancel={() => setPendingWildCard(null)}
        />
      )}
      {gameState.phase === 'paused' && (
        <PauseModal
          onResume={togglePause}
          onRestart={handlePlayAgain}
          onTitle={goToTitle}
          isRoomMatch={gameState.mode === 'room'}
          isOwner={isOnlineRoom ? isOnlineHost : isF4tHost}
          onBackToLobby={handleReturnToLobby}
        />
      )}
      {gameState.phase === 'gameover' && roundSummary && (
        <GameOverModal
          summary={roundSummary}
          onPlayAgain={handlePlayAgain}
          onTitle={goToTitle}
          isRoomMatch={gameState.mode === 'room'}
          isOwner={isOnlineRoom ? isOnlineHost : isF4tHost}
          inFree4Talk={f4tState.inFree4Talk}
          onBackToLobby={handleReturnToLobby}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <GameErrorBoundary>
      <UnoGameShell />
    </GameErrorBoundary>
  );
}
