# Demos de Aldo (Demo 2 y Demo 3) paso a paso: cada paso muestra el comando,
# espera Enter y lo ejecuta.
#
# Uso, en PowerShell normal desde d:\DevOps-Restaurante:
#
#   powershell -ExecutionPolicy Bypass -File .\demo-aldo.ps1            # todo, en orden
#   powershell -ExecutionPolicy Bypass -File .\demo-aldo.ps1 -Desde 2b  # retomar desde un paso
#
# Pasos: 0 (antes de entrar), 2a, 2b, 3, limpieza.
#
# Requisitos: ssh root@192.168.56.102 sin contraseña (llave), push a
# pollos-gitops sin pedir credenciales y el clon en Proyecto\pollos-gitops.

param([ValidateSet("0", "2a", "2b", "3", "limpieza")][string]$Desde = "0")

$ErrorActionPreference = "Stop"
$master   = "root@192.168.56.102"
$gitops   = Join-Path $PSScriptRoot "Proyecto\pollos-gitops"
$kusto    = Join-Path $gitops "tienda\svc-cocina\kustomization.yaml"
$shaFile  = Join-Path $env:TEMP "demo-aldo-sha.txt"
$ip       = "192.168.56.101"
$grafana  = "http://grafana.pollos.$ip.nip.io"
$argocd   = "http://argocd.pollos.$ip.nip.io"

# Ejecuta bash en el master. Va en base64: por la tuberia, PowerShell 5.1
# antepone un BOM y cambia los saltos de linea.
function Invoke-Master([string]$bash) {
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($bash -replace "`r", "")))
    ssh -o BatchMode=yes $master "echo $b64 | base64 -d | bash"
    if ($LASTEXITCODE -ne 0) { throw "Fallo en el master (codigo $LASTEXITCODE)" }
}

function Show-Titulo([string]$t) {
    Write-Host ""
    Write-Host ("=" * 70) -ForegroundColor DarkGray
    Write-Host "  $t" -ForegroundColor Cyan
    Write-Host ("=" * 70) -ForegroundColor DarkGray
}

# Muestra el comando como lo veria el publico y espera Enter.
function Wait-Enter([string]$cmd) {
    if ($cmd) { Write-Host "`n`$ $cmd" -ForegroundColor Yellow }
    [void](Read-Host "  [Enter para ejecutar]")
}

function Invoke-Git {
    git -C $gitops @args
    if ($LASTEXITCODE -ne 0) { throw "git $args fallo" }
}

function Get-Chaos {
    ([IO.File]::ReadAllText($kusto) | Select-String "CHAOS_ERROR_RATE=(\S+)").Matches[0].Groups[1].Value
}

function Set-Chaos([string]$de, [string]$a) {
    $txt = [IO.File]::ReadAllText($kusto)
    if ($txt -notmatch "CHAOS_ERROR_RATE=$([regex]::Escape($de))\b") {
        throw "No encontre CHAOS_ERROR_RATE=$de en $kusto (valor actual: $(Get-Chaos))"
    }
    $txt = $txt -replace "CHAOS_ERROR_RATE=$([regex]::Escape($de))\b", "CHAOS_ERROR_RATE=$a"
    [IO.File]::WriteAllText($kusto, $txt, (New-Object Text.UTF8Encoding $false))
}

function Open-Loki {
    $panes = '{"a":{"datasource":"loki","queries":[{"refId":"A","datasource":{"type":"loki","uid":"loki"},"expr":"{service=\"svc-cocina\", level=\"error\"}"}],"range":{"from":"now-30m","to":"now"}}}'
    Start-Process "$grafana/explore?schemaVersion=1&orgId=1&panes=$([uri]::EscapeDataString($panes))"
}

function Paso-0 {
    Show-Titulo "PASO 0 - Antes de entrar: revisar, inyectar la falla y lanzar k6"

    Wait-Enter "kubectl get nodes; kubectl -n argocd get applications"
    Invoke-Master @'
kubectl get nodes
echo
kubectl -n argocd get applications --no-headers | awk '$2!="Synced" || $3!="Healthy"' | sed 's/^/NO OK: /'
echo "Applications revisadas (si no hay lineas 'NO OK', todo Synced/Healthy)"
'@

    Write-Host "`nPreparando pollos-gitops (main, al dia y limpio)..."
    Invoke-Git checkout -q main
    Invoke-Git pull -q --ff-only
    if (git -C $gitops status --porcelain) { throw "pollos-gitops tiene cambios sin commit; limpialo antes" }

    Wait-Enter "CHAOS_ERROR_RATE=0 -> 0.3 en svc-cocina; git commit; git push"
    Set-Chaos "0" "0.3"
    Invoke-Git commit -q -am "demo3: inyectar 30% de errores en svc-cocina"
    Invoke-Git push -q origin main
    $sha = (git -C $gitops rev-parse HEAD).Trim()
    Set-Content -Path $shaFile -Value $sha -Encoding ascii
    Write-Host "Falla inyectada. Commit $sha (guardado para el revert)." -ForegroundColor Green

    # El CronJob trae 15 min de trafico: no alcanza para una presentacion de
    # 30 min (sin trafico, la alerta se resuelve sola antes de la Demo 3).
    # Se crea el Job con 30 min de trafico y 40 min de limite.
    Wait-Enter "kubectl -n tienda create job k6-demo3 --from=cronjob/k6-seguimiento  (30 min de trafico)"
    Invoke-Master @'
kubectl -n tienda delete job k6-demo3 --ignore-not-found
kubectl -n tienda create job k6-demo3 --from=cronjob/k6-seguimiento --dry-run=client -o yaml \
  | sed -e 's/value: "15m"/value: "30m"/' -e 's/activeDeadlineSeconds: 1200/activeDeadlineSeconds: 2400/' \
  | kubectl create -f -
kubectl -n tienda get job k6-demo3 -o jsonpath='{.spec.activeDeadlineSeconds}{" s de limite, DURATION="}{.spec.template.spec.containers[0].env[?(@.name=="DURATION")].value}{"\n"}'
'@

    Wait-Enter "Abrir Argo CD, Grafana (Aplicacion) y Loki en el navegador"
    Start-Process $argocd
    Start-Process "$grafana/d/pollos-app"
    Open-Loki
    Write-Host "`nListo. Abre tambien Telegram con el volumen ALTO." -ForegroundColor Green
}

function Paso-2a {
    Show-Titulo "DEMO 2a - Persistencia: borrar la base de datos"

    Wait-Enter "Pedidos guardados en PostgreSQL"
    Invoke-Master @'
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) as pedidos from medusa."order"' | sed 's/^/Pedidos: /'
'@

    Wait-Enter "kubectl -n tienda delete pod postgres-0"
    Invoke-Master @'
inicio=$(date +%s)
kubectl -n tienda delete pod postgres-0
until kubectl -n tienda get pod postgres-0 >/dev/null 2>&1; do sleep 1; done
kubectl -n tienda wait --for=condition=Ready pod/postgres-0 --timeout=180s
echo "postgres-0 de vuelta en $(( $(date +%s) - inicio )) s"
kubectl -n tienda get pod postgres-0
'@

    Wait-Enter "Pedidos despues de recrear el pod"
    Invoke-Master @'
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"' | sed 's/^/Pedidos: /'
'@
}

function Paso-2b {
    Show-Titulo "DEMO 2b - Self-heal: escalar a mano y ver a Argo CD regresarlo"

    Wait-Enter "kubectl -n tienda scale deploy/svc-lealtad --replicas=5"
    Invoke-Master @'
inicio=$(date +%s)
kubectl -n tienda scale deploy/svc-lealtad --replicas=5
for i in $(seq 1 90); do
  r=$(kubectl -n tienda get deploy svc-lealtad -o jsonpath='{.spec.replicas}')
  echo "$(( $(date +%s) - inicio )) s  replicas deseadas: $r"
  if [ "$r" = "1" ]; then echo "Argo CD lo regreso a 1 en $(( $(date +%s) - inicio )) s (lo que dice Git)"; exit 0; fi
  sleep 1
done
echo "Argo CD no lo ha regresado en 90 s: revisa la App svc-lealtad en Argo CD"
'@
}

function Paso-3 {
    Show-Titulo "DEMO 3 - Observabilidad: Grafana -> Loki -> Tempo -> Telegram"

    Wait-Enter "Abrir Grafana (Aplicacion) y Loki con {service=`"svc-cocina`", level=`"error`"}"
    Start-Process "$grafana/d/pollos-app"
    Open-Loki
    Write-Host "  1. Grafana: 5xx de svc-cocina sobre la linea del 5 %"
    Write-Host "  2. Loki: abre un log y da clic en el trace_id"
    Write-Host "  3. Tempo: traza frontend -> svc-cocina -> postgres, span en rojo"
    Write-Host "  4. Telegram: FIRING Errores5xxAltos (critical, tienda, svc-cocina)"

    if (-not (Test-Path $shaFile)) { throw "No encuentro el SHA del caos ($shaFile). Haz el revert a mano." }
    $sha = (Get-Content $shaFile).Trim()
    Wait-Enter "git revert $($sha.Substring(0,7)) && git push"
    Invoke-Git pull -q --ff-only
    Invoke-Git revert --no-edit $sha
    Invoke-Git push -q origin main
    Remove-Item $shaFile
    Write-Host "Revertido. CHAOS_ERROR_RATE=$(Get-Chaos). El RESOLVED llega en ~5 min." -ForegroundColor Green
}

function Paso-Limpieza {
    Show-Titulo "LIMPIEZA - despues de la presentacion"
    Wait-Enter "kubectl -n tienda delete job k6-demo3; kubectl -n argocd get applications"
    Invoke-Master @'
kubectl -n tienda delete job k6-demo3 k6-hpa --ignore-not-found
kubectl -n argocd get applications --no-headers | awk '$2!="Synced" || $3!="Healthy"' | sed 's/^/NO OK: /'
echo "Applications revisadas"
'@
    Invoke-Git pull -q --ff-only
    Write-Host "CHAOS_ERROR_RATE en Git: $(Get-Chaos) (debe ser 0)" -ForegroundColor Green
}

$pasos = [ordered]@{ "0" = ${function:Paso-0}; "2a" = ${function:Paso-2a}; "2b" = ${function:Paso-2b}; "3" = ${function:Paso-3}; "limpieza" = ${function:Paso-Limpieza} }
$activo = $false
foreach ($k in $pasos.Keys) {
    if ($k -eq $Desde) { $activo = $true }
    if (-not $activo) { continue }
    try { & $pasos[$k] }
    catch {
        Write-Host "`nERROR en el paso ${k}: $_" -ForegroundColor Red
        Write-Host "Corrige y retoma con: .\demo-aldo.ps1 -Desde $k" -ForegroundColor Red
        exit 1
    }
}
Write-Host "`nFin de las demos de Aldo." -ForegroundColor Green
