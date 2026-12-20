import type { Request, Response } from "express";
import { parseKey, parsePurchase } from "../validations/action.validation";
import { purchaseAction } from "../services/action.service";

// Le header identifie l'intention. Le corps décrit l'action à acheter.
// Attendre la fin de la transaction avant d'envoyer une seule réponse HTTP.
export async function purchase(req: Request, res: Response) {
  const key = parseKey(req.get("Idempotency-Key"));
  const purchaseRequest = parsePurchase(req.body);
  const result = await purchaseAction(key, purchaseRequest);
  res.status(result.statusCode).json(result.response);
}
