// The one file to edit: which processes this application shows, as which dashboard, for whom.
import { ClientSummaryCard } from './components/ClientSummaryCard';
import { ExposureChart } from './components/ExposureChart';
import { defineApp } from './platform';

export default defineApp({
  title: '__APP_NAME__',
  // Proxied by the dev server (vite.config.ts); in production the engine's URL, with this app's origin
  // listed under platform.cors.allowed-origins in the engine
  engineUrl: '/engine',
  project: '__PROJECT__',
  // Who is using the app. Later this comes from the login (an SSO token); until then a fixed user of the
  // platform's directory, or the one remembered in this browser tab
  user: () => window.sessionStorage.getItem('app.user') ?? 'credit-analyst',
  processes: [
    { key: 'creditAssessment', label: 'Credit assessments', template: 'operations' },
    { key: 'creditApproval', label: 'Credit approvals', template: 'cases' },
    { key: 'clientOnboarding', label: 'Client onboarding', template: 'team' }
  ],
  // Components the forms may place (the designer's "App component" control, by this name)
  components: { ClientSummaryCard, ExposureChart },
  // What the forms tell the application: an action button "Tell the application" or a component event
  onFormEvent: (event, { navigate }) => {
    if (event.type === 'action' && event.name === 'openClient') {
      // the form's values travel with the event: name the client by whichever field the form has
      const v = event.values as Record<string, unknown>;
      const counterparty = v.counterparty as { value?: string } | undefined;
      const client = v.clientId ?? counterparty?.value ?? v.borrower ?? v.legalName ?? 'unknown';
      navigate(`/clients/${encodeURIComponent(String(client))}`);
    }
    if (event.type === 'completed' || event.type === 'started') console.info('form event', event.type, event.processInstanceId);
  }
});
