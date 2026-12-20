import { useState, type FormEvent } from "react";
import type { LucideIcon } from "lucide-react";
import type { ActionCode, Payment, Purchase } from "../types/wallet";
import { actionName, number } from "../utils/formatters";

export interface Offer {
  code: ActionCode;
  description: string;
  icon: LucideIcon;
  color: string;
  cash: number;
  points: number;
}

interface Props {
  offer: Offer;
  payment: Payment;
  balance?: number;
  disabled: boolean;
  onSelect: (purchase: Purchase, price: number) => void;
}

export default function ActionCard({ offer, payment, balance, disabled, onSelect }: Props) {
  const [target, setTarget] = useState("");
  const [attempted, setAttempted] = useState(false);
  const { code, icon: Icon } = offer;
  const name = actionName(code);
  const price = offer[payment];
  const needsTarget = code === "SUPER_CONNECT";

  function validate() {
    if (needsTarget && !target.trim()) {
      return "Veuillez saisir l’identifiant du profil cible.";
    }
    if (balance !== undefined && balance < price) {
      return payment === "cash" ? "Votre solde en millimes est insuffisant." : "Vous ne disposez pas de suffisamment de points.";
    }
  }

  const error = validate();
  const showError = attempted && !!error;

  function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || balance === undefined) return;
    setAttempted(!!error);
    if (error) return;
    onSelect({ actionCode: code, payWith: payment, ...(needsTarget && { targetId: target.trim() }) }, price);
  }

  return (
    <form onSubmit={choose} className="panel flex flex-col items-start" noValidate>
      <div className="flex items-center gap-3">
        <span className={`tile ${offer.color}`}><Icon size={22} aria-hidden /></span>
        <h3 className="font-bold tracking-tight">{name}</h3>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{offer.description}</p>
      {needsTarget && (
        <label className="mt-3 w-full text-sm font-medium">
          Identifiant du profil cible
          <input className="field mt-1.5" value={target} required placeholder="Exemple user-123"
            onChange={(event) => setTarget(event.target.value)}
            aria-invalid={showError && !target.trim()} aria-describedby={showError ? code + "-error" : undefined} />
        </label>
      )}
      <p className="mt-auto pt-4 pb-3 text-sm text-slate-600">
        <strong className="text-xl text-slate-900">{number(price)}</strong> {payment === "cash" ? "millimes" : "points"}
      </p>
      {showError && <p id={code + "-error"} role="alert" className="field-error mb-3">{error}</p>}
      <button className="btn purchase w-full" disabled={disabled}>Acheter {name}</button>
    </form>
  );
}
