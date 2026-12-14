/**
 * Grant settings.edit to the admin role.
 *
 * Migration 056 seeded the admin role with settings.view only. On deployments
 * where the admin account is the primary operator (e.g. Epix), that account
 * could open Settings, read every value, and get a 403 on every save.
 * super_admin already had settings.edit; this aligns admin with it for the
 * settings surface it can already see.
 */

exports.up = async (knex) => {
  const adminRole = await knex('roles').where({ name: 'admin' }).first();
  const editPerm = await knex('permissions').where({ name: 'settings.edit' }).first();
  if (!adminRole || !editPerm) return;

  const existing = await knex('role_permissions')
    .where({ role_id: adminRole.id, permission_id: editPerm.id })
    .first();
  if (existing) return;

  await knex('role_permissions').insert({
    role_id: adminRole.id,
    permission_id: editPerm.id,
  });
};

exports.down = async (knex) => {
  const adminRole = await knex('roles').where({ name: 'admin' }).first();
  const editPerm = await knex('permissions').where({ name: 'settings.edit' }).first();
  if (!adminRole || !editPerm) return;

  await knex('role_permissions')
    .where({ role_id: adminRole.id, permission_id: editPerm.id })
    .del();
};
