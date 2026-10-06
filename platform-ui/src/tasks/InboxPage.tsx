// The Inbox tab: the dashboard library's WorkInbox for the current persona, with the open task in the URL.
import { useNavigate, useParams } from 'react-router';
import { WorkInbox, type Viewer } from '@orchestration/dashboard';
import { ALL_FORMS } from '../usecases/catalog';
import { demoOnly } from '../project/bundled';
import { useProject, useProjectPath } from '../project/ProjectContext';
import type { Persona } from '../personas';

/** Who is looking, from the persona: the "every queue" persona sees everything and may supervise */
export const viewerOf = (persona: Persona): Viewer => (persona.groups.length === 0 ? { user: null, groups: [], supervisor: true, name: 'Everyone' } : { user: persona.id, groups: persona.groups, supervisor: Boolean(persona.supervisor), name: persona.name });

export function InboxPage() {
  const { persona } = useProject();
  const { taskId } = useParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  return <WorkInbox viewer={viewerOf(persona)} fallbackForms={demoOnly(ALL_FORMS)} openTaskId={taskId ?? null} onOpenTask={(t) => navigate(path(`inbox/${t.id}`))} onCloseTask={() => navigate(path('inbox'))} />;
}
