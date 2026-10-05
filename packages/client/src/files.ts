// Files attached through forms. The engine keeps the bytes; a form field (and the case variable behind it)
// holds only a StoredFile record, so later steps and read-only displays refer to the file by id.
import { type Transport } from './http';
import type { StoredFile } from './types';

export const isStoredFile = (v: unknown): v is StoredFile => typeof v === 'object' && v !== null && typeof (v as StoredFile).fileId === 'string' && typeof (v as StoredFile).name === 'string';

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function filesApi(t: Transport) {
  return {
    /** Uploads one file; progress is a fraction 0..1 */
    upload(file: File, onProgress?: (fraction: number) => void): Promise<StoredFile> {
      // XMLHttpRequest for the progress events; fetch has none for uploads
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', t.url('/api/files'));
        t.headers().then((headers) => {
          Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
          xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText) as StoredFile);
            else {
              let message = `${xhr.status} ${xhr.statusText}`;
              try {
                message = (JSON.parse(xhr.responseText) as { message?: string }).message ?? message;
              } catch {
                // keep the status text
              }
              reject(new Error(message));
            }
          };
          xhr.onerror = () => reject(new Error('The upload failed; is the engine running?'));
          const body = new FormData();
          body.append('file', file, file.name);
          xhr.send(body);
        }, reject);
      });
    },

    delete: (fileId: string) => t.del(`/api/files/${encodeURIComponent(fileId)}`).catch(() => undefined),

    info: (fileId: string) => t.get<StoredFile>(`/api/files/${encodeURIComponent(fileId)}/info`),

    /** Absolute URL that serves the bytes inline where the browser can show them */
    url: (file: StoredFile) => t.url(file.url),

    /** Absolute URL that always downloads */
    downloadUrl: (file: StoredFile) => `${t.url(file.url)}?download`
  };
}

export type FilesApi = ReturnType<typeof filesApi>;
