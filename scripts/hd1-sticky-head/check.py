"""HD1 — bara de sus a site-ului rămâne lipită de marginea de sus, oricât spațiu raportează browserul pentru bara de stare.

Rulare, cu serverul de lucru pornit:  python3 scripts/hd1-sticky-head/check.py

Cu `env(safe-area-inset-top)` simulat la 0 și la 59 px, după derulare de 0, 40, 300 și 2000 px, pe prima pagină, un
articol, Dicționar și Prețuri: marginea de sus a barei este la 0, deasupra ei nu se vede nimic, fundalul ei este opac în
ambele teme, niciun părinte nu oprește lipirea, elementele lipite și ancorele se opresc sub ea, iar `scroll-padding-top`
este înălțimea ei reală. La 320, 360, 390, 430 și 768 px, captura platformei umple coperta primei pagini până jos.
Iese cu 1 și numește fiecare abatere. Nu se autentifică și nu trimite nimic.
"""
import asyncio
import os
import sys

from playwright.async_api import async_playwright, expect

BASE = os.environ.get("HD1_BASE", "http://localhost:8080")
PAGES = {"prima pagină": "/", "articol": "/blog/gdpr-agentii-imobiliare-date-clienti-crm", "Dicționar": "/dictionar-imobiliar", "Prețuri": "/preturi"}
# Paginile cu elemente lipite sub bară: aceleași verificări.
PAGES |= {"Contact": "/contact", "Termeni": "/termeni", "Dezvoltatori": "/dezvoltatori"}
SCROLLS = (0, 40, 300, 2000)
INSETS = (0, 59)
HERO_WIDTHS = (320, 360, 390, 430, 768)

HEAD = """(y) => {
  window.scrollTo(0, y);
  const head = document.querySelector('.sp-head');
  const r = head.getBoundingClientRect();
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top, 0px)';
  document.body.append(probe);
  const inset = parseFloat(getComputedStyle(probe).paddingTop);
  probe.remove();
  const over = document.elementFromPoint(Math.round(innerWidth / 2), 2);
  const bg = getComputedStyle(head).backgroundColor.match(/[\\d.]+/g).map(Number);
  const blockers = [];
  for (let el = head.parentElement; el; el = el.parentElement) {
    const cs = getComputedStyle(el);
    const scrolls = [cs.overflowX, cs.overflowY].some((v) => v === 'hidden' || v === 'auto' || v === 'scroll');
    if ((scrolls && el !== document.documentElement && el !== document.body) || cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain))
      blockers.push(el.tagName.toLowerCase() + '.' + el.className);
  }
  const sticky = [...document.querySelectorAll('body *')].filter((el) => el !== head && !head.contains(el) && getComputedStyle(el).position === 'sticky' && el.getClientRects().length)
    .map((el) => ({ name: el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0], top: parseFloat(getComputedStyle(el).top) }));
  return { scrolled: scrollY, top: r.top, height: r.height, inset, covered: head.contains(over), alpha: bg.length > 3 ? bg[3] : 1, blockers, sticky,
    padding: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0, tall: document.documentElement.scrollHeight - innerHeight };
}"""

ANCHORS = """() => {
  const head = document.querySelector('.sp-head').getBoundingClientRect();
  const out = [];
  const ids = [...document.querySelectorAll('main [id]')].filter((el) => el.getClientRects().length && el.getBoundingClientRect().top + scrollY > innerHeight);
  for (const el of [ids[0], ids[Math.floor(ids.length / 2)]].filter(Boolean)) {
    el.scrollIntoView({ behavior: 'instant', block: 'start' });
    const top = el.getBoundingClientRect().top;
    if (document.documentElement.scrollHeight - innerHeight - scrollY > 2) out.push({ id: el.id, top, bar: head.height });
  }
  return out;
}"""

HERO = """() => {
  const cover = document.querySelector('.sp-hero .sp-cv');
  const win = cover.querySelector('.sp-win');
  for (const a of win.getAnimations()) a.finish();
  const c = cover.getBoundingClientRect(), w = win.getBoundingClientRect(), cs = getComputedStyle(win);
  return { cover: c.bottom, win: w.bottom, top: w.top - c.top, size: cs.backgroundSize, image: cs.backgroundImage !== 'none' };
}"""


async def set_theme(page, dark: bool):
    """Tema site-ului este clasa `public-dark` de pe <html>; o punem direct, fără să depindem de butonul din antet."""
    await page.evaluate("(dark) => document.documentElement.classList.toggle('public-dark', dark)", dark)


async def main() -> int:
    problems: list[str] = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for inset in INSETS:
            context = await browser.new_context(viewport={"width": 390, "height": 844})
            page = await context.new_page()
            cdp = await context.new_cdp_session(page)
            await cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": inset}})
            for name, path in PAGES.items():
                await page.goto(BASE + path)
                await expect(page.locator(".sp-head")).to_be_visible()
                for dark in (False, True):
                    await set_theme(page, dark)
                    theme = "întunecată" if dark else "luminoasă"
                    for y in SCROLLS:
                        m = await page.evaluate(HEAD, y)
                        where = f"{name}, tema {theme}, spațiu {inset} px, derulat {y} px"
                        if abs(m["inset"] - inset) > 0.5:
                            problems.append(f"{where}: spațiul barei de stare nu a putut fi simulat ({m['inset']} px)")
                        if m["tall"] < y:
                            problems.append(f"{where}: pagina este prea scurtă pentru această derulare")
                        if abs(m["top"]) > 0.5:
                            problems.append(f"{where}: bara are marginea de sus la {m['top']:.0f} px, nu la 0")
                        if not m["covered"]:
                            problems.append(f"{where}: deasupra barei se vede conținut")
                        if m["alpha"] < 1:
                            problems.append(f"{where}: fundalul barei nu este opac ({m['alpha']})")
                        if m["blockers"]:
                            problems.append(f"{where}: un părinte oprește lipirea: {', '.join(m['blockers'])}")
                        if abs(m["padding"] - m["height"]) > 0.5:
                            problems.append(f"{where}: scroll-padding-top este {m['padding']} px, bara are {m['height']} px")
                        for s in m["sticky"]:
                            if s["top"] < m["height"] - 0.5:
                                problems.append(f"{where}: {s['name']} se lipește la {s['top']} px, sub bara de {m['height']} px")
                    for a in await page.evaluate(ANCHORS):
                        if a["top"] < a["bar"] - 0.5:
                            problems.append(f"{name}, tema {theme}, spațiu {inset} px: ancora #{a['id']} se oprește la {a['top']:.0f} px, sub bara de {a['bar']} px")
                await set_theme(page, False)
            await context.close()
        for width in HERO_WIDTHS:
            context = await browser.new_context(viewport={"width": width, "height": 900})
            page = await context.new_page()
            await page.goto(BASE + "/")
            await expect(page.locator(".sp-hero .sp-win")).to_be_visible()
            for dark in (False, True):
                await set_theme(page, dark)
                m = await page.evaluate(HERO)
                where = f"coperta primei pagini la {width} px, tema {'întunecată' if dark else 'luminoasă'}"
                if m["win"] < m["cover"] - 0.5:
                    problems.append(f"{where}: captura platformei se termină cu {m['cover'] - m['win']:.0f} px înaintea marginii de jos")
                if m["size"] != "cover" or not m["image"]:
                    problems.append(f"{where}: captura nu mai este un fundal care acoperă fără deformare ({m['size']})")
            await context.close()
        await browser.close()
    for line in problems:
        print("PROBLEMĂ:", line)
    print(f"{len(problems)} probleme")
    return 1 if problems else 0


sys.exit(asyncio.run(main()))
