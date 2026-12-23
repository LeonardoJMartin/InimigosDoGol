#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID == 0 ]]
if [[ $# != 0 ]]; then
    [[ $# == 1 && "$1" =~ ^/tmp/idg-publicacao\.[A-Za-z0-9]+$ ]]
    install -m 0755 "$1/idg-web-firewall.sh" /usr/local/sbin/idg-web-firewall
    install -m 0644 "$1/idg-web-firewall.service" /etc/systemd/system/idg-web-firewall.service
    systemctl daemon-reload
    systemctl restart idg-web-firewall.service
    systemctl enable idg-web-firewall.service
    exit
fi

command -v iptables >/dev/null
for port in 80 443; do
    if iptables -w -C INPUT -p tcp -m tcp --dport "$port" -m comment --comment "idg-web-$port" -j ACCEPT 2>/dev/null; then
        continue
    fi
    pos=$(iptables -w -S INPUT | awk '/^-A INPUT /{n++; if($0=="-A INPUT -j REJECT --reject-with icmp-host-prohibited"){print n;exit}}')
    [[ "$pos" =~ ^[1-9][0-9]*$ ]] || { echo 'Regra de rejeicao prevista na OCI nao encontrada.' >&2; exit 1; }
    iptables -w -I INPUT "$pos" -p tcp -m tcp --dport "$port" -m comment --comment "idg-web-$port" -j ACCEPT
done
