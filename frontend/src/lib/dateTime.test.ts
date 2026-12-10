const assert = {
  equal<T>(a: T, b: T) {
    if (a !== b) throw new Error(`Expected ${String(a)} === ${String(b)}`);
  },
  deepEqual(a: unknown, b: unknown) {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      throw new Error(`Expected ${JSON.stringify(a)} === ${JSON.stringify(b)}`);
    }
  },
  ok(cond: unknown) {
    if (!cond) throw new Error(`Expected truthy, got ${String(cond)}`);
  },
};
import {
  buildMonthGrid,
  formatDisplayDate,
  formatDisplayTime,
  getDaysInMonth,
  getLastFridayOfMonth,
  isDateDisabled,
  isEndAfterStart,
  parseDateParts,
  to12Hour,
  to24Hour,
} from "./dateTime.ts";

// 1. Date parsing with no UTC shift
const parsed = parseDateParts("2026-12-25");
assert.deepEqual(parsed, { year: 2026, month: 12, day: 25 });
assert.equal(formatDisplayDate("2026-12-25"), "Fri, 25 Dec 2026");

// 2. Month ends: Feb leap (2024) vs non-leap (2025, 2026), 30 and 31 day months
assert.equal(getDaysInMonth(2024, 2), 29);
assert.equal(getDaysInMonth(2025, 2), 28);
assert.equal(getDaysInMonth(2026, 2), 28);
assert.equal(getDaysInMonth(2026, 4), 30);
assert.equal(getDaysInMonth(2026, 12), 31);
assert.equal(parseDateParts("2026-02-29"), null);
assert.deepEqual(parseDateParts("2024-02-29"), { year: 2024, month: 2, day: 29 });

// 3. Monday-first grid (Dec 2026: Dec 1 is Tuesday -> index 1, so Nov 30 Monday is index 0)
const grid = buildMonthGrid(2026, 12, "2026-12-10");
assert.equal(grid.length, 42);
assert.equal(grid[0].dateStr, "2026-11-30");
assert.equal(grid[0].isCurrentMonth, false);
assert.equal(grid[1].dateStr, "2026-12-01");
assert.equal(grid[1].isCurrentMonth, true);
const dec25 = grid.find((c) => c.dateStr === "2026-12-25");
assert.ok(dec25?.isFriday);
assert.ok(dec25?.isLastFridayOfMonth);

// 4. Last Friday of month across year end
assert.equal(getLastFridayOfMonth(2026, 12), "2026-12-25");
assert.equal(getLastFridayOfMonth(2027, 1), "2027-01-29");

// 5. Disabled ranges (min / max)
assert.equal(isDateDisabled("2026-12-09", "2026-12-10", "2026-12-31"), true);
assert.equal(isDateDisabled("2026-12-10", "2026-12-10", "2026-12-31"), false);
assert.equal(isDateDisabled("2027-01-01", "2026-12-10", "2026-12-31"), true);

// 6. 12h <-> 24h conversion
assert.equal(to24Hour(12, 0, "AM"), "00:00");
assert.equal(to24Hour(12, 0, "PM"), "12:00");
assert.equal(to24Hour(4, 30, "PM"), "16:30");
assert.deepEqual(to12Hour("00:00"), { hour12: 12, minute: 0, period: "AM" });
assert.deepEqual(to12Hour("12:00"), { hour12: 12, minute: 0, period: "PM" });
assert.equal(formatDisplayTime("16:00"), "4:00 PM");

// 7. End after start validation
assert.equal(isEndAfterStart("2026-12-11", "09:00", "2026-12-11", "13:00"), true);
assert.equal(isEndAfterStart("2026-12-11", "13:00", "2026-12-11", "09:00"), false);
assert.equal(isEndAfterStart("2026-12-11", "13:00", "2026-12-12", "09:00"), true);
assert.equal(isEndAfterStart("2026-12-11", "13:00", "2026-12-10", "15:00"), false);

console.log("All dateTime unit tests passed!");
