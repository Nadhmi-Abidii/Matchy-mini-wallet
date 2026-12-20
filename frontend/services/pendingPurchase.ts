import type { PendingPurchase } from "../types/wallet";

const storageKey = "matchy.pendingPurchase";

export function remember(intent: PendingPurchase | null) {
  try {
    if (intent) sessionStorage.setItem(storageKey, JSON.stringify(intent));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // Si le stockage est bloqué, React conserve l'achat tant que la page reste ouverte.
  }
}

export function restore(): PendingPurchase | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (!data || typeof data.key !== "string" || !data.key.trim()) return null;
    const { actionCode, payWith, targetId } = data.request;
    if (!["BOOST", "UNLOCK", "SUPER_CONNECT"].includes(actionCode)) return null;
    if (payWith !== "cash" && payWith !== "points") return null;
    if (actionCode === "SUPER_CONNECT" && (typeof targetId !== "string" || !targetId.trim())) return null;
    return {
      key: data.key,
      request: { actionCode, payWith, ...(actionCode === "SUPER_CONNECT" && { targetId }) },
    };
  } catch {
    return null;
  }
}
