import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { syncAllActiveUsers, syncEmailAccountsForUser } from '@/lib/email/sync';

export const maxDuration = 60;

function isValidCronRequest(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = request.headers.get('authorization');
  return authHeader === `Bearer ${cronSecret}`;
}

// Called by Vercel Cron (GET with Authorization: Bearer CRON_SECRET)
export async function GET(request: NextRequest) {
  try {
    if (isValidCronRequest(request)) {
      const result = await syncAllActiveUsers();
      return NextResponse.json({ mode: 'cron', ...result });
    }

    // Fallback: allow authenticated user to trigger sync via GET if needed
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await syncEmailAccountsForUser(session.userId);
    return NextResponse.json({ mode: 'user', ...result });
  } catch (error: any) {
    console.error('Error in GET /api/emails/sync:', error);
    return NextResponse.json(
      { error: error?.message || 'Internal server error syncing emails' },
      { status: 500 }
    );
  }
}

// Called by UI (manual "Quét ngay" or auto-sync on page open)
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let accountId: number | undefined;
    let minIntervalMinutes: number | undefined;
    try {
      const body = await request.json();
      if (body?.accountId) accountId = Number(body.accountId);
      if (body?.minIntervalMinutes) minIntervalMinutes = Number(body.minIntervalMinutes);
    } catch {
      // Empty body is fine
    }

    const result = await syncEmailAccountsForUser(session.userId, {
      accountId,
      minIntervalMinutes,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Error in POST /api/emails/sync:', error);
    return NextResponse.json(
      { error: error?.message || 'Internal server error syncing emails' },
      { status: 500 }
    );
  }
}
