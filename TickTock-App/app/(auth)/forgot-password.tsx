import ForgotPasswordScreen from '@/features/auth/screens/ForgotPasswordScreen';
import { LoginEntry } from '@/features/auth/screens/LoginEntry';

export default function AuthRoute() {
  return <LoginEntry><ForgotPasswordScreen /></LoginEntry>;
}
