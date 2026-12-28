"use strict";

const { addColumnIfNotExists } = require("../helpers");

exports.up = async function up(knex) {
  const hasCreds = await knex.schema.hasTable("photographer_mpesa_credentials");
  if (!hasCreds) {
    await knex.schema.createTable("photographer_mpesa_credentials", (table) => {
      table.increments("id").primary();
      table.integer("admin_user_id").notNullable().unique();
      table.string("shortcode", 20).notNullable();
      table.string("party_b", 20).nullable();
      table.string("account_reference", 64).nullable();
      table.string("transaction_desc", 64).nullable();
      table.string("transaction_type", 40).notNullable().defaultTo("CustomerBuyGoodsOnline");
      table.text("consumer_key_enc").notNullable();
      table.text("consumer_secret_enc").notNullable();
      table.text("passkey_enc").notNullable();
      table.enu("mode", ["sandbox", "live"]).notNullable().defaultTo("sandbox");
      table.boolean("enabled").notNullable().defaultTo(true);
      table.timestamp("created_at").defaultTo(knex.fn.now());
      table.timestamp("updated_at").defaultTo(knex.fn.now());
      table.foreign("admin_user_id").references("admin_users.id").onDelete("CASCADE");
    });
  }

  const hasAttempts = await knex.schema.hasTable("gallery_unlock_attempts");
  if (!hasAttempts) {
    await knex.schema.createTable("gallery_unlock_attempts", (table) => {
      table.increments("id").primary();
      table.integer("event_id").notNullable();
      table.integer("photographer_id").nullable();
      table.string("gallery_slug", 255).nullable();
      table.integer("amount_minor").notNullable();
      table.string("currency", 10).notNullable().defaultTo("KES");
      table.string("phone_masked", 32).nullable();
      table.string("phone_e164", 32).nullable();
      table.enu("status", ["pending", "paid", "failed", "cancelled", "unpaid"]).notNullable().defaultTo("pending");
      table.string("merchant_request_id", 128).nullable();
      table.string("checkout_request_id", 128).nullable();
      table.string("mpesa_receipt", 64).nullable();
      table.string("result_code", 32).nullable();
      table.text("result_desc").nullable();
      table.timestamp("requested_at").defaultTo(knex.fn.now());
      table.timestamp("completed_at").nullable();
      table.timestamp("confirmed_at").nullable();
      table.timestamp("last_query_at").nullable();
      table.text("callback_payload_json").nullable();
      table.text("query_payload_json").nullable();
      table.boolean("manual_override").notNullable().defaultTo(false);
      table.text("manual_reason").nullable();
      table.integer("manual_marked_by").nullable();
      table.string("idempotency_key", 128).nullable();
      table.timestamp("created_at").defaultTo(knex.fn.now());
      table.timestamp("updated_at").defaultTo(knex.fn.now());
      table.foreign("event_id").references("events.id").onDelete("CASCADE");
      table.foreign("photographer_id").references("admin_users.id").onDelete("SET NULL");
      table.foreign("manual_marked_by").references("admin_users.id").onDelete("SET NULL");
      table.unique(["checkout_request_id"]);
      table.index(["event_id", "status"]);
      table.index(["event_id", "created_at"]);
      table.index(["merchant_request_id"]);
      table.index(["idempotency_key"]);
    });
  }

  await addColumnIfNotExists(knex, "events", "unlock_state", (table) => {
    table.string("unlock_state", 20).notNullable().defaultTo("free");
  });
  await addColumnIfNotExists(knex, "events", "unlock_price_amount", (table) => {
    table.integer("unlock_price_amount").nullable();
  });
  await addColumnIfNotExists(knex, "events", "unlock_currency", (table) => {
    table.string("unlock_currency", 10).notNullable().defaultTo("KES");
  });
  await addColumnIfNotExists(knex, "events", "unlock_updated_at", (table) => {
    table.timestamp("unlock_updated_at").nullable();
  });
};

exports.down = async function down(knex) {
  const hasAttempts = await knex.schema.hasTable("gallery_unlock_attempts");
  if (hasAttempts) await knex.schema.dropTable("gallery_unlock_attempts");
  const hasCreds = await knex.schema.hasTable("photographer_mpesa_credentials");
  if (hasCreds) await knex.schema.dropTable("photographer_mpesa_credentials");
  // event columns left in place (non-destructive downgrade)
};
