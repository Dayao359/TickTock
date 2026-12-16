import { useState, useEffect, startTransition } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { useDebounce } from '../hooks/useDebounce';
import { DataTable } from '../components/DataTable';
import { getLogs } from '../api/logs';
import { Search } from 'lucide-react';
import dayjs from 'dayjs';

export default function Logs() {
  usePageTitle('操作日志');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    startTransition(() => setPage(1));
  }, [debouncedSearch, pageSize]);

  const { data, isLoading } = useQuery({
    queryKey: ['logs', page, pageSize, debouncedSearch],
    queryFn: () => getLogs({ page, pageSize, search: debouncedSearch }),
  });

  const columns = [
    {
      accessorKey: 'createdAt',
      header: '时间',
      cell: (info: any) => dayjs(info.getValue()).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      accessorKey: 'adminEmail',
      header: '操作者',
      cell: (info: any) => <span className="font-mono text-sm">{info.getValue()}</span>,
    },
    {
      accessorKey: 'action',
      header: '操作类型',
      cell: (info: any) => <span className="text-xs font-mono bg-gray-100 px-2 py-1 rounded">{info.getValue()}</span>,
    },
    {
      accessorKey: 'targetId',
      header: '目标',
      cell: (info: any) => <span className="font-mono text-xs text-gray-500">{info.getValue() || '-'}</span>,
    },
    {
      accessorKey: 'detail',
      header: '详情',
      cell: (info: any) => (
        <div className="max-w-[300px] truncate text-xs font-mono text-gray-500" title={info.getValue()}>
          {info.getValue()}
        </div>
      ),
    },
    {
      accessorKey: 'ip',
      header: 'IP',
      cell: (info: any) => <span className="font-mono text-xs">{info.getValue()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">操作日志</h1>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜索目标 ID..."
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
    </div>
  );
}
