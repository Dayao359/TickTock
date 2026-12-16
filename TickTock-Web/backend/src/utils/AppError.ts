export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string = 'INTERNAL_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
    // Ensures proper stack trace
    Error.captureStackTrace(this, this.constructor);
  }
}
