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
import { f4tSdk, type F4TState, type RoomPayload } from './free4talk/sdk';
import { testFirestoreConnection } from './firebase/config';
import {
  createSharedRoomByHost,
  DEFAULT_ROOM_CODE,
  deleteOnlineAction,
  getOrCreateLocalPlayerId,
  joinSharedRoomByName,
  leaveOnlineRoom,
  loadSavedPlayerName,
  pickNextAvatarColor,
  pushRoomGameState,
  resolveEffectiveHostId,
  sanitizePlayerName,
  savePlayerName,
  sendOnlineAction,
  subscribeToRoom,
  subscribeToRoomActions,
  subscribeToRoomPlayers,
  updateRoomSettings,
  type OnlineActionDoc,
  type OnlinePlayer,
  type OnlineRoomDoc,
} from './firebase/roomService';
import { ColorShapeMark, SUIT_PALETTE, UnoCardSvg } from './components/UnoCardSvg';
import { TableFxLayer } from './components/TableFxLayer';
import { TitleScreen, type LiveLobbyPreview } from './components/TitleScreen';
import { FriendsLobby } from './components/FriendsLobby';
import { WildColorModal } from './components/WildColorModal';
import {
  GameOverModal,
  PauseModal,
  PublishGuideModal,
  RulesModal,
  TrophiesModal,
} from './components/GameModals';
import {
  Flame,
  Pause,
  RotateCcw,
  RotateCw,
  Timer,
  Trophy,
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
  const [playerName, setPlayerName] = useState<string>(() => loadSavedPlayerName());
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyBusy, setLobbyBusy] = useState(false);

  const [playerCount, setPlayerCount] = useState<PlayerCount>(progress.preferredPlayers);
  const difficulty: Difficulty = 'normal';
  const [gameMode, setGameMode] = useState<GameMode>('room');
  const [f4tState, setF4tState] = useState<F4TState>(() => f4tSdk.getState());

  // Free4Talk in-room name-only lobby state (friends play together; bots are optional & off by default)
  const [inF4tLobby, setInF4tLobby] = useState(false);
  const [f4tLobbyPlayers, setF4tLobbyPlayers] = useState<OnlinePlayer[]>([]);
  const [f4tFillWithBots, setF4tFillWithBots] = useState(false);
  const [f4tMaxPlayers, setF4tMaxPlayers] = useState<PlayerCount>(4);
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
    createInitialMatch(createSoloSeeds(progress.preferredPlayers, loadSavedPlayerName() || 'You'), {
      mode: 'solo',
      difficulty: 'normal',
      phase: 'title',
    })
  );
  const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showTrophies, setShowTrophies] = useState(false);
  const [showPublishGuide, setShowPublishGuide] = useState(false);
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
  const f4tLobbyPlayersRef = useRef<OnlinePlayer[]>(f4tLobbyPlayers);
  const f4tFillWithBotsRef = useRef(f4tFillWithBots);
  const f4tMaxPlayersRef = useRef<PlayerCount>(f4tMaxPlayers);
  const f4tLobbyStatusRef = useRef<'waiting' | 'playing'>(f4tLobbyStatus);
  const seenF4tParticipantsRef = useRef<Set<string>>(new Set());
  const onlineEffectiveHostIdRef = useRef<string>(localPlayerId);

  gameStateRef.current = gameState;
  progressRef.current = progress;
  f4tStateRef.current = f4tState;
  onlineRoomRef.current = onlineRoom;
  onlinePlayersRef.current = onlinePlayers;
  inF4tLobbyRef.current = inF4tLobby;
  f4tLobbyPlayersRef.current = f4tLobbyPlayers;
  f4tFillWithBotsRef.current = f4tFillWithBots;
  f4tMaxPlayersRef.current = f4tMaxPlayers;
  f4tLobbyStatusRef.current = f4tLobbyStatus;
  if (onlineRoom) {
    roomVersionRef.current = Math.max(roomVersionRef.current, onlineRoom.version);
  }

  const isOnlineRoom = Boolean(onlineRoomCode && onlineRoom);
  const onlineEffectiveHostId = useMemo(() => {
    if (!onlineRoom) return localPlayerId;
    return resolveEffectiveHostId(onlineRoom.hostId, onlinePlayers);
  }, [localPlayerId, onlinePlayers, onlineRoom]);
  onlineEffectiveHostIdRef.current = onlineEffectiveHostId;

  const isOnlineHost = Boolean(isOnlineRoom && onlineEffectiveHostId === localPlayerId);
  const isOnlineGuest = Boolean(isOnlineRoom && onlineEffectiveHostId !== localPlayerId);

  const f4tMyPlayerId = f4tState.me ? `f4t-${f4tState.me.id}` : '';
  const f4tLobbyHostId = useMemo(() => {
    const owner = f4tLobbyPlayers.find((p) => p.isHost);
    if (owner) return owner.id;
    const sorted = [...f4tLobbyPlayers].sort((a, b) => a.id.localeCompare(b.id));
    return sorted[0]?.id ?? f4tMyPlayerId;
  }, [f4tLobbyPlayers, f4tMyPlayerId]);
  const isF4tHost = useMemo(() => {
    if (f4tLobbyPlayers.length > 0 && f4tMyPlayerId) {
      return f4tLobbyHostId === f4tMyPlayerId;
    }
    return f4tSdk.isHost();
  }, [f4tLobbyHostId, f4tLobbyPlayers.length, f4tMyPlayerId]);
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

  // Inside Free4Talk: discover any live lobby as soon as BOTH `me` AND `participants` arrive,
  // and automatically push our lobby state whenever a brand-new participant joins the room!
  useEffect(() => {
    if (!f4tState.inFree4Talk || !f4tState.me) return;
    const currentIds = f4tState.participants.map((p) => p.id);
    const newIds = currentIds.filter(
      (id) => id !== f4tState.me?.id && !seenF4tParticipantsRef.current.has(id)
    );
    if (newIds.length === 0) return;
    currentIds.forEach((id) => seenF4tParticipantsRef.current.add(id));

    if (inF4tLobbyRef.current && f4tLobbyPlayersRef.current.length > 0 && isF4tHostRef.current) {
      const list = f4tLobbyPlayersRef.current;
      const hostOwner =
        list.find((p) => p.isHost) ?? [...list].sort((a, b) => a.id.localeCompare(b.id))[0];
      newIds.forEach((id) => {
        f4tSdk.sendTo(
          id,
          {
            type: 'LOBBY_SYNC',
            actionId: makeActionId(),
            players: list,
            fillWithBots: f4tFillWithBotsRef.current,
            difficulty: 'normal',
            maxPlayers: f4tMaxPlayersRef.current,
            status: 'waiting',
            hostId: hostOwner?.id ?? '',
          },
          'TCP'
        );
      });
      return;
    }

    if (gameState.mode === 'room' && gameState.phase === 'playing' && isF4tHostRef.current) {
      newIds.forEach((id) => {
        f4tSdk.sendTo(
          id,
          {
            type: 'LOBBY_SYNC',
            actionId: makeActionId(),
            players: f4tLobbyPlayersRef.current,
            fillWithBots: f4tFillWithBotsRef.current,
            difficulty: 'normal',
            maxPlayers: f4tMaxPlayersRef.current,
            status: 'playing',
            hostId: f4tLobbyHostId,
          },
          'TCP'
        );
      });
      return;
    }

    if (gameState.phase === 'title') {
      const myId = `f4t-${f4tState.me.id}`;
      newIds.forEach((id) => {
        f4tSdk.sendTo(
          id,
          { type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId },
          'TCP'
        );
      });
    }
  }, [f4tLobbyHostId, f4tState.inFree4Talk, f4tState.me, f4tState.participants, gameState.mode, gameState.phase]);

  // Live lobby preview shown right on the TitleScreen
  const liveLobby = useMemo<LiveLobbyPreview | null>(() => {
    if (f4tState.inFree4Talk) {
      if (f4tLobbyPlayers.length === 0) return null;
      const host = f4tLobbyPlayers.find((p) => p.isHost) ?? f4tLobbyPlayers[0];
      return {
        status: f4tLobbyStatus,
        hostName: host?.name ?? 'Host',
        players: f4tLobbyPlayers,
        maxPlayers: f4tMaxPlayers,
      };
    }
    if (
      previewRoom &&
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
        maxPlayers: previewRoom.maxPlayers || 4,
      };
    }
    return null;
  }, [f4tLobbyPlayers, f4tLobbyStatus, f4tMaxPlayers, f4tState.inFree4Talk, previewPlayers, previewRoom]);

  // Pre-fill name from Free4Talk profile if available and user hasn't set one yet
  useEffect(() => {
    if (f4tState.me?.name && !playerName.trim()) {
      setPlayerName(sanitizePlayerName(f4tState.me.name));
    }
  }, [f4tState.me?.name, playerName]);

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
      setOnlinePlayers(list);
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

  // Create a room lobby as Host (so friends immediately see it live and tap Join Lobby)
  const handleCreateRoom = useCallback(async () => {
    const cleanName = sanitizePlayerName(playerName);
    if (!cleanName) {
      setLobbyError('Please enter your name first!');
      return;
    }
    setLobbyError(null);
    savePlayerName(cleanName);
    soundEngine.unlock();

    if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
      const me = f4tStateRef.current.me;
      const myId = `f4t-${me.id}`;
      const myPlayer: OnlinePlayer = {
        id: myId,
        name: cleanName,
        avatarColor: pickNextAvatarColor([]),
        isHost: true,
        f4tUserId: me.id,
      };
      setF4tFillWithBots(false);
      setF4tLobbyStatus('waiting');
      setF4tLobbyPlayers([myPlayer]);
      setInF4tLobby(true);
      soundEngine.playCardSnap();
      f4tSdk.broadcast({ type: 'PLAYER_JOIN', actionId: makeActionId(), player: myPlayer }, 'TCP');
      f4tSdk.broadcast(
        {
          type: 'LOBBY_SYNC',
          actionId: makeActionId(),
          players: [myPlayer],
          fillWithBots: false,
          difficulty: 'normal',
          maxPlayers: f4tMaxPlayersRef.current,
          status: 'waiting',
          reset: true,
          hostId: myId,
        },
        'TCP'
      );
      return;
    }

    setLobbyBusy(true);
    try {
      const res = await createSharedRoomByHost(localPlayerId, cleanName, 4, false, true);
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
  }, [localPlayerId, playerName]);

  // Unified Name-Only Room Join (Free4Talk voice room SDK when inside F4T, Firestore shared room standalone)
  const handleJoinRoomByName = useCallback(async () => {
    const cleanName = sanitizePlayerName(playerName);
    if (!cleanName) {
      setLobbyError('Please enter your name first!');
      return;
    }
    setLobbyError(null);
    savePlayerName(cleanName);
    soundEngine.unlock();

    // Inside a Free4Talk voice room: join directly via postMessage SDK (no code, scoped to this room!)
    if (f4tStateRef.current.inFree4Talk && f4tStateRef.current.me) {
      const me = f4tStateRef.current.me;
      const myId = `f4t-${me.id}`;
      const existing = f4tLobbyPlayersRef.current;
      const prevMine = existing.find((p) => p.id === myId);
      const myPlayer: OnlinePlayer = {
        id: myId,
        name: cleanName,
        avatarColor: prevMine?.avatarColor ?? pickNextAvatarColor(existing.map((p) => p.avatarColor)),
        isHost: me.role === 'OWNER' || existing.length === 0,
        f4tUserId: me.id,
      };
      const merged = [
        ...existing.filter((p) => p.id !== myId),
        myPlayer,
      ].slice(0, 4);
      merged.sort((a, b) => (a.isHost === b.isHost ? a.id.localeCompare(b.id) : a.isHost ? -1 : 1));
      setF4tLobbyPlayers(merged);
      setInF4tLobby(true);
      soundEngine.playCardSnap();

      f4tSdk.broadcast({ type: 'PLAYER_JOIN', actionId: makeActionId(), player: myPlayer }, 'TCP');
      f4tSdk.broadcast({ type: 'REQ_LOBBY_STATE', actionId: makeActionId(), requesterId: myId }, 'TCP');
      return;
    }

    // Outside Free4Talk: join the live shared Firestore lobby using just your name
    setLobbyBusy(true);
    try {
      const res = await joinSharedRoomByName(localPlayerId, cleanName, difficulty);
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
  }, [difficulty, localPlayerId, playerName]);

  const handleLeaveOnlineRoom = useCallback(() => {
    if (inF4tLobbyRef.current && f4tStateRef.current.me) {
      const myId = `f4t-${f4tStateRef.current.me.id}`;
      f4tSdk.broadcast({ type: 'PLAYER_LEAVE', actionId: makeActionId(), playerId: myId }, 'TCP');
      setInF4tLobby(false);
      setF4tLobbyPlayers((prev) => {
        const next = prev.filter((p) => p.id !== myId);
        if (next.length === 0) setF4tLobbyStatus('waiting');
        return next;
      });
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
  }, [localPlayerId, onlineRoomCode]);

  const handleToggleFillBots = useCallback(() => {
    if (inF4tLobbyRef.current) {
      const nextFill = !f4tFillWithBotsRef.current;
      setF4tFillWithBots(nextFill);
      f4tSdk.broadcast(
        {
          type: 'LOBBY_SETTINGS',
          actionId: makeActionId(),
          fillWithBots: nextFill,
          difficulty: 'normal',
          maxPlayers: f4tMaxPlayersRef.current,
        },
        'TCP'
      );
      return;
    }
    if (!onlineRoomCode || !onlineRoom || !isOnlineHost) return;
    updateRoomSettings(onlineRoomCode, roomVersionRef.current, {
      fillWithBots: !onlineRoom.fillWithBots,
    }).catch(() => {});
  }, [isOnlineHost, onlineRoom, onlineRoomCode]);

  const handleChangeMaxPlayers = useCallback(
    (count: PlayerCount) => {
      if (inF4tLobbyRef.current) {
        if (count < f4tLobbyPlayersRef.current.length) return;
        setF4tMaxPlayers(count);
        f4tSdk.broadcast(
          {
            type: 'LOBBY_SETTINGS',
            actionId: makeActionId(),
            fillWithBots: f4tFillWithBotsRef.current,
            difficulty: 'normal',
            maxPlayers: count,
          },
          'TCP'
        );
        return;
      }
      if (!onlineRoomCode || !onlineRoom || !isOnlineHost) return;
      if (count < onlinePlayersRef.current.length) return;
      updateRoomSettings(onlineRoomCode, roomVersionRef.current, {
        maxPlayers: count,
      }).catch(() => {});
    },
    [isOnlineHost, onlineRoom, onlineRoomCode]
  );

  // Solo or Free4Talk Voice Room Start
  const startLocalOrF4tMatch = useCallback(
    (modeOverride?: GameMode) => {
      soundEngine.unlock();
      const targetMode = modeOverride ?? gameMode;
      const cleanName = sanitizePlayerName(playerName) || 'You';
      if (playerName.trim()) savePlayerName(cleanName);

      let seeds: PlayerSeed[];
      if (targetMode === 'room' && f4tStateRef.current.inFree4Talk) {
        const joined = f4tLobbyPlayersRef.current;
        const fillBots = f4tFillWithBotsRef.current;
        const targetSeats = Math.max(2, Math.min(4, Math.max(f4tMaxPlayersRef.current, joined.length)));
        if (joined.length > 0) {
          seeds = joined.slice(0, targetSeats).map((p) => ({
            id: p.id,
            name: p.name,
            isBot: false,
            isHost: p.isHost,
            avatarColor: p.avatarColor,
            f4tUserId: p.f4tUserId,
          }));
        } else {
          seeds = f4tStateRef.current.participants.slice(0, targetSeats).map((p, i) => ({
            id: `f4t-${p.id}`,
            name: f4tSdk.getDisplayName(p, i + 1),
            isBot: false,
            isHost: p.role === 'OWNER' || i === 0,
            avatarColor: ['#F2B705', '#1E6FD9', '#E13B33', '#169C54'][i % 4],
            f4tUserId: p.id,
          }));
        }
        if (fillBots && seeds.length < targetSeats) {
          const neededBots = Math.max(0, targetSeats - seeds.length);
          for (let b = 0; b < neededBots; b += 1) {
            const bot = BOT_ROSTER[b % BOT_ROSTER.length];
            seeds.push({
              id: `bot-${b + 1}`,
              name: bot.name,
              isBot: true,
              isHost: false,
              avatarColor: bot.color,
            });
          }
        }
        if (seeds.length < 2) return;
      } else {
        seeds = createSoloSeeds(playerCount, cleanName);
      }

      const next = createInitialMatch(seeds, {
        mode: targetMode === 'room' && f4tStateRef.current.inFree4Talk ? 'room' : 'solo',
        difficulty,
        phase: 'playing',
      });
      setInF4tLobby(false);
      setPendingWildCard(null);
      setRoundSummary(null);
      setShowTrophies(false);
      setShowPublishGuide(false);
      setGameState(next);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      soundEngine.playCardSnap();
      if (next.mode === 'room' && f4tStateRef.current.inFree4Talk) {
        setF4tLobbyStatus('playing');
        f4tSdk.broadcast({ type: 'START_MATCH', actionId: makeActionId(), state: next }, 'TCP');
      }
    },
    [difficulty, gameMode, playerCount, playerName]
  );

  // Free4Talk SDK integration (name-only lobby + live match sync)
  useEffect(() => {
    f4tSdk.init();
    const unsub = f4tSdk.subscribe({
      onStateChange: (st) => {
        setF4tState(st);
        if (st.inFree4Talk && st.participants.length > 0 && inF4tLobbyRef.current) {
          const activeIds = new Set(st.participants.map((p) => p.id));
          setF4tLobbyPlayers((prev) =>
            prev.filter((p) => !p.f4tUserId || activeIds.has(p.f4tUserId))
          );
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

        if (payload.type === 'PLAYER_JOIN') {
          setF4tLobbyPlayers((prev) => {
            const exists = prev.some((p) => p.id === payload.player.id);
            const next = exists
              ? prev.map((p) => (p.id === payload.player.id ? { ...p, ...payload.player } : p))
              : [...prev, payload.player].slice(0, 4);
            next.sort((a, b) =>
              a.isHost === b.isHost ? a.id.localeCompare(b.id) : a.isHost ? -1 : 1
            );
            return next;
          });
          return;
        }

        if (payload.type === 'PLAYER_LEAVE') {
          setF4tLobbyPlayers((prev) => {
            const next = prev.filter((p) => p.id !== payload.playerId);
            if (next.length === 0) setF4tLobbyStatus('waiting');
            return next;
          });
          return;
        }

        if (payload.type === 'REQ_LOBBY_STATE') {
          const isHostingActiveRoom =
            f4tLobbyPlayersRef.current.length > 0 &&
            (inF4tLobbyRef.current ||
              (gameStateRef.current.mode === 'room' && gameStateRef.current.phase === 'playing'));
          if (isHostingActiveRoom && fromId) {
            const list = f4tLobbyPlayersRef.current;
            const hostOwner =
              list.find((p) => p.isHost) ?? [...list].sort((a, b) => a.id.localeCompare(b.id))[0];
            f4tSdk.sendTo(
              fromId,
              {
                type: 'LOBBY_SYNC',
                actionId: makeActionId(),
                players: list,
                fillWithBots: f4tFillWithBotsRef.current,
                difficulty: 'normal',
                maxPlayers: f4tMaxPlayersRef.current,
                status: inF4tLobbyRef.current ? 'waiting' : 'playing',
                hostId: hostOwner?.id ?? '',
              },
              'TCP'
            );
          }
          return;
        }

        if (payload.type === 'LOBBY_SYNC') {
          setF4tLobbyPlayers((prev) => {
            if (payload.reset) {
              return [...payload.players].slice(0, 4);
            }
            const map = new Map<string, OnlinePlayer>();
            for (const p of payload.players) map.set(p.id, p);
            for (const p of prev) {
              if (!map.has(p.id)) map.set(p.id, p);
            }
            const merged = Array.from(map.values()).slice(0, 4);
            merged.sort((a, b) =>
              a.isHost === b.isHost ? a.id.localeCompare(b.id) : a.isHost ? -1 : 1
            );
            return merged;
          });
          setF4tFillWithBots(payload.fillWithBots);
          if (payload.maxPlayers === 2 || payload.maxPlayers === 3 || payload.maxPlayers === 4) {
            setF4tMaxPlayers(payload.maxPlayers);
          }
          if (payload.status === 'waiting' || payload.status === 'playing') {
            setF4tLobbyStatus(payload.status);
          }
          return;
        }

        if (payload.type === 'LOBBY_SETTINGS') {
          setF4tFillWithBots(payload.fillWithBots);
          if (payload.maxPlayers === 2 || payload.maxPlayers === 3 || payload.maxPlayers === 4) {
            setF4tMaxPlayers(payload.maxPlayers);
          }
          return;
        }

        if (payload.type === 'START_MATCH' || payload.type === 'STATE_SYNC') {
          setInF4tLobby(false);
          setF4tLobbyStatus(payload.state.phase === 'gameover' ? 'waiting' : 'playing');
          setPendingWildCard(null);
          setGameState(payload.state);
          if (payload.state.phase === 'gameover' && payload.state.winnerId) {
            finalizeMatch(payload.state);
          } else {
            setRoundSummary(null);
          }
          return;
        }

        if (!isF4tHostRef.current) return;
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
        } else if (payload.type === 'REQ_REMATCH') {
          startLocalOrF4tMatch('room');
        }
      },
    });
    return unsub;
  }, [
    executeCallUno,
    executeCatchUno,
    executeDraw,
    executePass,
    executePlay,
    finalizeMatch,
    startLocalOrF4tMatch,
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
      if (gameState.phase !== 'playing') return;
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
    [dispatchAction, executePlay, gameState, myPlayerId]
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
    if (gameState.phase !== 'playing') return;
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
  }, [dispatchAction, executeDraw, executePass, gameState, myPlayerId]);

  const handleUnoTap = useCallback(() => {
    if (gameState.phase !== 'playing') return;
    soundEngine.unlock();
    if (!dispatchAction({ type: 'uno', playerId: myPlayerId })) {
      executeCallUno(myPlayerId);
    }
  }, [dispatchAction, executeCallUno, gameState.phase, myPlayerId]);

  const handleCatchTap = useCallback(
    (targetId: string) => {
      if (gameState.phase !== 'playing') return;
      soundEngine.unlock();
      if (!dispatchAction({ type: 'catch', playerId: myPlayerId, targetId })) {
        executeCatchUno(myPlayerId, targetId);
      }
    },
    [dispatchAction, executeCatchUno, gameState.phase, myPlayerId]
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

  const handleChangeName = (name: string) => {
    setPlayerName(name);
    setLobbyError(null);
    if (name.trim()) savePlayerName(name);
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
        if (showRules || showTrophies || showPublishGuide) {
          setShowRules(false);
          setShowTrophies(false);
          setShowPublishGuide(false);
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
    showPublishGuide,
    showRules,
    showTrophies,
    toggleMute,
    togglePause,
  ]);

  /* ───────────── 1. NAME-ONLY ROOM LOBBY (FREE4TALK OR SHARED FIRESTORE ROOM) ───────────── */
  if (inF4tLobby && f4tState.inFree4Talk) {
    return (
      <FriendsLobby
        players={f4tLobbyPlayers}
        myPlayerId={f4tMyPlayerId}
        hostId={f4tLobbyHostId}
        isHost={isF4tHost}
        maxPlayers={f4tMaxPlayers}
        fillWithBots={f4tFillWithBots}
        inFree4Talk
        onStartMatch={() => startLocalOrF4tMatch('room')}
        onChangeMaxPlayers={handleChangeMaxPlayers}
        onToggleFillBots={handleToggleFillBots}
        onLeave={handleLeaveOnlineRoom}
      />
    );
  }

  if (isOnlineRoom && onlineRoom && onlineRoom.status === 'waiting') {
    const roomMaxPlayers: PlayerCount =
      onlineRoom.maxPlayers === 2 || onlineRoom.maxPlayers === 3 ? onlineRoom.maxPlayers : 4;
    return (
      <FriendsLobby
        players={onlinePlayers}
        myPlayerId={localPlayerId}
        hostId={onlineEffectiveHostId}
        isHost={isOnlineHost}
        maxPlayers={roomMaxPlayers}
        fillWithBots={onlineRoom.fillWithBots}
        inFree4Talk={false}
        onStartMatch={() => startOnlineHostMatch().catch(() => {})}
        onChangeMaxPlayers={handleChangeMaxPlayers}
        onToggleFillBots={handleToggleFillBots}
        onLeave={handleLeaveOnlineRoom}
      />
    );
  }

  /* ───────────── 2. TITLE SCREEN (NAME + JOIN ROOM / SOLO) ───────────── */
  if (gameState.phase === 'title') {
    return (
      <>
        <TitleScreen
          progress={progress}
          playerName={playerName}
          lobbyError={lobbyError}
          busy={lobbyBusy}
          liveLobby={liveLobby}
          playerCount={playerCount}
          gameMode={gameMode}
          f4tState={f4tState}
          onChangeName={handleChangeName}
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
          onOpenTrophies={() => setShowTrophies(true)}
          onOpenPublishGuide={() => setShowPublishGuide(true)}
        />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
        {showTrophies && <TrophiesModal progress={progress} onClose={() => setShowTrophies(false)} />}
        {showPublishGuide && <PublishGuideModal onClose={() => setShowPublishGuide(false)} />}
      </>
    );
  }

  /* ───────────── 3. ACTIVE GAME TABLE ───────────── */
  const myPlayer = gameState.players[myPlayerIndex];
  const currentTurnPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn = currentTurnPlayer?.id === myPlayerId && gameState.phase === 'playing';
  const topDiscard = getTopDiscard(gameState);
  const playableSet = new Set(
    isMyTurn ? getPlayableCards(gameState, myPlayerId).map((c) => c.id) : []
  );
  const canCallUno =
    gameState.phase === 'playing' &&
    myPlayer &&
    !myPlayer.unoCalled &&
    (myPlayer.hand.length === 1 || (myPlayer.hand.length === 2 && isMyTurn));
  const catchableOpponents = gameState.players.filter(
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
      <div className="relative flex flex-col items-center gap-1">
        <div
          className={`flex items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 shadow-[0_4px_0_rgba(0,0,0,0.4)] transition-transform ${
            isTurn
              ? 'border-[#FFD859] bg-[#175B4B] scale-[1.04]'
              : 'border-[#14161C] bg-[#0B342A]/95'
          }`}
        >
          <div
            className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#14161C] font-display text-sm font-bold text-[#14161C]"
            style={{ backgroundColor: player.avatarColor }}
          >
            {player.f4tUserId && f4tState.inFree4Talk ? (
              <iframe
                src={f4tSdk.getAvatarIframeUrl(player.f4tUserId)}
                title={player.name}
                className="h-full w-full border-0 pointer-events-none"
                sandbox="allow-scripts allow-same-origin"
              />
            ) : (
              player.avatarInitial
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="max-w-[64px] sm:max-w-[100px] truncate text-[11px] sm:text-xs font-bold text-[#FFF9EE]">
              {player.name}
            </div>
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
                className="h-[26px] w-[19px] sm:h-[44px] sm:w-[31px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
                style={{
                  marginLeft: i === 0 ? 0 : '-12px',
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
            className="tactile-btn uno-ready-pulse mt-0.5 flex items-center gap-1 rounded-lg border-2 border-[#14161C] bg-[#E13B33] px-2.5 py-1 font-display text-[11px] font-bold text-white cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5 fill-[#FFD859] text-[#FFD859]" />
            Catch +2!
          </button>
        )}
      </div>
    );
  };

  const myHand = myPlayer?.hand ?? [];
  const cardOverlapPx =
    myHand.length <= 4
      ? -6
      : myHand.length <= 6
      ? -16
      : myHand.length <= 8
      ? -26
      : myHand.length <= 11
      ? -34
      : -42;

  return (
    <div
      className={`felt-table relative flex h-full w-full flex-col justify-between overflow-hidden px-2 py-2 sm:px-5 sm:py-3 ${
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
          <span
            className="hidden sm:inline-flex items-center gap-1 rounded-xl border-2 border-[#14161C] bg-[#0B342A]/95 px-2.5 py-1.5 text-xs font-bold tabular-nums text-[#FFD859]"
            title="Win Streak"
          >
            <Flame className="h-3.5 w-3.5 fill-[#FF7B54] text-[#FF7B54]" />
            {progress.winStreak}
          </span>
          <button
            type="button"
            onClick={() => setShowTrophies(true)}
            aria-label="Trophies"
            tabIndex={-1}
            className="tactile-btn flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#14161C] bg-[#FFF9EE] text-[#14161C] shadow-[0_3px_0_#14161C] cursor-pointer hover:bg-[#FFE9B0]"
          >
            <Trophy className="h-4 w-4 text-[#C08A00]" />
          </button>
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
      <div className="relative z-10 mt-1 flex sm:hidden items-start justify-center gap-2.5 px-1">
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
              <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-md border-2 border-[#14161C] bg-[#FFF9EE] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#14161C] whitespace-nowrap">
                {gameState.drawnCardId ? 'PASS' : gameState.drawPile.length}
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

          <div className="ls-tight-gap relative mt-4 flex items-center gap-1.5 font-display text-xs sm:text-sm font-bold text-[#FFF9EE]">
            {isMyTurn ? (
              <span className="text-[#FFD859]">
                {gameState.drawnCardId
                  ? 'Play drawn card or tap PASS'
                  : needDrawHint
                  ? 'No match — tap Deck to draw!'
                  : 'Your Turn'}
              </span>
            ) : (
              <span className="text-[#FFF9EE]/85">
                {currentTurnPlayer?.name ?? 'Player'}&apos;s turn…
              </span>
            )}
          </div>
        </div>

        <div className="hidden sm:flex w-[124px] lg:w-[148px] shrink-0 items-center justify-center">
          {renderOpponentSeat(seats.right, 'right')}
        </div>
      </div>

      {/* Bottom Player Dock */}
      <div className="relative z-20 flex flex-col items-center gap-1.5 pb-1">
        <div className="flex w-full max-w-[780px] items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#FFF9EE]/90">
            <span className="truncate max-w-[120px]">{myPlayer?.name ?? 'You'}</span>
            <span aria-hidden="true" className="opacity-40">·</span>
            <span className="tabular-nums">{myHand.length} cards</span>
            {myPlayer?.unoCalled && myHand.length <= 2 && (
              <span className="rounded bg-[#E13B33] px-1.5 py-0.5 font-display text-[10px] text-white">
                UNO SAFE
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {catchableOpponents.length > 0 && (
              <button
                type="button"
                onClick={() => handleCatchTap(catchableOpponents[0].id)}
                className="tactile-btn uno-ready-pulse flex items-center gap-1 rounded-xl border-[3px] border-[#14161C] bg-[#1E6FD9] px-3 py-1.5 font-display text-xs sm:text-sm font-bold text-white shadow-[0_4px_0_#14161C] cursor-pointer"
              >
                <Zap className="h-4 w-4 fill-[#FFD859] text-[#FFD859]" />
                Catch {catchableOpponents[0].name}!
              </button>
            )}

            <button
              type="button"
              onClick={handleUnoTap}
              disabled={!canCallUno}
              aria-label="Shout UNO"
              className={`tactile-btn rounded-xl border-[3px] border-[#14161C] px-4 py-1.5 font-display text-sm sm:text-base font-bold tracking-wide cursor-pointer transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                canCallUno
                  ? 'uno-ready-pulse bg-[#E13B33] text-[#FFD859] shadow-[0_4px_0_#7A1914]'
                  : 'bg-[#10473A] text-[#FFF9EE]/70 shadow-[0_3px_0_#0A2922]'
              }`}
            >
              UNO!
            </button>
          </div>
        </div>

        <div className="ls-hand-wrap no-scrollbar flex w-full max-w-[980px] items-end justify-start sm:justify-center overflow-x-auto px-4 pb-3 pt-5">
          <div className="mx-auto flex items-end justify-center">
            {myHand.map((card, idx) => {
              const playable = playableSet.has(card.id);
              const center = (myHand.length - 1) / 2;
              const angle = Math.max(-14, Math.min(14, (idx - center) * (myHand.length > 9 ? 1.7 : 2.6)));
              const arcDrop = Math.abs(idx - center) * (myHand.length > 8 ? 2 : 3);
              const suitLabel = `${card.color === 'wild' ? 'Wild' : COLOR_LABELS[card.color]} ${card.value}`;

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleCardTap(card)}
                  disabled={!playable}
                  aria-label={`Play ${suitLabel}${playable ? '' : ' (cannot play)'}`}
                  style={{
                    marginLeft: idx === 0 ? 0 : `${cardOverlapPx}px`,
                    transform: `rotate(${angle}deg) translateY(${playable ? arcDrop - 12 : arcDrop}px)`,
                    zIndex: playable ? 10 + idx : idx,
                  }}
                  className={`ls-hand-card relative h-[106px] w-[74px] sm:h-[132px] sm:w-[92px] shrink-0 rounded-[11px] transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFD859] ${
                    playable
                      ? 'cursor-pointer brightness-105 hover:-translate-y-4 hover:scale-105 active:scale-95 drop-shadow-[0_10px_16px_rgba(0,0,0,0.52)] ring-2 ring-[#FFD859]/90'
                      : 'cursor-not-allowed opacity-60 brightness-90 saturate-75 drop-shadow-[0_4px_8px_rgba(0,0,0,0.4)]'
                  }`}
                >
                  <UnoCardSvg card={card} />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <TableFxLayer
        flyingCards={flyingCards}
        eventBanner={gameState.lastEvent}
        confettiBurstKey={confettiBurstKey}
      />

      {pendingWildCard && (
        <WildColorModal
          isWild4={pendingWildCard.value === 'wild4'}
          onPick={handlePickWildColor}
          onCancel={() => setPendingWildCard(null)}
        />
      )}
      {gameState.phase === 'paused' && (
        <PauseModal onResume={togglePause} onRestart={handlePlayAgain} onTitle={goToTitle} />
      )}
      {gameState.phase === 'gameover' && roundSummary && (
        <GameOverModal
          summary={roundSummary}
          onPlayAgain={handlePlayAgain}
          onTitle={goToTitle}
        />
      )}
      {showTrophies && <TrophiesModal progress={progress} onClose={() => setShowTrophies(false)} />}
      {showPublishGuide && <PublishGuideModal onClose={() => setShowPublishGuide(false)} />}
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
