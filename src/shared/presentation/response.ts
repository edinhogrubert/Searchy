import { Response } from 'express';
import { AppError } from '../domain/result.ts';

export interface ApiResponseSuccess<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiResponseError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200, meta?: Record<string, unknown>): Response {
  const body: ApiResponseSuccess<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(body);
}

export function sendError(res: Response, error: AppError | Error, defaultStatus = 400): Response {
  if (error instanceof AppError) {
    const body: ApiResponseError = {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
    };
    return res.status(error.statusCode).json(body);
  }

  // Erro não tratado - nunca expor stack traces ou detalhes em produção
  const body: ApiResponseError = {
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' 
        ? 'Ocorreu um erro interno no servidor.' 
        : error.message || 'Erro inesperado.',
    },
  };
  return res.status(defaultStatus).json(body);
}
