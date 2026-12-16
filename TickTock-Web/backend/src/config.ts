import dotenv from 'dotenv';

dotenv.config();

const requiredEnvs = ['DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGINS'];
const MIN_JWT_SECRET_LENGTH = 64;

export const validateEnv = () => {
  for (const env of requiredEnvs) {
    if (!process.env[env]) {
      throw new Error(`Missing required environment variable: ${env}`);
    }
  }
  const jwtSecret = process.env.JWT_SECRET!;
  if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET 长度不能少于 ${MIN_JWT_SECRET_LENGTH} 个字符`);
  }
};
