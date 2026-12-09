// @vitest-environment jsdom
import { execFile } from "node:child_process";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { usePublicMenuScrollLock } from "./use-public-menu-scroll-lock";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Lock({ open }: { open: boolean }) {
  usePublicMenuScrollLock(open);
  return null;
}

it("restores the exact background scroll and previous body styles on close and unmount", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "scrollY", "get").mockReturnValue(426);
  vi.spyOn(window, "scrollX", "get").mockReturnValue(0);
  document.body.style.setProperty("position", "relative", "important");
  document.documentElement.style.scrollBehavior = "smooth";
  try {
    act(() => root.render(<Lock open={false} />));
    expect(document.body.style.position).toBe("relative");
    act(() => root.render(<Lock open />));
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.top).toBe("-426px");
    act(() => root.render(<Lock open={false} />));
    expect(scrollTo).toHaveBeenLastCalledWith(0, 426);
    expect(document.body.style.position).toBe("relative");
    expect(document.body.style.getPropertyPriority("position")).toBe("important");
    expect(document.body.style.top).toBe("");
    expect(document.documentElement.style.scrollBehavior).toBe("smooth");
    act(() => root.render(<Lock open />));
    act(() => root.unmount());
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(document.body.style.position).toBe("relative");
  } finally {
    document.body.removeAttribute("style");
    document.documentElement.style.removeProperty("scroll-behavior");
    vi.restoreAllMocks();
  }
});

describe.each(["/preturi"])("public mobile menu on %s", (path) => {
  it.each([[390, 844], [375, 667]])("fits %i×%i, scrolls internally and locks the background", async (width, height) => {
    const output = await new Promise<string>((resolve, reject) => {
      const child = execFile("python3", ["-c", `
import asyncio, json, sys
from playwright.async_api import async_playwright
data=json.load(sys.stdin)
async def check():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':data['width'],'height':data['height']})
  await page.goto('http://localhost:8080'+data['path'],wait_until='domcontentloaded')
  await page.wait_for_function('''()=>{const b=document.querySelector('[aria-label="Deschide meniul"]');return b && Object.keys(b).some(k=>k.startsWith('__reactProps'))}''')
  await page.evaluate('''document.documentElement.style.setProperty('scroll-behavior','auto','important');window.scrollTo(0,426)''')
  await page.wait_for_function('window.scrollY === 426')
  before=await page.evaluate('window.scrollY')
  await page.get_by_role('button',name='Deschide meniul').click()
  dialog=page.get_by_role('dialog',name='Meniu',exact=True)
  await page.wait_for_timeout(300)
  initial=await dialog.evaluate('''e=>{
   const rect=e.getBoundingClientRect(), scroll=e.querySelector('.public-mobile-menu__scroll');
   return {height:rect.height,bottom:rect.bottom,overflow:getComputedStyle(scroll).overflowY,
    contain:getComputedStyle(scroll).overscrollBehaviorY,locked:getComputedStyle(document.body).position,
    bodyTop:document.body.getBoundingClientRect().top,
    actions:[...e.querySelector('.public-mobile-menu__actions').querySelectorAll('a')].map(a=>({top:a.getBoundingClientRect().top,bottom:a.getBoundingClientRect().bottom})),
    headerTop:e.querySelector('.public-mobile-menu__header').getBoundingClientRect().top};
  }''')
  # Force overflow as on a shorter visible viewport / enlarged text, then scroll to Contact.
  await page.set_viewport_size({'width':data['width'],'height':min(520,data['height'])})
  last=dialog.get_by_role('link',name='Contact',exact=True)
  await last.scroll_into_view_if_needed()
  visible=await last.evaluate('''a=>{const r=a.getBoundingClientRect(),s=a.closest('.public-mobile-menu__scroll').getBoundingClientRect();return r.top>=s.top && r.bottom<=s.bottom}''')
  await page.mouse.move(2,200)
  await page.mouse.wheel(0,600)
  await page.wait_for_timeout(100)
  stable=await page.evaluate('document.body.getBoundingClientRect().top')
  await page.get_by_role('button',name='Închide',exact=True).click()
  await dialog.wait_for(state='hidden')
  after=await page.evaluate('window.scrollY')
  print(json.dumps({'initial':initial,'lastAccessible':visible,'stableBodyTop':stable,'before':before,'after':after}))
  await browser.close()
asyncio.run(check())
`], { encoding: "utf8", timeout: 14000 }, (error, stdout, stderr) => {
        if (error) reject(new Error(`${error.message}\n${stderr}`));
        else resolve(stdout);
      });
      child.stdin?.end(JSON.stringify({ path, width, height }));
    });
    const result = JSON.parse(output) as {
      initial: { height: number; bottom: number; overflow: string; contain: string; locked: string; bodyTop: number; headerTop: number; actions: { top: number; bottom: number }[] };
      lastAccessible: boolean; stableBodyTop: number; before: number; after: number;
    };
    expect(result.initial.height).toBe(height);
    expect(result.initial.bottom).toBeLessThanOrEqual(height);
    expect(result.initial.headerTop).toBe(0);
    expect(result.initial.overflow).toBe("auto");
    expect(result.initial.contain).toBe("contain");
    expect(result.initial.actions).toHaveLength(2);
    for (const action of result.initial.actions) {
      expect(action.top).toBeGreaterThanOrEqual(0);
      expect(action.bottom).toBeLessThanOrEqual(height);
    }
    expect(result.lastAccessible).toBe(true);
    expect(result.initial.locked).toBe("fixed");
    expect(result.stableBodyTop).toBe(result.initial.bodyTop);
    expect(result.before).toBe(426);
    expect(result.after).toBe(result.before);
  });
});