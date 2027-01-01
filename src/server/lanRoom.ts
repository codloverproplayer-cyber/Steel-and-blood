import { randomUUID } from 'node:crypto';
import { M1_CARBINE, WORLD_RADIUS } from '../game/constants.ts';
import { computeDamageAtDistance } from '../game/ballistics.ts';
import {
  LAN_MAX_PLAYERS_PER_ROOM,
  LAN_MAX_ROOMS,
  LAN_RESPAWN_SECONDS,
  sanitizeCallsign,
  sanitizeRoomCode,
  type LanHitZone,
  type LanPlayerState,
  type LanRoomSummary,
} from '../shared/lanProtocol.ts';

interface InternalPlayer extends LanPlayerState {
  respawnTimer: number;
  lastShotAtMs: number;
  lastUpdateAtMs: number;
}

const MAX_MOVE_SPEED_EPS = 14.5; // generous cap above sprint to absorb jitter without enabling teleport hacks
const MAX_HIT_RANGE = 110;
const MIN_SHOT_INTERVAL_MS = Math.floor(1000 / (M1_CARBINE.fireRateRps * 1.15));

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clampWorld(x: number, z: number): { x: number; z: number } {
  const limit = WORLD_RADIUS - 0.5;
  const rSq = x * x + z * z;
  if (rSq <= limit * limit) return { x, z };
  const r = Math.sqrt(rSq);
  return { x: (x / r) * limit, z: (z / r) * limit };
}

export class LanRoom {
  readonly roomCode: string;
  updatedAt = Date.now();
  private players = new Map<string, InternalPlayer>();

  constructor(roomCode: string) {
    this.roomCode = roomCode;
  }

  size(): number {
    return this.players.size;
  }

  getSnapshot(): LanPlayerState[] {
    const out: LanPlayerState[] = [];
    for (const p of this.players.values()) {
      out.push({
        id: p.id,
        name: p.name,
        team: p.team,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        yaw: Number(p.yaw.toFixed(4)),
        pitch: Number(p.pitch.toFixed(4)),
        crouching: p.crouching,
        sprinting: p.sprinting,
        ads: p.ads,
        hasWeapon: p.hasWeapon,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        kills: p.kills,
        deaths: p.deaths,
        lastSeq: p.lastSeq,
      });
    }
    return out;
  }

  getSummary(): LanRoomSummary {
    return {
      roomCode: this.roomCode,
      players: this.players.size,
      maxPlayers: LAN_MAX_PLAYERS_PER_ROOM,
      updatedAt: this.updatedAt,
    };
  }

  /**
   * Idempotent join: rejoining with an existing playerId updates callsign cleanly
   * instead of duplicating the player in the room.
   */
  join(rawName: unknown, requestedId?: string): { ok: true; player: LanPlayerState; existed: boolean } | { ok: false; code: string; message: string } {
    this.updatedAt = Date.now();
    if (requestedId && this.players.has(requestedId)) {
      const existing = this.players.get(requestedId)!;
      existing.name = sanitizeCallsign(rawName, existing.name);
      return { ok: true, player: this.toPublic(existing), existed: true };
    }

    if (this.players.size >= LAN_MAX_PLAYERS_PER_ROOM) {
      return { ok: false, code: 'room_full', message: 'Room is at maximum capacity.' };
    }

    const id = requestedId && /^[a-zA-Z0-9_-]{6,48}$/.test(requestedId) ? requestedId : randomUUID();
    const team: 'blue' | 'red' = this.players.size % 2 === 0 ? 'blue' : 'red';
    const spawnOffset = (this.players.size % 4) * 2.4 - 3.6;
    const player: InternalPlayer = {
      id,
      name: sanitizeCallsign(rawName, `Soldier ${this.players.size + 1}`),
      team,
      x: spawnOffset,
      y: 0,
      z: team === 'blue' ? 12 : -12,
      yaw: team === 'blue' ? 0 : Math.PI,
      pitch: 0,
      crouching: false,
      sprinting: false,
      ads: false,
      hasWeapon: false,
      hp: 100,
      maxHp: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      lastSeq: 0,
      respawnTimer: 0,
      lastShotAtMs: 0,
      lastUpdateAtMs: Date.now(),
    };
    this.players.set(id, player);
    return { ok: true, player: this.toPublic(player), existed: false };
  }

  leave(playerId: string): boolean {
    this.updatedAt = Date.now();
    return this.players.delete(playerId);
  }

  applyInput(
    playerId: string,
    msg: {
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
    },
    nowMs = Date.now()
  ): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return false;
    if (
      !isFiniteNum(msg.seq) ||
      !isFiniteNum(msg.x) ||
      !isFiniteNum(msg.y) ||
      !isFiniteNum(msg.z) ||
      !isFiniteNum(msg.yaw) ||
      !isFiniteNum(msg.pitch)
    ) {
      return false;
    }
    if (msg.seq <= p.lastSeq) return false;

    const dtSec = Math.max(0.05, Math.min(1.0, (nowMs - p.lastUpdateAtMs) / 1000));
    const maxStep = MAX_MOVE_SPEED_EPS * dtSec;
    const dx = msg.x - p.x;
    const dz = msg.z - p.z;
    const dist = Math.hypot(dx, dz);

    let nextX = msg.x;
    let nextZ = msg.z;
    if (dist > maxStep && dist > 1e-6) {
      nextX = p.x + (dx / dist) * maxStep;
      nextZ = p.z + (dz / dist) * maxStep;
    }
    const clamped = clampWorld(nextX, nextZ);

    p.x = clamped.x;
    p.z = clamped.z;
    p.y = Math.max(0, Math.min(4.5, msg.y));
    p.yaw = msg.yaw;
    p.pitch = Math.max(-1.5, Math.min(1.5, msg.pitch));
    p.crouching = Boolean(msg.crouching);
    p.sprinting = Boolean(msg.sprinting) && !p.crouching;
    p.ads = Boolean(msg.ads) && !p.sprinting;
    p.hasWeapon = Boolean(msg.hasWeapon);
    p.lastSeq = Math.floor(msg.seq);
    p.lastUpdateAtMs = nowMs;
    this.updatedAt = nowMs;
    return true;
  }

  /**
   * Authoritative shot & hit validation (never trusts client-supplied damage or HP).
   */
  applyShot(
    shooterId: string,
    targetId: string | undefined,
    zone: LanHitZone | undefined,
    nowMs = Date.now()
  ): {
    accepted: boolean;
    hit?: {
      attackerId: string;
      victimId: string;
      zone: LanHitZone;
      damage: number;
      victimHp: number;
      eliminated: boolean;
    };
  } {
    const shooter = this.players.get(shooterId);
    if (!shooter || !shooter.alive || !shooter.hasWeapon) {
      return { accepted: false };
    }
    if (nowMs - shooter.lastShotAtMs < MIN_SHOT_INTERVAL_MS) {
      return { accepted: false };
    }
    shooter.lastShotAtMs = nowMs;
    this.updatedAt = nowMs;

    if (!targetId || targetId === shooterId) {
      return { accepted: true };
    }
    const victim = this.players.get(targetId);
    if (!victim || !victim.alive || victim.team === shooter.team) {
      return { accepted: true };
    }

    const distance = Math.hypot(shooter.x - victim.x, shooter.z - victim.z);
    if (distance > MAX_HIT_RANGE) {
      return { accepted: true };
    }

    const validZone: LanHitZone =
      zone === 'head' || zone === 'limb' || zone === 'torso' ? zone : 'torso';
    const damage = computeDamageAtDistance(M1_CARBINE, distance, validZone);
    victim.hp = Math.max(0, victim.hp - damage);
    let eliminated = false;
    if (victim.hp <= 0) {
      victim.alive = false;
      victim.deaths += 1;
      victim.respawnTimer = LAN_RESPAWN_SECONDS;
      shooter.kills += 1;
      eliminated = true;
    }

    return {
      accepted: true,
      hit: {
        attackerId: shooterId,
        victimId: victim.id,
        zone: validZone,
        damage,
        victimHp: victim.hp,
        eliminated,
      },
    };
  }

  tick(dtSeconds: number): LanPlayerState[] {
    const respawned: LanPlayerState[] = [];
    for (const p of this.players.values()) {
      if (!p.alive) {
        p.respawnTimer -= dtSeconds;
        if (p.respawnTimer <= 0) {
          p.alive = true;
          p.hp = p.maxHp;
          p.respawnTimer = 0;
          p.x = (Math.random() - 0.5) * 8;
          p.y = 0;
          p.z = p.team === 'blue' ? 12 : -12;
          p.yaw = p.team === 'blue' ? 0 : Math.PI;
          p.pitch = 0;
          respawned.push(this.toPublic(p));
        }
      }
    }
    return respawned;
  }

  private toPublic(p: InternalPlayer): LanPlayerState {
    return {
      id: p.id,
      name: p.name,
      team: p.team,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      crouching: p.crouching,
      sprinting: p.sprinting,
      ads: p.ads,
      hasWeapon: p.hasWeapon,
      hp: p.hp,
      maxHp: p.maxHp,
      alive: p.alive,
      kills: p.kills,
      deaths: p.deaths,
      lastSeq: p.lastSeq,
    };
  }
}

export class LanRoomManager {
  private rooms = new Map<string, LanRoom>();

  getOrCreateRoom(rawCode: unknown): { ok: true; room: LanRoom } | { ok: false; code: string; message: string } {
    const roomCode = sanitizeRoomCode(rawCode);
    if (!roomCode) {
      return { ok: false, code: 'invalid_room_code', message: 'Room code must be 4-12 alphanumeric characters.' };
    }
    let room = this.rooms.get(roomCode);
    if (!room) {
      if (this.rooms.size >= LAN_MAX_ROOMS) {
        return { ok: false, code: 'server_full', message: 'Maximum active LAN rooms reached.' };
      }
      room = new LanRoom(roomCode);
      this.rooms.set(roomCode, room);
    }
    return { ok: true, room };
  }

  getRoom(roomCode: string): LanRoom | undefined {
    return this.rooms.get(roomCode);
  }

  removeEmptyRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (room && room.size() === 0) {
      this.rooms.delete(roomCode);
    }
  }

  listRooms(): LanRoomSummary[] {
    return Array.from(this.rooms.values()).map((r) => r.getSummary());
  }

  roomCount(): number {
    return this.rooms.size;
  }

  allRooms(): IterableIterator<LanRoom> {
    return this.rooms.values();
  }
}
