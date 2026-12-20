import type { Request, Response } from "express";
import * as walletService from "../services/wallet.service";
import { parseAmount } from "../validations/wallet.validation";

// async permet d'attendre MongoDB sans bloquer les autres requêtes.
// res.json() envoie la valeur obtenue au format JSON avec le statut 200.
export async function getWallet(_req: Request, res: Response) {
  const balances = await walletService.getWallet();
  res.json(balances);
}

// req.body provient du middleware express.json(). Ne transmettre au service
// que le montant validé et attendre le commit avant d'annoncer le succès.
export async function rechargeWallet(req: Request, res: Response) {
  const amount = parseAmount(req.body);
  const balances = await walletService.rechargeWallet(amount);
  res.json(balances);
}

// Le taux et les règles de conversion sont appliqués par le serveur.
export async function convertToPoints(req: Request, res: Response) {
  const amount = parseAmount(req.body);
  const balances = await walletService.convertToPoints(amount);
  res.json(balances);
}

// Le service renvoie un tableau, même lorsque le portefeuille n'a aucun mouvement.
export async function getWalletLedger(_req: Request, res: Response) {
  const entries = await walletService.getWalletLedger();
  res.json(entries);
}
