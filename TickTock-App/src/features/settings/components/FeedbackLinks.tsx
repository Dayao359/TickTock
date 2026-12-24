import { useState } from 'react';
import { Clipboard, Image, Linking, Pressable, Text, View } from 'react-native';
import { useTranslation } from '@/shared/i18n';
import community from './community.json';

const issues = 'https://github.com/Dayao359/TickTock/issues';
const links = [
  ['功能建议', issues + '/new?template=feature.yml'],
  ['Bug 反馈', issues + '/new?template=bug.yml'],
  ['查看已有议题', issues],
];

export function FeedbackLinks({ isDark, group = community }: { isDark: boolean; group?: typeof community }) {
  const tr = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const number = group.number.trim();
  const ink = isDark ? '#F3F4F6' : '#1F2937';
  const accent = isDark ? '#93C5FD' : '#1D4ED8';
  const muted = isDark ? '#CBD5E1' : '#526077';
  const row = { minHeight: 44, justifyContent: 'center' as const };

  function copyNumber() {
    try {
      Clipboard.setString(number);
      setMessage(tr('已复制群号'));
    } catch {
      setMessage(tr('请手动选择群号复制'));
    }
  }

  return <View>
    <Text style={{ color: muted, lineHeight: 21 }}>
      {tr('以下链接会打开 GitHub。议题公开，请勿附上个人信息、密钥或备份。')}
    </Text>
    {links.map(([label, url]) => (
      <Pressable key={url} accessibilityRole="link" accessibilityLabel={tr(label) + ' · GitHub'} style={row}
        onPress={() => {
          setMessage('');
          Linking.openURL(url).catch(() => setMessage(tr('无法打开 GitHub，请复制链接到浏览器。') + '\n' + url));
        }}>
        <Text className="text-base font-medium" style={{ color: accent }}>{tr(label)} ↗</Text>
      </Pressable>
    ))}
    {/^[1-9]\d{4,11}$/.test(number) && <>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={row}
        onPress={() => { setMessage(''); setExpanded(!expanded); }}>
        <Text className="text-base font-medium" style={{ color: ink }}>{tr('QQ 用户交流群')} {expanded ? '−' : '+'}</Text>
      </Pressable>
      {expanded && <>
        <View className="flex-row items-center flex-wrap">
          <Text selectable className="text-lg font-semibold mr-4" style={{ color: ink }}>{number}</Text>
          <Pressable accessibilityRole="button" style={row} onPress={copyNumber}>
            <Text style={{ color: accent }}>{tr('复制群号')}</Text>
          </Pressable>
        </View>
        <Text style={{ color: muted }}>{tr('在 QQ 里搜索群号即可加群。')}</Text>
        {!imageFailed && group.qr.startsWith('data:image/png;base64,') &&
          <Image accessible accessibilityLabel={tr('QQ 群二维码')} source={{ uri: group.qr }}
            resizeMode="contain" style={{ width: '100%', height: 200, marginTop: 12 }}
            onError={() => setImageFailed(true)} />}
      </>}
    </>}
    {!!message && <Text selectable accessibilityLiveRegion="polite" style={{ color: ink }}>{message}</Text>}
  </View>;
}
