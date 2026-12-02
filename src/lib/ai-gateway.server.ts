// Lovable AI Gateway provider helper (server-only).
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { baeSdkFetch } from "@/lib/bae-gateway.server";
import { AiLimitError, isUserLimitBody, type CustomerTag } from "@/lib/ai-customer.server";

export function createLovableAiGatewayProvider(lovableApiKey: string, tag?: CustomerTag | null) {
  const tagged = async (input: unknown, init?: RequestInit): Promise<Response> => {
    let next = init;
    if (tag && typeof init?.body === "string") {
      try {
        const b = JSON.parse(init.body) as Record<string, unknown>;
        next = { ...init, body: JSON.stringify({ ...b, end_user_id: tag.userId, end_user_plan: tag.plan }) };
      } catch {
        /* send untagged */
      }
    }
    const res = await baeSdkFetch(input, next);
    if (res.status === 429) {
      const body = await res.clone().json().catch(() => null);
      if (isUserLimitBody(429, body)) throw new AiLimitError();
    }
    return res;
  };
  return createOpenAICompatible({
    name: "lovable",
    baseURL: "https://ai.gateway.lovable.dev/v1", fetch: tagged as typeof fetch,
    headers: {
      "Lovable-API-Key": lovableApiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
  });
}
