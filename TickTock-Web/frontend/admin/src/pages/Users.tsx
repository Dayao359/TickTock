import { useState, useEffect, startTransition } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { useDebounce } from '../hooks/useDebounce';
import { DataTable } from '../components/DataTable';
import { UserStatusBadge } from '../components/UserStatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AdminUser } from '@ticktock/shared-types/admin';
import { getUsers, updateUserStatus, deleteUser } from '../api/users';
import { useToastStore } from '../components/Toast';
import { Search, MoreVertical, Edit2, Trash2, ShieldOff, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import dayjs from 'dayjs';

export default function Users() {
  usePageTitle('用户管理');
  const queryClient = useQueryClient();
  const addToast = useToastStore((state) => state.addToast);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    startTransition(() => setPage(1));
  }, [debouncedSearch, statusFilter, pageSize]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: 'delete' | 'disable' | 'enable' | 'approve';
    user: AdminUser | null;
  }>({ isOpen: false, type: 'delete', user: null });

  const { data, isLoading } = useQuery({
    queryKey: ['users', page, pageSize, debouncedSearch, statusFilter],
    queryFn: () => getUsers({ page, pageSize, search: debouncedSearch, status: statusFilter }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'pending' | 'disabled' }) =>
      updateUserStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
    onError: () => {
      addToast('修改用户状态失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteUser(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
    onError: () => {
      addToast('删除用户失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const columns = [
    {
      accessorKey: 'name',
      header: '用户',
      cell: (info: any) => {
        const user = info.row.original;
        return (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <Link to={`/users/${user.id}`} className="font-medium text-gray-900 hover:text-primary transition-colors">
                {user.name}
              </Link>
              <div className="text-xs text-gray-500">{user.email}</div>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'createdAt',
      header: '注册时间',
      cell: (info: any) => dayjs(info.getValue()).format('YYYY-MM-DD HH:mm'),
    },
    {
      accessorKey: 'lastLoginAt',
      header: '最近登录',
      cell: (info: any) => (info.getValue() ? dayjs(info.getValue()).format('YYYY-MM-DD HH:mm') : '-'),
    },
    {
      accessorKey: 'taskCount',
      header: '任务数',
      cell: (info: any) => <span className="font-mono">{info.getValue()}</span>,
    },
    {
      accessorKey: 'status',
      header: '状态',
      cell: (info: any) => <UserStatusBadge status={info.getValue()} />,
    },
    {
      id: 'actions',
      header: '操作',
      cell: (info: any) => {
        const user = info.row.original;
        return (
          <div className="flex items-center gap-2">
            <Link
              to={`/users/${user.id}`}
              className="p-1.5 text-gray-500 hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
              title="查看详情"
            >
              <Edit2 className="w-4 h-4" />
            </Link>
            {user.status === 'pending' ? (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'approve', user })}
                className="p-1.5 text-gray-500 hover:text-success hover:bg-success/10 rounded-lg transition-colors"
                title="审核通过"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            ) : user.status === 'active' ? (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'disable', user })}
                className="p-1.5 text-gray-500 hover:text-warning hover:bg-warning/10 rounded-lg transition-colors"
                title="禁用用户"
              >
                <ShieldOff className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'enable', user })}
                className="p-1.5 text-gray-500 hover:text-success hover:bg-success/10 rounded-lg transition-colors"
                title="启用用户"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setConfirmModal({ isOpen: true, type: 'delete', user })}
              className="p-1.5 text-gray-500 hover:text-error hover:bg-error/10 rounded-lg transition-colors"
              title="删除用户"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">用户管理</h1>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜索用户名或邮箱..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
          >
            <option value="all">全部状态</option>
            <option value="active">正常</option>
            <option value="pending">待审核</option>
            <option value="disabled">已禁用</option>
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
        onClose={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        onConfirm={() => {
          if (confirmModal.type === 'delete') {
            deleteMutation.mutate(confirmModal.user!.id);
          } else {
            statusMutation.mutate({
              id: confirmModal.user!.id,
              status: confirmModal.type === 'disable' ? 'disabled' : 'active',
            });
          }
        }}
        title={
          confirmModal.type === 'delete'
            ? '删除用户'
            : confirmModal.type === 'approve'
              ? '审核通过'
              : confirmModal.type === 'disable'
                ? '禁用用户'
                : '启用用户'
        }
        content={
          confirmModal.type === 'delete' ? (
            <div className="space-y-2">
              <p>
                确定要永久删除用户 <strong>{confirmModal.user?.name}</strong> 吗？
              </p>
              <p className="text-red-500">
                此操作不可逆，将同时删除该用户的所有任务（{confirmModal.user?.taskCount} 个）和清单数据。
              </p>
            </div>
          ) : confirmModal.type === 'approve' ? (
            <p>
              确定要通过用户 <strong>{confirmModal.user?.name}</strong> 的注册审核吗？通过后该用户即可登录系统。
            </p>
          ) : (
            <p>
              确定要{confirmModal.type === 'disable' ? '禁用' : '启用'}用户 <strong>{confirmModal.user?.name}</strong>{' '}
              吗？
            </p>
          )
        }
        isDanger={confirmModal.type === 'delete' || confirmModal.type === 'disable'}
        isLoading={deleteMutation.isPending || statusMutation.isPending}
      />
    </div>
  );
}
