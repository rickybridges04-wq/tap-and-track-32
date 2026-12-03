// Synapse QA OS — Firecrawl-backed crawler (Worker-runtime safe).
// Playwright/Browserbase browser drivers cannot bundle for the Cloudflare
// Worker runtime, so we use Firecrawl's HTTP API for real page fetches.
import { z } from "zod";

// Firecrawl v1 (/v1/*) returns HTTP 410 from Dec 10, 2026 15:00 UTC; v2 is the supported API.
// v2 differences handled here: /map returns links as objects ({ url, title, description }),
// /scrape caches pages for 2 days by default (maxAge: 0 keeps QA runs on live pages),
// and metadata.title can be a string or an array of strings.
const FIRECRAWL_BASE = "https://api.firecrawl.dev/v2";

function firecrawlKey(): string {
  const k = process.env.FIRECRAWL_API_KEY;
  if (!k) throw new Error("FIRECRAWL_API_KEY not configured");
  return k;
}

const MapInput = z.object({
  url: z.string().url(),
  limit: z.number().int().min(1).max(100).default(15),
});

export async function mapSite(input: z.input<typeof MapInput>) {
    const data = MapInput.parse(input);
    try {
      const res = await fetch(`${FIRECRAWL_BASE}/map`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey()}`,
        },
        body: JSON.stringify({ url: data.url, limit: data.limit }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false as const, error: `Firecrawl map ${res.status}: ${text.slice(0, 200)}` };
      }
      const json = (await res.json()) as { links?: Array<string | { url?: string }> };
      const links = (json.links ?? [])
        .map((l) => (typeof l === "string" ? l : l?.url))
        .filter((u): u is string => typeof u === "string" && u.length > 0)
        .slice(0, data.limit);
      return { ok: true as const, links };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }

const ScrapeInput = z.object({
  url: z.string().url(),
  withScreenshot: z.boolean().default(true),
});

const MARKDOWN_LIMIT = 4000;

export async function scrapePage(input: z.input<typeof ScrapeInput>) {
    const data = ScrapeInput.parse(input);
    const startedAt = Date.now();
    try {
      const formats: string[] = ["markdown", "links"];
      if (data.withScreenshot) formats.push("screenshot");
      const res = await fetch(`${FIRECRAWL_BASE}/scrape`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey()}`,
        },
        body: JSON.stringify({ url: data.url, formats, maxAge: 0 }),
      });
      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false as const, error: `Firecrawl scrape ${res.status}: ${text.slice(0, 200)}` };
      }
      const json = (await res.json()) as {
        data?: {
          markdown?: string;
          links?: string[];
          screenshot?: string;
          metadata?: { title?: string | string[]; statusCode?: number };
        };
      };
      const d = json.data ?? {};
      const markdown = d.markdown ?? "";
      // Only keep hosted screenshot URLs — base64 payloads are too large to persist.
      const shot = typeof d.screenshot === "string" ? d.screenshot : undefined;
      const screenshotUrl = shot && /^https?:\/\//i.test(shot) ? shot : undefined;
      return {
        ok: true as const,
        page: {
          url: data.url,
          title: Array.isArray(d.metadata?.title) ? d.metadata?.title[0] : d.metadata?.title,
          status: d.metadata?.statusCode,
          links: (d.links ?? []).slice(0, 50),
          markdownPreview: markdown.slice(0, MARKDOWN_LIMIT),
          truncated: markdown.length > MARKDOWN_LIMIT,
          latencyMs,
          screenshotUrl,
        },
      };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }

