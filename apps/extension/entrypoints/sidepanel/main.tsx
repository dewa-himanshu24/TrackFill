import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../components/App.tsx';
import { createServices } from '../../lib/services.ts';
import './style.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in sidepanel.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App services={createServices('sidepanel')} surface="sidepanel" />
  </StrictMode>,
);
