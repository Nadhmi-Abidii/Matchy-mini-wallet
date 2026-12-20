import { useEffect, useRef, useState } from "react";
import type { Movement, Notice, Operation, PendingPurchase, Wallet } from "../types/wallet";
import { actionName } from "../utils/formatters";
import { remember, restore } from "../services/pendingPurchase";
import {
  checkReadiness, convertToPoints, getLedger, getWallet, purchaseAction, rechargeWallet, Refusal,
} from "../services/walletApi";

interface Snapshot {
  wallet: Wallet;
  ledger: Movement[];
}

// Publier les deux lectures ensemble évite de mélanger un ancien journal et un solde récent.
async function readSnapshot(): Promise<Snapshot | null> {
  try {
    const [wallet, ledger] = await Promise.all([getWallet(), getLedger()]);
    return { wallet, ledger };
  } catch {
    return null;
  }
}

export function useWallet() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<Operation["kind"] | "refresh" | null>("refresh");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<PendingPurchase | null>(null);
  const locked = useRef(true);
  const readinessVersion = useRef(0);

  useEffect(() => {
    let active = true;
    async function start() {
      const [snapshot, available] = await Promise.all([readSnapshot(), checkReadiness()]);
      if (!active) return;
      setPending(restore());
      setData(snapshot);
      setReady(available);
      setBusy(null);
      locked.current = false;
    }
    // En développement, React monte puis nettoie l'effet une première fois.
    // Le nettoyage peut ainsi annuler la lecture avant son départ.
    const initial = window.setTimeout(start, 0);
    // La surveillance du service n'envoie jamais d'opération financière.
    const timer = setInterval(async () => {
      if (locked.current) return;
      const version = ++readinessVersion.current;
      const available = await checkReadiness();
      if (active && version === readinessVersion.current) setReady(available);
    }, 15000);
    return () => {
      active = false;
      window.clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);

  async function refresh() {
    if (locked.current) return;
    locked.current = true;
    // Une ancienne sonde encore en vol ne doit pas remplacer ce résultat.
    readinessVersion.current++;
    setBusy("refresh");
    setReady(null);
    setNotice(null);
    const [snapshot, available] = await Promise.all([readSnapshot(), checkReadiness()]);
    setReady(available);
    setData(snapshot);
    setBusy(null);
    locked.current = false;
  }

  // Le verrou est immédiat, même avant le rendu qui désactive les boutons.
  async function submit(operation: Operation): Promise<boolean> {
    if (locked.current) return false;
    locked.current = true;
    readinessVersion.current++;
    setBusy(operation.kind);
    setNotice(null);
    try {
      let success: string;
      if (operation.kind === "purchase") {
        remember(operation.intent);
        await purchaseAction(operation.intent);
        remember(null);
        setPending(null);
        success = `Votre achat ${actionName(operation.intent.request.actionCode)} a été effectué.`;
      } else if (operation.kind === "recharge") {
        await rechargeWallet(operation.amount);
        success = "Votre portefeuille a été rechargé.";
      } else {
        await convertToPoints(operation.amount);
        success = "Vos millimes ont été convertis avec succès.";
      }

      // Un reçu rejoué peut être ancien. Un échec de lecture ne remet pas le POST en cause.
      const snapshot = await readSnapshot();
      setData(snapshot);
      setNotice(snapshot
        ? { kind: "success", text: success }
        : { kind: "warning", text: success + " Actualisez les données pour voir votre solde." });
      return true;
    } catch (error) {
      if (error instanceof Refusal) {
        if (operation.kind === "purchase") {
          remember(null);
          setPending(null);
        }
        // Un autre onglet a pu dépenser le solde entre l'affichage et la confirmation.
        setData(await readSnapshot());
        setNotice({ kind: "error", text: error.message });
      } else if (operation.kind === "purchase") {
        // Le serveur a peut-être débité le portefeuille avant la perte de la réponse.
        setPending(operation.intent);
        setData(await readSnapshot());
      } else {
        setData(null);
        setNotice({
          kind: "warning",
          text: "Impossible de contacter le serveur. Résultat incertain. Vérifiez l’historique avant de recommencer.",
        });
      }
      return false;
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  return { data, busy, ready, notice, pending, submit, refresh, dismiss: () => setNotice(null) };
}
