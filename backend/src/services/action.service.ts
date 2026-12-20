import mongoose, { type ClientSession } from "mongoose";
import { ACTIONS } from "../config/actions";
import { AppError, errorResult } from "../middlewares/error.middleware";
import { IdempotencyKey } from "../models/idempotencyKey.model";
import { Ledger } from "../models/ledger.model";
import { Wallet } from "../models/wallet.model";
import type { PurchaseRequest } from "../validations/action.validation";
import { balancesOf, findWallet, USER_ID } from "./wallet.service";

// Comparer les champs utiles, indépendamment de leur ordre dans le JSON.
// Le reçu décrit le moment de l'achat, même si le solde a changé depuis.
function replayPurchase(saved: InstanceType<typeof IdempotencyKey>, request: PurchaseRequest) {
  const original = saved.request;
  if (
    original.actionCode !== request.actionCode ||
    original.payWith !== request.payWith ||
    original.targetId !== request.targetId
  ) {
    throw new AppError("idempotency_key_conflict");
  }

  return { statusCode: saved.statusCode, response: saved.response };
}

// Cette fonction ne s'exécute que pour une clé encore inconnue dans la transaction.
async function debitAndRecord(request: PurchaseRequest, session: ClientSession) {
  const { actionCode, payWith, targetId } = request;
  const price = ACTIONS[actionCode][payWith];
  const cash = payWith === "cash";
  const balanceField = cash ? "balanceMillimes" : "balancePoints";

  // La même colonne de solde sert au contrôle et au débit. MongoDB applique
  // $inc uniquement si $gte est encore vrai au moment de la modification.
  const wallet = await Wallet.findOneAndUpdate(
    { userId: USER_ID, [balanceField]: { $gte: price } },
    { $inc: { [balanceField]: -price } },
    { session, returnDocument: "after" },
  );

  if (!wallet) {
    // Un portefeuille absent lève une erreur 404. Si le portefeuille existe,
    // garder le refus de solde avec sa clé, sans débit ni ligne d'historique.
    await findWallet(session);
    return errorResult(cash ? "insufficient_funds" : "insufficient_points");
  }

  const movement = new Ledger({
    walletId: wallet._id,
    type: "PURCHASE",
    amount: -price,
    currency: cash ? "millimes" : "points",
    balanceAfter: wallet[balanceField],
    actionCode,
    targetId,
  });
  await movement.save({ session });

  return {
    statusCode: 200,
    response: { actionCode, payWith, amount: price, ...balancesOf(wallet) },
  };
}

// Les conflits d'écriture transitoires peuvent faire rejouer le callback par le pilote.
// Toujours relire la clé au début de chaque tentative, avant de consulter le solde.
export async function purchaseAction(key: string, request: PurchaseRequest) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const saved = await IdempotencyKey.findOne({ key }).session(session);
      if (saved) return replayPurchase(saved, request);

      // Même session, écritures séquentielles. Un échec de sauvegarde annule
      // le débit et le mouvement, et libère la clé pour une nouvelle tentative.
      const result = await debitAndRecord(request, session);
      const receipt = new IdempotencyKey({ key, request, ...result });
      await receipt.save({ session });
      return result;
    });
  } catch (error) {
    // Seul un doublon de CETTE clé peut signaler un achat concurrent validé.
    // Un index composé contenant key ne serait pas l'index unique { key: 1 }.
    if (
      !(error instanceof mongoose.mongo.MongoServerError) ||
      error.code !== 11000 ||
      error.keyPattern?.key !== 1 ||
      Object.keys(error.keyPattern).length !== 1 ||
      error.keyValue?.key !== key
    ) {
      throw error;
    }

    // La transaction perdante est déjà annulée. Relire hors de sa session
    // pour voir le résultat validé par l'autre requête, puis vérifier le corps.
    const saved = await IdempotencyKey.findOne({ key });
    if (!saved) throw error;
    return replayPurchase(saved, request);
  }
}
