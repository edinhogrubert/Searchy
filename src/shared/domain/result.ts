/**
 * Padrão Result / Either para tratamento de erros sem exceções não controladas.
 */

export class Result<T, E = AppError> {
  private constructor(
    private readonly _isSuccess: boolean,
    private readonly _value?: T,
    private readonly _error?: E
  ) {}

  public static ok<T, E = AppError>(value: T): Result<T, E> {
    return new Result<T, E>(true, value, undefined);
  }

  public static fail<T = void, E = AppError>(error: E): Result<T, E> {
    return new Result<T, E>(false, undefined, error);
  }

  public get isSuccess(): boolean {
    return this._isSuccess;
  }

  public get isFailure(): boolean {
    return !this._isSuccess;
  }

  public getValue(): T {
    if (!this._isSuccess) {
      throw new Error('Não é possível obter o valor de um Result com falha.');
    }
    return this._value as T;
  }

  public getError(): E {
    if (this._isSuccess) {
      throw new Error('Não é possível obter o erro de um Result bem-sucedido.');
    }
    return this._error as E;
  }
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'OUT_OF_STOCK'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_VARIANT'
  | 'INVALID_COUPON'
  | 'COUPON_EXPIRED'
  | 'COUPON_LIMIT_REACHED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_REJECTED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_ORDER_STATE'
  | 'OWNER_LOCKED'
  | 'OWNER_ALREADY_CLAIMED'
  | 'EMAIL_IN_USE'
  | 'INVALID_CREDENTIALS'
  | 'INTEGRATION_SCOPE_DENIED'
  | 'INTEGRATION_PAUSED'
  | 'INTEGRATION_REVOKED'
  | 'LIVE_AUTOMATION_PAUSED'
  | 'RATE_LIMITED'
  | 'AI_NOT_CONFIGURED'
  | 'AI_OPERATION_BLOCKED'
  | 'AI_BUSY'
  | 'AI_UPSTREAM_ERROR'
  | 'AI_EMPTY_RESPONSE'
  | 'INTERNAL_ERROR';

export class AppError {
  constructor(
    public readonly code: ErrorCode,
    public readonly message: string,
    public readonly statusCode: number = 400,
    public readonly details: Record<string, unknown> = {}
  ) {}

  public static notFound(resource: string, id?: string): AppError {
    return new AppError('NOT_FOUND', `${resource}${id ? ` (${id})` : ''} não encontrado(a).`, 404);
  }

  public static validation(message: string, details?: Record<string, unknown>): AppError {
    return new AppError('VALIDATION_ERROR', message, 422, details);
  }

  public static unauthorized(message = 'Acesso não autorizado.'): AppError {
    return new AppError('UNAUTHORIZED', message, 401);
  }

  public static forbidden(message = 'Acesso negado para esta operação.'): AppError {
    return new AppError('FORBIDDEN', message, 403);
  }

  public static outOfStock(message = 'Estoque indisponível para o item selecionado.'): AppError {
    return new AppError('OUT_OF_STOCK', message, 409);
  }

  public static conflict(message: string, code: ErrorCode = 'CONFLICT'): AppError {
    return new AppError(code, message, 409);
  }

  public static internal(message = 'Erro interno no processamento.'): AppError {
    return new AppError('INTERNAL_ERROR', message, 500);
  }
}
