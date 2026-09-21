// Thin client over the Flowable REST APIs (proxied by Vite in development)

export interface EngineTask {
  id: string;
  name: string;
  createTime: string;
  processInstanceId: string;
}

async function deploy(path: string, fileName: string, xml: string): Promise<string> {
  const body = new FormData();
  body.append('file', new Blob([xml], { type: 'text/xml' }), fileName);
  const res = await fetch(path, { method: 'POST', body });
  if (!res.ok) {
    throw new Error(`Deploy failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()).id;
}

export const deployProcess = (fileName: string, xml: string) =>
  deploy('/process-api/repository/deployments', fileName, xml);

export const deployDecision = (fileName: string, xml: string) =>
  deploy('/dmn-api/dmn-repository/deployments', fileName, xml);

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
