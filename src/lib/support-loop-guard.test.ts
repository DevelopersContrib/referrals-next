import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/mail-send", () => ({ rfDefaultFromEmail: () => "support@referrals.com" }));

const { inboundIgnoreReason, robotOrOwnAddressReason, staffNotifyEmail } = await import(
  "./support-loop-guard"
);

const human = { fromEmail: "jane.doe@gmail.com", subject: "Question about my campaign" };

describe("inboundIgnoreReason: robots and our own mail are dropped", () => {
  it("ignores mailer-daemon@amazonses.com", () => {
    expect(inboundIgnoreReason({ fromEmail: "mailer-daemon@amazonses.com", subject: "Delivery Status Notification (Failure)" })).toBeTruthy();
  });

  it("ignores no-reply@referrals.com", () => {
    expect(inboundIgnoreReason({ fromEmail: "no-reply@referrals.com", subject: "[Support] Reply on RF-387106" })).toBeTruthy();
  });

  it("ignores admin@referrals.com (our own domain)", () => {
    expect(inboundIgnoreReason({ fromEmail: "admin@referrals.com", subject: "Re: [RF-572543] hello" })).toMatch(/^own_address/);
  });

  it("ignores support@referrals.com and the network clones", () => {
    expect(inboundIgnoreReason({ fromEmail: "support@referrals.com", subject: "[Support] Reply on RF-1234" })).toMatch(/^own_address/);
    expect(robotOrOwnAddressReason("hello@referrals.net")).toMatch(/^own_address/);
    expect(robotOrOwnAddressReason("hello@mail.referralprogram.com")).toMatch(/^own_address/);
  });

  it("ignores an Auto-Submitted: auto-replied email from a person", () => {
    expect(
      inboundIgnoreReason({ ...human, headers: { "Auto-Submitted": "auto-replied" } })
    ).toBe("auto_submitted:auto-replied");
  });

  it("does not ignore Auto-Submitted: no", () => {
    expect(inboundIgnoreReason({ ...human, headers: { "auto-submitted": "no" } })).toBeNull();
  });

  it("ignores a Return-Path: <> bounce", () => {
    expect(inboundIgnoreReason({ ...human, headers: { "return-path": "<>" } })).toBe("bounce:empty_return_path");
  });

  it("ignores an empty envelope sender (bounce)", () => {
    expect(inboundIgnoreReason({ ...human, envelopeFrom: "" })).toBe("bounce:empty_envelope_from");
  });

  it("ignores a Proofpoint notice", () => {
    expect(
      inboundIgnoreReason({ fromEmail: "proofpoint-pps@ppops.net", subject: "Message quarantined" })
    ).toBe("filter_sender:ppops.net");
  });

  it("ignores precedence, list and auto-reply headers", () => {
    expect(inboundIgnoreReason({ ...human, headers: { precedence: "bulk" } })).toBe("precedence:bulk");
    expect(inboundIgnoreReason({ ...human, headers: { "list-id": "<news.example.com>" } })).toBe("header:list-id");
    expect(inboundIgnoreReason({ ...human, headers: { "x-autoreply": "yes" } })).toBe("header:x-autoreply");
  });

  it("ignores bounce and out-of-office subjects", () => {
    for (const subject of ["Undeliverable: hi", "Mail delivery failed: returning message", "Out of Office: back Monday", "Automatic reply: Re: RF-12", "Thanks for contacting PetScripts"]) {
      expect(inboundIgnoreReason({ fromEmail: "jane.doe@gmail.com", subject })).toBe("auto_subject");
    }
  });

  it("ignores customer-service auto-ack bodies without Auto-Submitted", () => {
    expect(
      inboundIgnoreReason({
        ...human,
        subject: "Re: [RF-439299] hello",
        body: "Thanks for contacting PetScripts. One of our customer service team will get back to you as soon as possible.",
      }),
    ).toBe("auto_body");
  });

  it("lets a real person through", () => {
    expect(inboundIgnoreReason(human)).toBeNull();
    expect(inboundIgnoreReason({ ...human, headers: {}, envelopeFrom: "jane.doe@gmail.com" })).toBeNull();
  });

  it("does not treat names that merely contain a robot word as robots", () => {
    expect(robotOrOwnAddressReason("bouncer.bob@gmail.com")).toBeNull();
    expect(robotOrOwnAddressReason("noreen@gmail.com")).toBeNull();
  });
});

describe("staffNotifyEmail", () => {
  it("is null when unset, and never the routed support inbox", () => {
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "");
    expect(staffNotifyEmail()).toBeNull();
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "support@referrals.com");
    expect(staffNotifyEmail()).toBeNull();
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "mailer-daemon@gmail.com");
    expect(staffNotifyEmail()).toBeNull();
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "admin@referrals.com");
    expect(staffNotifyEmail()).toBe("admin@referrals.com");
    vi.stubEnv("SUPPORT_STAFF_NOTIFY_EMAIL", "Staff.Person@gmail.com");
    expect(staffNotifyEmail()).toBe("staff.person@gmail.com");
    vi.unstubAllEnvs();
  });
});
