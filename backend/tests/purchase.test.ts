import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import app from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { IdempotencyKey } from "../src/models/idempotencyKey.model";
import { Ledger } from "../src/models/ledger.model";
import { Wallet } from "../src/models/wallet.model";
import { USER_ID } from "../src/services/wallet.service";

const api = request(app);
const path = "/actions/purchase";
const boost = { actionCode: "BOOST", payWith: "cash" };
const unlock = { actionCode: "UNLOCK", payWith: "cash" };
const connect = { actionCode: "SUPER_CONNECT", payWith: "points", targetId: "user-123" };
const key = "purchase-001";
const testKeys = [key, "purchase-002", "KEY-001", "KEY-002"];
let walletId: Types.ObjectId | undefined;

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
  // Ne jamais récupérer les données d'une autre expérience pour les nettoyer.
  assert.equal(await IdempotencyKey.exists({ key: { $in: testKeys } }), null);
  const wallet = await Wallet.create({ userId: USER_ID });
  walletId = wallet._id;
});

afterEach(async () => {
  if (!walletId) return;
  assertTestDatabase();
  await IdempotencyKey.deleteMany({ key: { $in: testKeys } });
  await Ledger.deleteMany({ walletId });
  await Wallet.deleteOne({ _id: walletId, userId: USER_ID });
  walletId = undefined;
});

after(disconnectDatabase);

// Préparer les soldes directement pour compter les achats indépendamment des recharges.
async function fund(balanceMillimes = 5000, balancePoints = 30) {
  assertTestDatabase();
  await Wallet.findByIdAndUpdate(walletId, { balanceMillimes, balancePoints }).orFail();
}

function buy(body: object = boost, purchaseKey = key) {
  return api.post(path).set("Idempotency-Key", purchaseKey).send(body);
}

// Vérification indépendante de la réponse HTTP, après la fin des transactions.
async function checkState(millimes: number, points: number, purchases: number, keys: number, total = purchases) {
  const wallet = await Wallet.findById(walletId).lean().orFail();
  assert.equal(wallet.balanceMillimes, millimes);
  assert.equal(wallet.balancePoints, points);
  assert.equal(await Ledger.countDocuments({ walletId, type: "PURCHASE" }), purchases);
  assert.equal(await Ledger.countDocuments({ walletId }), total);
  assert.equal(await IdempotencyKey.countDocuments({ key: { $in: testKeys } }), keys);
}

const boostReceipt = { ...boost, amount: 2000, balanceMillimes: 3000, balancePoints: 30 };

// Les prix attendus sont ceux du sujet, indépendants du catalogue testé.
const cases = [
  ["01", boost, 2000, 3000, 30],
  ["02", { ...boost, payWith: "points" }, 20, 5000, 10],
  ["03", unlock, 3000, 2000, 30],
  ["04", { ...unlock, payWith: "points" }, 30, 5000, 0],
  ["05", { ...connect, payWith: "cash" }, 1000, 4000, 30],
  ["06", connect, 10, 5000, 20],
] as const;

for (const [number, body, price, millimes, points] of cases) {
  test(`${number} - ${body.actionCode} en ${body.payWith}`, async () => {
    await fund();
    const { actionCode, payWith } = body;
    const expected = { actionCode, payWith, amount: price, balanceMillimes: millimes, balancePoints: points };
    await buy(body).expect(200, expected);
    await checkState(millimes, points, 1, 1);
    const line = await Ledger.findOne({ walletId }).orFail();
    assert.equal(line.actionCode, actionCode);
    assert.equal(line.currency, payWith === "cash" ? "millimes" : "points");
    assert.equal(line.amount, -price);
    assert.equal(line.balanceAfter, payWith === "cash" ? millimes : points);
  });
}

test("07 - cible normalisée dans la clé et le ledger", async () => {
  await fund();
  const first = await buy({ ...connect, targetId: "  user-123  " }).expect(200);
  assert.equal(first.body.amount, 10);
  await buy(connect).expect(200, first.body);
  const saved = await IdempotencyKey.findOne({ key }).lean().orFail();
  assert.deepEqual(saved.request, connect);
  assert.equal((await Ledger.findOne({ walletId }).orFail()).targetId, "user-123");
  await checkState(5000, 20, 1, 1);
});

test("08 - un solde exact peut atteindre zéro", async () => {
  await fund(2000, 0);
  await buy().expect(200, { ...boostReceipt, balanceMillimes: 0, balancePoints: 0 });
  await checkState(0, 0, 1, 1);
});

for (const [title, payWith, code] of [
  ["09 - millimes insuffisants", "cash", "insufficient_funds"],
  ["10 - points insuffisants", "points", "insufficient_points"],
]) {
  test(title, async () => {
    const body = { ...boost, payWith };
    const refusal = await buy(body).expect(409);
    assert.equal(refusal.body.code, code);
    await checkState(0, 0, 0, 1);
    // Même après un apport de fonds, cette intention garde son refus initial.
    await fund();
    await buy(body).expect(409, refusal.body);
    await checkState(5000, 30, 0, 1);
    const saved = await IdempotencyKey.findOne({ key }).orFail();
    assert.equal(saved.statusCode, 409);
    assert.deepEqual(saved.response, refusal.body);
  });
}

const invalidRequests = [
  ["11 - action inconnue", { ...boost, actionCode: "OTHER" }, "invalid_action_code"],
  ["12 - mode invalide", { ...boost, payWith: "card" }, "invalid_payment_method"],
  ["15 - cible absente", { actionCode: "SUPER_CONNECT", payWith: "cash" }, "target_id_required"],
  ["16 - cible vide", { ...connect, targetId: "  " }, "target_id_required"],
  ["cible numérique", { ...connect, targetId: 45 }, "target_id_required"],
  ["action absente", { payWith: "cash" }, "invalid_action_code"],
  ["paiement absent", { actionCode: "BOOST" }, "invalid_payment_method"],
] as const;

for (const [title, body, code] of invalidRequests) {
  test(title, async () => {
    const response = await buy(body).expect(400);
    assert.equal(response.body.code, code);
    await checkState(0, 0, 0, 0);
  });
}

test("13 - clé absente", async () => {
  const response = await api.post(path).send(boost).expect(400);
  assert.equal(response.body.code, "idempotency_key_required");
  await checkState(0, 0, 0, 0);
});

test("14 - clé vide ou composée uniquement d'espaces", async () => {
  for (const empty of ["", "    "]) {
    const response = await buy(boost, empty).expect(400);
    assert.equal(response.body.code, "idempotency_key_required");
  }
  await checkState(0, 0, 0, 0);
});

test("17 - le client ne fixe ni le prix ni le montant", async () => {
  await fund();
  await buy({ ...boost, amount: -500, price: 1, amountMillimes: 1 }).expect(200, boostReceipt);
  const saved = await IdempotencyKey.findOne({ key }).lean().orFail();
  assert.deepEqual(saved.request, boost);
  await checkState(3000, 30, 1, 1);
});

test("18 - mouvement PURCHASE daté et lié au portefeuille", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  const entry = await Ledger.findOne({ walletId }).lean().orFail();
  assert.ok(entry.createdAt instanceof Date);
  const history = await api.get("/wallet/ledger").expect(200);
  assert.deepEqual(history.body, [{
    id: entry._id.toString(), type: "PURCHASE", amount: -2000, currency: "millimes",
    balanceAfter: 3000, actionCode: "BOOST", createdAt: entry.createdAt.toISOString(),
  }]);
  await checkState(3000, 30, 1, 1);
});

test("19 - lecture des soldes après un achat", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await api.get("/wallet").expect(200, { balanceMillimes: 3000, balancePoints: 30 });
  await checkState(3000, 30, 1, 1);
});

test("20 - aucun prélèvement dans la monnaie non choisie", async () => {
  await fund(5000, 0);
  const refusal = await buy({ ...boost, payWith: "points" }).expect(409);
  assert.equal(refusal.body.code, "insufficient_points");
  await checkState(5000, 0, 0, 1);
});

test("21 - même clé, même achat", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await buy().expect(200, boostReceipt);
  await checkState(3000, 30, 1, 1);
});

test("22 - dix répétitions sans nouveau débit", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  for (let i = 0; i < 10; i++) {
    await buy().expect(200, boostReceipt);
  }
  await checkState(3000, 30, 1, 1);
});

test("23 - même statut et même JSON malgré un ordre de champs différent", async () => {
  await fund();
  const first = await buy().expect(200, boostReceipt);
  const replay = await buy({ payWith: "cash", actionCode: "BOOST" }, "  purchase-001  ");
  assert.equal(replay.status, first.status);
  assert.equal(replay.text, first.text);
  await checkState(3000, 30, 1, 1);
});

test("24 - répétition sans deuxième mouvement", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  const entry = await Ledger.findOne({ walletId }).lean().orFail();
  await buy().expect(200, boostReceipt);
  assert.deepEqual(await Ledger.find({ walletId }).lean(), [entry]);
  await checkState(3000, 30, 1, 1);
});

test("25 - un seul reçu daté, sans remplacement", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  const receipt = await IdempotencyKey.findOne({ key }).lean().orFail();
  assert.ok(receipt.createdAt instanceof Date);
  assert.deepEqual(receipt.request, boost);
  assert.deepEqual(receipt.response, boostReceipt);
  assert.equal(receipt.statusCode, 200);
  await buy().expect(200, boostReceipt);
  assert.deepEqual(await IdempotencyKey.find({ key }).lean(), [receipt]);
  await checkState(3000, 30, 1, 1);
});

for (const [title, initial, other, millimes, points] of [
  ["26 - autre action", boost, unlock, 3000, 30],
  ["27 - autre paiement", boost, { ...boost, payWith: "points" }, 3000, 30],
  ["28 - autre cible", connect, { ...connect, targetId: "user-456" }, 5000, 20],
] as const) {
  test(title, async () => {
    await fund();
    const first = await buy(initial).expect(200);
    const conflict = await buy(other).expect(409);
    assert.equal(conflict.body.code, "idempotency_key_conflict");
    await buy(initial).expect(200, first.body);
    const saved = await IdempotencyKey.findOne({ key }).lean().orFail();
    assert.deepEqual(saved.request, initial);
    assert.deepEqual(saved.response, first.body);
    await checkState(millimes, points, 1, 1);
  });
}

test("29 - deux clés achètent deux fois", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await buy(boost, "purchase-002").expect(200, { ...boostReceipt, balanceMillimes: 1000 });
  await checkState(1000, 30, 2, 2);
});

test("30 - la réponse reste celle du premier achat après recharge", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await api.post("/wallet/recharge").send({ amountMillimes: 10000 }).expect(200);
  await buy().expect(200, boostReceipt);
  await checkState(13000, 30, 1, 1, 2);
});

test("31 - une répétition réussit encore quand le solde est épuisé", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await buy(unlock, "purchase-002").expect(200, { ...unlock, amount: 3000, balanceMillimes: 0, balancePoints: 30 });
  await buy().expect(200, boostReceipt);
  await checkState(0, 30, 2, 2);
});

// Promise.all lance des requêtes indépendantes. Chaque requête a sa propre session.
for (const count of [2, 10]) {
  test(`${count === 2 ? "32" : "33"} - concurrence avec ${count} requêtes et une clé`, async () => {
    await fund(3000, 0);
    const results = await Promise.all(Array.from({ length: count }, () => buy()));
    for (const result of results) {
      assert.equal(result.status, 200);
      assert.deepEqual(result.body, { ...boostReceipt, balanceMillimes: 1000, balancePoints: 0 });
      assert.equal(result.text, results[0].text);
    }
    await checkState(1000, 0, 1, 1);
  });
}

test("34 - concurrence avec deux clés et seulement 3000 millimes", async () => {
  await fund(3000, 0);
  const results = await Promise.all([buy(), buy(boost, "purchase-002")]);
  const [success, refusal] = results.sort((a, b) => a.status - b.status);
  assert.equal(success.status, 200);
  assert.deepEqual(success.body, { ...boostReceipt, balanceMillimes: 1000, balancePoints: 0 });
  assert.equal(refusal.status, 409);
  assert.equal(refusal.body.code, "insufficient_funds");
  // Le refus est lui aussi mémorisé, sans deuxième achat.
  assert.equal(await IdempotencyKey.countDocuments({ key: { $in: testKeys }, statusCode: 409 }), 1);
  await checkState(1000, 0, 1, 2);
});

test("35 - concurrence avec deux actions différentes et la même clé", async () => {
  await fund();
  const results = await Promise.all([buy(), buy(unlock)]);
  const [success, conflict] = results.sort((a, b) => a.status - b.status);
  assert.equal(success.status, 200);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, "idempotency_key_conflict");
  const winner = success.body.actionCode === "BOOST" ? boost : unlock;
  const amount = winner === boost ? 2000 : 3000;
  assert.deepEqual(success.body, { ...winner, amount, balanceMillimes: 5000 - amount, balancePoints: 30 });
  const receipt = await IdempotencyKey.findOne({ key }).lean().orFail();
  assert.deepEqual(receipt.request, winner);
  assert.deepEqual(receipt.response, success.body);
  assert.equal((await Ledger.findOne({ walletId }).orFail()).actionCode, winner.actionCode);
  await checkState(5000 - amount, 30, 1, 1);
});

async function expectRollback() {
  await buy().expect(500, {
    code: "internal_server_error", message: "Une erreur interne est survenue.",
  });
  await checkState(5000, 30, 0, 0);
}

test("36 - rollback si le ledger échoue", async (t) => {
  await fund();
  const failure = t.mock.method(Ledger.prototype, "save", async () => { throw new Error("Panne du ledger"); });
  await expectRollback();
  failure.mock.restore();
  await buy().expect(200, boostReceipt);
  await checkState(3000, 30, 1, 1);
});

test("37 - rollback si la clé échoue après le mouvement", async (t) => {
  await fund();
  t.mock.method(IdempotencyKey.prototype, "save", async () => { throw new Error("Panne des clés"); });
  await expectRollback();
});

test("38 - nouvelle tentative après rollback avec la même clé", async (t) => {
  await fund();
  const failure = t.mock.method(IdempotencyKey.prototype, "save", async () => {
    throw new Error("Panne temporaire");
  });
  await expectRollback();
  failure.mock.restore();
  await buy().expect(200, boostReceipt);
  await checkState(3000, 30, 1, 1);
});

test("Matchy+ - le premier reçu reste à 3000 et le solde final vaut 11000", async () => {
  await checkState(0, 0, 0, 0);
  await api.post("/wallet/recharge").send({ amountMillimes: 5000 })
    .expect(200, { balanceMillimes: 5000, balancePoints: 0 });
  await checkState(5000, 0, 0, 0, 1);
  const first = await buy(boost, "KEY-001").expect(200, { ...boostReceipt, balancePoints: 0 });
  await checkState(3000, 0, 1, 1, 2);
  await buy(boost, "KEY-001").expect(first.status, first.body);
  await checkState(3000, 0, 1, 1, 2);
  await api.post("/wallet/recharge").send({ amountMillimes: 10000 })
    .expect(200, { balanceMillimes: 13000, balancePoints: 0 });
  await checkState(13000, 0, 1, 1, 3);
  const replay = await buy(boost, "KEY-001").expect(first.status, first.body);
  assert.equal(replay.text, first.text);
  await checkState(13000, 0, 1, 1, 3);
  await buy(boost, "KEY-002").expect(200, { ...boostReceipt, balanceMillimes: 11000, balancePoints: 0 });
  await checkState(11000, 0, 2, 2, 4);
});

test("portefeuille absent, aucune clé consommée", async () => {
  assertTestDatabase();
  await Wallet.deleteOne({ _id: walletId, userId: USER_ID });
  const refusal = await buy().expect(404);
  assert.equal(refusal.body.code, "wallet_not_found");
  assert.equal(await Wallet.exists({ userId: USER_ID }), null);
  assert.equal(await IdempotencyKey.countDocuments({ key }), 0);
  assert.equal(await Ledger.countDocuments({ walletId }), 0);
});

// Reproduire de façon déterministe une première lecture sans résultat.
// MongoDB reçoit ensuite la vraie insertion en double et renvoie E11000.
// L'annulation doit effacer le débit et le mouvement de la transaction perdante.
for (const different of [false, true]) {
  test(`E11000 réel sur key, ${different ? "conflit" : "rejeu"} après annulation`, async (t) => {
    await fund();
    await buy().expect(200, boostReceipt);
    const miss = IdempotencyKey.findOne({ _id: null });
    t.mock.method(IdempotencyKey, "findOne", () => miss, { times: 1 });
    const save = t.mock.method(IdempotencyKey.prototype, "save");
    if (different) {
      const response = await buy(unlock).expect(409);
      assert.equal(response.body.code, "idempotency_key_conflict");
    } else {
      await buy().expect(200, boostReceipt);
    }
    assert.equal(save.mock.callCount(), 1);
    assert.deepEqual((await IdempotencyKey.findOne({ key }).orFail()).response, boostReceipt);
    await checkState(3000, 30, 1, 1);
  });
}

test("E11000 sur un autre index ou une autre clé reste une panne technique", async (t) => {
  await fund();
  const lookup = t.mock.method(IdempotencyKey, "findOne");
  for (const duplicate of [
    { keyPattern: { _id: 1 }, keyValue: { _id: walletId } },
    { keyPattern: { key: 1, other: 1 }, keyValue: { key, other: "X" } },
    { keyPattern: { key: 1 }, keyValue: { key: "purchase-002" } },
  ]) {
    lookup.mock.resetCalls();
    const failure = t.mock.method(IdempotencyKey.prototype, "save", async () => {
      throw new mongoose.mongo.MongoServerError({ code: 11000, ...duplicate });
    });
    await expectRollback();
    // Une seule lecture avant le débit. Aucun rejeu après cette collision.
    assert.equal(lookup.mock.callCount(), 1);
    failure.mock.restore();
  }
});

test("rejeu après fermeture puis réouverture de la connexion", async () => {
  await fund();
  await buy().expect(200, boostReceipt);
  await disconnectDatabase();
  await connectDatabase();
  assertTestDatabase();
  await buy().expect(200, boostReceipt);
  await checkState(3000, 30, 1, 1);
});

test("concurrence en points, deux intentions distinctes pour seulement 30 points", async () => {
  await fund();
  const choice = { ...boost, payWith: "points" };
  const results = await Promise.all([buy(choice), buy(choice, "purchase-002")]);
  const [success, refusal] = results.sort((a, b) => a.status - b.status);
  assert.equal(success.status, 200);
  assert.deepEqual(success.body, { ...choice, amount: 20, balanceMillimes: 5000, balancePoints: 10 });
  assert.equal(refusal.status, 409);
  assert.equal(refusal.body.code, "insufficient_points");
  await checkState(5000, 10, 1, 2);
});

test("concurrence sur un même refus, un seul reçu sans débit", async () => {
  const [first, second] = await Promise.all([buy(), buy()]);
  assert.equal(first.status, 409);
  assert.equal(second.status, 409);
  assert.equal(first.body.code, "insufficient_funds");
  assert.equal(first.text, second.text);
  await checkState(0, 0, 0, 1);
});

test("après un refus et une recharge, seule une nouvelle clé permet l'achat", async () => {
  const refusal = await buy().expect(409);
  assert.equal(refusal.body.code, "insufficient_funds");
  await api.post("/wallet/recharge").send({ amountMillimes: 5000 })
    .expect(200, { balanceMillimes: 5000, balancePoints: 0 });
  await buy().expect(409, refusal.body);
  await buy(boost, "purchase-002").expect(200, { ...boostReceipt, balancePoints: 0 });
  await checkState(3000, 0, 1, 2, 2);
});

// Les deux débits peuvent valoir 2000. Le type les départage quel que soit l'ordre d'arrivée.
async function checkBoostMovements(expected: [string, string, number][]) {
  const entries = await Ledger.find({ walletId }).sort({ amount: 1, type: 1 }).lean();
  assert.deepEqual(entries.map(({ type, currency, amount }) => [type, currency, amount]), expected);
  for (const entry of entries) {
    if (entry.type === "PURCHASE") assert.equal(entry.actionCode, "BOOST");
  }
}

function convert2000() {
  return api.post("/wallet/convert").send({ amountMillimes: 2000 });
}

test("A - sur 3000 millimes, un seul débit entre BOOST et conversion", async () => {
  await fund(3000, 0);
  const [purchase, conversion] = await Promise.all([buy(), convert2000()]);
  const boostWon = purchase.status === 200;
  const [success, refusal] = boostWon ? [purchase, conversion] : [conversion, purchase];
  assert.equal(success.status, 200);
  assert.equal(refusal.status, 409);
  assert.equal(refusal.body.code, "insufficient_funds");

  // Même en cas de refus de l'achat, la clé doit rejouer la première réponse.
  await buy().expect(purchase.status, purchase.body);
  if (boostWon) {
    await checkState(1000, 0, 1, 1);
    await checkBoostMovements([["PURCHASE", "millimes", -2000]]);
  } else {
    await checkState(1000, 20, 0, 1, 2);
    await checkBoostMovements([["CONVERSION", "millimes", -2000], ["CONVERSION", "points", 20]]);
  }
});

test("B - recharge de 3000 et BOOST simultanés sur 5000 millimes", async () => {
  await fund(5000, 0);
  await Promise.all([
    api.post("/wallet/recharge").send({ amountMillimes: 3000 }).expect(200),
    buy().expect(200),
  ]);
  await checkState(6000, 0, 1, 1, 2);
  await checkBoostMovements([["PURCHASE", "millimes", -2000], ["RECHARGE", "millimes", 3000]]);
});

test("E - deux BOOST avec KEY-001 et une conversion simultanée", async () => {
  await fund(5000, 0);
  const [first, second] = await Promise.all([
    buy(boost, "KEY-001").expect(200),
    buy(boost, "KEY-001").expect(200),
    convert2000().expect(200),
  ]);
  assert.equal(first.text, second.text);
  const saved = await IdempotencyKey.findOne({ key: "KEY-001" }).orFail();
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(saved.response, first.body);
  await checkState(1000, 20, 1, 1, 3);
  await checkBoostMovements([
    ["CONVERSION", "millimes", -2000],
    ["PURCHASE", "millimes", -2000],
    ["CONVERSION", "points", 20],
  ]);
});

test("depuis zéro, le ledger reconstitue les deux soldes malgré un rejeu et un refus", async () => {
  await api.get("/wallet").expect(200, { balanceMillimes: 0, balancePoints: 0 });
  await api.post("/wallet/recharge").send({ amountMillimes: 10000 }).expect(200);
  await api.post("/wallet/convert").send({ amountMillimes: 4000 }).expect(200);
  const first = await buy().expect(200);
  const withPoints = { ...unlock, payWith: "points" };
  await buy(withPoints, "KEY-001").expect(200);
  await buy().expect(200, first.body);
  const refusal = await buy(withPoints, "KEY-002").expect(409);
  assert.equal(refusal.body.code, "insufficient_points");
  await buy(withPoints, "KEY-002").expect(409, refusal.body);
  await checkState(4000, 10, 2, 3, 5);

  // Le GET présente les lignes les plus récentes en premier. Repartir de zéro.
  const ledger = await api.get("/wallet/ledger").expect(200);
  const totals = { millimes: 0, points: 0 };
  assert.equal(ledger.body.length, 5);
  for (const entry of ledger.body.reverse()) {
    const currency: "millimes" | "points" = entry.currency;
    assert.ok(currency === "millimes" || currency === "points");
    assert.ok(Number.isSafeInteger(entry.amount));
    totals[currency] += entry.amount;
    assert.ok(totals[currency] >= 0);
    assert.equal(entry.balanceAfter, totals[currency]);
  }
  await api.get("/wallet").expect(200, {
    balanceMillimes: totals.millimes,
    balancePoints: totals.points,
  });
});
