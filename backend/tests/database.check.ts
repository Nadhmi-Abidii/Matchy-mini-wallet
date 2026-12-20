import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { Wallet } from "../src/models/wallet.model";
import { Ledger } from "../src/models/ledger.model";
import { IdempotencyKey } from "../src/models/idempotencyKey.model";
import { initializeWallet, USER_ID } from "../src/services/wallet.service";

// Vérifier le nom réellement choisi par le pilote, même si le fichier .env est erroné.
function assertTestDatabase() {
  assert.equal(mongoose.connection.name, "matchy_wallet_test");
}

// Dans chaque transaction, les deux écritures utilisent la même session.
// Une erreur après le mouvement doit annuler les deux écritures, même si elles ont réussi.
async function creditForTest(walletId: Types.ObjectId, amount: number, cancel: boolean) {
  await mongoose.connection.transaction(async (session) => {
    const wallet = await Wallet.findByIdAndUpdate(
      walletId,
      { $inc: { balanceMillimes: amount } },
      { session, returnDocument: "after" },
    ).orFail();

    const entry = new Ledger({
      walletId,
      type: "RECHARGE",
      amount,
      currency: "millimes",
      balanceAfter: wallet.balanceMillimes,
    });
    await entry.save({ session });

    if (cancel) throw new Error("Annulation volontaire");
  });
}

// Relire hors transaction prouve que le résultat est visible après commit ou rollback.
async function checkStoredData(walletId: Types.ObjectId) {
  const wallet = await Wallet.findById(walletId).orFail();
  assert.equal(wallet.userId, USER_ID);
  assert.equal(wallet.balanceMillimes, 5000);
  assert.equal(wallet.balancePoints, 0);
  const entries = await Ledger.find({ walletId });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].amount, 5000);
  assert.equal(entries[0].balanceAfter, 5000);
}

// Première phase. Si un portefeuille de test existe déjà, ne pas le modifier.
async function prepare() {
  assert.equal(await Wallet.exists({ userId: USER_ID }), null, "Portefeuille de test déjà présent");
  const wallet = await initializeWallet();
  assert.equal(wallet.balanceMillimes, 0);
  assert.equal(wallet.balancePoints, 0);
  const walletId = wallet._id;
  console.log("Identifiant du test :", walletId.toString());

  await creditForTest(walletId, 5000, false);
  await checkStoredData(walletId);
  console.log("A OK : 5000 millimes et un mouvement après commit.");

  await assert.rejects(creditForTest(walletId, 700, true), /Annulation volontaire/);
  await checkStoredData(walletId);
  console.log("B OK : les 700 millimes et le second mouvement sont annulés.");

  const keyData = {
    key: `check-${walletId}`,
    request: { actionCode: "BOOST", payWith: "cash" } as const,
    statusCode: 200,
    response: { test: true },
  };
  await IdempotencyKey.create(keyData);
  await assert.rejects(IdempotencyKey.create(keyData), { code: 11000 });
  assert.equal(await IdempotencyKey.countDocuments({ key: keyData.key }), 1);
  console.log("C OK : MongoDB refuse la clé en double avec E11000.");

  for (let i = 0; i < 3; i++) {
    const sameWallet = await initializeWallet();
    assert.ok(sameWallet._id.equals(walletId));
    assert.equal(sameWallet.balanceMillimes, 5000);
  }
  assert.equal(await Wallet.countDocuments({ userId: USER_ID }), 1);
  console.log("E OK : trois réinitialisations, un portefeuille et 5000 millimes.");
  console.log(`Après redémarrage de MongoDB : npm.cmd run check:db -- verify ${walletId}`);
}

// Seconde phase. Vérifier les données après le redémarrage du conteneur, puis
// retirer uniquement les trois documents du test identifiés par le même ObjectId.
async function verify(walletId: Types.ObjectId) {
  await checkStoredData(walletId);
  const key = `check-${walletId}`;
  const saved = await IdempotencyKey.findOne({ key }).orFail();
  assert.deepEqual(saved.response, { test: true });
  assert.equal(saved.statusCode, 200);
  console.log("D OK : solde, mouvement et réponse conservés après redémarrage.");

  assertTestDatabase();
  await mongoose.connection.transaction(async (session) => {
    await Ledger.deleteOne({ walletId }, { session });
    await IdempotencyKey.deleteOne({ key }, { session });
    await Wallet.deleteOne({ _id: walletId, userId: USER_ID }, { session });
  });
  assert.equal(await Wallet.countDocuments({ _id: walletId }), 0);
  assert.equal(await Ledger.countDocuments({ walletId }), 0);
  assert.equal(await IdempotencyKey.countDocuments({ key }), 0);
  console.log("Nettoyage vérifié dans matchy_wallet_test.");
}

async function main() {
  process.env.NODE_ENV = "test";
  try {
    await connectDatabase();
    assertTestDatabase();
    const [phase, id] = process.argv.slice(2);
    if (phase === "prepare") return await prepare();
    if (phase === "verify" && Types.ObjectId.isValid(id)) {
      return await verify(new Types.ObjectId(id));
    }
    throw new Error("Utiliser prepare ou verify suivi de l'identifiant du test.");
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error) => {
  console.error("Échec du contrôle MongoDB.", error.message);
  process.exitCode = 1;
});
