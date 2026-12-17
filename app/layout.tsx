import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Edric Engelbert Yap | IT Portfolio",
  description: "IT student portfolio featuring web development, networking, hardware, and educational tour experiences.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="scroll-smooth">
      <body>{children}</body>
    </html>
  );
}