import { Feedback } from '../components/Feedback';
import { WorkspaceSettings } from '../mobile/MobileSettings';
import { type ChangeEvent, useState, useEffect, useRef, startTransition } from 'react';
import { motion } from 'motion/react';
import { User, Lock, Save, Loader2, Download, Upload } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../store/AuthStore';
import { useToast } from '../contexts/ToastContext';
import { useTaskStore } from '../store/TaskStore';
import { useNavigate } from 'react-router-dom';

interface UserProfile {
  id: string;
  email: string;
  name: string;
  status: string;
  createdAt: string;
}

import { useLoginProvider } from '../../../UacLogin';
import { AccountForm } from '../desktop/Account';
import { Link } from 'react-router-dom';

export default function Settings({ passwordOnly = false }: { passwordOnly?: boolean } = {}) {
  const { provider } = useLoginProvider();
  const { user, verifySession, logout } = useAuth();
  const { reloadData } = useTaskStore();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const lastUser = useRef(user);
  useEffect(() => {
    const previous = lastUser.current;
    lastUser.current = user;
    if (!user || previous?.id !== user.id || previous.name === user.name) return;
    startTransition(() => {
      setProfile(current => current?.id === user.id ? { ...current, ...user } : current);
      setName(draft => draft === previous.name ? user.name : draft);
    });
  }, [user]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // 密码修改
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState<'json' | 'csv' | null>(null);

  useEffect(() => {
    if (passwordOnly) setLoading(false);
    else loadProfile();
  }, [passwordOnly]);

  const loadProfile = async () => {
    try {
      const res: any = await apiClient.get('/auth/me');
      if (res.success) {
        setProfile(res.data.user);
        setName(res.data.user.name);
      }
    } catch {
      showToast('加载个人信息失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleExportTasks = async (format: 'json' | 'csv') => {
    setExporting(format);
    try {
      const res: any = await apiClient.get(`/tasks/export?format=${format}`);
      if (res.success) {
        const blob = new Blob([res.data.content], { type: res.data.mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.data.filename || `tasks.${format}`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`任务${format.toUpperCase()}导出成功`, 'success');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || '导出失败', 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleImportTasks = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const format = lowerName.endsWith('.json') ? 'json' : lowerName.endsWith('.csv') ? 'csv' : null;
    if (!format) {
      showToast('仅支持 .json 或 .csv 文件', 'error');
      return;
    }

    setImporting(true);
    try {
      const content = await file.text();
      const res: any = await apiClient.post('/tasks/import', { format, content });
      if (res.success) {
        await reloadData();
        showToast(`导入成功：${res.data.imported} 条任务`, 'success');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || '导入失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleUpdateProfile = async () => {
    if (!name.trim()) {
      showToast('昵称不能为空', 'error');
      return;
    }
    setSaving(true);
    try {
      const res: any = await apiClient.put('/auth/profile', { name: name.trim() });
      if (res.success) {
        setProfile(res.data.user);
        showToast('个人信息已更新', 'success');
        verifySession();
      }
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || '更新失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 6) {
      showToast('新密码至少 6 位', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('两次输入的新密码不一致', 'error');
      return;
    }
    setChangingPwd(true);
    try {
      const res: any = await apiClient.post('/auth/reset-password', { oldPassword, newPassword });
      if (res.success) {
        showToast('密码修改成功', 'success');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        await logout();
        navigate('/login');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || '密码修改失败', 'error');
    } finally {
      setChangingPwd(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-surface">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-surface">
      <div className="max-w-2xl mx-auto px-6 py-8 space-y-8">
        {!passwordOnly && <><motion.h1
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-2xl font-bold text-gray-800"
        >
          个人设置
        </motion.h1>

        {/* 个人信息 */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-primary/10 rounded-xl">
              <User className="w-5 h-5 text-primary" />
            </div>
            <h2 className="text-lg font-semibold text-gray-800">个人信息</h2>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">邮箱</label>
              <input
                type="text"
                value={profile?.email || ''}
                disabled
                className="w-full px-4 py-2.5 rounded-xl bg-gray-50 text-gray-500 border border-gray-200 cursor-not-allowed"
              />
              <p className="text-xs text-gray-400 mt-1">邮箱不可更改</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">昵称</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={50}
                className="w-full px-4 py-2.5 rounded-xl bg-surface border border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">注册时间</label>
              <input
                type="text"
                value={profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString('zh-CN') : ''}
                disabled
                className="w-full px-4 py-2.5 rounded-xl bg-gray-50 text-gray-500 border border-gray-200 cursor-not-allowed"
              />
            </div>

            <button
              onClick={handleUpdateProfile}
              disabled={saving || name === profile?.name}
              className="flex items-center gap-2 px-5 py-2.5 bg-primary text-white rounded-xl hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              保存修改
            </button>
          </div>
        </motion.div>

        </>}
        {!passwordOnly && <Link className="text-primary" to="/local-users">进入本地模式</Link>}
        {/* 修改密码 */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-amber-50 rounded-xl">
              <Lock className="w-5 h-5 text-amber-600" />
            </div>
            <h2 className="text-lg font-semibold text-gray-800">修改密码</h2>
          </div>

          {provider?.mode === 'uac' && (passwordOnly ? <a className="text-primary font-medium" href={provider.accountUrl}>前往 UAC 修改密码</a>
            : (profile?.email || user?.email) && <AccountForm operation="recover" accountEmail={profile?.email || user?.email} />)}
          {provider?.mode === 'local' && <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">当前密码</label>
              <input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="输入当前密码"
                className="w-full px-4 py-2.5 rounded-xl bg-surface border border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">新密码</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="至少 6 位"
                className="w-full px-4 py-2.5 rounded-xl bg-surface border border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1.5">确认新密码</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入新密码"
                className="w-full px-4 py-2.5 rounded-xl bg-surface border border-gray-200 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
              />
            </div>

            <button
              onClick={handleChangePassword}
              disabled={changingPwd || !oldPassword || !newPassword || !confirmPassword}
              className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 text-white rounded-xl hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {changingPwd ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              修改密码
            </button>
          </div>}
        </motion.div>

        {!passwordOnly && <>{/* 账号信息 */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
        >
          <p className="text-sm text-gray-500">
            账号 ID: <span className="font-mono text-gray-400">{profile?.id}</span>
          </p>
          <p className="text-sm text-gray-500 mt-1">
            账号状态:{' '}
            <span className={profile?.status === 'ACTIVE' ? 'text-green-600' : 'text-amber-600'}>
              {profile?.status === 'ACTIVE' ? '正常' : '待审核'}
            </span>
          </p>
        </motion.div>

        <WorkspaceSettings dataOnly />

        {/* 任务导入导出 */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-blue-50 rounded-xl">
              <Download className="w-5 h-5 text-blue-600" />
            </div>
            <h2 className="text-lg font-semibold text-gray-800">任务导入 / 导出</h2>
          </div>
          <p className="text-sm text-gray-500 mb-4">支持 JSON / CSV 格式备份与恢复任务数据。</p>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => handleExportTasks('json')}
              disabled={exporting !== null}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting === 'json' ? '导出中...' : '导出 JSON'}
            </button>
            <button
              onClick={() => handleExportTasks('csv')}
              disabled={exporting !== null}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting === 'csv' ? '导出中...' : '导出 CSV'}
            </button>
            <label className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              {importing ? '导入中...' : '导入文件'}
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={handleImportTasks}
                disabled={importing}
              />
            </label>
          </div>
        </motion.div>
        <Feedback />
        </>}
      </div>
    </div>
  );
}
