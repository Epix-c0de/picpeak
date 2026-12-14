/**
 * Grant settings.edit and settings.security to the admin role.
 *
 * Migration 056 seeded the admin role with settings.view only. On deployments
 * where the admin account is the primary operator (e.g. Epix), that account
 * could open Settings, read every value, and get a 403 on every save.
 * super_admin already had both; this aligns admin with it for the settings
 * surface it can already see. Payments stays super_admin-only.
 */

exports.up = async (knex) => {
  const adminRole = await knex('roles').where({ name: 'admin' }).first();
  if (!adminRole) return;

  for (const permName of ['settings.edit', 'settings.security']) {
    const perm = await knex('permissions').where({ name: permName }).first();
    if (!perm) continue;

    const existing = await knex('role_permissions')
      .where({ role_id: adminRole.id, permission_id: perm.id })
      .first();
    if (existing) continue;

    await knex('role_permissions').insert({
      role_id: adminRole.id,
      permission_id: perm.id,
    });
  }
};

exports.down = async (knex) => {
  const adminRole = await knex('roles').where({ name: 'admin' }).first();
  if (!adminRole) return;

  for (const permName of ['settings.edit', 'settings.security']) {
    const perm = await knex('permissions').where({ name: permName }).first();
    if (!perm) continue;

    await knex('role_permissions')
      .where({ role_id: adminRole.id, permission_id: perm.id })
      .del();
  }
};
