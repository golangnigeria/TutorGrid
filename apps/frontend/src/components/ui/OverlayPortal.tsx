import type { ReactNode } from "react";
import { createPortal } from "react-dom";

interface OverlayPortalProps {
  children: ReactNode;
}

/**
 * Renders modals, slide-over drawers, and full-screen previews directly under
 * document.body so they never get clipped by inner scroll containers or
 * trapped beneath top/bottom chrome bands.
 */
export function OverlayPortal({ children }: OverlayPortalProps) {
  if (typeof document === "undefined") {
    return null;
  }
  return createPortal(children, document.body);
}
