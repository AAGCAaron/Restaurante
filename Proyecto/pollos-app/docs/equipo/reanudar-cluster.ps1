# Reanuda el clúster después de "Guardar estado" en VirtualBox (ver
# 08-checklist-dia-de-la-demo.md). Uso, en PowerShell normal (no admin):
#
#   powershell -ExecutionPolicy Bypass -File .\reanudar-cluster.ps1
#
# 1. Reanuda las 3 VMs: vuelven en segundos a donde estaban, sin arrancar Linux.
# 2. Destraba la red host-only: al reanudar, la tarjeta e1000 de algún nodo
#    puede quedarse colgada ("Detected Tx Unit Hang" en la consola) y el nodo
#    no responde ni a ping. Apagar y prender el cable virtual la reinicia.
# 3. Corrige el reloj de cada nodo: estuvo congelado mientras la VM estaba
#    guardada; con la hora atrasada fallan TLS, métricas y alertas. Espera a
#    que chrony vuelva a hablar con NTP antes de ajustar: si no, el ajuste no
#    hace nada y el nodo se queda atrasado.
# 4. Corre la verificación del checklist.
#
# Se puede correr otra vez sin problema si algo no salió en verde.
#
# Requisitos: cargador conectado, modo Máximo rendimiento e internet (el reloj
# se sincroniza por NTP; también lo necesitan smee.io, Docker Hub y Telegram).

# Ejecuta un bloque de bash en el master. Va en base64 como argumento de ssh:
# por la tubería, PowerShell 5.1 le antepone un BOM y cambia los saltos de
# línea, y bash falla en la primera línea.
function Invoke-Master([string]$bash) {
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($bash -replace "`r", "")))
    ssh -o BatchMode=yes $master "echo $b64 | base64 -d | bash"
}

$vb = "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe"
$master = "root@192.168.56.102"

# VM de VirtualBox -> IP host-only del nodo.
$nodos = [ordered]@{
    "Rocky-Linux-DevOps"         = "192.168.56.102"
    "Rocky-Linux-DevOps-worker"  = "192.168.56.101"
    "Rocky-Linux-DevOps-worker2" = "192.168.56.103"
}

Write-Host "== Reanudando las VMs"
$corriendo = & $vb list runningvms
foreach ($vm in $nodos.Keys) {
    if ($corriendo -match "`"$vm`"") { Write-Host "  $vm ya estaba encendida" }
    else { & $vb startvm $vm --type headless }
}

Write-Host "== Revisando la red de cada nodo"
foreach ($vm in $nodos.Keys) {
    $ip = $nodos[$vm]
    $ok = $false
    for ($i = 0; $i -lt 3 -and -not $ok; $i++) {
        $ok = Test-Connection $ip -Count 2 -Quiet
        if (-not $ok) {
            # El adaptador 2 es la red host-only (enp0s8 dentro de la VM).
            & $vb controlvm $vm setlinkstate2 off
            Start-Sleep -Seconds 3
            & $vb controlvm $vm setlinkstate2 on
            Start-Sleep -Seconds 5
        }
    }
    if ($ok) { Write-Host "  $vm ($ip) responde" }
    else { Write-Host "  $vm ($ip) NO responde: ver 'Si algo sale mal' en el checklist" }
}

Write-Host "== Esperando al master por SSH"
for ($i = 0; $i -lt 30; $i++) {
    ssh -o BatchMode=yes -o ConnectTimeout=5 $master "true" 2>$null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 5
}

Write-Host "== Corrigiendo el reloj de los 3 nodos"
$reloj = @'
# Pide a chrony que consulte NTP de inmediato y ajusta hasta que el desfase
# baje de 1 s (hasta 2 min). Un solo makestep justo al reanudar no sirve:
# chrony todavía no tiene medición y el ajuste no hace nada.
AJUSTE=$(cat <<'EOF'
chronyc -a 'burst 4/4' >/dev/null 2>&1
for i in $(seq 1 24); do
  chronyc -a makestep >/dev/null 2>&1
  d=$(chronyc tracking | awk '/System time/ {print int($4)}')
  [ "${d:-1}" -eq 0 ] && break
  sleep 5
done
echo "$(date -u '+%Y-%m-%d %H:%M:%S UTC') (desfase: $(chronyc tracking | awk '/System time/ {print $4, $6}') de NTP)"
EOF
)
echo "  k8s-master: $(sh -c "$AJUSTE")"
for n in k8s-worker1 k8s-worker2; do
  p=$(kubectl -n default debug node/$n --image=alpine/git:v2.45.2 --profile=sysadmin -- chroot /host sh -c "$AJUSTE" 2>&1 | grep -o 'node-debugger-[a-z0-9-]*' | head -1)
  for i in $(seq 1 36); do
    ph=$(kubectl -n default get pod $p -o jsonpath='{.status.phase}' 2>/dev/null)
    case "$ph" in Succeeded|Failed) break;; esac
    sleep 5
  done
  echo "  $n: $(kubectl -n default logs $p 2>/dev/null | tail -1)"
  kubectl -n default delete pod $p --wait=false >/dev/null 2>&1
done
'@
Invoke-Master $reloj

Write-Host "== Esperando a nodos, pods y Argo CD (hasta 5 min)"
$espera = @'
# Justo al reanudar, algún nodo sale NotReady unos segundos mientras vuelve a reportarse.
kubectl wait --for=condition=Ready nodes --all --timeout=180s >/dev/null && echo "  nodos Ready"
for i in $(seq 1 18); do
  u=$(kubectl -n argocd get applications --no-headers | grep -vc "Synced *Healthy")
  [ "$u" -eq 0 ] && break
  sleep 10
done
echo "  Applications fuera de Synced/Healthy: $u"
for i in $(seq 1 30); do
  n=$(kubectl get pods -A -o custom-columns=P:.status.phase,R:.status.containerStatuses[*].ready --no-headers | grep -v Succeeded | grep -c false)
  [ "$n" -eq 0 ] && break
  sleep 10
done
echo "  pods no listos: $n"
'@
Invoke-Master $espera

Write-Host "== Verificación"
$verificar = @'
echo "-- Nodos"; kubectl get nodes --no-headers | awk '{print "  "$1, $2}'
echo "-- Argo CD"; kubectl -n argocd get applications --no-headers | awk '{print $2"/"$3}' | sort | uniq -c
echo "-- Tienda"; curl -s -H 'Host: pollos.192.168.56.101.nip.io' http://192.168.56.101/api/health; echo
echo "-- Pedidos guardados: $(kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"')"
echo "-- CHAOS_ERROR_RATE: $(kubectl -n tienda get cm -l app.kubernetes.io/part-of=pollos-hermanos -o jsonpath='{range .items[*]}{.data.CHAOS_ERROR_RATE}{end}') (debe ser 0)"
A=$(kubectl -n monitoring get svc kube-prometheus-stack-alertmanager -o jsonpath='{.spec.clusterIP}')
echo "-- Alertas activas del equipo (vacío = bien):"; curl -s "http://$A:9093/api/v2/alerts?active=true&filter=equipo=\"pollos\"" | grep -o '"alertname":"[A-Za-z0-9]*"' | sort | uniq -c
'@
Invoke-Master $verificar

Write-Host ""
Write-Host "Listo. Si algo no salió en verde, ver la tabla 'Si algo sale mal' del checklist."
