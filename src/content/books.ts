/**
 * THE TUTORIAL BOOKS — newly written volumes, readable as PDFs
 * on this very page. Every book is a real file in /public/books,
 * generated from the LaTeX sources in /book-src.
 *
 * To add a new book: drop the PDF into public/books, then add an
 * entry here. The shelf, the reader, and the command palette all
 * read from this single list.
 */

export type BookChapter = {
  number: string;
  title: string;
};

export type Book = {
  id: string;
  volume: string;
  index: string;
  title: string;
  subtitle: string;
  discipline: string;
  level: string;
  /** Back-cover blurb — what the reader is promised */
  blurb: string;
  pages: number;
  words: number;
  fileSize: string;
  /** Public path to the PDF — served straight from /public */
  file: string;
  /** Chapter list, as printed in the book's own contents page */
  chapters: BookChapter[];
  prerequisites: string;
  published: string;
};

export const books: Book[] = [
  {
    id: "mechanics",
    volume: "Volume I",
    index: "B·I",
    title: "Mechanics from the Ground Up",
    subtitle:
      "A patient tutorial on Newtonian mechanics — every formula derived in front of you.",
    discipline: "Classical Mechanics",
    level: "Beginner-friendly",
    blurb:
      "Position, velocity, forces, energy, and oscillations — rebuilt from first principles with worked examples, honest warnings about where each formula stops being true, and exercises whose solutions are actually provided. Written for the patient beginner who wants understanding, not memorization.",
    pages: 10,
    words: 4232,
    fileSize: "210 KB",
    file: "/books/mechanics-from-the-ground-up.pdf",
    chapters: [
      { number: "1", title: "The Language of Motion" },
      { number: "2", title: "The Constant-Acceleration Toolkit" },
      { number: "3", title: "Forces: Newton's Three Laws, Honestly" },
      { number: "4", title: "Energy: The Great Bookkeeping System" },
      { number: "5", title: "Oscillations: When Physics Sings" },
      { number: "6", title: "Where the Road Bends Next" },
      { number: "A", title: "Hints and Solutions" },
    ],
    prerequisites: "High-school algebra and trigonometry",
    published: "First Edition · December 2026",
  },
  {
    id: "relativity",
    volume: "Volume II",
    index: "B·II",
    title: "Spacetime for the Skeptical",
    subtitle:
      "A friendly course in special relativity — two postulates, Pythagoras, and nothing mystical.",
    discipline: "Special Relativity",
    level: "Beginner-friendly",
    blurb:
      "Time dilation derived with a light clock and the Pythagorean theorem, the Lorentz transformation built from its invariants, and E = mc² on the back of an envelope — followed by an explicit chapter on what relativity does not say. The twin paradox is resolved honestly, not waved away.",
    pages: 8,
    words: 3643,
    fileSize: "200 KB",
    file: "/books/spacetime-for-the-skeptical.pdf",
    chapters: [
      { number: "1", title: "The Trouble with Light" },
      { number: "2", title: "Moving Clocks Run Slow" },
      { number: "3", title: "Space Contracts, Simultaneity Breaks" },
      { number: "4", title: "The Lorentz Transformation" },
      { number: "5", title: "The Most Famous Equation" },
      { number: "6", title: "What Relativity Does Not Say" },
      { number: "A", title: "Hints and Solutions" },
    ],
    prerequisites: "Algebra, the Pythagorean theorem, patience",
    published: "First Edition · December 2026",
  },
  {
    id: "quantum",
    volume: "Volume III",
    index: "B·III",
    title: "A First Look at Quantum Weirdness",
    subtitle:
      "Wave mechanics, step by step — nothing mystical smuggled in.",
    discipline: "Quantum Mechanics",
    level: "First serious encounter",
    blurb:
      "From the double-slit experiment to the Schrödinger equation, solved inside a box where quantization is derived rather than asserted. Tunneling is calibrated against real alpha decay and the scanning tunneling microscope, and the measurement problem is marked honestly at the border of the consensus core.",
    pages: 9,
    words: 3784,
    fileSize: "211 KB",
    file: "/books/a-first-look-at-quantum-weirdness.pdf",
    chapters: [
      { number: "1", title: "Where Classical Physics Cracks" },
      { number: "2", title: "The Wave Function and Its Meaning" },
      { number: "3", title: "The Schrödinger Equation and the Particle in a Box" },
      { number: "4", title: "Tunneling: Walking Through Walls" },
      { number: "5", title: "Measurement and the Limits of Knowledge" },
      { number: "6", title: "A Reading Map for the Curious" },
      { number: "A", title: "Hints and Solutions" },
    ],
    prerequisites: "Comfort with derivatives; complex numbers by osmosis",
    published: "First Edition · December 2026",
  },
];
