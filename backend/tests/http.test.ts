import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import app from "../src/app";

const api = request(app);

// Ces erreurs précèdent tout accès à MongoDB.
test("route inconnue en JSON et sondes disponibles sans connexion MongoDB", async () => {
  await api.get("/route-inconnue").expect(404, { code: "route_not_found", message: "Route introuvable." });
  await api.get("/health").expect(200, { status: "success", message: "Matchy+ API is running" });
  await api.get("/ready").expect(503, { status: "unavailable" });
});

test("express.json signale le dépassement de taille et les encodages non pris en charge", async () => {
  const path = "/wallet/recharge";
  const large = await api.post(path).send({ data: "a".repeat(102401) }).expect(413);
  assert.deepEqual(large.body, {
    code: "payload_too_large",
    message: "Le corps de la requête est trop volumineux.",
  });

  for (const call of [
    api.post(path).set("Content-Type", "application/json; charset=latin1"),
    api.post(path).type("json").set("Content-Encoding", "unknown"),
  ]) {
    await call.send("{}").expect(415, {
      code: "unsupported_encoding",
      message: "L’encodage de la requête n’est pas pris en charge.",
    });
  }
});
