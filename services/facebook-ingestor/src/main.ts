/**
 * facebook-ingestor — webhook receiver + pollers.
 *
 * Skeleton: webhook verification, HMAC check, dedup, Kafka emit.
 * Poller loop and S3 archive are wired in phase 1.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { Kafka } from 'kafkajs';
import pino from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const app = express();
app.use(express.json({ limit: '10mb' }));

const kafka = new Kafka({ clientId: 'facebook-ingestor', brokers: [process.env.KAFKA_BROKERS ?? 'redpanda:9092'] });
const producer = kafka.producer();
await producer.connect();

const VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN ?? 'dev_verify_token';
const APP_SECRET = process.env.FB_APP_SECRET ?? 'dev_app_secret';
const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'omran';

/** Facebook webhook challenge handshake. */
app.get('/fb/webhook', (req, res) => {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    res.send(challenge);
    return;
  }
  res.status(403).send('verification failed');
});

/** Facebook webhook events (HMAC-verified). */
app.post('/fb/webhook', (req, res) => {
  const signature = (req.headers['x-hub-signature-256'] as string) ?? '';
  const expected = `sha256=${createHmac('sha256', APP_SECRET).update(JSON.stringify(req.body)).digest('hex')}`;
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    res.status(403).json({ error: 'bad signature' });
    return;
  }
  const entries = req.body?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      if (change.field === 'feed') {
        void handlePostEvent(change.value); // { post_id, page_id, item, verb, ... }
      }
    }
  }
  res.status(200).json({ received: true });
});

async function handlePostEvent(value: Record<string, unknown>): Promise<void> {
  const postId = String(value.post_id);
  const pageId = String(value.page_id);
  const verb = String(value.verb ?? 'add');

  log.info({ postId, pageId, verb }, 'facebook post event');
  // TODO: Redis short-window dedup -> S3 archive -> DB upsert (facebook_posts)

  const topic = verb === 'remove' ? `${PREFIX}.post.deleted.v1` : `${PREFIX}.post.ingested.v1`;
  await producer.send({
    topic,
    messages: [{ key: pageId, value: JSON.stringify({ postId, pageId, verb, receivedAt: new Date().toISOString() }) }],
  });
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

const port = Number(process.env.PORT ?? 8080);
app.listen(port, '0.0.0.0', () => log.info({ port }, 'facebook-ingestor listening'));
