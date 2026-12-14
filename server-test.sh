#!/bin/bash
# Just test login and settings save - no restarts
sleep 5

echo "=== Login as demo@epixvisuals.com ==="
RESP=$(curl -s -c /tmp/cookies3.txt -X POST http://127.0.0.1:3001/api/auth/admin/login \
  -H 'Content-Type: application/json' \
  --data-raw '{"username":"demo@epixvisuals.com","password":"AdminPassword2026!"}')
echo "LOGIN: $RESP"

echo ""
echo "=== PUT /api/admin/settings/general ==="
curl -s -b /tmp/cookies3.txt -X PUT http://127.0.0.1:3001/api/admin/settings/general \
  -H 'Content-Type: application/json' \
  --data-raw '{"date_format":"PPP"}' -w '\nHTTP: %{http_code}'

echo ""
echo "=== PUT /api/admin/settings/branding ==="
curl -s -b /tmp/cookies3.txt -X PUT http://127.0.0.1:3001/api/admin/settings/branding \
  -H 'Content-Type: application/json' \
  --data-raw '{"branding_company_name":"Epix"}' -w '\nHTTP: %{http_code}'

echo ""
echo "=== Backend logs ==="
docker logs picpeak-backend --tail 20 2>&1
