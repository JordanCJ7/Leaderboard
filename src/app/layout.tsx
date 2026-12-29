import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { Navbar } from "@/components/Navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "SLIIT SESC Leaderboard",
  description:
    "Engineering contribution leaderboard and GitHub organization monitor for SLIIT SESC (sliitsesc).",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getSession();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.querySelector('meta[name="color-scheme"]').content=localStorage.getItem("color-scheme")??"light dark";}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-screen flex flex-col">
        <Navbar session={session} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-5 text-xs text-[var(--text-secondary)]">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <p>
              SLIIT Software Engineering Student Community (
              <a
                href="https://github.com/sliitsesc"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[var(--accent-primary)] hover:underline"
              >
                @sliitsesc
              </a>
              )
            </p>
            <p>
              Private repo scores included; details hidden for non-members.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
