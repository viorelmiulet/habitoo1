// @vitest-environment jsdom
// LG1 — sigla pe cardurile din SuperAdmin → „Portaluri API”. Doar date inventate.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withPartnerLogoUrls } from "@/lib/partner-api/portal-logos";
import { PARTNER_LOGO_BOX, PartnerPortalLogo } from "./PartnerPortalLogo";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const show = (portal: { slug: string; display_name: string; logo_url: string | null }) => act(() => root.render(<PartnerPortalLogo portal={portal} />));
const box = () => host.firstElementChild as HTMLElement;
const URL_A = "https://exemplu.invalid/sigle/portal-exemplu/a.png?token=inventat", URL_B = "https://exemplu.invalid/sigle/portal-exemplu/b.png?token=inventat";

describe("LG1 — caseta siglei", () => {
  it("siglă prezentă: imaginea întreagă, neîntinsă, în caseta de 88 × 44 cu fond alb", () => {
    show({ slug: "portal-exemplu", display_name: "Portal Exemplu", logo_url: URL_A });
    const img = host.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(URL_A);
    expect(img.className).toContain("object-contain");
    expect(box().style.width).toBe("88px"); expect(box().style.height).toBe("44px");
    expect(PARTNER_LOGO_BOX).toEqual({ width: 88, height: 44 });
    expect(box().className).toContain("bg-white"); expect(box().className).toContain("shrink-0");
    expect(box().textContent).toBe("");
  });

  it("siglă lipsă: inițialele, în aceeași casetă", () => {
    show({ slug: "portal-exemplu", display_name: "Portal Exemplu", logo_url: null });
    expect(host.querySelector("img")).toBeNull();
    expect(box().textContent).toBe("PO");
    expect(box().style.width).toBe("88px"); expect(box().style.height).toBe("44px");
  });

  it("imagine cu eroare: inițialele, în aceeași casetă; o siglă nouă apare fără reîncărcarea paginii", () => {
    show({ slug: "portal-exemplu", display_name: "Portal Exemplu", logo_url: URL_A });
    act(() => { host.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(host.querySelector("img")).toBeNull(); expect(box().textContent).toBe("PO");
    expect(box().style.width).toBe("88px"); expect(box().style.height).toBe("44px");
    // După „Editează”, lista primește altă adresă: se afișează sigla nouă.
    show({ slug: "portal-exemplu", display_name: "Portal Exemplu", logo_url: URL_B });
    expect(host.querySelector("img")!.getAttribute("src")).toBe(URL_B);
  });

  it("portal care nu este în lista agențiilor: sigla vine din adresa primită, nu din registrul de portaluri", () => {
    show({ slug: "portal-ascuns-inventat", display_name: "Ascuns Exemplu", logo_url: URL_A });
    expect(host.querySelector("img")!.getAttribute("src")).toBe(URL_A);
  });
});

describe("LG1 — adresele siglelor în citirea SuperAdmin", () => {
  const rows = [
    { slug: "vizibil", logo_path: "vizibil/11111111-1111-4111-8111-111111111111.png", active: true, show_public: true, agency_visible: true },
    { slug: "ascuns", logo_path: "ascuns/22222222-2222-4222-8222-222222222222.png", active: true, show_public: false, agency_visible: false },
    { slug: "oprit", logo_path: "oprit/33333333-3333-4333-8333-333333333333.webp", active: false, show_public: false, agency_visible: true },
    { slug: "fara-sigla", logo_path: null, active: true, show_public: true, agency_visible: true },
  ];
  const signer = vi.fn(async (paths: string[]) => paths.map((path) => ({ path, signedUrl: `https://exemplu.invalid/${path}?token=inventat` })));

  it("portalul ascuns agențiilor și cel dezactivat primesc siglă ca toate celelalte; cel fără siglă rămâne fără", async () => {
    const out = await withPartnerLogoUrls(rows, signer);
    expect(signer).toHaveBeenCalledTimes(1); expect(signer.mock.calls[0]![0]).toHaveLength(3);
    expect(out.map((r) => [r.slug, r.logo_url])).toEqual([
      ["vizibil", `https://exemplu.invalid/${rows[0]!.logo_path}?token=inventat`],
      ["ascuns", `https://exemplu.invalid/${rows[1]!.logo_path}?token=inventat`],
      ["oprit", `https://exemplu.invalid/${rows[2]!.logo_path}?token=inventat`],
      ["fara-sigla", null],
    ]);
    expect(out[1]).toMatchObject({ agency_visible: false, show_public: false });
  });

  it("un eșec la pregătirea siglelor nu oprește lista și nu scrie adrese sau căi în jurnal", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {}), error = vi.spyOn(console, "error").mockImplementation(() => {}), log = vi.spyOn(console, "log").mockImplementation(() => {});
    const failing = await withPartnerLogoUrls(rows, async () => { throw new Error(`nu pot semna ${rows[1]!.logo_path}`); });
    expect(failing.map((r) => r.logo_url)).toEqual([null, null, null, null]);
    const partial = await withPartnerLogoUrls(rows, async (paths) => paths.map((path, i) => ({ path, signedUrl: i === 0 ? "https://exemplu.invalid/a?token=inventat" : null })));
    expect(partial.map((r) => r.logo_url)).toEqual(["https://exemplu.invalid/a?token=inventat", null, null, null]);
    const written = JSON.stringify([...warn.mock.calls, ...error.mock.calls, ...log.mock.calls]);
    for (const secret of ["token=", "exemplu.invalid", ".png", ".webp", "ascuns/"]) expect(written).not.toContain(secret);
    vi.restoreAllMocks();
  });

  it("fără nicio siglă nu se cere nimic", async () => {
    const none = vi.fn(async () => []);
    expect(await withPartnerLogoUrls([{ logo_path: null }], none)).toEqual([{ logo_path: null, logo_url: null }]);
    expect(none).not.toHaveBeenCalled();
  });
});
