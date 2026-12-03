import nlp from "compromise";
import { createUuid, type EnglishWordTile } from "@/whiteboard/core/schema";

export const POS_BADGE_STYLES: Record<
  string,
  { bg: string; border: string; text: string; short: string }
> = {
  Noun: {
    bg: "rgba(143, 175, 148, 0.22)",
    border: "#8FAF94",
    text: "#C9E4CE",
    short: "N",
  },
  Verb: {
    bg: "rgba(212, 122, 106, 0.22)",
    border: "#D47A6A",
    text: "#F5BFB5",
    short: "V",
  },
  Adjective: {
    bg: "rgba(214, 194, 159, 0.22)",
    border: "#D6C29F",
    text: "#EFE2C9",
    short: "ADJ",
  },
  Adverb: {
    bg: "rgba(178, 142, 199, 0.22)",
    border: "#B28EC7",
    text: "#DEC6EC",
    short: "ADV",
  },
  Pronoun: {
    bg: "rgba(122, 174, 214, 0.22)",
    border: "#7AAED6",
    text: "#BFE0F7",
    short: "PRO",
  },
  Preposition: {
    bg: "rgba(226, 181, 90, 0.2)",
    border: "#E2B55A",
    text: "#F4DB9F",
    short: "PREP",
  },
  Conjunction: {
    bg: "rgba(118, 196, 182, 0.2)",
    border: "#76C4B6",
    text: "#BAEBE2",
    short: "CONJ",
  },
  Determiner: {
    bg: "rgba(166, 176, 168, 0.16)",
    border: "rgba(243, 240, 232, 0.28)",
    text: "#D2DAD4",
    short: "DET",
  },
  Other: {
    bg: "rgba(243, 240, 232, 0.08)",
    border: "rgba(243, 240, 232, 0.2)",
    text: "#A6B0A8",
    short: "WORD",
  },
};

const KNOWN_SYLLABLES: Record<string, string[]> = {
  curious: ["cu", "ri", "ous"],
  beautiful: ["beau", "ti", "ful"],
  quickly: ["quick", "ly"],
  quietly: ["qui", "et", "ly"],
  science: ["sci", "ence"],
  planets: ["plan", "ets"],
  elephant: ["el", "e", "phant"],
  butterfly: ["but", "ter", "fly"],
  equation: ["e", "qua", "tion"],
  fraction: ["frac", "tion"],
  geometry: ["ge", "om", "e", "try"],
  photosynthesis: ["pho", "to", "syn", "the", "sis"],
  ecosystem: ["ec", "o", "sys", "tem"],
  adventure: ["ad", "ven", "ture"],
  wonderful: ["won", "der", "ful"],
  learning: ["learn", "ing"],
  student: ["stu", "dent"],
  teacher: ["teach", "er"],
  reading: ["read", "ing"],
  writing: ["writ", "ing"],
  sentence: ["sen", "tence"],
  grammar: ["gram", "mar"],
  syllable: ["syl", "la", "ble"],
};

/**
 * Deterministic educational English syllable splitter suitable for Pre-K–12 phonics & morphology.
 */
export function splitEnglishSyllables(rawWord: string): string[] {
  const clean = rawWord.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "");
  if (!clean) return [rawWord];
  const lower = clean.toLowerCase();
  if (KNOWN_SYLLABLES[lower]) {
    // Preserve initial capitalization on first syllable
    const mapped = [...KNOWN_SYLLABLES[lower]];
    if (clean[0] && clean[0] === clean[0].toUpperCase()) {
      mapped[0] = mapped[0][0].toUpperCase() + mapped[0].slice(1);
    }
    return mapped;
  }
  if (clean.length <= 3) return [clean];

  // Heuristic vowel-cluster splitting with silent-e protection
  const vowelGroupRe = /[aeiouy]+/gi;
  const matches: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = vowelGroupRe.exec(clean)) !== null) {
    matches.push({ start: m.index, end: m.index + m[0].length });
  }
  if (matches.length <= 1) return [clean];

  // Drop trailing silent 'e' (unless "-le" preceded by consonant, e.g. "table")
  const last = matches[matches.length - 1];
  if (
    matches.length > 1 &&
    last.end === clean.length &&
    lower.endsWith("e") &&
    !lower.endsWith("le") &&
    last.end - last.start === 1
  ) {
    matches.pop();
  }
  if (matches.length <= 1) return [clean];

  const cuts: number[] = [];
  for (let i = 0; i < matches.length - 1; i++) {
    const gapStart = matches[i].end;
    const gapEnd = matches[i + 1].start;
    const consonants = gapEnd - gapStart;
    if (consonants <= 1) {
      cuts.push(gapStart);
    } else {
      cuts.push(gapStart + Math.floor(consonants / 2));
    }
  }

  const syllables: string[] = [];
  let prev = 0;
  for (const cut of cuts) {
    if (cut > prev && cut < clean.length) {
      syllables.push(clean.slice(prev, cut));
      prev = cut;
    }
  }
  if (prev < clean.length) {
    syllables.push(clean.slice(prev));
  }
  return syllables.length > 0 ? syllables : [clean];
}

function classifyCompromiseTags(tags: string[]): string {
  const set = new Set(tags);
  if (set.has("Pronoun")) return "Pronoun";
  if (set.has("Verb") || set.has("Auxiliary") || set.has("Modal")) return "Verb";
  if (set.has("Adjective")) return "Adjective";
  if (set.has("Adverb")) return "Adverb";
  if (set.has("Preposition")) return "Preposition";
  if (set.has("Conjunction")) return "Conjunction";
  if (set.has("Determiner")) return "Determiner";
  if (set.has("Noun") || set.has("ProperNoun")) return "Noun";
  return "Other";
}

interface CompromiseTermJSON {
  text: string;
  tags?: string[];
}

interface CompromiseSentenceJSON {
  terms?: CompromiseTermJSON[];
}

/**
 * Analyzes an English sentence via approved MIT `compromise` into typed grammar & syllable tiles.
 */
export function analyzeEnglishSentence(sentence: string): EnglishWordTile[] {
  const trimmed = sentence.trim();
  if (!trimmed) return [];

  const doc = nlp(trimmed);
  const parsed = doc.json({ terms: { tags: true } }) as CompromiseSentenceJSON[];
  const tiles: EnglishWordTile[] = [];

  for (const sent of parsed) {
    for (const term of sent.terms ?? []) {
      const word = (term.text ?? "").trim();
      if (!word) continue;
      const pos = classifyCompromiseTags(term.tags ?? []);
      tiles.push({
        id: createUuid(),
        text: word,
        pos,
        syllables: splitEnglishSyllables(word),
        highlighted: false,
      });
      if (tiles.length >= 40) return tiles;
    }
  }

  return tiles;
}

/**
 * Speaks a word or sentence aloud using the browser's built-in Web Speech API (zero external API keys).
 */
export function speakEducationalText(text: string, rate = 0.95): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const clean = text.trim();
  if (!clean) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "en-US";
    utterance.rate = Math.max(0.5, Math.min(1.5, rate));
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
