-- Stock levels are counted from phone rows. Nothing stores a count, so nothing can drift.
-- Every SKU x warehouse pair appears, with zeros where there are no phones.
CREATE VIEW stock_levels AS
SELECT
  s.id AS sku_id,
  w.id AS warehouse_id,
  count(p.id) FILTER (WHERE p.status IN ('in_stock', 'reserved', 'packed', 'returned'))::int AS on_hand,
  count(p.id) FILTER (WHERE p.status IN ('reserved', 'packed'))::int AS held,
  count(p.id) FILTER (WHERE p.status = 'in_stock')::int AS available,
  count(p.id) FILTER (WHERE p.status = 'returned')::int AS awaiting_inspection
FROM skus s
CROSS JOIN warehouses w
LEFT JOIN phones p ON p.sku_id = s.id AND p.warehouse_id = w.id
GROUP BY s.id, w.id;
--> statement-breakpoint

-- The actor for the current transaction, set by the app with set_config('app.actor', ..., true).
-- A status change with no actor is refused: the brief requires "by whom" for every change.
CREATE FUNCTION current_actor() RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  a text := nullif(current_setting('app.actor', true), '');
BEGIN
  IF a IS NULL THEN
    RAISE EXCEPTION 'No actor set for this change (set app.actor)' USING ERRCODE = 'check_violation';
  END IF;
  RETURN a;
END;
$$;
--> statement-breakpoint

-- Allowed phone moves. Mirrors docs/design.md "Phone lifecycle".
CREATE FUNCTION phone_move_allowed(from_s phone_status, to_s phone_status) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT (from_s, to_s) IN (
    ('in_stock', 'reserved'),
    ('in_stock', 'packed'),
    ('reserved', 'in_stock'),
    ('reserved', 'packed'),
    ('packed', 'in_stock'),
    ('packed', 'shipped'),
    ('shipped', 'sold'),
    ('shipped', 'returned'),
    ('sold', 'returned'),
    ('returned', 'in_stock'),
    ('returned', 'returned_to_supplier')
  );
$$;
--> statement-breakpoint

-- Allowed order moves. Mirrors ORDER_TRANSITIONS in src/domain/transitions.ts;
-- an integration test checks every pair so the two cannot disagree.
CREATE FUNCTION order_move_allowed(from_s order_status, to_s order_status) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT (from_s, to_s) IN (
    ('placed', 'packed'),
    ('placed', 'cancelled'),
    ('packed', 'shipped'),
    ('packed', 'cancelled'),
    ('shipped', 'delivered'),
    ('shipped', 'returned'),
    ('delivered', 'returned')
  );
$$;
--> statement-breakpoint

CREATE FUNCTION phones_guard_and_audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'in_stock' THEN
      RAISE EXCEPTION 'A new phone must start in_stock' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO status_events (entity, entity_id, from_status, to_status, actor, note)
    VALUES ('phone', NEW.id, NULL, NEW.status, current_actor(), nullif(current_setting('app.note', true), ''));
    RETURN NEW;
  END IF;

  -- A phone never changes identity or location: that would move stock without a record.
  IF NEW.sku_id <> OLD.sku_id OR NEW.warehouse_id <> OLD.warehouse_id
     OR NEW.imei1 <> OLD.imei1 OR NEW.imei2 IS DISTINCT FROM OLD.imei2 THEN
    RAISE EXCEPTION 'A phone''s SKU, warehouse and IMEIs cannot change' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NOT phone_move_allowed(OLD.status, NEW.status) THEN
      RAISE EXCEPTION 'Phone % cannot move from % to %', OLD.id, OLD.status, NEW.status USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := now();
    INSERT INTO status_events (entity, entity_id, from_status, to_status, actor, note)
    VALUES ('phone', NEW.id, OLD.status, NEW.status, current_actor(), nullif(current_setting('app.note', true), ''));
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER phones_guard_and_audit
BEFORE INSERT OR UPDATE ON phones
FOR EACH ROW EXECUTE FUNCTION phones_guard_and_audit();
--> statement-breakpoint

CREATE FUNCTION orders_guard_and_audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'placed' THEN
      RAISE EXCEPTION 'A new order must start placed' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO status_events (entity, entity_id, from_status, to_status, actor, note)
    VALUES ('order', NEW.id, NULL, NEW.status, current_actor(), nullif(current_setting('app.note', true), ''));
    RETURN NEW;
  END IF;

  IF NEW.sku_id <> OLD.sku_id OR NEW.warehouse_id <> OLD.warehouse_id THEN
    RAISE EXCEPTION 'An order''s SKU and warehouse cannot change' USING ERRCODE = 'check_violation';
  END IF;
  -- The phone may be swapped only while the order is being packed.
  IF NEW.phone_id <> OLD.phone_id AND NOT (OLD.status = 'placed' AND NEW.status = 'packed') THEN
    RAISE EXCEPTION 'An order''s phone can only change when it is packed' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NOT order_move_allowed(OLD.status, NEW.status) THEN
      RAISE EXCEPTION 'Order % cannot move from % to %', OLD.id, OLD.status, NEW.status USING ERRCODE = 'check_violation';
    END IF;
    NEW.updated_at := now();
    INSERT INTO status_events (entity, entity_id, from_status, to_status, actor, note)
    VALUES ('order', NEW.id, OLD.status, NEW.status, current_actor(), nullif(current_setting('app.note', true), ''));
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER orders_guard_and_audit
BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION orders_guard_and_audit();
--> statement-breakpoint

-- History is append-only.
CREATE FUNCTION status_events_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'status_events is append-only' USING ERRCODE = 'check_violation';
END;
$$;
--> statement-breakpoint

CREATE TRIGGER status_events_append_only
BEFORE UPDATE OR DELETE ON status_events
FOR EACH ROW EXECUTE FUNCTION status_events_append_only();
