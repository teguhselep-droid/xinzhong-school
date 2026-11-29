"use client";

import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { canManageClasses } from '@/lib/class-fields';
import { todayJakarta } from '@/lib/student-fields';

export type Classroom = { id: number; name: string; revision: number };
type Booking = { id: string; classId: string; classroomId: number; classroom: string; code: string; name: string;
  date: string; time: string; minutes: number; recordedAt: string | null; conflict: number };
type RoomData = { rooms: Classroom[]; bookings?: Booking[] };
async function request(date: string, signal?: AbortSignal): Promise<RoomData> {
  const response = await fetch('/api/classrooms?' + new URLSearchParams({ date }), { cache: 'no-store', signal });
  const data = await response.json() as RoomData & { error?: string };
  if (!response.ok) throw new Error(data.error);
  return data;
}
function Pages({ page, total, change }: { page: number; total: number; change: (page: number) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <span>Halaman / 页 {page} / {Math.max(1, Math.ceil(total / 10))}</span>
    <div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => change(page - 1)}>Sebelumnya / 上一页</Button>
      <Button variant="outline" disabled={page * 10 >= total} onClick={() => change(page + 1)}>Berikutnya / 下一页</Button></div>
  </div>;
}
export default function ClassroomWorkspace({ role }: { role: string }) {
  const [date, setDate] = useState(todayJakarta), [filter, setFilter] = useState('');
  const [data, setData] = useState<RoomData>(), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Classroom | 'new' | null>(null), [name, setName] = useState('');
  const [busy, setBusy] = useState(false), [saveError, setSaveError] = useState('');
  const [page, setPage] = useState(1), [schedulePage, setSchedulePage] = useState(1);
  const manager = canManageClasses(role);
  useEffect(() => {
    const controller = new AbortController();
    request(date, controller.signal).then(result => { setData(result); setError(''); }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [date, reload]);
  const rooms = data?.rooms ?? [], bookings = (data?.bookings ?? []).filter(row => !filter || row.classroomId === Number(filter));
  function edit(room: Classroom | 'new') { setEditing(room); setName(room === 'new' ? '' : room.name); setSaveError(''); }
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy || !editing) return;
    setBusy(true); setSaveError('');
    try {
      const response = await fetch('/api/classrooms', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(editing === 'new' ? {} : { id: editing.id, revision: editing.revision }), name }) });
      const result = await response.json() as { error?: string }; if (!response.ok) throw new Error(result.error);
      setEditing(null); setReload(value => value + 1); toast.success('Ruang kelas disimpan / 教室已保存');
    } catch (error) { setSaveError((error as Error).message); } finally { setBusy(false); }
  }
  const endTime = (row: Booking) => {
    const total = Number(row.time.slice(0, 2)) * 60 + Number(row.time.slice(3)) + row.minutes;
    return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}${total >= 1440 ? ' (+1)' : ''}`;
  };
  return <main className="workspace student-workspace">
    <div className="page-heading"><h1>Ruang Kelas <span lang="zh-Hans">教室</span></h1>
      {manager && <Button onClick={() => edit('new')}><Plus data-icon="inline-start" />Tambah ruang kelas / 添加教室</Button>}</div>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <Card><CardHeader><CardTitle>Daftar ruang kelas / 教室列表</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">
      <Table><TableHeader><TableRow>{manager && <TableHead>Edit / 编辑</TableHead>}<TableHead>Nama ruang kelas / 教室名称</TableHead></TableRow></TableHeader>
        <TableBody>{rooms.slice((page - 1) * 10, page * 10).map(room => <TableRow key={room.id}>
          {manager && <TableCell><Button size="icon-sm" variant="ghost" aria-label={'Edit / 编辑 · ' + room.name} onClick={() => edit(room)}><Pencil /></Button></TableCell>}
          <TableCell>{room.name}</TableCell></TableRow>)}{!rooms.length && <TableRow><TableCell colSpan={2}>{data ? 'Belum ada data / 暂无资料' : 'Memuat / 加载中…'}</TableCell></TableRow>}</TableBody></Table>
      <Pages page={page} total={rooms.length} change={setPage} /></CardContent></Card>
    <Card><CardHeader><CardTitle>Jadwal ruang kelas / 教室课表</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">
      <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Field><FieldLabel htmlFor="room-date">Tanggal / 日期</FieldLabel>
        <Input id="room-date" type="date" required value={date} onChange={event => { if (event.target.value) { setDate(event.target.value); setSchedulePage(1); } }} /></Field>
        <Field><FieldLabel htmlFor="room-filter">Ruang kelas / 教室</FieldLabel><NativeSelect id="room-filter" value={filter} onChange={event => { setFilter(event.target.value); setSchedulePage(1); }}>
          <NativeSelectOption value="">Semua ruang kelas / 全部教室</NativeSelectOption>{rooms.map(room => <NativeSelectOption key={room.id} value={room.id}>{room.name}</NativeSelectOption>)}</NativeSelect></Field></FieldGroup>
      <Table><TableHeader><TableRow><TableHead>Ruang kelas / 教室</TableHead><TableHead>Kelas / 班级</TableHead>
        <TableHead>Tanggal / 日期</TableHead><TableHead>Waktu / 时间</TableHead><TableHead>Status / 状态</TableHead></TableRow></TableHeader>
        <TableBody>{bookings.slice((schedulePage - 1) * 10, schedulePage * 10).map(row => <TableRow key={row.id}>
          <TableCell>{row.classroom}</TableCell><TableCell><a href={'/class-details?' + new URLSearchParams({ class: row.classId })}>{row.code} · {row.name}</a></TableCell>
          <TableCell>{row.date}</TableCell><TableCell>{row.time} – {endTime(row)}</TableCell>
          <TableCell>{row.conflict ? 'Bentrok / 冲突' : row.recordedAt ? 'Tercatat / 已记录' : 'Terjadwal / 已排课'}</TableCell></TableRow>)}
          {!bookings.length && <TableRow><TableCell colSpan={5}>Belum ada jadwal / 暂无课次</TableCell></TableRow>}</TableBody></Table>
      <Pages page={schedulePage} total={bookings.length} change={setSchedulePage} /></CardContent></Card>
    {editing && <Dialog open onOpenChange={open => { if (!open && !busy) setEditing(null); }}><DialogContent aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{editing === 'new' ? 'Tambah ruang kelas / 添加教室' : 'Edit ruang kelas / 编辑教室'}</DialogTitle></DialogHeader>
      <form onSubmit={save}><FieldGroup><Field><FieldLabel htmlFor="room-name">Nama ruang kelas (wajib) / 教室名称（必填）</FieldLabel>
        <Input id="room-name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></Field>
        {saveError && <Alert variant="destructive"><AlertDescription>{saveError}</AlertDescription></Alert>}
        <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Batal / 取消</Button>
          <Button type="submit" disabled={busy}>Simpan / 保存</Button></DialogFooter></FieldGroup></form>
    </DialogContent></Dialog>}
  </main>;
}
