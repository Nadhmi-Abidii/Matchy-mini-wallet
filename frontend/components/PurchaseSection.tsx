import { useEffect, useRef, useState } from "react";
import { Banknote, Coins, LoaderCircle, LockOpen, Rocket, UserRoundPlus } from "lucide-react";
import type { Operation, Payment, Purchase, Wallet } from "../types/wallet";
import { actionName, number } from "../utils/formatters";
import ActionCard, { type Offer } from "./ActionCard";

// Ces prix servent à l'affichage. Le serveur recalcule le prix à partir de l'action.
const offers: Offer[] = [
  { code: "BOOST", icon: Rocket, color: "orange", cash: 2000, points: 20, description: "Augmentez la visibilité de votre profil." },
  { code: "UNLOCK", icon: LockOpen, color: "purple", cash: 3000, points: 30, description: "Débloquez une fonctionnalité supplémentaire." },
  { code: "SUPER_CONNECT", icon: UserRoundPlus, color: "teal", cash: 1000, points: 10, description: "Connectez-vous avec un profil spécifique." },
];

interface Props {
  wallet?: Wallet;
  disabled: boolean;
  busy: boolean;
  submit: (operation: Operation) => Promise<boolean>;
}

export default function PurchaseSection({ wallet, disabled, busy, submit }: Props) {
  const [payment, setPayment] = useState<Payment>("cash");
  const [selection, setSelection] = useState<{ request: Purchase; price: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const balance = payment === "cash" ? wallet?.balanceMillimes : wallet?.balancePoints;
  const unit = payment === "cash" ? "millimes" : "points";

  function open(request: Purchase, price: number) {
    setSelection({ request, price });
    // Le dialogue natif isole le clavier et restitue le focus à la fermeture.
    dialog.current?.showModal();
  }

  useEffect(() => {
    // Attendre le rendu qui réactive les boutons pour que le dialogue
    // puisse rendre le focus au bouton d'achat, même après un refus.
    if (!busy && dialog.current?.open) dialog.current.close();
  }, [busy]);

  function confirm() {
    if (!selection || disabled) return;
    // La clé naît uniquement au clic de confirmation. Un rejeu réutilise cette intention.
    const intent = { key: crypto.randomUUID(), request: selection.request };
    void submit({ kind: "purchase", intent });
  }

  return (
    <section className="mt-9" aria-labelledby="advantages">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="advantages" className="section-title">Profitez de vos avantages</h2>
        <div className="switch" role="group" aria-label="Monnaie de paiement">
          <button aria-pressed={payment === "cash"} onClick={() => setPayment("cash")}><Banknote size={18} aria-hidden />Millimes</button>
          <button aria-pressed={payment === "points"} onClick={() => setPayment("points")}><Coins size={17} aria-hidden />Points</button>
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {offers.map((offer) => (
          <ActionCard key={offer.code} offer={offer} balance={balance}
            payment={payment} disabled={disabled} onSelect={open} />
        ))}
      </div>
      <dialog ref={dialog} aria-labelledby="confirm-title" onCancel={(event) => { if (busy) event.preventDefault(); }}>
        <h2 className="section-title" id="confirm-title">Confirmer votre achat</h2>
        {selection && balance !== undefined && (
          <dl className="my-6 grid grid-cols-[auto_1fr] gap-3 text-sm">
            <dt>Action</dt><dd>{actionName(selection.request.actionCode)}</dd>
            {selection.request.targetId && <>
              <dt>Profil cible</dt>
              <dd className="max-h-28 overflow-y-auto">{selection.request.targetId}</dd>
            </>}
            <dt>Prix</dt><dd>{number(selection.price)} {unit}</dd>
            <dt>Solde actuel</dt><dd>{number(balance)} {unit}</dd>
            <dt>Solde après achat</dt><dd className="text-indigo-700">{number(balance - selection.price)} {unit}</dd>
          </dl>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn secondary" onClick={() => dialog.current?.close()} disabled={busy}>Annuler</button>
          <button className="btn primary" onClick={confirm} disabled={disabled}>
            {busy && <LoaderCircle size={18} aria-hidden className="animate-spin" />}
            {busy ? "Achat en cours…" : "Confirmer l’achat"}
          </button>
        </div>
      </dialog>
    </section>
  );
}
