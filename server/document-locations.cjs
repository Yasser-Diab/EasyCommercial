function parts(value) {
  return String(value || "").split("/").map((part) => part.trim()).filter(Boolean);
}

function rowBuildingName(row = {}) {
  return parts(row.building_unit)[0] || "";
}

function rowUnitName(row = {}) {
  const explicit = parts(row.floor_apartment);
  if (explicit.length > 1) return explicit.at(-1);
  if (explicit.length === 1) return explicit[0].toLowerCase() === rowBuildingName(row).toLowerCase() ? "" : explicit[0];
  const combined = parts(row.building_unit);
  return combined.length > 1 ? combined.at(-1) : "";
}

function certificateLocationFields(row = {}) {
  const values = Object.hasOwn(row,"building_unit") || Object.hasOwn(row,"floor_apartment") ? row :
    {building_unit:String(row.location || "").replace(/\s*›\s*/g," / ")};
  return {building_unit:rowBuildingName(values),floor_apartment:rowUnitName(values)};
}

const cleanText = value => String(value ?? "").trim().replace(/\s+/g, " ");
const locationKey = value => cleanText(value).toLowerCase();

function statementLocation(row) {
  // Older entries can contain "building / floor / apartment" in one field.
  const combined = parts(row.building_unit || String(row.location || "").replace(/\s*›\s*/g, " / "));
  const building = cleanText(combined[0]);
  const explicit = parts(row.floor_apartment);
  const unit = explicit.length ? explicit : combined.slice(1);
  if (building && locationKey(unit[0]) === locationKey(building)) unit.shift();
  return [building, cleanText(unit.join(" / "))];
}

function statementProjectLabel(document, rows = []) {
  const locations = rows.map(statementLocation);
  const fallback = statementLocation(document);
  if (!locations.length || locations.every(([building, unit]) => !building && !unit)) {
    return [document.project, fallback.filter(Boolean).join(" - ")].filter(Boolean).join("\n");
  }
  // Document headers may just reflect the first row. Only use their building
  // as a fallback when no opening has a building of its own.
  const defaultBuilding = locations.some(([building]) => building) ? "" : fallback[0];
  const pairs = new Map();
  for (const [building, unit] of locations) {
    const pair = [building || defaultBuilding, unit];
    const key = JSON.stringify(pair.map(locationKey));
    if (!pairs.has(key)) pairs.set(key, pair);
  }
  const distinct = [...pairs.values()];
  const shared = index => distinct.every(pair =>
    locationKey(pair[index]) === locationKey(distinct[0][index])) ? distinct[0][index] : "";
  const building = shared(0), unit = shared(1);
  const known = distinct.filter(pair => pair.some(Boolean));
  const format = pair => pair.filter(Boolean).join(" - ");
  let lines;
  if (known.length > 3) {
    lines = [format([building, unit])];
  } else if (building && known.every(pair => pair[1])) {
    lines = [format([building, known.map(pair => pair[1]).join(" / ")])];
  } else if (unit && known.every(pair => pair[0])) {
    lines = [format([known.map(pair => pair[0]).join(" / "), unit])];
  } else {
    lines = known.map(format);
  }
  return [document.project, ...lines].filter(Boolean).join("\n");
}

// Read the entire bill even if a filter matched just one opening. Batch the
// indexed lookups to avoid a database call for every invoice in the statement.
function statementBillLabels(database, documents) {
  const labels = new Map();
  for (let i = 0; i < documents.length; i += 500) {
    const batch = documents.slice(i, i + 500);
    const ids = batch.map(doc => doc.document_id);
    const groups = new Map(ids.map(id => [id, []]));
    const rows = database.all(
      "SELECT document_id, building_unit, floor_apartment FROM work_items " +
      "WHERE deleted_at IS NULL AND COALESCE(collection_amount,0)=0 " +
      "AND document_id IN (" + ids.map(() => "?").join(",") + ") ORDER BY document_id,id", ids,
    );
    for (const row of rows) groups.get(row.document_id).push(row);
    for (const doc of batch) {
      labels.set(doc.document_id, statementProjectLabel(doc, groups.get(doc.document_id)));
    }
  }
  return labels;
}

module.exports = {rowBuildingName,rowUnitName,certificateLocationFields,statementProjectLabel,statementBillLabels};
