#!/bin/bash
# Copia de desarrollo de pollos-gitops/tienda/postgres/initdb/01-esquemas.sh.
# Debe producir exactamente la misma estructura que el clúster: 1 base, 3
# esquemas y 3 usuarios con permisos solo sobre el suyo (AGENTS.md §7).
#
# Si cambias uno de los dos archivos, cambia el otro: que el código funcione en
# local y falle en el clúster por un permiso es el peor error posible.
set -euo pipefail

: "${MEDUSA_DB_PASSWORD:?Falta MEDUSA_DB_PASSWORD}"
: "${COCINA_DB_PASSWORD:?Falta COCINA_DB_PASSWORD}"
: "${LEALTAD_DB_PASSWORD:?Falta LEALTAD_DB_PASSWORD}"

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v medusa_pw="$MEDUSA_DB_PASSWORD" \
  -v cocina_pw="$COCINA_DB_PASSWORD" \
  -v lealtad_pw="$LEALTAD_DB_PASSWORD" \
  -v db="$POSTGRES_DB" <<'EOSQL'
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

CREATE ROLE medusa  LOGIN PASSWORD :'medusa_pw';
CREATE ROLE cocina  LOGIN PASSWORD :'cocina_pw';
CREATE ROLE lealtad LOGIN PASSWORD :'lealtad_pw';

GRANT CONNECT, TEMPORARY ON DATABASE :"db" TO medusa, cocina, lealtad;

-- Medusa necesita CREATE sobre la BASE, no solo sobre su esquema: el paso que
-- crea las tablas de enlace (region_payment_provider, product_sales_channel,
-- ...) ejecuta antes un CREATE SCHEMA IF NOT EXISTS. Sin este permiso falla en
-- silencio -Medusa igual imprime "Created following links tables"- y el error
-- solo aparece en el log de PostgreSQL. El sintoma llega despues, al sembrar:
--   relation "medusa.region_payment_provider" does not exist
GRANT CREATE ON DATABASE :"db" TO medusa;

CREATE SCHEMA medusa  AUTHORIZATION medusa;
CREATE SCHEMA cocina  AUTHORIZATION cocina;
CREATE SCHEMA lealtad AUTHORIZATION lealtad;

ALTER ROLE medusa  SET search_path = medusa;
ALTER ROLE cocina  SET search_path = cocina;
ALTER ROLE lealtad SET search_path = lealtad;
EOSQL

echo "initdb: esquemas medusa, cocina y lealtad creados en la base ${POSTGRES_DB}"
