# Thomas's install notes

From Teams, TeamDLS 2026 Efterår, 2026-11-04. These are the course's original steps. This repo's setup is in [softwareToInstall.md](softwareToInstall.md) and [setupguide.md](setupguide.md).

1. In Docker Desktop, enable Kubernetes (Kubeadm). If it does not work, update WSL with `wsl -v` and `wsl --update`.
2. Install kubectl and Lens (free version): https://lenshq.io/
3. Generate a `/kubernetes` folder from the docker-compose file, with a subfolder per service holding `deployment.yaml` and `service.yaml`. Databases also get a PersistentVolume. A KEDA ScaledObject comes later, and needs KEDA installed in the cluster. Prompt example: "i have this docker compose, i need kubernetes manifests for local kubernetes deployment".
4. A Service you reach from localhost needs type NodePort. The rest are ClusterIP, reached through the gateway or `kubectl port-forward`.
5. Kubernetes pulls images from a registry such as Docker Hub. Build and push them by hand (`docker build -t pesekt1/bank ./bank`, `docker push pesekt1/bank`), or better, have CI push them with the tag `latest`.
6. Deploy from the repo root with `kubectl apply -R -f kubernetes`. In this repo, use `kubectl apply -k kubernetes` instead.
