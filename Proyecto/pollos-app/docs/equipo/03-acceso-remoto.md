# Acceso remoto (desde la facultad o desde casa de otro)

Las VMs viven en una red host-only de VirtualBox (`192.168.56.0/24`), que
solo existe dentro de la PC que las corre. Para alcanzarlas desde fuera, el
master tiene **Tailscale** como *subnet router*: anuncia esa red al resto de
la tailnet.

Con Tailscale conectado, todo funciona igual que en la PC de las VMs:

- las URLs `*.pollos.192.168.56.101.nip.io`;
- `ssh root@192.168.56.102`.

No hay que abrir puertos en el router de la casa.

## Estado actual

- Tailscale está instalado en `k8s-master`, anuncia la ruta
  `192.168.56.0/24` (ya aprobada) y tiene desactivada la expiración de la
  llave.
- Ya se probó desde un celular con datos móviles: la tienda cargó.

## Conectarse (cada integrante, una sola vez)

1. **Que te inviten a la tailnet.** El dueño de la cuenta va a
   https://login.tailscale.com/admin/users → **Invite users**.
   - Invitar como *usuario* es lo que da acceso a la ruta `192.168.56.0/24`.
   - Compartir solo la máquina (*Share*) no comparte las rutas de subred.
   - Revisa el límite de usuarios de su plan.
2. **Instala Tailscale:** https://tailscale.com/download. Inicia sesión con la
   cuenta invitada.
   - En Windows y macOS las rutas de subred se aceptan solas. Revisa que esté
     activo *Use Tailscale subnets*.
   - En Linux hay que conectarse con: `sudo tailscale up --accept-routes`
3. **Prueba:** abre http://pollos.192.168.56.101.nip.io

## SSH al clúster

`kubectl` está en el master. El acceso es como `root`, con llave SSH.

1. **Genera tu llave**, si no tienes una. En PowerShell, Git Bash o Linux:
   ```bash
   ssh-keygen -t ed25519 -C "<tu-nombre>"
   ```
2. **Pasa tu llave pública** (`~/.ssh/id_ed25519.pub`, **nunca** la privada)
   al dueño de las VMs. Él la agrega al master:
   ```bash
   # en el master
   echo '<contenido de tu .pub>' >> /root/.ssh/authorized_keys
   ```
   Si también necesitas los workers, se repite en `192.168.56.101` y
   `192.168.56.103`.
3. **Conéctate:**
   ```bash
   ssh root@192.168.56.102
   kubectl get nodes
   ```

Si te pide la llave de host (*Are you sure you want to continue connecting*),
escribe `yes`. Si después de reinstalar las VMs da *Host key verification
failed*, borra la entrada vieja con
`ssh-keygen -R 192.168.56.102`.

### `kubectl` desde tu laptop (opcional)

Si prefieres no entrar por SSH, copia el kubeconfig del master. **No lo subas
a Git ni lo mandes por chat**: da acceso de administrador al clúster.

```bash
scp root@192.168.56.102:/etc/kubernetes/admin.conf ~/.kube/config-pollos
kubectl --kubeconfig ~/.kube/config-pollos get nodes
```

## Plan B: escritorio remoto

Si Tailscale falla, se controla la PC de las VMs con **Chrome Remote Desktop**
(o AnyDesk/RustDesk) y se opera desde su pantalla. Es más lento, pero no
depende de rutas ni de llaves SSH.

## Para que la PC de las VMs aguante sola

- **Energía:** "Suspender" en *Nunca*. Que se apague la pantalla está bien.
- **Windows Update:** en pausa hasta después de la entrega, para que no se
  reinicie solo.
- **Las 3 VMs encendidas:** si se cierra la sesión de Windows o se reinicia,
  se apagan. Para volver a prenderlas, ve
  [04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md#arranque).
- **Red:** nada de descargas pesadas en esa casa durante la demo. Los builds,
  smee.io y Telegram usan su internet.
- **Una sola copia del clúster encendida a la vez:** si alguien importa las
  VMs en otra PC, ver
  [04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md#importante-una-sola-copia-encendida).
- **Plan C:** un video grabado de las 3 demos, por si se va la luz.
