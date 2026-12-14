import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapEmailItemRow, query } from '@/db';

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();

    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date'); // YYYY-MM-DD
    const importance = searchParams.get('importance') || 'important_only'; // important_only | all | urgent | important | normal | low
    const accountId = searchParams.get('accountId');
    const handled = searchParams.get('handled') || 'all'; // all | unhandled | handled
    const search = searchParams.get('search')?.trim();
    const limitParam = Math.min(Number(searchParams.get('limit') || 150), 300);

    let sql = `
      SELECT e.*, a.label as account_label, a.email_address as account_email, a.provider as account_provider
      FROM emails e
      LEFT JOIN email_accounts a ON a.id = e.account_id
      WHERE e.user_id = $1
    `;
    const params: any[] = [session.userId];

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      params.push(date);
      sql += ` AND e.received_date = $${params.length}`;
    }

    if (importance === 'important_only') {
      sql += ` AND e.importance IN ('urgent', 'important')`;
    } else if (['urgent', 'important', 'normal', 'low'].includes(importance)) {
      params.push(importance);
      sql += ` AND e.importance = $${params.length}`;
    }

    if (accountId && /^\d+$/.test(accountId)) {
      params.push(Number(accountId));
      sql += ` AND e.account_id = $${params.length}`;
    }

    if (handled === 'unhandled') {
      sql += ` AND e.is_handled = false`;
    } else if (handled === 'handled') {
      sql += ` AND e.is_handled = true`;
    }

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (e.subject ILIKE $${params.length} OR e.summary ILIKE $${params.length} OR e.sender_name ILIKE $${params.length} OR e.sender_email ILIKE $${params.length})`;
    }

    params.push(limitParam);
    sql += `
      ORDER BY
        e.received_date DESC,
        CASE e.importance
          WHEN 'urgent' THEN 1
          WHEN 'important' THEN 2
          WHEN 'normal' THEN 3
          WHEN 'low' THEN 4
          ELSE 5
        END,
        e.received_at DESC
      LIMIT $${params.length}
    `;

    const res = await query(sql, params);
    const emails = res.rows.map(mapEmailItemRow);

    // Daily summary over the last 30 days for quick day-by-day navigation
    const dailyRes = await query(
      `SELECT
         received_date as date,
         COUNT(*)::int as total,
         COUNT(*) FILTER (WHERE importance = 'urgent')::int as urgent_count,
         COUNT(*) FILTER (WHERE importance = 'important')::int as important_count,
         COUNT(*) FILTER (WHERE importance IN ('urgent', 'important') AND is_handled = false)::int as unhandled_important_count
       FROM emails
       WHERE user_id = $1
       GROUP BY received_date
       ORDER BY received_date DESC
       LIMIT 30`,
      [session.userId]
    );

    return NextResponse.json({
      emails,
      dailySummary: dailyRes.rows.map((r) => ({
        date: String(r.date),
        total: Number(r.total),
        urgentCount: Number(r.urgent_count),
        importantCount: Number(r.important_count),
        unhandledImportantCount: Number(r.unhandled_important_count),
      })),
    });
  } catch (error: any) {
    console.error('Error fetching emails:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching emails' },
      { status: 500 }
    );
  }
}
