import type { Metadata } from "next";
import Link from "next/link";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/ui/sonner";
import { InfoTooltipProvider } from "@/components/ui/info-tooltip";

// Inter — high-legibility variable sans typically used in data dashboards.
// JetBrains Mono — generous tabular figures, clear distinctions between
// 0/O and 1/l/I, ideal for the heavy numeric content of this dashboard.
// Variable CSS vars `--font-sans` and `--font-mono` are referenced directly
// from globals.css (and Tailwind's @theme) — no aliasing layer.
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "EML Campaign Dashboard",
  description: "Local-only dashboard for EML batched-trainer campaign runs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground text-[15px] leading-relaxed">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <InfoTooltipProvider delay={150}>
          <header className="border-b border-border">
            <div className="mx-auto max-w-7xl px-6 py-4 flex items-center gap-6">
              <Link
                href="/"
                className="font-mono font-semibold tracking-tight text-base hover:text-primary"
              >
                EML Campaign
              </Link>
              <nav className="flex items-center gap-4 text-sm text-muted-foreground">
                <Link href="/" className="hover:text-foreground transition-colors">
                  Runs
                </Link>
                <Link href="/active" className="hover:text-foreground transition-colors">
                  Live
                </Link>
                <Link href="/docs" className="hover:text-foreground transition-colors">
                  Docs
                </Link>
              </nav>
              <div className="ml-auto">
                <ThemeToggle />
              </div>
            </div>
          </header>
          <main className="flex-1 mx-auto max-w-7xl w-full px-6 py-8">
            {children}
          </main>
          <Toaster />
          </InfoTooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
