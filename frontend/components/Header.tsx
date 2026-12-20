import { UserRound, Wallet } from "lucide-react";

export default function Header({ ready }: { ready: boolean | null }) {
  const status = ready === null ? "Vérification en cours" : ready ? "Service disponible" : "Service indisponible";
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="shell flex min-h-18 items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-indigo-600 text-white">
            <Wallet size={24} aria-hidden />
          </span>
          <span className="text-2xl font-extrabold tracking-tight">Matchy<span className="text-indigo-600">+</span></span>
          <span className="ml-2 hidden border-l border-slate-200 pl-5 text-base font-medium text-slate-600 sm:block">Mini Wallet</span>
        </div>
        <div className="flex items-center gap-3 sm:gap-6">
          <span role="status" className="flex items-center gap-2 text-xs font-medium text-slate-600 sm:text-sm">
            <span className={`size-2 shrink-0 rounded-full ring-4 ${ready === null ? "bg-slate-400 ring-slate-50" : ready ? "bg-emerald-500 ring-emerald-50" : "bg-red-600 ring-red-50"}`} />
            {status}
          </span>
          <span role="img" aria-label="Utilisateur du portefeuille" className="grid size-9 place-items-center rounded-full bg-indigo-100 text-indigo-700 sm:size-10">
            <UserRound size={20} aria-hidden />
          </span>
        </div>
      </div>
    </header>
  );
}
