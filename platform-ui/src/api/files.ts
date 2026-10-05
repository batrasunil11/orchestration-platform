// Files attached through forms. The engine keeps the bytes; a form field (and the case variable behind it)
// holds only this record, so later steps and read-only displays refer to the file by id.
export interface StoredFile {
  fileId: string;
  name: string;
  size: number;
  contentType: string;
  /** Relative URL that serves the bytes (inline for PDFs and images, a download otherwise) */
  url: string;
  uploadedAt?: string;
}

export const isStoredFile = (v: unknown): v is StoredFile =>
  typeof v === 'object' && v !== null && typeof (v as StoredFile).fileId === 'string' && typeof (v as StoredFile).name === 'string';

export async function uploadFile(file: File, user?: string, onProgress?: (fraction: number) => void): Promise<StoredFile> {
  // XMLHttpRequest for the progress events; fetch has none for uploads
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files');
    if (user) xhr.setRequestHeader('X-User', user);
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
  });
}

export async function deleteFile(fileId: string): Promise<void> {
  await fetch(`/api/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
}

export const downloadUrl = (file: StoredFile) => `${file.url}?download`;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
