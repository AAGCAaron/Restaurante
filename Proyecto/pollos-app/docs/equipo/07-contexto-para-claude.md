# Contexto para Claude (traspaso del clúster)

> Este archivo es para el asistente de IA (Claude Code u otro) de quien recibe
> las VMs. Pásale este archivo al empezar: "Lee
> `Proyecto/pollos-app/docs/equipo/07-contexto-para-claude.md` y sigue sus
> instrucciones".

## Qué es esto

Proyecto final de DevOps: **Los Pollos Hermanos**, un restaurante en línea
con 4 microservicios en Kubernetes. **Tekton construye, Argo CD despliega.**
El clúster ya está montado y funcionando dentro de 3 VMs de VirtualBox, que se
entregan exportadas en un `.ova`. **No hay que instalar nada:** se importa y
se arranca.

## Qué leer, en este orden

1. **Este archivo.**
2. [04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md): importar,
   arrancar y verificar. **Es lo primero que hay que hacer.**
3. [02-manual-tecnico.md](02-manual-tecnico.md): cómo está armado de verdad,
   operación y problemas conocidos.
4. [05-herramientas.md](05-herramientas.md) y
   [06-como-correr-las-demos.md](06-como-correr-las-demos.md).
   El día de la demo: [08-checklist-dia-de-la-demo.md](08-checklist-dia-de-la-demo.md)
   (guardar estado de las VMs y reanudarlas con
   [`reanudar-cluster.ps1`](reanudar-cluster.ps1)).
5. [AGENTS.md](../../../../AGENTS.md) de la raíz: contrato técnico (§2
   invariantes, §5 contratos, §8 versiones, §9 CI/CD).
   **Ojo:** §1 y §13 de AGENTS.md están desactualizados. Dicen que no hay
   código y que no hay clúster; ya existe todo. Manda lo que dice esta carpeta
   `docs/equipo/` y el estado real del clúster.

## Reglas del equipo (obligatorias)

- Responder en **español**.
- **Cero secretos en Git:** solo `SealedSecret`. Nada de `.env`, contraseñas,
  tokens, kubeconfig ni `config.json` de Docker Hub.
- **Nunca** pedir, escribir ni repetir tokens o contraseñas (bot de Telegram,
  Docker Hub, GitHub PAT, Argo CD, Grafana). El usuario los teclea él.
- En Git **sí** se permiten las IPs host-only `192.168.56.101/.102/.103`.
  **No** se permiten otras IPs privadas, la IP de Tailscale, rutas personales
  de Windows ni correos.
- Prohibido `:latest`. Las imágenes se etiquetan con el SHA del commit.
- **Nada de `kubectl apply` manual.** Todo cambio de configuración entra por
  commit en `pollos-gitops` (Argo CD tiene `selfHeal` y revierte lo manual).
  Lo único manual: pruebas de las demos (`delete pod`, `scale`,
  `create job --from=cronjob`), `kubectl create` de un PipelineRun manual y
  limpieza de PipelineRuns y Jobs viejos.
- Cambios de código y de manifiestos: **rama + PR**, salvo que el usuario diga
  explícitamente otra cosa.
- Commits sin `Co-Authored-By` ni "Generated with Claude Code".
- Si una acción instala software de acceso remoto o toca credenciales, dale
  los comandos al usuario para que los corra él.

## Estado al exportar (2026-12-03)

- **Clúster:** 3 nodos Ready, Kubernetes 1.31.14. Todas las Applications de
  Argo CD Synced / Healthy.
- **Los 4 servicios** (`frontend`, `svc-tienda` + `svc-tienda-worker`,
  `svc-cocina`, `svc-lealtad`) están construidos por Tekton y desplegados por
  Argo CD.
- **Funciona de punta a punta:** catálogo de 24 platillos, carrito, checkout,
  fan-out a cocina y lealtad, `/pedido/:id`, métricas (targets UP), logs en
  Loki con salto a Tempo, 3 dashboards y alertas a Telegram (FIRING y RESOLVED
  probados).
- **Demo 2a** probada (postgres-0 vuelve en 7 s con los datos). Su arreglo de
  resiliencia (PR #23) quedó desplegado justo antes de exportar.
- **Actualización 2026-12-04:** en la laptop que recibió el `.ova` se
  ensayaron las Demos 1, 2b y 3 y el HPA (2 → 5 réplicas), con tiempos en
  [verificacion-2026-12-04.md](../evidencias/verificacion-2026-12-04.md).
- **Acceso remoto:** Tailscale en el master como subnet router de
  `192.168.56.0/24`.

## Lo primero al recibir las VMs

1. Importar y arrancar según [04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md).
2. **Confirmar con el usuario que la copia original está apagada.** Dos copias
   encendidas duplican builds (los dos reciben los webhooks de smee.io y hacen
   push a `pollos-gitops`), duplican alertas de Telegram y se pelean la
   identidad de Tailscale.
3. **SSH:** las VMs solo aceptan llaves que ya estén en
   `/root/.ssh/authorized_keys`. Si la llave del usuario nuevo no está, entra
   por la consola de VirtualBox (ventana de la VM) como `root`, con la
   contraseña que le dé el equipo, y agrega su llave pública ahí.
4. Correr la verificación de la sección "Verificar que todo volvió" de la
   guía 04.
5. Si el usuario **no** quiere usar Tailscale: `tailscale down` en el master.
6. Para editar código y manifiestos, clonar los dos repos:
   ```bash
   git clone https://github.com/AAGCAaron/Restaurante.git
   cd Restaurante/Proyecto
   git clone https://github.com/AAGCAaron/pollos-gitops.git
   ```
   El usuario necesita ser colaborador de los dos repos para hacer push.

## Cosas que no están en Git (y viajan dentro de las VMs)

- **Llave privada de Sealed Secrets** (en `kube-system`). Descifra todos los
  `SealedSecret` del repo. Si se reinstala el clúster sin ella, hay que volver
  a cifrar todos los secretos. El dueño original guarda un respaldo.
- **Credenciales:** Docker Hub, GitHub PAT (escritura solo en `pollos-gitops`),
  secreto del webhook, bot de Telegram, contraseñas de la base de datos.
  Están en el clúster como Secrets que vienen de los SealedSecrets.
- **Contraseñas de Argo CD y Grafana:** se leen con `kubectl` (ver
  [01-manual-de-usuario.md](01-manual-de-usuario.md#contraseñas)).
- **Webhooks de GitHub** apuntan a dos canales de smee.io (las URLs están en
  `pollos-gitops`). No dependen de la PC: funcionan en cualquier copia con
  internet.

## Cómo trabajar en este clúster

- `kubectl` está en el master: `ssh root@192.168.56.102`.
- Un cambio de código: rama + PR en `Restaurante` → al fusionarlo, Tekton
  construye solo el servicio cuya carpeta cambió (~10 min frontend con caché;
  ~45 min `svc-tienda` en frío).
- Un cambio de configuración: commit en `pollos-gitops` → Argo CD sincroniza
  en ~1 min.
- **Memoria justa:** los workers tienen ~4.7 GiB asignables cada uno. Si un
  pod de Kaniko queda `Pending` con `ExceededNodeResources`, es que hay otro
  build corriendo: espera, no lo canceles.
- Un build de `svc-tienda` puede llevar el disco de un worker al 83% y
  disparar `DiscoArriba80`. Se resuelve solo al terminar.
- Comandos de operación (refresh de Argo CD, desatorar un sync, cancelar un
  PipelineRun, build manual): [02-manual-tecnico.md, "Operación diaria"](02-manual-tecnico.md#operación-diaria).

## Pendientes

| Pendiente | Detalle |
|---|---|
| Demo 1 tarda ~10 min | La meta era < 2:30. Abierto; se presenta arrancándola al inicio |
| Video de respaldo | Máx. 5 min, lo pide el enunciado |
| Trazas de `svc-tienda` sueltas | Medusa no lee el `traceparent` entrante. No afecta a la Demo 3 |
| AGENTS.md §1 y §13 | Desactualizados; actualizar si hay tiempo |
| Evidencias | Capturas en `docs/evidencias/` (Argo Synced/Healthy, PipelineRun, targets UP, Telegram) |
