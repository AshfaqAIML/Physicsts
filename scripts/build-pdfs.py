#!/usr/bin/env python3
"""BUILD-PDFS — typesets the two tutorial books to PDF.

Pipeline per book:
  1. pandoc turns the normalized HTML (MathML math) into LaTeX.
  2. The .tex is repaired: KaTeX MathML renders dot/hat accents as
     \overset{˙}{x}, which pandoc leaves as raw unicode; art glyphs
     (●, ○, █) and stray greek are mapped back to LaTeX commands.
  3. tectonic compiles the book (fetches missing packages itself).

Run: python3 scripts/build-pdfs.py
"""
import re
import subprocess
import sys
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BOOKS = [
    {
        "id": "book00",
        "title": "Foundations and Mathematical Bridge: Rebuilding the Physics Toolkit",
        "out": "book00-foundations.pdf",
    },
    {
        "id": "book01",
        "title": "Classical Mechanics",
        "out": "book01-classical-mechanics.pdf",
    },
]

# accent glyph → LaTeX accent command (fixes \overset{˙}{x} patterns)
OVERSET_FIXES = [
    ("\u02d9", "dot"),
    ("\u00a8", "ddot"),
    ("\u02dc", "tilde"),
    ("\u02c6", "hat"),
    ("\u02d8", "breve"),
    ("\u00af", "bar"),
    ("\u02c9", "bar"),
    ("\u20d7", "vec"),
    ("\u20d6", "overleftarrow"),
    ("\u20e1", "overleftrightarrow"),
]

# raw glyph → LaTeX command (inside math)
CHAR_FIXES = [
    ("\u25cf", r"\bullet{}"),
    ("\u25cb", r"\circ{}"),
    ("\u25a0", r"\blacksquare{}"),
    ("\u2022", r"\bullet{}"),
    ("\u2264", r"\leq{}"),
    ("\u2265", r"\geq{}"),
    ("\u03c0", r"\pi{}"),
    ("\u03b8", r"\theta{}"),
    ("\u03ba", r"\kappa{}"),
    ("\u03c3", r"\sigma{}"),
    ("\u2223", r"\mid{}"),
    ("\u03a9", r"\Omega{}"),
    ("\u221e", r"\infty{}"),
    ("\u2248", r"\approx{}"),
    ("\u00d7", r"\times{}"),
    ("\u0127", r"\hbar{}"),
    ("\u2b2d", "o"),
    ("\u2061", ""),
    ("\u2062", ""),
    ("\u2063", ""),
    ("\u2064", ""),
]


def fixup_tex(path: str) -> None:
    with open(path, encoding="utf-8") as f:
        s = f.read()

    # \overset{˙}{x} → \dot{x}  (inner group may nest one brace level)
    for glyph, cmd in OVERSET_FIXES:
        s = re.sub(
            r"\\overset\{" + glyph + r"\}\{((?:[^{}]|\{[^{}]*\})*)\}",
            lambda m, c=cmd: "\\" + c + "{" + m.group(1) + "}",
            s,
        )

    # remaining accent glyphs standing alone inside math
    s = re.sub(r"\\overset\{([˙¨˜ˆ˘¯ˉ])\}\{([^{}]*)\}", r"\\\1{\2}", s) if False else s

    for ch, cmd in CHAR_FIXES:
        s = s.replace(ch, cmd)

    # a couple of thin spaces that survived MathML conversion
    s = s.replace("\u2009", "\\,")
    s = s.replace("\u200a", "\\,")

    with open(path, "w", encoding="utf-8") as f:
        f.write(s)


def build(book: dict) -> None:
    norm = os.path.join(ROOT, "content", "books", f"norm-{book['id']}.html")
    tex = f"/tmp/{book['id']}.tex"
    pdf = f"/tmp/{book['id']}.pdf"
    out = os.path.join(ROOT, "public", "books", book["out"])

    subprocess.run(
        [
            "pandoc", norm, "-f", "html", "-t", "latex", "-s", "--toc",
            "--metadata", f"title={book['title']}",
            "--metadata", "author=The Physicist",
            "--metadata", "lang=en",
            "-V", "documentclass=book",
            "-V", "geometry:margin=2.4cm",
            "-V", "fontsize=11pt",
            "-V", "mainfont=DejaVu Serif",
            "-V", "monofont=DejaVu Sans Mono",
            "-V", "mathfont=texgyredejavu-math.otf",
            "-o", tex,
        ],
        check=True,
    )
    fixup_tex(tex)
    subprocess.run(
        ["tectonic", os.path.basename(tex), "--outdir", "/tmp"],
        cwd="/tmp",
        check=True,
    )
    os.replace(pdf, out)
    info = subprocess.run(
        ["pdfinfo", out], capture_output=True, text=True, check=True
    ).stdout
    pages = [l for l in info.splitlines() if l.startswith("Pages")][0]
    print(f"  {book['id']} → {book['out']} [{pages.strip()}]")


def main() -> None:
    for book in BOOKS:
        print(f"typesetting {book['id']} …")
        build(book)


if __name__ == "__main__":
    sys.exit(main())
