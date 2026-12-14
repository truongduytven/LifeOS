import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapEmailAccountRow, query } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import { testImapConnection } from '@/lib/email/imap';
import type { EmailProvider } from '@/types/lifeos';

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();
    const res = await query(
      `SELECT id, label, email_address, provider, imap_host, imap_port, imap_secure,
              is_active, last_synced_at, last_sync_status, last_sync_error, created_at, updated_at
       FROM email_accounts
       WHERE user_id = $1
       ORDER BY id ASC`,
      [session.userId]
    );

    return NextResponse.json(res.rows.map(mapEmailAccountRow));
  } catch (error: any) {
    console.error('Error fetching email accounts:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching email accounts' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();
    const body = await request.json();

    const label = String(body.label || '').trim();
    const emailAddress = String(body.emailAddress || '').trim().toLowerCase();
    const provider: EmailProvider = ['gmail', 'google_workspace', 'imap'].includes(body.provider)
      ? body.provider
      : 'gmail';
    const imapHost = String(body.imapHost || 'imap.gmail.com').trim();
    const imapPort = Number(body.imapPort || 993);
    const imapSecure = body.imapSecure !== false;
    const rawPassword = String(body.appPassword || '').replace(/\s+/g, '');

    if (!label || !emailAddress || !emailAddress.includes('@')) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tên gợi nhớ và địa chỉ email hợp lệ.' },
        { status: 400 }
      );
    }

    if (!rawPassword) {
      return NextResponse.json(
        { error: 'Vui lòng nhập App Password của tài khoản email.' },
        { status: 400 }
      );
    }

    // Verify IMAP connection before saving
    const testResult = await testImapConnection({
      emailAddress,
      password: rawPassword,
      host: imapHost,
      port: imapPort,
      secure: imapSecure,
      provider,
    });

    if (!testResult.ok) {
      return NextResponse.json(
        {
          error: `Kết nối IMAP thất bại: ${testResult.error}. Hãy kiểm tra lại địa chỉ email, App Password (16 ký tự) và đảm bảo đã bật IMAP trong cài đặt Gmail.`,
        },
        { status: 400 }
      );
    }

    let encryptedPassword: string;
    try {
      encryptedPassword = encryptSecret(rawPassword);
    } catch (cryptoErr: any) {
      return NextResponse.json(
        { error: cryptoErr?.message || 'Thiếu EMAIL_ENCRYPTION_KEY trong biến môi trường.' },
        { status: 500 }
      );
    }

    const res = await query(
      `INSERT INTO email_accounts (
        user_id, label, email_address, provider, imap_host, imap_port, imap_secure,
        encrypted_password, is_active, last_sync_status, last_sync_error, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, 'idle', '', NOW(), NOW())
      ON CONFLICT (user_id, email_address) DO UPDATE
      SET label = EXCLUDED.label,
          provider = EXCLUDED.provider,
          imap_host = EXCLUDED.imap_host,
          imap_port = EXCLUDED.imap_port,
          imap_secure = EXCLUDED.imap_secure,
          encrypted_password = EXCLUDED.encrypted_password,
          is_active = true,
          last_sync_error = '',
          updated_at = NOW()
      RETURNING id, label, email_address, provider, imap_host, imap_port, imap_secure,
                is_active, last_synced_at, last_sync_status, last_sync_error, created_at, updated_at`,
      [
        session.userId,
        label,
        emailAddress,
        provider,
        imapHost,
        imapPort,
        imapSecure,
        encryptedPassword,
      ]
    );

    return NextResponse.json(mapEmailAccountRow(res.rows[0]), { status: 201 });
  } catch (error: any) {
    console.error('Error saving email account:', error);
    return NextResponse.json(
      { error: 'Internal server error saving email account' },
      { status: 500 }
    );
  }
}
