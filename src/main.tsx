import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { startFirebaseSync } from './firebaseSync';

startFirebaseSync();

createRoot(document.getElementById('root')!).render(<App />);
