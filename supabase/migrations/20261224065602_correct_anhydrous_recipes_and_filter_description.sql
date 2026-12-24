-- Correct seven library recipes that were worked out with the wrong form of
-- calcium chloride, and the default recipe's description.
--
-- 1. RAsami Week 1 Days 2 to 7 and Aviary Espresso. Migration 20260415224000
--    turned their doses into ions as if the calcium chloride were the
--    dihydrate. The source (https://www.robertasami.com/water) says anhydrous
--    for every one of them, and only the anhydrous form gives the GH each
--    recipe states: Day 2 was stored at 30 GH and is a 40 GH recipe. Calcium
--    and the chloride that comes with it were about 24% too low.
--
--    Calcium and chloride are recomputed from the stated grams with the app's
--    own anhydrous figures (361.13 mg Ca and 638.91 mg Cl per gram). Nothing
--    else in the rows depends on the form of the salt.
--
--    The descriptions now say "anhydrous": the app doses the dihydrate unless
--    told otherwise, so the bare "CaCl₂" invited the same mistake. Day 6 also
--    said 40 GH; the source says 45, which is what its doses make.
--
-- 2. 'cafelytic-filter' said "sodium-free, K-buffered", but a new user's
--    minerals include baking soda and not potassium bicarbonate, so the first
--    dose the app shows does add sodium. The new text must stay byte-identical
--    to the TARGET_PRESETS shim in src/lib/constants.ts. Its values do not
--    change.

DO $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE target_profiles AS t
  SET
    calcium     = v.calcium,
    chloride    = v.chloride,
    description = v.description,
    updated_at  = now()
  FROM (VALUES
    ('rasami-w1d2', 15.89, 28.11,
     '40 GH / 15 KH. Calcium-only hardness for lighter washed coffees. 0.044g anhydrous CaCl₂ + 0.025g NaHCO₃ per liter.'),
    ('rasami-w1d3', 7.94, 14.06,
     '60 GH / 15 KH. Introduces Mg+Ca blending. 0.100g Epsom + 0.022g anhydrous CaCl₂ + 0.025g NaHCO₃ per liter.'),
    ('rasami-w1d4', 15.89, 28.11,
     '60 GH / 15 KH. Calcium-leaning variant of Day 3. 0.050g Epsom + 0.044g anhydrous CaCl₂ + 0.025g NaHCO₃ per liter.'),
    ('rasami-w1d5', 11.92, 21.08,
     '60 GH / 15 KH. Introduces KHCO₃ as alternative buffer. 0.074g Epsom + 0.033g anhydrous CaCl₂ + 0.030g KHCO₃ per liter.'),
    ('rasami-w1d6', 6.14, 30.42,
     '45 GH / 15 KH + 15ppm NaCl. Complex multi-mineral blend. 0.030g MgCl₂ + 0.037g Epsom + 0.017g anhydrous CaCl₂ + 0.017g NaHCO₃ + 0.010g KHCO₃ + 0.015g NaCl per liter.'),
    ('rasami-w1d7', 6.14, 22.99,
     '30 GH / 10 KH + 20ppm NaCl. Low-mineral with salt enhancement. 0.037g Epsom + 0.017g anhydrous CaCl₂ + 0.008g NaHCO₃ + 0.010g KHCO₃ + 0.020g NaCl per liter.'),
    ('aviary-espresso', 3.61, 6.39,
     '20 GH / 60 KH. Direct dosing: 0.028g Epsom + 0.010g anhydrous CaCl₂ + 0.100g NaHCO₃ per liter.')
  ) AS v (slug, calcium, chloride, description)
  WHERE t.user_id IS NULL AND t.slug = v.slug;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 7 THEN
    RAISE EXCEPTION 'correct_anhydrous_recipes: expected to update 7 rows, got %', v_rows;
  END IF;

  UPDATE target_profiles
  SET
    description =
      'Cafelytic in-house light-roast filter recipe. '
      || 'Mg-dominant with a chloride and sulfate blend. Buffered with potassium bicarbonate; '
      || 'baking soda also works and adds a little sodium.',
    updated_at  = now()
  WHERE user_id IS NULL AND slug = 'cafelytic-filter';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'cafelytic_filter_description: expected to update 1 row, got %', v_rows;
  END IF;
END $$;
