import { apiRequest, resolveApiUrl } from './apiClient';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('No se pudo codificar el archivo generado.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadBlobToMedia(
  blob: Blob,
  fileName: string,
  mimeType: string,
  storageFolder: string
): Promise<{ url: string; storagePath: string }> {
  const DIRECT_LIMIT = 2.4 * 1024 * 1024;
  if (blob.size <= DIRECT_LIMIT) {
    const base64Data = await blobToBase64(blob);
    const res = await apiRequest<{ url: string; storagePath: string }>('/api/media/upload', {
      method: 'POST',
      body: {
        folder: storageFolder,
        fileName,
        mimeType,
        fileSize: blob.size,
        base64Data,
      },
      skipRefresh: true,
    });
    return { url: resolveApiUrl(res.url), storagePath: res.storagePath };
  }

  const CHUNK_SIZE = 1.5 * 1024 * 1024;
  const totalChunks = Math.ceil(blob.size / CHUNK_SIZE);
  const initRes = await apiRequest<{ sessionId: string }>('/api/media/upload/init', {
    method: 'POST',
    body: {
      folder: storageFolder,
      fileName,
      mimeType,
      fileSize: blob.size,
      totalChunks,
    },
    skipRefresh: true,
  });

  for (let idx = 0; idx < totalChunks; idx += 1) {
    const start = idx * CHUNK_SIZE;
    const end = Math.min(blob.size, start + CHUNK_SIZE);
    const chunkB64 = await blobToBase64(blob.slice(start, end));
    await apiRequest<{ ok: boolean }>('/api/media/upload/chunk', {
      method: 'POST',
      body: {
        sessionId: initRes.sessionId,
        chunkIndex: idx,
        base64Data: chunkB64,
      },
      skipRefresh: true,
    });
  }

  const doneRes = await apiRequest<{ url: string; storagePath: string }>(
    '/api/media/upload/complete',
    {
      method: 'POST',
      body: { sessionId: initRes.sessionId },
      skipRefresh: true,
    }
  );
  return { url: resolveApiUrl(doneRes.url), storagePath: doneRes.storagePath };
}
