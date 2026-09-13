import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import "./brand.css";

export const metadata: Metadata = {
  description: "Внутренняя CRM каталога банковских вкладов.",
  robots: {
    follow: false,
    index: false
  },
  title: "Процент Плюс CRM"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
