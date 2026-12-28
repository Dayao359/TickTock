import { useTranslation } from '@/shared/i18n';
import { nativeLogin, prepareNativeLogin, answerNativeCode, type NextStep } from '../nativeUac';
import { getLoginProvider, loginError, openUacLogin } from '../uac';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, Pressable, Keyboard, Platform } from 'react-native';
import { getAutoLogin, setAutoLogin } from '@/shared/lib/storage';
import { Link } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { consentPrompt, useAuthStore } from '@/state/auth/useAuthStore';
import { ModeEntry } from '@/features/local/ModeEntry';
import { activeServer, serverUnavailable } from '@/shared/config/server';
import { workspaceGeneration } from '@/features/local/context';
import ServerPicker from './ServerPicker';
import { LoginButton } from './LoginButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';

function Checkbox({ label, checked, onPress, iconOnly, disabled }: {
  label: string; checked: boolean; onPress: () => void; iconOnly?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }}
      onPress={onPress} disabled={disabled} hitSlop={4} className="min-h-9 flex-row items-center gap-2">
      <View className={`w-5 h-5 rounded border items-center justify-center ${checked ? 'bg-blue-500 border-blue-500' : 'bg-white border-gray-300'}`}>
        {checked && <Ionicons name="checkmark" size={14} color="white" />}
      </View>
      {!iconOnly && <Text className="text-sm text-gray-600">{label}</Text>}
    </Pressable>
  );
}

async function prepareLogin() {
  const { mode } = await getLoginProvider();
  const handshake = mode === 'uac' && Platform.OS !== 'web' ? await prepareNativeLogin() : undefined;
  return { mode, handshake };
}

export default function LoginScreen() {
  const [editing, setEditing] = useState(false);
  const revision = useAuthStore(s => s.serverRevision);
  if (editing) return <ServerPicker close={() => setEditing(false)} />;
  return <LoginForm key={revision} edit={() => setEditing(true)} />;
}

function LoginForm({ edit }: { edit: () => void }) {
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const [next, setNext] = useState<NextStep | null>(null);
  const [code, setCode] = useState('');
  const { login, getSavedCredentials, setSavedCredentials, privacyAccepted, setPrivacyAccepted } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { sessionPending, verifying, retrySession, clearSession } = useAuthStore();
  const [auto, setAuto] = useState<boolean | null>(null);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const busy = loading || savingConsent;
  const submitting = useRef(false);
  const passwordInput = useRef<TextInput>(null);
  const prepared = useRef<{ started: number; request: ReturnType<typeof prepareLogin> } | null>(null);

  function getPreparation() {
    if (prepared.current && Date.now() - prepared.current.started < 30000) return prepared.current.request;
    const request = prepareLogin();
    prepared.current = { started: Date.now(), request };
    void request.catch(() => { if (prepared.current?.request === request) prepared.current = null; });
    return request;
  }
  function warmLogin() {
    if (privacyAccepted && !next && !submitting.current) void getPreparation();
  }

  useEffect(() => {
    (async () => {
      const [automatic, saved] = await Promise.all([getAutoLogin(), getSavedCredentials()]);
      setAuto(automatic === null ? Platform.OS === 'android' : automatic === 'true');
      if (saved) {
        setEmail(saved.email);
        setPassword(saved.password);
        setRemember(true);
      }
    })().catch(() => setAuto(false));
  }, [getSavedCredentials]);

  const toggleConsent = async () => {
    if (busy) return;
    setSavingConsent(true);
    try {
      await setPrivacyAccepted(!privacyAccepted);
    } catch {
      showDialog(tr("保存失败"), tr("无法保存隐私政策选择，请重试。"));
    } finally {
      setSavingConsent(false);
    }
  };

  const handleLogin = async () => {
    if (busy || submitting.current) return;
    if (!privacyAccepted) return showDialog(tr("隐私政策"), tr(consentPrompt));
    if (auto === null) return;
    if (!next && (!email.trim() || !password.trim())) {
      showDialog(tr("提示"), tr("请输入邮箱和密码"));
      return;
    }

    if (next && !code.trim()) {
      showDialog(tr("提示"), tr("请输入安全验证码"));
      return;
    }
    submitting.current = true;
    setLoading(true);
    Keyboard.dismiss();
    try {
      const epoch = workspaceGeneration;
      const request = next ? null : getPreparation();
      prepared.current = null;
      const [entry] = await Promise.all([request, setAutoLogin(auto)]);
      if (epoch !== workspaceGeneration) throw Error(tr("工作区已切换"));
      const provider = next ? 'uac' : entry?.mode;
      if (provider === 'uac' && Platform.OS === 'web') {
        await openUacLogin();
      } else if (provider === 'uac') {
        await setSavedCredentials(email.trim(),'',remember);
        const step = next ? await answerNativeCode(next, code.trim()) : await nativeLogin(email.trim(), password, entry?.handshake);
        setNext(step);
        setPassword('');
        setCode('');
      } else {
        const result = await login(email.trim(), password);
        if (result.ok) await setSavedCredentials(email.trim(), password, remember);
        else showDialog(tr("登录失败"), result.message || tr("请检查账号密码"));
      }
    } catch (error) {
      setNext(null);
      setCode('');
      showDialog(tr("登录失败"), loginError(error));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (sessionPending) return (
    <View className="flex-1 items-center justify-center bg-white px-8">
      <Text className="mb-4 text-base text-gray-700">{tr("暂时无法连接 TickTock。")}</Text>
      <Pressable accessibilityRole="button" disabled={verifying} onPress={() => void retrySession()}
        className="rounded-xl bg-blue-500 px-8 py-3">
        <Text className="font-bold text-white">{verifying ? tr("正在验证登录状态…") : tr("重试")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={verifying} onPress={() => void clearSession()}
        className="mt-3 p-3">
        <Text className="text-blue-600">{tr("重新登录")}</Text>
      </Pressable>
      <ModeEntry busy={verifying} />
    </View>
  );

  return (
    <KeyboardSafeScrollView
      androidWindowResizes
      containerStyle={{ backgroundColor: '#FFFFFF' }}
      style={{ backgroundColor: '#FFFFFF' }}
      contentContainerStyle={{ paddingTop: insets.top }}
      extraBottomPadding={0}
    >
      <View className="flex-1 justify-center px-8 py-6">
        {/* Logo */}
        <View className="items-center mb-10">
          <View
            className="w-16 h-16 bg-blue-500 rounded-2xl items-center justify-center mb-4"
            style={{
              shadowColor: '#3B82F6',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.3,
              shadowRadius: 8,
              elevation: 8,
            }}
          >
            <Ionicons name="timer" size={32} color="#ffffff" />
          </View>
          <Text className="text-3xl font-bold text-gray-800">TickTock</Text>
          <Text className="text-base text-gray-500 mt-1">{tr("任务管理 & 专注计时器")}</Text>
        </View>

        {Platform.OS !== 'web' && (
          <Pressable accessibilityRole="button" disabled={busy}
            onPress={() => privacyAccepted ? edit() : showDialog(tr('隐私政策'), tr(consentPrompt))}
            className="mb-4 min-h-11 flex-row items-center gap-2 rounded-xl bg-blue-50 px-3 py-2">
            <Ionicons name="server-outline" size={18} color="#2563EB" />
            <View className="flex-1">
              <Text className="text-sm font-medium text-blue-700">{tr('同步服务器')}</Text>
              <Text className="text-xs text-gray-600">
                {serverUnavailable() ? tr('请重新设置服务器地址。') : activeServer().api}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#2563EB" />
          </Pressable>
        )}

        {/* Email Input */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">{tr("邮箱 / 用户名")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="mail-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={tr("请输入邮箱或用户名")}
              placeholderTextColor="#9CA3AF"
              value={email}
              onFocus={warmLogin}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
          </View>
        </View>

        {/* Password Input */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">{tr("密码")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-12 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={tr("请输入密码")}
              placeholderTextColor="#9CA3AF"
              value={password}
              onFocus={warmLogin}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
              ref={passwordInput}
              returnKeyType="go"
              submitBehavior="submit"
              onSubmitEditing={handleLogin}
            />
            <Pressable
              onPress={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-0 bottom-0 justify-center"
            >
              <Ionicons
                name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color="#9CA3AF"
              />
            </Pressable>
          </View>
        </View>

        {next && <TextInput accessibilityLabel={tr("安全验证码")} placeholder={next.type === 'totp' ? tr("身份验证器验证码") : tr("邮箱验证码")}
          keyboardType="number-pad" autoComplete="one-time-code" value={code} onChangeText={setCode}
          autoFocus returnKeyType="go" submitBehavior="submit" onSubmitEditing={handleLogin}
          style={{ minHeight: 48, marginBottom: 14, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 14 }} />}
        <View className="flex-row justify-between items-center mb-2">
          <Checkbox label={tr("记住我")} checked={remember} onPress={() => setRemember(!remember)} disabled={busy} />
          <Checkbox label={tr("自动登录")} checked={auto ?? false} onPress={() => setAuto(!auto)} disabled={busy || auto === null} />
        </View>

        {/* Login Button */}
        <LoginButton busy={loading} disabled={busy || (privacyAccepted && auto === null)} onPress={handleLogin} />

        {/* Register Link */}
        <View className="flex-row justify-center items-center mt-2">
          <Text className="text-sm text-gray-500">{tr("还没有账号？")}</Text>
          <Link href="/(auth)/register" asChild>
            <Pressable>
              <Text className="text-sm text-blue-500 font-medium ml-1">{tr("立即注册")}</Text>
            </Pressable>
          </Link>
        </View>
        <Link href="/(auth)/forgot-password" className="self-center mt-2 text-sm text-blue-500">{tr("忘记密码？")}</Link>
        <View className="flex-row items-center justify-center gap-2 mt-1">
          <Checkbox label={tr("同意隐私政策")} checked={privacyAccepted} onPress={toggleConsent} iconOnly disabled={busy} />
          <Link href="/privacy" className="text-sm text-gray-500">{tr("隐私政策 / Privacy Policy")}</Link>
        </View>
      </View>
      <ModeEntry busy={busy} />
    </KeyboardSafeScrollView>
  );
}
