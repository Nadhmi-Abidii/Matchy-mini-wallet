import { Schema, model } from "mongoose";
import { ACTION_CODES } from "../config/actions";

const ledgerSchema = new Schema(
  {
    // La référence relie chaque mouvement à l'identifiant MongoDB du portefeuille.
    walletId: { type: Schema.Types.ObjectId, ref: "Wallet", required: true },
    type: { type: String, enum: ["RECHARGE", "CONVERSION", "PURCHASE"], required: true },
    // Un crédit est positif et un débit négatif. Zéro ne représente aucun mouvement.
    amount: {
      type: Number,
      required: true,
      validate: (amount: number) => Number.isSafeInteger(amount) && amount !== 0,
    },
    currency: { type: String, enum: ["millimes", "points"], required: true },
    // Ce solde concerne uniquement la monnaie du mouvement.
    balanceAfter: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    actionCode: { type: String, enum: ACTION_CODES },
    targetId: { type: String, trim: true },
  },
  // Un mouvement garde sa date de création. Aucun mécanisme d'expiration.
  { collection: "ledgers", timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

// Trier les lignes d'un même portefeuille de la plus récente à la plus ancienne.
// L'identifiant départage deux mouvements créés à la même milliseconde.
ledgerSchema.index({ walletId: 1, createdAt: -1, _id: -1 });

export const Ledger = model("Ledger", ledgerSchema);
