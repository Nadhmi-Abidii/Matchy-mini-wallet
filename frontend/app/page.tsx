"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import Header from "../components/Header";
import WalletSummary from "../components/WalletSummary";
import AmountForm from "../components/AmountForm";
import PurchaseSection from "../components/PurchaseSection";
import TransactionHistory from "../components/TransactionHistory";
import Notification from "../components/Notification";
import { useWallet } from "../hooks/useWallet";
import { actionName } from "../utils/formatters";

export default function Home() {
  const { data, ready, busy, pending, notice, refresh, submit, dismiss } = useWallet();
  const disabled = !!busy || !data || !ready;
  const loading = !data && busy === "refresh";
  const retry = useRef<HTMLButtonElement>(null);

  // Sur mobile, l'achat a lieu bien plus bas que le message de récupération.
  useEffect(() => {
    if (pending && !busy) retry.current?.focus();
  }, [pending, busy]);

  return (
    <>
      <Header ready={ready} />
      <main className="shell pt-7 pb-16 sm:pt-9">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="contents sm:block">
            <h1 className="text-[1.55rem] font-bold tracking-tight sm:text-[2rem]">Mon portefeuille</h1>
            <p className="order-last text-sm text-slate-600 sm:mt-1 sm:text-base">
              Gérez votre solde, convertissez vos millimes et profitez de vos avantages.
            </p>
          </div>
          <button className="btn secondary" onClick={refresh} disabled={!!busy} aria-label="Actualiser">
            <RefreshCw size={17} className={busy === "refresh" ? "animate-spin" : ""} aria-hidden />
            <span className="hidden sm:inline">Actualiser</span>
          </button>
        </div>

        {!loading && !data && (
          <div role="alert" className="banner">
            {notice?.kind === "warning" ? notice.text : "Impossible de charger votre portefeuille. Vérifiez votre connexion."}
            <button className="underline" onClick={refresh} disabled={!!busy}>Actualiser les données</button>
          </div>
        )}
        {pending && (
          <div role="alert" className="banner">
            <span>Résultat incertain pour {actionName(pending.request.actionCode)} en {pending.request.payWith === "cash" ? "millimes" : "points"}
              {pending.request.targetId && ` (profil ${pending.request.targetId})`}. La même référence sera utilisée.</span>
            <button ref={retry} className="underline" disabled={!!busy} onClick={() => submit({ kind: "purchase", intent: pending })}>
              {busy === "purchase" ? "Vérification…" : "Réessayer le même achat"}
            </button>
          </div>
        )}
        <WalletSummary wallet={data?.wallet} loading={loading} />
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <AmountForm kind="recharge" disabled={disabled} busy={busy === "recharge"} submit={submit} />
          <AmountForm kind="convert" balance={data?.wallet.balanceMillimes} disabled={disabled} busy={busy === "convert"} submit={submit} />
        </div>
        <PurchaseSection wallet={data?.wallet} disabled={disabled || !!pending} busy={busy === "purchase"} submit={submit} />
        <TransactionHistory ledger={data?.ledger} loading={loading} />
      </main>
      <Notification notice={notice} dismiss={dismiss} />
    </>
  );
}
