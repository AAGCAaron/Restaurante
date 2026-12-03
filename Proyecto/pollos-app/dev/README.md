# Entorno de desarrollo local (Rol A)

`compose.dev.yaml` levanta PostgreSQL 16 y Redis 7.4 — las mismas versiones del
clúster— con la misma estructura de base que crea el StatefulSet: una base
`pollos`, tres esquemas y tres usuarios aislados entre sí.

```bash
docker compose -f compose.dev.yaml up -d      # levantar
docker compose -f compose.dev.yaml ps         # estado y healthchecks
docker compose -f compose.dev.yaml down       # parar, conservando los datos
docker compose -f compose.dev.yaml down -v    # borrar el volumen y re-ejecutar initdb
```

## Cadenas de conexión

| Servicio | `DATABASE_URL` |
|---|---|
| `svc-tienda` | `postgres://medusa:medusa@localhost:5432/pollos` |
| `svc-cocina` | `postgres://cocina:cocina@localhost:5432/pollos` |
| `svc-lealtad` | `postgres://lealtad:lealtad@localhost:5432/pollos` |

`REDIS_URL=redis://localhost:6379`

Las contraseñas son de desarrollo y están a la vista a propósito. En el clúster
vienen de un SealedSecret y nunca se escriben en el repositorio.

## Puertos locales de los servicios

En el clúster `svc-cocina` y `svc-lealtad` escuchan ambos en el 3000; en local
no pueden compartirlo, así que el verificador de contrato espera:

| Servicio | Puerto local |
|---|---|
| `frontend` | 8000 |
| `svc-tienda` | 9000 |
| `svc-cocina` | 3001 |
| `svc-lealtad` | 3002 |

## Detalles que importan

- **`initdb` solo corre con el volumen vacío.** Si cambias
  `dev/initdb/01-esquemas.sh`, hay que hacer `down -v` para que vuelva a
  ejecutarse.
- **`dev/initdb/01-esquemas.sh` es una copia** de
  `pollos-gitops/tienda/postgres/initdb/01-esquemas.sh`. Si cambias uno, cambia
  el otro: que el código funcione en local y falle en el clúster por un permiso
  es el peor error posible.
- **El rol `medusa` tiene además `GRANT CREATE` sobre la base**, no solo sobre
  su esquema. Las tablas de enlace de Medusa se crean en un paso que ejecuta
  `CREATE SCHEMA IF NOT EXISTS` y, sin ese permiso, falla en silencio. El
  mismo permiso hace falta en el initdb de `pollos-gitops`.
- Cada usuario tiene `search_path` fijado a su propio esquema, así que el SQL de
  los servicios no necesita calificarlo. Intentar tocar el esquema de otro
  servicio da `permission denied`, igual que en el clúster.

Para desarrollar con observabilidad (Prometheus, Loki, Tempo y Grafana con los
mismos dashboards del clúster) usa además
[`loadtest/observabilidad-local/`](../loadtest/observabilidad-local/README.md).
