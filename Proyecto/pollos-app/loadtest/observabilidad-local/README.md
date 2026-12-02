# Observabilidad local

Prometheus, Loki, Tempo, Alloy y Grafana en tu máquina, con **las mismas versiones, el mismo pipeline de logs y los mismos 3 dashboards** que el clúster. Sirve para ver las métricas, los logs y las trazas de tu servicio mientras lo programas, antes de que exista el clúster.

```text
tu servicio (npm start)
  ├─ /metrics ◄──────── Prometheus (scrape cada 15 s) ──┐
  ├─ OTLP ──► :4318 Alloy ──► Tempo ────────────────────┼──► Grafana :3000
  └─ stdout ─► logs/<servicio>.log ─► Alloy ─► Loki ────┘     (3 dashboards)
```

## Requisitos

- Docker Desktop o Podman (`podman compose`).
- `pollos-gitops` clonado en `Proyecto/pollos-gitops`, porque los dashboards se leen de ahí (AGENTS.md §13.1).

## Levantar y apagar

```bash
cd Proyecto/pollos-app/loadtest/observabilidad-local
docker compose up -d
docker compose down          # agrega -v para borrar también los datos
```

| URL | Qué es |
|---|---|
| http://localhost:3000 | Grafana, sin login. Carpeta **Los Pollos Hermanos** con los 3 dashboards |
| http://localhost:9090/targets | Prometheus: tu servicio debe aparecer **UP** |
| http://localhost:12345 | UI de Alloy, para depurar el pipeline |

## Conectar tu servicio

**1. Puerto.** Prometheus busca estos puertos en tu máquina:

| Servicio | Puerto local | Métricas |
|---|---|---|
| `frontend` | `8000` | `/api/metrics` |
| `svc-tienda` | `9000` | `/metrics` |
| `svc-cocina` | `3001` | `/metrics` |
| `svc-lealtad` | `3002` | `/metrics` |

En el clúster `svc-cocina` y `svc-lealtad` usan el `3000`; en local no pueden compartirlo. Si usas otros puertos, edita `prometheus.yml` y recarga con `curl -X POST localhost:9090/-/reload`.

**2. Variables de entorno**, las mismas que pone el ConfigMap en el clúster:

```bash
PORT=3001
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_SERVICE_NAME=svc-cocina
```

**3. Logs.** Guarda el stdout de tu servicio en `logs/<servicio>.log`. El nombre del archivo es el `service` por defecto. Los comandos se corren desde la carpeta del servicio (p. ej. `pollos-app/svc-cocina/`).

Git Bash (recomendado):

```bash
npm start 2>&1 | tee ../loadtest/observabilidad-local/logs/svc-cocina.log
```

PowerShell 5.1: **no uses `>`, `Out-File` ni `Tee-Object`**, porque escriben UTF-16 y Alloy no lo lee. Usa:

```powershell
npm start 2>&1 | ForEach-Object { $_; Add-Content -Encoding utf8 -Path ..\loadtest\observabilidad-local\logs\svc-cocina.log -Value $_ }
```

## Qué revisar en Grafana

| Dónde | Qué debes ver |
|---|---|
| Dashboard **Aplicación** | Req/s, % de 5xx y latencia p95 de tu servicio |
| Dashboard **Negocio** | Tu métrica de negocio (`restaurante_pedidos_total`, `cocina_*`, `lealtad_*`) |
| Explore → Loki | `{service="svc-cocina", level="error"}`; al abrir un log, el botón **Ver traza en Tempo** junto al `trace_id` |
| Explore → Tempo | La traza con sus spans (HTTP, Fastify, `pg`); desde un span, **Logs for this span** regresa a Loki |

Los paneles de nodos, pods, disco y NFS del dashboard de Infraestructura quedan vacíos en local: esos datos solo existen en el clúster.

## Antes de abrir tu PR

Corre el verificador de contrato con tu servicio levantado:

```bash
node loadtest/contrato/verificar.mjs svc-cocina --logs loadtest/observabilidad-local/logs/svc-cocina.log
```

## Diferencias con el clúster

| | Local | Clúster |
|---|---|---|
| Descubrimiento | Targets fijos en `prometheus.yml` | ServiceMonitors |
| Logs | Archivos en `logs/` | Pods del nodo (`loki.source.kubernetes`) |
| Retención | 2 días, sin PVC | 7 días (Prometheus, Loki) / 72 h (Tempo) en PVC |
| Alertas y Telegram | No | Sí |
| Grafana | Sin login | Usuario del SealedSecret `grafana-admin` |
