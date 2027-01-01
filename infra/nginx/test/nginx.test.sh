#!/bin/bash
# Installs the nine files of infra/nginx/ on this machine's Nginx, in front of a small stand-in for the site, and
# checks who gets in, the upload limits (renowntf/renown#1088) and the asset folders (#1087). It writes to /etc/nginx
# and /srv, so it runs as root on a throwaway machine only: Renown CI (ci.yml), never the web host.
set -u
[ "${THROWAWAY:-}" = 1 ] || { echo "This overwrites /etc/nginx. Set THROWAWAY=1 on a throwaway machine."; exit 2; }
W=$(cd "$(dirname "$0")/.." && pwd)
S=$(mktemp -d)
trap 'kill "${STUB:-0}" 2> /dev/null; nginx -s stop 2> /dev/null; rm -rf "$S"' EXIT
fail=0; pass=0
is() { # is <what> <expected> <got>
	if [ "$2" = "$3" ]; then pass=$((pass + 1)); echo "PASS $1"; else fail=$((fail + 1)); echo "FAIL $1: expected $2, got $3"; fi
}

# The site stand-in: answers every request with the size of the body it got.
cat > "$S/stub.py" <<'PY'
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def do_GET(self):
        n = len(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        out = f"app {n} {self.headers.get('X-Forwarded-Proto')}".encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)
    do_POST = do_GET
    def log_message(self, *a): pass
ThreadingHTTPServer(("127.0.0.1", 8080), H).serve_forever()
PY
python3 -I "$S/stub.py" & STUB=$!

rm -f /etc/nginx/sites-enabled/*
mkdir -p /etc/nginx/snippets /etc/nginx/ssl/renown
cp "$W"/conf.d/*.conf /etc/nginx/conf.d/
cp "$W"/snippets/*.conf /etc/nginx/snippets/
# On 127.0.0.1 only: GitHub's machines sometimes run a service of their own on port 443 of 127.0.0.2.
sed -E 's/listen (80|443)\b/listen 127.0.0.1:\1/' "$W/renown.conf" > /etc/nginx/sites-available/renown.tf
ln -s ../sites-available/renown.tf /etc/nginx/sites-enabled/renown.tf
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=renown.tf \
	-keyout /etc/nginx/ssl/renown/privkey.pem -out /etc/nginx/ssl/renown/fullchain.pem 2> /dev/null
mkdir -p /srv/hype-assets/tf/{models,skins,icons} /srv/renown-assets/tf/models/bots/gameplay_cosmetic
echo shared-model > /srv/hype-assets/tf/models/a.glb
echo bot-model > /srv/renown-assets/tf/models/bots/gameplay_cosmetic/b.glb
echo '{}' > /srv/hype-assets/tf/skins/c.json
echo shared-icon > /srv/hype-assets/tf/icons/d.png
echo private > /srv/hype-assets/tf/models/notes.txt
chmod -R a+rX /srv/hype-assets /srv/renown-assets

nginx -t || { echo "FAIL the files do not load"; exit 1; }
systemctl stop nginx apache2 2> /dev/null
nginx || { echo "FAIL nginx did not start"; ss -ltnp | grep -E ":(80|443) "; exit 1; }
for _ in $(seq 20); do curl -s -o /dev/null http://127.0.0.1:8080/ && break; sleep 0.5; done

# get <scheme> <host> <path> [curl options]: the status code; the body is in $S/out.
get() {
	local s=$1 h=$2 p=$3 port=80; shift 3
	[ "$s" = https ] && port=443
	curl -sk -m 30 -o "$S/out" -w '%{http_code}' --resolve "$h:$port:127.0.0.1" "$@" "$s://$h$p"
}
head -c 2000000 /dev/zero > "$S/2mb"
head -c $((13 * 1048576)) /dev/zero > "$S/13mb"
head -c 15000000 /dev/zero > "$S/15mb"

# Cloudflare speaks to either port and names the visitor's scheme.
for s in http https; do
	up() { local f=$1 p=$2; get $s api.renown.tf "$p" -H 'X-Forwarded-Proto: https' -H 'Expect:' --data-binary "@$S/$f"; }
	for p in /api/renown/reports /api/renown/tickets/abc/replies; do
		is "$s $p takes 2 MB" 200 "$(up 2mb $p)"
		is "$s $p takes all 13 MB the API allows" 200 "$(up 13mb $p)"
		is "$s $p: the whole body arrives" "app 13631488 https" "$(cat "$S/out")"
		is "$s $p refuses 15 MB" 413 "$(up 15mb $p)"
	done
	for p in /api/renown/profile /api/renown/reportsx /api/renown/admin/tickets/abc /api/renown/server-sync; do
		is "$s $p refuses 2 MB" 413 "$(up 2mb $p)"
	done
	for p in / /api/renown/reports /api/renown/tickets; do
		is "$s $p: a plain HTTP visitor goes to HTTPS" 301 "$(get $s renown.tf $p -H 'X-Forwarded-Proto: http')"
	done
	is "$s the site answers" 200 "$(get $s renown.tf / -H 'X-Forwarded-Proto: https')"
done

A=/assets/renown/tf
is "model from the shared folder" "200 shared-model" "$(get https renown.tf $A/models/a.glb) $(cat "$S/out")"
is "missing model comes from the site" "200 app 0 https" "$(get https renown.tf $A/models/none.glb) $(cat "$S/out")"
is "only models in the models folder" 404 "$(get https renown.tf $A/models/notes.txt)"
is "bot model from its own folder" "200 bot-model" "$(get https renown.tf $A/models/bots/gameplay_cosmetic/b.glb) $(cat "$S/out")"
is "skin from the shared folder" "200 {}" "$(get https renown.tf $A/skins/c.json) $(cat "$S/out")"
is "missing skin is a 404" 404 "$(get https renown.tf $A/skins/none.json)"
is "icon from the shared folder" "200 shared-icon" "$(get https renown.tf $A/icons/d.png) $(cat "$S/out")"
is "missing icon comes from the site" "200 app 0 https" "$(get https renown.tf $A/icons/none.png) $(cat "$S/out")"

echo "$pass passed, $fail failed"
[ $fail = 0 ]
