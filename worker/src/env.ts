export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  REALTIME_SECRET: string;
  ONESIGNAL_APP_ID: string;
  ONESIGNAL_REST_API_KEY: string;
  CORS_ORIGINS?: string;
  ROOMS: DurableObjectNamespace;
}

export interface AuthUser {
  sub: string;
  email: string;
  role: 'CAFE_ADMIN' | 'CUSTOMER' | 'WAITER' | 'SUPER_ADMIN';
  cafeId?: string;
}

export type AppEnv = { Bindings: Env; Variables: { auth?: AuthUser } };

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
