import { useEffect, useMemo, useRef, useState } from "react";
import { Application, Container, Graphics, Text } from "pixi.js";
import { RotateCcw, Send } from "lucide-react";
import type {
  ActivityResponseRecord,
  ActivityRunState,
  SortMatchConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { evaluatePreviewSortMatch } from "./contracts";

interface PixiSortMatchPlayerProps {
  config: SortMatchConfig;
  densityMode: DensityMode;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  onSubmit?: (placements: Record<string, string>, durationMs: number) => void;
}

function hexToNumber(hex: string, fallback = 0x8faf94): number {
  const clean = (hex || "").trim().replace("#", "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return parseInt(clean, 16);
  }
  return fallback;
}

const LOGICAL_W = 580;
const LOGICAL_H = 310;

export function PixiSortMatchPlayer({
  config,
  densityMode,
  state,
  mode,
  canSubmit,
  submitting = false,
  latestResponse,
  onSubmit,
}: PixiSortMatchPlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [placements, setPlacements] = useState<Record<string, string>>(
    () => latestResponse?.response?.placements ?? {},
  );
  const placementsRef = useRef<Record<string, string>>(placements);
  placementsRef.current = placements;

  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const startedAtRef = useRef(Date.now());
  const [pixiError, setPixiError] = useState<string | null>(null);

  useEffect(() => {
    if (latestResponse?.response?.placements) {
      setPlacements(latestResponse.response.placements);
    }
  }, [latestResponse?.id, latestResponse?.response?.placements]);

  const previewResult = useMemo(
    () => evaluatePreviewSortMatch(config, placements),
    [config, placements],
  );

  const isDisabled =
    state !== "active" ||
    !canSubmit ||
    submitting ||
    (!config.allow_retry &&
      (mode === "preview" ? previewSubmitted : Boolean(latestResponse)));

  const showValidation =
    state === "reviewing" ||
    (mode === "preview" && previewSubmitted) ||
    (mode === "live" && Boolean(latestResponse));

  const interactiveRef = useRef(true);
  interactiveRef.current = !isDisabled;

  const showValidationRef = useRef(false);
  showValidationRef.current = showValidation;

  // Mount and manage PixiJS v8 Application lifecycle cleanly
  useEffect(() => {
    const containerEl = hostRef.current;
    if (!containerEl) return;

    let disposed = false;
    let app: Application | null = null;
    let detachCanvasListeners: (() => void) | null = null;

    const cats = config.categories ?? [];
    const items = config.items ?? [];
    const isYoung =
      densityMode === "early_learners" || densityMode === "primary";

    interface BucketBox {
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      colorNum: number;
      gfx: Graphics;
    }

    interface ItemSpriteState {
      id: string;
      label: string;
      targetCatId?: string;
      card: Container;
      bg: Graphics;
      w: number;
      h: number;
      homeX: number;
      homeY: number;
      targetX: number;
      targetY: number;
    }

    const setupPixi = async () => {
      try {
        const pixiApp = new Application();
        await pixiApp.init({
          width: LOGICAL_W,
          height: LOGICAL_H,
          backgroundColor: 0x101411,
          antialias: true,
          resolution: Math.min(2, window.devicePixelRatio || 1),
          autoDensity: true,
        });

        if (disposed) {
          pixiApp.destroy(true);
          return;
        }
        app = pixiApp;
        containerEl.innerHTML = "";
        pixiApp.canvas.style.width = "100%";
        pixiApp.canvas.style.height = "100%";
        pixiApp.canvas.style.display = "block";
        pixiApp.canvas.style.touchAction = "none";
        containerEl.appendChild(pixiApp.canvas);

        const stage = pixiApp.stage;
        const bucketsLayer = new Container();
        const cardsLayer = new Container();
        stage.addChild(bucketsLayer, cardsLayer);

        // Compute responsive category bucket geometry in top half
        const catCount = Math.max(1, cats.length);
        const bucketGap = 12;
        const padX = 14;
        const bucketW =
          (LOGICAL_W - padX * 2 - bucketGap * (catCount - 1)) / catCount;
        const bucketH = 148;
        const bucketY = 12;

        const bucketBoxes: BucketBox[] = cats.map((cat, idx) => {
          const bx = padX + idx * (bucketW + bucketGap);
          const colorNum = hexToNumber(cat.color, 0x8faf94);
          const gfx = new Graphics();
          gfx
            .roundRect(bx, bucketY, bucketW, bucketH, isYoung ? 16 : 11)
            .fill({ color: 0x181f1a, alpha: 0.94 })
            .stroke({ color: colorNum, width: 1.6, alpha: 0.55 });

          const header = new Text({
            text: cat.label,
            style: {
              fontFamily: isYoung
                ? '"Plus Jakarta Sans", Inter, sans-serif'
                : "Inter, sans-serif",
              fontSize: isYoung ? 14 : 12.5,
              fontWeight: "600",
              fill: 0xf3f0e8,
              wordWrap: true,
              wordWrapWidth: bucketW - 18,
              align: "center",
            },
          });
          header.anchor.set(0.5, 0);
          header.x = bx + bucketW / 2;
          header.y = bucketY + 10;

          bucketsLayer.addChild(gfx, header);
          return { id: cat.id, x: bx, y: bucketY, w: bucketW, h: bucketH, colorNum, gfx };
        });

        // Compute home tray grid in bottom half for item cards
        const cols = Math.min(4, Math.max(2, Math.ceil(items.length / 2)));
        const cardGap = 10;
        const cardW = Math.min(
          165,
          Math.floor((LOGICAL_W - padX * 2 - cardGap * (cols - 1)) / cols),
        );
        const cardH = isYoung ? 46 : 40;
        const trayStartY = bucketY + bucketH + 22;

        // Tray divider label
        const trayLabel = new Text({
          text:
            config.mode === "match_pairs"
              ? "Drag items to matching targets above"
              : "Drag cards into categories above (click to return)",
          style: {
            fontFamily: "Inter, sans-serif",
            fontSize: 10.5,
            fill: 0xa6b0a8,
          },
        });
        trayLabel.x = padX;
        trayLabel.y = bucketY + bucketH + 5;
        bucketsLayer.addChild(trayLabel);

        const itemStates: ItemSpriteState[] = items.map((item, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const homeX = padX + col * (cardW + cardGap);
          const homeY = trayStartY + row * (cardH + 8);

          const card = new Container();
          card.x = homeX;
          card.y = homeY;

          const bg = new Graphics();
          const txt = new Text({
            text: item.label,
            style: {
              fontFamily: "Inter, sans-serif",
              fontSize: isYoung ? 12.5 : 11.5,
              fontWeight: "600",
              fill: 0xf3f0e8,
              wordWrap: true,
              wordWrapWidth: cardW - 14,
              align: "center",
            },
          });
          txt.anchor.set(0.5, 0.5);
          txt.x = cardW / 2;
          txt.y = cardH / 2;

          card.addChild(bg, txt);
          cardsLayer.addChild(card);

          return {
            id: item.id,
            label: item.label,
            targetCatId: item.target_category_id,
            card,
            bg,
            w: cardW,
            h: cardH,
            homeX,
            homeY,
            targetX: homeX,
            targetY: homeY,
          };
        });

        let draggingItem: ItemSpriteState | null = null;
        let dragOffsetX = 0;
        let dragOffsetY = 0;
        let dragStartX = 0;
        let dragStartY = 0;
        let hoveredBucketId: string | null = null;

        const recomputeTargets = (currentMap: Record<string, string>) => {
          const slotsUsed = new Map<string, number>();
          for (const st of itemStates) {
            const catId = currentMap[st.id];
            const bucket = bucketBoxes.find((b) => b.id === catId);
            if (bucket) {
              const slotIdx = slotsUsed.get(bucket.id) ?? 0;
              slotsUsed.set(bucket.id, slotIdx + 1);
              const perRow = Math.max(1, Math.floor((bucket.w - 14) / (st.w * 0.78)));
              const col = slotIdx % perRow;
              const row = Math.floor(slotIdx / perRow);
              const compactW = Math.min(st.w, bucket.w - 16);
              st.targetX =
                bucket.x +
                8 +
                col * ((bucket.w - 16) / perRow) +
                (perRow === 1 ? (bucket.w - 16 - compactW) / 2 : 0);
              st.targetY = bucket.y + 38 + row * (st.h + 6);
            } else {
              st.targetX = st.homeX;
              st.targetY = st.homeY;
            }
          }
        };

        const redrawVisuals = () => {
          for (const b of bucketBoxes) {
            const isHover = hoveredBucketId === b.id;
            b.gfx.clear();
            b.gfx
              .roundRect(b.x, b.y, b.w, b.h, isYoung ? 16 : 11)
              .fill({ color: isHover ? 0x222c24 : 0x181f1a, alpha: 0.96 })
              .stroke({
                color: isHover ? 0xd6c29f : b.colorNum,
                width: isHover ? 2.4 : 1.5,
                alpha: isHover ? 0.95 : 0.6,
              });
          }

          const cur = placementsRef.current;
          for (const st of itemStates) {
            const placedCat = cur[st.id];
            let border = 0x8faf94;
            let fill = 0x222b24;
            if (showValidationRef.current && st.targetCatId) {
              if (placedCat === st.targetCatId) {
                border = 0x8faf94;
                fill = 0x1e3525;
              } else {
                border = 0xd47a6a;
                fill = 0x38201d;
              }
            } else if (placedCat) {
              border = 0xd6c29f;
              fill = 0x283229;
            }
            st.bg.clear();
            st.bg
              .roundRect(0, 0, st.w, st.h, isYoung ? 12 : 9)
              .fill({ color: fill, alpha: 0.98 })
              .stroke({ color: border, width: draggingItem?.id === st.id ? 2.4 : 1.5 });
          }
        };

        recomputeTargets(placementsRef.current);
        for (const st of itemStates) {
          st.card.x = st.targetX;
          st.card.y = st.targetY;
        }
        redrawVisuals();

        // Smooth spring interpolation toward slot targets at 60fps
        pixiApp.ticker.add(() => {
          recomputeTargets(placementsRef.current);
          for (const st of itemStates) {
            if (draggingItem?.id === st.id) continue;
            st.card.x += (st.targetX - st.card.x) * 0.24;
            st.card.y += (st.targetY - st.card.y) * 0.24;
          }
          redrawVisuals();
        });

        // Zoom-safe pointer conversion via bounding rect -> logical coordinate space
        const toLogicalPoint = (ev: PointerEvent) => {
          const rect = pixiApp.canvas.getBoundingClientRect();
          const sx = rect.width > 0 ? LOGICAL_W / rect.width : 1;
          const sy = rect.height > 0 ? LOGICAL_H / rect.height : 1;
          return {
            x: (ev.clientX - rect.left) * sx,
            y: (ev.clientY - rect.top) * sy,
          };
        };

        const onPointerDown = (ev: PointerEvent) => {
          if (!interactiveRef.current) return;
          ev.stopPropagation();
          const pt = toLogicalPoint(ev);
          // Hit-test topmost card first
          for (let i = itemStates.length - 1; i >= 0; i--) {
            const st = itemStates[i];
            if (
              pt.x >= st.card.x &&
              pt.x <= st.card.x + st.w &&
              pt.y >= st.card.y &&
              pt.y <= st.card.y + st.h
            ) {
              draggingItem = st;
              dragOffsetX = pt.x - st.card.x;
              dragOffsetY = pt.y - st.card.y;
              dragStartX = pt.x;
              dragStartY = pt.y;
              cardsLayer.setChildIndex(st.card, cardsLayer.children.length - 1);
              pixiApp.canvas.setPointerCapture?.(ev.pointerId);
              break;
            }
          }
        };

        const onPointerMove = (ev: PointerEvent) => {
          if (!draggingItem) return;
          ev.stopPropagation();
          const pt = toLogicalPoint(ev);
          draggingItem.card.x = Math.max(
            4,
            Math.min(LOGICAL_W - draggingItem.w - 4, pt.x - dragOffsetX),
          );
          draggingItem.card.y = Math.max(
            4,
            Math.min(LOGICAL_H - draggingItem.h - 4, pt.y - dragOffsetY),
          );

          const cx = draggingItem.card.x + draggingItem.w / 2;
          const cy = draggingItem.card.y + draggingItem.h / 2;
          const hit = bucketBoxes.find(
            (b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h,
          );
          hoveredBucketId = hit ? hit.id : null;
        };

        const finishDrag = (ev: PointerEvent) => {
          if (!draggingItem) return;
          const pt = toLogicalPoint(ev);
          const movedDist = Math.hypot(pt.x - dragStartX, pt.y - dragStartY);
          const st = draggingItem;
          draggingItem = null;
          hoveredBucketId = null;

          const cx = st.card.x + st.w / 2;
          const cy = st.card.y + st.h / 2;
          const hit = bucketBoxes.find(
            (b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h,
          );

          setPreviewSubmitted(false);
          if (movedDist < 5 && placementsRef.current[st.id]) {
            // Simple click on a placed card returns it cleanly to tray
            setPlacements((prev) => {
              const next = { ...prev };
              delete next[st.id];
              return next;
            });
          } else if (hit) {
            setPlacements((prev) => ({ ...prev, [st.id]: hit.id }));
          } else {
            setPlacements((prev) => {
              if (!prev[st.id]) return prev;
              const next = { ...prev };
              delete next[st.id];
              return next;
            });
          }
        };

        pixiApp.canvas.addEventListener("pointerdown", onPointerDown);
        pixiApp.canvas.addEventListener("pointermove", onPointerMove);
        pixiApp.canvas.addEventListener("pointerup", finishDrag);
        pixiApp.canvas.addEventListener("pointercancel", finishDrag);

        detachCanvasListeners = () => {
          pixiApp.canvas.removeEventListener("pointerdown", onPointerDown);
          pixiApp.canvas.removeEventListener("pointermove", onPointerMove);
          pixiApp.canvas.removeEventListener("pointerup", finishDrag);
          pixiApp.canvas.removeEventListener("pointercancel", finishDrag);
        };
      } catch (err) {
        if (!disposed) {
          setPixiError(
            err instanceof Error ? err.message : "Interactive game scene failed to initialize",
          );
        }
      }
    };

    void setupPixi();

    return () => {
      disposed = true;
      detachCanvasListeners?.();
      if (app) {
        app.destroy(true);
      }
    };
  }, [config.categories, config.items, config.mode, densityMode]);

  const placedCount = Object.keys(placements).length;
  const totalItems = config.items?.length ?? 0;

  return (
    <div className="flex h-full flex-col justify-between gap-2 p-3 text-foreground">
      {config.instructions && (
        <p className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground">
          {config.instructions}
        </p>
      )}

      {/* PixiJS v8 Interactive Scene Host */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-background">
        {pixiError ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-muted-foreground">
            <p className="font-medium text-destructive">Interactive renderer unavailable</p>
            <p className="mt-1">{pixiError}</p>
          </div>
        ) : (
          <div ref={hostRef} className="h-full w-full" />
        )}
      </div>

      {/* Footer Actions & Result Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="text-xs text-muted-foreground">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-primary">
              Preview Score: {previewResult.score} / {previewResult.maxScore} (
              {previewResult.correctCount}/{previewResult.totalCount})
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-primary">
              Submitted Score: {latestResponse.score} /{" "}
              {latestResponse.max_score} · Attempt #{latestResponse.attempt_number}
            </span>
          ) : (
            <span>
              {placedCount} / {totalItems} sorted
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {config.allow_retry && state === "active" && (
            <button
              type="button"
              onClick={() => {
                setPlacements({});
                setPreviewSubmitted(false);
                startedAtRef.current = Date.now();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          {state === "active" && canSubmit && (
            <button
              type="button"
              disabled={isDisabled || placedCount === 0}
              onClick={() => {
                if (mode === "preview") setPreviewSubmitted(true);
                onSubmit?.(
                  placements,
                  Math.max(0, Date.now() - startedAtRef.current),
                );
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Checking..." : "Check Answers"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
