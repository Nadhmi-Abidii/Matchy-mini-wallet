import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useEffect } from "react";
import type { Notice } from "../types/wallet";

export default function Notification({ notice, dismiss }: { notice: Notice | null; dismiss: () => void }) {
  useEffect(() => {
    if (notice?.kind !== "success") return;
    const timer = setTimeout(dismiss, 5000);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  return (
    <div aria-live="polite" aria-atomic="true" className="fixed inset-x-4 bottom-5 z-20 mx-auto max-w-lg">
      {notice && (
        <div className={`notice ${notice.kind}`}>
          {notice.kind === "success" ? <CircleCheck aria-hidden /> : <CircleAlert aria-hidden />}
          <span className="flex-1">{notice.text}</span>
          <button type="button" className="p-2" onClick={dismiss} aria-label="Fermer la notification"><X size={18} /></button>
        </div>
      )}
    </div>
  );
}
