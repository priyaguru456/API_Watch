# Kubernetes OpenTelemetry Collector Integration

> **Status: Planned**  
> Native Kubernetes Helm charts, DaemonSet manifests, and cluster-level `kubeletstats` / `k8s_cluster` dashboards are **Planned**. Today, single-host and Docker container telemetry is collected via the lightweight [`apps/agent`](../apps/agent/README.md) (`apiwatch-agent`), while APIWatch's OTLP/HTTP ingest endpoint (`POST /v1/metrics`) already accepts standard OTLP JSON and Protobuf payloads from any OpenTelemetry Collector.

## Planned Architecture

When running in Kubernetes, the recommended route will use the **OpenTelemetry Collector** in a two-tier topology:

1. **Node DaemonSet (`otel-collector-agent`)**:
   - Uses `hostmetrics` and `kubeletstats` receivers to collect node CPU, memory, disk, network, and pod/container metrics.
   - Enriches telemetry with `k8sattributes` (`k8s.pod.name`, `k8s.namespace.name`, `k8s.deployment.name`, `host.name`).
   - Exports via `otlphttp` to APIWatch `/v1/metrics`, `/v1/traces`, and `/v1/logs`.
2. **Cluster Deployment (`otel-collector-cluster`)**:
   - Uses `k8s_cluster` and `k8sobjects` receivers for cluster-wide deployment, replicaset, and event state.

## Planned Collector Configuration Example

```yaml
receivers:
  hostmetrics:
    collection_interval: 15s
    scrapers:
      cpu: {}
      load: {}
      memory: {}
      disk: {}
      filesystem: {}
      network: {}
  kubeletstats:
    collection_interval: 15s
    auth_type: serviceAccount
    endpoint: '${env:K8S_NODE_NAME}:10250'

processors:
  memory_limiter:
    check_interval: 5s
    limit_mib: 256
  k8sattributes:
    auth_type: serviceAccount
    extract:
      metadata:
        - k8s.namespace.name
        - k8s.deployment.name
        - k8s.pod.name
        - k8s.node.name
  batch:
    timeout: 5s
    send_batch_size: 512

exporters:
  otlphttp/apiwatch:
    endpoint: '${env:APIWATCH_INGEST_ENDPOINT}'
    headers:
      Authorization: 'Bearer ${env:APIWATCH_INGEST_KEY}'
    compression: gzip

service:
  pipelines:
    metrics:
      receivers: [hostmetrics, kubeletstats]
      processors: [memory_limiter, k8sattributes, batch]
      exporters: [otlphttp/apiwatch]
```

## Planned Milestones

- [ ] Publish official Helm chart (`charts/apiwatch-otel-collector`) — **Planned**
- [ ] Add Kubernetes Namespace / Pod / Deployment views to the Infrastructure UI — **Planned**
- [ ] Auto-map `k8s.deployment.name` + `k8s.node.name` into `HostServiceMapping` — **Planned**
