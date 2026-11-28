# Preprod: one s-4vcpu-8gb node that autoscales to two while scanners run.
# The environment name comes from this folder; secrets come from GitHub.
region                    = "sgp1"
vpc_ip_range              = "10.40.0.0/20"
kubernetes_version_prefix = "1.37."
node_size                 = "s-4vcpu-8gb"
min_nodes                 = 1
max_nodes                 = 2
project_environment       = "Staging"
maintenance_day           = "sunday"
maintenance_start_time    = "18:00" # UTC, 02:00 in Singapore
