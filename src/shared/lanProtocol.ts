export const LAN_PROTOCOL_VERSION = 1;
export const LAN_TICK_RATE_HZ = 20;
export const LAN_MAX_PLAYERS_PER_ROOM = 16;
export const LAN_MAX_ROOMS = 32;
export const LAN_MAX_PAYLOAD_BYTES = 4096;
export const LAN_RESPAWN_SECONDS = 3.0;
export const LAN_WS_PATH = '/ws/lan';

export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
export const CALLSIGN_PATTERN = /[^a-zA-Z0-9 _-]/g;

export type LanHitZone = 'head' | 'torso' | 'limb';

export interface LanPlayerState {
  id: string;
  name: string;
  team: 'blue' | 'red';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sprinting: boolean;
  ads: boolean;
  hasWeapon: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  lastSeq: number;
}

export interface LanRoomSummary {
  roomCode: string;
  players: number;
  maxPlayers: number;
  updatedAt: number;
}

export type LanClientMessage =
  | { type: 'room:join'; roomCode: string; name?: string; playerId?: string }
  | { type: 'room:leave' }
  | {
      type: 'player:input';
      seq: number;
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      crouching?: boolean;
      sprinting?: boolean;
      ads?: boolean;
      hasWeapon?: boolean;
    }
  | {
      type: 'player:shoot';
      origin: { x: number; y: number; z: number };
      dir: { x: number; y: number; z: number };
      targetId?: string;
      zone?: LanHitZone;
    }
  | { type: 'ping'; ts: number };

export type LanServerMessage =
  | {
      type: 'room:joined';
      protocolVersion: number;
      roomCode: string;
      selfId: string;
      tickRateHz: number;
      players: LanPlayerState[];
    }
  | { type: 'player:joined'; player: LanPlayerState }
  | { type: 'player:left'; playerId: string }
  | { type: 'snapshot'; serverTime: number; players: LanPlayerState[] }
  | {
      type: 'player:shot';
      shooterId: string;
      origin: { x: number; y: number; z: number };
      dir: { x: number; y: number; z: number };
    }
  | {
      type: 'hit:confirmed';
      attackerId: string;
      victimId: string;
      zone: LanHitZone;
      damage: number;
      victimHp: number;
      eliminated: boolean;
    }
  | { type: 'player:respawned'; player: LanPlayerState }
  | { type: 'pong'; ts: number; serverTime: number }
  | { type: 'error'; code: string; message: string };

export function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(cleaned) ? cleaned : null;
}

export function sanitizeCallsign(raw: unknown, fallback = 'Soldier'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(CALLSIGN_PATTERN, '').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}
