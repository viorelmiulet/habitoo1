// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { propertyPhotoFiles } from "./property-photo-files";

describe("property photo validation", () => {
  it("accepts only images, preserving input order", () => {
    const first = new File(["a"], "a.jpg", { type: "image/jpeg" });
    const second = new File(["b"], "b.png", { type: "image/png" });
    const text = new File(["x"], "x.txt", { type: "text/plain" });
    expect(propertyPhotoFiles([first, text, second]).files).toEqual([first, second]);
  });
  it("accepts exactly 15 MB and rejects anything larger", () => {
    const boundary = new File([new Uint8Array(15 * 1024 * 1024)], "limit.jpg", { type: "image/jpeg" });
    const tooLarge = new File([new Uint8Array(15 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" });
    expect(propertyPhotoFiles([boundary, tooLarge]).files).toEqual([boundary]);
  });
});