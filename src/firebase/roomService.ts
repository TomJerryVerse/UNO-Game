import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type { CardColor, Difficulty, GameState } from '../game/types';

export const DEFAULT_ROOM_CODE = 'F4TUNO';
export const ROOM_STALE_MS = 3 * 60 * 1000;
export const AVATAR_COLORS = ['#F2B705', '#1E6FD9', '#E13B33', '#169C54'];

export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface OnlinePlayer {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  f4tUserId?: string;
}

export interface OnlineRoomDoc {
  code: string;
  hostId: string;
  hostName: string;
  status: RoomStatus;
  fillWithBots: boolean;
  difficulty: Difficulty;
  maxPlayers: number;
  version: number;
  gameState: GameState | null;
  updatedAtMs?: number | null;
}

function readUpdatedAtMs(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const ts = (raw as { updatedAt?: { toMillis?: () => number } }).updatedAt;
  if (ts && typeof ts.toMillis === 'function') {
    try {
      return ts.toMillis();
    } catch {
      return null;
    }
  }
  return null;
}

function toOnlineRoomDoc(raw: Record<string, unknown>): OnlineRoomDoc {
  const base = raw as unknown as OnlineRoomDoc;
  return {
    code: base.code,
    hostId: base.hostId,
    hostName: base.hostName,
    status: base.status,
    fillWithBots: Boolean(base.fillWithBots),
    difficulty: base.difficulty,
    maxPlayers: base.maxPlayers,
    version: base.version,
    gameState: base.gameState ?? null,
    updatedAtMs: readUpdatedAtMs(raw),
  };
}

export function isRoomFresh(room: OnlineRoomDoc | null | undefined): boolean {
  if (!room || typeof room.updatedAtMs !== 'number') return false;
  return Date.now() - room.updatedAtMs < ROOM_STALE_MS;
}

export interface OnlineActionDoc {
  id: string;
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'rematch';
  playerId: string;
  cardId?: string;
  chosenColor?: CardColor;
  targetId?: string;
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z2-9]{6}$/.test(code);
}

export function sanitizePlayerName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 16);
}

const PLAYER_ID_KEY = 'uno-f4t-player-id-v1';
const PLAYER_NAME_KEY = 'uno-f4t-player-name-v1';

export function getOrCreateLocalPlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const created = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(PLAYER_ID_KEY, created);
    return created;
  } catch {
    return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadSavedPlayerName(): string {
  try {
    return sanitizePlayerName(localStorage.getItem(PLAYER_NAME_KEY) || '');
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, sanitizePlayerName(name));
  } catch {
    // ignore storage quota errors
  }
}

// Firestore rejects `undefined` values inside nested maps/arrays. Strip them cleanly!
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function pickNextAvatarColor(existingColors: string[]): string {
  const used = new Set(existingColors.map((c) => c.toUpperCase()));
  const available = AVATAR_COLORS.find((c) => !used.has(c.toUpperCase()));
  return available ?? AVATAR_COLORS[existingColors.length % AVATAR_COLORS.length];
}

export function resolveEffectiveHostId(roomHostId: string, players: OnlinePlayer[]): string {
  const explicitHost = players.find((p) => p.isHost);
  if (explicitHost) return explicitHost.id;
  if (players.some((p) => p.id === roomHostId)) return roomHostId;
  return players[0]?.id ?? roomHostId;
}

export async function createSharedRoomByHost(
  hostId: string,
  hostName: string,
  maxPlayers = 2,
  fillWithBots = false,
  forceReset = false
): Promise<
  { ok: true; room: OnlineRoomDoc; players: OnlinePlayer[] } | { ok: false; error: string }
> {
  const cleanName = sanitizePlayerName(hostName);
  if (!cleanName) {
    return { ok: false, error: 'Please enter your name first!' };
  }

  const safeMax = Math.max(2, Math.min(4, maxPlayers));
  const code = DEFAULT_ROOM_CODE;
  const roomRef = doc(db, 'rooms', code);
  const roomPath = `rooms/${code}`;

  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }

  if (!snap.exists()) {
    const roomData = {
      code,
      hostId,
      hostName: cleanName,
      status: 'waiting' as RoomStatus,
      fillWithBots,
      difficulty: 'normal' as Difficulty,
      maxPlayers: safeMax,
      version: 0,
      gameState: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(roomRef, roomData);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, roomPath);
    }

    const hostPlayer: OnlinePlayer = {
      id: hostId,
      name: cleanName,
      avatarColor: AVATAR_COLORS[0],
      isHost: true,
    };
    try {
      await setDoc(doc(db, 'rooms', code, 'players', hostId), {
        id: hostPlayer.id,
        name: hostPlayer.name,
        avatarColor: hostPlayer.avatarColor,
        isHost: true,
        joinedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${code}/players/${hostId}`);
    }

    return {
      ok: true,
      room: {
        code,
        hostId,
        hostName: cleanName,
        status: 'waiting',
        fillWithBots,
        difficulty: 'normal',
        maxPlayers: safeMax,
        version: 0,
        gameState: null,
        updatedAtMs: Date.now(),
      },
      players: [hostPlayer],
    };
  }

  // Room doc already exists: reuse/reset cleanly if empty, stale, or finished, otherwise join it
  let data = toOnlineRoomDoc(snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>);
  const playersRef = collection(db, 'rooms', code, 'players');
  let playerDocs;
  try {
    playerDocs = await getDocs(query(playersRef, limit(4)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `rooms/${code}/players`);
  }

  const currentPlayers: OnlinePlayer[] = playerDocs.docs.map((d) => {
    const p = d.data() as OnlinePlayer;
    return {
      id: p.id,
      name: p.name,
      avatarColor: p.avatarColor,
      isHost: Boolean(p.isHost),
    };
  });

  const alreadyJoined = currentPlayers.some((p) => p.id === hostId);
  const staleRoom = !isRoomFresh(data);

  if (
    forceReset ||
    staleRoom ||
    currentPlayers.length === 0 ||
    (!alreadyJoined && data.status === 'finished')
  ) {
    const nextVersion = data.version + 1;
    try {
      await updateDoc(roomRef, {
        status: 'waiting',
        fillWithBots,
        difficulty: 'normal',
        maxPlayers: safeMax,
        version: nextVersion,
        gameState: null,
        updatedAt: serverTimestamp(),
      });
      data = {
        ...data,
        status: 'waiting',
        fillWithBots,
        difficulty: 'normal',
        maxPlayers: safeMax,
        version: nextVersion,
        gameState: null,
        updatedAtMs: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, roomPath);
    }

    // Clear stale players before seating the new host cleanly
    if (currentPlayers.length > 0) {
      await Promise.all(
        currentPlayers.map((p) => deleteDoc(doc(db, 'rooms', code, 'players', p.id)).catch(() => {}))
      );
    }

    const hostPlayer: OnlinePlayer = {
      id: hostId,
      name: cleanName,
      avatarColor: AVATAR_COLORS[0],
      isHost: true,
    };
    try {
      await setDoc(doc(db, 'rooms', code, 'players', hostId), {
        id: hostPlayer.id,
        name: hostPlayer.name,
        avatarColor: hostPlayer.avatarColor,
        isHost: true,
        joinedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${code}/players/${hostId}`);
    }

    return { ok: true, room: data, players: [hostPlayer] };
  }

  return joinSharedRoomByName(hostId, cleanName, 'normal');
}

export async function joinSharedRoomByName(
  playerId: string,
  playerName: string,
  difficulty: Difficulty = 'normal'
): Promise<
  { ok: true; room: OnlineRoomDoc; players: OnlinePlayer[] } | { ok: false; error: string }
> {
  const cleanName = sanitizePlayerName(playerName);
  if (!cleanName) {
    return { ok: false, error: 'Please enter your name first!' };
  }

  const code = DEFAULT_ROOM_CODE;
  const roomRef = doc(db, 'rooms', code);
  const roomPath = `rooms/${code}`;

  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }

  if (!snap.exists()) {
    return createSharedRoomByHost(playerId, cleanName, 2, false);
  }

  let data = toOnlineRoomDoc(snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>);
  const playersRef = collection(db, 'rooms', code, 'players');
  let playerDocs;
  try {
    playerDocs = await getDocs(query(playersRef, limit(4)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `rooms/${code}/players`);
  }

  const currentPlayers: OnlinePlayer[] = playerDocs.docs.map((d) => {
    const p = d.data() as OnlinePlayer;
    return {
      id: p.id,
      name: p.name,
      avatarColor: p.avatarColor,
      isHost: Boolean(p.isHost),
    };
  });

  const alreadyJoined = currentPlayers.some((p) => p.id === playerId);

  // If the table is empty (previous players left), reset it cleanly back to waiting!
  if (currentPlayers.length === 0 && data.status !== 'waiting') {
    const nextVersion = data.version + 1;
    try {
      await updateDoc(roomRef, {
        status: 'waiting',
        fillWithBots: false,
        difficulty,
        version: nextVersion,
        gameState: null,
        updatedAt: serverTimestamp(),
      });
      data = {
        ...data,
        status: 'waiting',
        fillWithBots: false,
        difficulty,
        version: nextVersion,
        gameState: null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, roomPath);
    }
  } else if (!alreadyJoined && data.status === 'waiting' && currentPlayers.length >= data.maxPlayers) {
    return { ok: false, error: `Room table is full (${currentPlayers.length}/${data.maxPlayers} players).` };
  } else if (!alreadyJoined && data.status === 'playing') {
    // Allow players who left mid-match or spectators to re-enter the running table cleanly.
    if (currentPlayers.length >= data.maxPlayers) {
      return { ok: true, room: data, players: currentPlayers };
    }
  } else if (!alreadyJoined && data.status === 'finished') {
    // Allow newcomers to reset a finished table into a fresh lobby
    const nextVersion = data.version + 1;
    try {
      await updateDoc(roomRef, {
        status: 'waiting',
        version: nextVersion,
        gameState: null,
        updatedAt: serverTimestamp(),
      });
      data = { ...data, status: 'waiting', version: nextVersion, gameState: null };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, roomPath);
    }
  }

  const existingPlayer = currentPlayers.find((p) => p.id === playerId);
  const avatarColor =
    existingPlayer?.avatarColor ?? pickNextAvatarColor(currentPlayers.map((p) => p.avatarColor));
  const playerPath = `rooms/${code}/players/${playerId}`;

  const joiningAsHost = existingPlayer ? existingPlayer.isHost : currentPlayers.length === 0;

  try {
    if (existingPlayer) {
      await updateDoc(doc(db, 'rooms', code, 'players', playerId), {
        name: cleanName,
      });
    } else {
      await setDoc(doc(db, 'rooms', code, 'players', playerId), {
        id: playerId,
        name: cleanName,
        avatarColor,
        isHost: joiningAsHost,
        joinedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, playerPath);
  }

  const nextPlayers: OnlinePlayer[] = existingPlayer
    ? currentPlayers.map((p) => (p.id === playerId ? { ...p, name: cleanName } : p))
    : [
        ...currentPlayers,
        { id: playerId, name: cleanName, avatarColor, isHost: joiningAsHost },
      ];

  nextPlayers.sort((a, b) => (a.isHost === b.isHost ? a.id.localeCompare(b.id) : a.isHost ? -1 : 1));
  return { ok: true, room: data, players: nextPlayers };
}

export async function leaveOnlineRoom(code: string, playerId: string): Promise<void> {
  if (!isValidRoomCode(code)) return;
  const path = `rooms/${code}/players/${playerId}`;
  try {
    await deleteDoc(doc(db, 'rooms', code, 'players', playerId));
  } catch (error) {
    // Non-fatal on unmount/leave
    console.warn('Could not leave room cleanly:', path, error);
  }
}

export async function updatePlayerSeatColor(
  code: string,
  playerId: string,
  avatarColor: string
): Promise<void> {
  if (!isValidRoomCode(code)) return;
  const path = `rooms/${code}/players/${playerId}`;
  try {
    await updateDoc(doc(db, 'rooms', code, 'players', playerId), {
      avatarColor,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRoomSettings(
  code: string,
  currentVersion: number,
  updates: { fillWithBots?: boolean; difficulty?: Difficulty; maxPlayers?: number }
): Promise<void> {
  const path = `rooms/${code}`;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      ...updates,
      version: currentVersion + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function touchRoomHeartbeat(code: string, currentVersion: number): Promise<void> {
  if (!isValidRoomCode(code)) return;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      version: currentVersion,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal heartbeat
  }
}

export async function pushRoomGameState(
  code: string,
  status: RoomStatus,
  version: number,
  gameState: GameState | null
): Promise<void> {
  const path = `rooms/${code}`;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      status,
      version,
      gameState: gameState ? stripUndefined(gameState) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendOnlineAction(
  code: string,
  action: Omit<OnlineActionDoc, 'id'>
): Promise<void> {
  const actionId = `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `rooms/${code}/actions/${actionId}`;
  try {
    await setDoc(
      doc(db, 'rooms', code, 'actions', actionId),
      stripUndefined({
        id: actionId,
        ...action,
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteOnlineAction(code: string, actionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'rooms', code, 'actions', actionId));
  } catch {
    // Non-fatal cleanup
  }
}

export function subscribeToRoom(
  code: string,
  onRoom: (room: OnlineRoomDoc | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `rooms/${code}`;
  return onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      onRoom(
        snap.exists()
          ? toOnlineRoomDoc(snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>)
          : null
      );
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToRoomPlayers(
  code: string,
  onPlayers: (players: OnlinePlayer[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `rooms/${code}/players`;
  const q = query(collection(db, 'rooms', code, 'players'), limit(4));
  return onSnapshot(
    q,
    (snap) => {
      const list: OnlinePlayer[] = snap.docs.map((d) => {
        const data = d.data() as OnlinePlayer;
        return {
          id: data.id,
          name: data.name,
          avatarColor: data.avatarColor,
          isHost: Boolean(data.isHost),
        };
      });
      // Keep host always first for consistent lobby display
      list.sort((a, b) => (a.isHost === b.isHost ? a.id.localeCompare(b.id) : a.isHost ? -1 : 1));
      onPlayers(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToRoomActions(
  code: string,
  onAction: (action: OnlineActionDoc) => void
): () => void {
  const path = `rooms/${code}/actions`;
  const q = query(collection(db, 'rooms', code, 'actions'), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type === 'added') {
          onAction(change.doc.data() as OnlineActionDoc);
        }
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
