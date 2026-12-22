import { z } from 'zod';

const optional = z
  .string()
  .trim()
  .transform((v) => v || undefined)
  .optional();

const required = () => z.string({ error: 'is required' }).trim().min(1, 'is required');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    PORT: z.coerce.number().int().positive().default(8000),
    PUBLIC_URL: z.url().default('http://localhost:8000'),
    ORG_NAME: z.string().min(1).default('Example Charity'),
    ALLOWED_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url())),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    CURRENCY: z.enum(['usd', 'eur', 'gbp', 'cad', 'aud']).default('usd'),

    STRIPE_SECRET_KEY: required().regex(
      /^(sk|rk)_(test|live)_/,
      'must be a Stripe secret key (sk_test_... or sk_live_...)',
    ),
    STRIPE_WEBHOOK_SECRET: required().startsWith('whsec_', 'must start with whsec_'),

    DATABASE_URL: optional.pipe(
      z
        .string()
        .regex(/^postgres(ql)?:\/\//, 'must start with postgres:// or postgresql://')
        .optional(),
    ),

    GOOGLE_CLIENT_EMAIL: optional,
    GOOGLE_PRIVATE_KEY: optional,
    GOOGLE_SHEET_ID: optional,
    GOOGLE_SHEET_TAB: z.string().min(1).default('Donations'),

    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: optional,
    SMTP_PASS: optional,
    MAIL_FROM: z.string().min(1).default('Example Charity <donations@example.org>'),
  })
  .superRefine((env, ctx) => {
    const google = [env.GOOGLE_CLIENT_EMAIL, env.GOOGLE_PRIVATE_KEY, env.GOOGLE_SHEET_ID];
    if (google.some(Boolean) && !google.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_EMAIL'],
        message: 'set all of GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY and GOOGLE_SHEET_ID, or none',
      });
    }
    if (env.DATABASE_URL && google.some(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'set DATABASE_URL or the GOOGLE_* variables, not both',
      });
    }
  });

export type Env = z.infer<typeof schema>;

export interface Config {
  env: Env;
  successUrl: string;
  cancelUrl: string;
  /** Where donations are kept: DATABASE_URL picks Postgres, the GOOGLE_* variables pick Sheets. */
  ledger: 'postgres' | 'sheets' | 'memory';
  /** Undefined when Google Sheets is not configured. */
  google?: { clientEmail: string; privateKey: string; spreadsheetId: string; tab: string };
}

export class ConfigError extends Error {}

/** Parses the environment once at startup and fails with every problem listed. */
export function loadConfig(source: Record<string, string | undefined>): Config {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new ConfigError(`Invalid environment:\n${problems.join('\n')}`);
  }
  const env = parsed.data;
  const base = env.PUBLIC_URL.replace(/\/$/, '');

  return {
    env,
    ledger: env.DATABASE_URL ? 'postgres' : env.GOOGLE_CLIENT_EMAIL ? 'sheets' : 'memory',
    successUrl: `${base}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${base}/?canceled=1`,
    ...(env.GOOGLE_CLIENT_EMAIL &&
      env.GOOGLE_PRIVATE_KEY &&
      env.GOOGLE_SHEET_ID && {
        google: {
          clientEmail: env.GOOGLE_CLIENT_EMAIL,
          // .env files and CI secrets usually store the PEM key on one line with literal \n.
          privateKey: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
          spreadsheetId: env.GOOGLE_SHEET_ID,
          tab: env.GOOGLE_SHEET_TAB,
        },
      }),
  };
}
