import { useTranslation } from '@/shared/i18n';
import { usernameRule, validUsername } from '@/features/auth/username';
import { useNativeUac } from './LoginEntry';
import { sendNativeCode, createNativeAccount } from '../nativeUac';
import { loginError } from '../uac';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { Link, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuthStore } from '@/state/auth/useAuthStore';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';

export default function RegisterScreen() {
  const tr = useTranslation();
  const native = useNativeUac();
  const [verification, setVerification] = useState<{ email: string; request: string }>();
  const router = useRouter();
  const { register, sendRegisterCode } = useAuthStore();

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [codeSending, setCodeSending] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const handleSendCode = async () => {
    if (!email.trim()) {
      showDialog(tr("提示"), tr("请先输入邮箱"));
      return;
    }
    setCodeSending(true);
    const result = native
      ? await sendNativeCode(email.trim()).then(request => {
          setVerification({ email: email.trim(), request });
          return { ok: true, message: tr("若该邮箱可以注册，你将收到一封验证码邮件。") };
        }).catch(error => ({ ok: false, message: loginError(error) }))
      : await sendRegisterCode(email.trim());
    setCodeSending(false);

    if (result.ok) {
      setCodeSent(true);
      showDialog(tr("成功"), result.message || tr("验证码已发送到邮箱"));
      setCountdown(60);
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      showDialog(tr("发送失败"), result.message);
    }
  };

  const handleRegister = async () => {
    if (!email.trim() || !name || !password || !confirmPassword) {
      showDialog(tr("提示"), tr("请填写所有字段"));
      return;
    }
    if (!validUsername(name)) {
      showDialog(tr("提示"), tr(usernameRule));
      return;
    }
    if (password.length < (native ? 8 : 6)) {
      showDialog(tr("提示"), native ? tr("密码至少8位") : tr("密码至少6位"));
      return;
    }
    if (password !== confirmPassword) {
      showDialog(tr("提示"), tr("两次密码不一致"));
      return;
    }
    if (!verificationCode.trim()) {
      showDialog(tr("提示"), tr("请输入验证码"));
      return;
    }

    setLoading(true);
    if (native) {
      try {
        if (!verification || verification.email !== email.trim()) throw Error(tr("请先为当前邮箱获取验证码。"));
        await createNativeAccount(verification.request, name, password, verificationCode.trim());
        setPassword(''); setConfirmPassword(''); setVerification(undefined);
        showDialog(tr("注册成功"), tr("邮箱已验证，现在可以登录 TickTock。"), [
          { text: tr("去登录"), onPress: () => router.replace('/(auth)/login') },
        ]);
      } catch (error) { showDialog(tr("注册失败"), loginError(error)); }
      finally { setLoading(false); }
      return;
    }
    const result = await register(email.trim(), name, password, verificationCode.trim());
    setLoading(false);

    if (result.status === 'success') {
      if (!useAuthStore.getState().privacyAccepted) {
        showDialog(tr("注册成功"), tr("请返回登录页，勾选隐私政策后登录。"), [
          { text: tr("去登录"), onPress: () => router.replace('/(auth)/login') },
        ]);
      }
    } else if (result.status === 'pending') {
      showDialog(tr("提示"), result.message || tr("注册审核中，请稍后登录"));
      router.replace('/(auth)/login');
    } else {
      showDialog(tr("注册失败"), result.message);
    }
  };

  return (
    <KeyboardSafeScrollView
      containerStyle={{ backgroundColor: '#FFFFFF' }}
      style={{ backgroundColor: '#FFFFFF' }}
    >
      <View className="flex-1 justify-center px-8 py-12">
        {/* Header */}
        <View className="items-center mb-8">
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
            <Ionicons name="person-add" size={32} color="#ffffff" />
          </View>
          <Text className="text-2xl font-bold text-gray-800">{tr("创建账号")}</Text>
          <Text className="text-sm text-gray-500 mt-1">{tr("加入 TickTock 开始高效管理任务")}</Text>
        </View>

        {/* Email */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1.5">{tr("邮箱")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="mail-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={tr("请输入邮箱")}
              placeholderTextColor="#9CA3AF"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>
        </View>

        {/* Verification Code */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1.5">{tr("验证码")}</Text>
          <View className="flex-row gap-3">
            <View className="flex-1 relative">
              <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
                <Ionicons name="shield-checkmark-outline" size={20} color="#9CA3AF" />
              </View>
              <TextInput
                className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
                placeholder={tr("请输入验证码")}
                placeholderTextColor="#9CA3AF"
                value={verificationCode}
                onChangeText={setVerificationCode}
                keyboardType="number-pad"
              />
            </View>
            <Pressable
              className={`px-4 py-3 rounded-xl justify-center ${countdown > 0 ? 'bg-gray-300' : 'bg-blue-500'}`}
              onPress={handleSendCode}
              disabled={countdown > 0 || codeSending}
            >
              {codeSending ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text
                  className={`text-sm font-medium ${countdown > 0 ? 'text-gray-500' : 'text-white'}`}
                >
                  {countdown > 0 ? `${countdown}s` : codeSent ? tr("重发") : tr("发送")}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* Name */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1.5">{tr("用户名")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="person-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={tr("请输入用户名")}
              placeholderTextColor="#9CA3AF"
              value={name}
              onChangeText={setName}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <Text className="text-xs text-gray-500 mt-1.5">{tr(usernameRule)}</Text>
        </View>

        {/* Password */}
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1.5">{tr("密码")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-12 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={native ? tr("密码（至少 8 位）") : tr("密码（至少 6 位）")}
              placeholderTextColor="#9CA3AF"
              value={password}
              onChangeText={setPassword}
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
          <Text className="text-sm font-medium text-gray-700 mb-1.5">{tr("确认密码")}</Text>
          <View className="relative">
            <View className="absolute left-4 top-0 bottom-0 justify-center z-10">
              <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" />
            </View>
            <TextInput
              className="border border-gray-300 rounded-xl pl-11 pr-4 py-3 bg-gray-50 text-base text-gray-800"
              placeholder={tr("再次输入密码")}
              placeholderTextColor="#9CA3AF"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword}
            />
          </View>
        </View>

        {/* Register Button */}
        <Pressable
          className={`py-4 rounded-xl items-center mb-4 ${loading ? 'bg-blue-300' : 'bg-blue-500'}`}
          onPress={handleRegister}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size={24} color="#ffffff" />
          ) : (
            <Text className="text-white text-lg font-bold">{tr("注册")}</Text>
          )}
        </Pressable>

        {/* Back to Login */}
        <View className="flex-row justify-center mt-2">
          <Text className="text-gray-500">{tr("已有账号？")}</Text>
          <Link href="/(auth)/login" asChild>
            <Pressable>
              <Text className="text-blue-500 font-medium ml-1">{tr("去登录")}</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </KeyboardSafeScrollView>
  );
}
