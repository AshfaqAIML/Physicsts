"""Merge cover + body for the three tutorial books, set metadata."""
from pypdf import PdfReader, PdfWriter

A4_W, A4_H = 595.28, 841.89

BOOKS = [
    {
        "src": "mechanics",
        "out": "/home/z/my-project/public/books/mechanics-from-the-ground-up.pdf",
        "title": "Mechanics from the Ground Up — A Tutorial Book",
        "subject": "A patient tutorial on Newtonian mechanics: kinematics, forces, energy, oscillations. Volume I of the Tutorial Books.",
    },
    {
        "src": "relativity",
        "out": "/home/z/my-project/public/books/spacetime-for-the-skeptical.pdf",
        "title": "Spacetime for the Skeptical — A Tutorial Book",
        "subject": "A friendly course in special relativity: time dilation, Lorentz transformations, E=mc2. Volume II of the Tutorial Books.",
    },
    {
        "src": "quantum",
        "out": "/home/z/my-project/public/books/a-first-look-at-quantum-weirdness.pdf",
        "title": "A First Look at Quantum Weirdness — A Tutorial Book",
        "subject": "Wave mechanics step by step: the Born rule, the Schrodinger equation, tunneling, the measurement problem. Volume III of the Tutorial Books.",
    },
]


def normalize(page, force=False):
    box = page.mediabox
    w, h = float(box.width), float(box.height)
    if force or abs(w - A4_W) > 0.5 or abs(h - A4_H) > 0.5:
        page.scale_to(A4_W, A4_H)
    return page


for book in BOOKS:
    writer = PdfWriter()
    cover = PdfReader(f"{book['src']}/cover.pdf")
    body = PdfReader(f"{book['src']}/book.pdf")
    writer.add_page(normalize(cover.pages[0], force=True))
    for page in body.pages:
        writer.add_page(normalize(page))
    writer.add_metadata(
        {
            "/Title": book["title"],
            "/Author": "The Physicist",
            "/Subject": book["subject"],
            "/Creator": "The Physicist — Portfolio Tutorial Books",
        }
    )
    with open(book["out"], "wb") as f:
        writer.write(f)
    n = len(cover.pages) + len(body.pages)
    print(f"OK {book['out']} — {n} pages")
