/** Shared OpenTelemetry bootstrap (Node). */
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import { PeriodicExportingMetricReader, ConsoleMetricExporter } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';
import { SEMRESATTRS_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

export interface ObservabilityOptions {
  serviceName: string;
  environment?: string;
}

let sdk: NodeSDK | null = null;

export function initObservability(opts: ObservabilityOptions): NodeSDK {
  if (sdk) return sdk;

  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://otel:4317';
  const useOtlp = process.env.APP_ENV !== 'test';

  sdk = new NodeSDK({
    resource: new Resource({
      [SEMRESATTRS_SERVICE_NAME]: opts.serviceName,
      'deployment.environment': opts.environment ?? process.env.APP_ENV ?? 'local',
    }),
    traceExporter: useOtlp ? new OTLPTraceExporter({ url: endpoint }) : undefined,
    metricReader: useOtlp
      ? new PeriodicExportingMetricReader({ exportIntervalMillis: 30_000 })
      : new PeriodicExportingMetricReader({ exporter: new ConsoleMetricExporter() }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  sdk.start();
  return sdk;
}

export async function shutdownObservability(): Promise<void> {
  await sdk?.shutdown();
}
