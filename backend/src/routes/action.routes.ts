import { Router } from "express";
import { purchase } from "../controllers/action.controller";

const actionRouter = Router();

// Le préfixe /actions est défini dans app.ts.
actionRouter.post("/purchase", purchase);

export default actionRouter;
