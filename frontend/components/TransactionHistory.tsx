import { useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, History, ReceiptText, ShoppingBag } from "lucide-react";
import type { Movement } from "../types/wallet";
import { actionName, dateTime, number } from "../utils/formatters";

const types = {
  RECHARGE: { name: "Recharge du portefeuille", icon: ArrowDownLeft, color: "teal" },
  CONVERSION: { name: "Conversion en points", icon: ArrowLeftRight, color: "purple" },
  PURCHASE: { name: "Achat", icon: ShoppingBag, color: "indigo" },
};

export default function TransactionHistory({ ledger, loading }: { ledger?: Movement[]; loading: boolean }) {
  const [filter, setFilter] = useState("");
  // L'API fournit déjà le tri décroissant. Chaque ligne de conversion garde son propre id.
  const rows = ledger?.filter((entry) => !filter || entry.type === filter);
  return (
    <section className="mt-9" aria-labelledby="history">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title" id="history">Historique des transactions</h2>
        <select className="btn secondary text-sm" aria-label="Filtrer les opérations" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Toutes les opérations</option>
          <option value="RECHARGE">Recharges</option>
          <option value="CONVERSION">Conversions</option>
          <option value="PURCHASE">Achats</option>
        </select>
      </div>
      <div className="panel history" aria-busy={loading}>
        {loading ? <div className="skeleton m-6 h-24" /> : !rows?.length ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-slate-600">
            {rows ? <ReceiptText size={32} aria-hidden /> : <History size={32} aria-hidden />}
            {!rows ? "Historique indisponible." : filter ? "Aucune opération pour ce filtre." : "Aucune transaction pour le moment."}
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Transactions de la plus récente à la plus ancienne</caption>
            <thead><tr>
              <th>Type d’opération</th><th>Date et heure</th><th>Montant</th><th>Solde après opération</th>
            </tr></thead>
            <tbody>
              {rows.map((entry) => {
                const { name, icon: Icon, color } = types[entry.type];
                const positive = entry.amount > 0;
                return (
                  <tr key={entry.id}>
                    <td>
                      <div className="flex items-center gap-2 font-semibold sm:gap-3">
                        <span className={`tile ${color}`}><Icon size={18} aria-hidden /></span>
                        {entry.actionCode ? `Achat ${actionName(entry.actionCode)}` : name}
                      </div>
                    </td>
                    <td><time dateTime={entry.createdAt}>{dateTime(entry.createdAt)}</time></td>
                    <td className={positive ? "text-emerald-700" : "text-red-600"}>
                      {positive ? "+" : "−"}{number(Math.abs(entry.amount))} {entry.currency}
                    </td>
                    <td><span className="md:hidden">Solde après opération </span>{number(entry.balanceAfter)} {entry.currency}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
