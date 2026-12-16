import { useWorkspaceRefresh } from '../../realtime/workspace';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CustomerTask as Task, CustomerTaskGroup, Priority } from '@ticktock/shared-types/customer';
import { isCalendarDay, shiftReminder, todayInZone } from '../local/repeat';
import { useTaskStore } from '../../store/TaskStore';
import { useAuth } from '../../store/AuthStore';
import { useWorkspace } from '../workspace';
import { tr } from '../language';
import { readPicture } from '../local/photos';
import type { Backup } from '../local/model';
import { storePhoto, WorkspacePicture } from './WorkspacePhotos';
import { CalendarPicker, TaskDialog, TaskPriority, TaskSchedule, scheduleLabel } from './TaskSchedule';
import { SettingsDropdown } from './SettingsDropdown';
import { collapseDuration, expandEditor, reverseMotion } from './editorMotion';
import { DrawerIcon } from './DrawerIcon';

type Fields = Pick<Task, 'title' | 'date' | 'priority' | 'groupId' | 'content' | 'tags' | 'attachments' | 'subtasks'
  | 'repeat' | 'repeatDays' | 'repeatAnchor' | 'scheduleZone' | 'reminder'>;
const quadrants = { high: 'q1', medium: 'q2', low: 'q3', none: 'q4' };

function initialFields(task?: Task, priority: Priority = 'none', groupId?: string): Fields {
  const legacy = task?.tags.find(tag => tag.startsWith('_quadrant:'));
  const inferred = (Object.keys(quadrants) as Priority[]).find(key => legacy === '_quadrant:' + quadrants[key]);
  return {
    title: task?.title ?? '', content: task?.content ?? '', date: task ? task.date || '' : todayInZone(),
    priority: task ? (task.priority === 'none' && inferred ? inferred : task.priority) : priority,
    groupId: task?.groupId ?? groupId ?? null, tags: task?.tags.filter(tag => !tag.startsWith('_quadrant:')) ?? [],
    attachments: task?.attachments ?? [], subtasks: task?.subtasks ?? [],
    repeat: task?.repeat ?? 'none', repeatDays: task?.repeatDays ?? 0, repeatAnchor: task?.repeatAnchor ?? null,
    scheduleZone: task?.scheduleZone ?? null, reminder: task?.reminder ?? '',
  };
}

function storedTags(fields: Fields) {
  return [...fields.tags, '_quadrant:' + quadrants[fields.priority]];
}

function useEditor(task?: Task, priority?: Priority, groupId?: string) {
  const { saveTask, addTask } = useTaskStore();
  const [fields, setFields] = useState(() => initialFields(task, priority, groupId));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pictures, setPictures] = useState<Backup['images']>([]);
  const persisted = useRef(fields);
  const latest = useRef(fields);
  const queue = useRef(Promise.resolve(true));
  const lock = useRef(false);
  const id = task?.id;

  const observedTask = useRef(task);
  // Do not replace a draft, its cursor, or edits queued behind a write with a socket echo.
  useEffect(() => {
    if (observedTask.current === task) return;
    observedTask.current = task;
    if (!task || saving || uploading || latest.current !== persisted.current) return;
    const next = initialFields(task);
    if (JSON.stringify(next) === JSON.stringify(latest.current)) return;
    persisted.current = latest.current = next;
    setFields(next);
  }, [task, saving, uploading]);

  // Serialize edits and diff against the last acknowledgement, including after a failed write.
  const flush = useCallback(() => {
    if (!id) return Promise.resolve(true);
    const snapshot = latest.current;
    const commit = async () => {
      const before = persisted.current;
      const patch: Partial<Task> = {};
      for (const key of Object.keys(snapshot) as (keyof Fields)[]) {
        if (snapshot[key] !== before[key]) Object.assign(patch, { [key]: snapshot[key] });
      }
      if (patch.title !== undefined) {
        if (!patch.title.trim()) delete patch.title;
        else patch.title = patch.title.trim();
      }
      if (!Object.keys(patch).length) return true;
      if (patch.priority || patch.tags) patch.tags = storedTags(snapshot);
      if (patch.reminder !== undefined) patch.reminderFired = false;
      setSaving(true);
      const ok = await saveTask(id, patch);
      if (ok) persisted.current = snapshot.title.trim() ? snapshot : { ...snapshot, title: before.title };
      setError(ok ? '' : tr('自动保存失败'));
      setSaving(false);
      return ok;
    };
    queue.current = queue.current.then(commit, commit);
    return queue.current;
  }, [id, saveTask]);

  useEffect(() => {
    if (!id || fields === persisted.current || !fields.title.trim()) return;
    const timer = window.setTimeout(flush, 500);
    return () => clearTimeout(timer);
  }, [fields, flush, id]);
  useEffect(() => {
    if (!id) return;
    const savePending = () => { void flush(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') savePending(); };
    window.addEventListener('popstate', savePending);
    window.addEventListener('pagehide', savePending);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('popstate', savePending);
      window.removeEventListener('pagehide', savePending);
      document.removeEventListener('visibilitychange', onVisibility);
      savePending();
    };
  }, [flush, id]);

  function change(patch: Partial<Fields>) {
    const current = latest.current;
    if (patch.date && current.date !== patch.date) {
      patch.repeatAnchor = null;
      if (isCalendarDay(current.date) && current.reminder) {
        patch.reminder = shiftReminder(current.reminder, current.date, patch.date, current.scheduleZone) ?? '';
      }
    }
    latest.current = { ...current, ...patch };
    setFields(latest.current);
  }
  async function submit(done: () => void) {
    if (lock.current || uploading || !fields.title.trim()) return;
    lock.current = true;
    setError('');
    try {
      if (id) {
        if (await flush()) done();
        return;
      }
      setSaving(true);
      const { title, groupId, ...values } = fields;
      const localPictures = pictures.filter(pic => values.attachments?.includes(pic.id));
      const result = await addTask(title.trim(), groupId || '', { ...values, tags: storedTags(fields), localPictures });
      if (result) done();
      else setError(tr('保存失败，请重试'));
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }
  return { fields, change, saving, uploading, setUploading, pictures, setPictures, error, setError, submit, flush };
}

type Editor = ReturnType<typeof useEditor>;

function FocusSummary({ task, start }: { task: Task; start: () => void }) {
  const { client } = useWorkspace();
  const [text, setText] = useState(tr('正在读取专注记录…'));
  const [revisionKey, setRevisionKey] = useState(0);
  useWorkspaceRefresh(['focus-sessions'], () => setRevisionKey(n => n + 1));
  useEffect(() => {
    let revision = 0;
    const reload = () => {
      const current = ++revision;
      client.get('/focus-sessions/summary?taskId=' + encodeURIComponent(task.id), { silent: true }).then(({ data }) => {
        if (current === revision) setText(tr('累计专注 {0} 分钟 · {1} 次', Math.floor(data.seconds / 60), data.sessions));
      }).catch(() => { if (!revisionKey && current === revision) setText(tr('暂时无法读取专注记录')); });
    };
    reload();
    window.addEventListener('ticktock:focus-history', reload);
    return () => {
      revision++;
      window.removeEventListener('ticktock:focus-history', reload);
    };
  }, [client, task.id, revisionKey]);
  return <section><div className="task-focus-summary">
    {!task.completed && <button onClick={start}><DrawerIcon name="play" size={16} />{tr('进入专注')}</button>}
    <p>{text}</p>
  </div></section>;
}

function Attachments({ editor, draft }: { editor: Editor; draft: boolean }) {
  const { fields, change, pictures, setPictures, uploading, setUploading, setError } = editor;
  const { profileId } = useWorkspace();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<File[]>([]);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const attachments = fields.attachments ?? [];
  async function upload(files: File[]) {
    if (!files.length || uploading) return;
    if (files.length + attachments.length > 100) { setError(tr('最多添加 100 张图片')); return; }
    setUploading(true);
    setError('');
    try {
      const ids = new Set<string>(attachments);
      const localPictures: Backup['images'] = [];
      for (const file of files) {
        if (draft && profileId) {
          const picture = await readPicture(file);
          localPictures.push(picture);
          ids.add(picture.id);
        } else ids.add(await storePhoto(file, profileId, user));
      }
      if (localPictures.length) setPictures(prev => [...prev, ...localPictures]);
      change({ attachments: [...ids] });
      setFailed([]);
    } catch {
      setFailed(files);
      setError(tr('图片未保存，请检查图片格式、大小和网络后重试'));
    } finally { setUploading(false); }
  }
  return <>
    <button className="task-editor-row task-attachment" disabled={uploading || !!failed.length || attachments.length >= 100}
      onClick={() => setOpen(true)}>
      <DrawerIcon name="attach-outline" size={22} /><span>{tr('附件')}</span><em>{tr(uploading ? '上传中...' : '添加图片')}</em><DrawerIcon name="chevron-forward" size={16}/>
    </button>
    {[library, camera].map((ref, i) => <input key={i} hidden type="file" ref={ref} multiple={!i}
      accept={i ? 'image/*' : 'image/jpeg,image/png,image/gif,image/webp,image/heic'} capture={i ? 'environment' : undefined}
      onChange={e => { void upload(Array.from(e.target.files ?? [])); e.target.value = ''; }}/>)}
    {open && <TaskDialog title={tr('附件')} onClose={() => setOpen(false)} className="task-confirm app-prompt">
      <h2>{tr('附件')}</h2>
      <footer>
        <button onClick={() => { setOpen(false); library.current?.click(); }}>{tr('选择图片')}</button>
        <button onClick={() => { setOpen(false); camera.current?.click(); }}>{tr('拍照')}</button>
        <button data-cancel onClick={() => setOpen(false)}>{tr('取消')}</button>
      </footer>
    </TaskDialog>}
    {!!attachments.length && <div className="task-pictures" data-horizontal>
      {attachments.map((id, index) => {
        const pic = pictures.find(p => p.id === id);
        const label = tr('任务图片 {0}', index + 1);
        return <div key={id}>
          {pic ? <img src={'data:' + pic.mime + ';base64,' + pic.base64} alt={label}/> : <WorkspacePicture id={id} label={label}/>}
          <button aria-label={tr('移除附件')} disabled={uploading} onClick={() => change({ attachments: attachments.filter(item => item !== id) })}>
            <DrawerIcon name="close" size={12} />
          </button>
        </div>;
      })}
    </div>}
    {!!failed.length && <div className="flex gap-4">
      <button disabled={uploading} onClick={() => void upload(failed)}>{tr('重试保存附件')}</button>
      <button disabled={uploading} onClick={() => { setFailed([]); setError(''); }}>{tr('取消')}</button>
    </div>}
  </>;
}

function AddLine({ placeholder, add, subtask = false }: { placeholder: string; add: (text: string) => void; subtask?: boolean }) {
  const [text, setText] = useState('');
  return <form className={'task-add-line' + (subtask ? ' subtask' : '')}
    onSubmit={e => { e.preventDefault(); if (text.trim()) { add(text.trim()); setText(''); } }}>
    <input value={text} placeholder={placeholder} aria-label={placeholder} onChange={e => setText(e.target.value)}/>
    <button aria-label={placeholder}><DrawerIcon name="add" size={20} /></button>
  </form>;
}

interface EditorProps {
  taskId?: string;
  initialPriority?: Priority;
  onClose: () => void;
  onFocus?: (id: string) => void;
}

function LoadedEditor({ task, initialPriority, onClose, onFocus }: EditorProps & { task?: Task }) {
  const editor = useEditor(task, initialPriority);
  return <EditorForm editor={editor} task={task} onBack={onClose} onDone={onClose} onFocus={onFocus}/>;
}

export function MobileTaskEditor(props: EditorProps) {
  const { tasks, hydrated } = useTaskStore();
  const task = tasks.find(item => item.id === props.taskId);
  // Restored history entries can appear before IndexedDB or the account snapshot finishes loading.
  if (props.taskId && !task) return <div className="task-editor">
    <header>
      <button aria-label={tr('返回')} onClick={props.onClose}><DrawerIcon name="chevron-back" size={24}/></button>
      <h2>{tr('任务详情')}</h2><span/>
    </header>
    <main role="status">{tr(hydrated ? '任务不存在' : '加载中…')}</main>
  </div>;
  return <div className="h-full" key={props.taskId ?? props.initialPriority ?? 'new'}>
    <LoadedEditor {...props} task={task}/>
  </div>;
}
export default MobileTaskEditor;

function EditorForm({ editor, task, onBack, onDone, onFocus }: {
  editor: Editor; task?: Task; onBack: () => void; onDone: () => void; onFocus?: (id: string) => void;
}) {
  const { fields, change, error, saving, uploading, submit } = editor;
  const { groups, saveTask } = useTaskStore();
  const [dialog, setDialog] = useState<'date' | 'schedule' | 'group' | 'delete' | null>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const close = () => setDialog(null);
  const { tags, subtasks } = fields;
  const back = () => {
    if (!task) onBack();
    else if (!fields.title.trim()) editor.setError(tr('请输入任务标题'));
    else void submit(onBack);
  };
  async function remove() {
    if (!task) return;
    close();
    if (!await editor.flush()) return;
    if (await saveTask(task.id, { deleted: true, completed: false, deletedAt: new Date().toISOString() })) onDone();
    else editor.setError(tr('删除失败'));
  }
  return (
    <div className="task-editor">
      <header>
        <button aria-label={tr('返回')} disabled={uploading} onClick={back}><DrawerIcon name="chevron-back" size={24}/></button>
        <h2>{tr(saving ? '保存中...' : '任务详情')}</h2>
        {task && !task.deleted
          ? <button className="task-danger" aria-label={tr('删除当前任务')} disabled={uploading} onClick={() => setDialog('delete')}><DrawerIcon name="trash-outline" size={22}/></button>
          : <span/>}
      </header>
      <main>
        <section>
          <label>{tr('任务名称')}
            <input className="task-title" maxLength={200} value={fields.title} placeholder={tr('任务标题')}
              onChange={e => change({ title: e.target.value })}/>
          </label>
          <TaskPriority value={fields.priority} onChange={priority => change({ priority })}/>
        </section>
        <section className="task-time">
          <h3>{tr('时间安排')}</h3>
          <button className="task-editor-row" onClick={() => setDialog('date')}>
            <DrawerIcon name="calendar-outline" size={20}/><span>{tr('截止日期')}</span><em>{fields.date || tr('选择日期')}</em>
          </button>
          <button className="task-editor-row" onClick={() => setDialog('schedule')}>
            <DrawerIcon name="repeat-outline" size={20}/><span>{tr('重复与提醒')}</span><em>{scheduleLabel(fields, fields.date)}</em><DrawerIcon name="chevron-forward" size={16}/>
          </button>
        </section>
        <section>
          <label>{tr('任务描述')}
            <textarea maxLength={10000} rows={4} placeholder={tr('添加描述...')} value={fields.content}
              onChange={e => change({ content: e.target.value })}/>
          </label>
        </section>
        <section>
          <button className="task-editor-row" aria-expanded={tagsOpen} onClick={() => setTagsOpen(!tagsOpen)}>
            <DrawerIcon name="pricetag-outline" size={20} /><span>{tr('标签')}</span><em className="task-ellipsis">{tags.join('、') || tr('添加标签')}</em>
            <DrawerIcon name={tagsOpen ? 'chevron-up' : 'chevron-forward'} size={16}/>
          </button>
          {tagsOpen && <>
            <div className="task-tags">{tags.map(tag =>
              <button key={tag} onClick={() => change({ tags: tags.filter(t => t !== tag) })}>{tag}<DrawerIcon name="close-circle" size={16} /></button>)}</div>
            <AddLine placeholder={tr('添加标签')} add={tag => {
              if (!tags.includes(tag) && !tag.startsWith('_quadrant:')) change({ tags: [...tags, tag] });
            }}/>
          </>}
          <Attachments editor={editor} draft={!task}/>
          {!!groups.length && <SettingsDropdown title={tr('分组')} disabled={false} expanded={dialog === 'group'}
            value={groups.find(g => g.id === fields.groupId)?.label || tr('无分组')} toggle={() => setDialog('group')} close={close}
            options={[
              { key: 'none', label: tr('无分组'), checked: !fields.groupId, icon: 'folder-open-outline', select: () => change({ groupId: null }) },
              ...groups.map(g => ({ key: g.id, label: g.label, checked: fields.groupId === g.id, icon: 'folder-outline', select: () => change({ groupId: g.id }) })),
            ]}/>}
        </section>
        {task && !task.deleted && onFocus && <FocusSummary task={task} start={() => void submit(() => onFocus(task.id))}/>}
        {task && <section>
          <p className="task-caption">{tr('子任务')} ({subtasks.length})</p>
          {subtasks.map(sub => <div className="task-editor-row task-subtask" key={sub.id}>
            <button role="checkbox" aria-label={sub.title} aria-checked={sub.completed}
              onClick={() => change({ subtasks: subtasks.map(item => item.id === sub.id ? { ...item, completed: !item.completed } : item) })}>
              <DrawerIcon name={sub.completed ? 'checkbox' : 'square-outline'} size={22}/>
            </button>
            <span className={sub.completed ? 'line-through text-gray-400' : ''}>{sub.title}</span>
            <button className="task-danger" aria-label={tr('删除子任务')}
              onClick={() => change({ subtasks: subtasks.filter(item => item.id !== sub.id) })}><DrawerIcon name="close-circle" size={20} /></button>
          </div>)}
          <AddLine subtask placeholder={tr('添加子任务...')} add={title => change({
            subtasks: [...subtasks, { id: crypto.randomUUID(), title, completed: false }],
          })}/>
        </section>}
      </main>
      <footer>
        {error && <p role="alert">{error}</p>}
        <button className="task-primary" aria-label={tr(task ? '保存' : '创建任务')} disabled={saving || uploading || !fields.title.trim()}
          onClick={() => void submit(onDone)}>{tr(saving ? '保存中…' : task ? '保存' : '创建')}</button>
      </footer>
      {dialog === 'date' && <CalendarPicker value={fields.date} onSelect={date => change({ date })} onClose={close}/>}
      {dialog === 'schedule' && <TaskSchedule value={fields} date={fields.date} title={fields.title.trim()} onSave={change} onClose={close}/>}
      {dialog === 'delete' && <ConfirmAction title={tr('删除任务')} message={tr('确定要删除「{0}」吗？', task!.title)}
        confirm={tr('删除')} onConfirm={() => void remove()} onClose={close}/>}
    </div>
  );
}

export function ConfirmAction({ title, message, confirm, onConfirm, onClose }: {
  title: string; message: string; confirm: string; onConfirm: () => void; onClose: () => void;
}) {
  return <TaskDialog title={title} className="task-confirm app-prompt" onClose={onClose}>
    <h2>{title}</h2><p>{message}</p>
    <footer>
      <button data-cancel onClick={onClose}>{tr('取消')}</button>
      <button className="task-danger" onClick={() => { onClose(); onConfirm(); }}>{confirm}</button>
    </footer>
  </TaskDialog>;
}

export type TaskInput =
  | { kind: 'createTask'; groupId?: string; origin: DOMRect }
  | { kind: 'createList'; origin: DOMRect }
  | { kind: 'renameTask'; task: Task }
  | { kind: 'renameList'; group: CustomerTaskGroup };

export function TaskInputDialog({ action, onClose }: { action: TaskInput; onClose: () => void }) {
  const store = useTaskStore();
  const isTask = action.kind === 'createTask';
  const isList = action.kind === 'createList' || action.kind === 'renameList';
  const rename = action.kind === 'renameTask' || action.kind === 'renameList';
  const editor = useEditor(undefined, 'none', isTask ? action.groupId : undefined);
  const { fields, change, error, setError } = editor;
  const [name, setName] = useState(action.kind === 'renameTask' ? action.task.title : action.kind === 'renameList' ? action.group.label : '');
  const [busy, setBusy] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [expanded, setExpanded] = useState<DOMRect>();
  const panel = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const quickMotion = useRef<Animation[]>([]);
  const fullMotion = useRef<Animation[]>([]);
  const collapsing = useRef(false);
  const exiting = useRef(false);
  const title = tr(isList ? rename ? '重命名清单' : '新建清单' : rename ? '重命名任务' : '新建任务');
  const label = tr(isList ? '清单名称' : '任务名称');
  const value = isTask ? fields.title : name;
  const disabled = busy || editor.saving || editor.uploading;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = 'origin' in action
    ? 'translate(' + (action.origin.x + action.origin.width / 2 - innerWidth / 2) + 'px,' +
      (action.origin.y + action.origin.height / 2 - innerHeight / 2) + 'px) scale(.14)'
    : 'scale(.82)';
  useLayoutEffect(() => {
    const dialog = panel.current?.closest('dialog');
    if (!dialog || reduced) return;
    const animation = dialog.animate([{ transform: start, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 250, easing: 'cubic-bezier(.2,0,.2,1)' });
    quickMotion.current = [animation];
    return () => { animation.cancel(); quickMotion.current = []; };
  }, [reduced, start]);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!expanded || !element || reduced) return;
    const animations = expandEditor(element, element.firstElementChild as HTMLElement, expanded);
    fullMotion.current = animations;
    return () => { animations.forEach(a => a.cancel()); fullMotion.current = []; };
  }, [expanded, reduced]);
  function close() {
    if (exiting.current) return;
    exiting.current = true;
    const dialog = panel.current?.closest('dialog');
    if (dialog) dialog.dataset.closing = 'true';
    reverseMotion(quickMotion.current, 180, onClose);
  }
  function collapse(saved = false) {
    if (collapsing.current || exiting.current) return;
    collapsing.current = true;
    reverseMotion(fullMotion.current, collapseDuration, () => {
      collapsing.current = false;
      setExpanded(undefined);
      if (saved) close();
    });
  }
  async function save() {
    const text = value.trim();
    if (disabled || !text || exiting.current) return;
    if (isTask) { await editor.submit(close); return; }
    setBusy(true);
    const saved = action.kind === 'renameTask' ? await store.saveTask(action.task.id, { title: text })
      : action.kind === 'renameList' ? await store.renameGroup(action.group.id, text) : await store.addGroup(text);
    if (saved) close();
    else { setBusy(false); setError(tr('保存失败，请重试')); }
  }
  return (
    <>
      <TaskDialog title={title} className="task-quick" onClose={() => { if (!disabled) close(); }}>
        <div className="task-quick-bar" ref={panel}>
          {!rename && <span><DrawerIcon name={isList ? 'list-outline' : 'checkmark'} size={19}/></span>}
          <h2>{title}</h2>
          {!rename && <button aria-label={tr(isList ? '关闭' : '取消')} disabled={disabled} onClick={close}><DrawerIcon name="close" size={22} /></button>}
        </div>
        {!rename && <label htmlFor="quick-task-name">{label}</label>}
        <input id="quick-task-name" aria-label={label} placeholder={label} maxLength={isList ? 50 : 200}
          value={value} disabled={disabled} onFocus={e => { if (rename) e.target.select(); }}
          onChange={e => isTask ? change({ title: e.target.value }) : setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save(); }}/>
        {isTask && <div className="task-quick-pair">
          <div><span>{tr('截止日期')}</span>
            <button onClick={() => setCalendar(true)} disabled={disabled} aria-label={tr('截止日期') + ' ' + fields.date}>
              {fields.date}<DrawerIcon name="calendar-outline" size={16}/>
            </button>
          </div>
          <div><span>{tr('优先级')}</span><TaskPriority value={fields.priority} onChange={priority => change({ priority })} disabled={disabled}/></div>
        </div>}
        {error && <p role="alert">{error}</p>}
        {!rename ? <div className={isList ? 'task-quick-list-actions' : 'task-quick-pair'}>
          {isList ? <button className="task-primary" disabled={disabled} onClick={close}>{tr('取消')}</button>
            : <button className="task-primary" disabled={disabled} onClick={event => setExpanded(event.currentTarget.closest('dialog')!.getBoundingClientRect())}>{tr('完整编辑')}</button>}
          <button className="task-primary" disabled={disabled || !value.trim()} onClick={() => void save()}>{tr(isList ? '创建' : '创建任务')}</button>
        </div> : <footer>
          <button disabled={disabled} onClick={close}>{tr('取消')}</button>
          <button className="task-primary" disabled={disabled || !value.trim()} onClick={() => void save()}>{tr('保存')}</button>
        </footer>}
        {calendar && <CalendarPicker value={fields.date} onSelect={date => change({ date })} onClose={() => setCalendar(false)}/>}
      </TaskDialog>
      {expanded && <TaskDialog title={tr('任务详情')} className="task-quick task-full"
        onClose={() => { if (!disabled) collapse(); }}>
        <div ref={frame} className="task-expanded-frame">
          <EditorForm editor={editor} onBack={() => collapse()} onDone={() => collapse(true)} />
        </div>
      </TaskDialog>}
    </>
  );
}
