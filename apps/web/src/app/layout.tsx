import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ask Your Books — AI Accounting Analytics Dashboard',
  description:
    'Ask plain-English questions about customers, invoices, payments, accounts, and expenses—transformed into read-only PostgreSQL queries, interactive charts, and INR tables.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-zinc-900 antialiased transition-colors dark:bg-zinc-950 dark:text-zinc-100">
        <div className="flex min-h-screen flex-col">
          <Navbar />
          <div className="flex-1">{children}</div>
        </div>
      </body>
    </html>
  );
}
