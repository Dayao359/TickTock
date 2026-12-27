import { t as tr } from '@/shared/i18n';
import { groupsApi } from '@/features/tasks/api/groupsApi';
import { workspaceGeneration } from '@/features/local/context';
import { defaultListId } from '@/features/tasks/taskViews';
import { preferences, savePreference } from '@/features/local/database';
import { readListName, saveListName } from '@/shared/lib/storage';
import type { GroupSlice, ListNameOwner, WorkspaceSlice } from '@/state/workspace/types';

export const createGroupSlice: WorkspaceSlice<GroupSlice> = (set, get) => {
  let owner: ListNameOwner | undefined;
  let revision = 0;
  return {
    groups: [],
    defaultListName: null,

    loadDefaultListName: async (next) => {
      owner = next;
      const read = ++revision;
      set({ defaultListName: null });
      const name =
        'localId' in next
          ? (await preferences(next.localId)).defaultListName
          : await readListName(next.accountId);
      if (read === revision) set({ defaultListName: name || null });
    },

    addGroup: async (label, color = '#3B82F6') => {
      const epoch = workspaceGeneration;
      try {
        const response = await groupsApi.create({ label, color });
        if (epoch !== workspaceGeneration || !response.success || !response.data?.id) return null;
        set((state) => ({ groups: [...state.groups, response.data] }));
        return response.data;
      } catch (error) {
        console.error('添加分组失败:', error);
        return null;
      }
    },

    renameGroup: async (id, label) => {
      if (id === defaultListId) {
        const name = label.trim();
        if (!owner || !name || name.length > 50) throw new Error(tr('重命名失败'));
        const profile = owner;
        if ('localId' in profile) await savePreference(profile.localId, 'defaultListName', name);
        else await saveListName(profile.accountId, name);
        if (owner === profile) {
          revision++;
          set({ defaultListName: name });
        }
        return;
      }
      const response = await groupsApi.update(id, { label });
      if (!response.success) throw new Error(tr('重命名失败'));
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
      if (id === defaultListId) return;
      const response = await groupsApi.delete(id);
      if (!response.success) throw new Error(tr('删除失败'));
      set((state) => ({
        groups: state.groups.filter((group) => group.id !== id),
        tasks: state.tasks.map((task) =>
          task.groupId === id ? { ...task, groupId: null, group: '' } : task,
        ),
      }));
    },
  };
};
