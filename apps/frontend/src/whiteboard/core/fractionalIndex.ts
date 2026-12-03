/**
 * Deterministic base-62 lexicographic fractional indexing for TutorGrid whiteboard-core.
 * Used for page order_key and object z-order order_key (compatible with Slice 5d Go Collaboration Core).
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const MID_DIGIT = DIGITS[Math.floor(BASE / 2)]; // 'V'

function digitIndex(ch: string): number {
  const idx = DIGITS.indexOf(ch);
  return idx >= 0 ? idx : 0;
}

/**
 * Generates a lexicographically ordered key strictly between `prev` and `next`.
 * Passing `null` or `undefined` means open-ended start or end of the list.
 */
export function generateKeyBetween(
  prev?: string | null,
  next?: string | null,
): string {
  const a = prev ?? "";
  const b = next ?? "";

  if (a === "" && b === "") {
    return "a0";
  }

  if (a !== "" && b !== "" && a >= b) {
    // Fallback if caller passes equal/inverted keys: append a midpoint suffix to `a`.
    return `${a}${MID_DIGIT}`;
  }

  if (a === "") {
    // Insert strictly before `b`
    for (let i = 0; i < b.length; i++) {
      const bi = digitIndex(b[i]);
      if (bi > 1) {
        return b.slice(0, i) + DIGITS[Math.floor(bi / 2)];
      }
      if (bi === 1) {
        return b.slice(0, i) + DIGITS[0] + MID_DIGIT;
      }
    }
    return `0${b}`;
  }

  if (b === "") {
    // Append strictly after `a`
    const lastIdx = digitIndex(a[a.length - 1]);
    if (lastIdx < BASE - 2) {
      return a.slice(0, -1) + DIGITS[lastIdx + 1];
    }
    return `${a}${MID_DIGIT}`;
  }

  // Find first differing position between a and b
  const maxLen = Math.max(a.length, b.length);
  let prefix = "";
  for (let i = 0; i < maxLen; i++) {
    const ai = i < a.length ? digitIndex(a[i]) : 0;
    const bi = i < b.length ? digitIndex(b[i]) : BASE;

    if (ai === bi) {
      prefix += i < a.length ? a[i] : DIGITS[0];
      continue;
    }

    if (bi - ai > 1) {
      return prefix + DIGITS[Math.floor((ai + bi) / 2)];
    }

    // Adjacent digits: keep `a`'s digit and step into the next position
    prefix += DIGITS[ai];
    for (let j = i + 1; ; j++) {
      const aj = j < a.length ? digitIndex(a[j]) : 0;
      if (aj < BASE - 1) {
        const nextDigit = Math.floor((aj + BASE) / 2);
        return prefix + DIGITS[Math.max(aj + 1, nextDigit)];
      }
      prefix += DIGITS[BASE - 1];
    }
  }

  return `${a}${MID_DIGIT}`;
}

export function generateNKeysBetween(
  prev: string | null | undefined,
  next: string | null | undefined,
  count: number,
): string[] {
  if (count <= 0) return [];
  const keys: string[] = [];
  let cursor = prev ?? null;
  for (let i = 0; i < count; i++) {
    const key = generateKeyBetween(cursor, next ?? null);
    keys.push(key);
    cursor = key;
  }
  return keys;
}

export function sortByOrderKey<T extends { id: string; order_key: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.order_key < b.order_key) return -1;
    if (a.order_key > b.order_key) return 1;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}
