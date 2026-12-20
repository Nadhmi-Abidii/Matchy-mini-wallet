import { Router } from "express";
import * as walletController from "../controllers/wallet.controller";

const walletRouter = Router();

// Le préfixe /wallet est défini une seule fois, dans app.ts.
walletRouter.get("/", walletController.getWallet);
walletRouter.post("/recharge", walletController.rechargeWallet);
walletRouter.post("/convert", walletController.convertToPoints);
walletRouter.get("/ledger", walletController.getWalletLedger);

export default walletRouter;
