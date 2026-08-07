import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Omran AI Agent',
  description: 'Facebook posts → OmranToys.store products',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b bg-white px-6 py-3 text-sm font-medium text-gray-700">
          🧸 Omran AI Agent <span className="text-gray-400">· automation console</span>
        </header>
        <main className="mx-auto max-w-7xl p-6">{children}</main>
      </body>
    </html>
  );
}
