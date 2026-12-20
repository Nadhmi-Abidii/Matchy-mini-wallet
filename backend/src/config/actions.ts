// Catalogue du serveur. Le client choisit une action et une monnaie, jamais un prix.
// Les deux montants sont des entiers positifs dans leur unité respective.
export const ACTIONS = {
  BOOST: { cash: 2000, points: 20, requiresTarget: false },
  UNLOCK: { cash: 3000, points: 30, requiresTarget: false },
  SUPER_CONNECT: { cash: 1000, points: 10, requiresTarget: true },
} as const;

// Déduire les codes du catalogue pour garder Zod et Mongoose synchronisés.
export type ActionCode = keyof typeof ACTIONS;
export const ACTION_CODES = Object.keys(ACTIONS) as ActionCode[];
