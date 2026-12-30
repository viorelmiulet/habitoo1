"""NW4 — capturile listei de newslettere și ale rezultatelor unui newsletter trimis (1440 și 390 px, ambele teme),
fără cont, fără server și fără niciun e-mail: platforma primește date inventate din `scripts/site-shots`.
Rulează, cu serverul de dezvoltare pornit: python3 scripts/newsletter-shots/results.py"""
import asyncio, pathlib, sys
sys.path.insert(0, "/dev-server/scripts/site-shots")
sys.path.insert(0, "/tmp/browser/nw4")
import harness as h, fixtures as fx
from playwright.async_api import async_playwright, expect
try: from dom_sanity import dom_sanity
except Exception:
    async def dom_sanity(page, label): return None
OUT = pathlib.Path("/tmp/browser/nw4/out"); OUT.mkdir(parents=True, exist_ok=True)
APP = "http://localhost:8080"
SENT, DRAFT, OLD = "aaaaaaaa-0000-4000-8000-000000000011", "aaaaaaaa-0000-4000-8000-000000000012", "aaaaaaaa-0000-4000-8000-000000000013"
FAILS = []
def ok(cond, label):
    if not cond: FAILS.append(label); print("  FAIL", label)

SECTIONS = [
    {"type": "titlu", "label": "Versiune nouă", "title": "Habitoo 2.0 este aici", "subtitle": "Am refăcut platforma.", "habi": True},
    {"type": "text", "text": "Bună, {prenume},\n\nIată ce găsești nou când intri azi în contul agenției tale."},
    {"type": "buton", "label": "Vezi ce e nou", "url": "https://crm.habitoo.ro/app"},
]
def row(i, subject, status, started, sections):
    return {"id": i, "category": "features", "subject": subject, "body": "text", "button_label": None, "button_url": None, "cover_path": None, "cover_alt": None,
            "materials": [], "sections": sections, "audience": "admins", "organization_ids": None, "in_app": True, "status": status, "scheduled_at": None,
            "started_at": started, "finished_at": started, "created_by": h.UID, "created_at": "2027-01-03T08:00:00Z", "updated_at": "2027-01-04T08:00:00Z"}
def item(i, category, subject, status, started, **n):
    base = {"total": 0, "accepted": 0, "failed": 0, "delivered": None, "clicked_agencies": None, "unsubscribed": None}
    return {"id": i, "category": category, "subject": subject, "status": status, "scheduled_at": None, "started_at": started, "created_at": "2027-01-03T08:00:00Z", **base, **n}
# Agenții inventate; cifrele sunt cele din model: 13 livrate din 13, 5 au apăsat, 0 dezabonați.
NAMES = ["Agenția Exemplu Nord", "Casa Model Imobiliare", "Exemplu Residence", "Imobiliare Demo Centru", "Locuințe Test", "Model Estate", "Nordic Exemplu Imob",
         "Parc Demo Imobiliare", "Regal Test Properties", "Sud Exemplu Imobiliare", "Test & Asociații Imobiliare", "Urban Model", "Vest Demo Residence"]
def agency(k, name, **n):
    base = {"recipients": 1, "accepted": 1, "pending": 0, "skipped": 0, "failed": 0, "delivered": 1, "clicked": 0, "clicked_at": None, "unsubscribed": 0, "complained": 0}
    return {"organization_id": f"bbbbbbbb-0000-4000-8000-{k:012d}", "agency": name, **base, **n}
RESULTS = [agency(k, name, **({"clicked": 1, "clicked_at": f"2027-01-04T{9 + k:02d}:{10 + k:02d}:00Z"} if k in (0, 2, 5, 8, 11) else {})) for k, name in enumerate(NAMES)]
fx.TABLES["user_roles"] = [{"role": "superadmin", "user_id": h.UID}]
fx.TABLES["agency_announcements"] = [row(SENT, "Habitoo 2.0 este aici", "sent", "2027-01-04T08:00:00Z", SECTIONS)]
fx.TABLES["agency_announcement_recipients"] = [{"id": f"cccccccc-0000-4000-8000-{k:012d}", "announcement_id": SENT, "email": f"admin{k + 1}@agentie-exemplu.test",
    "status": "sent", "error": None, "retryable": False, "sent_at": "2027-01-04T08:00:10Z", "organization_id": RESULTS[k]["organization_id"]} for k in range(13)]
fx.TABLES["organizations"] = [{"id": r["organization_id"], "name": r["agency"]} for r in RESULTS]
fx.RPC.update({
    "is_superadmin": True,
    "agency_announcement_overview": {"agencies_total": 13, "agencies_subscribed": 13, "sent_this_month": 1, "last_subject": "Habitoo 2.0 este aici", "last_clicked_agencies": 5},
    "agency_announcement_results_list": [
        item(SENT, "features", "Habitoo 2.0 este aici", "sent", "2027-01-04T08:00:00Z", total=13, accepted=13, delivered=13, clicked_agencies=5, unsubscribed=0),
        item(DRAFT, "features", "Cum răspunzi mai repede la lead-uri", "draft", None),
        item(OLD, "portals", "Un portal nou în Habitoo", "sent", "2026-11-12T09:30:00Z", total=12, accepted=12)],
    "agency_announcement_results": RESULTS,
})

async def run(browser, theme, width):
    tag = f"{width}-{'deschis' if theme == 'light' else 'inchis'}"
    ctx, page = await h.open_page(browser, theme, width, 1000 if width > 500 else 844)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    box = page.get_by_test_id("newsletter-table" if width > 800 else "newsletter-cards")
    # 1. Lista.
    await page.goto(f"{APP}/superadmin/comunicari")
    await expect(page.get_by_role("heading", name="Newsletter", exact=True)).to_be_visible(timeout=40000)
    await expect(page.get_by_text("13 din 13").filter(visible=True).first).to_be_visible()
    stats = page.get_by_label("Rezumat newsletter")
    await expect(stats.get_by_text("5 agenții")).to_be_visible()
    await expect(stats.get_by_text("Trimise luna aceasta")).to_be_visible()
    await expect(box.get_by_role("link", name="Habitoo 2.0 este aici")).to_be_visible()
    await expect(box.get_by_text("Trimis", exact=True).first).to_be_visible()
    await expect(box.get_by_text("Ciornă", exact=True)).to_be_visible()
    # Ciorna și newsletterul trimis înainte de NW4 arată „–”, nu 0.
    ok(await box.get_by_text("–", exact=True).count() == 6, f"{tag} „–” la datele care nu există: {await box.get_by_text('–', exact=True).count()}")
    ok(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f"{tag} derulare orizontală în listă")
    ok(await page.get_by_test_id("newsletter-table").is_visible() == (width > 800), f"{tag} tabelul pe calculator, lista pe telefon")
    await page.screenshot(path=str(OUT / f"1-lista-{tag}.png"), full_page=True)
    await dom_sanity(page, f"1-{tag}")
    # 2. Rezultatele unui newsletter trimis.
    await box.get_by_role("link", name="Habitoo 2.0 este aici").click()
    await expect(page.get_by_role("heading", name="Rezultate pe agenție")).to_be_visible(timeout=40000)
    res = page.get_by_test_id("agency-results-table" if width > 800 else "agency-results-cards")
    await expect(res.get_by_text("Agenția Exemplu Nord")).to_be_visible()
    rows = res.locator("tbody tr" if width > 800 else "li")
    ok(await rows.count() == 13, f"{tag} 13 agenții: {await rows.count()}")
    await page.get_by_role("button", name="Au apăsat 5").click()
    await expect(rows).to_have_count(5)
    await page.screenshot(path=str(OUT / f"3-au-apasat-{tag}.png"), full_page=True)
    await page.get_by_role("button", name="Eșuate 0").click()
    await expect(page.get_by_text("Nicio agenție pentru acest filtru.")).to_be_visible()
    await page.get_by_role("button", name="Dezabonați 0").click()
    await expect(page.get_by_text("Nicio agenție pentru acest filtru.")).to_be_visible()
    await page.get_by_role("button", name="Livrate 13").click()
    await expect(rows).to_have_count(13)
    ok(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f"{tag} derulare orizontală în rezultate")
    await page.screenshot(path=str(OUT / f"2-rezultate-{tag}.png"), full_page=True)
    await dom_sanity(page, f"2-{tag}")
    ok(not errors, f"{tag} erori: {errors[:2]}")
    await ctx.close()
    print("ok", tag)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width in (1440, 390):
            for theme in ("light", "dark"):
                try: await run(browser, theme, width)
                except Exception as e:
                    FAILS.append(f"{width}-{theme}: {str(e)[:600]}"); print("  FAIL", width, theme, str(e)[:1200])
        await browser.close()
    print("FAILS", len(FAILS)); [print(" -", f) for f in FAILS]

asyncio.run(main())
