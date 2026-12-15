import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureTaskGroupTables, mapTaskGroupRow, query } from '@/db';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTaskGroupTables();
    const { id } = await params;
    const groupId = parseInt(id, 10);
    if (isNaN(groupId)) {
      return NextResponse.json({ error: 'Invalid group ID' }, { status: 400 });
    }

    const existingRes = await query(
      'SELECT * FROM task_groups WHERE id = $1 AND user_id = $2',
      [groupId, session.userId]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Group not found' }, { status: 404 });
    }
    const existing = existingRes.rows[0];

    const body = await request.json();
    const name =
      body.name !== undefined ? String(body.name).trim().slice(0, 120) : existing.name;
    const description =
      body.description !== undefined ? String(body.description).trim() : existing.description;
    const color =
      body.color !== undefined ? String(body.color).trim().slice(0, 30) : existing.color;
    const position =
      body.position !== undefined ? Number(body.position) : Number(existing.position);

    if (!name) {
      return NextResponse.json(
        { error: 'Tên nhóm không được để trống' },
        { status: 400 }
      );
    }

    const res = await query(
      `UPDATE task_groups
       SET name = $1, description = $2, color = $3, position = $4, updated_at = NOW()
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [name, description, color, position, groupId, session.userId]
    );

    return NextResponse.json(mapTaskGroupRow(res.rows[0]));
  } catch (error: any) {
    console.error('Error updating task group:', error);
    return NextResponse.json(
      { error: 'Internal server error updating task group' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTaskGroupTables();
    const { id } = await params;
    const groupId = parseInt(id, 10);
    if (isNaN(groupId)) {
      return NextResponse.json({ error: 'Invalid group ID' }, { status: 400 });
    }

    const res = await query(
      'DELETE FROM task_groups WHERE id = $1 AND user_id = $2 RETURNING id',
      [groupId, session.userId]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Group not found' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: groupId });
  } catch (error: any) {
    console.error('Error deleting task group:', error);
    return NextResponse.json(
      { error: 'Internal server error deleting task group' },
      { status: 500 }
    );
  }
}
