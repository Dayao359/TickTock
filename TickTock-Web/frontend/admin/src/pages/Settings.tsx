import React, { useState, useEffect, startTransition } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { useAuthStore } from '../store/authStore';
import { getSystemConfig, updateSystemConfig, getAdmins, createAdmin, deleteAdmin, changeAdminPassword } from '../api/settings';
import { useLoginProvider } from '../../../UacLogin';
import { DataTable } from '../components/DataTable';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Admin, AdminRole, SystemConfig } from '@ticktock/shared-types/admin';
import { Save, Plus, Trash2, Download, X } from 'lucide-react';
import { useToastStore } from '../components/Toast';
import { getUsers } from '../api/users';
import { getTasks } from '../api/tasks';
import { getGroups } from '../api/groups';
import dayjs from 'dayjs';

function ChangePassword({ id }: { id: string }) {
  const { provider } = useLoginProvider();
  const [pending, setPending] = useState(false);
  const addToast = useToastStore((s) => s.addToast);
  const logout = useAuthStore((s) => s.logout);
  const queryClient = useQueryClient();
  if (provider?.mode !== 'local') return null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get('password') ?? '');
    if (password !== values.get('confirm')) return addToast('两次输入的密码不一致', 'error');
    if (password.trim().length < 16 || new TextEncoder().encode(password).length > 72) {
      return addToast('新密码至少 16 个字符，最多 72 个 UTF-8 字节', 'error');
    }
    setPending(true);
    try {
      await changeAdminPassword(id, password);
      form.reset();
      queryClient.clear();
      logout();
      addToast('密码已更新，请重新登录');
    } catch {
      addToast('密码修改失败，请稍后重试', 'error');
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="mb-6 rounded-xl bg-gray-50 p-4 text-sm">
      <summary className="cursor-pointer font-medium text-primary">修改我的管理员密码</summary>
      <p className="my-3 text-gray-600">新密码也用于此账号的个人工作区。修改后请重新登录。</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-4">
        {['password', 'confirm'].map((name) => (
          <label key={name} className="flex flex-col gap-1">
            {name === 'password' ? '新密码（至少 16 个字符）' : '确认新密码'}
            <input type="password" name={name} autoComplete="new-password" required minLength={16}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2" />
          </label>
        ))}
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">
          保存并重新登录
        </button>
      </form>
    </details>
  );
}

export default function Settings() {
  usePageTitle('系统配置');
  const queryClient = useQueryClient();
  const currentAdmin = useAuthStore((state) => state.admin);
  const addToast = useToastStore((state) => state.addToast);

  const [configForm, setConfigForm] = useState<SystemConfig | null>(null);
  const [isAdminFormOpen, setIsAdminFormOpen] = useState(false);
  const [adminForm, setAdminForm] = useState({ email: '', name: '', role: 'NORMAL' as AdminRole });
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; admin: Admin | null }>({
    isOpen: false,
    admin: null,
  });

  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: ['systemConfig'],
    queryFn: getSystemConfig,
  });

  const { data: admins, isLoading: adminsLoading } = useQuery({
    queryKey: ['admins'],
    queryFn: getAdmins,
  });

  useEffect(() => {
    if (config) startTransition(() => setConfigForm(config));
  }, [config]);

  const configMutation = useMutation({
    mutationFn: (data: Partial<SystemConfig>) => updateSystemConfig(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['systemConfig'] });
      addToast('配置已保存');
    },
    onError: () => addToast('保存失败', 'error'),
  });

  const createAdminMutation = useMutation({
    mutationFn: (data: { email: string; name: string; role: AdminRole }) => createAdmin(data),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      setIsAdminFormOpen(false);
      setAdminForm({ email: '', name: '', role: 'NORMAL' });
      addToast(result.initialPassword ? `管理员已创建，初始密码: ${result.initialPassword}` : '管理员已创建');
    },
    onError: (err: any) => addToast(err.message || '创建失败', 'error'),
  });

  const deleteAdminMutation = useMutation({
    mutationFn: (id: string) => deleteAdmin(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      setDeleteModal({ isOpen: false, admin: null });
      addToast('管理员已删除');
    },
    onError: () => addToast('删除失败', 'error'),
  });

  const handleConfigSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (configForm) configMutation.mutate(configForm);
  };

  const handleAdminSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createAdminMutation.mutate(adminForm);
  };

  const handleExportJSON = async () => {
    try {
      const [usersRes, tasksRes, groupsRes] = await Promise.all([
        getUsers({ page: 1, pageSize: 10000 }),
        getTasks({ page: 1, pageSize: 10000 }),
        getGroups({ page: 1, pageSize: 10000 }),
      ]);

      const data = {
        users: usersRes?.list || [],
        tasks: tasksRes?.list || [],
        groups: groupsRes?.list || [],
        exportedAt: new Date().toISOString(),
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ticktock-export-${dayjs().format('YYYYMMDD-HHmmss')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      addToast('JSON 数据已导出');
    } catch {
      addToast('导出失败', 'error');
    }
  };

  const handleExportCSV = async () => {
    try {
      const [usersRes, tasksRes] = await Promise.all([
        getUsers({ page: 1, pageSize: 10000 }),
        getTasks({ page: 1, pageSize: 10000 }),
      ]);

      const users = usersRes?.list || [];
      const tasks = tasksRes?.list || [];

      const rows = users.map((u: any) => {
        const userTasks = tasks.filter((t: any) => t.userId === u.id);
        return {
          ID: u.id,
          姓名: u.name,
          邮箱: u.email,
          状态: u.status,
          注册时间: u.createdAt,
          任务总数: userTasks.length,
          已完成: userTasks.filter((t: any) => t.status === 'completed').length,
          进行中: userTasks.filter((t: any) => t.status === 'normal').length,
        };
      });

      if (rows.length === 0) {
        addToast('无数据可导出', 'error');
        return;
      }

      const headers = Object.keys(rows[0]);
      const csv = [headers.join(','), ...rows.map((r: any) => headers.map((h) => `"${r[h]}"`).join(','))].join('\n');

      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ticktock-report-${dayjs().format('YYYYMMDD-HHmmss')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      addToast('CSV 报表已导出');
    } catch {
      addToast('导出失败', 'error');
    }
  };

  if (currentAdmin?.role !== 'SUPER') {
    return <div className="p-8 text-center text-red-500">权限不足，仅超级管理员可访问。</div>;
  }

  const adminColumns = [
    { accessorKey: 'email', header: '邮箱' },
    { accessorKey: 'name', header: '姓名' },
    {
      accessorKey: 'role',
      header: '角色',
      cell: (info: any) => (info.getValue() === 'SUPER' ? '超级管理员' : '普通管理员'),
    },
    {
      accessorKey: 'status',
      header: '状态',
      cell: (info: any) =>
        info.getValue() === 'ACTIVE' ? '正常' : info.getValue() === 'PENDING' ? '待激活' : '已禁用',
    },
    {
      accessorKey: 'lastLoginAt',
      header: '最近登录',
      cell: (info: any) => (info.getValue() ? dayjs(info.getValue()).format('YYYY-MM-DD HH:mm') : '-'),
    },
    {
      id: 'actions',
      header: '操作',
      cell: (info: any) => {
        const admin = info.row.original;
        if (admin.id === currentAdmin.id) return <span className="text-xs text-gray-400">当前账号</span>;
        return (
          <button
            onClick={() => setDeleteModal({ isOpen: true, admin })}
            className="p-1.5 text-gray-500 hover:text-error hover:bg-error/10 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-8 max-w-5xl">
      <h1 className="text-2xl font-bold text-gray-900">系统配置</h1>

      <div className="bg-white rounded-2xl border border-gray-100 p-6">
        <h2 className="text-lg font-semibold mb-6">客户端默认配置</h2>
        {configForm && (
          <form onSubmit={handleConfigSubmit} className="space-y-6 max-w-2xl">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">新用户默认分组 (英文逗号分隔)</label>
              <input
                type="text"
                value={configForm.defaultGroups.join(',')}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    defaultGroups: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">番茄钟工作时长(分)</label>
                <input
                  type="number"
                  value={configForm.focusWorkDuration}
                  onChange={(e) => setConfigForm({ ...configForm, focusWorkDuration: Number(e.target.value) })}
                  className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">短休息时长(分)</label>
                <input
                  type="number"
                  value={configForm.focusShortBreak}
                  onChange={(e) => setConfigForm({ ...configForm, focusShortBreak: Number(e.target.value) })}
                  className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">长休息时长(分)</label>
                <input
                  type="number"
                  value={configForm.focusLongBreak}
                  onChange={(e) => setConfigForm({ ...configForm, focusLongBreak: Number(e.target.value) })}
                  className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">回收站自动清空天数 (0为不自动清空)</label>
              <input
                type="number"
                value={configForm.trashAutoClearDays}
                onChange={(e) => setConfigForm({ ...configForm, trashAutoClearDays: Number(e.target.value) })}
                className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={configMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              保存配置
            </button>
          </form>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-lg font-semibold">管理员账号管理</h2>
          <button
            onClick={() => {
              setAdminForm({ email: '', name: '', role: 'NORMAL' });
              setIsAdminFormOpen(true);
            }}
            className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary/20 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            新增管理员
          </button>
        </div>

        <ChangePassword id={currentAdmin.id} />
        {isAdminFormOpen && (
          <div className="mb-6 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-sm font-semibold text-gray-900">新增管理员</h3>
              <button onClick={() => setIsAdminFormOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdminSubmit} className="flex flex-wrap items-end gap-4">
              <div className="flex-1 min-w-[180px]">
                <label className="block text-xs font-medium text-gray-500 mb-1">邮箱</label>
                <input
                  type="email"
                  value={adminForm.email}
                  onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                  required
                  placeholder="admin@example.com"
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block text-xs font-medium text-gray-500 mb-1">姓名</label>
                <input
                  type="text"
                  value={adminForm.name}
                  onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                  required
                  placeholder="管理员姓名"
                />
              </div>
              <div className="w-[140px]">
                <label className="block text-xs font-medium text-gray-500 mb-1">角色</label>
                <select
                  value={adminForm.role}
                  onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value as AdminRole })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                >
                  <option value="NORMAL">普通管理员</option>
                  <option value="SUPER">超级管理员</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={createAdminMutation.isPending}
                className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                创建
              </button>
            </form>
          </div>
        )}

        <DataTable columns={adminColumns} data={admins?.list || []} isLoading={adminsLoading} />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-6">
        <h2 className="text-lg font-semibold mb-6">数据维护</h2>
        <div className="flex gap-4">
          <button
            onClick={handleExportJSON}
            className="flex items-center gap-2 px-4 py-2 border border-gray-200 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors"
          >
            <Download className="w-4 h-4" />
            导出全量数据 (JSON)
          </button>
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-4 py-2 border border-gray-200 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors"
          >
            <Download className="w-4 h-4" />
            导出统计报表 (CSV)
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, admin: null })}
        onConfirm={() => deleteAdminMutation.mutate(deleteModal.admin!.id)}
        title="删除管理员"
        content={
          <p>
            确定要删除管理员 <strong>{deleteModal.admin?.name}</strong> ({deleteModal.admin?.email}) 吗？此操作不可逆。
          </p>
        }
        isDanger={true}
        isLoading={deleteAdminMutation.isPending}
      />
    </div>
  );
}
