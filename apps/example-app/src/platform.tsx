// How this application is wired to the platform: the configuration shape, and the provider that hands the
// client, the app components and the form events to every page. Edit app.config.ts, not this file.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createClient, type DashboardTemplate, type PlatformClient } from '@orchestration/client';
import { PlatformProvider, type AppComponent, type FormEvent } from '@orchestration/forms';

export interface ProcessPage {
  /** The process key as deployed in the platform */
  key: string;
  /** What the navigation calls it */
  label: string;
  /** Which dashboard opens for it (default: the process's published settings, else operations) */
  template?: DashboardTemplate;
}

export interface AppConfig {
  /** Where the engine is: a path proxied by the dev server, or the engine's URL in production */
  engineUrl: string;
  /** The project (tenant) this application works in */
  project: string;
  /** Who is using the app; later: from the login */
  user: () => string | null;
  processes: ProcessPage[];
  /** Components forms may place, by the name the designer uses */
  components?: Record<string, AppComponent>;
  /** What to do when a form tells the application something (an action button, a component event) */
  onFormEvent?: (event: FormEvent, helpers: { navigate: (to: string) => void }) => void;
  title: string;
}

export const defineApp = (config: AppConfig): AppConfig => config;

const ConfigContext = createContext<{ config: AppConfig; client: PlatformClient } | null>(null);

export function AppPlatform({ config, children, navigate }: { config: AppConfig; children: ReactNode; navigate: (to: string) => void }) {
  const client = useMemo(() => createClient({ baseUrl: config.engineUrl, project: config.project, user: config.user(), scopeCasesToProject: true }), [config]);
  const value = useMemo(() => ({ config, client }), [config, client]);
  return (
    <ConfigContext.Provider value={value}>
      <PlatformProvider client={client} components={config.components} onEvent={(e) => config.onFormEvent?.(e, { navigate })}>
        {children}
      </PlatformProvider>
    </ConfigContext.Provider>
  );
}

export function useAppConfig() {
  const value = useContext(ConfigContext);
  if (!value) throw new Error('useAppConfig outside AppPlatform');
  return value;
}
