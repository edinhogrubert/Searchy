import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users, UserRole } from '../../db/schema.ts';
import { SessionUser, verifySessionToken } from '../auth/auth.service.ts';
import { sendError } from '../../shared/presentation/response.ts';
import { AppError } from '../../shared/domain/result.ts';
import type { IntegrationScope } from '../../shared/domain/integrations.ts';
import {
  INTEGRATION_TOKEN_PREFIX,
  IntegrationVerifyFailure,
  VerifiedIntegrationAuth,
  isLiveAutomationPaused,
  verifyIntegrationToken,
} from '../services/integrationAuth.service.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: SessionUser;
      integrationAuth?: VerifiedIntegrationAuth;
      integrationAuthError?: IntegrationVerifyFailure;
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

  // Chaves de integração (srch_int_...) nunca preenchem req.authUser (fail-closed para rotas OWNER)
  if (token.startsWith(INTEGRATION_TOKEN_PREFIX)) {
    try {
      const verified = await verifyIntegrationToken(token, req.ip);
      if (verified.ok) {
        req.integrationAuth = verified.auth;
      } else {
        req.integrationAuthError = verified.reason;
      }
    } catch (err) {
      console.error('[AUTH] Falha ao validar chave de integração:', err);
      req.integrationAuthError = 'INVALID';
    }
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

function isRoleAllowed(userRole: UserRole, allowedRoles: UserRole[]): boolean {
  if (allowedRoles.includes(userRole)) return true;
  // MANAGER tem RBAC quase total: acessa todas as operações de EDITOR e OPERATOR,
  // mas nunca entra em rotas exclusivas de OWNER (usuários, chaves, variáveis/IA, auditoria).
  if (
    userRole === 'MANAGER' &&
    (allowedRoles.includes('EDITOR') || allowedRoles.includes('OPERATOR'))
  ) {
    return true;
  }
  return false;
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      if (req.integrationAuth) {
        sendError(
          res,
          new AppError(
            'FORBIDDEN',
            'Esta rota exige login humano e não é acessível por chaves de integração.',
            403
          )
        );
        return;
      }
      sendError(
        res,
        new AppError('UNAUTHORIZED', 'Autenticação necessária para acessar este recurso.', 401)
      );
      return;
    }
    if (!isRoleAllowed(req.authUser.role, allowedRoles)) {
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

export function requireStaffOrScope(
  allowedRoles: UserRole[],
  requiredScopes: IntegrationScope | IntegrationScope[]
) {
  const scopeList = Array.isArray(requiredScopes) ? requiredScopes : [requiredScopes];

  return (req: Request, res: Response, next: NextFunction): void => {
    // 1. Sessão humana normal
    if (req.authUser) {
      if (!isRoleAllowed(req.authUser.role, allowedRoles)) {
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
      return;
    }

    // 2. Chave de integração revogável com escopo explícito
    if (req.integrationAuth) {
      const matchedScopes = scopeList.filter((scope) =>
        req.integrationAuth!.scopes.includes(scope)
      );
      if (matchedScopes.length === 0) {
        sendError(
          res,
          new AppError(
            'INTEGRATION_SCOPE_DENIED',
            `Esta chave de integração não possui permissão (${scopeList.join(' ou ')}).`,
            403
          )
        );
        return;
      }

      const requiresLiveOperateOnly =
        matchedScopes.length === 1 && matchedScopes[0] === 'live:operate';
      if (requiresLiveOperateOnly && isLiveAutomationPaused()) {
        sendError(
          res,
          new AppError(
            'LIVE_AUTOMATION_PAUSED',
            'A automação da Live está pausada pelo apresentador na Sala de Direção.',
            403
          )
        );
        return;
      }

      next();
      return;
    }

    // 3. Feedback claro se a chave de integração foi pausada, revogada ou limitada
    if (req.integrationAuthError === 'RATE_LIMITED') {
      sendError(
        res,
        new AppError(
          'RATE_LIMITED',
          'Limite de requisições por minuto atingido para esta chave de integração.',
          429
        )
      );
      return;
    }
    if (req.integrationAuthError === 'PAUSED') {
      sendError(
        res,
        new AppError(
          'INTEGRATION_PAUSED',
          'Esta chave de integração está pausada pelo proprietário.',
          403
        )
      );
      return;
    }
    if (req.integrationAuthError === 'REVOKED' || req.integrationAuthError === 'EXPIRED') {
      sendError(
        res,
        new AppError(
          'INTEGRATION_REVOKED',
          'Esta chave de integração foi revogada ou expirou.',
          401
        )
      );
      return;
    }

    sendError(
      res,
      new AppError('UNAUTHORIZED', 'Autenticação necessária para acessar este recurso.', 401)
    );
  };
}
