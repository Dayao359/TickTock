import { useTranslation } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuthStore } from '@/state/auth/useAuthStore';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';
import { completePasswordReset, requestPasswordReset } from '../nativeUac';
import { loginError } from '../uac';
import { useNativeUac } from './LoginEntry';
import { useUIStore } from '@/state/ui/useUIStore';
import { setSavedCredentials } from '@/shared/lib/storage';
import { showToast } from '@/shared/components/ui/Toast';

export default function ForgotPasswordScreen({ accountEmail }: { accountEmail?: string }) {
  const tr = useTranslation();
  const router = useRouter();
  const { forgotPassword, resetPasswordByCode, logout } = useAuthStore();
  const dark = useUIStore(s => s.isDark) && !!accountEmail;
  const backgroundColor = dark ? '#111827' : '#FFFFFF';
  const ink = dark ? '#F3F4F6' : '#1F2937';
  const labelColor = dark ? '#CBD5E1' : '#4B5563';
  const fieldStyle = { color: ink, backgroundColor: dark ? '#1F2937' : '#F9FAFB', borderColor: dark ? '#475569' : '#D1D5DB' };
  const native = useNativeUac();
  const minLength = native ? 8 : 6;
  const [request, setRequest] = useState('');
  const pending = useRef(false);

  const [step, setStep] = useState<'email' | 'verify'>('email');
  const [email, setEmail] = useState(accountEmail ?? '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSendCode = async () => {
    if (pending.current) return;
    if (!email.trim()) {
      showDialog(tr("提示"), tr("请输入邮箱"));
      return;
    }
    pending.current = true;
    setLoading(true);
    try {
      if (native) {
        setRequest(await requestPasswordReset(email.trim()));
      } else {
        const result = await forgotPassword(email.trim());
        if (!result.ok) throw Error(result.message || tr("请稍后重试。"));
      }
      setStep('verify');
    } catch (error) {
      showDialog(tr("发送失败"), loginError(error));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (pending.current) return;
    if (!code.trim()) {
      showDialog(tr("提示"), tr("请输入验证码"));
      return;
    }
    if (newPassword.length < minLength) {
      showDialog(tr("提示"), tr("密码至少 {0} 位", minLength));
      return;
    }
    if (newPassword !== confirmPassword) {
      showDialog(tr("提示"), tr("两次密码不一致"));
      return;
    }

    pending.current = true;
    setLoading(true);
    try {
      if (native) {
        await completePasswordReset(request, code.trim(), newPassword);
      } else {
        const result = await resetPasswordByCode(email.trim(), code.trim(), newPassword);
        if (!result.ok) throw Error(result.message || tr("请稍后重试。"));
      }
      setNewPassword('');
      setConfirmPassword('');
      if (accountEmail) {
        await setSavedCredentials('', '', false).catch(() => undefined);
        await logout();
        showToast(tr("密码已修改，请使用新密码登录"), 'success');
        return;
      }
      showDialog(tr("成功"), tr("密码已重置，请登录"), [
        { text: tr("去登录"), onPress: () => router.replace('/(auth)/login') },
      ]);
    } catch (error) {
      showDialog(tr("重置失败"), loginError(error));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  return (
    <KeyboardSafeScrollView
      containerStyle={{ backgroundColor }}
      style={{ backgroundColor }}
    >
      <View className="flex-1 justify-center px-8 py-12">
        {/* Header */}
        <View className="items-center mb-8">
          <View
            className="w-16 h-16 bg-orange-400 rounded-2xl items-center justify-center mb-4"
            style={{
              shadowColor: '#F59E0B',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.3,
              shadowRadius: 8,
              elevation: 8,
            }}
          >
            <Ionicons name="key" size={32} color="#ffffff" />
          </View>
          <Text className="text-2xl font-bold" style={{ color: ink }}>
            {accountEmail ? (step === 'email' ? tr("验证账号邮箱") : tr("设置新密码")) : step === 'email' ? tr("找回密码") : tr("重置密码")}
          </Text>
          <Text className="text-sm mt-1" style={{ color: labelColor }}>
            {step === 'email' ? (accountEmail ? tr("验证码将发送到当前账号的邮箱") : tr("输入注册邮箱，我们将发送验证码")) : tr("请查看 {0} 的邮件，输入验证码和新密码。", email.trim())}
          </Text>
        </View>

        {step === 'email' ? (
          <>
            {/* Email Input */}
            <View className="mb-6">
              <Text className="text-sm font-medium mb-2" style={{ color: labelColor }}>{tr("邮箱")}</Text>
              <View className="relative">
                <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
                  <Ionicons name="mail-outline" size={20} color="#9CA3AF" />
                </View>
                <TextInput
                  className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
                  placeholder={tr("请输入注册邮箱")}
                  placeholderTextColor="#9CA3AF"
                  value={email}
                  style={fieldStyle}
                  editable={!accountEmail && !loading}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  returnKeyType="send"
                  onSubmitEditing={handleSendCode}
                />
              </View>
            </View>

            <Pressable
              className={`py-4 rounded-xl items-center mb-4 ${loading ? 'bg-orange-300' : 'bg-orange-400'}`}
              onPress={handleSendCode}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size={24} color="#ffffff" />
              ) : (
                <Text className="text-white text-lg font-bold">{tr("发送验证码")}</Text>
              )}
            </Pressable>
          </>
        ) : (
          <>
            {/* Verification Code */}
            <View className="mb-4">
              <Text className="text-sm font-medium mb-1.5" style={{ color: labelColor }}>{tr("验证码")}</Text>
              <View className="relative">
                <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
                  <Ionicons name="shield-checkmark-outline" size={20} color="#9CA3AF" />
                </View>
                <TextInput
                  className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
                  placeholder={tr("输入邮箱验证码")}
                  placeholderTextColor="#9CA3AF"
                  value={code}
                  style={fieldStyle}
                  autoComplete="one-time-code"
                  onChangeText={setCode}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            {/* New Password */}
            <View className="mb-4">
              <Text className="text-sm font-medium mb-1.5" style={{ color: labelColor }}>{tr("新密码")}</Text>
              <View className="relative">
                <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
                  <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" />
                </View>
                <TextInput
                  className="border border-gray-300 rounded-xl pl-11 pr-12 py-3 bg-gray-50 text-base text-gray-800"
                  placeholder={tr("至少 {0} 位", minLength)}
                  placeholderTextColor="#9CA3AF"
                  value={newPassword}
                  style={fieldStyle}
                  autoComplete="new-password"
                  onChangeText={setNewPassword}
                  secureTextEntry={!showPassword}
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

            {/* Confirm Password */}
            <View className="mb-6">
              <Text className="text-sm font-medium mb-1.5" style={{ color: labelColor }}>{tr("确认新密码")}</Text>
              <View className="relative">
                <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
                  <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" />
                </View>
                <TextInput
                  className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
                  placeholder={tr("再次输入新密码")}
                  placeholderTextColor="#9CA3AF"
                  value={confirmPassword}
                  style={fieldStyle}
                  autoComplete="new-password"
                  returnKeyType="go"
                  onSubmitEditing={handleReset}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showPassword}
                />
              </View>
            </View>

            <Pressable
              className={`py-4 rounded-xl items-center mb-4 ${loading ? 'bg-orange-300' : 'bg-orange-400'}`}
              onPress={handleReset}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size={24} color="#ffffff" />
              ) : (
                <Text className="text-white text-lg font-bold">{accountEmail ? tr("确认修改密码") : tr("重置密码")}</Text>
              )}
            </Pressable>
            <Pressable disabled={loading} onPress={() => {
              setStep('email');
              setRequest('');
              setCode('');
            }} className="items-center py-2">
              <Text className="text-blue-500">{tr("重新获取验证码")}</Text>
            </Pressable>
          </>
        )}

        {/* Back to Login */}
        {!accountEmail && <Pressable
          className="flex-row items-center justify-center mt-4"
          onPress={() => router.replace('/(auth)/login')}
        >
          <Ionicons name="arrow-back" size={16} color="#3B82F6" />
          <Text className="text-blue-500 font-medium ml-1">{tr("返回登录")}</Text>
        </Pressable>}
      </View>
    </KeyboardSafeScrollView>
  );
}
