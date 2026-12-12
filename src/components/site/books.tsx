"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Ruler,
  Sigma,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Reveal } from "@/components/site/reveal";
import { SectionHeading } from "@/components/site/section-heading";
import { books, type Book } from "@/content/books";
import { cn } from "@/lib/utils";

/**
 * THE LIBRARY — newly written tutorial books, readable as PDFs
 * on the page itself. The shelf presents each volume as a cover
 * plate (a faithful echo of the book's actual PDF cover); opening
 * one launches the in-page reader, an embedded PDF viewport with
 * the browser's native viewer doing the pagination, zooming, and
 * search. No custom PDF engine is shipped — the reader is an
 * iframe pointed at the real file, which keeps the client bundle
 * thin and the book authentic.
 */

/** Cover plate accent per volume — matches each book's PDF cover */
const coverStyles: Record<string, { bg: string; accent: string; glow: string }> = {
  mechanics: {
    bg: "bg-[#0c1220]",
    accent: "text-[#78dce8]",
    glow: "shadow-[inset_0_0_60px_rgba(120,220,232,0.08)]",
  },
  relativity: {
    bg: "bg-[#101a2a]",
    accent: "text-[#a99bff]",
    glow: "shadow-[inset_0_0_60px_rgba(169,155,255,0.09)]",
  },
  quantum: {
    bg: "bg-[#0b1018]",
    accent: "text-[#78dce8]",
    glow: "shadow-[inset_0_0_60px_rgba(120,220,232,0.08)]",
  },
};

/** A few quiet stars, echoing the deep-field motif of the covers */
function CoverStars() {
  const stars = [
    { x: "12%", y: "16%", r: 1.4, o: 0.4 },
    { x: "82%", y: "11%", r: 1, o: 0.28 },
    { x: "88%", y: "29%", r: 1.8, o: 0.5 },
    { x: "70%", y: "46%", r: 1, o: 0.22 },
    { x: "22%", y: "73%", r: 1.2, o: 0.38 },
    { x: "11%", y: "88%", r: 1.6, o: 0.3 },
    { x: "63%", y: "90%", r: 1, o: 0.24 },
  ];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {stars.map((s, i) => (
        <circle
          key={i}
          cx={parseFloat(s.x)}
          cy={parseFloat(s.y)}
          r={s.r}
          fill="#f2f4f8"
          opacity={s.o}
        />
      ))}
    </svg>
  );
}

function BookCover({ book }: { book: Book }) {
  const style = coverStyles[book.id] ?? coverStyles.mechanics;
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative aspect-[3/4] w-full overflow-hidden rounded-md border border-white/10",
        style.bg,
        style.glow
      )}
    >
      <CoverStars />
      {/* The vertical anchor line — the book's own cover grammar */}
      <span className="absolute bottom-3 left-3 top-3 w-[2.5px] rounded-full bg-current opacity-80 [color:var(--cover-accent)]" />
      <span
        aria-hidden="true"
        className={cn("absolute inset-x-3 bottom-3 top-3 left-[18px]", style.accent)}
      >
        <span className="absolute left-0 top-0 text-[8px] font-medium uppercase tracking-[0.22em] opacity-90 [color:var(--cover-accent-text)]">
          A Tutorial Book
        </span>
        <span className="absolute inset-x-0 top-7 font-serif text-[clamp(0.95rem,2.6vw,1.35rem)] font-bold leading-snug text-[#f2f4f8]">
          {book.title}
        </span>
        <span className="absolute inset-x-0 bottom-12 text-[10px] leading-relaxed text-[#a7b0c0]">
          {book.discipline} · {book.volume}
        </span>
        <span className="absolute inset-x-0 bottom-1 flex items-baseline justify-between text-[8.5px] uppercase tracking-[0.14em] text-[#7c8595]">
          <span>The Physicist</span>
          <span>{book.index}</span>
        </span>
      </span>
    </div>
  );
}

/** The in-page PDF reader — the browser's native viewer, framed. */
function ReaderDialog({
  book,
  onOpenChange,
}: {
  book: Book | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={book !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[92vh] w-[95vw] max-w-6xl flex-col gap-0 overflow-hidden border-border bg-card p-0 sm:w-[88vw]"
      >
        {book && (
          <>
            {/* Reading room toolbar — pr leaves room for the dialog's close key */}
            <DialogHeader className="flex-row items-center justify-between gap-3 border-b border-border bg-background/60 py-3 pl-4 pr-14 text-left sm:pl-6 sm:pr-16">
              <div className="min-w-0">
                <DialogTitle className="truncate font-serif text-lg">
                  {book.title}
                </DialogTitle>
                <DialogDescription className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="meta-xs text-muted-foreground">
                    {book.volume} · {book.discipline}
                  </span>
                  <span className="meta-xs text-muted-foreground">
                    {book.pages} pages · {book.words.toLocaleString()} words
                  </span>
                  <span className="meta-xs text-muted-foreground">
                    {book.level}
                  </span>
                </DialogDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={book.file}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="chip-btn"
                  aria-label={`Open ${book.title} as a PDF in a new tab`}
                >
                  <ExternalLink className="size-3" aria-hidden="true" />
                  <span className="hidden sm:inline">New tab</span>
                </a>
                <a
                  href={book.file}
                  download
                  className="chip-btn"
                  aria-label={`Download ${book.title} as a PDF`}
                >
                  <Download className="size-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Download</span>
                </a>
              </div>
            </DialogHeader>

            {/* The page itself — the browser's native PDF viewport. An
                <object> is used rather than an iframe so that browsers
                which cannot display PDFs (some in-app browsers, locked
                down WebViews) automatically show the fallback below
                instead of a blank frame. No custom PDF engine is
                shipped — pagination, zoom, search, and print all come
                with the platform, keeping the client bundle thin. */}
            <div className="relative flex-1 overflow-hidden bg-background">
              <object
                data={book.file}
                type="application/pdf"
                aria-label={`${book.title} — full text as a readable PDF`}
                className="absolute inset-0 h-full w-full"
              >
                <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-8 text-center">
                  <FileText className="size-10 text-photon" aria-hidden="true" />
                  <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                    This browser will not display the PDF inside the page.
                    The complete book is still yours to read — open it in a
                    new tab or download the file.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <a
                      href={book.file}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="chip-btn"
                    >
                      <ExternalLink className="size-3" aria-hidden="true" />
                      Open in a new tab
                    </a>
                    <a href={book.file} download className="chip-btn">
                      <Download className="size-3" aria-hidden="true" />
                      Download the PDF
                    </a>
                  </div>
                </div>
              </object>
            </div>

            {/* Contents strip — the book's own chapter list */}
            <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-border bg-background/60 px-4 py-2 sm:px-6">
              <span className="meta-xs shrink-0 text-muted-foreground">
                Contents
              </span>
              <span
                aria-hidden="true"
                className="h-px w-4 shrink-0 bg-border"
              />
              {book.chapters.map((c) => (
                <span
                  key={c.number}
                  className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-full border border-border bg-background/60 px-2.5 py-1 font-mono text-[10.5px] text-muted-foreground"
                >
                  <span className="text-photon">{c.number}</span>
                  <span className="max-w-[22ch] truncate">{c.title}</span>
                </span>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Books() {
  const [openBook, setOpenBook] = useState<Book | null>(null);

  // External openers (command palette)
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const book = books.find((b) => b.id === id);
      if (book) setOpenBook(book);
    };
    window.addEventListener("phys:open-book", onOpen);
    return () => window.removeEventListener("phys:open-book", onOpen);
  }, []);

  return (
    <section
      id="books"
      aria-labelledby="books-heading"
      className="relative section-pad bg-chart-grid"
    >
      <div className="shell">
        <SectionHeading
          index="05"
          headingId="books-heading"
          eyebrow="Tutorial Books · Read as PDFs"
          title="The Library."
          lede="Newly written tutorial books — real volumes, typeset with care, readable in full on this page and downloadable as PDFs. Each one teaches its subject from first principles, with the mathematics derived in front of you and the limits of every formula stated honestly."
          meta="3 volumes · first editions"
        />

        {/* The shelf */}
        <div className="section-flow mt-2 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book, i) => (
            <Reveal key={book.id} delay={0.05 * i}>
              <article className="group relative flex h-full flex-col rounded-lg border border-border bg-card p-5 transition-colors duration-300 hover:border-photon/40 sm:p-6">
                <div
                  className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-b from-transparent via-transparent to-black/[0.03] opacity-0 transition-opacity duration-500 group-hover:opacity-100 dark:to-white/[0.02]"
                  aria-hidden="true"
                />
                {/* Volume plate */}
                <div
                  style={
                    {
                      "--cover-accent":
                        book.id === "relativity" ? "#a99bff" : "#78dce8",
                      "--cover-accent-text":
                        book.id === "relativity" ? "#a99bff" : "#78dce8",
                    } as CSSProperties
                  }
                  className="mx-auto w-full max-w-[240px]"
                >
                  <BookCover book={book} />
                </div>

                {/* The bibliographic record */}
                <div className="mt-5 flex items-baseline justify-between gap-3">
                  <h3 className="type-h3 text-balance text-foreground">
                    {book.title}
                  </h3>
                  <span className="meta-num shrink-0 text-photon">
                    {book.index}
                  </span>
                </div>
                <p className="mt-1.5 text-sm italic leading-relaxed text-muted-foreground">
                  {book.subtitle}
                </p>

                {/* Facts strip */}
                <dl className="mt-4 grid grid-cols-3 gap-2 border-y border-border/70 py-3 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <FileText className="size-3.5 text-photon" aria-hidden="true" />
                    <dt className="sr-only">Pages</dt>
                    <dd className="meta-xs text-muted-foreground">
                      {book.pages} pp
                    </dd>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Layers className="size-3.5 text-photon" aria-hidden="true" />
                    <dt className="sr-only">Chapters</dt>
                    <dd className="meta-xs text-muted-foreground">
                      {book.chapters.length} ch
                    </dd>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Ruler className="size-3.5 text-photon" aria-hidden="true" />
                    <dt className="sr-only">File size</dt>
                    <dd className="meta-xs text-muted-foreground">
                      {book.fileSize}
                    </dd>
                  </div>
                </dl>

                <p className="mt-4 grow text-sm leading-relaxed text-muted-foreground">
                  {book.blurb}
                </p>

                {/* Chapter whisper */}
                <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
                  <Sigma className="mt-0.5 size-3 shrink-0 text-photon" aria-hidden="true" />
                  <span>
                    {book.chapters.length} chapters from{" "}
                    {book.chapters[0].title} to{" "}
                    {book.chapters[book.chapters.length - 1].title} ·
                    prerequisites: {book.prerequisites.toLowerCase()}
                  </span>
                </p>

                {/* The deed */}
                <div className="mt-5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setOpenBook(book)}
                    aria-haspopup="dialog"
                    aria-label={`Read ${book.title} as a PDF in the in-page reader`}
                    className="btn-key"
                  >
                    <span className="btn-key-label">Read on this page</span>
                    <span className="btn-key-glyph" aria-hidden="true">
                      <BookOpen className="size-3.5" />
                    </span>
                  </button>
                  <a
                    href={book.file}
                    download
                    className="chip-btn"
                    aria-label={`Download ${book.title} as a PDF file`}
                  >
                    <Download className="size-3" aria-hidden="true" />
                    PDF
                  </a>
                </div>

                <p className="mt-3 meta-xs text-muted-foreground/70">
                  {book.published}
                </p>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.2} className="mt-10">
          <p className="text-center meta-sm text-muted-foreground">
            Read in the browser or download the PDFs — the files are the
            books, complete with covers, contents, and solutions.
          </p>
        </Reveal>
      </div>

      {/* The reading room */}
      <ReaderDialog book={openBook} onOpenChange={(o) => !o && setOpenBook(null)} />
    </section>
  );
}
