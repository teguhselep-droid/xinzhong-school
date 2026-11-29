"use client";

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, ChevronLeft, ChevronRight, ClipboardPenLine, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import ClassWeekCalendarView from '@/components/class-week-calendar';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { todayJakarta } from '@/lib/student-fields';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AddMeetingDialog, ClassEditor, ClassLeaveDialog, classDate, classHours, getClassData, MeetingEditor, saveClassData } from '@/components/class-forms';
import {
  canManageClasses, classLeaveLabel, classPageSize, classPages, type AttendanceEntry, type AttendanceRecord, type ClassLeave,
  type ClassDay, type ClassRow, type ClassTeacher, type Enrollment, type ClassCalendarEntry,
} from '@/lib/class-fields';

type Detail = { group: ClassRow; days: ClassDay[]; roster: Enrollment[]; leaves: ClassLeave[] };
type Meeting = { day: ClassDay; roster: AttendanceEntry[] };
type Page<T> = { rows: T[]; total: number; page: number };
const detailLink = (id: string) => '/class-details?' + new URLSearchParams({ class: id });
const recordsLink = (id: string, day?: string, entry = false) => '/class-records?' +
  new URLSearchParams({ class: id, ...(day ? { day } : {}), ...(entry ? { entry: '1' } : {}) });
const empty = 'Belum ada data / 暂无资料';
const loadingText = 'Memuat / 加载中…';

function useClassData<T>(params: Record<string, string> | null, reload = 0) {
  const key = params ? JSON.stringify(params) : '';
  const [result, setResult] = useState<{ key: string; reload: number; data: T | null; error: string }>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getClassData<T>(JSON.parse(key), controller.signal)
        .then(data => { if (!controller.signal.aborted) setResult({ key, reload, data, error: '' }); })
        .catch(error => { if (!controller.signal.aborted) setResult({ key, reload, data: null, error: error.message }); });
    }, 100);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, reload]);
  return result?.key === key && result.reload === reload ? result : { data: null, error: '' };
}

function ErrorMessage({ message }: { message: string }) {
  return message ? <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert> : null;
}

function ClassTable({ labels, children, status }: { labels: string[]; children?: ReactNode; status?: string }) {
  return <Table>
    <TableHeader><TableRow>{labels.map((label, index) => <TableHead key={label || index} scope="col">
      {label.startsWith('!') ? <span className="sr-only">{label.slice(1)}</span> : label}
    </TableHead>)}</TableRow></TableHeader>
    <TableBody>{status ? <TableRow><TableCell colSpan={labels.length}><div className="table-state">{status}</div></TableCell></TableRow> : children}</TableBody>
  </Table>;
}

function Pagination({ result, change }: { result: Page<unknown> | null; change: (page: number) => void }) {
  const page = result?.page ?? 1;
  const pages = Math.max(1, Math.ceil((result?.total ?? 0) / classPageSize));
  return <CardFooter>
    <p>Halaman / 页 {page} / {pages}</p>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => change(page - 1)}>Sebelumnya / 上一页</Button>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => change(page + 1)}>Berikutnya / 下一页</Button>
    </div>
  </CardFooter>;
}

function Heading({ view, children }: { view: keyof typeof classPages; children?: ReactNode }) {
  const [id, zh] = classPages[view].split(' / ');
  return <div className="page-heading">
    <h1>{id}<span className="zh" lang="zh-Hans">{zh}</span></h1>
    {children && <div className="heading-actions">{children}</div>}
  </div>;
}

function SearchBox({ search, change }: { search: string; change: (search: string) => void }) {
  return <div className="filters pt-4">
    <Input value={search} onChange={event => change(event.target.value)} maxLength={150}
      aria-label="Cari / 搜索" placeholder="Cari / 搜索" />
  </div>;
}

function ClassScheduleCalendar({ close }: { close: () => void }) {
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [month, setMonth] = useState(todayJakarta().slice(0, 7));
  const [search, setSearch] = useState('');
  const result = useClassData<ClassCalendarEntry[]>(mode === 'month' && month ? { view: 'calendar', month, search } : null);
  const first = new Date((month || todayJakarta().slice(0, 7)) + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const dayCount = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const weeks = Math.ceil((offset + dayCount) / 7);
  const today = todayJakarta();
  const byDate = new Map<string, ClassCalendarEntry[]>();
  for (const entry of result.data ?? []) {
    const entries = byDate.get(entry.date) ?? [];
    entries.push(entry);
    byDate.set(entry.date, entries);
  }
  function moveMonth(change: number) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + change, 1));
    setMonth(date.toISOString().slice(0, 7));
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-6xl" showCloseButton={false} aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Kalender kelas / 课程日历</DialogTitle></DialogHeader>
      <ToggleGroup type="single" variant="outline" value={mode} aria-label="Tampilan kalender / 日历视图"
        onValueChange={value => { if (value === 'month' || value === 'week') setMode(value); }}>
        <ToggleGroupItem value="month">Bulanan / 月视图</ToggleGroupItem>
        <ToggleGroupItem value="week">Mingguan / 周视图</ToggleGroupItem>
      </ToggleGroup>
      <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {mode === 'month' && <Field>
          <FieldLabel htmlFor="class-calendar-month">Bulan / 月份</FieldLabel>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" disabled={month <= '2000-01'}
              aria-label="Bulan sebelumnya / 上个月" onClick={() => moveMonth(-1)}><ChevronLeft /></Button>
            <Input id="class-calendar-month" type="month" min="2000-01" max="2099-12" value={month}
              onChange={event => setMonth(event.target.value)} />
            <Button type="button" variant="outline" size="icon" disabled={month >= '2099-12'}
              aria-label="Bulan berikutnya / 下个月" onClick={() => moveMonth(1)}><ChevronRight /></Button>
          </div>
        </Field>}
        <Field>
          <FieldLabel htmlFor="class-calendar-search">Filter nama kelas / 筛选班级名称</FieldLabel>
          <Input id="class-calendar-search" maxLength={150} value={search}
            onChange={event => setSearch(event.target.value)} />
        </Field>
      </FieldGroup>
      <ErrorMessage message={result.error} />
      {mode === 'week' && <ClassWeekCalendarView search={search} initialDate={month === today.slice(0, 7) || !month ? today : month + '-01'} />}
      {mode === 'month' && month && <Table className="min-w-[700px] table-fixed" aria-label="Kalender kelas / 课程日历">
        <TableHeader><TableRow>{['Sen / 一', 'Sel / 二', 'Rab / 三', 'Kam / 四', 'Jum / 五', 'Sab / 六', 'Min / 日']
          .map(label => <TableHead key={label} scope="col" className="text-center">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{Array.from({ length: weeks }, (_, week) => <TableRow key={week}>
          {Array.from({ length: 7 }, (_, weekday) => {
            const day = week * 7 + weekday - offset + 1;
            const date = month + '-' + String(day).padStart(2, '0');
            return <TableCell key={weekday} className="h-28 border align-top whitespace-normal">
              {day > 0 && day <= dayCount && <div className="flex flex-col gap-2">
                <time dateTime={date} aria-current={date === today ? 'date' : undefined}
                  className={date === today ? 'font-bold text-primary' : 'text-muted-foreground'}>{day}</time>
                {(byDate.get(date) ?? []).map(entry => <a key={entry.id} href={detailLink(entry.classId)}
                  className="rounded border bg-secondary p-1 text-xs text-secondary-foreground hover:underline break-words">
                  <time>{entry.time}</time>{' · '}{entry.name}
                </a>)}
              </div>}
            </TableCell>;
          })}
        </TableRow>)}</TableBody>
      </Table>}
      {mode === 'month' && month && !result.data && !result.error && <div role="status">{loadingText}</div>}
      {mode === 'month' && result.data?.length === 0 && <div role="status">Tidak ada jadwal / 暂无课次</div>}
      <DialogFooter><Button type="button" variant="outline" onClick={close}>Tutup / 关闭</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function ClassList({ manager }: { manager: boolean }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState<'new' | ClassRow | null>(null);
  const list = useClassData<Page<ClassRow>>({ search, page: String(page) }, reload);
  const teachers = useClassData<ClassTeacher[]>(editor ? { view: 'teachers' } : null);
  const detail = useClassData<Detail>(editor && editor !== 'new' ? { view: 'detail', class: editor.id } : null, reload);
  const error = list.error || teachers.error || detail.error;
  return <>
    <Heading view="classes">
      <Button variant="outline" onClick={() => setCalendarOpen(true)}><CalendarDays data-icon="inline-start" />Kalender / 日历</Button>
      {manager && <Button onClick={() => setEditor('new')}>
      <Plus data-icon="inline-start" />Tambah kelas / 添加班级
    </Button>}</Heading>
    {calendarOpen && <ClassScheduleCalendar close={() => setCalendarOpen(false)} />}
    <ErrorMessage message={error} />
    <Card className="users-card student-table">
      <CardContent>
        <SearchBox search={search} change={value => { setSearch(value); setPage(1); }} />
        <ClassTable labels={[
          ...(manager ? ['!Edit / 编辑'] : []), '!Detail kelas / 班级详情', 'ID kelas / 班级编号', 'Nama kelas / 班级名称',
          'Guru default / 默认教师', 'Lokasi / 地点', 'Tgl mulai / 开始日期', 'Tgl selesai / 结束日期',
          'Jumlah hari kelas / 课次数', 'Jumlah Murid / 报名人数', 'Jumlah Kehadiran Terbaru / 最近出勤人数',
          'Tgl dicatat / 登记日期', 'Dicatat oleh / 登记人',
        ]} status={list.error ? empty : !list.data ? loadingText : !list.data.rows.length ? empty : undefined}>
          {list.data?.rows.map(group => <TableRow key={group.id}>
            {manager && <TableCell><Button variant="ghost" size="icon-sm" title="Edit / 编辑"
              aria-label={'Edit ' + group.name + ' / 编辑'} onClick={() => setEditor(group)}><Pencil /></Button></TableCell>}
            <TableCell><Button asChild variant="ghost" size="icon-sm">
              <a href={detailLink(group.id)} title="Detail kelas / 班级详情"
                aria-label={'Detail ' + group.name + ' / 班级详情'}><BookOpen /></a>
            </Button></TableCell>
            <TableCell>{group.code}</TableCell><TableCell>{group.name}</TableCell>
            <TableCell>{group.teacher}</TableCell><TableCell>{group.location}</TableCell>
            <TableCell>{classDate(group.start)}</TableCell><TableCell>{classDate(group.finish)}</TableCell>
            <TableCell>{group.dayCount}</TableCell><TableCell>{group.studentCount}</TableCell>
            <TableCell>{group.latestAttendance ?? '—'}</TableCell>
            <TableCell>{classDate(group.createdAt)}</TableCell><TableCell>{group.recordedBy ?? '—'}</TableCell>
          </TableRow>)}
        </ClassTable>
      </CardContent>
      <Pagination result={list.data} change={setPage} />
    </Card>
    {editor && teachers.data && (editor === 'new' || detail.data) && <ClassEditor
      group={editor === 'new' ? undefined : detail.data?.group} roster={detail.data?.roster ?? []} teachers={teachers.data}
      close={() => setEditor(null)} saved={() => {
        setEditor(null);
        setReload(value => value + 1);
        toast.success('Kelas disimpan / 班级已保存');
      }} />}
  </>;
}

function ClassDetail({ id, manager, supervisor }: { id: string; manager: boolean; supervisor: boolean }) {
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<ClassDay | null>(null);
  const [adding, setAdding] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [removing, setRemoving] = useState<ClassDay | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const detail = useClassData<Detail>({ view: 'detail', class: id }, reload);
  const teachers = useClassData<ClassTeacher[]>(editing ? { view: 'teachers' } : null);
  const group = detail.data?.group;
  function refreshSchedule(message: string) {
    setReload(value => value + 1);
    toast.success(message);
  }
  async function removeMeeting() {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    setRemoveError('');
    try {
      await saveClassData({ action: 'remove-day', classId: id, id: removing.id, revision: removing.revision });
      setRemoving(null);
      refreshSchedule('Jadwal dihapus / 课次已删除');
    } catch (error) {
      setRemoveError((error as Error).message);
    } finally {
      setRemoveBusy(false);
    }
  }
  return <>
    <Heading view="detail">
      <Button asChild variant="outline"><a href="/classes"><ArrowLeft data-icon="inline-start" />Data Kelas / 班级资料</a></Button>
      {group && <Button asChild variant="outline"><a href={recordsLink(group.id)}>Record Kelas / 课堂记录</a></Button>}
      {manager && group && <Button onClick={() => setAdding(true)}><Plus data-icon="inline-start" />Tambah jadwal / 添加课次</Button>}
      {manager && group && <Button variant="outline" onClick={() => setLeaveOpen(true)}>Cuti murid / 学生暂停上课</Button>}
    </Heading>
    <ErrorMessage message={detail.error || teachers.error} />
    {group && <h2 className="mb-3 text-base font-semibold text-white">{group.code} · {group.name}</h2>}
    <Card className="users-card student-table">
      <CardContent>
        <ClassTable labels={[
          '!Aksi / 操作', 'ID hari kelas / 课次编号', 'Tanggal / 日期', 'Jam / 时间', 'Jumlah jam / 小时数',
          'Guru / 教师', 'Lokasi / 地点', 'Jumlah kehadiran / 出勤人数',
        ]} status={detail.error ? empty : !group ? loadingText : !detail.data?.days.length ? empty : undefined}>
          {group && detail.data?.days.map(day => <TableRow key={day.id}>
            <TableCell><div className="flex gap-1">
              {manager && !day.recordedAt && <Button variant="ghost" size="icon-sm" onClick={() => setEditing(day)}
                title="Edit jadwal / 编辑课次" aria-label={'Edit jadwal ' + day.code + ' / 编辑课次'}><Pencil /></Button>}
              {day.canRemove && <Button variant="ghost" size="icon-sm" onClick={() => { setRemoveError(''); setRemoving(day); }}
                title="Hapus jadwal / 删除课次" aria-label={'Hapus jadwal ' + day.code + ' / 删除课次'}><Trash2 /></Button>}
              {day.canRecord && <Button asChild variant="ghost" size="icon-sm">
                <a href={recordsLink(group.id, day.id, true)} title="Catat kelas / 记录课堂"
                  aria-label={'Catat kelas ' + day.code + ' / 记录课堂'}><ClipboardPenLine /></a>
              </Button>}
              {day.recordedAt && <Button asChild variant="ghost" size="icon-sm">
                <a href={recordsLink(group.id, day.id)} title="Lihat record / 查看记录"
                  aria-label={'Lihat record ' + day.code + ' / 查看记录'}><BookOpen /></a>
              </Button>}
            </div></TableCell>
            <TableCell>{day.code}</TableCell><TableCell>{classDate(day.date)}</TableCell><TableCell>{day.time}</TableCell>
            <TableCell>{classHours(day.minutes)}</TableCell><TableCell>{day.teacher}</TableCell>
            <TableCell>{day.location}</TableCell><TableCell>{day.attendance ?? '—'}</TableCell>
          </TableRow>)}
        </ClassTable>
      </CardContent>
    </Card>
    {editing && group && teachers.data && <MeetingEditor group={group} day={editing} teachers={teachers.data}
      close={() => setEditing(null)} saved={() => {
        setEditing(null);
        refreshSchedule('Jadwal disimpan / 课次已保存');
      }} />}
    {adding && <AddMeetingDialog classId={id} close={() => setAdding(false)} saved={() => {
      setAdding(false);
      refreshSchedule('Jadwal ditambahkan / 课次已添加');
    }} />}
    {leaveOpen && detail.data && <ClassLeaveDialog classId={id} supervisor={supervisor} roster={detail.data.roster} leaves={detail.data.leaves}
      close={() => setLeaveOpen(false)} saved={() => {
        setLeaveOpen(false);
        refreshSchedule('Cuti disimpan / 暂停上课记录已保存');
      }} />}
    {removing && <AlertDialog open onOpenChange={open => { if (!open && !removeBusy) setRemoving(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Hapus jadwal? / 删除课次？</AlertDialogTitle>
          <AlertDialogDescription>{removing.code} · {classDate(removing.date)} · {removing.time}</AlertDialogDescription>
        </AlertDialogHeader>
        <ErrorMessage message={removeError} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removeBusy}>Batal / 取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={removeBusy} onClick={event => {
            event.preventDefault();
            void removeMeeting();
          }}>Hapus / 删除</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </>;
}

function ClassRecords({ params }: { params: URLSearchParams }) {
  const groupId = params.get('class') ?? '';
  const dayId = params.get('day') ?? '';
  const [editing, setEditing] = useState(params.get('entry') === '1');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const records = useClassData<Page<AttendanceRecord>>({ view: 'records', class: groupId, day: dayId, search, page: String(page) }, reload);
  const detail = useClassData<Detail>(groupId ? { view: 'detail', class: groupId } : null, reload);
  const meeting = useClassData<Meeting>(editing && dayId ? { view: 'meeting', class: groupId, day: dayId } : null, reload);
  const teachers = useClassData<ClassTeacher[]>(editing ? { view: 'teachers' } : null);
  const day = detail.data?.days.find(day => day.id === dayId);
  return <>
    <Heading view="records">
      <Button asChild variant="outline"><a href={groupId ? detailLink(groupId) : '/classes'}>
        <ArrowLeft data-icon="inline-start" />{groupId ? 'Detail Kelas / 班级详情' : 'Data Kelas / 班级资料'}
      </a></Button>
      {day?.canRecord && <Button onClick={() => setEditing(true)}>
        <ClipboardPenLine data-icon="inline-start" />Catat kelas / 记录课堂
      </Button>}
    </Heading>
    {detail.data && <h2 className="mb-3 text-base font-semibold text-white">
      {day?.code ?? detail.data.group.code} · {detail.data.group.name}
    </h2>}
    <ErrorMessage message={records.error || detail.error || meeting.error || teachers.error} />
    <Card className="users-card student-table">
      <CardContent>
        <SearchBox search={search} change={value => { setSearch(value); setPage(1); }} />
        <ClassTable labels={[
          'ID hari kelas / 课次编号', 'Kelas / 班级', 'Tanggal / 日期', 'Jam / 时间', 'Jumlah jam / 小时数',
          'Guru / 教师', 'Murid / 学生', 'Kehadiran / 出勤', 'Catatan / 备注',
        ]} status={records.error ? empty : !records.data ? loadingText : !records.data.rows.length ? empty : undefined}>
          {records.data?.rows.map(row => <TableRow key={row.dayId + ':' + row.assignmentId}>
            <TableCell><a className="underline" href={recordsLink(row.classId, row.dayId)}>{row.code}</a></TableCell>
            <TableCell>{row.className}</TableCell><TableCell>{classDate(row.date)}</TableCell><TableCell>{row.time}</TableCell>
            <TableCell>{classHours(row.minutes)}</TableCell><TableCell>{row.teacher}</TableCell><TableCell>{row.student}</TableCell>
            <TableCell>{row.onLeave ? classLeaveLabel : row.present ? 'Hadir / 出勤' : 'Tidak hadir / 缺席'}</TableCell>
            <TableCell className="long-cell">{row.notes || '—'}</TableCell>
          </TableRow>)}
        </ClassTable>
      </CardContent>
      <Pagination result={records.data} change={setPage} />
    </Card>
    {editing && detail.data && meeting.data && teachers.data && <MeetingEditor
      group={detail.data.group} day={meeting.data.day} roster={meeting.data.roster} teachers={teachers.data}
      close={() => setEditing(false)} saved={() => {
        setEditing(false);
        setReload(value => value + 1);
        toast.success('Kehadiran disimpan / 出勤已保存');
      }} />}
  </>;
}

export default function ClassWorkspace({ role, view }: { role: string; view: keyof typeof classPages }) {
  const [params, setParams] = useState<URLSearchParams>();
  useEffect(() => { setParams(new URLSearchParams(window.location.search)); }, []);
  const manager = canManageClasses(role);
  return <main className="workspace student-workspace">
    {view === 'classes' ? <ClassList manager={manager} /> :
      !params ? <Heading view={view} /> :
      view === 'detail' ? <ClassDetail id={params.get('class') ?? ''} manager={manager} supervisor={role === 'supervisor'} /> : <ClassRecords params={params} />}
  </main>;
}
