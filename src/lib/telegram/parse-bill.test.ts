import { describe, expect, it } from "vitest";
import { parseBillMessage, parseLine } from "./parse-bill";

function bill(text: string) {
  const result = parseBillMessage(text);
  if (!result.ok) throw new Error(result.error);
  return result.bill;
}

describe("parseBillMessage", () => {
  it("reads the example from the plan", () => {
    expect(bill("Bill for Shah Traders, website design, 10000 + 18% GST")).toEqual({
      account: "astitva",
      customer: "Shah Traders",
      lines: [{ name: "website design", qty: "1", ratePaise: 1_000_000, gstRate: "18" }],
    });
  });

  it("picks the account from the first word", () => {
    expect(bill("Cosmox bill for Riya Desai, photo shoot, 2 x 2500").account).toBe("cosmox");
    expect(bill("Project Akshar: bill for Riya, logo, 500").account).toBe("akshar");
    expect(bill("bill to Riya, logo, 500").account).toBe("astitva");
  });

  it("one item per extra line, bullets allowed", () => {
    const b = bill("Bill for Shah Traders\n- Website design, 10,000 + 18% GST\n2. Logo design 5k + 18%\nHosting");
    expect(b.customer).toBe("Shah Traders");
    expect(b.lines).toEqual([
      { name: "Website design", qty: "1", ratePaise: 1_000_000, gstRate: "18" },
      { name: "Logo design", qty: "1", ratePaise: 500_000, gstRate: "18" },
      { name: "Hosting", qty: "1", ratePaise: null, gstRate: null },
    ]);
  });

  it("asks for the missing parts", () => {
    expect(parseBillMessage("hello")).toMatchObject({ ok: false, error: expect.stringContaining("Send a bill like this") });
    expect(parseBillMessage("Bill for Shah Traders")).toMatchObject({ ok: false, error: expect.stringContaining("What is the bill for") });
    expect(parseBillMessage("Bill for Shah\nweb, 100\n+ 18% GST")).toMatchObject({ ok: false, error: expect.stringMatching(/^Item 2: /) });
  });
});

describe("parseLine", () => {
  it.each([
    ["website design, 10000 + 18% GST", { name: "website design", qty: "1", ratePaise: 1_000_000, gstRate: "18" }],
    ["website design 10,000 18%", { name: "website design", qty: "1", ratePaise: 1_000_000, gstRate: "18" }],
    ["reels, ₹1,00,000.50 + 5% gst", { name: "reels", qty: "1", ratePaise: 10_000_050, gstRate: "5" }],
    ["photo shoot - Rs. 2500", { name: "photo shoot", qty: "1", ratePaise: 250_000, gstRate: null }],
    ["photo shoot, 2 x 2500", { name: "photo shoot", qty: "2", ratePaise: 250_000, gstRate: null }],
    ["editing 4.5 x 800 + 18%", { name: "editing", qty: "4.5", ratePaise: 80_000, gstRate: "18" }],
    ["campaign 1.5 lakh no GST", { name: "campaign", qty: "1", ratePaise: 15_000_000, gstRate: "0" }],
    ["logo 5k", { name: "logo", qty: "1", ratePaise: 500_000, gstRate: null }],
    ["hosting", { name: "hosting", qty: "1", ratePaise: null, gstRate: null }],
    ["consulting @ 12%", "I see the GST but no amount in \"consulting @ 12%\""],
    ["10000", 'What is "10000" for? Start with the item name, e.g. "website design, 10000"'],
  ])("%s", (text, expected) => {
    expect(parseLine(text)).toEqual(expected);
  });
});
