// Server-only: tags BAE AI Gateway text calls with the customer they serve,
// so the gateway can enforce per-customer monthly AI cost caps.
import { PLAN_ERROR_PREFIX } from "@/lib/plan";

export type CustomerTag = { userId: string; plan: string };

export const AI_LIMIT_MESSAGE =
  "You've reached this month's AI limit for your plan — upgrade to keep going.";

/** Thrown when the gateway answers 429 user_limit_reached. Message is PLAN-prefixed. */
export class AiLimitError extends Error {
  constructor() {
    super(`${PLAN_ERROR_PREFIX} ${AI_LIMIT_MESSAGE}`);
  }
}

/** Pure mapping, unit-tested. Owner/admin → null (uncapped). */
export function tagFromPlan(
  userId: string,
  p: { isOwner: boolean; isSubscribed: boolean },
): CustomerTag | null {
  if (p.isOwner) return null;
  return { userId, plan: p.isSubscribed ? "pro" : "free" };
}

/** Plan source: subscriptions + user_roles via getPlan(). */
export async function getCustomerTag(userId: string): Promise<CustomerTag | null> {
  const { getPlan } = await import("@/lib/entitlements.server");
  return tagFromPlan(userId, await getPlan(userId));
}

/** Never throws: on failure logs and returns undefined (call goes untagged). */
export async function safeCustomerTag(userId: string | null | undefined): Promise<CustomerTag | null | undefined> {
  if (!userId) return undefined;
  try {
    return await getCustomerTag(userId);
  } catch (e) {
    console.error("AI customer tag failed:", (e as Error).message);
    return undefined;
  }
}

export function isUserLimitBody(status: number, body: unknown): boolean {
  if (status !== 429 || !body || typeof body !== "object") return false;
  const err = (body as { error?: unknown }).error;
  const code = typeof err === "object" && err ? (err as { code?: unknown }).code ?? (err as { type?: unknown }).type : err;
  return code === "user_limit_reached";
}
