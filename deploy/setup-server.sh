#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server for InfraScan. Run as root:
#
#   curl -fsSL https://raw.githubusercontent.com/dianellasy/InfraScan/deploy/vercel/deploy/setup-server.sh -o setup-server.sh
#   less setup-server.sh        # read it first
#   sudo bash setup-server.sh
#
# Installs Docker, turns on the firewall (SSH, HTTP, HTTPS only), adds 2 GB of
# swap, enables automatic security updates and fail2ban for SSH, switches SSH
# to keys only (once a key is installed), clones the repository to
# /opt/infrascan and schedules the nightly database backup.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/dianellasy/InfraScan.git}"
BRANCH="${BRANCH:-deploy/vercel}"
APP_DIR=/opt/infrascan

if [[ $EUID -ne 0 ]]; then
  echo "Run as root (sudo bash setup-server.sh)." >&2
  exit 1
fi

echo "==> System updates"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl git ufw fail2ban unattended-upgrades

echo "==> Docker (official apt repository)"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "==> Swap (2 GB), so image builds and video jobs never run out of memory"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -w vm.swappiness=10 >/dev/null
echo 'vm.swappiness=10' > /etc/sysctl.d/99-infrascan.conf

echo "==> Firewall: SSH, HTTP, HTTPS"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> Automatic security updates and SSH brute-force protection"
dpkg-reconfigure -f noninteractive unattended-upgrades
systemctl enable --now fail2ban

echo "==> SSH: keys only"
# Only once a key is installed, so this can never lock you out.
if [[ -s /root/.ssh/authorized_keys ]]; then
  # 00- so it is read before the image's 50-cloud-init.conf: sshd keeps the first value.
  cat > /etc/ssh/sshd_config.d/00-infrascan.conf <<'SSHD'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
SSHD
  sshd -t && systemctl reload ssh
else
  echo "No SSH key in /root/.ssh/authorized_keys: leaving password login on." >&2
fi

echo "==> Application directory"
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi
mkdir -p "$APP_DIR/backups"
chmod 700 "$APP_DIR/backups"

echo "==> Nightly database backup at 03:30 (server time)"
cat > /etc/cron.d/infrascan-backup <<CRON
30 3 * * * root $APP_DIR/deploy/backup.sh >> /var/log/infrascan-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/infrascan-backup

cat <<DONE

Server ready. Next:
  1. cp $APP_DIR/deploy/env.production.example $APP_DIR/.env
     chmod 600 $APP_DIR/.env && nano $APP_DIR/.env      (fill in every value)
  2. cd $APP_DIR && docker compose -f compose.prod.yaml up -d --build
  3. docker compose -f compose.prod.yaml exec api python scripts/manage_users.py create you@example.com --role developer
DONE
