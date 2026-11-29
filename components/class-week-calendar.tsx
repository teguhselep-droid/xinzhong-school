"use client";

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { getClassData } from '@/components/class-forms';
import { todayJakarta } from '@/lib/student-fields';
import type { ClassWeekCalendar } from '@/lib/class-fields';

const days = ['Senin / 星期一', 'Selasa / 星期二', 'Rabu / 星期三', 'Kamis / 星期四', 'Jumat / 星期五', 'Sabtu / 星期六', 'Minggu / 星期日'];
const iso = (value: number) => new Date(value).toISOString().slice(0, 10);
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
type Entry = ClassWeekCalendar['entries'][number];

function RoomTimeline({ room, entries, midnight, search }: {
  room: string; entries: Entry[]; midnight: number; search: string;
}) {
  const laneEnds: number[] = [];
  const bookings = entries.map(entry => {
    const start = Math.max(0, (entry.startsAt - midnight) / 60);
    const end = Math.min(1440, (entry.endsAt - midnight) / 60);
    let lane = laneEnds.findIndex(last => last <= start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = end;
    return { entry, start, end, lane };
  });
  const gaps: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const booking of bookings) {
    if (booking.start > cursor) gaps.push({ start: cursor, end: booking.start });
    cursor = Math.max(cursor, booking.end);
  }
  if (cursor < 1440) gaps.push({ start: cursor, end: 1440 });
  const height = Math.max(1, laneEnds.length) * 64;
  return <div className="flex border-b" role="row" aria-label={room}>
    <div role="rowheader" className="sticky left-0 z-10 flex w-40 shrink-0 items-center border-r bg-background p-2 whitespace-normal">{room}</div>
    <div role="cell" className="relative flex-1" style={{ height }}>
      <div className="pointer-events-none absolute inset-0 grid grid-cols-24" aria-hidden="true">
        {Array.from({ length: 24 }, (_, hour) => <div key={hour} className="border-r" />)}
      </div>
      {gaps.map(gap => <div key={gap.start} className="absolute flex h-full items-center justify-center overflow-hidden text-xs text-muted-foreground"
        style={{ left: gap.start / 1440 * 100 + '%', width: (gap.end - gap.start) / 1440 * 100 + '%' }}
        aria-label={`${room} · ${clock(gap.start)}–${clock(gap.end)} · Kosong / 空闲`}
        title={`${clock(gap.start)}–${clock(gap.end)} · Kosong / 空闲`}>{gap.end - gap.start >= 60 ? 'Kosong / 空闲' : ''}</div>)}
      {bookings.map(({ entry, start, end, lane }) => {
        const match = !search.trim() || entry.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
        const conflict = bookings.some(other => other.entry.id !== entry.id && other.start < end && other.end > start);
        return <a key={entry.id} href={'/class-details?' + new URLSearchParams({ class: entry.classId })}
          className={match ? 'absolute overflow-hidden rounded border bg-secondary p-1 text-xs text-secondary-foreground hover:underline' :
            'absolute overflow-hidden rounded border bg-muted p-1 text-xs text-muted-foreground hover:underline'}
          style={{ left: start / 1440 * 100 + '%', width: (end - start) / 1440 * 100 + '%', top: lane * 64 + 2, height: 60 }}
          title={`${room} · ${clock(start)}–${clock(end)} · ${match ? entry.name : 'Terpakai / 占用'}${conflict ? ' · Bentrok / 冲突' : ''}`}>
          <span className="block whitespace-nowrap">{clock(start)}–{clock(end)}</span>
          <span className="block break-words whitespace-normal">{match ? entry.name : 'Terpakai / 占用'}</span>
          {conflict && <span className="block">Bentrok / 冲突</span>}
        </a>;
      })}
    </div>
  </div>;
}

export default function ClassWeekCalendarView({ initialDate, search }: { initialDate: string; search: string }) {
  const [date, setDate] = useState(initialDate);
  const parsed = new Date(date + 'T00:00:00Z');
  const monday = iso(parsed.getTime() - ((parsed.getUTCDay() + 6) % 7) * 86400000);
  const [result, setResult] = useState<{ start: string; data?: ClassWeekCalendar; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    getClassData<ClassWeekCalendar>({ view: 'week', start: monday }, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ start: monday, data });
    }).catch(error => { if (!controller.signal.aborted) setResult({ start: monday, error: error.message }); });
    return () => controller.abort();
  }, [monday]);
  const current = result?.start === monday ? result : undefined;
  const data = current?.data;
  const start = new Date(monday + 'T00:00:00Z').getTime();
  const rooms = [...(data?.rooms ?? []), ...(data?.entries.some(entry => entry.classroomId === null) ? [{ id: 0, name: 'Belum ditetapkan / 未指定教室' }] : [])];
  function move(amount: number) { setDate(iso(parsed.getTime() + amount * 7 * 86400000)); }
  return <div className="flex min-w-0 flex-col gap-3">
    <Field><FieldLabel htmlFor="class-calendar-week">Minggu / 周</FieldLabel>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Minggu sebelumnya / 上一周" disabled={date <= '2000-01-07'} onClick={() => move(-1)}><ChevronLeft /></Button>
        <Input id="class-calendar-week" type="date" min="2000-01-01" max="2099-12-31" value={date} onChange={event => {
          if (/^20\d{2}-\d{2}-\d{2}$/.test(event.target.value)) setDate(event.target.value);
        }} />
        <Button variant="outline" size="icon" aria-label="Minggu berikutnya / 下一周" disabled={date >= '2099-12-25'} onClick={() => move(1)}><ChevronRight /></Button>
        <Button variant="outline" onClick={() => setDate(todayJakarta())}>Hari ini / 今天</Button>
      </div>
    </Field>
    <p className="font-medium">{monday} – {iso(start + 6 * 86400000)}</p>
    {current?.error && <Alert variant="destructive"><AlertDescription>{current.error}</AlertDescription></Alert>}
    {!current && <div role="status">Memuat / 加载中…</div>}
    {data && <div className="max-h-[60vh] overflow-auto rounded border" role="region" aria-label="Jadwal mingguan ruang kelas / 教室周课表" tabIndex={0}>
      <div style={{ minWidth: 1600 }}>
        {days.map((label, index) => {
          const dayStart = start / 1000 + index * 86400, dayDate = iso(dayStart * 1000);
          return <section key={dayDate} aria-label={`${label} · ${dayDate}`}>
            <h3 className="sticky left-0 w-fit bg-background p-2 font-semibold">{label} · <time dateTime={dayDate}>{dayDate}</time></h3>
            <div role="table" aria-label={`${label} · ${dayDate}`}>
              <div role="row" className="flex border-y bg-muted text-xs">
                <div role="columnheader" className="sticky left-0 z-10 w-40 shrink-0 border-r bg-muted p-2">Ruang kelas / 教室</div>
                <div className="grid flex-1 grid-cols-24">{Array.from({ length: 24 }, (_, hour) =>
                  <div key={hour} role="columnheader" className="border-r p-1">{clock(hour * 60)}</div>)}</div>
              </div>
              {rooms.map(room => <RoomTimeline key={room.id} room={room.name} midnight={dayStart} search={search}
                entries={data.entries.filter(entry => (entry.classroomId ?? 0) === room.id && entry.startsAt < dayStart + 86400 && entry.endsAt > dayStart)} />)}
              {!rooms.length && <p className="p-2">Belum ada ruang kelas / 暂无教室</p>}
            </div>
          </section>;
        })}
      </div>
    </div>}
  </div>;
}
