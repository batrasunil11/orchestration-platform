// The one thing a host application wraps its forms in: which engine to talk to (a client), the
// components of its own that forms may place ("app components"), and a listener for every form event.
// Without a provider the library talks to the same origin as the page, as the platform's dev server does.
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from 'react';
import { createClient, type PlatformClient } from '@orchestration/client';
import type { FormEventHandler } from './events';

/** What an app component receives when a form places it */
export interface AppComponentProps {
  /** The field's value, when the component holds one */
  value: unknown;
  /** Writes the field's value (no-op when the component does not hold one, or the form is read-only) */
  onChange: (value: unknown) => void;
  /** Every value typed so far plus the case data */
  values: Record<string, unknown>;
  /** The case data alone */
  caseData: Record<string, unknown>;
  /** The field's name in the form */
  field: string;
  /** Settings typed in the designer for this placement */
  props: Record<string, unknown>;
  /** The form is read-only, or the component holds no value: it should offer nothing to change */
  readOnly: boolean;
  /** Raises a 'component' event to the application */
  emit: (payload: unknown) => void;
}

export type AppComponent = ComponentType<AppComponentProps>;

export interface PlatformContextValue {
  client: PlatformClient;
  components: Record<string, AppComponent>;
  onEvent?: FormEventHandler;
}

let fallbackClient: PlatformClient | null = null;
const fallback = (): PlatformClient => (fallbackClient ??= createClient());

const PlatformContext = createContext<PlatformContextValue | null>(null);

export interface PlatformProviderProps {
  client?: PlatformClient;
  /** App components by the name the designer uses */
  components?: Record<string, AppComponent>;
  /** Hears every event of every form under this provider */
  onEvent?: FormEventHandler;
  children: ReactNode;
}

export function PlatformProvider({ client, components, onEvent, children }: PlatformProviderProps) {
  const parent = useContext(PlatformContext);
  const value = useMemo<PlatformContextValue>(
    () => ({
      client: client ?? parent?.client ?? fallback(),
      components: { ...(parent?.components ?? {}), ...(components ?? {}) },
      onEvent: onEvent ?? parent?.onEvent
    }),
    [client, components, onEvent, parent]
  );
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformContextValue {
  const value = useContext(PlatformContext);
  return value ?? { client: fallback(), components: {} };
}

/** The client of the nearest provider (or the same-origin fallback) */
export const useClient = (): PlatformClient => usePlatform().client;
