// My work: the user's tasks across the configured processes; a task opens on its own page.
import { useNavigate } from 'react-router';
import { WorkInbox } from '@orchestration/dashboard';
import { useAppConfig } from '../platform';

export function WorkPage() {
  const { config } = useAppConfig();
  const navigate = useNavigate();
  return <WorkInbox processKeys={config.processes.map((p) => p.key)} onOpenTask={(task) => navigate(`/tasks/${task.id}`)} hideDrawer title="My work" />;
}
