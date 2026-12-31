import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EMAIL_FROM, SENDER_DOMAIN } from "../lib/email-templates/sender";

describe("the Summit sends its own emails from its own house", () => {
  it("uses the Summit's own domain for sender and From", () => {
    assert.equal(SENDER_DOMAIN, "notify.aiautopilotsummit.com");
    assert.equal(EMAIL_FROM, "AI AutoPilot Summit <noreply@aiautopilotsummit.com>");
  });
  it("leaves no NuAmenti sender in the app and auth email paths", () => {
    for (const f of ["src/lib/email-templates/send-email.ts", "src/routes/lovable/email/auth/webhook.ts"]) {
      const src = readFileSync(f, "utf8");
      assert.equal(/nuamenti/i.test(src), false, f);
      assert.ok(src.includes("EMAIL_FROM") && src.includes("SENDER_DOMAIN"), f);
    }
  });
});
