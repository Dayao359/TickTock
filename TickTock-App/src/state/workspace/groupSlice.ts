import { t as tr } from '@/shared/i18n';
import { groupsApi } from '@/features/tasks/api/groupsApi';
import type { GroupSlice, WorkspaceSlice } from '@/state/workspace/types';

export const createGroupSlice: WorkspaceSlice<GroupSlice> = (set, get) => ({
  groups: [],

  addGroup: async (label, color = '#3B82F6') => {
    try {
      const response = await groupsApi.create({ label, color });
      if (!response.success) return false;
      set((state) => ({ groups: [...state.groups, response.data] }));
      return true;
    } catch (error) {
      console.error('添加分组失败:', error);
      return false;
    }
  },

  renameGroup: async (id, label) => {
    const response = await groupsApi.update(id, { label });
    if (!response.success) throw new Error(tr("重命名失败"));
    set((state) => ({
      groups: state.groups.map((group) => (group.id === id ? { ...group, label } : group)),
    }));
  },

  updateGroupColor: async (id, color) => {
    const previousGroups = get().groups;
    set((state) => ({
      groups: state.groups.map((group) => (group.id === id ? { ...group, color } : group)),
    }));
    try {
      await groupsApi.update(id, { color });
    } catch (error) {
      console.error('更新分组颜色失败:', error);
      set({ groups: previousGroups });
    }
  },

  deleteGroup: async (id) => {
    const response = await groupsApi.delete(id);
    if (!response.success) throw new Error(tr("删除失败"));
    set((state) => ({
      groups: state.groups.filter((group) => group.id !== id),
      tasks: state.tasks.map((task) =>
        task.groupId === id ? { ...task, groupId: null, group: '' } : task,
      ),
    }));
  },
});
