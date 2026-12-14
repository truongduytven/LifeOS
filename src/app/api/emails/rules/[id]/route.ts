import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, query } from '@/db';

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
    const ruleId = Number(id);
    if (!ruleId || Number.isNaN(ruleId)) {
      return NextResponse.json({ error: 'Invalid rule ID' }, { status: 400 });
    }

    const res = await query(
      'DELETE FROM email_rules WHERE id = $1 AND user_id = $2 RETURNING id',
      [ruleId, session.userId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Rule not found' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: ruleId });
  } catch (error: any) {
    console.error('Error deleting email rule:', error);
    return NextResponse.json(
      { error: 'Internal server error deleting email rule' },
      { status: 500 }
    );
  }
}
