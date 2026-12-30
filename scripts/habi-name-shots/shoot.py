"""NU1 — capturile numelui asistentului („Max” și „Sofia”, 1360 și 390 px, ambele teme), fără cont și fără server:\nfolosește platforma cu date inventate din `scripts/site-shots`. Rulează: python3 scripts/habi-name-shots/shoot.py"""
import asyncio, sys, pathlib
sys.path.insert(0, "/dev-server/scripts/site-shots")
import harness as h, fixtures as fx
from playwright.async_api import async_playwright, expect
OUT = pathlib.Path("/tmp/habi-name-shots"); OUT.mkdir(parents=True, exist_ok=True)
APP = "http://localhost:8080"
FAILS = []
def ok(cond, label):
    if not cond: FAILS.append(label); print("  FAIL", label)

async def run(browser, name, width, theme):
    height = 900 if width > 500 else 844
    tag = f"{name.lower()}-{width}-{'l' if theme == 'light' else 'd'}"
    errors = []
    # 1. Prima pornire: fără rând salvat, ecranul „Alege-ți asistentul”.
    fx.TABLES["user_habi_looks"] = []
    ctx, page = await h.open_page(browser, theme, width, height)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    await page.goto(APP + "/app")
    await expect(page.get_by_role("heading", name="Alege-ți asistentul")).to_be_visible(timeout=40000)
    field = page.get_by_test_id("habi-name")
    await expect(field).to_have_value("Habi")
    if name == "Max":
        await field.fill("")
        await field.press_sequentially("Max")
    else:
        await page.get_by_role("group", name="Sugestii de nume").get_by_role("button", name=name, exact=True).click()
    await expect(page.get_by_test_id("choose-habi-say")).to_have_text(f"Salut! Sunt {name}. Cum vrei să mă cheme și cum să arăt?")
    heads = await page.locator(".habi-pan h2").all_inner_texts()
    ok(heads[:2] == ["Numele", "Modelul"], f"{tag} ordinea secțiunilor {heads}")
    await page.screenshot(path=str(OUT / f"1-prima-pornire-{tag}.png"), full_page=True)
    # Un nume greșit: eroarea sub câmp, câmpul cu focus, nimic salvat.
    await field.fill("Max 2")
    h.LOG.clear()
    await page.get_by_role("button", name="Așa îl vreau").click()
    await expect(page.locator("#habi-name-error")).to_have_text("Folosește doar litere, spațiu sau cratimă.")
    await expect(field).to_be_focused()
    ok(not [x for x in h.LOG if x[0] == "FN" and x[1] == "saveMyHabiLook"], f"{tag} numele greșit a plecat la server")
    if name == "Max" and width == 1360 and theme == "light":
        await page.screenshot(path=str(OUT / f"1b-nume-gresit-{tag}.png"), full_page=True)
    await ctx.close()

    # 2–4. Utilizatorul are numele salvat.
    fx.TABLES["user_habi_looks"] = [{"model": "pis" if name == "Sofia" else None, "color": "vio" if name == "Sofia" else None, "face": "l" if name == "Sofia" else None, "name": name, "chosen_at": "2026-12-30T05:00:00Z"}]
    ctx, page = await h.open_page(browser, theme, width, height)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    await page.goto(APP + "/app")
    await expect(page.locator("[data-app-shell]")).to_be_visible(timeout=40000)
    robot = page.get_by_role("button", name=f"Deschide {name} – asistentul AI", exact=True).filter(visible=True)
    await expect(robot.first).to_be_visible(timeout=20000)
    await expect(page.get_by_test_id("home-habi")).to_be_visible()
    if width > 1000:
        await expect(page.locator("button[data-habi-row]")).to_have_text(name)
        await expect(page.get_by_placeholder(f"Caută sau vorbește cu {name}")).to_be_visible()
    body = await page.locator("body").inner_text()
    ok("Habi" not in body.replace("Habitoo", ""), f"{tag} Acasă mai scrie Habi")
    await page.screenshot(path=str(OUT / f"3-acasa-{tag}.png"))

    # 4. Conversația.
    await page.locator(".habi-bub").filter(visible=True).first.click()
    panel = page.get_by_role("dialog").filter(has_text=f"{name} – asistentul AI")
    await expect(panel).to_be_visible()
    await expect(panel.get_by_text(f"Salut, sunt {name}. Cu ce te ajut?")).to_be_visible()
    await expect(panel.get_by_label(f"Mesaj pentru {name} – asistentul AI")).to_be_visible()
    text = await panel.inner_text()
    ok("Habi" not in text.replace("Habitoo", ""), f"{tag} conversația mai scrie Habi: {text[:200]}")
    await page.screenshot(path=str(OUT / f"4-conversatie-{tag}.png"))

    # 2. Profilul meu.
    await page.goto(APP + "/app/settings#asistentul-meu")
    box = page.get_by_test_id("my-habi")
    await expect(box).to_be_visible(timeout=30000)
    await box.scroll_into_view_if_needed()
    await expect(box.get_by_test_id("habi-name")).to_have_value(name)
    await expect(box.get_by_test_id("my-habi-name")).to_have_text(name)
    await expect(box.get_by_role("button", name="Salvat")).to_be_disabled()
    await box.screenshot(path=str(OUT / f"2-profil-{tag}.png"))
    # Doar numele schimbat: „Salvează” devine activ; „Revino la Habi standard” readuce și numele.
    await box.get_by_role("group", name="Sugestii de nume").get_by_role("button", name="Robi", exact=True).click()
    await expect(box.get_by_role("button", name="Salvează", exact=True)).to_be_enabled()
    await box.get_by_role("button", name="Revino la Habi standard").click()
    await expect(box.get_by_test_id("habi-name")).to_have_value("Habi")
    await expect(box.get_by_test_id("my-habi-look")).to_have_text("Clasic, auriu")
    ok(not errors, f"{tag} erori: {errors[:2]}")
    await ctx.close()
    print("ok", tag)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for name in ("Max", "Sofia"):
            for width in (1360, 390):
                for theme in ("light", "dark"):
                    try: await run(browser, name, width, theme)
                    except Exception as e:
                        FAILS.append(f"{name}-{width}-{theme}: {str(e)[:500]}"); print("  EXC", name, width, theme, str(e)[:900])
        await browser.close()
    print("FAILS", len(FAILS)); [print(" -", f) for f in FAILS]
asyncio.run(main())
