import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { library } from './library';
import { syncWithAddress } from './navigation';
import './styles.css';

library.adoptOldDiagram();
syncWithAddress();
window.addEventListener('hashchange', syncWithAddress);

// Table layout measures text, so the diagram font has to be ready before the first paint.
const fonts = [400, 700].map((w) => document.fonts.load(`${w} 14px "JetBrains Mono"`));
void Promise.allSettled(fonts).then(() => createRoot(document.getElementById('root')!).render(<App />));
