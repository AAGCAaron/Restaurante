# Reanuda el clúster después de "Guardar estado" en VirtualBox (ver
# 08-checklist-dia-de-la-demo.md). Uso, en PowerShell normal (no admin):
#
#   powershell -ExecutionPolicy Bypass -File .\reanudar-cluster.ps1
#
# 1. Reanuda las 3 VMs: vuelven en segundos a donde estaban, sin arrancar Linux.
# 2. Corrige el reloj de cada nodo: estuvo congelado mientras la VM estaba
#    guardada; con la hora atrasada fallan TLS, métricas y alertas.
# 3. Corre la verificación del checklist.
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

Write-Host "== Reanudando las VMs"
foreach ($vm in "Rocky-Linux-DevOps", "Rocky-Linux-DevOps-worker", "Rocky-Linux-DevOps-worker2") {
    & $vb startvm $vm --type headless
}

Write-Host "== Esperando al master por SSH"
for ($i = 0; $i -lt 30; $i++) {
    ssh -o BatchMode=yes -o ConnectTimeout=5 $master "true" 2>$null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 5
}

Write-Host "== Corrigiendo el reloj de los 3 nodos"
$reloj = @'
chronyc -a makestep >/dev/null
for n in k8s-worker1 k8s-worker2; do
  p=$(kubectl -n default debug node/$n --image=alpine/git:v2.45.2 --profile=sysadmin -- chroot /host chronyc -a makestep 2>&1 | grep -o 'node-debugger-[a-z0-9-]*' | head -1)
  for i in $(seq 1 24); do
    ph=$(kubectl -n default get pod $p -o jsonpath='{.status.phase}' 2>/dev/null)
    case "$ph" in Succeeded|Failed) break;; esac
    sleep 5
  done
  echo "  $n: $(kubectl -n default logs $p 2>/dev/null | tail -1)"
  kubectl -n default delete pod $p --wait=false >/dev/null 2>&1
done
echo "  hora del master: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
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
