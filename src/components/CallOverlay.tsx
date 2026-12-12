import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, doc, onSnapshot, query } from 'firebase/firestore';
import { motion } from 'motion/react';
import {
  Activity,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import {
  formatCallingError,
  getCallDiagnostics,
  recordCallDiagnostic,
} from '../lib/callingErrors';
import { db } from '../lib/firebase';
import { acquireCallMediaStream } from '../lib/permissions';
import {
  attachAndPlayMediaElement,
  attachRemoteTrackToStream,
  formatCallDuration,
  IceCandidateBuffer,
  isRingingCallFresh,
  mapRtcStateToUiCallState,
  RECONNECT_GRACE_MS,
  RING_TIMEOUT_MS,
  RTC_CONFIG,
  UiCallState,
} from '../lib/webrtcCall';
import {
  acceptCallSession,
  addIceCandidateDoc,
  cleanupCallCandidates,
  createCallSession,
  createNotification,
  updateCallStatus,
} from '../services/pulseService';
import { CallCandidate, CallSession, UserProfile } from '../types/pulse';
import { Avatar } from './Avatar';

export interface OutgoingCallRequest {
  peer: UserProfile;
  callType: 'voice' | 'video';
  conversationId: string;
  preacquiredStream?: MediaStream;
}

interface CallOverlayProps {
  outgoingRequest: OutgoingCallRequest | null;
  onClearOutgoing: () => void;
  onCallActiveChange?: (active: boolean) => void;
}

export function CallOverlay({
  outgoingRequest,
  onClearOutgoing,
  onCallActiveChange,
}: CallOverlayProps) {
  const { profile, calls } = useAuth();
  const {
    capabilities,
    preferredAudioId,
    preferredVideoId,
    acquireCamera,
    refreshPermissions,
  } = usePermissions();

  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [callState, setCallState] = useState<UiCallState>('idle');
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [fullscreen, setFullscreen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [callHint, setCallHint] = useState<string | null>(null);
  const [canFallbackAudio, setCanFallbackAudio] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [rtcTelemetry, setRtcTelemetry] = useState<{
    connectionState: string;
    iceConnectionState: string;
    signalingState: string;
  }>({
    connectionState: 'new',
    iceConnectionState: 'new',
    signalingState: 'stable',
  });

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const iceBufferRef = useRef<IceCandidateBuffer>(new IceCandidateBuffer());
  const pendingLocalCandidatesRef = useRef<RTCIceCandidate[]>([]);
  const handledCallIdsRef = useRef<Set<string>>(new Set());
  const callIdRef = useRef<string | null>(null);
  const callStateRef = useRef<UiCallState>('idle');
  const activeCallRef = useRef<CallSession | null>(null);
  const connectedAtRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    callStateRef.current = callState;
    onCallActiveChange?.(callState !== 'idle');
  }, [callState, onCallActiveChange]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const clearCallTimers = useCallback(() => {
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (reconnectTimeoutRef.current !== null) {
      window.clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  const syncMediaElements = useCallback(async (isVideoCall?: boolean) => {
    const isVideo =
      typeof isVideoCall === 'boolean'
        ? isVideoCall
        : activeCallRef.current?.callType === 'video';

    if (localVideoRef.current) {
      await attachAndPlayMediaElement(localVideoRef.current, localStreamRef.current, {
        muted: true,
      });
    }

    if (isVideo && remoteVideoRef.current && remoteStreamRef.current) {
      // Video element handles both remote video and audio on video calls
      const res = await attachAndPlayMediaElement(
        remoteVideoRef.current,
        remoteStreamRef.current,
        { muted: false }
      );
      if (res.autoplayBlocked) setAutoplayBlocked(true);
    }

    if (!isVideo && remoteAudioRef.current && remoteStreamRef.current) {
      const res = await attachAndPlayMediaElement(
        remoteAudioRef.current,
        remoteStreamRef.current,
        { muted: false }
      );
      if (res.autoplayBlocked) setAutoplayBlocked(true);
    }
  }, []);

  const cleanupMediaAndPc = useCallback(
    (options?: { keepError?: boolean; nextState?: UiCallState; cleanCallId?: string }) => {
      clearCallTimers();

      if (document.fullscreenElement && overlayRef.current && document.fullscreenElement === overlayRef.current) {
        void document.exitFullscreen().catch(() => {});
      }

      if (pcRef.current) {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onsignalingstatechange = null;
        try {
          pcRef.current.close();
        } catch {
          // Ignore already closed
        }
        pcRef.current = null;
      }

      stopMediaStream(localStreamRef.current);
      localStreamRef.current = null;
      stopMediaStream(remoteStreamRef.current);
      remoteStreamRef.current = null;

      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

      iceBufferRef.current.reset();
      pendingLocalCandidatesRef.current = [];
      const finishedCallId = options?.cleanCallId || callIdRef.current;
      if (finishedCallId) {
        handledCallIdsRef.current.add(finishedCallId);
        void cleanupCallCandidates(finishedCallId);
      }

      callIdRef.current = null;
      connectedAtRef.current = null;
      setActiveCallId(null);
      setElapsedSec(0);
      setMuted(false);
      setSpeakerMuted(false);
      setCamOff(false);
      setFullscreen(false);
      setAutoplayBlocked(false);
      setRtcTelemetry({
        connectionState: 'closed',
        iceConnectionState: 'closed',
        signalingState: 'closed',
      });

      if (!options?.keepError) {
        setCallError(null);
        setCallHint(null);
        setCanFallbackAudio(false);
      }

      if (options?.nextState && options.nextState !== 'idle') {
        setCallState(options.nextState);
      } else {
        setActiveCall(null);
        setCallState('idle');
      }
    },
    [clearCallTimers]
  );

  useEffect(() => {
    return () => {
      cleanupMediaAndPc();
    };
  }, [cleanupMediaAndPc]);

  useEffect(() => {
    void syncMediaElements(activeCall?.callType === 'video');
  }, [syncMediaElements, callState, activeCall?.callType]);

  // Call duration timer (starts strictly when WebRTC reaches 'connected')
  useEffect(() => {
    if (callState !== 'connected') return;
    if (!connectedAtRef.current) connectedAtRef.current = Date.now();
    const id = window.setInterval(() => {
      if (connectedAtRef.current) {
        setElapsedSec(Math.floor((Date.now() - connectedAtRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  // Graceful cleanup on page unload while a call is active
  useEffect(() => {
    if (!activeCallId || !profile) return;
    const handlePageHide = () => {
      const current = activeCallRef.current;
      if (current) {
        const status =
          current.callerId === profile.uid && current.status === 'ringing'
            ? 'missed'
            : 'ended';
        void updateCallStatus(current.id, status, elapsedSec).catch(() => {});
      }
      stopMediaStream(localStreamRef.current);
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore close failure
        }
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [activeCallId, elapsedSec, profile]);

  const setupPeerConnection = useCallback(
    (uid: string, initialCallId: string | null) => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore
        }
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      pcRef.current = pc;

      const updateTelemetry = () => {
        setRtcTelemetry({
          connectionState: pc.connectionState || 'unknown',
          iceConnectionState: pc.iceConnectionState || 'unknown',
          signalingState: pc.signalingState || 'unknown',
        });
      };
      updateTelemetry();

      pc.ontrack = (ev) => {
        const added = attachRemoteTrackToStream(remoteStream, ev);
        if (added) {
          recordCallDiagnostic({
            stage: 'webrtc',
            code: 'REMOTE_TRACK_RECEIVED',
            message: `Attached remote ${ev.track?.kind || 'media'} track.`,
            callType: activeCallRef.current?.callType,
          });
          void syncMediaElements(activeCallRef.current?.callType === 'video');
        }
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const targetId = callIdRef.current || initialCallId;
        const json = JSON.stringify(ev.candidate.toJSON());
        if (targetId) {
          void addIceCandidateDoc(targetId, uid, json).catch(() => {});
        } else {
          pendingLocalCandidatesRef.current.push(ev.candidate);
        }
      };

      const handleStateTransition = () => {
        updateTelemetry();
        const mapped = mapRtcStateToUiCallState({
          connectionState: pc.connectionState,
          iceConnectionState: pc.iceConnectionState,
          currentState: callStateRef.current,
        });

        if (mapped === 'connected') {
          if (reconnectTimeoutRef.current !== null) {
            window.clearTimeout(reconnectTimeoutRef.current);
            reconnectTimeoutRef.current = null;
          }
          clearCallTimers();
          if (callStateRef.current !== 'connected') {
            recordCallDiagnostic({
              stage: 'webrtc',
              code: 'CALL_CONNECTED',
              message: 'WebRTC media path connected.',
              iceConnectionState: pc.iceConnectionState,
              connectionState: pc.connectionState,
              signalingState: pc.signalingState,
            });
          }
          setCallState('connected');
          void syncMediaElements(activeCallRef.current?.callType === 'video');
          return;
        }

        if (mapped === 'reconnecting') {
          setCallState('reconnecting');
          if (reconnectTimeoutRef.current === null) {
            reconnectTimeoutRef.current = window.setTimeout(() => {
              if (callStateRef.current === 'reconnecting') {
                recordCallDiagnostic({
                  stage: 'webrtc',
                  code: 'ICE_RECONNECT_TIMEOUT',
                  message: 'Peer connection failed to recover after transient disconnect.',
                  iceConnectionState: pc.iceConnectionState,
                  connectionState: pc.connectionState,
                });
                setCallError('Connection lost and could not reconnect.');
                setCallHint('Check your mobile or Wi-Fi connection and try calling again.');
                setCallState('failed');
              }
            }, RECONNECT_GRACE_MS);
          }
          return;
        }

        if (mapped === 'failed') {
          clearCallTimers();
          recordCallDiagnostic({
            stage: 'webrtc',
            code: 'ICE_CONNECTION_FAILED',
            message: 'WebRTC peer connection failed (firewall or symmetric NAT without TURN).',
            iceConnectionState: pc.iceConnectionState,
            connectionState: pc.connectionState,
            signalingState: pc.signalingState,
          });
          setCallError(
            'Peer-to-peer connection failed. Strict firewalls or symmetric mobile NATs can block direct WebRTC without a TURN relay.'
          );
          setCallHint('Try switching between Wi-Fi and mobile data or restarting the call.');
          setCallState('failed');
        }
      };

      pc.onconnectionstatechange = handleStateTransition;
      pc.oniceconnectionstatechange = handleStateTransition;
      pc.onsignalingstatechange = updateTelemetry;

      return pc;
    },
    [clearCallTimers, syncMediaElements]
  );

  // Detect fresh incoming ringing calls when idle
  useEffect(() => {
    if (!profile || callState !== 'idle') return;
    const nowMs = Date.now();

    for (const c of calls) {
      if (c.calleeId !== profile.uid || c.status !== 'ringing') continue;
      if (handledCallIdsRef.current.has(c.id)) continue;

      if (!isRingingCallFresh(c, nowMs)) {
        // Expire abandoned stale ringing call silently so it doesn't ghost-ring on login
        handledCallIdsRef.current.add(c.id);
        void updateCallStatus(c.id, 'missed', 0).catch(() => {});
        void cleanupCallCandidates(c.id);
        continue;
      }

      setActiveCall(c);
      activeCallRef.current = c;
      callIdRef.current = c.id;
      setActiveCallId(c.id);
      setCallState('ringing-in');
      setCallError(null);
      setCallHint(null);
      setCanFallbackAudio(false);

      clearCallTimers();
      ringTimeoutRef.current = window.setTimeout(() => {
        if (callStateRef.current === 'ringing-in' && callIdRef.current === c.id) {
          handledCallIdsRef.current.add(c.id);
          void updateCallStatus(c.id, 'missed', 0).catch(() => {});
          cleanupMediaAndPc({ cleanCallId: c.id });
        }
      }, RING_TIMEOUT_MS);
      break;
    }
  }, [callState, calls, cleanupMediaAndPc, clearCallTimers, profile]);

  const onClearOutgoingRef = useRef(onClearOutgoing);
  onClearOutgoingRef.current = onClearOutgoing;
  const startingOutgoingRef = useRef(false);

  // Initiate outgoing call
  useEffect(() => {
    if (!outgoingRequest || !profile) return;
    if (startingOutgoingRef.current) return;
    if (callStateRef.current !== 'idle') {
      stopMediaStream(outgoingRequest.preacquiredStream);
      onClearOutgoingRef.current();
      return;
    }

    startingOutgoingRef.current = true;
    let cancelled = false;
    const reqSnapshot = outgoingRequest;

    const startOutgoing = async () => {
      setCallError(null);
      setCallHint(null);
      setCanFallbackAudio(false);

      try {
        let stream = reqSnapshot.preacquiredStream;
        if (!stream) {
          const mediaRes = await acquireCallMediaStream({
            callType: reqSnapshot.callType,
            preferredAudioId: preferredAudioId || undefined,
            preferredVideoId: preferredVideoId || undefined,
            facingMode: 'user',
          });
          await refreshPermissions();
          if (!mediaRes.stream) {
            if (!cancelled) {
              setCallError(mediaRes.error || 'Camera or microphone access denied.');
              setCallHint(mediaRes.hint || null);
              setCanFallbackAudio(Boolean(mediaRes.canFallbackToAudio));
              cleanupMediaAndPc({ keepError: true });
            }
            return;
          }
          stream = mediaRes.stream;
        }

        if (cancelled) {
          stopMediaStream(stream);
          return;
        }

        localStreamRef.current = stream;
        const pc = setupPeerConnection(profile.uid, null);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const callId = await createCallSession({
          conversationId: reqSnapshot.conversationId,
          caller: profile,
          callee: reqSnapshot.peer,
          callType: reqSnapshot.callType,
          offerSdp: JSON.stringify(offer),
        });

        if (cancelled) {
          await updateCallStatus(callId, 'missed', 0).catch(() => {});
          cleanupMediaAndPc({ cleanCallId: callId });
          return;
        }

        callIdRef.current = callId;
        setActiveCallId(callId);
        setCallState('ringing-out');

        // Flush any ICE candidates gathered before Firestore doc ID resolved
        const queuedLocal = [...pendingLocalCandidatesRef.current];
        pendingLocalCandidatesRef.current = [];
        for (const c of queuedLocal) {
          void addIceCandidateDoc(callId, profile.uid, JSON.stringify(c.toJSON())).catch(() => {});
        }

        clearCallTimers();
        ringTimeoutRef.current = window.setTimeout(() => {
          if (callStateRef.current === 'ringing-out' && callIdRef.current === callId) {
            void updateCallStatus(callId, 'missed', 0).catch(() => {});
            void createNotification({
              targetUserId: reqSnapshot.peer.uid,
              senderId: profile.uid,
              type: 'call_missed',
              title: 'Missed call',
              body: `${profile.displayName} tried calling (${reqSnapshot.callType})`,
              targetId: reqSnapshot.conversationId,
            }).catch(() => {});
            cleanupMediaAndPc({ keepError: true, cleanCallId: callId });
            setCallError(`${reqSnapshot.peer.displayName} did not answer.`);
          }
        }, RING_TIMEOUT_MS);

        await syncMediaElements(reqSnapshot.callType === 'video');
      } catch (err) {
        if (!cancelled) {
          recordCallDiagnostic({
            stage: 'signaling',
            code: 'OUTGOING_CALL_ERROR',
            errorName: err instanceof Error ? err.name : undefined,
            message: err instanceof Error ? err.message : String(err),
            callType: reqSnapshot.callType,
          });
          setCallError(
            formatCallingError(
              err,
              'Unable to start call. Verify media permissions and network connectivity.'
            )
          );
          cleanupMediaAndPc({ keepError: true });
        }
      } finally {
        startingOutgoingRef.current = false;
        onClearOutgoingRef.current();
      }
    };

    void startOutgoing();
    return () => {
      cancelled = true;
    };
  }, [
    cleanupMediaAndPc,
    clearCallTimers,
    outgoingRequest,
    preferredAudioId,
    preferredVideoId,
    profile,
    refreshPermissions,
    setupPeerConnection,
    syncMediaElements,
  ]);

  // Listen to active call doc & ICE candidates when a call is live
  useEffect(() => {
    if (!activeCallId || !profile) return;

    const unsubDoc = onSnapshot(
      doc(db, 'calls', activeCallId),
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as CallSession;
        setActiveCall(data);
        activeCallRef.current = data;

        if (data.status === 'ended' || data.status === 'rejected' || data.status === 'missed') {
          const reason =
            data.status === 'rejected'
              ? `${data.calleeName} declined the call.`
              : data.status === 'missed' && data.calleeId === profile.uid
              ? 'Missed incoming call.'
              : null;
          if (reason) {
            setCallError(reason);
          }
          cleanupMediaAndPc({ keepError: Boolean(reason), cleanCallId: activeCallId });
          return;
        }

        if (
          data.status === 'accepted' &&
          data.callerId === profile.uid &&
          data.answerSdp &&
          pcRef.current &&
          !iceBufferRef.current.isRemoteDescriptionReady()
        ) {
          clearCallTimers();
          setCallState('connecting');
          try {
            const answer = JSON.parse(data.answerSdp) as RTCSessionDescriptionInit;
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
            iceBufferRef.current.markRemoteDescriptionReady();
            await iceBufferRef.current.flush(pcRef.current);
          } catch (err) {
            recordCallDiagnostic({
              stage: 'webrtc',
              code: 'SET_REMOTE_ANSWER_FAILED',
              errorName: err instanceof Error ? err.name : undefined,
              message: err instanceof Error ? err.message : String(err),
            });
            setCallError(formatCallingError(err, 'Failed to establish remote media session.'));
            setCallState('failed');
          }
        }
      },
      (err) => {
        recordCallDiagnostic({
          stage: 'signaling',
          code: 'CALL_DOC_LISTENER_ERROR',
          errorName: err.name,
          message: err.message,
        });
        setCallError(formatCallingError(err, 'Lost call signaling connection.'));
      }
    );

    const unsubCandidates = onSnapshot(
      query(collection(db, 'calls', activeCallId, 'candidates')),
      async (snap) => {
        for (const docSnap of snap.docs) {
          if (iceBufferRef.current.hasProcessed(docSnap.id)) continue;
          const candData = docSnap.data() as CallCandidate;
          if (candData.uid === profile.uid) continue;
          try {
            const init = JSON.parse(candData.candidateJson) as RTCIceCandidateInit;
            await iceBufferRef.current.addOrQueue(pcRef.current, init);
          } catch {
            // Ignore malformed candidate payload
          }
        }
      },
      (err) => {
        recordCallDiagnostic({
          stage: 'signaling',
          code: 'ICE_LISTENER_ERROR',
          errorName: err.name,
          message: err.message,
        });
      }
    );

    return () => {
      unsubDoc();
      unsubCandidates();
    };
  }, [activeCallId, cleanupMediaAndPc, clearCallTimers, profile]);

  const handleAcceptIncoming = async (forceVoiceOnly = false) => {
    if (!activeCall || !profile) return;
    clearCallTimers();
    setCallError(null);
    setCallHint(null);
    setCanFallbackAudio(false);
    setCallState('connecting');

    const effectiveType: 'voice' | 'video' =
      forceVoiceOnly || activeCall.callType === 'voice' ? 'voice' : 'video';

    try {
      const mediaRes = await acquireCallMediaStream({
        callType: effectiveType,
        preferredAudioId: preferredAudioId || undefined,
        preferredVideoId: preferredVideoId || undefined,
        facingMode: 'user',
      });
      await refreshPermissions();

      if (!mediaRes.stream) {
        setCallError(mediaRes.error || 'Unable to acquire microphone or camera permissions.');
        setCallHint(mediaRes.hint || null);
        setCanFallbackAudio(Boolean(mediaRes.canFallbackToAudio));
        setCallState('ringing-in');
        return;
      }

      const stream = mediaRes.stream;
      localStreamRef.current = stream;

      const pc = setupPeerConnection(profile.uid, activeCall.id);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = JSON.parse(activeCall.offerSdp) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      iceBufferRef.current.markRemoteDescriptionReady();
      await iceBufferRef.current.flush(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await acceptCallSession(activeCall.id, JSON.stringify(answer));

      // Remain in 'connecting' until RTCPeerConnection actually connects
      await syncMediaElements(activeCall.callType === 'video');
    } catch (err) {
      recordCallDiagnostic({
        stage: 'webrtc',
        code: 'ACCEPT_CALL_FAILED',
        errorName: err instanceof Error ? err.name : undefined,
        message: err instanceof Error ? err.message : String(err),
        callType: effectiveType,
      });
      setCallError(formatCallingError(err, 'Unable to answer call.'));
      setCallState('ringing-in');
    }
  };

  const handleRejectIncoming = async () => {
    const current = activeCallRef.current;
    if (!current) {
      cleanupMediaAndPc();
      return;
    }
    handledCallIdsRef.current.add(current.id);
    await updateCallStatus(current.id, 'rejected', 0).catch(() => {});
    cleanupMediaAndPc({ cleanCallId: current.id });
  };

  const handleHangup = async () => {
    const current = activeCallRef.current;
    if (!current || !profile) {
      cleanupMediaAndPc();
      return;
    }
    handledCallIdsRef.current.add(current.id);
    const isCaller = current.callerId === profile.uid;
    const wasRinging = current.status === 'ringing';
    const nextStatus = isCaller && wasRinging ? 'missed' : 'ended';
    await updateCallStatus(current.id, nextStatus, elapsedSec).catch(() => {});
    if (nextStatus === 'missed') {
      await createNotification({
        targetUserId: current.calleeId,
        senderId: profile.uid,
        type: 'call_missed',
        title: 'Missed call',
        body: `${profile.displayName} tried calling (${current.callType})`,
        targetId: current.conversationId,
      }).catch(() => {});
    }
    cleanupMediaAndPc({ cleanCallId: current.id });
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleSpeaker = () => {
    const next = !speakerMuted;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = next;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = next;
    }
    setSpeakerMuted(next);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    const next = !camOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const switchCamera = async () => {
    if (!localStreamRef.current || !pcRef.current) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const res = await acquireCamera({ facingMode: nextMode, includeAudio: false });
      const newTrack = res.stream?.getVideoTracks()[0];
      if (!res.stream || !newTrack) {
        setCallError(res.error || 'Unable to switch camera on this device.');
        return;
      }
      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current.removeTrack(oldTrack);
      }
      localStreamRef.current.addTrack(newTrack);
      setFacingMode(nextMode);
      await syncMediaElements(true);
    } catch (err) {
      setCallError(formatCallingError(err, 'Unable to switch camera on this device.'));
    }
  };

  const handleEnableAudioGesture = async () => {
    setAutoplayBlocked(false);
    await syncMediaElements(activeCall?.callType === 'video');
  };

  const togglePictureInPicture = async () => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP restrictions
    }
  };

  const toggleFullscreen = async () => {
    if (!overlayRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await overlayRef.current.requestFullscreen();
        setFullscreen(true);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      setFullscreen((v) => !v);
    }
  };

  if (callState === 'idle' && !callError) return null;

  if (callError && callState === 'idle') {
    const recentDiagnostics = showDiagnostics ? getCallDiagnostics().slice(-5) : [];
    return (
      <div className="glass-panel fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:max-w-sm rounded-2xl border-[var(--p-danger)]/40 p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--p-danger)] leading-relaxed">{callError}</p>
            {callHint && <p className="text-[11px] text-[var(--p-muted)] leading-relaxed">{callHint}</p>}
          </div>
          <button
            type="button"
            onClick={() => {
              setCallError(null);
              setCallHint(null);
              setCanFallbackAudio(false);
            }}
            className="text-xs text-[var(--p-text-secondary)] hover:text-[var(--p-text)] shrink-0 font-medium"
          >
            Dismiss
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            className="text-[11px] text-[var(--p-signal)] hover:opacity-80 inline-flex items-center gap-1 font-medium"
          >
            <Activity className="w-3 h-3" />
            {showDiagnostics ? 'Hide diagnostics' : 'Call diagnostics'}
          </button>
        </div>

        {showDiagnostics && (
          <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-2.5 text-[10px] font-mono text-[var(--p-text-secondary)] space-y-1 max-h-36 overflow-y-auto">
            {recentDiagnostics.length === 0 ? (
              <p className="text-[var(--p-muted)]">No diagnostic events logged.</p>
            ) : (
              recentDiagnostics.map((d, i) => (
                <div key={`${d.timestamp}-${i}`} className="leading-snug">
                  <span className="text-[var(--p-signal)]">[{d.stage}:{d.code}]</span> {d.errorName ? `${d.errorName} — ` : ''}{d.message}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  if (!activeCall || !profile) return null;

  const isCaller = activeCall.callerId === profile.uid;
  const peerName = isCaller ? activeCall.calleeName : activeCall.callerName;
  const peerUsername = isCaller ? activeCall.calleeUsername : activeCall.callerUsername;
  const peerAvatar = isCaller ? activeCall.calleeAvatar : activeCall.callerAvatar;
  const isVideo = activeCall.callType === 'video';
  const canSwitchCamera = capabilities.videoInputs.length > 1 || capabilities.videoInputs.length === 0;

  const statusText =
    callState === 'connected'
      ? `Connected · ${formatCallDuration(elapsedSec)}`
      : callState === 'reconnecting'
      ? 'Reconnecting...'
      : callState === 'failed'
      ? 'Connection failed'
      : callState === 'ringing-out'
      ? `Calling (${activeCall.callType})...`
      : callState === 'ringing-in'
      ? `Incoming ${activeCall.callType} call`
      : 'Connecting...';

  return (
    <motion.div
      ref={overlayRef}
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={`glass-panel fixed z-50 ${
        fullscreen
          ? 'inset-0'
          : 'bottom-4 right-4 left-4 sm:left-auto sm:w-[430px] rounded-3xl'
      } overflow-hidden flex flex-col`}
    >
      {!isVideo && <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />}

      {/* Video Stage (Dark Cinema HUD) */}
      {isVideo &&
      (callState === 'connected' ||
        callState === 'connecting' ||
        callState === 'reconnecting' ||
        callState === 'ringing-out' ||
        callState === 'failed') ? (
        <div className={`relative bg-[#04050a] text-white ${fullscreen ? 'flex-1' : 'h-72'}`}>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={speakerMuted}
            className="w-full h-full object-cover"
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/75 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 to-transparent" />

          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-3 right-3 w-28 h-20 rounded-xl object-cover border border-white/25 bg-zinc-900 shadow-xl"
          />

          <div className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-white/15">
            <span
              className={`h-2 w-2 rounded-full ${
                callState === 'connected'
                  ? 'bg-emerald-400'
                  : callState === 'failed'
                  ? 'bg-rose-400'
                  : 'bg-cyan-400'
              }`}
            />
            <span className="text-[11px] font-medium text-white truncate max-w-[140px]">
              {peerName}
            </span>
            <span className="text-white/35">·</span>
            <span className="text-[11px] text-cyan-200 font-mono-tabular">
              {statusText}
            </span>
          </div>

          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowDiagnostics((v) => !v)}
              title="Call diagnostics"
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-black/60 text-cyan-300 hover:bg-black/85 flex items-center justify-center border border-white/15 backdrop-blur-md"
            >
              <Activity className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePictureInPicture}
              title="Picture-in-Picture"
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-black/60 text-white hover:bg-black/85 flex items-center justify-center border border-white/15 backdrop-blur-md"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-black/60 text-white hover:bg-black/85 flex items-center justify-center border border-white/15 backdrop-blur-md"
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`relative p-6 flex ${
            fullscreen ? 'flex-1 flex-col items-center justify-center text-center gap-5' : 'items-center justify-between gap-4'
          } bg-[var(--p-card)] overflow-hidden`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 25% 20%, rgba(108, 94, 249, 0.14), transparent 55%), radial-gradient(circle at 80% 80%, rgba(34, 211, 238, 0.1), transparent 55%)',
            }}
          />

          <div
            className={`relative z-10 flex ${
              fullscreen ? 'flex-col items-center gap-4' : 'items-center gap-4 min-w-0 flex-1'
            }`}
          >
            <div className="relative shrink-0">
              {(callState === 'ringing-in' || callState === 'ringing-out') && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl border-2 border-[var(--p-signal)]/60 animate-pulse-halo"
                />
              )}
              <Avatar name={peerName} preset={peerAvatar} size={fullscreen ? 'xl' : 'lg'} />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-[11px] uppercase tracking-wider text-[var(--p-signal)] font-semibold font-mono-tabular">
                {statusText}
              </p>
              <h3 className="font-display text-lg sm:text-xl font-semibold text-[var(--p-text)] truncate">
                {peerName}
              </h3>
              <p className="text-xs text-[var(--p-muted)] truncate">@{peerUsername}</p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowDiagnostics((v) => !v)}
              title="Call diagnostics"
              aria-label="Toggle call diagnostics"
              className="h-9 w-9 rounded-xl bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] text-[var(--p-signal)] flex items-center justify-center transition-colors"
            >
              <Activity className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={fullscreen ? 'Exit fullscreen' : 'Expand call view'}
              aria-label={fullscreen ? 'Exit fullscreen' : 'Expand call view'}
              className="h-9 w-9 rounded-xl bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] text-[var(--p-muted)] hover:text-[var(--p-text)] flex items-center justify-center transition-colors"
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {autoplayBlocked && (
        <div className="px-4 py-2.5 bg-[var(--p-warning-soft)] border-t border-[var(--p-border)] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--p-warning)] font-medium">
            Browser paused remote audio playback.
          </span>
          <button
            type="button"
            onClick={() => void handleEnableAudioGesture()}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Tap to Enable Audio
          </button>
        </div>
      )}

      {callError && (
        <div className="px-4 py-2.5 bg-[var(--p-danger-soft)] border-t border-[var(--p-border)] space-y-1">
          <p className="text-[11px] text-[var(--p-danger)] leading-relaxed">{callError}</p>
          {callHint && <p className="text-[11px] text-[var(--p-danger)] opacity-85 leading-relaxed">{callHint}</p>}
        </div>
      )}

      {showDiagnostics && (
        <div className="px-4 py-2.5 border-t border-[var(--p-border)] bg-[var(--p-surface)] text-[10px] font-mono text-[var(--p-text-secondary)] space-y-1 max-h-32 overflow-y-auto">
          <div className="text-[var(--p-signal)] font-medium">
            UI: {callState} | PC: {rtcTelemetry.connectionState} | ICE: {rtcTelemetry.iceConnectionState} | Sig: {rtcTelemetry.signalingState}
          </div>
          <div>
            Local tracks: {localStreamRef.current?.getTracks().length ?? 0} | Remote tracks:{' '}
            {remoteStreamRef.current?.getTracks().length ?? 0}
          </div>
          {getCallDiagnostics()
            .slice(-4)
            .map((d, idx) => (
              <div key={`${d.timestamp}-${idx}`} className="text-[var(--p-muted)]">
                [{d.stage}:{d.code}] {d.message}
              </div>
            ))}
        </div>
      )}

      {/* Controls */}
      <div className="p-4 border-t border-[var(--p-border)] bg-[var(--p-panel)] flex flex-wrap items-center justify-center gap-2.5">
        {callState === 'ringing-in' ? (
          <>
            <button
              type="button"
              onClick={() => void handleRejectIncoming()}
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              Decline
            </button>
            {canFallbackAudio && isVideo && (
              <button
                type="button"
                onClick={() => void handleAcceptIncoming(true)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[var(--p-signal)] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity"
              >
                <Phone className="w-4 h-4" />
                Voice-Only
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleAcceptIncoming(false)}
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Phone className="w-4 h-4" />
              {callError ? 'Retry Accept' : 'Accept'}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              title={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-colors ${
                muted
                  ? 'bg-[var(--p-danger-soft)] border-[var(--p-danger)]/40 text-[var(--p-danger)]'
                  : 'p-btn-secondary'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleSpeaker}
              aria-label={speakerMuted ? 'Unmute call audio' : 'Mute call audio'}
              title={speakerMuted ? 'Unmute speaker audio' : 'Mute speaker audio'}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-colors ${
                speakerMuted
                  ? 'bg-[var(--p-warning-soft)] border-[var(--p-border-strong)] text-[var(--p-warning)]'
                  : 'p-btn-secondary'
              }`}
            >
              {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {isVideo && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  title={camOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-colors ${
                    camOff
                      ? 'bg-[var(--p-danger-soft)] border-[var(--p-danger)]/40 text-[var(--p-danger)]'
                      : 'p-btn-secondary'
                  }`}
                >
                  {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                </button>
                {canSwitchCamera && (
                  <button
                    type="button"
                    onClick={() => void switchCamera()}
                    aria-label="Switch camera"
                    title="Switch Camera"
                    className="p-btn-secondary h-11 w-11 rounded-xl flex items-center justify-center"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => void handleHangup()}
              aria-label="End call"
              className="h-11 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              End
            </button>
          </>
        )}
      </div>
    </motion.div>
  );
}
