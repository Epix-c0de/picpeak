#!/bin/bash
echo "=== Grant settings.security to admin role ==="
docker exec picpeak-postgres psql -U picpeak -d picpeak -c "
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND p.name = 'settings.security'
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
"

echo ""
echo "=== Verify admin settings perms ==="
docker exec picpeak-postgres psql -U picpeak -d picpeak -c "
SELECT p.name as permission_name
FROM role_permissions rp
JOIN permissions p ON p.id = rp.permission_id
JOIN roles r ON r.id = rp.role_id
WHERE r.name = 'admin' AND p.name LIKE 'settings%'
ORDER BY p.name;
"

echo ""
echo "=== Restart backend to clear permission cache ==="
docker restart picpeak-backend
echo "Waiting..."
sleep 25

echo ""
echo "=== Test ALL settings saves ==="
RESP=$(curl -s -c /tmp/cookies8.txt -X POST http://127.0.0.1:3001/api/auth/admin/login \
  -H 'Content-Type: application/json' \
  --data-raw '{"username":"demo@epixvisuals.com","password":"AdminPassword2026!"}')
echo "Login: $(echo $RESP | head -c 50)..."

echo ""
echo "--- general ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/general \
  -H 'Content-Type: application/json' \
  --data-raw '{"date_format":"PPP"}' -w ' HTTP:%{http_code}'

echo ""
echo "--- branding ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/branding \
  -H 'Content-Type: application/json' \
  --data-raw '{"branding_company_name":"Epix"}' -w ' HTTP:%{http_code}'

echo ""
echo "--- security ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/security \
  -H 'Content-Type: application/json' \
  --data-raw '{"maintenance_mode":false}' -w ' HTTP:%{http_code}'

echo ""
echo "--- payments (super_admin only by design) ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/payments \
  -H 'Content-Type: application/json' \
  --data-raw '{"enabled":false}' -w ' HTTP:%{http_code}'

echo ""
echo "--- transfers ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/transfers \
  -H 'Content-Type: application/json' \
  --data-raw '{}' -w ' HTTP:%{http_code}'

echo ""
echo "--- downloads ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/downloads \
  -H 'Content-Type: application/json' \
  --data-raw '{"enabled":true}' -w ' HTTP:%{http_code}'

echo ""
echo "--- theme ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/theme \
  -H 'Content-Type: application/json' \
  --data-raw '{}' -w ' HTTP:%{http_code}'

echo ""
echo "--- analytics ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/analytics \
  -H 'Content-Type: application/json' \
  --data-raw '{"enable_analytics":true}' -w ' HTTP:%{http_code}'

echo ""
echo "--- seo ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/seo \
  -H 'Content-Type: application/json' \
  --data-raw '{"seo_meta_noindex":true}' -w ' HTTP:%{http_code}'

echo ""
echo "--- security/rate-limit ---"
curl -s -b /tmp/cookies8.txt -X PUT http://127.0.0.1:3001/api/admin/settings/security/rate-limit \
  -H 'Content-Type: application/json' \
  --data-raw '{}' -w ' HTTP:%{http_code}'

echo ""
echo "=== Testing as super_admin (demo@picpeak.app) for payments ==="
RESP2=$(curl -s -c /tmp/cookies9.txt -X POST http://127.0.0.1:3001/api/auth/admin/login \
  -H 'Content-Type: application/json' \
  --data-raw '{"username":"demo@picpeak.app","password":"AdminPassword2026!"}')
echo "Login: $(echo $RESP2 | head -c 50)..."

curl -s -b /tmp/cookies9.txt -X PUT http://127.0.0.1:3001/api/admin/settings/payments \
  -H 'Content-Type: application/json' \
  --data-raw '{"enabled":false}' -w ' HTTP:%{http_code}'
