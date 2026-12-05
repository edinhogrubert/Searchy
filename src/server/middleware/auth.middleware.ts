import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users, UserRole } from '../../db/schema.ts';
import { SessionUser, verifySessionToken } from '../auth/auth.service.ts';
import { sendError } from '../../shared/presentation/response.ts';
import { AppError } from '../../shared/domain/result.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: SessionUser;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    next();
    return;
  }

  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, payload.id))
      .limit(1);

    const dbUser = rows[0];
    if (dbUser && dbUser.isActive) {
      req.authUser = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
      };
    }
  } catch (err) {
    console.error('[AUTH] Falha ao validar sessão:', err);
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    sendError(
      res,
      new AppError('UNAUTHORIZED', 'Autenticação necessária para acessar este recurso.', 401)
    );
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      sendError(
        res,
        new AppError('UNAUTHORIZED', 'Autenticação necessária para acessar este recurso.', 401)
      );
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      sendError(
        res,
        new AppError(
          'FORBIDDEN',
          'Você não tem permissão para realizar esta operação.',
          403
        )
      );
      return;
    }
    next();
  };
}
