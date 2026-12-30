"""NW2 — capturile editorului de newsletter din SuperAdmin (1440 și 390 px, ambele teme), fără cont, fără server și fără
niciun e-mail: platforma primește date inventate din `scripts/site-shots`, iar salvarea ciornei este doar confirmată.
Rulează, cu serverul de dezvoltare pornit: python3 scripts/newsletter-shots/editor.py"""
import asyncio, json, pathlib, re, sys
sys.path.insert(0, "/dev-server/scripts/site-shots")
sys.path.insert(0, "/tmp/browser/nw2")
import harness as h, fixtures as fx
from playwright.async_api import async_playwright, expect
try: from dom_sanity import dom_sanity
except Exception:
    async def dom_sanity(page, label): return None
OUT = pathlib.Path("/tmp/browser/nw2/out"); OUT.mkdir(parents=True, exist_ok=True)
APP = "http://localhost:8080"
ID, NEW = "aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"
FAILS = []
def ok(cond, label):
    if not cond: FAILS.append(label); print("  FAIL", label)

SECTIONS = [
    {"type": "titlu", "label": "Funcții noi", "title": "Habitoo 2.0 este aici", "subtitle": "Am refăcut platforma, ca să ajungi mai repede la ce ai de făcut.", "habi": True},
    {"type": "text", "text": "Bună, {prenume},\n\nIată ce găsești nou când intri azi în contul agenției tale:"},
    {"type": "lista", "rows": [
        {"icon": "hom", "title": "Design nou, mai clar", "text": "Iconițe colorate și ecrane mai simple, pe calculator și pe telefon."},
        {"icon": "usr", "title": "Habi, așa cum îl vrei tu", "text": "Îi alegi numele, modelul și culoarea."},
        {"icon": "obi", "title": "Top acțiuni, mai repede", "text": "Lista cu ce contează azi apare în câteva secunde."},
        {"icon": "con", "title": "Contracte cu două persoane", "text": "Doi proprietari sau doi cumpărători, pe aceeași parte a contractului."}]},
    {"type": "buton", "label": "Vezi ce e nou", "url": "https://crm.habitoo.ro/app"},
]
def row(i, subject, sections):
    return {"id": i, "category": "features", "subject": subject, "body": "text" if sections else "", "button_label": None, "button_url": None, "cover_path": None, "cover_alt": None,
            "materials": [], "sections": sections, "audience": "admins", "organization_ids": None, "in_app": True, "status": "draft", "scheduled_at": None,
            "started_at": None, "finished_at": None, "created_by": h.UID, "created_at": "2027-01-14T08:00:00Z", "updated_at": "2027-01-14T08:00:00Z"}
fx.TABLES["user_roles"] = [{"role": "superadmin", "user_id": h.UID}]
fx.TABLES["agency_announcements"] = [row(ID, "Habitoo 2.0 este aici", SECTIONS), row(NEW, "", [])]
fx.RPC.update({"is_superadmin": True, "agency_announcement_preview": {"recipients": 13, "unsubscribed": 0, "agencies": 13},
               "agency_announcement_list": [{**row(ID, "Habitoo 2.0 este aici", []), "total": 0, "sent": 0, "failed": 0}]})
# NW3 — răspunsul lui Habi este inventat aici; niciun apel AI nu pleacă.
fx.FN["draftNewsletterWithHabi"] = {"ok": True, "proposal": {"subject": "Agenda nouă de vizionări", "sections": [
    {"type": "titlu", "label": "Funcții noi", "title": "Agenda nouă de vizionări", "subtitle": "Vezi vizionările zilei într-un singur loc.", "habi": True},
    {"type": "text", "text": "Bună, {prenume},\n\nAm adăugat o agendă a vizionărilor. O găsești în Calendar."},
    {"type": "lista", "rows": [{"icon": "cal", "title": "Vizionările zilei", "text": "Le vezi în ordine, cu adresa și clientul."}, {"icon": "tel", "title": "Și pe telefon", "text": "Aceeași agendă, în aplicația de telefon."}]},
    {"type": "buton", "label": "Deschide Calendarul", "url": "https://crm.habitoo.ro/app"}]}}
WRITES = []

async def page_for(browser, theme, width):
    ctx, page = await h.open_page(browser, theme, width, 1000 if width > 500 else 844)
    async def save(route):
        # Salvarea ciornei: nimic nu se scrie, doar se confirmă și se ține minte ce a plecat.
        if route.request.method == "PATCH":
            WRITES.append(json.loads(route.request.post_data or "{}"))
            return await route.fulfill(status=204, headers=h.CORS)
        await route.fallback()
    await ctx.route(re.compile(r".*/rest/v1/agency_announcements.*"), save)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    return ctx, page, errors

async def run(browser, theme, width):
    tag = f"{width}-{'deschis' if theme == 'light' else 'inchis'}"
    ctx, page, errors = await page_for(browser, theme, width)
    # 1. Un newsletter completat.
    await page.goto(f"{APP}/superadmin/comunicari/{ID}")
    await expect(page.get_by_role("heading", name="Alege modelul")).to_be_visible(timeout=40000)
    await expect(page.get_by_role("button", name="Trimite la 13 agenții")).to_be_visible()
    await expect(page.get_by_test_id("save-status")).to_have_text("Ciornă · salvată")
    frame = page.frame_locator('iframe[title="Previzualizare e-mail"]')
    await expect(frame.get_by_role("heading", name="Habitoo 2.0 este aici")).to_be_visible()
    await expect(frame.get_by_text("Bună, Ana,")).to_be_visible()
    ok(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f"{tag} derulare orizontală")
    await page.screenshot(path=str(OUT / f"1-newsletter-{tag}.png"), full_page=True)
    await dom_sanity(page, f"1-{tag}")
    # NW3 — Habi propune; ciorna se schimbă abia la „Folosește”, iar „Anulează” o aduce înapoi.
    await page.get_by_label("Idei pentru Habi").fill("Am adăugat o agendă a vizionărilor în Calendar. Merge și pe telefon.")
    await expect(page.get_by_test_id("save-status")).to_have_text("Ciornă · salvată")
    writes = len(WRITES)
    await page.get_by_role("button", name="Scrie cu Habi").click()
    panel = page.get_by_test_id("habi-proposal")
    await expect(panel.get_by_text("Agenda nouă de vizionări").first).to_be_visible()
    await expect(panel.get_by_text("Iată ce găsești nou")).to_be_visible()
    await expect(frame.get_by_role("heading", name="Habitoo 2.0 este aici")).to_be_visible()
    ok(len(WRITES) == writes, f"{tag} propunerea a schimbat ciorna înainte de „Folosește”")
    await page.get_by_test_id("habi-card").scroll_into_view_if_needed()
    await page.screenshot(path=str(OUT / f"4-propunerea-lui-habi-{tag}.png"), full_page=True)
    await dom_sanity(page, f"4-{tag}")
    await panel.get_by_role("button", name="Folosește").click()
    await expect(frame.get_by_role("heading", name="Agenda nouă de vizionări")).to_be_visible()
    await expect(page.get_by_label("Subiect")).to_have_value("Agenda nouă de vizionări")
    await page.get_by_test_id("habi-undo").get_by_role("button", name="Anulează").click()
    await expect(page.get_by_label("Subiect")).to_have_value("Habitoo 2.0 este aici")
    await expect(frame.get_by_role("heading", name="Habitoo 2.0 este aici")).to_be_visible()
    await expect(page.get_by_test_id("save-status")).to_have_text("Ciornă · salvată")
    # Scrisul ajunge în previzualizare și se salvează singur.
    await page.get_by_role("button", name=re.compile("^Titlu")).filter(has_text="Habitoo 2.0").click()
    await page.get_by_label("Titlu", exact=True).fill("Habitoo 2.0 a sosit")
    await expect(frame.get_by_role("heading", name="Habitoo 2.0 a sosit")).to_be_visible()
    await expect(page.get_by_test_id("save-status")).to_have_text("Ciornă · salvată")
    ok(WRITES and WRITES[-1]["sections"][0]["title"] == "Habitoo 2.0 a sosit", f"{tag} salvarea automată")
    # Mutare cu tastatura.
    handle = page.get_by_role("button", name=re.compile("^Mută secțiunea 2, Text"))
    await handle.focus(); await page.keyboard.press("ArrowDown")
    await expect(page.get_by_role("button", name=re.compile("^Mută secțiunea 3, Text"))).to_be_focused()
    # Telefon.
    await page.get_by_role("button", name="Telefon", exact=True).click()
    box = await page.locator('iframe[title="Previzualizare e-mail"]').bounding_box()
    ok(box and box["width"] <= 390, f"{tag} previzualizarea de telefon are {box and box['width']} px")
    await page.screenshot(path=str(OUT / f"2-sectiune-deschisa-telefon-{tag}.png"), full_page=True)
    await dom_sanity(page, f"2-{tag}")
    await ctx.close()

    # 2. Ciornă nouă: model cu texte de completat, trimitere oprită.
    ctx, page, errors2 = await page_for(browser, theme, width)
    await page.goto(f"{APP}/superadmin/comunicari/{NEW}")
    await expect(page.get_by_role("heading", name="Alege modelul")).to_be_visible(timeout=40000)
    await page.get_by_role("button", name=re.compile("^Anunț important")).first.click()
    await expect(page.get_by_test_id("unsubscribe-note")).to_contain_text("nu are link de dezabonare")
    await page.get_by_label("Subiect").fill("Exemplu de anunț")
    await page.get_by_role("button", name="Trimite la 13 agenții").click()
    await expect(page.get_by_role("alert").filter(has_text="are încă un text de completat")).to_be_visible()
    await expect(page.get_by_role("alertdialog")).to_have_count(0)
    await page.screenshot(path=str(OUT / f"3-model-de-completat-{tag}.png"), full_page=True)
    await dom_sanity(page, f"3-{tag}")
    ok(not errors and not errors2, f"{tag} erori: {(errors + errors2)[:2]}")
    await ctx.close()
    print("ok", tag)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width in (1440, 390):
            for theme in ("light", "dark"):
                try: await run(browser, theme, width)
                except Exception as e:
                    FAILS.append(f"{width}-{theme}: {str(e)[:600]}"); print("  FAIL", width, theme, str(e)[:900])
        await browser.close()
    print("FAILS", len(FAILS)); [print(" -", f) for f in FAILS]

asyncio.run(main())
