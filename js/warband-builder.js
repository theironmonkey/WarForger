import { loadHeader } from "./ui.js";

const dataUrl = "https://krisling049.github.io/warcry_data/";
const allianceNames = new Set(["chaos", "death", "destruction", "order"]);
const guestLimits = { Ally: 2, Thrall: 3, Monster: 1 };
const saveKey = "warforger.warband-builder.v1";
const groups = ["Shield", "Dagger", "Hammer"];
const blessings = new Map([
  ["Swiftness", [15, 25]], ["Resilience", [15, 20]], ["Fortitude", [20, 20]],
  ["Ferocity", [30, 40]], ["Might", [15, 20]], ["Brutality", [30, 40]],
  ["Savagery", [10, 10]], ["Heroism", [10, 10]], ["Spite", [30, 30]],
  ["Destiny", [40, 40]]
]);

const byId = id => document.getElementById(id);
const nameInput = byId("warband-name");
const factionSelect = byId("faction");
const limitInput = byId("points-limit");
const searchInput = byId("fighter-search");
const allianceInput = byId("include-alliance");
const fighterSelect = byId("fighter");
const addButton = byId("add-fighter");
const saveStatus = byId("save-status");
const roster = byId("roster");
const clearButton = byId("clear-roster");
const downloadButton = byId("download-roster");
const printButton = byId("print-roster");
const togglePreview = byId("toggle-preview");
const sheetContent = byId("sheet-content");

const catalog = new Map();
const factions = new Map();
let abilities = null;
let abilityError = false;
const isHero = fighter => fighter.runemarks.includes("hero");
const blessingCost = (fighter, blessing) => blessings.get(blessing)?.[fighter.wounds >= 23 ? 1 : 0] ?? 0;
const entryCost = entry => entry.fighter.points + blessingCost(entry.fighter, entry.blessing);
const totalPoints = () => draft.entries.reduce((sum, entry) => sum + entryCost(entry), 0);
const leaderLabel = entry => entry.id === draft.leader ? " · Leader" : "";

function readProfile(data) {
  if (typeof data?._id !== "string" || !data.name || !data.warband) return null;
  const points = Number(data.points);
  const wounds = Number(data.wounds);
  if (!Number.isInteger(points) || points < 0 || !Number.isInteger(wounds) || wounds < 1) return null;
  return {
    _id: data._id,
    name: String(data.name),
    warband: String(data.warband),
    subfaction: String(data.subfaction || ""),
    grand_alliance: String(data.grand_alliance || ""),
    points,
    wounds,
    movement: data.movement,
    toughness: data.toughness,
    runemarks: Array.isArray(data.runemarks) ? data.runemarks.filter(mark => typeof mark === "string").map(mark => mark.trim().toLowerCase()) : [],
    weapons: Array.isArray(data.weapons) ? data.weapons.filter(weapon => weapon && typeof weapon === "object")
      .map(({ runemark, min_range, max_range, attacks, strength, dmg_hit, dmg_crit }) =>
        ({ runemark, min_range, max_range, attacks, strength, dmg_hit, dmg_crit })) : null,
    singleton: data.singleton === true
  };
}

function readDraft() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(saveKey)) || {};
  } catch {
    saveStatus.textContent = "The previous draft could not be loaded.";
  }
  const entries = [];
  const ids = new Set();
  for (const entry of Array.isArray(saved.entries) ? saved.entries : []) {
    const fighter = readProfile(entry?.fighter);
    if (!fighter || typeof entry.id !== "string" || ids.has(entry.id)) continue;
    ids.add(entry.id);
    entries.push({
      id: entry.id,
      fighter,
      group: groups.includes(entry.group) ? entry.group : "",
      blessing: blessings.has(entry.blessing) ? entry.blessing : ""
    });
  }
  return {
    name: typeof saved.name === "string" ? saved.name.slice(0, 80) : "",
    faction: typeof saved.faction === "string" ? saved.faction : "",
    limit: Number.isInteger(saved.limit) && saved.limit >= 1 && saved.limit <= 99999 ? saved.limit : 1000,
    includeAlliance: saved.includeAlliance === true,
    leader: ids.has(saved.leader) ? saved.leader : "",
    entries
  };
}

const draft = readDraft();

function saveDraft() {
  try {
    localStorage.setItem(saveKey, JSON.stringify(draft));
    saveStatus.textContent = "Draft saved in this browser.";
  } catch {
    saveStatus.textContent = "Browser storage is unavailable. Download your roster to keep a copy.";
  }
}

function fighterRole(fighter) {
  if (fighter.warband === draft.faction) return "Home faction";
  const alliance = factions.get(draft.faction) ??
    draft.entries.find(entry => entry.fighter.warband === draft.faction)?.fighter.grand_alliance;
  if (!alliance) return "Unverified";
  if (fighter.grand_alliance !== alliance) return "Ineligible";
  if (fighter.runemarks.includes("monster")) return "Monster";
  if (fighter.runemarks.includes("thrall")) return "Thrall";
  if (isHero(fighter) || fighter.runemarks.includes("ally")) return "Ally";
  if (fighter.subfaction && draft.entries.some(({ fighter: hero }) =>
    hero.subfaction === fighter.subfaction && hero.grand_alliance === alliance &&
    hero.warband !== draft.faction && isHero(hero))) return "Bladeborn companion";
  return "Ineligible";
}

function summaryWarnings(total) {
  const warnings = [];
  const count = draft.entries.length;
  if (total > draft.limit) warnings.push(`Over the points limit by ${total - draft.limit}.`);
  if (!count) return warnings;
  if (count < 3 || count > 15) warnings.push("Standard rosters have 3–15 fighters.");
  if (draft.entries.filter(entry => isHero(entry.fighter)).length > 3) warnings.push("More than 3 heroes selected.");
  if (!draft.entries.some(entry => entry.id === draft.leader && canLead(entry.fighter))) {
    warnings.push("Choose a Hero from your home faction as leader.");
  }
  const roleCounts = new Map();
  const unique = new Set();
  for (const { fighter } of draft.entries) {
    const role = fighterRole(fighter);
    roleCounts.set(role, (roleCounts.get(role) || 0) + 1);
    if (role === "Ineligible") warnings.push(`${fighter.name} is ineligible for the selected faction.`);
    if (role === "Unverified") warnings.push(`${fighter.name}: faction eligibility could not be verified.`);
    if (fighter.singleton || fighter.subfaction) {
      if (unique.has(fighter._id)) warnings.push(`${fighter.name} can only be included once.`);
      unique.add(fighter._id);
    }
  }
  for (const [role, limit] of Object.entries(guestLimits)) {
    const selected = roleCounts.get(role) || 0;
    if (selected > limit) warnings.push(`${role} limit exceeded (${selected}/${limit}).`);
  }
  return warnings;
}

function renderSummary() {
  const total = totalPoints();
  const remaining = draft.limit - total;
  const summary = byId("roster-summary");
  summary.textContent = `${total} / ${draft.limit} pts · ${draft.entries.length} fighters · ${Math.abs(remaining)} pts ${remaining < 0 ? "over" : "remaining"}`;
  summary.classList.toggle("text-warning", remaining < 0);
  byId("group-summary").textContent = [...groups, ""].map(group =>
    `${group || "Unassigned"} ${draft.entries.filter(entry => entry.group === group).length}`
  ).join(" · ");
  const warnings = summaryWarnings(total);
  byId("roster-warnings").replaceChildren(...warnings.map(warning => {
    const item = document.createElement("li");
    item.textContent = warning;
    return item;
  }));
  clearButton.disabled = downloadButton.disabled = printButton.disabled = !draft.entries.length;
  renderSheet(total);
}

function renderRunemarks(container, fighter) {
  const marks = [fighter.warband, fighter.subfaction, ...fighter.runemarks].filter(Boolean);
  container.replaceChildren(...marks.map(mark => {
    const label = document.createElement("span");
    label.className = "runemark-label";
    label.textContent = mark;
    return label;
  }));
}

function renderAbilities(container, fighter, blessing = "", expanded = false) {
  container.replaceChildren();
  if (!abilities) {
    container.textContent = abilityError ? "Ability descriptions are unavailable." : "Loading abilities…";
    return;
  }
  const marks = new Set(fighter.runemarks);
  const monster = marks.has("monster");
  const matches = abilities.filter(ability => {
    const universal = ability.warband === "universal";
    if (!universal && ability.warband !== fighter.warband && ability.warband !== fighter.subfaction) return false;
    if (ability.monster && (!monster || ability.monster !== fighter.name)) return false;
    if (universal && monster && !ability.runemarks.includes("monster")) return false;
    if (universal && marks.has("beast") && ["Binding Ropes", "Go for the Eyes", "Taunt"].includes(ability.name)) return false;
    return ability.runemarks.every(mark => marks.has(mark) ||
      (universal && mark === "hero" && ability.name === "Inspiring Presence" && blessing === "Heroism"));
  });
  if (!matches.length) {
    container.textContent = "No matching abilities or reactions.";
    return;
  }
  const details = document.createElement("details");
  details.className = "fighter-abilities small mt-2";
  details.open = expanded;
  const summary = document.createElement("summary");
  summary.textContent = `Abilities and reactions (${matches.length})`;
  details.append(summary);
  for (const ability of matches) {
    const title = document.createElement("strong");
    const description = document.createElement("p");
    title.textContent = `${ability.name} · ${ability.cost}`;
    description.className = "mb-2";
    description.textContent = ability.description;
    details.append(title, description);
  }
  container.append(details);
}

function renderFighterCard(entry) {
  const { fighter } = entry;
  const card = byId("fighter-card").content.firstElementChild.cloneNode(true);
  const setText = (selector, text) => { card.querySelector(selector).textContent = text; };
  setText("h4", fighter.name);
  setText(".fighter-points", `${entryCost(entry)} pts`);
  setText("[data-affiliation]", `${fighter.warband} · ${entry.group || "Unassigned"}${leaderLabel(entry)}`);
  renderRunemarks(card.querySelector("[data-runemarks]"), fighter);
  renderAbilities(card.querySelector("[data-abilities]"), fighter, entry.blessing);
  const stat = value => value ?? "—";
  for (const name of ["movement", "toughness", "wounds"]) {
    setText(`[data-stat="${name}"]`, stat(fighter[name]));
  }

  const weapons = card.querySelector("table");
  if (fighter.weapons?.length) {
    weapons.hidden = false;
    const body = weapons.tBodies[0];
    for (const weapon of fighter.weapons) {
      const row = body.insertRow();
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = weapon.runemark || "Weapon";
      row.append(heading);
      const range = weapon.min_range > 0 && Number(weapon.min_range) !== Number(weapon.max_range)
        ? `${weapon.min_range}–${stat(weapon.max_range)}`
        : stat(weapon.max_range);
      for (const value of [range, stat(weapon.attacks), stat(weapon.strength), `${stat(weapon.dmg_hit)}/${stat(weapon.dmg_crit)}`]) {
        row.insertCell().textContent = value;
      }
    }
  } else {
    card.querySelector("[data-weapon-status]").hidden = false;
    setText("[data-weapon-status]", fighter.weapons ? "No weapon profiles listed." : "Weapon profiles unavailable. Reload when the fighter catalog is online.");
  }

  if (entry.blessing) {
    const blessing = card.querySelector("[data-blessing]");
    blessing.hidden = false;
    blessing.textContent = `Blessing: ${entry.blessing} (+${blessingCost(fighter, entry.blessing)} pts)`;
  }
  return card;
}

function renderSheet(total) {
  const count = draft.entries.length;
  byId("sheet-name").textContent = draft.name.trim() || "Warcry warband";
  byId("sheet-totals").textContent = `${draft.faction || "No home faction"} · ${total} / ${draft.limit} pts · ${count} ${count === 1 ? "fighter" : "fighters"}`;
  byId("sheet-note").textContent = count
    ? (draft.entries.some(entry => entry.blessing) ? "Cards show base stats. Points include selected blessings." : "")
    : "Add fighters to preview their cards.";
  byId("roster-cards").replaceChildren(...draft.entries.map(renderFighterCard));
}

function canLead(fighter) {
  return fighter.warband === draft.faction && isHero(fighter);
}

function makeControl(labelText, control) {
  const label = document.createElement("label");
  label.className = "small flex-fill";
  label.append(labelText, control);
  return label;
}

function makeButton(text, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-sm btn-outline-secondary";
  button.textContent = text;
  button.addEventListener("click", handler);
  return button;
}

function renderEntry(entry) {
  const { fighter } = entry;
  const card = document.createElement("article");
  card.className = "border rounded p-2 mb-2";
  const title = document.createElement("a");
  title.className = "fw-semibold";
  title.href = `./fighter-detail.html?_id=${encodeURIComponent(fighter._id)}`;
  title.textContent = fighter.name;
  const details = document.createElement("div");
  details.className = "text-body-secondary small mb-2";
  function updateDetails() {
    details.textContent = `${fighter.warband} · ${entryCost(entry)} pts · ${fighter.wounds} Wounds${leaderLabel(entry)}`;
  }
  updateDetails();

  const groupSelect = document.createElement("select");
  groupSelect.className = "form-select form-select-sm";
  groupSelect.append(new Option("Unassigned", ""), ...groups.map(group => new Option(group)));
  groupSelect.value = entry.group;
  groupSelect.addEventListener("change", () => {
    entry.group = groupSelect.value;
    renderSummary();
    saveDraft();
  });

  const blessingSelect = document.createElement("select");
  blessingSelect.className = "form-select form-select-sm";
  blessingSelect.append(new Option("No blessing", ""), ...[...blessings.keys()].map(blessing =>
    new Option(`${blessing} (+${blessingCost(fighter, blessing)} pts)`, blessing)
  ));
  blessingSelect.value = entry.blessing;
  blessingSelect.addEventListener("change", () => {
    entry.blessing = blessingSelect.value;
    updateDetails();
    renderSummary();
    saveDraft();
  });

  const controls = document.createElement("div");
  controls.className = "d-flex flex-wrap gap-2";
  controls.append(makeControl("Battle group", groupSelect), makeControl("Blessing", blessingSelect));

  const actions = document.createElement("div");
  actions.className = "d-flex flex-wrap gap-2 mt-2";
  if (canLead(fighter)) {
    const leaderButton = makeButton(leaderLabel(entry) ? "Remove leader designation" : "Make leader", () => {
      draft.leader = draft.leader === entry.id ? "" : entry.id;
      renderRoster();
      roster.querySelector(`[data-leader="${CSS.escape(entry.id)}"]`)?.focus();
      saveDraft();
    });
    leaderButton.dataset.leader = entry.id;
    actions.append(leaderButton);
  }
  const removeButton = makeButton("Remove fighter", () => {
    draft.entries = draft.entries.filter(item => item.id !== entry.id);
    if (draft.leader === entry.id) draft.leader = "";
    renderRoster();
    updatePreview();
    (addButton.disabled ? factionSelect : addButton).focus();
    saveDraft();
  });
  removeButton.setAttribute("aria-label", `Remove ${fighter.name}`);
  actions.append(removeButton);
  card.append(title, details, controls, actions);
  return card;
}

function renderRoster() {
  roster.replaceChildren(...draft.entries.map(renderEntry));
  if (!draft.entries.length) {
    const empty = document.createElement("p");
    empty.className = "text-body-secondary m-0";
    empty.textContent = "Your roster is empty. Choose a faction to start adding fighters.";
    roster.append(empty);
  }
  renderSummary();
}

function updatePreview() {
  const fighter = catalog.get(fighterSelect.value);
  const alreadyAdded = (fighter?.singleton || fighter?.subfaction) &&
    draft.entries.some(entry => entry.fighter._id === fighter._id);
  const role = fighter ? fighterRole(fighter) : "";
  addButton.disabled = !fighter || Boolean(alreadyAdded) || role === "Ineligible";
  const stats = fighter
    ? `Move ${fighter.movement} · Toughness ${fighter.toughness} · Wounds ${fighter.wounds}`
    : "";
  const preview = byId("fighter-preview");
  preview.textContent = alreadyAdded ? "This unique fighter is already in your roster." : [stats, role].filter(Boolean).join(" · ");
  const selectedAbilities = byId("selected-abilities");
  selectedAbilities.replaceChildren();
  if (!fighter) return;
  if (role === "Ineligible") {
    const reason = document.createElement("p");
    reason.className = "small text-warning";
    reason.textContent = fighter.subfaction
      ? "This fighter needs an eligible allied Hero from their Bladeborn group."
      : "This fighter does not have an eligible guest runemark for this faction.";
    selectedAbilities.append(reason);
  }
  const marks = document.createElement("div");
  const descriptions = document.createElement("div");
  renderRunemarks(marks, fighter);
  renderAbilities(descriptions, fighter, "", true);
  selectedAbilities.append(marks, descriptions);
}

function renderCatalog() {
  const selected = fighterSelect.value;
  const faction = draft.faction;
  const alliance = factions.get(faction);
  const search = searchInput.value.toLowerCase().trim();
  const matches = faction ? [...catalog.values()].filter(fighter => {
    const inScope = fighter.warband === faction ||
      (draft.includeAlliance && alliance && fighter.grand_alliance === alliance);
    const text = [fighter.name, fighter.warband, ...fighter.runemarks].join(" ").toLowerCase();
    return inScope && text.includes(search);
  }) : [];
  const label = !faction ? "Choose a home faction first" : matches.length ? "Choose a fighter" : "No matching fighters";
  fighterSelect.replaceChildren(new Option(label, ""), ...matches.map(fighter => {
    const warband = fighter.warband === faction ? "" : ` · ${fighter.warband}`;
    return new Option(`${fighter.name} · ${fighter.points} pts${warband}`, fighter._id);
  }));
  if (matches.some(fighter => fighter._id === selected)) fighterSelect.value = selected;
  fighterSelect.disabled = !matches.length;
  searchInput.disabled = allianceInput.disabled = !factions.has(faction);
  updatePreview();
}

async function loadCatalog() {
  const status = byId("catalog-status");
  try {
    const response = await fetch(dataUrl + "fighters.json");
    if (!response.ok) throw new Error(`Fighter catalog HTTP ${response.status}`);
    const profiles = (await response.json()).map(readProfile).filter(Boolean);
    if (!profiles.length) throw new Error("Fighter catalog is empty");
    profiles.sort((a, b) => a.name.localeCompare(b.name));
    for (const fighter of profiles) {
      catalog.set(fighter._id, fighter);
      factions.set(fighter.warband, fighter.grand_alliance);
    }
    const options = [...factions.keys()].filter(faction => !allianceNames.has(faction)).sort((a, b) => a.localeCompare(b));
    if (draft.faction && !options.includes(draft.faction)) options.unshift(draft.faction);
    factionSelect.append(...options.map(faction => new Option(faction)));
    factionSelect.value = draft.faction;
    factionSelect.disabled = false;
    for (const entry of draft.entries) entry.fighter = catalog.get(entry.fighter._id) ?? entry.fighter;
    if (!draft.entries.some(entry => entry.id === draft.leader && canLead(entry.fighter))) draft.leader = "";
    status.hidden = true;
    renderCatalog();
    renderRoster();
    if (draft.entries.length) saveDraft();
  } catch (error) {
    console.error(error);
    status.textContent = "The fighter catalog is unavailable. Saved fighters can still be edited or downloaded.";
  }
}

async function loadAbilities() {
  try {
    const response = await fetch(dataUrl + "abilities.json");
    if (!response.ok) throw new Error(`Abilities HTTP ${response.status}`);
    const records = await response.json();
    abilities = records.filter(ability => ability && typeof ability.description === "string")
      .map(ability => ({
        ...ability,
        runemarks: Array.isArray(ability.runemarks)
          ? ability.runemarks.map(mark => String(mark).trim().toLowerCase()) : []
      }));
  } catch (error) {
    console.error(error);
    abilityError = true;
  }
  updatePreview();
  renderSheet(totalPoints());
}

function downloadRoster() {
  const lines = [
    draft.name.trim() || "Warcry warband",
    `${draft.faction || "No home faction"} · ${totalPoints()} / ${draft.limit} pts · ${draft.entries.length} fighters`
  ];
  for (const group of [...groups, ""]) {
    const entries = draft.entries.filter(entry => entry.group === group);
    if (!entries.length) continue;
    lines.push("", group || "Unassigned");
    entries.forEach(entry => {
      const blessing = entry.blessing ? ` · ${entry.blessing} (+${blessingCost(entry.fighter, entry.blessing)} pts)` : "";
      lines.push(`- ${entry.fighter.name} (${entryCost(entry)} pts)${leaderLabel(entry)}${blessing}`);
    });
  }
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = (draft.name.trim().replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "warband") + ".txt";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

loadHeader();
nameInput.value = draft.name;
limitInput.value = draft.limit;
allianceInput.checked = draft.includeAlliance;
renderRoster();
loadCatalog();
loadAbilities();

nameInput.addEventListener("input", () => {
  draft.name = nameInput.value;
  renderSheet(totalPoints());
  saveDraft();
});
limitInput.addEventListener("input", () => {
  if (!limitInput.validity.valid) return;
  draft.limit = limitInput.valueAsNumber;
  renderSummary();
  saveDraft();
});
limitInput.addEventListener("blur", () => { limitInput.value = draft.limit; });
factionSelect.addEventListener("change", () => {
  draft.faction = factionSelect.value;
  if (!draft.entries.some(entry => entry.id === draft.leader && canLead(entry.fighter))) draft.leader = "";
  searchInput.value = "";
  renderCatalog();
  renderRoster();
  saveDraft();
});
allianceInput.addEventListener("change", () => {
  draft.includeAlliance = allianceInput.checked;
  renderCatalog();
  saveDraft();
});
searchInput.addEventListener("input", renderCatalog);
fighterSelect.addEventListener("change", updatePreview);
byId("add-fighter-form").addEventListener("submit", event => {
  event.preventDefault();
  const fighter = catalog.get(fighterSelect.value);
  if (!fighter || addButton.disabled) return;
  draft.entries.push({ id: crypto.randomUUID(), fighter, group: "", blessing: "" });
  renderRoster();
  updatePreview();
  if (addButton.disabled) fighterSelect.focus();
  saveDraft();
});
clearButton.addEventListener("click", () => {
  if (!window.confirm("Remove all fighters from this roster?")) return;
  draft.entries = [];
  draft.leader = "";
  renderRoster();
  updatePreview();
  saveDraft();
});
downloadButton.addEventListener("click", downloadRoster);

togglePreview.addEventListener("click", () => {
  sheetContent.hidden = !sheetContent.hidden;
  togglePreview.setAttribute("aria-expanded", String(!sheetContent.hidden));
  togglePreview.textContent = sheetContent.hidden ? "Show preview" : "Hide preview";
});
printButton.addEventListener("click", () => window.print());

let expandedForPrint = [];
window.addEventListener("beforeprint", () => {
  expandedForPrint = [...document.querySelectorAll("#roster-cards details:not([open])")];
  expandedForPrint.forEach(details => { details.open = true; });
});
window.addEventListener("afterprint", () => {
  expandedForPrint.forEach(details => { details.open = false; });
  expandedForPrint = [];
});
