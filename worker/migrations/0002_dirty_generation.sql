-- Generación de suciedad: cada vez que alguien marca la variante (aunque `dirty_since` no cambie
-- porque la nueva marca es posterior), la generación sube. El recálculo solo limpia `dirty_since`
-- si la generación sigue siendo la que leyó, así no se pierden marcas llegadas mientras recalculaba.
ALTER TABLE variants ADD COLUMN dirty_generation INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER variants_dirty_generation AFTER UPDATE OF dirty_since ON variants
WHEN NEW.dirty_since IS NOT NULL
BEGIN
  UPDATE variants SET dirty_generation = dirty_generation + 1 WHERE id = NEW.id;
END;
