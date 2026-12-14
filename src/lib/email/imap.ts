import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { EmailProvider } from '@/types/lifeos';

export interface ImapConfig {
  emailAddress: string;
  password: string;
  host: string;
  port: number;
  secure: boolean;
  provider: EmailProvider;
}

export interface FetchedEmail {
  messageId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  receivedAt: Date;
  originalUrl: string;
}

function createClient(config: ImapConfig): ImapFlow {
  return new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.emailAddress,
      pass: config.password,
    },
    logger: false,
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

export function buildOriginalEmailUrl(
  provider: EmailProvider,
  accountEmail: string,
  rawMessageId: string
): string {
  const cleanId = rawMessageId.replace(/^<|>$/g, '').trim();
  if (provider === 'gmail' || provider === 'google_workspace') {
    if (cleanId && !cleanId.startsWith('imap-uid:')) {
      return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(
        accountEmail
      )}#search/rfc822msgid%3A${encodeURIComponent(cleanId)}`;
    }
    return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(accountEmail)}`;
  }
  return '';
}

function stripHtmlToSnippet(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function testImapConnection(
  config: ImapConfig
): Promise<{ ok: boolean; error?: string }> {
  const client = createClient(config);
  try {
    await client.connect();
    await client.logout();
    return { ok: true };
  } catch (err: any) {
    try {
      client.close();
    } catch {
      // ignore
    }
    const msg =
      err?.responseText ||
      err?.message ||
      'Không thể kết nối IMAP. Vui lòng kiểm tra lại email và App Password.';
    return { ok: false, error: msg };
  }
}

export async function fetchRecentEmails(
  config: ImapConfig,
  sinceDate: Date,
  maxCount = 25
): Promise<FetchedEmail[]> {
  const client = createClient(config);
  const emails: FetchedEmail[] = [];

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });

    try {
      const searchResult = await client.search({ since: sinceDate }, { uid: true });
      const uids = Array.isArray(searchResult) ? searchResult : [];
      if (uids.length === 0) {
        return [];
      }

      // Take the newest `maxCount` emails
      const recentUids = uids.slice(-maxCount).reverse();

      for await (const msg of client.fetch(
        recentUids,
        {
          uid: true,
          envelope: true,
          internalDate: true,
          source: { maxLength: 65536 },
        },
        { uid: true }
      )) {
        const envelope = msg.envelope;
        const fromEntry = envelope?.from?.[0];
        let senderName = fromEntry?.name || '';
        let senderEmail = fromEntry?.address || '';
        let subject = envelope?.subject || '(Không có tiêu đề)';
        let rawMessageId = envelope?.messageId || `imap-uid:${msg.uid}`;
        const receivedAt =
          envelope?.date instanceof Date
            ? envelope.date
            : msg.internalDate instanceof Date
            ? msg.internalDate
            : new Date();

        let snippet = '';
        if (msg.source) {
          try {
            const parsed = await simpleParser(msg.source);
            if (parsed.subject) subject = parsed.subject;
            if (parsed.messageId) rawMessageId = parsed.messageId;
            if (parsed.from?.value?.[0]) {
              senderName = parsed.from.value[0].name || senderName;
              senderEmail = parsed.from.value[0].address || senderEmail;
            }
            if (parsed.text) {
              snippet = parsed.text.replace(/\s+/g, ' ').trim().slice(0, 900);
            } else if (typeof parsed.html === 'string') {
              snippet = stripHtmlToSnippet(parsed.html).slice(0, 900);
            }
          } catch {
            // Keep envelope metadata even if MIME body parsing fails
          }
        }

        const cleanMsgId = rawMessageId.trim().slice(0, 490);
        emails.push({
          messageId: cleanMsgId,
          senderName: senderName.trim().slice(0, 250),
          senderEmail: senderEmail.trim().slice(0, 250),
          subject: subject.trim().slice(0, 490) || '(Không có tiêu đề)',
          snippet,
          receivedAt,
          originalUrl: buildOriginalEmailUrl(
            config.provider,
            config.emailAddress,
            cleanMsgId
          ),
        });
      }
    } finally {
      lock.release();
    }

    await client.logout();
    return emails;
  } catch (err) {
    try {
      client.close();
    } catch {
      // ignore
    }
    throw err;
  }
}
