export async function loadLegalConfig(root) {
  const fields = root.querySelectorAll("[data-legal-field]");
  if (!fields.length) return;
  try {
    const response = await fetch("/api/legal-config");
    if (!response.ok) throw new Error(`Configuration légale : HTTP ${response.status}`);
    const config = await response.json();
    for (const field of fields) {
      const value = config[field.dataset.legalField];
      if (typeof value !== "string" || !value.trim()) throw new Error("Configuration légale invalide.");
      field.textContent = value;
    }
  } catch (error) {
    console.error("Configuration légale indisponible", error);
    root.querySelector("#legal-config-error").hidden = false;
  }
}

loadLegalConfig(document);
