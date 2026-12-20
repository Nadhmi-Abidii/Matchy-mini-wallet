import { useState, type FormEvent } from "react";
import { ArrowLeftRight, CirclePlus, Coins, LoaderCircle, Plus } from "lucide-react";
import type { Operation } from "../types/wallet";
import { number } from "../utils/formatters";

interface Props {
  kind: "recharge" | "convert";
  balance?: number;
  disabled: boolean;
  busy: boolean;
  submit: (operation: Operation) => Promise<boolean>;
}

export default function AmountForm({ kind, balance, disabled, busy, submit }: Props) {
  const [input, setInput] = useState("");
  const [attempted, setAttempted] = useState(false);
  const conversion = kind === "convert";
  const amount = Number(input);
  const maximum = Math.floor((balance ?? 0) / 1000) * 1000;
  const Icon = conversion ? ArrowLeftRight : CirclePlus;

  // Garder le texte saisi permet de refuser aussi « 1e3 », « 1.0 » et « 1,5 ».
  function validate() {
    if (!input) return "Veuillez saisir un montant.";
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(amount) || amount <= 0) {
      return "Saisissez un entier positif, sans décimales, jusqu’à 9 007 199 254 740 991.";
    }
    if (conversion && amount % 1000 !== 0) return "Le montant doit être un multiple de 1 000 millimes.";
    if (conversion && balance !== undefined && amount > balance) return "Votre solde en millimes est insuffisant.";
  }

  const error = validate();
  const showError = attempted && !!error;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    if (error || disabled) return;
    if (await submit({ kind, amount })) {
      setInput("");
      setAttempted(false);
    }
  }

  return (
    <form className="panel flex flex-col" onSubmit={handleSubmit} noValidate>
      <div className="mb-5 flex items-center gap-3">
        <span className={`tile ${conversion ? "purple" : "indigo"}`}><Icon size={21} aria-hidden /></span>
        <h2 className="card-title">{conversion ? "Convertir en points" : "Recharger mon portefeuille"}</h2>
        {!conversion && <span className="ml-auto rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Simulée</span>}
      </div>
      <div className="mb-2 flex items-center justify-between text-sm font-medium">
        <label htmlFor={kind}>Montant en millimes</label>
        {conversion && (
          <button type="button" className="-my-1 py-1 text-indigo-700 hover:underline" disabled={disabled || !maximum}
            onClick={() => setInput(String(maximum))}>Maximum</button>
        )}
      </div>
      <div className="relative">
        <input id={kind} inputMode="numeric" autoComplete="off" required disabled={busy}
          placeholder={conversion ? "Exemple 3000" : "Exemple 5000"} value={input}
          onChange={(event) => setInput(event.target.value)}
          aria-invalid={showError} aria-describedby={showError ? kind + "-error" : undefined} className="field amount" />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-slate-500">millimes</span>
      </div>
      {showError && <p role="alert" id={kind + "-error"} className="field-error">{error}</p>}
      {conversion ? (
        <div className="my-4 flex min-h-9 items-center gap-2 text-sm font-medium text-violet-800" aria-live="polite">
          <Coins size={18} className="shrink-0" aria-hidden />
          {error ? "1 000 millimes = 10 points" : `Vous recevrez ${number(amount / 1000 * 10)} points.`}
        </div>
      ) : (
        <div className="my-4 grid min-h-9 grid-cols-4 gap-2">
          {[1000, 5000, 10000, 20000].map((value) => (
            <button type="button" className="quick" key={value} disabled={busy} aria-pressed={amount === value}
              onClick={() => setInput(String(value))}>{number(value)}</button>
          ))}
        </div>
      )}
      <button className={`btn primary mt-auto ${conversion ? "convert" : ""}`} disabled={disabled}>
        {busy ? <LoaderCircle className="animate-spin" size={19} aria-hidden /> :
          conversion ? <ArrowLeftRight size={18} aria-hidden /> : <Plus size={19} aria-hidden />}
        {busy ? "Traitement…" : conversion ? "Convertir" : "Recharger"}
      </button>
    </form>
  );
}
