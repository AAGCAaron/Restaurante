# Checklist del día de la demo

Para la laptop que corre el clúster (copia oficial desde el 2026-12-04).
El guion de lo que dice cada uno está en `PITCH.md` del repo de la presentación;
los comandos de cada demo, en [06-como-correr-las-demos.md](06-como-correr-las-demos.md).

Todos los comandos de PowerShell son para la laptop; los de `bash` se corren
en el master: `ssh root@192.168.56.102`.

---

## Opción rápida: llevar el clúster "guardado" (recomendada)

En vez de apagar y arrancar, VirtualBox **guarda el estado** de las 3 VMs
(congela su memoria en disco) y al llegar se **reanudan en segundos** donde se
quedaron, sin arrancar Linux ni levantar pods. Probado el 2026-12-04: guardar
tarda ~30 s y reanudar + verificar ~1 min.

**En casa, con el clúster sano:**

```powershell
& "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps-worker2 savestate
```
```powershell
& "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps-worker savestate
```
```powershell
& "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps savestate
```

Las 3 deben quedar como *Guardada* en VirtualBox. Ya se puede cerrar la laptop.

**En la universidad** (cargador conectado, modo Máximo rendimiento, internet):

```powershell
powershell -ExecutionPolicy Bypass -File .\Proyecto\pollos-app\docs\equipo\reanudar-cluster.ps1
```

El script [`reanudar-cluster.ps1`](reanudar-cluster.ps1) reanuda las 3 VMs,
**corrige el reloj** de cada nodo (estuvo congelado: sin esto fallan TLS,
métricas y alertas), espera a nodos, pods y Argo CD, y corre la verificación.
Todo debe salir en verde; si no, ver "Si algo sale mal" más abajo.

> **No** llevar la laptop con las VMs prendidas: con batería Windows las frena
> hasta 8 veces (los pods empiezan a reiniciarse), y con la tapa cerrada se
> suspende igual.

---

## La noche anterior (si se apaga en lugar de guardar)

- [ ] **Apagar en orden** (nunca forzar el apagado: daña la red de los pods):
  ```powershell
  & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps-worker2 acpipowerbutton
  ```
  ```powershell
  & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps-worker acpipowerbutton
  ```
  Esperar a que los dos digan *Apagada* en VirtualBox, y después el master:
  ```powershell
  & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm Rocky-Linux-DevOps acpipowerbutton
  ```
- [ ] Laptop **cargando** toda la noche.
- [ ] Video de respaldo copiado en la laptop **y** en una USB o en la nube.

---

## T − 45 min · Encender

1. **Cargador conectado.** Sin él, Windows frena las VMs hasta 8 veces.
2. **Modo de energía:** Configuración → Sistema → Energía y batería →
   **Máximo rendimiento**. En Lenovo Vantage: **Rendimiento**.
3. Cerrar programas pesados (juegos, muchas pestañas): las VMs piden 13 GB.
4. **Encender primero el master** y, un minuto después, los workers:
   ```powershell
   & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" startvm Rocky-Linux-DevOps --type headless
   ```
   ```powershell
   & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" startvm Rocky-Linux-DevOps-worker --type headless
   ```
   ```powershell
   & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" startvm Rocky-Linux-DevOps-worker2 --type headless
   ```
5. Esperar **5 a 10 minutos** a que levanten todos los pods.

> **Ya quedaron configurados en esta laptop** (no hay que repetirlos): Hyper-V
> apagado, VBS y la seguridad mejorada de Windows Hello desactivadas, y
> `powercfg /powerthrottling disable` para VirtualBox. Si alguien los revierte,
> las VMs vuelven a ir lentas: ver [verificacion-2026-12-04.md](../evidencias/verificacion-2026-12-04.md).

---

## T − 30 min · Verificar (todo debe salir en verde)

En el master:

```bash
ssh root@192.168.56.102
```

```bash
echo "== Nodos (3 Ready)"; kubectl get nodes
echo "== Argo CD (24 Synced/Healthy)"; kubectl -n argocd get applications --no-headers | awk '{print $2"/"$3}' | sort | uniq -c
echo "== Pods no listos (debe quedar vacío)"; kubectl get pods -A --no-headers | grep -vE 'Running|Completed'
echo "== PVC (todos Bound)"; kubectl get pvc -A --no-headers | awk '{print $1, $2, $3}'
echo "== Tienda"; curl -s -H 'Host: pollos.192.168.56.101.nip.io' http://192.168.56.101/api/health; echo
echo "== Pedidos guardados"; kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"'
echo "== CHAOS_ERROR_RATE (debe ser 0)"; kubectl -n tienda get cm -l app.kubernetes.io/part-of=pollos-hermanos -o jsonpath='{range .items[*]}{.data.CHAOS_ERROR_RATE}{end}'; echo
echo "== Alertas activas del equipo (debe quedar vacío; Watchdog no cuenta)"; A=$(kubectl -n monitoring get svc kube-prometheus-stack-alertmanager -o jsonpath='{.spec.clusterIP}'); curl -s "http://$A:9093/api/v2/alerts?active=true&filter=equipo=\"pollos\"" | grep -o '"alertname":"[A-Za-z0-9]*"' | sort | uniq -c
echo "== Disco de cada nodo (debajo de 80 %)"; P=$(kubectl -n monitoring get svc kube-prometheus-stack-prometheus -o jsonpath='{.spec.clusterIP}'); curl -s -G "http://$P:9090/api/v1/query" --data-urlencode 'query=round(100*max by (instance)(1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes))' | grep -o '"instance":"[^"]*"},"value":\[[^,]*,"[0-9]*"' | sed 's/"instance":"\([^"]*\)".*,"\([0-9]*\)"/  \1 \2 %/'
echo "== Tailscale (debe estar detenido)"; tailscale status 2>&1 | head -1
```

### Si algo sale mal

| Síntoma | Arreglo |
|---|---|
| Tras reanudar, un nodo no responde ni a ping; en su consola sale `Detected Tx Unit Hang` | La tarjeta de red virtual se colgó al restaurar el estado. El script ya la destraba; a mano: `VBoxManage controlvm <vm> setlinkstate2 off` y luego `on` |
| La hora de un nodo sigue atrasada después del script (`chronyc tracking` dice "seconds slow") | Volver a correr `reanudar-cluster.ps1`: espera a NTP y ajusta. Requiere internet |
| Un nodo `NotReady` tras 5 min | En la ventana de esa VM: `systemctl restart kubelet` |
| Pods en `CrashLoopBackOff` o `Unknown` tras 10 min | Borrar el pod atorado (su controlador lo recrea): `kubectl -n <ns> delete pod <pod>` |
| Servicios lentos, DNS que tarda segundos | Red de pods dañada por un apagado forzado: `kubectl -n kube-flannel delete pod -l app=flannel` y `kubectl -n kube-system delete pod -l k8s-app=kube-dns` |
| Una Application en `OutOfSync` | En Argo CD: **Refresh** → **Sync** (no `kubectl apply`) |
| `DiscoArriba80` activa | Ver "Limpieza de disco" al final |
| La tienda no abre en el navegador | Probar en Chrome; si un antivirus bloquea `nip.io` (`ERR_BLOCKED_BY_CLIENT`), permitir el sitio |

---

## T − 15 min · Abrir pestañas y accesos

| Pestaña | URL |
|---|---|
| Tienda | http://pollos.192.168.56.101.nip.io |
| Admin de Medusa | http://admin.pollos.192.168.56.101.nip.io/app |
| Argo CD | http://argocd.pollos.192.168.56.101.nip.io |
| Tekton Dashboard | http://tekton.pollos.192.168.56.101.nip.io |
| Grafana · dashboard **Aplicación** | http://grafana.pollos.192.168.56.101.nip.io |
| Grafana · **Explore → Loki** | `{service="svc-cocina", level="error"}` |
| Presentación | `index.html` en pantalla completa (**F**) |
| Telegram | Grupo del equipo, con el volumen **alto** |
| Terminal | `ssh root@192.168.56.102` |

Contraseñas (no están en Git; se leen del clúster y se teclean, nunca se pegan en chats):

```bash
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-user}' | base64 -d; echo
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

- [ ] Sesión iniciada en Argo CD, Grafana y el Admin de Medusa.
- [ ] Video de respaldo abierto en otra ventana.

---

## T − 5 min · Arrancar lo que tarda (antes de decir la primera palabra)

Demo 3 (la alerta tarda ~6 min) y Demo 1 (el build tarda ~10 min) **se arrancan
ahora**, como dice el guion.

1. **Tráfico de la Demo 3** (en el master):
   ```bash
   kubectl -n tienda create job k6-demo3 --from=cronjob/k6-seguimiento
   ```
2. **Falla de la Demo 3:** en `pollos-gitops`, `tienda/svc-cocina/kustomization.yaml`,
   cambiar `CHAOS_ERROR_RATE=0` por `CHAOS_ERROR_RATE=0.3`, commit y push a `main`.
   Anotar el SHA del commit para el revert.
3. **Demo 1:** fusionar el PR con el cambio visible del frontend (banner o versión).
   En Tekton Dashboard aparece el PipelineRun `frontend-xxxxx`.

---

## Durante la presentación

| Demo | Tiempo medido | Recordatorio |
|---|---|---|
| 1 · Commit → producción | ~10.5 min | Se arrancó al inicio; al final se muestra el PipelineRun y el cambio en la tienda |
| 2a · Persistencia | ~7 s | `kubectl -n tienda delete pod postgres-0` y mostrar el conteo de pedidos |
| 2b · Self-heal | ~5 s | `kubectl -n tienda scale deploy/svc-lealtad --replicas=5` |
| 3 · Observabilidad | FIRING ~6.5 min, RESOLVED ~6 min | Grafana → Loki → clic en `trace_id` → Tempo (traza de `/pedido/:id`) → Telegram → `git revert` |
| HPA (extra) | 2 → 5 réplicas | **Al final o con la evidencia**: nunca antes de la Demo 3 |

**Nunca** `kubectl scale --replicas=0` ni `kubectl apply`: Argo CD lo revierte,
y todo cambio entra por Git.

---

## Al terminar

- [ ] Confirmar que `CHAOS_ERROR_RATE` quedó en `0` (revert hecho).
- [ ] Borrar los Jobs de prueba: `kubectl -n tienda delete job k6-demo3 k6-hpa --ignore-not-found`
- [ ] Apagar en orden (workers primero, master al final).

---

## Limpieza de disco (solo si salta `DiscoArriba80`)

Cada build deja imágenes nuevas en los workers. Para borrar las que no usa
ningún pod (las que están corriendo no se tocan):

```bash
kubectl -n default debug node/k8s-worker1 --image=alpine/git:v2.45.2 --profile=sysadmin -- chroot /host crictl rmi --prune
```

Repetir con `k8s-worker2`. Y para los PipelineRuns viejos, conservar el último
exitoso de cada servicio y borrar el resto con
`kubectl -n tekton-pipelines delete pipelinerun <nombre>`.
