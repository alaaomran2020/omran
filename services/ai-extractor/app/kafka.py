"""Kafka wiring for ai-extractor (aiokafka consumer + producer)."""
from __future__ import annotations

import json
import logging
import os

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

logger = logging.getLogger(__name__)

BROKERS = os.getenv("KAFKA_BROKERS", "redpanda:9092")
PREFIX = os.getenv("KAFKA_TOPIC_PREFIX", "omran")
GROUP = "ai-extractor"


async def consume_loop(handler) -> None:
    consumer = AIOKafkaConsumer(
        f"{PREFIX}.post.ingested.v1",
        bootstrap_servers=BROKERS,
        group_id=GROUP,
        auto_offset_reset="earliest",
        enable_auto_commit=False,
    )
    producer = AIOKafkaProducer(bootstrap_servers=BROKERS)
    await consumer.start()
    await producer.start()
    try:
        async for msg in consumer:
            try:
                event = json.loads(msg.value)
                result = await handler(event)
                if result:
                    # TODO: publish product.extracted.v1 via outbox-style producer
                    pass
                await consumer.commit()
            except Exception as exc:  # noqa: BLE001 — poison-message handling
                logger.exception("poisoned event id=%s", msg.key, exc_info=exc)
                # TODO: forward to *.dead topic instead of crashing the group
    finally:
        await consumer.stop()
        await producer.stop()
