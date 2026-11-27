# Software to install (Windows)

Versions: WSL 2.1.5+, Docker Desktop 4.80+, Docker Compose 2.20+, kubectl 1.36.1. Check with `wsl -v`, `docker version`, `docker compose version`, `where.exe kubectl` and `kubectl version --client`.

## 1. Turn on Kubernetes

In Docker Desktop, open Kubernetes in the sidebar, then **Create cluster**, **Kubeadm**, **Create**. Wait until the indicator in the footer is green. The first start downloads images and takes a few minutes.

```powershell
kubectl config current-context
kubectl get nodes
```

Expected: context `docker-desktop`, node `docker-desktop` Ready, v1.36.1. If it never turns green, run `wsl --update` and restart Docker Desktop.

## 2. Make kubectl v1.36.1 the one that runs

`where.exe kubectl` shows which kubectl runs first.

- `C:\ProgramData\chocolatey\bin\kubectl.exe` with an older version: in an Administrator PowerShell, run `choco upgrade kubernetes-cli --version=1.36.1 -y` (`choco install` if the package is missing).
- `%LOCALAPPDATA%\kubectl` and no Chocolatey: put Docker Desktop's kubectl first on your user Path, then open a new PowerShell.

  ```powershell
  $dockerBin = 'C:\Program Files\Docker\Docker\resources\bin'; $old = "$env:LOCALAPPDATA\kubectl"; $parts = @([Environment]::GetEnvironmentVariable('Path','User') -split ';' | Where-Object { $_.Trim() -and ($_.TrimEnd('\') -ine $old.TrimEnd('\')) -and ($_.TrimEnd('\') -ine $dockerBin.TrimEnd('\')) }); [Environment]::SetEnvironmentVariable('Path', ((@($dockerBin) + $parts) -join ';'), 'User')
  ```

  A Chocolatey install still comes before the user Path. Use the choco command then.

`kubectl version --client` must now print v1.36.1.

## 3. Lens

Install the free app from https://lenshq.io/. In its first-run wizard, add no cloud environments, and under local kubeconfigs click **Watch files** on `C:\Users\<you>\.kube\config`. Pick any AI tool or none, leave both AI access toggles off, and skip Git ops. The bottom bar should say `docker-desktop (v1.36.1)`.

Next: [setupguide.md](setupguide.md).
