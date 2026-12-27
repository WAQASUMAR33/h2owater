import "./globals.css";
import CustomThemeProvider from "./providers/theme-provider";
import { BrandingProvider } from "./providers/branding-provider";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import ChunkErrorRecovery from "./components/chunk-error-recovery";

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: "H2O Enjoy Water",
  description: "H2O Enjoy Water - Pure Drinking Water & Production ERP System",
  icons: {
    icon: [
      { url: "/h2o-favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/h2o-favicon.svg",
    apple: "/h2o-favicon.svg",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-GB">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;600;700;800&family=Noto+Nastaliq+Urdu:wght@400..700&family=Roboto:wght@300;400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body
        className="antialiased"
        suppressHydrationWarning={true}
      >
        <ChunkErrorRecovery />
        <AppRouterCacheProvider>
          <CustomThemeProvider>
            <BrandingProvider>
              {children}
            </BrandingProvider>
          </CustomThemeProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
