"""Kafka wiring for analytics-service."""
from __future__ import annotations

import json
import logging
import os

from aiokafka import AIOKafkaConsumer

logger = logging.getLogger(__name__)

BROKERS = os.getenv("KAFKA_BROKERS", "redpanda:9092")
PREFIX = os.getenv("KAFKA_TOPIC_PREFIX", "omran")
GROUP = "analytics-service"

_TOPICS = [f"{PREFIX}.post.ingested.v1", f"{PREFIX}.product.published.v1", f"{PREFIX}.ai.usage.v1"]


async def consume_loop(handler) -> None:
    consumer = AIOKafkaConsumer(
        *_TOPICS,
        bootstrap_servers=BROKERS,
        group_id=GROUP,
        auto_offset_reset="earliest",
        enable_auto_commit=False,
    )
    await consumer.start()
    try:
        async for msg in consumer:
            try:
                event = json.loads(msg.value)
                await handler(msg.topic, event)
                await consumer.commit()
            except Exception:  # noqa: BLE001
                logger.exception("failed to process topic=%s", msg.topic)
                # TODO: forward to *.dead topic
    finally:
        await consumer.stop()
