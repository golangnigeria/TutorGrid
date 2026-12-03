import { useEffect, useMemo, useRef, useState } from "react";
import { Application, Container, Graphics, Text } from "pixi.js";
import { RotateCcw, Send } from "lucide-react";
import type {
  ActivityResponseRecord,
  ActivityRunState,
  MemoryMatchConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { evaluatePreviewMemoryMatch } from "./contracts";

interface PixiMemoryMatchPlayerProps {
  config: MemoryMatchConfig;
  densityMode: DensityMode;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  onSubmit?: (
    matchedPairs: [string, string][],
    moves: number,
    durationMs: number,
  ) => void;
}

interface PlayCard {
  cardId: string;
  label: string;
  pairId?: string;
  side: "a" | "b";
}

const LOGICAL_W = 580;
const LOGICAL_H = 316;

export function PixiMemoryMatchPlayer({
  config,
  densityMode,
  state,
  mode,
  canSubmit,
  submitting = false,
  latestResponse,
  onSubmit,
}: PixiMemoryMatchPlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const startedAtRef = useRef(Date.now());
  const [pixiError, setPixiError] = useState<string | null>(null);
  const [moves, setMoves] = useState(0);
  const [matchedPairs, setMatchedPairs] = useState<[string, string][]>(
    () => latestResponse?.response?.matched_pairs ?? [],
  );
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  const cards = useMemo<PlayCard[]>(() => {
    if (config.cards && config.cards.length > 0) {
      return config.cards.map((c) => ({
        cardId: c.card_id,
        label: c.label,
        side: c.side,
      }));
    }
    const built: PlayCard[] = [];
    for (const p of config.pairs ?? []) {
      built.push(
        { cardId: `${p.id}:a`, label: p.card_a, pairId: p.id, side: "a" },
        { cardId: `${p.id}:b`, label: p.card_b, pairId: p.id, side: "b" },
      );
    }
    // Deterministic interleaved order for teacher preview
    return built.sort((x, y) => {
      const hx = (x.cardId.charCodeAt(0) * 31 + x.label.length * 17) % 97;
      const hy = (y.cardId.charCodeAt(0) * 31 + y.label.length * 17) % 97;
      return hx - hy;
    });
  }, [config.cards, config.pairs]);

  const matchedCardSet = useMemo(() => {
    const s = new Set<string>();
    for (const [a, b] of matchedPairs) {
      s.add(a);
      s.add(b);
    }
    return s;
  }, [matchedPairs]);

  const flippedRef = useRef<string[]>(flippedIds);
  flippedRef.current = flippedIds;
  const matchedSetRef = useRef<Set<string>>(matchedCardSet);
  matchedSetRef.current = matchedCardSet;

  const isDisabled =
    state !== "active" ||
    !canSubmit ||
    submitting ||
    (!config.allow_retry &&
      (mode === "preview" ? previewSubmitted : Boolean(latestResponse)));
  const interactiveRef = useRef(!isDisabled);
  interactiveRef.current = !isDisabled;

  const totalPairs = Math.max(1, Math.floor(cards.length / 2));
  const previewResult = useMemo(
    () => evaluatePreviewMemoryMatch(config, matchedPairs.length),
    [config, matchedPairs.length],
  );

  const handleCardFlip = (cardId: string) => {
    if (!interactiveRef.current) return;
    if (matchedSetRef.current.has(cardId)) return;
    if (flippedRef.current.includes(cardId)) return;
    if (flippedRef.current.length >= 2) return;

    const nextFlipped = [...flippedRef.current, cardId];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const [idA, idB] = nextFlipped;
      const cardA = cards.find((c) => c.cardId === idA);
      const cardB = cards.find((c) => c.cardId === idB);

      // In teacher preview (pairId known), check instant match; in redacted live mode,
      // allow learners to lock pairs they believe match (different sides a/b) and verify on Go server.
      const isMatch =
        cardA?.pairId && cardB?.pairId
          ? cardA.pairId === cardB.pairId
          : Boolean(cardA && cardB && cardA.side !== cardB.side);

      if (isMatch) {
        window.setTimeout(() => {
          setMatchedPairs((prev) => [...prev, [idA, idB]]);
          setFlippedIds([]);
        }, 380);
      } else {
        window.setTimeout(() => {
          setFlippedIds([]);
        }, 720);
      }
    }
  };

  const handleFlipRef = useRef(handleCardFlip);
  handleFlipRef.current = handleCardFlip;

  // PixiJS v8 animated card grid
  useEffect(() => {
    const containerEl = hostRef.current;
    if (!containerEl) return;

    let disposed = false;
    let app: Application | null = null;

    const isYoung = densityMode === "early_learners" || densityMode === "primary";
    const cols = cards.length <= 6 ? 3 : 4;
    const rows = Math.max(2, Math.ceil(cards.length / cols));
    const padX = 16;
    const padY = 14;
    const gap = 10;
    const cardW = (LOGICAL_W - padX * 2 - gap * (cols - 1)) / cols;
    const cardH = Math.min(92, (LOGICAL_H - padY * 2 - gap * (rows - 1)) / rows);

    interface CardVisual {
      card: PlayCard;
      root: Container;
      bg: Graphics;
      labelText: Text;
      backText: Text;
      scaleAnim: number;
    }

    const visuals: CardVisual[] = [];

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
        containerEl.innerHTML = "";
        const canvas = pixiApp.canvas;
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.style.display = "block";
        canvas.style.borderRadius = "12px";
        containerEl.appendChild(canvas);

        // Subtle alpine grid background
        const bgGrid = new Graphics();
        bgGrid.rect(0, 0, LOGICAL_W, LOGICAL_H).fill(0x101411);
        for (let x = 24; x < LOGICAL_W; x += 40) {
          bgGrid.moveTo(x, 0).lineTo(x, LOGICAL_H).stroke({ color: 0xf3f0e8, alpha: 0.03, width: 1 });
        }
        pixiApp.stage.addChild(bgGrid);

        cards.forEach((card, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = padX + col * (cardW + gap) + cardW / 2;
          const cy = padY + row * (cardH + gap) + cardH / 2;

          const root = new Container();
          root.x = cx;
          root.y = cy;
          root.eventMode = "static";
          root.cursor = "pointer";

          const bg = new Graphics();
          root.addChild(bg);

          const backText = new Text({
            text: card.side === "a" ? "A" : "B",
            style: {
              fontFamily: '"Plus Jakarta Sans", Inter, sans-serif',
              fontSize: isYoung ? 22 : 18,
              fontWeight: "600",
              fill: card.side === "a" ? 0x8faf94 : 0xd6c29f,
            },
          });
          backText.anchor.set(0.5);
          root.addChild(backText);

          const labelText = new Text({
            text: card.label,
            style: {
              fontFamily: "Inter, sans-serif",
              fontSize: isYoung ? 13 : 11,
              fontWeight: "600",
              fill: 0xf3f0e8,
              align: "center",
              wordWrap: true,
              wordWrapWidth: cardW - 16,
            },
          });
          labelText.anchor.set(0.5);
          labelText.visible = false;
          root.addChild(labelText);

          root.on("pointerdown", () => {
            handleFlipRef.current(card.cardId);
          });

          pixiApp.stage.addChild(root);
          visuals.push({ card, root, bg, labelText, backText, scaleAnim: 1 });
        });

        pixiApp.ticker.add(() => {
          if (disposed) return;
          const flippedNow = flippedRef.current;
          const matchedNow = matchedSetRef.current;

          for (const v of visuals) {
            const isMatched = matchedNow.has(v.card.cardId);
            const isRevealed = isMatched || flippedNow.includes(v.card.cardId);
            const targetScale = isRevealed ? 1.03 : 1.0;
            v.scaleAnim += (targetScale - v.scaleAnim) * 0.22;
            v.root.scale.set(v.scaleAnim);

            v.bg.clear();
            const fill = isMatched
              ? 0x203226
              : isRevealed
                ? 0x222b24
                : 0x181f1a;
            const stroke = isMatched
              ? 0x8faf94
              : isRevealed
                ? 0xd6c29f
                : v.card.side === "a"
                  ? 0x455849
                  : 0x5c5342;

            v.bg
              .roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 11)
              .fill(fill)
              .stroke({ color: stroke, width: isMatched || isRevealed ? 2 : 1.2, alpha: 0.92 });

            v.labelText.visible = isRevealed;
            v.backText.visible = !isRevealed;
          }
        });
      } catch (err) {
        if (!disposed) {
          setPixiError(
            err instanceof Error ? err.message : "Unable to initialize interactive memory board.",
          );
        }
      }
    };

    void mount();
    return () => {
      disposed = true;
      if (app) {
        app.destroy(true, { children: true });
      }
    };
  }, [cards, densityMode]);

  const handleReset = () => {
    setMatchedPairs([]);
    setFlippedIds([]);
    setMoves(0);
    setPreviewSubmitted(false);
    startedAtRef.current = Date.now();
  };

  const handleSubmit = () => {
    if (isDisabled) return;
    if (mode === "preview") setPreviewSubmitted(true);
    onSubmit?.(matchedPairs, moves, Math.max(0, Date.now() - startedAtRef.current));
  };

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 overflow-y-auto p-3 text-foreground">
      <div className="space-y-2.5">
        {config.instructions && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            <span>{config.instructions}</span>
            <span className="tabular-nums text-[11px] text-ochre">
              {matchedPairs.length}/{totalPairs} pairs · {moves} moves
            </span>
          </div>
        )}

        {pixiError ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {cards.map((c) => {
              const isMatched = matchedCardSet.has(c.cardId);
              const isFlipped = isMatched || flippedIds.includes(c.cardId);
              return (
                <button
                  key={c.cardId}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleCardFlip(c.cardId)}
                  className={`min-h-16 cursor-pointer rounded-xl border p-2 text-xs font-medium transition-colors ${
                    isMatched
                      ? "border-primary bg-primary/20 text-foreground"
                      : isFlipped
                        ? "border-ochre bg-secondary text-foreground"
                        : "border-border bg-card text-muted-foreground"
                  }`}
                >
                  {isFlipped ? c.label : c.side === "a" ? "Card A" : "Card B"}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            ref={hostRef}
            className="aspect-[580/316] w-full overflow-hidden rounded-xl border border-border bg-background"
          />
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <div className="text-xs text-muted-foreground">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-primary">
              Preview Score: {previewResult.score} / {previewResult.maxScore} ({matchedPairs.length}/{totalPairs} pairs)
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-primary">
              Submitted Score: {latestResponse.score} / {latestResponse.max_score} · Attempt #
              {latestResponse.attempt_number}
            </span>
          ) : (
            <span>Click an A card and a B card to pair concepts.</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {config.allow_retry && state === "active" && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          {state === "active" && canSubmit && (
            <button
              type="button"
              disabled={isDisabled || matchedPairs.length === 0}
              onClick={handleSubmit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Checking..." : "Submit Pairs"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

