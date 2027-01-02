"""
Imaginile de distribuire (1200×630) ale paginilor publice și ale articolelor de blog, făcute din coperta fiecăreia.

Rulare, cu serverul de dezvoltare pornit:  bun scripts/share-images/paths.ts | python3 scripts/share-images/shoot.py [adresa-serverului]
Cu `SHARE_ONLY=/integrari/vrexa` în față face numai imaginea acelei pagini (mai multe adrese, cu virgulă).
Cu `SHARE_ONLY=capturi` în față reface numai imaginile ale căror coperte arată o captură a interfeței (după `scripts/site-shots`).
Deschide fiecare pagină, fotografiază coperta ei (`.sp-cv`), citește titlul (`h1`) și compune imaginea după modelul
`SHARE_MODEL`: fundal bleumarin, sigla reală, titlul în Onest, Habi standard auriu lângă adresa site-ului și coperta în dreapta
(cu captura ei, unde pagina are una). Paginile fără copertă primesc doar titlul.
Scrie în public/assets/page-og/ și public/assets/blog-og/ și notează în src/lib/marketing/share-images.manifest.json
titlul și amprenta fiecărei imagini (model + titlu + copertă); amprenta intră și în fișierul JPEG și în adresa imaginii.
"""
import asyncio, base64, io, json, os, pathlib, re, sys, urllib.request
from playwright.async_api import async_playwright, expect
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
FONTS = ROOT / "src/assets/fonts"
LOGO = json.loads((ROOT / "src/assets/brand/habitoo-logo-dark-480.webp.asset.json").read_text())["url"]

def data_url(path, mime):
    return f"data:{mime};base64," + base64.b64encode(pathlib.Path(path).read_bytes()).decode()

def fnv(data, basis):
    h = basis
    for byte in data:
        h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"

def share_print(model, title, cover):
    """La fel ca `sharePrint` din src/lib/marketing/share-images.ts."""
    data = f"{model}\n{title}\n{cover}".encode("utf-8")
    return fnv(data, 0x811C9DC5) + fnv(data, 0x5BD1E995)

def title_html(title):
    """Un cuvânt cu cratimă („AI-ul”) nu se rupe pe două rânduri."""
    return " ".join(f'<span class="nb">{esc(w)}</span>' if "-" in w else esc(w) for w in title.split(" "))

def template(title, cover_png, logo_png, habi):
    fonts = f"@font-face{{font-family:Onest;font-weight:400 600;src:url({data_url(FONTS / 'onest.woff2', 'font/woff2')}) format('woff2')}}"
    cover = f'<img class="cv" src="data:image/png;base64,{base64.b64encode(cover_png).decode()}">' if cover_png else ""
    return f"""<!doctype html><meta charset="utf-8"><style>{fonts}
*{{box-sizing:border-box;margin:0}}
body{{width:1200px;height:630px;overflow:hidden;background:#152432;color:#e6eaee;font-family:Onest,sans-serif;display:grid;grid-template-columns:{'1fr 540px' if cover_png else '1fr'};gap:48px;align-items:center;padding:56px 60px 56px 64px}}
.tx{{display:flex;flex-direction:column;height:100%;min-width:0}}
.logo{{height:58px;width:auto;align-self:flex-start}}
h1{{margin:auto 0;font-weight:600;letter-spacing:-.025em;line-height:1.12;font-size:60px;text-wrap:balance;overflow-wrap:break-word}}
.nb{{white-space:nowrap}}
.foot{{display:flex;align-items:center;gap:14px}}
.foot svg{{width:auto;height:76px;flex:none;overflow:visible}}
.site{{color:#d6a85a;font-weight:600;font-size:24px}}
.cv{{width:540px;border-radius:34px;display:block}}
</style><div class="tx"><img class="logo" src="data:image/png;base64,{base64.b64encode(logo_png).decode()}"><h1>{title}</h1><div class="foot">{habi}<p class="site">habitoo.ro</p></div></div>{cover}
<script>const h=document.querySelector('h1');let s=60;const max=330;document.fonts.ready.then(()=>{{while(h.getBoundingClientRect().height>max&&s>30){{s-=2;h.style.fontSize=s+'px'}}document.body.dataset.ready='1'}})</script>"""

def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

async def main():
    job = json.loads(sys.stdin.read())
    paths, model, manifest = job["items"], job["model"], {}
    # CP1: `SHARE_ONLY=capturi` reface numai imaginile ale căror coperte arată o captură a interfeței; restul rămân cum sunt.
    if os.environ.get("SHARE_ONLY") == "capturi":
        paths = [item for item in paths if "|capturi " in item["cover"]]
        manifest = json.loads((ROOT / "src/lib/marketing/share-images.manifest.json").read_text())
    # IN1: `SHARE_ONLY=/integrari/vrexa` (una sau mai multe adrese, cu virgulă) face numai imaginile acelor pagini.
    elif os.environ.get("SHARE_ONLY", "").startswith("/"):
        only = set(os.environ["SHARE_ONLY"].split(","))
        paths = [item for item in paths if item["path"] in only]
        manifest = json.loads((ROOT / "src/lib/marketing/share-images.manifest.json").read_text())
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
            await page.evaluate("""async()=>{for(const e of document.querySelectorAll('.sp-cv .sp-shot, .sp-cv .sp-phshot')){const u=getComputedStyle(e).backgroundImage.match(/url\\("?([^")]+)"?\\)/);if(u){const i=new Image();i.src=u[1];await i.decode()}}await Promise.all([...document.querySelectorAll('.sp-cv img')].map(i=>i.decode().catch(()=>{})))}""")
            cover = page.locator(".sp-cv").first
            cover_png = await cover.screenshot(omit_background=True) if await cover.count() and not item.get("plain") else None
            # Imaginea blogului ia coperta articolului cel mai nou: se notează care, ca amprenta să țină de coperta lui.
            source, signature = None, item["cover"]
            if path == job["blog"] and cover_png:
                source = await page.locator(".sp-big .sp-thumb__link").first.get_attribute("href")
                signature = job["blogCovers"].get(source, signature)
            await page.close()
            stamp = share_print(model, title, signature)
            out = await out_ctx.new_page()
            await out.set_content(template(title_html(title), cover_png, logo_png.getvalue(), job["habi"]))
            await out.wait_for_function("document.body.dataset.ready==='1'")
            shot = await out.screenshot(type="png")
            await out.close()
            target.parent.mkdir(parents=True, exist_ok=True)
            Image.open(io.BytesIO(shot)).convert("RGB").save(target, "JPEG", quality=84, optimize=True, progressive=True, comment=(job["mark"] + stamp).encode())
            manifest[item["file"]] = {"title": title, "print": stamp, **({"from": source} if source else {})}
            print(item["file"], target.stat().st_size // 1024, "KB", "|", title)
        (ROOT / "src/lib/marketing/share-images.manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")
        await browser.close()

asyncio.run(main())
