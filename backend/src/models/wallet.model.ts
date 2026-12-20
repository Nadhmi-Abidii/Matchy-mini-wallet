import { Schema, model } from "mongoose";

// L'argent est stocké en millimes entiers. Un entier « sûr » garde sa valeur exacte
// dans un Number JavaScript. Ces règles s'appliquent aussi aux points.
const balanceField = {
  type: Number,
  required: true,
  default: 0,
  min: 0,
  validate: {
    validator: Number.isSafeInteger,
    message: "Le solde doit être un entier représentable exactement.",
  },
};

const walletSchema = new Schema(
  {
    // MongoDB garantit un seul portefeuille par utilisateur grâce à cet index.
    userId: { type: String, required: true, unique: true, trim: true },
    balanceMillimes: balanceField,
    balancePoints: balanceField,
  },
  { collection: "wallets", timestamps: true, versionKey: false },
);

// Les validateurs de schéma ne protègent pas les futures opérations $inc.
// Chaque débit devra aussi vérifier le solde dans le filtre de la mise à jour.
export const Wallet = model("Wallet", walletSchema);
