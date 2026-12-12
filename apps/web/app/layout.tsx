import './globals.css';
import { Providers } from './providers';

export const metadata = {
  title: 'StockGifts',
  description: 'Gifting Tokenized Stocks Instantly',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
