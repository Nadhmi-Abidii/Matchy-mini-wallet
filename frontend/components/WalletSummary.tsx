import { Coins, Wallet as WalletIcon } from "lucide-react";
import type { Wallet } from "../types/wallet";
import { dinars, number } from "../utils/formatters";

export default function WalletSummary({ wallet, loading }: { wallet?: Wallet; loading: boolean }) {
  return (
    <section aria-label="Soldes" aria-busy={loading} className="grid gap-5 md:grid-cols-2">
      <article className="summary cash">
        <svg className="waves" viewBox="0 0 560 180" preserveAspectRatio="none" aria-hidden>
          {Array.from({ length: 27 }, (_, i) => (
            <path key={i} d={`M 85 ${190 + i * 4} C 340 ${175 - 6 * i}, 370 ${303 - 8 * i}, 600 ${-32 + 6 * i}`} />
          ))}
        </svg>
        <h2><WalletIcon size={21} aria-hidden />Solde disponible</h2>
        <Balance value={wallet?.balanceMillimes} unit="millimes" loading={loading} />
        <p className="text-indigo-50">{wallet ? dinars(wallet.balanceMillimes) : loading ? "Chargement…" : "Solde indisponible"}</p>
      </article>
      <article className="summary rewards">
        <h2><Coins size={22} className="text-amber-600" aria-hidden />Mes points</h2>
        <Balance value={wallet?.balancePoints} unit="points" loading={loading} />
        <p className="text-slate-600">1 000 millimes = 10 points</p>
      </article>
    </section>
  );
}

function Balance({ value, unit, loading }: { value?: number; unit: string; loading: boolean }) {
  if (loading) return <div className="skeleton my-3 h-10 w-2/5" />;
  return (
    <p className={`balance ${value !== undefined && value > 999999 ? "long" : ""}`}>
      {value === undefined ? "—" : number(value)} <span>{value === 1 ? unit.slice(0, -1) : unit}</span>
    </p>
  );
}
