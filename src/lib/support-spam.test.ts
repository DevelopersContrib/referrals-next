import { describe, expect, it } from "vitest";
import { supportSpamReason } from "./support-spam";

describe("supportSpamReason", () => {
  it("never auto-marks logged-in member tickets", () => {
    expect(
      supportSpamReason({
        source: "member_dashboard",
        subject: "GRADE A SHIPPING CONTAINERS FOR SALE",
        body: "ISO tank containers",
        email: "someone@example.com",
      }),
    ).toBeNull();
  });

  it("marks webmail / account phishing", () => {
    expect(
      supportSpamReason({
        source: "inbound_email",
        email: "alerts@napawooodenbox.com",
        subject: "Action Required : AUTHENTICATION CANCELED",
        body: "Authentication method for support@referrals.com has expired, keep existing password.",
      }),
    ).toBe("phishing");
  });

  it("marks container / SEO / freelance pitches", () => {
    expect(
      supportSpamReason({
        source: "inbound_email",
        email: "sales@primeafrikatradingenterprise.com",
        subject: "GRADE A SHIPPING CONTAINERS AND ISO TANK CONTAINERS FOR SALE",
        body: "GRADE A SHIPPING CONTAINERS FOR SALE",
      }),
    ).toBe("cold_pitch");
    expect(
      supportSpamReason({
        source: "contact_form",
        email: "h.melotto@melottogroup.com",
        subject: "Contact form message",
        body: "Do you have any use for a freelance writer? I have nearly a decade of experience.",
      }),
    ).toBe("cold_pitch");
  });

  it("marks robot-looking senders", () => {
    expect(
      supportSpamReason({
        source: "inbound_email",
        email: "donotreplyus_support@sent.com",
        subject: "Important: Please verify a recent purchase",
        body: "Please verify a recent purchase",
      }),
    ).toMatch(/robot_local|phishing/);
  });

  it("marks spoofed referrals.com senders", () => {
    expect(
      supportSpamReason({
        source: "inbound_email",
        email: "support@referrals.com",
        subject: "Your account(s) has been temporarily placed on hold",
        body: "Please verify",
      }),
    ).toBe("spoofed_own");
  });

  it("leaves a real billing question in the queue", () => {
    expect(
      supportSpamReason({
        source: "contact_form",
        email: "owner@the8pack.com",
        subject: "PayPal charged me but my brand is still private",
        body: "I completed checkout for my brand and plan expiry did not move. Can you check the PayPal sale?",
      }),
    ).toBeNull();
  });
});
