import { useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  getUserDetail,
  getUserTasks,
  getUserLogs,
  updateUserStatus,
  resetUserPassword,
  deleteUser,
} from '../api/users';
import { UserStatusBadge } from '../components/UserStatusBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { DataTable } from '../components/DataTable';
import { ConfirmModal } from '../components/ConfirmModal';
import { useToastStore } from '../components/Toast';
import { ArrowLeft, Key, ShieldOff, ShieldCheck, Trash2, Calendar, Clock, Activity } from 'lucide-react';
import dayjs from 'dayjs';

import { useLoginProvider } from '../../../UacLogin';

export default function UserDetail() {
  const { provider } = useLoginProvider();
  const { id } = useParams<{ id: string }>();
  usePageTitle('用户详情');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);
  const [activeTab, setActiveTab] = useState<'info' | 'tasks' | 'logs'>('info');

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: 'reset' | 'disable' | 'enable' | 'delete';
  }>({ isOpen: false, type: 'reset' });

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ['user', id],
    queryFn: () => getUserDetail(id!),
    enabled: !!id,
  });

  const { data: tasks, isLoading: tasksLoading } = useQuery({
    queryKey: ['userTasks', id],
    queryFn: () => getUserTasks(id!),
    enabled: !!id && activeTab === 'tasks',
  });

  const { data: logs, isLoading: logsLoading } = useQuery({
    queryKey: ['userLogs', id],
    queryFn: () => getUserLogs(id!),
    enabled: !!id && activeTab === 'logs',
  });

  const statusMutation = useMutation({
    mutationFn: (status: 'active' | 'disabled') => updateUserStatus(id!, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user', id] });
      setConfirmModal({ ...confirmModal, isOpen: false });
      addToast('用户状态已更新');
    },
    onError: () => {
      addToast('修改用户状态失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const passwordForm = useRef<HTMLFormElement>(null);
  const [resetting, setResetting] = useState(false);

  async function submitReset() {
    const form = passwordForm.current;
    if (!form || !id || resetting || provider?.mode !== 'local') return;
    const values = new FormData(form);
    const password = String(values.get('password') ?? '');
    if (password.trim().length < 16 || new TextEncoder().encode(password).length > 72) {
      return addToast('新密码至少 16 个字符，最多 72 个 UTF-8 字节', 'error');
    }
    if (password !== values.get('confirm')) return addToast('两次输入的密码不一致', 'error');
    setResetting(true);
    try {
      await resetUserPassword(id, password);
      form.reset();
      setConfirmModal({ ...confirmModal, isOpen: false });
      addToast('用户密码已重置');
    } catch {
      addToast('重置密码失败，请稍后重试', 'error');
    } finally {
      setResetting(false);
    }
  }

  const deleteMutation = useMutation({
    mutationFn: () => deleteUser(id!),
    onSuccess: () => {
      navigate('/users');
    },
    onError: () => {
      addToast('删除用户失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  if (userLoading) return <div className="p-8 text-center text-gray-500">Loading...</div>;
  if (!user) return <div className="p-8 text-center text-red-500">User not found</div>;

  const taskColumns = [
    {
      accessorKey: 'title',
      header: '标题',
      cell: (info: any) => <span className="font-medium text-gray-900">{info.getValue()}</span>,
    },
    { accessorKey: 'priority', header: '优先级', cell: (info: any) => <PriorityBadge priority={info.getValue()} /> },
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
            className={`text-xs px-2 py-1 rounded-full ${s === 'completed' ? 'bg-green-100 text-green-700' : s === 'trash' ? 'bg-gray-100 text-gray-500' : 'bg-blue-100 text-blue-700'}`}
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
  ];

  const logColumns = [
    {
      accessorKey: 'createdAt',
      header: '时间',
      cell: (info: any) => dayjs(info.getValue()).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      accessorKey: 'action',
      header: '操作类型',
      cell: (info: any) => <span className="font-mono text-xs bg-gray-100 px-2 py-1 rounded">{info.getValue()}</span>,
    },
    {
      accessorKey: 'detail',
      header: '详情',
      cell: (info: any) => <span className="text-gray-500 text-xs truncate max-w-xs block">{info.getValue()}</span>,
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-4">
        <Link to="/users" className="p-2 hover:bg-gray-100 rounded-full transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-500" />
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
          用户详情
          <UserStatusBadge status={user.status} />
        </h1>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="flex border-b border-gray-100">
          <button
            onClick={() => setActiveTab('info')}
            className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === 'info' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            基本信息
          </button>
          <button
            onClick={() => setActiveTab('tasks')}
            className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === 'tasks' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            任务数据
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === 'logs' ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            操作日志
          </button>
        </div>

        <div className="p-6">
          {activeTab === 'info' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-1">用户名</h3>
                    <div className="text-lg font-medium text-gray-900">{user.name}</div>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-1">邮箱</h3>
                    <div className="text-lg font-medium text-gray-900">{user.email}</div>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-1">注册时间</h3>
                    <div className="flex items-center gap-2 text-gray-900">
                      <Calendar className="w-4 h-4 text-gray-400" />
                      {dayjs(user.createdAt).format('YYYY-MM-DD HH:mm:ss')}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-1">最近登录</h3>
                    <div className="flex items-center gap-2 text-gray-900">
                      <Clock className="w-4 h-4 text-gray-400" />
                      {user.lastLoginAt ? dayjs(user.lastLoginAt).format('YYYY-MM-DD HH:mm:ss') : '从未登录'}
                    </div>
                  </div>
                </div>

                <div className="bg-gray-50 rounded-xl p-6 border border-gray-100">
                  <h3 className="text-sm font-medium text-gray-900 mb-4 flex items-center gap-2">
                    <Activity className="w-4 h-4" />
                    管理操作
                  </h3>
                  <div className="space-y-3">
                    {provider?.mode === 'local' && <button
                      onClick={() => setConfirmModal({ isOpen: true, type: 'reset' })}
                      className="w-full flex items-center justify-between px-4 py-3 bg-white border border-gray-200 rounded-lg hover:border-primary/50 transition-colors text-sm font-medium text-gray-700"
                    >
                      <div className="flex items-center gap-3">
                        <Key className="w-4 h-4 text-gray-400" />
                        重置密码
                      </div>
                    </button>}

                    {user.status === 'active' ? (
                      <button
                        onClick={() => setConfirmModal({ isOpen: true, type: 'disable' })}
                        className="w-full flex items-center justify-between px-4 py-3 bg-white border border-gray-200 rounded-lg hover:border-warning/50 transition-colors text-sm font-medium text-warning"
                      >
                        <div className="flex items-center gap-3">
                          <ShieldOff className="w-4 h-4" />
                          禁用账号
                        </div>
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmModal({ isOpen: true, type: 'enable' })}
                        className="w-full flex items-center justify-between px-4 py-3 bg-white border border-gray-200 rounded-lg hover:border-success/50 transition-colors text-sm font-medium text-success"
                      >
                        <div className="flex items-center gap-3">
                          <ShieldCheck className="w-4 h-4" />
                          启用账号
                        </div>
                      </button>
                    )}

                    <button
                      onClick={() => setConfirmModal({ isOpen: true, type: 'delete' })}
                      className="w-full flex items-center justify-between px-4 py-3 bg-red-50 border border-red-100 rounded-lg hover:bg-red-100 transition-colors text-sm font-medium text-red-600 mt-6"
                    >
                      <div className="flex items-center gap-3">
                        <Trash2 className="w-4 h-4" />
                        永久删除用户
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'tasks' && (
            <div className="space-y-6">
              <div className="grid grid-cols-4 gap-4">
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                  <div className="text-sm text-gray-500 mb-1">总任务数</div>
                  <div className="text-2xl font-bold">{user.taskCount}</div>
                </div>
                {/* Add more stats if needed */}
              </div>
              <DataTable columns={taskColumns} data={tasks || []} isLoading={tasksLoading} />
            </div>
          )}

          {activeTab === 'logs' && <DataTable columns={logColumns} data={logs || []} isLoading={logsLoading} />}
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => {
          if (resetting) return;
          passwordForm.current?.reset();
          setConfirmModal({ ...confirmModal, isOpen: false });
        }}
        onConfirm={() => {
          if (confirmModal.type === 'reset') void submitReset();
          else if (confirmModal.type === 'delete') deleteMutation.mutate();
          else statusMutation.mutate(confirmModal.type === 'disable' ? 'disabled' : 'active');
        }}
        title={
          confirmModal.type === 'reset'
            ? '重置密码'
            : confirmModal.type === 'delete'
              ? '永久删除用户'
              : confirmModal.type === 'disable'
                ? '禁用用户'
                : '启用用户'
        }
        content={
          confirmModal.type === 'reset' ? (
            <form key={id} ref={passwordForm} className="space-y-3"
              onSubmit={(event) => { event.preventDefault(); void submitReset(); }}>
              <p>为 <strong>{user.email}</strong> 设置新密码，至少 16 个字符，最多 72 个 UTF-8 字节。</p>
              {['password', 'confirm'].map((name) => (
                <label key={name} className="flex flex-col gap-1">
                  {name === 'password' ? '新密码' : '确认新密码'}
                  <input type="password" name={name} autoComplete="new-password" minLength={16}
                    required disabled={resetting} className="rounded-lg border border-gray-200 px-3 py-2" />
                </label>
              ))}
              <button type="submit" hidden disabled={resetting}>确认重置</button>
            </form>
          ) : confirmModal.type === 'delete' ? (
            <div className="text-red-500">
              <p>
                确定要永久删除用户 <strong>{user.name}</strong> 吗？
              </p>
              <p className="mt-2 text-sm">此操作不可逆，将同时删除该用户的所有任务和清单数据。</p>
            </div>
          ) : (
            `确定要${confirmModal.type === 'disable' ? '禁用' : '启用'}用户 ${user.name} 吗？`
          )
        }
        isDanger={confirmModal.type === 'delete' || confirmModal.type === 'disable'}
        isLoading={statusMutation.isPending || resetting || deleteMutation.isPending}
      />
    </div>
  );
}
