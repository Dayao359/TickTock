import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ArrowLeft, Mail, KeyRound, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../store/AuthStore';

type Step = 'email' | 'verify';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { forgotPassword, resetPasswordByCode } = useAuth();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      showToast('请输入邮箱地址', 'error');
      return;
    }
    setLoading(true);
    const result = await forgotPassword(email);
    setLoading(false);
    if (result.ok) {
      showToast(result.message || '验证码已发送', 'success');
      setStep('verify');
    } else {
      showToast(result.message || '发送失败', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !newPassword) {
      showToast('请填写所有字段', 'error');
      return;
    }
    if (code.length !== 6) {
      showToast('验证码为6位数字', 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast('密码长度至少6位', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('两次输入的密码不一致', 'error');
      return;
    }
    setLoading(true);
    const result = await resetPasswordByCode(email, code, newPassword);
    setLoading(false);
    if (result.ok) {
      showToast(result.message || '密码重置成功', 'success');
      navigate('/login');
    } else {
      showToast(result.message || '重置失败', 'error');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-app-bg p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="bg-surface w-full max-w-md rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="p-8">
          <div className="flex justify-center mb-8">
            <div className="bg-primary/10 p-3 rounded-full">
              <Clock className="w-10 h-10 text-primary" />
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* ─── Step 1: 输入邮箱 ─── */}
            {step === 'email' && (
              <motion.div
                key="email"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="text-2xl font-bold text-center text-gray-900 mb-2">忘记密码</h1>
                <p className="text-center text-gray-500 mb-8 text-sm">
                  输入您的注册邮箱，我们将发送验证码
                </p>

                <form onSubmit={handleSendCode} className="space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">邮箱地址</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                        placeholder="请输入注册邮箱"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-primary text-white rounded-xl py-3 font-medium flex items-center justify-center hover:bg-primary/90 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? '发送中...' : '发送验证码'}
                  </button>
                </form>
              </motion.div>
            )}

            {/* ─── Step 2: 输入验证码 + 新密码 ─── */}
            {step === 'verify' && (
              <motion.div
                key="verify"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="text-2xl font-bold text-center text-gray-900 mb-2">重置密码</h1>
                <p className="text-center text-gray-500 mb-8 text-sm">
                  验证码已发送至 {email}
                </p>

                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">验证码</label>
                    <div className="relative">
                      <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                        className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors tracking-widest text-center text-lg"
                        placeholder="000000"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">新密码</label>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                        placeholder="至少6位"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">确认新密码</label>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                        placeholder="再次输入新密码"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-primary text-white rounded-xl py-3 font-medium flex items-center justify-center hover:bg-primary/90 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? '重置中...' : '重置密码'}
                  </button>
                </form>

                <button
                  onClick={() => setStep('email')}
                  className="mt-4 w-full text-sm text-gray-500 hover:text-primary transition-colors flex items-center justify-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> 重新输入邮箱
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="bg-surface-alt p-6 text-center text-sm text-gray-500 border-t border-gray-100">
          <button
            onClick={() => navigate('/login')}
            className="text-primary font-medium hover:underline flex items-center justify-center gap-1 mx-auto"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> 返回登录
          </button>
        </div>
      </motion.div>
    </div>
  );
}
