import { describe, expect, it } from "vitest";
import { formatBytes, formatNumber } from "@/lib/format";
import {
  createCampaignSchema,
  listCampaignsQuerySchema,
  updateCampaignSchema,
} from "@/lib/validators/campaign";

describe("Campaign Zod Validators", () => {
  it("validates a valid createCampaign payload with defaults", () => {
    const parsed = createCampaignSchema.parse({
      name: "Honeybadger - Tech Companies",
      segmentDescription: "B2B SaaS 50-500 employees",
      csvFileName: "leads.csv",
      csvFileSize: 4096,
      csvRowCount: 250,
      icpFileName: "icp.pdf",
      icpFileSize: 102400,
    });

    expect(parsed.name).toBe("Honeybadger - Tech Companies");
    expect(parsed.batchSize).toBe(150);
    expect(parsed.csvRowCount).toBe(250);
  });

  it("rejects short campaign names and out-of-range batch sizes", () => {
    expect(() =>
      createCampaignSchema.parse({ name: "A", batchSize: 150 })
    ).toThrow();

    expect(() =>
      createCampaignSchema.parse({ name: "Valid Name", batchSize: 50 })
    ).toThrow();

    expect(() =>
      createCampaignSchema.parse({ name: "Valid Name", batchSize: 500 })
    ).toThrow();
  });

  it("requires at least one field on updateCampaignSchema", () => {
    expect(() => updateCampaignSchema.parse({})).toThrow();
    const valid = updateCampaignSchema.parse({
      name: "Renamed Campaign",
      batchSize: 200,
    });
    expect(valid.name).toBe("Renamed Campaign");
    expect(valid.batchSize).toBe(200);
  });

  it("parses list query defaults safely", () => {
    const query = listCampaignsQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.pageSize).toBe(10);
    expect(query.status).toBe("ALL");
    expect(query.sort).toBe("newest");
  });
});

describe("Formatters", () => {
  it("formats byte sizes and numbers cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(null)).toBe("—");
    expect(formatNumber(12430)).toBe("12,430");
  });
});
