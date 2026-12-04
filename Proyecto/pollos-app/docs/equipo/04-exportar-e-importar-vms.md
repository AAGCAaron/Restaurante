# Exportar e importar las VMs

Sirve para llevar el clúster completo a otra PC: se importa un `.ova` y se
arranca, sin reinstalar nada. Las IPs, los certificados, los datos de
PostgreSQL (NFS en el master), las imágenes ya descargadas y Tailscale viajan
dentro de los discos.

## Antes de empezar

| Requisito | Detalle |
|---|---|
| VirtualBox | 7.x en la PC destino. El original es 7.2.22; conviene la misma versión o una más nueva |
| RAM de la PC destino | **16 GB**. Las VMs piden 3 + 5 + 5 = 13 GB |
| CPU | 8 hilos o más. Las VMs usan 2 + 3 + 3 vCPU |
| Disco libre | **~70 GB**. Los discos de las VMs ocupan hoy ~64 GB (14 + 22 + 28 GB); el `.ova` comprimido es menor, y al importarlo se vuelve a expandir |
| Internet | Hace falta para los builds, los webhooks (smee.io), Telegram y Tailscale. Sin internet la tienda sigue funcionando, porque las imágenes ya están en los nodos |
| Certificados de Kubernetes | Vencen el **6 de noviembre de 2027**. No hay que hacer nada antes de la entrega |

## Importante: una sola copia encendida

**Nunca prendas el clúster original y una copia al mismo tiempo.** Las dos
copias:

- reciben los mismos webhooks de smee.io, así que cada push dispara **dos
  builds**, y los dos hacen push a `pollos-gitops`;
- mandan las mismas alertas a Telegram, duplicadas;
- usan la misma identidad de Tailscale en el master, y se pelean la ruta
  `192.168.56.0/24`.

Primero apaga una, luego prende la otra.

## Exportar (en la PC original)

1. **Apaga las VMs en orden:** primero los workers, al final el master.
   ```bash
   ssh root@192.168.56.101 poweroff
   ssh root@192.168.56.103 poweroff
   ssh root@192.168.56.102 poweroff
   ```
   Espera a que VirtualBox las muestre como *Apagada*. Si alguna se queda en
   "Powering off" más de 2 minutos:
   `VBoxManage controlvm <VM> poweroff`.
2. **Exporta las 3 en un solo `.ova`** (PowerShell; tarda varios minutos):
   ```powershell
   & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" export `
     Rocky-Linux-DevOps Rocky-Linux-DevOps-worker Rocky-Linux-DevOps-worker2 `
     -o "<carpeta-destino>\pollos-cluster.ova" --ovf20 --options manifest
   ```
   - `manifest` agrega los SHA256 de los discos, para detectar una copia
     corrupta.
   - Con la interfaz gráfica es lo mismo: *Archivo → Exportar servicio
     virtualizado*, seleccionar las 3, formato OVF 2.0 e incluir todas las
     direcciones MAC.
3. **Saca la huella del archivo** para comprobar la copia del otro lado:
   ```powershell
   Get-FileHash "<carpeta-destino>\pollos-cluster.ova" -Algorithm SHA256
   ```
4. Pásalo en un disco externo (formato exFAT o NTFS; FAT32 no acepta
   archivos de más de 4 GB) o en una nube.
5. **Vuelve a prender el original** si se va a seguir usando
   ([Arranque](#arranque)).

## Importar (en la PC destino)

1. **Comprueba el hash del `.ova`.** Debe ser igual al del paso 3:
   ```powershell
   Get-FileHash "<ruta>\pollos-cluster.ova" -Algorithm SHA256
   ```
2. **Crea la red host-only, si no existe:** *Archivo → Herramientas →
   Administrador de red → Redes solo-anfitrión*.
   - IPv4: `192.168.56.1`, máscara `255.255.255.0`.
   - **Servidor DHCP desactivado.**
   - Debe ser justo esa red: las VMs tienen IP fija dentro de ella, el
     certificado del API server es para `192.168.56.102` y `nip.io` apunta a
     `192.168.56.101`.
3. **Importa conservando las MAC:**
   ```powershell
   & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" import "<ruta>\pollos-cluster.ova" --options keepallmacs
   ```
   En la interfaz gráfica: *Archivo → Importar servicio virtualizado → Política
   de direcciones MAC: "Incluir todas las direcciones MAC"*.
4. **Revisa la red de cada VM** (Configuración → Red):
   - Adaptador 1: **NAT**.
   - Adaptador 2: **Adaptador solo-anfitrión**, la red del paso 2. Si en esta
     PC el adaptador se llama distinto, selecciónalo aquí.
5. **Si la PC destino usa Hyper-V o WSL2**, VirtualBox corre mucho más lento.
   Si hay problemas de rendimiento, desactívalos.

## Arranque

Primero el master; cuando ya responda, los workers.

```powershell
$vbox = "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe"
& $vbox startvm Rocky-Linux-DevOps --type headless
# esperar ~1 min
& $vbox startvm Rocky-Linux-DevOps-worker --type headless
& $vbox startvm Rocky-Linux-DevOps-worker2 --type headless
```

`--type headless` las arranca sin ventana. Para ver la consola, usa
`--type gui`.

## Verificar que todo volvió

Desde el master (`ssh root@192.168.56.102`). Todo arranca solo: kubelet,
containerd, el servidor NFS y Tailscale están habilitados en systemd.

```bash
# 1. Los 3 nodos Ready (1–3 min)
kubectl get nodes

# 2. Nada atorado (5–10 min hasta que todo esté Running)
kubectl get pods -A | grep -vE 'Running|Completed'

# 3. Argo CD: todas las Applications Synced / Healthy
kubectl -n argocd get applications

# 4. La tienda responde
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: pollos.192.168.56.101.nip.io' http://192.168.56.101/api/health

# 5. Los datos siguen ahí
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc 'select count(*) from medusa."order"'
```

Después, en el navegador de la PC destino: http://pollos.192.168.56.101.nip.io

### Si algo no levanta

| Síntoma | Causa probable | Arreglo |
|---|---|---|
| `ssh` no responde a `192.168.56.x` | La red host-only no es `192.168.56.1/24`, o el adaptador 2 no está conectado | Paso 2 y paso 4 de "Importar" |
| Nodos `NotReady` | Los workers arrancaron antes que el master, o falta tiempo | Esperar 2–3 min; si siguen así, `systemctl restart kubelet` en ese nodo |
| Pods de postgres o monitoreo en `Pending` o `ContainerCreating` con error de volumen | El NFS del master no estaba arriba | En el master: `systemctl status nfs-server`; luego borrar el pod atorado, y su controlador lo recrea |
| `ImagePullBackOff` | La VM no tiene internet (adaptador 1 NAT) y el pod cayó en un nodo sin la imagen | Revisar el NAT o la red de la PC |
| Tailscale no aparece en la consola | La copia original sigue encendida, o no hay internet | Apagar la otra copia. En el master: `tailscale status` |
| Hora incorrecta en las VMs (fallan TLS o las alertas) | El reloj se quedó en la fecha de la exportación | `chronyc makestep` en cada nodo (chronyd está habilitado) |
