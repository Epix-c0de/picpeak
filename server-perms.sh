#!/bin/bash
echo "=== must_change_password status ==="
docker exec picpeak-postgres psql -U picpeak -d picpeak -c "
SELECT id, username, must_change_password, created_at, updated_at
FROM admin_users;
"
