import "dotenv/config";
import mongoose from "mongoose";
import { Wallet } from "../models/wallet.model";
import { Ledger } from "../models/ledger.model";
import { IdempotencyKey } from "../models/idempotencyKey.model";

// Une connexion ouverte ne suffit pas pendant une élection. Demander directement
// au serveur s'il est le membre PRIMARY du Replica Set attendu.
export async function isDatabaseReady(): Promise<boolean> {
  const { db, readyState } = mongoose.connection;
  if (!db || readyState !== 1) return false;

  try {
    const hello = await db.admin().command({ hello: 1 }, { timeoutMS: 2000 });
    return hello.setName === "rs0" && hello.isWritablePrimary === true;
  } catch {
    return false;
  }
}

// Les tests choisissent explicitement leur URI. En cas d'oubli, ne jamais
// se rabattre sur la base de développement ni sur le MongoDB personnel.
export async function connectDatabase() {
  const testing = process.env.NODE_ENV === "test";
  const variable = testing ? "MONGODB_TEST_URI" : "MONGODB_URI";
  const uri = process.env[variable]?.trim();
  if (!uri) throw new Error(`Variable ${variable} absente du fichier .env.`);

  if (testing) {
    const url = URL.parse(uri);
    if (!url) throw new Error("Format de MONGODB_TEST_URI incorrect.");
    const local = url.host === "127.0.0.1:27018" || url.host === "mongodb:27017";
    if (!local || url.pathname !== "/matchy_wallet_test") {
      throw new Error("Connexion de test refusée. Vérifiez MONGODB_TEST_URI.");
    }
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  } catch {
    // Les erreurs du pilote peuvent contenir l'URI et des identifiants.
    throw new Error(`Connexion impossible. Vérifiez ${variable} et docker compose ps.`);
  }

  if (!(await isDatabaseReady())) {
    throw new Error("Le Replica Set rs0 ne dispose pas de PRIMARY accessible.");
  }

  // init() attend la création des collections et des index, y compris les deux
  // contraintes uniques. Une erreur à ce stade empêche le démarrage HTTP.
  try {
    await Promise.all([Wallet.init(), Ledger.init(), IdempotencyKey.init()]);
  } catch {
    throw new Error("Impossible de préparer les collections et les index MongoDB.");
  }
  console.log(`MongoDB connecté à ${mongoose.connection.name} (rs0 PRIMARY), index prêts.`);
}

// Fermer les connexions du pilote à la fin d'un test ou lors de l'arrêt HTTP.
export async function disconnectDatabase() {
  await mongoose.disconnect();
}
