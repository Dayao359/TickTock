import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { DataTable } from '../components/DataTable';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Announcement } from '@ticktock/shared-types/admin';
import {
  getAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  offlineAnnouncement,
  deleteAnnouncement,
  publishAnnouncement,
} from '../api/announcements';
import { useToastStore } from '../components/Toast';
import { Plus, Edit2, Trash2, PowerOff, Send } from 'lucide-react';
import dayjs from 'dayjs';

export default function Announcements() {
  usePageTitle('系统公告');
  const queryClient = useQueryClient();
  const addToast = useToastStore((state) => state.addToast);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [formData, setFormData] = useState({ title: '', content: '' });

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: 'delete' | 'offline' | 'publish';
    ann: Announcement | null;
  }>({ isOpen: false, type: 'delete', ann: null });

  const { data, isLoading } = useQuery({
    queryKey: ['announcements'],
    queryFn: () => getAnnouncements(),
  });

  const createMutation = useMutation({
    mutationFn: (data: { title: string; content: string }) => createAnnouncement({ ...data, status: 'draft' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      setIsFormOpen(false);
      setFormData({ title: '', content: '' });
      addToast('公告已创建（草稿）');
    },
    onError: () => addToast('创建公告失败', 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { title: string; content: string } }) =>
      updateAnnouncement(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      setIsFormOpen(false);
      setEditingAnn(null);
      addToast('公告已更新');
    },
    onError: () => addToast('更新公告失败', 'error'),
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => publishAnnouncement(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      setConfirmModal({ ...confirmModal, isOpen: false });
      addToast('公告已发布，已推送给所有用户');
    },
    onError: () => {
      addToast('发布公告失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const offlineMutation = useMutation({
    mutationFn: (id: string) => offlineAnnouncement(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      setConfirmModal({ ...confirmModal, isOpen: false });
      addToast('公告已下线');
    },
    onError: () => {
      addToast('下线公告失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAnnouncement(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
      setConfirmModal({ ...confirmModal, isOpen: false });
      addToast('公告已删除');
    },
    onError: () => {
      addToast('删除公告失败', 'error');
      setConfirmModal({ ...confirmModal, isOpen: false });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingAnn) {
      updateMutation.mutate({ id: editingAnn.id, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  };

  const columns = [
    {
      accessorKey: 'title',
      header: '标题',
      cell: (info: any) => <div className="font-medium text-gray-900">{info.getValue()}</div>,
    },
    {
      accessorKey: 'content',
      header: '内容摘要',
      cell: (info: any) => <div className="max-w-[300px] truncate text-gray-500 text-sm">{info.getValue()}</div>,
    },
    {
      accessorKey: 'status',
      header: '状态',
      cell: (info: any) => {
        const s = info.getValue();
        return (
          <span
            className={`text-xs px-2 py-1 rounded-full ${
              s === 'published'
                ? 'bg-green-100 text-green-700'
                : s === 'offline'
                  ? 'bg-gray-100 text-gray-500'
                  : 'bg-orange-100 text-orange-700'
            }`}
          >
            {s === 'published' ? '已发布' : s === 'offline' ? '已下线' : '草稿'}
          </span>
        );
      },
    },
    {
      accessorKey: 'publishedAt',
      header: '发布时间',
      cell: (info: any) => (info.getValue() ? dayjs(info.getValue()).format('YYYY-MM-DD HH:mm') : '-'),
    },
    {
      id: 'actions',
      header: '操作',
      cell: (info: any) => {
        const ann = info.row.original;
        return (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setEditingAnn(ann);
                setFormData({ title: ann.title, content: ann.content });
                setIsFormOpen(true);
              }}
              className="p-1.5 text-gray-500 hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
              title="编辑"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            {ann.status !== 'published' && (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'publish', ann })}
                className="p-1.5 text-gray-500 hover:text-success hover:bg-success/10 rounded-lg transition-colors"
                title="发布"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
            {ann.status === 'published' && (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'offline', ann })}
                className="p-1.5 text-gray-500 hover:text-warning hover:bg-warning/10 rounded-lg transition-colors"
                title="下线"
              >
                <PowerOff className="w-4 h-4" />
              </button>
            )}
            {ann.status !== 'published' && (
              <button
                onClick={() => setConfirmModal({ isOpen: true, type: 'delete', ann })}
                className="p-1.5 text-gray-500 hover:text-error hover:bg-error/10 rounded-lg transition-colors"
                title="删除"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">系统公告</h1>
        <button
          onClick={() => {
            setEditingAnn(null);
            setFormData({ title: '', content: '' });
            setIsFormOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          新建公告
        </button>
      </div>

      {isFormOpen ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-6">
          <h2 className="text-lg font-semibold mb-6">{editingAnn ? '编辑公告' : '新建公告'}</h2>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">标题</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors"
                required
                maxLength={50}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">内容</label>
              <textarea
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors min-h-[120px]"
                required
                maxLength={200}
              />
            </div>
            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                {editingAnn ? '保存' : '创建'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <DataTable columns={columns} data={data?.list || []} isLoading={isLoading} />
      )}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        onConfirm={() => {
          if (confirmModal.type === 'publish') publishMutation.mutate(confirmModal.ann!.id);
          else if (confirmModal.type === 'offline') offlineMutation.mutate(confirmModal.ann!.id);
          else deleteMutation.mutate(confirmModal.ann!.id);
        }}
        title={confirmModal.type === 'publish' ? '发布公告' : confirmModal.type === 'offline' ? '下线公告' : '删除公告'}
        content={
          confirmModal.type === 'publish'
            ? '确定要发布该公告吗？发布后将推送给所有用户。'
            : confirmModal.type === 'offline'
              ? '确定要下线该公告吗？下线后客户端将不再展示。'
              : '确定要删除该草稿吗？'
        }
        isDanger={confirmModal.type === 'delete'}
        isLoading={publishMutation.isPending || offlineMutation.isPending || deleteMutation.isPending}
      />
    </div>
  );
}
