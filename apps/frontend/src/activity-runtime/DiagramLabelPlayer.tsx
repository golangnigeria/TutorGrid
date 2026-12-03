import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, MapPin, RotateCcw, Send, XCircle } from "lucide-react";
import type {
  ActivityResponseRecord,
  ActivityRunState,
  DiagramLabelConfig,
  DiagramPresetId,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { getResourceDownloadURL } from "@/lib/resources";
import { evaluatePreviewDiagramLabel } from "./contracts";

interface DiagramLabelPlayerProps {
  config: DiagramLabelConfig;
  densityMode: DensityMode;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  onSubmit?: (labels: Record<string, string>, durationMs: number) => void;
}

export function DiagramPresetBackdrop({ preset }: { preset: DiagramPresetId }) {
  switch (preset) {
    case "plant_cell":
      return (
        <svg viewBox="0 0 600 340" className="h-full w-full" aria-label="Plant Cell diagram">
          <rect width="600" height="340" fill="#101411" />
          {/* Rigid Cell Wall */}
          <rect x="46" y="28" width="508" height="284" rx="44" fill="#1B2920" stroke="#8FAF94" strokeWidth="7" />
          {/* Cell Membrane */}
          <rect x="62" y="44" width="476" height="252" rx="34" fill="#16211A" stroke="#D6C29F" strokeWidth="2.5" strokeDasharray="6 4" />
          {/* Central Vacuole */}
          <ellipse cx="410" cy="195" rx="95" ry="62" fill="#23373B" stroke="#7AAED6" strokeWidth="2.5" />
          {/* Nucleus */}
          <circle cx="285" cy="142" r="46" fill="#2F2A38" stroke="#D6C29F" strokeWidth="3" />
          <circle cx="285" cy="142" r="16" fill="#D6C29F" opacity="0.45" />
          {/* Chloroplasts */}
          <ellipse cx="155" cy="215" rx="36" ry="18" transform="rotate(-18 155 215)" fill="#2D4A36" stroke="#8FAF94" strokeWidth="2.5" />
          <ellipse cx="178" cy="110" rx="30" ry="15" transform="rotate(14 178 110)" fill="#2D4A36" stroke="#8FAF94" strokeWidth="2" />
          <ellipse cx="385" cy="88" rx="30" ry="15" transform="rotate(-8 385 88)" fill="#2D4A36" stroke="#8FAF94" strokeWidth="2" />
          {/* Mitochondrion */}
          <ellipse cx="265" cy="242" rx="34" ry="16" fill="#3D2B24" stroke="#D47A6A" strokeWidth="2" />
          <path d="M242 242 Q252 232 262 242 T284 242" fill="none" stroke="#D47A6A" strokeWidth="1.8" />
        </svg>
      );
    case "water_cycle":
      return (
        <svg viewBox="0 0 600 340" className="h-full w-full" aria-label="Water Cycle diagram">
          <rect width="600" height="340" fill="#101411" />
          {/* Sun */}
          <circle cx="95" cy="68" r="28" fill="#D6C29F" opacity="0.85" />
          {/* Cloud */}
          <path d="M360 72 Q382 46 414 58 Q444 42 468 68 Q494 74 484 96 L354 96 Q342 82 360 72 Z" fill="#2A3431" stroke="#A6B0A8" strokeWidth="2.5" />
          {/* Mountain & Land */}
          <polygon points="310,275 435,125 565,275" fill="#1D2A21" stroke="#8FAF94" strokeWidth="2.5" />
          {/* Ocean */}
          <rect x="0" y="258" width="600" height="82" fill="#182C33" />
          <path d="M0 262 Q60 252 120 262 T240 262 T360 262 T480 262 T600 262" fill="none" stroke="#7AAED6" strokeWidth="2.5" />
          {/* Evaporation arrows */}
          <path d="M165 245 Q155 190 175 145" fill="none" stroke="#D6C29F" strokeWidth="2.5" strokeDasharray="5 5" />
          <path d="M210 245 Q200 190 220 145" fill="none" stroke="#D6C29F" strokeWidth="2.5" strokeDasharray="5 5" />
          {/* Rain drops */}
          <line x1="395" y1="106" x2="388" y2="132" stroke="#7AAED6" strokeWidth="2.5" />
          <line x1="428" y1="106" x2="421" y2="132" stroke="#7AAED6" strokeWidth="2.5" />
          <line x1="460" y1="106" x2="453" y2="132" stroke="#7AAED6" strokeWidth="2.5" />
        </svg>
      );
    case "human_heart":
      return (
        <svg viewBox="0 0 600 340" className="h-full w-full" aria-label="Human Heart diagram">
          <rect width="600" height="340" fill="#101411" />
          {/* Aorta arch */}
          <path d="M275 110 C275 42 355 42 355 115" fill="none" stroke="#D47A6A" strokeWidth="20" strokeLinecap="round" />
          {/* Vena cava */}
          <rect x="218" y="65" width="24" height="72" rx="10" fill="#5D88A8" />
          {/* Four chambers */}
          <path d="M195 145 C195 95 295 95 300 155 C305 95 405 95 405 145 C405 225 320 282 300 300 C280 282 195 225 195 145 Z" fill="#2A1C1C" stroke="#D47A6A" strokeWidth="3.5" />
          <line x1="300" y1="140" x2="300" y2="294" stroke="#F3F0E8" strokeWidth="2" strokeDasharray="5 4" opacity="0.45" />
          <line x1="205" y1="190" x2="395" y2="190" stroke="#F3F0E8" strokeWidth="2" strokeDasharray="5 4" opacity="0.45" />
        </svg>
      );
    case "coordinate_quadrants":
      return (
        <svg viewBox="0 0 600 340" className="h-full w-full" aria-label="Coordinate Plane diagram">
          <rect width="600" height="340" fill="#101411" />
          {Array.from({ length: 14 }).map((_, i) => (
            <line key={`vx-${i}`} x1={40 + i * 40} y1={20} x2={40 + i * 40} y2={320} stroke="#F3F0E8" strokeOpacity="0.08" />
          ))}
          {Array.from({ length: 8 }).map((_, i) => (
            <line key={`hy-${i}`} x1={20} y1={30 + i * 40} x2={580} y2={30 + i * 40} stroke="#F3F0E8" strokeOpacity="0.08" />
          ))}
          <line x1="300" y1="18" x2="300" y2="322" stroke="#8FAF94" strokeWidth="3" />
          <line x1="20" y1="170" x2="580" y2="170" stroke="#8FAF94" strokeWidth="3" />
          <circle cx="300" cy="170" r="5" fill="#D6C29F" />
        </svg>
      );
    case "solar_system":
      return (
        <svg viewBox="0 0 600 340" className="h-full w-full" aria-label="Solar System diagram">
          <rect width="600" height="340" fill="#101411" />
          <circle cx="60" cy="170" r="46" fill="#D6C29F" opacity="0.9" />
          {[120, 185, 255, 330, 425, 515].map((rx) => (
            <ellipse key={rx} cx="60" cy="170" rx={rx} ry={rx * 0.44} fill="none" stroke="#F3F0E8" strokeOpacity="0.12" strokeDasharray="4 4" />
          ))}
          <circle cx="180" cy="170" r="9" fill="#A6B0A8" />
          <circle cx="245" cy="170" r="13" fill="#D6C29F" />
          <circle cx="315" cy="170" r="14" fill="#7AAED6" />
          <circle cx="390" cy="170" r="11" fill="#D47A6A" />
          <circle cx="485" cy="170" r="24" fill="#C49A6C" />
          <ellipse cx="485" cy="170" rx="38" ry="10" fill="none" stroke="#D6C29F" strokeWidth="2.5" opacity="0.7" />
        </svg>
      );
    default:
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#101411] text-xs text-[#A6B0A8]">
          Custom Workspace Diagram
        </div>
      );
  }
}

export function DiagramLabelPlayer({
  config,
  densityMode,
  state,
  mode,
  canSubmit,
  submitting = false,
  latestResponse,
  onSubmit,
}: DiagramLabelPlayerProps) {
  const [labels, setLabels] = useState<Record<string, string>>(
    () => latestResponse?.response?.labels ?? {},
  );
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const [customImgUrl, setCustomImgUrl] = useState<string | null>(null);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (latestResponse?.response?.labels) {
      setLabels(latestResponse.response.labels);
    }
  }, [latestResponse?.id, latestResponse?.response?.labels]);

  useEffect(() => {
    if (config.diagram_preset !== "custom_image" || !config.background_resource_id) {
      setCustomImgUrl(null);
      return;
    }
    let cancelled = false;
    void getResourceDownloadURL(config.background_resource_id)
      .then((res) => {
        if (!cancelled) setCustomImgUrl(res.download_url);
      })
      .catch(() => {
        if (!cancelled) setCustomImgUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [config.background_resource_id, config.diagram_preset]);

  const labelBank = useMemo(() => {
    if (config.label_bank && config.label_bank.length > 0) return config.label_bank;
    const pool = [
      ...(config.pins ?? []).map((p) => p.correct_label ?? "").filter(Boolean),
      ...(config.distractor_labels ?? []),
    ];
    return Array.from(new Set(pool)).sort((a, b) => a.localeCompare(b));
  }, [config.distractor_labels, config.label_bank, config.pins]);

  const previewResult = useMemo(
    () => evaluatePreviewDiagramLabel(config, labels),
    [config, labels],
  );

  const isYoung = densityMode === "early_learners" || densityMode === "primary";
  const isDisabled =
    state !== "active" ||
    !canSubmit ||
    submitting ||
    (!config.allow_retry &&
      (mode === "preview" ? previewSubmitted : Boolean(latestResponse)));

  const showFeedback =
    state === "reviewing" ||
    (mode === "preview" && previewSubmitted) ||
    (mode === "live" && Boolean(latestResponse));

  const handlePinClick = (pinId: string) => {
    if (isDisabled) return;
    if (selectedLabel) {
      setPreviewSubmitted(false);
      setLabels((prev) => ({ ...prev, [pinId]: selectedLabel }));
      setSelectedLabel(null);
      return;
    }
    if (labels[pinId]) {
      setPreviewSubmitted(false);
      setLabels((prev) => {
        const copy = { ...prev };
        delete copy[pinId];
        return copy;
      });
    }
  };

  const handleReset = () => {
    setLabels({});
    setSelectedLabel(null);
    setPreviewSubmitted(false);
    startedAtRef.current = Date.now();
  };

  const handleSubmit = () => {
    if (isDisabled) return;
    if (mode === "preview") setPreviewSubmitted(true);
    onSubmit?.(labels, Math.max(0, Date.now() - startedAtRef.current));
  };

  const placedCount = Object.keys(labels).length;

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 overflow-y-auto p-3 text-[#F3F0E8]">
      <div className="space-y-2.5">
        {config.instructions && (
          <div className="rounded-xl border border-white/10 bg-[#101411]/65 px-3 py-2 text-xs text-[#A6B0A8]">
            {config.instructions}
          </div>
        )}

        {/* Label Bank */}
        <div className="rounded-xl border border-[#8FAF94]/25 bg-[#101411]/70 p-2.5">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8FAF94]">
            1. Pick a Label → 2. Click a Numbered Hotspot Pin
          </p>
          <div className="flex flex-wrap gap-1.5">
            {labelBank.map((lbl) => {
              const active = selectedLabel === lbl;
              const used = Object.values(labels).includes(lbl);
              return (
                <button
                  key={lbl}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => setSelectedLabel(active ? null : lbl)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 font-medium transition-colors disabled:cursor-default ${
                    isYoung ? "text-xs" : "text-[11px]"
                  } ${
                    active
                      ? "border-[#D6C29F] bg-[#D6C29F]/25 text-[#F3F0E8]"
                      : used
                        ? "border-[#8FAF94]/40 bg-[#8FAF94]/15 text-[#8FAF94]"
                        : "border-white/14 bg-[#181F1A] text-[#F3F0E8] hover:border-[#8FAF94]/50"
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Diagram Stage with Hotspot Pins */}
        <div className="relative aspect-[600/340] w-full overflow-hidden rounded-xl border border-white/12 bg-[#101411]">
          {config.diagram_preset === "custom_image" && customImgUrl ? (
            <img
              src={customImgUrl}
              alt="Custom educational diagram"
              className="h-full w-full object-contain"
            />
          ) : (
            <DiagramPresetBackdrop preset={config.diagram_preset} />
          )}

          {(config.pins ?? []).map((pin, idx) => {
            const placed = labels[pin.id];
            const verdict =
              showFeedback && pin.correct_label
                ? placed?.toLowerCase() === pin.correct_label.toLowerCase()
                : null;

            return (
              <button
                key={pin.id}
                type="button"
                disabled={isDisabled}
                onClick={() => handlePinClick(pin.id)}
                title={pin.hint || `Hotspot ${idx + 1}`}
                style={{
                  left: `${pin.x_percent}%`,
                  top: `${pin.y_percent}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-transform hover:scale-105 disabled:cursor-default ${
                  verdict === true
                    ? "border-[#8FAF94] bg-[#18291E]/95 text-[#C9E4CE]"
                    : verdict === false
                      ? "border-[#D47A6A] bg-[#2E1818]/95 text-[#F4C2C2]"
                      : placed
                        ? "border-[#D6C29F] bg-[#181F1A]/95 text-[#F3F0E8]"
                        : selectedLabel
                          ? "animate-pulse border-[#D6C29F] bg-[#D6C29F]/25 text-[#F3F0E8]"
                          : "border-[#8FAF94]/70 bg-[#101411]/90 text-[#8FAF94]"
                }`}
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span>{placed ? `${idx + 1}. ${placed}` : `${idx + 1}`}</span>
                  {verdict === true && <CheckCircle2 className="h-3 w-3 text-[#8FAF94]" />}
                  {verdict === false && <XCircle className="h-3 w-3 text-[#D47A6A]" />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Review key if reviewing */}
        {showFeedback && (config.pins ?? []).some((p) => p.correct_label) && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(config.pins ?? []).map((p, idx) => (
              <span
                key={p.id}
                className="rounded-lg border border-white/10 bg-[#101411]/70 px-2 py-1 text-[#A6B0A8]"
              >
                <strong className="text-[#8FAF94]">{idx + 1}:</strong> {p.correct_label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
        <div className="text-xs text-[#A6B0A8]">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-[#8FAF94]">
              Preview Score: {previewResult.score} / {previewResult.maxScore} (
              {previewResult.correctCount}/{previewResult.totalCount})
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-[#8FAF94]">
              Submitted Score: {latestResponse.score} / {latestResponse.max_score} · Attempt #
              {latestResponse.attempt_number}
            </span>
          ) : (
            <span>
              {placedCount} / {config.pins?.length ?? 0} hotspots labeled
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {config.allow_retry && state === "active" && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/12 bg-[#101411]/70 px-2.5 py-1.5 text-[11px] text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          {state === "active" && canSubmit && (
            <button
              type="button"
              disabled={isDisabled || placedCount === 0}
              onClick={handleSubmit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Checking..." : "Submit Labels"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
