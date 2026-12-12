"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Layers,
  List,
  Ruler,
  Sigma,
  Sparkles,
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
 * THE LIBRARY — the physicist's newly written tutorial books, read two
 * ways on this very page. "Read the tutorial" opens the interactive
 * reader: every chapter of the actual manuscript, rendered as HTML
 * with the mathematics typeset by KaTeX on the server, a chapter
 * sidebar, a reading-progress bar, and keyboard chapter navigation.
 * "Read the PDF" switches the same reading room to the typeset
 * volume — the browser's native PDF viewer framed in the page, with
 * download for offline study.
 */

/** A chapter as stored in /books/content/{id}/{nn}.json */
type ChapterData = {
  id: string;
  number: string;
  title: string;
  intro: string;
  sections: { id: string; title: string; html: string }[];
  words: number;
};

/** Cover plate accent per volume */
const coverStyles: Record<string, { bg: string; accent: string; glow: string }> = {
  book00: {
    bg: "bg-[#0c1220]",
    accent: "text-[#78dce8]",
    glow: "shadow-[inset_0_0_60px_rgba(120,220,232,0.08)]",
  },
  book01: {
    bg: "bg-[#101a2a]",
    accent: "text-[#a99bff]",
    glow: "shadow-[inset_0_0_60px_rgba(169,155,255,0.09)]",
  },
};

const coverAccent: Record<string, string> = {
  book00: "#78dce8",
  book01: "#a99bff",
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
  const style = coverStyles[book.id] ?? coverStyles.book00;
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

/* ------------------------------------------------------------------ */
/* Chapter fetching                                                    */
/* ------------------------------------------------------------------ */

const chapterCache = new Map<string, ChapterData>();

type ChapterState = {
  file: string;
  data: ChapterData | null;
  error: string | null;
};

function useChapter(book: Book | null, index: number, active: boolean) {
  const [state, setState] = useState<ChapterState>({
    file: "",
    data: null,
    error: null,
  });

  const ref = active ? book?.chapters[index] : undefined;
  const wantedFile = ref?.file ?? "";

  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    (async () => {
      const cached = chapterCache.get(ref.file);
      if (cached) return { data: cached, error: null as string | null };
      const r = await fetch(ref.file);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as ChapterData;
      chapterCache.set(ref.file, data);
      return { data, error: null as string | null };
    })()
      .then(({ data, error }) => {
        if (!cancelled) setState({ file: ref.file, data, error });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setState({
            file: ref.file,
            data: null,
            error: e instanceof Error ? e.message : "Chapter failed to load",
          });
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedFile]);

  // derive the render state from the requested chapter
  const ready = wantedFile !== "" && state.file === wantedFile;
  return {
    chapter: ready ? state.data : null,
    loading: wantedFile !== "" && !ready,
    error: ready ? state.error : null,
  };
}

/* ------------------------------------------------------------------ */
/* The reading room                                                    */
/* ------------------------------------------------------------------ */

function ReaderDialog({
  book,
  mode,
  onModeChange,
  onOpenChange,
}: {
  book: Book | null;
  mode: "tutorial" | "pdf";
  onModeChange: (mode: "tutorial" | "pdf") => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [chapterIndex, setChapterIndex] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const tutorialActive = book !== null && mode === "tutorial";
  const { chapter, loading, error } = useChapter(
    book,
    chapterIndex,
    tutorialActive
  );

  // scroll-linked progress
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 0);
  }, []);

  // keyboard chapter navigation while the reading room is open
  useEffect(() => {
    if (!book || mode !== "tutorial") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === "ArrowRight") {
        setChapterIndex((i) => Math.min(book.chapters.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setChapterIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, mode]);

  // new chapter → reading position resets (imperatively; the synthetic
  // scroll event lets the progress bar update through the normal path)
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = 0;
      el.dispatchEvent(new Event("scroll"));
    }
  }, [chapterIndex, mode, book?.id]);

  const chapterRef = book?.chapters[chapterIndex];

  const goChapter = (i: number) => {
    setChapterIndex(i);
    setNavOpen(false);
  };

  return (
    <Dialog open={book !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[92vh] w-[95vw] max-w-6xl flex-col gap-0 overflow-hidden border-border bg-card p-0 sm:w-[88vw]"
      >
        {book && (
          <>
            {/* Reading room toolbar */}
            <DialogHeader className="flex-row items-center justify-between gap-3 border-b border-border bg-background/60 py-3 pl-4 pr-14 text-left sm:pl-6 sm:pr-16">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate font-serif text-lg">
                  {book.title}
                </DialogTitle>
                <DialogDescription className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  {tutorialActive ? (
                    <span className="meta-xs min-w-0 truncate text-muted-foreground">
                      {chapterRef ? (
                        <>
                          Chapter {chapterRef.number}
                          <span className="text-photon"> · </span>
                          {chapterRef.title}
                        </>
                      ) : (
                        <>
                          {book.volume} · {book.discipline}
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="meta-xs min-w-0 truncate text-muted-foreground">
                      {book.volume} · {book.discipline}
                    </span>
                  )}
                  <span className="meta-xs text-muted-foreground">
                    {book.pages} pp · {book.words.toLocaleString()} words
                  </span>
                  <span className="meta-xs text-muted-foreground">
                    {tutorialActive
                      ? `${chapterIndex + 1} of ${book.chapters.length}`
                      : book.level}
                  </span>
                </DialogDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {/* Mode toggle */}
                <div
                  className="flex items-center rounded-full border border-border bg-background/60 p-0.5"
                  role="group"
                  aria-label="Reading mode"
                >
                  <button
                    type="button"
                    onClick={() => onModeChange("tutorial")}
                    aria-pressed={mode === "tutorial"}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      mode === "tutorial"
                        ? "bg-photon/15 text-photon"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Tutorial
                  </button>
                  <button
                    type="button"
                    onClick={() => onModeChange("pdf")}
                    aria-pressed={mode === "pdf"}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      mode === "pdf"
                        ? "bg-photon/15 text-photon"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    PDF
                  </button>
                </div>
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

            {tutorialActive ? (
              <>
                {/* the reading progress line */}
                <div
                  className="relative h-[3px] shrink-0 bg-border/50"
                  aria-hidden="true"
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-photon/70 transition-[width] duration-150 ease-out"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>

                <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
                  {/* Chapter sidebar — the volume's own contents */}
                  <nav
                    aria-label="Chapters"
                    className={cn(
                      "z-20 shrink-0 border-border bg-background/95 backdrop-blur md:sticky md:top-0 md:block md:w-72 md:border-r",
                      navOpen
                        ? "absolute inset-0 overflow-y-auto border-t"
                        : "hidden md:block"
                    )}
                  >
                    <div className="flex items-center justify-between px-4 pb-2 pt-4 md:justify-start md:gap-2">
                      <span className="meta-xs uppercase tracking-[0.18em] text-muted-foreground">
                        Contents
                      </span>
                      <span className="meta-xs text-muted-foreground/70 md:hidden">
                        {book.chapters.length} chapters
                      </span>
                    </div>
                    <ol className="max-h-[70vh] overflow-y-auto px-2 pb-4 md:max-h-none md:h-full">
                      {book.chapters.map((c, i) => (
                        <li key={c.number + c.title}>
                          <button
                            type="button"
                            onClick={() => goChapter(i)}
                            aria-current={i === chapterIndex ? "true" : undefined}
                            className={cn(
                              "group flex w-full items-baseline gap-2 rounded-md px-2 py-2 text-left transition-colors",
                              i === chapterIndex
                                ? "bg-photon/10 text-foreground"
                                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            )}
                          >
                            <span
                              className={cn(
                                "shrink-0 font-mono text-xs",
                                i === chapterIndex ? "text-photon" : "text-muted-foreground/60"
                              )}
                            >
                              {c.number}
                            </span>
                            <span className="text-sm leading-snug">{c.title}</span>
                            <ChevronRight
                              className="ml-auto hidden size-3 shrink-0 text-muted-foreground/40 group-hover:text-photon md:block"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ol>
                  </nav>

                  {/* The chapter itself */}
                  <div
                    ref={scrollRef}
                    onScroll={handleScroll}
                    className="book-scroll min-h-0 flex-1 overflow-y-auto"
                    aria-live="polite"
                  >
                    {/* mobile contents toggle */}
                    <button
                      type="button"
                      onClick={() => setNavOpen((o) => !o)}
                      className="chip-btn m-4 md:hidden"
                      aria-expanded={navOpen}
                    >
                      <List className="size-3" aria-hidden="true" />
                      Contents
                    </button>

                    {loading && (
                      <div className="mx-auto max-w-2xl px-6 py-16">
                        <div className="space-y-3">
                          <div className="h-8 w-1/2 animate-pulse rounded bg-muted/60" />
                          <div className="h-4 w-2/3 animate-pulse rounded bg-muted/40" />
                          <div className="h-4 w-5/6 animate-pulse rounded bg-muted/30" />
                          <div className="h-40 w-full animate-pulse rounded-lg bg-muted/20" />
                          <div className="h-4 w-3/4 animate-pulse rounded bg-muted/30" />
                        </div>
                        <p className="mt-6 meta-xs text-muted-foreground">
                          Setting the type… ({chapterRef?.words.toLocaleString()}{" "}
                          words)
                        </p>
                      </div>
                    )}

                    {error && (
                      <div className="mx-auto max-w-md px-6 py-16 text-center">
                        <p className="text-sm text-muted-foreground">
                          The chapter could not be fetched ({error}).
                        </p>
                        <button
                          type="button"
                          className="chip-btn mt-4"
                          onClick={() => setChapterIndex((i) => i)}
                        >
                          Try again
                        </button>
                      </div>
                    )}

                    {chapter && !loading && (
                      <article className="mx-auto max-w-2xl px-6 pb-24 pt-8 md:px-10">
                        {/* the chapter opening */}
                        <header className="mb-10">
                          <p className="meta-xs uppercase tracking-[0.22em] text-photon">
                            Chapter {chapter.number}
                          </p>
                          <h2 className="mt-2 font-serif text-2xl leading-tight text-foreground sm:text-3xl">
                            {chapter.title}
                          </h2>
                          <p className="mt-3 meta-xs text-muted-foreground/70">
                            {chapter.words.toLocaleString()} words ·{" "}
                            {chapter.sections.length} sections · read{" "}
                            {Math.round(progress * 100)}%
                          </p>
                        </header>

                        <div className="book-prose">
                          {chapter.intro.trim() && (
                            <div
                              dangerouslySetInnerHTML={{ __html: chapter.intro }}
                            />
                          )}
                          {chapter.sections.map((s) => (
                            <section key={s.id} id={s.id} className="scroll-mt-6">
                              <h2 className="book-h2">{s.title}</h2>
                              <div dangerouslySetInnerHTML={{ __html: s.html }} />
                            </section>
                          ))}
                        </div>

                        {/* the next volume, announced in the manuscript */}
                        {chapterIndex === book.chapters.length - 1 &&
                          book.nextVolume && (
                            <aside className="mt-16 rounded-lg border border-dashed border-nebula/40 bg-nebula/[0.04] p-6">
                              <p className="meta-xs flex items-center gap-2 uppercase tracking-[0.18em] text-nebula">
                                <Sparkles className="size-3.5" aria-hidden="true" />
                                The next volume
                              </p>
                              <p className="mt-2 font-serif text-lg leading-snug text-foreground">
                                Book 2: Continuum Mechanics, Fields, and
                                Relativistic Mechanics
                              </p>
                              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                                It begins with{" "}
                                <em>{book.nextVolume.title}</em>, developing:
                              </p>
                              <ul className="mt-3 grid gap-1.5 text-sm text-muted-foreground sm:grid-cols-2">
                                {book.nextVolume.points.map((p) => (
                                  <li key={p} className="flex gap-2">
                                    <span
                                      aria-hidden="true"
                                      className="text-nebula/70"
                                    >
                                      →
                                    </span>
                                    <span>{p}</span>
                                  </li>
                                ))}
                              </ul>
                            </aside>
                          )}

                        {/* chapter turn */}
                        <nav
                          className="mt-14 flex items-center justify-between gap-3 border-t border-border pt-6"
                          aria-label="Chapter navigation"
                        >
                          <button
                            type="button"
                            disabled={chapterIndex === 0}
                            onClick={() =>
                              setChapterIndex((i) => Math.max(0, i - 1))
                            }
                            className="chip-btn disabled:pointer-events-none disabled:opacity-40"
                          >
                            <ArrowLeft className="size-3" aria-hidden="true" />
                            Previous
                          </button>
                          <span className="meta-xs text-muted-foreground/70">
                            {chapterIndex + 1} / {book.chapters.length}
                          </span>
                          <button
                            type="button"
                            disabled={
                              chapterIndex === book.chapters.length - 1
                            }
                            onClick={() =>
                              setChapterIndex((i) =>
                                Math.min(book.chapters.length - 1, i + 1)
                              )
                            }
                            className="chip-btn disabled:pointer-events-none disabled:opacity-40"
                          >
                            Next chapter
                            <ArrowRight className="size-3" aria-hidden="true" />
                          </button>
                        </nav>

                        <p className="mt-6 text-center meta-xs text-muted-foreground/60">
                          ← → keys turn chapters · or continue in the{" "}
                          <button
                            type="button"
                            className="link-quiet text-photon"
                            onClick={() => onModeChange("pdf")}
                          >
                            PDF volume
                          </button>
                        </p>
                      </article>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* The typeset volume — the browser's native PDF viewer,
                 framed. An <object> is used rather than an iframe so
                 that browsers which cannot display PDFs automatically
                 show the fallback below instead of a blank frame. */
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
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* The shelf                                                           */
/* ------------------------------------------------------------------ */

export function Books() {
  const [openBook, setOpenBook] = useState<Book | null>(null);
  const [mode, setMode] = useState<"tutorial" | "pdf">("tutorial");

  // External openers (command palette)
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const book = books.find((b) => b.id === id);
      if (book) {
        setMode("tutorial");
        setOpenBook(book);
      }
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
          eyebrow="Tutorial Books · Read as Tutorials or PDFs"
          title="The Library."
          lede="Two newly written volumes — the mathematical foundations and the classical mechanics that follows it — presented in full: every chapter readable as an interactive tutorial with the mathematics typeset on the page, and each complete book typeset as a downloadable PDF."
          meta="2 volumes · 1,500+ pages · 283,000 words"
        />

        {/* The shelf */}
        <div className="section-flow mt-2 grid gap-6 lg:grid-cols-2">
          {books.map((book, i) => (
            <Reveal key={book.id} delay={0.06 * i}>
              <article className="group relative flex h-full flex-col rounded-lg border border-border bg-card p-5 transition-colors duration-300 hover:border-photon/40 sm:p-6">
                <div
                  className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-b from-transparent via-transparent to-black/[0.03] opacity-0 transition-opacity duration-500 group-hover:opacity-100 dark:to-white/[0.02]"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  {/* Volume plate */}
                  <div
                    style={
                      {
                        "--cover-accent": coverAccent[book.id] ?? "#78dce8",
                        "--cover-accent-text": coverAccent[book.id] ?? "#78dce8",
                      } as CSSProperties
                    }
                    className="mx-auto w-full max-w-[190px] shrink-0 sm:mx-0 sm:w-[44%]"
                  >
                    <BookCover book={book} />
                  </div>

                  {/* The bibliographic record */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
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

                    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                      {book.blurb}
                    </p>

                    {/* Chapter whisper */}
                    <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <Sigma className="mt-0.5 size-3 shrink-0 text-photon" aria-hidden="true" />
                      <span>
                        {book.chapters.length} chapters from{" "}
                        <em>{book.chapters[1]?.title ?? book.chapters[0].title}</em>{" "}
                        to{" "}
                        <em>
                          {book.chapters[book.chapters.length - 1].title}
                        </em>{" "}
                        · prerequisites: {book.prerequisites.toLowerCase()}
                      </span>
                    </p>

                    {/* The deed */}
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMode("tutorial");
                          setOpenBook(book);
                        }}
                        aria-haspopup="dialog"
                        aria-label={`Read ${book.title} as an interactive tutorial`}
                        className="btn-key"
                      >
                        <span className="btn-key-label">Read the tutorial</span>
                        <span className="btn-key-glyph" aria-hidden="true">
                          <BookMarked className="size-3.5" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode("pdf");
                          setOpenBook(book);
                        }}
                        aria-haspopup="dialog"
                        aria-label={`Read ${book.title} as a PDF in the in-page reader`}
                        className="chip-btn"
                      >
                        <FileText className="size-3" aria-hidden="true" />
                        PDF
                      </button>
                      <a
                        href={book.file}
                        download
                        className="chip-btn"
                        aria-label={`Download ${book.title} as a PDF file`}
                      >
                        <Download className="size-3" aria-hidden="true" />
                        Download
                      </a>
                    </div>

                    <p className="mt-3 meta-xs text-muted-foreground/70">
                      {book.published}
                    </p>
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.2} className="mt-10">
          <p className="text-center meta-sm text-muted-foreground">
            Read chapter by chapter in the tutorial reader — or take the
            whole typeset volume as a PDF. The books are the site&apos;s
            own manuscripts, complete with worked examples, exercises, and
            hints.
          </p>
        </Reveal>
      </div>

      {/* The reading room — keyed by volume, so opening another book
          resets chapter position the honest way (a fresh mount) */}
      <ReaderDialog
        key={openBook?.id ?? "none"}
        book={openBook}
        mode={mode}
        onModeChange={setMode}
        onOpenChange={(o) => !o && setOpenBook(null)}
      />
    </section>
  );
}
