// Importer l'application configure les routes et charge les variables d'environnement.
import app from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { initializeWallet } from "./services/wallet.service";

// Les variables d'environnement sont des chaînes. Express attend un numéro de port.
const port = Number(process.env.PORT || 4000);

// Attendre le PRIMARY, les index uniques et le portefeuille avant toute requête.
async function startServer() {
  await connectDatabase();
  await initializeWallet();

  const server = app.listen(port, () => {
    console.log(`API Matchy+ disponible sur http://localhost:${port}`);
  });

  // Terminer les requêtes en cours avant de fermer les connexions MongoDB.
  function shutdown() {
    server.close(async () => {
      await disconnectDatabase();
    });
  }

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer().catch(async (error) => {
  // Les messages de connexion sont rédigés dans database.ts. Ne jamais afficher
  // les détails bruts d'une erreur du pilote, qui peuvent contenir des secrets.
  const message = error.constructor === Error ? error.message : "Échec de l'initialisation MongoDB.";
  console.error("Démarrage interrompu.", message);
  await disconnectDatabase();
  process.exitCode = 1;
});
