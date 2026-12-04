import { describe, expect, it } from "vitest";
import { formatCentsForInput, parseMoneyToCents } from "../src/lib/billing/parse-money-input";

describe("parseMoneyToCents", () => {
  it.each([
    ["25,58", 2558],
    ["25.58", 2558],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["0", 0],
    ["0,5", 50],
    [" 12,30 € ", 1230],
  ])("parses %s as %i cents", (input, expected) => {
    expect(parseMoneyToCents(input)).toBe(expected);
  });

  it.each(["", ",", "12,", "12,345", "-1,00", "abc", "1000000,01"])(
    "rejects incomplete or invalid value %s",
    (input) => expect(parseMoneyToCents(input)).toBeNull(),
  );

  it("formats cents for a comma-decimal input", () => {
    expect(formatCentsForInput(2558)).toBe("25,58");
  });
});
