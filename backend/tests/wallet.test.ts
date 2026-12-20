import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import app from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { Wallet } from "../src/models/wallet.model";
import { Ledger } from "../src/models/ledger.model";
import { USER_ID } from "../src/services/wallet.service";

const api = request(app);
let walletId: Types.ObjectId | undefined;

// Vérifier le nom réellement utilisé par Mongoose avant chaque écriture de test
// ou nettoyage. La configuration vérifie aussi l'adresse avant la connexion.
function assertTestDatabase() {
  assert.equal(mongoose.connection.name, "matchy_wallet_test");
}

before(async () => {
  process.env.NODE_ENV = "test";
  await connectDatabase();
  assertTestDatabase();
});

beforeEach(async () => {
  assertTestDatabase();
  // L'index unique fait échouer la création si une autre expérience est en cours.
  // On ne récupère jamais l'identifiant d'un portefeuille préexistant.
  const wallet = await Wallet.create({ userId: USER_ID });
  walletId = wallet._id;
});

afterEach(async () => {
  if (!walletId) return;
  assertTestDatabase();
  await Ledger.deleteMany({ walletId });
  await Wallet.deleteOne({ _id: walletId, userId: USER_ID });
  walletId = undefined;
});

after(disconnectDatabase);

function recharge(amountMillimes: number) {
  return api.post("/wallet/recharge").send({ amountMillimes });
}

function convert(amountMillimes: number) {
  return api.post("/wallet/convert").send({ amountMillimes });
}

// Relire les documents hors de la transaction permet de détecter une écriture partielle.
async function readState() {
  const wallet = await Wallet.findById(walletId).lean().orFail();
  const entries = await Ledger.find({ walletId }).sort({ _id: 1 }).lean();
  return { wallet, entries };
}

test("01 - GET /wallet ne renvoie que les deux soldes à zéro", async () => {
  await api.get("/wallet").expect(200, { balanceMillimes: 0, balancePoints: 0 });
});

test("02 - historique vide", async () => {
  await api.get("/wallet/ledger").expect(200, []);
});

test("03 - recharge de 5000 et mouvement enregistré dans MongoDB", async () => {
  await recharge(5000).expect(200, { balanceMillimes: 5000, balancePoints: 0 });
  const { wallet, entries } = await readState();
  assert.equal(wallet.balanceMillimes, 5000);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].type, "RECHARGE");
  assert.equal(entries[0].amount, 5000);
  assert.equal(entries[0].balanceAfter, 5000);
});

test("04 - une recharge supplémentaire de 250 est autorisée", async () => {
  await recharge(5000).expect(200);
  await recharge(250).expect(200, { balanceMillimes: 5250, balancePoints: 0 });
});

const invalidBodies = [
  ["05 - négatif", { amountMillimes: -1 }],
  ["06 - zéro", { amountMillimes: 0 }],
  ["07 - décimal", { amountMillimes: 1.5 }],
  ["08 - chaîne", { amountMillimes: "5000" }],
  ["09 - absent", {}],
  ["entier hors plage", { amountMillimes: Number.MAX_SAFE_INTEGER + 1 }],
  ["valeur booléenne", { amountMillimes: true }],
  ["valeur nulle", { amountMillimes: null }],
] as const;

for (const [label, body] of invalidBodies) {
  test(`${label} — refus sur les deux POST`, async () => {
    for (const path of ["/wallet/recharge", "/wallet/convert"]) {
      const response = await api.post(path).send(body).expect(400);
      assert.equal(response.body.code, "invalid_amount");
    }
    await api.get("/wallet").expect(200, { balanceMillimes: 0, balancePoints: 0 });
    await api.get("/wallet/ledger").expect(200, []);
  });
}

test("10 - conversion de 2000 sur 5000", async () => {
  await recharge(5000).expect(200);
  await convert(2000).expect(200, { balanceMillimes: 3000, balancePoints: 20 });
});

test("11 - conversion de 1500 refusée", async () => {
  await recharge(5000).expect(200);
  const response = await convert(1500).expect(400);
  assert.equal(response.body.code, "invalid_conversion_amount");
});

test("12 - solde insuffisant", async () => {
  await convert(1000).expect(409, {
    code: "insufficient_funds",
    message: "Solde insuffisant en millimes.",
  });
});

test("13 - une seule ligne publique pour une recharge", async () => {
  await recharge(250).expect(200);
  const { body } = await api.get("/wallet/ledger").expect(200);
  assert.equal(body.length, 1);
  assert.match(body[0].id, /^[a-f0-9]{24}$/);
  assert.equal(new Date(body[0].createdAt).toISOString(), body[0].createdAt);
  assert.deepEqual(body[0], {
    id: body[0].id, createdAt: body[0].createdAt, type: "RECHARGE",
    amount: 250, currency: "millimes", balanceAfter: 250,
  });
});

test("14 - une conversion crée exactement deux lignes pour ce portefeuille", async () => {
  await recharge(5000).expect(200);
  await convert(2000).expect(200);
  assert.equal(await Ledger.countDocuments({ walletId, type: "CONVERSION" }), 2);
  assert.equal(await Ledger.countDocuments({ walletId }), 3);
});

test("15 - signes, monnaies et soldes après conversion", async () => {
  await recharge(5000).expect(200);
  await convert(2000).expect(200);
  const { body } = await api.get("/wallet/ledger").expect(200);
  assert.equal(body[0].type, "CONVERSION");
  assert.equal(body[1].type, "CONVERSION");
  assert.deepEqual([body[0].currency, body[0].amount, body[0].balanceAfter], ["points", 20, 20]);
  assert.deepEqual([body[1].currency, body[1].amount, body[1].balanceAfter], ["millimes", -2000, 3000]);
});

test("16 - date décroissante puis identifiant décroissant à date égale", async () => {
  await recharge(1000).expect(200);
  await convert(1000).expect(200);
  const { entries } = await readState();
  // Donner volontairement à la première ligne la date la plus récente.
  // Les deux autres ont la même date pour tester le second critère de tri.
  await Ledger.collection.updateMany({ walletId }, { $set: { createdAt: new Date(0) } });
  await Ledger.collection.updateOne({ _id: entries[0]._id }, { $set: { createdAt: new Date(1) } });
  const { body } = await api.get("/wallet/ledger").expect(200);
  assert.deepEqual(body.map((line: { id: string }) => line.id),
    [entries[0], entries[2], entries[1]].map(entry => entry._id.toString()));
});

test("17 - échec du second mouvement, annulation des deux soldes et du premier mouvement", async (t) => {
  await recharge(5000).expect(200);
  const beforeFailure = await readState();
  // Seul le deuxième save échoue. Le premier appelle la vraie méthode MongoDB.
  // Le lanceur de tests rétablit automatiquement la méthode à la fin de ce test.
  const save = t.mock.method(Ledger.prototype, "save");
  save.mock.mockImplementationOnce(async () => {
    throw new Error("Panne de test sur le crédit des points");
  }, 1);

  await convert(2000).expect(500, {
    code: "internal_server_error", message: "Une erreur interne est survenue.",
  });
  assert.equal(save.mock.callCount(), 2);
  assert.deepEqual(await readState(), beforeFailure);
});

test("18 - sur 3000, une seule des deux conversions concurrentes de 2000 passe", async () => {
  await recharge(3000).expect(200);
  // Deux requêtes HTTP concurrentes et donc deux sessions indépendantes.
  const results = await Promise.all([convert(2000), convert(2000)]);
  const [success, failure] = results.sort((a, b) => a.status - b.status);
  assert.equal(success.status, 200);
  assert.equal(failure.status, 409);
  assert.equal(failure.body.code, "insufficient_funds");
  await api.get("/wallet").expect(200, { balanceMillimes: 1000, balancePoints: 20 });
  assert.equal(await Ledger.countDocuments({ walletId, type: "CONVERSION" }), 2);
});

test("19 - plafond des millimes et des points, limite exacte acceptée", async () => {
  const max = Number.MAX_SAFE_INTEGER;
  await recharge(max).expect(200, { balanceMillimes: max, balancePoints: 0 });
  const atLimit = await readState();
  const cashError = await recharge(1).expect(409);
  assert.equal(cashError.body.code, "balance_limit_exceeded");
  assert.deepEqual(await readState(), atLimit);

  // Préparer un cas limite irréaliste par des recharges normales, en base de test seulement.
  await Wallet.updateOne({ _id: walletId }, { $set: { balancePoints: max - 10 } });
  await convert(1000).expect(200, { balanceMillimes: max - 1000, balancePoints: max });
  const pointsAtLimit = await readState();
  const pointsError = await convert(1000).expect(409);
  assert.equal(pointsError.body.code, "balance_limit_exceeded");
  assert.deepEqual(await readState(), pointsAtLimit);
});

test("20 - un refus laisse tous les documents intacts", async () => {
  await recharge(1000).expect(200);
  const previous = await readState();
  await convert(2000).expect(409);
  assert.deepEqual(await readState(), previous);
});

test("JSON mal formé, erreur claire sans détail interne", async () => {
  const response = await api.post("/wallet/recharge").type("json").send('{"amountMillimes":').expect(400);
  assert.equal(response.body.code, "invalid_json");
  assert.deepEqual(Object.keys(response.body).sort(), ["code", "message"]);
});

test("portefeuille manquant, les quatre routes renvoient 404 sans le recréer", async () => {
  assertTestDatabase();
  await Wallet.deleteOne({ _id: walletId });
  for (const call of [api.get("/wallet"), api.get("/wallet/ledger"), recharge(250), convert(1000)]) {
    const response = await call.expect(404);
    assert.equal(response.body.code, "wallet_not_found");
  }
  assert.equal(await Wallet.exists({ userId: USER_ID }), null);
});

test("échec du ledger pendant une recharge, crédit annulé", async (t) => {
  const previous = await readState();
  t.mock.method(Ledger.prototype, "save", async () => { throw new Error("Panne de test"); });
  const response = await recharge(250).expect(500);
  assert.equal(response.body.code, "internal_server_error");
  assert.deepEqual(await readState(), previous);
});

test("scénario complet - 4000 millimes, 80 points et six mouvements", async () => {
  await api.get("/wallet").expect(200, { balanceMillimes: 0, balancePoints: 0 });
  await recharge(10000).expect(200, { balanceMillimes: 10000, balancePoints: 0 });
  await convert(3000).expect(200, { balanceMillimes: 7000, balancePoints: 30 });
  await recharge(2000).expect(200, { balanceMillimes: 9000, balancePoints: 30 });
  await convert(5000).expect(200, { balanceMillimes: 4000, balancePoints: 80 });
  const previous = await readState();
  const refusal = await convert(6000).expect(409);
  assert.equal(refusal.body.code, "insufficient_funds");
  await api.get("/wallet").expect(200, { balanceMillimes: 4000, balancePoints: 80 });
  const { body } = await api.get("/wallet/ledger").expect(200);
  assert.equal(body.length, 6);
  assert.equal(previous.entries.length, 6);
  assert.deepEqual(await readState(), previous);
});

test("C - deux recharges simultanées sont créditées intégralement", async () => {
  await Promise.all([recharge(5000).expect(200), recharge(3000).expect(200)]);

  const { wallet, entries } = await readState();
  assert.equal(wallet.balanceMillimes, 8000);
  assert.equal(wallet.balancePoints, 0);
  assert.deepEqual(entries.map((entry) => entry.amount).sort((a, b) => a - b), [3000, 5000]);
  for (const entry of entries) {
    assert.equal(entry.type, "RECHARGE");
    assert.equal(entry.currency, "millimes");
    assert.ok(entry.balanceAfter === entry.amount || entry.balanceAfter === 8000);
  }
  assert.equal(entries.filter((entry) => entry.balanceAfter === 8000).length, 1);
});

test("D - deux conversions simultanées produisent deux débits et deux crédits", async () => {
  assertTestDatabase();
  await Wallet.findByIdAndUpdate(walletId, { balanceMillimes: 10000 }).orFail();
  await Promise.all([convert(3000).expect(200), convert(2000).expect(200)]);

  const { wallet, entries } = await readState();
  assert.equal(wallet.balanceMillimes, 5000);
  assert.equal(wallet.balancePoints, 50);
  assert.equal(entries.length, 4);
  assert.ok(entries.every((entry) => entry.type === "CONVERSION"));
  const cash = entries.filter((entry) => entry.currency === "millimes");
  const points = entries.filter((entry) => entry.currency === "points");
  assert.deepEqual(cash.map((entry) => entry.amount).sort((a, b) => a - b), [-3000, -2000]);
  assert.deepEqual(points.map((entry) => entry.amount).sort((a, b) => a - b), [20, 30]);
});
