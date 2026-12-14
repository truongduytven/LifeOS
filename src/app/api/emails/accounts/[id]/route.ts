import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapEmailAccountRow, query } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import { testImapConnection } from '@/lib/email/imap';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();
    const { id } = await context.params;
    const accountId = Number(id);
    if (!accountId || Number.isNaN(accountId)) {
      return NextResponse.json({ error: 'Invalid account ID' }, { status: 400 });
    }

    const existingRes = await query(
      'SELECT * FROM email_accounts WHERE id = $1 AND user_id = $2',
      [accountId, session.userId]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    const existing = existingRes.rows[0];

    const body = await request.json();
    const updates: string[] = [];
    const params: any[] = [];

    if (typeof body.label === 'string' && body.label.trim()) {
      params.push(body.label.trim());
      updates.push(`label = $${params.length}`);
    }

    if (typeof body.isActive === 'boolean') {
      params.push(body.isActive);
      updates.push(`is_active = $${params.length}`);
    }

    if (typeof body.appPassword === 'string' && body.appPassword.replace(/\s+/g, '')) {
      const cleanPass = body.appPassword.replace(/\s+/g, '');
      const testRes = await testImapConnection({
        emailAddress: existing.email_address,
        password: cleanPass,
        host: existing.imap_host,
        port: Number(existing.imap_port),
        secure: existing.imap_secure !== false,
        provider: existing.provider,
      });
      if (!testRes.ok) {
        return NextResponse.json(
          { error: `Kết nối IMAP thất bại: ${testRes.error}` },
          { status: 400 }
        );
      }
      params.push(encryptSecret(cleanPass));
      updates.push(`encrypted_password = $${params.length}`);
      updates.push(`last_sync_error = ''`);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    updates.push('updated_at = NOW()');
    params.push(accountId, session.userId);

    const res = await query(
      `UPDATE email_accounts
       SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING id, label, email_address, provider, imap_host, imap_port, imap_secure,
                 is_active, last_synced_at, last_sync_status, last_sync_error, created_at, updated_at`,
      params
    );

    return NextResponse.json(mapEmailAccountRow(res.rows[0]));
  } catch (error: any) {
    console.error('Error updating email account:', error);
    return NextResponse.json(
      { error: 'Internal server error updating email account' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();
    const { id } = await context.params;
    const accountId = Number(id);
    if (!accountId || Number.isNaN(accountId)) {
      return NextResponse.json({ error: 'Invalid account ID' }, { status: 400 });
    }

    const res = await query(
      'DELETE FROM email_accounts WHERE id = $1 AND user_id = $2 RETURNING id',
      [accountId, session.userId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: accountId });
  } catch (error: any) {
    console.error('Error deleting email account:', error);
    return NextResponse.json(
      { error: 'Internal server error deleting email account' },
      { status: 500 }
    );
  }
}
