import { z } from "zod";
import { ACTION_CODES, ACTIONS } from "../config/actions";
import { AppError } from "../middlewares/error.middleware";

// Une clé textuelle suffit. Les espaces autour ne distinguent pas deux achats.
export function parseKey(header: string | undefined): string {
  const result = z.string().trim().min(1).safeParse(header);
  if (!result.success) throw new AppError("idempotency_key_required");
  return result.data;
}

// z.object ne garde que les champs déclarés. Les prix et montants fournis
// par le client sont donc exclus du calcul et de la comparaison des requêtes.
const purchaseSchema = z.object({
  actionCode: z.enum(ACTION_CODES),
  payWith: z.enum(["cash", "points"]),
  targetId: z.string().trim().min(1).optional(),
});

export type PurchaseRequest = z.infer<typeof purchaseSchema>;

// Retourner les paramètres normalisés ou le code correspondant au premier champ invalide.
export function parsePurchase(body: unknown): PurchaseRequest {
  const result = purchaseSchema.safeParse(body);
  if (!result.success) {
    const field = result.error.issues[0].path[0];
    if (field === "payWith") throw new AppError("invalid_payment_method");
    if (field === "targetId") throw new AppError("target_id_required");
    throw new AppError("invalid_action_code");
  }

  const { actionCode, targetId } = result.data;
  if (ACTIONS[actionCode].requiresTarget && !targetId) {
    throw new AppError("target_id_required");
  }
  return result.data;
}
