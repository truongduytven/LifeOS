import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureTaskGroupTables, mapTaskGroupRow, query } from '@/db';

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTaskGroupTables();
    const res = await query(
      'SELECT * FROM task_groups WHERE user_id = $1 ORDER BY position ASC, id ASC',
      [session.userId]
    );

    return NextResponse.json(res.rows.map(mapTaskGroupRow));
  } catch (error: any) {
    console.error('Error fetching task groups:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching task groups' },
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

    await ensureTaskGroupTables();
    const body = await request.json();
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const color = String(body.color || '#1E5AA8').trim();

    if (!name) {
      return NextResponse.json(
        { error: 'Tên nhóm không được để trống' },
        { status: 400 }
      );
    }

    const posRes = await query(
      'SELECT COALESCE(MAX(position), -1)::int + 1 as next_pos FROM task_groups WHERE user_id = $1',
      [session.userId]
    );
    const nextPos = Number(posRes.rows[0]?.next_pos ?? 0);

    const res = await query(
      `INSERT INTO task_groups (user_id, name, description, color, position, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING *`,
      [session.userId, name.slice(0, 120), description, color.slice(0, 30), nextPos]
    );

    return NextResponse.json(mapTaskGroupRow(res.rows[0]), { status: 201 });
  } catch (error: any) {
    console.error('Error creating task group:', error);
    return NextResponse.json(
      { error: 'Internal server error creating task group' },
      { status: 500 }
    );
  }
}
