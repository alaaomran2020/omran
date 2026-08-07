/** Minimal typed-env helper (zod). Services extend with their own schema. */
import { z } from 'zod';

const EnvSchema = z.record(z.string(), z.unknown());

export function createConfig<T extends z.ZodTypeAny>(schema: T): z.infer<T> {
  const raw = EnvSchema.parse(process.env);
  const parsed = schema.parse(raw);
  Object.freeze(parsed);
  return parsed as z.infer<T>;
}

export const sharedEnvSchema = z.object({
  APP_ENV: z.enum(['local', 'ci', 'staging', 'prod']).default('local'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  KAFKA_BROKERS: z.string().default('redpanda:9092'),
  KAFKA_TOPIC_PREFIX: z.string().default('omran'),
  POSTGRES_URL: z.string().default('postgresql://omran:omran_dev_password@postgres:5432/omran'),
  REDIS_URL: z.string().default('redis://redis:6379/0'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default('http://otel:4317'),
});

export { z };
export type SharedEnv = z.infer<typeof sharedEnvSchema>;
