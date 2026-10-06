// Who is looking at a dashboard: their user id, the queues they belong to and whether they may take
// supervisor actions. Given by the host (the platform's persona switcher), or worked out from the client's
// user and the directory.
import { useEffect, useState } from 'react';
import { useClient } from '@orchestration/forms';

export interface Viewer {
  /** null means nobody in particular: every queue, like an operations overview */
  user: string | null;
  groups: string[];
  supervisor: boolean;
  name?: string;
}

export const EVERYONE: Viewer = { user: null, groups: [], supervisor: true, name: 'Everyone' };

/** The viewer: the given one, else the client's user looked up in the directory (every queue when there is no user) */
export function useViewer(given?: Viewer | null): Viewer {
  const client = useClient();
  const user = client.user;
  const [resolved, setResolved] = useState<Viewer>(given ?? (user ? { user, groups: [], supervisor: false } : EVERYONE));
  useEffect(() => {
    if (given) {
      setResolved(given);
      return;
    }
    if (!user) {
      setResolved(EVERYONE);
      return;
    }
    let cancelled = false;
    client.directory.load().then((d) => {
      if (cancelled) return;
      const me = d.users.find((u) => u.id === user);
      setResolved(me ? { user, groups: me.groups, supervisor: Boolean(me.supervisor), name: me.name } : { user, groups: [], supervisor: false });
    });
    return () => {
      cancelled = true;
    };
  }, [client, given, user]);
  return given ?? resolved;
}
