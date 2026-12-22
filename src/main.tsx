import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Service Worker so Jervise installs cleanly and works offline as an app
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
