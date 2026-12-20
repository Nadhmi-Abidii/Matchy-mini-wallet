import mongoose, { type ClientSession } from "mongoose";
import { AppError } from "../middlewares/error.middleware";
import { Ledger } from "../models/ledger.model";
import { Wallet } from "../models/wallet.model";

export const USER_ID = "user-001";

// Retourne le portefeuille existant ou le crée en une seule opération atomique.
// $setOnInsert ne s'applique qu'au premier démarrage. Aucun solde existant
// ni sa date de dernière modification ne doit changer lors d'un redémarrage.
export async function initializeWallet() {
  const now = new Date();
  return Wallet.findOneAndUpdate(
    { userId: USER_ID },
    {
      $setOnInsert: {
        balanceMillimes: 0,
        balancePoints: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: "after", timestamps: false },
  );
}

// Le taux est fixé côté serveur. Seule la conversion exige des unités entières.
const MILLIMES_PER_UNIT = 1000;
const POINTS_PER_UNIT = 10;

// findOne renvoie le document de l'utilisateur ou null. Une lecture ne doit pas
// recréer un portefeuille manquant. Pendant une transaction, garder sa session.
export async function findWallet(session?: ClientSession) {
  const wallet = await Wallet.findOne({ userId: USER_ID }).session(session ?? null).lean();
  if (!wallet) throw new AppError("wallet_not_found");
  return wallet;
}

// Les réponses de solde et d'achat partagent le même format, sans identifiants internes.
export function balancesOf(wallet: { balanceMillimes: number; balancePoints: number }) {
  return {
    balanceMillimes: wallet.balanceMillimes,
    balancePoints: wallet.balancePoints,
  };
}

export async function getWallet() {
  const wallet = await findWallet();
  return balancesOf(wallet);
}

// Le paiement est simulé. La transaction rend le crédit et son mouvement
// indissociables, même si l'enregistrement du mouvement échoue.
export async function rechargeWallet(amountMillimes: number) {
  return mongoose.connection.transaction(async (session) => {
    // $lte réserve assez de place pour le crédit. $inc ajoute le montant
    // au solde courant sans écraser une éventuelle recharge concurrente.
    const wallet = await Wallet.findOneAndUpdate(
      {
        userId: USER_ID,
        balanceMillimes: { $lte: Number.MAX_SAFE_INTEGER - amountMillimes },
      },
      { $inc: { balanceMillimes: amountMillimes } },
      // Le ledger doit conserver le solde obtenu après l'opération.
      { session, returnDocument: "after" },
    );

    if (!wallet) {
      // Si le portefeuille existe, seul le plafond a empêché le crédit.
      await findWallet(session);
      throw new AppError("balance_limit_exceeded");
    }

    const entry = new Ledger({
      walletId: wallet._id,
      type: "RECHARGE",
      amount: amountMillimes,
      currency: "millimes",
      balanceAfter: wallet.balanceMillimes,
    });
    await entry.save({ session });
    return balancesOf(wallet);
  });
}

// Convertir un montant déjà validé par Zod. Refuser les unités incomplètes
// avant de démarrer la transaction pour ne jamais arrondir des points.
export async function convertToPoints(amountMillimes: number) {
  if (amountMillimes % MILLIMES_PER_UNIT !== 0) {
    throw new AppError("invalid_conversion_amount");
  }
  const pointsToAdd = (amountMillimes / MILLIMES_PER_UNIT) * POINTS_PER_UNIT;

  return mongoose.connection.transaction(async (session) => {
    // $gte empêche de dépenser des millimes déjà utilisés par une autre requête.
    // $lte protège le plafond des points. MongoDB vérifie ces deux conditions
    // au moment de modifier les soldes ensemble, sans risque de solde négatif.
    const wallet = await Wallet.findOneAndUpdate(
      {
        userId: USER_ID,
        balanceMillimes: { $gte: amountMillimes },
        balancePoints: { $lte: Number.MAX_SAFE_INTEGER - pointsToAdd },
      },
      { $inc: { balanceMillimes: -amountMillimes, balancePoints: pointsToAdd } },
      { session, returnDocument: "after" },
    );

    if (!wallet) {
      // Cette lecture sert uniquement à expliquer le refus, jamais à autoriser le débit.
      const current = await findWallet(session);
      if (current.balanceMillimes < amountMillimes) throw new AppError("insufficient_funds");
      throw new AppError("balance_limit_exceeded");
    }

    // Une ligne par monnaie permet de reconstituer chacun des deux soldes.
    // Les deux sauvegardes se suivent dans la même session que la mise à jour.
    const debit = new Ledger({
      walletId: wallet._id,
      type: "CONVERSION",
      amount: -amountMillimes,
      currency: "millimes",
      balanceAfter: wallet.balanceMillimes,
    });
    await debit.save({ session });

    const credit = new Ledger({
      walletId: wallet._id,
      type: "CONVERSION",
      amount: pointsToAdd,
      currency: "points",
      balanceAfter: wallet.balancePoints,
    });
    await credit.save({ session });
    return balancesOf(wallet);
  });
}

// L'index composé commence par walletId. À date égale, _id départage les lignes.
// Garder un identifiant public stable pour React sans exposer le walletId.
export async function getWalletLedger() {
  const wallet = await findWallet();
  const entries = await Ledger.find({ walletId: wallet._id })
    .select("type amount currency balanceAfter createdAt actionCode targetId")
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  return entries.map(({ _id, ...entry }) => ({ id: _id.toString(), ...entry }));
}
