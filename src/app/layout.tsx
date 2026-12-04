import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Invoice SaaS",
    template: "%s | Invoice SaaS",
  },
  description:
    "Facturas y presupuestos para autónomos y pequeños negocios: totales con IVA al instante, PDF y control de cobros.",
  applicationName: "Invoice SaaS",
  appleWebApp: {
    capable: true,
    title: "Invoice SaaS",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets the layout extend under the notch and home indicator; the shell pads with env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: "#07060c",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
