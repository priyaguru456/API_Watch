/**
 * Root Application Component
 * Mounts application providers and router.
 */
import { RouterProvider } from 'react-router-dom';
import { AppProviders } from './app/providers.jsx';
import { router } from './app/router.jsx';
import { PwaManager } from './components/pwa/PwaManager.jsx';

export function App() {
  return (
    <AppProviders>
      <PwaManager />
      <RouterProvider router={router} />
    </AppProviders>
  );
}

export default App;
