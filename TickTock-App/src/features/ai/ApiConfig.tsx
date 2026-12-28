import { useCallback, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import { useFocusEffect } from 'expo-router';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { changeSettings, ensureCurrent, resolveConfig, type useAiSession } from './permissions';
import { connection, normalizeBase, fetchModels, providerAvailable, testConnection } from './provider';
import { explain } from './sandbox';

type Session = ReturnType<typeof useAiSession>;
type Palette = { page: string; ink: string; secondary: string; accent: string; group: { backgroundColor: string; borderRadius: number } };
type Action = 'models' | 'test' | 'save' | 'forget';

export function ApiConfig({ session, c }: { session: Session; c: Palette }) {
  const { endpoint } = session;
  const [base, setBase] = useState(endpoint?.base ?? '');
  const [key, setKey] = useState('');
  const [model, setModel] = useState(endpoint?.model ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [limit, setLimit] = useState(8);
  const [tested, setTested] = useState<Session>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [action, setAction] = useState<Action>();
  const request = useRef<AbortController | null>(null);
  const busy = !!action || session.busy;
  const locked = busy || !providerAvailable;
  const savedKey = !!endpoint && base === endpoint.base;
  const matches = models.filter(id => id.toLowerCase().includes(model.trim().toLowerCase()));

  function reset(clearModels = true) {
    setTested(undefined);
    setNotice('');
    setError('');
    setLimit(8);
    if (clearModels) setModels([]);
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    setAction(undefined);
  }
  useFocusEffect(useCallback(() => () => {
    stop();
    setKey('');
    reset();
  }, []));

  async function run(which: Action) {
    if (request.current || session.busy) return;
    Keyboard.dismiss();
    const req = new AbortController();
    request.current = req;
    setAction(which);
    setNotice('');
    setError('');
    try {
      ensureCurrent(session);
      const input = { base, key, model };
      if (which === 'save' || which === 'forget') {
        if (which === 'save' && tested !== session) return;
        await changeSettings(session, data => which === 'forget'
          ? { disabled: data.disabled, enabled: false }
          : { ...data, enabled: true, provider: connection(input, data.provider) });
        if (req.signal.aborted) return;
        reset();
        setKey('');
        setBase(which === 'save' ? normalizeBase(base) : '');
        setModel(which === 'save' ? model.trim() : '');
        setNotice(which === 'save' ? '已保存并启用。' : '已移除本机配置。');
        return;
      }
      reset();
      const config = await resolveConfig(session, input, which === 'test');
      if (which === 'models') {
        const list = await fetchModels(config, req.signal);
        ensureCurrent(session);
        if (!req.signal.aborted) setModels(list);
      } else {
        await testConnection(config, req.signal);
        ensureCurrent(session);
        if (!req.signal.aborted) {
          setTested(session);
          setNotice('连接成功，已验证模型能返回结构化操作。');
        }
      }
    } catch (e) {
      if (!req.signal.aborted) setError(explain(e));
    } finally {
      if (request.current === req) {
        request.current = null;
        setAction(undefined);
      }
    }
  }

  const label = { color: c.ink, fontSize: 15, fontWeight: '500' as const };
  const hint = { color: c.secondary, lineHeight: 19, fontSize: 13 };
  const field = {
    editable: !locked, autoCorrect: false, autoCapitalize: 'none' as const, autoComplete: 'off' as const,
    importantForAutofill: 'no' as const, placeholderTextColor: c.secondary,
    style: [c.group, { paddingHorizontal: 15, paddingVertical: 12, minHeight: 48, color: c.ink, fontSize: 15 }],
  };

  return <EdgeScrollView edgeColor={c.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, gap: 10 }}>
    <Text style={label}>服务地址</Text>
    <TextInput {...field} accessibilityLabel="服务地址" value={base} placeholder="https://api.example.com/v1"
      keyboardType="url" maxLength={430} onChangeText={v => { reset(); setBase(v); setKey(''); }} />
    <Text style={label}>API Key</Text>
    <TextInput {...field} secureTextEntry accessibilityLabel="API Key" value={key} maxLength={2048}
      placeholder={savedKey ? '已加密保存，留空沿用' : '请输入密钥'} onChangeText={v => { reset(); setKey(v); }} />
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={label}>模型名称</Text>
      <Pressable accessibilityRole="button" hitSlop={8} disabled={locked}
        onPress={() => models.length ? setModels([]) : void run('models')}>
        <Text style={{ color: c.accent, fontWeight: '600', paddingVertical: 5 }}>
          {action === 'models' ? '获取中…' : models.length ? '收起列表' : '获取模型'}
        </Text>
      </Pressable>
    </View>
    <TextInput {...field} accessibilityLabel="模型名称" value={model} maxLength={180}
      placeholder="手动填写模型 ID 或从列表选择" onChangeText={v => { reset(false); setModel(v); }} />
    {models.length > 0 && <View style={c.group}>
      {matches.slice(0, limit).map(id => <Pressable key={id} accessibilityRole="button"
        onPress={() => { Keyboard.dismiss(); reset(); setModel(id); }} style={{ padding: 13 }}>
        <Text style={{ color: c.ink }}>{id}</Text>
      </Pressable>)}
      {!matches.length && <Text style={[hint, { padding: 13 }]}>无匹配项，清空模型名称可查看全部。</Text>}
      {matches.length > limit && <Pressable accessibilityRole="button" onPress={() => setLimit(limit + 20)}>
        <Text style={[hint, { padding: 13 }]}>显示更多 · 共 {matches.length} 个，可输入名称筛选</Text>
      </Pressable>}
    </View>}
    <Text style={hint}>支持 OpenAI 兼容的 Chat Completions 接口。仅填写可信的 HTTPS 地址，获取模型和测试会向该服务发送密钥。</Text>
    <Text style={hint}>测试使用固定示例。启用后，点「帮我填写」会发送当前指令、日期和可用操作说明，服务商可能收费。</Text>
    {!providerAvailable && <Text style={hint}>此版本暂不支持外部 API。</Text>}
    {!!(notice || error) && <Text accessibilityLiveRegion="polite"
      style={[hint, { color: error ? '#dc5353' : c.ink }]}>{error || notice}</Text>}
    <ActionRow color="#6752c5" style={{ marginTop: 4 }}
      secondary={action === 'models' || action === 'test' ? { label: '取消请求', onPress: stop }
        : { label: '测试连接', onPress: () => void run('test'), disabled: locked }}
      primary={{ label: action === 'save' ? '保存中…' : '保存并启用', onPress: () => void run('save'),
        disabled: locked || tested !== session }} />
    {!!endpoint && <Pressable accessibilityRole="button" disabled={busy} style={{ padding: 12, alignItems: 'center' }}
      onPress={() => showDialog('移除 API 配置', '移除当前用户在这台设备保存的密钥和服务配置？', [
        { text: '取消', style: 'cancel' },
        { text: '移除', style: 'destructive', onPress: () => void run('forget') },
      ])}><Text style={{ color: '#dc5353' }}>移除配置</Text></Pressable>}
  </EdgeScrollView>;
}
