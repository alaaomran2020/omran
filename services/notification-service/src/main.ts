/** Event consumer -> channel dispatch. */
import { Kafka } from 'kafkajs';
import pino from 'pino';
import { sendSlack, sendEmail } from './channels.js';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const kafka = new Kafka({ clientId: 'notification-service', brokers: [process.env.KAFKA_BROKERS ?? 'redpanda:9092'] });
const consumer = kafka.consumer({ groupId: 'notification-service' });
const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'omran';

const TOPICS = [
  'product.approved.v1',
  'product.rejected.v1',
  'product.published.v1',
  'product.publish_failed.v1',
  'product.disabled.v1',
].map((t) => `${PREFIX}.${t}`);

await consumer.connect();
await consumer.subscribe({ topics: TOPICS, fromBeginning: true });

await consumer.run({
  eachMessage: async ({ topic, message }) => {
    const event = JSON.parse(message.value!.toString());
    const rule = RULES[topic] ?? null;
    if (!rule) return;
    if (rule.slack) await sendSlack(rule.slack(event));
    if (rule.email) await sendEmail(rule.email(event));
    log.info({ topic, productId: event.productId }, 'notification sent');
  },
});

const RULES: Record<string, { slack?: (e: any) => string; email?: (e: any) => { to: string; subject: string; text: string } }> = {
  [`${PREFIX}.product.published.v1`]: {
    slack: (e) => `✅ Product published → ${e.storeUrl ?? '(no link)'} (${e.productId})`,
  },
  [`${PREFIX}.product.publish_failed.v1`]: {
    slack: (e) => `❌ Publish failed: ${e.productId} — ${e.errorClass ?? e.error ?? 'unknown'}`,
    email: (e) => ({
      to: 'owner@omrantoys.store',
      subject: `[Omran AI Agent] Publish failed — ${e.productId}`,
      text: `Publish failed for product ${e.productId}. Error: ${e.error ?? e.errorClass ?? 'unknown'}.`,
    }),
  },
};

log.info('notification-service consuming', { topics: TOPICS });
