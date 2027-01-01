// Official Free4Talk App Store postMessage SDK adapter.
// Works seamlessly inside https://www.free4talk.com voice rooms AND safely standalone in any browser.

import type { CardColor, Difficulty, GameState } from '../game/types';

export const F4T_PARENT_ORIGIN = 'https://www.free4talk.com';

export type F4TDisplayMode = 'NORMAL' | 'MINIMIZED';

export interface UnoSeatRole {
  index: number;
  label: string;
  colorKey: CardColor;
  hex: string;
}

export const UNO_SEAT_ROLES: UnoSeatRole[] = [
  { index: 0, label: 'Red', colorKey: 'red', hex: '#E13B33' },
  { index: 1, label: 'Blue', colorKey: 'blue', hex: '#1E6FD9' },
  { index: 2, label: 'Green', colorKey: 'green', hex: '#169C54' },
  { index: 3, label: 'Yellow', colorKey: 'yellow', hex: '#F2B705' },
];

export interface F4TUser {
  id: string;
  role?: 'OWNER' | 'GUEST' | string;
  name?: string;
}

export interface F4TLobbyPlayer {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  f4tUserId?: string;
  seatIndex?: number | null;
}

export type RoomPayload =
  | { type: 'PLAYER_JOIN'; actionId: string; player: F4TLobbyPlayer }
  | { type: 'PLAYER_LEAVE'; actionId: string; playerId: string }
  | { type: 'PLAYER_KICK'; actionId: string; playerId: string; ownerId?: string; cooldownMs?: number }
  | { type: 'REQ_LOBBY_STATE'; actionId: string; requesterId: string }
  | {
      type: 'REQ_SELECT_SEAT';
      actionId: string;
      playerId: string;
      f4tUserId: string;
      name: string;
      seatIndex: number | null;
    }
  | {
      type: 'LOBBY_SYNC';
      actionId: string;
      players: F4TLobbyPlayer[];
      fillWithBots: boolean;
      difficulty: Difficulty;
      maxPlayers?: number;
      status?: 'waiting' | 'playing';
      reset?: boolean;
      hostId: string;
      ownerId?: string;
    }
  | {
      type: 'LOBBY_SETTINGS';
      actionId: string;
      fillWithBots: boolean;
      difficulty: Difficulty;
      maxPlayers?: number;
    }
  | { type: 'RETURN_TO_LOBBY'; actionId: string; ownerId: string }
  | { type: 'START_MATCH'; actionId: string; state: GameState; ownerId?: string }
  | { type: 'STATE_SYNC'; actionId: string; state: GameState; ownerId?: string }
  | { type: 'REQ_PLAY_CARD'; actionId: string; playerId: string; cardId: string; chosenColor?: CardColor }
  | { type: 'REQ_DRAW_CARD'; actionId: string; playerId: string }
  | { type: 'REQ_PASS_TURN'; actionId: string; playerId: string }
  | { type: 'REQ_CALL_UNO'; actionId: string; playerId: string }
  | { type: 'REQ_CATCH_UNO'; actionId: string; catcherId: string; targetId: string }
  | { type: 'REQ_REMATCH'; actionId: string; playerId: string }
  | { type: 'SPECTATOR_REACT'; actionId: string; emoji: string; senderName: string; senderId: string };

export interface F4TState {
  inFree4Talk: boolean;
  me: F4TUser | null;
  participants: F4TUser[];
  displayMode: F4TDisplayMode;
}

export type F4TListener = {
  onStateChange?: (state: F4TState) => void;
  onDisplayMode?: (mode: F4TDisplayMode) => void;
  onMessage?: (fromId: string, payload: RoomPayload) => void;
};

class Free4TalkSDK {
  private readySent = false;
  private initialized = false;
  private state: F4TState = {
    inFree4Talk: false,
    me: null,
    participants: [],
    displayMode: 'NORMAL',
  };
  private listeners = new Set<F4TListener>();
  private boundHandler: ((event: MessageEvent) => void) | null = null;

  public getState(): F4TState {
    return this.state;
  }

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    this.boundHandler = (event: MessageEvent) => {
      // Accept messages from Free4Talk parent origin (or same-origin dev testing)
      if (event.origin !== F4T_PARENT_ORIGIN && event.source !== window.parent) {
        return;
      }
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      const cmd = data.cmd as string | undefined;
      if (cmd === 'ME' && data.data && data.data.id) {
        const user: F4TUser = {
          id: String(data.data.id),
          role: data.data.role,
          name: typeof data.data.name === 'string' ? data.data.name : undefined,
        };
        this.state = {
          ...this.state,
          inFree4Talk: true,
          me: user,
        };
        this.emitState();
      } else if (cmd === 'PARTICIPANT_LIST' && Array.isArray(data.data)) {
        const list: F4TUser[] = data.data
          .filter((item: unknown): item is { id: string; role?: string; name?: string } =>
            Boolean(item && typeof item === 'object' && 'id' in item)
          )
          .map((item: { id: string; role?: string; name?: string }) => ({
            id: String(item.id),
            role: item.role,
            name: typeof item.name === 'string' ? item.name : undefined,
          }));
        this.state = {
          ...this.state,
          inFree4Talk: true,
          participants: list,
        };
        this.emitState();
      } else if (cmd === 'DISPLAY_MODE') {
        const mode: F4TDisplayMode = data.data === 'MINIMIZED' ? 'MINIMIZED' : 'NORMAL';
        this.state = {
          ...this.state,
          displayMode: mode,
        };
        this.listeners.forEach((l) => l.onDisplayMode?.(mode));
        this.emitState();
      } else if (cmd === 'MESSAGE' && data.data) {
        const fromId = String(data.from || data.fromId || data.sender || data.data.from || '');
        const payload = (data.data.payload ?? data.data) as RoomPayload;
        if (payload && typeof payload === 'object' && 'type' in payload) {
          this.listeners.forEach((l) => l.onMessage?.(fromId, payload));
        }
      }
    };

    window.addEventListener('message', this.boundHandler);

    // Send READY exactly once per Free4Talk protocol
    if (!this.readySent && window.parent && window.parent !== window) {
      this.readySent = true;
      try {
        window.parent.postMessage({ cmd: 'READY' }, F4T_PARENT_ORIGIN);
      } catch {
        // Standalone fallback outside Free4Talk
      }
    }
  }

  public subscribe(listener: F4TListener): () => void {
    this.listeners.add(listener);
    listener.onStateChange?.(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitState(): void {
    this.listeners.forEach((l) => l.onStateChange?.(this.state));
  }

  public sendTo(targetUserId: string, payload: RoomPayload, protocol: 'TCP' | 'UDP' = 'TCP'): void {
    if (!this.state.inFree4Talk || !this.state.me) return;
    // Never send a message to our own me.id
    if (targetUserId === this.state.me.id) return;
    try {
      window.parent.postMessage(
        {
          cmd: 'MESSAGE',
          protocol,
          to: targetUserId,
          data: payload,
        },
        F4T_PARENT_ORIGIN
      );
    } catch {
      // Ignore postMessage failure outside Free4Talk
    }
  }

  public broadcast(payload: RoomPayload, protocol: 'TCP' | 'UDP' = 'TCP'): void {
    if (!this.state.inFree4Talk || !this.state.me) return;
    for (const participant of this.state.participants) {
      if (participant.id !== this.state.me.id) {
        this.sendTo(participant.id, payload, protocol);
      }
    }
  }

  /** Returns the authoritative Free4Talk Room Owner's userId (explicit OWNER role, else lowest ID). */
  public getOwnerId(): string | null {
    if (!this.state.inFree4Talk) return null;
    const all = new Map<string, F4TUser>();
    for (const p of this.state.participants) all.set(p.id, p);
    if (this.state.me) all.set(this.state.me.id, this.state.me);

    const list = Array.from(all.values());
    const explicitOwner = list.find((u) => u.role === 'OWNER');
    if (explicitOwner) return explicitOwner.id;

    if (list.length === 0) return this.state.me?.id ?? null;
    list.sort((a, b) => a.id.localeCompare(b.id));
    return list[0].id;
  }

  public isHost(): boolean {
    if (!this.state.inFree4Talk || !this.state.me) return true;
    const ownerId = this.getOwnerId();
    return ownerId === this.state.me.id;
  }

  public isFromOwner(fromId: string, claimedOwnerId?: string): boolean {
    if (!this.state.inFree4Talk) return false;
    const ownerId = this.getOwnerId();
    if (!ownerId) return false;
    if (fromId) return fromId === ownerId;
    if (claimedOwnerId) return claimedOwnerId === ownerId;
    return true;
  }

  public getAvatarIframeUrl(userId: string): string {
    const params = new URLSearchParams({
      id: userId,
      type: 'avatar',
      width: '100%',
      height: '100%',
    });
    return `${F4T_PARENT_ORIGIN}/external-app-client.html?${params.toString()}`;
  }

  public getNameIframeUrl(
    userId: string,
    style: {
      color?: string;
      fontSize?: string;
      fontWeight?: string;
      lineHeight?: string;
      textAlign?: string;
      fontFamily?: string;
    } = {}
  ): string {
    const params = new URLSearchParams({
      id: userId,
      type: 'name',
      width: '100%',
      height: '100%',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      fontFamily:
        style.fontFamily ??
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif",
      fontSize: style.fontSize ?? '12px',
      fontWeight: style.fontWeight ?? '700',
      lineHeight: style.lineHeight ?? '18px',
      color: style.color ?? '#FFF9EE',
    });
    if (style.textAlign) params.set('textAlign', style.textAlign);
    return `${F4T_PARENT_ORIGIN}/external-app-client.html?${params.toString()}`;
  }

  public getDisplayName(user: F4TUser, fallbackIndex = 1): string {
    if (user.name && user.name.trim().length > 0) return user.name.trim().slice(0, 16);
    return `Player ${fallbackIndex}`;
  }
}

export const f4tSdk = new Free4TalkSDK();
