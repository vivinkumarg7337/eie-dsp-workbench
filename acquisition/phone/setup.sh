#!/usr/bin/env bash
# Run with the desktop's Wi-Fi IPv4 address.
set -eu
ip=${1:?Usage: setup.sh DESKTOP_WIFI_IPV4}
python3 -c 'import ipaddress,sys; ipaddress.IPv4Address(sys.argv[1])' "$ip"
dir=${EIE_PHONE_CONFIG:-"$HOME/.config/eie-dsp/phone"}
umask 077
mkdir -p "$dir"
cd "$dir"
if [ ! -e ca.key ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=EIE Phone Local CA" -keyout ca.key -out ca.crt -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign
fi
openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$ip" -keyout server.key -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 180 -out server.pem -extfile <(printf 'subjectAltName=IP:%s\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' "$ip")
printf '%s\n' "$ip" > host
echo "Install only $dir/ca.crt as a trusted CA on the phone. Keep the .key files private."
