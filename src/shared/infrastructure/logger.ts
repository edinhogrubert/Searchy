/**
 * Logger estruturado em formato JSON.
 * Mascara dados confidenciais (senhas, cartões, tokens, CPF).
 */

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'authorization',
  'cvv',
  'card_number',
  'credit_card',
  'cpf',
]);

function maskSensitiveData(obj: unknown): unknown {
  if (!obj || typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map(maskSensitiveData);
  }

  const cleanObj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.has(lowerKey)) {
      cleanObj[key] = '***[MASCARADO]***';
    } else if (typeof value === 'object' && value !== null) {
      cleanObj[key] = maskSensitiveData(value);
    } else {
      cleanObj[key] = value;
    }
  }
  return cleanObj;
}

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export class Logger {
  constructor(private readonly context: string) {}

  private log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      context: this.context,
      message,
      ...(meta ? { meta: maskSensitiveData(meta) } : {}),
    };

    const formatted = JSON.stringify(entry);
    if (level === 'ERROR') {
      console.error(formatted);
    } else if (level === 'WARN') {
      console.warn(formatted);
    } else {
      console.log(formatted);
    }
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.log('INFO', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.log('WARN', message, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    this.log('ERROR', message, meta);
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    if (process.env.DEBUG === 'true' || process.env.NODE_ENV !== 'production') {
      this.log('DEBUG', message, meta);
    }
  }
}
