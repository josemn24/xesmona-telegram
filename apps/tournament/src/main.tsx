import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { tournament } from './data/tournament';
import { App } from './site/App';
import './index.css';

document.title = tournament.name;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App tournament={tournament} />
  </StrictMode>,
);
