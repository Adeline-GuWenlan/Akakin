import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Session } from './session';
import { Settings } from './Settings';
import './style.css';
import './table/table.css';
import './table/middle.css';
import './table/look.css';
import './table/payments.css';
import './table/phone.css';
import './table/furiten.css';

const session = new Session();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App session={session} />
    <Settings />
  </StrictMode>,
);
