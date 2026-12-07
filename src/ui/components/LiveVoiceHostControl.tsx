import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Users,
  Volume2,
  Square,
  AlertCircle,
} from 'lucide-react';
import { formatSecondsToMMSS } from '../../shared/domain/liveStoryboard.ts';
import { LiveVoiceIceServer, LiveVoicePublicState } from '../../shared/domain/liveVoice.ts';

interface LiveVoiceHostControlProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  hostDisplayName: string;
  monitorSeconds: number;
  monitorPlaying: boolean;
  serverVoiceState?: LiveVoicePublicState;
  showNotification: (msg: string, type?: 'success' | 'error') => void;
  onBroadcastStateChange?: (state: {
    active: boolean;
    isMuted: boolean;
    connectedListeners: number;
  }) => void;
}

const CAP_OPTIONS = [5, 10, 20, 30];

export const LiveVoiceHostControl: React.FC<LiveVoiceHostControlProps> = ({
  authFetch,
  hostDisplayName,
  monitorSeconds,
  monitorPlaying,
  serverVoiceState,
  showNotification,
  onBroadcastStateChange,
}) => {
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [maxListeners, setMaxListeners] = useState<number>(
    serverVoiceState?.maxListeners || 10
  );
  const [connectedCount, setConnectedCount] = useState<number>(
    serverVoiceState?.connectedListeners || 0
  );
  const [micLevel, setMicLevel] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hostIdRef = useRef<string | null>(null);
  const iceServersRef = useRef<LiveVoiceIceServer[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hostEventSourceRef = useRef<EventSource | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSpeakingSentRef = useRef<boolean>(false);
  const lastSpeakingChangeMsRef = useRef<number>(0);
  const monitorSecondsRef = useRef<number>(monitorSeconds);
  const monitorPlayingRef = useRef<boolean>(monitorPlaying);

  useEffect(() => {
    monitorSecondsRef.current = monitorSeconds;
  }, [monitorSeconds]);

  useEffect(() => {
    monitorPlayingRef.current = monitorPlaying;
  }, [monitorPlaying]);

  useEffect(() => {
    if (serverVoiceState && !isBroadcasting) {
      setConnectedCount(serverVoiceState.connectedListeners);
    }
  }, [serverVoiceState, isBroadcasting]);

  useEffect(() => {
    onBroadcastStateChange?.({
      active: isBroadcasting,
      isMuted,
      connectedListeners: connectedCount,
    });
  }, [isBroadcasting, isMuted, connectedCount, onBroadcastStateChange]);

  const closePeer = useCallback((listenerId: string) => {
    const pc = peersRef.current.get(listenerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignora erro ao fechar conexão já encerrada
      }
      peersRef.current.delete(listenerId);
    }
    pendingIceRef.current.delete(listenerId);
    setConnectedCount(peersRef.current.size);
  }, []);

  const syncHostState = useCallback(
    async (patch: {
      isMuted?: boolean;
      isSpeaking?: boolean;
      maxListeners?: number;
      anchorVideoSeconds?: number;
      isVideoPlaying?: boolean;
    }) => {
      const hostId = hostIdRef.current;
      if (!hostId) return;
      try {
        await authFetch('/api/v1/admin/live/voice/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostId, ...patch }),
        });
      } catch {
        // Silencioso
      }
    },
    [authFetch]
  );

  const cleanupBroadcast = useCallback(
    async (notifyServer = true) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }

      if (hostEventSourceRef.current) {
        hostEventSourceRef.current.close();
        hostEventSourceRef.current = null;
      }

      for (const listenerId of Array.from(peersRef.current.keys())) {
        closePeer(listenerId);
      }

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          track.stop();
        }
        localStreamRef.current = null;
      }

      const activeHostId = hostIdRef.current;
      hostIdRef.current = null;
      setIsBroadcasting(false);
      setIsMuted(false);
      setMicLevel(0);
      setConnectedCount(0);

      if (notifyServer && activeHostId) {
        try {
          await authFetch('/api/v1/admin/live/voice/stop', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hostId: activeHostId }),
          });
        } catch {
          // Silencioso
        }
      }
    },
    [authFetch, closePeer]
  );

  useEffect(() => {
    return () => {
      cleanupBroadcast(true);
    };
  }, [cleanupBroadcast]);

  // Atualiza âncora do relógio automaticamente quando o apresentador dá play/pause no Monitor
  useEffect(() => {
    if (!isBroadcasting) return;
    syncHostState({
      anchorVideoSeconds: monitorSecondsRef.current,
      isVideoPlaying: monitorPlaying,
    });
  }, [isBroadcasting, monitorPlaying, syncHostState]);

  const createOfferForListener = useCallback(
    async (listenerId: string) => {
      const hostId = hostIdRef.current;
      const stream = localStreamRef.current;
      if (!hostId || !stream) return;

      closePeer(listenerId);

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current as RTCIceServer[],
      });
      peersRef.current.set(listenerId, pc);
      setConnectedCount(peersRef.current.size);

      // Somente envio (unilateral: apresentador fala, cliente apenas escuta)
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        if (typeof pc.addTransceiver === 'function') {
          pc.addTransceiver(audioTrack, {
            direction: 'sendonly',
            streams: [stream],
          });
        } else {
          pc.addTrack(audioTrack, stream);
        }
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate || !hostIdRef.current) return;
        authFetch('/api/v1/admin/live/voice/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hostId: hostIdRef.current,
            targetListenerId: listenerId,
            signalType: 'ice',
            candidate: event.candidate.toJSON(),
          }),
        }).catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          closePeer(listenerId);
        }
      };

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        await pc.setLocalDescription(offer);

        await authFetch('/api/v1/admin/live/voice/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hostId,
            targetListenerId: listenerId,
            signalType: 'offer',
            sdp: offer.sdp,
          }),
        });
      } catch {
        closePeer(listenerId);
      }
    },
    [authFetch, closePeer]
  );

  const startVoiceMeter = useCallback(
    (stream: MediaStream) => {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!localStreamRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / data.length);
          const level = Math.min(100, Math.round(rms * 260));
          const trackEnabled = localStreamRef.current.getAudioTracks()[0]?.enabled ?? false;
          const displayLevel = trackEnabled ? level : 0;
          setMicLevel(displayLevel);

          const speakingNow = trackEnabled && displayLevel >= 12;
          const now = Date.now();
          if (
            speakingNow !== lastSpeakingSentRef.current &&
            now - lastSpeakingChangeMsRef.current > 450
          ) {
            lastSpeakingSentRef.current = speakingNow;
            lastSpeakingChangeMsRef.current = now;
            syncHostState({ isSpeaking: speakingNow });
          }

          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Medidor visual opcional caso AudioContext não esteja disponível
      }
    },
    [syncHostState]
  );

  const handleStartBroadcast = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Seu navegador não permite acesso ao microfone neste contexto (exige HTTPS).');
      return;
    }

    setIsStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      const res = await authFetch('/api/v1/admin/live/voice/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostDisplayName,
          maxListeners,
          anchorVideoSeconds: monitorSecondsRef.current,
          isVideoPlaying: monitorPlayingRef.current,
        }),
      });
      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error(json.error?.message || 'Não foi possível iniciar a narração.');
      }

      const { hostId, streamTicket, iceServers } = json.data;
      hostIdRef.current = hostId;
      iceServersRef.current = iceServers || [];

      const es = new EventSource(
        `/api/v1/admin/live/voice/host-stream?hostId=${encodeURIComponent(hostId)}&ticket=${encodeURIComponent(streamTicket)}`
      );
      hostEventSourceRef.current = es;

      es.addEventListener('listener-joined', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.listenerId) {
            createOfferForListener(payload.listenerId);
          }
        } catch {
          // Ignora payload malformado
        }
      });

      es.addEventListener('listener-answer', async (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const pc = peersRef.current.get(payload.listenerId);
          if (!pc || !payload.sdp) return;
          await pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'answer', sdp: payload.sdp })
          );
          const buffered = pendingIceRef.current.get(payload.listenerId) || [];
          pendingIceRef.current.delete(payload.listenerId);
          for (const cand of buffered) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        } catch {
          // Ignora erro de sinalização obsoleta
        }
      });

      es.addEventListener('listener-ice', async (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const pc = peersRef.current.get(payload.listenerId);
          if (!pc || !payload.candidate) return;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(payload.listenerId) || [];
            list.push(payload.candidate);
            pendingIceRef.current.set(payload.listenerId, list);
          }
        } catch {
          // Silencioso
        }
      });

      es.addEventListener('listener-left', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.listenerId) {
            closePeer(payload.listenerId);
          }
        } catch {
          // Silencioso
        }
      });

      es.addEventListener('voice-error', () => {
        cleanupBroadcast(false);
        setErrorMsg('Conexão de sinalização encerrada. Abra o microfone novamente.');
      });

      setIsBroadcasting(true);
      setIsMuted(false);
      startVoiceMeter(stream);
      showNotification(
        `Narração ao vivo iniciada (limite: ${maxListeners} ouvintes P2P, somente áudio)!`
      );
    } catch (err: unknown) {
      await cleanupBroadcast(false);
      const message =
        err instanceof Error
          ? err.message
          : 'Permissão do microfone negada ou dispositivo indisponível.';
      setErrorMsg(message);
      showNotification(message, 'error');
    } finally {
      setIsStarting(false);
    }
  };

  const handleToggleMute = async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setIsMuted(nextMuted);
    if (nextMuted) setMicLevel(0);
    await syncHostState({ isMuted: nextMuted, isSpeaking: false });
  };

  const handleChangeCap = async (nextCap: number) => {
    setMaxListeners(nextCap);
    if (isBroadcasting) {
      await syncHostState({ maxListeners: nextCap });
      showNotification(`Limite experimental ajustado para ${nextCap} ouvintes simultâneos.`);
    }
  };

  const handleSyncVideoClock = async () => {
    if (!isBroadcasting) return;
    await syncHostState({
      anchorVideoSeconds: monitorSecondsRef.current,
      isVideoPlaying: monitorPlayingRef.current,
    });
    showNotification(
      `Relógio dos clientes sincronizado para ${formatSecondsToMMSS(monitorSecondsRef.current)}!`
    );
  };

  return (
    <div className="bg-zinc-950 border border-zinc-800 rounded-xs p-4 text-white space-y-3 shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isBroadcasting
                ? isMuted
                  ? 'bg-amber-400'
                  : 'bg-emerald-400 animate-ping'
                : 'bg-zinc-500'
            }`}
          />
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-rose-400" />
              Narração ao Vivo por Voz (WebRTC P2P • Unilateral)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Fale por cima do vídeo do YouTube enquanto a música abaixa automaticamente para os clientes. Clientes apenas escutam.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono">
          <span className="px-2 py-1 bg-zinc-900 border border-zinc-700 rounded-xs text-zinc-200 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Ouvintes: <strong>{connectedCount}</strong>/{maxListeners}
            </span>
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 bg-red-950/70 border border-red-700/70 rounded-xs text-[11px] text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!isBroadcasting ? (
            <button
              type="button"
              disabled={isStarting}
              onClick={handleStartBroadcast}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>{isStarting ? 'Abrindo Microfone...' : 'Abrir Microfone Ao Vivo'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleToggleMute}
                className={`px-3.5 py-2 text-xs font-black uppercase rounded-xs flex items-center gap-1.5 cursor-pointer ${
                  isMuted
                    ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700'
                }`}
              >
                {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                <span>{isMuted ? 'Microfone Mutado' : 'Mutar Voz'}</span>
              </button>

              <button
                type="button"
                onClick={handleSyncVideoClock}
                className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer"
                title="Envia o segundo atual do Monitor para sincronizar o vídeo dos clientes"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sincronizar Vídeo ({formatSecondsToMMSS(monitorSeconds)})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  cleanupBroadcast(true);
                  showNotification('Narração ao vivo encerrada.');
                }}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase rounded-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-white" />
                <span>Encerrar Voz</span>
              </button>
            </>
          )}
        </div>

        {/* Seletor de limite progressivo de ouvintes P2P */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
            Limite P2P:
          </span>
          {CAP_OPTIONS.map((cap) => (
            <button
              key={cap}
              type="button"
              onClick={() => handleChangeCap(cap)}
              className={`px-2 py-1 text-[11px] font-mono font-bold rounded-xs border cursor-pointer transition-colors ${
                maxListeners === cap
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-white'
              }`}
            >
              {cap}
            </button>
          ))}
        </div>
      </div>

      {isBroadcasting && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xs px-3 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <div className="flex-1 h-2 bg-zinc-800 rounded-xs overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  isMuted ? 'bg-amber-500/40' : micLevel > 65 ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${micLevel}%` }}
              />
            </div>
            <span className="text-[10px] font-mono text-zinc-400 w-14 text-right">
              {isMuted ? 'MUDO' : micLevel >= 12 ? 'NO AR' : 'AGUARD.'}
            </span>
          </div>
          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
            <Radio className="w-3 h-3 text-emerald-400" />
            Relógio âncora: <strong className="font-mono text-amber-300">{formatSecondsToMMSS(monitorSeconds)}</strong>
          </span>
        </div>
      )}

      {!serverVoiceState?.turnConfigured && (
        <p className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/80">
          TURN não configurado; conexões P2P serão utilizadas quando possível.
        </p>
      )}
    </div>
  );
};
