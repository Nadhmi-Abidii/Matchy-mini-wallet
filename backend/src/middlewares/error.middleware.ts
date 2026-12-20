import type { ErrorRequestHandler } from "express";

// Seuls ces messages peuvent être communiqués au client. Le statut et le code
// restent identiques quelle que soit la route qui rencontre le même problème.
const errors = {
  invalid_amount: { status: 400, message: "Le montant doit être un entier positif sûr en millimes." },
  invalid_conversion_amount: { status: 400, message: "Le montant doit être un multiple de 1 000 millimes." },
  invalid_json: { status: 400, message: "Le corps de la requête contient un JSON invalide." },
  payload_too_large: { status: 413, message: "Le corps de la requête est trop volumineux." },
  unsupported_encoding: { status: 415, message: "L’encodage de la requête n’est pas pris en charge." },
  idempotency_key_required: { status: 400, message: "L’en-tête Idempotency-Key est obligatoire." },
  invalid_action_code: { status: 400, message: "Action absente ou inconnue." },
  invalid_payment_method: { status: 400, message: "Choisissez cash ou points pour le paiement." },
  target_id_required: { status: 400, message: "Un identifiant de cible non vide est requis." },
  idempotency_key_conflict: { status: 409, message: "Cette clé est déjà associée à un autre achat." },
  insufficient_funds: { status: 409, message: "Solde insuffisant en millimes." },
  insufficient_points: { status: 409, message: "Votre solde de points est insuffisant." },
  balance_limit_exceeded: { status: 409, message: "Cette opération dépasserait la limite du solde." },
  wallet_not_found: { status: 404, message: "Portefeuille introuvable." },
  route_not_found: { status: 404, message: "Route introuvable." },
  internal_server_error: { status: 500, message: "Une erreur interne est survenue." },
};

// Le service signale un échec en levant une erreur. Dans une transaction,
// cette exception provoque aussi l'annulation des écritures déjà effectuées.
export class AppError extends Error {
  constructor(public readonly code: keyof typeof errors) {
    super(errors[code].message);
  }
}

// Les refus de solde sont aussi enregistrés pour les nouvelles tentatives
// d'achat. Ils doivent avoir exactement le même format que les autres erreurs.
export function errorResult(code: keyof typeof errors) {
  const { status, message } = errors[code];
  return { statusCode: status, response: { code, message } };
}

// Express reconnaît un middleware d'erreur à ses quatre paramètres.
// Express 5 lui transmet aussi les rejets des fonctions async des contrôleurs.
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  let code: keyof typeof errors = "internal_server_error";
  if (error instanceof AppError) {
    code = error.code;
  } else if (error?.type === "entity.parse.failed") {
    // express.json() peut échouer avant même l'appel du contrôleur.
    code = "invalid_json";
  } else if (error?.type === "entity.too.large") {
    code = "payload_too_large";
  } else if (error?.type === "charset.unsupported" || error?.type === "encoding.unsupported") {
    code = "unsupported_encoding";
  }

  const result = errorResult(code);
  res.status(result.statusCode).json(result.response);
};
