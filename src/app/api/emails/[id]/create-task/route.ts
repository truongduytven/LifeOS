import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ensureEmailTables, mapTaskRow, query } from '@/db';

export async function POST(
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

    const emailRes = await query(
      `SELECT e.*, a.label as account_label
       FROM emails e
       LEFT JOIN email_accounts a ON a.id = e.account_id
       WHERE e.id = $1 AND e.user_id = $2`,
      [emailId, session.userId]
    );

    if (emailRes.rows.length === 0) {
      return NextResponse.json({ error: 'Email not found' }, { status: 404 });
    }

    const email = emailRes.rows[0];
    const priority =
      email.importance === 'urgent'
        ? 'urgent'
        : email.importance === 'important'
        ? 'high'
        : 'medium';

    const descriptionLines = [
      `Từ: ${email.sender_name ? `${email.sender_name} <${email.sender_email}>` : email.sender_email}`,
      email.account_label ? `Tài khoản: ${email.account_label}` : '',
      email.summary ? `Tóm tắt: ${email.summary}` : '',
      email.original_url ? `Mở email gốc: ${email.original_url}` : '',
    ].filter(Boolean);

    const taskRes = await query(
      `INSERT INTO tasks (
        user_id, title, description, status, priority, due_date, tags, subtasks, created_at, updated_at
      ) VALUES ($1, $2, $3, 'todo', $4, NULL, $5, '[]'::jsonb, NOW(), NOW())
      RETURNING *`,
      [
        session.userId,
        `[Email] ${String(email.subject || '').slice(0, 240)}`,
        descriptionLines.join('\n'),
        priority,
        JSON.stringify(['email', email.category || 'general']),
      ]
    );

    const createdTask = mapTaskRow(taskRes.rows[0]);

    await query(
      'UPDATE emails SET linked_task_id = $1 WHERE id = $2 AND user_id = $3',
      [createdTask.id, emailId, session.userId]
    );

    return NextResponse.json({ task: createdTask, emailId }, { status: 201 });
  } catch (error: any) {
    console.error('Error creating task from email:', error);
    return NextResponse.json(
      { error: 'Internal server error creating task from email' },
      { status: 500 }
    );
  }
}
