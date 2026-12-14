import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapEmailRuleRow, query } from '@/db';

const VALID_RULE_TYPES = new Set([
  'vip_sender',
  'vip_domain',
  'keyword',
  'ignore_sender',
  'ignore_domain',
]);

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureEmailTables();
    const res = await query(
      'SELECT * FROM email_rules WHERE user_id = $1 ORDER BY created_at DESC',
      [session.userId]
    );

    return NextResponse.json(res.rows.map(mapEmailRuleRow));
  } catch (error: any) {
    console.error('Error fetching email rules:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching email rules' },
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
    const ruleType = String(body.ruleType || '');
    const pattern = String(body.pattern || '').trim();
    const note = String(body.note || '').trim().slice(0, 250);

    if (!VALID_RULE_TYPES.has(ruleType) || !pattern) {
      return NextResponse.json(
        { error: 'Loại quy tắc hoặc giá trị không hợp lệ.' },
        { status: 400 }
      );
    }

    const isIgnore = ruleType === 'ignore_sender' || ruleType === 'ignore_domain';
    const targetImportance = isIgnore
      ? 'low'
      : body.targetImportance === 'urgent'
      ? 'urgent'
      : 'important';

    const res = await query(
      `INSERT INTO email_rules (user_id, rule_type, pattern, target_importance, note, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       RETURNING *`,
      [session.userId, ruleType, pattern, targetImportance, note]
    );

    return NextResponse.json(mapEmailRuleRow(res.rows[0]), { status: 201 });
  } catch (error: any) {
    console.error('Error creating email rule:', error);
    return NextResponse.json(
      { error: 'Internal server error creating email rule' },
      { status: 500 }
    );
  }
}
