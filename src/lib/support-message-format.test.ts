import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
  formatSupportMessageBody,
  htmlToSupportText,
  supportAuthorLabel,
} from "./support-message-format";

describe("formatSupportMessageBody", () => {
  it("decodes entities and collapses blank lines", () => {
    expect(formatSupportMessageBody("Hello&nbsp;there&#39;s\n\n\n\nworld")).toBe(
      "Hello there's\n\nworld",
    );
  });

  it("strips trailing quote blocks", () => {
    const raw = `Hi team, I need help with billing.\n\nOn Mon, Jane wrote:\n> old stuff`;
    expect(formatSupportMessageBody(raw)).toContain("billing");
    expect(formatSupportMessageBody(raw)).not.toContain("old stuff");
  });
});

describe("htmlToSupportText", () => {
  it("keeps paragraph breaks from HTML mail", () => {
    const text = htmlToSupportText(
      "<p>Thanks for contacting us.</p><p>We will reply soon.</p>",
    );
    expect(text).toContain("Thanks for contacting us.");
    expect(text).toContain("We will reply soon.");
    expect(text.split("\n").length).toBeGreaterThan(1);
  });
});

describe("helpers", () => {
  it("decodes numeric entities", () => {
    expect(decodeHtmlEntities("&#8212;")).toBe("—");
  });

  it("labels authors for the thread", () => {
    expect(supportAuthorLabel("agent", false)).toBe("AI agent");
    expect(supportAuthorLabel("staff", true)).toBe("Internal note");
    expect(supportAuthorLabel("customer", false)).toBe("Customer");
  });
});
