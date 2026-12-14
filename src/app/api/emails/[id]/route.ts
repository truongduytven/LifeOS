import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapEmailItemRow, query } from '@/db';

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
    const emailId = Number(id);
    if (!emailId || Number.isNaN(emailId)) {
      return NextResponse.json({ error: 'Invalid email ID' }, { status: 400 });
    }

    const body = await request.json();
    const updates: string[] = [];
    const params: any[] = [];

    if (typeof body.isHandled === 'boolean') {
      params.push(body.isHandled);
      updates.push(`is_handled = $${params.length}`);
    }

    if (
      typeof body.importance === 'string' &&
      ['urgent', 'important', 'normal', 'low'].includes(body.importance)
    ) {
      params.push(body.importance);
      updates.push(`importance = $${params.length}`);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    params.push(emailId, session.userId);
    const res = await query(
      `UPDATE emails
       SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING *`,
      params
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Email not found' }, { status: 404 });
    }

    return NextResponse.json(mapEmailItemRow(res.rows[0]));
  } catch (error: any) {
    console.error('Error updating email:', error);
    return NextResponse.json(
      { error: 'Internal server error updating email' },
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
    const emailId = Number(id);
    if (!emailId || Number.isNaN(emailId)) {
      return NextResponse.json({ error: 'Invalid email ID' }, { status: 400 });
    }

    const res = await query(
      'DELETE FROM emails WHERE id = $1 AND user_id = $2 RETURNING id',
      [emailId, session.userId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Email not found' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: emailId });
  } catch (error: any) {
    console.error('Error deleting email:', error);
    return NextResponse.json(
      { error: 'Internal server error deleting email' },
      { status: 500 }
    );
  }
}
