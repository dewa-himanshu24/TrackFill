import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Popup } from './Popup.tsx';
import './style.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in popup.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
