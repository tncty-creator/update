import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => {
      reg.unregister().catch(() => undefined);
    });
  }).catch(() => undefined);
  if ('caches' in window) {
    caches.keys().then((keys) => {
      keys
        .filter((k) => k.includes('workbox') || k.includes('vite-plugin-pwa'))
        .forEach((k) => {
          caches.delete(k).catch(() => undefined);
        });
    }).catch(() => undefined);
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
