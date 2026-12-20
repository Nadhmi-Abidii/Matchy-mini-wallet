import { Schema, model } from "mongoose";
import { ACTION_CODES, ACTIONS, type ActionCode } from "../config/actions";

// La requête normalisée permet de distinguer une nouvelle tentative du même achat
// d'un achat différent envoyé par erreur avec la même clé.
const requestSchema = new Schema(
  {
    actionCode: { type: String, enum: ACTION_CODES, required: true },
    payWith: { type: String, enum: ["cash", "points"], required: true },
    targetId: {
      type: String,
      trim: true,
      required(this: { actionCode: ActionCode }): boolean {
        return ACTIONS[this.actionCode]?.requiresTarget === true;
      },
    },
  },
  { _id: false },
);

const idempotencyKeySchema = new Schema(
  {
    // Deux requêtes concurrentes peuvent lire une clé absente. L'index unique
    // garantit que MongoDB n'acceptera qu'une seule insertion pour cette clé.
    key: { type: String, required: true, unique: true, trim: true },
    request: { type: requestSchema, required: true },
    // Les réponses JSON de succès et d'erreur ont des structures différentes.
    // Conserver le corps et le statut évite de recalculer la réponse au prochain essai.
    response: { type: Schema.Types.Mixed, required: true },
    statusCode: { type: Number, required: true, min: 100, max: 599, validate: Number.isInteger },
  },
  { collection: "idempotencyKeys", timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

export const IdempotencyKey = model("IdempotencyKey", idempotencyKeySchema);
