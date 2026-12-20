import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mini Wallet | Matchy+",
  description: "Gérez vos millimes et vos points, achetez des avantages et consultez vos transactions Matchy+.",
  icons: { icon: "/wallet.svg" },
};

// Ce cadre commun définit la langue de lecture et les styles de toute la page.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
