import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Headphones,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import { toast } from "sonner";
import { mintSessionTokens, type MediaTokenResult } from "@/lib/collab";

export type BoardLiveKitStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

interface BoardLiveKitStripProps {
  sessionId: string;
  userId: string;
  userDisplayName: string;
  canPublish: boolean;
  endingLive?: boolean;
  onEndLive?: () => void;
  onStatusChange?: (status: BoardLiveKitStatus) => void;
}

interface AttachedTrackView {
  participantIdentity: string;
  participantName: string;
  trackSid: string;
  source: Track.Source;
  track: RemoteTrack | Track;
  isLocal: boolean;
}

function MediaTrackElement({ track, muted }: { track: Track; muted?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const vEl = videoRef.current;
    const aEl = audioRef.current;
    if (track.kind === Track.Kind.Video && vEl) {
      track.attach(vEl);
      return () => {
        track.detach(vEl);
      };
    }
    if (track.kind === Track.Kind.Audio && aEl) {
      track.attach(aEl);
      return () => {
        track.detach(aEl);
      };
    }
    return undefined;
  }, [track]);

  if (track.kind === Track.Kind.Audio) {
    return <audio ref={audioRef} autoPlay muted={muted} />;
  }
  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className="h-full w-full rounded-lg bg-[#101411] object-cover"
    />
  );
}

export function BoardLiveKitStrip({
  sessionId,
  userId,
  userDisplayName,
  canPublish,
  endingLive = false,
  onEndLive,
  onStatusChange,
}: BoardLiveKitStripProps) {
  const roomRef = useRef<Room | null>(null);
  const connectGenRef = useRef(0);
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const [connStatus, setConnStatus] = useState<BoardLiveKitStatus>("connecting");
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [participantCount, setParticipantCount] = useState(1);
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [busyControl, setBusyControl] = useState<Record<string, boolean>>({});
  const [trackViews, setTrackViews] = useState<AttachedTrackView[]>([]);
  const [collapsed, setCollapsed] = useState(false);

  // Draggable viewport-clamped offset (anchored bottom-right at { x: 0, y: 0 })
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const updateConnStatus = useCallback(
    (next: BoardLiveKitStatus, err: string | null = null) => {
      setConnStatus(next);
      setMediaError(err);
      onStatusChangeRef.current?.(next);
    },
    [],
  );

  const syncRoomState = useCallback(
    (room: Room) => {
      setParticipantCount(1 + room.remoteParticipants.size);
      const next: AttachedTrackView[] = [];
      const addPubs = (
        identity: string,
        name: string,
        isLocal: boolean,
        pubs: Map<string, RemoteTrackPublication | LocalTrackPublication>,
      ) => {
        pubs.forEach((pub) => {
          if (pub.track && (pub.kind === Track.Kind.Video || pub.kind === Track.Kind.Audio)) {
            next.push({
              participantIdentity: identity,
              participantName: name || identity,
              trackSid: pub.trackSid,
              source: pub.source,
              track: pub.track,
              isLocal,
            });
          }
        });
      };

      addPubs(
        room.localParticipant.identity,
        room.localParticipant.name || userDisplayName || "You",
        true,
        room.localParticipant.trackPublications,
      );
      room.remoteParticipants.forEach((rp: RemoteParticipant) => {
        addPubs(rp.identity, rp.name || rp.identity, false, rp.trackPublications);
      });
      setTrackViews(next);
    },
    [userDisplayName],
  );

  // Strict single-flight guarded LiveKit lifecycle keyed ONLY on primitive deps.
  // Eliminates React StrictMode DUPLICATE_IDENTITY kicks and reconnect loops.
  useEffect(() => {
    if (!sessionId || !userId) return;

    const gen = ++connectGenRef.current;
    let cancelled = false;
    let localRoom: Room | null = null;

    const connectOnce = async () => {
      updateConnStatus("connecting", null);
      try {
        const tokens = await mintSessionTokens(sessionId);
        if (cancelled || connectGenRef.current !== gen) return;

        const lk: MediaTokenResult | null | undefined = tokens.media;
        if (!lk?.url || !lk?.token) {
          updateConnStatus("error", "LiveKit Cloud media is not configured on the server.");
          return;
        }

        if (roomRef.current) {
          await roomRef.current.disconnect();
          roomRef.current = null;
        }
        if (cancelled || connectGenRef.current !== gen) return;

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });
        localRoom = room;

        room.on(RoomEvent.Connected, () => {
          if (cancelled || connectGenRef.current !== gen) return;
          updateConnStatus("connected", null);
          syncRoomState(room);
        });
        room.on(RoomEvent.Reconnecting, () => {
          if (cancelled || connectGenRef.current !== gen) return;
          updateConnStatus("reconnecting", null);
        });
        room.on(RoomEvent.Reconnected, () => {
          if (cancelled || connectGenRef.current !== gen) return;
          updateConnStatus("connected", null);
          syncRoomState(room);
        });
        room.on(RoomEvent.Disconnected, () => {
          if (cancelled || connectGenRef.current !== gen) return;
          if (roomRef.current === room) {
            roomRef.current = null;
          }
          setMicEnabled(false);
          setCamEnabled(false);
          setScreenEnabled(false);
          setTrackViews([]);
          setParticipantCount(1);
          updateConnStatus("disconnected", null);
        });
        room.on(RoomEvent.ParticipantConnected, () => !cancelled && syncRoomState(room));
        room.on(RoomEvent.ParticipantDisconnected, () => !cancelled && syncRoomState(room));
        room.on(RoomEvent.TrackSubscribed, () => !cancelled && syncRoomState(room));
        room.on(RoomEvent.TrackUnsubscribed, () => !cancelled && syncRoomState(room));
        room.on(RoomEvent.LocalTrackPublished, () => !cancelled && syncRoomState(room));
        room.on(RoomEvent.LocalTrackUnpublished, () => !cancelled && syncRoomState(room));

        await room.connect(lk.url, lk.token);
        if (cancelled || connectGenRef.current !== gen) {
          await room.disconnect();
          return;
        }

        roomRef.current = room;
        updateConnStatus("connected", null);
        syncRoomState(room);
      } catch (err) {
        if (cancelled || connectGenRef.current !== gen) return;
        updateConnStatus(
          "error",
          err instanceof Error ? err.message : "Could not connect to LiveKit Cloud.",
        );
      }
    };

    void connectOnce();

    return () => {
      cancelled = true;
      if (localRoom) {
        void localRoom.disconnect();
      }
      if (roomRef.current && roomRef.current === localRoom) {
        roomRef.current = null;
      }
    };
  }, [sessionId, userId, reconnectNonce, syncRoomState, updateConnStatus]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragStateRef.current;
    if (!d?.active) return;
    const rawX = d.originX + (e.clientX - d.startClientX);
    const rawY = d.originY + (e.clientY - d.startClientY);
    const minX = -(window.innerWidth - 336);
    const minY = -(window.innerHeight - 160);
    setOffset({
      x: Math.max(minX, Math.min(0, rawX)),
      y: Math.max(minY, Math.min(0, rawY)),
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current?.active) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleToggleTrack = async (kind: "audio" | "video" | "screen") => {
    const room = roomRef.current;
    if (!room || connStatus !== "connected") {
      toast.error("LiveKit audio/video is still connecting.");
      return;
    }
    if (!canPublish) return;

    setBusyControl((prev) => ({ ...prev, [kind]: true }));
    try {
      if (kind === "audio") {
        const next = !micEnabled;
        await room.localParticipant.setMicrophoneEnabled(next);
        setMicEnabled(next);
      } else if (kind === "video") {
        const next = !camEnabled;
        await room.localParticipant.setCameraEnabled(next);
        setCamEnabled(next);
      } else {
        const next = !screenEnabled;
        await room.localParticipant.setScreenShareEnabled(next);
        setScreenEnabled(next);
      }
      syncRoomState(room);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Media permission or device error.");
    } finally {
      setBusyControl((prev) => ({ ...prev, [kind]: false }));
    }
  };

  const remoteAudioTracks = trackViews.filter(
    (t) => t.track.kind === Track.Kind.Audio && !t.isLocal,
  );
  const videoTracks = trackViews.filter((t) => t.track.kind === Track.Kind.Video);

  const statusMeta =
    connStatus === "connected"
      ? { dot: "bg-[#8FAF94]", label: "Live" }
      : connStatus === "reconnecting" || connStatus === "connecting"
        ? { dot: "bg-[#D6C29F] animate-pulse", label: connStatus === "reconnecting" ? "Reconnecting…" : "Connecting…" }
        : { dot: "bg-[#D97373]", label: "Offline" };

  return (
    <div
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed bottom-4 right-4 z-40 w-[304px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]/94 text-[#F3F0E8] backdrop-blur-md"
    >
      {/* Hidden remote audio playback elements */}
      {remoteAudioTracks.map((t) => (
        <MediaTrackElement key={t.trackSid} track={t.track} />
      ))}

      {/* Draggable Header Bar */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        title="Drag to move LiveKit strip"
        className="flex cursor-grab items-center justify-between gap-2 border-b border-[#F3F0E8]/10 bg-[#101411]/65 px-3 py-2 select-none active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#7E8A80]" aria-hidden="true" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#181F1A] px-2 py-0.5 text-[11px] font-medium">
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
            <span>{statusMeta.label}</span>
          </span>
          <span
            title="Connected participants"
            className="inline-flex items-center gap-1 text-[11px] tabular-nums text-[#A6B0A8]"
          >
            <Users className="h-3 w-3 text-[#8FAF94]" aria-hidden="true" />
            {participantCount}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {(connStatus === "error" || connStatus === "disconnected") && (
            <button
              type="button"
              onClick={() => setReconnectNonce((n) => n + 1)}
              title="Reconnect LiveKit"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-[#D6C29F]/40 bg-[#D6C29F]/15 text-[#D6C29F] hover:bg-[#D6C29F]/25"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          )}
          {videoTracks.length > 0 && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? "Show video tiles" : "Collapse video tiles"}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#181F1A] text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Inline error banner when LiveKit fails */}
      {mediaError && (
        <div className="flex items-center justify-between gap-2 border-b border-[#D6C29F]/25 bg-[#D6C29F]/10 px-3 py-1.5 text-[11px] text-[#E8DAC0]">
          <span className="truncate">{mediaError}</span>
          <button
            type="button"
            onClick={() => setReconnectNonce((n) => n + 1)}
            className="shrink-0 cursor-pointer rounded-full border border-[#8FAF94]/45 bg-[#101411] px-2 py-0.5 text-[10px] font-medium text-[#8FAF94] hover:bg-[#8FAF94]/20"
          >
            Retry
          </button>
        </div>
      )}

      {/* Compact Video & Screen Share Tiles */}
      {!collapsed && videoTracks.length > 0 && (
        <div
          className={`grid gap-1.5 border-b border-[#F3F0E8]/10 bg-[#101411]/70 p-2 ${
            videoTracks.length > 1 ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          {videoTracks.map((t) => (
            <div
              key={t.trackSid}
              className="relative aspect-video overflow-hidden rounded-xl border border-white/12 bg-[#101411]"
            >
              <MediaTrackElement track={t.track} muted={t.isLocal} />
              <div className="absolute bottom-1.5 left-1.5 flex max-w-[90%] items-center gap-1 rounded-full bg-[#101411]/85 px-2 py-0.5 text-[10px] text-[#F3F0E8] backdrop-blur-sm">
                <Radio className="h-2.5 w-2.5 shrink-0 text-[#8FAF94]" />
                <span className="truncate">
                  {t.isLocal ? "You" : t.participantName}
                  {t.source === Track.Source.ScreenShare ? " · Screen" : ""}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Controls Bar */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-2">
        {canPublish ? (
          <>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={connStatus !== "connected" || busyControl.audio}
                onClick={() => void handleToggleTrack("audio")}
                title={micEnabled ? "Mute microphone" : "Unmute microphone"}
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  micEnabled
                    ? "border-[#8FAF94]/60 bg-[#8FAF94]/20 text-[#F3F0E8]"
                    : "border-white/12 bg-[#101411]/75 text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {micEnabled ? (
                  <Mic className="h-3.5 w-3.5 text-[#8FAF94]" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" />
                )}
                <span>Mic</span>
              </button>

              <button
                type="button"
                disabled={connStatus !== "connected" || busyControl.video}
                onClick={() => void handleToggleTrack("video")}
                title={camEnabled ? "Turn camera off" : "Turn camera on"}
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  camEnabled
                    ? "border-[#8FAF94]/60 bg-[#8FAF94]/20 text-[#F3F0E8]"
                    : "border-white/12 bg-[#101411]/75 text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {camEnabled ? (
                  <Camera className="h-3.5 w-3.5 text-[#8FAF94]" />
                ) : (
                  <CameraOff className="h-3.5 w-3.5" />
                )}
                <span>Cam</span>
              </button>

              <button
                type="button"
                disabled={connStatus !== "connected" || busyControl.screen}
                onClick={() => void handleToggleTrack("screen")}
                title={screenEnabled ? "Stop screen share" : "Share screen"}
                className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-xl border px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  screenEnabled
                    ? "border-[#D6C29F]/60 bg-[#D6C29F]/22 text-[#F3F0E8]"
                    : "border-white/12 bg-[#101411]/75 text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {screenEnabled ? (
                  <Monitor className="h-3.5 w-3.5 text-[#D6C29F]" />
                ) : (
                  <MonitorOff className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {onEndLive && (
              <button
                type="button"
                disabled={endingLive}
                onClick={onEndLive}
                title="End live session and save board"
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#D97373]/45 bg-[#D97373]/18 px-2.5 text-[11px] font-medium text-[#F4C2C2] transition-colors hover:bg-[#D97373]/28 disabled:opacity-50"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>{endingLive ? "Ending…" : "End"}</span>
              </button>
            )}
          </>
        ) : (
          <div className="flex w-full items-center justify-between gap-2 text-[11px] text-[#A6B0A8]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#101411]/70 px-2.5 py-1 text-[#E3E1D8]">
              <Headphones className="h-3.5 w-3.5 text-[#8FAF94]" />
              Listener (Muted)
            </span>
            <span className="text-[10px] text-[#7E8A80]">Live Audio</span>
          </div>
        )}
      </div>
    </div>
  );
}
