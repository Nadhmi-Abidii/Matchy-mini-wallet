import { z } from "zod";
import { AppError } from "../middlewares/error.middleware";

// TypeScript ne connaît pas le contenu envoyé par le client. Zod vérifie
// le JSON à l'exécution, sans convertir une chaîne comme "5000" en nombre.
const amountSchema = z.object({
  amountMillimes: z.number().positive().refine(Number.isSafeInteger),
});

// Retourner uniquement le montant validé. Le client ne choisit ni l'utilisateur
// ni le nombre de points à créditer. Une recharge de 250 reste autorisée.
export function parseAmount(body: unknown): number {
  const result = amountSchema.safeParse(body);
  if (!result.success) throw new AppError("invalid_amount");

  return result.data.amountMillimes;
}
