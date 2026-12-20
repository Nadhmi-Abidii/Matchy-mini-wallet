// Charger .env avant de lire la configuration, même si un test importe app directement.
import "dotenv/config";
import express from "express";
import cors from "cors";
import { isDatabaseReady } from "./config/database";
import { AppError, errorHandler } from "./middlewares/error.middleware";
import walletRouter from "./routes/wallet.routes";
import actionRouter from "./routes/action.routes";

// Express associe chaque requête HTTP à une route. L'écoute du port reste dans server.ts.
const app = express();
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";

// Le navigateur compare l'origine autorisée par CORS à celle de la page.
// Les deux ports différents font du frontend et de l'API deux origines distinctes.
app.use(cors({ origin: frontendUrl }));

// Ce middleware décode les corps JSON dans req.body avant le passage aux routes.
// La validation des champs restera à la charge de chaque route métier.
// Les valeurs JSON valides (même null) passent à Zod. Seul un JSON mal formé
// doit être distingué par le code invalid_json avant la validation du montant.
app.use(express.json({ strict: false }));

app.use("/wallet", walletRouter);
app.use("/actions", actionRouter);

// Cette route vérifie que le serveur répond. Elle ne dépend d'aucune base de données.
// Express fournit la requête (_req, inutilisée ici) et la réponse à envoyer (res).
app.get("/health", (_req, res) => {
  res.json({
    status: "success",
    message: "Matchy+ API is running",
  });
});

// Le serveur HTTP peut rester vivant pendant un redémarrage de MongoDB.
// Signaler alors une indisponibilité temporaire (503) aux clients de /ready.
app.get("/ready", async (_req, res) => {
  if (await isDatabaseReady()) {
    res.json({ status: "ready" });
  } else {
    res.status(503).json({ status: "unavailable" });
  }
});

// Sans cette dernière étape, Express renverrait une page HTML pour une route inconnue.
app.use((_req, _res, next) => next(new AppError("route_not_found")));

app.use(errorHandler);

export default app;
