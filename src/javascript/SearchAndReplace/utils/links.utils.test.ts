import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildParentLink } from "./links.utils.ts";

describe("buildParentLink", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { contextJsParameters: { contextPath: "/dx" } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens a content folder in the content folders of jContent", () => {
    expect(buildParentLink("/sites/demo/contents/news", "demo", "en")).toBe(
      "/dx/jahia/jcontent/demo/en/content-folders/contents/news",
    );
  });

  it("opens a media folder in the media of jContent", () => {
    expect(buildParentLink("/sites/demo/files/images/", "demo", "fr")).toBe(
      "/dx/jahia/jcontent/demo/fr/media/files/images",
    );
  });

  it("opens a page in the pages of jContent", () => {
    expect(buildParentLink("/sites/demo/home/about", "demo", "en")).toBe(
      "/dx/jahia/jcontent/demo/en/pages/home/about",
    );
  });

  it("gives no link for the site node, the parent of the home page", () => {
    expect(buildParentLink("/sites/demo", "demo", "en")).toBe("");
    expect(buildParentLink("/sites/demo/", "demo", "en")).toBe("");
  });

  it("reads contents and files as whole names: a node named contents-old is not a content folder", () => {
    expect(buildParentLink("/sites/demo/contents-old", "demo", "en")).toBe(
      "/dx/jahia/jcontent/demo/en/pages/contents-old",
    );
  });

  it("gives no link for a path of another site, or with no site or language", () => {
    expect(buildParentLink("/sites/other/contents", "demo", "en")).toBe("");
    expect(buildParentLink("/sites/demo/contents", undefined, "en")).toBe("");
    expect(buildParentLink("/sites/demo/contents", "demo", undefined)).toBe("");
  });

  it("starts the link at the root when Jahia runs at the root of the web server", () => {
    vi.stubGlobal("window", { contextJsParameters: { contextPath: "" } });

    expect(buildParentLink("/sites/demo/contents", "demo", "en")).toBe(
      "/jahia/jcontent/demo/en/content-folders/contents",
    );
  });
});
