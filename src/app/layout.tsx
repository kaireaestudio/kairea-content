import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kairea · Contenidos",
  description: "Calendario de contenidos de Kairea Estudio",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Kairea", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#0d0d0e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <footer className="credit">
          <a href="https://www.kaireaestudio.com" target="_blank" rel="noopener">www.kaireaestudio.com</a>
          <span className="cr-mid">kairea <span>×</span> alapar</span>
          <a href="https://www.alaparestudio.es" target="_blank" rel="noopener">www.alaparestudio.es</a>
        </footer>
      </body>
    </html>
  );
}
