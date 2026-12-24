// Unit tests for src/lib/metrics.ts pure functions. Everything arrives by ES
// import now (vitest.setup.js still installs the window/localStorage stubs
// that storage.ts — imported transitively by metrics — touches at module eval).
import { describe, test, expect } from "vitest";
import * as constants from "../src/lib/constants";
import * as metrics from "../src/lib/metrics";

describe("calculateIonPPMs", () => {
  test("empty input → all ions at zero", () => {
    expect(metrics.calculateIonPPMs({})).toEqual({
      calcium: 0,
      magnesium: 0,
      potassium: 0,
      sodium: 0,
      sulfate: 0,
      chloride: 0,
      bicarbonate: 0,
    });
  });

  test("1 g/L baking soda → ~273.67 mg/L sodium and ~726.33 mg/L bicarbonate", () => {
    // NaHCO3, MW 84.007. Per-g contributions: Na 22.99/84.007, HCO3 61.017/84.007.
    // 1 g/L × fraction × 1000 = mg/L.
    const ions = metrics.calculateIonPPMs({ "baking-soda": 1 });
    expect(ions.sodium).toBeCloseTo(273.67, 1);
    expect(ions.bicarbonate).toBeCloseTo(726.33, 1);
    expect(ions.calcium).toBe(0);
    expect(ions.chloride).toBe(0);
  });

  test("1 g/L anhydrous calcium chloride → ~361.13 mg/L calcium and ~638.91 mg/L chloride", () => {
    // CaCl2 (anhydrous), MW 110.98. Per-g: Ca 40.078/110.98, Cl 70.906/110.98.
    // More concentrated than the dihydrate (MW 147.01), so more of each per gram.
    const ions = metrics.calculateIonPPMs({ "calcium-chloride-anhydrous": 1 });
    expect(ions.calcium).toBeCloseTo(361.13, 1);
    expect(ions.chloride).toBeCloseTo(638.91, 1);
    expect(ions.magnesium).toBe(0);
    expect(ions.sulfate).toBe(0);
  });

  test("ignores unknown mineral ids without throwing", () => {
    const ions = metrics.calculateIonPPMs({ "not-a-real-mineral": 5 });
    expect(ions.calcium).toBe(0);
    expect(ions.sodium).toBe(0);
  });
});

describe("calculateMetrics", () => {
  test("GH = Ca*CA_TO_CACO3 + Mg*MG_TO_CACO3; KH = HCO3*HCO3_TO_CACO3", () => {
    const { gh, kh, tds } = metrics.calculateMetrics({
      calcium: 40,
      magnesium: 10,
      bicarbonate: 61,
    });
    // CA_TO_CACO3 = 100.09/40.078 ≈ 2.497, MG_TO_CACO3 = 100.09/24.305 ≈ 4.118
    expect(gh).toBeCloseTo(40 * (100.09 / 40.078) + 10 * (100.09 / 24.305), 3);
    // HCO3_TO_CACO3 = 50.045/61.017 ≈ 0.8202
    expect(kh).toBeCloseTo(61 * (50.045 / 61.017), 3);
    // TDS is sum of all contributing ions (missing ones treated as 0 via `|| 0`)
    expect(tds).toBe(40 + 10 + 61);
  });

  test("missing ion fields default to 0 via `|| 0`", () => {
    const { gh, kh, tds } = metrics.calculateMetrics({});
    expect(gh).toBe(0);
    expect(kh).toBe(0);
    expect(tds).toBe(0);
  });
});

describe("recipeMetricsSummary", () => {
  test("GH from Ca+Mg, KH from alkalinity, TDS from ion sum, rounded to integers", () => {
    // cafelytic-filter-like: Ca 4, Mg 10, alkalinity 11 (+ trace ions for TDS).
    const { gh, kh, tds } = metrics.recipeMetricsSummary({
      calcium: 4,
      magnesium: 10,
      alkalinity: 11,
      chloride: 34,
      bicarbonate: 13,
    });
    expect(gh).toBe(Math.round(4 * (100.09 / 40.078) + 10 * (100.09 / 24.305))); // 51
    expect(kh).toBe(11);
    expect(tds).toBe(4 + 10 + 34 + 13); // sum of provided ions = 61
  });

  test("KH reads alkalinity directly, so it works without a bicarbonate field", () => {
    // SCA shim carries alkalinity but no bicarbonate; KH must still be 40.
    expect(metrics.recipeMetricsSummary({ calcium: 51, magnesium: 17, alkalinity: 40 }).kh).toBe(
      40,
    );
  });

  test("KH falls back to bicarbonate-derived CaCO3 when alkalinity is absent", () => {
    // bicarbonate 61 ppm -> ~50 mg/L CaCO3 (x HCO3_TO_CACO3 = 50.045 / 61.017).
    expect(metrics.recipeMetricsSummary({ bicarbonate: 61 }).kh).toBe(
      Math.round(61 * (50.045 / 61.017)),
    );
  });

  test("missing or empty input defaults to zero", () => {
    expect(metrics.recipeMetricsSummary({})).toEqual({ gh: 0, kh: 0, tds: 0 });
    expect(metrics.recipeMetricsSummary(undefined)).toEqual({ gh: 0, kh: 0, tds: 0 });
  });
});

describe("calculateSo4ClRatio", () => {
  test("returns sulfate / chloride for positive values", () => {
    expect(metrics.calculateSo4ClRatio({ sulfate: 100, chloride: 50 })).toBe(2);
    expect(metrics.calculateSo4ClRatio({ sulfate: 30, chloride: 60 })).toBe(0.5);
  });

  test("returns null on zero or negative chloride", () => {
    expect(metrics.calculateSo4ClRatio({ sulfate: 100, chloride: 0 })).toBeNull();
    expect(metrics.calculateSo4ClRatio({ sulfate: 100, chloride: -5 })).toBeNull();
  });

  test("returns null on non-finite or non-object input", () => {
    expect(metrics.calculateSo4ClRatio(null)).toBeNull();
    expect(metrics.calculateSo4ClRatio({ sulfate: "oops", chloride: 50 })).toBeNull();
    expect(metrics.calculateSo4ClRatio("not an object")).toBeNull();
  });
});

describe("toStableBicarbonateFromAlkalinity", () => {
  test("converts alkalinity-as-CaCO3 to bicarbonate when existing doesn't round-trip", () => {
    // 50 mg/L as CaCO3 × CACO3_TO_HCO3 (≈1.2193) ≈ 60.96 → rounded to 61.0
    const result = metrics.toStableBicarbonateFromAlkalinity(50, 0);
    expect(result).toBeCloseTo(61.0, 1);
  });

  test("preserves existing bicarbonate when it already round-trips to the same alkalinity", () => {
    // If existing 61.0 mg/L HCO3 converts back to 50 mg/L CaCO3 exactly, keep it.
    const result = metrics.toStableBicarbonateFromAlkalinity(50, 61.0);
    expect(result).toBe(61.0);
  });

  test("falsy / non-numeric inputs treated as 0", () => {
    expect(metrics.toStableBicarbonateFromAlkalinity(0, 0)).toBe(0);
    expect(metrics.toStableBicarbonateFromAlkalinity(null, undefined)).toBe(0);
  });
});

describe("evaluateWaterProfileRanges — preset calibration", () => {
  // These cases pin the calibration: known recipes (SCA, RPavlis, Cafelytic
  // Filter) must produce the expected severity profile. SCA, Cafelytic Filter
  // and Light & Bright sit cleanly within bands; RPavlis is an extreme recipe
  // and must fire warn-tier findings (low GH/Ca) that explain why the water is
  // unusual — never danger. No band finding may emit `info` (info tier was
  // removed for credibility).
  const noSources = { alkalinitySources: [], calciumSource: null, magnesiumSource: null };

  test("SCA Standard (Ca=51, Mg=17, alk≈40) produces zero findings", () => {
    const ions = { calcium: 51, magnesium: 17, bicarbonate: 48.77 };
    const { findings } = metrics.evaluateWaterProfileRanges(ions, noSources);
    expect(findings).toEqual([]);
  });

  test("RPavlis (no Ca/Mg/SO4, K=39) fires two warns and zero dangers", () => {
    const ions = { potassium: 39, bicarbonate: 60.9 };
    const { findings } = metrics.evaluateWaterProfileRanges(ions, noSources);
    const warns = findings.filter((f: any) => f.severity === "warn");
    expect(warns.map((f: any) => f.message)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^GH is too low/),
        expect.stringMatching(/^Calcium is too low/),
      ]),
    );
    expect(warns).toHaveLength(2);
    expect(findings.filter((f: any) => f.severity === "danger")).toEqual([]);
  });

  test("Light & Bright, a calcium-only starter recipe, does not warn about itself", () => {
    const preset = constants.TARGET_PRESETS["lotus-light-bright"]!;
    expect(preset.magnesium).toBe(0);
    const { findings } = metrics.evaluateWaterProfileRanges(preset as any, {
      ...noSources,
      brewMethod: "filter",
    });
    expect(findings).toEqual([]);
  });

  test("filter water with almost no calcium or magnesium is still flagged, by GH", () => {
    const ions = { calcium: 3, magnesium: 0, sodium: 9, chloride: 8, bicarbonate: 30 };
    const { findings } = metrics.evaluateWaterProfileRanges(ions, {
      ...noSources,
      brewMethod: "filter",
    });
    expect(findings.some((f: any) => /^GH is too low/.test(f.message))).toBe(true);
  });

  test("Cafelytic Filter (Ca=7, Mg=18, KH=20) sits within all bands", () => {
    const ions = { calcium: 7, magnesium: 18, potassium: 16, chloride: 63, bicarbonate: 24.39 };
    const { findings } = metrics.evaluateWaterProfileRanges(ions, {
      alkalinitySources: ["potassium-bicarbonate"],
      calciumSource: "calcium-chloride",
      magnesiumSource: "magnesium-chloride",
    });
    expect(findings.filter((f: any) => f.severity === "danger")).toEqual([]);
    expect(findings.filter((f: any) => f.severity === "warn")).toEqual([]);
  });

  test("no preset emits an info-tier band finding (info tier removed)", () => {
    const samples = [
      { calcium: 51, magnesium: 17, bicarbonate: 48.77 }, // SCA
      { potassium: 39, bicarbonate: 60.9 }, // RPavlis
      { calcium: 7, magnesium: 18, potassium: 16, chloride: 63, bicarbonate: 24.39 }, // Cafelytic Filter
    ];
    for (const ions of samples) {
      const { findings } = metrics.evaluateWaterProfileRanges(ions, noSources);
      expect(findings.filter((f: any) => f.severity === "info")).toEqual([]);
    }
  });

  test("dangerous extremes still trigger danger (regression guard)", () => {
    // Very high TDS and potassium should still fire danger so the credibility
    // recalibration doesn't accidentally silence genuine over-mineralization.
    const ions = { calcium: 200, magnesium: 100, sodium: 100, potassium: 200, bicarbonate: 300 };
    const { findings } = metrics.evaluateWaterProfileRanges(ions, noSources);
    const dangers = findings.filter((f: any) => f.severity === "danger").map((f: any) => f.message);
    expect(dangers.some((m: any) => /^TDS/.test(m))).toBe(true);
    expect(dangers.some((m: any) => /^Potassium/.test(m))).toBe(true);
  });
});

describe("evaluateWaterProfileRanges — brew method dependent bands", () => {
  const sourceAwareOptions = {
    alkalinitySources: ["potassium-bicarbonate"],
    calciumSource: "calcium-chloride",
    magnesiumSource: "magnesium-chloride",
  };

  test("same ions can warn in filter mode but stay silent in espresso mode", () => {
    const ions = { calcium: 2, magnesium: 11, potassium: 9, chloride: 36, bicarbonate: 13.41 };
    const filterEval = metrics.evaluateWaterProfileRanges(ions, {
      ...sourceAwareOptions,
      brewMethod: "filter",
    });
    const espressoEval = metrics.evaluateWaterProfileRanges(ions, {
      ...sourceAwareOptions,
      brewMethod: "espresso",
    });
    expect(filterEval.findings.some((f: any) => /^Calcium is too low/.test(f.message))).toBe(true);
    expect(espressoEval.findings.some((f: any) => /^Calcium is too low/.test(f.message))).toBe(
      false,
    );
  });

  test("missing/invalid brew method falls back to filter bands", () => {
    const ions = { calcium: 2, magnesium: 11, potassium: 9, chloride: 36, bicarbonate: 13.41 };
    const filterEval = metrics.evaluateWaterProfileRanges(ions, {
      ...sourceAwareOptions,
      brewMethod: "filter",
    });
    const invalidEval = metrics.evaluateWaterProfileRanges(ions, {
      ...sourceAwareOptions,
      brewMethod: "not-a-mode",
    });
    expect(invalidEval.findings).toEqual(filterEval.findings);
  });

  test("high KH warns in filter mode but triggers danger in espresso mode (scale risk)", () => {
    // KH ≈ 160 mg/L as CaCO3 (bicarbonate 195 × 0.8202).
    // Filter dangerMax=200 / warnMax=130 → warn only.
    // Espresso dangerMax=150 / warnMax=100 → danger (scale risk to boiler).
    // Ca=35, Mg=5 keeps GH and ion findings out of the way.
    const ions = { calcium: 35, magnesium: 5, bicarbonate: 195 };
    const noSources = { alkalinitySources: [], calciumSource: null, magnesiumSource: null };
    const filterEval = metrics.evaluateWaterProfileRanges(ions, {
      ...noSources,
      brewMethod: "filter",
    });
    const espressoEval = metrics.evaluateWaterProfileRanges(ions, {
      ...noSources,
      brewMethod: "espresso",
    });
    const filterKh = filterEval.findings.find((f: any) => /^KH is too high/.test(f.message));
    const espressoKh = espressoEval.findings.find((f: any) => /^KH is too high/.test(f.message));
    expect(filterKh?.severity).toBe("warn");
    expect(espressoKh?.severity).toBe("danger");
  });

  test("high GH triggers danger in espresso but only warn in filter (scale risk)", () => {
    // GH ≈ 277 mg/L as CaCO3 (Ca 70×2.497 + Mg 25×4.118).
    // Filter dangerMax=300 / warnMax=250 → warn only.
    // Espresso dangerMax=260 / warnMax=240 → danger.
    const ions = { calcium: 70, magnesium: 25, bicarbonate: 48.77 };
    const noSources = { alkalinitySources: [], calciumSource: null, magnesiumSource: null };
    const filterEval = metrics.evaluateWaterProfileRanges(ions, {
      ...noSources,
      brewMethod: "filter",
    });
    const espressoEval = metrics.evaluateWaterProfileRanges(ions, {
      ...noSources,
      brewMethod: "espresso",
    });
    const filterGh = filterEval.findings.find((f: any) => /^GH is too high/.test(f.message));
    const espressoGh = espressoEval.findings.find((f: any) => /^GH is too high/.test(f.message));
    expect(filterGh?.severity).toBe("warn");
    expect(espressoGh?.severity).toBe("danger");
  });
});

describe("MINERAL_DB integrity (constants sanity)", () => {
  test("every mineral has positive MW and at least one ion fraction in (0, 1]", () => {
    // Regression guard: if someone adds a mineral with mw=0, ion fractions become
    // NaN/Infinity and the calculator silently produces bad water.
    for (const [id, mineral] of Object.entries(constants.MINERAL_DB)) {
      expect(mineral.mw, `${id}.mw`).toBeGreaterThan(0);
      const fractions = Object.values(mineral.ions);
      expect(fractions.length, `${id} should declare at least one ion`).toBeGreaterThan(0);
      for (const f of fractions) {
        expect(f, `${id} fractions in (0, 1]`).toBeGreaterThan(0);
        expect(f).toBeLessThanOrEqual(1);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// splitAlkalinityDelta — pure: caller passes the alkalinitySources array, so
// no storage stubs needed.
// ---------------------------------------------------------------------------

describe("splitAlkalinityDelta", () => {
  test("empty sources → empty object", () => {
    expect(metrics.splitAlkalinityDelta([], 50, null, null)).toEqual({});
  });

  test("single source 'baking-soda' → full delta assigned to baking-soda", () => {
    const result = metrics.splitAlkalinityDelta(["baking-soda"], 40, null, null);
    expect(result).toEqual({ "baking-soda": 40 });
  });

  test("single source 'potassium-bicarbonate' → full delta assigned to that source", () => {
    const result = metrics.splitAlkalinityDelta(["potassium-bicarbonate"], 40, null, null);
    expect(result).toEqual({ "potassium-bicarbonate": 40 });
  });

  test("both sources, target has only sodium → all delta to baking-soda", () => {
    const result = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      30,
      { sodium: 0, potassium: 0 },
      { sodium: 20, potassium: 0 },
    );
    expect(result["baking-soda"]).toBe(30);
    expect(result["potassium-bicarbonate"]).toBeUndefined();
  });

  test("both sources, target has only potassium → all delta to potassium-bicarbonate", () => {
    const result = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      30,
      { sodium: 0, potassium: 0 },
      { sodium: 0, potassium: 20 },
    );
    expect(result["potassium-bicarbonate"]).toBe(30);
    expect(result["baking-soda"]).toBeUndefined();
  });

  test("both sources, both Na and K positive → split proportional to Na:K equivalents", () => {
    // deltaNa = 30 mg/L = 30/22.99 = 1.3049 mmol; deltaK = 10 mg/L =
    // 10/39.098 = 0.2558 mmol. Each mmol of Na or K arrives with one mmol of
    // HCO3, so the alkalinity splits by those molar shares (not by mass):
    // baking-soda 100 * 1.3049/1.5607 = 83.61, KHCO3 100 * 0.2558/1.5607 = 16.39.
    const result = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      100,
      { sodium: 0, potassium: 0 },
      { sodium: 30, potassium: 10 },
    );
    expect(result["baking-soda"]).toBeCloseTo(83.612, 2);
    expect(result["potassium-bicarbonate"]).toBeCloseTo(16.388, 2);
  });

  test("equivalents split hits both Na and K on a self-consistent recipe (Lotus Simple Sweet)", () => {
    // Lotus Simple Sweet: Na 11.169, K 12.628, HCO3 49.35 (alk 40.476) — all of
    // its Na and K come from the bicarbonate buffers, so a correct split must
    // reproduce both exactly. The old mass split gave Na 8.73 / K 16.78.
    const target = { sodium: 11.169, potassium: 12.628, alkalinity: 40.476 };
    const split = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      40.476,
      { sodium: 0, potassium: 0 },
      target,
    );
    const naMgL =
      (split["baking-soda"] || 0) *
      constants.ALK_TO_BAKING_SODA *
      (constants.MINERAL_DB["baking-soda"]!.ions.sodium || 0);
    const kMgL =
      (split["potassium-bicarbonate"] || 0) *
      constants.ALK_TO_POTASSIUM_BICARB *
      (constants.MINERAL_DB["potassium-bicarbonate"]!.ions.potassium || 0);
    expect(naMgL).toBeCloseTo(11.169, 1);
    expect(kMgL).toBeCloseTo(12.628, 1);
  });

  test("both sources, target Na/K both absent or zero → fallback to potassium-bicarbonate", () => {
    // The 'K-driven or both 0' branch of the bicarbonate split.
    const result = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      50,
      null,
      null,
    );
    expect(result).toEqual({ "potassium-bicarbonate": 50 });
  });

  test("source water Na/K subtract from target before splitting", () => {
    // targetNa=30, sourceNa=10 → deltaNa=20; targetK=20, sourceK=20 → deltaK=0.
    // deltaK is 0, so all the alk goes to baking-soda.
    const result = metrics.splitAlkalinityDelta(
      ["baking-soda", "potassium-bicarbonate"],
      40,
      { sodium: 10, potassium: 20 },
      { sodium: 30, potassium: 20 },
    );
    expect(result["baking-soda"]).toBe(40);
    expect(result["potassium-bicarbonate"]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// buildStoredTargetProfile — pure when options.brewMethod is passed
// explicitly. The brewMethod-fallback branch (loadBrewMethod) is covered
// in metrics-storage.test.js.
// ---------------------------------------------------------------------------

describe("buildStoredTargetProfile", () => {
  test("ion round-trip with rounding and missing fields defaulted to 0", () => {
    const profile = metrics.buildStoredTargetProfile(
      "Test",
      { calcium: "51.4", magnesium: 17, bicarbonate: "48.77" },
      "Test desc",
      { brewMethod: "filter", alkalinity: 40 },
    );
    expect(profile.label).toBe("Test");
    expect(profile.calcium).toBe(51);
    expect(profile.magnesium).toBe(17);
    expect(profile.bicarbonate).toBe(49);
    expect(profile.alkalinity).toBe(40);
    // Missing ions default to 0.
    expect(profile.potassium).toBe(0);
    expect(profile.sodium).toBe(0);
    expect(profile.sulfate).toBe(0);
    expect(profile.chloride).toBe(0);
    expect(profile.description).toBe("Test desc");
    expect(profile.brewMethod).toBe("filter");
  });

  test("options.brewMethod 'espresso' is preserved", () => {
    const profile = metrics.buildStoredTargetProfile(
      "Espresso",
      { calcium: 50, magnesium: 20, bicarbonate: 60 },
      "",
      { brewMethod: "espresso", alkalinity: 50 },
    );
    expect(profile.brewMethod).toBe("espresso");
  });

  test("options.brewMethod 'filter' is preserved", () => {
    const profile = metrics.buildStoredTargetProfile(
      "Filter",
      { calcium: 50, magnesium: 20, bicarbonate: 60 },
      "",
      { brewMethod: "filter", alkalinity: 50 },
    );
    expect(profile.brewMethod).toBe("filter");
  });

  test("options.alkalinity passed → used verbatim (rounded)", () => {
    const profile = metrics.buildStoredTargetProfile(
      "X",
      { calcium: 0, magnesium: 0, bicarbonate: 100 },
      null,
      { brewMethod: "filter", alkalinity: 87.3 },
    );
    expect(profile.alkalinity).toBe(87);
  });

  test("options.alkalinity absent → derived from calculateMetrics.kh", () => {
    // 61 mg/L HCO3 × HCO3_TO_CACO3 (≈0.8202) ≈ 50.03 → rounds to 50.
    const profile = metrics.buildStoredTargetProfile(
      "X",
      { calcium: 0, magnesium: 0, bicarbonate: 61 },
      "",
      { brewMethod: "filter" },
    );
    expect(profile.alkalinity).toBe(50);
  });

  test("null description coerces to ''", () => {
    const profile = metrics.buildStoredTargetProfile(
      "X",
      { calcium: 10, magnesium: 5, bicarbonate: 12 },
      null,
      { brewMethod: "filter", alkalinity: 10 },
    );
    expect(profile.description).toBe("");
  });

  test("label passes through verbatim", () => {
    const profile = metrics.buildStoredTargetProfile(
      "My Custom Label",
      { calcium: 10, magnesium: 5, bicarbonate: 12 },
      "",
      { brewMethod: "filter", alkalinity: 10 },
    );
    expect(profile.label).toBe("My Custom Label");
  });
});

describe("keepProfileMetadata", () => {
  const rebuilt = () => metrics.buildStoredTargetProfile("X", {}, "", { brewMethod: "filter" });

  test("an edit keeps roast, tags, sharing and attribution", () => {
    const original = {
      ...rebuilt(),
      roast: ["light"],
      tags: ["Bright"],
      isPublic: true,
      creatorDisplayName: "Ada",
      creatorUserId: null,
    };
    expect(metrics.keepProfileMetadata(rebuilt(), original)).toEqual(original);
  });

  test("adds nothing the original did not have", () => {
    expect(metrics.keepProfileMetadata(rebuilt(), rebuilt())).toEqual(rebuilt());
    expect(metrics.keepProfileMetadata(rebuilt(), undefined)).toEqual(rebuilt());
  });
});

describe("getRecipeOverLimitMineralIds", () => {
  test("empty input → []", () => {
    expect(metrics.getRecipeOverLimitMineralIds({})).toEqual([]);
  });

  test("null / undefined / non-object input → []", () => {
    expect(metrics.getRecipeOverLimitMineralIds(null)).toEqual([]);
    expect(metrics.getRecipeOverLimitMineralIds(undefined)).toEqual([]);
    expect(metrics.getRecipeOverLimitMineralIds(42 as unknown as Record<string, number>)).toEqual(
      [],
    );
  });

  test("all minerals below their solubility caps → []", () => {
    // Caps: baking-soda 96, calcium-chloride 700, gypsum 2. All inputs well under.
    expect(
      metrics.getRecipeOverLimitMineralIds({
        "baking-soda": 0.5,
        "calcium-chloride": 1,
        gypsum: 0.5,
      }),
    ).toEqual([]);
  });

  test("flags any mineral whose g/L meets or exceeds its cap", () => {
    // gypsum cap is 2 g/L; 2.5 exceeds. baking-soda cap is 96; 50 is under.
    const over = metrics.getRecipeOverLimitMineralIds({
      gypsum: 2.5,
      "baking-soda": 50,
    });
    expect(over).toEqual(["gypsum"]);
  });

  test("multiple over-limit minerals are all returned", () => {
    const over = metrics.getRecipeOverLimitMineralIds({
      gypsum: 10,
      "baking-soda": 200,
      "calcium-chloride": 1,
    });
    expect(over.sort()).toEqual(["baking-soda", "gypsum"]);
  });

  test("unknown mineral id (no solubility entry) is ignored", () => {
    expect(metrics.getRecipeOverLimitMineralIds({ "not-a-real-mineral": 9999 })).toEqual([]);
  });

  test("zero or negative g/L values are ignored", () => {
    expect(
      metrics.getRecipeOverLimitMineralIds({
        gypsum: 0,
        "baking-soda": -5,
      }),
    ).toEqual([]);
  });
});

describe("solveNNLS", () => {
  test("identity 1×1 — trivial scaling", () => {
    // 2 * x = 6 → x = 3
    const x = metrics.solveNNLS([[2]], [6]);
    expect(x[0]).toBeCloseTo(3, 6);
  });

  test("over-determined, exact fit — solves to zero residual", () => {
    // x1 + x2 = 3, 2x1 - x2 = 0 → x1 = 1, x2 = 2.
    const x = metrics.solveNNLS(
      [
        [1, 1],
        [2, -1],
      ],
      [3, 0],
    );
    expect(x[0]).toBeCloseTo(1, 6);
    expect(x[1]).toBeCloseTo(2, 6);
  });

  test("returns non-negative solution — clamps a would-be negative", () => {
    // Unconstrained LS to fit b=[1,-1] with A=[[1,0],[0,1]] would be x=[1,-1].
    // NNLS must clamp the second component to 0 and refit x1, giving x=[1,0].
    const x = metrics.solveNNLS(
      [
        [1, 0],
        [0, 1],
      ],
      [1, -1],
    );
    expect(x[0]).toBeCloseTo(1, 6);
    expect(x[1]).toBe(0);
  });

  test("empty A returns empty x", () => {
    expect(metrics.solveNNLS([], [])).toEqual([]);
  });

  test("infeasible target — residual remains positive, no negative entries", () => {
    // Single column [1, 1]; b=[2, 0]. Best non-negative scaling is x≈[1].
    const x = metrics.solveNNLS([[1], [1]], [2, 0]);
    expect(x[0]).toBeGreaterThanOrEqual(0);
    expect(x[0]).toBeCloseTo(1, 6);
  });

  // Brute-force reference: the constrained optimum is the best feasible
  // unconstrained least-squares fit over some subset of columns.
  function bruteForceResidual(A: number[][], b: number[]): number {
    const n = A[0]!.length;
    const resid = (x: number[]) =>
      A.reduce((s, row, i) => s + (b[i]! - row.reduce((a, v, j) => a + v * x[j]!, 0)) ** 2, 0);
    let best = resid(new Array(n).fill(0));
    for (let mask = 1; mask < 1 << n; mask++) {
      const cols: number[] = [];
      for (let j = 0; j < n; j++) if (mask & (1 << j)) cols.push(j);
      const k = cols.length;
      const M = cols.map((p) => cols.map((q) => A.reduce((s, row) => s + row[p]! * row[q]!, 0)));
      const v = cols.map((p) => A.reduce((s, row, i) => s + row[p]! * b[i]!, 0));
      // Gauss-Jordan on the k×k normal equations.
      let ok = true;
      for (let c = 0; c < k && ok; c++) {
        let piv = c;
        for (let r = c + 1; r < k; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
        if (Math.abs(M[piv]![c]!) < 1e-12) ok = false;
        else {
          [M[c], M[piv]] = [M[piv]!, M[c]!];
          [v[c], v[piv]] = [v[piv]!, v[c]!];
          for (let r = 0; r < k; r++) {
            if (r === c) continue;
            const f = M[r]![c]! / M[c]![c]!;
            for (let q = c; q < k; q++) M[r]![q]! -= f * M[c]![q]!;
            v[r]! -= f * v[c]!;
          }
        }
      }
      if (!ok) continue;
      const z = v.map((val, i) => val / M[i]![i]!);
      if (z.some((val) => val < -1e-12)) continue;
      const x = new Array(n).fill(0);
      cols.forEach((c, i) => (x[c] = Math.max(0, z[i]!)));
      best = Math.min(best, resid(x));
    }
    return best;
  }

  test("reaches the true constrained optimum where drop-all-negatives did not", () => {
    // Real mineral columns (CaCl2, Epsom, NaHCO3, KHCO3, NaCl). The old
    // active-set loop (which dropped every negative variable at once and never
    // re-added one) left a squared residual of ~450 here; the optimum is ~397.8.
    const ids = [
      "calcium-chloride",
      "epsom-salt",
      "baking-soda",
      "potassium-bicarbonate",
      "sodium-chloride",
    ];
    const ions = constants.ION_FIELDS as readonly string[];
    const A = ions.map((ion) =>
      ids.map((id) => (metrics.calculateIonPPMs({ [id]: 1 }) as Record<string, number>)[ion]!),
    );
    const b = [1.6, 9.5, 43.5, 5.9, 37.6, 25.2, 32.2];
    const x = metrics.solveNNLS(A, b);
    const resid = A.reduce(
      (s, row, i) => s + (b[i]! - row.reduce((a, v, j) => a + v * x[j]!, 0)) ** 2,
      0,
    );
    expect(x.every((v) => v >= 0)).toBe(true);
    expect(resid).toBeLessThanOrEqual(bruteForceResidual(A, b) * (1 + 1e-6) + 1e-9);
  });

  test("matches the brute-force optimum on randomized mineral problems", () => {
    const ids = Object.keys(constants.MINERAL_DB);
    const ions = constants.ION_FIELDS as readonly string[];
    const full = ions.map((ion) =>
      ids.map((id) => (metrics.calculateIonPPMs({ [id]: 1 }) as Record<string, number>)[ion]!),
    );
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let t = 0; t < 300; t++) {
      const cols = ids.map((_, j) => j).filter(() => rnd() < 0.6);
      if (cols.length < 2) continue;
      const A = full.map((row) => cols.map((c) => row[c]!));
      const b = ions.map(() => rnd() * 60);
      const x = metrics.solveNNLS(A, b);
      const resid = A.reduce(
        (s, row, i) => s + (b[i]! - row.reduce((a, v, j) => a + v * x[j]!, 0)) ** 2,
        0,
      );
      expect(x.every((v) => v >= 0)).toBe(true);
      expect(resid).toBeLessThanOrEqual(bruteForceResidual(A, b) * (1 + 1e-6) + 1e-9);
    }
  });

  test("duplicate / dependent columns don't zero out an independent one", () => {
    // Two identical CaCl2-like columns plus an independent Mg column, ordered
    // so the independent one is last (the old singular fallback dropped the
    // last variable).
    const A = [
      [1, 1, 0],
      [2, 2, 0],
      [0, 0, 1],
    ];
    const x = metrics.solveNNLS(A, [1, 2, 3]);
    expect(x[2]).toBeCloseTo(3, 6);
    expect((x[0] || 0) + (x[1] || 0)).toBeCloseTo(1, 6);
  });
});

describe("solveCalculatorDosing", () => {
  const distilled = {
    calcium: 0,
    magnesium: 0,
    potassium: 0,
    sodium: 0,
    sulfate: 0,
    chloride: 0,
    bicarbonate: 0,
  };

  // Synthetic single-mineral "unit concentrate" for testing — pick bottleMl
  // and grams so each gram of dispensed concentrate equals one gram of the
  // underlying salt in brew water. From computeStockMineralGramsPerL:
  //   g/L of mineral = (grams / bottleMl) * doseGramsPerL
  // So bottleMl=1, grams=1, doseGramsPerL=1 makes the math 1:1 — solver
  // expectations can be reasoned about as if the concentrate were the raw
  // mineral salt. Not a realistic concentrate (a 1 mL bottle is absurd) —
  // strictly a test fixture for clean unit-dose math.
  function unitCaConcentrate() {
    return {
      bottleMl: 1,
      doseGramsPerL: 1,
      minerals: [{ mineralId: "calcium-chloride", grams: 1 }],
    };
  }

  test("no concentrates and no minerals → zero doses, residual = target", () => {
    const result = metrics.solveCalculatorDosing(distilled, { calcium: 50 }, [], []);
    expect(result.concentrateGramsPerL).toEqual({});
    expect(result.mineralGramsPerL).toEqual({});
    expect(result.residualIons.calcium).toBeCloseTo(50, 6);
  });

  test("single concentrate is scaled by the solver — Ca target with matching Cl", () => {
    // 1 g/L of CaCl2 contributes ~272.7 mg/L Ca and ~482.6 mg/L Cl. With a
    // target that includes the Cl that CaCl2 produces (no overshoot penalty),
    // the solver picks x ≈ 50 / 272.7 ≈ 0.183 g/L to hit Ca exactly. This is
    // the "best case" where the target ion ratio matches the source's.
    const result = metrics.solveCalculatorDosing(
      distilled,
      { calcium: 50, chloride: 88.5 },
      [{ id: "stock:test", spec: unitCaConcentrate() }],
      [],
    );
    expect(result.concentrateGramsPerL["stock:test"]).toBeGreaterThan(0.15);
    expect(result.concentrateGramsPerL["stock:test"]).toBeLessThan(0.25);
    expect(Math.abs(result.residualIons.calcium)).toBeLessThan(1);
  });

  test("an unspecified side-ion (target 0) does not shrink the dose of a specified ion", () => {
    // Target only specifies Ca; Cl is left at 0, i.e. unspecified. CaCl2 must
    // carry its chloride, so the dose should still deliver the requested Ca
    // (x ≈ 50 / 272.7 ≈ 0.183 g/L). Treating Cl = 0 as a hard target used to
    // drag the dose down to ~0.044 g/L, delivering only ~12 mg/L Ca.
    const result = metrics.solveCalculatorDosing(
      distilled,
      { calcium: 50 },
      [],
      ["calcium-chloride"],
    );
    expect(result.mineralGramsPerL["calcium-chloride"]).toBeGreaterThan(0.18);
    expect(result.mineralGramsPerL["calcium-chloride"]).toBeLessThan(0.185);
    expect(Math.abs(result.residualIons.calcium)).toBeLessThan(0.5);
  });

  test("SCA-derived concentrate doses at its prescribed amount against SCA", () => {
    // SCA stores alkalinity 40 with bicarbonate 0 and leaves K/Na/SO4/Cl at 0.
    // The derived concentrate must include a buffer (KH 40), and the solver
    // must dose it at the prescribed 4 g/L rather than shrinking it to dodge
    // the unspecified chloride/sulfate (previously ~0.74 g/L).
    const sca = {
      calcium: 51,
      magnesium: 17,
      alkalinity: 40,
      potassium: 0,
      sodium: 0,
      sulfate: 0,
      chloride: 0,
      bicarbonate: 0,
    };
    const derived = metrics.deriveStockFormulaFromTarget(sca, { bottleMl: 200, doseGramsPerL: 4 });
    const ids = derived.minerals.map((m) => m.mineralId);
    expect(ids.some((id) => id === "baking-soda" || id === "potassium-bicarbonate")).toBe(true);
    const solverTarget = {
      ...sca,
      bicarbonate: metrics.toStableBicarbonateFromAlkalinity(40, 0),
    };
    const result = metrics.solveCalculatorDosing(
      distilled,
      solverTarget,
      [{ id: "stock:sca", spec: { bottleMl: 200, doseGramsPerL: 4, minerals: derived.minerals } }],
      [],
      { recipeSlug: "sca" },
    );
    expect(result.concentrateGramsPerL["stock:sca"]).toBe(4);
    expect(Math.abs(result.residualIons.calcium)).toBeLessThan(2);
    expect(Math.abs(result.residualIons.magnesium)).toBeLessThan(1);
    expect(Math.abs(result.residualIons.bicarbonate)).toBeLessThan(2);
  });

  test("a concentrate derived from the recipe is recognised by createdFrom, whatever it's named", () => {
    const sca = {
      calcium: 51,
      magnesium: 17,
      alkalinity: 40,
      potassium: 0,
      sodium: 0,
      sulfate: 0,
      chloride: 0,
      bicarbonate: metrics.toStableBicarbonateFromAlkalinity(40, 0),
    };
    const derived = metrics.deriveStockFormulaFromTarget(sca, { bottleMl: 200, doseGramsPerL: 4 });
    const spec = {
      bottleMl: 200,
      doseGramsPerL: 4,
      minerals: derived.minerals,
      createdFrom: "derived:sca",
    };
    const result = metrics.solveCalculatorDosing(
      distilled,
      sca,
      [{ id: "stock:my-sca-water", spec }],
      [],
      { recipeSlug: "sca" },
    );
    expect(result.concentrateGramsPerL["stock:my-sca-water"]).toBe(4);
  });

  test("an empty concentrate made for the recipe doesn't relax the weights for another one", () => {
    // SCA leaves every counter-ion blank, so its own concentrate would relax
    // them. An empty one (re-derived from an all-zero recipe) carries SCA's id
    // but adds nothing, so Rao 2013's concentrate must be dosed exactly as with
    // full weights.
    const sca = {
      calcium: 51,
      magnesium: 17,
      alkalinity: 40,
      potassium: 0,
      sodium: 0,
      sulfate: 0,
      chloride: 0,
      bicarbonate: metrics.toStableBicarbonateFromAlkalinity(40, 0),
    };
    const rao2013 = {
      bottleMl: 200,
      doseGramsPerL: 4,
      minerals: [
        { mineralId: "magnesium-chloride", grams: 4 },
        { mineralId: "calcium-chloride", grams: 4 },
        { mineralId: "baking-soda", grams: 3.4 },
      ],
      createdFrom: "library:rao-2013",
    };
    const emptyOwn = { bottleMl: 200, doseGramsPerL: 4, minerals: [], createdFrom: "derived:sca" };
    const fullWeights = metrics.solveCalculatorDosing(
      distilled,
      sca,
      [{ id: "stock:rao-2013", spec: rao2013 }],
      [],
      { recipeSlug: "sca" },
    );
    const withEmptyOwn = metrics.solveCalculatorDosing(
      distilled,
      sca,
      [
        { id: "stock:sca", spec: emptyOwn },
        { id: "stock:rao-2013", spec: rao2013 },
      ],
      [],
      { recipeSlug: "sca" },
    );
    expect(withEmptyOwn.concentrateGramsPerL["stock:rao-2013"]).toBeCloseTo(
      fullWeights.concentrateGramsPerL["stock:rao-2013"]!,
      6,
    );
  });

  test("a concentrate made for another recipe keeps every ion at full weight", () => {
    // Rao 2013's library concentrate against Matt Perger, a recipe with no
    // calcium or chloride. Relaxing the zeros (as for a recipe's own
    // concentrate) dosed it at 4.00, giving ~22 mg/L calcium; full weights
    // keep the conservative 1.53 the calculator has always shown.
    const perger = {
      calcium: 0,
      magnesium: 19.7,
      alkalinity: 40.5,
      potassium: 0,
      sodium: 18.6,
      sulfate: 77.9,
      chloride: 0,
      bicarbonate: metrics.toStableBicarbonateFromAlkalinity(40.5, 49.4),
    };
    const rao2013 = {
      bottleMl: 200,
      doseGramsPerL: 4,
      minerals: [
        { mineralId: "magnesium-chloride", grams: 4 },
        { mineralId: "calcium-chloride", grams: 4 },
        { mineralId: "baking-soda", grams: 3.4 },
      ],
      createdFrom: "library:rao-2013",
    };
    const result = metrics.solveCalculatorDosing(
      distilled,
      perger,
      [{ id: "stock:rao-2013", spec: rao2013 }],
      [],
      { recipeSlug: "matt-perger" },
    );
    expect(result.concentrateGramsPerL["stock:rao-2013"]).toBeCloseTo(1.53, 2);
  });

  test("doses are never negative", () => {
    // Source already over target on Ca — solver should pick zero dose
    // rather than negative.
    const result = metrics.solveCalculatorDosing(
      { ...distilled, calcium: 100 },
      { calcium: 50 },
      [],
      ["calcium-chloride"],
    );
    expect(result.mineralGramsPerL["calcium-chloride"]).toBeGreaterThanOrEqual(0);
  });

  test("snaps to prescribed dose when within 5% — handles derive-formula rounding", () => {
    // deriveStockFormulaFromTarget rounds salt grams to 0.1g; for a small
    // target like Cafelytic Filter (Ca=4, Mg=10, K=8.65, Cl=34.05, HCO3=13.18)
    // the rounded concentrate at its prescribed 4 g/L dose overshoots Cl by
    // ~2 mg/L and undershoots Ca by ~0.18 mg/L. Without snapping, the solver
    // picks ~3.82 g/L to minimize squared error. With snapping, ~3.82 falls
    // within 5% of 4 → snaps to exactly 4 g/L (the prescribed dose).
    const target = {
      calcium: 4,
      magnesium: 10,
      potassium: 8.65,
      sodium: 0,
      sulfate: 0,
      chloride: 34.05,
      bicarbonate: 13.18,
    };
    const derived = metrics.deriveStockFormulaFromTarget(target, {
      bottleMl: 200,
      doseGramsPerL: 4,
    });
    const spec = {
      bottleMl: 200,
      doseGramsPerL: 4,
      minerals: derived.minerals,
    };
    const result = metrics.solveCalculatorDosing(
      distilled,
      target,
      [{ id: "stock:cafelytic-filter", spec }],
      [],
    );
    expect(result.concentrateGramsPerL["stock:cafelytic-filter"]).toBe(4);
  });

  test("snaps to prescribed when multiple concentrates are enabled but one dominates", () => {
    // Multi-concentrate case from user feedback: with Cafelytic Filter
    // target + Cafelytic Filter Recipe Concentrate + two unrelated
    // concentrates also enabled, NNLS finds a marginally-better fit by
    // using tiny doses of the unrelated concentrates, which pulls the
    // dominant Filter concentrate's dose down to ~3.70 g/L (7.5% off
    // prescribed 4 g/L). The snap should still recognize Filter as
    // operating at its prescribed dose and zero out the noise.
    const filterTarget = {
      calcium: 4,
      magnesium: 10,
      potassium: 8.65,
      sodium: 0,
      sulfate: 0,
      chloride: 34.05,
      bicarbonate: 13.18,
    };
    const filterDerived = metrics.deriveStockFormulaFromTarget(filterTarget, {
      bottleMl: 200,
      doseGramsPerL: 4,
    });
    const espressoTarget = {
      calcium: 13,
      magnesium: 5.5,
      potassium: 22.8,
      sodium: 0,
      sulfate: 0,
      chloride: 36.6,
      bicarbonate: 34.8,
    };
    const espressoDerived = metrics.deriveStockFormulaFromTarget(espressoTarget, {
      bottleMl: 200,
      doseGramsPerL: 4,
    });
    const entries = [
      {
        id: "stock:filter",
        spec: { bottleMl: 200, doseGramsPerL: 4, minerals: filterDerived.minerals },
      },
      {
        id: "stock:espresso",
        spec: { bottleMl: 200, doseGramsPerL: 4, minerals: espressoDerived.minerals },
      },
    ];
    const result = metrics.solveCalculatorDosing(distilled, filterTarget, entries, []);
    expect(result.concentrateGramsPerL["stock:filter"]).toBe(4);
    expect(result.concentrateGramsPerL["stock:espresso"]).toBe(0);
  });

  test("does NOT snap when solver picks a dose significantly off prescribed", () => {
    // Two-mineral concentrate scaled at unit bottleMl/doseGramsPerL. Target
    // has 5× more Ca than the concentrate provides at prescribed dose, so
    // the solver picks ~5 g/L, which is far above the 1 g/L prescribed and
    // outside the snap tolerance. Snap stays inactive.
    const spec = unitCaConcentrate();
    const result = metrics.solveCalculatorDosing(
      distilled,
      { calcium: 1363, chloride: 2413 }, // 5× the unit concentrate's per-g/L delivery
      [{ id: "stock:test", spec }],
      [],
    );
    expect(result.concentrateGramsPerL["stock:test"]).toBeGreaterThan(2);
    expect(result.concentrateGramsPerL["stock:test"]).not.toBe(1);
  });

  test("identifies the largest residual ion", () => {
    // No dosing options; residual = target. Largest residual is whichever
    // ion has the biggest target value.
    const result = metrics.solveCalculatorDosing(
      distilled,
      { calcium: 50, magnesium: 100 },
      [],
      [],
    );
    expect(result.maxResidualIon).not.toBeNull();
    expect(result.maxResidualIon!.ion).toBe("magnesium");
    expect(result.maxResidualIon!.residual).toBeCloseTo(100, 6);
  });

  test("Cafelytic Espresso concentrate at its own target snaps to prescribed (reproduction case)", () => {
    // The reported bug: a concentrate derived from a recipe, dosed against
    // that same recipe, must show the prescribed dose (not a scaled approx).
    const target = {
      calcium: 2.16,
      magnesium: 8.65,
      potassium: 13.51,
      sodium: 0,
      sulfate: 0,
      chloride: 29.19,
      bicarbonate: 21.09,
    };
    const derived = metrics.deriveStockFormulaFromTarget(target, {
      bottleMl: 200,
      doseGramsPerL: 4,
    });
    const spec = { bottleMl: 200, doseGramsPerL: 4, minerals: derived.minerals };
    const result = metrics.solveCalculatorDosing(
      distilled,
      target,
      [{ id: "stock:cafelytic-espresso", spec }],
      [],
    );
    expect(result.concentrateGramsPerL["stock:cafelytic-espresso"]).toBe(4);
    expect(result.maxResidualIon).not.toBeNull();
    expect(Math.abs(result.maxResidualIon!.residual)).toBeLessThan(5);
  });

  test("under-target alkalinity leaves a positive bicarbonate residual for gap-fill", () => {
    // A concentrate with no bicarbonate can't satisfy an alkalinity target;
    // the bicarbonate residual must stay positive so the calculator suggests
    // a buffer supplement.
    const spec = {
      bottleMl: 1,
      doseGramsPerL: 1,
      minerals: [{ mineralId: "calcium-chloride", grams: 1 }],
    };
    const result = metrics.solveCalculatorDosing(
      distilled,
      { calcium: 50, chloride: 88.5, bicarbonate: 60 },
      [{ id: "stock:cacl", spec }],
      [],
    );
    expect(result.residualIons.bicarbonate).toBeGreaterThan(0);
  });
});
