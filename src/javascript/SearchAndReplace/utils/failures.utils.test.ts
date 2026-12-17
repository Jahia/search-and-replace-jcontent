import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import en from "../../../main/resources/javascript/locales/en.json" with { type: "json" };
import { failureMessage } from "./failures.utils.ts";

// The labels of the module in English, as the UI shows them
const i18n = i18next.createInstance();
beforeAll(() => i18n.init({ lng: "en", resources: { en: { translation: en } } }));

describe("failureMessage", () => {
  it("names the property by its label and its system name, and gives the limit in the format of the language", () => {
    const failure = {
      message: "Value too long",
      reason: "VALUE_TOO_LONG" as const,
      property: "jcr:title",
      propertyLabel: "Title",
      maxLength: 1000,
    };

    expect(failureMessage(i18n.t, "en", failure)).toBe(
      "The replacement would make Title (jcr:title) longer than 1,000 characters: use a shorter replacement term.",
    );
    expect(failureMessage(i18n.t, "de", failure)).toContain("longer than 1.000 characters");
  });

  it("names the property once when its label is its system name", () => {
    const failure = {
      message: "Link changed",
      reason: "LINK_CHANGED" as const,
      property: "text",
      propertyLabel: "text",
    };

    expect(failureMessage(i18n.t, "en", failure)).toBe(
      "The replacement would change a link or an image of text: change this text in the editor.",
    );
  });

  it("keeps the message of the server for a reason that the UI does not know", () => {
    expect(failureMessage(i18n.t, "en", { message: "Repository error", reason: "OTHER" })).toBe(
      "Repository error",
    );
    expect(failureMessage(i18n.t, "en", { message: "Repository error", reason: null })).toBe(
      "Repository error",
    );
  });
});
