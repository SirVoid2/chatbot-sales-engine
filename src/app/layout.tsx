import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Chatbot Sales Engine",
  description:
    "A considered workspace for custom chatbot sales, human-approved outreach and secure delivery.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
