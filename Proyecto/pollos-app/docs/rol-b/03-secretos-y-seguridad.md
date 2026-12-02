# 03 · Secretos y seguridad

## Sealed Secrets

En Git **solo** hay `SealedSecret` cifrados (AGENTS.md §2.4). Solo el controller
del clúster (`kube-system/sealed-secrets-controller`) puede descifrarlos.

| Carpeta | Namespace | Responsable | Application |
|---|---|---|---|
| `sealed-secrets/tienda/` | `tienda` | Rol B | `secretos` (wave -2) |
| `sealed-secrets/monitoring/` | `monitoring` | Rol C | `secretos` (wave -2) |
| `sealed-secrets/tekton-pipelines/` | `tekton-pipelines` | Rol A | `secretos-tekton` (wave -2) |

`secretos-tekton` va aparte porque el namespace `tekton-pipelines` lo crea la
instalación de Tekton; si estuviera en `secretos`, un fallo de ese namespace
dejaría sin sincronizar también los secretos de la tienda.

### Secrets del namespace `tienda`

| Secret | Llaves | Lo usa |
|---|---|---|
| `postgres-credenciales` | `POSTGRES_PASSWORD`, `MEDUSA_DB_PASSWORD`, `COCINA_DB_PASSWORD`, `LEALTAD_DB_PASSWORD` | StatefulSet `postgres` (initdb) |
| `svc-tienda-secretos` | `DATABASE_URL` (usuario `medusa`), `JWT_SECRET`, `COOKIE_SECRET` | `svc-tienda`, `svc-tienda-worker`, Jobs migrate/seed |
| `svc-cocina-secretos` | `DATABASE_URL` (usuario `cocina`) | `svc-cocina` |
| `svc-lealtad-secretos` | `DATABASE_URL` (usuario `lealtad`) | `svc-lealtad` |

Formato de `DATABASE_URL`: `postgres://<usuario>:<contraseña>@postgres.tienda:5432/pollos`.

### Script `sealed-secrets/generar-secretos-tienda.sh`

```bash
./sealed-secrets/generar-secretos-tienda.sh
git add sealed-secrets/tienda && git commit -m "feat(gitops): sealed secrets de tienda" && git push
```

1. Genera contraseñas aleatorias con `openssl rand -hex` (sin caracteres que
   haya que escapar en una URL).
2. Crea cada Secret **en memoria** (`kubectl create secret ... --dry-run=client -o yaml`)
   y lo pasa directo a `kubeseal`.
3. Escribe solo los `SealedSecret` en `sealed-secrets/tienda/`.
4. **Se niega a regenerar** si ya existen archivos: PostgreSQL fija las
   contraseñas solo en el primer arranque, y unas nuevas romperían la conexión.
   `--force` lo permite cuando la base es nueva.

### Respaldo de la llave del controller

Si se reinstala el clúster sin la llave, ningún `SealedSecret` del repo se puede
descifrar. Guardarla **fuera de Git**:

```bash
kubectl get secret -n kube-system -l sealedsecrets.bitnami.com/sealed-secrets-key \
  -o yaml > ~/sealed-secrets-key.backup.yaml
```

## Endurecimiento de los pods

| Medida | Dónde |
|---|---|
| `runAsNonRoot: true` + `runAsUser: 1000` | svc-tienda, worker, Jobs, svc-cocina, svc-lealtad, frontend |
| `runAsUser: 999` | redis |
| `runAsUser: 65532` | gosmee |
| `allowPrivilegeEscalation: false`, `capabilities: drop [ALL]` | Todos los contenedores propios, redis y gosmee |
| `seccompProfile: RuntimeDefault` | Todos los pods propios, redis y gosmee |
| `readOnlyRootFilesystem: true` | svc-cocina, svc-lealtad, gosmee |
| Sin privilegios en Postgres | El entrypoint oficial arranca como root solo para preparar `PGDATA` y luego corre como `postgres` |

## Otras reglas cumplidas

- Ningún tag `:latest`: imágenes propias por SHA; de terceros, versión fijada
  (`postgres:16`, `redis:7.4-alpine`, `gosmee:v0.32.1`, charts con `targetRevision`).
- Ninguna contraseña en texto plano: se eliminó la plantilla de clase con
  `POSTGRES_PASSWORD: bootcamp123`.
- `.gitattributes` fuerza fin de línea LF en los `.sh`, para que el initdb y
  el script de secretos funcionen en Linux aunque se editen en Windows.
- `server.insecure` en Argo CD solo porque se publica por HTTP dentro del
  laboratorio (`nip.io`).
