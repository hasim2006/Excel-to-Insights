import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { askAI, testProviderConnection } from "../src/lib/aiService.js";
import type { DatasetSummary } from "../src/types.js";

const SAMPLE_DATASET: DatasetSummary = {
  fileName: "q3_sales.csv",
  fileSize: "14 KB",
  rowCount: 120,
  columnCount: 4,
  columns: ["Region", "Revenue", "Target", "Category"],
  previewRows: [{ Region: "North", Revenue: 100, Target: 95, Category: "SaaS" }],
  kpis: [
    { label: "Total Revenue", value: "$420,000", trend: 12.4, color: "cyan" },
    { label: "Gross Margin", value: "38%", trend: 2.1, color: "emerald" },
  ],
  revenueTrend: [
    { name: "Jan", revenue: 100, target: 95 },
    { name: "Feb", revenue: 120, target: 110 },
    { name: "Mar", revenue: 200, target: 130 },
  ],
  categoryDistribution: [
    { name: "SaaS", value: 65 },
    { name: "Services", value: 35 },
  ],
  insights: [],
};

describe("Excel-to-Insights AI & Connection Honest Behavior", () => {
  it("computes real statistical summaries in offline fallback without fabricated confidence numbers", async () => {
    const res = await askAI("Check outliers and anomaly risk", "gemini", "", SAMPLE_DATASET);
    assert.ok(res.text.includes("Mean Period Value"));
    assert.equal(res.text.includes("98.4%"), false);
  });

  it("rejects empty or invalid API keys instead of faking provider verification", async () => {
    const emptyGemini = await testProviderConnection("gemini", "");
    assert.equal(emptyGemini.success, false);

    const badOpenai = await testProviderConnection("openai", "not-a-key");
    assert.equal(badOpenai.success, false);

    const badClaude = await testProviderConnection("claude", "bad-claude");
    assert.equal(badClaude.success, false);
  });
});
