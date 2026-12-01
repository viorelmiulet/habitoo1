import { describe, expect, it } from "vitest";
import { hasRightOverflow } from "./horizontal-overflow";

describe("hasRightOverflow", () => {
  it("nu arată fade când toate taburile încap", () => {
    expect(hasRightOverflow({ scrollWidth: 500, clientWidth: 500, scrollLeft: 0 })).toBe(false);
  });

  it("arată fade când mai există conținut în dreapta", () => {
    expect(hasRightOverflow({ scrollWidth: 800, clientWidth: 500, scrollLeft: 0 })).toBe(true);
  });

  it("ascunde fade la capătul din dreapta, inclusiv la o poziție fracționară", () => {
    expect(hasRightOverflow({ scrollWidth: 800, clientWidth: 500, scrollLeft: 300 })).toBe(false);
    expect(hasRightOverflow({ scrollWidth: 800, clientWidth: 500, scrollLeft: 299.4 })).toBe(false);
  });
});
