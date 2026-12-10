import type { INestApplication } from '@nestjs/common';

/** Enables CORS strictly for the configured frontend origin. */
export function configureAppCors(app: INestApplication, corsOrigin: string): void {
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      callback(null, !origin || origin === corsOrigin);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
  });
}
