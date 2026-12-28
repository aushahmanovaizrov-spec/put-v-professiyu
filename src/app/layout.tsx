import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/noto-sans/wght.css';
import '../ui/styles.css';
export const metadata: Metadata = { title: 'Путь в профессию / Мамандыққа жол', description: 'Сопровождение молодых педагогов: диагностика, маршрут, наставничество, инициативы и отчёты.', robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#142B40' };
export default function Layout({ children }: { children: ReactNode }) { return <html lang="ru"><body>{children}</body></html>; }
