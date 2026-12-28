import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useState } from 'react';
import { Text, Pressable, Linking } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';
import { useLanguage } from '@/shared/i18n';
import { SUPPORT_EMAIL } from '@/shared/config';
const policy = {
  zh: [
    [
      '本地模式',
      'TickTock 在这台设备上保存昵称、头像、任务、图片、习惯打卡、专注记录和偏好。你可以离线使用。导出备份会把这些内容写入你选择保存或分享的文件。能读取该文件的人也能读取其中的内容。设备系统备份取决于你的系统设置。',
    ],
    [
      '账号和同步',
      '登录时，TickTock 和账号认证服务处理你输入的账号、密码及所需的验证码。手机保存会话凭据。「记住我」保存登录信息供下次填写，「自动登录」允许使用有效会话。使用云工作区时，业务记录保存在账号下。确认上传本地档案后，所选档案的业务记录、任务图片会发送到显示的账号，供其他已登录的设备读取。',
    ],
    [
      '相机和照片',
      '你主动选图时，系统将选中的图片交给 TickTock。拍照时会请求相机权限，可在系统设置中关闭。',
    ],
    [
      '保存、删除与联系',
      '本地数据保留在 App 存储中。卸载前可先导出备份。已导出的文件需在其保存位置管理。退出账号后云端记录仍会保留。你可以在工作区管理任务，或在回收站选中任务后确认永久删除。如需查阅、更正或删除账号资料，请联系你使用的同步服务的运营者。',
    ],
  ],
  en: [
    [
      'Local mode',
      'TickTock stores your local name, avatar, tasks, images, habit check-ins, focus sessions and preferences on this device. You can use this mode offline. Exporting writes your data to a file you choose to save or share. Anyone with access to the file can read it. Device backups depend on your operating system settings.',
    ],
    [
      'Accounts and sync',
      'When you sign in, TickTock and its authentication service process your account details, password and any verification code required. Your device stores session credentials. Remember me saves sign-in details for future entry. Automatic sign-in reuses a valid session. Cloud workspace records are stored under your account. Confirming a local upload sends that profile’s workspace records and task images to the account shown, so your other signed-in devices can access them.',
    ],
    [
      'Camera and photos',
      'The system shares the photos you select with TickTock. Taking a photo requires camera access. You can change camera permission in system settings.',
    ],
    [
      'Retention, deletion and contact',
      'Local data stays in app storage. Export a backup before uninstalling if you want to keep a copy. Manage exported files where you saved them. Signing out leaves cloud records in your account. You can manage tasks in the workspace. To permanently delete tasks, select them in the trash and confirm deletion. To request access, correction or deletion of account information, contact the operator of your sync service.',
    ],
  ],
};
export default function PrivacyScreen() {
  const appLanguage = useLanguage(s => s.language);
  const [override, setLang] = useState<'en' | 'zh'>();
  const lang = override ?? appLanguage;
  const dark = useUIStore((s) => s.isDark),
    color = dark ? '#f3f4f6' : '#172033';
  const backgroundColor = dark ? '#111827' : 'white';
  return (
    <EdgeScrollView
      edgeColor={backgroundColor}
      style={{ backgroundColor }}
      contentContainerStyle={{ padding: 24, gap: 14 }}
    >
      <Text style={{ fontSize: 24, fontWeight: '700', color }}>
        {lang === 'zh' ? 'TickTock 隐私政策' : 'TickTock Privacy Policy'}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => setLang(lang === 'en' ? 'zh' : 'en')}>
        <Text style={{ color: dark ? '#93c5fd' : '#1d4ed8' }}>
          {lang === 'en' ? '中文' : 'English'}
        </Text>
      </Pressable>
      {policy[lang].map(([heading, body]) => (
        <Text key={heading} selectable style={{ color, fontSize: 16, lineHeight: 25 }}>
          <Text style={{ fontWeight: '700' }}>{heading + '\n'}</Text>
          {body}
        </Text>
      ))}
      {!!SUPPORT_EMAIL && <Text
        accessibilityRole="link"
        selectable
        style={{ color: dark ? '#93c5fd' : '#1d4ed8' }}
        onPress={() => void Linking.openURL('mailto:' + SUPPORT_EMAIL)}
      >
        {SUPPORT_EMAIL}
      </Text>}
    </EdgeScrollView>
  );
}
