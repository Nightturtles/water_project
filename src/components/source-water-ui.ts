// ============================================
// Source Water UI — shared source water profile management
// Used by Calculator (index.html) and Recipe Builder (recipe.html)
//
// Phase A: converted from source-water-ui.js. Loaded via legacy-globals.ts
// (the bridge module imports this file as a side-effect). The original was a
// bare top-level function in a classic script; here it is an ES module that
// self-publishes window.initSourceWaterSection so the not-yet-migrated classic
// callers (script.js on index.html; the recipe.html inline DOMContentLoaded
// block) reach it unchanged.
// ============================================

import {
  SOURCE_PRESETS,
  SOURCE_CATEGORY_ORDER,
  SOURCE_CATEGORY_LABELS,
  HCO3_TO_CACO3,
  ION_FIELDS,
} from "../lib/constants";
import type { IonMap } from "../lib/constants";
import { toStableBicarbonateFromAlkalinity } from "../lib/metrics";
import {
  bindEnterToClick,
  createStatusHandler,
  debounce,
  readNonNegative,
  renderSourceWaterTags,
  showConfirm,
  updateRestoreSourceBar,
} from "./ui-shared";
import {
  addDeletedPreset,
  deleteCustomProfile,
  getAllPresets,
  getExistingSourceProfileLabels,
  getSourceWaterByPreset,
  loadCustomProfiles,
  loadSourcePresetName,
  loadSourceWater,
  restoreSourcePresetDefaults,
  saveCustomProfiles,
  saveSourcePresetName,
  saveSourceWater,
  validateProfileName,
  loadDeletedPresets,
} from "../lib/storage";

// storage.ts's SourceProfile is module-internal; recover the exact shape from
// getAllPresets's return type rather than redefining (and risking drift).
type SourceProfile = ReturnType<typeof getAllPresets>[string];

export interface InitSourceWaterOptions {
  /** Called when source water changes (preset click, ion edit, save, delete). */
  onChanged?: () => void;
  /** Called when a preset is activated; receives the preset name. */
  onActivated?: (presetName: string) => void;
}

export interface SourceWaterSection {
  getSourceWater: () => IonMap;
  getActivePreset: () => string;
  refreshFromStorage: () => boolean;
  flushPendingSave: () => void;
  hasUnsavedEdits: () => boolean;
}

/**
 * Initialize the source water section.
 */
function initSourceWaterSection(options?: InitSourceWaterOptions): SourceWaterSection {
  options = options || {};
  const onChanged = options.onChanged || function () {};
  const onActivated = options.onActivated || function () {};

  // --- DOM elements ---
  const sourcePresetsContainer = document.getElementById("source-presets") as HTMLElement;
  const sourceEditModeBtn = document.getElementById("source-edit-mode-btn");
  const sourceReadonlyTags = document.getElementById("source-readonly-tags");
  const sourceInputGrid = document.getElementById("source-input-grid");
  const sourceSaveBar = document.getElementById("source-save-bar");
  const sourceEditBar = document.getElementById("source-edit-bar") as HTMLElement;
  const sourceProfileNameInput = document.getElementById("source-profile-name") as HTMLInputElement;
  const sourceSaveBtn = document.getElementById("source-save-btn") as HTMLButtonElement;
  const sourceSaveChangesBtn = document.getElementById(
    "source-save-changes-btn",
  ) as HTMLButtonElement;
  const sourceSaveStatus = document.getElementById("source-save-status");

  // Saving a named custom source profile is a Category B write (a named
  // artifact tied to the user account).  Anonymous users still see the
  // calculator and the save bar, but the buttons are locked and clicking
  // them opens the login modal instead of writing to localStorage.
  if (typeof window.applyAuthGate === "function") {
    if (sourceSaveBtn) window.applyAuthGate(sourceSaveBtn, { reason: "save-profile" });
    if (sourceSaveChangesBtn)
      window.applyAuthGate(sourceSaveChangesBtn, { reason: "save-profile" });
    if (sourceEditModeBtn) window.applyAuthGate(sourceEditModeBtn, { reason: "edit-source-water" });
  }
  const sourceAlkalinityInput = document.getElementById("src-alkalinity") as HTMLInputElement;
  const sourceBicarbonateInput = document.getElementById("src-bicarbonate") as HTMLInputElement;

  let activeSourcePreset = loadSourcePresetName();
  let isSourceEditMode = false;
  // Starting Water collapses to just the active preset; "More options" reveals
  // the full categorized list. Collapse is CSS-driven (.presets-collapsed), so
  // moving the .active class is enough to keep the collapsed view correct.
  let sourcePresetsExpanded = false;
  // Signature of the preset list as last rendered (renderSourcePresetButtons),
  // so refreshFromStorage only re-renders for a list another device changed.
  let renderedPresetListSignature = "";
  const showSourceSaveStatus = createStatusHandler(sourceSaveStatus);

  function applySourcePresetsCollapsed() {
    if (!sourcePresetsContainer) return;
    sourcePresetsContainer.classList.toggle("presets-collapsed", !sourcePresetsExpanded);
    const toggle = sourcePresetsContainer.querySelector(".source-more-toggle");
    if (toggle) {
      toggle.setAttribute("aria-expanded", sourcePresetsExpanded ? "true" : "false");
      toggle.textContent = sourcePresetsExpanded ? "Fewer options" : "More options";
    }
  }

  function getSourceWater(): IonMap {
    const water: IonMap = {};
    ION_FIELDS.forEach(function (ion) {
      water[ion] = readNonNegative(document.getElementById("src-" + ion) as HTMLInputElement);
    });
    return water;
  }

  // Fields typed into since the last save. The typing save writes only these
  // over the stored values, so a cloud pull that changed other fields in the
  // meantime isn't overwritten with what this page still shows for them.
  const editedSourceIons = new Set<string>();

  // Whole replacement: every field as shown (preset activation).
  function saveCurrentSourceWaterInputs() {
    editedSourceIons.clear();
    saveSourceWater(getSourceWater());
  }

  // Typing save: only the fields edited since the last save, written over the
  // stored values. A no-op when nothing is pending.
  function saveEditedSourceWaterInputs() {
    if (editedSourceIons.size === 0) return;
    const stored = loadSourceWater();
    const shown = getSourceWater();
    const next: IonMap = {};
    ION_FIELDS.forEach(function (ion) {
      next[ion] =
        editedSourceIons.has(ion) || stored[ion] == null
          ? shown[ion] || 0
          : Number(stored[ion]) || 0;
    });
    editedSourceIons.clear();
    saveSourceWater(next);
  }
  const debouncedSave =
    typeof debounce === "function"
      ? debounce(saveEditedSourceWaterInputs, 300)
      : saveEditedSourceWaterInputs;

  function updateSourceAlkalinityFromBicarbonate() {
    const bicarb = parseFloat(sourceBicarbonateInput.value) || 0;
    sourceAlkalinityInput.value = String(Math.round(bicarb * HCO3_TO_CACO3));
  }

  sourceAlkalinityInput.addEventListener("input", function () {
    const alkAsCaCO3 = parseFloat(sourceAlkalinityInput.value) || 0;
    sourceBicarbonateInput.value = String(
      toStableBicarbonateFromAlkalinity(alkAsCaCO3, sourceBicarbonateInput.value),
    );
    sourceBicarbonateInput.dispatchEvent(new Event("input", { bubbles: true }));
  });

  function renderSourceReadonlyTags() {
    if (!sourceReadonlyTags) return;
    renderSourceWaterTags(sourceReadonlyTags, getSourceWater());
  }

  function updateSourceModeUI() {
    const customSelected = activeSourcePreset === "custom";
    const showInputs = isSourceEditMode || customSelected;
    if (sourceInputGrid) sourceInputGrid.style.display = showInputs ? "" : "none";
    if (sourceReadonlyTags) sourceReadonlyTags.style.display = showInputs ? "none" : "";
    if (sourceSaveBar) sourceSaveBar.style.display = customSelected ? "flex" : "none";
    if (!isSourceEditMode && sourceEditBar) sourceEditBar.style.display = "none";
    if (sourceEditModeBtn) {
      sourceEditModeBtn.textContent = isSourceEditMode ? "Done Editing" : "Edit Starting Water";
      sourceEditModeBtn.setAttribute("aria-pressed", isSourceEditMode ? "true" : "false");
    }
    renderSourceReadonlyTags();
  }

  function highlightSourcePreset(presetName: string) {
    sourcePresetsContainer.querySelectorAll(".preset-btn").forEach(function (b) {
      b.classList.remove("active");
    });
    const btn = sourcePresetsContainer.querySelector(
      '[data-preset="' + CSS.escape(presetName) + '"]',
    );
    if (btn) btn.classList.add("active");
    if (sourceSaveBar) sourceSaveBar.style.display = presetName === "custom" ? "flex" : "none";
    if (sourceEditBar) sourceEditBar.style.display = "none";
    updateSourceModeUI();
  }

  function activateSourcePreset(presetName: string) {
    const allPresets = getAllPresets();
    if (!allPresets[presetName]) {
      presetName =
        Object.keys(allPresets).find(function (k) {
          return k !== "custom";
        }) || "custom";
    }
    activeSourcePreset = presetName;
    highlightSourcePreset(presetName);
    saveSourcePresetName(presetName);
    if (presetName === "custom") {
      onActivated(presetName);
      return;
    }
    const values = getSourceWaterByPreset(presetName);
    ION_FIELDS.forEach(function (ion) {
      (document.getElementById("src-" + ion) as HTMLInputElement).value = String(values[ion] || 0);
    });
    saveCurrentSourceWaterInputs();
    updateSourceAlkalinityFromBicarbonate();
    renderSourceReadonlyTags();
    onActivated(presetName);
  }

  function hasUnsavedSourceChanges() {
    if (activeSourcePreset === "custom") return false;
    const presetValues = getSourceWaterByPreset(activeSourcePreset);
    return ION_FIELDS.some(function (ion) {
      const current =
        parseFloat((document.getElementById("src-" + ion) as HTMLInputElement).value) || 0;
      return current !== (presetValues[ion] || 0);
    });
  }

  function renderSourcePresetButtons() {
    // Preserve the estimate button and its form across re-renders so their
    // listeners (bound once in estimate-water-ui.ts) and anything typed survive.
    // We hold the node references, wipe the container, then re-append after the
    // generic category buttons below.
    const estimateNodes = Array.from(
      sourcePresetsContainer.querySelectorAll("#estimate-open-btn, #estimate-water-card"),
    );
    sourcePresetsContainer.innerHTML = "";
    const allPresets = getAllPresets();

    // Bucket presets by category. Entries without a category that aren't the
    // literal "+ Add Custom" button fall under "saved" (user-created profiles
    // saved via the Save button). The "custom" key is appended last with no
    // heading.
    const categoryOrder: readonly string[] =
      typeof SOURCE_CATEGORY_ORDER !== "undefined" && Array.isArray(SOURCE_CATEGORY_ORDER)
        ? SOURCE_CATEGORY_ORDER
        : ["pure", "generic", "bottled", "saved"];
    const categoryLabels: Record<string, string> =
      typeof SOURCE_CATEGORY_LABELS !== "undefined" && SOURCE_CATEGORY_LABELS
        ? SOURCE_CATEGORY_LABELS
        : {};
    const buckets: Record<string, Array<[string, SourceProfile]>> = {};
    const customEntries: Array<[string, SourceProfile]> = [];
    for (const [key, preset] of Object.entries(allPresets)) {
      if (key === "custom") {
        customEntries.push([key, preset]);
        continue;
      }
      const cat = (preset && preset.category) || "saved";
      if (!buckets[cat]) buckets[cat] = [];
      buckets[cat]!.push([key, preset]);
    }
    // Render any unknown category at the end (forward compatibility — e.g. if
    // a future "municipal" group ships before this code is updated).
    const renderOrder = categoryOrder.concat(
      Object.keys(buckets).filter(function (k) {
        return categoryOrder.indexOf(k) === -1;
      }),
    );

    function appendButton(key: string, preset: SourceProfile) {
      const btn = document.createElement("button");
      btn.className = "preset-btn";
      btn.dataset.preset = key;
      btn.textContent = preset.label ?? "";
      if (isSourceEditMode && key !== "custom") {
        const del = document.createElement("span");
        del.className = "preset-delete";
        del.dataset.delete = key;
        del.textContent = "×";
        btn.classList.add("has-delete");
        btn.appendChild(del);
      }
      sourcePresetsContainer.appendChild(btn);
    }

    // Render the full categorized list. Collapsed (.presets-collapsed), CSS
    // hides everything except the .active preset + the "More options" toggle,
    // so only the current selection shows (Distilled / RO by default) until the
    // user expands. Estimate-from-ZIP sits in the Tap Water (generic) section;
    // "+ Add Custom" goes at the very end.
    let estimateAppended = false;
    for (const cat of renderOrder) {
      const entries = buckets[cat];
      if (!entries || entries.length === 0) continue;
      const heading = document.createElement("span");
      heading.className = "preset-category-label";
      heading.textContent = categoryLabels[cat] || cat;
      sourcePresetsContainer.appendChild(heading);
      for (const [key, preset] of entries) appendButton(key, preset);
      if (cat === "generic") {
        sourcePresetsContainer.append(...estimateNodes);
        estimateAppended = true;
      }
    }
    // Fallback when the generic bucket is empty — keep the preserved estimate
    // nodes (and their once-bound listeners) in the DOM.
    if (!estimateAppended) {
      sourcePresetsContainer.append(...estimateNodes);
    }
    for (const [key, preset] of customEntries) appendButton(key, preset);

    // "More options" toggle — the single collapse control. Sits last so it
    // trails the active preset when collapsed and the full list when expanded.
    const moreToggle = document.createElement("button");
    moreToggle.type = "button";
    moreToggle.className = "source-more-toggle";
    moreToggle.addEventListener("click", function () {
      sourcePresetsExpanded = !sourcePresetsExpanded;
      applySourcePresetsCollapsed();
    });
    sourcePresetsContainer.appendChild(moreToggle);
    applySourcePresetsCollapsed();

    // Every render records what it drew. Local saves, deletes and restores
    // re-render too; leaving the signature stale made their own sync echo look
    // like another device's change, and that refresh cleared an in-progress
    // "Editing: ..." preset edit.
    renderedPresetListSignature = presetListSignature(allPresets);
    highlightSourcePreset(activeSourcePreset);
  }

  function updateSourceProfileNameError() {
    const errEl = document.getElementById("source-profile-name-error") as HTMLElement;
    const validation = validateProfileName(sourceProfileNameInput.value, {
      allowEmpty: true,
      builtinKeys: new Set(Object.keys(SOURCE_PRESETS)),
      existingKeys: new Set(Object.keys(loadCustomProfiles())),
      existingLabels: getExistingSourceProfileLabels(),
      retiredKeys: loadDeletedPresets(),
    });
    if (validation.ok && validation.empty) {
      errEl.textContent = "";
      sourceSaveBtn.disabled = false;
      return;
    }
    if (!validation.ok) {
      errEl.textContent = validation.message ?? "";
      sourceSaveBtn.disabled = true;
      return;
    }
    errEl.textContent = "";
    sourceSaveBtn.disabled = false;
  }

  // --- Event handlers ---

  if (sourceEditModeBtn) {
    sourceEditModeBtn.addEventListener("click", function () {
      isSourceEditMode = !isSourceEditMode;
      renderSourcePresetButtons();
      updateSourceModeUI();
    });
  }

  (document.getElementById("restore-source-defaults") as HTMLElement).addEventListener(
    "click",
    function (e) {
      e.preventDefault();
      restoreSourcePresetDefaults();
      renderSourcePresetButtons();
      updateRestoreSourceBar();
    },
  );

  sourcePresetsContainer.addEventListener("click", function (e) {
    const target = e.target as HTMLElement;
    const deleteKey = target.dataset.delete;
    if (deleteKey) {
      if (!isSourceEditMode) return;
      e.stopPropagation();
      const deleteLabel = getAllPresets()[deleteKey]?.label || deleteKey;
      showConfirm("Delete \u201c" + deleteLabel + "\u201d?", function () {
        if (SOURCE_PRESETS[deleteKey]) {
          addDeletedPreset(deleteKey);
        }
        deleteCustomProfile(deleteKey);
        renderSourcePresetButtons();
        updateRestoreSourceBar();
        if (activeSourcePreset === deleteKey) {
          const fallback =
            Object.keys(getAllPresets()).find(function (k) {
              return k !== "custom";
            }) || "custom";
          activateSourcePreset(fallback);
        }
        showSourceSaveStatus("Profile deleted.", false);
        onChanged();
      });
      return;
    }
    const btn = target.closest<HTMLElement>(".preset-btn");
    // Ignore action buttons that share this container but aren't presets: the
    // estimate-from-ZIP button has class "preset-btn" but no data-preset, so
    // activating with an undefined key would fall back to another preset and
    // clobber the user's selection. (It has its own click handler.)
    if (!btn || !btn.dataset.preset) return;
    activateSourcePreset(btn.dataset.preset);
    // Picking a preset collapses the rail back to just that selection.
    sourcePresetsExpanded = false;
    applySourcePresetsCollapsed();
    onChanged();
  });

  ION_FIELDS.forEach(function (ion) {
    const input = document.getElementById("src-" + ion) as HTMLInputElement;
    input.addEventListener("input", function () {
      if (activeSourcePreset !== "custom") {
        const showEdit = isSourceEditMode && hasUnsavedSourceChanges();
        sourceEditBar.style.display = showEdit ? "flex" : "none";
        if (showEdit) {
          const preset = getAllPresets()[activeSourcePreset];
          (document.getElementById("source-edit-bar-label") as HTMLElement).textContent =
            "Editing: " + (preset && preset.label ? preset.label : activeSourcePreset);
        }
      }
      editedSourceIons.add(ion);
      debouncedSave();
      updateSourceAlkalinityFromBicarbonate();
      renderSourceReadonlyTags();
      onChanged();
    });
  });

  sourceProfileNameInput.addEventListener("input", updateSourceProfileNameError);
  bindEnterToClick(sourceProfileNameInput, sourceSaveBtn);

  sourceSaveBtn.addEventListener("click", function () {
    const validation = validateProfileName(sourceProfileNameInput.value, {
      builtinKeys: new Set(Object.keys(SOURCE_PRESETS)),
      existingKeys: new Set(Object.keys(loadCustomProfiles())),
      existingLabels: getExistingSourceProfileLabels(),
      retiredKeys: loadDeletedPresets(),
    });
    if (!validation.ok) {
      if (validation.code === "reserved" || validation.code === "duplicate") {
        updateSourceProfileNameError();
        return;
      }
      (document.getElementById("source-profile-name-error") as HTMLElement).textContent = "";
      showSourceSaveStatus(validation.message ?? "", true);
      return;
    }
    const key = validation.key;
    const name = validation.name;
    if (!key || !name) {
      updateSourceProfileNameError();
      return;
    }
    (document.getElementById("source-profile-name-error") as HTMLElement).textContent = "";
    const profiles = loadCustomProfiles();
    const profile: SourceProfile = { label: name };
    ION_FIELDS.forEach(function (ion) {
      profile[ion] = readNonNegative(document.getElementById("src-" + ion) as HTMLInputElement);
    });
    profiles[key] = profile;
    if (!saveCustomProfiles(profiles)) {
      showSourceSaveStatus("Storage full; could not save.", true);
      return;
    }
    renderSourcePresetButtons();
    activateSourcePreset(key);
    sourceProfileNameInput.value = "";
    updateSourceProfileNameError();
    showSourceSaveStatus("Saved!", false);
    onChanged();
  });

  sourceSaveChangesBtn.addEventListener("click", function () {
    showConfirm("Are you sure you want to change this profile?", function () {
      const allPresets = getAllPresets();
      const existing = allPresets[activeSourcePreset];
      if (!existing) return;
      const profile: SourceProfile = { label: existing.label };
      ION_FIELDS.forEach(function (ion) {
        profile[ion] = readNonNegative(document.getElementById("src-" + ion) as HTMLInputElement);
      });
      const profiles = loadCustomProfiles();
      profiles[activeSourcePreset] = profile;
      if (!saveCustomProfiles(profiles)) {
        showSourceSaveStatus("Storage full; could not save.", true);
        return;
      }
      sourceEditBar.style.display = "none";
      renderSourcePresetButtons();
      showSourceSaveStatus("Saved!", false);
      onChanged();
    });
  });

  // --- Initialize ---
  const sourceWater = loadSourceWater();
  ION_FIELDS.forEach(function (ion) {
    const input = document.getElementById("src-" + ion) as HTMLInputElement | null;
    if (input) input.value = String(sourceWater[ion] || 0);
  });
  updateSourceAlkalinityFromBicarbonate();
  renderSourcePresetButtons();
  updateSourceModeUI();
  updateRestoreSourceBar();
  updateSourceProfileNameError();
  const allSourcePresets = getAllPresets();
  if (!allSourcePresets[activeSourcePreset]) {
    // Stale preset key (preset removed from defaults, or never existed).
    // Fall back to "custom" so the values already loaded into the inputs
    // from cw_source_water above are preserved instead of being clobbered
    // by another preset's values when activateSourcePreset runs.
    activeSourcePreset = "custom";
  }
  activateSourcePreset(activeSourcePreset);

  // Re-read the stored source water / preset into the section after a cloud
  // pull (another device's change). Before this the inputs kept their
  // pre-pull values, and the next keystroke's debounced save wrote every
  // stale ion back over the newer stored ones. The field being typed in is
  // left alone; the others are refreshed. Returns true if anything on screen
  // changed.
  // Only touches the DOM when the stored data actually differs from what's
  // shown, so a save's own echo leaves an in-progress preset edit (and its
  // "Editing: ..." save bar) alone.
  function presetListSignature(presets: Record<string, { label?: string }>): string {
    return JSON.stringify(
      Object.keys(presets).map(function (k) {
        return [k, presets[k] ? presets[k]!.label : ""];
      }),
    );
  }
  function refreshFromStorage(): boolean {
    // An edit still inside the save debounce is newer than anything stored.
    // Save it first (only the edited fields), so the refresh below neither
    // reverts it on screen nor leaves the pending save to write it from
    // reverted inputs.
    saveEditedSourceWaterInputs();
    const active = document.activeElement as HTMLElement | null;
    const focusedId = active && typeof active.id === "string" ? active.id : "";
    const presets = getAllPresets();
    const storedPreset = loadSourcePresetName();
    const stored = loadSourceWater();
    const listChanged = presetListSignature(presets) !== renderedPresetListSignature;
    const presetChanged = storedPreset !== activeSourcePreset && !!presets[storedPreset];
    const changedIons = ION_FIELDS.filter(function (ion) {
      const input = document.getElementById("src-" + ion) as HTMLInputElement | null;
      return (
        !!input &&
        input.id !== focusedId &&
        (parseFloat(input.value) || 0) !== (Number(stored[ion]) || 0)
      );
    });
    if (!listChanged && !presetChanged && changedIons.length === 0) return false;
    if (listChanged) renderSourcePresetButtons();
    if (presetChanged) activeSourcePreset = storedPreset;
    if (listChanged || presetChanged) {
      highlightSourcePreset(activeSourcePreset);
      applySourcePresetsCollapsed();
    }
    changedIons.forEach(function (ion) {
      const input = document.getElementById("src-" + ion) as HTMLInputElement | null;
      if (input) input.value = String(stored[ion] || 0);
    });
    // Alkalinity is derived from bicarbonate; don't rewrite it while it's
    // the field being typed in.
    if (focusedId !== "src-alkalinity") updateSourceAlkalinityFromBicarbonate();
    renderSourceReadonlyTags();
    onActivated(activeSourcePreset);
    return true;
  }

  // --- Public API ---
  return {
    getSourceWater: getSourceWater,
    getActivePreset: function () {
      return activeSourcePreset;
    },
    refreshFromStorage: refreshFromStorage,
    // Save an edit still inside the save debounce now (before a reload).
    flushPendingSave: saveEditedSourceWaterInputs,
    // A named preset's values edited on screen but not saved to it. A reload
    // re-applies the preset and drops them.
    hasUnsavedEdits: hasUnsavedSourceChanges,
  };
}

window.initSourceWaterSection = initSourceWaterSection;
