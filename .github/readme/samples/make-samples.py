"""Makes the made-up documents the README loops record. Nothing here is real: the
names, addresses and numbers are invented, and each page says it is a sample.

Run: python3 .github/readme/samples/make-samples.py (needs Pillow and DejaVu fonts).
"""
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).parent
W, H = 1275, 1650  # US Letter at 150 dpi
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
f = lambda path, size: ImageFont.truetype(path, size)

LEASE = [
    ("h", "Residential Lease Agreement"),
    ("s", "Maple Court Apartments · 418 Harbor Street, Unit 3B · Portland, OR 97204"),
    ("p", "This lease is made on March 1, 2026 between Maple Court Property Management (the Landlord) and Jordan Ellis (the Tenant) for the apartment named above."),
    ("b", "1. Term"),
    ("p", "The lease begins on March 1, 2026 and ends on February 28, 2027. After that it continues month to month until either side gives 30 days' written notice."),
    ("b", "2. Rent"),
    ("p", "Rent is $1,650.00 a month, due on the first day of each month. Payments are made by bank transfer from account 4417 2290 0381 to the Landlord's account."),
    ("b", "3. Security deposit"),
    ("p", "The Tenant pays a deposit of $1,650.00 before moving in. It is returned within 31 days of the end of the lease, less any unpaid rent or repair costs."),
    ("b", "4. Utilities"),
    ("p", "The Tenant pays for electricity, internet and gas. Water, sewer and trash are included in the rent."),
]
TERMS = [
    ("b", "5. Use of the apartment"),
    ("p", "The apartment is a private home for the Tenant and the people named on the application. No business may be run from it without written consent."),
    ("b", "6. Repairs"),
    ("p", "The Tenant reports any damage or needed repair in writing within 7 days. The Landlord makes repairs within a reasonable time and gives 24 hours' notice before entering."),
    ("b", "7. Pets"),
    ("p", "One cat or one dog under 40 pounds is allowed with a pet deposit of $300.00."),
    ("b", "8. Parking"),
    ("p", "Space 12 in the rear lot is assigned to the Tenant. Guests use street parking."),
    ("b", "9. Notices"),
    ("p", "Notices go to the addresses on the first page, or by email to the addresses the parties give each other in writing."),
]
SIGN = [
    ("b", "10. Entire agreement"),
    ("p", "This lease, with the move-in checklist, is the whole agreement between the parties. Any change must be in writing and signed by both."),
    ("b", "Signatures"),
    ("p", "By signing below, both parties agree to the terms of this lease."),
    ("sig", "Landlord: Maple Court Property Management"),
    ("sig", "Tenant: Jordan Ellis"),
]


def wrap(draw, text, font, width):
    words, lines, line = text.split(), [], ""
    for w in words:
        t = (line + " " + w).strip()
        if draw.textlength(t, font=font) > width:
            lines.append(line)
            line = w
        else:
            line = t
    return lines + [line]


def page(blocks, number):
    im = Image.new("RGB", (W, H), (252, 251, 247))
    d = ImageDraw.Draw(im)
    x, y, width = 130, 140, W - 260
    for kind, text in blocks:
        if kind == "h":
            d.text((x, y), text, font=f(BOLD, 46), fill=(25, 25, 30))
            y += 78
        elif kind == "s":
            d.text((x, y), text, font=f(SANS, 22), fill=(90, 90, 95))
            y += 34
            d.line([(x, y), (x + width, y)], fill=(180, 180, 180), width=2)
            y += 44
        elif kind == "b":
            y += 14
            d.text((x, y), text, font=f(BOLD, 28), fill=(25, 25, 30))
            y += 46
        elif kind == "p":
            for line in wrap(d, text, f(FONT, 26), width):
                d.text((x, y), line, font=f(FONT, 26), fill=(40, 40, 45))
                y += 40
            y += 14
        elif kind == "sig":
            y += 80
            d.line([(x, y), (x + 560, y)], fill=(60, 60, 60), width=2)
            d.line([(x + 700, y), (x + width, y)], fill=(60, 60, 60), width=2)
            d.text((x, y + 12), text, font=f(SANS, 22), fill=(70, 70, 75))
            d.text((x + 700, y + 12), "Date", font=f(SANS, 22), fill=(70, 70, 75))
            y += 60
    d.text((x, H - 110), f"Page {number} of 3", font=f(SANS, 20), fill=(110, 110, 115))
    note = "Sample document made up for the Collated demo"
    d.text((W - 130 - d.textlength(note, font=f(SANS, 20)), H - 110), note, font=f(SANS, 20), fill=(110, 110, 115))
    return im


def surface(size, seed, base=(118, 92, 66)):
    """A wooden table: streaks of brown, blurred."""
    rnd = random.Random(seed)
    im = Image.new("RGB", size, base)
    d = ImageDraw.Draw(im)
    for y in range(0, size[1], 3):
        k = rnd.randint(-14, 14)
        d.line([(0, y), (size[0], y + rnd.randint(-6, 6))], fill=tuple(max(0, c + k) for c in base), width=3)
    return im.filter(ImageFilter.GaussianBlur(2))


def photo(doc, corners, seed, size=(1200, 1600), light=0.18):
    """The page photographed on a table: corners are where its TL, TR, BR, BL land."""
    bg = surface(size, seed)
    # Shadow first, slightly offset.
    shadow = Image.new("L", size, 0)
    ImageDraw.Draw(shadow).polygon([(x + 10, y + 14) for x, y in corners], fill=70)
    bg.paste((30, 22, 15), mask=shadow.filter(ImageFilter.GaussianBlur(14)))
    # Perspective: find the transform that maps output corners back onto the page.
    src = [(0, 0), (W, 0), (W, H), (0, H)]
    coeffs = _coeffs(corners, src)
    warped = doc.transform(size, Image.PERSPECTIVE, coeffs, Image.BICUBIC)
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon(corners, fill=255)
    bg.paste(warped, mask=mask)
    # Uneven light: darker toward one corner, as phone photos are.
    grad = Image.linear_gradient("L").resize((size[0] * 2, size[1] * 2)).rotate(35, fillcolor=255)
    grad = grad.crop((size[0] // 2, size[1] // 2, size[0] // 2 + size[0], size[1] // 2 + size[1]))
    dark = Image.new("RGB", size, (0, 0, 0))
    bg = Image.composite(dark, bg, grad.point(lambda v: int(v * light)))
    return bg.filter(ImageFilter.GaussianBlur(0.6))


def _coeffs(pa, pb):
    import numpy as np

    rows = []
    for (x, y), (u, v) in zip(pa, pb):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(rows, dtype=float)
    b = np.array(pb, dtype=float).reshape(8)
    return np.linalg.solve(a, b).tolist()


if __name__ == "__main__":
    pages = [page(LEASE, 1), page(TERMS, 2), page(SIGN, 3)]
    for i, p in enumerate(pages, 1):
        p.save(HERE / f"lease-page-{i}.png")
    # Phone photos of the three pages, taken out of order.
    shots = {
        "IMG_2041.jpg": (pages[1], [(150, 170), (1060, 150), (1080, 1430), (130, 1450)], 1),
        "IMG_2042.jpg": (pages[0], [(140, 160), (1070, 180), (1050, 1460), (120, 1430)], 2),
        "IMG_2043.jpg": (pages[2], [(160, 150), (1050, 170), (1070, 1450), (140, 1440)], 3),
    }
    for name, (doc, corners, seed) in shots.items():
        photo(doc, corners, seed).save(HERE / name, quality=88)
    # One taken at an angle, to straighten and crop.
    photo(pages[0], [(260, 230), (1010, 120), (1110, 1390), (90, 1500)], 4, light=0.25).save(
        HERE / "IMG_2050.jpg", quality=88
    )
