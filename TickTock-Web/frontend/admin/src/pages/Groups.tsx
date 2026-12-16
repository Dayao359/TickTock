import { useState, useEffect, startTransition } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { useDebounce } from '../hooks/useDebounce';
import { DataTable } from '../components/DataTable';
import { ConfirmModal } from '../components/ConfirmModal';
import { getGroups, deleteGroup } from '../api/groups';
import { Search, Trash2 } from 'lucide-react';
import dayjs from 'dayjs';
import { Link } from 'react-router';
import { useToastStore } from '../components/Toast';

export default function Groups() {
  usePageTitle('清单管理');
  const queryClient = useQueryClient();
  const addToast = useToastStore((state) => state.addToast);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    startTransition(() => setPage(1));
  }, [debouncedSearch, pageSize]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    group: any | null;
  }>({ isOpen: false, group: null });

  const { data, isLoading } = useQuery({
    queryKey: ['groups', page, pageSize, debouncedSearch],
    queryFn: () => getGroups({ page, pageSize, search: debouncedSearch }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteGroup(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      setConfirmModal({ isOpen: false, group: null });
      addToast('分组已删除');
    },
    onError: () => addToast('删除失败', 'error'),
  });

  const columns = [
    {
      accessorKey: 'label',
      header: '分组名称',
      cell: (info: any) => <div className="font-medium text-gray-900">{info.getValue()}</div>,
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
      accessorKey: 'color',
      header: '颜色',
      cell: (info: any) => (
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-full" style={{ backgroundColor: info.getValue() }} />
          <span className="text-xs text-gray-500 font-mono uppercase">{info.getValue()}</span>
        </div>
      ),
    },
    {
      accessorKey: 'taskCount',
      header: '任务数',
      cell: (info: any) => <span className="font-mono">{info.getValue()}</span>,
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
          onClick={() => setConfirmModal({ isOpen: true, group: info.row.original })}
          className="p-1.5 text-gray-500 hover:text-error hover:bg-error/10 rounded-lg transition-colors"
          title="删除分组"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">清单管理</h1>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜索分组名称或用户..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
            />
          </div>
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
        onClose={() => setConfirmModal({ isOpen: false, group: null })}
        onConfirm={() => deleteMutation.mutate(confirmModal.group!.id)}
        title="删除分组"
        content={
          <p>
            确定要删除分组 <strong>{confirmModal.group?.label}</strong> 吗？分组内的任务不会被删除。
          </p>
        }
        isDanger={true}
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
