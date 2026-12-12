/**
 * BUILD-BOOKS — converts the raw pandoc HTML exports of the author's
 * docx books into the site's tutorial JSON (with server-rendered
 * KaTeX HTML) and a normalized HTML source for PDF typesetting.
 *
 * Pipeline (per book):
 *   1. Protect real pandoc math spans  → tokens.
 *   2. Scan remaining text for literal LaTeX the author left in the
 *      manuscript (bracketed display equations, paren-wrapped inline
 *      math, and stripped-backslash fragments like "(mathrm{m})").
 *   3. Split into chapters / sections by heading state machine.
 *   4. Emit:
 *      - public/books/content/{id}/{nn}.json   (KaTeX-rendered HTML)
 *      - src/content/books-data.ts              (static chapter index)
 *      - content/books/norm-{id}.html           (for pandoc → PDF)
 *
 * Run: bun scripts/build-books.ts
 */
import fs from "node:fs";
import path from "node:path";
import katex from "katex";
import { parse, type HTMLElement } from "node-html-parser";

const ROOT = path.resolve(import.meta.dir, "..");
const OUT_CONTENT = path.join(ROOT, "public", "books", "content");
const SRC_CONTENT = path.join(ROOT, "src", "content");

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

type BookConfig = {
  id: string;
  htmlPath: string;
  /** Book 2 preview is captured as an epilogue for book 1 */
  captureNextVolume?: boolean;
};

const BOOKS: BookConfig[] = [
  {
    id: "book00",
    htmlPath: "content/books/book00.html",
  },
  {
    id: "book01",
    htmlPath: "content/books/book01.html",
    captureNextVolume: true,
  },
];

/** LaTeX commands that may take a parenthesised argument directly, e.g.
 *  \sin(x) — the whole construct becomes one math token. They also
 *  appear with their backslash stripped in the manuscript, e.g.
 *  "(mathrm{m})" for \(\mathrm{m}\). */
const COMMAND_WORDS = new Set([
  "mathrm", "mathsf", "mathbf", "mathit", "mathcal", "mathtt", "text",
  "textrm", "textbf", "emph", "sim", "approx", "propto", "frac",
  "dfrac", "tfrac", "sqrt", "times", "cdot", "ldots", "dots", "infty",
  "partial", "nabla", "alpha", "beta", "gamma", "delta", "epsilon",
  "varepsilon", "zeta", "eta", "theta", "vartheta", "iota", "kappa",
  "lambda", "mu", "nu", "xi", "pi", "rho", "varrho", "sigma",
  "varsigma", "tau", "upsilon", "phi", "varphi", "chi", "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon",
  "Phi", "Psi", "Omega", "int", "oint", "sum", "prod", "lim", "log",
  "ln", "exp", "sin", "cos", "tan", "cot", "sec", "csc", "sinh",
  "cosh", "tanh", "arctan", "arcsin", "arccos", "dot", "ddot", "hat",
  "bar", "vec", "tilde", "widehat", "overline", "underline", "pm",
  "mp", "neq", "ne", "leq", "le", "geq", "ge", "ll", "gg", "equiv",
  "cong", "simeq", "left", "right", "langle", "rangle", "lbrack",
  "rbrack", "lfloor", "rfloor", "ell", "Re", "Im", "det", "tr", "arg",
  "max", "min", "sup", "inf", "deg", "hbar", "quad", "qquad",
  "displaystyle", "operatorname", "to", "longrightarrow",
]);

/** Characters allowed inside a candidate math fragment */
const MATH_CHARSET = /^[A-Za-z0-9_,.:()<>=+\[\]\-−=^{}|\s\\/']+$/;

/* ------------------------------------------------------------------ */
/* Math token store                                                    */
/* ------------------------------------------------------------------ */

type MathKind = "inline" | "display";

type MathToken = {
  id: number;
  latex: string;
  source: "omml" | "literal";
};

let stats = {
  ommlSpans: 0,
  ommlEmptyDropped: 0,
  literalBracket: 0,
  literalParen: 0,
  literalSlash: 0,
  katexErrors: 0,
};

function makeTokenStore() {
  const tokens: MathToken[] = [];
  let next = 0;
  return {
    tokens,
    add(latex: string, kind: MathKind, source: MathToken["source"]): string {
      const id = next++;
      tokens.push({ id, latex: latex.trim(), source });
      const marker =
        kind === "display" ? `\u2400D${id}\u2401` : `\u2400I${id}\u2401`;
      return marker;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Entity handling                                                     */
/* ------------------------------------------------------------------ */

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": "\u00a0",
  "&hellip;": "\u2026",
  "&mdash;": "\u2014",
  "&ndash;": "\u2013",
  "&lsquo;": "\u2018",
  "&rsquo;": "\u2019",
  "&ldquo;": "\u201c",
  "&rdquo;": "\u201d",
};

function decodeEntities(s: string): string {
  let out = s;
  for (const [k, v] of Object.entries(ENTITIES)) {
    out = out.split(k).join(v);
  }
  // numeric entities
  out = out.replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)));
  return out;
}

function encodeText(s: string): string {
  return s
    .split("&")
    .join("&amp;")
    .split("<")
    .join("&lt;")
    .split(">")
    .join("&gt;");
}

/* ------------------------------------------------------------------ */
/* Literal LaTeX scanning                                              */
/* ------------------------------------------------------------------ */

/** Does a fragment look like mathematics? */
function looksLikeMath(content: string): boolean {
  const c = content.trim();
  if (!c) return false;
  if (c.length > 90) return false;
  if (!MATH_CHARSET.test(c)) return false;
  if (!/[A-Za-z]/.test(c)) return false;
  // an explicit LaTeX command inside makes it math, full stop —
  // prose never contains "\frac"
  if (/\\[a-zA-Z]/.test(c)) return true;
  // any alphabetic run of 3+ letters that is not a known command word
  // makes this prose ("see the figure", "SI Brochure", ...)
  for (const m of c.matchAll(/[A-Za-z]{3,}/g)) {
    if (!COMMAND_WORDS.has(m[0])) return false;
  }
  return true;
}

/** Math-y signal inside a fragment (command, digit, operator, comma-list) */
function hasMathSignal(content: string): boolean {
  return (
    /\\[a-zA-Z]/.test(content) ||
    /[0-9]/.test(content) ||
    /[,^_{}=+/\-]/.test(content) ||
    /^[A-Za-z]$/.test(content.trim()) ||
    COMMAND_WORDS.has(content.trim())
  );
}

/** Balance-scans a decoded text segment for paren/bracket groups that
 *  carry literal LaTeX and converts them to math tokens. */
function scanLiterals(
  text: string,
  store: ReturnType<typeof makeTokenStore>
): string {
  // Pre-repair: the manuscript generator ate one backslash from
  // dimensioned row separators — "\\[2mm]" for a "\\\\[2mm]".
  text = text.replace(
    /(?<!\\)\\(\[[0-9.]+(?:mm|cm|pt|em|ex)\])/g,
    "\\\\$1"
  );

  /** reads a LaTeX command at position i, returns its name or null */
  const commandAt = (s: string, i: number): string | null => {
    if (s[i] !== "\\") return null;
    const m = s.slice(i).match(/^\\([a-zA-Z]+)/);
    return m ? m[1] : null;
  };
  /** finds the matching \right/\bigr closer for a \left opener */
  const findRightClose = (s: string, start: number): number => {
    let depth = 1;
    let i = start;
    while (i < s.length) {
      const cmd = commandAt(s, i);
      if (cmd) {
        if (/^(left|bigl|Bigl|biggl|Biggl)$/.test(cmd)) {
          let k = i + cmd.length + 1;
          while (s[k] === " ") k++;
          if (s[k] === "(" || s[k] === "[") depth++;
          i += cmd.length + 1;
          continue;
        }
        if (/^(right|bigr|Bigr|biggr|Biggr)$/.test(cmd)) {
          let k = i + cmd.length + 1;
          while (s[k] === " ") k++;
          if (s[k] === ")" || s[k] === "]") {
            depth--;
            if (depth === 0) return k + 1; // include the closer
          }
          i += cmd.length + 1;
          continue;
        }
        i += cmd.length + 1;
        continue;
      }
      i++;
    }
    return -1;
  };

  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === "\\") {
      const cmd = commandAt(text, i);
      if (cmd) {
        const openerLen = 1 + cmd.length;
        let k = i + openerLen;
        while (text[k] === " ") k++;
        // \left( … \right) construct — take the whole thing as math
        if (
          /^(left|bigl|Bigl|biggl|Biggl)$/.test(cmd) &&
          (text[k] === "(" || text[k] === "[")
        ) {
          const end = findRightClose(text, k + 1);
          if (end > k) {
            out += store.add(cleanLatex(text.slice(i, end)), "inline", "literal");
            stats.literalSlash++;
            i = end;
            continue;
          }
        }
        // \cmd(…) — a command with a bracketed argument
        if (COMMAND_WORDS.has(cmd) && (text[k] === "(" || text[k] === "[")) {
          const closeCh = text[k] === "(" ? ")" : "]";
          let depth = 1;
          let j = k + 1;
          while (j < n && depth > 0) {
            if (text[j] === "\\") {
              j += 2;
              continue;
            }
            if (text[j] === text[k]) depth++;
            else if (text[j] === closeCh) depth--;
            j++;
          }
          if (depth === 0) {
            out += store.add(cleanLatex(text.slice(i, j)), "inline", "literal");
            stats.literalSlash++;
            i = j;
            continue;
          }
        }
        // \( … \) or \[ … \] literal delimiters
        if (cmd === "(" || cmd === "[") {
          const closeCmd = cmd === "(" ? "\\)" : "\\]";
          const end = text.indexOf(closeCmd, i + 2);
          if (end === -1) {
            out += ch;
            i++;
            continue;
          }
          const inner = text.slice(i + 2, end);
          const kind: MathKind = cmd === "(" ? "inline" : "display";
          const isMath =
            kind === "inline" ? looksLikeMath(inner) : /\\[a-zA-Z]/.test(inner);
          if (isMath) {
            out += store.add(cleanLatex(inner), kind, "literal");
            stats.literalSlash++;
          } else {
            out += text.slice(i, end + 2);
          }
          i = end + 2;
          continue;
        }
        // plain command — pass through untouched
        out += text.slice(i, i + openerLen);
        i += openerLen;
        continue;
      }
      out += ch;
      i++;
      continue;
    }
    if (ch === "(" || ch === "[") {
      const open = ch;
      const closeCh = ch === "(" ? ")" : "]";
      let depth = 1;
      let j = i + 1;
      while (j < n && depth > 0) {
        const c2 = text[j];
        if (c2 === "\\") {
          j += 2; // skip escaped char (e.g. \( inside)
          continue;
        }
        if (c2 === open) depth++;
        else if (c2 === closeCh) depth--;
        j++;
      }
      if (depth !== 0) {
        out += ch;
        i++;
        continue;
      }
      const inner = text.slice(i + 1, j - 1);
      const kind: MathKind = open === "(" ? "inline" : "display";
      const clean = !/[\u2400\u2401]/.test(inner); // no nested prior markers
      let isMath: boolean;
      let latex = inner;
      if (kind === "inline") {
        isMath = clean && looksLikeMath(inner) && hasMathSignal(inner);
      } else {
        // bracket groups: real LaTeX commands inside, or pure symbol
        // expressions like "[ y = A f(x) ]"; any math already converted
        // within the group is folded back in as LaTeX
        isMath =
          (/\\[a-zA-Z]/.test(inner) || looksLikeMath(inner)) &&
          inner.length < 700;
        if (isMath && !clean) {
          latex = inner.replace(
            /\u2400[DI]([0-9]+)\u2401/g,
            (_mm, idStr: string) => store.tokens[Number(idStr)].latex
          );
        }
      }
      if (isMath) {
        out += store.add(cleanLatex(latex), kind, "literal");
        if (kind === "inline") stats.literalParen++;
        else stats.literalBracket++;
      } else {
        out += text.slice(i, j);
      }
      i = j;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** Tidies a literal LaTeX fragment: makes stripped command words real
 *  again where unambiguous, un-nests fully-brace-wrapped content,
 *  repairs row separators the manuscript generator corrupted, and
 *  maps Greek commands inside \text{...} to their glyphs. */
const GREEK_IN_TEXT: Record<string, string> = {
  alpha: "\u03b1", beta: "\u03b2", gamma: "\u03b3", delta: "\u03b4",
  epsilon: "\u03b5", varepsilon: "\u03b5", zeta: "\u03b6", eta: "\u03b7",
  theta: "\u03b8", vartheta: "\u03d1", iota: "\u03b9", kappa: "\u03ba",
  lambda: "\u03bb", mu: "\u03bc", nu: "\u03bd", xi: "\u03be", pi: "\u03c0",
  rho: "\u03c1", sigma: "\u03c3", tau: "\u03c4", upsilon: "\u03c5",
  phi: "\u03c6", varphi: "\u03d5", chi: "\u03c7", psi: "\u03c8",
  omega: "\u03c9", Gamma: "\u0393", Delta: "\u0394", Theta: "\u0398",
  Lambda: "\u039b", Xi: "\u039e", Pi: "\u03a0", Sigma: "\u03a3",
  Phi: "\u03a6", Psi: "\u03a8", Omega: "\u03a9",
};

function cleanLatex(inner: string): string {
  let s = inner.trim();
  // entirely brace-wrapped → the braces were meant to be visible
  const full = s.match(/^\{([^{}]*)\}$/);
  if (full) {
    return `\\{${full[1].trim()}\\}`;
  }
  // "command{arg}" spelled without the backslash, e.g. "mathrm{m}"
  s = s.replace(/(^|[^\\A-Za-z])([a-zA-Z]+)\{/g, (m, pre, name: string) => {
    if (COMMAND_WORDS.has(name)) return `${pre}\\${name}{`;
    return m;
  });
  // standalone stripped command words: "(sim)" → "\sim"
  if (COMMAND_WORDS.has(s) && !s.startsWith("\\")) s = `\\${s}`;

  // ---- manuscript corruption repairs ------------------------------
  // (a) Greek commands inside \text{…} are not allowed by KaTeX —
  //     map them to their unicode glyphs
  s = s.replace(/\\text\{([^{}]*)\}/g, (m, content: string) => {
    const fixed = content.replace(/\\([a-zA-Z]+)/g, (mm, gcmd: string) =>
      GREEK_IN_TEXT[gcmd] ? GREEK_IN_TEXT[gcmd] : mm
    );
    return `\\text{${fixed}}`;
  });
  // (b) inside matrix-family environments the row separator "\\\\"
  //     lost a backslash and glued to the next entry — restore it
  s = s.replace(
    /\\begin\{(pmatrix|bmatrix|matrix|vmatrix|smallmatrix)\}([\s\S]*?)\\end\{\1\}/g,
    (m, env: string, content: string) => {
      const c = content.replace(/\\(?=[a-zA-Z0-9])/g, "\\\\ ");
      return `\\begin{${env}}${c}\\end{${env}}`;
    }
  );
  // a dangling exponent/subscript marker (the manuscript generator
  // sometimes dropped the raised glyph) is invalid LaTeX — trim it
  s = s.replace(/[\^_]\s*$/, "");
  return s;
}

/* ------------------------------------------------------------------ */
/* Phase A — normalize the raw HTML string                             */
/* ------------------------------------------------------------------ */

function normalizeHtml(
  raw: string,
  store: ReturnType<typeof makeTokenStore>
): string {
  // 1. protect real pandoc math spans (the class attribute may be
  //    wrapped onto the next line by pandoc's line-breaking)
  let html = raw.replace(
    /<span[^>]*class="math (display|inline)"[^\>]*>((?:(?!<\/span>)[\s\S])*?)<\/span>/g,
    (_m, cls: string, body: string) => {
      let tex = decodeEntities(body.trim());
      if (cls === "display") {
        tex = tex.replace(/^\\\[/, "").replace(/\\\]$/, "").trim();
      } else {
        tex = tex.replace(/^\\\(/, "").replace(/\\\)$/, "").trim();
      }
      stats.ommlSpans++;
      if (!tex || !/[A-Za-z0-9]/.test(tex)) {
        stats.ommlEmptyDropped++;
        return "";
      }
      return store.add(
        cleanLatex(tex),
        cls === "display" ? "display" : "inline",
        "omml"
      );
    }
  );

  // 2. scan text segments (between tags) for literal LaTeX
  const parts = html.split(/(<[^>]+>)/);
  const rebuilt = parts.map((seg) => {
    if (seg.startsWith("<")) return seg;
    if (!seg) return seg;
    const decoded = decodeEntities(seg);
    const scanned = scanLiterals(decoded, store);
    // re-encode only the literal text (tokens are marker chars, safe)
    return encodeText(scanned);
  });
  html = rebuilt.join("");

  // 3. block-level pass — equations split across inline tags
  //    (<em>/<strong> the manuscript put inside formulae) are invisible
  //    to the segment scan. For every block element whose tag-stripped
  //    text still carries LaTeX commands, re-scan the whole block text
  //    and rebuild it (inline formatting inside such blocks yields to
  //    the typeset math, which is what the author meant anyway).
  const blockRe = /<(p|td|th|li|dd|dt|caption|h[1-6])\b[^>]*>((?:(?!<\/\1\b)[\s\S])*?)<\/\1>/g;
  html = html.replace(blockRe, (whole, tag: string, inner: string) => {
    const stripped = decodeEntities(inner.replace(/<[^>]+>/g, ""));
    if (!/\\[a-zA-Z]/.test(stripped)) return whole; // pure prose — keep tags
    const before = (stripped.match(/[\u2400]/g) || []).length;
    const scanned = scanLiterals(stripped, store);
    const after = (scanned.match(/[\u2400]/g) || []).length;
    if (after > before) {
      // new conversions — rebuild the block without inline tags
      return `<${tag}>${encodeText(scanned)}</${tag}>`;
    }
    return whole;
  });

  return html;
}

/* ------------------------------------------------------------------ */
/* Phase B — parse normalized html, split chapters                    */
/* ------------------------------------------------------------------ */

type Section = {
  id: string;
  title: string;
  /** block html strings with token markers inside */
  blocks: string[];
};

type Chapter = {
  id: string;
  number: string;
  title: string;
  introBlocks: string[];
  sections: Section[];
};

function plainText(node: HTMLElement): string {
  return decodeEntities(node.text.replace(/\s+/g, " ").trim());
}

/** Math markers have no business showing up in plain-text titles. */
function stripMarkers(text: string): string {
  return text.replace(/\u2400[DI][0-9]+\u2401/g, " ").replace(/\s+/g, " ").trim();
}

function isChapterMarker(text: string): string | null {
  const m = text.match(/^Chapter\s+([0-9]+(?:[.\-][0-9]+)?)$/i);
  return m ? m[1] : null;
}

function isDropHeading(text: string): boolean {
  return /^(End of Chapter|Chapter coverage report|Completion status)/i.test(
    text
  );
}

function isBookBoundary(text: string): boolean {
  return /^Book\s*[0-9]+\s*:/i.test(text) || /^Book\s*[0-9]+$/i.test(text);
}

function looksLikeMathHeading(text: string): boolean {
  const bare = text.replace(/\u2400[DI][0-9]+\u2401/g, "").trim();
  return /\\[a-zA-Z]/.test(bare) || /[_^]\{?[A-Za-z0-9]/.test(bare);
}

function blocksToChapters(
  body: HTMLElement,
  store: ReturnType<typeof makeTokenStore>
): {
  chapters: Chapter[];
  nextVolume: { title: string; points: string[] } | null;
} {
  const chapters: Chapter[] = [];
  let nextVolume: { title: string; points: string[] } | null = null;

  const children = Array.from(body.childNodes).filter(
    (n): n is HTMLElement => n.nodeType === 1
  ) as HTMLElement[];

  let state: "preface" | "chapter" | "between" | "capture" = "preface";
  let current: Chapter | null = null; // null → preface collection
  const preface: Chapter = {
    id: "preface",
    number: "Preface",
    title: "Opening Note",
    introBlocks: [],
    sections: [],
  };
  let pendingTitle = false;
  let sectionCounter = 0;

  const collect = (ch: Chapter | null, nodeHtml: string) => {
    const target = ch ?? preface;
    const sec = target.sections[target.sections.length - 1];
    if (sec) sec.blocks.push(nodeHtml);
    else target.introBlocks.push(nodeHtml);
  };

  for (const node of children) {
    const tag = node.rawTagName.toLowerCase();
    const text = plainText(node);

    if (state === "capture") {
      // gathering the Book 2 preview at the end of Book 1
      if (tag === "ul" || tag === "ol") {
        for (const li of node.querySelectorAll("li")) {
          const t = stripMarkers(decodeEntities(li.text));
          if (t) nextVolume!.points.push(t);
        }
      } else if (tag === "h1" || tag === "h2") {
        const t = text.replace(/^Chapter\s*[0-9.]+\s*/, "").trim();
        if (t && !/^developing:?$/i.test(t)) nextVolume!.title = t;
      }
      continue;
    }

    if (tag === "h1") {
      const marker = isChapterMarker(text);
      if (marker) {
        const ch: Chapter = {
          id: `c${marker.replace(/[.\-]/g, "-")}`,
          number: marker,
          title: `Chapter ${marker}`,
          introBlocks: [],
          sections: [],
        };
        chapters.push(ch);
        current = ch;
        state = "chapter";
        pendingTitle = true;
        sectionCounter = 0;
        continue;
      }
      if (isDropHeading(text)) {
        state = "between";
        continue;
      }
      if (isBookBoundary(text) && state !== "preface") {
        // a later book's heading only ever appears after real chapters
        state = "capture";
        nextVolume = { title: "", points: [] };
        continue;
      }
      if (pendingTitle && current) {
        // the H1 right after the marker is the chapter's real title
        current.title = stripMarkers(text);
        pendingTitle = false;
        continue;
      }
      if (looksLikeMathHeading(text)) {
        // stray display equation that pandoc promoted to a heading —
        // keep its inner html (with math markers) as an equation block
        collect(
          current,
          `<p class="book-eq">${node.innerHTML}</p>`
        );
        continue;
      }
      // unknown stray H1 → demote to a bold paragraph
      collect(current, `<p><strong>${encodeText(text)}</strong></p>`);
      continue;
    }

    if (state === "between") {
      continue; // drop interstitial editorial blocks
    }

    if (tag === "h2") {
      if (state === "preface" && /^Book\s*[0-9]/i.test(text)) continue;
      sectionCounter += 1;
      (current ?? preface).sections.push({
        id: `${(current ?? preface).id}-s${sectionCounter}`,
        title: stripMarkers(text),
        blocks: [],
      });
      continue;
    }

    collect(current, node.outerHTML);
  }

  // The manuscript announces each next chapter before writing it — a
  // stub chapter with the same number and only a bullet outline. Drop
  // the announcement when the real chapter follows it.
  const chapterSize = (c: Chapter) =>
    c.introBlocks.length +
    c.sections.reduce((a, s) => a + s.blocks.length, 0);
  const deduped: Chapter[] = [];
  for (const ch of chapters) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.number === ch.number) {
      if (chapterSize(prev) >= chapterSize(ch)) continue; // skip the stub
      deduped.pop();
    }
    deduped.push(ch);
  }

  const all = [preface, ...deduped];
  return {
    chapters: all.filter(
      (c) =>
        c.number !== "Preface" ||
        c.introBlocks.length > 0 ||
        c.sections.some((s) => s.blocks.length > 0)
    ),
    nextVolume,
  };
}

/* ------------------------------------------------------------------ */
/* Phase C — render math, emit outputs                                 */
/* ------------------------------------------------------------------ */

function renderKatex(latex: string, display: boolean): string {
  try {
    const html = katex.renderToString(latex, {
      displayMode: display,
      throwOnError: true,
      strict: false,
      trust: false,
      output: "html",
    });
    return html;
  } catch (e) {
    stats.katexErrors++;
    if (stats.katexErrors <= 12) console.warn("  katex fail:", JSON.stringify(latex));
    return `<code class="math-fallback">${encodeText(latex)}</code>`;
  }
}

/** KaTeX MathML output — what pandoc's HTML reader actually parses.
 *  Invisible operator glyphs (function application etc.) are stripped:
 *  KaTeX sometimes parks them where they make the MathML invalid,
 *  which makes pandoc fall back to dumping the element as text. */
function renderMathML(latex: string, display: boolean): string {
  try {
    const html = katex.renderToString(latex, {
      displayMode: display,
      throwOnError: true,
      strict: false,
      trust: false,
      output: "mathml",
    });
    const m = html.match(/<math[\s\S]*?<\/math>/);
    const clean = m
      ? m[0].replace(/<mo[^>]*>[\u2061\u2062\u2063\u2064]<\/mo>/g, "")
      : null;
    return clean ?? `<code class="math-fallback">${encodeText(latex)}</code>`;
  } catch {
    return `<code class="math-fallback">${encodeText(latex)}</code>`;
  }
}

/** A heading that carried math must survive the TOC write-out, where
 *  unicode-math breaks; its equations degrade to plain unicode text. */
function latexToPlainish(lat: string): string {
  let s = lat;
  for (const [cmd, glyph] of Object.entries(GREEK_IN_TEXT)) {
    s = s.split("\\" + cmd).join(glyph);
  }
  s = s.replace(/\\text\{([^{}]*)\}/g, "$1");
  s = s.replace(/\\[a-zA-Z]+/g, " ");
  s = s.replace(/[{}]/g, "").replace(/\\,/g, " ").replace(/\s+/g, " ").trim();
  return s;
}

/** Unicode glyphs in plain text that LaTeX cannot set — the PDF
 *  emitter wraps each in a minimal MathML element, which pandoc
 *  converts back to the proper LaTeX command. ASCII-art glyphs get
 *  plain stand-ins. */
const MM = (body: string) =>
  `<math xmlns="http://www.w3.org/1998/Math/MathML">${body}</math>`;
const MO = (ch: string) => MM(`<mo>${ch}</mo>`);
const MI = (ch: string) => MM(`<mi>${ch}</mi>`);

const TEXT_UNICODE_MML: Record<string, string> = {
  "\u2192": MO("\u2192"),
  "\u2190": MO("\u2190"),
  "\u2191": MO("\u2191"),
  "\u2193": MO("\u2193"),
  "\u2197": MO("\u2197"),
  "\u2196": MO("\u2196"),
  "\u2198": MO("\u2198"),
  "\u2199": MO("\u2199"),
  "\u21d2": MO("\u21d2"),
  "\u25cf": MO("\u25cf"),
  "\u25cb": MO("\u25cb"),
  "\u25a0": MO("\u25a0"),
  "\u2500": "-",
  "\u2502": "|",
  "\u250c": "+",
  "\u2510": "+",
  "\u2514": "+",
  "\u2518": "+",
  "\u2571": "/",
  "\u2572": "\\textbackslash{}",
  "\u2113": MI("\u2113"),
  "\u0127": MI("\u210f"),
  "\u00b2": MM("<msup><mrow></mrow><mn>2</mn></msup>"),
  "\u03b8": MI("\u03b8"),
  "\u03c6": MI("\u03c6"),
  "\u03b1": MI("\u03b1"),
  "\u03b2": MI("\u03b2"),
  "\u03b3": MI("\u03b3"),
  "\u03c1": MI("\u03c1"),
  "\u03b7": MI("\u03b7"),
  "\u03c9": MI("\u03c9"),
  "\u03bb": MI("\u03bb"),
  "\u03c4": MI("\u03c4"),
  "\u03c0": MI("\u03c0"),
  "\u03bc": MI("\u03bc"),
  "\u03b5": MI("\u03b5"),
  "\u03b4": MI("\u03b4"),
  "\u03be": MI("\u03be"),
  "\u03c7": MI("\u03c7"),
  "\u03d5": MI("\u03d5"),
  "\u2207": MO("\u2207"),
  "\u2202": MO("\u2202"),
  "\u2211": MO("\u2211"),
  "\u03a3": MO("\u03a3"),
  "\u03a9": MO("\u03a9"),
  "\u221e": MO("\u221e"),
  "\u2248": MO("\u2248"),
  "\u00d7": MO("\u00d7"),
  "\u00b7": MO("\u00b7"),
  "\u222b": MO("\u222b"),
  "\u2299": MO("\u2299"),
  "\u2227": MO("\u2227"),
  "\u2020": MO("\u2020"),
};

/** Applies the text-level map to a block, leaving MathML alone. */
function texifyBlock(html: string): string {
  const parts = html.split(/(<math[\s\S]*?<\/math>)/);
  return parts
    .map((seg) => {
      if (seg.startsWith("<math")) return seg;
      let out = seg;
      for (const [k, v] of Object.entries(TEXT_UNICODE_MML)) {
        out = out.split(k).join(v);
      }
      return out;
    })
    .join("");
}

/** Renders blocks for the PDF pass. Heading blocks must never gain
 *  math — pandoc writes them to the TOC, where unicode-math breaks —
 *  so they skip the text-level MathML substitution. */
function renderPdfBlocks(
  blocks: string[],
  store: ReturnType<typeof makeTokenStore>
): string[] {
  return blocks
    .map((b) => renderBlocks([b], store, "pdf"))
    .filter((x) => x.trim().length > 0)
    .map((rendered, i) => {
      const original = blocks[i];
      return /^<h[1-6]/.test(original) ? rendered : texifyBlock(rendered);
    });
}

/** Maps a few unicode glyphs to LaTeX commands for the PDF source. */
const UNICODE_TO_TEX: Record<string, string> = {
  "\u2248": "\\approx",
  "\u00d7": "\\times",
  "\u2192": "\\to",
  "\u2190": "\\leftarrow",
  "\u00b7": "\\cdot",
  "\u00b1": "\\pm",
  "\u2213": "\\mp",
  "\u2260": "\\neq",
  "\u2264": "\\leq",
  "\u2265": "\\geq",
  "\u226b": "\\gg",
  "\u226a": "\\ll",
  "\u221d": "\\propto",
  "\u221e": "\\infty",
  "\u2202": "\\partial",
  "\u2211": "\\sum",
  "\u222b": "\\int",
  "\u221a": "\\sqrt",
  "\u03c0": "\\pi",
  "\u03b1": "\\alpha",
  "\u03b2": "\\beta",
  "\u03b3": "\\gamma",
  "\u03b4": "\\delta",
  "\u03b8": "\\theta",
  "\u03bb": "\\lambda",
  "\u03c3": "\\sigma",
  "\u03c9": "\\omega",
  "\u03c6": "\\phi",
  "\u03c8": "\\psi",
  "\u03b5": "\\varepsilon",
  "\u03bc": "\\mu",
  "\u03c1": "\\rho",
  "\u03c4": "\\tau",
  "\u03bd": "\\nu",
  "\u2014": "---",
  "\u2013": "--",
  "\u2026": "\\ldots{}",
};

function texifyText(s: string): string {
  let out = s;
  for (const [k, v] of Object.entries(UNICODE_TO_TEX)) {
    out = out.split(k).join(v);
  }
  return out;
}

/** Suffix punctuation (sentence commas the author typed inside the
 *  equation) should not render inside display math. */
function trimDisplayPunct(latex: string): string {
  return latex.replace(/[\s,;:]+$/, "");
}

/** Decide inline vs display for each token occurrence. A short equation
 *  in the middle of a sentence renders inline; otherwise display. */
function renderBlocks(
  blocks: string[],
  store: ReturnType<typeof makeTokenStore>,
  mode: "site" | "pdf"
): string {
  return blocks
    .map((b) => {
      const totalText = decodeEntities(
        b.replace(/<[^>]+>/g, " ").replace(/\u2400[DI][0-9]+\u2401/g, " ")
      ).trim();
      // math inside headings must not reach the LaTeX TOC machinery
      const isHeading = /^<h[1-6]/.test(b);
      return b.replace(/\u2400([DI])([0-9]+)\u2401/g, (_m, kind: string, idStr: string) => {
        const tok = store.tokens[Number(idStr)];
        let display = kind === "D";
        if (display && tok.latex.length < 46 && totalText.length > 40) {
          display = false; // short equation mid-sentence
        }
        const latex =
          display && mode === "site"
            ? trimDisplayPunct(tok.latex)
            : tok.latex;
        if (mode === "site") {
          return renderKatex(latex, display);
        }
        if (isHeading) {
          return encodeText(latexToPlainish(latex));
        }
        // for the PDF pass pandoc reads MathML and converts it back to
        // LaTeX on its own — its HTML reader ignores math spans
        return renderMathML(latex, display);
      });
    })
    .join("\n");
}

function wordCount(blocksHtml: string): number {
  const t = decodeEntities(
    blocksHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
  );
  return t.split(" ").filter((w) => w.length > 0).length;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

type ChapterRef = {
  file: string;
  number: string;
  title: string;
  words: number;
  sections: number;
};

function processBook(
  cfg: BookConfig
): {
  chapters: ChapterRef[];
  nextVolume: { title: string; points: string[] } | null;
} {
  const raw = fs.readFileSync(path.join(ROOT, cfg.htmlPath), "utf-8");
  const store = makeTokenStore();
  const normalized = normalizeHtml(raw, store);

  const dom = parse(normalized);
  const body = dom.querySelector("body") ?? dom;

  const { chapters, nextVolume } = blocksToChapters(body, store);

  const dir = path.join(OUT_CONTENT, cfg.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const refs: ChapterRef[] = [];
  chapters.forEach((ch, i) => {
    const siteChapter = {
      id: ch.id,
      number: ch.number,
      title: ch.title,
      intro: renderBlocks(ch.introBlocks, store, "site"),
      sections: ch.sections.map((s) => ({
        id: s.id,
        title: s.title,
        html: renderBlocks(s.blocks, store, "site"),
      })),
      words: 0,
    };
    const wc =
      wordCount(siteChapter.intro) +
      siteChapter.sections.reduce((a, s) => a + wordCount(s.html), 0);
    siteChapter.words = wc;

    const file = `${String(i + 1).padStart(2, "0")}.json`;
    fs.writeFileSync(path.join(dir, file), JSON.stringify(siteChapter));
    refs.push({
      file: `/books/content/${cfg.id}/${file}`,
      number: ch.number,
      title: ch.title,
      words: wc,
      sections: ch.sections.length,
    });
  });

  // manifest for reference / caching
  fs.writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({ id: cfg.id, chapters: refs, nextVolume })
  );

  // normalized HTML for the PDF pass
  const pdfBody: string[] = [];
  chapters.forEach((ch) => {
    pdfBody.push(
      `<h1>${texifyBlock(
        encodeText(
          ch.number === "Preface" ? "Preface" : `Chapter ${ch.number}`
        ) + " — " + encodeText(ch.title)
      )}</h1>`
    );
    const intro = renderPdfBlocks(ch.introBlocks, store);
    if (intro.length) pdfBody.push(...intro);
    for (const s of ch.sections) {
      pdfBody.push(`<h2>${encodeText(s.title)}</h2>`);
      pdfBody.push(...renderPdfBlocks(s.blocks, store));
    }
  });
  if (nextVolume) {
    pdfBody.push(`<h1>A Preview of Book 2</h1>`);
    pdfBody.push(
      `<p>${encodeText(
        nextVolume.title || "Continuum Mechanics, Fields, and Relativistic Mechanics"
      )} develops:</p><ul>${nextVolume.points
        .map((p) => `<li>${encodeText(p)}</li>`)
        .join("")}</ul>`
    );
  }
  const normHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${cfg.id}</title></head><body>${pdfBody.join(
    "\n"
  )}</body></html>`;
  fs.writeFileSync(
    path.join(ROOT, "content", "books", `norm-${cfg.id}.html`),
    normHtml
  );

  console.log(
    `  ${cfg.id}: ${chapters.length} chapters, ${store.tokens.length} math tokens (omml=${stats.ommlSpans}, paren=${stats.literalParen}, bracket=${stats.literalBracket}, slash=${stats.literalSlash}, dropped=${stats.ommlEmptyDropped}), katex errors=${stats.katexErrors}`
  );
  stats = {
    ommlSpans: 0,
    ommlEmptyDropped: 0,
    literalBracket: 0,
    literalParen: 0,
    literalSlash: 0,
    katexErrors: 0,
  };

  return { chapters: refs, nextVolume };
}

function main() {
  fs.mkdirSync(OUT_CONTENT, { recursive: true });
  const results: Record<
    string,
    {
      chapters: ChapterRef[];
      nextVolume: { title: string; points: string[] } | null;
    }
  > = {};
  for (const cfg of BOOKS) {
    console.log(`processing ${cfg.id} …`);
    results[cfg.id] = processBook(cfg);
  }

  const ts = `/**
 * BOOKS-DATA — generated by scripts/build-books.ts from the author's
 * manuscripts. Chapter content is fetched lazily from /books/content.
 * Regenerate with: bun scripts/build-books.ts
 */

export type BookChapterRef = {
  file: string;
  number: string;
  title: string;
  words: number;
  sections: number;
};

export const bookChapters: Record<string, BookChapterRef[]> = ${JSON.stringify(
    Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.chapters])),
    null,
    2
  )};

export const nextVolume: Record<
  string,
  { title: string; points: string[] } | null
> = ${JSON.stringify(
    Object.fromEntries(
      Object.entries(results).map(([k, v]) => [k, v.nextVolume])
    ),
    null,
    2
  )};
`;
  fs.writeFileSync(path.join(SRC_CONTENT, "books-data.ts"), ts);
  console.log("wrote src/content/books-data.ts");
}

if (process.env.BOOKS_TRACE) {
  const store = makeTokenStore();
  const input = process.argv[2] ?? "";
  const out = scanLiterals(input, store);
  console.log("in  :", JSON.stringify(input));
  console.log("out :", JSON.stringify(out));
  console.log("latex:", JSON.stringify(store.tokens.map((t) => t.latex)));
} else {
  main();
}
