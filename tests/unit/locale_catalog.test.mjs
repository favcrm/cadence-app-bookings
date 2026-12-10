import { describe, expect, test } from "bun:test";
import { MESSAGES_EN, MESSAGES_ZH_TW, translate } from "../../src/i18n/messages";

describe("Bookings translation catalog", () => {
  test("en and zh-TW dictionaries have identical non-empty key sets", () => {
    const enKeys = Object.keys(MESSAGES_EN).sort();
    const zhKeys = Object.keys(MESSAGES_ZH_TW).sort();
    expect(zhKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(MESSAGES_EN[key].trim().length).toBeGreaterThan(0);
      expect(MESSAGES_ZH_TW[key].trim().length).toBeGreaterThan(0);
    }
  });

  test("interpolates variables cleanly in both locales", () => {
    expect(translate("en", "unit.minutes", { n: 45 })).toBe("45 min");
    expect(translate("zh-TW", "unit.minutes", { n: 45 })).toBe("45 分鐘");
  });
});
