import crypto from 'node:crypto';
import type { Response } from 'express';
import {
  LiveVoiceIceServer,
  LiveVoicePublicState,
} from '../../shared/domain/liveVoice.ts';

export const VOICE_DEFAULT_MAX_LISTENERS = 10;
export const VOICE_HARD_MAX_LISTENERS = 30;

interface ListenerEntry {
  id: string;
  token: string;
  displayName: string;
  joinedAtMs: number;
  res: Response | null;
  pendingEvents: Array<{ event: string; payload: unknown }>;
  iceReceivedCount: number;
}

interface HostSession {
  hostId: string;
  hostUserId: string;
  hostName: string;
  streamTicket: string;
  startedAtIso: string;
  isMuted: boolean;
  isSpeaking: boolean;
  maxListeners: number;
  anchorVideoSeconds: number;
  anchorTimestampMs: number;
  isVideoPlaying: boolean;
  res: Response | null;
  disconnectedAtMs: number | null;
  pendingEvents: Array<{ event: string; payload: unknown }>;
}

const DEFAULT_STUN_SERVERS: LiveVoiceIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

class LiveVoiceSignalingService {
  private host: HostSession | null = null;
  private listeners = new Map<string, ListenerEntry>();
  private stateChangeCallback: (() => void) | null = null;

  constructor() {
    // Limpeza periódica em memória (zero disco): remove ouvintes órfãos e sessão se host caiu
    setInterval(() => {
      const now = Date.now();
      let changed = false;

      if (this.host && this.host.disconnectedAtMs && now - this.host.disconnectedAtMs > 20000) {
        this.stopSessionInternal();
        changed = true;
      }

      for (const [id, listener] of this.listeners.entries()) {
        if (!listener.res && now - listener.joinedAtMs > 20000) {
          this.listeners.delete(id);
          this.sendToHost('listener-left', { listenerId: id });
          changed = true;
        }
      }

      if (changed) {
        this.notifyStateChanged();
      }
    }, 5000);
  }

  setOnStateChange(cb: () => void) {
    this.stateChangeCallback = cb;
  }

  isTurnConfigured(): boolean {
    const turnUrl = process.env.WEBRTC_TURN_URL?.trim();
    const turnUser = process.env.WEBRTC_TURN_USERNAME?.trim();
    const turnCred = process.env.WEBRTC_TURN_CREDENTIAL?.trim();
    return Boolean(turnUrl && turnUser && turnCred);
  }

  getIceServers(): LiveVoiceIceServer[] {
    const servers: LiveVoiceIceServer[] = [...DEFAULT_STUN_SERVERS];
    const turnUrl = process.env.WEBRTC_TURN_URL?.trim();
    const turnUser = process.env.WEBRTC_TURN_USERNAME?.trim();
    const turnCred = process.env.WEBRTC_TURN_CREDENTIAL?.trim();
    if (turnUrl && turnUser && turnCred) {
      servers.push({
        urls: turnUrl,
        username: turnUser,
        credential: turnCred,
      });
    }
    return servers;
  }

  getPublicState(): LiveVoicePublicState {
    const now = Date.now();
    const turnConfigured = this.isTurnConfigured();
    if (!this.host) {
      return {
        active: false,
        hostName: null,
        isMuted: true,
        isSpeaking: false,
        connectedListeners: 0,
        maxListeners: VOICE_DEFAULT_MAX_LISTENERS,
        turnConfigured,
        startedAt: null,
        sessionClock: {
          anchorVideoSeconds: 0,
          anchorTimestampMs: now,
          isVideoPlaying: false,
          serverNowMs: now,
        },
      };
    }

    return {
      active: true,
      hostName: this.host.hostName,
      isMuted: this.host.isMuted,
      isSpeaking: this.host.isSpeaking && !this.host.isMuted,
      connectedListeners: this.listeners.size,
      maxListeners: this.host.maxListeners,
      turnConfigured,
      startedAt: this.host.startedAtIso,
      sessionClock: {
        anchorVideoSeconds: this.host.anchorVideoSeconds,
        anchorTimestampMs: this.host.anchorTimestampMs,
        isVideoPlaying: this.host.isVideoPlaying,
        serverNowMs: now,
      },
    };
  }

  startHostSession(params: {
    hostUserId: string;
    hostName: string;
    maxListeners?: number;
    anchorVideoSeconds?: number;
    isVideoPlaying?: boolean;
  }) {
    // Encerra qualquer sessão anterior antes de iniciar a nova
    if (this.host) {
      this.stopSessionInternal();
    }

    const now = Date.now();
    const clampedMax = Math.min(
      VOICE_HARD_MAX_LISTENERS,
      Math.max(1, Math.round(params.maxListeners ?? VOICE_DEFAULT_MAX_LISTENERS))
    );

    const hostId = `host-${crypto.randomBytes(8).toString('hex')}`;
    const streamTicket = crypto.randomBytes(24).toString('hex');

    this.host = {
      hostId,
      hostUserId: params.hostUserId,
      hostName: params.hostName.slice(0, 60) || 'Apresentador Searchy',
      streamTicket,
      startedAtIso: new Date(now).toISOString(),
      isMuted: false,
      isSpeaking: false,
      maxListeners: clampedMax,
      anchorVideoSeconds: Math.max(0, Math.floor(params.anchorVideoSeconds ?? 0)),
      anchorTimestampMs: now,
      isVideoPlaying: Boolean(params.isVideoPlaying),
      res: null,
      disconnectedAtMs: null,
      pendingEvents: [],
    };

    this.notifyStateChanged();

    return {
      hostId,
      streamTicket,
      iceServers: this.getIceServers(),
      state: this.getPublicState(),
    };
  }

  updateHostSession(params: {
    hostId?: string;
    isMuted?: boolean;
    isSpeaking?: boolean;
    maxListeners?: number;
    anchorVideoSeconds?: number;
    isVideoPlaying?: boolean;
  }): LiveVoicePublicState | null {
    if (!this.host) return null;
    if (params.hostId && this.host.hostId !== params.hostId) return null;

    let clockChanged = false;
    if (typeof params.isMuted === 'boolean') {
      this.host.isMuted = params.isMuted;
      if (params.isMuted) this.host.isSpeaking = false;
    }
    if (typeof params.isSpeaking === 'boolean') {
      this.host.isSpeaking = this.host.isMuted ? false : params.isSpeaking;
    }
    if (typeof params.maxListeners === 'number') {
      this.host.maxListeners = Math.min(
        VOICE_HARD_MAX_LISTENERS,
        Math.max(1, Math.round(params.maxListeners))
      );
    }
    if (typeof params.anchorVideoSeconds === 'number') {
      this.host.anchorVideoSeconds = Math.max(0, Math.floor(params.anchorVideoSeconds));
      this.host.anchorTimestampMs = Date.now();
      clockChanged = true;
    }
    if (typeof params.isVideoPlaying === 'boolean') {
      if (!clockChanged && this.host.isVideoPlaying && !params.isVideoPlaying) {
        // Congela posição calculada ao pausar o vídeo
        const elapsed = Math.max(0, Math.floor((Date.now() - this.host.anchorTimestampMs) / 1000));
        this.host.anchorVideoSeconds += elapsed;
      }
      this.host.isVideoPlaying = params.isVideoPlaying;
      this.host.anchorTimestampMs = Date.now();
      clockChanged = true;
    }

    const state = this.getPublicState();
    this.broadcastToListeners('voice-state', state);
    if (clockChanged || typeof params.isMuted === 'boolean' || typeof params.maxListeners === 'number') {
      this.notifyStateChanged();
    }
    return state;
  }

  stopHostSession(hostId?: string): LiveVoicePublicState {
    if (this.host && (!hostId || this.host.hostId === hostId)) {
      this.stopSessionInternal();
      this.notifyStateChanged();
    }
    return this.getPublicState();
  }

  attachHostStream(hostId: string, ticket: string, res: Response): boolean {
    if (!this.host || this.host.hostId !== hostId) return false;
    if (!safeTimingEqual(this.host.streamTicket, ticket)) return false;

    this.host.res = res;
    this.host.disconnectedAtMs = null;

    // Envia estado inicial e drena fila pendente
    this.writeSse(res, 'voice-state', this.getPublicState());
    for (const item of this.host.pendingEvents) {
      this.writeSse(res, item.event, item.payload);
    }
    this.host.pendingEvents = [];

    return true;
  }

  detachHostStream(hostId: string, res: Response) {
    if (this.host && this.host.hostId === hostId && this.host.res === res) {
      this.host.res = null;
      this.host.disconnectedAtMs = Date.now();
    }
  }

  joinListener(displayName?: string):
    | {
        ok: true;
        listenerId: string;
        listenerToken: string;
        iceServers: LiveVoiceIceServer[];
        state: LiveVoicePublicState;
      }
    | {
        ok: false;
        reason: 'INACTIVE' | 'ROOM_FULL';
        state: LiveVoicePublicState;
      } {
    if (!this.host) {
      return { ok: false, reason: 'INACTIVE', state: this.getPublicState() };
    }

    if (this.listeners.size >= this.host.maxListeners) {
      return { ok: false, reason: 'ROOM_FULL', state: this.getPublicState() };
    }

    const listenerId = `lst-${crypto.randomBytes(8).toString('hex')}`;
    const listenerToken = crypto.randomBytes(24).toString('hex');

    this.listeners.set(listenerId, {
      id: listenerId,
      token: listenerToken,
      displayName: (displayName || 'Espectador').trim().slice(0, 40) || 'Espectador',
      joinedAtMs: Date.now(),
      res: null,
      pendingEvents: [],
      iceReceivedCount: 0,
    });

    const state = this.getPublicState();
    this.sendToHost('listener-joined', {
      listenerId,
      displayName: this.listeners.get(listenerId)?.displayName,
      connectedListeners: this.listeners.size,
    });
    this.notifyStateChanged();

    return {
      ok: true,
      listenerId,
      listenerToken,
      iceServers: this.getIceServers(),
      state,
    };
  }

  attachListenerStream(listenerId: string, token: string, res: Response): boolean {
    const entry = this.listeners.get(listenerId);
    if (!entry || !this.host) return false;
    if (!safeTimingEqual(entry.token, token)) return false;

    entry.res = res;
    this.writeSse(res, 'voice-state', this.getPublicState());
    for (const item of entry.pendingEvents) {
      this.writeSse(res, item.event, item.payload);
    }
    entry.pendingEvents = [];

    return true;
  }

  removeListener(listenerId: string, token?: string): boolean {
    const entry = this.listeners.get(listenerId);
    if (!entry) return false;
    if (token !== undefined && !safeTimingEqual(entry.token, token)) return false;

    if (entry.res) {
      try {
        entry.res.end();
      } catch {
        // Ignora erro de stream já fechado
      }
    }
    this.listeners.delete(listenerId);
    this.sendToHost('listener-left', {
      listenerId,
      connectedListeners: this.listeners.size,
    });
    this.broadcastToListeners('voice-state', this.getPublicState());
    this.notifyStateChanged();
    return true;
  }

  relayFromHost(params: {
    hostId: string;
    targetListenerId: string;
    signalType: 'offer' | 'ice';
    sdp?: string;
    candidate?: unknown;
  }): boolean {
    if (!this.host || this.host.hostId !== params.hostId) return false;
    const listener = this.listeners.get(params.targetListenerId);
    if (!listener) return false;

    if (params.signalType === 'offer' && params.sdp) {
      this.sendToListener(listener, 'host-offer', {
        hostId: params.hostId,
        sdp: params.sdp,
      });
      return true;
    }

    if (params.signalType === 'ice' && params.candidate) {
      this.sendToListener(listener, 'host-ice', {
        hostId: params.hostId,
        candidate: params.candidate,
      });
      return true;
    }

    return false;
  }

  relayFromListener(params: {
    listenerId: string;
    listenerToken: string;
    signalType: 'answer' | 'ice';
    sdp?: string;
    candidate?: unknown;
  }): boolean {
    if (!this.host) return false;
    const listener = this.listeners.get(params.listenerId);
    if (!listener || !safeTimingEqual(listener.token, params.listenerToken)) return false;

    if (params.signalType === 'answer' && params.sdp) {
      this.sendToHost('listener-answer', {
        listenerId: listener.id,
        sdp: params.sdp,
      });
      return true;
    }

    if (params.signalType === 'ice' && params.candidate) {
      if (listener.iceReceivedCount >= 100) return false;
      listener.iceReceivedCount += 1;
      this.sendToHost('listener-ice', {
        listenerId: listener.id,
        candidate: params.candidate,
      });
      return true;
    }

    return false;
  }

  private stopSessionInternal() {
    this.broadcastToListeners('voice-ended', { reason: 'HOST_STOPPED' });
    for (const listener of this.listeners.values()) {
      if (listener.res) {
        try {
          listener.res.end();
        } catch {
          // Ignora stream já fechado
        }
      }
    }
    this.listeners.clear();

    if (this.host?.res) {
      try {
        this.host.res.end();
      } catch {
        // Ignora stream já fechado
      }
    }
    this.host = null;
  }

  private writeSse(res: Response, event: string, payload: unknown) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // Stream fechado pelo cliente
    }
  }

  private sendToHost(event: string, payload: unknown) {
    if (!this.host) return;
    if (this.host.res) {
      this.writeSse(this.host.res, event, payload);
    } else if (this.host.pendingEvents.length < 120) {
      this.host.pendingEvents.push({ event, payload });
    }
  }

  private sendToListener(listener: ListenerEntry, event: string, payload: unknown) {
    if (listener.res) {
      this.writeSse(listener.res, event, payload);
    } else if (listener.pendingEvents.length < 120) {
      listener.pendingEvents.push({ event, payload });
    }
  }

  private broadcastToListeners(event: string, payload: unknown) {
    for (const listener of this.listeners.values()) {
      if (listener.res) {
        this.writeSse(listener.res, event, payload);
      }
    }
  }

  private notifyStateChanged() {
    if (this.stateChangeCallback) {
      try {
        this.stateChangeCallback();
      } catch {
        // Silencioso
      }
    }
  }
}

export const liveVoiceSignaling = new LiveVoiceSignalingService();
