import type { Priority } from '@ticktock/shared-types/common';

export function PriorityBadge({ priority }: { priority: Priority }) {
  const config = {
    high: { label: '高', className: 'bg-red-100 text-red-700' },
    medium: { label: '中', className: 'bg-orange-100 text-orange-700' },
    low: { label: '低', className: 'bg-blue-100 text-blue-700' },
    none: { label: '无', className: 'bg-gray-100 text-gray-500' },
  };

  const { label, className } = config[priority] || config.none;

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${className}`}>{label}</span>
  );
}
