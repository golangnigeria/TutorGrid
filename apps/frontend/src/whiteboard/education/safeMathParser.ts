/**
 * Pure, zero-eval recursive-descent mathematical expression evaluator for TutorGrid's
 * Coordinate Plane graphing engine plus geometry & fraction math utilities.
 */

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

const MAX_EXPR_LENGTH = 120;
const MAX_PARSE_DEPTH = 32;

const ALLOWED_FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  sqrt: Math.sqrt,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
};

function tokenize(raw: string): Token[] | null {
  const input = raw.trim();
  if (!input || input.length > MAX_EXPR_LENGTH) return null;

  // Strip optional leading "y =" or "f(x) ="
  const cleaned = input.replace(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, "");
  if (!cleaned) return null;

  const rawTokens: Token[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotSeen = false;
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        if (cleaned[i] === ".") {
          if (dotSeen) return null;
          dotSeen = true;
        }
        numStr += cleaned[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      rawTokens.push({ type: "number", value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let ident = "";
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
        ident += cleaned[i].toLowerCase();
        i++;
      }
      rawTokens.push({ type: "ident", value: ident });
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      rawTokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      rawTokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      rawTokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      rawTokens.push({ type: "comma" });
      i++;
      continue;
    }
    // Any disallowed character immediately fails
    return null;
  }

  // Insert implicit multiplication tokens (e.g. "2x", "2(x+1)", "(x-1)(x+1)", "x sin(x)")
  const out: Token[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const curr = rawTokens[idx];
    if (out.length > 0) {
      const prev = out[out.length - 1];
      const prevIsValue =
        prev.type === "number" ||
        prev.type === "rparen" ||
        (prev.type === "ident" && !(prev.value in ALLOWED_FUNCTIONS));
      const currStartsValue =
        curr.type === "ident" || curr.type === "lparen" || curr.type === "number";
      if (prevIsValue && currStartsValue) {
        out.push({ type: "op", value: "*" });
      }
    }
    out.push(curr);
  }
  return out;
}

export type CompiledMathFn = (x: number) => number | null;

/**
 * Compiles a safe math expression into a pure evaluator function (or returns null if invalid).
 * Never uses eval() or new Function().
 */
export function compileSafeMathExpression(expr: string): CompiledMathFn | null {
  const tokens = tokenize(expr);
  if (!tokens || tokens.length === 0) return null;

  // Dry-run validate grammar at x = 1
  const evaluate = (x: number): number | null => {
    let pos = 0;
    let depth = 0;

    const parseExpr = (): number => {
      if (++depth > MAX_PARSE_DEPTH) throw new Error("depth");
      let left = parseTerm();
      while (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.type !== "op" || (tok.value !== "+" && tok.value !== "-")) {
          break;
        }
        pos++;
        const right = parseTerm();
        left = tok.value === "+" ? left + right : left - right;
      }
      depth--;
      return left;
    };

    const parseTerm = (): number => {
      let left = parseUnary();
      while (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.type !== "op" || (tok.value !== "*" && tok.value !== "/")) {
          break;
        }
        pos++;
        const right = parseUnary();
        left = tok.value === "*" ? left * right : left / right;
      }
      return left;
    };

    const parseUnary = (): number => {
      if (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.type === "op") {
          if (tok.value === "+") {
            pos++;
            return parseUnary();
          }
          if (tok.value === "-") {
            pos++;
            return -parseUnary();
          }
        }
      }
      return parsePower();
    };

    const parsePower = (): number => {
      const base = parsePrimary();
      if (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.type === "op" && tok.value === "^") {
          pos++;
          const exp = parseUnary();
          return Math.pow(base, exp);
        }
      }
      return base;
    };

    const parsePrimary = (): number => {
      if (pos >= tokens.length) throw new Error("eof");
      const tok = tokens[pos++];
      if (tok.type === "number") return tok.value;
      if (tok.type === "lparen") {
        const val = parseExpr();
        if (pos >= tokens.length || tokens[pos].type !== "rparen") {
          throw new Error("rparen");
        }
        pos++;
        return val;
      }
      if (tok.type === "ident") {
        if (tok.value === "x") return x;
        if (tok.value === "pi") return Math.PI;
        if (tok.value === "e") return Math.E;
        const fn = ALLOWED_FUNCTIONS[tok.value];
        if (!fn) throw new Error("unknown ident");
        if (pos >= tokens.length || tokens[pos].type !== "lparen") {
          throw new Error("fn lparen");
        }
        pos++;
        const arg = parseExpr();
        if (pos >= tokens.length || tokens[pos].type !== "rparen") {
          throw new Error("fn rparen");
        }
        pos++;
        return fn(arg);
      }
      throw new Error("unexpected token");
    };

    try {
      const res = parseExpr();
      if (pos !== tokens.length) return null;
      return Number.isFinite(res) ? res : null;
    } catch {
      return null;
    }
  };

  // Validate syntax on two sample points to catch syntax errors while allowing domain asymptotes (e.g. 1/x at 0)
  const testA = evaluate(1.2345);
  const testB = evaluate(2.7182);
  if (testA === null && testB === null) {
    // Also check negative domain e.g. sqrt(-x)
    const testC = evaluate(-1.5);
    if (testC === null) return null;
  }

  return evaluate;
}

export function evaluateSafeMathExpression(
  expr: string,
  x: number,
): number | null {
  const fn = compileSafeMathExpression(expr);
  return fn ? fn(x) : null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatNumberLineTick(
  value: number,
  mode: "integers" | "fractions" | "decimals",
  denominator = 4,
): string {
  const roundedZero = Math.abs(value) < 1e-9 ? 0 : value;
  if (mode === "integers") {
    return Number.isInteger(roundedZero)
      ? String(roundedZero)
      : roundedZero.toFixed(1).replace(/\.0$/, "");
  }
  if (mode === "decimals") {
    return Number(roundedZero.toFixed(2)).toString();
  }
  // Fractions mode
  const denom = Math.max(2, Math.min(16, Math.round(denominator)));
  const num = Math.round(roundedZero * denom);
  if (num === 0) return "0";
  const g = gcd(num, denom);
  const rn = num / g;
  const rd = denom / g;
  if (rd === 1) return String(rn);
  return `${rn}/${rd}`;
}

export interface PolygonMetrics {
  sideLengths: number[];
  interiorAnglesDeg: number[];
  perimeter: number;
}

/**
 * Computes exact pixel/unit side lengths and interior angles in degrees for an N-vertex polygon.
 */
export function computePolygonMetrics(
  normalizedVertices: readonly number[][],
  width: number,
  height: number,
  unitScale = 40,
): PolygonMetrics {
  const n = normalizedVertices.length;
  if (n < 3) return { sideLengths: [], interiorAnglesDeg: [], perimeter: 0 };

  const pts = normalizedVertices.map(([nx, ny]) => [nx * width, ny * height]);
  const sideLengths: number[] = [];
  let perimeter = 0;

  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / unitScale;
    const rounded = Number(len.toFixed(1));
    sideLengths.push(rounded);
    perimeter += len;
  }

  const interiorAnglesDeg: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const mag1 = Math.hypot(v1x, v1y);
    const mag2 = Math.hypot(v2x, v2y);
    if (mag1 < 1e-6 || mag2 < 1e-6) {
      interiorAnglesDeg.push(0);
      continue;
    }
    const cosTheta = Math.max(
      -1,
      Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)),
    );
    const deg = (Math.acos(cosTheta) * 180) / Math.PI;
    interiorAnglesDeg.push(Number(deg.toFixed(1)));
  }

  return {
    sideLengths,
    interiorAnglesDeg,
    perimeter: Number(perimeter.toFixed(1)),
  };
}
