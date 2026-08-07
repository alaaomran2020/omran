/**
 * catalog-publisher — consumer for product.approved.v1 + outbox worker.
 *
 * Skeleton: Kafka consumer wiring; real publish path via commerce adapter
 * (packages/commerce-core) with transactional outbox lands in phase 1.
 */
import express from 'express';
import { Kafka } from 'kafkajs';
import pino from 'pino';
import { publishProduct } from './publish.js';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const kafka = new Kafka({ clientId: 'catalog-publisher', brokers: [process.env.KAFKA_BROKERS ?? 'redpanda:9092'] });
const consumer = kafka.consumer({ groupId: 'catalog-publisher', retry: { retries: 5 } });
const producer = kafka.producer();

const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'omran';

await consumer.connect();
await producer.connect();
await consumer.subscribe({ topic: `${PREFIX}.product.approved.v1`, fromBeginning: true });

await consumer.run({
  eachMessage: async ({ message, heartbeat }) => {
    const event = JSON.parse(message.value!.toString());
    try {
      const result = await publishProduct(event); // idempotent
      await producer.send({
        topic: `${PREFIX}.product.published.v1`,
        messages: [{ key: event.productId, value: JSON.stringify(result) }],
      });
      log.info({ productId: event.productId, storeProductId: result.storeProductId }, 'published');
    } catch (err) {
      log.error({ err, productId: event.productId }, 'publish failed');
      await producer.send({
        topic: `${PREFIX}.product.publish_failed.v1`,
        messages: [{ key: event.productId, value: JSON.stringify({ productId: event.productId, error: String(err) }) }],
      });
    }
    await heartbeat();
  },
});

const app = express();
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.listen(8080, '0.0.0.0', () => log.info('catalog-publisher listening'));
