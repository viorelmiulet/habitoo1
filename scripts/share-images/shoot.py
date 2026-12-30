"""
Imaginile de distribuire (1200×630) ale paginilor publice și ale articolelor de blog, făcute din coperta fiecăreia.

Rulare, cu serverul de dezvoltare pornit:  python3 scripts/share-images/shoot.py [adresa-serverului]
Deschide fiecare pagină, fotografiază coperta ei (`.sp-cv`), citește titlul (`h1`) și compune imaginea:
fundal bleumarin, sigla, titlul în Onest și coperta în dreapta (cu captura ei, unde pagina are una). Paginile fără copertă primesc doar titlul.
Scrie în public/assets/page-og/ și public/assets/blog-og/. După o rulare, schimbă versiunea `SHARE_IMAGE_VERSION`.
"""
import asyncio, base64, io, json, pathlib, re, sys, urllib.request
from playwright.async_api import async_playwright, expect
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
FONTS = ROOT / "src/assets/fonts"
LOGO = json.loads((ROOT / "src/assets/brand/habitoo-logo-dark-480.webp.asset.json").read_text())["url"]

def data_url(path, mime):
    return f"data:{mime};base64," + base64.b64encode(pathlib.Path(path).read_bytes()).decode()

def template(title, cover_png, logo_png):
    fonts = f"@font-face{{font-family:Onest;font-weight:400 600;src:url({data_url(FONTS / 'onest.woff2', 'font/woff2')}) format('woff2')}}"
    cover = f'<img class="cv" src="data:image/png;base64,{base64.b64encode(cover_png).decode()}">' if cover_png else ""
    return f"""<!doctype html><meta charset="utf-8"><style>{fonts}
*{{box-sizing:border-box;margin:0}}
body{{width:1200px;height:630px;overflow:hidden;background:#152432;color:#e6eaee;font-family:Onest,sans-serif;display:grid;grid-template-columns:{'1fr 540px' if cover_png else '1fr'};gap:48px;align-items:center;padding:56px 60px 56px 64px}}
.tx{{display:flex;flex-direction:column;height:100%;min-width:0}}
.logo{{height:58px;width:auto;align-self:flex-start}}
h1{{margin:auto 0;font-weight:600;letter-spacing:-.025em;line-height:1.12;font-size:60px;text-wrap:balance;overflow-wrap:break-word}}
.site{{color:#d6a85a;font-weight:600;font-size:24px}}
.cv{{width:540px;border-radius:34px;display:block}}
</style><div class="tx"><img class="logo" src="data:image/png;base64,{base64.b64encode(logo_png).decode()}"><h1>{title}</h1><p class="site">habitoo.ro</p></div>{cover}
<script>const h=document.querySelector('h1');let s=60;const max=350;document.fonts.ready.then(()=>{{while(h.getBoundingClientRect().height>max&&s>30){{s-=2;h.style.fontSize=s+'px'}}document.body.dataset.ready='1'}})</script>"""

def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

async def main():
    paths = json.loads(sys.stdin.read())
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        logo_ctx = await browser.new_context()
        resp = await logo_ctx.request.get(BASE + LOGO if LOGO.startswith("/") else LOGO)
        logo_png = io.BytesIO(); Image.open(io.BytesIO(await resp.body())).convert("RGBA").save(logo_png, "PNG")
        wide = await browser.new_context(viewport={"width": 1360, "height": 860}, device_scale_factor=2, reduced_motion="reduce")
        narrow = await browser.new_context(viewport={"width": 620, "height": 900}, device_scale_factor=2, reduced_motion="reduce")
        out_ctx = await browser.new_context(viewport={"width": 1200, "height": 630})
        for item in paths:
            path, target = item["path"], ROOT / "public/assets" / item["file"]
            page = await (narrow if path.startswith("/blog/") else wide).new_page()
            await page.goto(BASE + path)
            await expect(page.locator("h1")).to_be_visible()
            await page.add_style_tag(content='[aria-label="Consimțământ cookie-uri"]{display:none!important}.sp-hc > .sp-rb,.sp-say{display:none!important}')
            await page.wait_for_function("document.fonts.status==='loaded'")
            title = item.get("title") or re.sub(r"\s+", " ", await page.locator("h1").inner_text()).strip()
            # Captura din copertă este un fundal: se așteaptă încărcarea lui, ca imaginea să nu iasă goală.
            await page.evaluate("""async()=>{const e=document.querySelector('.sp-cv .sp-shot');if(e){const u=getComputedStyle(e).backgroundImage.match(/url\\("?([^")]+)"?\\)/);if(u){const i=new Image();i.src=u[1];await i.decode()}}await Promise.all([...document.querySelectorAll('.sp-cv img')].map(i=>i.decode().catch(()=>{})))}""")
            cover = page.locator(".sp-cv").first
            cover_png = await cover.screenshot(omit_background=True) if await cover.count() and not item.get("plain") else None
            await page.close()
            out = await out_ctx.new_page()
            await out.set_content(template(esc(title), cover_png, logo_png.getvalue()))
            await out.wait_for_function("document.body.dataset.ready==='1'")
            shot = await out.screenshot(type="png")
            await out.close()
            target.parent.mkdir(parents=True, exist_ok=True)
            Image.open(io.BytesIO(shot)).convert("RGB").save(target, "JPEG", quality=84, optimize=True, progressive=True)
            print(item["file"], target.stat().st_size // 1024, "KB", "|", title)
        await browser.close()

asyncio.run(main())
