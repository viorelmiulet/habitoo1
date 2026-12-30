"""
Capturile de pe site-ul public: ecranele reale ale platformei, cu date inventate, în ambele teme.

Rulare, cu serverul de dezvoltare pornit (și Quick view pentru telefon):
    python3 scripts/site-shots/shoot.py            # toate
    python3 scripts/site-shots/shoot.py pro lea    # doar unele
Scrie în public/assets/site-shots/, în ambele teme: `<cheie>-l.webp` și `<cheie>-d.webp` (1600×1000) pentru web,
`tel-*-l.webp` și `tel-*-d.webp` (614×1264) pentru telefon. După o rulare, schimbă `SITE_SHOT_VERSION` din
`src/lib/marketing/site-shots.ts` și refă imaginile de distribuire (`scripts/share-images`). Datele vin numai din
`fixtures.py`; niciun cont nu este deschis.
O captură nu se salvează dacă pe ecran apare ceva din `FORBIDDEN` (turul, „Alege-ți asistentul”, o eroare, „Reîncearcă”)
sau dacă ecranul încă se mișcă. Fiecare captură salvată își notează amprenta interfeței în
`src/lib/marketing/site-shots.manifest.json` (CP1); `site-shots.test.ts` numește capturile rămase mai vechi.
`SHOTS_OUT=/alt/dosar` scrie în altă parte, fără să atingă manifestul.
"""
import asyncio, io, json, os, pathlib, subprocess, sys
from playwright.async_api import async_playwright, expect
from PIL import Image, ImageDraw
import harness as h

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(os.environ["SHOTS_OUT"]) if os.environ.get("SHOTS_OUT") else ROOT / "public/assets/site-shots"
MANIFEST = ROOT / "src/lib/marketing/site-shots.manifest.json"
W, H, SCALE = 1360, 850, 1600 / 1360
APP, PHONE = "http://localhost:8080", "http://localhost:8081"

# cheie: (adresa, pasul de dinaintea capturii). Cheia este desenul paginii publice care arată captura.
async def cards(page):
    await page.locator("#continut").get_by_role("button", name="Carduri").scroll_into_view_if_needed()
    await page.evaluate("(()=>{const b=[...document.querySelectorAll('#continut button')].find(x=>x.textContent.trim()==='Carduri');const y=b.getBoundingClientRect().top-96;const s=document.scrollingElement;s.scrollTop+=y;for(let e=b.parentElement;e;e=e.parentElement){if(e.scrollHeight>e.clientHeight+4&&getComputedStyle(e).overflowY!=='visible'){e.scrollTop+=y;break}}})()")
async def table(page):
    await page.locator("#continut").get_by_role("button", name="Afișare în Listă").click()
    await cards(page)
SHOTS = {
    "hom": ("/app", None), "pro": ("/app/properties", cards), "lea": ("/app/leads", None), "ans": ("/app/developments", None),
    "cli": ("/app/contacts", None), "cer": ("/app/requests", None), "mat": ("/app/matching", None), "act": ("/app/activities", None),
    "cal": ("/app/calendar", None), "obi": ("/app/goals", None), "rap": ("/app/reports", None), "con": ("/app/contracts", None),
    "usr": ("/app/team", None), "col": ("/app/collaboration", None), "com": ("/app/comisioane", None), "acp": ("/app/acp", None),
    "own": ("/app/anunturi-particulari", None), "web": ("/app/properties", table), "ext": ("/app/extensie/conectare?nonce=exemplu2027", None),
}
# Ecranele de telefon: numele fișierului și drumul până la ele, pornind de pe Acasă.
async def today(page): await page.get_by_role("button", name="Deschide Astăzi").click()
async def leads(page): await page.get_by_role("tab", name="Lead-uri").click()
async def client(page):
    await page.get_by_role("tab", name="Clienți").click()
    await page.get_by_role("button").filter(has_text="Exemplu").first.click()
PHONE_TEXT = [["Strada Teilor 14, București", "Str. Exemplu 10, Orașul Exemplu"], ["0755 550 110", "0700 000 110"]]
PHONE_SHOTS = {"tel": None, "tel-azi": today, "tel-lea": leads, "tel-cli": client}
# Operații ale căror rezultate nu apar în partea de ecran fotografiată; restul lipsurilor sunt semnalate.
QUIET = {"getMyAiCredits", "getDailyBrief", "getManagerDashboard", "getPrivateListingImports", "getPropertiesPortalMatrix", "getHomeEurRate", "getRealEstateNews"}
READY = "document.fonts.status==='loaded' && !document.querySelector('#continut [data-slot=\"skeleton\"], #continut .animate-pulse, #continut [aria-busy=\"true\"]') && [...document.images].every(i=>i.complete)"

# Ce nu are voie să apară într-o captură: texte vizibile și elemente ale turului, ale ghidurilor și ale erorilor.
FORBIDDEN_TEXT = ["Reîncearcă", "Încearcă din nou", "Alege-ți asistentul", "Vrei un tur?", "Prima dată aici?", "Turul cu Habi", "nu s-a încărcat", "nu a putut fi", "Sesiunea a expirat", "A apărut o eroare", "Eroare"]
FORBIDDEN_CSS = "[aria-busy='true'], [data-slot='skeleton'], .animate-pulse, .tr-layer, .tr-say, .tr-wel, [class^='tr-'], [data-habi-hint], [role='alertdialog'], [data-sonner-toast]"
FOUND = """([texts, css]) => {
  const seen = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && r.bottom > 0 && r.top < innerHeight; };
  const out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) for (const t of texts) if (n.textContent.includes(t) && n.parentElement && seen(n.parentElement)) out.push(t);
  for (const e of document.querySelectorAll(css)) if (seen(e)) out.push(e.className || e.tagName);
  return [...new Set(out)];
}"""
PROBLEMS = []

async def clean(page, name):
    """Adevărat când pe ecran nu este nimic din ce nu are voie să apară într-o captură."""
    found = await page.evaluate(FOUND, [FORBIDDEN_TEXT, FORBIDDEN_CSS])
    if found: PROBLEMS.append((name, found)); print("  ✗", name, "nu a fost salvată; pe ecran:", found)
    return not found

async def still(page, name=""):
    """Captura, abia când trei cadre la rând sunt la fel (grafice, poze și intrări animate terminate); altfel None."""
    last, same = None, 0
    for _ in range(50):
        shot = await page.screenshot(type="png")
        same = same + 1 if shot == last else 0
        if same >= 2: return shot
        last = shot; await asyncio.sleep(0.5)
    PROBLEMS.append((name, ["ecranul încă se mișcă"])); print("  ✗", name, "nu a fost salvată: ecranul încă se mișcă"); return None

SAVED = []
HEAVIER = []

def budget(name):
    """Greutatea capturii din versiunea salvată a proiectului (CP1: o captură refăcută nu îngreunează pagina)."""
    for old in (name, name.replace("-l.webp", ".webp").replace("-d.webp", ".webp")):
        found = subprocess.run(["git", "cat-file", "-s", f"HEAD:public/assets/site-shots/{old}"], cwd=ROOT, capture_output=True, text=True)
        if found.returncode == 0: return int(found.stdout)
    return None

def save(png, path, size, alpha=False):
    im = Image.open(io.BytesIO(png)).convert("RGBA" if alpha else "RGB")
    if im.size != size: im = im.resize(size, Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    limit, quality = budget(path.name), 74
    while True:
        out = io.BytesIO(); im.save(out, "WEBP", quality=quality, method=6)
        if limit is None or out.tell() <= limit or quality <= 30: break
        quality -= 2
    path.write_bytes(out.getvalue())
    SAVED.append(path.name)
    over = "" if limit is None or out.tell() <= limit else f"  ! peste cea veche cu {(out.tell() - limit) // 1024 + 1} KB"
    if over: HEAVIER.append((path.name, limit, out.tell()))
    print(path.name, im.size, path.stat().st_size // 1024, "KB", f"q{quality}", over)

async def web(browser, keys):
    for theme, suffix in (("light", "l"), ("dark", "d")):
        ctx, page = await h.open_page(browser, theme, W, H, SCALE)
        errors = []; page.on("pageerror", lambda e: errors.append(str(e)[:160]))
        for key in keys:
            path, step = SHOTS[key]
            h.LOG.clear(); errors.clear()
            await page.goto(APP + path)
            await expect(page.locator("[data-app-shell]")).to_be_visible(timeout=40000)
            await expect(page.locator("#continut").locator("h1, h2").first).to_be_visible(timeout=20000)
            try: await page.wait_for_function(READY, timeout=15000)
            except Exception: print("  !", key, "încă se încarcă ceva")
            if step:
                await step(page)
                try: await page.wait_for_function(READY, timeout=15000)
                except Exception: print("  !", key, "încă se încarcă ceva")
            missing = sorted({x[1] for x in h.LOG if x[0] == "FN" and x[2] == "-"} - QUIET); writes = [x for x in h.LOG if x[0] == "WRITE"]
            if missing or writes or errors: print("  ", key, theme, "fără răspuns:", missing, "scrieri:", writes, "erori:", errors[:2])
            if missing or writes or errors: PROBLEMS.append((f"{key}-{suffix}", ["fără răspuns: " + ", ".join(missing), f"scrieri: {len(writes)}", f"erori: {len(errors)}"])); continue
            name = f"{key}-{suffix}"
            png = await still(page, name)
            if png and await clean(page, name): save(png, OUT / f"{name}.webp", (1600, 1000))
        await ctx.close()

def framed(png):
    """Ecranul de telefon într-o ramă simplă desenată (colțuri rotunde, margine închisă), pe fond transparent."""
    size, edge, radius = (614, 1264), 16, 84
    shot = Image.open(io.BytesIO(png)).convert("RGBA").resize((size[0] - 2 * edge, size[1] - 2 * edge), Image.LANCZOS)
    mask = Image.new("L", shot.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, *shot.size), radius - edge, fill=255)
    out = Image.new("RGBA", size, (0, 0, 0, 0)); ImageDraw.Draw(out).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius, fill=(14, 22, 32, 255))
    out.paste(shot, (edge, edge), mask)
    buf = io.BytesIO(); out.save(buf, "PNG"); return buf.getvalue()

async def phone(browser, keys):
    for theme, suffix in (("light", "l"), ("dark", "d")):
        ctx = await browser.new_context(viewport={"width": 388, "height": 821}, device_scale_factor=1.5, color_scheme=theme, locale="ro-RO", timezone_id="Europe/Bucharest", reduced_motion="reduce")
        # Alegerea temei din aplicație (lib/appearance.ts), pusă înainte de prima încărcare.
        await ctx.add_init_script(f"localStorage.setItem('habitoo.appearance', '{theme}')")
        page = await ctx.new_page()
        await page.clock.set_fixed_time(h.fx.NOW)
        for key in keys:
            name = f"{key}-{suffix}"
            await page.goto(PHONE + "/?lovable-sample-data=1")
            await expect(page.get_by_role("tab").first).to_be_visible(timeout=90000)
            if PHONE_SHOTS[key]: await PHONE_SHOTS[key](page)
            await page.wait_for_function("document.fonts.status==='loaded'")
            if not await still(page, name): continue
            # Datele de exemplu ale aplicației folosesc o adresă care ar putea exista; în captură apare una vădit inventată.
            await page.evaluate("(m)=>{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())for(const [a,b] of m)if(n.textContent.includes(a))n.textContent=n.textContent.replace(a,b)}", PHONE_TEXT)
            png = await still(page, name)
            if png and await clean(page, name): save(framed(png), OUT / f"{name}.webp", (614, 1264), alpha=True)
        await ctx.close()

def note():
    """Notează amprenta interfeței pentru capturile salvate acum; cele nefăcute își păstrează amprenta veche."""
    if os.environ.get("SHOTS_OUT") or not SAVED: return
    prints = json.loads(subprocess.run(["bun", "scripts/site-shots/prints.ts"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)["prints"]
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    for name in SAVED:
        stem = name[:-len(".webp")]
        manifest[stem] = {"print": prints[stem[:-2]], "bytes": (OUT / name).stat().st_size}
    MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), indent=2, ensure_ascii=False) + "\n")
    print("manifest:", len(SAVED), "capturi notate")

async def main():
    want = sys.argv[1:]
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        web_keys = [k for k in SHOTS if not want or k in want]
        if web_keys: await web(browser, web_keys)
        phone_keys = [k for k in PHONE_SHOTS if not want or k in want]
        if phone_keys: await phone(browser, phone_keys)
        await browser.close()
    note()
    if HEAVIER: print("\nMai grele decât cele vechi, și la calitatea minimă:", HEAVIER)
    if PROBLEMS:
        print("\nCapturi nesalvate:"); [print(" ", n, why) for n, why in PROBLEMS]; sys.exit(1)
asyncio.run(main())
