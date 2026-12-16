import type { AdminUser } from '@ticktock/shared-types/admin';

export function UserStatusBadge({ status }: { status: AdminUser['status'] }) {
  const isOk = status === 'active';
  const isPending = status === 'pending';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
        isOk ? 'bg-green-100 text-green-800' : isPending ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'
      }`}
    >
      {isOk ? '正常' : isPending ? '待审核' : '已禁用'}
    </span>
  );
}
