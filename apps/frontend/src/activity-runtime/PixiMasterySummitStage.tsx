import { useEffect, useRef } from "react";
import { Application, Container, Graphics, Text } from "pixi.js";
import type { ActivityRunParticipant } from "@/lib/activities";

interface PixiMasterySummitStageProps {
  participants: ActivityRunParticipant[];
  masteryGoalPercent: number;
  currentUserId?: string;
  compact?: boolean;
}

const LOGICAL_W = 860;
const LOGICAL_H = 340;

// Smooth alpine switchback trail from Base Camp (0%) to Summit Beacon (100%)
function pointOnSummitTrail(tierPercent: number, lateralSlot = 0): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, tierPercent / 100));
  const waypoints = [
    { x: 115, y: 292 },
    { x: 265, y: 242 },
    { x: 195, y: 196 },
    { x: 410, y: 148 },
    { x: 350, y: 102 },
    { x: 465, y: 54 },
  ];
  const segCount = waypoints.length - 1;
  const scaled = t * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const a = waypoints[idx];
  const b = waypoints[idx + 1];
  const x = a.x + (b.x - a.x) * localT + lateralSlot * 16;
  const y = a.y + (b.y - a.y) * localT;
  return { x, y };
}

function initialsOf(name: string): string {
  const parts = (name || "L").trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) || "TG").toUpperCase();
}

/**
 * PixiJS v8 animated alpine dusk mountain climb stage for Wayground-style Mastery Summit.
 * Climber avatars smoothly ascend switchback tiers in real time as learners hit mastery milestones.
 */
export function PixiMasterySummitStage({
  participants,
  masteryGoalPercent,
  currentUserId,
  compact = false,
}: PixiMasterySummitStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const participantsRef = useRef<ActivityRunParticipant[]>(participants);
  participantsRef.current = participants;
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let disposed = false;
    let app: Application | null = null;

    interface ClimberNode {
      userId: string;
      container: Container;
      circle: Graphics;
      label: Text;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
      isSelf: boolean;
      streak: number;
      summitReached: boolean;
    }

    const climbers = new Map<string, ClimberNode>();
    let climberLayer: Container | null = null;

    const mount = async () => {
      try {
        const pixiApp = new Application();
        await pixiApp.init({
          width: LOGICAL_W,
          height: LOGICAL_H,
          background: 0x101411,
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
        });
        if (disposed) {
          pixiApp.destroy(true, { children: true });
          return;
        }
        app = pixiApp;
        el.innerHTML = "";
        const canvas = pixiApp.canvas;
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.display = "block";
        canvas.style.borderRadius = "14px";
        el.appendChild(canvas);

        // 1. Dusk Alpine Backdrop + Distant Mountain Silhouettes (Dark Forest-Moss & Warm Stone)
        const scene = new Graphics();
        scene.rect(0, 0, LOGICAL_W, LOGICAL_H).fill(0x101411);

        // Subtle atmospheric horizon bands
        scene.rect(0, 0, LOGICAL_W, 130).fill({ color: 0x16201a, alpha: 0.75 });

        // Subtle distant stars
        const starCoords = [
          [72, 34], [150, 22], [238, 48], [312, 26], [568, 30],
          [644, 44], [732, 24], [804, 52], [692, 66], [190, 74],
        ];
        for (const [sx, sy] of starCoords) {
          scene.circle(sx, sy, 1.4).fill({ color: 0xf3f0e8, alpha: 0.35 });
        }

        // Far mountain range
        scene
          .moveTo(0, LOGICAL_H)
          .lineTo(0, 220)
          .lineTo(140, 140)
          .lineTo(290, 210)
          .lineTo(465, 50)
          .lineTo(660, 175)
          .lineTo(780, 118)
          .lineTo(LOGICAL_W, 185)
          .lineTo(LOGICAL_W, LOGICAL_H)
          .closePath()
          .fill(0x17211b);

        // Primary Mastery Peak mountain face
        scene
          .moveTo(40, LOGICAL_H)
          .lineTo(220, 195)
          .lineTo(465, 42)
          .lineTo(720, 220)
          .lineTo(840, LOGICAL_H)
          .closePath()
          .fill(0x1e2c22)
          .stroke({ color: 0x8faf94, width: 1.5, alpha: 0.32 });

        // Warm stone summit snowcap highlight
        scene
          .moveTo(465, 42)
          .lineTo(418, 92)
          .lineTo(445, 84)
          .lineTo(465, 98)
          .lineTo(492, 82)
          .lineTo(516, 94)
          .closePath()
          .fill({ color: 0xd6c29f, alpha: 0.25 });

        // Elevation tier guide lines (Base 0%, Ridge 50%, Summit 100%)
        scene.moveTo(60, 292).lineTo(790, 292).stroke({ color: 0xf3f0e8, alpha: 0.08, width: 1 });
        scene.moveTo(140, 172).lineTo(740, 172).stroke({ color: 0xf3f0e8, alpha: 0.08, width: 1 });
        scene.moveTo(310, 54).lineTo(620, 54).stroke({ color: 0xd6c29f, alpha: 0.22, width: 1.2 });

        // Glowing switchback trail
        const trailPts = Array.from({ length: 40 }, (_, i) => pointOnSummitTrail((i / 39) * 100));
        scene.moveTo(trailPts[0].x, trailPts[0].y);
        for (let i = 1; i < trailPts.length; i++) {
          scene.lineTo(trailPts[i].x, trailPts[i].y);
        }
        scene.stroke({ color: 0x8faf94, width: 3.5, alpha: 0.45 });

        // Summit Beacon Flag
        scene.moveTo(465, 42).lineTo(465, 16).stroke({ color: 0xd6c29f, width: 2.5 });
        scene.moveTo(465, 16).lineTo(492, 24).lineTo(465, 32).closePath().fill(0xd6c29f);
        pixiApp.stage.addChild(scene);

        // Tier Labels
        const addLabel = (txt: string, x: number, y: number, color = 0xa6b0a8) => {
          const t = new Text({
            text: txt,
            style: { fontFamily: "Inter, sans-serif", fontSize: 11, fontWeight: "600", fill: color },
          });
          t.x = x;
          t.y = y;
          pixiApp.stage.addChild(t);
        };
        addLabel("BASE CAMP · 0%", 24, 298, 0x7e8a80);
        addLabel("RIDGE CAMP · 50%", 24, 156, 0x8faf94);
        addLabel(`SUMMIT GOAL · ${masteryGoalPercent}% MASTERY`, 510, 20, 0xd6c29f);

        climberLayer = new Container();
        pixiApp.stage.addChild(climberLayer);

        let pulsePhase = 0;

        pixiApp.ticker.add((ticker) => {
          if (disposed || !climberLayer) return;
          pulsePhase += 0.05 * ticker.deltaTime;

          const activeList = participantsRef.current.slice(0, 24);
          const seenIds = new Set<string>();

          activeList.forEach((p, idx) => {
            seenIds.add(p.user_id);
            const lateral = ((idx % 5) - 2) * 0.65;
            const target = pointOnSummitTrail(p.summit_tier, lateral);
            const isSelf = p.user_id === currentUserIdRef.current;

            let node = climbers.get(p.user_id);
            if (!node) {
              const container = new Container();
              container.x = target.x;
              container.y = target.y;
              const circle = new Graphics();
              container.addChild(circle);

              const label = new Text({
                text: initialsOf(p.display_name),
                style: {
                  fontFamily: "Inter, sans-serif",
                  fontSize: 11,
                  fontWeight: "700",
                  fill: isSelf ? 0x101411 : 0xf3f0e8,
                },
              });
              label.anchor.set(0.5);
              container.addChild(label);
              climberLayer!.addChild(container);

              node = {
                userId: p.user_id,
                container,
                circle,
                label,
                x: target.x,
                y: target.y,
                targetX: target.x,
                targetY: target.y,
                isSelf,
                streak: p.current_streak,
                summitReached: p.summit_tier >= 100,
              };
              climbers.set(p.user_id, node);
            }

            node.targetX = target.x;
            node.targetY = target.y;
            node.isSelf = isSelf;
            node.streak = p.current_streak;
            node.summitReached = p.summit_tier >= 100;

            node.x += (node.targetX - node.x) * 0.14;
            node.y += (node.targetY - node.y) * 0.14;
            node.container.x = node.x;
            node.container.y = node.y;

            const radius = isSelf ? 16 : 13.5;
            node.circle.clear();

            // Streak or summit halo ring
            if (node.summitReached || node.streak >= 2) {
              const haloRadius = radius + 4 + Math.sin(pulsePhase) * 2;
              node.circle
                .circle(0, 0, haloRadius)
                .stroke({
                  color: node.summitReached ? 0xd6c29f : 0x8faf94,
                  width: 2,
                  alpha: 0.65,
                });
            }

            node.circle
              .circle(0, 0, radius)
              .fill(isSelf ? 0xd6c29f : node.summitReached ? 0x8faf94 : 0x222b24)
              .stroke({
                color: isSelf ? 0xf3f0e8 : 0x8faf94,
                width: isSelf ? 2.4 : 1.6,
              });
          });

          // Remove stale climber nodes
          for (const [uid, node] of climbers.entries()) {
            if (!seenIds.has(uid)) {
              climberLayer.removeChild(node.container);
              node.container.destroy({ children: true });
              climbers.delete(uid);
            }
          }
        });
      } catch {
        // Fallback handled silently
      }
    };

    void mount();
    return () => {
      disposed = true;
      if (app) {
        app.destroy(true, { children: true });
      }
    };
  }, [masteryGoalPercent]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[#F3F0E8]/12 bg-[#101411] ${
        compact ? "h-40" : "aspect-[860/340]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full" />
      <div className="pointer-events-none absolute right-3 bottom-2.5 flex items-center gap-2 rounded-full border border-white/10 bg-[#181F1A]/88 px-2.5 py-1 text-[10px] text-[#A6B0A8] backdrop-blur-sm">
        <span className="h-2 w-2 rounded-full bg-[#8FAF94]" />
        <span>
          {participants.length} {participants.length === 1 ? "climber" : "climbers"} ·{" "}
          {participants.filter((p) => p.summit_tier >= 100).length} at summit
        </span>
      </div>
    </div>
  );
}

