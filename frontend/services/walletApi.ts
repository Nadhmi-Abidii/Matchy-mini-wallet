import type { Movement, PendingPurchase, Receipt, Wallet } from "../types/wallet";

const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");

const messages: Record<string, string> = {
  insufficient_funds: "Votre solde en millimes est insuffisant.",
  insufficient_points: "Vous ne disposez pas de suffisamment de points.",
  invalid_conversion_amount: "Le montant doit être un multiple de 1 000 millimes.",
  invalid_amount: "Veuillez saisir un montant entier positif valide.",
  target_id_required: "Veuillez saisir l’identifiant du profil cible.",
  idempotency_key_conflict: "Cette opération a déjà été associée à une autre demande.",
  balance_limit_exceeded: "Cette opération dépasserait la limite du solde.",
  wallet_not_found: "Portefeuille introuvable.",
  invalid_action_code: "Cet avantage est inconnu.",
  invalid_payment_method: "Ce mode de paiement est invalide.",
  idempotency_key_required: "La référence de l’achat est manquante.",
};

// Seul un refus explicite permet d'abandonner la clé d'un achat sans incertitude.
export class Refusal extends Error {}

async function request<T>(path: string, body?: object, key?: string): Promise<T> {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(key && { "Idempotency-Key": key }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json();
  if (!response.ok) {
    if ([400, 404, 409, 413, 415].includes(response.status) && typeof data?.code === "string") {
      throw new Refusal(messages[data.code] ?? "Le serveur a refusé cette demande.");
    }
    throw new Error();
  }
  return data;
}

export function getWallet() {
  return request<Wallet>("/wallet");
}

export function getLedger() {
  return request<Movement[]>("/wallet/ledger");
}

export function rechargeWallet(amountMillimes: number) {
  return request<Wallet>("/wallet/recharge", { amountMillimes });
}

export function convertToPoints(amountMillimes: number) {
  return request<Wallet>("/wallet/convert", { amountMillimes });
}

export function purchaseAction({ request: purchase, key }: PendingPurchase) {
  return request<Receipt>("/actions/purchase", purchase, key);
}

export async function checkReadiness() {
  try {
    const result = await request<{ status: string }>("/ready");
    return result.status === "ready";
  } catch {
    return false;
  }
}
