export interface LiveVoiceIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface LiveVoiceSessionClock {
  anchorVideoSeconds: number;
  anchorTimestampMs: number;
  isVideoPlaying: boolean;
  serverNowMs: number;
}

export interface LiveVoicePublicState {
  active: boolean;
  hostName: string | null;
  isMuted: boolean;
  isSpeaking: boolean;
  connectedListeners: number;
  maxListeners: number;
  turnConfigured: boolean;
  startedAt: string | null;
  sessionClock: LiveVoiceSessionClock;
}

/**
 * Calcula o segundo esperado do vídeo do YouTube com base na âncora oficial
 * enviada pelo servidor, compensando eventual diferença entre o relógio do
 * cliente e o relógio do servidor.
 */
export function computeExpectedVideoSeconds(
  clock: LiveVoiceSessionClock,
  clientClockOffsetMs = 0,
  nowMs = Date.now()
): number {
  const base = Math.max(0, Math.floor(clock.anchorVideoSeconds || 0));
  if (!clock.isVideoPlaying || !clock.anchorTimestampMs) {
    return base;
  }
  const estimatedServerNow = nowMs - clientClockOffsetMs;
  const elapsedSec = Math.max(0, (estimatedServerNow - clock.anchorTimestampMs) / 1000);
  return Math.max(0, Math.floor(base + elapsedSec));
}
