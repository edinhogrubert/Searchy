import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Headphones,
  Volume2,
  VolumeX,
  RefreshCw,
  Radio,
  AlertCircle,
  Mic,
} from 'lucide-react';
import { formatSecondsToMMSS } from '../../shared/domain/liveStoryboard.ts';
import {
  LiveVoiceIceServer,
  LiveVoicePublicState,
  computeExpectedVideoSeconds,
} from '../../shared/domain/liveVoice.ts';

interface LiveVoiceListenerBarProps {
  voiceNarration?: LiveVoicePublicState;
  viewerName?: string;
  currentVideoSeconds: number;
  onSyncVideoSeconds: (targetSeconds: number, shouldPlay: boolean) => void;
  onAutoDuckChange: (duckActive: boolean) => void;
}

export const LiveVoiceListenerBar: React.FC<LiveVoiceListenerBarProps> = ({
  voiceNarration,
  viewerName,
  currentVideoSeconds,
  onSyncVideoSeconds,
  onAutoDuckChange,
}) => {
  const [status, setStatus] = useState<'IDLE' | 'CONNECTING' | 'CONNECTED' | 'FULL' | 'ERROR'>('IDLE');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [voiceVolume, setVoiceVolume] = useState<number>(100);
  const [autoDuckEnabled, setAutoDuckEnabled] = useState<boolean>(true);
  const [liveState, setLiveState] = useState<LiveVoicePublicState | undefined>(voiceNarration);

  const audioRef = useRef<HTMLAudioElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const listenerAuthRef = useRef<{ listenerId: string; listenerToken: string } | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const clockOffsetMsRef = useRef<number>(0);
  const lastAppliedAnchorRef = useRef<number>(0);
  const currentVideoSecondsRef = useRef<number>(currentVideoSeconds);

  useEffect(() => {
    currentVideoSecondsRef.current = currentVideoSeconds;
  }, [currentVideoSeconds]);

  useEffect(() => {
    if (voiceNarration) {
      setLiveState(voiceNarration);
      if (voiceNarration.sessionClock?.serverNowMs) {
        clockOffsetMsRef.current = Date.now() - voiceNarration.sessionClock.serverNowMs;
      }
    }
  }, [voiceNarration]);

  const applyClockSyncIfNeeded = useCallback(
    (state: LiveVoicePublicState, force = false) => {
      const clock = state.sessionClock;
      if (!clock) return;
      if (!force && clock.anchorTimestampMs === lastAppliedAnchorRef.current) return;

      const expectedSec = computeExpectedVideoSeconds(clock, clockOffsetMsRef.current);
      const drift = Math.abs(currentVideoSecondsRef.current - expectedSec);
      lastAppliedAnchorRef.current = clock.anchorTimestampMs;

      if (force || drift >= 3) {
        onSyncVideoSeconds(expectedSec, clock.isVideoPlaying);
      }
    },
    [onSyncVideoSeconds]
  );

  const disconnect = useCallback(
    async (notifyServer = true, nextStatus: 'IDLE' | 'FULL' | 'ERROR' = 'IDLE') => {
      onAutoDuckChange(false);

      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }

      if (pcRef.current) {
        try {
          pcRef.current.ontrack = null;
          pcRef.current.onicecandidate = null;
          pcRef.current.onconnectionstatechange = null;
          pcRef.current.close();
        } catch {
          // Ignora conexão já fechada
        }
        pcRef.current = null;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.srcObject = null;
      }

      pendingIceRef.current = [];

      const auth = listenerAuthRef.current;
      listenerAuthRef.current = null;
      setStatus(nextStatus);

      if (notifyServer && auth) {
        fetch('/api/v1/live/voice/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(auth),
        }).catch(() => {});
      }
    },
    [onAutoDuckChange]
  );

  useEffect(() => {
    return () => {
      disconnect(true, 'IDLE');
    };
  }, [disconnect]);

  // Se o apresentador encerrar a narração, desconecta automaticamente e devolve o volume da música
  useEffect(() => {
    if (liveState && !liveState.active && (status === 'CONNECTED' || status === 'CONNECTING')) {
      disconnect(false, 'IDLE');
    }
  }, [liveState, status, disconnect]);

  // Auto-ducking 100% no navegador do cliente: abaixa o volume do YouTube enquanto o host está no ar e não mutado
  useEffect(() => {
    const shouldDuck =
      status === 'CONNECTED' &&
      autoDuckEnabled &&
      Boolean(liveState?.active) &&
      !liveState?.isMuted;
    onAutoDuckChange(shouldDuck);
  }, [status, autoDuckEnabled, liveState?.active, liveState?.isMuted, onAutoDuckChange]);

  // Atualiza volume do elemento <audio> da voz do apresentador
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.min(1, Math.max(0, voiceVolume / 100));
    }
  }, [voiceVolume]);

  // Quando o host atualiza o relógio da sessão enquanto o cliente está ouvindo, ajusta o vídeo se o atraso > 3s
  useEffect(() => {
    if (status === 'CONNECTED' && liveState?.active) {
      applyClockSyncIfNeeded(liveState, false);
    }
  }, [status, liveState, applyClockSyncIfNeeded]);

  const handleJoinAudio = async () => {
    setStatusNotice(null);
    setStatus('CONNECTING');

    // Gesto explícito do usuário: destrava o elemento <audio> para iOS/Android antes da chegada do stream
    if (audioRef.current) {
      audioRef.current.muted = false;
      audioRef.current.volume = Math.min(1, Math.max(0, voiceVolume / 100));
    }

    try {
      const res = await fetch('/api/v1/live/voice/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: viewerName || 'Espectador' }),
      });
      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error('Falha ao conectar na sala de narração.');
      }

      const data = json.data;
      if (!data.ok) {
        if (data.reason === 'ROOM_FULL') {
          setStatus('FULL');
          setStatusNotice(
            `Sala de voz experimental atingiu o limite (${data.state?.maxListeners || 10} ouvintes). Você continua assistindo ao vídeo e comprando normalmente.`
          );
          return;
        }
        setStatus('IDLE');
        setStatusNotice('A apresentadora não está narrando no momento.');
        return;
      }

      const { listenerId, listenerToken, iceServers, state } = data as {
        listenerId: string;
        listenerToken: string;
        iceServers: LiveVoiceIceServer[];
        state: LiveVoicePublicState;
      };

      listenerAuthRef.current = { listenerId, listenerToken };
      setLiveState(state);
      if (state.sessionClock?.serverNowMs) {
        clockOffsetMsRef.current = Date.now() - state.sessionClock.serverNowMs;
      }

      // Cria RTCPeerConnection SOMENTE RECEPÇÃO (nunca solicita microfone do cliente!)
      const pc = new RTCPeerConnection({
        iceServers: (iceServers || []) as RTCIceServer[],
      });
      pcRef.current = pc;

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        if (audioRef.current) {
          audioRef.current.srcObject = stream;
          audioRef.current.play().catch(() => {
            setStatusNotice('Toque novamente em "Ouvir Apresentadora" para liberar o áudio.');
          });
        }
        setStatus('CONNECTED');
        applyClockSyncIfNeeded(state, true);
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || !listenerAuthRef.current) return;
        fetch('/api/v1/live/voice/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            listenerId: listenerAuthRef.current.listenerId,
            listenerToken: listenerAuthRef.current.listenerToken,
            signalType: 'ice',
            candidate: event.candidate.toJSON(),
          }),
        }).catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStatus('CONNECTED');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          disconnect(true, 'ERROR');
          setStatusNotice('Conexão de áudio interrompida. Toque para reconectar.');
        }
      };

      const es = new EventSource(
        `/api/v1/live/voice/listener-stream?listenerId=${encodeURIComponent(listenerId)}&token=${encodeURIComponent(listenerToken)}`
      );
      esRef.current = es;

      es.addEventListener('host-offer', async (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (!payload.sdp || !pcRef.current || !listenerAuthRef.current) return;

          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription({ type: 'offer', sdp: payload.sdp })
          );

          const buffered = pendingIceRef.current;
          pendingIceRef.current = [];
          for (const cand of buffered) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }

          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);

          await fetch('/api/v1/live/voice/signal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              listenerId: listenerAuthRef.current.listenerId,
              listenerToken: listenerAuthRef.current.listenerToken,
              signalType: 'answer',
              sdp: answer.sdp,
            }),
          });
        } catch {
          disconnect(true, 'ERROR');
          setStatusNotice('Não foi possível negociar o áudio agora. Tente novamente.');
        }
      });

      es.addEventListener('host-ice', async (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (!payload.candidate || !pcRef.current) return;
          if (pcRef.current.remoteDescription && pcRef.current.remoteDescription.type) {
            await pcRef.current
              .addIceCandidate(new RTCIceCandidate(payload.candidate))
              .catch(() => {});
          } else {
            pendingIceRef.current.push(payload.candidate);
          }
        } catch {
          // Silencioso
        }
      });

      es.addEventListener('voice-state', (ev: MessageEvent) => {
        try {
          const nextState: LiveVoicePublicState = JSON.parse(ev.data);
          if (nextState.sessionClock?.serverNowMs) {
            clockOffsetMsRef.current = Date.now() - nextState.sessionClock.serverNowMs;
          }
          setLiveState(nextState);
        } catch {
          // Silencioso
        }
      });

      es.addEventListener('voice-ended', () => {
        disconnect(false, 'IDLE');
      });
    } catch {
      await disconnect(false, 'ERROR');
      setStatusNotice('Erro ao conectar ao áudio ao vivo. Tente novamente.');
    }
  };

  if (!liveState?.active && status === 'IDLE') {
    return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
  }

  const expectedVideoSec = liveState?.sessionClock
    ? computeExpectedVideoSeconds(liveState.sessionClock, clockOffsetMsRef.current)
    : 0;

  return (
    <div className="bg-gradient-to-r from-emerald-950/90 via-zinc-900 to-zinc-900 border border-emerald-500/40 rounded-xs px-3 py-2.5 text-white space-y-2 shadow-lg">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              liveState?.isMuted
                ? 'bg-amber-400'
                : 'bg-emerald-400 animate-ping'
            }`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                {liveState?.hostName || 'Apresentadora'} está narrando ao vivo
              </span>
              {liveState?.isMuted && (
                <span className="px-1.5 py-0.2 bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-bold uppercase rounded-xs">
                  Pausa no mic
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-300">
              {status === 'CONNECTED'
                ? autoDuckEnabled && !liveState?.isMuted
                  ? 'Ouvindo ao vivo · música do vídeo reduzida automaticamente.'
                  : 'Ouvindo narração ao vivo (somente escuta).'
                : 'Toque ao lado para ouvir a narração ao vivo em cima do vídeo (seu microfone nunca é usado).'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {status !== 'CONNECTED' ? (
            <button
              type="button"
              disabled={status === 'CONNECTING'}
              onClick={handleJoinAudio}
              className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black uppercase tracking-wider rounded-xs flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-60"
            >
              <Headphones className="w-4 h-4" />
              <span>
                {status === 'CONNECTING' ? 'Conectando voz...' : 'Ouvir Apresentadora'}
              </span>
            </button>
          ) : (
            <>
              <div className="flex items-center gap-1.5 bg-zinc-950/70 border border-zinc-700 px-2 py-1 rounded-xs">
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="w-16 accent-emerald-400 cursor-pointer h-1"
                  title={`Volume da apresentadora: ${voiceVolume}%`}
                />
              </div>

              <button
                type="button"
                onClick={() => setAutoDuckEnabled((v) => !v)}
                className={`px-2 py-1.5 rounded-xs border text-[10px] font-bold cursor-pointer transition-colors ${
                  autoDuckEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-400'
                }`}
                title="Reduzir o volume da música do YouTube enquanto a apresentadora fala"
              >
                {autoDuckEnabled ? 'Música Baixa: ON' : 'Música Baixa: OFF'}
              </button>

              <button
                type="button"
                onClick={() => liveState && applyClockSyncIfNeeded(liveState, true)}
                className="px-2 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-amber-300 text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                title="Alinhar o vídeo com o segundo exato que a apresentadora está vendo"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sincronizar ({formatSecondsToMMSS(expectedVideoSec)})</span>
              </button>

              <button
                type="button"
                onClick={() => disconnect(true, 'IDLE')}
                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-rose-600 text-zinc-200 hover:text-white border border-zinc-700 text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Sair da Voz</span>
              </button>
            </>
          )}
        </div>
      </div>

      {statusNotice && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-200 bg-amber-950/50 border border-amber-500/30 px-2.5 py-1.5 rounded-xs">
          <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {status === 'CONNECTED' && (
        <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1 border-t border-white/10">
          <span className="flex items-center gap-1">
            <Radio className="w-3 h-3 text-emerald-400" />
            Áudio ao vivo conectado (WebRTC P2P • somente escuta)
          </span>
          <span className="font-mono">
            {liveState?.connectedListeners ?? 1}/{liveState?.maxListeners ?? 10} ouvindo
          </span>
        </div>
      )}
    </div>
  );
};
