import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DropdownRow, type DropdownControls } from '@/features/settings/components/SettingsDropdown';
import { AnchoredMenu } from '@/shared/components/ui/AnchoredMenu';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';

type Props = DropdownControls & {
  yearly: boolean;
  month: number;
  day: number;
  select: (month: number, day: number) => void;
};

export default function RepeatDateDropdown({ yearly, month, day, select, ...controls }: Props) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const [page, setPage] = useState(month);
  const ink = dark ? '#F1F5F9' : '#182331';
  const accent = dark ? '#9DBDFF' : '#255CC2';
  // Leap day remains selectable even when the first occurrence is in a common year.
  const count = yearly ? new Date(Date.UTC(2000, page, 0)).getUTCDate() : 31;
  const label = yearly ? tr('每年{0}月{1}日', month, day) : tr('每月{0}日', day);
  return (
    <DropdownRow
      {...controls}
      title={tr('重复日期')}
      value={label}
      edgeAligned
      onOpen={() => {
        setPage(month);
        controls.onOpen();
      }}
    >
      {(anchor) => (
        <AnchoredMenu
          anchor={anchor}
          count={Math.ceil(count / 7) + Number(yearly)}
          preferredWidth={318}
          inline={Platform.OS === 'ios'}
          onClose={controls.onClose}
        >
          {(height) => (
            <View style={{ paddingHorizontal: 6 }}>
              {yearly && (
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('上一个月')}
                    onPress={() => setPage(page === 1 ? 12 : page - 1)}
                    style={{ width: 44, height, justifyContent: 'center', alignItems: 'center' }}
                  >
                    <Ionicons name="chevron-back" color={ink} size={19} />
                  </Pressable>
                  <Text style={{ fontWeight: '600', color: ink, fontSize: 16 }}>{tr('{0}月', page)}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('下一个月')}
                    onPress={() => setPage((page % 12) + 1)}
                    style={{ width: 44, height, justifyContent: 'center', alignItems: 'center' }}
                  >
                    <Ionicons name="chevron-forward" color={ink} size={19} />
                  </Pressable>
                </View>
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {Array.from({ length: count }, (_, i) => i + 1).map((d) => {
                  const checked = d === day && (!yearly || page === month);
                  return (
                    <Pressable
                      key={d}
                      accessibilityRole="button"
                      accessibilityState={{ selected: checked }}
                      accessibilityLabel={yearly ? tr('{0}月{1}日', page, d) : tr('每月{0}日', d)}
                      onPress={() => {
                        select(page, d);
                        controls.onClose();
                      }}
                      style={{ width: '14.28%', height, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <View
                        style={{
                          width: '94%',
                          minHeight: height - 6,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 10,
                          backgroundColor: checked ? accent : 'transparent',
                        }}
                      >
                        <Text style={{ fontSize: 15, color: checked ? (dark ? '#132538' : 'white') : ink }}>
                          {d}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </AnchoredMenu>
      )}
    </DropdownRow>
  );
}
