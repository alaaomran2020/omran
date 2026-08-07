/**
 * sync-service — bidirectional FB <-> store sync.
 *
 * Skeleton: Kafka consumer for post.updated/post.deleted + store webhook
 * receiver. Real diff/apply logic lands in phase 2 (see README).
 */
import express from 'express';
import { Kafka } from 'kafkajs';
import pino from 'pino';
import { applyPostUpdate } from './sync.js';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const app = express();
app.use(express.json({ limit: '10mb' }));

const kafka = new Kafka({ clientId: 'sync-service', brokers: [process.env.KAFKA_BROKERS ?? 'redpanda:9092'] });
const consumer = kafka.consumer({ groupId: 'sync-service' });
const producer = kafka.producer();
const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'omran';

await consumer.connect();
await producer.connect();
await consumer.subscribe({ topics: [`${PREFIX}.post.updated.v1`, `${PREFIX}.post.deleted.v1`], fromBeginning: true });

await consumer.run({
  eachMessage: async ({ topic, message }) => {
    const event = JSON.parse(message.value!.toString());
    const outcome = await applyPostUpdate(topic, event);
    if (outcome) {
      await producer.send({ topic: outcome.topic, messages: [{ key: event.postId, value: JSON.stringify(outcome.event) }] });
    }
  },
});

/** Store webhook (e.g., WooCommerce `product.updated`) — HMAC-verified. */
app.post('/store/webhook/:storeCode', async (req, res) => {
  // TODO(phase 2): verify HMAC, map to store.product_changed.v1
  log.info({ storeCode: req.params.storeCode }, 'store webhook received');
  res.status(202).json({ received: true });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.listen(8080, '0.0.0.0', () => log.info('sync-service listening'));
