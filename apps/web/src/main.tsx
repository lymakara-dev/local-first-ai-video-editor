import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@lfve/ui/tokens.css';
import '@lfve/ui/ui.css';
import './app.css';
import { App } from './App.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
