// Thin client over the Flowable REST APIs (proxied by Vite in development)

export interface EngineTask {
  id: string;
  name: string;
  createTime: string;
  processInstanceId: string;
}

export async function startProcess(
  processDefinitionKey: string,
  variables: Record<string, string | number>
): Promise<string> {
  const res = await fetch('/process-api/runtime/process-instances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      processDefinitionKey,
      variables: Object.entries(variables).map(([name, value]) => ({
        name,
        value,
        type: typeof value === 'number' ? 'double' : 'string'
      }))
    })
  });
  if (!res.ok) {
    throw new Error(`Start failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()).id;
}

export async function listTasks(candidateGroup: string): Promise<EngineTask[]> {
  const res = await fetch(
    `/process-api/runtime/tasks?candidateGroup=${encodeURIComponent(candidateGroup)}&sort=createTime&order=desc`
  );
  if (!res.ok) {
    throw new Error(`Task query failed (${res.status})`);
  }
  return (await res.json()).data;
}

export async function completeTask(taskId: string): Promise<void> {
  const res = await fetch(`/process-api/runtime/tasks/${taskId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'complete' })
  });
  if (!res.ok) {
    throw new Error(`Complete failed (${res.status}): ${await res.text()}`);
  }
}
