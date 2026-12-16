import { PrismaClient, AdminRole, Status, Priority, RepeatRule, AnnouncementStatus } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'crypto';

const prisma = new PrismaClient();

const PRIORITIES: Priority[] = ['HIGH', 'MEDIUM', 'LOW', 'NONE'];
const REPEAT_RULES: RepeatRule[] = ['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

const CHINESE_NAMES = [
  '张伟',
  '李娜',
  '王芳',
  '刘洋',
  '陈明',
  '杨丽',
  '赵强',
  '黄敏',
  '周杰',
  '吴秀英',
  '徐磊',
  '孙悦',
  '马超',
  '朱婷',
  '胡勇',
  '郭静',
  '林峰',
  '何雪',
  '高远',
  '罗琳',
  '梁博',
  '宋佳',
  '唐昊',
  '韩冰',
  '曹宇',
  '邓颖',
  '冯程',
  '董欣',
  '萧然',
  '袁梦',
  '彭浩',
  '潘安',
  '蒋华',
  '蔡文',
  '贾玲',
  '苏畅',
  '叶枫',
  '阎良',
  '余光',
  '龙珊',
  '姜涛',
  '石磊',
  '崔莹',
  '严峻',
  '谭晶',
  '任泽',
  '范霞',
  '方正',
  '秦风',
  '雷鸣',
];

const GROUP_LABELS = [
  '工作',
  '个人',
  '购物',
  '学习',
  '健身',
  '旅行',
  '阅读',
  '项目A',
  '项目B',
  '家庭',
  '社交',
  '理财',
  '烹饪',
  '灵感',
  '每日习惯',
];

const TASK_TITLES = [
  '完成季度报告',
  '准备会议材料',
  '更新项目文档',
  '代码审查',
  '修复登录bug',
  '设计新首页',
  '写技术博客',
  '优化数据库查询',
  '学习TypeScript',
  '阅读《重构》',
  '每日跑步3公里',
  '整理桌面',
  '回复客户邮件',
  '购买生活用品',
  '约牙科检查',
  '准备生日派对',
  '提交项目方案',
  '更新简历',
  '学习React 19新特性',
  '备份重要数据',
  '参加线上课程',
  '写周总结',
  '清理代码仓库',
  '配置CI/CD',
  '制定月度计划',
  '复习英语单词',
  '买机票',
  '预约理发',
  '给父母打电话',
  '做早餐',
  '逛超市',
  '洗衣服',
  '拖地',
  '整理书柜',
  '提交报销',
  '写测试用例',
  '部署生产环境',
  '修改API文档',
  '调研竞品',
  '设计数据库表',
];

const ANNOUNCEMENT_TITLES = ['系统维护通知', '新功能：番茄钟计时器上线'];

const LOG_ACTIONS = [
  'admin_login',
  'user_disable',
  'user_enable',
  'user_delete',
  'task_delete',
  'config_update',
  'announcement_publish',
  'password_reset',
];

const GROUP_COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'];

function requireSeedEnv(name: 'SEED_ADMIN_EMAIL' | 'SEED_ADMIN_NAME' | 'SEED_ADMIN_PASSWORD'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`运行种子脚本前必须显式设置 ${name}`);
  }
  return value;
}

function randomDate(daysAgo: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - Math.floor(Math.random() * daysAgo));
  d.setHours(Math.floor(Math.random() * 24), Math.floor(Math.random() * 60), Math.floor(Math.random() * 60));
  return d;
}

function seededRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('禁止在生产环境运行破坏性种子脚本');
  }

  if (process.env.ALLOW_DESTRUCTIVE_SEED !== 'true') {
    throw new Error('运行种子脚本前必须显式设置 ALLOW_DESTRUCTIVE_SEED=true');
  }

  const adminEmail = requireSeedEnv('SEED_ADMIN_EMAIL');
  const adminName = requireSeedEnv('SEED_ADMIN_NAME');
  const adminPassword = requireSeedEnv('SEED_ADMIN_PASSWORD');
  if (adminPassword.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD 长度不能少于 12 位');
  }

  console.log('Seeding database...');

  await prisma.operationLog.deleteMany();
  await prisma.task.deleteMany();
  await prisma.taskGroup.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.user.deleteMany();
  await prisma.admin.deleteMany();
  await prisma.systemConfig.deleteMany();

  const hashPassword = async (pwd: string) => bcrypt.hash(pwd, 10);

  const superAdmin = await prisma.admin.create({
    data: {
      email: adminEmail,
      name: adminName,
      role: AdminRole.SUPER,
      status: Status.ACTIVE,
      password: await hashPassword(adminPassword),
    },
  });

  const createdUsers = [];
  for (let i = 0; i < 50; i++) {
    const createdDaysAgo = Math.floor(seededRandom(i * 7 + 1) * 180) + 1;
    const lastLoginDaysAgo = Math.floor(seededRandom(i * 7 + 2) * createdDaysAgo);

    const user = await prisma.user.create({
      data: {
        id: `user-${String(i + 1).padStart(3, '0')}`,
        email: `${CHINESE_NAMES[i % CHINESE_NAMES.length].toLowerCase()}${i}@example.com`,
        name: CHINESE_NAMES[i % CHINESE_NAMES.length],
        status: seededRandom(i * 7 + 3) > 0.1 ? Status.ACTIVE : Status.DISABLED,
        password: await hashPassword(crypto.randomUUID().slice(0, 12)),
        createdAt: randomDate(createdDaysAgo),
        lastLoginAt: randomDate(lastLoginDaysAgo || 1),
        lastLoginIp: `192.168.${Math.floor(seededRandom(i * 7 + 4) * 255)}.${Math.floor(seededRandom(i * 7 + 5) * 255)}`,
      },
    });
    createdUsers.push(user);
  }

  const createdGroups = [];
  let groupIdx = 0;
  for (let i = 0; i < 30; i++) {
    const userIdx = i % createdUsers.length;
    const group = await prisma.taskGroup.create({
      data: {
        id: `group-${String(i + 1).padStart(3, '0')}`,
        label: GROUP_LABELS[groupIdx % GROUP_LABELS.length],
        userId: createdUsers[userIdx].id,
        color: GROUP_COLORS[i % GROUP_COLORS.length],
        createdAt: createdUsers[userIdx].createdAt,
      },
    });
    createdGroups.push(group);
    groupIdx++;
  }

  for (let i = 0; i < 200; i++) {
    const userIdx = i % createdUsers.length;
    const userId = createdUsers[userIdx].id;
    const userGroups = createdGroups.filter((g) => g.userId === userId);
    const groupId =
      userGroups.length > 0 && seededRandom(i * 11 + 1) > 0.4
        ? userGroups[Math.floor(seededRandom(i * 11 + 2) * userGroups.length)].id
        : null;

    const priority = PRIORITIES[Math.floor(seededRandom(i * 11 + 3) * PRIORITIES.length)];
    const repeatRule =
      seededRandom(i * 11 + 4) > 0.7
        ? REPEAT_RULES[Math.floor(seededRandom(i * 11 + 5) * REPEAT_RULES.length)]
        : RepeatRule.NONE;

    const isCompleted = Math.floor(seededRandom(i * 11 + 6) * 3) === 1;
    const isDeleted = Math.floor(seededRandom(i * 11 + 6) * 3) === 2;

    const createdDaysAgo = Math.floor(seededRandom(i * 11 + 7) * 90) + 1;
    const hasDate = seededRandom(i * 11 + 8) > 0.3;
    const taskDate = hasDate ? randomDate(createdDaysAgo).toISOString().split('T')[0] : null;

    await prisma.task.create({
      data: {
        id: `task-${String(i + 1).padStart(4, '0')}`,
        title: TASK_TITLES[i % TASK_TITLES.length],
        userId,
        priority,
        date: taskDate,
        groupId,
        repeat: repeatRule,
        completed: isCompleted,
        deleted: isDeleted,
        deletedAt: isDeleted ? randomDate(1) : null,
        createdAt: randomDate(createdDaysAgo),
      },
    });
  }

  await prisma.announcement.createMany({
    data: [
      {
        id: 'ann-001',
        title: ANNOUNCEMENT_TITLES[0],
        content: '我们将于本周日凌晨 2 点进行系统维护，届时服务将短暂不可用，预计持续 30 分钟。',
        targetUserIds: null,
        status: AnnouncementStatus.PUBLISHED,
        publishAt: null,
        publishedAt: new Date(Date.now() - 86400000),
        createdBy: adminEmail,
        createdAt: new Date(Date.now() - 86400000 * 2),
        updatedAt: new Date(Date.now() - 86400000),
      },
      {
        id: 'ann-002',
        title: ANNOUNCEMENT_TITLES[1],
        content: '全新番茄钟功能已上线，帮助您更高效地管理时间和关注力！',
        targetUserIds: null,
        status: AnnouncementStatus.DRAFT,
        publishAt: null,
        publishedAt: null,
        createdBy: adminEmail,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  });

  const logsData = [];
  for (let i = 0; i < 30; i++) {
    const action = LOG_ACTIONS[Math.floor(seededRandom(i * 13 + 1) * LOG_ACTIONS.length)];
    const targetIdx = Math.floor(seededRandom(i * 13 + 2) * createdUsers.length);
    logsData.push({
      id: `log-${String(i + 1).padStart(3, '0')}`,
      adminId: superAdmin.id,
      adminEmail: superAdmin.email,
      action,
      targetId: createdUsers[targetIdx].id,
      targetType:
        action.startsWith('user') || action === 'password_reset'
          ? 'user'
          : action.startsWith('task')
            ? 'task'
            : action.startsWith('announcement')
              ? 'announcement'
              : 'system',
      detail: JSON.stringify({ action, timestamp: randomDate(30).toISOString() }),
      ip: `192.168.1.${Math.floor(seededRandom(i * 13 + 4) * 254) + 1}`,
      createdAt: randomDate(30),
    });
  }
  await prisma.operationLog.createMany({ data: logsData });

  await prisma.systemConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      defaultGroups: JSON.stringify(['工作', '个人', '购物']),
      focusWorkDuration: 25,
      focusShortBreak: 5,
      focusLongBreak: 15,
      trashAutoClearDays: 30,
    },
  });

  console.log('Seeding finished.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
