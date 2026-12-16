import { useState, useEffect, startTransition } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { useDebounce } from '../hooks/useDebounce';
import { DataTable } from '../components/DataTable';
import { PriorityBadge } from '../components/PriorityBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AdminTask as Task } from '@ticktock/shared-types/admin';
import { getTasks, deleteTask } from '../api/tasks';
import { useToastStore } from '../components/Toast';
import { Search, Trash2 } from 'lucide-react';
import dayjs from 'dayjs';
import { Link } from 'react-router';

export default function Tasks() {
  usePageTitle('任务数据');
  const queryClient = useQueryClient();
  const addToast = useToastStore((state) => state.addToast);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    startTransition(() => setPage(1));
  }, [debouncedSearch, priorityFilter, statusFilter, pageSize]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    task: Task | null;
  }>({ isOpen: false, task: null });

  const { data, isLoading } = useQuery({
    queryKey: ['tasks', page, pageSize, debouncedSearch, priorityFilter, statusFilter],
    queryFn: () =>
      getTasks({ page, pageSize, search: debouncedSearch, priority: priorityFilter, status: statusFilter }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setConfirmModal({ isOpen: false, task: null });
    },
    onError: () => {
      addToast('删除任务失败', 'error');
      setConfirmModal({ isOpen: false, task: null });
    },
  });

  const columns = [
    {
      accessorKey: 'title',
      header: '任务标题',
      cell: (info: any) => (
        <div className="max-w-[200px] truncate font-medium text-gray-900" title={info.getValue()}>
          {info.getValue()}
        </div>
      ),
    },
    {
      accessorKey: 'userId',
      header: '所属用户',
      cell: (info: any) => (
        <Link to={`/users/${info.getValue()}`} className="text-primary hover:underline text-sm font-mono">
          {info.getValue()}
        </Link>
      ),
    },
    {
      accessorKey: 'priority',
      header: '优先级',
      cell: (info: any) => <PriorityBadge priority={info.getValue()} />,
    },
    {
      accessorKey: 'date',
      header: '日期',
      cell: (info: any) => (info.getValue() ? dayjs(info.getValue()).format('YYYY-MM-DD') : '-'),
    },
    {
      accessorKey: 'status',
      header: '状态',
      cell: (info: any) => {
        const s = info.getValue();
        return (
          <span
            className={`text-xs px-2 py-1 rounded-full ${
              s === 'completed'
                ? 'bg-green-100 text-green-700'
                : s === 'trash'
                  ? 'bg-gray-100 text-gray-500'
                  : 'bg-blue-100 text-blue-700'
            }`}
          >
            {s === 'completed' ? '已完成' : s === 'trash' ? '回收站' : '正常'}
          </span>
        );
      },
    },
    {
      accessorKey: 'createdAt',
      header: '创建时间',
      cell: (info: any) => dayjs(info.getValue()).format('YYYY-MM-DD HH:mm'),
    },
    {
      id: 'actions',
      header: '操作',
      cell: (info: any) => (
        <button
          onClick={() => setConfirmModal({ isOpen: true, task: info.row.original })}
          className="p-1.5 text-gray-500 hover:text-error hover:bg-error/10 rounded-lg transition-colors"
          title="永久删除"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">任务数据</h1>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜索用户..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
          >
            <option value="all">全部优先级</option>
            <option value="high">高</option>
            <option value="medium">中</option>
            <option value="low">低</option>
            <option value="none">无</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
          >
            <option value="all">全部状态</option>
            <option value="normal">正常</option>
            <option value="completed">已完成</option>
            <option value="trash">回收站</option>
          </select>
        </div>
      </div>

      <DataTable columns={columns} data={data?.list || []} isLoading={isLoading} />

      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-500">共 {data?.total || 0} 条</div>
        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="px-2 py-1 rounded border border-gray-200 bg-white text-sm"
          >
            <option value={20}>20 条/页</option>
            <option value={50}>50 条/页</option>
            <option value={100}>100 条/页</option>
          </select>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1 rounded border border-gray-200 bg-white text-sm disabled:opacity-50"
            >
              上一页
            </button>
            <span className="px-3 py-1 text-sm">{page}</span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={!data || page * pageSize >= data.total}
              className="px-3 py-1 rounded border border-gray-200 bg-white text-sm disabled:opacity-50"
            >
              下一页
            </button>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, task: null })}
        onConfirm={() => deleteMutation.mutate(confirmModal.task!.id)}
        title="永久删除任务"
        content={
          <div className="space-y-2 text-red-500">
            <p>
              确定要永久删除任务 <strong>{confirmModal.task?.title}</strong> 吗？
            </p>
            <p className="text-sm">此操作不可逆，将从数据库中彻底清除该任务。</p>
          </div>
        }
        isDanger={true}
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
