# Lu par Hune sur ton serveur : des mesures toutes les 5 secondes, rien n'est modifié.
# C'est la seule chose que la clé de Hune a le droit de lancer (voir link.go).
export LC_ALL=C
PATH=$PATH:/usr/sbin:/sbin
main() {
  # « Retirer ce serveur » dans Hune : la clé s'efface elle-même, et ne peut rien effacer d'autre.
  if [ "$SSH_ORIGINAL_COMMAND" = forget ]; then
    f=$HOME/.ssh/authorized_keys
    t=$(mktemp) || exit 1
    grep -v ' __ID__$' "$f" > "$t"
    # 1 : plus aucune ligne, c'était la seule clé. Au-delà : lecture ratée, on ne touche à rien.
    [ $? -le 1 ] && cat "$t" > "$f" && echo @forgotten
    rm -f "$t"
    exit 0
  fi
  [ -r /proc/stat ] && [ -r /proc/meminfo ] || { echo @unsupported; exit 0; }
  n=0
  while :; do
    echo @cpu; grep '^cpu' /proc/stat
    echo @mem; grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo
    echo @up; cat /proc/uptime
    echo @net; cat /proc/net/dev
    echo @io; cat /proc/diskstats
    echo @procs; set -- /proc/[0-9]*; echo $#
    echo @temp
    for z in /sys/class/thermal/thermal_zone*; do
      [ -r "$z/temp" ] && echo "$(cat "$z/type") $(cat "$z/temp" 2>/dev/null)"
    done
    if [ $((n % 12)) -eq 0 ]; then # une fois par minute : ce qui bouge peu
      echo @name; uname -n
      echo @os; cat /etc/os-release 2>/dev/null
      echo @df; timeout 5 df -PkTl 2>/dev/null
      echo @failed; timeout 5 systemctl --failed --no-legend --plain 2>/dev/null
      echo @reboot; [ -e /run/reboot-required ] && echo yes
    fi
    echo @end
    n=$((n + 1))
    # Le processeur se lit par différence : le deuxième relevé arrive vite, pour répondre tout de suite.
    if [ "$n" -eq 1 ]; then sleep 1; else sleep 5; fi
  done
}
main </dev/null 2>/dev/null
