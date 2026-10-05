// The one client the platform's screens share. The dev server proxies /api and /process-api to the
// engine, so the base URL is the page's own origin; the persona switcher sets the user, the project
// switcher the project.
import { createClient } from '@orchestration/client';

export const client = createClient({ baseUrl: '', scopeCasesToProject: true });

export type { PlatformClient } from '@orchestration/client';
