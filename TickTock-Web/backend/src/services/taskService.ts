import { prisma } from '../prisma';
import { AppError } from '../utils/AppError';
import { checkOwnership } from '../utils/ownership';
import { generateRepeatTasks } from '../utils/repeatTasks';
import { logOperation } from '../utils/operationLog';

type ExportFormat = 'json' | 'csv';

function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 80) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}

function escapeCsv(value: unknown) {
  const text = String(value ?? '');
  if (text.includes('"') || text.includes(',') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function splitCsvLine(line: string) {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

function safeJsonArray(input: unknown): string[] {
  if (!input) return [];
  if (Array.isArray(input)) return input.map(String);
  try {
    const parsed = JSON.parse(String(input));
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    return [];
  }
  return [];
}

export class TaskService {
  static async reorder(userId:string,ids:string[]){
    await prisma.$transaction(async tx=>{
      const all=await tx.task.findMany({where:{userId},select:{id:true,sortOrder:true},orderBy:[{sortOrder:{sort:'asc',nulls:'last'}},{createdAt:'desc'}]});
      const existing=new Map(all.map(t=>[t.id,t.sortOrder])), first=new Set(ids);
      const ordered=[...ids.filter(id=>existing.has(id)),...all.filter(t=>!first.has(t.id)).map(t=>t.id)];
      for(const [sortOrder,id] of ordered.entries())if(existing.get(id)!==sortOrder)await tx.task.update({where:{id},data:{sortOrder}});
    });
  }
  /**
   * 用户：查询任务列表（包含检查重复任务生成）
   */
  static async listTasks(userId: string, skip: number, take: number, page: number, pageSize: number, includeDeleted = false) {
    // 每次查询特定用户的任务列表时，先检查并生成需要延展的重复任务
    await generateRepeatTasks(userId);

    const where = includeDeleted ? { userId } : { userId, deleted: false };
    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        include: { group: true },
        orderBy: [{sortOrder:{sort:'asc',nulls:'last'}},{createdAt:'desc'}],
        skip,
        take,
      }),
      prisma.task.count({ where }),
    ]);

    return { data: tasks, total, page, pageSize };
  }

  /**
   * 用户：搜索任务（标题/内容/标签全文搜索）
   */
  static async searchTasks(
    userId: string,
    keyword: string,
    skip: number,
    take: number,
    page: number,
    pageSize: number,
  ) {
    const where: any = {
      userId,
      deleted: false,
      OR: [{ title: { contains: keyword } }, { content: { contains: keyword } }, { tags: { contains: keyword } }],
    };

    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        include: { group: true },
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
      }),
      prisma.task.count({ where }),
    ]);

    return { data: tasks, total, page, pageSize };
  }

  /**
   * 用户：创建任务
   */
  static async createTask(userId: string, data: any) {
    const { title, content, date, priority, repeat, reminder, tags, subtasks, groupId } = data;

    if (groupId) await checkOwnership(prisma.taskGroup, groupId, userId, 'Group');
    const task = await prisma.task.create({
      data: {
        title,
        content,
        date,
        priority: priority || 'NONE',
        repeat: repeat || 'NONE',
        repeatDays: data.repeatDays, repeatAnchor: data.repeatAnchor, scheduleZone: data.scheduleZone,
        reminder: reminder || null,
        tags: tags ? JSON.stringify(tags) : null,
        subtasks: subtasks ? JSON.stringify(subtasks) : null,
        userId,
        attachments: data.attachments ? JSON.stringify(data.attachments) : null,
        groupId,
      },
    });

    return task;
  }

  /**
   * 用户：更新任务
   */
  static async updateTask(userId: string, taskId: string, data: any) {
    const existingTask = await checkOwnership(prisma.task, taskId, userId, 'Task');

    const {
      title,
      content,
      date,
      priority,
      completed,
      deleted,
      pinned,
      repeat,
      reminder,
      reminderFired,
      tags,
      subtasks,
      groupId,
    } = data;

    if (groupId) await checkOwnership(prisma.taskGroup, groupId, userId, 'Group');
    const dataToUpdate: any = {
      repeatDays: data.repeatDays, repeatAnchor: data.repeatAnchor, scheduleZone: data.scheduleZone,
      title,
      content,
      date,
      priority,
      completed,
      deleted,
      pinned,
      repeat,
      reminder: reminder === undefined ? undefined : reminder || null,
      reminderFired,
      groupId,
    };

    if (data.attachments !== undefined) dataToUpdate.attachments = JSON.stringify(data.attachments);
    if (tags !== undefined) dataToUpdate.tags = tags ? JSON.stringify(tags) : null;
    if (subtasks !== undefined) dataToUpdate.subtasks = subtasks ? JSON.stringify(subtasks) : null;

    // 如果是从未删除状态变为软删除状态，记录删除时间
    if (deleted === true && existingTask.deleted === false) {
      dataToUpdate.deletedAt = new Date();
    } else if (deleted === false) {
      dataToUpdate.deletedAt = null;
    }

    const update = { where: { id: taskId }, data: dataToUpdate };
    if (completed !== true) return prisma.task.update(update);
    return prisma.$transaction(async tx => {
      const task = await tx.task.update(update);
      if (!task.deleted && task.repeat !== 'NONE') await generateRepeatTasks(userId, taskId, tx);
      return task;
    });
  }

  /**
   * 用户：软删除或强制删除任务（前提是已经处于软删除状态）
   */
  static async deleteTask(userId: string, taskId: string) {
    const task = await checkOwnership(prisma.task, taskId, userId, 'Task');

    // 强制要求先软删除，再物理删除该记录及其关联会话（外键级联需在Service层或Schema层面处理）
    if (!task.deleted) {
      throw new AppError(400, 'Task must be soft-deleted first', 'BAD_REQUEST');
    }

    await prisma.task.delete({ where: { id: taskId } });
    return { deleted: true };
  }

  /**
   * 管理员：查询所有用户任务列表
   */
  static async adminListTasks(skip: number, take: number, page: number, pageSize: number, filters: any) {
    const { userId, priority, status, search } = filters;

    const where: any = {};
    if (userId) where.userId = String(userId);
    if (priority) where.priority = String(priority);
    if (search) {
      where.OR = [
        { title: { contains: String(search) } },
        { user: { name: { contains: String(search) } } },
        { user: { email: { contains: String(search) } } },
      ];
    }

    if (status === 'completed') {
      where.completed = true;
      where.deleted = false;
    } else if (status === 'trash') {
      where.deleted = true;
    } else if (status === 'normal') {
      where.completed = false;
      where.deleted = false;
    }

    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { name: true, email: true } } },
      }),
      prisma.task.count({ where }),
    ]);

    const formattedTasks = tasks.map((t) => {
      let derivedStatus = 'normal';
      if (t.deleted) derivedStatus = 'trash';
      else if (t.completed) derivedStatus = 'completed';

      return {
        ...t,
        priority: t.priority.toLowerCase(),
        status: derivedStatus,
      };
    });

    return { data: formattedTasks, total, page, pageSize };
  }

  /**
   * 管理员：强制删除任务及关联数据
   */
  static async adminDeleteTask(adminId: string, adminEmail: string, taskId: string, ip: string) {
    // 先移除外键依赖 if any (FocusSessions -> Tasks)
    await prisma.focusSession.updateMany({
      where: { taskId },
      data: { taskId: null },
    });

    await prisma.task.delete({
      where: { id: taskId },
    });

    await logOperation(adminId, adminEmail, 'task_delete', taskId, 'task', ip);

    return null;
  }

  /**
   * 用户：导出任务（CSV/JSON）
   */
  static async exportTasks(userId: string, format: ExportFormat) {
    const tasks = await prisma.task.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { group: { select: { label: true } } },
    });

    const items = tasks.map((t) => ({
      title: t.title,
      content: t.content || '',
      date: t.date || '',
      priority: t.priority,
      repeat: t.repeat,
      repeatDays: t.repeatDays, repeatAnchor: t.repeatAnchor, scheduleZone: t.scheduleZone,
      reminder: t.reminder || '',
      tags: t.tags ? JSON.parse(t.tags) : [],
      subtasks: t.subtasks ? JSON.parse(t.subtasks) : [],
      groupId: t.groupId || '',
      groupLabel: t.group?.label || '',
      completed: t.completed,
      pinned: t.pinned,
      deleted: t.deleted,
      createdAt: t.createdAt.toISOString(),
    }));

    if (format === 'json') {
      return {
        filename: `tasks-${new Date().toISOString().slice(0, 10)}.json`,
        mimeType: 'application/json',
        content: JSON.stringify(items, null, 2),
      };
    }

    const headers = [
      'title',
      'content',
      'date',
      'priority',
      'repeat',
      'repeatDays', 'repeatAnchor', 'scheduleZone',
      'reminder',
      'tags',
      'subtasks',
      'groupId',
      'groupLabel',
      'completed',
      'pinned',
      'deleted',
      'createdAt',
    ];
    const rows = items.map((row) =>
      [
        row.title,
        row.content,
        row.date,
        row.priority,
        row.repeat,
        row.repeatDays, row.repeatAnchor, row.scheduleZone,
        row.reminder,
        JSON.stringify(row.tags),
        JSON.stringify(row.subtasks),
        row.groupId,
        row.groupLabel,
        row.completed,
        row.pinned,
        row.deleted,
        row.createdAt,
      ]
        .map(escapeCsv)
        .join(','),
    );

    return {
      filename: `tasks-${new Date().toISOString().slice(0, 10)}.csv`,
      mimeType: 'text/csv;charset=utf-8',
      content: [headers.join(','), ...rows].join('\n'),
    };
  }

  /**
   * 用户：导入任务（CSV/JSON）
   */
  static async importTasks(userId: string, format: ExportFormat, content: string) {
    if (!content?.trim()) {
      throw new AppError(400, '导入内容不能为空', 'BAD_REQUEST');
    }

    const groupIds = new Set(
      (await prisma.taskGroup.findMany({ where: { userId }, select: { id: true } })).map((g) => g.id),
    );

    let rows: any[] = [];
    if (format === 'json') {
      let parsed: any;
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new AppError(400, 'JSON 格式错误', 'BAD_REQUEST');
      }
      if (!Array.isArray(parsed)) {
        throw new AppError(400, 'JSON 格式错误，应为数组', 'BAD_REQUEST');
      }
      rows = parsed;
    } else {
      const lines = content.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
      if (lines.length < 2) {
        throw new AppError(400, 'CSV 内容为空', 'BAD_REQUEST');
      }
      const headers = splitCsvLine(lines[0]).map((h) => h.trim());
      rows = lines.slice(1).map((line) => {
        const values = splitCsvLine(line);
        const row: Record<string, string> = {};
        headers.forEach((header, idx) => {
          row[header] = values[idx] ?? '';
        });
        return row;
      });
    }

    const createData: any[] = [];
    for (const row of rows.slice(0, 1000)) {
      const title = String(row.title || '').trim();
      if (!title) continue;

      const groupId = row.groupId && groupIds.has(String(row.groupId)) ? String(row.groupId) : null;
      const tags = safeJsonArray(row.tags);
      let subtasks: any[] = [];
      try {
        const parsedSubtasks = typeof row.subtasks === 'string' ? JSON.parse(row.subtasks) : row.subtasks;
        subtasks = Array.isArray(parsedSubtasks) ? parsedSubtasks : [];
      } catch {
        subtasks = [];
      }

      createData.push({
        userId,
        title: title.slice(0, 200),
        content: row.content ? String(row.content).slice(0, 10000) : null,
        date: row.date ? String(row.date) : null,
        priority: ['HIGH', 'MEDIUM', 'LOW', 'NONE'].includes(String(row.priority || '').toUpperCase())
          ? String(row.priority).toUpperCase()
          : 'NONE',
        repeat: ['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(String(row.repeat || '').toUpperCase())
          ? String(row.repeat).toUpperCase()
          : 'NONE',
        repeatDays: Math.min(127, Math.max(0, Math.trunc(Number(row.repeatDays) || 0))),
        repeatAnchor: Math.min(31, Math.max(0, Math.trunc(Number(row.repeatAnchor) || 0))) || null,
        scheduleZone: isTimeZone(row.scheduleZone) ? row.scheduleZone : null,
        reminder: row.reminder ? String(row.reminder) : null,
        tags: tags.length ? JSON.stringify(tags) : null,
        subtasks: subtasks.length ? JSON.stringify(subtasks) : null,
        groupId,
        completed: String(row.completed).toLowerCase() === 'true',
        pinned: String(row.pinned).toLowerCase() === 'true',
        deleted: String(row.deleted).toLowerCase() === 'true',
      });
    }

    if (!createData.length) {
      throw new AppError(400, '没有可导入的有效任务', 'BAD_REQUEST');
    }

    const result = await prisma.task.createMany({ data: createData });
    return { imported: result.count };
  }
}
