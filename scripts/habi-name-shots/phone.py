import asyncio, json, sys, urllib.parse, pathlib, re
sys.path.insert(0, "/dev-server/scripts/play-shots")
import shoot
from shoot import SESSION, session_key, MOCK, ID, PHONE, NOW
from playwright.async_api import async_playwright, expect
from dom_sanity import dom_sanity

OUT = pathlib.Path("/tmp/browser/nu2/shots"); FAILS = []
AI = {"used":120,"limit":300,"resetOn":None,"descriptionEnabled":True,"descriptionCost":5,"correctionEnabled":True,"correctionCost":1,"suggestionsEnabled":True,"suggestionsCost":2,"leadAssistEnabled":True,"leadAssistCost":1,"summaryEnabled":True,"summaryCost":2,"assistantEnabled":True,"autofillEnabled":True,"autofillCost":5,"callNoteEnabled":True,"callNoteCost":2,"studioEnabled":True,"floorPlannerEnabled":True}
START = {"enabled": True, "message": None, "suggestions": [{"label": "Ce am de făcut azi?", "message": "Ce am de făcut azi?"}]}
def fail(tag, what): FAILS.append(f"{tag}: {what}"); print("FAIL", tag, what)

async def make(browser, w, h, theme, habi, offline=None, keep=None):
    ctx = await browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=theme, locale="ro-RO", timezone_id="Europe/Bucharest", reduced_motion="reduce")
    init = f"localStorage.setItem('habitoo.appearance', '{theme}');localStorage.setItem({json.dumps(session_key())}, {json.dumps(json.dumps(SESSION))});"
    if keep: init += f"localStorage.setItem('habitoo.habi', {json.dumps(json.dumps(keep))});"
    await ctx.add_init_script(init)
    page = await ctx.new_page(); await page.clock.set_fixed_time(NOW)
    st = {"habi": habi, "posts": [], "unanswered": [], "errors": [], "offline": offline or []}
    page.on("pageerror", lambda e: st["errors"].append(str(e)[:200]))
    async def handle(route):
        url = urllib.parse.urlparse(route.request.url); cors = {"Access-Control-Allow-Origin": "*"}
        if url.hostname in ("localhost", "127.0.0.1"): return await route.continue_()
        if route.request.method == "OPTIONS": return await route.fulfill(status=204, headers={**cors, "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*"})
        if st["offline"] == "all" or url.path in st["offline"]: return await route.abort()
        if url.path == "/api/public/mobile/me":
            me = MOCK[url.path]({}); me["habi"] = st["habi"]; return await route.fulfill(json=me, headers=cors)
        if url.path == "/api/public/mobile/ai": return await route.fulfill(json=AI, headers=cors)
        if url.path == "/api/public/mobile/habi" and route.request.method == "GET": return await route.fulfill(json=START, headers=cors)
        if url.path == "/api/public/mobile/habi-look" and route.request.method == "POST":
            body = json.loads(route.request.post_data or "{}"); st["posts"].append(body)
            cur = dict(st["habi"])
            if body["kind"] == "look": cur.update(m=body["m"], c=body["c"], f=body["f"])
            cur["asked"] = True
            if "name" in cur and "name" in body: cur["name"] = body["name"] or "Habi"
            st["habi"] = cur; return await route.fulfill(json=cur, headers=cors)
        made = MOCK.get(url.path)
        if made and route.request.method == "GET":
            q = json.loads(urllib.parse.parse_qs(url.query).get("input", ["{}"])[0]); return await route.fulfill(json=made(q), headers=cors)
        st["unanswered"].append(f"{route.request.method} {url.path}"); await route.abort()
    await page.route("**/*", handle)
    return ctx, page, st

async def shot(page, tag):
    await page.wait_for_function("document.fonts.status==='loaded'")
    await page.screenshot(path=str(OUT / f"{tag}.png")); await dom_sanity(page, tag)

async def in_view(page, loc, tag, what):
    box = await loc.bounding_box(); vp = page.viewport_size
    if not box or box["y"] < 0 or box["y"] + box["height"] > vp["height"] or box["x"] < 0 or box["x"] + box["width"] > vp["width"] + 0.5: fail(tag, f"{what} nu este întreg pe ecran: {box}")

async def flow(browser, name, w, h, theme):
    tag = f"{name.lower()}-{w}x{h}-{theme}"
    ctx, page, st = await make(browser, w, h, theme, {"m": "cls", "c": "aur", "f": "d", "asked": False, "name": "Habi"})
    try:
        await page.goto(PHONE + "/?gp=1")
        await expect(page.get_by_text("Alege-ți asistentul", exact=True)).to_be_visible(timeout=90000)
        field = page.get_by_test_id("habi-name")
        await expect(field).to_have_value("Habi")
        await expect(page.get_by_text("Salut! Sunt Habi. Cum vrei să mă cheme și cum să arăt?", exact=True)).to_be_visible()
        await expect(page.get_by_text("Numele și aspectul se schimbă oricând din Cont.", exact=True)).to_be_visible()
        # „Numele” este prima secțiune, deasupra „Modelul”.
        ny = (await page.get_by_text("Numele", exact=True).bounding_box())["y"]; my = (await page.get_by_text("Modelul", exact=True).bounding_box())["y"]
        if not ny < my: fail(tag, "„Numele” nu este deasupra „Modelul”")
        for s in ["Habi", "Max", "Sofia", "Robi"]: await expect(page.get_by_role("button", name=s, exact=True)).to_be_visible()
        # un nume greșit nu se salvează
        await field.fill("M"); await page.get_by_text("Așa îl vreau", exact=True).click()
        await expect(page.get_by_test_id("habi-name-error")).to_have_text("Scrie cel puțin 2 litere.")
        await expect(field).to_be_focused()
        await field.fill("Max2"); await page.get_by_text("Așa îl vreau", exact=True).click()
        await expect(page.get_by_test_id("habi-name-error")).to_have_text("Folosește doar litere, spațiu sau cratimă.")
        await field.fill("Abcdefghijklmnopq"); await page.get_by_text("Așa îl vreau", exact=True).click()
        await expect(page.get_by_test_id("habi-name-error")).to_have_text("Cel mult 16 caractere.")
        if st["posts"]: fail(tag, f"un nume greșit a plecat spre server: {st['posts']}")
        await in_view(page, field, tag, "câmpul numelui (după eroare)")
        err = page.get_by_test_id("habi-name-error"); await expect(err).to_be_in_viewport(ratio=1)
        # nici sub bara cu butoane
        await page.wait_for_function("""() => { const e = document.querySelector('[data-testid="habi-name-error"]'); const b = [...document.querySelectorAll('div')].find((d) => d.textContent === 'Așa îl vreau'); return e && b && e.getBoundingClientRect().bottom <= b.getBoundingClientRect().top - 8; }""", timeout=5000)
        await shot(page, f"{tag}-1b-nume-gresit")
        # sugestie, apoi tastat
        await page.get_by_role("button", name="Robi", exact=True).click(); await expect(field).to_have_value("Robi")
        await page.get_by_text("Surprinde-mă", exact=True).click(); await expect(field).to_have_value("Robi")
        await field.fill(name)
        await expect(page.get_by_text(f"Salut! Sunt {name}. Cum vrei să mă cheme și cum să arăt?", exact=True)).to_be_visible()
        await expect(page.get_by_test_id("habi-name-error")).to_have_count(0)
        await page.mouse.wheel(0, -2000)
        await shot(page, f"{tag}-1-prima-pornire")
        await in_view(page, page.get_by_text("Așa îl vreau", exact=True), tag, "butonul de salvare")
        await page.get_by_text("Așa îl vreau", exact=True).click()
        await expect(page.get_by_text("Alege-ți asistentul", exact=True)).to_have_count(0)
        await expect(page.get_by_role("button", name=f"{name} – asistentul AI", exact=True)).to_be_visible()
        if len(st["posts"]) != 1 or st["posts"][0].get("name") != name or st["posts"][0].get("first") is not True: fail(tag, f"salvarea primei alegeri: {st['posts']}")
        await shot(page, f"{tag}-2-acasa")
        if await page.get_by_text("Habi", exact=True).filter(visible=True).count(): fail(tag, "pe Acasă a rămas „Habi”")
        # conversația
        await page.goto(PHONE + "/habi?home=1&gp=1")
        await expect(page.get_by_placeholder(f"Mesaj pentru {name}…", exact=True)).to_be_visible(timeout=60000)
        await expect(page.get_by_text(f"{name} – asistentul AI", exact=True).filter(visible=True).first).to_be_visible()
        await expect(page.get_by_text("Alege-ți asistentul", exact=True)).to_have_count(0)
        await shot(page, f"{tag}-3-conversatie")
        body = await page.locator("body").inner_text()
        if re.search(r"\bHabi\b", body): fail(tag, "în conversație a rămas „Habi”: " + re.search(r".{0,30}\bHabi\b.{0,30}", body).group(0))
        # Asistentul meu
        await page.goto(PHONE + "/my-habi?gp=1")
        await expect(page.get_by_test_id("my-habi-name")).to_have_text(name, timeout=60000)
        await expect(page.get_by_test_id("my-habi-look")).to_contain_text(", ")
        field = page.get_by_test_id("habi-name"); await expect(field).to_have_value(name)
        await expect(page.get_by_text("Salvat", exact=True)).to_be_visible()
        await shot(page, f"{tag}-4-asistentul-meu")
        other = "Sofia" if name == "Max" else "Max"
        await field.fill(other); await expect(page.get_by_test_id("my-habi-name")).to_have_text(other)
        await in_view(page, field, tag, "câmpul numelui în Asistentul meu")
        await in_view(page, page.get_by_text("Salvează", exact=True), tag, "„Salvează”")
        await page.get_by_text("Salvează", exact=True).click()
        await expect(page.get_by_text("Salvat", exact=True)).to_be_visible()
        if st["posts"][-1].get("name") != other or st["posts"][-1].get("first") is not False: fail(tag, f"schimbarea numelui: {st['posts'][-1]}")
        await page.get_by_text("Revino la Habi standard", exact=True).click()
        await expect(field).to_have_value("Habi"); await expect(page.get_by_test_id("my-habi-name")).to_have_text("Habi")
        await page.get_by_text("Salvează", exact=True).click(); await expect(page.get_by_text("Salvat", exact=True)).to_be_visible()
        if st["posts"][-1].get("name", "x") is not None: fail(tag, f"revenirea la standard: {st['posts'][-1]}")
        if st["errors"] or st["unanswered"]: fail(tag, f"erori {st['errors'][:2]} fără răspuns {sorted(set(st['unanswered']))}")
    except Exception as e:
        fail(tag, f"{type(e).__name__}: {str(e)[:500]}"); print((await page.locator("body").aria_snapshot())[:2500])
    finally: await ctx.close()

async def old_server(browser):
    tag = "server-vechi"
    ctx, page, st = await make(browser, 384, 770, "light", {"m": "cls", "c": "aur", "f": "d", "asked": False})
    try:
        await page.goto(PHONE + "/?gp=1")
        await expect(page.get_by_text("Alege-ți asistentul", exact=True)).to_be_visible(timeout=90000)
        await expect(page.get_by_text("Salut! Sunt Habi, asistentul tău. Cum vrei să arăt?", exact=True)).to_be_visible()
        await expect(page.get_by_test_id("habi-name")).to_have_count(0); await expect(page.get_by_text("Numele", exact=True)).to_have_count(0)
        await shot(page, f"{tag}-1-prima-pornire")
        await page.get_by_text("Așa îl vreau", exact=True).click()
        await expect(page.get_by_role("button", name="Habi – asistentul AI", exact=True)).to_be_visible()
        if len(st["posts"]) != 1 or "name" in st["posts"][0]: fail(tag, f"cererea către serverul vechi: {st['posts']}")
        await page.goto(PHONE + "/my-habi?gp=1")
        await expect(page.get_by_text("Clasic, auriu", exact=True)).to_be_visible(timeout=60000)
        await expect(page.get_by_test_id("habi-name")).to_have_count(0)
        if st["errors"]: fail(tag, str(st["errors"][:2]))
    except Exception as e:
        fail(tag, f"{type(e).__name__}: {str(e)[:500]}"); print((await page.locator("body").aria_snapshot())[:2000])
    finally: await ctx.close()

async def offline(browser):
    tag = "fara-internet"
    keep = {"u": ID(1), "m": "pis", "c": "vio", "f": "l", "n": "Max", "asked": True}
    ctx, page, st = await make(browser, 384, 770, "light", None, offline="all", keep=keep)
    try:
        await page.goto(PHONE + "/?gp=1")
        await expect(page.get_by_role("button", name="Max – asistentul AI", exact=True)).to_be_visible(timeout=90000)
        await expect(page.get_by_text("Alege-ți asistentul", exact=True)).to_have_count(0)
        await shot(page, f"{tag}-acasa")
        if st["errors"]: fail(tag, str(st["errors"][:2]))
    except Exception as e:
        fail(tag, f"{type(e).__name__}: {str(e)[:500]}"); print((await page.locator("body").aria_snapshot())[:2000])
    finally: await ctx.close()

async def main():
    only = sys.argv[1:]
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        runs = [(n, w, h, t) for n in ("Max", "Sofia") for (w, h) in ((320, 640), (384, 770), (430, 932)) for t in ("light", "dark")]
        if only and only[0] == "one": runs = runs[:1]
        for r in runs: await flow(b, *r)
        await old_server(b); await offline(b)
        await b.close()
    print("FAILS", len(FAILS)); [print(" -", f) for f in FAILS]
asyncio.run(main())
