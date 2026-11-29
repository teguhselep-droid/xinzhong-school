import { sql } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';
import { getDb } from '@/db';
import { current } from '@/lib/server-auth';
import { acceptsRequestOrigin } from '@/lib/request-origin';
import { canManageClasses } from '@/lib/class-fields';

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const forbidden = 'Akses ditolak / 无访问权限';
export async function GET(req: Request) {
  try {
    if (!await current(req)) return reply({ error: 'Silakan masuk / 请登录' }, 401);
    const db = getDb(), date = new URL(req.url).searchParams.get('date');
    const rooms = await db.all<{ id: number; name: string; revision: number }>(sql`select id, name, revision from classrooms order by name collate nocase, id`);
    if (!date) return reply({ rooms });
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(new Date(date).getTime()) || new Date(date).toISOString().slice(0, 10) !== date) {
      return reply({ error: 'Tanggal tidak valid / 日期无效' }, 400);
    }
    const bookings = await db.all(sql`
      select b.id, b.class_id as classId, r.id as classroomId, r.name as classroom,
        c.code, c.name, d.date, d.time, d.minutes, d.recorded_at as recordedAt,
        exists (select 1 from classroom_bookings x where x.id <> b.id and x.classroom_id = b.classroom_id
          and x.starts_at < b.ends_at and x.ends_at > b.starts_at) as conflict
      from classroom_bookings b join classrooms r on r.id = b.classroom_id
      join class_days d on d.id = b.id join classes c on c.id = b.class_id
      where b.starts_at < unixepoch(${date}, '+1 day') and b.ends_at > unixepoch(${date})
      order by b.starts_at, r.name, c.code, d.day_number
    `);
    return reply({ rooms, bookings });
  } catch { return reply({ error: 'Gagal memuat ruang kelas / 无法加载教室' }, 500); }
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    const staff = await current(req);
    if (!staff) return reply({ error: 'Silakan masuk / 请登录' }, 401);
    if (!canManageClasses(staff.role) || !acceptsRequestOrigin(req)) return reply({ error: forbidden }, 403);
    if (!req.headers.get('content-type')?.includes('application/json')) return reply({ error: 'Format tidak valid / 格式无效' }, 415);
    if (raw.length > 2000) return reply({ error: 'Data tidak valid / 数据无效' }, 400);
    const parsed = z.object({ id: z.number().int().positive().optional(), revision: z.number().int().nonnegative().optional(),
      name: z.string().trim().min(1).max(100) }).safeParse(JSON.parse(raw));
    if (!parsed.success) return reply({ error: 'Data tidak valid / 数据无效' }, 400);
    const data = parsed.data, db = getDb();
    const [old] = data.id ? await db.all<{ name: string; revision: number }>(sql`select name, revision from classrooms where id = ${data.id}`) : [];
    if (data.id && (!old || old.revision !== data.revision)) return reply({ error: 'Data berubah. Muat ulang. / 资料已更改，请刷新。' }, 409);
    if (old?.name === data.name) return reply({ saved: true });
    const now = new Date().toISOString();
    const mutation = data.id
      ? sql`update classrooms set name = ${data.name}, revision = revision + 1 where id = ${data.id} and revision = ${data.revision}`
      : sql`insert into classrooms (name, created_at, recorded_by) values (${data.name}, ${now}, ${staff.username})`;
    const audit = sql`insert into edit_history (edited_at, user_id, username, page, record_id, field, from_value, to_value)
      select ${now}, ${staff.id}, ${staff.username}, 'Ruang Kelas / 教室', ${String(data.id ?? data.name)},
        'Nama ruang kelas / 教室名称', ${old?.name ?? 'Belum diisi / 未填写'}, ${data.name} where changes() = 1`;
    const dialect = new SQLiteSyncDialect();
    const [result] = await db.$client.batch([mutation, audit].map(query => {
      const statement = dialect.sqlToQuery(query);
      return db.$client.prepare(statement.sql).bind(...statement.params);
    }));
    if (!result.meta.changes) return reply({ error: 'Data berubah. Muat ulang. / 资料已更改，请刷新。' }, 409);
    return reply({ saved: true }, data.id ? 200 : 201);
  } catch (error) {
    if (error instanceof SyntaxError) return reply({ error: 'Data tidak valid / 数据无效' }, 400);
    for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
      if (cause.message.includes('UNIQUE constraint')) return reply({ error: 'Nama ruang kelas sudah ada / 教室名称已存在' }, 409);
    }
    return reply({ error: 'Gagal menyimpan ruang kelas / 无法保存教室' }, 500);
  }
}
