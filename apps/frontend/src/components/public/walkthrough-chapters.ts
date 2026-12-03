export interface WalkthroughChapter {
  id: string;
  label: string;
  caption: string;
}

export const WHITEBOARD_CHAPTERS: WalkthroughChapter[] = [
  {
    id: "overview",
    label: "1. Studio Overview",
    caption: "Math graphing, equations, geometry tools, ELA tiles, and live cursors on one board.",
  },
  {
    id: "math-ink",
    label: "2. Live Math & Ink",
    caption: "Draw smooth freehand ink over live coordinate graphs, math equations, and fraction bars.",
  },
  {
    id: "primitives",
    label: "3. Geometry, Charts & ELA",
    caption: "Drop typed protractors, rulers, concept flowcharts, and read-aloud grammar tiles.",
  },
  {
    id: "live-collab",
    label: "4. Surfaces & Live Class",
    caption: "Flip between Warm Paper and Chalkboard with auto-adapted ink and live learner workspaces.",
  },
];

export const LESSON_CHAPTERS: WalkthroughChapter[] = [
  {
    id: "outline-blocks",
    label: "1. Outline & Typed Blocks",
    caption: "Two-level curriculum pacing with formatted math, worked examples, and private teacher notes.",
  },
  {
    id: "version-attachments",
    label: "2. Immutable Versions & PDFs",
    caption: "Publish immutable v1/v2 snapshots and attach scanned reference PDFs cleanly.",
  },
  {
    id: "live-handoff",
    label: "3. 1-Click Live Delivery",
    caption: "Pin a published lesson version to a live classroom without overwriting source prep.",
  },
];

export const GAME_CHAPTERS: WalkthroughChapter[] = [
  {
    id: "mastery-summit",
    label: "1. Mastery Summit",
    caption: "Animated climb where accurate answers move learners up the summit in real time.",
  },
  {
    id: "team-battle",
    label: "2. Team Battle & Streaks",
    caption: "Live classroom team competition with streaks, Redemption Rounds, and safe templates.",
  },
  {
    id: "join-review",
    label: "3. Join Code & Mastery Review",
    caption: "Share a 6-character join code and inspect server-validated accuracy per learner.",
  },
];
