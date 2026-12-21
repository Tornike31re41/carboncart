"""Draws the two sample receipts bundled with the app (synthetic, for demos)."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random
random.seed(7)
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def receipt(path, header, lines, footer, font, bold, width=34):
    f = ImageFont.truetype(font, 30); fb = ImageFont.truetype(bold, 34)
    W = 760; lh = 46
    H = 120 + lh * (len(header) + len(lines) + len(footer) + 4)
    im = Image.new("L", (W, H), 250); d = ImageDraw.Draw(im)
    y = 50
    for h in header:
        w = d.textlength(h, font=fb); d.text(((W - w) / 2, y), h, font=fb, fill=20); y += lh
    y += lh // 2
    d.line([40, y, W - 40, y], fill=90, width=2); y += lh // 2
    for name, price in lines:
        d.text((50, y), name, font=f, fill=25)
        if price:
            w = d.textlength(price, font=f); d.text((W - 50 - w, y), price, font=f, fill=25)
        y += lh
    d.line([40, y + 6, W - 40, y + 6], fill=90, width=2); y += lh
    for name, price in footer:
        d.text((50, y), name, font=fb, fill=20)
        w = d.textlength(price, font=fb); d.text((W - 50 - w, y), price, font=fb, fill=20); y += lh
    # paper texture + slight blur, like a phone photo
    px = im.load()
    for _ in range(W * H // 40):
        x, yy = random.randrange(W), random.randrange(H); px[x, yy] = max(0, px[x, yy] - random.randint(0, 40))
    im = im.filter(ImageFilter.GaussianBlur(0.6)).rotate(-1.2, expand=True, fillcolor=210)
    bg = Image.new("RGB", (im.width + 80, im.height + 80), (120, 110, 95)); bg.paste(im.convert("RGB"), (40, 40))
    bg.save(path)

receipt("static/samples/receipt-en.png",
  ["GREEN VALLEY MARKET", "123 Main St"],
  [("GRND BEEF 80/20", "8.49"), ("1.10 lb @ 7.72/lb", ""), ("CHKN BREAST FILLET", "9.99"), ("WHOLE MILK 1 GAL", "4.29"),
   ("CHEDDAR CHEESE", "5.49"), ("LARGE EGGS 12CT", "3.99"), ("BANANAS", "1.29"), ("ROMA TOMATOES", "2.49"),
   ("BASMATI RICE 2LB", "4.99"), ("WHITE BREAD LOAF", "2.79"), ("GROUND COFFEE", "8.99"), ("DISH SOAP", "3.49"),
   ("RED LENTILS", "2.19"), ("BROCCOLI CROWNS", "2.99")],
  [("SUBTOTAL", "67.47"), ("TAX", "1.12"), ("TOTAL", "68.59")], MONO, MONO_B)

receipt("static/samples/receipt-ka.png",
  ["მწვანე ბაზარი", "თბილისი"],
  [("ძროხის ხორცი 0.8 კგ", "22.40"), ("ქათმის ფილე", "12.90"), ("რძე 1ლ", "4.20"), ("სულგუნი", "9.80"),
   ("კვერცხი 10ც", "5.50"), ("პური შოთი", "1.20"), ("კარტოფილი 2 კგ", "3.60"), ("პომიდორი", "4.50"),
   ("ლობიო", "3.90"), ("ვაშლი", "3.20"), ("ღვინო საფერავი", "18.00")],
  [("ჯამი", "89.20")], SANS, SANS_B)
print("ok")
