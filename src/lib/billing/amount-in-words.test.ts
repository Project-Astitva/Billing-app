import { describe, expect, it } from "vitest";
import { amountInWords, numberToIndianWords } from "./amount-in-words";

describe("amountInWords", () => {
  it("matches the sample bill", () => {
    expect(amountInWords(1_298_000)).toBe("Twelve Thousand Nine Hundred and Eighty Rupees Only");
  });

  it("uses lakh and crore", () => {
    expect(amountInWords(10_000_000)).toBe("One Lakh Rupees Only"); // ₹1,00,000
    expect(amountInWords(1_234_567_800)).toBe(
      "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred and Seventy Eight Rupees Only",
    );
  });

  it("adds paise", () => {
    expect(amountInWords(1_100_050)).toBe("Eleven Thousand Rupees and Fifty Paise Only");
    expect(amountInWords(101)).toBe("One Rupee and One Paisa Only");
    expect(amountInWords(75)).toBe("Seventy Five Paise Only");
  });

  it("handles small and round amounts", () => {
    expect(amountInWords(0)).toBe("Zero Rupees Only");
    expect(amountInWords(100)).toBe("One Rupee Only");
    expect(amountInWords(10_100)).toBe("One Hundred and One Rupees Only");
    expect(amountInWords(100_500)).toBe("One Thousand Five Rupees Only");
  });

  it("rejects bad input", () => {
    expect(() => amountInWords(-1)).toThrow();
    expect(() => amountInWords(1.5)).toThrow();
  });
});

describe("numberToIndianWords", () => {
  it.each([
    [1, "One"],
    [13, "Thirteen"],
    [20, "Twenty"],
    [99, "Ninety Nine"],
    [100, "One Hundred"],
    [999, "Nine Hundred and Ninety Nine"],
    [1000, "One Thousand"],
    [12_980, "Twelve Thousand Nine Hundred and Eighty"],
    [99_999, "Ninety Nine Thousand Nine Hundred and Ninety Nine"],
    [100_000, "One Lakh"],
    [1_000_001, "Ten Lakh One"],
    [10_000_000, "One Crore"],
    [99_99_99_999, "Ninety Nine Crore Ninety Nine Lakh Ninety Nine Thousand Nine Hundred and Ninety Nine"],
    [1_50_00_00_000, "One Hundred and Fifty Crore"],
  ])("%i → %s", (n, words) => {
    expect(numberToIndianWords(n)).toBe(words);
  });
});
