// Dashboard settings of a process: published in the registry, read by the dashboard library.
import { type Transport } from './http';
import type { DashboardConfig, ModelVersion } from './types';

export function dashboardsApi(t: Transport) {
  return {
    list: () => t.get<DashboardConfig[]>('/api/dashboards'),
    /** The published settings of a process, or null when none were published (the library then derives defaults) */
    get: (processKey: string) => t.optional<DashboardConfig>(`/api/dashboards/${encodeURIComponent(processKey)}`),
    publish: (config: DashboardConfig) => t.post<ModelVersion>('/api/dashboards', config)
  };
}

export type DashboardsApi = ReturnType<typeof dashboardsApi>;
