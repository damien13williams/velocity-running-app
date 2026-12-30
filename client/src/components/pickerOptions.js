export function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase() || "").join("") || "—";
}

export function matchOptions(options, query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return options.filter(option => words.every(word => `${option.label} ${option.detail || ""} ${option.badge || ""}`.toLowerCase().includes(word)));
}
