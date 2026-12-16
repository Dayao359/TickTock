import { prisma } from '../prisma';
import { logOperation } from '../utils/operationLog';
import { AppError } from '../utils/AppError';

export class SettingsService {
  /**
   * 获取系统配置（不存在则创建默认配置）
   */
  static async getConfig() {
    let config = await prisma.systemConfig.findUnique({ where: { id: 1 } });
    if (!config) {
      config = await prisma.systemConfig.create({
        data: {
          id: 1,
          defaultGroups: JSON.stringify(['工作', '个人', '购物']),
          focusWorkDuration: 25,
          focusShortBreak: 5,
          focusLongBreak: 15,
          trashAutoClearDays: 30,
        },
      });
    }

    return {
      ...config,
      defaultGroups: JSON.parse(config.defaultGroups),
    };
  }

  /**
   * 更新系统配置
   */
  static async updateConfig(adminId: string, adminEmail: string, role: string, data: any, ip: string) {
    if (role !== 'SUPER') {
      throw new AppError(403, 'Only SUPER admin can update settings', 'FORBIDDEN');
    }

    const { defaultGroups, focusWorkDuration, focusShortBreak, focusLongBreak, trashAutoClearDays } = data;

    const config = await prisma.systemConfig.update({
      where: { id: 1 },
      data: {
        defaultGroups: JSON.stringify(defaultGroups),
        focusWorkDuration,
        focusShortBreak,
        focusLongBreak,
        trashAutoClearDays,
      },
    });

    await logOperation(adminId, adminEmail, 'config_update', null, 'system', ip);

    return {
      ...config,
      defaultGroups: JSON.parse(config.defaultGroups),
    };
  }
}
