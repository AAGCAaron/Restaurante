# Guía del equipo: dónde está cada cosa

Esta carpeta es para nosotros tres: sirve para preparar la defensa y para operar
el proyecto sin depender de la PC donde viven las VMs. No repite lo que ya está
escrito; dice **dónde** buscarlo.

| Archivo | Para qué |
|---|---|
| [README.md](README.md) (este) | Mapa de la documentación y respuestas rápidas a lo que puede preguntar el profesor |
| [01-manual-de-usuario.md](01-manual-de-usuario.md) | Usar la tienda, el admin, Grafana, Argo CD y Tekton; correr las demos |
| [02-manual-tecnico.md](02-manual-tecnico.md) | Arquitectura, componentes, versiones, comandos de operación, problemas conocidos y cifras medidas |
| [03-acceso-remoto.md](03-acceso-remoto.md) | Conectarse al clúster desde la facultad (Tailscale, SSH, escritorio remoto) |
| [04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md) | Exportar las 3 VMs, importarlas en otra PC y arrancar todo |
| [05-herramientas.md](05-herramientas.md) | Qué hace cada herramienta (Argo CD, Tekton, Grafana...) y dónde se ve en la web |
| [06-como-correr-las-demos.md](06-como-correr-las-demos.md) | Paso a paso de cada demo, cuánto tarda y en qué orden presentarlas |
| [07-contexto-para-claude.md](07-contexto-para-claude.md) | Contexto para el asistente de IA de quien reciba las VMs |
| [08-checklist-dia-de-la-demo.md](08-checklist-dia-de-la-demo.md) | **El día de la demo:** apagado y encendido, verificación con un solo bloque de comandos, pestañas, qué arrancar antes de hablar y qué hacer si algo falla |

## Mapa de la documentación

`pollos-app` es este repo (`Restaurante`). `pollos-gitops` es el otro repo,
clonado en `Proyecto/pollos-gitops/`; sus enlaces van a GitHub.

| Tema | Documento |
|---|---|
| Decisiones técnicas y su porqué (fuente de verdad) | [PROPUESTA.md](../PROPUESTA.md) |
| Por qué hay dos repositorios | [ESTRUCTURA_PROYECTO.md](../ESTRUCTURA_PROYECTO.md) |
| Reglas, contratos entre servicios y presupuesto de recursos | [AGENTS.md](../../../../AGENTS.md) (§2 invariantes, §5 contratos, §8 versiones y recursos) |
| Clúster: de las VMs de clase a 3 nodos | [infra/cluster/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/infra/cluster/README.md) |
| Argo CD, App-of-Apps y sync-waves | [rol-b/01-plataforma-y-argocd.md](../rol-b/01-plataforma-y-argocd.md) |
| PostgreSQL, Redis, servicios, Ingress y HPA | [rol-b/02-datos-y-servicios.md](../rol-b/02-datos-y-servicios.md) |
| Sealed Secrets y endurecimiento de pods | [rol-b/03-secretos-y-seguridad.md](../rol-b/03-secretos-y-seguridad.md) |
| Guion de la Demo 2 | [rol-b/05-demo2-y-operacion.md](../rol-b/05-demo2-y-operacion.md) |
| Prometheus, Loki, Tempo, Alloy y Grafana | [01-arquitectura-y-despliegue.md](../01-arquitectura-y-despliegue.md) |
| Las 6 alertas, Telegram y los 3 dashboards | [02-metricas-alertas-dashboards.md](../02-metricas-alertas-dashboards.md) |
| Logs con `trace_id` y salto a Tempo | [03-logs-y-trazas.md](../03-logs-y-trazas.md) |
| k6: script, CronJobs y prueba del HPA | [04-pruebas-de-carga-k6.md](../04-pruebas-de-carga-k6.md) |
| Guion de la Demo 3 y plan B | [06-demo3-y-operacion.md](../06-demo3-y-operacion.md) |
| Pipeline de Tekton (CI) | [tekton/README.md](../../tekton/README.md) |
| Cada servicio: endpoints, variables y trampas | [svc-tienda](../../svc-tienda/README.md), [svc-cocina](../../svc-cocina/README.md), [svc-lealtad](../../svc-lealtad/README.md), [frontend](../../frontend/README.md) |
| Manifiestos: estructura y orden de despliegue | [pollos-gitops/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/README.md) |
| Monitoreo desde el lado de los manifiestos | [monitoring/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/monitoring/README.md) |

## Preguntas probables del profesor

Respuesta corta y dónde está la larga.

**¿Por qué dos repositorios?**
Tekton construye y Argo CD despliega. Si Tekton hiciera commit en el mismo repo
que dispara el webhook, se haría un bucle infinito de builds. Tekton solo
escribe el tag nuevo en `pollos-gitops`.
→ [ESTRUCTURA_PROYECTO.md §1](../ESTRUCTURA_PROYECTO.md), [AGENTS.md §2.1](../../../../AGENTS.md)

**¿Cuáles son los 4 microservicios y cuál es el distintivo?**
`frontend` (Next.js), `svc-tienda` (Medusa 2.23.1: menú y pedidos), `svc-cocina`
(seguimiento del pedido) y `svc-lealtad` (puntos: el distintivo). Además hay
`svc-tienda-worker`, que usa la misma imagen que `svc-tienda` y no cuenta
entre los 4.
→ [PROPUESTA.md §3](../PROPUESTA.md), [AGENTS.md §5](../../../../AGENTS.md)

**¿Cómo viaja un pedido?**
Checkout síncrono: frontend → svc-tienda → PostgreSQL. Después Medusa publica
`order.placed` en Redis y el worker avisa a `svc-cocina` y a `svc-lealtad`
(timeout de 2 s y 3 reintentos). Si cocina o lealtad están caídos, la venta
sigue.
→ [PROPUESTA.md §3 "Flujo de un pedido"](../PROPUESTA.md), [svc-tienda/README.md](../../svc-tienda/README.md)

**¿Por qué Node.js para todo?**
→ [PROPUESTA.md §2 "Por qué Node.js y no Python"](../PROPUESTA.md)

**¿Dónde guardan los secretos?**
En Git solo hay `SealedSecret`: van cifrados con la llave pública del
controller y solo el clúster los descifra. No hay `.env` en el repo.
→ [rol-b/03-secretos-y-seguridad.md](../rol-b/03-secretos-y-seguridad.md), [sealed-secrets/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/sealed-secrets/README.md)

**¿Qué pasa si se borra el pod de PostgreSQL?**
Los datos viven en un PVC de 5 GiB sobre NFS (StorageClass `nfs-client`).
Medido: `postgres-0` volvió en 7 s con los mismos 48 pedidos.
→ [rol-b/02-datos-y-servicios.md](../rol-b/02-datos-y-servicios.md), [rol-b/05-demo2-y-operacion.md](../rol-b/05-demo2-y-operacion.md)

**¿Qué es el self-heal?**
Argo CD compara el clúster con Git cada 60 s y también al recibir el webhook.
Si alguien hace `kubectl scale` a mano, lo regresa a lo que dice Git.
→ [rol-b/01-plataforma-y-argocd.md](../rol-b/01-plataforma-y-argocd.md)

**¿En qué orden se despliega todo?**
Con sync-waves: secretos y ConfigMaps (-2) → postgres y redis (-1) →
migración (0) → svc-tienda (1) → seed, cocina, lealtad y frontend (2).
→ [AGENTS.md §9](../../../../AGENTS.md), [rol-b/01-plataforma-y-argocd.md](../rol-b/01-plataforma-y-argocd.md)

**¿Por qué Kaniko?**
Construye imágenes dentro de Kubernetes sin daemon de Docker y sin
contenedores privilegiados.
→ [tekton/README.md](../../tekton/README.md)

**¿Cómo sabe Tekton qué servicio construir?**
Un filtro CEL por servicio revisa qué carpetas cambió el commit en `main`.
→ [tekton/README.md](../../tekton/README.md), [AGENTS.md §9](../../../../AGENTS.md)

**¿Por qué el tag es el SHA del commit y no `latest`?**
Para que sea inmutable y trazable: cada imagen corresponde a un commit, y un
rollback es un `git revert`.
→ [AGENTS.md §2.3](../../../../AGENTS.md)

**¿Cómo se ve una falla de punta a punta? (Demo 3)**
Commit con `CHAOS_ERROR_RATE: "0.3"` → suben los 5xx en Grafana → log de error
en Loki → su `trace_id` abre la traza en Tempo → alerta `Errores5xxAltos` en
Telegram → `git revert` → mensaje RESOLVED.
→ [06-demo3-y-operacion.md](../06-demo3-y-operacion.md)

**¿Qué alertas tienen y por qué esas?**
→ [02-metricas-alertas-dashboards.md](../02-metricas-alertas-dashboards.md) (incluye las pruebas `promtool`)

**¿Por qué Loki no indexa `trace_id`?**
Sería una etiqueta con un valor distinto por petición, y la cardinalidad de
Loki explotaría. El `trace_id` va dentro del JSON y Grafana lo extrae con una
regex.
→ [03-logs-y-trazas.md](../03-logs-y-trazas.md)

**¿Por qué el Deployment del frontend no tiene `replicas`?**
Si lo tuviera, Argo CD y el HPA se pelearían el número de réplicas.
→ [AGENTS.md §6.4](../../../../AGENTS.md), [rol-b/02-datos-y-servicios.md](../rol-b/02-datos-y-servicios.md)

**La propuesta dice Kubernetes 1.28 y el clúster es 1.31. ¿Por qué?**
Las versiones de Tekton, Argo CD y los charts se fijaron para que también
funcionen en 1.28, que era el clúster de clase. Las VMs terminaron con 1.31.14,
y la matriz de Argo CD v2.14 cubre de 1.28 a 1.31.
→ [AGENTS.md §8](../../../../AGENTS.md), [infra/cluster/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/infra/cluster/README.md)

**¿Cuánta memoria usa?**
→ [02-manual-tecnico.md, sección "Memoria y disco"](02-manual-tecnico.md#memoria-y-disco)

**¿Qué no funcionó o qué falta?**
Hay que contestarlo con honestidad.
→ [02-manual-tecnico.md, sección "Problemas conocidos"](02-manual-tecnico.md#problemas-conocidos)
