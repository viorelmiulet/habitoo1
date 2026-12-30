"""
Imaginile pentru pagina aplicației din Google Play (GP1): 8 capturi de telefon și imaginea de prezentare.

Rulare, cu serverul de dezvoltare și Quick view pornite:
    python3 scripts/play-shots/shoot.py            # toate
    python3 scripts/play-shots/shoot.py 4 7 prez   # doar unele (numărul capturii sau „prez”)
Scrie în /mnt/documents/google-play-2.0 (sau în `PLAY_OUT`):
    play-N-nume.png          1080×1920, cu titlu și ramă de telefon
    play-N-nume-ecran.png    1080×1920, ecranul curat
    play-prezentare-1024x500.png
Totul este PNG pe 24 de biți, fără transparență, sub 8 MB; la final scriptul verifică fiecare fișier.

Ecranele sunt cele reale ale aplicației de telefon, din Quick view, cu date inventate și fără niciun cont deschis:
- cele mai multe folosesc modul cu date inventate al aplicației (`lovable-sample-data=1`, expo/lib/sample-data.ts);
- „Publicare”, „Calendar”, conversația cu Habi și „Alege-ți asistentul” de la prima pornire nu au date în acel mod,
  așa că aplicația pornește cu o sesiune inventată, iar răspunsurile serverului sunt date de acest script (`MOCK` și
  răspunsurile proprii ale capturii); portalurile sunt făcute cu regulile reale ale serverului (portals.ts).
Nicio cerere nu pleacă spre backend sau spre un model AI: orice adresă din afara calculatorului este oprită și numită.
O captură nu se salvează dacă pe ecran apare ceva din `FORBIDDEN_TEXT`, dacă ecranul încă se mișcă sau dacă aplicația
a cerut ceva fără răspuns pregătit.
"""
import asyncio, base64, io, json, os, pathlib, subprocess, sys, urllib.parse
from playwright.async_api import async_playwright, expect
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(os.environ.get("PLAY_OUT", "/mnt/documents/google-play-2.0"))
APP, PHONE = "http://localhost:8080", "http://localhost:8081"
NOW = "2027-01-14T10:20:00+02:00"
FONTS = ROOT / "expo/assets/fonts"
NAVY, NAVY_DEEP, GOLD, CREAM, INK = (21, 36, 50), (14, 27, 39), (214, 168, 90), (246, 238, 223), (14, 30, 43)
ID = lambda n: f"00000000-0000-4000-8000-{n:012d}"

# ---------- sesiunea și răspunsurile inventate (capturile cu datele „mock”) ----------
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
EXP = 1830000000
USER = {"id": ID(1), "aud": "authenticated", "role": "authenticated", "email": "ana@example.com", "app_metadata": {}, "user_metadata": {}, "created_at": "2026-01-01T00:00:00Z"}
SESSION = {"access_token": b64({"alg": "HS256", "typ": "JWT"}) + "." + b64({"sub": ID(1), "exp": EXP, "role": "authenticated"}) + ".exemplu", "refresh_token": "exemplu", "token_type": "bearer", "expires_in": 3600000, "expires_at": EXP, "user": USER}
def session_key():
    env = dict(line.split("=", 1) for line in subprocess.run("env", capture_output=True, text=True).stdout.splitlines() if "=" in line)
    host = urllib.parse.urlparse(env.get("EXPO_PUBLIC_SUPABASE_URL", "")).hostname or ""
    return f"sb-{host.split('.')[0]}-auth-token"

def act(n, day, hour, minute, kind, title, status="planned", who=None, prop=None, minutes=30):
    return {"id": ID(900 + n), "kind": kind, "title": title, "description": "", "at": f"2027-01-{day:02d}T{hour:02d}:{minute:02d}:00+02:00", "durationMinutes": minutes, "status": status,
            "assignedTo": {"id": ID(1), "name": "Ana Exemplu"}, "property": {"id": ID(101 + n % 4), "title": prop} if prop else None,
            "lead": {"id": ID(301 + n), "name": who, "phone": None} if who else None, "contact": None, "request": None}
ACTIVITIES = [
    act(1, 14, 9, 0, "call", "Apel de revenire", "done", "Maria Demo"),
    act(2, 14, 11, 15, "viewing", "Vizionare", who="Ioana Model", prop="Apartament 3 camere, vedere spre parc", minutes=45),
    act(3, 14, 13, 0, "meeting", "Întâlnire cu proprietarul", who="Paul Schiță", prop="Casă cu grădină, 4 camere", minutes=60),
    act(4, 14, 16, 0, "viewing", "Vizionare", who="Radu Test", prop="Garsonieră renovată lângă metrou", minutes=45),
    act(5, 14, 17, 30, "task", "Trimite oferta pe email", who="Elena Probă"),
    act(6, 12, 10, 0, "viewing", "Vizionare", "done", "Mihai Demo", "Apartament 2 camere, bloc nou"), act(7, 15, 10, 0, "viewing", "Vizionare", who="Elena Probă", prop="Casă cu grădină, 4 camere"),
    act(8, 15, 12, 30, "viewing", "Vizionare", who="Andrei Schiță", prop="Apartament 3 camere, vedere spre parc"), act(9, 18, 9, 30, "call", "Apel de revenire", who="Vlad Exemplu"),
    act(10, 20, 14, 0, "meeting", "Semnare contract", who="Cristina Mostră"), act(11, 7, 11, 0, "viewing", "Vizionare", "done", "Ioana Model", "Apartament 3 camere, vedere spre parc"),
    act(12, 22, 16, 0, "followup", "Revenire după vizionare", who="Radu Test"), act(13, 27, 10, 30, "viewing", "Vizionare", who="Maria Demo", prop="Casă cu grădină, 4 camere"),
]
def portals():
    made = subprocess.run(["bun", "scripts/play-shots/portals.ts", APP], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    # Sub bun, logo-urile sunt căi de fișier; serverul de dezvoltare le dă de la /src/assets/…
    return json.loads(made.replace(f"{APP}{ROOT}/src/", f"{APP}/src/"))
ME = {"userId": ID(1), "name": "Ana Exemplu", "email": "ana@example.com", "agencyName": "Agenția Exemplu", "isAdmin": False, "isPlatformAdmin": False, "hasAgency": True, "habi": {"m": "cls", "c": "aur", "f": "d", "asked": True, "name": "Habi"}}
# O conversație păstrată, deschisă din „Istoric”: întrebări la care Habi răspunde azi (activitățile zilei, lead-uri fără revenire).
TALK = [
    (True, "Ce am de făcut azi?"),
    (False, "Azi mai ai 4 activități:\n• 11:15 – vizionare cu Ioana Model\n• 13:00 – întâlnire cu Paul Schiță\n• 16:00 – vizionare cu Radu Test\n• 17:30 – trimite oferta către Elena Probă"),
    (True, "Care lead-uri nu au o revenire programată?"),
    (False, "Două lead-uri nu au nicio revenire programată: Mihai Demo și Andrei Schiță. Dacă vrei, le pregătesc câte o revenire pentru mâine; nu salvez nimic până nu aprobi."),
]
HABI_MOCK = {
    "/api/public/mobile/habi": lambda q: {"enabled": True, "message": None, "suggestions": [{"label": "Ce am de făcut azi?", "message": "Ce am de făcut azi?"}, {"label": "Lead-uri fără revenire", "message": "Care lead-uri nu au o revenire programată?"}]},
    "/api/public/mobile/habi/history": lambda q: {"conversations": [{"id": ID(700), "title": "Ce am de făcut azi?", "updatedAt": "2027-01-14T10:05:00+02:00"}], "waiting": []},
    "/api/public/mobile/habi/conversation": lambda q: {"messages": [{"id": ID(701 + i), "mine": mine, "content": text} for i, (mine, text) in enumerate(TALK)]},
}
# Prima pornire: contul nu a răspuns încă la „Alege-ți asistentul”, iar asistentul este pornit pentru agenție.
FIRST_MOCK = {
    "/api/public/mobile/me": lambda q: {**ME, "habi": {"m": "cls", "c": "aur", "f": "d", "asked": False, "name": "Habi"}},
    "/api/public/mobile/ai": lambda q: FIRST_AI,
}
FIRST_AI = {"used": 120, "limit": 300, "resetOn": None, "descriptionEnabled": True, "descriptionCost": 5, "correctionEnabled": True, "correctionCost": 1, "suggestionsEnabled": True, "suggestionsCost": 2,
            "leadAssistEnabled": True, "leadAssistCost": 1, "summaryEnabled": True, "summaryCost": 2, "assistantEnabled": True, "autofillEnabled": True, "autofillCost": 5, "callNoteEnabled": True, "callNoteCost": 2,
            "studioEnabled": True, "floorPlannerEnabled": True}
MOCK = {
    "/api/public/version": lambda q: {"allowed": True, "updateAvailable": False},
    "/api/public/mobile/me": lambda q: ME,
    "/api/public/mobile/inbox-counts": lambda q: {"notifications": 6, "whatsapp": 0, "whatsappConnected": False, "newLeads": 2, "oldestNewLeadAt": None, "newMatches": 0, "toSign": 1},
    "/api/public/mobile/activities": lambda q: {"activities": [a for a in ACTIVITIES if not q.get("from") or q["from"] <= a["at"][:10] + "T23" and a["at"][:10] <= q.get("to", "9")], "hasMore": False},
    f"/api/public/mobile/properties/{ID(101)}/portals": lambda q: portals(),
    # Cerute de aplicație la pornire, dar nearătate pe cele două ecrane.
    "/api/public/mobile/habi-tour": lambda q: {"offer": False, "done": []},
    "/api/public/mobile/leads": lambda q: {"leads": [], "hasMore": False, "stageCounts": {"new": 2}},
    "/api/public/mobile/properties": lambda q: {"properties": [], "hasMore": False},
    "/api/public/mobile/viewings": lambda q: {"viewings": []},
}

HABI_KEPT = {"u": ID(1), "m": "cls", "c": "aur", "f": "d", "n": "Habi", "asked": True}

# ---------- ce nu are voie să apară ----------
FORBIDDEN_TEXT = ["Reîncearcă", "Încearcă din nou", "Alege-ți asistentul", "Vrei un tur?", "Prima dată aici?", "Turul cu Habi", "nu s-a încărcat", "nu a putut fi", "Nu am putut", "Nu am găsit", "Sesiunea a expirat", "A apărut o eroare", "Eroare", "Se încarcă"]
FOUND = """(texts) => {
  const seen = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && r.bottom > 0 && r.top < innerHeight; };
  const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) for (const t of texts) if (n.textContent.includes(t) && n.parentElement && seen(n.parentElement)) out.push(t);
  for (const e of document.querySelectorAll('[role="progressbar"], [aria-busy="true"]')) if (seen(e)) out.push('încărcare');
  return [...new Set(out)];
}"""
# Datele de exemplu ale aplicației au câteva adrese și telefoane care ar putea exista; în imagini apar unele vădit inventate.
REWRITE = [["Strada Teilor 14, București", "Str. Exemplu 10, Orașul Exemplu"], ["din Aviatorilor", "din Cartierul Verde"], ["0755 550 ", "0700 000 "], ["București", "Orașul Exemplu"]]
REWRITE_JS = "(m)=>{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())for(const [a,b] of m)if(n.textContent.includes(a))n.textContent=n.textContent.replaceAll(a,b)}"
PROBLEMS = []

async def still(page, name):
    last, same = None, 0
    for _ in range(40):
        shot = await page.screenshot(type="png")
        same = same + 1 if shot == last else 0
        if same >= 2: return shot
        last = shot; await asyncio.sleep(0.4)
    PROBLEMS.append((name, "ecranul încă se mișcă")); return None

# ---------- drumul până la fiecare ecran ----------
async def habi(page):
    await page.get_by_role("button", name="Istoric").click()
    await page.get_by_role("button", name="Deschide conversația Ce am de făcut azi?").click()
    await expect(page.get_by_text("Două lead-uri nu au nicio revenire", exact=False)).to_be_visible(timeout=20000)
async def calendar(page):
    # Derulat doar cât filele să iasă din ecran: antetul, luna întreagă (cu numele ei și zilele săptămânii) și, sub ea,
    # programul de azi. La GP1 derularea ascundea numele lunii și primul rând de zile; aplicația le arată.
    await expect(page.get_by_text("Apel de revenire", exact=False).first).to_be_attached(timeout=20000)
    delta = await page.evaluate("""() => {
      // Antetul rămâne pe loc; numele lunii urcă în locul filelor „Calendar / Activități”.
      const leaf = (t) => [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent.trim() === t);
      const tab = leaf('Calendar'), month = leaf('ianuarie 2027');
      return tab && month ? Math.round(month.getBoundingClientRect().top - tab.getBoundingClientRect().top + 2) : null;
    }""")
    if delta is None: PROBLEMS.append(("6-calendar", "nu am găsit antetul")); return
    await page.mouse.move(180, 400); await page.mouse.wheel(0, delta)
    for text in ("ianuarie 2027", "Azi"): await expect(page.get_by_text(text, exact=True).first).to_be_in_viewport(timeout=20000)
    # Prima și ultima zi a lunii se văd amândouă (starea derulării nu o arată niciun alt reper).
    await page.wait_for_function("""() => ['1', '31'].every((t) => [...document.querySelectorAll('div')].some((e) => { const r = e.getBoundingClientRect();
      return e.children.length === 0 && e.textContent.trim() === t && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; }))""", timeout=20000)
async def parties(page):
    # Fișa contractului, derulată până la „Părți semnatare”: cine a semnat, cine mai are de semnat și „Semnează pe loc”.
    await expect(page.get_by_text("Semnează pe loc", exact=True)).to_be_attached(timeout=20000)
    delta = await page.evaluate("""() => {
      const b = [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Semnează pe loc');
      return b ? Math.round(b.getBoundingClientRect().bottom + 18 - innerHeight) : null;
    }""")
    if delta is None: PROBLEMS.append(("7-contracte", "nu am găsit „Semnează pe loc”")); return
    if delta > 0: await page.mouse.move(180, 400); await page.mouse.wheel(0, delta)
    for text in ("Părți semnatare", "Semnează pe loc"): await expect(page.get_by_text(text, exact=True)).to_be_in_viewport(timeout=20000)
async def first_run(page):
    # Prima pornire, derulată până la „Numele”: numele, modelele și culorile, deasupra butoanelor.
    await expect(page.get_by_role("radiogroup", name="Culoarea")).to_be_attached(timeout=20000)
    box = await page.get_by_role("heading", name="Numele", exact=True).bounding_box()
    delta = round(box["y"] - 24) if box else None
    if delta is None: PROBLEMS.append(("8-habi", "nu am găsit „Numele”")); return
    await page.mouse.move(180, 300); await page.mouse.wheel(0, delta)
    for text in ("Numele", "Modelul"): await expect(page.get_by_role("heading", name=text, exact=True)).to_be_in_viewport(timeout=20000)
async def portal_list(page): await expect(page.get_by_text("Storia", exact=False).first).to_be_visible(timeout=20000)

# număr: (fișier, titlu, adresă, date, temă, pas, textul care arată că ecranul s-a încărcat[, ce are captura aparte])
# aparte: „mock” = răspunsuri proprii, „habi” = alegerea ținută de telefon, „allow” = texte oprite altundeva, dar cerute aici,
# „size” / „clean” = un telefon mai mare (aceeași proporție), când ecranul are nevoie de loc: numele, modelele și culorile.
SHOTS = {
    "1": ("acasa", "Toată agenția,\nîn telefon", "/", "sample", "light", None, "Bună, Ana"),
    "2": ("intreaba-habi", "Întreabă-l\npe Habi", "/habi", "mock", "light", habi, "Habi", {"mock": HABI_MOCK, "clean": (432, 768, 2.5)}),
    "3": ("proprietati", "Proprietățile tale,\nla îndemână", "/properties", "sample", "light", None, "HB-10101"),
    "4": ("portaluri", "Publici pe portaluri\ndin telefon", f"/property-portals?id={ID(101)}", "mock", "light", portal_list, "Publicare"),
    "5": ("leaduri", "Niciun lead\nuitat", "/leads", "sample", "light", None, "Cristina Mostră"),
    "6": ("calendar", "Programul zilei,\nclar", "/calendar", "mock", "light", calendar, "ianuarie 2027"),
    "7": ("contracte", "Contracte semnate\npe loc", f"/contracts/{ID(802)}", "sample", "dark", parties, "Părți semnatare"),
    "8": ("habi", "Alege-ți\nasistentul", "/", "mock", "light", first_run, "Așa îl vreau", {"mock": FIRST_MOCK, "habi": {"asked": False}, "allow": ["Alege-ți asistentul"], "size": (430, 835), "clean": (432, 768, 2.5)}),
}

async def open_screen(browser, key, width, height, scale):
    name, _title, path, data, theme, step, ready = SHOTS[key][:7]
    own = SHOTS[key][7] if len(SHOTS[key]) > 7 else {}
    ctx = await browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale, color_scheme=theme, locale="ro-RO", timezone_id="Europe/Bucharest", reduced_motion="reduce")
    init = f"localStorage.setItem('habitoo.appearance', '{theme}');"
    # Alegerea asistentului, așa cum o ține telefonul după ce a vorbit cu CRM-ul: Habi standard, cu numele „Habi”.
    # Cu ea, „Asistentul meu” arată și secțiunea „Numele” (NU2), ca în aplicația reală.
    init += f"localStorage.setItem('habitoo.habi', {json.dumps(json.dumps({**HABI_KEPT, **own.get("habi", {})}))});"
    if data == "mock": init += f"localStorage.setItem({json.dumps(session_key())}, {json.dumps(json.dumps(SESSION))});"
    await ctx.add_init_script(init)
    page = await ctx.new_page(); await page.clock.set_fixed_time(NOW)
    unanswered, errors = [], []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    async def handle(route):
        url = urllib.parse.urlparse(route.request.url)
        if url.hostname in ("localhost", "127.0.0.1"): return await route.continue_()
        made = own.get("mock", {}).get(url.path) or MOCK.get(url.path)
        if made and route.request.method == "GET" and (data == "mock" or url.path == "/api/public/version"):
            query = json.loads(urllib.parse.parse_qs(url.query).get("input", ["{}"])[0])
            return await route.fulfill(json=made(query), headers={"Access-Control-Allow-Origin": "*"})
        if route.request.method == "OPTIONS": return await route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*"})
        unanswered.append(f"{route.request.method} {url.hostname}{url.path}"); await route.abort()
    await page.route("**/*", handle)
    await page.goto(PHONE + path + ("&" if "?" in path else "?") + ("lovable-sample-data=1" if data == "sample" else "gp=1"))
    await expect(page.get_by_text(ready, exact=False).first).to_be_visible(timeout=90000)
    if step: await step(page)
    await page.wait_for_function("document.fonts.status==='loaded' && [...document.images].every(i=>i.complete)")
    return ctx, page, unanswered, errors

async def capture(browser, key, width, height, scale):
    """Captura unui ecran la mărimea cerută, sau None când ecranul nu este curat."""
    label = f"{key}-{SHOTS[key][0]} {width}x{height}"
    ctx, page, unanswered, errors = await open_screen(browser, key, width, height, scale)
    try:
        if not await still(page, label): return None
        await page.evaluate(REWRITE_JS, REWRITE)
        png = await still(page, label)
        allow = (SHOTS[key][7] if len(SHOTS[key]) > 7 else {}).get("allow", [])
        found = await page.evaluate(FOUND, [t for t in FORBIDDEN_TEXT if t not in allow])
        if found or unanswered or errors or not png:
            PROBLEMS.append((label, f"pe ecran: {found}; fără răspuns: {sorted(set(unanswered))}; erori: {errors[:2]}")); return None
        return Image.open(io.BytesIO(png)).convert("RGB")
    finally:
        await ctx.close()

# ---------- desenul din jurul ecranului ----------
def font(weight, size): return ImageFont.truetype(str(FONTS / f"Onest-{weight}.ttf"), size)

def gradient(size, top, bottom):
    w, h = size; band = Image.new("RGB", (1, h))
    for y in range(h): band.putpixel((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * y / (h - 1)) for i in range(3)))
    return band.resize(size)

def status_bar(shot, scale):
    """Bara de stare neutră (oră și trei pictograme simple), desenată peste locul liber de sus al ecranului."""
    w, _ = shot.size; bg = shot.getpixel((w // 2, 4)); ink = (14, 30, 43) if sum(bg) > 380 else (230, 234, 238)
    d = ImageDraw.Draw(shot); y = 9 * scale; f = font("SemiBold", 15 * scale)
    d.text((22 * scale, y), "9:30", font=f, fill=ink)
    x = w - 22 * scale; top = y + 3 * scale; hgt = 12 * scale
    d.rounded_rectangle((x - 25 * scale, top, x - 2 * scale, top + hgt), 3 * scale, outline=ink, width=max(2, scale))  # baterie
    d.rounded_rectangle((x - 23 * scale, top + 2 * scale, x - 8 * scale, top + hgt - 2 * scale), scale, fill=ink)
    d.rounded_rectangle((x - scale, top + 4 * scale, x + scale, top + hgt - 4 * scale), scale, fill=ink)
    x -= 34 * scale
    for i in range(4):  # semnal
        bar = (3 + 3 * i) * scale; left = x - (4 - i) * 5 * scale
        d.rounded_rectangle((left, top + hgt - bar, left + 3 * scale, top + hgt), scale, fill=ink)
    return shot

def free_top(shot, scale):
    """Adevărat când primii 40 px (de telefon) ai ecranului sunt goi, deci bara de stare are loc fără să acopere ceva."""
    strip = shot.crop((0, 0, shot.size[0], 40 * scale)); return len(strip.getcolors(64) or []) == 1

def compose(key, shot):
    """Imaginea de magazin: titlu sus, ecranul real într-o ramă simplă de telefon dedesubt."""
    _name, title, _path, _data, theme, _step, _ready = SHOTS[key][:7]
    light_page = theme == "dark"  # ecranul întunecat stă pe fond deschis, celelalte pe bleumarin
    page = gradient((1080, 1920), CREAM, (238, 224, 198)) if light_page else gradient((1080, 1920), NAVY, NAVY_DEEP)
    d = ImageDraw.Draw(page); ink = INK if light_page else (255, 255, 255)
    f = font("SemiBold", 88); lines = title.split("\n"); y = 96
    for line in lines:
        width = d.textlength(line, font=f); d.text(((1080 - width) / 2, y), line, font=f, fill=ink); y += 104
    d.rounded_rectangle((500, y + 16, 580, y + 24), 4, fill=(138, 99, 36) if light_page else GOLD)
    edge, radius = 18, 76; sw, sh = shot.size; fw, fh = sw + 2 * edge, sh + 2 * edge; fx, fy = (1080 - fw) // 2, 1920 - fh - 44
    shadow = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0)); ImageDraw.Draw(shadow).rounded_rectangle((fx, fy + 18, fx + fw, fy + fh + 18), radius, fill=(0, 0, 0, 110))
    page.paste(Image.new("RGB", (1080, 1920), (0, 0, 0)), (0, 0), shadow.filter(ImageFilter.GaussianBlur(26)).split()[3])
    d = ImageDraw.Draw(page)
    d.rounded_rectangle((fx - 2, fy - 2, fx + fw + 2, fy + fh + 2), radius + 2, fill=(64, 84, 104))
    d.rounded_rectangle((fx, fy, fx + fw, fy + fh), radius, fill=(8, 14, 21))
    mask = Image.new("L", shot.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw, sh), radius - edge, fill=255)
    page.paste(shot, (fx + edge, fy + edge), mask)
    return page

async def phone_shot(browser, key):
    stem = f"play-{key}-{SHOTS[key][0]}"
    own = SHOTS[key][7] if len(SHOTS[key]) > 7 else {}
    clean = await capture(browser, key, *own.get("clean", (360, 640, 3)))
    if clean and clean.size != (1080, 1920): clean = clean.resize((1080, 1920), Image.LANCZOS)
    if clean: save(clean, OUT / f"{stem}-ecran.png", (1080, 1920))
    # În ramă: 382×742 la scara 2. Ecranele fără loc liber sus sunt refăcute mai scunde, cu o bandă pentru bara de stare.
    w, h = own.get("size", (382, 742)); band = round(40 * w / 382)
    shot = await capture(browser, key, w, h, 2)
    if shot and not free_top(shot, 2):
        lower = await capture(browser, key, w, h - band, 2)
        shot = Image.new("RGB", (2 * w, 2 * h), lower.getpixel((w, 4))) if lower else None
        if shot: shot.paste(lower, (0, 2 * band))
    if shot and shot.size != (764, 1484): shot = shot.resize((764, 1484), Image.LANCZOS)
    if clean and shot: save(compose(key, status_bar(shot, 2)), OUT / f"{stem}.png", (1080, 1920))

# ---------- imaginea de prezentare ----------
FEATURE = """([logo]) => {
  const robot = document.querySelector('.sp-rb'); if (!robot) return false;
  const box = document.createElement('div'); box.id = 'gp-prez';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:linear-gradient(120deg,#152432 0%,#0f1b27 100%);display:flex;align-items:center;justify-content:space-between;padding:0 96px 0 104px;font-family:Onest,sans-serif;overflow:hidden';
  box.innerHTML = '<div style="position:absolute;right:-120px;top:-160px;width:620px;height:620px;border-radius:50%;background:radial-gradient(circle,rgba(214,168,90,.22),rgba(214,168,90,0) 68%)"></div>'
    + '<div style="position:relative;display:flex;flex-direction:column;gap:30px"><div style="display:flex;align-items:center;gap:22px"><img src="' + logo + '" style="height:176px;width:auto;display:block"><span style="background:#d6a85a;color:#0e1e2b;font-weight:600;font-size:40px;line-height:1;padding:8px 20px;border-radius:22px">2.0</span></div>'
    + '<div style="color:#fff;font-weight:600;font-size:50px;line-height:1.1;letter-spacing:-.01em">CRM-ul imobiliar cu AI</div></div><div id="gp-habi" style="position:relative;width:300px;height:340px;display:flex;align-items:center;justify-content:center"></div>';
  document.body.appendChild(box);
  const copy = robot.cloneNode(true); copy.style.cssText = 'width:300px;height:auto;max-width:none;position:static;animation:none';
  box.querySelector('#gp-habi').appendChild(copy);
  return true;
}"""
async def feature(browser):
    """Sigla, „2.0” și Habi auriu sunt cele de pe site: imaginea se compune în pagina principală, cu fontul și desenele ei."""
    ctx = await browser.new_context(viewport={"width": 1024, "height": 500}, device_scale_factor=1, color_scheme="dark", locale="ro-RO", reduced_motion="reduce")
    page = await ctx.new_page(); await page.goto(APP + "/")
    await expect(page.locator(".sp-rb").first).to_be_attached(timeout=60000)
    logo = json.loads((ROOT / "src/assets/brand/habitoo-logo-dark.png.asset.json").read_text())["url"]
    if not await page.evaluate(FEATURE, [logo]): PROBLEMS.append(("prezentare", "Habi nu a fost găsit pe pagina principală")); return
    await page.wait_for_function("document.fonts.status==='loaded' && document.querySelector('#gp-prez img').complete && document.querySelector('#gp-prez img').naturalWidth>0")
    png = await still(page, "prezentare")
    if png: save(Image.open(io.BytesIO(png)).convert("RGB"), OUT / "play-prezentare-1024x500.png", (1024, 500))
    await ctx.close()

# ---------- salvare și verificare ----------
SAVED = []
def save(image, path, size):
    assert image.size == size, (path.name, image.size)
    path.parent.mkdir(parents=True, exist_ok=True); image.convert("RGB").save(path, "PNG", optimize=True); SAVED.append(path)

def check(path):
    """Regulile Google Play: mărimea cerută, PNG pe 24 de biți fără transparență, sub 8 MB."""
    want = (1024, 500) if "prezentare" in path.name else (1080, 1920)
    with Image.open(path) as im: size, mode, kind, alpha = im.size, im.mode, im.format, "transparency" in im.info
    weight = path.stat().st_size
    ok = size == want and mode == "RGB" and kind == "PNG" and not alpha and weight < 8 * 1024 * 1024
    print(("✓" if ok else "✗"), path.name, size, mode, f"{weight // 1024} KB")
    if not ok: PROBLEMS.append((path.name, f"{size} {mode} {kind} {weight} B"))

async def main():
    want = sys.argv[1:]
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for key in SHOTS:
            if not want or key in want: await phone_shot(browser, key)
        if not want or "prez" in want: await feature(browser)
        await browser.close()
    for path in SAVED: check(path)
    if PROBLEMS:
        print("\nProbleme:"); [print(" ", n, why) for n, why in PROBLEMS]; sys.exit(1)
if __name__ == "__main__": asyncio.run(main())
