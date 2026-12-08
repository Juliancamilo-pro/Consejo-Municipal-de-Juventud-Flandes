export class WorkspaceAuthError extends Error {
  constructor(message = 'Tu sesión de Google expiró o requiere reautorización.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj = parsed as { error?: { message?: string } } | null;
    const msg =
      errObj?.error?.message ||
      `Error HTTP ${res.status} al comunicarse con Google Workspace.`;
    throw new Error(msg);
  }

  return (parsed ?? {}) as T;
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlUtf8(data?: string): string {
  if (!data) return '';
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  labelIds: string[];
}

export interface GmailMessageDetail extends GmailMessageSummary {
  to: string;
  bodyText: string;
}

interface RawGmailPayload {
  mimeType?: string;
  headers?: Array<{ name?: string; value?: string }>;
  body?: { data?: string };
  parts?: RawGmailPayload[];
}

interface RawGmailMessage {
  id: string;
  threadId?: string;
  snippet?: string;
  labelIds?: string[];
  payload?: RawGmailPayload;
}

function findHeader(headers: RawGmailPayload['headers'], target: string): string {
  if (!Array.isArray(headers)) return '';
  const hit = headers.find((h) => h.name?.toLowerCase() === target.toLowerCase());
  return hit?.value || '';
}

function extractBodyFromPayload(payload?: RawGmailPayload): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64UrlUtf8(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64UrlUtf8(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyFromPayload(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlTags(decodeBase64UrlUtf8(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64UrlUtf8(payload.body.data);
  }
  return '';
}

export async function listGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 12
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const listData = await workspaceFetch<{ messages?: Array<{ id: string; threadId?: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );

  const items = listData.messages || [];
  if (items.length === 0) return [];

  const details = await Promise.all(
    items.slice(0, maxResults).map((item) => {
      const msgParams = new URLSearchParams({
        format: 'metadata',
      });
      msgParams.append('metadataHeaders', 'Subject');
      msgParams.append('metadataHeaders', 'From');
      msgParams.append('metadataHeaders', 'Date');
      return workspaceFetch<RawGmailMessage>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          item.id
        )}?${msgParams.toString()}`,
        accessToken
      );
    })
  );

  return details.map((m) => ({
    id: m.id,
    threadId: m.threadId || '',
    subject: findHeader(m.payload?.headers, 'Subject') || '(Sin asunto)',
    from: findHeader(m.payload?.headers, 'From') || 'Remitente desconocido',
    date: findHeader(m.payload?.headers, 'Date') || '',
    snippet: m.snippet || '',
    labelIds: m.labelIds || [],
  }));
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const m = await workspaceFetch<RawGmailMessage>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}?format=full`,
    accessToken
  );

  const bodyText = extractBodyFromPayload(m.payload) || m.snippet || '';

  return {
    id: m.id,
    threadId: m.threadId || '',
    subject: findHeader(m.payload?.headers, 'Subject') || '(Sin asunto)',
    from: findHeader(m.payload?.headers, 'From') || 'Remitente desconocido',
    to: findHeader(m.payload?.headers, 'To') || '',
    date: findHeader(m.payload?.headers, 'Date') || '',
    snippet: m.snippet || '',
    labelIds: m.labelIds || [],
    bodyText,
  };
}

export async function sendGmailMessage(
  accessToken: string,
  payload: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const encodedSubject = `=?UTF-8?B?${btoa(
    Array.from(new TextEncoder().encode(payload.subject), (b) => String.fromCharCode(b)).join('')
  )}?=`;

  const mimeLines = [
    `To: ${payload.to.trim()}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    payload.body,
  ];
  const raw = encodeBase64UrlUtf8(mimeLines.join('\r\n'));

  return workspaceFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    }
  );
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<void> {
  await workspaceFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}/trash`,
    accessToken,
    { method: 'POST' }
  );
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  owners?: Array<{ displayName?: string }>;
}

export type DriveFilterKind = 'all' | 'docs' | 'sheets' | 'pdf' | 'folders';

export async function listDriveFiles(
  accessToken: string,
  options?: { search?: string; filter?: DriveFilterKind; pageSize?: number }
): Promise<DriveFileItem[]> {
  const qParts: string[] = ['trashed = false'];
  const cleanSearch = (options?.search || '').trim().replace(/'/g, "\\'");
  if (cleanSearch) {
    qParts.push(`name contains '${cleanSearch}'`);
  }
  if (options?.filter === 'docs') {
    qParts.push("mimeType = 'application/vnd.google-apps.document'");
  } else if (options?.filter === 'sheets') {
    qParts.push("mimeType = 'application/vnd.google-apps.spreadsheet'");
  } else if (options?.filter === 'pdf') {
    qParts.push("mimeType = 'application/pdf'");
  } else if (options?.filter === 'folders') {
    qParts.push("mimeType = 'application/vnd.google-apps.folder'");
  }

  const params = new URLSearchParams({
    pageSize: String(options?.pageSize || 24),
    orderBy: 'modifiedTime desc',
    q: qParts.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,size,webViewLink,owners(displayName))',
  });

  const data = await workspaceFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return data.files || [];
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  return workspaceFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export interface GoogleDocContent {
  documentId: string;
  title: string;
  plainText: string;
  endIndex: number;
}

interface DocsParagraphElement {
  textRun?: { content?: string };
}

interface DocsStructuralElement {
  endIndex?: number;
  paragraph?: { elements?: DocsParagraphElement[] };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface RawGoogleDoc {
  documentId: string;
  title?: string;
  body?: {
    content?: DocsStructuralElement[];
  };
}

function extractDocText(elements?: DocsStructuralElement[]): string {
  if (!Array.isArray(elements)) return '';
  const chunks: string[] = [];
  for (const el of elements) {
    if (el.paragraph?.elements) {
      for (const pe of el.paragraph.elements) {
        if (pe.textRun?.content) chunks.push(pe.textRun.content);
      }
    }
    if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        for (const cell of row.tableCells || []) {
          const cellText = extractDocText(cell.content);
          if (cellText) chunks.push(cellText);
        }
      }
    }
  }
  return chunks.join('');
}

export async function getGoogleDocContent(
  accessToken: string,
  documentId: string
): Promise<GoogleDocContent> {
  const doc = await workspaceFetch<RawGoogleDoc>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    accessToken
  );
  const content = doc.body?.content || [];
  const lastEl = content[content.length - 1];
  const endIndex = Math.max(1, (lastEl?.endIndex || 2) - 1);

  return {
    documentId: doc.documentId,
    title: doc.title || 'Documento sin título',
    plainText: extractDocText(content),
    endIndex,
  };
}

export async function createGoogleDoc(
  accessToken: string,
  payload: { title: string; initialContent?: string }
): Promise<{ documentId: string; title: string }> {
  const created = await workspaceFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: payload.title.trim() }),
    }
  );

  const initialText = (payload.initialContent || '').trim();
  if (initialText) {
    await workspaceFetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(
        created.documentId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: initialText,
              },
            },
          ],
        }),
      }
    );
  }

  return created;
}

export async function appendTextToGoogleDoc(
  accessToken: string,
  documentId: string,
  textToAppend: string
): Promise<void> {
  const current = await getGoogleDocContent(accessToken, documentId);
  const needsNewline = current.plainText.length > 0 && !current.plainText.endsWith('\n');
  const text = `${needsNewline ? '\n' : ''}${textToAppend}`;

  await workspaceFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: current.endIndex },
              text,
            },
          },
        ],
      }),
    }
  );
}
