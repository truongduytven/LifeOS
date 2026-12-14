import {
  ensureEmailTables,
  getVietnamDateString,
  mapEmailRuleRow,
  query,
} from '@/db';
import { decryptSecret } from '@/lib/crypto';
import {
  classifyEmailsWithGemini,
  type EmailForClassification,
} from '@/lib/email/gemini';
import { fetchRecentEmails, type FetchedEmail } from '@/lib/email/imap';
import type { EmailImportance, EmailProvider, EmailRule } from '@/types/lifeos';

interface AccountRow {
  id: number;
  user_id: number;
  label: string;
  email_address: string;
  provider: EmailProvider;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  encrypted_password: string;
  last_synced_at: Date | string | null;
}

export interface AccountSyncSummary {
  accountId: number;
  label: string;
  emailAddress: string;
  status: 'ok' | 'skipped' | 'error';
  fetched: number;
  inserted: number;
  importantCount: number;
  error?: string;
}

export interface SyncRunResult {
  syncedAt: string;
  accounts: AccountSyncSummary[];
  totalInserted: number;
  totalImportant: number;
  warning?: string;
}

function matchStaticRule(
  email: FetchedEmail,
  rules: EmailRule[]
): { importance: EmailImportance; reason: string } | null {
  const senderLower = email.senderEmail.toLowerCase();
  const senderDomain = senderLower.includes('@') ? senderLower.split('@')[1] : '';
  const subjectLower = email.subject.toLowerCase();
  const snippetLower = email.snippet.toLowerCase();

  // Check ignore rules first
  for (const rule of rules) {
    const pat = rule.pattern.trim().toLowerCase();
    if (!pat) continue;
    if (rule.ruleType === 'ignore_sender' && senderLower === pat) {
      return {
        importance: 'low',
        reason: rule.note || `Khớp quy tắc bỏ qua người gửi (${rule.pattern})`,
      };
    }
    if (
      rule.ruleType === 'ignore_domain' &&
      (senderDomain === pat || senderDomain.endsWith(`.${pat}`))
    ) {
      return {
        importance: 'low',
        reason: rule.note || `Khớp quy tắc bỏ qua tên miền (${rule.pattern})`,
      };
    }
  }

  // Then check VIP / keyword rules
  for (const rule of rules) {
    const pat = rule.pattern.trim().toLowerCase();
    if (!pat) continue;
    if (rule.ruleType === 'vip_sender' && senderLower === pat) {
      return {
        importance: rule.targetImportance,
        reason: rule.note || `Người gửi ưu tiên (${rule.pattern})`,
      };
    }
    if (
      rule.ruleType === 'vip_domain' &&
      (senderDomain === pat || senderDomain.endsWith(`.${pat}`))
    ) {
      return {
        importance: rule.targetImportance,
        reason: rule.note || `Tên miền ưu tiên (${rule.pattern})`,
      };
    }
    if (
      rule.ruleType === 'keyword' &&
      (subjectLower.includes(pat) || snippetLower.includes(pat))
    ) {
      return {
        importance: rule.targetImportance,
        reason: rule.note || `Chứa từ khóa ưu tiên "${rule.pattern}"`,
      };
    }
  }

  return null;
}

export async function syncEmailAccountsForUser(
  userId: number,
  options?: { accountId?: number; minIntervalMinutes?: number }
): Promise<SyncRunResult> {
  await ensureEmailTables();

  const params: any[] = [userId];
  let accountSql = `SELECT * FROM email_accounts WHERE user_id = $1 AND is_active = true`;
  if (options?.accountId) {
    params.push(options.accountId);
    accountSql += ` AND id = $${params.length}`;
  }
  accountSql += ' ORDER BY id ASC';

  const accountsRes = await query<AccountRow>(accountSql, params);
  const accounts = accountsRes.rows;

  const rulesRes = await query(
    'SELECT * FROM email_rules WHERE user_id = $1 ORDER BY id ASC',
    [userId]
  );
  const rules: EmailRule[] = rulesRes.rows.map(mapEmailRuleRow);

  const accountSummaries: AccountSyncSummary[] = [];
  const pendingItems: {
    account: AccountRow;
    email: FetchedEmail;
    ruleMatch: { importance: EmailImportance; reason: string } | null;
  }[] = [];

  const now = new Date();
  const minIntervalMs = (options?.minIntervalMinutes ?? 0) * 60 * 1000;

  for (const acc of accounts) {
    if (minIntervalMs > 0 && acc.last_synced_at) {
      const lastSyncTime = new Date(acc.last_synced_at).getTime();
      if (now.getTime() - lastSyncTime < minIntervalMs) {
        accountSummaries.push({
          accountId: acc.id,
          label: acc.label,
          emailAddress: acc.email_address,
          status: 'skipped',
          fetched: 0,
          inserted: 0,
          importantCount: 0,
        });
        continue;
      }
    }

    try {
      const password = decryptSecret(acc.encrypted_password);

      // Fetch emails from last 48h on first sync, or since (last_synced_at - 2h) capped at 3 days
      const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
      const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
      let sinceDate = twoDaysAgo;
      if (acc.last_synced_at) {
        const fromLast = new Date(
          new Date(acc.last_synced_at).getTime() - 2 * 60 * 60 * 1000
        );
        sinceDate = fromLast < threeDaysAgo ? threeDaysAgo : fromLast;
      }

      const fetched = await fetchRecentEmails(
        {
          emailAddress: acc.email_address,
          password,
          host: acc.imap_host,
          port: acc.imap_port,
          secure: acc.imap_secure,
          provider: acc.provider,
        },
        sinceDate,
        25
      );

      // Deduplicate against already stored message_ids for this account
      const messageIds = fetched.map((f) => f.messageId);
      const existingSet = new Set<string>();
      if (messageIds.length > 0) {
        const existingRes = await query<{ message_id: string }>(
          'SELECT message_id FROM emails WHERE account_id = $1 AND message_id = ANY($2::text[])',
          [acc.id, messageIds]
        );
        for (const row of existingRes.rows) {
          existingSet.add(row.message_id);
        }
      }

      const newEmails = fetched.filter((f) => !existingSet.has(f.messageId));
      for (const email of newEmails) {
        pendingItems.push({
          account: acc,
          email,
          ruleMatch: matchStaticRule(email, rules),
        });
      }

      accountSummaries.push({
        accountId: acc.id,
        label: acc.label,
        emailAddress: acc.email_address,
        status: 'ok',
        fetched: fetched.length,
        inserted: 0,
        importantCount: 0,
      });

      await query(
        `UPDATE email_accounts
         SET last_synced_at = NOW(), last_sync_status = 'ok', last_sync_error = '', updated_at = NOW()
         WHERE id = $1`,
        [acc.id]
      );
    } catch (err: any) {
      const errorMsg = String(err?.message || 'Lỗi đồng bộ IMAP').slice(0, 400);
      console.error(`IMAP sync failed for account ${acc.email_address}:`, err);
      accountSummaries.push({
        accountId: acc.id,
        label: acc.label,
        emailAddress: acc.email_address,
        status: 'error',
        fetched: 0,
        inserted: 0,
        importantCount: 0,
        error: errorMsg,
      });
      await query(
        `UPDATE email_accounts
         SET last_sync_status = 'error', last_sync_error = $2, updated_at = NOW()
         WHERE id = $1`,
        [acc.id, errorMsg]
      );
    }
  }

  // Classify all new emails in batch with Gemini
  let warning: string | undefined;
  const toClassify: EmailForClassification[] = pendingItems.map((item, idx) => ({
    index: idx,
    accountLabel: item.account.label,
    senderName: item.email.senderName,
    senderEmail: item.email.senderEmail,
    subject: item.email.subject,
    snippet: item.email.snippet,
    receivedAt: item.email.receivedAt.toISOString(),
  }));

  const { results: geminiResults, warning: geminiWarning } =
    await classifyEmailsWithGemini(toClassify);
  if (geminiWarning) warning = geminiWarning;

  let totalInserted = 0;
  let totalImportant = 0;
  const summaryMap = new Map(accountSummaries.map((s) => [s.accountId, s]));

  for (let i = 0; i < pendingItems.length; i++) {
    const { account, email, ruleMatch } = pendingItems[i];
    const ai = geminiResults.get(i);

    const importance: EmailImportance = ruleMatch
      ? ruleMatch.importance
      : ai?.importance || 'normal';
    const importanceReason = ruleMatch
      ? ruleMatch.reason
      : ai?.reason || '';
    const summary = ai?.summary || email.subject;
    const category = ai?.category || 'other';
    const receivedDate = getVietnamDateString(email.receivedAt);

    const insertRes = await query(
      `INSERT INTO emails (
        user_id, account_id, message_id, sender_name, sender_email,
        subject, summary, importance, importance_reason, category,
        original_url, received_at, received_date
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (account_id, message_id) DO NOTHING
      RETURNING id`,
      [
        userId,
        account.id,
        email.messageId,
        email.senderName,
        email.senderEmail,
        email.subject,
        summary,
        importance,
        importanceReason,
        category,
        email.originalUrl,
        email.receivedAt,
        receivedDate,
      ]
    );

    if (insertRes.rowCount && insertRes.rowCount > 0) {
      totalInserted += 1;
      const accSummary = summaryMap.get(account.id);
      if (accSummary) accSummary.inserted += 1;
      if (importance === 'urgent' || importance === 'important') {
        totalImportant += 1;
        if (accSummary) accSummary.importantCount += 1;
      }
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    accounts: accountSummaries,
    totalInserted,
    totalImportant,
    warning,
  };
}

export async function syncAllActiveUsers(): Promise<{
  usersProcessed: number;
  totalInserted: number;
  totalImportant: number;
  details: { userId: number; result: SyncRunResult }[];
}> {
  await ensureEmailTables();
  const usersRes = await query<{ user_id: number }>(
    'SELECT DISTINCT user_id FROM email_accounts WHERE is_active = true'
  );

  let totalInserted = 0;
  let totalImportant = 0;
  const details: { userId: number; result: SyncRunResult }[] = [];

  for (const row of usersRes.rows) {
    const result = await syncEmailAccountsForUser(Number(row.user_id));
    totalInserted += result.totalInserted;
    totalImportant += result.totalImportant;
    details.push({ userId: Number(row.user_id), result });
  }

  return {
    usersProcessed: usersRes.rows.length,
    totalInserted,
    totalImportant,
    details,
  };
}
