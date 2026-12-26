import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { findClashes, findMissing } from "../scripts/check-uz";
import { translate, formatDay } from "../src/lib/i18n/translate";

// The Uzbek version of the signed-in app. Every English line handed to t()
// must have an Uzbek line, and one English line must not be translated two
// ways in two parts of the app. `npm run check-uz -- --left` lists what is
// still English outside t().
describe("Uzbek version of the app", () => {
  test("every t() line has an Uzbek line", () => {
    const missing = findMissing();
    assert.deepEqual(
      missing.map((m) => `${m.file}:${m.line} ${m.text}`),
      []
    );
  });

  test("no English line has two different Uzbek lines", () => {
    assert.deepEqual(findClashes(), []);
  });

  test("English is the default and the fallback", () => {
    assert.equal(translate("en", "Settings"), "Settings");
    assert.equal(translate("uz", "Settings"), "Sozlamalar");
    assert.equal(translate("uz", "A line nobody translated"), "A line nobody translated");
  });

  test("slots fill in, and a filled English line still finds its Uzbek", () => {
    assert.equal(translate("uz", "{n} unread messages", { n: 3 }), "3 ta o'qilmagan xabar");
    assert.equal(translate("uz", "4 unread messages"), "4 ta o'qilmagan xabar");
    assert.equal(translate("en", "{n} unread messages", { n: 3 }), "3 unread messages");
  });

  test("dates have Uzbek month names", () => {
    const day = new Date("2027-03-12T09:00:00Z");
    assert.equal(formatDay("uz", day), "12-mart 2027");
    assert.equal(formatDay("en", day), "March 12, 2027");
  });
});
