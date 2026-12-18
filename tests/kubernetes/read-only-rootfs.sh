#!/bin/sh
# Check on a local Kubernetes cluster (Docker Desktop) that PostgreSQL, RabbitMQ and the
# KEDA user job run with a read-only root filesystem. Installs cluster-bootstrap (preprod
# values: namespace, Pod Security, default-deny) and securehub-data with PostgreSQL enabled.
# Usage: tests/kubernetes/read-only-rootfs.sh <repo-checkout> | tee read-only-rootfs-k8s-test.log
set -eu
CTX=docker-desktop
NS=securehub
REPO=$1          # repository checkout to install the charts from
k() { kubectl --context "$CTX" "$@"; }
h() { helm --kube-context "$CTX" "$@"; }
log() { echo "== $*"; }

CH=$REPO/infrastructure/kubernetes/charts
ENV=$REPO/infrastructure/kubernetes/environments/preprod

log "cluster"
k get nodes -o wide

log "install cluster-bootstrap with preprod values (namespace, Pod Security '$(grep podSecurity "$ENV/values-cluster-bootstrap.yaml" | awk '{print $2}')', default-deny)"
h upgrade --install cluster-bootstrap "$CH/cluster-bootstrap" -f "$ENV/values-cluster-bootstrap.yaml" --wait --timeout 3m
k get ns "$NS" --show-labels

log "secrets the data chart expects"
k -n "$NS" create secret generic securehub-app \
  --from-literal=POSTGRES_PASSWORD=local-test-pg --from-literal=RABBITMQ_PASSWORD=local-test-rmq \
  --from-literal=RABBITMQ_SAST_PASSWORD=local-test-sast --from-literal=RABBITMQ_DAST_PASSWORD=local-test-dast \
  --dry-run=client -o yaml | k apply -f -
k -n "$NS" create secret generic keda-rabbitmq --from-literal=password=local-test-keda \
  --dry-run=client -o yaml | k apply -f -

log "install securehub-data: preprod values, but PostgreSQL enabled and the cluster default storage class"
h upgrade --install securehub-data "$CH/securehub-data" -n "$NS" \
  -f "$ENV/values-securehub-data.yaml" --set postgres.enabled=true --set storageClass="" \
  --wait --timeout 6m
k -n "$NS" get pods -o wide

log "securityContext of each container"
for p in postgres-0 rabbitmq-0; do
  echo "$p: $(k -n "$NS" get pod "$p" -o jsonpath='{.spec.containers[0].securityContext}')"
done

log "PostgreSQL: write and read a row"
k -n "$NS" exec postgres-0 -- psql -U securehub -d securehub -Atc \
  "create table if not exists ro_test(x int); insert into ro_test values (1); select count(*) from ro_test;"

log "RabbitMQ: authenticate, declare a durable queue"
k -n "$NS" exec rabbitmq-0 -- rabbitmqctl -q authenticate_user securehub local-test-rmq
k -n "$NS" exec rabbitmq-0 -- rabbitmqctl -q eval 'rabbit_amqqueue:declare(rabbit_misc:r(<<"/">>, queue, <<"ro-test">>), true, false, [], none, <<"test">>).' >/dev/null
k -n "$NS" exec rabbitmq-0 -- rabbitmqctl list_queues -q name durable

log "KEDA user job (post-install hook) created the monitoring user"
k -n "$NS" exec rabbitmq-0 -- rabbitmqctl list_users -q

log "a write to the root filesystem is refused"
k -n "$NS" exec postgres-0 -- sh -c 'touch /ro-check 2>&1 || true'
k -n "$NS" exec rabbitmq-0 -- sh -c 'touch /ro-check 2>&1 || true'

log "delete both pods; StatefulSets recreate them on the same volumes"
k -n "$NS" delete pod postgres-0 rabbitmq-0 --wait
k -n "$NS" wait --for=condition=Ready pod/postgres-0 pod/rabbitmq-0 --timeout 5m
# The chart's readiness probe (rabbitmq-diagnostics ping) passes before the
# RabbitMQ app has booted, so wait for the app itself before querying it.
for _ in $(seq 1 60); do k -n "$NS" exec rabbitmq-0 -- rabbitmq-diagnostics -q check_running >/dev/null 2>&1 && break; sleep 2; done
k -n "$NS" exec rabbitmq-0 -- rabbitmq-diagnostics -q check_running
k -n "$NS" exec postgres-0 -- psql -U securehub -d securehub -Atc "select count(*) from ro_test;"
k -n "$NS" exec rabbitmq-0 -- rabbitmqctl list_queues -q name durable

log "read-only errors in the logs"
k -n "$NS" logs postgres-0 | grep -ciE "read-only file system" || true
k -n "$NS" logs rabbitmq-0 | grep -ciE "read-only file system|erofs" || true
log "DONE"
