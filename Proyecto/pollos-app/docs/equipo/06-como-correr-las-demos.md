# Cómo correr las demos

Paso a paso de cada demo, con lo que tarda y si conviene hacerla en vivo.
El porqué de cada demo y el guion largo están en [PROPUESTA.md §12](../PROPUESTA.md),
[rol-b/05-demo2-y-operacion.md](../rol-b/05-demo2-y-operacion.md) y
[06-demo3-y-operacion.md](../06-demo3-y-operacion.md).

## Para qué sirve cada una

| Demo | Qué demuestra | Duración | ¿En vivo? |
|---|---|---|---|
| **1** Commit → producción | CI/CD: un cambio de código llega solo a la tienda | **~10–11 min** | Arrancarla al inicio y mostrar el resultado al final |
| **2a** Persistencia | Los datos sobreviven aunque se borre la base de datos | **~1 min** | Sí |
| **2b** Self-heal | Argo CD regresa el clúster a lo que dice Git | **< 1 min** | Sí |
| **3** Observabilidad | Una falla se ve en Grafana, Loki y Tempo, y avisa a Telegram | **~12–15 min** (FIRING a los ~6 min, RESOLVED ~5 min después del revert) | Arrancarla temprano e ir mostrando mientras llega la alerta |
| **HPA** (extra) | El frontend escala solo con carga | ~6.5 min de carga; sube en 2–3 min | Opcional |

Por qué tardan:
- **Demo 1:** el build del frontend con caché tarda 9:20 (Kaniko baja capas
  de Docker Hub por la red de las VMs), más ~1 min de despliegue.
- **Demo 3:** la alerta usa `rate(...[5m])` y `for: 5m`, así que necesita
  unos 5–6 minutos de errores seguidos antes de avisar. Es a propósito: evita
  alertas por un error suelto.

## Orden sugerido en la presentación

1. **Minuto 0:** arrancar la **Demo 1** (merge del cambio del frontend) y la
   **Demo 3** (commit de caos + tráfico de k6). Las dos corren solas.
2. Presentar el problema, la marca y la tienda (Integrante 2).
3. **Demo 2a y 2b** en vivo (2 minutos en total).
4. **Demo 3:** para entonces ya hay errores. Grafana → Loki → Tempo, y la
   alerta de Telegram llega mientras se explica.
5. Revert de la Demo 3 y explicar la arquitectura mientras llega el RESOLVED.
6. **Demo 1:** el PipelineRun ya terminó; mostrarlo en Tekton y el cambio en la tienda.

## Antes de empezar (5 min antes)

Desde el master (`ssh root@192.168.56.102`):

```bash
kubectl get nodes                                   # 3 Ready
kubectl -n argocd get applications                  # todas Synced / Healthy
kubectl get pods -A | grep -vE 'Running|Completed'  # vacío (o solo builds)
kubectl -n tekton-pipelines get pipelinerun         # ninguno corriendo
```

Abre en pestañas: la tienda, Argo CD, Tekton Dashboard, Grafana (dashboard
Aplicación) y el grupo de Telegram. Si no tienen sesión iniciada, inícienla
antes.

## Demo 1: commit → producción

**Necesitas:** permiso de push en `Restaurante` y un cambio visible preparado
en una rama (por ejemplo, un texto de la portada en `pollos-app/frontend/`).

1. Abre el PR del cambio y **fusiónalo** en GitHub.
2. **Tekton Dashboard → PipelineRuns:** en segundos aparece `frontend-xxxxx`.
   Los pasos son `clone → test → build-push → update-gitops`.
3. Al terminar, en `pollos-gitops` aparece el commit `ci(frontend): <SHA>`.
4. **Argo CD → App `frontend`:** sincroniza sola y cambia los pods.
5. Recarga la tienda: se ve el cambio.

Si el webhook no llega (smee.io caído), lanza el build a mano:
[02-manual-tecnico.md, "Build manual"](02-manual-tecnico.md#flujo-cicd).

## Demo 2a: persistencia

```bash
# 1. Cuántos pedidos hay
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"'

# 2. Borrar el pod de la base de datos
kubectl -n tienda delete pod postgres-0

# 3. Ver cómo vuelve (~7 s). Ctrl+C cuando diga Running 1/1
kubectl -n tienda get pod postgres-0 -w

# 4. Mismo número de pedidos
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"'
```

**Qué explicar:** el pod es desechable; los datos viven en un volumen NFS
(PVC de 5 GiB) que se vuelve a montar en el pod nuevo. También se puede
mostrar el pedido en el admin de Medusa.

## Demo 2b: self-heal

```bash
# 1. Alguien "rompe" la configuración a mano
kubectl -n tienda scale deploy/svc-lealtad --replicas=5

# 2. Mirar cómo Argo CD lo regresa a 1. Ctrl+C al final
kubectl -n tienda get deploy svc-lealtad -w
```

**Qué explicar:** en Git dice 1 réplica. Argo CD detecta la diferencia
(*OutOfSync*) y la corrige sola. En la UI de Argo CD, App `svc-lealtad`, se ve
el sync automático en el historial.

## Demo 3: observabilidad

**Necesitas:** permiso de push en `pollos-gitops`.

1. **Tráfico** (dura 15 min):
   ```bash
   kubectl -n tienda create job k6-demo3 --from=cronjob/k6-seguimiento
   ```
2. **Inyectar la falla:** en `pollos-gitops`, en
   `tienda/svc-cocina/kustomization.yaml`, cambia `CHAOS_ERROR_RATE=0` por
   `CHAOS_ERROR_RATE=0.3`. Commit y push a `main`:
   ```bash
   git commit -am "demo3: inyectar 30% de errores en svc-cocina"
   git push
   ```
   Argo CD sincroniza en ~1 min y reinicia los pods de `svc-cocina`.
3. **Grafana → dashboard Aplicación**, servicio `svc-cocina`: el % de 5xx
   sube por encima de la línea del 5% (1–2 min).
4. **Grafana → Explore → Loki:** `{service="svc-cocina", level="error"}`.
   Abre un log y haz clic en el enlace del `trace_id`.
5. **Tempo:** se abre la traza `frontend → svc-cocina → pg`, con el span en
   error.
6. **Telegram:** ~6 min después del push llega
   `🔥 FIRING Errores5xxAltos … svc-cocina`.
7. **Revertir:**
   ```bash
   git revert --no-edit HEAD
   git push
   ```
   ~5 min después llega `✅ RESOLVED`.
8. Si el Job de k6 sigue corriendo y ya no lo necesitas:
   `kubectl -n tienda delete job k6-demo3`.

**Plan B** (si algo falla): commit con `CRASH_ON_START=true` en `svc-lealtad`.
Dispara `MicroservicioCaido` y `PodReiniciandose`. Se revierte igual.

**Nunca** simular la caída con `kubectl scale --replicas=0`: Argo CD lo
revierte, y rompe la regla de que todo cambio entra por Git.

## HPA (extra)

```bash
# Carga: 50 usuarios virtuales por ~6.5 min
kubectl -n tienda create job k6-hpa --from=cronjob/k6-navegacion

# Mirar el HPA: la CPU pasa del 60% y las réplicas suben de 2 hacia 5
kubectl -n tienda get hpa frontend -w
```

Al terminar la carga, el HPA espera ~5 min antes de bajar a 2 réplicas.
Borrar el Job: `kubectl -n tienda delete job k6-hpa`.

## Después de la presentación

```bash
kubectl -n tienda delete job k6-demo3 k6-hpa --ignore-not-found
kubectl -n argocd get applications            # todo Synced / Healthy otra vez
```

Confirma en `pollos-gitops` que `CHAOS_ERROR_RATE` volvió a `0`.
