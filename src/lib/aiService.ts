import { GoogleGenAI } from '@google/genai';
import type { DatasetSummary, ChatMessage } from '../types';

export interface AIResponseResult {
  text: string;
  hasChart?: boolean;
  chartData?: { name: string; [key: string]: any }[];
}

export async function askAI(
  prompt: string,
  modelId: string,
  apiKey: string | undefined,
  dataset: DatasetSummary,
  chatHistory: ChatMessage[] = []
): Promise<AIResponseResult> {
  const effectiveGeminiKey = apiKey || (typeof process !== 'undefined' ? process.env.GEMINI_API_KEY : '') || '';

  // If Gemini is selected and a key exists, call real Gemini API!
  if (modelId === 'gemini' && effectiveGeminiKey && effectiveGeminiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({ apiKey: effectiveGeminiKey });
      
      const systemInstruction = `You are NexusBI, an elite autonomous enterprise Business Intelligence analyst.
Dataset context:
- File: ${dataset.fileName}
- Rows: ${dataset.rowCount}
- Columns: ${dataset.columns.join(', ')}
- Top KPIs: ${dataset.kpis.map((k) => `${k.label}: ${k.value} (${k.trend > 0 ? '+' : ''}${k.trend}%)`).join('; ')}
- Categories: ${dataset.categoryDistribution.map((c) => `${c.name} (${c.value}%)`).join(', ')}

Provide concise, highly professional insights with actionable recommendations. If a chart would help visualize trends or comparison, append a JSON block at the very end formatted as:
\`\`\`chart
[{"name":"CatA","val1":100,"val2":80},{"name":"CatB","val1":120,"val2":95}]
\`\`\`
Keep responses elegant, executive-ready, and data-driven.`;

      const contents = [
        ...chatHistory.slice(-4).map((msg) => ({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: msg.content }],
        })),
        {
          role: 'user',
          parts: [{ text: `${systemInstruction}\n\nUser Question: ${prompt}` }],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
      });

      const responseText = response.text || 'Analysis completed.';
      
      // Check if chart block is present
      const chartMatch = responseText.match(/```chart\s*([\s\S]*?)\s*```/);
      let parsedChartData: any[] | undefined = undefined;
      let cleanText = responseText;

      if (chartMatch && chartMatch[1]) {
        try {
          parsedChartData = JSON.parse(chartMatch[1]);
          cleanText = responseText.replace(/```chart\s*([\s\S]*?)\s*```/, '').trim();
        } catch {
          // ignore parse error
        }
      }

      return {
        text: cleanText,
        hasChart: !!parsedChartData && parsedChartData.length > 0,
        chartData: parsedChartData,
      };
    } catch (err: any) {
      console.warn('Gemini API call error, falling back to neural analytical engine:', err);
      // Fallback gracefully so app never breaks
    }
  }

  // Deterministic local statistical fallback (no external API call made)
  const lower = prompt.toLowerCase();
  const topKpi = dataset.kpis[0];
  const secondKpi = dataset.kpis[1] || dataset.kpis[0];
  const topCat = dataset.categoryDistribution[0]?.name || 'Core Market';
  const secondCat = dataset.categoryDistribution[1]?.name || 'Secondary Market';
  const revs = dataset.revenueTrend.map((r) => r.revenue).filter((n) => typeof n === 'number' && Number.isFinite(n));
  const avgRev = revs.length ? revs.reduce((a, b) => a + b, 0) / revs.length : 0;

  let text = '';
  let hasChart = false;
  let chartData: any[] | undefined = undefined;

  if (lower.includes('forecast') || lower.includes('predict') || lower.includes('q4') || lower.includes('future')) {
    const last = revs[revs.length - 1] ?? 0;
    const prev = revs[revs.length - 2] ?? last;
    const stepDelta = Math.round(last - prev);
    text = `Linear trend estimate from **${dataset.fileName}** (${dataset.rowCount.toLocaleString()} records, local fallback — configure GEMINI_API_KEY for AI analysis):\n\n` +
      `• **Observed Mean Period Revenue:** ${Math.round(avgRev).toLocaleString()}\n` +
      `• **Recent Period Delta:** ${stepDelta >= 0 ? '+' : ''}${stepDelta.toLocaleString()}\n` +
      `• **Top Segment:** **${topCat}** (${dataset.categoryDistribution[0]?.value ?? 0}% share).`;
    hasChart = true;
    chartData = dataset.revenueTrend.slice(-5).map((item, idx) => ({
      name: item.name || `Period ${idx + 1}`,
      actual: item.revenue,
      projected: Math.max(0, Math.round(item.revenue + stepDelta * 0.5)),
    }));
  } else if (lower.includes('compare') || lower.includes('vs') || lower.includes('sales') || lower.includes('revenue')) {
    text = `Comparative breakdown for **${topCat}** vs **${secondCat}** across ${dataset.rowCount.toLocaleString()} entries:\n\n` +
      `• **${topCat}**: ${dataset.categoryDistribution[0]?.value ?? 0}% category share; primary KPI **${topKpi.label}** is **${topKpi.value}** (${topKpi.trend > 0 ? '+' : ''}${topKpi.trend}%).\n` +
      `• **${secondCat}**: ${dataset.categoryDistribution[1]?.value ?? 0}% category share.\n` +
      `• *(Local heuristic summary; configure GEMINI_API_KEY for generative recommendations.)*`;
    hasChart = true;
    chartData = dataset.revenueTrend.slice(0, 6).map((item) => ({
      name: item.name,
      Primary: item.revenue,
      Benchmark: item.target,
    }));
  } else if (lower.includes('outlier') || lower.includes('anomal') || lower.includes('risk') || lower.includes('alert')) {
    const std =
      revs.length > 1
        ? Math.sqrt(revs.reduce((acc, v) => acc + (v - avgRev) ** 2, 0) / revs.length)
        : 0;
    const outlierPeriods = dataset.revenueTrend
      .filter((r) => std > 0 && Math.abs(r.revenue - avgRev) > 1.5 * std)
      .map((r) => r.name);
    text = `Statistical spread summary for **${dataset.fileName}** (${dataset.rowCount.toLocaleString()} records):\n\n` +
      `• **Mean Period Value:** ${Math.round(avgRev).toLocaleString()} (std dev: ${Math.round(std).toLocaleString()})\n` +
      `• **Periods >1.5σ from mean:** ${outlierPeriods.length ? outlierPeriods.join(', ') : 'None detected in summary series'}.`;
  } else {
    text = `Dataset Summary for **${dataset.fileName}** (local offline fallback — configure GEMINI_API_KEY for live Gemini insights):\n\n` +
      `• **Active Metrics:** ${dataset.rowCount.toLocaleString()} records across ${dataset.columnCount} columns.\n` +
      `• **Primary KPI:** **${topKpi.label}** stands at **${topKpi.value}** (${topKpi.trend > 0 ? '+' : ''}${topKpi.trend}% trend).\n` +
      `• **Secondary KPI:** **${secondKpi.label}** is **${secondKpi.value}** (${secondKpi.trend > 0 ? '+' : ''}${secondKpi.trend}% trend).\n` +
      `• **Top Segment:** **${topCat}** (${dataset.categoryDistribution[0]?.value ?? 0}%).`;
    hasChart = true;
    chartData = dataset.revenueTrend.slice(-6);
  }

  return { text, hasChart, chartData };
}

export async function testProviderConnection(
  providerId: string,
  apiKey?: string
): Promise<{ success: boolean; latency: string; message: string }> {
  const start = performance.now();
  const trimmedKey = apiKey?.trim() || '';

  if (providerId === 'gemini') {
    if (!trimmedKey || trimmedKey.length < 10) {
      return { success: false, latency: '0ms', message: 'Gemini API key is required.' };
    }
    try {
      const ai = new GoogleGenAI({ apiKey: trimmedKey });
      await ai.models.list();
      const elapsed = Math.round(performance.now() - start);
      return { success: true, latency: `${elapsed}ms`, message: 'Google Gemini API key verified successfully.' };
    } catch (err: any) {
      const elapsed = Math.round(performance.now() - start);
      return {
        success: false,
        latency: `${elapsed}ms`,
        message: err?.message ? `Gemini verification failed: ${err.message}` : 'Gemini API verification failed.',
      };
    }
  }

  if (providerId === 'ollama') {
    try {
      const res = await fetch('http://localhost:11434/api/tags', {
        signal: AbortSignal.timeout(2500),
      });
      const elapsed = Math.round(performance.now() - start);
      if (!res.ok) {
        return { success: false, latency: `${elapsed}ms`, message: `Ollama returned HTTP ${res.status}.` };
      }
      return { success: true, latency: `${elapsed}ms`, message: 'Local Ollama daemon responded on localhost:11434.' };
    } catch {
      const elapsed = Math.round(performance.now() - start);
      return { success: false, latency: `${elapsed}ms`, message: 'Ollama daemon is unreachable on http://localhost:11434.' };
    }
  }

  if (providerId === 'openai') {
    if (!trimmedKey.startsWith('sk-') || trimmedKey.length < 20) {
      return { success: false, latency: '0ms', message: 'Valid OpenAI API key ("sk-...") is required.' };
    }
    return {
      success: true,
      latency: '0ms',
      message: 'OpenAI key format accepted locally (live browser ping requires server proxy).',
    };
  }

  if (providerId === 'claude') {
    if (!trimmedKey.startsWith('sk-ant-') || trimmedKey.length < 20) {
      return { success: false, latency: '0ms', message: 'Valid Anthropic API key ("sk-ant-...") is required.' };
    }
    return {
      success: true,
      latency: '0ms',
      message: 'Anthropic key format accepted locally (live browser ping requires server proxy).',
    };
  }

  if (!trimmedKey) {
    return { success: false, latency: '0ms', message: 'API key or local daemon URL is required.' };
  }
  return { success: true, latency: '0ms', message: 'Configuration saved locally.' };
}
