"""NW1 — imaginile newsletterului (PNG la dimensiune dublă, găzduite în public/assets/newsletter):
iconițele colorate din `hb-glyphs.ts` (lista fixă din `sections.ts`) și Habi standard, auriu.
Rulare: python3 scripts/newsletter-assets/make.py  (cu serverul de dezvoltare pornit, pentru Habi)."""
import asyncio, base64, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/newsletter"
KEYS = re.search(r"SECTION_ICON_LABELS[^{]*\{([^}]*)\}", (ROOT / "src/lib/announcements/sections.ts").read_text()).group(1)
KEYS = re.findall(r"(\w+):\s*\"", KEYS)
GLYPHS = {}
for line in (ROOT / "src/components/icons/hb-glyphs.ts").read_text().splitlines():
    m = re.match(r"\s+(\w+): (\[.*\]),$", line)
    if m: GLYPHS[m.group(1)] = json.loads(m.group(2))
SIZE = 48  # mărimea afișată; fișierul are dublul

ICON = """<html><body style="margin:0;background:transparent"><div id="i" style="width:{s}px;height:{s}px;border-radius:15px;display:grid;place-items:center;
background:linear-gradient(155deg,{c1},{c2});box-shadow:inset 0 1px 0 #ffffff4d"><svg viewBox="0 0 24 24" style="width:28px;height:28px;overflow:visible">{p}</svg></div>
<style>.a{{fill:#fff}}.b{{fill:#ffffff94}}.k{{fill:{c2}}}.sa{{fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}}.sb{{fill:none;stroke:#ffffff94;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}}</style></body></html>"""

async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    font = base64.b64encode((ROOT / "src/assets/fonts/onest.woff2").read_bytes()).decode()
    (ROOT / "src/lib/announcements/onest-font.server.ts").write_text('/** NW1 — fontul Onest (grosimi 400–600), ca să poată fi servit e-mailurilor cu antetul de partajare între site-uri.\n * Generat de `scripts/newsletter-assets/make.py` din `src/assets/fonts/onest.woff2`; nu se editează de mână. */\nexport const ONEST_WOFF2_BASE64 =\n  "' + font + '";\n')
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(viewport={"width": 1280, "height": 1800}, device_scale_factor=2, reduced_motion="reduce")
        page = await ctx.new_page()
        for k in KEYS:
            c1, c2, paths = GLYPHS[k]
            await page.set_content(ICON.format(s=SIZE, c1=c1, c2=c2, p=paths))
            await page.locator("#i").screenshot(path=str(OUT / f"icon-{k}.png"), omit_background=True)
        await page.goto("http://localhost:8080/", wait_until="domcontentloaded")
        await expect(page.locator(".sp-rb").first).to_be_attached(timeout=60000)
        await page.evaluate("""() => {
          const robot = [...document.querySelectorAll('.sp-rb')].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
          const copy = robot.cloneNode(true);
          const box = document.createElement('div'); box.id = 'nw-habi';
          box.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;width:150px;height:190px;display:flex;align-items:center;justify-content:center;background:transparent';
          copy.style.cssText = 'width:150px;height:auto;position:static;margin:0;transform:none';
          box.appendChild(copy);
          for (const el of [...document.body.children]) el.style.visibility = 'hidden';
          document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent';
          document.body.appendChild(box);
        }""")
        await page.locator("#nw-habi").screenshot(path=str(OUT / "habi.png"), omit_background=True)
        await b.close()
    print("ok", len(KEYS), "iconițe")

asyncio.run(main())
