import RegisterScreen from '@/features/auth/screens/RegisterScreen';
import { LoginEntry } from '@/features/auth/screens/LoginEntry';

export default function AuthRoute() {
  return <LoginEntry><RegisterScreen /></LoginEntry>;
}
