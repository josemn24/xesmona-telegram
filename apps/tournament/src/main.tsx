import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { tournament } from './data/tournament';
import { App, type AppProps } from './site/App';
import './index.css';

async function start() {
  let props: AppProps = { tournament };
  // In development a sample scenario may replace the data (`?sample=<id>`); the production
  // build drops this branch, and the samples with it.
  if (import.meta.env.DEV) {
    const { devProps } = await import('./site/dev');
    props = devProps(tournament);
  }
  document.title = props.tournament.name;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App {...props} />
    </StrictMode>,
  );
}

void start();
