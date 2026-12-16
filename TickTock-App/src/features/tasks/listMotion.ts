export const taskBoundary = (id: string) => `list-task-${id}`;
export const filterTaskBoundary = (filter: string, id: string) => `filter-task-${filter}-${id}`;
export const todayCreateBoundary = 'today-create-task';
export const matrixCreateBoundary = (quadrant: string) => `matrix-create-${quadrant}`;

export const taskFilterLabels = { today: '今日', done: '已完成', trash: '回收站' } as const;
